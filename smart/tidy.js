// What one click takes out of somebody's talking: "um" with its sound, the wait before the first word, the waits between words
// and what comes after the last one. The times of spoken words can be half a second off, the pauses in the sound are not. So a
// word time only says where to look, and a cut may only start and end where the sound is really low. No page needed here.

const BINS = 200;                                      // `sound`: the loudest sample per 5 ms, as it lies on the timeline
const FILLER = /^(?:u+h*m+|u+h+|e+r+m+|h+m+|m{2,})$/;
export const isFiller = text => FILLER.test(String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));

// A recognizer can return “10 mm” as two words. Keep the unit next to its number.
// “mm” alone or after a pause is still treated like the other hesitations.
export function fillerAt(w, i, words) {
  if (!isFiller(w.word)) return false;
  const before = words[i - 1];
  return !(before && /^mm[.,!?;:…]*$/i.test(w.word.trim()) &&
    /\p{N}$/u.test(before.word.trim()) && w.start - before.end < 0.4);
}

/** Levels in dB, and what counts as speech and as quiet in this recording. Speech is measured where the words are: somebody
 *  who says one sentence in a minute is not as loud as the whole minute. */
function ear(sound, words = []) {
  if (!sound?.length) return null;
  const db = i => 20 * Math.log10(Math.max(sound[i - 1] || 0, sound[i] || 0, sound[i + 1] || 0) + 1e-5), all = [];
  for (const w of words) for (let i = Math.max(0, Math.round(w.start * BINS)); i < Math.min(sound.length, w.end * BINS); i += 6) all.push(db(i));
  if (all.length < 10) for (let i = 0; i < sound.length; i += 6) all.push(db(i));
  const loud = all.sort((a, b) => a - b)[Math.floor(all.length * 0.85)];
  return loud < -60 ? null : { db, loud, low: loud - 20, end: sound.length / BINS };
}
/** Quiet stretches of at least `least` seconds between two times. */
function quietRuns(e, from, to, least = 0.05) {
  const out = []; let at = -1; const a = Math.max(0, Math.ceil(from * BINS)), b = Math.floor(Math.min(to, e.end) * BINS + 1e-7);
  for (let i = a; i <= b; i++) {
    const low = i < b && e.db(i) <= e.low; if (low && at < 0) at = i;
    if (!low && at >= 0) { if (i - at >= least * BINS) out.push([at / BINS, i / BINS]); at = -1; }
  }
  return out;
}
const AIR = 0.05;                                      // stays on both sides of a cut, inside the quiet

/** Move a cut to where the sound is low, or give it up. `first`: before all words. `last`: after them. */
export function onQuiet(cut, e, { first = false, last = false } = {}) {
  let { start, end } = cut;
  if (!e) { if (!(end - start >= 0.9 || first || last)) return null; if (!first) start += 0.25; if (!last) end -= 0.25; return end - start >= 0.08 ? { start, end } : null; }
  const runs = quietRuns(e, start, end, 0.12);          // a closed mouth inside a word lasts about 0.09 s
  if (!runs.length) {
    // The game is loud all the way through. Only a long wait goes, and well away from the words.
    if (end - start < 1.2) return null;
    if (!first) start += 0.35; if (!last) end -= 0.35;
  } else { if (!first) start = runs[0][0] + AIR; if (!last) end = runs.at(-1)[1] - AIR; }
  return end - start >= 0.08 ? { start, end } : null;
}

/** An "um" between two words: it goes only when the sound clearly dips on both sides of it. */
function cutFiller(um, from, to, e) {
  if (!e) return null;
  const mid = (um.start + um.end) / 2, left = quietRuns(e, Math.max(from - 0.1, um.start - 0.3), Math.min(mid, um.start + 0.12), 0.04).at(-1), right = quietRuns(e, Math.max(mid, um.end - 0.12), Math.min(to + 0.1, um.end + 0.3), 0.04)[0];
  if (!left || !right) return null;
  const start = (left[0] + left[1]) / 2, end = (right[0] + right[1]) / 2;
  return end - start >= 0.12 ? { start, end } : null;
}

/** The parts to take out. `words`: [{ word, start, end }] in order, "um" included.
 *  `pause`: the shortest wait between two words that goes, or null to leave them. `head` and `tail`: trim before the first
 *  word and after the last one; a number is how much stays there. */
export function talkCuts(words, duration, { pause = 0.45, head = false, tail = false, fillers = true, sound = null } = {}) {
  const said = words.filter((w, i) => !fillerAt(w, i, words)), cuts = [], e = ear(sound, said);
  if (!said.length) return cuts;
  const add = (cut, how) => { const q = cut.end - cut.start > 0.02 && onQuiet(cut, e, how); if (q) cuts.push({ start: Math.max(0, q.start), end: Math.min(duration, q.end) }); };
  if (head !== false) add({ start: 0, end: said[0].start - (typeof head === 'number' ? head : 0) }, { first: true });
  let edge = said[0].end;                // the latest end of a word so far: two people can talk at once
  for (let i = 1; i < said.length; i++) {
    const next = said[i], from = edge, to = next.start;
    edge = Math.max(edge, next.end);
    const um = fillers ? words.filter((w, i) => fillerAt(w, i, words) && w.end > from && w.start < to) : [];
    const gap = to - from - um.reduce((n, w) => n + w.end - w.start, 0);
    if (pause != null && gap >= pause) { add({ start: from, end: to }); continue; }
    if (e && gap >= .32 && pause === .45) {
      const runs=quietRuns(e,from,to,.08);
      // Bridge a click, never a sustained untranscribed sound.
      if (runs.reduce((n,[a,b])=>n+b-a,0) >= .28 &&
          runs.every(([a],i)=>!i || a-runs[i-1][1] <= .025)) {
        add({ start: from, end: to }); continue;
      }
    }
    for (const w of um) { const q = cutFiller(w, from, to, e); if (q) cuts.push(q); }
  }
  if (tail !== false) {
    // The last sound, including any late consonant, has to precede a
    // continuous quiet run all the way to the source boundary.
    const pad = typeof tail === 'number' ? tail : 0;
    const run = e && quietRuns({...e,low:e.low-10},Math.max(0,edge-.5),duration,.095).at(-1);
    if (run && run[1] >= e.end-1e-6 && e.end > duration-.005 && pad <= .1) {
      const start = Math.max(edge,run[0]+.045);
      if (duration-start >= .055) cuts.push({start,end:duration});
    } else if (pad > .1) add({ start: edge + pad, end: duration }, { last: true });
  }
  return cuts;
}

/** A heard word can run on through a silence up to the next sound. Nobody is silent inside a word, so it ends where its own sound
 *  does. `held`: sound after that silence. It may be speech nobody wrote down, so it is never cut. */
export function endWords(words, sound, least = 0.3) {
  const e = ear(sound, words), held = []; if (!e) return { words, held };
  const deep = { ...e, low: e.low - 6 }, min = 0.08;
  const out = words.map((w,i) => {
    // A recognizer can attach the recording's quiet tail to its final token.
    if (i === words.length-1 && w.end-w.start > .19) {
      const tail = quietRuns({...e,low:e.low-10},w.start,e.end,.095).at(-1);
      if (tail && tail[1] >= e.end-1e-6 && tail[0] >= w.start+min && tail[0] < w.end &&
          tail[0] > (w.onset ?? w.start)) {
        w = {...w,end:tail[0],finish:Math.min(w.finish ?? w.end,tail[0])};
      }
    }
    if (w.end - w.start < least + min) return w;
    const parts = []; let at = w.start;
    for (const [a, b] of [...quietRuns(deep, w.start, w.end, least), [w.end, w.end]]) { if (a - at >= min) parts.push([at, a]); at = b; }
    if (!parts.length || (parts.length === 1 && parts[0][0] === w.start && parts[0][1] === w.end)) return w;
    const [start, end] = parts[0];
    for (const [a, b] of parts.slice(1)) held.push({ word: '', start: a, end: b });
    const onset = Math.min(end, Math.max(start, w.onset ?? start));
    return { ...w, start, end, onset, finish: Math.max(onset, Math.min(end, w.finish ?? end)) };
  });
  // Words stay in order when one of them began late.
  for (let i = out.length - 2; i >= 0; i--) if (out[i].start > out[i + 1].start) out[i] = words[i];
  return { words: out, held };
}

/** Overlapping parts become one. */
export function joinCuts(list) {
  const out = [];
  for (const q of [...list].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && q.start <= last.end + 1e-6) last.end = Math.max(last.end, q.end); else out.push({ ...q });
  }
  return out;
}
/** The same for parts another tool found from word times. Parts it found in the sound itself pass unchanged. */
export function checkCuts(list, sound, duration, words = []) {
  const e = ear(sound, words); if (!e) return list;
  return list.map(q => onQuiet(q, e, { first: q.start <= 0.001, last: q.end >= duration - 0.001 })).filter(Boolean);
}
