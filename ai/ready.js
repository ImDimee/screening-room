// What an AI needs before it can make a whole edit: the words with times that fit the sound, the pauses and the face camera.
import {look} from '../view/camera.js'
import {canListen,hearWords} from '../view/words.js'
import {soundOnTimeline} from '../smart/timeline-sound.js'
import {fillerAt} from '../smart/tidy.js'
import {material} from './exchange.js'
import {fitPhrases} from './whole.js'

/** `m` with heard words when the project has none. `fault` says why there are none. With `words` these count and
 *  nothing is heard again. It never changes the project. */
export async function makeReady(editor,{signal,onProgress=()=>{},onListen=()=>{},words=null}={}){
  let m=material(editor),face=null,sound=null,fault=''
  if(!m.clips.length)throw Error('Open a video first.')
  // The same camera finder the ready-made styles use. Only a sure answer moves the layout.
  const found=new Promise(done=>look({editor},k=>{face=k?.sure?k.box:null;done()}))
  const listened=soundOnTimeline(editor).then(s=>{sound=s},()=>{})      // without its sound the word times count, as before
  if(words)m={...m,words}
  else if(!m.words.length&&canListen({editor})){
    onListen()
    try{
      const long=editor.duration(),heard=await hearWords({editor},{signal,onProgress})
      m={...m,words:heard.filter((w,i)=>w.start<long&&!fillerAt(w,i,heard)).map(w=>({word:w.word,start:w.start,end:Math.min(long,Math.max(w.start+.05,w.end))}))}
    }catch(e){fault=e.message}
  }
  await listened
  if(words)return {m,phrases:null,sound,fault,face:async()=>{await found;return face}}
  const fit=fitPhrases(m.words,sound)
  return {m:{...m,words:fit.words},phrases:fit.phrases,sound,fault,face:async()=>{await found;return face}}
}
