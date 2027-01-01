import { wholePieces } from '../core/more-ops.js';
import { snapTime } from '../core/edit.js';
import { checkPicks } from '../ai/picks.js';
import { captionOps, wordsLine } from '../view/caption-looks.js';
import { isUnsure } from '../speech/names.js';
import { safePauses, fightGaps } from './quiet.js';
import { talkCuts, joinCuts, checkCuts, fillerAt, endWords } from './tidy.js';

export const STRIP = 170/1920;
const TALL = { width:1080, height:1920 };
// What each format is made of. `cuts` null: only silence in the sound goes, so a hit during a breath stays.
const KINDS = {
  storyTime: {layout:'stacked', look:'popone', cuts:{head:true,tail:0.1}},
  whiteBar: {layout:'white-bar', look:'pop', cuts:{head:true,tail:0.1}},
  movingLine: {layout:'moving-line', look:'pop', size:{width:1440,height:1920}, cuts:{head:true,tail:0.1}},
  fight: {layout:'stacked', look:'popgreen', big:1.2, line:0.22, cuts:null},
  funnyMoment: {layout:'stacked', look:'pop', cuts:{tail:0.24}},
};
const impossible = () => { throw Error('Those parts are too short or overlap. Choose whole words farther apart.'); };

// Protect each end, but never pull in a word from a neighbouring selection.
// A word on the boundary must be representable at the project's frame rate.
function chosenRanges(picks, words, duration, fps) {
  const ranges = picks.keep.map(({from,to}) => {
    const first = words[from-1], last = words[to-1];
    const left = words[from-2]?.end ?? 0, right = words[to]?.start ?? duration;
    const a = Math.ceil(Math.max(left, first.start - 0.12) * fps - 1e-6) / fps;
    const b = Math.floor(Math.min(right, last.end + 0.12) * fps + 1e-6) / fps;
    if (a > first.start + 1e-6 || b < last.end - 1e-6 || b - a < 1/fps - 1e-6) impossible();
    return [a,b];
  });
  for (let i = 1; i < ranges.length; i++) {
    const prev = ranges[i-1], next = ranges[i];
    if (prev[1] > next[0]) {
      const mid = Math.round((prev[1] + next[0]) * fps / 2) / fps;
      prev[1] = next[0] = mid;
      if (mid - prev[0] < 1/fps - 1e-6 || next[1] - mid < 1/fps - 1e-6 ||
          mid < words[picks.keep[i-1].to-1].end || mid > words[picks.keep[i].from-1].start) impossible();
    }
  }
  return picks.order.map(n => ranges[n-1]);
}

function remaining(cuts, duration) {
  const pieces = [];
  let start = 0;
  for (const [a,b] of cuts) {
    if (a > start) pieces.push([start,a]);
    start = b;
  }
  if (duration - start > 0.001) pieces.push([start,duration]);
  return pieces;
}

// A kept hesitation is a real break. Build pages separately on either side so
// neither the page hold nor a highlight can span it. Use the renderer's clock
// for reveals. Clip bounds are stored in seconds, word offsets in milliseconds.
function formatCaptions(groups, options, duration, fps) {
  const frames = Math.round(duration * fps), need = Math.ceil(.02 * fps - 1e-6);
  let result;
  const all = [];
  for (const group of groups) {
    if (!group.words.length) continue;
    const ops = captionOps(group.words, {...options, preserve:true});
    if (!ops.length) continue;
    result ??= ops;
    const pages = ops[0].captions;
    // If the recognizer overlaps a filler and the next word, the next
    // word may show as soon as it is actually spoken, never before.
    const last = Math.min(frames, Math.ceil(group.end * fps - 1e-6));
    // A syllable shorter than a frame can lie entirely between samples.
    // Its only possible picture is the one containing that sound.
    const first = Math.max(0, Math.min(last - 1, Math.ceil(Math.min(group.start, group.words[0].start) * fps - 1e-6)));
    for (const page of pages) {
      page.start = Math.max(first, Math.round(page.start * fps));
      page.end = Math.min(last, Math.round(page.end * fps));
    }
    // A reveal ends at the page boundary. Carry a flashing final cue forward.
    for (let i=0;i+1<pages.length;i++) {
      const p=pages[i], next=pages[i+1], cue=p.words.at(-1);
      const at=Math.round(cue[0]*fps);
      if (p.words.length<2 || p.end-at>=.10*fps || next.start>p.end+1 || at<=p.start) continue;
      next.words.unshift(p.words.pop());
      p.end=next.start=at;
      p.text=p.words.map(c=>c[1]).join(' ');
      next.text=next.words.map(c=>c[1]).join(' ');
    }
    // A short page between adjacent words has no spare frames. Combine it
    // with a neighbour inside this group, keeping each original word cue.
    for (let i=0; i<pages.length && pages.length>1; i++) {
      const p=pages[i];
      if (p.end-p.start >= .10*fps || p.words.length !== 1) continue;
      const j=i+1<pages.length && pages[i+1].start<=p.end+1 ? i : i-1;
      if (j<0 || pages[j+1].start>pages[j].end+1) continue;
      const a=pages[j], b=pages[j+1];
      a.end=b.end; a.text+=' '+b.text; a.words.push(...b.words);
      if (options.look==='popone') a.together=true;
      pages.splice(j+1,1);
    }
    // Borrow room for a short page, not for an early word. If a neighbour
    // already needs that room, join the pages and retain both sets of cues.
    for (let i = pages.length - 1; i >= 0; i--) {
      const page = pages[i];
      // Two words across a page break can start on the same picture.
      // Don't force the earlier word back by an extra picture.
      if (pages[i+1] && page.end <= Math.floor(page.words.at(-1)[0] * fps)) {
        const next = pages[i+1];
        page.end = next.end;
        page.text += ' ' + next.text;
        page.words.push(...next.words);
        pages.splice(i+1, 1);
      }
      if (page.end - page.start >= need) continue;
      if (page.end - need >= (pages[i-1]?.end ?? first)) page.start = page.end - need;
      else if (page.start + need <= (pages[i+1]?.start ?? last)) page.end = page.start + need;
      else if (pages.length > 1) {
        const j = Math.max(0, i - 1), left = pages[j], right = pages[j+1];
        left.end = right.end;
        left.text += ' ' + right.text;
        left.words.push(...right.words);
        pages.splice(j+1, 1);
      }
    }
    for (const page of pages) {
      const from = page.start, to = page.end;
      const cues = page.words;
      const want = cues.map(c => c[0] * fps);
      const draw = want.map(t => Math.max(from, Math.min(to - 1, Math.round(t))));
      if (options.look === 'popone') {
        // If one cue would flash, let the short phrase share its pictures.
        if (draw.length > 1 && draw.some((t,k) => (draw[k+1] ?? to)-t < .10*fps)) page.together = true;
        // Equal rounded onsets must not hide the first occurrence. Allow
        // a later picture first, then work back from the exclusive end.
        const separate = draw.slice();
        for (let i = 1; i < separate.length; i++)
          separate[i] = Math.max(separate[i], separate[i-1] + 1);
        let limit = to - 1;
        for (let i = separate.length - 1; i >= 0; i--) {
          separate[i] = Math.min(limit, separate[i], Math.ceil(want[i]));
          limit = separate[i] - 1;
        }
        if (separate.every((f,i) => f >= from && f >= Math.floor(want[i]))) draw.splice(0,draw.length,...separate);
        else page.together = true; // More words than pictures. Show this page as a group.
      }
      for (let k = cues.length - 1; k >= 0; k--) {
        const cue = cues[k];
        cue[0] = from / fps + Math.floor((draw[k] - from) * 1000 / fps) / 1000;
        cue[2] = k + 1 < cues.length ? cues[k+1][0] : Math.max(cue[0], Math.min(cue[2], to / fps));
      }
      page.start = from / fps;
      page.end = to / fps;
      // At 60 fps a single available picture lasts under 20 ms. Expand
      // the container inside the same rounding interval, without new ink.
      if (page.end - page.start < .02 && to > from) {
        if (to < frames) page.end = page.start + .02;
        else {
          page.start = Math.max(0, page.end - .02);
          for (const cue of cues) cue[0] = page.start;
        }
      }
      all.push(page);
    }
  }
  if (!result) return [];
  result[0].captions = all;
  return result;
}

function plan(id, { project, media, words = [], quiet = [], camera, picks, firstCut, members, sound = null, whole = false, top = '', protectedScenes = [] }) {
  const duration = media?.duration, fps = media?.fps ?? 30;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(fps) || fps <= 0)
    throw Error('Open a video first.');
  const kind = KINDS[id], size = kind.size ?? TALL, fight = id === 'fight', funny = id === 'funnyMoment';
  const face = media.height > media.width ? null : camera;
  if (face && (!['x','y','w','h'].every(k => Number.isFinite(face[k]) && face[k] >= 0) ||
      face.w < 0.02 || face.h < 0.02 || face.x + face.w > 1.001 || face.y + face.h > 1.001))
    throw Error('Mark the face camera inside the picture.');
  const line = kind.line ?? (kind.layout === 'moving-line' ? 0.5 : 608/1920);
  const selected = picks == null ? null : checkPicks(picks, words);
  const fixes = new Map(selected?.captionFixes.map(f => [f.word, f.text]));
  let timed = words.map((w,i) => {
    const word = fixes.get(i+1) ?? w?.word ?? w?.text;
    if (typeof word !== 'string' || !word.trim() || !Number.isFinite(w.start) ||
        !Number.isFinite(w.end) || w.start < 0 || w.end < w.start || w.end > duration + 0.001 ||
        (i && w.start < words[i-1].start)) throw Error('Check the words and their times before editing.');
    return {start:w.start, end:w.end, word, onset:w.onset ?? w.start, finish:w.finish ?? w.end, ...(isUnsure(w) && !fixes.has(i+1) ? {check:true} : {})};
  });
  const ops = [];
  let ranges, held = [];
  if (kind.cuts && !fight && !firstCut && !selected?.keep.length) ({words:timed, held} = endWords(timed, sound));
  if (firstCut) {
    ranges = firstCut;
    ops.push({type:'keepRanges', ranges});
  } else if (selected?.keep.length) {
    ranges = chosenRanges(selected, timed, duration, fps);
    ops.push({type:'keepRanges', ranges});
  } else {
    const speech = timed.map(w => ({word:w.word, start:w.onset, end:w.finish}));
    timed.forEach((w,i) => { w.filler = fillerAt(speech[i],i,speech); });
    const said = timed.filter(w => !w.filler), withHeld = list => held.length ? [...list,...held].sort((a,b) => a.start-b.start) : list;
    let gaps = fight ? fightGaps(quiet) : quiet;
    if (kind.cuts && said.length) {
      if (kind.cuts.tail) gaps = gaps.filter(q => q.end <= said.at(-1).end + kind.cuts.tail);
      gaps = joinCuts([...checkCuts(gaps,sound,duration,said),...talkCuts(withHeld(timed),duration,{...kind.cuts,sound})]);
    }
    const cuts = safePauses(gaps, duration, fps, fight ? timed : withHeld(said), withHeld(timed));
    // Cover the last partial picture too. A sub-frame remnant would restore the tail.
    if (cuts.length && gaps.some(q=>q.end>=duration-1e-7) &&
        cuts.at(-1)[1]===Math.floor(duration*fps+1e-7)/fps)
      cuts.at(-1)[1]=Math.ceil(duration*fps-1e-7)/fps;
    // Apply the same minimum-piece rule as cutRanges before placing words.
    // A restored piece can include part of a filler. Drop that cut if so.
    if (project && cuts.length > 1) {
      const fixed = wholePieces(project, cuts).map(pair => pair.map(t => snapTime(t, fps)))
        .filter(([a,b]) => b > a && !timed.some(w =>
          (w.start < a && a < w.end) || (w.start < b && b < w.end)));
      cuts.splice(0, cuts.length, ...fixed);
    }
    for (let i=cuts.length-1;i>=0;i--) {
      const [a,b]=cuts[i];
      if (protectedScenes.some(([l,r]) => a<r && b>l)) cuts.splice(i,1);
    }
    ranges = remaining(cuts, duration);
    if (cuts.length) ops.push({type:'cutRanges', ranges:cuts});
  }
  const placed = [], groups = [{start:0, end:Infinity, words:[]}];
  let out = 0;
  const slip = (firstCut ? 1/fps : 0) + 1e-6;   // a cut may round one frame off a chosen word
  for (const [i,[a,b]] of ranges.entries()) {
    for (const w of members ? members[i].map(j=>timed[j]) : timed) {
      if (w.start < a - slip || w.start >= b || (w.end <= a && w.start < a) || w.end > b + slip) continue;
      const start = Math.max(out,out+w.onset-a), end = out+Math.min(b,w.finish)-a;
      if (w.filler) {
        groups.at(-1).end = start;
        groups.push({start:end, end:Infinity, words:[]});
        continue;
      }
      const item = {word:w.word, start, end, ...(w.check ? {check:true} : {})};
      placed.push(item);
      groups.at(-1).words.push(item);
    }
    out += b-a;
  }
  if (selected?.keep.length && placed.length !== selected.keep.reduce((n,r) => n+r.to-r.from+1,0)) impossible();
  if (selected?.title) ops.push({type:'title', title:selected.title});
  // Without a face camera the white bar stands at the top, and the others fill the phone with the one picture.
  // The line on top stands on a white strip of its own: nothing is covered. White Bar has its bar already.
  const title = String(top ?? '').trim().replace(/\s+/g,' ').slice(0,60), strip = title && kind.layout !== 'white-bar' ? STRIP : 0;
  const bar = kind.layout === 'white-bar', moving = kind.layout === 'moving-line' && !!face;
  ops.push({type:'canvas', ...size}, bar ? {type:'layout',mode:'white-bar',...(face ? {face} : {})} :
    moving ? {type:'layout',mode:'moving-line',face,...(strip ? {top:strip} : {})} : face ? {type:'layout',mode:'stacked',face,line:line+strip,...(strip ? {top:strip} : {})} : {type:'layout',mode:'full',...(strip ? {top:strip} : {})});
  if (title) ops.push({type:'addText',part:'bar',at:0,dur:out,text:title,x:size.width/2,y:Math.round(size.height*(strip || 300/1920)/2),size:title.length > 28 ? 50 : 62,maxWidth:Math.round(size.width*0.76),font:'Montserrat',weight:800,fill:'#101216',strokeWidth:0});
  // Not every video has its subject in the middle: the whole width stays, on a blurred copy of itself.
  // Explicitly target the whole row. An omitted id inherits the previous selection (often the title).
  if (whole && !(media.height > media.width)) ops.push({type:'fit',id:null,wholeWidth:true});
  if (!firstCut && funny && out >= 0.3) {
    // This style zooms on the last spoken words. Without speech, use
    // the last beat of the picture. This is just one movable zoom.
    const moment = placed.at(-1)?.start ?? Math.max(0,out-0.55);
    const dur = Math.min(1.05,out);
    ops.push({type:'addZoom',made:'format',at:Math.max(0,Math.min(out-dur,moment-0.32)),dur,amount:1.22});
  }
  if (placed.length) {
    // On the white bar the words themselves stand in the bar, black, so it is never empty.
    const y = bar ? (title ? (face ? 0.52 : 0.73) : face ? 720/1920 : 150/1920) : face ? wordsLine(line) + (moving ? 0 : strip) : 0.73;
    const place = {x:size.width/2,y:Math.round(size.height*y),...(moving ? {follow:'line'} : {})};
    const captions = formatCaptions(groups,{look:kind.look,size,place,big:kind.big ?? 1},out,fps);
    if (bar && !title && captions[0]) captions[0].style = {...captions[0].style,fill:'#101216',stroke:null,strokeWidth:0,shadow:false};
    ops.push(...captions);
  }
  // The line makes room for the game once, when the last thing is said. It is one move and can be changed.
  if (moving && placed.length && out > 4) {
    let turn = placed.length-1;
    while (turn > 0 && placed[turn].start - placed[turn-1].end < 0.3 && !/[.!?]["')]?$/.test(placed[turn-1].word)) turn--;
    const at = Math.max(1,Math.min(out-1.2,placed[turn].start-0.4));
    ops.push({type:'moveLine',at,to:0.34});
  }
  return ops;
}

function format(id, name, says) {
  return { id, name, says, plan:input => plan(id,input) };
}

export const storyTime = format('storyTime','Story Time','Camera above the game, one word at a time.');
export const whiteBar = format('whiteBar','White Bar','A white bar between you and the game.');
export const movingLine = format('movingLine','Moving Line','Half you, half game. The line moves once for the end.');
export const fight = format('fight','Fight','More room for the game, bigger words. Only silence is cut.');
export const funnyMoment = format('funnyMoment','Funny Moment','Goes closer on the last thing you say. Check that no silent reaction is missing.');
export const FORMATS = [storyTime, whiteBar, movingLine, fight, funnyMoment];
