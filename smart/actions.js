import { analyzeAudio } from './audio.js';
import { protectedPauses } from './quiet.js';
import { localTranscript } from './local-speech.js';
import { fitWords, audibleSpans } from './timing.js';
import { cutOps, keepPieces, makeCaptions, proposeLevels, suggestZooms } from './proposals.js';
import { formats, planFormat } from './formats.js';

export const FORMATS = formats.map(f => ({
  id:f.id,name:f.name,...f.picture,needsFace:true,
  about:f.id === 'white-bar' ? 'Face above the game, with your line on a white bar.' : 'Face and game in equal halves, with words on the line.',
  hint:f.id === 'white-bar' ? 'Write one line for the bar.' : 'Mark the camera corner.'
}));

function snapshot(editor) {
  const value = editor.project();
  return value.comp ?? value.raw ?? value;
}

function allClips(project) {
  return (project.tracks ?? []).flatMap(t => (t.clips ?? []).map(c => ({...c,muted:!!(c.muted || t.muted)})));
}

function targetClips(editor,all,action) {
  const selection = new Set(editor.selection());
  if (selection.size) {
    const chosen = all.filter(c => selection.has(c.id) && ['video','audio'].includes(c.type));
    if (chosen.length) return chosen;
    if (action !== 'captions') throw Error('Select a clip with sound.');
  }
  return editor.mainClips();
}

function timedWords(all) {
  const words = [];
  for (const c of all) if (c.type === 'text' && Array.isArray(c.words)) {
    for (const w of c.words) {
      const word = Array.isArray(w) ? {start:c.start+w[0],text:w[1],end:c.start+w[2]} : w;
      if (Number.isFinite(word?.start) && word.end > word.start) words.push(word);
    }
  }
  return words.sort((a,b) => a.start-b.start);
}

function touches(a,b) { return a.start < b.start+b.dur && b.start < a.start+a.dur; }

async function scan(editor,clips,all,options,action) {
  const words = [...timedWords(all),...(options.words ?? [])].sort((a,b) => a.start-b.start);
  const cuts = [], moments = [], levels = [], spans = [];
  const total = clips.reduce((n,c) => n+c.dur,0);
  let done = 0;
  for (const clip of clips) {
    options.signal?.throwIfAborted();
    const speed = clip.speed ?? clip.rate ?? 1, start = clip.in ?? 0;
    const file = editor.file(clip.src);
    if (!file || editor.info(clip.src)?.hasAudio === false) throw Error('Choose a clip with sound and open its file.');
    const end = start+clip.dur*speed;
    const local = t => start+(t-clip.start)*speed;
    const absolute = t => clip.start+(t-start)/speed;
    const protect = words.filter(w => w.end > clip.start && w.start < clip.start+clip.dur)
      .map(w => ({start:Math.max(start,local(w.start)),end:Math.min(end,local(w.end))}));
    const result = await analyzeAudio({file,start,end,words:protect},{
      ...options,onProgress:f => options.onProgress?.((done+f*clip.dur)/total)
    });
    if (action === 'captions') {
      for (const [a,b] of audibleSpans(result.audioStart,result.audioEnd,result.silences))
        spans.push([Math.max(clip.start,absolute(a)),Math.min(clip.start+clip.dur,absolute(b))]);
    }
    done += clip.dur;
    const pauses = action === 'silences' ? protectedPauses(result.silences.map(q => [q.start,q.end]),
      result.audioStart,result.audioEnd,protect,options) : result.cuts;
    const mapped = pauses.map(c => ({start:absolute(c.start),end:absolute(c.end)}));
    const fps = editor.size?.()?.fps ?? 24, finish = clip.start+clip.dur;
    const safe = keepPieces(mapped,clip.start,finish,fps);
    // A short piece left by an earlier edit can go only if we measured the
    // whole piece, every sample is zero, and rounding cannot touch a neighbour.
    const onFrame = t => Math.abs(t*fps-Math.round(t*fps)) < 0.0001;
    if (clip.dur < 0.30 && clip.dur >= 1/fps && !protect.length && result.peakDb === null &&
        Math.abs(start-result.audioStart) < 0.000001 && Math.abs(end-result.audioEnd) < 0.000001 &&
        onFrame(clip.start) && onFrame(finish) && clips.some(other => other.dur >= 0.30))
      safe.push({start:clip.start,end:finish});
    for (const c of safe) {
      const a = c.start, b = c.end;
      // A ripple edit affects all tracks. Never remove other unmeasured audio.
      const blocked = all.some(other => other.id !== clip.id && !other.muted &&
        (other.type === 'audio' || other.type === 'video' && other.audio !== false) &&
        touches(other,{start:a,dur:b-a}));
      if (!blocked) cuts.push({start:a,end:b});
    }
    for (const m of result.moments) moments.push({...m,start:absolute(m.start),end:absolute(m.end)});
    levels.push({id:clip.id,role:options.role ?? 'voice',lufs:result.lufs,peakDb:result.peakDb});
  }
  if (!clips.length) throw Error('Choose a clip with sound.');
  return {cuts:cuts.sort((a,b) => a.start-b.start),moments:moments.sort((a,b) => a.start-b.start),levels,spans:spans.sort((a,b) => a[0]-b[0])};
}

async function commit(editor,initial,ops,options,label) {
  options.signal?.throwIfAborted();
  if (initial !== JSON.stringify(snapshot(editor))) throw Error('The edit changed during the scan. Try again.');
  if (!ops.length) return {ok:false,error:'Nothing to change.'};
  if (ops.length > 500) throw Error('Select a shorter section.');
  return editor.edit(ops,{by:options.by ?? 'Editor',label});
}

/** A layout is only place and size: no piece gets shorter, moves or goes away, and the sound stays as it is. Cutting pauses is
 *  its own button in Quick. `options.more`: changes that belong to it (such as the place of the captions), in the same undo step. */
export async function applyFormat(editor,id,options={}) {
  try {
    const format = formats.find(x => x.id === id);
    if (!format) throw Error('Choose a format.');
    if (!options.face && id !== 'white-bar') throw Error('Mark the camera corner first.');
    const initial = JSON.stringify(snapshot(editor));
    const {width,height} = editor.info(editor.mainClips()[0]?.src) ?? {};
    const {ops} = planFormat({start:0,end:editor.duration(),words:options.words ?? [],face:options.face,
      setup:options.text ?? options.setup ?? '',sourceWidth:width,sourceHeight:height},format);
    const PLACES = ['canvas','layout','addText','addCaptions'];
    const only = ops.filter(o => PLACES.includes(o.type)).map(o => o.type === 'canvas' ? {type:'canvas',width:o.width,height:o.height} : o);
    return await commit(editor,initial,[...only,...(options.more ?? [])],options,format.name);
  } catch (error) { return {ok:false,error:error.message}; }
}

export async function runSmart(editor,action,options={}) {
  try {
    const project = snapshot(editor), initial = JSON.stringify(project), all = allClips(project);
    const clips = targetClips(editor,all,action);
    let ops, label, summary = '';
    if (action === 'captions') {
      let words = options.words ?? timedWords(all);
      const transcript = options.transcript ?? (typeof words === 'string' ? words : null);
      if (options.localSpeech) {
        if (clips.length !== 1) throw Error('Select one clip for local speech.');
        const clip = clips[0], start = clip.in ?? 0, speed = clip.speed ?? clip.rate ?? 1;
        const source = {file:editor.file(clip.src),start,end:start+clip.dur*speed};
        const {transcript:text,measured} = await localTranscript(analyzeAudio,source,options);
        const at = t => Math.max(clip.start,Math.min(clip.start+clip.dur,clip.start+(t-start)/speed));
        const spans = audibleSpans(measured.audioStart,measured.audioEnd,measured.silences).map(([a,b]) => [at(a),at(b)]);
        words = fitWords(text,spans);
        summary = 'Check the local English transcript and timing.';
      } else if (transcript != null) {
        const {spans} = await scan(editor,clips,all,{...options,words:[],minPause:0.1,keepPause:0.1},'captions');
        words = fitWords(transcript,spans);
        summary = 'Times follow the sound. Check the words against the clip.';
      }
      if (!words.length) throw Error('Choose a timed words file first.');
      if (words.some(w => w.end > editor.duration())) throw Error('Some words are past the end of the timeline.');
      const layout = all.some(c => c.part === 'line') ? 'moving-line' : all.some(c => c.part === 'bar') ? 'white-bar' : null;
      const format = formats.find(x => x.id === (project.layout?.mode ?? project.layout ?? layout));
      const mode = options.mode ?? 'group';
      if (format && !options.cues) {
        const custom = {...format,captions:{...format.captions,mode,maxWords:3}};
        ops = planFormat({start:0,end:editor.duration(),words},custom).ops.filter(o => o.type === 'addCaptions');
      } else {
        // A subtitle is already a complete caption. Its words share the cue's interval.
        const captions = options.cues ? words.map(({start,end,text}) => {
          const tokens = text.split(/\s+/);
          if (text.length > 5000 || tokens.some(t => t.length > 200)) throw Error('Check the caption words.');
          return {start,end,text,words:tokens.map(t => [start,t,end])};
        }) : makeCaptions(words,{mode,maxWords:3}).map(({text,start,end,words}) =>
          ({text,start,end,words:words.map(w => [w.start,w.text,w.end])}));
        const {width,height} = editor.size();
        ops = [];
        for (let i = 0; i < captions.length; i+=5000) ops.push({type:'addCaptions',captions:captions.slice(i,i+5000),
          style:{mode:mode === 'word' ? 'one' : 'block',x:width/2,y:Math.round(height*0.68),maxWidth:Math.floor(width*0.74),fill:'#ffffff'}});
      }
      // Written again: the captions made from words before give way, in the piece they are for. Words added by hand stay.
      const mains = editor.mainClips(), whole = mains.every(m => clips.some(c => c.id === m.id));
      if (options.replace && ops[0]) ops[0] = {...ops[0],replace:whole ? true : [Math.min(...clips.map(c => c.start)),Math.max(...clips.map(c => c.start+c.dur))]};
      if (ops.length) ops.push(...(options.more ?? []));
      label = 'Add captions';
    } else {
      const {cuts,moments,levels} = await scan(editor,clips,all,options,action);
      if (action === 'silences') {
        if (!cuts.length) throw Error('No clear quiet parts to cut. Other sound tracks are protected.');
        ops = cutOps(cuts);
        label = 'Cut '+cuts.length+(cuts.length === 1 ? ' quiet part' : ' quiet parts');
        summary = 'Shortened by '+cuts.reduce((n,c) => n+c.end-c.start,0).toFixed(2)+' seconds.';
      } else if (action === 'zooms') {
        ops = suggestZooms(options.words ?? timedWords(all),moments)
          .filter(z => clips.some(c => c.start <= z.time && z.time+z.length <= c.start+c.dur))
          .map(z => ({type:'addZoom',at:z.time,dur:z.length,amount:z.strength}));
        if (!ops.length) throw Error('No strong accents found.');
        label = 'Add '+ops.length+(ops.length === 1 ? ' zoom' : ' zooms');
      } else if (action === 'levels') {
        const proposals = proposeLevels(levels).clips.filter(x => x.peakDb !== null);
        if (!proposals.length) throw Error('The selection is silent.');
        ops = proposals.map(x => ({type:'clipSound',id:x.id,gain:x.gainDb}));
        const first = proposals[0];
        summary = (first.lufs === null ? 'Short sound' : first.lufs.toFixed(1)+' LUFS')+', peak '+first.peakDb.toFixed(1)+' dB. Gain '+first.gainDb.toFixed(1)+' dB.';
        if (proposals.length > 1) summary = 'First clip measured '+summary;
        label = 'Set sound levels';
      } else throw Error('Choose an editing tool.');
    }
    const before = editor.duration();
    const result = await commit(editor,initial,ops,options,label);
    if (action === 'silences' && result.ok) summary = 'Shortened by '+Math.max(0,before-editor.duration()).toFixed(2)+' seconds.';
    return {...result,label,summary};
  } catch (error) { return {ok:false,error:error.message}; }
}
