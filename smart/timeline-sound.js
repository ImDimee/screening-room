import {waveOf} from '../local/video-file.js'

// The sound of the main picture as it lies on the timeline, the loudest sample per 5 ms. Never longer than the video, or the last
// word would end after it.
export async function soundOnTimeline(editor){
  const out=new Float32Array(Math.floor(editor.duration()*200+1e-6))
  for(const c of editor.mainClips()){
    if(c.audio===false||c.muted||editor.info(c.src)?.hasAudio===false)continue
    const speed=c.speed>0?c.speed:1,wave=await waveOf(editor.file(c.src),c.in||0,c.dur*speed),first=Math.round(c.start*200)
    for(let i=0;i<c.dur*200&&first+i<out.length;i++)out[first+i]=Math.max(out[first+i],wave[Math.floor(i*speed)]||0)
  }
  return out
}
