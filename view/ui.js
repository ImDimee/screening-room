// Small helpers for building the page: elements, icons (drawn for this program), times and short messages.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function add(el, ...kids) {
  for (const k of kids.flat(3)) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
  return el;
}
export function clear(el) { el.replaceChildren(); return el; }
export function put(el, ...kids) { clear(el); return add(el, ...kids); }

/** h('button', { class, style: {…}, dataset: {…}, onclick }, …children) */
export function h(tag, props = null, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') { for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, x); else el.style[p] = x; } }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return add(el, ...kids);
}

// Every icon is a few plain lines on a 16 x 16 field.
const ICONS = {
  film: 'M2 3h12v10H2zM5 3v10M11 3v10M2 6.5h3M2 9.5h3M11 6.5h3M11 9.5h3',
  text: 'M3 4V3h10v1M8 3v10M6 13h4',
  picture: 'M2 3h12v10H2zM2 11l3.5-3.5 3 3 2-2L14 12M10.5 6h.01',
  sound: 'M2 6v4h2.5L8 13V3L4.5 6zM10.5 6a3 3 0 0 1 0 4M12.5 4a6 6 0 0 1 0 8',
  music: 'M6 12V3l7-1v9M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M13 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  mic: 'M6 3.5a2 2 0 0 1 4 0V8a2 2 0 0 1-4 0zM3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V15',
  spark: 'M8 2v4M8 10v4M2 8h4M10 8h4',
  eye: 'M1.5 8S4 3.5 8 3.5 14.500 8 14.500 8 12 12.500 8 12.500 1.500 8 1.500 8zM10 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  play: 'M5 3l8 5-8 5z',
  pause: 'M5 3v10M11 3v10',
  back1: 'M11 3L5 8l6 5zM3.500 3v10',
  fwd1: 'M5 3l6 5-6 5zM12.500 3v10',
  undo: 'M6 3L2.500 6.500 6 10M2.500 6.500H10a3.500 3.500 0 0 1 0 7H7',
  redo: 'M10 3l3.500 3.500L10 10M13.500 6.500H6a3.500 3.500 0 0 0 0 7h3',
  cut: 'M5.500 5.500L13 13M5.500 10.500L13 3M6 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  move: 'M4 2l8 6.500-4 .5-2 4z',
  bin: 'M3 4.500h10M6 4.500V3h4v1.500M4.500 4.500L5 13.500h6l.5-9M7 7v4M9 7v4',
  plus: 'M8 3v10M3 8h10',
  left: 'M10 3L5 8l5 5',
  folder: 'M2 4h4l1.500 1.500H14V13H2z',
  out: 'M8 10V2M5 5l3-3 3 3M3 9v4h10V9',
  close: 'M4 4l8 8M12 4l-8 8',
  more: 'M4 6l4 4 4-4',
  less: 'M4 10l4-4 4 4',
  minus: 'M3 8h10',
  layout: 'M3 2h10v12H3zM3 6h10M3 8.500h10',
  caption: 'M2 3h12v10H2zM4.500 10h3M9 10h2.500M4.500 7.500h7',
  look: 'M8 2a6 6 0 1 0 0 12zM8 2a6 6 0 0 1 0 12',
  join: 'M2 4h5v8H2zM9 4h5v8H9zM7 8h2',
  shape: 'M2 5h8v8H2zM6 5V3h8v8h-4',
  gear: 'M8 5.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M12.600 3.400l-1.400 1.400M4.800 11.200l-1.400 1.400',
  find: 'M7 2.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9M10.300 10.300L14 14',
  copy: 'M5 5h8v9H5zM3 11V2h8',
  loop: 'M3 8a4 4 0 0 1 4-4h6M11 2l2 2-2 2M13 8a4 4 0 0 1-4 4H3M5 14l-2-2 2-2',
  grid: 'M2 3h12v10H2zM4.500 5.500h7v5h-7z',
  magnet: 'M3 2v6a5 5 0 0 0 10 0V2h-3v6a2 2 0 0 1-4 0V2zM3 5h3M10 5h3',
  start: 'M12 3L6 8l6 5zM4 3v10',
  end: 'M4 3l6 5-6 5zM12 3v10',
  full: 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4',
};
const SVG = 'http://www.w3.org/2000/svg';
export function icon(name, size = 16) {
  const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  p.setAttribute('d', ICONS[name] || ICONS.spark);
  s.append(p);
  return s;
}

/** What each kind of track is called, its icon and its colour (the colours are in look/colors.css). */
export const KIND = {
  video: { name: 'Picture', icon: 'film', color: 'var(--c-video)' },
  text: { name: 'Caption', icon: 'text', color: 'var(--c-text)' },
  fx: { name: 'Effect', icon: 'spark', color: 'var(--c-fx)' },
  voice: { name: 'Voice', icon: 'mic', color: 'var(--c-voice)' },
  sfx: { name: 'Effect sound', icon: 'sound', color: 'var(--c-sfx)' },
  music: { name: 'Music', icon: 'music', color: 'var(--c-music)' },
  audio: { name: 'Sound', icon: 'sound', color: 'var(--c-audio)' },
};

/** 83.456 -> "1:23.45" */
export function fmtTime(t) {
  const c = Math.max(0, Math.floor((t || 0) * 100 + 1e-6)), s = Math.floor(c / 100), m = Math.floor(s / 60), hh = Math.floor(m / 60);
  const two = n => String(n).padStart(2, '0');
  return `${hh ? hh + ':' + two(m % 60) : m}:${two(s % 60)}.${two(c % 100)}`;
}
export function fmtSize(n) { return n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1e3)} KB`; }

/** Move an element sideways on whole screen pixels, so thin lines stay sharp. */
export function slide(el, x) {
  const d = globalThis.devicePixelRatio || 1, v = Math.round(x * d) / d;
  if (el.slidTo === v) return;
  el.slidTo = v; el.style.transform = `translateX(${v}px)`;
}

let toastEl = null, toastTimer = 0;
/** Takes the short message away, when what it says is over. */
export function hideToast() { clearTimeout(toastTimer); if (toastEl) toastEl.className = 'toast'; }
/** A short message; `act`: { label, run } puts a button into it. */
export function toast(message, bad = false, act = null) {
  if (!toastEl) { toastEl = h('div', { class: 'toast', role: 'status' }); document.body.append(toastEl); }
  const hide = () => { toastEl.className = 'toast'; };
  put(toastEl, h('span', null, message), act ? h('button', { class: 'btn', onclick: () => { hide(); act.run(); } }, act.label) : null);
  toastEl.className = `toast show${bad ? ' bad' : ''}${act ? ' act' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, bad || act ? 8000 : 3000);
}

/** A window in the page. Returns { el, close }. Escape and a click outside close it. */
export function dialog(title, ...kids) {
  const box = h('dialog', { class: 'dialog', 'aria-label': title });
  const close = () => { box.close(); box.remove(); };
  put(box, h('div', { class: 'dialog-head' }, h('h2', null, title), h('button', { class: 'btn icon', title: 'Close', 'aria-label': 'Close', onclick: close }, icon('close'))), h('div', { class: 'dialog-body' }, ...kids));
  box.addEventListener('cancel', e => { e.preventDefault(); close(); });
  box.addEventListener('pointerdown', e => { if (e.target === box) close(); });
  document.body.append(box);
  box.showModal();
  return { el: box, close };
}

/** A small box under a button, for a few choices. A click elsewhere or Escape closes it; the button opens and closes it. */
export function pop(button, title, cls = '') {
  const box = h('div', { class: `pop ${cls}`, role: 'dialog', 'aria-label': title, hidden: true });
  const place = () => {
    const b = button.getBoundingClientRect(), w = box.offsetWidth, hh = box.offsetHeight, below = b.bottom + 8 + hh < innerHeight;
    box.style.left = `${clamp(b.left + b.width / 2 < innerWidth / 2 ? b.left : b.right - w, 8, innerWidth - w - 8)}px`;
    box.style.top = `${below ? b.bottom + 8 : Math.max(8, b.top - hh - 8)}px`;
  };
  const away = e => { if (!box.contains(e.target) && !button.contains(e.target)) me.close(); };
  const esc = e => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); me.close(); button.focus(); } };
  const me = {
    el: box, place,
    get isOpen() { return !box.hidden; },
    open() { box.hidden = false; button.setAttribute('aria-expanded', 'true'); place(); addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true); addEventListener('resize', place); },
    close() { box.hidden = true; button.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); removeEventListener('resize', place); },
    fill(...kids) { put(box, ...kids); if (!box.hidden) place(); },
    destroy() { me.close(); box.remove(); },
  };
  button.addEventListener('click', () => (me.isOpen ? me.close() : me.open()));
  document.body.append(box);
  return me;
}

/** The times people read: 64.2 -> "1:04" */
export const shortTime = t => { const s = Math.max(0, Math.floor((t || 0) + 1e-6)), m = Math.floor(s / 60), hh = Math.floor(m / 60), two = n => String(n).padStart(2, '0'); return `${hh ? `${hh}:${two(m % 60)}` : m}:${two(s % 60)}`; };

/** "0:06", "6", "6.5" or "1:02.25" -> seconds; null when it is no time. */
export function readTime(words) {
  const m = /^\s*(?:(?:(\d+):)?(\d+):)?(\d+(?:[.,]\d*)?)\s*$/.exec(words);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3].replace(',', '.')) : null;
}

/** What this browser tab remembers. A browser may forbid it; then nothing is remembered and nothing breaks. */
export const tab = {
  get(name) { try { return sessionStorage.getItem(name); } catch { return null; } },
  set(name, value) { try { if (value == null) sessionStorage.removeItem(name); else sessionStorage.setItem(name, value); } catch {} },
};

/** Copies words to the clipboard and says so on the button. */
export function copyButton(words) {
  const b = h('button', { class: 'btn plain', onclick: async () => {
    try { await navigator.clipboard.writeText(words); b.textContent = 'Copied'; } catch { b.textContent = 'Select it and press Ctrl+C'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 2500);
  } }, 'Copy');
  return b;
}

const holds = new Set();
const askFirst = e => { if ([...holds].some(busy => busy())) { e.preventDefault(); e.returnValue = true; } };
/** The browser asks before this page is closed or loaded again while `busy()` says yes. Gives back a function that ends it. */
export function holdPage(busy) {
  if (!holds.size) addEventListener('beforeunload', askFirst);
  holds.add(busy);
  return () => { holds.delete(busy); if (!holds.size) removeEventListener('beforeunload', askFirst); };
}
