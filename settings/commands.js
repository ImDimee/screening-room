// One list of everything the editor can do. Quick commands, the shortcut page and the keys themselves all read it; any part can add to it.
import { settings } from './store.js';

const list = new Map(), ears = new Set();
let ask = null;
const told = () => { for (const fn of ears) try { fn(); } catch (e) { console.error(e); } };
const several = k => (Array.isArray(k) ? k : [k]).filter(x => typeof x === 'string' && x);

const NAMES = { ' ': 'Space', Spacebar: 'Space', Esc: 'Escape', Del: 'Delete', Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown' };
const ORDER = ['Ctrl', 'Alt', 'Shift'];
/** 'shift+ctrl+z' -> 'Ctrl+Shift+Z', so that two ways to write a key are one. */
export function tidyKey(text) {
  const parts = String(text).split(/\+(?=.)/).map(s => s.trim()).filter(Boolean), last = parts.pop() || '';
  if (!last) return '';
  const held = new Set(parts.map(p => ({ ctrl: 'Ctrl', control: 'Ctrl', cmd: 'Ctrl', meta: 'Ctrl', alt: 'Alt', shift: 'Shift' })[p.toLowerCase()]).filter(Boolean));
  const key = last.length === 1 ? last.toUpperCase() : NAMES[last] || last[0].toUpperCase() + last.slice(1);
  return [...ORDER.filter(o => held.has(o)), key].join('+');
}
/** The key press of an event, written the same way. '' for Ctrl, Alt or Shift alone. */
export function pressed(e) {
  if (!e.key || ['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Process', 'Unidentified'].includes(e.key)) return '';
  const key = NAMES[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  const sign = key.length === 1 && !/[A-Z0-9]/.test(key);         // "?" already says that Shift is down
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && !sign && 'Shift', key].filter(Boolean).join('+');
}
const SHOWN = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Escape: 'Esc', PageUp: 'Page Up', PageDown: 'Page Down' };
export const showKey = k => String(k).split(/\+(?=.)/).map(p => SHOWN[p] || p).join(' + ');
/** The browser takes these for itself; a page never sees them. */
export const TAKEN = ['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Alt+F4', 'F11', 'F12'];

export const commands = {
  /** One command or a list. Gives back a function that takes them away again. */
  add(what) {
    const made = (Array.isArray(what) ? what : [what]).filter(c => c && c.id && c.name && typeof c.run === 'function')
      .map(c => ({ group: 'More', words: '', ...c, keys: several(c.keys).map(tidyKey) }));
    for (const c of made) list.set(c.id, c);
    told();
    return () => { for (const c of made) if (list.get(c.id) === c) list.delete(c.id); told(); };
  },
  all: () => [...list.values()],
  get: id => list.get(id),
  can(id) { const c = list.get(id); if (!c) return false; try { return !c.when || !!c.when(); } catch { return false; } },
  run(id) {
    const c = list.get(id);
    if (!c || !commands.can(id)) return false;
    try { Promise.resolve(c.run()).catch(e => console.error(e)); } catch (e) { console.error(e); }
    return true;
  },
  /** The keys now: the person's own, or the original. */
  keyList(id) {
    const own = settings.get('keys');
    return Object.hasOwn(own, id) ? several(own[id]).map(tidyKey) : list.get(id)?.keys || [];
  },
  keysOf: id => commands.keyList(id).map(showKey).join(' or '),
  changed: id => Object.hasOwn(settings.get('keys'), id),
  setKeys(id, keys) {
    const own = settings.get('keys'), next = several(keys).map(tidyKey), was = list.get(id)?.keys || [];
    if (JSON.stringify(next) === JSON.stringify(was)) delete own[id]; else own[id] = next;
    settings.set('keys', own); told();
  },
  resetKeys(id) { const own = settings.get('keys'); if (id) { delete own[id]; settings.set('keys', own); } else settings.reset('keys'); told(); },
  /** Who already has this key? Gives the commands, without `except`. */
  whoHas: (key, except) => commands.all().filter(c => c.id !== except && commands.keyList(c.id).includes(tidyKey(key))),
  doubles() {
    const seen = new Map();
    for (const c of commands.all()) for (const k of commands.keyList(c.id)) seen.set(k, [...(seen.get(k) || []), c]);
    return new Map([...seen].filter(([, who]) => who.length > 1));
  },
  /** The chat box may offer itself for words that fit no command: commands.setAsk(words => ...). null takes it away. */
  setAsk(fn) { ask = typeof fn === 'function' ? fn : null; },
  get ask() { return ask; },
  on(fn) { ears.add(fn); return () => ears.delete(fn); },
};

/** The best fits first: the name starts with it, a word starts with it, it stands somewhere. Every word typed must fit. */
export function find(typed, from = commands.all()) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const points = c => {
    const name = c.name.toLowerCase(), more = `${c.words} ${c.group}`.toLowerCase(); let sum = 0;
    for (const w of words) {
      const p = name.startsWith(w) ? 5 : name.split(/\s+/).some(x => x.startsWith(w)) ? 4 : more.split(/\s+/).includes(w) ? 4 : more.split(/\s+/).some(x => x.startsWith(w)) ? 3 : name.includes(w) ? 2 : 0;
      if (!p) return 0;
      sum += p;
    }
    return sum || 1;
  };
  return from.map((c, i) => ({ c, i, p: points(c) })).filter(x => x.p).sort((a, b) => b.p - a.p || a.i - b.i).map(x => x.c);
}

const MOVES = /^(Shift\+)?(Arrow|Home$|End$|Page)/;
function onKey(e) {
  if (e.defaultPrevented || e.isComposing) return;
  const key = pressed(e), at = e.target instanceof Element ? e.target : null;
  if (!key) return;
  const open = document.querySelector('dialog[open]');
  const typing = at?.closest('textarea, select, [contenteditable=""], [contenteditable="true"], input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=color]):not([type=button])');
  if (at?.matches('input[type=range], input[type=radio], [role=separator], [role=slider]') && MOVES.test(key)) return;       // these use the arrows themselves
  if ((key === 'Space' || key === 'Enter') && at?.matches('button:focus-visible, summary:focus-visible, a:focus-visible, input[type=checkbox]:focus-visible, input[type=radio]:focus-visible')) return;
  for (const c of commands.whoHas(key)) {
    if ((typing || open) && !c.typing) continue;
    if (!commands.can(c.id)) continue;
    e.preventDefault(); if (e.repeat && c.once) return;
    commands.run(c.id);
    return;
  }
}
if (typeof document !== 'undefined') { addEventListener('keydown', onKey); window.commands = commands; }
