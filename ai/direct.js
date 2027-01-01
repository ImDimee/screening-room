import {h} from '../view/ui.js'
import {FORMATS} from '../smart/formats3.js'
import {soundOnTimeline} from '../smart/timeline-sound.js'
import {material,wordList,review,formatPlan,ticket} from './exchange.js'
import {makeReady} from './ready.js'
import {wholeRequest,planWhole} from './whole.js'
const ports=[4791,47915,47916]
async function send(body,endpoint){
  const r=await fetch(endpoint,{method:'POST',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(4500)})
  if(!r.ok)throw Error()
  return r.json()
}
export async function pair(code,select=()=>{}){
  if(!/^[a-f0-9]{12}$/.test(code))throw Error()
  const utf=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',utf.encode(code),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  for(const port of ports){
    const endpoint='http://127.0.0.1:'+port+'/editor',nonce=crypto.randomUUID()
    const proof=async label=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,utf.encode(label+':'+location.origin+':'+nonce))),b=>b.toString(16).padStart(2,'0')).join('')
    try{
      const r=await send({action:'pair',nonce,proof:await proof('page')},endpoint)
      if(r.ack!==await proof('desktop')||!r.token)continue
      select(endpoint)
      return r.token
    }catch{}
  }
  throw Error()
}
export function direct({editor,controls,leave,status,preview,stop}){
  let endpoint,token=null,generation=0,timer,listed,last,first=null      // first: the whole edit that is asked for
  const words=h('input',{type:'checkbox',checked:true})
  const code=h('input',{class:'ai-input',placeholder:'Pairing code',autocomplete:'off',maxlength:12,'aria-label':'Claude pairing code'})
  const explain=h('p',{role:'status'})
  const connect=h('button',{type:'button',class:'ai-maker'},'Pair')
  const block=h('details',{class:'ai-more'},h('summary',null,'Connect Claude'),
    h('p',null,'For the Claude app on your computer, age 18+. Do this once: get the file, open it and press Install in Claude.'),
    h('a',{href:'./connect/screening-room.mcpb',download:'screening-room.mcpb',class:'ai-maker'},'Get the file for Claude'),
    h('p',null,'Then say this to Claude: "Connect my editor and make the first edit." Type the code it gives you here. Your browser may ask for local network access. You look at every edit here before it counts.'),
    h('label',null,words,' Claude may read the words of this video'),h('p',null,'It needs them to choose what stays. It does not see the picture. Until you close this page.'),
    code,connect,explain)
  // Shown only for a try (?connect=1) until it has worked with a real account.
  if(new URLSearchParams(location.search).has('connect'))controls.append(block)
  function close(){
    generation++;clearTimeout(timer)
    if(token)send({action:'leave',token},endpoint).catch(()=>{})
    first?.control.abort();first=null;token=null;listed=null;last=null;connect.disabled=false;connect.textContent='Pair';code.hidden=false;status('Not connected')
  }
  leave.push(close)
  const off=editor.on?.('change',()=>{last=null})
  if(typeof off==='function')leave.push(off)
  // The whole first edit. Listening takes longer than a question may wait, so Claude is told to ask again.
  async function firstEdit(job,m){
    if(!words.checked)throw Object.assign(Error('The person has not allowed the words. Ask them to tick "Claude may read the words of this video".'),{tell:true})
    if(job.name==='first_edit_request'){
      if(first&&first.stamp!==m.stamp){first.control.abort();first=null}
      if(!first){
        const mine=first={stamp:m.stamp,control:new AbortController(),share:0}
        mine.work=makeReady(editor,{signal:mine.control.signal,onProgress:f=>{mine.share=f;if(first===mine)status('Listening for Claude '+Math.floor(f*100)+'%')}})
          .then(r=>{mine.ready=r;if(first===mine)status('Claude connected')},e=>{mine.fault=e.message})
      }
      await Promise.race([first?.work,new Promise(y=>setTimeout(y,3000))])
      if(!first||first.fault){const say=first?.fault||'Stopped.';first=null;throw Object.assign(Error(say),{tell:true})}
      if(!first.ready)return {wait:'The editor is still listening to the video ('+Math.floor(first.share*100)+' percent). Call first_edit_request again in about 15 seconds.'}
      const {ready}=first
      if(!ready.m.words.length)throw Object.assign(Error('No speech was heard'+(ready.fault?': '+ready.fault:'.')+' Use pick_format or make_edits.'),{tell:true})
      first.request??=wholeRequest(ready.m,'',ticket(),ready.phrases)
      return {request:first.request.text,then:'Call first_edit with that JSON object as "edit".'}
    }
    if(!first?.request||first.stamp!==m.stamp)throw Object.assign(Error('Call first_edit_request first.'),{tell:true})
    const {ready,request}=first
    try{return {from:ready.m,plan:planWhole(editor,ready.m,request,JSON.stringify(job.input.edit),await ready.face(),ready.sound)}}
    catch(e){throw Object.assign(Error(e.message+' Correct it and call first_edit again.'),{tell:true})}
  }
  async function handle(job,gen){
    let m=material(editor)
    if(job.name==='first_edit_request')return firstEdit(job,m)
    if(job.name==='list_clips'){
      listed=m.stamp
      return {listed:true,clips:m.clips}
    }
    if(job.name!=='first_edit'&&(!listed||listed!==m.stamp))throw Error('changed')
    if(job.name==='list_words'&&words.checked)return {words:wordList(m)}
    listed=null
    let plan
    if(job.name==='first_edit'){const r=await firstEdit(job,m);m=r.from;plan=r.plan}
    else if(job.name==='make_edits')plan=await review(editor,m,job.input.changes)
    else if(job.name==='pick_format'){
      const f=FORMATS.find(f=>f.id===job.input.format)
      if(!f||!words.checked&&(job.input.picks.keep?.length||job.input.picks.captionFixes?.length))throw Error()
      plan=formatPlan(editor,m,f,job.input.picks,null,await soundOnTimeline(editor).catch(()=>null))
    }else if(job.name==='undo_edit'&&last===m.stamp)plan={undo:true,lines:['Undo the last AI edit']}
    else throw Error()
    if(gen!==generation||m.stamp!==material(editor).stamp)throw Error('changed')
    preview(m,plan,()=>{last=plan.undo?null:material(editor).stamp})
    return {pending:'The person must review and apply in the editor. Do not claim it has been applied.'}
  }
  async function poll(gen,answer={}){
    if(gen!==generation)return
    try{
      if(answer.value?.words&&!words.checked)answer={reply:answer.reply,failed:true,value:'Permission revoked.'}
      const job=await send({action:'poll',token,words:words.checked,...answer},endpoint)
      if(gen!==generation)return
      if(job.key){
        let next
        try{next={reply:job.key,value:await handle(job,gen)}}
        catch(e){next={reply:job.key,failed:true,value:e.tell?e.message:e.message==='changed'?'Project changed. List clips again.':'Check word access, clip numbers and edits. No edits applied.'}}
        return poll(gen,next)
      }
      timer=setTimeout(()=>poll(gen),650)
    }catch{if(gen===generation){close();explain.textContent='Connection ended. Ask Claude for a fresh code.'}}
  }
  connect.onclick=async()=>{
    if(token){stop();close();explain.textContent='Disconnected.';return}
    const gen=++generation
    connect.disabled=true;status('Pairing')
    try{
      let matched
      const session=await pair(code.value.trim().toLowerCase(),url=>{matched=url})
      if(gen!==generation)return
      endpoint=matched;token=session;code.hidden=true;connect.disabled=false;connect.textContent='Disconnect';status('Claude connected')
      explain.textContent='Connected. Tell Claude what you want, or let it go on with the first edit.'
      poll(gen)
    }catch{if(gen===generation){close();explain.textContent='Could not pair. Check Claude Desktop and ask for a fresh code.'}}
    finally{code.value=''}
  }
}
