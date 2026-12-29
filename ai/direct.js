import {h} from '../view/ui.js'
import {FORMATS} from '../smart/formats3.js'
import {material,wordList,review,formatPlan} from './exchange.js'
const ports=[4791,47915,47916]
const grants=new Set()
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
  let endpoint,token=null,generation=0,timer,listed,last
  const words=h('input',{type:'checkbox',checked:!!editor.id&&grants.has(editor.id)})
  words.onchange=()=>{if(editor.id){if(words.checked)grants.add(editor.id);else grants.delete(editor.id)}}
  const code=h('input',{class:'ai-input',placeholder:'Pairing code',autocomplete:'off',maxlength:12,'aria-label':'Claude pairing code'})
  const explain=h('p',{role:'status'})
  const connect=h('button',{type:'button',class:'ai-maker'},'Pair')
  const block=h('details',{class:'ai-more'},h('summary',null,'Connect Claude'),
    h('p',null,'Claude Desktop, age 18+. Open the extension file and confirm in Claude. Stop if you see a security warning.'),
    h('a',{href:'./connect/screening-room.mcpb',download:'screening-room.mcpb',class:'ai-maker'},'Get Claude extension'),
    h('p',null,'Ask Claude to pair the editor. Enter its code here within two minutes. Your browser may ask for local network access. Pairing shares clip numbers and times. You review edits here.'),
    h('label',null,words,' Let it read the words'),h('p',null,'This sends timed speech captions to the AI company on request. Times may be approximate. For this project until you close this page.'),
    code,connect,explain)
  // Shown only for a try (?connect=1) until it has worked with a real account.
  if(new URLSearchParams(location.search).has('connect'))controls.append(block)
  function close(){
    generation++;clearTimeout(timer)
    if(token)send({action:'leave',token},endpoint).catch(()=>{})
    token=null;listed=null;last=null;connect.disabled=false;connect.textContent='Pair';code.hidden=false;status('Not connected')
  }
  leave.push(close)
  const off=editor.on?.('change',()=>{last=null})
  if(typeof off==='function')leave.push(off)
  async function handle(job,gen){
    const m=material(editor)
    if(job.name==='list_clips'){
      listed=m.stamp
      return {listed:true,clips:m.clips}
    }
    if(!listed||listed!==m.stamp)throw Error('changed')
    if(job.name==='list_words'&&words.checked)return {words:wordList(m)}
    listed=null
    let plan
    if(job.name==='make_edits')plan=await review(editor,m,job.input.changes)
    else if(job.name==='pick_format'){
      const f=FORMATS.find(f=>f.id===job.input.format)
      if(!f||!words.checked&&(job.input.picks.keep?.length||job.input.picks.captionFixes?.length))throw Error()
      plan=formatPlan(editor,m,f,job.input.picks)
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
        catch(e){next={reply:job.key,failed:true,value:e.message==='changed'?'Project changed. List clips again.':'Check word access, clip numbers and edits. No edits applied.'}}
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
      explain.textContent='Ask Claude to list the clips first. Refresh its tools if needed.'
      poll(gen)
    }catch{if(gen===generation){close();explain.textContent='Could not pair. Check Claude Desktop and ask for a fresh code.'}}
    finally{code.value=''}
  }
}
