import { validateRange, makeCaptions, suggestZooms, proposeLevels, proposeCuts, cutOps } from './proposals.js';

// Copies of the two JSON files for the offline single-page build.
function freeze(x) {
  for (const v of Object.values(x)) if (v && typeof v === 'object') freeze(v);
  return Object.freeze(x);
}
export const whiteBar = freeze({"version":1,"id":"white-bar","name":"White bar","picture":{"width":1080,"height":1920,"fps":60},"layout":{"seam":608,"barY":608,"barHeight":224},"captions":{"mode":"group","style":"white-bar","safeMargin":0.1111111111111111,"maxWords":3,"maxChars":18,"font":"Arimo","size":80,"weight":700,"y":1000,"strokeWidth":11,"uppercase":false},"cuts":{"minPause":0.32,"keepPause":0.2},"sound":{"targetLufs":-14,"peakDb":-1,"musicBelow":15,"effectBelow":8},"lengthMin":8,"lengthLimit":15});
export const movingLine = freeze({"version":1,"id":"moving-line","name":"Moving line","picture":{"width":1440,"height":1920,"fps":60},"layout":{"seam":960,"barY":947,"barHeight":26},"captions":{"mode":"group","style":"moving-line","safeMargin":0.1111111111111111,"maxWords":7,"maxChars":25,"font":"Montserrat","size":75,"weight":800,"y":960,"strokeWidth":0,"uppercase":true},"cuts":{"minPause":0.4,"keepPause":0.24},"sound":{"targetLufs":-14,"peakDb":-1,"musicBelow":12,"effectBelow":8},"lengthMin":24,"lengthLimit":30});
export const formats = freeze([whiteBar,movingLine]);

const range = (v,min,max) => Number.isFinite(v) && v >= min && v <= max;
export function checkFormat(format) {
  const errors = [];
  const template = formats.find(f => f.id === format?.id);
  if (!template) return {ok:false,errors:['Choose White bar or Moving line.']};
  // Only known data fields are allowed. Never copy arbitrary format fields into operations.
  function shape(x,sample,path) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) { errors.push('Missing '+path); return; }
    if (Object.keys(x).some(k => !Object.hasOwn(sample,k))) errors.push('Unknown field in '+path);
    for (const [key,value] of Object.entries(sample)) {
      if (!Object.hasOwn(x,key) || typeof x[key] !== typeof value) errors.push('Check '+path+' '+key);
      else if (typeof value === 'object') shape(x[key],value,key);
      else if (!['maxChars','maxWords','minPause','keepPause','musicBelow','effectBelow','lengthMin','lengthLimit','mode'].includes(key)
          && x[key] !== value) errors.push('Check '+path+' '+key);
    }
  }
  shape(format,template,'format');
  if (!errors.length) {
    const {captions:c,cuts,sound,lengthMin,lengthLimit} = format;
    if (!['word','group'].includes(c.mode) || !Number.isInteger(c.maxWords) || !range(c.maxWords,1,template.captions.maxWords) ||
        !Number.isInteger(c.maxChars) || !range(c.maxChars,1,50)) errors.push('Check caption length.');
    if (!range(cuts.minPause,0.1,60) || !range(cuts.keepPause,0,cuts.minPause)) errors.push('Check the pause lengths.');
    if (!range(sound.musicBelow,9,30) || !range(sound.effectBelow,6,30)) errors.push('Check music and effect levels.');
    if (!range(lengthMin,0,3600) || !range(lengthLimit,Math.max(0.1,lengthMin),3600)) errors.push('Check the clip length.');
  }
  return {ok:!errors.length,errors};
}

// Largest rectangle of the right aspect within each free area. Prefer centre gameplay on ties.
function fit(area,aspect) {
  const w = Math.min(area.w,area.h*aspect), h = Math.min(area.h,w/aspect);
  return {x:area.x+(area.w-w)/2,y:area.y+(area.h-h)/2,w,h};
}
function gameCrop(box,aspect) {
  const right = box.x+box.w, bottom = box.y+box.h;
  const choices = [
    {x:0,y:0,w:box.x,h:1},{x:right,y:0,w:1-right,h:1},
    {x:0,y:0,w:1,h:box.y},{x:0,y:bottom,w:1,h:1-bottom}
  ].map(area => {
    const crop = fit(area,aspect);
    crop.x = Math.max(area.x,Math.min(area.x+area.w-crop.w,(1-crop.w)/2));
    crop.y = Math.max(area.y,Math.min(area.y+area.h-crop.h,(1-crop.h)/2));
    return crop;
  });
  const best = choices.sort((a,b) => b.w*b.h-a.w*a.h)[0];
  if (Math.min(best.w,best.h) < 0.02) throw Error('Mark just the camera corner.');
  return best;
}

function layoutFor({face,sourceWidth=1920,sourceHeight=1080,setup='',id},format) {
  const {width,height,fps} = format.picture, {seam,barY,barHeight} = format.layout;
  if (!range(sourceWidth,1,65536) || !range(sourceHeight,1,65536)) throw Error('Check the video size.');
  if (face && (![face.x,face.y].every(x => range(x,0,1)) || ![face.w,face.h].every(x => range(x,0.001,1)) ||
      face.x+face.w > 1.0000001 || face.y+face.h > 1.0000001)) throw Error('Mark the camera inside the picture.');
  if (typeof setup !== 'string' || setup.length > 120 || setup.split('\n').length > 2) throw Error('Keep the line on the bar to one or two short rows.');
  const aspect = sourceWidth/sourceHeight, c = format.captions;
  return {
    id:format.id,clipId:id ?? null,width,height,fps,
    face:{x:0,y:0,w:width,h:seam,crop:face ? fit(face,width/seam/aspect) : null},
    game:{x:0,y:seam,w:width,h:height-seam,crop:face ? gameCrop(face,width/(height-seam)/aspect) : null},
    bar:{x:0,y:barY,w:width,h:barHeight,fill:'#ffffff'},
    setup:format.id === 'white-bar' ? {text:setup.trim(),x:540,y:720,size:56,maxWidth:840,font:'Nunito',weight:800,fill:'#000000'} : null,
    captionStyle:{mode:c.mode === 'word' ? 'one' : format.id === 'moving-line' ? 'reveal' : 'block',font:c.font,weight:c.weight,size:c.size,x:width/2,y:c.y,maxWidth:Math.round(width*(1-2*c.safeMargin))-2*c.strokeWidth,
      fill:'#ffffff',stroke:'#000000',strokeWidth:c.strokeWidth,uppercase:c.uppercase,align:'center',anchor:'center',group:c.maxWords,glow:format.id === 'moving-line'}
  };
}

export function planFormat(input,format) {
  if (typeof format === 'string') format = formats.find(f => f.id === format);
  const check = checkFormat(format);
  if (!check.ok) throw Error(check.errors[0]);
  const {start,end,words=[],silences=[],moments=[],levels=[]} = input;
  validateRange(start,end);
  const layout = layoutFor(input,format);
  const captions = makeCaptions(words,format.captions);
  if (words.some(w => w.start < start || w.end > end)) throw Error('Select words inside this clip.');
  const cuts = proposeCuts(silences,words,start,end,format.cuts);
  const sound = proposeLevels(levels,format.sound);
  const ops = [{type:'canvas',width:layout.width,height:layout.height,fps:layout.fps}];
  if (input.face) {
    const {x,y,w,h} = input.face;
    ops.push({type:'layout',mode:format.id,face:{x,y,w,h}});
  } else if (format.id === 'white-bar') ops.push({type:'layout',mode:format.id});
  if (layout.setup?.text) ops.push({type:'addText',part:'bar',at:start,dur:end-start,...layout.setup,anchor:'center',align:'center',strokeWidth:0});
  for (let i = 0; i < captions.length; i += 5000) {
    const items = captions.slice(i,i+5000).map(({start,end,text,words}) => ({start,end,text,words:words.map(w => [w.start,w.text,w.end])}));
    ops.push({type:'addCaptions',captions:items,style:layout.captionStyle});
  }
  for (const x of sound.clips) if (x.role !== 'mix' && x.peakDb !== null) ops.push({type:'clipSound',id:x.id,gain:x.gainDb});
  ops.push(...cutOps(cuts));
  const duration = end-start-cuts.reduce((n,c) => n+c.end-c.start,0);
  const zooms = suggestZooms(words,moments).filter(z => z.time >= start && z.time+z.length <= end);
  return {ops,layout,captions,cuts,zooms,levels:sound,lengthLimit:format.lengthLimit,overLimit:duration>format.lengthLimit,underLimit:duration<format.lengthMin};
}
