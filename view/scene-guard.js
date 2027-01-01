// Look at the picture before discarding a gap in speech. A brief change
// in the middle can be the only appearance of a subject.
export function changed(frames) {
  const base=frames[0];
  return frames.slice(1).some(frame => {
    let n=0;
    for (let i=0;i<base.length;i+=4) {
      if (Math.abs(frame[i]-base[i])+Math.abs(frame[i+1]-base[i+1])+Math.abs(frame[i+2]-base[i+2])>90) n++;
    }
    return n >= Math.min(24,base.length/4*.025);
  });
}

export async function protectScenes(editor, input, format, signal) {
  const cuts=format.plan(input).find(op=>op.type==='cutRanges')?.ranges ?? [];
  // Test the gap before phrase padding, inward rounding and minimum-piece rules.
  const gaps=[];
  let edge=0;
  for (const w of [...input.words,{start:input.media.duration,end:input.media.duration}]) {
    const to=w.onset ?? w.start;
    if (to-edge>=.8-1e-6 && cuts.some(([a,b])=>a<to && b>edge)) gaps.push([edge,to]);
    edge=Math.max(edge,w.finish ?? w.end);
  }
  if (!gaps.length) return [];
  const clips=editor.mainClips(), clip=clips[0], file=clips.length===1 && editor.file(clip.src);
  if (!file || typeof file==='string') return gaps;
  const v=document.createElement('video'), canvas=document.createElement('canvas');
  canvas.width=64; canvas.height=36;
  const ctx=canvas.getContext('2d',{willReadFrequently:true}), url=URL.createObjectURL(file);
  const wait=event=>new Promise((resolve,reject)=>{
    const finish=e=>{
      clearTimeout(timer); v.removeEventListener(event,finish); v.removeEventListener('error',finish);
      signal.removeEventListener('abort',finish);
      if(e?.type===event) resolve(); else reject(Error('Picture unavailable'));
    };
    const timer=setTimeout(finish,1800);
    v.addEventListener(event,finish); v.addEventListener('error',finish); signal.addEventListener('abort',finish);
  });
  try {
    v.muted=true; v.preload='auto'; v.src=url; await wait('loadedmetadata');
    const keep=[], until=performance.now()+6000;
    for (const pair of gaps) {
      const [a,b]=pair, frames=[];
      if (b-a>5 || performance.now()>until) { keep.push(pair); continue; }
      const steps=Math.ceil((b-a)*input.media.fps);
      for (let i=0;i<steps;i++) {
        signal.throwIfAborted();
        if (performance.now()>until) { keep.push(pair); break; }
        v.currentTime=(clip.in??0)+(a+(b-a)*i/steps-(clip.start??0))*(clip.speed??1);
        await wait('seeked');
        ctx.drawImage(v,0,0,64,36);
        frames.push(ctx.getImageData(0,0,64,36).data);
        if (frames.length>1 && changed([frames[0],frames.pop()])) { keep.push(pair); break; }
      }
    }
    return keep;
  } catch { signal.throwIfAborted(); return gaps; }
  finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
