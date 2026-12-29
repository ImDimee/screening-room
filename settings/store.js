// What a person chose, kept in this browser. Every saved value is checked when it is read: a broken one is
// left out and the original takes its place, so a bad setting can never stop the editor from opening.

import { PANELS, pack, unpack, checkedDock } from './panels.js';

const KEY = 'screening-room-settings', LAST = 'screening-room-look';
const page = typeof document === 'undefined' ? null : document;
const clean = n => Math.round(n * 1000) / 1000;

const one = (...list) => v => (list.includes(v) ? v : undefined);
const num = (a, b) => v => (typeof v === 'number' && Number.isFinite(v) ? clean(Math.min(b, Math.max(a, v))) : undefined);
const sizeOf = id => num(PANELS[id].least, PANELS[id].most), orNone = f => v => (v === 0 ? 0 : f(v));      // one pair of limits for dragging, keys and saving
const yes = v => (typeof v === 'boolean' ? v : undefined);
const hex = v => (v === '' || (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) ? v.toLowerCase() : undefined);
const aKey = v => typeof v === 'string' && v.length < 40 && !/[<>\n]/.test(v);
function keyList(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out = {};
  for (const [id, k] of Object.entries(v).slice(0, 300)) {
    if (!/^[\w.:-]{1,60}$/.test(id) || id === '__proto__') continue;
    if (aKey(k)) out[id] = k; else if (Array.isArray(k) && k.length < 6 && k.every(aKey)) out[id] = [...k];
  }
  return out;
}

/** name: [original, check]. The check gives a good value back, or undefined. */
const LIST = {
  dock: [null, checkedDock],
  mode: ['light', one('pc', 'light', 'dark')], look: ['room', one('room', 'studio', 'blocks')], accent: ['', hex],
  textSize: [1, num(0.9, 1.5)], room: ['normal', one('normal', 'tight', 'roomy')], corners: ['', one('', 'square', 'soft', 'round')],
  snap: [true, yes], pictureSeconds: [3, num(0.5, 30)], shape: ['9:16', one('9:16', '16:9', '1:1')],
  moreTools: [false, yes], captionLook: ['popgreen', one('popgreen', 'pop', 'popone', 'clean', 'lit', 'follow', 'single', 'bold', 'box', 'quiet')], pauseKeep: [0.25, num(0.05, 1)],
  preview: ['auto', one(...PANELS.picture.places)], toolsSide: ['auto', one(...PANELS.tools.places)], clipSide: ['beside', one(...PANELS.clip.places)], chatSide: ['right', one(...PANELS.ask.places)], rowHeight: [44, num(28, 96)],
  hideSteps: [false, yes], hidePanel: [false, yes], hideChat: [false, yes], hideTimeline: [false, yes], panelWidth: [320, sizeOf('clip')], chatWidth: [340, sizeOf('ask')], stackWidth: [0, orNone(sizeOf('ask'))], timelineHeight: [0, orNone(sizeOf('timeline'))],
  tallPicture: [true, yes], evenLoudness: [true, yes],
  quality: [1, one(1, 0.5, 0.25)], calm: [false, yes], keys: [{}, keyList],
};
export const NAMES = Object.keys(LIST);
const LOOK_NAMES = ['mode', 'look', 'accent', 'textSize', 'room', 'corners', 'rowHeight', 'calm'];

/** Three complete looks. `corners` is what the look brings along; a person's own choice of corners wins. */
export const LOOKS = {
  room: { name: 'Screening Room', help: 'Ink blue with lively clip colors', corners: '' },
  studio: { name: 'Studio', help: 'Neutral grays that never tint your video', corners: 'soft' },
  blocks: { name: 'Blocks', help: 'Stone and grass, square corners', corners: 'square' },
};
export const ACCENTS = {
  Periwinkle: '#7c8cff', Blue: '#2f8fff', Teal: '#14b3a6', Green: '#3fb950', Orange: '#f0802f', Red: '#ee4b5a', Pink: '#e855a0', Violet: '#a366f5',
};
export const SHAPES = {
  '9:16': { name: 'Tall', help: 'Shorts, TikTok, Reels', width: 1080, height: 1920 },
  '16:9': { name: 'Wide', help: 'YouTube videos', width: 1920, height: 1080 },
  '1:1': { name: 'Square', help: 'Posts', width: 1080, height: 1080 },
};
/** `style` has the fields of a caption in the project; sizes are for a picture 1080 wide. */
import { CAPTION_LOOKS } from '../view/caption-looks.js';
export { CAPTION_LOOKS };

/* ---- keeping them ---- */
const copy = v => (v && typeof v === 'object' ? structuredClone(v) : v);
const start = name => copy(LIST[name][0]);
function checked(raw) {
  const out = {}; raw = unpack(raw, (name, v) => LIST[name][1](v) !== undefined);
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) for (const name of NAMES) {
    if (!Object.hasOwn(raw, name)) continue;
    const v = LIST[name][1](raw[name]);
    if (v !== undefined) out[name] = v;
  }
  return out;
}
function fromBrowser() { try { return checked(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return {}; } }
let chosen = fromBrowser(), kept = true;
function keep() { try { localStorage.setItem(KEY, JSON.stringify(pack(chosen))); kept = true; } catch { kept = false; } }

const ears = new Map();
function tell(name) {
  const value = settings.get(name);
  const all = [...(ears.get(name) || []), ...(LOOK_NAMES.includes(name) ? ears.get('look') || [] : []), ...(ears.get('*') || [])];
  for (const fn of new Set(all)) try { fn(value, name); } catch (e) { console.error(e); }      // one part's mistake never stops the others
}
function changed(names) {
  if (names.some(n => LOOK_NAMES.includes(n))) dress();
  for (const n of names) tell(n);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export const settings = {
  names: NAMES,
  get: name => (Object.hasOwn(chosen, name) ? copy(chosen[name]) : start(name)),
  original: name => start(name),
  isOriginal: name => !Object.hasOwn(chosen, name) || same(chosen[name], LIST[name][0]),
  /** False when this browser refuses to keep anything (private window, full disk): it then holds until the page closes. */
  get kept() { return kept; },
  set(name, value) {
    if (!Object.hasOwn(LIST, name)) return false;
    const v = LIST[name][1](value);
    if (v === undefined) return false;
    // Choosing a preset explicitly returns to the standard placement engine.
    const preset = ['preview', 'toolsSide', 'clipSide', 'chatSide', 'tallPicture'].includes(name) && settings.get('dock');
    if (preset) delete chosen.dock;
    if (!preset && same(v, settings.get(name))) return true;
    if (same(v, LIST[name][0])) delete chosen[name]; else chosen[name] = v;
    keep(); changed(preset ? [name, 'dock'] : [name]);
    return true;
  },
  reset(...names) {
    const list = names.length ? names : NAMES, hit = list.filter(n => Object.hasOwn(LIST, n) && !settings.isOriginal(n));
    for (const n of hit) delete chosen[n];
    keep(); changed(hit);
  },
  all: () => pack(copy(chosen)),
  /** Takes a saved set in place of the present one. Anything it does not know is left out. Gives back how many it took. */
  load(raw) {
    const before = Object.fromEntries(NAMES.map(n => [n, settings.get(n)]));
    chosen = checked(raw); keep();
    changed(NAMES.filter(n => !same(before[n], settings.get(n))));
    return Object.keys(chosen).length;
  },
  on(name, fn) {
    if (!ears.has(name)) ears.set(name, new Set());
    ears.get(name).add(fn);
    return () => ears.get(name).delete(fn);
  },
};

/* ---- colours ---- */
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const toHex = a => '#' + a.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * k)); };
const light = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Moves a colour towards white or black only as far as it needs to be read on every one of these surfaces. */
export function readable(colour, surfaces, least, dark) {
  for (let k = 0; k <= 1; k += 0.04) { const c = mix(colour, dark ? '#ffffff' : '#000000', k); if (surfaces.every(s => contrast(c, s) >= least)) return c; }
  return dark ? '#ffffff' : '#000000';
}
/** From one colour a person likes: a fill, words on it, words in that colour, and a soft background, all readable. */
export function accentSet(colour, dark, { panel, panel3 }) {
  const fill = readable(colour, [panel], 3.2, dark);
  const best = contrast(fill, '#ffffff') >= contrast(fill, '#000000') ? '#ffffff' : '#000000';
  const soft = mix(panel, fill, dark ? 0.2 : 0.14);
  return { '--accent': fill, '--accent-text': best, '--accent-hover': mix(fill, best === '#ffffff' ? '#000000' : '#ffffff', 0.14), '--accent-soft': soft, '--accent-ink': readable(colour, [panel, panel3, soft], 4.6, dark) };
}

const wantsLight = page && typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null;
export const modeNow = () => { const m = settings.get('mode'); return m === 'pc' ? (wantsLight?.matches ? 'light' : 'dark') : m; };

/** Puts the look on the page. `boot.js` repeats the last result before the first picture, so nothing flashes. */
export function dress() {
  if (!page) return;
  const root = page.documentElement, look = settings.get('look'), mode = modeNow();
  const marks = { look, mode, corners: settings.get('corners') || LOOKS[look].corners || 'normal', room: settings.get('room'), calm: settings.get('calm') ? 'yes' : '' };
  for (const [k, v] of Object.entries(marks)) if (v) root.dataset[k] = v; else delete root.dataset[k];
  const vars = { '--ts': String(settings.get('textSize')), '--row-h': `${settings.get('rowHeight')}px` };
  const own = ['--accent', '--accent-text', '--accent-hover', '--accent-soft', '--accent-ink'];
  for (const k of own) root.style.removeProperty(k);
  if (settings.get('accent')) {
    const css = getComputedStyle(root), at = n => css.getPropertyValue(n).trim();
    if (/^#[0-9a-f]{6}$/i.test(at('--panel'))) Object.assign(vars, accentSet(settings.get('accent'), mode === 'dark', { panel: at('--panel'), panel3: at('--panel3') }));
  }
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  try { localStorage.setItem(LAST, JSON.stringify({ pc: settings.get('mode') === 'pc', marks, vars })); } catch { /* the page still has its look */ }
}

if (page) {
  try { dress(); } catch (e) { console.error(e); }
  wantsLight?.addEventListener('change', () => { if (settings.get('mode') === 'pc') { dress(); tell('mode'); } });
  // Another tab changed something: this one follows.
  addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== null) return;
    const before = Object.fromEntries(NAMES.map(n => [n, settings.get(n)]));
    chosen = fromBrowser();
    changed(NAMES.filter(n => !same(before[n], settings.get(n))));
  });
  window.settings = settings;
}
