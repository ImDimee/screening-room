// The changes that came with version 2: captions in one go, styles, looks, zooms, movement, transitions, rows and the two ready
// formats. Same rule as ops.js: a project goes in, a new project comes out, or a plain sentence says why not. No page needed here.
import { normalizeTimeline, frameAt } from './comp.js';
import { applyEdit, trimLimits, EditError } from './edit.js';
import { follow } from './follow.js';

const num = v => typeof v === 'number' && Number.isFinite(v);
const r6 = v => Math.round(v * 1e6) / 1e6, r3 = v => Math.round(v * 1e3) / 1e3;
const COLOR = /^#[0-9a-f]{6}$/i;
const short = s => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 40 ? t.slice(0, 40) + '…' : t; };
const no = why => { throw new EditError(why); };
const within = (a, b) => v => num(v) && v >= a && v <= b;
const yes = v => typeof v === 'boolean';
const oneOf = (...list) => v => list.includes(v);
const orNull = ok => v => v === null || ok(v);

export const FONTS = ['Inter', 'Nunito', 'Arimo', 'Montserrat', 'Segoe UI', 'Arial', 'Georgia', 'Impact', 'Consolas'];
const STYLE = {
  font: v => typeof v === 'string' && /^[\w -]{1,60}$/.test(v), size: within(8, 1000), fill: v => COLOR.test(v), stroke: orNull(v => COLOR.test(v)), strokeWidth: within(0, 100),
  weight: v => num(v) && v >= 100 && v <= 900, italic: yes, uppercase: yes, align: oneOf('left', 'center', 'right'), letterSpacing: within(-50, 200), lineHeight: within(0.5, 4),
  maxWidth: within(16, 20000), mode: oneOf('block', 'reveal', 'karaoke', 'one'), highlight: orNull(v => COLOR.test(v)), group: within(0, 100), anchor: oneOf('top', 'center', 'bottom', 'left', 'right'),
};
/** The style words of an operation, checked, as they stand on a text clip. `null` takes something off. */
function styleFrom(op, size) {
  const out = {};
  for (const [k, ok] of Object.entries(STYLE)) {
    if (!Object.hasOwn(op, k) || op[k] === undefined) continue;
    let v = op[k];
    if (k === 'mode' && v === 'group') v = 'block';
    if (!ok(v)) no(`That value for "${k}" cannot be used.`);
    out[k] = v;
  }
  const s = out.size || size || 80;
  if (op.pop === true) out.enter = { type: 'pop', per: 'word', dur: 0.13, amount: 0.3 };
  if (op.pop === false) out.enter = null;
  if (Object.hasOwn(op, 'glow')) out.glow = op.glow ? { color: COLOR.test(op.glow) ? op.glow : '#ffffff', blur: Math.round(s * 0.4) } : null;
  if (Object.hasOwn(op, 'shadow')) out.shadow = op.shadow ? { color: 'rgba(0,0,0,0.7)', blur: Math.round(s * 0.16), x: 0, y: Math.round(s * 0.06) } : null;
  if (Object.hasOwn(op, 'box')) out.box = op.box ? { color: [op.box, op.box.color].find(c => COLOR.test(c) || /^rgba\(\d{1,3}, ?\d{1,3}, ?\d{1,3}, ?[\d.]{1,5}\)$/.test(c)) || '#000000', padX: Math.round(s * 0.32), padY: Math.round(s * 0.14), radius: Math.round(s * 0.18) } : null;
  return out;
}
/** Words without times get even ones by their length, so a caption typed by hand can also light up word by word. */
function spreadOver(text, dur) {
  const words = String(text).split(/\s+/).filter(Boolean).slice(0, 2000), all = words.reduce((n, w) => n + w.length + 2, 0) || 1; let at = 0;
  return words.map(w => { const from = at; at += (w.length + 2) / all * dur; return [r3(from), w, r3(at)]; });
}
/** The height of the moving line while a clip is there: one number, or keys of that clip when the line moves under it. Null without a line. */
function lineUnder(raw, clip) {
  const keys = raw.tracks.flatMap(t => t.clips).filter(c => c.part === 'line').sort((a, b) => a.start - b.start).flatMap(c => (Array.isArray(c.y) ? c.y.map(k => [k[0] + c.start, k[1]]) : [[c.start, c.y], [c.start + c.dur, c.y]])).filter(k => num(k[0]) && num(k[1]));
  if (!keys.length) return null;
  const value = t => { if (t <= keys[0][0]) return keys[0][1]; for (let k = 1; k < keys.length; k++) if (t <= keys[k][0]) { const [p, q] = [keys[k - 1], keys[k]]; return p[1] + (q[1] - p[1]) * (t - p[0]) / Math.max(1e-6, q[0] - p[0]); } return keys[keys.length - 1][1]; };
  const a = clip.start || 0, b = a + (clip.dur || 0), out = [a, ...keys.map(k => k[0]).filter(t => t > a + 1e-6 && t < b - 1e-6), b].map(t => [r3(t - a), Math.round(value(t) * 10) / 10]);
  return out.every(k => Math.abs(k[1] - out[0][1]) < 0.5) ? out[0][1] : out;
}
/** Words that stand on the moving line go with it, until they are put somewhere else. */
function rideLine(raw, clip) { const y = lineUnder(raw, clip); if (y === null) { delete clip.follow; return; } clip.follow = 'line'; clip.y = y; }
function dress(clip, style) { for (const [k, v] of Object.entries(style)) if (v === null || (k === 'group' && !v)) delete clip[k]; else clip[k] = v; }

const PLACE = { x: within(-20000, 20000), y: within(-20000, 20000), scale: within(0.01, 20), rotate: within(-3600, 3600), opacity: within(0, 1), w: within(2, 20000), h: within(2, 20000) };
const KEYED = ['x', 'y', 'w', 'h', 'scale', 'rotate', 'opacity', 'gain'];

export const LOOKS = {
  none: ['No look', {}], crisp: ['Crisp', { contrast: 1.12, saturate: 1.12 }], vivid: ['Vivid', { contrast: 1.08, saturate: 1.45 }], warm: ['Warm', { sepia: 0.2, saturate: 1.2, brightness: 1.03 }],
  cold: ['Cold', { hue: -10, saturate: 0.9, contrast: 1.05 }], film: ['Film', { contrast: 0.94, saturate: 0.84, sepia: 0.12, brightness: 1.03 }], dark: ['Dark', { brightness: 0.84, contrast: 1.18 }],
  soft: ['Soft', { brightness: 1.08, contrast: 0.9, saturate: 0.95 }], grey: ['Black and white', { grayscale: 1, contrast: 1.1 }],
};
export const EFFECTS = {
  shake: ['Shake', () => ({ shake: 16 })], glitch: ['Glitch', () => ({ glitch: 0.5, ca: 8 })], flash: ['Flash', d => ({ flash: [[0, 0.9], [d, 0, 'outCubic']] })], colours: ['Color split', () => ({ ca: 14 })],
  vignette: ['Dark edges', () => ({ vignette: 0.7 })], grain: ['Film grain', () => ({ grain: 0.22 })], glow: ['Glow', () => ({ bloom: 0.8 })], blur: ['Blur', () => ({ blur: 12 })],
  pixels: ['Pixels', () => ({ pixelate: 18 })], lines: ['Old screen', () => ({ scanlines: 0.5, vignette: 0.35 })], grey: ['No color', () => ({ saturate: 0, contrast: 1.1 })],
};
const FX = { zoom: within(0.2, 10), x: within(-8000, 8000), y: within(-8000, 8000), rotate: within(-360, 360), shake: within(0, 200), ca: within(0, 100), vignette: within(0, 2), grain: within(0, 1), flash: within(0, 1), exposure: within(0, 4),
  contrast: within(0, 4), saturate: within(0, 4), temperature: within(-1, 1), glitch: within(0, 1), pixelate: within(0, 200), bloom: within(0, 4), blur: within(0, 200), scanlines: within(0, 1) };
export const TRANSITIONS = {
  dissolve: ['Dissolve', { type: 'fade' }], slide: ['Slide', { type: 'slide', from: 'right' }], push: ['Rise', { type: 'slide', from: 'bottom' }], wipe: ['Wipe', { type: 'wipe', from: 'left' }], zoom: ['Zoom', { type: 'zoom' }],
  spin: ['Spin', { type: 'spin' }], blur: ['Blur', { type: 'blur' }], whip: ['Whip', { type: 'whip', from: 'right' }], flash: ['Flash', { type: 'flash' }], black: ['Through black', { type: 'fade' }],
};

/** The largest part of the picture for a box of this shape that leaves the camera corner out. Parts of 1. */
export function gameWindow(face, source, target) {
  const ww = Math.min(1, target / source), hh = Math.min(1, source / target), mid = (from, room, size) => Math.min(Math.max((1 - size) / 2, from), from + room - size);
  const fit = (x, y, w, h) => { const k = Math.min(w / ww, h / hh, 1); return k > 0 ? { x: mid(x, w, ww * k), y: mid(y, h, hh * k), w: ww * k, h: hh * k } : null; };
  if (!face) return fit(0, 0, 1, 1);
  const right = face.x + face.w, low = face.y + face.h;
  const free = [fit(0, 0, 1, face.y), fit(0, low, 1, 1 - low), fit(0, 0, face.x, 1), fit(right, 0, 1 - right, 1)].filter(Boolean);
  const middle = b => Math.abs(b.x + b.w / 2 - 0.5) + Math.abs(b.y + b.h / 2 - 0.5);
  const best = free.sort((a, b) => b.w - a.w || middle(a) - middle(b))[0];
  if (!best || best.w < 0.05) no('Mark just the camera corner, not the whole picture.');
  return best;
}
const cropOf = b => ({ l: r6(Math.max(0, b.x)), t: r6(Math.max(0, b.y)), r: r6(Math.max(0, 1 - b.x - b.w)), b: r6(Math.max(0, 1 - b.y - b.h)) });

/** Clips that belong together (the face and the game of one recording) and still cover the same time. */
export function partners(raw, ids) {
  const all = raw.tracks.flatMap(t => t.clips), out = new Set(ids.map(String));
  for (const c of all) if (c.link && !out.has(String(c.id)) && all.some(o => out.has(String(o.id)) && o.link === c.link && Math.abs(o.start - c.start) < 0.002 && Math.abs(o.dur - c.dur) < 0.002)) out.add(String(c.id));
  return [...out];
}

/** The words of the white bar are not on the picture a second time right at the beginning: gives back the first captions when they only repeat
 *  them. The same words later in the video are said again there, so they stay, and so does a title somebody wrote. */
function repeatsBar(texts, bar) {
  const plainWords = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean).join(' '), want = plainWords(bar), out = new Set();
  if (!want) return out;
  for (let j = 0, sum = ''; j < texts.length && sum.length < want.length; j++) {
    sum = `${sum} ${plainWords(texts[j].text)}`.trim();
    if (sum === want) { for (let k = 0; k <= j; k++) out.add(texts[k]); break; }
    if (!want.startsWith(sum)) break;
  }
  return out;
}

const timeOf = m => (num(m) ? m : m?.t);
const markerAt = (all, at, near) => all.reduce((best, m) => { const d = Math.abs(timeOf(m) - at); return d <= near + 1e-3 && (!best || d < Math.abs(timeOf(best) - at)) ? m : best; }, null);

/** `old` is ops.js's own list of changes, for the ones that only grew. Gives back null for a change that is not from here. */
/** Makes cuts smaller where a piece of a video would be left that is shorter than 0.3 s. Never larger: no word is lost to it. */
export function wholePieces(raw, ranges) {
  const MIN = 0.3 + 1 / (num(raw.fps) && raw.fps > 0 ? raw.fps : 60);              // one picture more, for the snapping afterwards
  let cuts = [];
  for (const [a, b] of ranges.map(r => [r[0], r[1]]).sort((x, y) => x[0] - y[0])) { const last = cuts[cuts.length - 1]; if (last && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b); else cuts.push([a, b]); }
  if (raw.units === 'frames') return cuts;
  const clips = (raw.tracks || []).flatMap(t => t.clips || []).filter(c => c.type === 'video' && num(c.start) && num(c.dur));
  for (let round = 0, again = true; again && round < 4; round++) {
    again = false;
    for (const c of clips) {
      const s = c.start, e = c.start + c.dur, hit = cuts.filter(([a, b]) => b > s + 1e-6 && a < e - 1e-6);
      if (!hit.length) continue;
      for (let i = 0; i <= hit.length; i++) {
        const left = hit[i - 1], right = hit[i], p = left ? left[1] : s, q = right ? right[0] : e, long = q - p;
        if (long <= 1e-6 || long >= MIN - 1e-6) continue;
        let need = MIN - long;
        if (right) { const take = Math.min(need, Math.min(right[1], e) - right[0]); right[0] += take; need -= take; }
        if (left && need > 1e-6) left[1] -= Math.min(need, left[1] - Math.max(left[0], s));
        again = true;
      }
      cuts = cuts.filter(([a, b]) => b - a > 1e-3);
    }
  }
  return cuts;
}

export function moreOps(before, op, opts, old) {
  // Reject duplicates before linked clips are expanded into a set.
  if (Array.isArray(op?.ids) && new Set(op.ids.map(String)).size !== op.ids.length)
    no('The same clip was named twice, so nothing was changed.');
  const raw = structuredClone(before), { comp } = normalizeTimeline(raw, opts);
  if (!comp) return null;
  const used = new Set(); for (const t of raw.tracks) { used.add(String(t.id)); for (const c of t.clips || []) used.add(String(c.id)); }
  const make = stem => { let i = 1; while (used.has(stem + i)) i++; used.add(stem + i); return stem + i; };
  const seenAll = comp.tracks.flatMap(t => t.clips), seen = id => seenAll.find(c => c.id === String(id)), W = comp.width, H = comp.height;
  const find = id => { for (const track of raw.tracks) { const clip = track.clips.find(c => String(c.id) === String(id)); if (clip) return { track, clip }; } return no('That clip is not in the timeline any more.'); };
  const done = (summary, ids = [], select = ids) => ({ raw, summary, ids, select, removed: [] });
  const endOf = c => (c.start ?? 0) + (c.dur ?? 0), free = (t, a, b) => t.clips.every(c => endOf(c) <= a + 1e-4 || c.start >= b - 1e-4);
  const at = Math.max(0, Math.min(comp.duration, num(op.at) ? op.at : num(op.t) ? op.t : 0)), isSound = t => !!comp.tracks.find(x => x.id === String(t.id))?.isAudio;
  const mainTrack = () => raw.tracks.find(t => !isSound(t) && t.clips.some(c => c.type === 'video' && c.part !== 'face'));
  const lastPicture = () => raw.tracks.findLastIndex(t => t.kind !== 'text' && !isSound(t));
  const list = v => (Array.isArray(v) ? v : v == null ? [] : [v]).map(String);
  const spot = dur => { const d = Math.min(Math.max(1 / comp.fps, num(dur) ? dur : 1), comp.duration), a = Math.min(at, Math.max(0, comp.duration - d)); return { start: r6(a), dur: r6(d) }; };
  const known = (o, table) => { const out = {}; for (const [k, ok] of Object.entries(table)) if (Object.hasOwn(o, k) && o[k] !== undefined) { if (!ok(o[k])) no(`That value for "${k}" cannot be used.`); out[k] = o[k]; } return out; };
  const text = v => (typeof v === 'string' && v.trim() && v.length <= 5000 ? v : no('Write some text first (up to 5,000 characters).'));

  switch (op.type) {
    // ---- words ------------------------------------------------------------------------------
    case 'addText': {
      const { font, weight, stroke, strokeWidth, fill, size, dur, anchor, maxWidth, ...rest } = op, res = old(before, { type: 'addText', text: op.text, at: op.at, dur, ...(num(size) ? { size } : {}), ...(op.x !== undefined ? { x: op.x } : {}), ...(op.y !== undefined ? { y: op.y } : {}) }, opts);
      const clip = res.raw.tracks.flatMap(t => t.clips).find(c => c.id === res.ids[0]);
      dress(clip, styleFrom(op, clip.size));
      if (op.strokeWidth === 0 || op.stroke === null) { delete clip.strokeWidth; clip.stroke = null; }      // no outline means none, not the usual one
      if (clip.mode && clip.mode !== 'block' && !clip.words && num(clip.dur)) clip.words = spreadOver(clip.text, clip.dur);
      if (typeof op.part === 'string') clip.part = op.part.slice(0, 20);
      if (clip.mode === 'one' && op.group === undefined) clip.group = 1;
      if (op.follow === 'line') rideLine(res.raw, clip);
      if (op.part === 'bar') {
        // The words on the white bar get a row of their own, right above everything, and sit in the middle of the bar.
        const all = res.raw.tracks, from = all.find(t => t.clips.includes(clip)), bar = all.flatMap(t => t.clips).find(c => c.part === 'bar' && c.type === 'shape');
        delete clip.shadow; delete clip.glow; clip.name = 'Words on the bar'; if (bar) clip.y = bar.y;
        from.clips = from.clips.filter(c => c !== clip); if (!from.clips.length) all.splice(all.indexOf(from), 1);
        const others = all.flatMap(t => t.clips).filter(c => c.type === 'text' && c.part === 'caption').sort((a, b) => a.start - b.start), twice = repeatsBar(others, clip.text);
        for (const t of all) t.clips = t.clips.filter(c => !twice.has(c));
        for (let i = all.length - 1; i >= 0; i--) if (!all[i].clips.length && all[i].name === 'Captions') all.splice(i, 1);
        all.push({ id: make('barwords'), kind: 'text', name: 'Words on the bar', clips: [clip] });
      }
      return rest && res;
    }
    case 'moveWord': {
      const { track, clip } = find(op.id), c = seen(op.id), i = op.word, frame = 1 / comp.fps;
      if (raw.units === 'frames' || c?.type !== 'text' || !Number.isInteger(i) || !Number.isInteger(op.steps) || !op.steps) no('Choose a word to move.');
      // Work in seconds on the timeline. Store the resulting offsets relative to each caption.
      const absolute = caption => {
        const words = caption.words?.length ? caption.words : caption.text.trim().split(/\s+/).map((w, j, a) => ({ w, t: j * caption.dur / a.length }));
        return words.map((w, j) => [r6(caption.start + w.t), w.w ?? caption.text.split(/\s+/)[j], r6(caption.start + (w.end ?? words[j+1]?.t ?? caption.dur))]);
      };
      const save = (target, words, start, end) => {
        target.start = r6(start); target.dur = r6(end - start);
        delete target.wordsAt;
        target.words = words.map(([a, w, b]) => [r6(a - start), w, r6(Math.min(b, end) - start)]);
        if (!target.mode || target.mode === 'block') target.mode = 'reveal';
      };
      const words = absolute(c), word = words[i];
      if (!word) no('That word is no longer here.');
      const prev = i === 0 ? track.clips.filter(x => x !== clip && x.type === 'text' && endOf(x) <= c.start + 1e-5).sort((x,y) => endOf(y)-endOf(x))[0] : null;
      const before = prev && seen(prev.id), prior = before && absolute(before);
      const left = i ? words[i-1] : prior?.at(-1);
      const lower = left ? left[0] + frame : 0;
      const upper = Math.min(c.end, words[i+1]?.[0] ?? c.end) - frame;
      const steps = Math.sign(op.steps) * Math.min(Math.abs(op.steps), Math.floor(((op.steps > 0 ? upper - word[0] : word[0] - lower) + 1e-6) / 0.05));
      if (steps * op.steps <= 0) no('There is no room to move this word that way.');
      const at = r6(word[0] + steps * 0.05);
      if (left && (left[2] >= word[0] - 1e-5 || left[2] > at)) left[2] = at;
      if (before && (before.end > at || Math.abs(before.end - word[0]) < 1e-5)) save(prev, prior, before.start, at);
      word[0] = at;
      word[2] = Math.min(words[i+1]?.[0] ?? c.end, Math.max(word[2], at + frame));
      save(clip, words, i ? c.start : at, c.end);
      return done('Moved a caption word', [], null);
    }
    case 'setWord': {
      const { track, clip } = find(op.id), i = op.word ?? op.wordIndex;
      if (clip.type !== 'text' || typeof op.text !== 'string') no('Pick a caption and type a word.');
      const timed = Array.isArray(clip.words) && clip.words.length;
      const words = timed ? clip.words.map(w => Array.isArray(w) ? w[1] : w.w ?? w.text ?? w.word) : clip.text.trim().split(/\s+/);
      if (!Number.isInteger(i) || i < 0 || i >= words.length) no('That word is no longer here.');
      const value = op.text.trim();
      if (!value) {
        words.splice(i, 1);
        if (timed) clip.words.splice(i, 1);
        if (!words.length) {
          track.clips.splice(track.clips.indexOf(clip), 1);
          return done('Removed the empty caption');
        }
      } else {
        words[i] = value;
        if (timed) {
          const w = clip.words[i];
          if (Array.isArray(w)) { w[1] = value; w.length = Math.min(w.length, 3); }
          else for (const key of ['w', 'word', 'text']) if (Object.hasOwn(w, key)) w[key] = value;
        }
      }
      clip.text = text(words.join(' '));
      return done('Changed one word', [clip.id]);
    }
    case 'setText': {
      const { clip } = find(op.id);
      if (clip.type !== 'text') no('Select a text first.');
      const style = styleFrom(op, clip.size);
      if (Object.hasOwn(op, 'text')) {
        const words = text(op.text).split(/\s+/).filter(Boolean), times = clip.words;
        // Only a word was put right: every word keeps its moment. Else the moments belong to the old words.
        if (Array.isArray(times) && times.length === words.length) clip.words = times.map((w, i) => (Array.isArray(w) ? [w[0], words[i], w[2]] : { ...w, w: words[i], text: words[i] })); else if (clip.words && clip.mode && clip.mode !== 'block') clip.words = spreadOver(op.text, clip.dur); else { delete clip.words; delete clip.mode; }
        clip.text = op.text;
      } else if (!Object.keys(style).length) no('Nothing to change.');
      dress(clip, style);
      return done(`Changed text: ${short(clip.text)}`, [clip.id]);
    }
    case 'addCaptions': {
      const barText = raw.tracks.flatMap(t => t.clips).find(c => c.part === 'bar' && c.type === 'text')?.text, given0 = Array.isArray(op.captions) ? op.captions : Array.isArray(op.items) ? op.items : [];
      const twice = repeatsBar([...given0].sort((a, b) => a?.start - b?.start), barText), items = given0.filter(x => !twice.has(x));
      if (given0.length && !items.length) return done('These words already stand on the bar', [], null);
      if (!items.length || items.length > 5000) no('There are no captions to add.');
      // `replace`: only captions that were made from words before give way (all of them, or those that start in [from, to]). What a person wrote by hand stays.
      if (op.replace) { const [from, to] = Array.isArray(op.replace) ? op.replace : [-Infinity, Infinity]; for (const t of raw.tracks) t.clips = t.clips.filter(c => !(c.type === 'text' && c.part === 'caption' && (c.made === 'words' || /^cap\d+$/.test(String(c.id))) && c.start >= from - 1e-3 && c.start < to)); }
      const given = op.style && typeof op.style === 'object' ? op.style : {}, tall = H > W, size = Math.round(Math.min(W, H) * 0.074);
      const base = { size, fill: '#ffffff', stroke: '#000000', strokeWidth: Math.max(2, Math.round(size * 0.13)), weight: 800, x: Math.round(W / 2), y: Math.round(H * (tall ? 0.62 : 0.86)), maxWidth: Math.round(W * 0.76), ...known(given, { x: PLACE.x, y: PLACE.y }) };
      const row = { id: make('captions'), kind: 'text', name: 'Captions', clips: [] }, ids = [], style = styleFrom({ ...given, ...(given.mode === 'group' ? { mode: 'block' } : {}) }, size);
      // The entire film may be just one 60 fps frame. A caption cannot
      // borrow time from outside it. Keep the normal minimum otherwise.
      const least = Math.min(comp.duration, Math.max(0.02, 1 / comp.fps)); let lost = 0;
      for (const it of [...items].sort((a, b) => a.start - b.start)) {
        if (!it || !num(it.start) || !num(it.end) || typeof it.text !== 'string' || !it.text.trim() || it.end - it.start < least - 1e-6 || it.start >= comp.duration) { lost++; continue; }
        const last = row.clips[row.clips.length - 1], start = r6(Math.max(0, last ? Math.max(it.start, endOf(last)) : it.start)), end = Math.min(it.end, comp.duration);
        if (end - start < least - 1e-6) { lost++; continue; }
        const clip = { id: make('cap'), type: 'text', start, dur: r6(end - start), text: it.text.slice(0, 5000), ...base, part: 'caption', made: 'words' };
        const words = (Array.isArray(it.words) ? it.words : []).map(w => (Array.isArray(w) ? w : [w?.start ?? w?.t, w?.text ?? w?.w ?? w?.word, w?.end])).filter(w => num(w[0]) && w[1] != null);
        dress(clip, style);
        if (it.together === true && clip.mode === 'one') clip.mode = 'reveal';
        if (words.length) clip.words = words.map(w => [r3(w[0] - start), String(w[1]).slice(0, 200), r3((num(w[2]) ? w[2] : w[0] + 0.3) - start), ...(w[3] ? [1] : [])]);
        if (words.length && !clip.mode) clip.mode = 'block';
        if (!words.length) delete clip.mode;
        row.clips.push(clip); ids.push(clip.id);
      }
      if (!row.clips.length) no('Those captions have no usable times: each has to start before it ends and lie inside the video.');
      raw.tracks = raw.tracks.filter(t => t.clips.length || t.kind !== 'text'); raw.tracks.push(row);
      return done(`Added ${ids.length} captions${lost ? `. ${lost} had no usable time and stayed out` : ""}`, ids, []);
    }
    case 'styleCaptions': {
      const ids = new Set(list(op.ids)), texts = raw.tracks.flatMap(t => t.clips).filter(c => c.type === 'text'), own = texts.filter(c => c.part === 'caption');
      const which = ids.size ? texts.filter(c => ids.has(String(c.id))) : op.made ? own.filter(c => c.made === 'words') : own.length ? own : texts.filter(c => c.part !== 'setup' && c.part !== 'bar');
      if (!which.length) no('There are no captions yet.');
      const place = known(op, { x: PLACE.x, y: PLACE.y });
      for (const c of which) { dress(c, styleFrom(op, c.size)); Object.assign(c, place); if (!c.words) { if (op.mode && op.mode !== 'block' && num(c.dur)) c.words = spreadOver(c.text, c.dur); else delete c.mode; }
        // "One word" shows one, whatever the group was; any other way of coming shows the whole caption again.
        if (op.mode && op.group === undefined) { if (op.mode === 'one') c.group = 1; else delete c.group; }
        if (op.follow === 'line') rideLine(raw, c); else if (op.y !== undefined) delete c.follow; }
      return done(`Changed the look of ${which.length === 1 ? 'a caption' : `${which.length} captions`}`, which.map(c => c.id), null);
    }

    // ---- place, movement, colour ------------------------------------------------------------------
    case 'setPlace': {
      const { clip } = find(op.id), set = known(op, PLACE);
      if (!['text', 'video', 'image', 'shape'].includes(clip.type)) no('Select a text, picture or video first.');
      if (!Object.keys(set).length) no('Nothing to change.');
      Object.assign(clip, set);
      if (op.follow === 'line' && clip.type === 'text') rideLine(raw, clip); else if (op.y !== undefined) delete clip.follow;
      return done('Changed the place on screen', [clip.id]);
    }
    case 'setCrop': {
      const { clip } = find(op.id), c = known(op, { l: within(0, 0.98), t: within(0, 0.98), r: within(0, 0.98), b: within(0, 0.98) });
      if (!['video', 'image'].includes(clip.type)) no('Select a video or picture first.');
      clip.crop = { l: 0, t: 0, r: 0, b: 0, ...(clip.crop || {}), ...c };
      if (clip.crop.l + clip.crop.r > 0.98 || clip.crop.t + clip.crop.b > 0.98) no('That would cut the whole picture away.');
      if (!Object.values(clip.crop).some(Boolean)) delete clip.crop;
      return done('Cropped the picture', [clip.id]);
    }
    case 'flip': { const { clip } = find(op.id); if (op.h) clip.flipH = !clip.flipH; if (op.v) clip.flipV = !clip.flipV; return done('Turned the picture around', [clip.id]); }
    case 'fit': {
      if (typeof op.wholeWidth === 'boolean') {
        const games = (mainTrack()?.clips || []).filter(c => c.type === 'video' && c.part !== 'face' && (op.id == null || c.id === op.id));
        if (!games.length) no('Pick a game video first.');
        for (const c of games) {
          if (op.wholeWidth) c.wholeWidth = true;
          else delete c.wholeWidth;
        }
        return done(op.wholeWidth ? 'Shows the whole width' : 'Restored the framing', games.map(c => c.id), op.id == null ? null : [op.id]);
      }
      const { clip } = find(op.id); if (!['cover', 'contain'].includes(op.fit)) no('A picture can fill the frame or be shown whole.'); clip.fit = op.fit; return done(op.fit === 'cover' ? 'Fills the frame' : 'Shows the whole picture', [clip.id]);
    }
    case 'setKeys': case 'setZoom': {
      const { clip } = find(op.id), dur = seen(op.id)?.dur ?? clip.dur, keys = op.type === 'setZoom' ? { scale: (Array.isArray(op.keys) ? op.keys : []).map(k => [k.t, k.scale, 'inOutCubic']) } : op.keys;
      if (!keys || typeof keys !== 'object') no('There is no movement to set.');
      for (const [k, v] of Object.entries(keys)) {
        if (!KEYED.includes(k)) no(`"${short(k)}" cannot move.`);
        if (v === null || (Array.isArray(v) && !v.length)) { delete clip[k]; continue; }
        if (!Array.isArray(v) || v.length > 2000 || !v.every(x => Array.isArray(x) && num(x[0]) && num(x[1]))) no('A movement is a list of times and values.');
        clip[k] = v.map(x => [r3(Math.max(0, Math.min(dur, x[0]))), x[1], ...(typeof x[2] === 'string' ? [x[2].slice(0, 20)] : [])]).sort((a, b) => a[0] - b[0]);
      }
      return done('Changed the movement', [clip.id]);
    }
    case 'addZoom': {
      const amount = num(op.amount) ? Math.max(1.02, Math.min(6, op.amount)) : 1.35, { start, dur } = spot(op.dur ?? 1.6), ramp = Math.min(0.28, dur / 3);
      const px = num(op.x) ? Math.max(0, Math.min(1, op.x)) : 0.5, py = num(op.y) ? Math.max(0, Math.min(1, op.y)) : 0.5, side = (p, size) => Math.round(Math.max(-1, Math.min(1, (0.5 - p) * 2)) * size / 2 * (amount - 1));
      const move = v => [[0, v === amount ? 1 : 0], [r3(ramp), v, 'outCubic'], [r3(dur - ramp), v], [r3(dur), v === amount ? 1 : 0, 'inOutCubic']];
      const clip = { id: make('zoom'), type: 'fx', name: 'Zoom', start, dur, zoom: move(amount) }, x = side(px, W), y = side(py, H);
      if (op.made === 'format') {
        clip.made='format';
        for (const t of raw.tracks) if (t.kind==='fx')
          t.clips=t.clips.filter(c=>!(c.made==='format' && c.zoom));
      }
      if (x) clip.x = move(x); if (y) clip.y = move(y);
      const main = mainTrack(), i = main ? raw.tracks.indexOf(main) : -1; let row = raw.tracks.find(t => t.kind === 'fx' && t.name === 'Zooms' && free(t, start, start + dur));
      if (!row) { row = { id: make('zooms'), kind: 'fx', name: 'Zooms', clips: [] }; raw.tracks.splice(i + 1, 0, row); }
      row.clips.push(clip);
      return done('Added a zoom', [clip.id]);
    }
    case 'addEffect': {
      const e = Object.hasOwn(EFFECTS, op.kind) ? EFFECTS[op.kind] : no('That effect is not in this version.'), { start, dur } = spot(op.dur ?? (op.kind === 'flash' ? 0.4 : 2)), clip = { id: make('effect'), type: 'fx', name: e[0], start, dur, ...e[1](dur) };
      let row = raw.tracks.find((t, i) => t.kind === 'fx' && t.name === 'Effects' && i >= lastPicture() && free(t, start, start + dur));
      if (!row) { row = { id: make('effects'), kind: 'fx', name: 'Effects', clips: [] }; raw.tracks.splice(lastPicture() + 1, 0, row); }
      row.clips.push(clip);
      return done(`Added ${e[0].toLowerCase()}`, [clip.id]);
    }
    case 'setEffect': {
      const { clip } = find(op.id), set = known(op, FX);
      if (clip.type !== 'fx') no('Select an effect first.');
      if (num(op.amount)) { const a = Math.max(1.02, Math.min(6, op.amount)), was = Array.isArray(clip.zoom) ? Math.max(...clip.zoom.map(k => k[1])) : clip.zoom || 1; clip.zoom = Array.isArray(clip.zoom) ? clip.zoom.map(k => [k[0], k[1] === was ? a : k[1], ...k.slice(2)]) : a; for (const k of ['x', 'y']) if (Array.isArray(clip[k]) && was > 1) clip[k] = clip[k].map(v => [v[0], Math.round(v[1] * (a - 1) / (was - 1)), ...v.slice(2)]); }
      Object.assign(clip, set);
      return done('Changed the effect', [clip.id]);
    }
    case 'setLook': {
      const ids = op.ids ? list(op.ids) : list(op.id); if (!ids.length) no('Select a video or picture first.');
      const set = known({ ...op, brightness: op.brightness ?? op.bright }, { brightness: within(0, 4), contrast: within(0, 4), saturate: within(0, 4), blur: within(0, 100), hue: within(-180, 180), grayscale: within(0, 1), sepia: within(0, 1) });
      const look = op.look == null ? null : Object.hasOwn(LOOKS, op.look) ? LOOKS[op.look] : no('That look is not in this version.');
      for (const id of partners(raw, ids)) {
        const { clip } = find(id); if (!['video', 'image'].includes(clip.type)) { if (ids.length === 1) no('Select a video or picture first.'); continue; }
        const f = { ...(look ? {} : clip.filter), ...(look ? look[1] : {}), ...set };
        for (const [k, v] of Object.entries(f)) if (v === (['brightness', 'contrast', 'saturate'].includes(k) ? 1 : 0)) delete f[k];
        if (Object.keys(f).length) clip.filter = f; else delete clip.filter;
        if (look) clip.look = op.look; else if (clip.look && Object.keys(set).length) delete clip.look;
      }
      return done(look ? `Look: ${look[0]}` : 'Changed the colors', ids);
    }

    case 'setAnimation': {
      const { clip } = find(op.id), dur = seen(op.id)?.dur ?? 1; if (!['text', 'video', 'image', 'shape'].includes(clip.type)) no('Select a text, picture or video first.');
      for (const [k, to] of [['in', 'enter'], ['out', 'exit']]) if (Object.hasOwn(op, k)) {
        const a = op[k]; if (!a || a.type === 'none') { delete clip[to]; continue; }
        if (!['fade', 'pop', 'zoom', 'slide', 'rise', 'drop', 'spin', 'blur', 'wipe', 'whip'].includes(a.type)) no('That movement is not in this version.');
        clip[to] = { type: a.type, dur: r3(Math.min(num(a.dur) ? Math.max(0.05, a.dur) : 0.3, dur)) };
      }
      return done('Changed how it comes and goes', [clip.id]);
    }
    case 'addMedia': {
      if (op.kind === 'video' && op.over && op.info) {                      // a second video on its own row, over the first
        const start = Math.min(at, Math.max(0, comp.duration - 0.1)), clip = { id: make('overlay'), type: 'video', src: op.src, start: r6(start), in: 0, dur: r6(op.info.duration), audio: !!op.info.hasAudio, x: Math.round(W / 2), y: Math.round(H / 2), scale: 0.6 };
        raw.tracks.splice(lastPicture() + 1, 0, { id: make('overlays'), kind: 'video', name: 'On top', clips: [clip] });
        return done('Added a video on top', [clip.id]);
      }
      const res = old(before, op, opts); if (op.kind === 'image' && num(op.dur)) { const c = res.raw.tracks.flatMap(t => t.clips).find(x => x.id === res.ids[0]); c.dur = r6(Math.max(0.1, Math.min(op.dur, comp.duration - c.start))); }
      return res;
    }

    // ---- between clips ------------------------------------------------------------------------------
    case 'transition': case 'setTransition': {
      const kind = op.kind || op.to, ids = partners(raw, [op.id]), first = seen(op.id) || no('That clip is not in the timeline any more.');
      const t = kind === 'none' || kind == null ? null : Object.hasOwn(TRANSITIONS, kind === 'fade' ? 'dissolve' : kind) ? TRANSITIONS[kind === 'fade' ? 'dissolve' : kind] : no('That transition is not in this version.');
      if (!['video', 'image'].includes(first.type)) no('Select a video or picture first.');
      for (const id of ids) {
        const { track, clip } = find(id), s = seen(id), row = comp.tracks.find(x => x.id === String(track.id)).clips, before2 = row.filter(c => c !== s && c.start < s.start - 1e-4 && c.end >= s.start - 0.05).pop();
        const prev = before2 ? find(before2.id).clip : null;
        delete clip.enter; delete clip.fadeIn;
        if (prev) { const over = r6(before2.end - s.start); if (over > 1e-3) prev.dur = r6(before2.dur - over); delete prev.exit; delete prev.fadeOut; }       // the earlier one goes first
        if (!t) continue;
        // A dissolve extends the previous video. Its already extended length must not set the next overlap.
        const dissolve = (kind === 'dissolve' || kind === 'fade') && prev?.type === 'video' && s.type === 'video';
        const cap = dissolve ? s.dur : Math.min(s.dur / 2, before2 ? before2.dur / 2 : Infinity);
        const d = r6(Math.min(num(op.dur) ? Math.max(0.1, Math.min(3, op.dur)) : 0.5, cap));
        if (kind === 'black') { clip.enter = { ...t[1], dur: r6(d / 2) }; if (prev) prev.exit = { type: 'fade', dur: r6(d / 2) }; continue; }
        clip.enter = { ...t[1], dur: d };
        // The clip before goes on under the new one while there is more of its file, and its sound goes down as the new one comes up.
        if (prev && prev.type === 'video') {
          const limit = trimLimits({ ...before2, end: s.start, dur: s.start - before2.start }, opts.mediaInfo, comp.fps).endMax, more = r6(Math.max(0, Math.min(d, limit - s.start)));
          if (more > 1 / comp.fps) { prev.dur = r6((prev.dur ?? before2.dur) + more); if (prev.audio) prev.fadeOut = more; if (clip.audio) clip.fadeIn = more; }
        }
      }
      return done(t ? `Transition: ${t[0]}` : 'Took the transition out', [String(op.id)]);
    }

    // ---- rows, copies, shapes -------------------------------------------------------------------------
    case 'duplicate': case 'paste': {
      const from = op.type === 'paste' ? (Array.isArray(op.clips) ? op.clips : []) : partners(raw, list(op.ids)).map(id => { const { track, clip } = find(id); return { track: String(track.id), kind: track.kind, name: track.name, clip }; });
      if (!from.length || from.length > 500) no('Pick a clip first.');
      const a = Math.min(...from.map(f => f.clip.start)), b = Math.max(...from.map(f => endOf(f.clip))), by = op.type === 'paste' ? at - a : b - a, ids = [], names = new Map(), rows = new Map();
      for (const f of from) {
        const clip = structuredClone(f.clip); clip.id = make(String(clip.type || 'clip') + '-copy'); clip.start = r6(Math.max(0, clip.start + by));
        if (clip.link) { if (!names.has(clip.link)) names.set(clip.link, make('pair')); clip.link = names.get(clip.link); }
        let row = rows.get(f.track) || raw.tracks.find(t => String(t.id) === f.track); if (!row || !free(row, clip.start, endOf(clip))) {
          const kind = String(f.kind || 'video'), neighbour = raw.tracks.findIndex(t => String(t.id) === f.track); row = { id: make(kind), kind, name: String(f.name || 'Copy').slice(0, 60), clips: [] };
          raw.tracks.splice(neighbour < 0 ? raw.tracks.length : neighbour + 1, 0, row); rows.set(f.track, row);
        }
        row.clips.push(clip); ids.push(clip.id);
      }
      return done(op.type === 'paste' ? 'Pasted' : 'Made a copy', ids);
    }
    case 'addShape': {
      const s = known(op, { shape: oneOf('rect', 'circle'), fill: v => COLOR.test(v), radius: within(0, 2000), ...PLACE }), { start, dur } = spot(op.dur ?? 3);
      const clip = { id: make('shape'), type: 'shape', name: s.shape === 'circle' ? 'Circle' : 'Box', start, dur, shape: 'rect', fill: '#ffffff', x: Math.round(W / 2), y: Math.round(H / 2), w: Math.round(W * 0.3), h: Math.round(W * 0.3), ...s };
      raw.tracks.splice(lastPicture() + 1, 0, { id: make('shapes'), kind: 'video', name: 'Shape', clips: [clip] });
      return done('Added a shape', [clip.id]);
    }
    case 'setShape': { const { clip } = find(op.id); if (clip.type !== 'shape') no('Select a shape first.'); Object.assign(clip, known(op, { shape: oneOf('rect', 'circle'), fill: v => COLOR.test(v), radius: within(0, 2000), strokeWidth: within(0, 200), stroke: v => COLOR.test(v) })); return done('Changed the shape', [clip.id]); }
    case 'moveTrack': {
      const i = raw.tracks.findIndex(t => String(t.id) === String(op.track)), by = Math.sign(op.by || 0); if (i < 0) no('That track is not there any more.');
      let j = i + by; while (raw.tracks[j] && isSound(raw.tracks[j]) !== isSound(raw.tracks[i])) j += by;
      if (!raw.tracks[j] || !by) no('That row is already at the edge.');
      raw.tracks.splice(j, 0, raw.tracks.splice(i, 1)[0]);
      return done(by > 0 ? 'Moved the row to the front' : 'Moved the row to the back', [], null);
    }
    case 'deleteTrack': {
      const t = raw.tracks.find(x => String(x.id) === String(op.track)); if (!t) no('That track is not there any more.');
      if (t === mainTrack() && !op.sure) no('That row holds the video itself. Delete its pieces instead.');
      raw.tracks = raw.tracks.filter(x => x !== t); if (!raw.tracks.some(x => x.clips.length)) no('That is the last row.');
      return done(`Deleted the row ${short(t.name)}`, [], []);
    }
    case 'trackSet': {
      if (!Object.hasOwn(op, 'duck') && !Object.hasOwn(op, 'name')) return null;
      const t = raw.tracks.find(x => String(x.id) === String(op.track)); if (!t) no('That track is not there any more.');
      if (typeof op.name === 'string' && op.name.trim()) t.name = op.name.trim().slice(0, 40);
      if (Object.hasOwn(op, 'duck')) { if (op.duck) t.duck = { under: ['video', 'voice'], by: num(op.duck) ? Math.max(1, Math.min(40, op.duck)) : 10 }; else delete t.duck; }
      for (const k of ['muted', 'hidden']) if (yes(op[k])) t[k] = op[k]; if (within(-60, 24)(op.gain)) t.gain = op.gain;
      return done(`Changed track ${short(t.name)}`, [], null);
    }
    // One marker for one picture. Only that one is changed or goes: the nearest, never its neighbours.
    case 'setMarker': {
      const all = Array.isArray(raw.markers) ? raw.markers : [], here = markerAt(all, at, 0.5 / comp.fps), name = String(op.label || '').slice(0, 120);
      if (here && !name) no('There is a marker here already.');
      raw.markers = [...all.filter(m => m !== here), { ...(here && typeof here === 'object' ? here : {}), t: here ? timeOf(here) : r6(frameAt(at, comp.fps) / comp.fps), name }];
      return done(name ? 'Wrote a note' : 'Added a marker', [], null);
    }
    case 'deleteMarker': {
      const all = Array.isArray(raw.markers) ? raw.markers : [], here = markerAt(all, at, Math.max(0.5 / comp.fps, num(op.near) ? op.near : 0)); if (!here) no('There is no marker here.');
      raw.markers = all.filter(m => m !== here); return done('Took a marker away', [], null);
    }

    // ---- the picture as a whole ---------------------------------------------------------------------------
    case 'canvas': {
      const res = old(before, op, opts); if (!res || op.fps == null) return res;
      if (!within(1, 120)(op.fps)) no('Pictures a second can be from 1 to 120.');
      res.raw.fps = op.fps; return res;
    }
    case 'layout': {
      const main = mainTrack(), mode = op.mode; if (!main) no('Open a video first.');
      if (!['full', 'stacked', 'white-bar', 'moving-line'].includes(mode)) no('That layout is not in this version.');
      raw.tracks = raw.tracks.map(t => ({ ...t, clips: t.clips.filter(c => !['face', 'bar', 'line'].includes(c.part)) })).filter(t => t.clips.length || !['Face camera', 'White bar', 'Line', 'Words on the bar'].includes(t.name));
      const row = raw.tracks.find(t => t.id === main.id), videos = row.clips.filter(c => c.type === 'video');
      for (const c of videos) { for (const k of ['x', 'y', 'w', 'h', 'crop', 'link']) delete c[k]; }
      const strip = mode !== 'white-bar' && num(op.top) && op.top > 0 ? Math.round(H * Math.min(0.2, op.top)) : 0;      // room for one line above everything
      if (mode === 'full' && !strip) return done('Single picture', [], null);
      if (mode === 'full' || (mode === 'white-bar' && !op.face)) {
        // No face camera: the bar stands at the top and the one picture fills everything under it.
        const bar = strip || Math.round(H * 300 / 1920), whole = { start: 0, dur: r6(comp.duration) };
        for (const c of videos) { const probe = opts.mediaInfo?.(c.src) || {}, ratio = (probe.width || 16) / (probe.height || 9); Object.assign(c, { x: W / 2, y: (H + bar) / 2, w: W, h: H - bar, fit: 'cover', crop: cropOf(gameWindow(null, ratio, W / (H - bar))) }); }
        let top = raw.tracks.indexOf(row) + 1; while (raw.tracks[top]?.name === 'Zooms') top++;
        raw.tracks.splice(top, 0, { id: make('bars'), kind: 'video', name: 'White bar', clips: [{ id: make('bar'), type: 'shape', part: 'bar', name: 'White bar', ...whole, shape: 'rect', fill: '#ffffff', x: W / 2, y: bar / 2, w: W, h: bar }] });
        return done('White bar', [], null);
      }
      const face = op.face; if (!face || !['x', 'y', 'w', 'h'].every(k => num(face[k]) && face[k] >= 0 && face[k] <= 1) || face.w < 0.02 || face.h < 0.02 || face.x + face.w > 1.001 || face.y + face.h > 1.001) no('Mark the face camera first.');
      const seam = Math.round(H * (mode === 'moving-line' ? 0.5 : mode === 'stacked' && num(op.line) ? Math.max(0.15, Math.min(0.85, op.line)) : 608 / 1920)), faces = [];
      for (const c of videos) {
        const probe = opts.mediaInfo?.(c.src) || {}, ratio = (probe.width || 16) / (probe.height || 9), link = make('pair');
        Object.assign(c, { link, x: W / 2, y: (H + seam) / 2, w: W, h: H - seam, fit: 'cover', crop: cropOf(gameWindow(face, ratio, W / (H - seam))) });
        const f = structuredClone(c); for (const k of ['enter', 'exit', 'filter', 'look', 'scale', 'rotate', 'gain', 'fadeIn', 'fadeOut']) if (k !== 'enter' && k !== 'exit') delete f[k];
        delete f.wholeWidth;
        Object.assign(f, { id: make('face'), part: 'face', name: 'Face camera', audio: false, x: W / 2, y: (seam + strip) / 2, h: seam - strip, crop: cropOf(face) });
        faces.push(f);
      }
      const i = raw.tracks.indexOf(row); let top = i + 1; while (raw.tracks[top]?.name === 'Zooms') top++;
      const add = [{ id: make('faces'), kind: 'video', name: 'Face camera', clips: faces }], whole = { start: 0, dur: r6(comp.duration) };
      if (mode === 'white-bar') add.push({ id: make('bars'), kind: 'video', name: 'White bar', clips: [{ id: make('bar'), type: 'shape', part: 'bar', name: 'White bar', ...whole, shape: 'rect', fill: '#ffffff', x: W / 2, y: Math.round(H * 720 / 1920), w: W, h: Math.round(H * 224 / 1920) }] });
      if (mode === 'moving-line') add.push({ id: make('lines'), kind: 'video', name: 'Line', clips: [{ id: make('line'), type: 'shape', part: 'line', name: 'Line', ...whole, shape: 'rect', fill: '#ffffff', x: W / 2, y: seam, w: W, h: Math.round(H * 26 / 1920) }] });
      if (strip) add.push({ id: make('bars'), kind: 'video', name: 'White bar', clips: [{ id: make('bar'), type: 'shape', part: 'bar', name: 'White bar', ...whole, shape: 'rect', fill: '#ffffff', x: W / 2, y: strip / 2, w: W, h: strip }] });
      raw.tracks.splice(top, 0, ...add);
      return done({ stacked: 'Face above, game below', 'white-bar': 'White bar', 'moving-line': 'Moving line' }[mode], [], null);
    }
    case 'moveLine': {
      const lines = raw.tracks.flatMap(t => t.clips).filter(c => c.part === 'line'), line = lines.find(c => at >= c.start - 1e-6 && at < endOf(c)); if (!line) no('This needs the Moving line format.');
      const to = num(op.to) ? Math.max(0.15, Math.min(0.85, op.to)) * H : no('Say how high the line should go.'), dur = num(op.dur) ? Math.max(0.05, Math.min(3, op.dur)) : 0.4;
      const path = c => (Array.isArray(c.y) ? c.y.map(k => [k[0] + c.start, k[1]]) : [[c.start, c.y]]), value = (keys, t) => { if (t <= keys[0][0]) return keys[0][1]; for (let k = 1; k < keys.length; k++) if (t <= keys[k][0]) { const [p, q] = [keys[k - 1], keys[k]]; return p[1] + (q[1] - p[1]) * (t - p[0]) / Math.max(1e-6, q[0] - p[0]); } return keys[keys.length - 1][1]; };
      const old2 = lines.flatMap(path).sort((x, y) => x[0] - y[0]), from = value(old2, at), steps = Array.from({ length: 9 }, (_, k) => { const p = k / 8, e = p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2; return [at + dur * p, from + (to - from) * e]; });
      const keys = [...old2.filter(k => k[0] < at - 1e-6), ...steps, ...old2.filter(k => k[0] > at + dur + 1e-6)];
      const cut = (c, f) => { const a = c.start, b = endOf(c), t = [a, ...keys.map(k => k[0]).filter(x => x > a + 1e-6 && x < b - 1e-6), b]; return t.map(x => [r3(x - a), Math.round(f(value(keys, x)) * 10) / 10]); };
      const riders = raw.tracks.flatMap(t => t.clips).filter(c => { if (c.type !== 'text' || c.part === 'bar' || c.part === 'setup') return false; if (c.follow === 'line') return true; const y = lineUnder(raw, c); return c.part === 'caption' && num(c.y) && num(y) && Math.abs(c.y - y) < H * 0.012; });
      const above = raw.tracks.flatMap(t => t.clips).find(c => c.part === 'bar' && c.type === 'shape'), strip = above && num(above.h) ? above.h : 0;
      for (const c of lines) c.y = cut(c, v => v);
      for (const c of riders) rideLine(raw, c);
      for (const c of raw.tracks.flatMap(t => t.clips).filter(x => x.link && x.type === 'video')) { if (c.part === 'face') { c.h = cut(c, v => v - strip); c.y = cut(c, v => (v + strip) / 2); } else { c.h = cut(c, v => H - v); c.y = cut(c, v => (H + v) / 2); } }
      return done('Moved the line', [line.id], null);
    }

    // ---- cutting: the face and the game of one recording always go together ----------------------------------
    case 'keepRanges': return applyEdit(before, op, opts);
    case 'cutRanges': {
      const ranges = (Array.isArray(op.ranges) ? op.ranges : []).filter(r => Array.isArray(r) && num(r[0]) && num(r[1]) && r[1] > r[0]);
      if (!ranges.length || ranges.length > 5000) no('There is nothing to cut out.');
      // One stretch that somebody asked for stays exact. Several together must not leave a flash of a picture between them.
      const kept = ranges.length > 1 ? wholePieces(raw, ranges) : ranges;
      return kept.length ? { again: { type: 'extract', ranges: kept } } : no('Those cuts would only leave pieces too short to see, so nothing was cut.');
    }
    case 'split': { const cut = frameAt(at, comp.fps) / comp.fps, o = { type: 'split', at: cut }; if (op.ids) { const inside = partners(raw, list(op.ids)).filter(id => { const s = seen(id); return s && cut > s.start + 1e-4 && cut < s.end - 1e-4; }); if (inside.length) o.ids = inside; else o.ids = list(op.ids); } return { again: o }; }
    case 'delete': {
      const ids = partners(raw, list(op.ids)), res = applyEdit(before, { type: 'delete', ids }, opts);
      return follow(before, res, opts, ids);
    }
    // What the Delete button does: `gap` 'close' takes the time out on every row, 'keep' leaves it. Both halves of a stacked recording,
    // and the captions and sounds that belong to them, always go together, whichever one was picked.
    case 'remove': {
      const ids = partners(raw, list(op.ids)), row = mainTrack(), pieces = (comp.tracks.find(t => t.id === String(row?.id))?.clips || []).filter(c => c.type === 'video');
      if (!ids.length) no('Click a piece first, then press Delete.');
      const gone = pieces.filter(c => ids.includes(c.id)), stay = pieces.filter(c => !ids.includes(c.id));
      if (gone.length && !stay.length) no('This is the whole video. Cut it first, then delete one piece.');
      const res = follow(before, applyEdit(before, { type: 'delete', ids }, opts), opts, ids);
      // Only time that no other piece of the video covers goes: where two pieces run into each other, the other one keeps its part.
      let ranges = op.gap === 'keep' ? [] : gone.map(c => [c.start, c.end]);
      for (const c of stay) ranges = ranges.flatMap(([a, b]) => [[a, Math.min(b, c.start)], [Math.max(a, c.end), b]].filter(([p, q]) => q - p > 0.5 / comp.fps));
      if (!ranges.length) return { ...res, select: [] };
      const out = applyEdit(res.raw, { type: 'extract', ranges }, opts);
      return { ...out, summary: gone.length === 1 ? 'Took a piece out' : `Took ${gone.length} pieces out`, select: [] };
    }
    case 'move': case 'trim': {
      const ids = op.type === 'move' ? list(op.ids) : [String(op.id)], rest = partners(raw, ids).filter(id => !ids.includes(id)), res = applyEdit(before, op, opts); let now = res;
      if (rest.length && op.type === 'move') now = applyEdit(res.raw, { type: 'move', ids: rest, by: op.by }, opts);
      else for (const id of rest) now = applyEdit(now.raw, { type: 'trim', id, edge: op.edge, at: op.at }, opts);
      return follow(before, { ...now, summary: res.summary, ids: res.ids, select: res.select }, opts, [...ids, ...rest]);
    }
    case 'setSpeed': {
      const rest = partners(raw, [op.id]).filter(id => id !== String(op.id)), res = old(before, op, opts); let now = res; for (const id of rest) now = old(now.raw, { ...op, id }, opts);
      return follow(before, { ...now, summary: res.summary, ids: res.ids, select: res.select }, opts, [String(op.id), ...rest]);
    }
    // A sound or a text that goes along with the video under it, or stands on its own.
    case 'tie': {
      const ids = list(op.ids ?? op.id); if (!ids.length) no('Pick a sound or a text first.');
      for (const id of ids) { const { clip } = find(id); if (!['audio', 'text'].includes(clip.type) || clip.part === 'bar') no('Only a sound or a text can go along with the video.'); clip.on = op.on === false ? null : 'video'; }
      return done(op.on === false ? 'Stands on its own now' : 'Goes along with the video now', ids);
    }
    default: return null;
  }
}
