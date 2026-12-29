// The start for a beginner: three pictures of their own video, each a ready way to cut it, and "Edit by hand". One click finds
// the camera, listens to the voice, takes the pauses out and puts the words on. All of it is one step for Undo.
import { h, put, icon, toast } from './ui.js';
import { drawWords, showMoving, paintAll } from './captions.js';
import { lookStyle, wordsLine } from './caption-looks.js';
import { look, cover, facePicker } from './camera.js';
import { canListen, hearWords } from './words.js';

const TALL = { width: 1080, height: 1920 }, W = 324, H = 576;
// How each one looks, for its picture. What it does is in the formats themselves.
const LOOKS = { storyTime: { look: 'popone', big: 1 }, fight: { look: 'popgreen', big: 1.2, seam: 0.22 }, funnyMoment: { look: 'pop', big: 1, close: 1.22 } };
const asked = new Set(), over = new Set();             // projects: the window was shown; the person went on
let open = null;                                       // the window that is open

/** Does this project still start with the three pictures? */
export const offered = id => !over.has(id);
const formats = ctx => ctx.editor.parts?.formats?.FORMATS || [];

/** The panel beside the video while nothing is done yet. The window opens by itself once. */
export function firstCut(ctx, panel) {
  const id = ctx.editor.id; if (!formats(ctx).length) return () => {};
  put(panel, h('div', { class: 'first-panel' }, h('h2', null, 'Your first cut'), h('p', { class: 'quiet' }, 'Choose a style or edit by hand.'),
    h('button', { class: 'btn main wide', type: 'button', onclick: () => openFirst(ctx) }, 'Show the three styles'), h('button', { class: 'btn wide', type: 'button', onclick: () => byHand(ctx) }, 'Edit by hand')));
  if (!asked.has(id)) { asked.add(id); setTimeout(() => { if (panel.isConnected && !over.has(id)) openFirst(ctx); }); }
  return () => setTimeout(() => { if (!panel.isConnected) open?.shut(); });
}
function byHand(ctx) { over.add(ctx.editor.id); open?.shut(); ctx.letGo(); }

/** The picture of one start: this video the way it will stand on a phone, with words in its look. */
function startPicture(id, frame, getFace) {
  const c = h('canvas', { class: 'cap-pic', width: W, height: H, 'aria-hidden': 'true' }), o = LOOKS[id] || { look: 'pop', big: 1 };
  const s = lookStyle(o.look, TALL), style = { ...s, size: s.size * o.big, strokeWidth: s.strokeWidth * o.big }, z = o.close || 1, part = { x: (1 - 1 / z) / 2, y: (1 - 1 / z) / 2, w: 1 / z, h: 1 / z };
  const paint = beat => {
    const box = getFace(), own = frame(), seam = own && own.width > own.height && box ? Math.round(H * (o.seam || 608 / 1920)) : 0;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.save(); g.beginPath(); g.rect(0, seam, W, H - seam); g.clip();
    if (own) cover(g, own, part, 0, seam, W, H - seam); else { const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#5f7f9c'); sky.addColorStop(1, '#41616b'); g.fillStyle = sky; g.fillRect(0, 0, W, H); }
    g.restore(); if (seam) { g.save(); g.beginPath(); g.rect(0, 0, W, seam); g.clip(); cover(g, own, box, 0, 0, W, seam); g.restore(); }
    drawWords(g, 'Your words here', style, W / 2, seam ? H * wordsLine(seam / H) : H * 0.73, W / TALL.width, 1.1, beat); return !!own;
  };
  return { el: c, paint };
}

/** The window. It can be opened again from Quick. */
export function openFirst(ctx) {
  if (open) return; const e = ctx.editor, id = e.id; if (!e.mainClips().length) { toast('Open a video first.', true); return; }
  let camera, picture = null, stopLook = () => {}, control = null, picker = null; const found = new Promise(y => { camera = y; });
  let face = null, seen = false;
  const title = 'Make a Short with captions';
  const box = h('dialog', { class: 'dialog first', 'aria-label': title }), clip = e.mainClips()[0], info = e.info(clip.src) || {}, wide = !(info.height > info.width);
  const shut = () => { control?.abort(); picker?.destroy(); stopFrame?.(); stopLook(); open = null; box.close(); box.remove(); };
  const pictureNow = () => picture ||= ctx.still();
  let repaint = () => {};
  // The player can finish decoding after the camera scan or the thumbnail retries.
  const stopFrame = e.on('time', () => {
    if (open === own && !picture && pictureNow()) repaint();
  });

  function choose() {
    picker?.destroy(); picker = null; const pics = [], cards = h('div', { class: 'first-cards' }, formats(ctx).map(f => {
      const pic = startPicture(f.id, pictureNow, () => face), b = h('button', { class: 'first-card', type: 'button', dataset: { first: f.id }, onclick: () => run(f) }, pic.el, h('b', null, f.name), h('span', null, f.id === 'storyTime' && !face ? 'One word at a time, with pauses cut.' : f.says)); pics.push(pic); showMoving(b, pic); return b;
    }));
    const cameraLine = wide ? 'If it finds your face camera, it puts it on top. ' : '';
    const captionLine = canListen(ctx) ? 'It writes captions from English speech' : 'You can type your captions';
    const quietLine = e.parts.quiet?.quietForClips ? ' and it cuts quiet parts where it can.' : '.';
    put(box, h('header', null, h('h2', null, title), h('p', { class: 'quiet' }, `Pick a style. ${cameraLine}${captionLine}${quietLine} You can change everything after.`)), cards,
      h('footer', null, wide ? h('button', { class: 'btn plain', type: 'button', disabled: !seen, onclick: where }, 'Set my camera position') : h('span'), h('button', { class: 'btn big', type: 'button', onclick: () => byHand(ctx) }, 'Edit by hand')));
    repaint = () => pics.forEach(pic => pic.paint());
    paintAll(pics);
  }
  function where() {
    const go = h('button', { class: 'btn main', type: 'button', onclick: () => { face = picker.value(); choose(); } }, 'This is my face');
    picker = facePicker(ctx, () => { if (picker) go.disabled = !picker.value(); });
    put(box, picker.el, h('footer', null, h('button', { class: 'btn plain', type: 'button', onclick: () => { face = null; choose(); } }, 'There is no camera in it'), go));
  }

  async function run(format) {
    const mine = control = new AbortController(), { signal } = mine, notes = [], steps = [['camera', 'Finding your camera'], ['words', 'Listening to your voice'], ['quiet', 'Finding the pauses'], ['cut', 'Putting it together']].filter(([k]) => (k !== 'camera' || wide) && (k !== 'words' || canListen(ctx)) && (k !== 'quiet' || e.parts.quiet?.quietForClips));
    const pic = startPicture(format.id, pictureNow, () => face), rows = steps.map(([k, name]) => { const share = h('i'); return { k, share, el: h('li', null, h('span', { class: 'n' }), h('span', null, name), share) }; }), bar = h('progress', { max: 1, value: 0, 'aria-label': 'Your first cut' }), says = h('p', { class: 'quiet', role: 'status' });
    put(box, h('div', { class: 'first-work' }, pic.el, h('div', null, h('h2', null, format.name), h('ol', null, rows.map(r => r.el)), bar, says, h('button', { class: 'btn wide', type: 'button', onclick: () => mine.abort() }, 'Stop')))); paintAll([pic]);
    // Listening is nearly all of the work, so it gets nearly all of the bar.
    const weight = k => ({ camera: 4, words: 80, quiet: 12, cut: 4 })[k], all = rows.reduce((n, r) => n + weight(r.k), 0);
    const step = (k, f = 0, text = '') => { const at = rows.findIndex(r => r.k === k); rows.forEach((r, i) => { r.el.className = i < at ? 'past' : i === at ? 'next' : ''; put(r.el.firstChild, i < at ? icon('check', 12) : i + 1); r.share.textContent = i === at && f > 0 ? `${Math.floor(f * 100)}%` : ''; }); bar.value = (rows.slice(0, at).reduce((n, r) => n + weight(r.k), 0) + weight(k) * f) / all; says.textContent = /^Listening/.test(text) ? '' : text; };
    const stopped = new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true })); stopped.catch(() => {});
    try {
      if (wide) { step('camera'); await Promise.race([found, stopped]); }
      let words = [], quiet = [];
      if (canListen(ctx)) { step('words'); try { words = await hearWords(ctx, { signal, onProgress: (f, text) => step('words', f, text) }); if (!words.length) notes.push('No words were heard, so there are no captions yet.'); } catch (x) { signal.throwIfAborted(); notes.push(`There are no captions yet. ${x.message}`); } }
      else notes.push('There are no captions yet. Press Captions on the left to type them.');
      const long = e.duration(); words = words.filter(w => w.start < long).map(w => ({ ...w, end: Math.min(long, Math.max(w.start, w.end)) }));
      if (e.parts.quiet?.quietForClips) { step('quiet'); try { quiet = await e.parts.quiet.quietForClips(e, { words, signal, onProgress: f => step('quiet', f) }); } catch (x) { signal.throwIfAborted(); notes.push(`The pauses are still there. ${x.message}`); } }
      signal.throwIfAborted(); step('cut');
      const r = await e.applyPlan(format, { media: { duration: long, width: info.width, height: info.height, fps: e.size().fps }, words, quiet, camera: wide ? face : null, picks: null });
      if (!r.ok) throw Error(r.error);
      if (wide && !face) notes.unshift('No camera was found. If you are in the video, press Layout and show where.');
      over.add(id); control = null; shut(); ctx.letGo(); e.seek(0);
      toast([`${format.name} is on. Play it, then change what you like.`, ...notes].join(' '));
    } catch (x) { control = null; if (open !== own) return; choose(); if (!signal.aborted) toast(String(x?.message || 'That did not work.'), true); }
  }

  const own = open = { shut };
  box.addEventListener('cancel', x => { x.preventDefault(); if (control) control.abort(); else if (picker) choose(); else byHand(ctx); });
  document.body.append(box); choose(); box.showModal(); box.querySelector('.first-card')?.focus();
  const done = got => { if (seen) return; seen = true; picture = got?.picture || picture; if (got?.sure && got.box) face = got.box; camera();
    if (open === own && !control && !picker) {
      const locate = box.querySelector('footer .plain');
      if (locate) locate.disabled = false;
      repaint();
    } };
  if (wide) {
    const stop = look(ctx, done, frame => { picture = frame; if (open === own && !control && !picker) repaint(); });
    stopLook = () => { stop(); done(null); };
  } else done(null);
}
