// Captions: where they stand, how they look, how big they are. A person sees small pictures of their own video and picks
// one; numbers stay under "More". The places know what else is on the picture (a camera, a white bar, a line), so none of
// them ever lies on a face or under the buttons of an app.
import { h, put, icon, clamp, shortTime, toast } from './ui.js';
import { wordsBox, voiceBox, canListen, listening, replacingText } from './words.js';
import { wordsText } from './words-text.js';
import { FONTS } from '../core/more-ops.js';
import { rtlLine } from '../core/text.js';
import { evalKeys } from '../core/ease.js';
import { settings } from '../settings/settings.js';
import { CAPTION_LOOKS, lookStyle, safeWidth, captionOps, wordsLine } from './caption-looks.js';

const still = v => typeof v === 'number';
const SEAM = 608 / 1920;
/** A value that may move over time, at `t` seconds into its clip. Null when there is none. */
export const valueAt = (v, t) => (still(v) ? v : Array.isArray(v) && v.length ? evalKeys(v.map(k => (Array.isArray(k) ? { t: k[0], v: k[1], e: k[2] || 'linear' } : k)), t) : null);

/** Where captions can go in this video, and what they must not cover. All numbers are shares of the picture. */
export function captionPlaces({ width: W, height: H }, { face = null, bar = null, line = null, lineAt = 0.5 } = {}) {
  const place = (id, name, y) => ({ id, name, y });
  // Leave room above a two-line Title for uppercase accents and the outline.
  if (W >= H) return { kind: 'wide', first: 'low', list: [place('banner', 'On top', 0.16), place('middle', 'Middle', 0.5), place('low', 'Low', 0.86)], keep: [] };
  const seam = line ? lineAt : still(face?.h) && face.h > 0 && face.h < H ? face.h / H : SEAM, camera = !!face;      // a moving line: where it is now; else where the camera ends
  // A face sits in the middle of its camera; the app keeps the bottom and the lower right side for its own buttons.
  const keep = [...(camera ? [{ id: 'face', says: 'This covers the face', box: [0.3, seam * 0.34, 0.7, seam * 0.68] }] : []),
    { id: 'app', says: 'The app puts its buttons here', box: [0, 0.82, 1, 1] }, { id: 'app', says: 'The app puts its buttons here', box: [0.88, 0.42, 1, 0.82] }];
  if (bar) {
    const under = still(bar.y) && still(bar.h) ? (bar.y + bar.h / 2) / H : camera ? 832 / 1920 : 300 / 1920;
    return { kind: 'bar', first: 'under', keep, list: [...(camera ? [place('banner', 'On top', 0.07)] : []), place('under', 'Under the bar', under + 0.088), place('middle', camera ? 'In the game' : 'Middle', camera ? 0.62 : 0.5), place('low', 'Low', 0.73)] };
  }
  if (camera) return { kind: 'camera', first: 'line', keep, list: [place('banner', 'On top', 0.07), place('face', 'Under your face', seam * 0.86), place('line', 'On the line', line ? seam : wordsLine(seam)), place('middle', 'Middle', line ? (seam + 0.73) / 2 : 0.5), place('low', 'Low', 0.73)] };
  return { kind: 'full', first: 'low', keep, list: [place('banner', 'On top', 0.12), place('high', 'High', 0.3), place('middle', 'Middle', 0.5), place('low', 'Low', 0.73)] };
}
/** The place a height belongs to, when it is close enough to one. */
export const placeAt = (places, share, reach = 0.012) => places.list.filter(p => Math.abs(p.y - share) <= reach).sort((a, b) => Math.abs(a.y - share) - Math.abs(b.y - share))[0] || null;
/** What a box on the picture covers that has to stay free. The box is [left, top, right, bottom] in shares. */
export const covered = (places, [l, t, r, b]) => places.keep.filter(k => Math.min(r, k.box[2]) - Math.max(l, k.box[0]) > 0.008 && Math.min(b, k.box[3]) - Math.max(t, k.box[1]) > 0.004);

export function placesHere(ctx, t = ctx.editor.time()) {
  const lines = ctx.partClips('line'), line = lines.find(c => t >= c.start && t < c.start + c.dur) || lines[0], y = line && valueAt(line.y, t - line.start);
  return captionPlaces(ctx.size(), { face: ctx.part('face'), bar: ctx.part('bar'), line, ...(still(y) ? { lineAt: y / ctx.size().height } : {}) });
}

/** The look of a caption, as fields of an operation, at the size of this picture. */
export function captionStyle(ctx, id = settings.get('captionLook')) {
  return lookStyle(id, ctx.size());
}
/** The soft pop of a word when it comes. */
const pops = raw => raw?.enter?.type === 'pop' && raw.enter.per === 'word';
const modeOf = raw => (raw?.mode === 'karaoke' && !raw.highlight ? 'block' : raw?.mode || 'block');
/** The look a caption wears now, or null when it was made by hand. */
export function lookOf(c, raw) {
  const s = c?.style; if (!s) return null;
  return Object.keys(CAPTION_LOOKS).find(id => { const l = CAPTION_LOOKS[id].style; return !!l.uppercase === !!s.uppercase && !!l.box === !!raw?.box && (l.mode || 'block') === modeOf(raw) && Number(l.weight) === Number(s.weight) && !!l.pop === pops(raw) && !!l.highlight === !!(modeOf(raw) !== 'block' && raw?.highlight); }) || null;
}

// ---- one caption, or all of them together --------------------------------------------------------
const apart = new Set(); let nextPlace = null;         // the projects in which each caption is changed by itself
const together = ctx => !apart.has(ctx.editor.id);
/** The captions that belong together: those written as captions, else every text but the words on the bar. */
export function family(ctx) { const l = ctx.captions().filter(c => c.part !== 'setup' && c.part !== 'bar'), own = l.filter(c => c.part === 'caption'); return own.length ? own : l; }
const isOne = (ctx, c) => family(ctx).some(x => x.id === c.id);
export const movesAll = (ctx, c) => together(ctx) && isOne(ctx, c) && family(ctx).length > 1;
export function restyle(ctx, c, o) { return ctx.edit({ type: 'styleCaptions', ids: movesAll(ctx, c) ? family(ctx).map(x => x.id) : [c.id], ...o }); }

const lookFields = (ctx, id, list) => { const { mode, ...s } = captionStyle(ctx, id); return { ...s, ...(mode ? { mode } : list.some(c => (ctx.raw(c.id)?.mode || 'block') !== 'block') ? { mode: 'block' } : {}) }; };
const placeFields = (ctx, p) => ({ x: Math.round(ctx.size().width / 2), y: Math.round(ctx.size().height * p.y), ...onLine(ctx, p) });
/** Words put on a line that can move go with it. */
export const onLine = (ctx, p) => (p?.id === 'line' && ctx.partClips('line').length ? { follow: 'line' } : {});

/** What a caption wears now, also when it was changed by hand, as fields for another one. */
const wornBy = ({ style: s }, raw) => ({ size: s.size, fill: s.fill, stroke: s.stroke || null, strokeWidth: s.stroke ? s.strokeWidth || 0 : 0, weight: s.weight, uppercase: !!s.uppercase, box: raw.box ? raw.box.color || '#000000' : null, ...(raw.font ? { font: raw.font } : {}), shadow: !!raw.shadow, pop: pops(raw), ...(modeOf(raw) !== 'block' ? { mode: raw.mode, highlight: raw.highlight || null } : {}) });

/** A new caption at the white line, or right after the one that stands there. It stands and looks like the ones already there. */
export function newCaption(ctx, at) {
  const list = family(ctx);
  for (const c of list) {
    if (at < c.start - 1e-6) break;
    at = Math.max(at, c.end);
  }
  // addText clamps starts in the final half second backwards. Never let that overlap a caption.
  const end = ctx.editor.duration(), next = list.find(c => c.start > at);
  if (at > end - 0.5 || next && next.start - at < 0.3) { toast('There is no room for another caption here. Go to an earlier spot, or make the last caption shorter.', true); return; }
  const places = placesHere(ctx, at), like = list.filter(c => c.part === 'caption').pop(), base = like && ctx.raw(like.id);
  const lineY = base?.follow === 'line' ? places.list.find(x => x.id === 'line') : null;
  const op = { type: 'addText', text: 'Your words', at, dur: Math.min(3, (next?.start ?? end) - at), part: 'caption', maxWidth: safeWidth(ctx.size().width) };
  if (base && (still(base.y) || lineY)) return { ...op, ...wornBy(like, base), x: still(base.x) ? base.x : Math.round(ctx.size().width / 2), ...(lineY ? { y: Math.round(ctx.size().height * lineY.y), follow: 'line' } : { y: base.y }) };
  const p = places.list.find(x => x.id === nextPlace) || places.list.find(x => x.id === places.first);
  return { ...op, ...captionStyle(ctx), ...placeFields(ctx, p) };
}

// ---- the small pictures --------------------------------------------------------------------------
const WORDS = 'Your words here';
const sampleOf = c => { const w = String(c?.text || WORDS).split(/\s+/).filter(Boolean); return w.slice(0, 3).join(' ') || WORDS; };

/** Words the way the video shows them, drawn on a small picture: the same lines as in the video, a little bigger where there
 *  is room (`big` at most), and always whole inside the picture. Gives back the box they fill, in shares of the picture. */
export function drawWords(g, words, s, x, y, k, big, beat = null, maxHeight = 0.94) {
  beat ??= s.mode === 'reveal' ? words.split(' ').length - 1 : 1;      // at rest every word is there
  if (s.mode === 'one') { const w = words.split(' '); words = w[beat % w.length]; }
  const { width: cw, height: ch } = g.canvas, said = (s.uppercase ? words.toUpperCase() : words).split(' '), face = v => `${s.weight || 800} ${v}px "${s.font || 'Inter'}", system-ui, sans-serif`, wide = l => g.measureText(l.join(' ')).width;
  let size = s.size * k; g.font = face(size); g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const lines = [[]]; for (const w of said) { const l = lines[lines.length - 1]; if (l.length && wide([...l, w]) > cw * 0.76) lines.push([w]); else l.push(w); }
  const edge = s.box ? 0.7 : 0.3, most = Math.max(...lines.map(wide));      // `edge`: the outline or the box around the words, in letter sizes
  size *= Math.min(lines.length > 1 ? 1 : big, cw * 0.96 / (most + size * edge), ch * maxHeight / (size * (lines.length * 1.16 + edge / 2))); g.font = face(size); big = size / (s.size * k);
  const step = size * 1.16, space = g.measureText(' ').width, half = (lines.length * step + size * edge / 2) / 2, reach = (Math.max(...lines.map(wide)) + size * edge) / 2; let n = 0;
  y = clamp(y, half + ch * 0.01, ch - half - ch * 0.01);
  lines.forEach((l, i) => {
      const visible = s.mode === 'reveal' ? l.slice(0, Math.max(0, beat % said.length + 1 - n)) : l;
      const width = wide(visible), cy = y + (i - (lines.length - 1) / 2) * step; let at = x - width / 2;
    if (s.box) { const px = size * 0.3, py = size * 0.12; g.fillStyle = typeof s.box === 'string' ? s.box : s.box.color || '#000000'; g.beginPath(); g.roundRect(at - px, cy - size * 0.58 - py, width + px * 2, size * 1.16 + py * 2, size * 0.18); g.fill(); }
    const rtl = rtlLine(l.join(' '));
    g.direction = rtl ? 'rtl' : 'ltr';
    if (rtl) at += width;
    for (const w of l) {
      if (s.mode === 'reveal' && n > beat % said.length) { n++; continue; }      // not said yet
      if (rtl) at -= g.measureText(w).width;
      if (s.shadow) { g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = size * 0.16; g.shadowOffsetY = size * 0.06; }
      if (s.stroke && s.strokeWidth) { g.strokeStyle = s.stroke; g.lineWidth = Math.max(1.4, s.strokeWidth * k * big * 1.4); g.strokeText(w, at, cy); }
      g.shadowColor = 'transparent'; g.fillStyle = s.highlight && n === beat % said.length ? s.highlight : s.fill || '#ffffff'; g.fillText(w, at, cy); at += rtl ? -space : g.measureText(w).width + space; n++;
    }
  });
  return [(x - reach) / cw, (y - half) / ch, (x + reach) / cw, (y + half) / ch];
}
/** A piece of the person's own picture with words on it. `from` and `to` are the heights it shows, as shares. */
export function smallPicture(ctx, { style, words, at, from = 0, to = 1, big = 1.5, width = 176, maxHeight }) {
  const { width: W, height: H } = ctx.size(), high = H * (to - from), c = h('canvas', { class: 'cap-pic', 'aria-hidden': 'true' }); c.width = width; c.height = Math.round(width * high / W);
  const paint = beat => {
    const g = c.getContext('2d'), own = ctx.still(), k = width / W;
    if (own) { g.imageSmoothingQuality = 'high'; g.drawImage(own, 0, from * own.height, own.width, (to - from) * own.height, 0, 0, c.width, c.height); }
    else { const sky = g.createLinearGradient(0, 0, 0, c.height); sky.addColorStop(0, '#5f7f9c'); sky.addColorStop(1, '#41616b'); g.fillStyle = sky; g.fillRect(0, 0, c.width, c.height); }
    c.dataset.words = drawWords(g, words, style, c.width / 2, (at - from) * H * k, k, big, beat, maxHeight).map(v => v.toFixed(4)).join(' ');
    return !!own;
  };
  return { el: c, paint };
}
/** Paints now, and again when the video has a picture or the letters have come. */
export function paintAll(pictures) {
  let tries = 0; const go = () => { const ready = pictures.map(p => p.paint()).every(Boolean); if (!ready && tries++ < 12) setTimeout(() => { if (pictures.some(p => p.el.isConnected)) go(); }, 500); };
  go(); if (document.fonts?.status === 'loading') document.fonts.ready.then(() => pictures.forEach(p => p.paint()));
}
export const choice = (picture, name, on, onclick, cls = '') => h('button', { class: `cap-choice ${cls}${on ? ' on' : ''}`, type: 'button', 'aria-pressed': String(!!on), onclick }, picture, h('span', null, name));

/** The places, each as this video with the words standing there. */
function placeChoices(ctx, { style, words, now, set, pictures, drag = null }) {
  const places = placesHere(ctx), wide = places.kind === 'wide';
  const face = places.keep.find(k => k.id === 'face')?.box;
  return h('div', { class: `cap-places${wide ? ' wide' : ''}`, role: 'group', 'aria-label': 'Place' }, places.list.map(p => {
    const room = face && Math.max(face[1] - p.y, p.y - face[3]);
    const maxHeight = room > 0 ? Math.min(0.94, 1.9 * room) : undefined;
    const pic = smallPicture(ctx, { style, words, at: p.y, maxHeight, big: wide ? 1.7 : 1.5 }); pictures.push(pic); return choice(pic.el, p.name, now === p.id, () => set(p)); }),
    drag ? h('button', { class: 'cap-choice cap-drag', type: 'button', onclick: drag }, h('i', { 'aria-hidden': 'true', style: { aspectRatio: `${ctx.size().width} / ${ctx.size().height}` } }, icon('move', 20)), h('span', null, 'Drag it yourself')) : null);
}
let moreLooks = false;
/** The looks, each on a strip of this video: the three that pop up word by word first, the others folded. */
export function lookChoices(ctx, { words, now, at, set, pictures }) {
  const { width: W, height: H } = ctx.size(), all = Object.entries(CAPTION_LOOKS);
  // The three pop looks are low strips, so all of them are in sight at once, also in a narrow panel.
  const card = ([id, l]) => { const share = Math.min(1, W * (l.pop && W < H ? 0.31 : 0.46) / H), from = clamp(at - share / 2, 0, 1 - share), pic = smallPicture(ctx, { style: captionStyle(ctx, id), words, at: from + share / 2, from, to: from + share, big: W > H ? 2.2 : 1.35, width: 280 }); pictures.push(pic); const b = choice(pic.el, l.name, now === id, () => set(id)); b.dataset.look = id; if (l.style.mode) showMoving(b, pic); return b; };
  const grid = (list, cls = '') => h('div', { class: `cap-looks${cls}`, role: 'group', 'aria-label': 'Style' }, list.map(card));
  return [grid(all.filter(([, l]) => l.pop), ' pops'), h('details', { class: 'cap-more', open: moreLooks || !!(now && !CAPTION_LOOKS[now]?.pop), ontoggle: e => { if (e.target === e.currentTarget) moreLooks = e.target.open; } }, h('summary', null, 'More looks'), grid(all.filter(([, l]) => !l.pop)))];
}
/** A look whose words move shows that while the mouse or the keyboard is on it, and rests otherwise. */
export function showMoving(button, pic) {
  let beat = 0, clock = 0; const rest = () => { clearInterval(clock); clock = 0; if (pic.el.isConnected) pic.paint(); };
  const go = () => { if (clock) return; beat = 0; pic.paint(beat); clock = setInterval(() => { if (!pic.el.isConnected) { clearInterval(clock); return; } pic.paint(++beat); }, 420); };
  for (const k of ['pointerenter', 'focus']) button.addEventListener(k, go); for (const k of ['pointerleave', 'blur']) button.addEventListener(k, rest);
}
const block = (title, ...kids) => h('section', { class: 'cap-block' }, h('h3', null, title), ...kids);
const styleNow = (c, raw) => ({ ...c.style, box: raw?.box || null, mode: modeOf(raw), highlight: modeOf(raw) !== 'block' ? raw?.highlight || null : null });
const shareNow = (ctx, c) => { const y = c ? valueAt(c.y, clamp(ctx.editor.time() - c.start, 0, c.end - c.start)) : null; return still(y) ? y / ctx.size().height : null; };

/** The size as a slider between a small and a big A. */
function sizeSlider(ctx, c, raw) {
  const base = Math.min(ctx.size().width, ctx.size().height) / 1080, scale = still(raw.scale) ? raw.scale : 1, now = clamp(c.style.size * scale / base, 30, 200), ratio = c.style.size ? (c.style.strokeWidth || 0) / c.style.size : 0;
  const fields = v => { const size = Math.max(8, Math.round(v * base / scale)); return { size, ...(c.style.stroke ? { strokeWidth: Math.min(100, Math.round(size * ratio)) } : {}) }; };
  return h('div', { class: 'cap-size' }, h('i', { 'aria-hidden': 'true' }, 'A'), h('input', { type: 'range', min: 30, max: 200, step: 2, value: String(now), 'aria-label': 'Size',
    oninput: e => { Object.assign(c.style, fields(e.target.valueAsNumber)); delete c._layout; ctx.redraw(); }, onchange: e => restyle(ctx, c, fields(e.target.valueAsNumber)) }), h('i', { class: 'big', 'aria-hidden': 'true' }, 'A'));
}

// ---- the Captions tool ---------------------------------------------------------------------------
const opened = new Set();                              // the folded parts that are open, also after the panel is drawn anew
const folded = (id, title, ...kids) => h('details', { class: 'cap-more', open: opened.has(id), ontoggle: e => {
  if (e.target !== e.currentTarget) return;
  if (e.target.open) {
    if (!opened.has(id)) e.target.scrollIntoView({ block: 'start' });
    opened.add(id);
  } else opened.delete(id);
} }, h('summary', null, title), ...kids);
/** Captions from words that were heard, as operations: like the captions that are there already, else in the picked look and place. */
export function captionsFromWords(ctx, words) {
  const one = family(ctx).find(c => c.part === 'caption'), raw = one && ctx.raw(one.id), look = (one && lookOf(one, raw)) || settings.get('captionLook'), places = placesHere(ctx), at = one ? shareNow(ctx, one) : null;
  const p = (at != null && (placeAt(places, at) || { y: at })) || places.list.find(x => x.id === nextPlace) || places.list.find(x => x.id === places.first), ops = captionOps(words, { look, size: ctx.size(), place: placeFields(ctx, p) });
  if (one && ops.length) { const { mode, ...s } = wornBy(one, raw); ops.push({ type: 'styleCaptions', made: true, ...s, mode: mode || 'block' }); }
  return ops;
}
export function captionsPanel(ctx, el) {
  let text = null, deferred = false;
  const draw = () => {
    if (ctx.commitWord?.dirty()) { deferred = true; return; }
    deferred = false; text?.destroy(); text = drawCaptions(ctx, el, draw);
  };
  ctx.refreshWords = draw;
  ctx.deferTranscript = () => { deferred = true; };
  ctx.resumeTranscript = () => { if (deferred) draw(); };
  ctx.replacingWords = () => listening(ctx) || replacingText(ctx);
  const offs = [
    ctx.editor.on('parts', () => { if (ctx.commitWord?.dirty()) deferred = true; else if (!el.contains(document.activeElement)) draw(); }),
    ctx.editor.on('change', () => { if (ctx.commitWord?.dirty() && !ctx.commitWord.writing()) deferred = true; }),
    ctx.editor.on('time', () => text?.now(ctx.editor.time()))
  ];
  draw(); return () => {
    delete ctx.refreshWords; delete ctx.resumeTranscript; delete ctx.deferTranscript;
    text?.destroy(); for (const off of offs) off?.();
  };
}
function drawCaptions(ctx, el, draw) {
  const list = family(ctx), all = ctx.captions(), have = list.length > 0, places = placesHere(ctx), t = ctx.editor.time(), one = list.find(c => t >= c.start && t < c.end) || list[0] || null, raw = one && ctx.raw(one.id), pictures = [];
  const at = have ? shareNow(ctx, one) : null, picked = have ? (at == null ? null : placeAt(places, at)?.id) : (places.list.find(p => p.id === nextPlace)?.id || places.first), here = places.list.find(p => p.id === picked)?.y ?? at ?? 0.5;
  const style = have ? styleNow(one, raw) : captionStyle(ctx), look = have ? lookOf(one, raw) : settings.get('captionLook'), words = sampleOf(one), set = o => ctx.edit({ type: 'styleCaptions', ids: list.map(c => c.id), ...o });
  // Captions made from words wear the look and stand at the place that is picked here.
  const made = list.filter(c => { const r = ctx.raw(c.id); return r?.made === 'words' || /^cap\d+$/.test(c.id); }).length;
  const wear = () => { const now = placesHere(ctx), p = now.list.find(x => x.id === (picked || nextPlace)) || now.list.find(x => x.id === now.first), { mode, ...s } = one?.part === 'caption' ? wornBy(one, raw) : captionStyle(ctx, look || undefined); return [{ type: 'styleCaptions', made: true, ...s, mode: mode || 'block', ...placeFields(ctx, p) }]; };
  const { picker, typed } = wordsBox(ctx, { have: made, more: wear, make: w => captionsFromWords(ctx, w) }), hears = canListen(ctx), voice = hears ? voiceBox(ctx, { have: made, make: w => captionsFromWords(ctx, w) }) : null, busy = ctx.replacingWords(), text = have && !busy ? wordsText(ctx, list, draw) : null;
  if (busy) {
    put(el, h('div', { class: 'cap' }, replacingText(ctx) ? typed : voice, h('p', { class: 'quiet' }, 'You can edit the words when this finishes.')));
    return null;
  }
  const looks = block('How do they look?', lookChoices(ctx, { words, now: look, at: here, pictures, set: id => { settings.set('captionLook', id); if (have) set(lookFields(ctx, id, list)); else draw(); } }));
  const place = block('Where do they go?', placeChoices(ctx, { style, words, now: picked, pictures, set: p => { nextPlace = p.id; if (have) set(placeFields(ctx, p)); else draw(); }, drag: have ? () => { ctx.pick(one); if (t < one.start || t >= one.end) ctx.editor.seek(one.start + Math.min(0.2, (one.end - one.start) / 2)); } : null }));
  if (!have) {
    put(el, h('div', { class: 'cap' }, voice, picker, hears ? folded('type', 'Or type the words yourself', typed) : block('What do you say in the video?', typed), looks, place, h('p', { class: 'quiet' }, 'Only one line? Press "Add caption" above the timeline.')));
  } else {
    const font = h('select', { 'aria-label': 'Letters', onchange: e => set({ font: e.target.value }) }, FONTS.map(f => h('option', { value: f, selected: f === (one?.style?.font || 'Inter') }, f)));
    put(el, h('div', { class: 'cap' }, busy ? voice : null,
      block('Your words', h('p', { class: 'quiet' }, 'Click a word to correct it or move it earlier or later.'), text.el), looks, place,
      folded('more', 'More', h('label', { class: 'row' }, h('span', null, 'Letters'), font),
        list.some(c => c.words) ? [h('p', { class: 'quiet' }, 'While the words are spoken'), h('div', { class: 'three' }, [['All', 'block'], ['Appear', 'reveal'], ['One', 'one']].map(([n, mode]) => h('button', { class: `btn${modeOf(raw) === mode ? ' on' : ''}`, type: 'button', onclick: () => set({ mode }) }, n)))] : null, busy ? null : voice),
      picker, folded('type', made ? 'Type all the words again' : 'Type everything you say at once', typed),
      folded('each', all.length === 1 ? '1 caption' : `All ${all.length} (up to 400 shown)`, h('div', { class: 'captions' }, all.slice(0, 400).map(c => h('button', { class: 'caption', type: 'button', onclick: () => ctx.pick(c) }, h('time', null, shortTime(c.start)), h('span', null, c.text)))))));
  }
  paintAll(pictures);
  return text;
}
// ---- one picked caption: words, style, place, size ------------------------------------------------
export function captionCard(ctx, c) {
  const raw = ctx.raw(c.id) || {}, places = placesHere(ctx), at = shareNow(ctx, c), onBar = c.part === 'bar' || raw.part === 'bar', many = isOne(ctx, c) ? family(ctx).length : 0, pictures = [], words = sampleOf(c), style = styleNow(c, raw);
  const live = v => { if (c.words) return; c.text = v; delete c._layout; ctx.redraw(); };
  const area = h('textarea', { rows: String(c.text || '').length > 32 ? 2 : 1, value: c.text, 'aria-label': 'Words', placeholder: 'Type your words', oninput: e => live(e.target.value), onblur: e => { if (e.target.value === e.target.saved) return; if (e.target.value.trim()) ctx.edit({ type: 'setText', id: c.id, text: e.target.value }, { keep: true }); else { e.target.value = e.target.saved; live(e.target.saved); } } });
  ctx.wordInspector = { id: c.id, area };
  const el = h('div', { class: many ? 'cap cap-member' : 'cap' }, block('Words', area),
    block('Style', lookChoices(ctx, { words, now: lookOf(c, raw), at: at ?? 0.5, pictures, set: id => { settings.set('captionLook', id); restyle(ctx, c, lookFields(ctx, id, movesAll(ctx, c) ? family(ctx) : [c])); } })),
    onBar ? null : block('Place', placeChoices(ctx, { style, words, now: at == null ? null : placeAt(places, at)?.id, pictures, set: p => restyle(ctx, c, placeFields(ctx, p)) })),
    block('Size', sizeSlider(ctx, c, raw)),
    many > 1 ? h('label', { class: 'cap-all' }, h('input', { type: 'checkbox', checked: together(ctx), onchange: e => { if (e.target.checked) apart.delete(ctx.editor.id); else apart.add(ctx.editor.id); } }), h('span', null, `Change all ${many} captions together`)) : null,
    many > 1 ? h('p', { class: 'quiet' }, 'This changes the look and position. Each caption keeps its words and timing.') : null);
  paintAll(pictures);
  return el;
}

// ---- while a caption is dragged ------------------------------------------------------------------
/** Where a dragged caption comes to rest: it catches on the places and on the middle line. */
export function catchPlace(ctx, x, y) {
  const { width: W, height: H } = ctx.size(), p = placeAt(placesHere(ctx), y / H, 0.016);
  return { x: Math.abs(x - W / 2) < W / 30 ? Math.round(W / 2) : x, y: p ? Math.round(H * p.y) : y, place: p };
}
/** The help on the picture: the line it caught on, and what it covers. `box` is the caption in picture units. */
export function dragHelp(ctx, box, place) {
  const { width: W, height: H } = ctx.size(), p = v => `${v * 100}%`, bad = covered(placesHere(ctx), [box.x / W, box.y / H, (box.x + box.w) / W, (box.y + box.h) / H]), said = new Set();
  return [place && !bad.length ? h('div', { class: 'cap-line', style: { top: p(place.y) } }, h('span', null, place.name)) : null,
    ...bad.map(k => { const first = !said.has(k.id); said.add(k.id); return h('div', { class: 'cap-covers', style: { left: p(k.box[0]), top: p(k.box[1]), width: p(k.box[2] - k.box[0]), height: p(k.box[3] - k.box[1]) } }, first ? h('span', null, k.says) : null); })];
}
