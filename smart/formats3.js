import { checkPicks } from '../ai/picks.js';
import { captionOps, wordsLine } from '../view/caption-looks.js';
import { safePauses, fightGaps } from './quiet.js';

const size = { width:1080, height:1920 };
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

function plan(id, { media, words = [], quiet = [], camera, picks }) {
  const duration = media?.duration, fps = media?.fps ?? 30;
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(fps) || fps <= 0)
    throw Error('Open a video first.');
  const fight = id === 'fight', funny = id === 'funnyMoment';
  const face = media.height > media.width ? null : camera;
  if (face && (!['x','y','w','h'].every(k => Number.isFinite(face[k]) && face[k] >= 0) ||
      face.w < 0.02 || face.h < 0.02 || face.x + face.w > 1.001 || face.y + face.h > 1.001))
    throw Error('Mark the face camera inside the picture.');
  const line = fight ? 0.22 : 608/1920;
  const selected = picks == null ? null : checkPicks(picks, words);
  const fixes = new Map(selected?.captionFixes.map(f => [f.word, f.text]));
  const timed = words.map((w,i) => {
    const word = fixes.get(i+1) ?? w?.word ?? w?.text;
    if (typeof word !== 'string' || !word.trim() || !Number.isFinite(w.start) ||
        !Number.isFinite(w.end) || w.start < 0 || w.end < w.start || w.end > duration + 0.001 ||
        (i && w.start < words[i-1].start)) throw Error('Check the words and their times before editing.');
    return {start:w.start, end:w.end, word};
  });
  const ops = [];
  let ranges;
  if (selected?.keep.length) {
    ranges = chosenRanges(selected, timed, duration, fps);
    ops.push({type:'keepRanges', ranges});
  } else {
    let gaps = fight ? fightGaps(quiet) : quiet;
    if (funny && timed.length) {
      const end = timed[timed.length-1].end + 0.24;
      gaps = gaps.filter(q => q.end <= end);
      if (duration - end > 1/fps) gaps = [...gaps,{start:end,end:duration}];
    }
    const cuts = safePauses(gaps, duration, fps, timed);
    ranges = remaining(cuts, duration);
    if (cuts.length) ops.push({type:'cutRanges', ranges:cuts});
  }
  const placed = [];
  let out = 0;
  for (const [a,b] of ranges) {
    for (const w of timed) {
      if (w.start < a - 1e-6 || w.start >= b || w.end > b + 1e-6) continue;
      placed.push({word:w.word,start:Math.max(out,out+w.start-a),end:out+w.end-a});
    }
    out += b-a;
  }
  if (selected?.keep.length && placed.length !== selected.keep.reduce((n,r) => n+r.to-r.from+1,0)) impossible();
  if (selected?.title) ops.push({type:'title', title:selected.title});
  ops.push({type:'canvas', ...size}, face ? {type:'layout',mode:'stacked',face,line} : {type:'layout',mode:'full'});
  if (funny && out >= 0.3) {
    // Treat the last spoken phrase as the punchline. Without speech, use
    // the last beat of the picture. This is just one movable zoom.
    const moment = placed.at(-1)?.start ?? Math.max(0,out-0.55);
    const dur = Math.min(1.05,out);
    ops.push({type:'addZoom',at:Math.max(0,Math.min(out-dur,moment-0.32)),dur,amount:1.22});
  }
  if (placed.length) {
    const look = fight ? 'popgreen' : funny ? 'pop' : 'popone';
    const place = {x:size.width/2,y:Math.round(size.height * (face ? wordsLine(line) : 0.73))};
    ops.push(...captionOps(placed,{look,size,place,big:fight ? 1.2 : 1}));
  }
  return ops;
}

function format(id, name, says) {
  return { id, name, says, plan:input => plan(id,input) };
}

export const storyTime = format('storyTime','Story Time','Camera above the game, one word at a time, with pauses cut.');
export const fight = format('fight','Fight','More room for the game, bigger words and full hits.');
export const funnyMoment = format('funnyMoment','Funny Moment','Zooms near the last word or the end. Check for a missing silent reaction.');
export const FORMATS = [storyTime, fight, funnyMoment];
