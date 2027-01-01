// Everything about the picked clip. A small diamond beside a value sets a key at the white line; with keys, a change of the
// value moves the picture over time.
import { h, put, icon, KIND, fmtTime } from './ui.js';
import { LOOKS, FONTS } from '../core/more-ops.js';
import { gameWidth } from './camera.js';
import { CAPTION_LOOKS } from './caption-looks.js';
import { captionStyle, captionCard, valueAt } from './captions.js';

const still = v => typeof v === 'number';
const r2 = v => Math.round(v * 100) / 100;
const hex = (v, or) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : or);
const row = (label, ...el) => h('label', { class: 'row' }, h('span', null, label), el.length > 1 ? h('span', { class: 'two' }, el) : el);
const number = (value, set, more = {}) => h('input', { type: 'number', step: 'any', value: String(value), ...more, onchange: e => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) set(v); } });
const slider = (value, set, { min, max, step, show = v => String(v), label, live }) => { const out = h('output', null, show(value)); return [h('input', { type: 'range', min, max, step, value: String(value), 'aria-label': label, oninput: e => { out.textContent = show(e.target.valueAsNumber); live?.(e.target.valueAsNumber); }, onchange: e => set(e.target.valueAsNumber) }), out]; };
const choose = (label, value, list, set) => h('select', { 'aria-label': label, onchange: e => set(e.target.value) }, list.map(([v, n]) => h('option', { value: v, selected: String(v) === String(value) }, n)));
const percent = v => `${Math.round(v * 100)}%`;
const MOVES = [['none', 'Nothing'], ['fade', 'Fade'], ['pop', 'Pop'], ['zoom', 'Zoom'], ['slide', 'Slide'], ['rise', 'Rise'], ['drop', 'Drop'], ['blur', 'Blur'], ['wipe', 'Wipe'], ['spin', 'Spin']];
const opened = new Set(['words', 'sound']);     // the numbers for the exact place stay closed until they are asked for
const fold = (id, title, ...kids) => h('details', { class: 'fold', open: opened.has(id), ontoggle: e => { if (e.target.open) opened.add(id); else opened.delete(id); } }, h('summary', null, h('span', { class: 'fold-sign' }, icon('more', 12)), title), h('div', { class: 'group' }, ...kids));

export function inspector(ctx, c, panel) {
  const { width: W, height: H } = ctx.size(), raw = ctx.raw(c.id) || {}, edit = ctx.edit, id = c.id, isText = c.type === 'text', at = () => Math.max(0, Math.min(c.dur, ctx.editor.time() - c.start));
  const kind = raw.part === 'face' ? 'Face camera' : raw.part === 'bar' ? 'White bar' : raw.part === 'line' ? 'Line' : c.type === 'audio' ? 'Sound' : c.type === 'image' ? 'Picture' : c.type === 'shape' ? 'Shape' : c.type === 'fx' ? 'Effect' : c.type === 'video' ? 'Video' : KIND[c.type]?.name || 'Clip';
  const parts = [];

  // One value that may move over time: the field, and a diamond that sets or takes a key at the white line.
  const moving = (label, k, or, more = {}) => {
    const v = raw[k], keys = Array.isArray(v) ? v : null, now = keys ? valueAt(keys, at()) : still(v) ? v : or, here = keys?.findIndex(x => Math.abs(x[0] - at()) < 0.02) ?? -1;
    const place = value => { const t = r2(at()), list = (keys || []).filter(x => Math.abs(x[0] - t) >= 0.02); return [...list, [t, value, 'inOutCubic']].sort((a, b) => a[0] - b[0]); };
    const set = value => { const x = more.from ? more.from(value) : value; edit(keys ? { type: 'setKeys', id, keys: { [k]: place(x) } } : { type: 'setPlace', id, [k]: x }); };
    const key = h('button', { class: `key${here >= 0 ? ' on' : keys ? ' some' : ''}`, type: 'button', title: here >= 0 ? 'Remove the value saved at the white line' : 'Save this value at the white line. Change it later in the clip to make it move.', 'aria-label': `${label}: save or remove a value at the white line`, onclick: e => {
      e.preventDefault();
      if (here < 0) edit({ type: 'setKeys', id, keys: { [k]: place(now) } });
      else { const left = keys.filter((_, i) => i !== here); edit(left.length ? { type: 'setKeys', id, keys: { [k]: left } } : { type: 'setPlace', id, [k]: now }); }
    } });
    return row(label, number(r2(more.to ? more.to(now) : now), set, more.field || {}), key);
  };

  if (isText) {
    const s = c.style, set = o => edit({ type: 'setText', id, ...o }), whole = c.start < 0.05 && c.end > ctx.editor.duration() - 0.05;
    parts.push(whole ? null : h('div', { class: 'group' }, h('button',{ class: 'btn', type: 'button', onclick: () => edit({ type: 'setTime', id, start: 0, end: ctx.editor.duration() }) }, 'Show it the whole video')),
    fold('words', 'Letters', row('Look', choose('Look', '', [['', 'Choose'], ...Object.entries(CAPTION_LOOKS).map(([k, l]) => [k, l.name])], v => v && set(captionStyle(ctx, v)))),
      row('Font', choose('Font', s.font || 'Inter', FONTS.map(f => [f, f]), v => set({ font: v }))), row('Size', number(r2(s.size), v => set({ size: v }), { min: 8, max: 1000 })),
      row('Color', h('input', { type: 'color', value: hex(s.fill, '#ffffff'), onchange: e => set({ fill: e.target.value }) })),
      row('Outline', h('input', { type: 'color', 'aria-label': 'Outline color', value: hex(s.stroke, '#000000'), onchange: e => set({ stroke: e.target.value }) }), number(r2(s.stroke ? s.strokeWidth || 0 : 0), v => set({ strokeWidth: v, ...(s.stroke ? {} : { stroke: '#000000' }) }), { min: 0, max: 100, 'aria-label': 'Outline width' })),
      row('Weight', choose('Weight', s.weight, [[400, 'Normal'], [600, 'Half bold'], [800, 'Bold']], v => set({ weight: Number(v) }))),
      row('Line up', choose('Line up', s.align || 'center', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']], v => set({ align: v }))),
      row('All capitals', h('input', { type: 'checkbox', checked: !!s.uppercase, onchange: e => set({ uppercase: e.target.checked }) })),
      row('Box behind', h('input', { type: 'checkbox', checked: !!raw.box, onchange: e => set({ box: e.target.checked ? '#000000' : null }) })),
      row('Glow', h('input', { type: 'checkbox', checked: !!raw.glow, onchange: e => set({ glow: e.target.checked ? hex(s.fill, '#ffffff') : null }) })),
      c.words ? row('Words come', choose('Words come', raw.mode || 'block', [['block', 'All at once'], ['reveal', 'One after the other'], ['karaoke', 'Lit up in turn'], ['one', 'One at a time']], v => set({ mode: v }))) : null));
  }
  if (c.type === 'shape' && !raw.part) parts.push(h('div', { class: 'group' }, row('Color', h('input', { type: 'color', value: hex(raw.fill, '#ffffff'), onchange: e => edit({ type: 'setShape', id, fill: e.target.value }) })), row('Round corners', number(r2(raw.radius || 0), v => edit({ type: 'setShape', id, radius: v }), { min: 0, max: 2000 }))));
  if (c.type === 'fx') {
    const o = []; const amount = v => (Array.isArray(v) ? Math.max(...v.map(k => k[1])) : v);
    for (const [k, label, max, step] of [['zoom', 'How close', 4, 0.05], ['shake', 'Shake', 80, 1], ['glitch', 'Glitch', 1, 0.05], ['ca', 'Color split', 60, 1], ['vignette', 'Dark edges', 2, 0.05], ['grain', 'Grain', 1, 0.02], ['bloom', 'Glow', 3, 0.05], ['blur', 'Blur', 80, 1], ['pixelate', 'Pixels', 100, 1], ['scanlines', 'Lines', 1, 0.05]])
      if (raw[k] != null) o.push(row(label, ...slider(amount(raw[k]), v => edit({ type: 'setEffect', id, ...(k === 'zoom' ? { amount: v } : { [k]: v }) }), { min: k === 'zoom' ? 1.05 : 0, max, step, label })));
    if (o.length) parts.push(h('div', { class: 'group' }, o));
  }
  if (['video', 'image', 'text'].includes(c.type) || (c.type === 'shape' && !raw.part)) {
    const base = c.type === 'text' && !still(raw.y) && !Array.isArray(raw.y) ? H * 0.34 : H / 2, laid = !!raw.link, size = still(c.scale) ? c.scale : 1;
    // A picture or a video: its size and how it fills the frame. Moving it is done on the picture.
    if (!laid && ['video', 'image'].includes(c.type)) parts.push(h('div', { class: 'group' },
      Array.isArray(raw.scale) ? null : row('Size', ...slider(size, v => edit({ type: 'setPlace', id, scale: v }), { min: 0.1, max: Math.max(3, size), step: 0.01, show: percent, label: 'Size' })),
      h('div', { class: 'three' }, h('button', { class: `btn${(raw.fit || 'cover') === 'cover' ? ' on' : ''}`, type: 'button', onclick: () => edit({ type: 'fit', id, fit: 'cover' }) }, 'Fill'), h('button', { class: `btn${raw.fit === 'contain' ? ' on' : ''}`, type: 'button', onclick: () => edit({ type: 'fit', id, fit: 'contain' }) }, 'Whole'), h('button', { class: `btn${raw.flipH ? ' on' : ''}`, type: 'button', onclick: () => edit({ type: 'flip', id, h: true }) }, 'Mirror')),
      h('p', { class: 'quiet' }, 'Fill can crop the edges. Whole can leave black bars. Drag the picture to move it.')));
    parts.push(fold('place', 'Exact place and movement', laid ? null : moving('Size', 'scale', 1, { to: v => r2(v * 100), from: v => Math.max(0.01, v / 100), field: { min: 1, max: 2000, step: 5 } }),
      laid ? h('p', { class: 'quiet' }, 'The layout holds this picture in its place. Pick another one under Layout to change it.') : [moving('From the left', 'x', still(c.x) ? c.x : W / 2), moving('From the top', 'y', still(c.y) ? c.y : base), moving('Turn', 'rotate', 0, { field: { min: -360, max: 360 } })],
      moving('Visible %', 'opacity', 1, { to: v => Math.round(v * 100), from: v => Math.max(0, Math.min(1, v / 100)), field: { min: 0, max: 100, step: 5 } }),
      ['scale', 'x', 'y', 'rotate', 'opacity'].some(k => Array.isArray(raw[k])) && !laid ? h('button', { class: 'btn', type: 'button', onclick: () => { const all = ['scale', 'x', 'y', 'rotate', 'opacity'].filter(k => Array.isArray(raw[k])); edit({ type: 'setPlace', id, ...Object.fromEntries(all.map(k => [k, valueAt(raw[k], at())])) }); } }, 'Stop all movement') : null));
  }
  if (['video', 'image'].includes(c.type)) {
    const f = raw.filter || {}, set = o => edit({ type: 'setLook', id, ...o }), crop = raw.crop || {};
    parts.push(fold('colour', 'Color', row('Look', choose('Look', raw.look || (raw.filter ? '' : 'none'), [...(raw.look || !raw.filter ? [] : [['', 'Your own']]), ...Object.entries(LOOKS).map(([k, l]) => [k, l[0]])], v => v && set({ look: v }))),
      ...[['brightness', 'Brightness', 0.3, 1.8, 1], ['contrast', 'Contrast', 0.3, 2, 1], ['saturate', 'Color', 0, 2.5, 1]].map(([k, label, min, max, or]) => row(label, ...slider(f[k] ?? or, v => set({ [k]: v }), { min, max, step: 0.05, show: percent, label }))),
      row('Hue', ...slider(f.hue ?? 0, v => set({ hue: v }), { min: -180, max: 180, step: 5, label: 'Hue' })), row('Blur', ...slider(f.blur ?? 0, v => set({ blur: v }), { min: 0, max: 60, step: 1, label: 'Blur' }))),
    raw.link ? null : fold('crop', 'Cut off the edges', ...[['l', 'Left'], ['r', 'Right'], ['t', 'Top'], ['b', 'Bottom']].map(([k, label]) => row(label, ...slider(crop[k] ?? 0, v => edit({ type: 'setCrop', id, [k]: v }), { min: 0, max: 0.48, step: 0.01, show: percent, label })))));
  }
  if (c.type === 'video' && raw.part !== 'face' && ctx.editor.mainClips().some(p => p.id === id)) parts.push(gameWidth(ctx, c).el);
  if (c.type === 'audio' || (c.type === 'video' && c.audio)) {
    const set = o => edit({ type: 'clipSound', id, ...o });
    parts.push(fold('sound', 'Sound', row('Loudness', ...slider(still(c.gain) ? c.gain : 0, v => set({ gain: v }), { min: -40, max: 12, step: 0.5, show: v => `${v} dB`, label: 'Loudness' })), row('Fades in', number(r2(c.fadeIn || 0), v => set({ fadeIn: v }), { min: 0, step: 0.1 })), row('Fades out', number(r2(c.fadeOut || 0), v => set({ fadeOut: v }), { min: 0, step: 0.1 }))));
  }
  const time = [row('Starts at', number(r2(c.start), v => edit({ type: 'move', ids: [id], by: v - c.start }), { min: 0, step: 0.1 })), row('Ends at', number(r2(c.end), v => edit({ type: 'trim', id, edge: 'end', at: v }), { min: 0, step: 0.1 }))], sp = c.type === 'audio' ? c.rate : c.speed;
  if (['video', 'audio'].includes(c.type) && !c.loop && still(sp) && sp !== 0) time.push(row('Speed', number(r2(Math.abs(sp)), v => edit({ type: 'setSpeed', id, speed: v }), { min: 0.1, max: 10, step: 0.1 })), h('div', { class: 'three' }, [0.5, 1, 2].map(v => h('button', { class: `btn${Math.abs(sp) === v ? ' on' : ''}`, type: 'button', onclick: () => { if (Math.abs(sp) !== v) edit({ type: 'setSpeed', id, speed: v }); } }, `${v} x`))));
  parts.push(fold('time', 'Time and speed', ...time));
  if (isText || c.type === 'image' || (c.type === 'video' && !raw.link)) {
    const one = (label, k, now) => row(label, choose(label, now?.type || 'none', MOVES, v => edit({ type: 'setAnimation', id, [k]: { type: v, dur: now?.dur || 0.3 } })), number(r2(now?.dur || 0.3), v => now && edit({ type: 'setAnimation', id, [k]: { type: now.type, dur: v } }), { min: 0.05, max: 5, step: 0.05, 'aria-label': `${label}, seconds`, disabled: !now }));
    parts.push(fold('come', 'How it comes and goes', one('Comes', 'in', raw.enter), one('Goes', 'out', raw.exit)));
  }
  // Picked words show four things: the words, the style, the place, the size. Everything else waits under "More".
  if (isText) {
    const more = h('details', { class: 'cap-more', open: opened.has('text-more'), ontoggle: e => {
      if (e.target !== more) return;
      if (more.open) {
        if (!opened.has('text-more')) more.scrollIntoView({ block: 'start' });
        opened.add('text-more');
      } else opened.delete('text-more');
    } }, h('summary', null, 'More'), parts.splice(0));
    parts.push(captionCard(ctx, c), more);
  }
  put(panel, h('div', { class: 'side-head' }, h('h2', { title: c.label }, isText || !c.label ? kind : c.type === 'video' || c.type === 'audio' || c.type === 'image' ? `${kind}: ${c.label}` : c.label), h('button', { class: 'btn plain icon', type: 'button', title: 'Done with this clip', 'aria-label': 'Done with this clip', onclick: ctx.letGo }, icon('close'))),
    h('p', { class: 'quiet clip-time' }, `${fmtTime(c.start)} to ${fmtTime(c.end)}`), h('div', { class: 'groups one' }, parts));
  for (const e of panel.querySelectorAll('textarea, input')) e.saved = e.value;
}
