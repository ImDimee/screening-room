import {h,put} from '../view/ui.js'
import {AIS} from './ask.js'
import {material,prompt,parseAnswer,ticket,follow,review,commit} from './exchange.js'
import {direct} from './direct.js'

const button=(text,onclick)=>h('button',{type:'button',class:'ai-maker',onclick},text)
const main=(text,onclick)=>h('button',{type:'button',class:'btn main',onclick},text)
const line=text=>h('p',null,text)
const quiet=text=>h('p',{class:'quiet'},text)
const number=(n,...what)=>h('li',null,h('b',null,String(n)),h('div',null,...what))
export function assistant({editor,root,add,down,copyNow,leave,input,fit}){
  let cancel=null,active=null,connection='Not connected',progress='Ready'
  const state=root.querySelector('.ai-state'),history=h('select',{'aria-label':'Earlier requests',class:'ai-maker'},h('option',{value:''},'Earlier requests'))
  const chats=new Map(),cache=new Map()
  const halt=button('Stop',()=>{stop();if(root.classList.contains('busy'))root.querySelector('.ai-go').click()})
  halt.classList.add('ai-halt')
  // Quiet while nothing happens: no Stop without something to stop, no empty list of earlier requests.
  const update=()=>{state.textContent=[connection!=='Not connected'&&connection,progress!=='Ready'&&progress].filter(Boolean).join(', ');halt.hidden=!cancel;history.hidden=history.length<2}
  function stop(){
    cancel?.();cancel=null;active=null;progress='Stopped';update()
  }
  const controls=h('div',{class:'ai-makers ai-tools'},history,halt)
  root.querySelector('.ai-head').after(controls)
  history.onchange=()=>{if(history.value){input.value=history.value;fit();input.focus();history.value=''}}
  function remember(wish){
    for(const o of [...history.options])if(o.value===wish)o.remove()
    history.add(new Option(wish.slice(0,45),wish),1)
    if(history.length>21)history.remove(21)
    update()
  }
  function begin(turn){
    stop()
    const box=h('div',{class:'ai-card ask'}),msg=h('p',{role:'status'}),body=h('div')
    box.append(msg,body);turn.append(box)
    const status=(s,t,show=false)=>{progress=s;update();msg.textContent=t;down(show ? msg : null)}
    let alive=true
    cancel=()=>{alive=false;put(body);msg.textContent='Stopped here. Nothing else will be applied.'}
    const live=()=>alive
    return {body,status,live}
  }
  function display(ctx,m,plan,done=()=>{}){
    const {body,status,live}=ctx
    if(!live())return
    active=null
    status('Needs you','Check the changes. Clips are numbered by start time. Match C1, C2 and so on to the times in your request. One Undo takes back the edit.')
    put(body,h('ol',{class:'ai-plan'},plan.lines.map(t=>h('li',null,t))),h('div',{class:'ai-row'},main('Apply changes',async()=>{
      if(!live())return
      put(body);cancel=null;status('Working','Applying your changes…')
      try{
        await commit(editor,m,plan);done();status('Finished','Changes applied. Use Undo to take them back.')
      }catch(e){status('Needs you',e.message)}
    }),button('Leave as is',stop)));down()
  }
  function offer(wish,turn){
    const ctx=begin(turn),{body,status,live}=ctx
    let m,id=ticket()
    try{
      m=material(editor)
      if(!m.clips.length)throw Error('Open a video first.')
      prompt(m,wish,id)
    }catch(e){status('Needs you',e.message);return}
    remember(wish)
    const key=m.stamp+'\n'+wish
    const same=h('input',{type:'checkbox',checked:chats.size>0}),sizes=h('span'),makers=h('div',{class:'ai-makers'})
    const area=h('div'),selected=h('textarea',{class:'ai-input',hidden:true,readonly:true,'aria-label':'Request to copy'})
    const copy=text=>copyNow(text).then(ok=>{
      if(!ok&&live()){selected.hidden=false;selected.value=text;selected.focus();selected.select();status('Needs you','Press Ctrl+C to copy the selected request.',true)}
    })
    let revision=0
    async function show(changes,a,data){
      const rev=++revision
      status('Working','Checking every change…')
      try{
        const plan=await review(editor,m,changes)
        if(material(editor).stamp!==m.stamp)throw Error('The project changed. Start a new request for this cut.')
        if(!live()||rev!==revision)return
        if(a)chats.set(a.id,data)
        if(cache.size>=8)cache.delete(cache.keys().next().value)
        cache.set(key,changes)
        display(ctx,m,plan)
      }catch(e){if(live()&&rev===revision)bad(e.message)}
    }
    function bad(t){revision++;status('Needs you',t);put(retry,button('Copy a follow-up',()=>copy(follow(id))),line('Paste this into the same chat and copy the corrected answer.'))}
    const retry=h('div')
    if(cache.has(key)){status('Working','Reusing the checked answer. Nothing to send.');show(cache.get(key));return}
    function draw(){
      put(makers);const lengths=[]
      for(const a of AIS){
        const previous=same.checked&&chats.get(a.id)
        if(same.checked&&!previous)continue
        const {text,data}=prompt(m,wish,id,previous)
        lengths.push(text.length)
        const link=h('a',{class:'ai-maker',href:previous?'#':a.url,target:'_blank',rel:'noopener noreferrer',title:a.age,onclick:e=>{
          if(previous)e.preventDefault()
          if(!live()||material(editor).stamp!==m.stamp){e.preventDefault();status('Needs you','The project changed. Ask again.');return}
          const box=h('textarea',{class:'ai-input',rows:3,placeholder:'Or paste the answer here','aria-label':'Paste the answer here'})
          const read=value=>{
            if(!live()||!value.trim())return
            try{const changes=parseAnswer(value,id);show(changes,a,data)}catch(err){bad(err.message)}
          }
          active=read
          box.oninput=()=>read(box.value)
          const take=main('Use clipboard answer',async()=>{
            try{const value=await navigator.clipboard.readText();if(!value.trim())throw Error();read(value)}
            catch{if(live()){status('Needs you','Paste the answer in the box with Ctrl+V.');box.focus()}}
          })
          copy(text)
          put(body,h('ol',{class:'ai-steps'},number(1,previous?'Paste it into the same '+a.name+' chat and send it.':'Paste it into '+a.name+' and send it.',selected),number(2,'Copy the whole answer.'),number(3,'Come back here.',take,box)),retry,quiet(a.age))
          status('Needs you','Copied. Waiting for your '+a.name+' answer.')
        }},a.name)
        makers.append(link)
      }
      sizes.textContent='Full project details. Copy size: '+Math.max(...lengths).toLocaleString()+' characters'+(same.checked?' at most':'')
    }
    same.onchange=draw;draw()
    put(body,makers,chats.size?h('label',{class:'ai-same'},same,' Go on in the same chat'):null,
      quiet('Check for names first. Choose a site to copy the request and open it. For the same chat, only the update is copied. Go back to that chat yourself.'),
      h('details',{class:'ai-more'},h('summary',null,sizes),line(m.clips.length+' clips and '+m.words.length+' numbered caption words. Only clips have times.'),AIS.map(a=>line(a.age)),h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},prompt(m,wish,id).text)),area)
    status('Needs you','Which AI do you use?')
  }
  direct({editor,controls,leave,status:t=>{connection=t;update()},preview:(m,plan,done)=>{
    remember(plan.lines.join(', '));display(begin(add(h('div',{class:'ai-turn'}))),m,plan,done)
  },stop})
  update();leave.push(stop)
  return {offer,paste:s=>{if(active)active(s);else add(line('Start with Ask an AI, then bring the answer back to that request.'))}}
}
