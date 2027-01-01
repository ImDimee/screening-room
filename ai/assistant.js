import {h,put} from '../view/ui.js'
import {AIS} from './ask.js'
import {material,prompt,parseAnswer,ticket,follow,review,commit,wrongRequest} from './exchange.js'
import {direct} from './direct.js'
import {wholeRequest,planWhole} from './whole.js'
import {makeReady} from './ready.js'

const button=(text,onclick)=>h('button',{type:'button',class:'ai-maker',onclick},text)
const main=(text,onclick)=>h('button',{type:'button',class:'btn main',onclick},text)
const line=text=>h('p',null,text)
const quiet=text=>h('p',{class:'quiet'},text)
const number=(n,...what)=>h('li',null,h('b',null,String(n)),h('div',null,...what))
export function assistant({editor,root,add,down,copyNow,leave,input,fit}){
  let cancel=null,active=null,connection='Not connected',progress='Ready',asks=false
  const state=root.querySelector('.ai-state'),history=h('select',{'aria-label':'Earlier requests',class:'ai-maker'},h('option',{value:''},'Earlier requests'))
  const chats=new Map(),cache=new Map()
  const halt=button('Stop',()=>{forget();stop();if(root.classList.contains('busy'))root.querySelector('.ai-go').click()})
  halt.classList.add('ai-halt')
  // Quiet while nothing happens: no Stop without something to stop, no empty list of earlier requests.
  const update=()=>{state.textContent=[connection!=='Not connected'&&connection,progress!=='Ready'&&progress].filter(Boolean).join(', ');halt.hidden=!cancel;if(asks!==!!cancel){asks=!!cancel;globalThis.dispatchEvent?.(new CustomEvent('own-ai',{detail:asks}))};history.hidden=history.length<2}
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
    const skipped=plan.skipped??[],canApply=plan.undo||plan.ops?.length
    const list=h('ol',{class:'ai-plan'},plan.lines.map((t,i)=>h('li',null,skipped.includes(i)?h('strong',null,'Left out. '):null,t)))
    if(plan.groups){
      list.classList.add('ai-whole')
      put(list,h('li',null,h('strong',null,plan.lines[0])),plan.groups.map(([name,items])=>{
        const rows=items.map(line)
        return h('li',null,h('strong',null,name),' ',items.length?rows.slice(0,3):'None',
          items.length>3?h('details',null,h('summary',null,'Show '+(items.length-3)+' more'),rows.slice(3)):null)
      }))
    }
    // Put the editor's adjustments next to Apply, and repeat them only on success.
    const adjustments=()=>(plan.adjustments??[]).map(line)
    const note=plan.note?h('p',{class:'ai-note'},h('strong',null,'AI note. '),plan.note):null
    if(!canApply){
      status('Needs you',plan.empty?'No edits were suggested. Try asking for one specific change.':'Nothing changed. Check the edits below.')
      put(body,note,list,plan.tip&&line(plan.tip),button('Leave as is',stop));down();return
    }
    status('Needs you',skipped.length?'Only the changes marked for use will apply. One Undo takes them back.':'Check the changes. One Undo takes them back.')
    if(skipped.length)for(const [i,item] of [...list.children].entries())if(!skipped.includes(i))item.prepend(h('strong',null,'Use. '))
    put(body,note,list,plan.tip&&line(plan.tip),...adjustments(),h('div',{class:'ai-row'},main('Apply changes',async()=>{
      if(!live())return
      put(body);cancel=null;status('Working','Applying your changes…')
      try{
        await commit(editor,m,plan);done();body.append(...adjustments());status('Finished','Changes applied. Use Undo to take them back.')
      }catch(e){status('Needs you',e.message)}
    }),button('Leave as is',()=>{forget();stop()})));down()
  }
  // One press listens and writes the request. One press on an AI copies it and opens that AI. The answer comes back with one more.
  const first=button('Let my own AI make the first edit',()=>{
    if(root.classList.contains('busy'))return
    firstEdit()
  })
  async function firstEdit(again=null){
    if(!again)forget()
    const ctx=begin(add(h('div',{class:'ai-turn'}))),{body,status,live}=ctx
    const selected=h('textarea',{class:'ai-input',hidden:true,readonly:true,'aria-label':'Request to copy'})
    const copy=async text=>{
      if(!await copyNow(text)&&live()){selected.hidden=false;selected.value=text;selected.focus();selected.select();status('Needs you','Press Ctrl+C to copy the selected text.')}
    }
    let m,request,ready,phrases=null
    const control=new AbortController(),old=cancel
    cancel=()=>{control.abort();old?.()}
    const listening=f=>{if(live())status('Working','Listening to your voice…'+(f>0?' '+Math.floor(f*100)+'%':''))}
    try{
      if(!material(editor).clips.length)throw Error('Open a video first.')
      if(again){
        m={...material(editor),words:again.words};request=again.request
        status('Needs you','Your request is still waiting for the answer.');wait(again.ai);return
      }
      status('Working','Listening for the pauses…')
      const got=await makeReady(editor,{signal:control.signal,onListen:()=>listening(0),onProgress:listening})
      if(!live())return
      m=got.m;phrases=got.phrases;ready=Promise.resolve(got)
      if(got.fault)add(line(got.fault+' You can still mark a silent moment.'))
    }catch(e){if(live())status('Needs you',e.message);return}
    const note=h('input',{type:'text',class:'ai-input',maxlength:300,placeholder:'0:12 I hit him off the bridge','aria-label':'Optional moment and time'})
    const go=ai=>e=>{
      try{
        if(material(editor).stamp!==JSON.stringify(m.raw))throw Error('The project changed. Press "Let my own AI make the first edit" again.')
        request=wholeRequest(m,note.value.trim(),ticket(),phrases)
      }catch(x){e.preventDefault();status('Needs you',x.message);return}
      keep({kind:'first',ai:ai.id,request,words:m.words,stamp:m.stamp})
      copy(request.text);wait(ai.id);status('Needs you','Copied. Waiting for your '+ai.name+' answer.')
    }
    status('Needs you',m.words.length?'Ready. Which AI do you use?':'No words were heard. Type the moment and its time, then choose your AI.')
    put(body,line('Is there a moment that has to stay? Type its time (optional).'),note,
      h('div',{class:'ai-makers'},AIS.map(ai=>h('a',{class:'ai-maker',href:ai.url,target:'_blank',rel:'noopener noreferrer',title:ai.age,onclick:go(ai)},ai.name))),
      quiet('One press copies the request and opens that site. The AI reads the words, it does not see the picture. Check for private names first.'),
      quiet(AIS.map(ai=>ai.age).join(' ')))
    down()

    function wait(id){
      const ai=AIS.find(x=>x.id===id)??AIS[0],retry=h('div'),box=h('textarea',{class:'ai-input',rows:3,placeholder:'Or paste the answer here','aria-label':'Paste the answer here'})
      let paste=0
      const read=active=async value=>{
        const mine=++paste
        if(!live())return
        if(!value.trim()){put(retry);status('Needs you','Paste the complete answer from your AI.');return}
        // Without the video there is no face camera and no sound to look at, and the edit would be put together blind.
        if(editor.mainClips().some(c=>!editor.file(c.src))){status('Needs you','Your video is not open. Press Open my files again at the top, then use the answer.');return}
        ready??=makeReady(editor,{words:again.words})
        status('Working','Finding your face camera and the ends of words…');const {face,sound}=await ready,box=await face()
        if(mine!==paste||!live())return
        if(material(editor).stamp!==m.stamp){status('Needs you','Start a new first edit because the project changed.');return}
        try{display(ctx,m,planWhole(editor,m,request,value,box,sound),forget)}
        catch(e){
          if(e.name==='WrongRequest'){put(retry);status('Needs you',e.message);return}
          const message=e.message+' Return the full corrected JSON only for request '+request.id+'.'
          status('Needs you','Send this correction to the same '+ai.name+' chat.')
          put(retry,line(message),button('Copy correction',()=>copy(message)));down()
        }
      }
      box.oninput=()=>read(box.value)
      const take=main('Use the copied answer',async()=>{
        try{const value=await navigator.clipboard.readText();if(!value.trim())throw Error();read(value)}
        catch{if(live()){status('Needs you','Paste the answer in the box with Ctrl+V.');box.focus()}}
      })
      put(body,h('ol',{class:'ai-steps'},number(1,'Paste it into '+ai.name+' and send it.',selected),number(2,'Copy the whole answer.'),number(3,'Come back here.',take,box)),retry,
        h('div',{class:'ai-row'},button('Copy the request again',()=>copy(request.text)),button('Leave it',()=>{forget();stop()})),quiet(ai.age))
      down()
    }
  }
  // A request that waits for its answer outlives a reload of this page. It stays in this browser, for this project, for a day.
  const place='ai-waiting:'+editor.id
  function keep(value){try{localStorage.setItem(place,JSON.stringify({...value,at:Date.now()}))}catch{ /* no room: it works until the page is loaded again */ }}
  function forget(){try{localStorage.removeItem(place)}catch{ /* nothing was kept */ }}
  function resume(){
    let kept=null;try{kept=JSON.parse(localStorage.getItem(place))}catch{ /* unreadable */ }
    if(!kept)return true
    let m;try{m=material(editor);if(!m.clips.length)return false}catch{return false}
    if(!(Date.now()-kept.at<864e5)||kept.stamp!==m.stamp){forget();return true}
    if(kept.kind==='first'&&kept.request?.id&&Array.isArray(kept.words))firstEdit(kept)
    else if(kept.kind==='wish'&&kept.id)offer(kept.wish,add(h('div',{class:'ai-turn'},h('div',{class:'ai-said'},kept.wish))),kept)
    return true
  }
  if(!resume()){const off=editor.on?.('change',()=>{if(resume())off?.()});if(typeof off==='function')leave.push(off)}
  if(editor.parts)editor.parts.ownAi=()=>first.click()
  input.before(first)
  function offer(wish,turn,again=null){
    const ctx=begin(turn),{body,status,live}=ctx
    let m,id=again?.id??ticket()
    try{
      m=material(editor)
      if(!m.clips.length)throw Error('Open a video first.')
      prompt(m,wish,id)
    }catch(e){status('Needs you',e.message);return}
    remember(wish);if(!again)forget()
    const key=m.stamp+'\n'+wish
    const same=h('input',{type:'checkbox',checked:chats.size>0}),sizes=h('span'),makers=h('div',{class:'ai-makers'})
    const area=h('div'),selected=h('textarea',{class:'ai-input',hidden:true,readonly:true,'aria-label':'Request to copy'})
    const copy=text=>copyNow(text).then(ok=>{
      if(!ok&&live()){selected.hidden=false;selected.value=text;selected.focus();selected.select();status('Needs you','Press Ctrl+C to copy the selected request.',true)}
    })
    let revision=0
    async function show(answer,a,data){
      const rev=++revision
      status('Working','Checking every change…')
      try{
        const plan=await review(editor,m,answer.changes)
        if(material(editor).stamp!==m.stamp)throw Error('The project changed. Start a new request for this cut.')
        if(!live()||rev!==revision)return
        if(a)chats.set(a.id,data)
        if(cache.size>=8)cache.delete(cache.keys().next().value)
        cache.set(key,answer)
        display(ctx,m,{...plan,note:answer.note},forget)
      }catch(e){if(live()&&rev===revision)bad(e.message)}
    }
    function bad(t){
      revision++;status('Needs you',t)
      if(t===wrongRequest){put(retry);return}
      put(retry,button('Copy a follow-up',()=>copy(follow(id))),line('Paste this into the same chat and copy the corrected answer.'))}
    const retry=h('div');let open=null
    if(cache.has(key)){status('Working','Reusing the checked answer. Nothing to send.');show(cache.get(key));return}
    function draw(){
      put(makers);const lengths=[]
      for(const a of AIS){
        const previous=same.checked&&chats.get(a.id)
        if(same.checked&&!previous)continue
        const {text,data}=prompt(m,wish,id,previous)
        lengths.push(text.length)
        const choose=e=>{
          if(previous)e?.preventDefault()
          if(!live()||material(editor).stamp!==m.stamp){e?.preventDefault();status('Needs you','Ask again because the project changed.');return}
          const box=h('textarea',{class:'ai-input',rows:3,placeholder:'Or paste the answer here','aria-label':'Paste the answer here'})
          const read=value=>{
            if(!live()||!value.trim())return
            try{const changes=parseAnswer(value,id,again?.updateText??text);show(changes,a,data)}catch(err){bad(err.message)}
          }
          active=read
          box.oninput=()=>{
            if(!live())return
            if(box.value.trim())return read(box.value)
            revision++;put(retry);status('Needs you','Paste the complete answer from your AI.')
          }
          const take=main('Use clipboard answer',async()=>{
            try{const value=await navigator.clipboard.readText();if(!value.trim())throw Error();read(value)}
            catch{if(live()){status('Needs you','Paste the answer in the box with Ctrl+V.');box.focus()}}
          })
          if(e){keep({kind:'wish',ai:a.id,wish,id,stamp:m.stamp,...(previous?{updateText:text}:{})});copy(text)}
          put(body,h('ol',{class:'ai-steps'},number(1,previous?'Paste it into the same '+a.name+' chat and send it.':'Paste it into '+a.name+' and send it.',selected),number(2,'Copy the whole answer.'),number(3,'Come back here.',take,box)),retry,quiet(a.age))
          status('Needs you',(e?'Copied. Waiting':'Still waiting')+' for your '+a.name+' answer.')
        }
        const link=h('a',{class:'ai-maker',href:previous?'#':a.url,target:'_blank',rel:'noopener noreferrer',title:a.age,onclick:choose},a.name)
        makers.append(link);if(again?.ai===a.id)open=choose
      }
      sizes.textContent='Full project details. Copy size: '+Math.max(...lengths).toLocaleString()+' characters'+(same.checked?' at most':'')
    }
    same.onchange=draw;draw()
    put(body,makers,chats.size?h('label',{class:'ai-same'},same,' Go on in the same chat'):null,
      quiet('Check for names first. Choose a site to copy the request and open it. For the same chat, only the update is copied. Go back to that chat yourself.'),
      quiet(AIS.map(a=>a.age).join(' ')),
      h('details',{class:'ai-more'},h('summary',null,sizes),line(m.clips.length+' clips and '+m.words.length+' numbered caption words. Only clips have times.'),AIS.map(a=>line(a.age)),h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},prompt(m,wish,id).text)),area)
    status('Needs you','Which AI do you use?');open?.(null)
  }
  direct({editor,controls,leave,status:t=>{connection=t;update()},preview:(m,plan,done)=>{
    remember(plan.lines.join(', '));display(begin(add(h('div',{class:'ai-turn'}))),m,plan,done)
  },stop})
  update();leave.push(stop)
  return {offer,paste:s=>{if(active)active(s);else add(line('Start with Ask an AI, then bring the answer back to that request.'))}}
}
