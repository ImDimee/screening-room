import { count } from '../counts.js';
// The start for a beginner: a picture of their own video in every format, each a ready way to cut it, and "Edit by hand". One click finds
// the camera, listens to the voice, takes the pauses out and puts the words on. All of it is one step for Undo.
import { h, put, icon, toast } from './ui.js';
import { drawWords, showMoving, paintAll } from './captions.js';
import { lookStyle, wordsLine } from './caption-looks.js';
import { look, cover, facePicker } from './camera.js';
import { canListen, hearWords } from './words.js';
import { soundOnTimeline } from '../smart/timeline-sound.js';
import { fitPhrases } from '../ai/whole.js';
import { protectScenes } from './scene-guard.js';
import { isUnsure } from '../speech/names.js';
import { settings } from '../settings/settings.js';
import { turnOf, through, noteFinished } from './many.js';

const TALL = { width: 1080, height: 1920 }, W = 324, H = 576;
// How each one looks, for its picture. What it does is in the formats themselves.
const LOOKS = { storyTime: { look: 'popone', big: 1 }, fight: { look: 'popgreen', big: 1.2, seam: 0.22 }, funnyMoment: { look: 'pop', big: 1, close: 1.22 }, whiteBar: { look: 'pop', big: 1, bar: true }, movingLine: { look: 'pop', big: 1, seam: 0.5, line: true } };
const NOFACE = { storyTime: 'One word at a time.', whiteBar: 'A white bar above the picture.', movingLine: 'Needs a face camera. Without one the picture fills the phone.', fight: 'Bigger words. Only silence is cut.' };
const waits = id => { try { return !!localStorage.getItem('ai-waiting:' + id); } catch { return false; } };      // a request to their own AI is out
const asked = new Set(), over = new Set();             // projects: the window was shown; the person went on
let open = null;                                       // the window that is open

/** Does this project still start with the pictures? */
export const offered = id => !over.has(id) && !waits(id);
const formats = ctx => ctx.editor.parts?.formats?.FORMATS || [];

/** The panel beside the video while nothing is done yet. The window opens by itself once. */
export function firstCut(ctx, panel) {
  const id = ctx.editor.id; if (!formats(ctx).length) return () => {};
  const turn = turnOf(id);
  if (turn && !asked.has(id)) { asked.add(id); setTimeout(() => openFirst(ctx, turn)); return () => {}; }
  put(panel, h('div', { class: 'first-panel' }, h('h2', null, 'Your first cut'), h('p', { class: 'quiet' }, 'Choose a format or edit by hand.'),
    h('button', { class: 'btn main wide', type: 'button', onclick: () => openFirst(ctx) }, 'Show the formats'), h('button', { class: 'btn wide', type: 'button', onclick: () => byHand(ctx) }, 'Edit by hand')));
  if (!asked.has(id)) { asked.add(id); setTimeout(() => { if (panel.isConnected && !over.has(id)) openFirst(ctx); }); }
  return () => setTimeout(() => { if (!panel.isConnected) open?.shut(); });
}
function byHand(ctx) { over.add(ctx.editor.id); open?.shut(); ctx.letGo(); }

/** The picture of one start: this video the way it will stand on a phone, with words in its look. */
function startPicture(id, frame, getFace, getWhole = () => false) {
  const c = h('canvas', { class: 'cap-pic', width: W, height: H, 'aria-hidden': 'true' }), o = LOOKS[id] || { look: 'pop', big: 1 };
  const s = lookStyle(o.look, TALL), style = { ...s, size: s.size * o.big, strokeWidth: s.strokeWidth * o.big }, z = o.close || 1, part = { x: (1 - 1 / z) / 2, y: (1 - 1 / z) / 2, w: 1 / z, h: 1 / z };
  const paint = beat => {
    const box = getFace(), own = frame(), face = !!(own && own.width > own.height && box), seam = face ? Math.round(H * (o.seam || 608 / 1920)) : 0;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.save(); g.beginPath(); g.rect(0, seam, W, H - seam); g.clip();
    if (own && getWhole() && own.width > own.height) {
      const top = seam || (o.bar ? H * 300 / 1920 : 0), tall = W * own.height / own.width;
      g.filter = 'brightness(55%) blur(8px)'; cover(g, own, { x: 0, y: 0, w: 1, h: 1 }, -24, top - 24, W + 48, H - top + 48); g.filter = 'none';
      g.drawImage(own, 0, top + (H - top - tall) / 2, W, tall);
    } else if (own) cover(g, own, part, 0, seam, W, H - seam); else { const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#5f7f9c'); sky.addColorStop(1, '#41616b'); g.fillStyle = sky; g.fillRect(0, 0, W, H); }
    g.restore(); if (seam) { g.save(); g.beginPath(); g.rect(0, 0, W, seam); g.clip(); cover(g, own, box, 0, 0, W, seam); g.restore(); }
    if (o.line && face) { g.fillStyle = '#ffffff'; g.fillRect(0, seam - 4, W, 8); }
    if (o.bar) { const top = face ? H * 608 / 1920 : 0, tall = H * (face ? 224 : 300) / 1920; g.fillStyle = '#ffffff'; g.fillRect(0, top, W, tall); drawWords(g, 'Your words here', { ...style, fill: '#101216', stroke: null, strokeWidth: 0, shadow: false }, W / 2, top + tall / 2, W / TALL.width, 1.1, beat); return !!own; }
    drawWords(g, 'Your words here', style, W / 2, seam ? H * wordsLine(seam / H) : H * 0.73, W / TALL.width, 1.1, beat); return !!own;
  };
  return { el: c, paint };
}

/** The window. It can be opened again from Quick. */
export function openFirst(ctx, turn = null) {
  if (open) return; const e = ctx.editor, id = e.id; if (!e.mainClips().length) { toast('Open a video first.', true); return; }
  let camera, picture = null, stopLook = () => {}, control = null, picker = null; const found = new Promise(y => { camera = y; });
  let face = null, seen = false, whole = false, chosen = false;      // chosen: the person decided about the whole picture
  const expected = turn ? e.signature() : undefined;
  const title = 'Pick a format';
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
      const pic = startPicture(f.id, pictureNow, () => face, () => whole), b = h('button', { class: 'first-card', type: 'button', dataset: { first: f.id }, onclick: () => { count('style'); return run(f); } }, pic.el, h('b', null, f.name), h('span', null, face ? f.says : NOFACE[f.id] || f.says)); pics.push(pic); showMoving(b, pic); return b;
    }));
            const says = canListen(ctx) ? 'One press sets the layout, cuts the pauses and writes captions from English speech.' : 'One press sets the layout and cuts the pauses. You can type your captions.';
    put(box, h('header', null, h('h2', null, title), h('p', { class: 'quiet' }, `${says} You can change everything after.`)), cards,
      wide ? h('label', { class: 'cap-all' }, h('input', { type: 'checkbox', checked: whole, onchange: x => { whole = x.target.checked; chosen = true; pics.forEach(pic => pic.paint()); } }), h('span', null, 'Show the whole picture. Good when somebody stands at the side.')) : null,
      h('footer', null, wide ? h('button', { class: 'btn plain', type: 'button', disabled: !seen, onclick: where }, 'Set my camera position') : h('span'), h('button', { class: 'btn big', type: 'button', onclick: () => byHand(ctx) }, 'Edit by hand'),
        ctx.editor.parts?.ownAi ? h('button', { class: 'btn big', type: 'button', onclick: () => { byHand(ctx); settings.set('hideChat', false); ctx.editor.parts.ownAi(); } }, 'Let my own AI cut it') : null));
    repaint = () => pics.forEach(pic => pic.paint());
    paintAll(pics);
  }
  function where() {
    const go = h('button', { class: 'btn main', type: 'button', onclick: () => { face = picker.value(); if (!chosen) whole = false; choose(); } }, 'This is my face');
    picker = facePicker(ctx, () => { if (picker) go.disabled = !picker.value(); });
    put(box, picker.el, h('footer', null, h('button', { class: 'btn plain', type: 'button', onclick: () => { face = null; if (!chosen) whole = true; choose(); } }, 'There is no camera in it'), go));
  }

  async function run(format) {
    const mine = control = new AbortController(), { signal } = mine, notes = [], opened = !!e.file(clip.src), steps = [['camera', 'Finding your camera'], ['words', 'Listening to your voice'], ['quiet', 'Finding the pauses'], ['cut', 'Putting it together']].filter(([k]) => (k !== 'camera' || wide) && (k !== 'words' || (turn ? info.hasAudio !== false : canListen(ctx))) && (k !== 'quiet' || (turn ? info.hasAudio !== false : e.parts.quiet?.quietForClips)));
    const pic = startPicture(format.id, pictureNow, () => face, () => whole), rows = steps.map(([k, name]) => { const share = h('i'); return { k, share, el: h('li', null, h('span', { class: 'n' }), h('span', null, name), share) }; }), bar = h('progress', { max: 1, value: 0, 'aria-label': 'Your first cut' }), says = h('p', { class: 'quiet', role: 'status' });
    // The listening takes a while: meanwhile the person writes the one line that says what the clip is about.
    let top = '', asked1 = !!turn, answer; const answered = new Promise(y => { answer = y; });
    const field = h('input', { type: 'text', maxlength: 60, autocomplete: 'off', 'aria-label': 'One line on top', placeholder: 'Fighting an iron golem', onkeydown: x => { if (x.key === 'Enter' && !x.isComposing) { x.preventDefault(); settle(field.value); } } });
    const settle = text => { top = String(text).replace(/\s+/g, ' ').trim(); asked1 = true; put(lineBox, h('label', null, top ? `On top: ${top}` : 'No line on top.')); answer(); };
    const lineBox = h('div', { class: 'first-line' }, h('label', null, 'What is this clip about? One line on top.'), field, h('button', { class: 'btn main', type: 'button', onclick: () => { if (field.value.trim()) settle(field.value); else field.focus(); } }, 'Put it on top'), h('button', { class: 'btn', type: 'button', onclick: () => settle('') }, 'No line'));
    put(box, h('div', { class: 'first-work' }, pic.el, h('div', null, h('h2', null, turn ? `${turn.says}: ${format.name}` : format.name), h('ol', null, rows.map(r => r.el)), bar, says, turn ? null : lineBox, h('button', { class: 'btn wide', type: 'button', onclick: () => mine.abort() }, 'Stop')))); paintAll([pic]);
    // Listening is nearly all of the work, so it gets nearly all of the bar.
    const weight = k => ({ camera: 4, words: 80, quiet: 12, cut: 4 })[k], all = rows.reduce((n, r) => n + weight(r.k), 0);
    const step = (k, f = 0, text = '') => { const at = rows.findIndex(r => r.k === k); rows.forEach((r, i) => { r.el.className = i < at ? 'past' : i === at ? 'next' : ''; put(r.el.firstChild, i < at ? icon('check', 12) : i + 1); r.share.textContent = i === at && f > 0 ? `${Math.floor(f * 100)}%` : ''; }); bar.value = (rows.slice(0, at).reduce((n, r) => n + weight(r.k), 0) + weight(k) * f) / all; says.textContent = /^Listening/.test(text) ? '' : text; };
    const stopped = new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true })); stopped.catch(() => {});
    try {
      if (!opened) throw Error('This video is not open any more. Open the clip and choose its video again.');
      if (wide) { step('camera'); await Promise.race([found, stopped]); }
      let words = [], quiet = [];
      // The page attaches these tools asynchronously. Wait only for a batch
      // with sound. Manual edits can still start without the optional tools.
      if (turn && info.hasAudio !== false) {
        await Promise.race([Promise.all([e.parts.speechLoading, e.parts.quietLoading]), stopped]);
        if (!canListen(ctx)) throw Error('Could not listen to this video. The speech tool is unavailable. Reload and try again.');
        if (!e.parts.quiet?.quietForClips) throw Error('Could not check the pauses. Reload and try again.');
      }
      if (turn && info.hasAudio === false) notes.push('This video has no sound, so there are no captions.');
      else if (canListen(ctx)) {
        step('words');
        try {
          words = await hearWords(ctx, { signal, onProgress: (f, text) => step('words', f, text) });
          if (!words.length) notes.push('No words were heard, so there are no captions yet.');
        } catch (x) {
          signal.throwIfAborted();
          if (turn) throw Error(`Could not listen to this video. ${x?.message || ''}`);
          notes.push(`There are no captions yet. ${x.message}`);
        }
      }
      else notes.push('There are no captions yet. Press Captions on the left to type them.');
      const long = e.duration(); words = words.filter(w => w.start < long).map(w => ({ ...w, end: Math.min(long, Math.max(w.start, w.end)) }));
      // The recognizer's times can be half a second off. The sound itself says where a word starts and ends.
      const sound = await Promise.race([soundOnTimeline(e).catch(() => null), stopped]);
      // Phrase margins protect sound. They must never erase a short syllable
      // or replace the recognizer's own caption times.
      const fitted = fitPhrases(words, sound).words;
      words = words.map((w, i) => {
        const edge = fitted[i];
        if (edge.end < w.start || edge.start > w.end) return w;
        return {...w, start:Math.min(w.start, edge.start), end:Math.max(w.end, edge.end),
          onset:w.start, finish:w.end};
      });
      if ((!turn || info.hasAudio !== false) && e.parts.quiet?.quietForClips) {
        step('quiet');
        try { quiet = await e.parts.quiet.quietForClips(e, { words, signal, onProgress: f => step('quiet', f) }); }
        catch (x) {
          signal.throwIfAborted();
          if (turn) throw Error(`Could not check the pauses. ${x?.message || ''}`);
          notes.push(`The pauses are still there. ${x.message}`);
        }
      }
      signal.throwIfAborted(); step('cut');
      if (!asked1) { says.textContent = 'Everything is ready. Write one line on top, or press No line.'; field.focus(); await Promise.race([answered, stopped]); says.textContent = ''; }
      const input = { project: e.project(), media: { duration: long, width: info.width, height: info.height, fps: e.size().fps }, words, quiet, camera: wide ? face : null, picks: null, sound, whole, top };
      input.protectedScenes = await protectScenes(e,input,format,signal);
      signal.throwIfAborted();
      const r = await e.applyPlan(format, input, expected);
      if (!r.ok) throw Error(r.error);
      if (turn && signal.aborted) {
        // The transaction finished, so leave its edit and undo history intact.
        over.add(id); control = null; shut();
        through(id, { ok: true, sig: r.sig, says: 'Cut applied before stopping. Check this project.' }, true);
        return;
      }
      const gone = long - e.duration(); notes.unshift(gone >= 0.5 / e.size().fps ? `${gone.toFixed(gone < 0.1 ? 2 : 1)} seconds were cut.` : 'No long pauses were found, so nothing was cut.');
      const unsure = words.filter(isUnsure).length;
      if (unsure) notes.push(unsure === 1 ? 'One word may be wrong. It is marked under Captions.' : `${unsure} words may be wrong. They are marked under Captions.`);
      if (turn) notes.push('It has no line on top yet.');
      if (wide && !face) notes.unshift(`No camera was found${whole ? ', so the whole picture is shown' : ''}. If you are in the video, press Layout and show where.`);
      over.add(id); control = null; shut(); ctx.letGo(); e.seek(0);
      if (turn) {
        const result = { ok: true, sig: r.sig, says: notes.join(' ') };
        noteFinished(id, result);
        await new Promise(y => setTimeout(y, 700)); // the picture on its card needs a moment
        through(id, result); return;
      }
      toast([`${format.name} is on.`, ...notes, 'Undo takes it all back.'].join(' '));
    } catch (x) { control = null; if (open !== own) return;
      if (turn) { shut(); through(id, { ok: false, says: signal.aborted ? 'Stopped.' : String(x?.message || 'That did not work.') }, signal.aborted); return; }
      choose(); if (!signal.aborted) toast(String(x?.message || 'That did not work.'), true); }
  }

  const own = open = { shut };
  box.addEventListener('cancel', x => { x.preventDefault(); if (control) control.abort(); else if (picker) choose(); else byHand(ctx); });
  document.body.append(box); choose(); box.showModal(); box.querySelector('.first-card')?.focus();
  const auto = turn && formats(ctx).find(f => f.id === turn.format); if (auto) run(auto);
  const done = got => { if (seen) return; seen = true; picture = got?.picture || picture; if (got?.sure && got.box) face = got.box;
    // Without a face camera nobody knows where to look, so nothing is cut away unless the person wants it.
    else if (got && !chosen) { whole = true; const tick = box.querySelector('.cap-all input'); if (tick) tick.checked = true; }
    camera();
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
