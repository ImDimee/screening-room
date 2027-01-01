// Layouts, and the one question they need answered: "Show me where your face is." The page looks for the camera by itself,
// marks its best guess on the video, and the person only drags the box when it is off.
import { h, put, icon, toast, clamp } from './ui.js';
import { applyFormat } from '../smart/index.js';
import { captionPlaces, placeAt } from './captions.js';
import { findCamera, GW, GH } from './find-camera.js';

// ---- finding the camera --------------------------------------------------------------------------
let known = null;                                     // the last video looked at: its picture and its camera
/** Looks at sixteen moments of the video. Tells `done` when it knows, and gives a way to stop. */
export function look(ctx, done, firstPicture) {
  const e = ctx.editor, now = e.time(), clips = e.mainClips(), clip = clips.find(c => now >= c.start && now < c.start + c.dur) || clips[0], file = clip && e.file(clip.src), key = clip && `${e.id} ${clip.src} ${clip.in || 0} ${clip.dur}`;      // another piece can have its camera somewhere else
  if (known && known.key === key) { done(known); return () => {}; }
  if (!file || typeof file === 'string') { done({ key, picture: null, box: null, sure: false }); return () => {}; }
  let stop = false; const video = document.createElement('video'), url = URL.createObjectURL(file), free = () => { stop = true; clearTimeout(limit); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
  const picture = h('canvas', { width: 640, height: 360 }), small = h('canvas', { width: GW, height: GH }), g = small.getContext('2d', { willReadFrequently: true }), frames = [];
  const finish = () => { if (stop) return; free(); const box = findCamera(frames); known = { key, picture: frames.length ? picture : null, box: box && { x: box.x, y: box.y, w: box.w, h: box.h }, sure: !!box?.sure }; done(known); };
  const limit = setTimeout(finish, 9000);             // a slow disk: go on with what is there
  video.muted = true; video.preload = 'auto';
  video.addEventListener('loadedmetadata', async () => {
    picture.height = Math.round(640 * (video.videoHeight / video.videoWidth || 9 / 16)); const long = Math.max(0.1, (video.duration || 1) - 0.1), from = Math.min(long, (clip.in || 0) + 0.05), reach = Math.max(0, Math.min(long - from, clip.dur * (clip.speed || 1) - 0.1, 90));
    for (let i = 0; i < 16 && !stop; i++) {
      const came = new Promise(y => { video.addEventListener('seeked', y, { once: true }); setTimeout(y, 2500); }); video.currentTime = from + reach * i / 16 + 0.01 * i; await came;
      if (stop || video.readyState < 2) continue;
      if (!frames.length) {
        picture.getContext('2d').drawImage(video, 0, 0, picture.width, picture.height);
        firstPicture?.(picture);
      }
      g.drawImage(video, 0, 0, GW, GH); frames.push(g.getImageData(0, 0, GW, GH).data);
    }
    finish();
  });
  video.addEventListener('error', finish); video.src = url;
  return free;
}

// ---- "Show me where your face is" ----------------------------------------------------------------
export function facePicker(ctx, changed = () => {}) {
  let box = null, mine = false, gone = false;
  const canvas = h('canvas', { class: 'face-still', width: 640, height: 360 }), says = h('p', { class: 'quiet', role: 'status' }, 'Looking for it');
  const mark = h('div', { class: 'face-mark', tabindex: 0, role: 'group', 'aria-label': 'Your camera. Arrow keys move it, Shift and arrow keys change its size.', hidden: true }, ['nw', 'ne', 'sw', 'se'].map(k => h('i', { class: k, dataset: { corner: k } })));
  const field = h('div', { class: 'face-field' }, canvas, mark);
  const show = () => { mark.hidden = !box; if (box) Object.assign(mark.style, { left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }); changed(); };
  const set = b => { const w = clamp(b.w, 0.05, 1), hh = clamp(b.h, 0.05, 1); box = { x: clamp(b.x, 0, 1 - w), y: clamp(b.y, 0, 1 - hh), w, h: hh }; mine = true; if (known) known.box = { ...box }; says.textContent = 'Only your camera should be in the box.'; show(); };
  const spot = e => { const r = field.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  field.addEventListener('pointerdown', e => {
    if (e.button) return; e.preventDefault(); field.setPointerCapture(e.pointerId);
    const [px, py] = spot(e), was = box && { ...box }, corner = e.target.dataset?.corner, move = !corner && was && px >= was.x && px <= was.x + was.w && py >= was.y && py <= was.y + was.h;
    const [ax, ay] = corner ? [corner.includes('w') ? was.x + was.w : was.x, corner.includes('n') ? was.y + was.h : was.y] : [px, py];
    // Keep the grab point inside the handle when resizing from any corner.
    const dx = corner ? was.x + (corner.includes('w') ? 0 : was.w) - px : 0;
    const dy = corner ? was.y + (corner.includes('n') ? 0 : was.h) - py : 0;
    const go = m => { const [mx, my] = spot(m), x = clamp(mx + dx, 0, 1), y = clamp(my + dy, 0, 1); if (move) { if (Math.abs(x - px) + Math.abs(y - py) > 0.004) set({ ...was, x: was.x + x - px, y: was.y + y - py }); return; } const w = Math.abs(x - ax), hh = Math.abs(y - ay); if (w > 0.03 && hh > 0.03) set({ x: Math.min(x, ax), y: Math.min(y, ay), w, h: hh }); };
    const end = () => { for (const [k, f] of [['pointermove', go], ['pointerup', end], ['pointercancel', end]]) field.removeEventListener(k, f); };
    field.addEventListener('pointermove', go); field.addEventListener('pointerup', end); field.addEventListener('pointercancel', end);
  });
  mark.addEventListener('keydown', e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !box) return; e.preventDefault(); e.stopPropagation(); const s = 0.01; set(e.shiftKey ? { ...box, w: box.w + d[0] * s, h: box.h + d[1] * s } : { ...box, x: box.x + d[0] * s, y: box.y + d[1] * s }); });
  const stop = look(ctx, found => {
    if (gone) return; const own = found.picture || ctx.still();
    if (own) { canvas.height = Math.round(640 * own.height / own.width); canvas.getContext('2d').drawImage(own, 0, 0, canvas.width, canvas.height); }
    if (!mine && found.box) box = { ...found.box };
    if (!mine) says.textContent = box ? (found.sure ? 'Is this your camera? If the box is off, drag it.' : 'This is a guess. Drag the box onto your camera.') : 'Drag a box around your camera.';
    show();
  });
  return { el: h('div', { class: 'face-pick' }, h('h3', null, 'Show me where your face is'), field, says, new Set(ctx.editor.mainClips().map(c => c.src)).size > 1 ? h('p', { class: 'quiet' }, 'This one box is used for every piece of your video.') : null), value: () => box && { ...box }, destroy() { gone = true; stop(); } };
}

// ---- the layouts, each as this video ---------------------------------------------------------------
const LAYOUTS = [['stacked', 'Face on top', 'Your camera above, the game below.'], ['white-bar', 'White bar', 'One line of words on white, between you and the game.'], ['moving-line', 'Moving line', 'Half you, half game. You can move the line.'], ['full', 'Single picture', 'Upright, with no camera on top.']];
export const cover = (g, own, from, x, y, w, hh) => { const sw = from.w * own.width, sh = from.h * own.height, k = Math.max(w / sw, hh / sh), cw = w / k, ch = hh / k; g.drawImage(own, from.x * own.width + (sw - cw) / 2, from.y * own.height + (sh - ch) / 2, cw, ch, x, y, w, hh); };
function layoutPicture(id, own, box) {
  const c = h('canvas', { class: 'cap-pic', width: 162, height: 288, 'aria-hidden': 'true' }), g = c.getContext('2d'), W = 162, H = 288, all = { x: 0, y: 0, w: 1, h: 1 }, seam = id === 'full' ? 0 : Math.round(H * (id === 'moving-line' ? 0.5 : 608 / 1920));
  g.imageSmoothingQuality = 'high';
  if (own) cover(g, own, all, 0, seam, W, H - seam); else { g.fillStyle = '#4c6f63'; g.fillRect(0, seam, W, H - seam); }
  if (seam) { if (own && box) cover(g, own, box, 0, 0, W, seam); else { g.fillStyle = '#6d7689'; g.fillRect(0, 0, W, seam); g.fillStyle = '#cfd5e2'; g.beginPath(); g.arc(W / 2, seam * 0.42, seam * 0.17, 0, 7); g.fill(); g.beginPath(); g.ellipse(W / 2, seam, seam * 0.34, seam * 0.33, 0, Math.PI, 0); g.fill(); } }
  g.fillStyle = '#ffffff';
  if (id === 'moving-line') g.fillRect(0, seam - 2, W, 4);
  if (id === 'white-bar') { const y = H * 608 / 1920, hh = H * 224 / 1920; g.fillRect(0, y, W, hh); g.fillStyle = '#101216'; g.font = '700 13px "Inter", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Your words here', W / 2, y + hh / 2); }
  return c;
}

const upright = ctx => { const { width: W, height: H } = ctx.size(); return W < H ? { width: W, height: H } : { width: 1080, height: 1920 }; };
/** What goes with a new layout, in the same step for Undo: captions to a place that is free in it, and titles to the same spot of
 *  the new shape. `parts`: what will be on the picture then. */
function settled(ctx, size, parts) {
  const { width: W, height: H } = ctx.size(), kx = size.width / W, ky = size.height / H, k = Math.min(size.width, size.height) / Math.min(W, H), same = kx === 1 && ky === 1;
  const all = ctx.captions().filter(c => c.part !== 'bar' && c.part !== 'setup'), caps = all.filter(c => c.part === 'caption'), titles = all.filter(c => c.part !== 'caption'), places = captionPlaces(size, parts), p = places.list.find(x => x.id === places.first), ops = [], num = v => typeof v === 'number';
  const fits = c => ({ ...(num(c.style?.size) ? { size: Math.max(8, Math.round(c.style.size * k)) } : {}), maxWidth: Math.round(size.width * 0.74) });
  if (caps.length && !(same && caps.every(c => num(c.y) && placeAt(places, c.y / H, 0.02)))) ops.push({ type: 'styleCaptions', ids: caps.map(c => c.id), x: Math.round(size.width / 2), y: Math.round(size.height * p.y), ...(same ? {} : fits(caps[0])), ...(parts.line && p.id === 'line' ? { follow: 'line' } : {}) });
  if (!same) for (const c of titles.slice(0, 400)) ops.push({ type: 'styleCaptions', ids: [c.id], ...(num(c.x) ? { x: Math.round(c.x * kx) } : {}), ...(num(c.y) ? { y: Math.round(c.y * ky) } : {}), ...fits(c) });
  return ops;
}
/** One step for Undo: the shape, the layout, and the words. */
const use = (ctx, mode, face) => { const size = upright(ctx); return ctx.edit([{ type: 'canvas', ...size }, { type: 'layout', mode, ...(face ? { face } : {}) }, ...settled(ctx, size, { face: face || null })], { label: LAYOUTS.find(l => l[0] === mode)[1] }); };
/** A wide video becomes an upright one in one press. The first steps can offer it too. */
export const makeShort = ctx => { if (!ctx.editor.mainClips().length) { toast('Open a video first.', true); return false; } return use(ctx, 'full'); };

export function gameWidth(ctx, piece = null) {
  const input = h('input', { type: 'checkbox', onchange: async () => {
    if (!await ctx.edit({ type: 'fit', ...(piece ? { id: piece.id } : {}), wholeWidth: input.checked }, { keep: true })) sync();
  } });
  function sync() {
    const games = piece ? [piece] : ctx.editor.mainClips();
    const count = games.filter(c => ctx.raw(c.id)?.wholeWidth === true).length;
    input.disabled = !games.length;
    input.checked = count > 0 && count === games.length;
    input.indeterminate = count > 0 && count < games.length;
  }
  sync();
  return { el: h('label', { class: 'cap-all' }, input, h('span', null, 'Show the whole width of the game')), sync };
}

export function layoutPanel(ctx, el) {
  const width = gameWidth(ctx), off = ctx.editor.on('change', width.sync);
  let picker = null, stop = () => {}, gone = false;
  const leave = () => { picker?.destroy(); picker = null; stop(); stop = () => {}; };
  const nowOn = () => { const { width: W, height: H } = ctx.size(); return ctx.has('line') ? 'moving-line' : ctx.has('bar') ? 'white-bar' : ctx.has('face') ? 'stacked' : H > W ? 'full' : null; };
  const line = () => { if (!ctx.has('line')) return null; const go = to => ctx.edit({ type: 'moveLine', at: ctx.editor.time(), to }); return h('section', { class: 'cap-block' }, h('h3', null, 'Move the line'), h('p', { class: 'quiet' }, 'It moves at the white line of the timeline.'), h('div', { class: 'three' }, [['More game', 0.32], ['Half', 0.5], ['More face', 0.66]].map(([n, to]) => h('button', { class: 'btn', type: 'button', onclick: () => go(to) }, n)))); };
  const first = () => {
    leave(); const on = nowOn(), grid = h('div', { class: 'cap-places lay-grid', role: 'group', 'aria-label': 'Layout' });
    const fill = (own, box) => put(grid, LAYOUTS.map(([id, name, about]) => h('button', { class: `cap-choice${on === id ? ' on' : ''}`, type: 'button', title: about, 'aria-pressed': String(on === id), onclick: () => choose(id, name) }, layoutPicture(id, own, box), h('span', null, name))));
    put(el, h('div', { class: 'cap' }, h('section', { class: 'cap-block' }, h('h3', null, ctx.size().width >= ctx.size().height ? 'Make a Short' : 'How should it look on a phone?'), ctx.editor.parts?.first?.openFirst && ctx.editor.parts.formats ? h('button', { class: 'btn main wide', type: 'button', onclick: () => ctx.editor.parts.first.openFirst(ctx) }, 'Do it all in one press') : null, h('p', { class: 'quiet' }, 'The button above also cuts the pauses and writes the captions. The pictures below change only the layout. The length stays the same, and sides may be cut off.'), grid, width.el), line())); fill(null, null);
    if (ctx.editor.mainClips().length) stop = look(ctx, found => { if (!gone && grid.isConnected) fill(found.picture, found.box); });
  };
  const choose = async (id, name) => {
    if (!ctx.editor.mainClips().length) { toast('Open a video first.', true); return; }
    if (id === 'full') { if (await makeShort(ctx) && !gone) first(); return; }
    leave(); const bar = id === 'white-bar', words = h('textarea', { rows: 2, maxlength: 90, 'aria-label': 'Words on the white bar', placeholder: 'Fighting an iron golem' });
    const none = bar ? h('input', { type: 'checkbox', onchange: () => { picker.el.hidden = none.checked; ready(); } }) : null;
    const go = h('button', { class: 'btn main wide', type: 'button', disabled: true, onclick: async () => {
      const face = none?.checked ? null : picker.value(); go.disabled = true; go.textContent = 'Working'; let ok;
      if (id === 'stacked') ok = await use(ctx, 'stacked', face);
      else { const size = bar ? { width: 1080, height: 1920 } : { width: 1440, height: 1920 }, r = await applyFormat(ctx.editor, id, { face, setup: words.value.trim(), by: 'You', more: settled(ctx, size, bar ? { face, bar: {} } : { face, line: {} }) }); ok = r.ok; toast(r.ok ? r.warning || `${name} is on. Undo takes it back.` : r.error, !r.ok); }
      if (gone) return; if (ok) first(); else { go.textContent = 'Use this layout'; ready(); }
    } }, 'Use this layout');
    const ready = () => { go.disabled = !(none?.checked || picker?.value()); };
    picker = facePicker(ctx, () => ready());
    put(el, h('div', { class: 'cap' }, h('button', { class: 'btn plain lay-back', type: 'button', onclick: first }, icon('left'), 'All layouts'), picker.el, none ? h('label', { class: 'cap-all' }, none, h('span', null, 'There is no camera in this video')) : null,
      bar ? h('section', { class: 'cap-block' }, h('h3', null, 'Words on the bar'), words, h('p', { class: 'quiet' }, 'Say what the clip is about.')) : null, go)); ready();
  };
  first();
  return () => { gone = true; off(); leave(); };
}
