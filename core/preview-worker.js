// One decoder feeds both crops, always on the same source frame. No network.
import { openMp4, openPictures } from '../local/video-file.js';
import { sourceTime } from './draw.js';
let wanted = 0, next = 0, busy = false, reader, rows, fps, last, surface, g, W, H, scale;
async function pump() {
  if (busy || !reader) return;
  busy = true;
  try {
    while (next < Math.min(last,wanted+60)) {
      next = Math.max(next,wanted);
      const index = next++, clips = rows.map(row=>row.find(c=>index>=c.f0&&index<c.f1)).filter(Boolean);
      const c=clips[0];
      if(!c || clips.some(x=>x.src!==c.src||x.in!==c.in||x.f0!==c.f0))throw Error('layout');
      const time=sourceTime(c,(index-c.f0+.5)/fps,0);
      const f=await reader.at(time);
      if(index<wanted-1)continue;
      const sw=f.displayWidth,sh=f.displayHeight;
      if(!sw||!sh)throw Error('frame');
      if(!await small(f,clips)){
      g.setTransform(scale,0,0,scale,0,0);
      g.fillStyle='#000';g.fillRect(0,0,W,H);
      for(const v of clips) {
        const w=v.w??W,h=v.h??H,x=(v.x??W/2)-w/2,y=(v.y??H/2)-h/2;
        const cr=v.crop||{l:0,t:0,r:0,b:0},cw=sw*(1-cr.l-cr.r),ch=sh*(1-cr.t-cr.b);
        const k=Math.max(w/cw,h/ch),a=w/k,b=h/k;
        g.drawImage(f,sw*cr.l+(cw-a)/2,sh*cr.t+(ch-b)/2,a,b,x,y,w,h);
      }
      }
      const bitmap=surface.transferToImageBitmap();
      postMessage({index,bitmap,source:f.timestamp/1e6,at:c.start+f.timestamp/1e6-c.in},[bitmap]);
    }
  }catch{postMessage({failed:true});reader?.close();reader=null}
  finally{busy=false}
}
onmessage=async ({data:d})=>{
  if(d.file){
    try{
      const t=(await openMp4(d.file))?.video;
      if(!t?.simple||t.turn||t.reflect||!t.codec)throw Error('format');
      reader=await openPictures({file:d.file});
      ({rows,fps,last,W,H,scale}=d);wanted=next=d.start;
      surface=new OffscreenCanvas(Math.round(W*scale),Math.round(H*scale));
      g=surface.getContext('2d',{alpha:false});g.imageSmoothingQuality='low';
    }catch{postMessage({failed:true});return}
  }else wanted=Math.max(wanted,d.frame);
  pump();
};

// Downsample before converting color. For ordinary SDR 4:2:0 only.
// Native canvas conversion remains the fallback for other formats.
let bytes, mapping, lastCrop;
async function small(f,clips) {
  const fmt=f.format,cs=f.colorSpace;
  if(!['I420','NV12'].includes(fmt) || !['bt709','bt470bg','smpte170m',null].includes(cs.matrix) ||
     cs.fullRange || ![null,'bt709','smpte170m','iec61966-2-1'].includes(cs.transfer))return false;
  const n=f.allocationSize();
  if(!bytes||bytes.length!==n)bytes=new Uint8Array(n);
  const layout=await f.copyTo(bytes),sw=f.visibleRect.width,sh=f.visibleRect.height;
  const w=surface.width,h=surface.height,uv=fmt==='NV12',L=layout[0],U=layout[1],V=uv?U:layout[2];
  const key=JSON.stringify([clips.map(c=>[c.crop,c.x,c.y,c.w,c.h]),sw,sh,layout]);
  if(lastCrop!==key){
    lastCrop=key;mapping=new Int32Array(w*h*3);mapping.fill(-1);
    for(const c of clips){
      const bw=c.w??W,bh=c.h??H,x=(c.x??W/2)-bw/2,y=(c.y??H/2)-bh/2;
      const cr=c.crop||{l:0,t:0,r:0,b:0},cw=sw*(1-cr.l-cr.r),ch=sh*(1-cr.t-cr.b);
      const k=Math.min(cw/bw,ch/bh),sx=sw*cr.l+(cw-bw*k)/2,sy=sh*cr.t+(ch-bh*k)/2;
      const left=Math.max(0,Math.round(x*scale)),right=Math.min(w,Math.round((x+bw)*scale));
      for(let j=Math.max(0,Math.round(y*scale));j<Math.min(h,Math.round((y+bh)*scale));j++){
        const b=Math.min(sh-1,Math.max(0,Math.floor(sy+((j+.5)/scale-y)*k)));
        for(let i=left;i<right;i++){
          const a=Math.min(sw-1,Math.max(0,Math.floor(sx+((i+.5)/scale-x)*k)));
          const m=(j*w+i)*3,off=(a>>1)*(uv?2:1);
          mapping[m]=L.offset+b*L.stride+a;
          mapping[m+1]=U.offset+(b>>1)*U.stride+off;
          mapping[m+2]=V.offset+(b>>1)*V.stride+off+(uv?1:0);
        }
      }
    }
  }
  const dest=new ImageData(w,h),out=dest.data,hd=cs.matrix==='bt709';
  const rv=hd?459:409,gu=hd?55:100,gv=hd?136:208,bu=hd?541:516;
  const src=bytes,map=mapping;
  for(let p=0,i=0;p<map.length;p+=3,i+=4){
    out[i+3]=255;if(map[p]<0)continue;
    const y=(src[map[p]]-16)*298+128,u=src[map[p+1]]-128,v=src[map[p+2]]-128;
    out[i]=(y+rv*v)>>8;out[i+1]=(y-gu*u-gv*v)>>8;out[i+2]=(y+bu*u)>>8;
  }
  g.putImageData(dest,0,0);return true;
}
