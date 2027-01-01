// The tools on the left. Each opens its own panel beside the rail; every press goes through ctx.edit, so Undo takes it back.
import { h, put, clear, icon, toast, shortTime } from './ui.js';
import { LOOKS, EFFECTS, TRANSITIONS } from '../core/more-ops.js';
import { settings } from '../settings/settings.js';
import { mountSmart } from '../smart/index.js';
import { captionStyle, captionsPanel, smallPicture, paintAll, choice, lookChoices } from './captions.js';
import { layoutPanel } from './camera.js';

const part = (title, ...kids) => h('section', { class: 'tool-part' }, title ? h('h3', null, title) : null, ...kids);
const say = words => h('p', { class: 'quiet' }, words);
const big = (ic, label, onclick, more = {}) => h('button', { class: `btn ${more.main ? 'main' : ''} wide`, type: 'button', title: more.title || null, onclick }, ic ? icon(ic) : null, label);
const tiles = (list, cls = '') => h('div', { class: `tiles ${cls}` }, list);
const tile = (name, look, onclick, on = false) => h('button', { class: `tile${on ? ' on' : ''}`, type: 'button', 'aria-pressed': on ? 'true' : null, onclick }, look, h('span', null, name));
const swatch = (cls, style = {}) => h('i', { class: `swatch ${cls}`, 'aria-hidden': 'true', style });

/** What is needed now and then, one press away. It stays open while the panel is drawn again. */
const unfolded = new Set();
const more = (id, ...kids) => h('details', { class: 'cap-more', open: unfolded.has(id), ontoggle: e => { if (e.target.open) unfolded.add(id); else unfolded.delete(id); } }, h('summary', null, 'More'), kids);

function media(ctx, el) {
  const list = ctx.files();
  put(el, part(null, big('plus', 'Add files', () => ctx.addFiles(['video', 'image', 'audio']), { main: true }), say('Or drop files here. Videos go straight to the end. Use Add beside a video for another copy. Your originals stay unchanged.')),
    list.length ? part('In this project', h('div', { class: 'media' }, list.map(f => h('div', { class: 'media-row' }, icon({ video: 'film', image: 'picture', audio: 'music' }[f.kind] || 'film'), h('span', { class: 'media-name', title: f.name }, f.name),
      f.file && f.kind === 'video' ? h('button', { class: 'btn plain', type: 'button', title: 'Put it over the video at the white line, on its own row', onclick: () => ctx.add(f.file, { over: true }) }, 'On top') : null,
      f.file ? h('button', { class: 'btn plain', type: 'button', title: f.kind === 'video' ? 'Put it after the last piece' : 'Put it at the white line', onclick: () => ctx.add(f.file) }, 'Add') : h('span', { class: 'quiet' }, 'not open'))))) : null);
}

function words(ctx, el) {
  const { width: W, height: H } = ctx.size(), m = Math.min(W, H), pictures = [], low = W > H ? 0.86 : 0.75;      // on a tall video the app's own buttons start below that
  const ready = [['Title', 'Your title', { ...captionStyle(ctx, 'bold'), size: Math.round(m * 0.12) }, 0.5], ['Name', 'Name', captionStyle(ctx, 'box'), low], ['One big word', 'WAIT', { ...captionStyle(ctx, 'bold'), size: Math.round(m * 0.22) }, 0.5, 1]];
  put(el, h('div', { class: 'cap' }, h('section', { class: 'cap-block' }, h('h3', null, 'What do you want to add?'), h('div', { class: `cap-places${W >= H ? ' wide' : ''}` }, ready.map(([name, text, style, y, dur]) => {
      const pic = smallPicture(ctx, { style, words: text, at: y, big: 1.3 }); pictures.push(pic);
      return choice(pic.el, name, false, () => ctx.addText({ ...style, text, x: Math.round(W / 2), y: Math.round(H * y), ...(dur ? { dur } : {}) }));
    }))),
    h('section', { class: 'cap-block' }, h('h3', null, 'Or start with a style'), lookChoices(ctx, { words: 'Your words', now: null, at: 0.5, pictures, set: id => ctx.addText(captionStyle(ctx, id)) })),
    say('The words start at the white line. Then type yours, and drag them on the picture.')));
  paintAll(pictures);
}


function looks(ctx, el) {
  const target = ctx.pictures(), now = target[0]?.look || (target[0] && !target[0].filter ? 'none' : null);
  const { width: W, height: H } = ctx.size(), high = Math.min(1, W * 0.75 / H), pictures = [];
  // The person's own video in every look: the middle of the picture, without the look it wears now.
  const own = f => { const c = h('canvas', { class: 'cap-pic', 'aria-hidden': 'true', style: { filter: Object.entries(f).map(([k, v]) => `${{ hue: 'hue-rotate', blur: 'blur' }[k] || k}(${k === 'hue' ? `${v}deg` : k === 'blur' ? `${v}px` : v})`).join(' ') || 'none' } }); c.width = 220; c.height = Math.round(220 * high * H / W);
    pictures.push({ el: c, paint: () => { const g = c.getContext('2d'), s = ctx.still(true); if (!s) { g.fillStyle = '#5f7f9c'; g.fillRect(0, 0, c.width, c.height); return false; } g.drawImage(s, 0, s.height * (1 - high) / 2, s.width, s.height * high, 0, 0, c.width, c.height); return true; } }); return c; };
  put(el, h('div', { class: 'cap' }, h('section', { class: 'cap-block' }, h('h3', null, 'How should your video look?'),
    h('div', { class: 'cap-looks' }, Object.entries(LOOKS).map(([id, [name, f]]) => choice(own(f), name, id === now, () => { const ids = ctx.pictures().map(c => c.id); if (ids.length) ctx.edit({ type: 'setLook', ids, look: id }); }))),
    say(ctx.pickedPictures().length ? 'This changes the clips you picked.' : 'This changes the whole video. Pick a clip first to change only that one.'))));
  paintAll(pictures);
}

let joinFor = 0.5;
function transitions(ctx, el) {
  const clip = ctx.joint(), speeds = [['Quick', 0.3], ['Normal', 0.5], ['Slow', 1]], dur = h('input', { type: 'number', min: 0.1, max: 3, step: 0.1, value: joinFor, 'aria-label': 'How long, in seconds', oninput: e => { if (e.target.valueAsNumber > 0) { joinFor = e.target.valueAsNumber; mark(); } } });
  const speed = speeds.map(([name, s]) => h('button', { class: 'btn', type: 'button', onclick: () => { joinFor = s; dur.value = String(s); mark(); } }, name)), mark = () => speed.forEach((b, i) => { b.classList.toggle('on', speeds[i][1] === joinFor); b.setAttribute('aria-pressed', String(speeds[i][1] === joinFor)); }); mark();
  const use = kind => { const c = ctx.joint(); if (!c) { toast('Cut the video first. A transition sits between two pieces.', true); return; } ctx.edit({ type: 'transition', id: c.id, kind, dur: dur.valueAsNumber || 0.5 }).then(ok => { if (ok) ctx.show(c.id, -0.7); }); };
  put(el, part('How does one piece change to the next?', say(clip ? `This goes on the cut at ${shortTime(clip.start)}. Put the white line near another cut for that one.` : 'Cut your video first with "Cut here". Then pick one for that cut.'),
    tiles(Object.entries(TRANSITIONS).map(([id, [name]]) => tile(name, swatch(`t-${id}`), () => use(id)))), clip?.enter ? big('close', 'Take it out', () => use('none')) : null),
    part('How fast?', h('div', { class: 'three' }, speed), more('join', h('label', { class: 'row' }, h('span', null, 'Seconds'), dur))));
}

function effects(ctx, el) {
  const at = () => ctx.editor.time(), zoom = amount => ctx.zoomAt(amount);
  put(el, part('Zoom in', say('Press one, then click in the picture where it should go.'), h('div', { class: 'three' }, [['A little', 1.2], ['Zoom', 1.5], ['Close', 2.2]].map(([n, a]) => h('button', { class: 'btn', type: 'button', onclick: () => zoom(a) }, n)))),
    part('Effects', say('They start at the white line, on their own row. Drag the ends to make them longer.'), tiles(Object.entries(EFFECTS).map(([id, [name]]) => tile(name, swatch(`e-${id}`), () => ctx.edit({ type: 'addEffect', kind: id, at: at() }))))),
    part('Shapes', h('div', { class: 'three' }, [['Box', 'rect'], ['Circle', 'circle']].map(([n, shape]) => h('button', { class: 'btn', type: 'button', onclick: () => ctx.edit({ type: 'addShape', shape, at: at() }) }, n)))));
}

function sound(ctx, el) {
  const rows = ctx.soundRows(), loud = v => (Number(v) ? `${Number(v) > 0 ? '+' : ''}${v} dB` : 'As it is');
  put(el, part(null, big('music', 'Add music or a sound', () => ctx.addFiles(['audio']), { main: true }), say('Added sound starts quieter than the original. Play it with your voice. Select it and adjust Loudness.')),
    rows.length ? part('How loud is each one?', rows.map(t => h('div', { class: 'sound-row' }, h('b', null, t.name),
      h('label', { class: 'row' }, h('span', null, 'Loudness'), h('span', { class: 'two' }, h('input', { type: 'range', min: -40, max: 12, step: 0.5, value: typeof t.gain === 'number' ? t.gain : 0, 'aria-label': `Loudness of ${t.name}`, oninput: e => { e.target.nextSibling.textContent = loud(e.target.value); }, onchange: e => ctx.edit({ type: 'trackSet', track: t.id, gain: e.target.valueAsNumber }) }), h('output', null, loud(typeof t.gain === 'number' ? t.gain : 0)))),
      t.isAudio ? h('label', { class: 'row' }, h('span', null, 'Quieter while someone speaks'), h('input', { type: 'checkbox', checked: !!t.duck, onchange: e => ctx.edit({ type: 'trackSet', track: t.id, duck: e.target.checked }) })) : null))) : null);
}

function shape(ctx, el) {
  const { width: W, height: H, fps } = ctx.size(), sizes = [['9:16', 'Tall', 1080, 1920], ['16:9', 'Wide', 1920, 1080], ['1:1', 'Square', 1080, 1080], ['4:5', 'Post', 1080, 1350], ['3:4', 'Tall 3:4', 1440, 1920]];
  const set = async (w, hh) => { const kx = w / W, ky = hh / H, texts = ctx.captions().filter(c => typeof c.x === 'number' || typeof c.y === 'number' || c.style?.size); if (w === W && hh === H) return;
    const k = Math.min(w, hh) / Math.min(W, H), ops = [{ type: 'canvas', width: w, height: hh }];
    for (const c of texts.slice(0, 480)) ops.push({ type: 'styleCaptions', ids: [c.id], ...(typeof c.x === 'number' ? { x: Math.round(c.x * kx) } : {}), ...(typeof c.y === 'number' ? { y: Math.round(c.y * ky) } : {}), size: Math.max(8, Math.round(c.style.size * k)), maxWidth: Math.round(w * 0.8) });
    ctx.edit(ops, { label: 'Another picture shape' }); };
  put(el, part('Picture shape', tiles(sizes.map(([id, name, w, hh]) => tile(`${name} ${id}`, h('i', { class: 'shape-box', 'aria-hidden': 'true', style: { width: `${34 * w / Math.max(w, hh)}px`, height: `${34 * hh / Math.max(w, hh)}px` } }), () => set(w, hh), Math.abs(w / hh - W / H) < 0.01))), say('Videos fill the new shape by themselves. In the clip panel you can show the whole picture instead.')),
    more('shape', h('p', null, 'Pictures a second'), h('div', { class: 'three' }, [24, 30, 60].map(f => h('button', { class: `btn${f === fps ? ' on' : ''}`, type: 'button', onclick: () => { if (f !== fps) ctx.edit({ type: 'canvas', width: W, height: H, fps: f }); } }, String(f))))));
}

function quick(ctx, el, show) {
  const place = h('div'), first = ctx.editor.parts?.first; put(el, first?.openFirst && ctx.editor.parts.formats ? part('Format, cuts and captions in one press', big('spark', 'Pick a format', () => first.openFirst(ctx))) : null, part('Quick edits', place), part('Captions', big('caption', 'Captions from your voice', () => show('captions'))));
  const m = mountSmart(place, ctx.editor), keep = place.querySelectorAll('input[type=number]')[1]; if (keep) keep.value = Math.max(0.2, settings.get('pauseKeep'));
  return () => m?.destroy?.();
}

/** id, name, picture, what draws it, and whether it is drawn again after a change. In the order a video is made; the last ones wait under "More". */
export const TOOLS = [['media', 'Media', 'film', media, true], ['quick', 'Quick', 'cut', quick, false], ['formats', 'Layout', 'layout', layoutPanel, false], ['captions', 'Captions', 'caption', captionsPanel, true], ['text', 'Text', 'text', words, false], ['sound', 'Sound', 'sound', sound, true], ['effects', 'Effects', 'spark', effects, false],
  ['looks', 'Looks', 'look', looks, true], ['transitions', 'Cuts', 'join', transitions, true], ['shape', 'Shape', 'shape', shape, true]];
const FIRST = 7;

export function toolRail(rail, side, ctx) {
  let open = null, leave = null;
  const close = () => { leave?.(); leave = null; clear(side); };
  const buttons = TOOLS.map(([id, name, ic]) => h('button', { class: 'rail-btn', type: 'button', 'aria-pressed': 'false', dataset: { tool: id }, onclick: () => show(open === id ? null : id) }, icon(ic, 18), h('span', null, name)));
  const rest = buttons.slice(FIRST), moreSays = h('span', null, 'More'), moreButton = h('button', { class: 'rail-btn rail-more', type: 'button', title: 'More tools: Looks, Cuts, Shape', onclick: () => { const yes = !settings.get('moreTools'); settings.set('moreTools', yes); if (!yes && rest.some(b => b.dataset.tool === open)) show(null); unfold(yes); } }, icon('more', 18), moreSays);
  const unfold = yes => { for (const b of rest) b.hidden = !yes; moreSays.textContent = yes ? 'Less' : 'More'; moreButton.classList.toggle('open', yes); moreButton.setAttribute('aria-expanded', String(yes)); };
  put(rail, buttons, moreButton); unfold(settings.get('moreTools'));
  moreButton.addEventListener('click', () => { if (settings.get('moreTools')) moreButton.scrollIntoView({ block: 'nearest' }); });
  const draw = () => { const t = TOOLS.find(x => x[0] === open), body = h('div', { class: 'side-body' }), top = side.querySelector('.side-body')?.scrollTop || 0; close(); put(side, h('div', { class: 'side-head' }, h('h2', null, t[1]), h('button', { class: 'btn plain icon', type: 'button', title: 'Close', 'aria-label': `Close ${t[1]}`, onclick: () => show(null) }, icon('close'))), body); leave = t[3](ctx, body, show) || null; body.scrollTop = top; };
  async function show(id) {
    if (ctx.commitWord && !await ctx.commitWord()) return;
    const other = id !== open; open = id; side.hidden = !id; if (rest.some(b => b.dataset.tool === id && b.hidden)) unfold(true);      // opened from the search: its button shows too
    for (const b of buttons) { const on = b.dataset.tool === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    if (!id) close(); else if (other || !side.childElementCount) draw();
    dispatchEvent(new Event('resize'));
  }
  return { show, get open() { return open; }, refresh() { const t = TOOLS.find(x => x[0] === open), a = document.activeElement; if (!ctx.commitWord?.dirty() && t?.[4] && !(side.contains(a) && a.matches('input[type=number], input[type=text], textarea, select, input[type=range]'))) draw(); }, destroy: close };
}
