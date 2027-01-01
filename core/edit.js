// Cut, trim, move, delete and take a stretch out of the whole video, applied to the project file, so the file stays
// the one source of truth for the preview and the export. Pure functions shared by the browser and the server; no
// DOM, no Node.
//
// How a clip's content behaves: its picture, sound, keyframes, word timings and code animation stay
// attached to the content, so cutting a clip in two, or taking a stretch out, changes nothing that is seen or heard
// anywhere else. The in/out animations (enter/exit, fadeIn/fadeOut) belong to the clip's edges: they move with an
// edge the user trims, and the two new edges a cut makes get none.

import { normalizeTimeline, fmtTime, frameAt } from './comp.js';

export class EditError extends Error {}

const isNum = v => typeof v === 'number' && isFinite(v);
const clone = o => JSON.parse(JSON.stringify(o));

/** Fields that may hold keyframes ;`filter` and `uniforms` hold more inside. */
const ANIM_KEYS = ['opacity', 'x', 'y', 'scale', 'scaleX', 'scaleY', 'rotate', 'w', 'h', 'gain', 'lowpass', 'highpass',
  'zoom', 'shake', 'shakeFreq', 'ca', 'vignette', 'grain', 'flash', 'exposure', 'contrast', 'saturate', 'temperature', 'fade',
  'glitch', 'pixelate', 'bloom', 'bloomThreshold', 'blur', 'scanlines'];

/** One frame, the smallest length a clip keeps. */
const frameOf = fps => 1 / fps;
// Times are kept with six digits, so two edges at the same picture can differ by a hair (2.866667 and 2.8666666...).
const EDGE = 2e-5;
/** Pieces an edit made shorter than one picture go away; nobody can see or pick them, and they must never block an edit. */
export function dropSlivers(before, after, frame, unit = 1) {
  const small = c => isNum(c?.dur) && c.dur / unit < frame - 1e-4, was = new Set(), gone = new Set();
  for (const t of before.tracks || []) for (const c of t.clips || []) if (small(c)) was.add(String(c.id));
  for (const t of after.tracks || []) if (Array.isArray(t.clips)) t.clips = t.clips.filter(c => { const go = small(c) && !was.has(String(c.id)); if (go) gone.add(String(c.id)); return !go; });
  return gone;
}
// Exclude the synthetic final hold added for slightly longer sound.
export function canSplit(clip, at, fps) {
  const cut = frameAt(at, fps);
  return clip.f0 < cut && cut < Math.round(clip.end * fps);
}
export const snapTime = (t, fps) => Math.round(t * fps) / fps;

// ---------------------------------------------------------------- reading the file

/**
 * The timeline as the engine sees it, with every clip tied to its object in the raw file. Clips and tracks without an
 * id get the one the engine already gives them (so notes keep pointing at them), and every clip gets an explicit
 * start and length (the file may leave them to follow the previous clip or the file's own length; after an edit that
 * would no longer hold).
 */
function prepare(rawIn, mediaInfo, splitting) {
  const raw = clone(rawIn);
  const first = normalizeTimeline(raw, { mediaInfo });
  if (!first.comp) throw new EditError('This timeline cannot be read right now, so it cannot be edited.');
  const comp = first.comp;
  const u = comp.units === 'frames' ? comp.fps : 1;             // file units per second
  const validTracks = (Array.isArray(raw.tracks) ? raw.tracks : []).filter(t => t && typeof t === 'object');
  const map = new Map();                                          // clip id -> { c (raw clip), rt (raw track), clip, track }
  const seen = new Set();
  comp.tracks.forEach((track, k) => {
    const rt = validTracks[k];
    if (!rt) return;
    if (rt.id == null) rt.id = track.id;                          // the id the engine gave it
    const byId = new Map(track.clips.map(c => [c.id, c]));
    (Array.isArray(rt.clips) ? rt.clips : []).forEach((c, ci) => {
      if (!c || typeof c !== 'object') return;
      let id = c.id != null ? String(c.id) : `${track.id}.${ci + 1}`;
      if (seen.has(id)) id = `${id}#${ci + 1}`;
      seen.add(id);
      const clip = byId.get(id);
      if (!clip) return;                                          // not a usable clip (no length, unknown type): left alone
      c.id = id;
      map.set(id, { c, rt, clip, track });
    });
  });
  const r = v => (u === 1 ? Math.round(v * 1e6) / 1e6 : Math.round(v * 1000) / 1000);
  for (const { c, clip } of map.values()) {
    // Rounding an untouched edge at half a picture can change its frame.
    c.start = splitting ? clip.start * u : r(clip.start * u);
    c.dur = splitting ? clip.dur * u : r(clip.dur * u);
    delete c.at; delete c.end; delete c.duration;
    if (c.in == null && c.offset != null) { c.in = c.offset; }
    delete c.offset;
  }
  return { raw, comp, problems: first.problems, map, u, fps: comp.fps, r };
}

/** The length of a clip's source file, when it is known (the media probe). */
function sourceDuration(clip, mediaInfo) {
  if (!clip.src) return null;
  const m = mediaInfo(clip.src);
  return m && isNum(m.duration) && m.duration > 0 ? m.duration : null;
}

/** The first and the last whole picture inside a limit of `trimLimits`, with the same tolerance as every other edge. */
export const firstFrame = (t, fps) => Math.ceil((t - EDGE) * fps), lastFrame = (t, fps) => Math.floor((t + EDGE) * fps);

/**
 * How far each edge of a clip can go, in seconds on the timeline. A video or sound can only show what its file holds
 * (unless it loops or is frozen); everything else can be stretched freely.
 */
export function trimLimits(clip, mediaInfo = () => null, fps = 60) {
  const f = frameOf(fps);
  const out = { startMin: 0, startMax: clip.end - f, endMin: clip.start + f, endMax: Infinity };
  const media = clip.type === 'video' || clip.type === 'audio';
  if (!media || clip.loop) return out;
  const rate = clip.type === 'audio' ? (clip.rate || 1) : clip.speed ?? 1;
  if (rate === 0) return out;                                     // a freeze frame shows one picture for any length
  const back = clip.type === 'audio' ? !!clip.reverse : rate < 0;
  const k = Math.abs(rate);
  const sd = sourceDuration(clip, mediaInfo);
  const inn = Math.max(0, clip.in || 0);
  if (!back) {
    out.startMin = Math.max(0, clip.start - inn / k);              // the file's first frame
    if (sd != null) out.endMax = clip.start + Math.max(f, (sd - inn) / k);
  } else {
    // backwards the clip's start shows the file's later part: its start can go back as far as the file's end,
    // and its end can go on until the file's beginning
    if (sd != null) out.startMin = Math.max(0, clip.end - Math.max(f, (sd - inn) / k));
    out.endMax = clip.end + inn / k;
  }
  return out;
}

// ---------------------------------------------------------------- changing one clip

const isSpread = v => Array.isArray(v) && v.length >= 2 && v.every(a => !Array.isArray(a) && (a === null || typeof a !== 'object'));
const isVec = v => Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every(isNum);

function shiftKey(k, by, r) {
  if (Array.isArray(k)) { const o = k.slice(); const t = isNum(o[0]) ? o[0] : parseFloat(o[0]); if (isFinite(t)) o[0] = r(t + by); return o; }
  if (k && typeof k === 'object') {
    const o = { ...k };
    if (isNum(o.t)) o.t = r(o.t + by); else if (isNum(o.time)) o.time = r(o.time + by);
    return o;
  }
  return k;
}

/** Keyframes that follow the content when its start moves by `by` (file units). `[a, b, …]` spread over the clip's
 *  length becomes explicit keys first, so a new length does not stretch the animation. */
function shiftAnim(v, by, durRaw, r) {
  if (v == null || isNum(v) || typeof v === 'string') return v;
  let keys = v;
  if (isSpread(v)) keys = v.map((a, i) => [r((durRaw * i) / (v.length - 1)), a]);
  if (Array.isArray(keys)) return keys.map(k => shiftKey(k, by, r));
  if (keys && Array.isArray(keys.keys)) return { ...keys, keys: keys.keys.map(k => shiftKey(k, by, r)) };
  return v;
}

function eachAnim(c, fn) {
  for (const k of ANIM_KEYS) if (c[k] != null) c[k] = fn(c[k]);
  if (c.filter && typeof c.filter === 'object') for (const k of Object.keys(c.filter)) c.filter[k] = fn(c.filter[k]);
  if (c.uniforms && typeof c.uniforms === 'object') for (const k of Object.keys(c.uniforms)) if (!isVec(c.uniforms[k])) c.uniforms[k] = fn(c.uniforms[k]);
}

const wordsAbsolute = c => String(c.wordsAt || 'clip').toLowerCase() === 'timeline';
function shiftWord(w, by, r) {
  if (Array.isArray(w)) { const o = w.slice(); if (isNum(o[0])) o[0] = r(o[0] + by); if (isNum(o[2])) o[2] = r(o[2] + by); return o; }
  if (isNum(w)) return r(w + by);
  if (w && typeof w === 'object') { const o = { ...w }; for (const k of ['t', 'start', 'time', 'end']) if (isNum(o[k])) o[k] = r(o[k] + by); return o; }
  return w;
}
function shiftWords(c, by, r) { if (Array.isArray(c.words)) c.words = c.words.map(w => shiftWord(w, by, r)); }

/** The content moves `by` (file units) against the clip's start: keyframes, word timings, a text's exitAt, code time. */
function shiftContent(c, clip, by, durRaw, r) {
  eachAnim(c, v => shiftAnim(v, by, durRaw, r));
  if (!wordsAbsolute(c)) shiftWords(c, by, r);
  if (isNum(c.exitAt)) c.exitAt = r(c.exitAt + by);
  if (clip.type === 'code' || clip.type === 'shader') {
    c.t0 = r((isNum(c.t0) ? c.t0 : 0) - by);
    if (!isNum(c.span)) c.span = durRaw;
  }
}

/** Spread keyframes and a code clip's length are fixed to the old length before the clip gets a new one. */
function holdContentLength(c, clip, durRaw, r) {
  eachAnim(c, v => shiftAnim(v, 0, durRaw, r));
  if ((clip.type === 'code' || clip.type === 'shader') && !isNum(c.span)) c.span = durRaw;
}

/** Where a video or sound starts in its file, when `d` (file units) is taken off the clip's start or end. */
function mediaRates(clip) {
  if (clip.type === 'video') { const sp = clip.speed ?? 1; return { k: Math.abs(sp), back: sp < 0, frozen: sp === 0 }; }
  if (clip.type === 'audio') return { k: clip.rate || 1, back: !!clip.reverse, frozen: false };
  return null;
}
function mediaHead(c, clip, d, r) {
  const m = mediaRates(clip);
  if (!m || m.frozen || m.back) return;                            // backwards, the start shows the file's end: in stays
  c.in = r(Math.max(0, (isNum(c.in) ? c.in : 0) + d * m.k));
}
function mediaTail(c, clip, removed, r) {
  const m = mediaRates(clip);
  if (!m || m.frozen || !m.back) return;                           // forwards, the end does not move the file's start
  c.in = r(Math.max(0, (isNum(c.in) ? c.in : 0) + removed * m.k));
}

/** Keeps a text's own word-by-word entrance at a cut (it follows the words, which carry on); other entrances would
 *  play again in the middle of the clip. */
function keepsEnterAtCut(clip) {
  return clip.type === 'text' && clip.enter && clip.enter.per !== 'all' && clip.words && clip.words.length && (clip.mode === 'reveal' || clip.mode === 'one');
}

/** Take `d` (file units) off the start, as a cut does: the new edge gets no entrance and no fade in. */
export function cutHead(c, clip, d, r) {
  const durRaw = c.dur;
  shiftContent(c, clip, -d, durRaw, r);
  mediaHead(c, clip, d, r);
  c.start = r(c.start + d); c.dur = r(durRaw - d);
  if (!keepsEnterAtCut(clip)) delete c.enter;
  delete c.fadeIn;
}

/** End the clip after `newDur` (file units), as a cut does: no exit and no fade out at the new edge. */
export function cutTail(c, clip, newDur, r) {
  const durRaw = c.dur;
  holdContentLength(c, clip, durRaw, r);
  mediaTail(c, clip, durRaw - newDur, r);
  c.dur = r(newDur);
  // A text that leaves at a chosen moment (exitAt) still leaves there if that moment is kept.
  if (!(clip.type === 'text' && isNum(c.exitAt) && c.exitAt < newDur)) { delete c.exit; delete c.exitAt; }
  delete c.fadeOut;
}

/** The user drags the start edge by `d` (file units; negative = longer). Its entrance and fade in go with it. */
function trimHead(c, clip, d, r) {
  const durRaw = c.dur;
  shiftContent(c, clip, -d, durRaw, r);
  mediaHead(c, clip, d, r);
  c.start = r(c.start + d); c.dur = r(durRaw - d);
}

/** The user drags the end edge to `newDur` (file units). Its exit and fade out go with it. */
function trimTail(c, clip, newDur, r, exitDurRaw) {
  const durRaw = c.dur;
  holdContentLength(c, clip, durRaw, r);
  mediaTail(c, clip, durRaw - newDur, r);
  c.dur = r(newDur);
  if (isNum(c.exitAt) && c.exitAt + (exitDurRaw || 0) > newDur) delete c.exitAt;      // then it leaves at the new end
}

function moveBy(c, by, r) {
  c.start = r(c.start + by);
  if (wordsAbsolute(c)) shiftWords(c, by, r);                     // word times written on the timeline move with it
}

function newIdFor(base, used) {
  const stem = String(base).replace(/~\d+$/, '');
  for (let n = 2; ; n++) { const id = `${stem}~${n}`; if (!used.has(id)) { used.add(id); return id; } }
}

// ---------------------------------------------------------------- words for the summary

const q = s => `"${String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60)}"`;
const secs = v => `${Math.abs(v).toFixed(2)} s`;
const where = e => `${q(e.clip.label)} [clip ${e.clip.id}, track ${e.track.name}]`;
const list = (items, n = 4) => items.slice(0, n).join(', ') + (items.length > n ? ` and ${items.length - n} more` : '');

// ---------------------------------------------------------------- the edits

/**
 * Apply one edit to a raw timeline.
 *   { type: 'split',  at, ids? }          cut the clips (all under `at` when no ids) at `at` seconds
 *   { type: 'trim',   id, edge: 'start' | 'end', at }       move one edge to `at`
 *   { type: 'move',   ids, by, track? }   move clips by `by` seconds (and to another track of the same family)
 *   { type: 'delete', ids }               remove clips, leaving a gap
 *   { type: 'ripple', ids }               remove the time those clips cover from the whole video (Shift+D)
 *   { type: 'extract', ranges: [[a, b], …] }                remove stretches of time from the whole video
 * opts.mediaInfo(src) -> { duration } (the media probe), for how far a video or sound can be stretched.
 * Returns { raw, summary, ids (clips changed or made), select (what to select afterwards), removed: [[a, b]] (seconds
 * taken out of the video, for notes to follow) }.
 */
export function applyEdit(rawIn, op, opts = {}) {
  const mediaInfo = opts.mediaInfo || (() => null);
  const P = prepare(rawIn, mediaInfo, op?.type === 'split');
  const { raw, comp, map, u, fps, r } = P;
  const f = frameOf(fps);
  const snap = t => snapTime(t, fps), shown = t => frameAt(t, fps) / fps;       // shown: the beginning of the picture on the screen at that time
  const get = id => { const e = map.get(String(id)); if (!e) throw new EditError('That clip is not in the timeline any more.'); return e; };
  if (op && Array.isArray(op.ids) && new Set(op.ids.map(String)).size !== op.ids.length) throw new EditError('The same clip was named twice, so nothing was changed.');
  // Only ever this clip: when it is not in its row, nothing is taken out.
  const takeOut = e => { const i = e.rt.clips.indexOf(e.c); if (i < 0) throw new EditError('That clip is not in the timeline any more.'); e.rt.clips.splice(i, 1); };
  const used = new Set(map.keys());
  for (const t of Array.isArray(raw.tracks) ? raw.tracks : []) for (const c of (t && Array.isArray(t.clips) ? t.clips : [])) if (c && c.id != null) used.add(String(c.id));
  const contentEnd = () => Math.max(0, ...[...map.values()].map(e => e.clip.end));
  const oldEnd = contentEnd();
  let summary = '', ids = [], select = [], removed = [];

  // A new piece goes right after the clip it came from, and counts as a clip of the timeline from then on.
  const insertAfter = (e, piece) => { const i = e.rt.clips.indexOf(e.c); e.rt.clips.splice(i + 1, 0, piece); map.set(piece.id, { ...e, c: piece }); };

  const splitClip = (e, at) => {
    const off = (at - e.clip.start) * u;
    const right = clone(e.c);
    right.id = newIdFor(e.c.id, used);
    cutTail(e.c, e.clip, off, r);
    cutHead(right, e.clip, off, r);
    right.start = at * u;
    right.dur = (e.clip.end - at) * u;
    // Subtracting then adding the cut can flip an exact half-frame tie.
    const drift = Math.round(e.clip.end * fps) - Math.round((right.start / u + right.dur / u) * fps);
    if (drift) right.dur += drift * 1e-10 * u;
    e.c.dur = off;
    // Keep the continuous in-point for sound. Paused preview and export
    // sample from the first displayed frame, which can differ by half a frame.
    const c = e.clip;
    if (c.type === 'video' && c.speed > 0) {
      const elapsed = (frameAt(at, fps) - c.f0) / fps;
      right.in = (c.in + (at - c.start) * c.speed) * u;
      const shift = (c.pictureShift || 0) + (elapsed - (at - c.start)) * c.speed;
      if (Math.abs(shift) > 1e-12) right.pictureShift = shift * u;
      else delete right.pictureShift;
    }
    insertAfter(e, right);
    return right;
  };

  switch (op && op.type) {
    case 'split': {
      const at = shown(+op.at);
      if (!isFinite(at)) throw new EditError('No time was given for the cut.');
      const pool = Array.isArray(op.ids) && op.ids.length ? op.ids.map(get) : [...map.values()];
      const hit = pool.filter(e => canSplit(e.clip, at, fps));
      if (!hit.length) throw new EditError(`Nothing to cut at ${fmtTime(at)}${Array.isArray(op.ids) && op.ids.length ? '. Move the white line inside the selected piece' : ''}.`);
      const pieces = hit.map(e => ({ e, right: splitClip(e, at) }));
      ids = pieces.flatMap(p => [p.e.c.id, p.right.id]);
      select = Array.isArray(op.ids) && op.ids.length ? pieces.map(p => p.right.id) : [];
      summary = pieces.length === 1
        ? `Cut ${where(pieces[0].e)} at ${fmtTime(at)}; the part after the cut is clip ${pieces[0].right.id}`
        : `Cut ${pieces.length} clips at ${fmtTime(at)}: ${list(pieces.map(p => where(p.e)))}`;
      break;
    }

    case 'trim': {
      const e = get(op.id);
      const lim = trimLimits(e.clip, mediaInfo, fps);
      const before = { start: e.clip.start, end: e.clip.end };
      if (op.edge === 'start') {
        const at = Math.min(Math.max(shown(+op.at), firstFrame(lim.startMin, fps) / fps), lim.startMax);
        if (!isFinite(at)) throw new EditError('No time was given for the trim.');
        const d = (at - e.clip.start) * u;
        if (Math.abs(d) < 1e-9) throw new EditError('Nothing changed.');
        trimHead(e.c, e.clip, d, r);
        const ch = before.start - at;
        summary = `Trimmed the start of ${where(e)}: it now starts at ${fmtTime(at)} instead of ${fmtTime(before.start)} (${secs(ch)} ${ch > 0 ? 'longer' : 'shorter'})`;
      } else if (op.edge === 'end') {
        const at = Math.max(Math.min(shown(+op.at), lastFrame(lim.endMax, fps) / fps), lim.endMin);
        if (!isFinite(at)) throw new EditError('No time was given for the trim.');
        const newDur = (at - e.clip.start) * u;
        if (Math.abs(at - before.end) < 1e-9) throw new EditError('Nothing changed.');
        trimTail(e.c, e.clip, newDur, r, e.clip.exit ? e.clip.exit.dur * u : 0);
        const ch = at - before.end;
        summary = `Trimmed the end of ${where(e)}: it now ends at ${fmtTime(at)} instead of ${fmtTime(before.end)} (${secs(ch)} ${ch > 0 ? 'longer' : 'shorter'})`;
      } else throw new EditError('Which edge? (start or end)');
      ids = [e.c.id]; select = [e.c.id];
      break;
    }

    case 'move': {
      const es = (Array.isArray(op.ids) ? op.ids : []).map(get);
      if (!es.length) throw new EditError('No clips to move.');
      let by = snap(+op.by || 0);
      const minStart = Math.min(...es.map(e => e.clip.start));
      if (minStart + by < 0) by = -snap(minStart);
      let target = null;
      if (op.track != null && es.every(e => e.track.id !== String(op.track))) {
        const tIdx = comp.tracks.findIndex(t => t.id === String(op.track));
        if (tIdx < 0) throw new EditError('That track is not in the timeline any more.');
        const tt = comp.tracks[tIdx];
        if (es.some(e => e.track.isAudio !== tt.isAudio)) throw new EditError(tt.isAudio ? 'Pictures cannot go on a sound row.' : 'Sound cannot go on a picture row.');
        if (new Set(es.map(e => e.track.id)).size > 1) throw new EditError('Clips from different rows move to another row one row at a time.');
        target = { track: tt, rt: [...map.values()].find(x => x.track.id === tt.id)?.rt || (raw.tracks || []).filter(t => t && typeof t === 'object')[tIdx] };
        if (!Array.isArray(target.rt.clips)) target.rt.clips = [];
      }
      if (Math.abs(by) < 1e-9 && !target) throw new EditError('Nothing changed.');
      for (const e of es) {
        moveBy(e.c, by * u, r);
        if (target) {
          takeOut(e);
          const arr = target.rt.clips;
          let i = arr.findIndex(x => x && typeof x === 'object' && isNum(x.start) && x.start > e.c.start);
          if (i < 0) i = arr.length;
          arr.splice(i, 0, e.c);
        }
      }
      ids = es.map(e => e.c.id); select = ids.slice();
      const how = Math.abs(by) < 1e-9 ? '' : ` ${secs(by)} ${by > 0 ? 'later' : 'earlier'}`;
      const to = target ? ` to the ${target.track.name} row` : '';
      summary = es.length === 1
        ? `Moved ${where(es[0])}${how}${to}${how ? `: ${fmtTime(es[0].clip.start)} → ${fmtTime(es[0].clip.start + by)}` : ''}`
        : `Moved ${es.length} clips${how}${to}: ${list(es.map(where))}`;
      break;
    }

    case 'delete': {
      const es = (Array.isArray(op.ids) ? op.ids : []).map(get);
      if (!es.length) throw new EditError('No clips to delete.');
      for (const e of es) takeOut(e);
      ids = es.map(e => e.c.id);
      summary = es.length === 1
        ? `Deleted ${where(es[0])}, which ran ${fmtTime(es[0].clip.start)}–${fmtTime(es[0].clip.end)} (the gap stays)`
        : `Deleted ${es.length} clips (the gaps stay): ${list(es.map(e => `${where(e)} ${fmtTime(e.clip.start)}–${fmtTime(e.clip.end)}`))}`;
      break;
    }

    case 'keepRanges': {
      if (!Array.isArray(op.ranges) || !op.ranges.length || op.ranges.length > 500) throw new EditError('Choose between 1 and 500 pieces.');
      const rows = new Map(raw.tracks.map(t => [t, []])), notes = [];
      let offset = 0, total = 0;
      // Normalization rounds the timeline to the nearest picture. Preserve
      // a real clip endpoint within the final partial frame.
      const physicalEnd = [...map.values()].reduce((v,e)=>Math.max(v,e.clip.end),0);
      const limit = raw.duration ? raw.duration / u : physicalEnd;
      const exactEnd = Math.min(limit,physicalEnd,comp.duration+f/2);
      for (const range of op.ranges) {
        if (!Array.isArray(range) || range.length !== 2 || !range.every(isNum) || range[0] < 0 || range[1] > comp.duration + 1e-5 && range[1] !== exactEnd) throw new EditError('A piece is outside the video.');
        const a = snap(range[0]), b = range[1] === exactEnd ? exactEnd : snap(range[1]);
        if (b - a < f - 1e-8) throw new EditError('Each piece needs at least one picture.');
        const links = new Map();
        for (const { c, clip, rt } of map.values()) {
          const from = Math.max(a, clip.start), to = Math.min(b, clip.end);
          if (to - from < f - 1e-6) continue;
          if (++total > 10000) throw new EditError('Choose fewer pieces at once.');
          const piece = clone(c);
          if (from > clip.start + EDGE) cutHead(piece, clip, (from - clip.start) * u, r);
          if (to < clip.end - EDGE) cutTail(piece, clip, (to - from) * u, r);
          moveBy(piece, (offset - a) * u, r);
          if (offset) {
            piece.id = newIdFor(c.id, used);
            if (c.link) {
              if (!links.has(c.link)) links.set(c.link, newIdFor(c.link, used));
              piece.link = links.get(c.link);
            }
          }
          rows.get(rt).push(piece);
        }
        for (const m of raw.markers || []) {
          const time = (isNum(m) ? m : m.t) / u;
          if (time >= a && time < b) {
            const t = r((offset + time - a) * u);
            notes.push(isNum(m) ? t : { ...m, t });
          }
        }
        offset += b - a;
      }
      if (!total) throw new EditError('Those pieces contain no clips.');
      for (const [track, clips] of rows) track.clips = clips;
      if (raw.markers) raw.markers = notes;
      raw.duration = r(offset * u);
      summary = 'Kept the chosen pieces in order';
      break;
    }
    case 'ripple':
    case 'extract': {
      let ranges;
      if (op.type === 'ripple') {
        const es = (Array.isArray(op.ids) ? op.ids : []).map(get);
        if (!es.length) throw new EditError('Select the clips whose time should come out.');
        ranges = es.map(e => [e.clip.start, e.clip.end]);
      } else ranges = (Array.isArray(op.ranges) ? op.ranges : []).map(x => [+x[0], +x[1]]);
      ranges = ranges.map(([a, b]) => [snap(Math.min(a, b)), snap(Math.max(a, b))]).filter(([a, b]) => b - a >= f - 1e-9).sort((x, y) => x[0] - y[0]);
      const merged = [];
      for (const g of ranges) { const last = merged[merged.length - 1]; if (last && g[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], g[1]); else merged.push(g.slice()); }
      if (!merged.length) throw new EditError('There is no stretch of time to take out.');
      const gone = [], cut = [];
      // Latest stretch first, so the earlier ones are still where they were.
      for (const [a, b] of merged.slice().reverse()) {
        const L = (b - a) * u;
        for (const e of [...map.values()]) {
          if (!e.rt.clips.includes(e.c)) continue;
          const s = e.c.start / u, en = (e.c.start + e.c.dur) / u;          // where the clip is now (earlier stretches already applied)
          if (en <= a + EDGE) continue;
          if (s >= b - EDGE) { moveBy(e.c, -L, r); continue; }
          if (s >= a - EDGE && en <= b + EDGE) { e.rt.clips.splice(e.rt.clips.indexOf(e.c), 1); gone.push(e); continue; }
          if (s < a - EDGE && en > b + EDGE) {
            const right = clone(e.c);
            right.id = newIdFor(e.c.id, used);
            const off = (b - s) * u;
            cutHead(right, e.clip, off, r);
            moveBy(right, -L, r);
            cutTail(e.c, e.clip, (a - s) * u, r);
            insertAfter(e, right);
            cut.push(e); ids.push(right.id);
            continue;
          }
          if (s < a - EDGE) { cutTail(e.c, e.clip, (a - s) * u, r); cut.push(e); continue; }
          // starts inside the stretch, ends after it
          cutHead(e.c, e.clip, (b - s) * u, r);
          moveBy(e.c, -L, r);
          cut.push(e);
        }
        if (Array.isArray(raw.markers)) {
          raw.markers = raw.markers.filter(m => { const t = isNum(m) ? m : m && m.t; return !(isNum(t) && t / u > a - EDGE && t / u < b - EDGE); })
            .map(m => { const t = isNum(m) ? m : m && m.t; if (!isNum(t) || t / u < b - EDGE) return m; return isNum(m) ? r(m - L) : { ...m, t: r(m.t - L) }; });
        }
        if (isNum(raw.duration)) { const d = raw.duration / u; if (d >= b) raw.duration = r(raw.duration - L); else if (d > a) raw.duration = r(a * u); }
      }
      removed = merged;
      ids.push(...cut.map(e => e.c.id));
      const total = merged.reduce((n, [a, b]) => n + (b - a), 0);
      const spans = merged.map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(', ');
      const goneTxt = gone.length ? `; removed ${list([...new Set(gone.map(where))])}` : '';
      const cutTxt = cut.length ? `; shortened ${list([...new Set(cut.map(where))])}` : '';
      summary = `Took ${spans} (${secs(total)}) out of the whole video, and everything after it moved ${secs(total)} earlier${goneTxt}${cutTxt}`;
      break;
    }

    default:
      throw new EditError(`Unknown edit "${op && op.type}".`);
  }

  // The video's own length, when the file sets one: it keeps ending where the clips end.
  if (op.type !== 'split' && op.type !== 'ripple' && op.type !== 'extract' && isNum(raw.duration)) {
    const after = normalizeTimeline({ ...raw, duration: undefined }, { mediaInfo }).comp;
    const newEnd = after ? Math.max(0, ...after.tracks.flatMap(t => t.clips.map(c => c.end))) : oldEnd;
    const d = raw.duration / u;
    if (Math.abs(d - oldEnd) <= f + 1e-6 || newEnd > d + 1e-6) raw.duration = r(newEnd * u);
  }

  // Both sides of a split already passed the displayed-frame test.
  const slivers = op.type === 'split' ? new Set() : dropSlivers(rawIn, raw, f, u);
  if (slivers.size) { ids = ids.filter(x => !slivers.has(String(x))); select = Array.isArray(select) ? select.filter(x => !slivers.has(String(x))) : slivers.has(String(select)) ? null : select; }

  // Never hand back a timeline with a new kind of error (a piece of a clip whose file is missing has the same one).
  const check = normalizeTimeline(raw, { mediaInfo });
  const errs = p => p.filter(x => x.level === 'error');
  const before = new Set(errs(P.problems).map(x => x.msg));
  const fresh = check.comp ? errs(check.problems).filter(x => !before.has(x.msg)) : [{ msg: 'the timeline could not be read' }];
  if (fresh.length) throw new EditError(`That edit would break the timeline: ${fresh[0].msg}`);

  return { raw, summary, ids: [...new Set(ids)], select, removed };
}

/** Where the notes go when stretches of time come out of the video (seconds; the latest stretch is applied first). */
export function shiftTime(t, removed) {
  if (!isNum(t)) return t;
  let out = t;
  for (const [a, b] of [...removed].sort((x, y) => y[0] - x[0])) {
    if (out >= b) out -= b - a;
    else if (out > a) out = a;
  }
  return out;
}
