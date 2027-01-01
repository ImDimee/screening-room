import {toOps,spreadWords} from './changes.js'
import {makeCaptions} from '../smart/proposals.js'
import {CAPTION_LOOKS} from '../view/caption-looks.js'
function requireValid(ok){if(!ok)throw Error('Check the time, clip number and settings for each edit.')}
// The client advertises exactly the input shapes the server checks.
const obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const num=(minimum=0,maximum=86400)=>({type:'number',minimum,maximum})
const str=maxLength=>({type:'string',minLength:1,maxLength})
const one=(...items)=>({type:'string',enum:items})
const clip={...str(6),pattern:'^C[1-9][0-9]{0,4}$'}
const step=(name,fields)=>obj({do:one(name),...fields})
const range={from:num(),to:num()}
const place=one('top','middle','bottom')
const style=one('Green word','White','One big word','Clean','Word lights up','Word by word','One word','Big','In a box','Quiet')
const size=one('bigger','smaller')
const shapes=[
  step('zoom',{...range,scale:num(1.02,4)}),step('volume',{clip,db:num(-60,0)}),
  step('fade',{clip,in:num(0.05,10)}),step('fade',{clip,out:num(0.05,10)}),
  step('reorder',{order:{type:'array',minItems:2,maxItems:100,items:clip}}),
  step('split',{at:num()}),step('cut',range),
  step('trim',{clip,edge:one('start','end'),at:num()}),
  step('move',{clip,to:num()}),step('speed',{clip,speed:num(0.1,10)}),
  step('captions',{...range,words:str(3000)}),
  step('captions',{words:{type:'array',minItems:1,maxItems:400,items:obj({start:num(),end:num(),text:str(100)})}}),
  step('text',{...range,text:str(300),place}),
  step('set_text',{clip,text:str(300)}),
  step('caption_style',{clip,style}),step('caption_style',{clip,place}),step('caption_style',{clip,style,place}),
  ...[{size},{style},{place},{size,style},{size,place},{style,place},{size,style,place}].map(f=>step('all_captions',f)),
  step('layout',{mode:one('full','stacked','white-bar','moving-line')})
]
const batch=obj({changes:{type:'array',minItems:1,maxItems:12,items:{oneOf:shapes}}})
function matches(s,v){
  if(s.oneOf)return s.oneOf.some(o=>matches(o,v))
  if(s.type==='object')return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===s.required.length&&
    s.required.every(k=>Object.hasOwn(v,k)&&matches(s.properties[k],v[k]))
  if(s.type==='array')return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>matches(s.items,x))
  if(s.type==='number')return Number.isFinite(v)&&v>=s.minimum&&v<=s.maximum
  if(s.enum)return s.enum.includes(v)
  return typeof v==='string'&&v.trim().length>0&&v.length<=s.maxLength&&(!s.pattern||new RegExp(s.pattern).test(v))&&
    !/[\x00-\x1f\x7f\\/<>\u202a-\u202e\u2066-\u2069]|\b[\w-]+\.(?:mp4|mov|mkv|exe|cmd|ps1|json|toml)\b/i.test(v)
}
export async function planBatch(input,comp,rows,original) {
  requireValid(matches(batch,input))
  const ops=[],cuts=[],frame=1/comp.fps
  const changedTime=new Set(['speed','trim','move','split','cut','layout'])
  const checked=async(list,extra={})=>{
    const result=await toOps(list,{comp,selection:[],time:0,...extra})
    requireValid(!result.left.length&&result.ops.length&&!result.format&&!result.needWords)
    return result.ops
  }
  for(const [i,c] of input.changes.entries()){
    const row=rows.find(x=>x.name===c.clip)
    if(c.clip)requireValid(row)
    if(c.text)requireValid(!/(?:https?|javascript|file|data):/i.test(c.text))
    if(c.from!==undefined)requireValid(c.to<=comp.duration&&c.to-c.from>=frame)
    if(changedTime.has(c.do)&&c.do!=='cut')requireValid(i===input.changes.length-1&&!cuts.length)
    if(cuts.length)requireValid(c.do==='cut')
    switch(c.do){
      case 'reorder': {
        requireValid(input.changes.length===1&&new Set(c.order).size===c.order.length)
        const main=comp.main.map(v=>rows.find(x=>x.id===String(v.id)&&x.kind==='video'))
        requireValid(main.length===c.order.length&&main.every((r,j)=>r&&c.order.includes(r.name)&&Math.abs(r.start-(main[j-1]?.end??0))<.001))
        requireValid(Math.abs(main.at(-1).end-comp.duration)<.001&&main.some((r,j)=>r.name!==c.order[j]))
        ops.push({type:'keepRanges',ranges:c.order.map(name=>{const x=main.find(r=>r.name===name);return [x.start,x.end]})})
        break
      }
      case 'cut': cuts.push(c);break
      case 'trim':
        requireValid(c.at>row.start&&c.at<row.end&&(c.edge==='start'?row.end-c.at:c.at-row.start)>=frame)
        ops.push({type:'trim',id:row.id,edge:c.edge,at:c.at});break
      case 'move':
        requireValid(Math.abs(c.to-row.start)>=frame/2)
        ops.push({type:'move',ids:[row.id],by:c.to-row.start});break
      case 'set_text':
        requireValid(row.kind==='caption')
        ops.push({type:'setText',id:row.id,text:c.text});break
      case 'all_captions':
      case 'caption_style': {
        const all=c.do==='all_captions'?rows.filter(x=>x.kind==='caption'&&original.get(x.id)?.part==='caption'):[row]
        requireValid(all.length&&all.every(x=>x.kind==='caption'&&original.get(x.id)?.part==='caption'))
        const op={type:'styleCaptions',ids:all.map(x=>x.id)}
        if(c.style){
          const look=Object.values(CAPTION_LOOKS).find(x=>x.name===c.style)
          requireValid(look)
          Object.assign(op,{mode:'block'},look.style)
        }
        if(c.place){
          const [place]=await checked([{do:'caption style',place:c.place}])
          requireValid(place.type==='styleCaptions'&&Number.isFinite(place.y))
          op.x=place.x;op.y=place.y
        }
        if(c.size){
          // Every caption gets the same size, counted from the one that is there now.
          const {clip}=all[0],was={size:clip.size??clip.style?.size??comp.width*.067,strokeWidth:clip.strokeWidth??clip.style?.strokeWidth},from=op.size||was.size,by=c.size==='bigger'?1.3:.77
          requireValid(from>0)
          op.size=Math.round(Math.min(Math.min(comp.width,comp.height)*.2,Math.max(12,from*by)))
          const line=op.strokeWidth??was.strokeWidth
          if(line)op.strokeWidth=Math.round(line*op.size/from)
          requireValid(op.size!==Math.round(was.size))
        }
        ops.push(op);break
      }
      case 'text':
        if(!/[^\s\p{Default_Ignorable_Code_Point}\p{Cf}]/u.test(c.text))
          throw Error('Ask your AI for visible text to show on the video.')
        requireValid(c.from<=comp.duration-0.5)
        ops.push(...await checked([{do:'caption',text:c.text,from:c.from,to:c.to,place:c.place}]))
        break
      case 'captions': {
        const timed=typeof c.words==='string'?spreadWords(c.words,[[c.from,c.to]]):c.words
        requireValid(timed.length&&timed.length<=400)
        let previous=0
        for(const w of timed){
          requireValid(w.start>=previous&&w.end>w.start&&w.end<=comp.duration+1e-6&&w.text.length<=100)
          previous=w.end
        }
        const [op]=await checked([{do:'captions'}],{timed,smart:{makeCaptions}})
        requireValid(op.type==='addCaptions'&&op.captions.every(x=>x.end-x.start>=Math.max(frame,0.02)))
        ops.push(op);break
      }
      case 'layout': {
        const op={type:'layout',mode:c.mode}
        if(c.mode!=='full'){
          const face=[...original.values()].find(x=>x.part==='face'&&x.crop&&!x.hidden)
          if(face){
            const {l,t,r,b}=face.crop
            op.face={x:l,y:t,w:1-l-r,h:1-t-b}
          }else requireValid(c.mode==='white-bar')
        }
        ops.push(op);break
      }
      case 'fade':
        requireValid((c.in??c.out)<=row.end-row.start)
        ops.push(...await checked([c]));break
      case 'speed':case 'volume':case 'zoom':case 'split':
        ops.push(...await checked([c]));break
      default:throw Error('invalid')
    }
  }
  if(cuts.length)ops.push(...await checked(cuts))
  requireValid(ops.length>0&&ops.length<=50)
  return ops
}


