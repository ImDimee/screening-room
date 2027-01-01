// Captions from a person's voice, or from the words they type or paste. The work goes on when another tool is opened, and
// nothing that was typed is lost.
import { h, put, icon, toast } from './ui.js';
import { runSmart } from '../smart/actions.js';
import { readWords } from '../smart/panel.js';

const drafts = new Map();                             // project: { text, file, says }
let job = null, paint = () => {};                     // the one that listens now; what shows it, when the panel is open

const SAY = [
  [/^Too many words/, 'These words need more time. Check the clip and caption times.'], [/^No sound under/, 'Nothing is heard at that time.'], [/^Choose a clip with sound/, 'This video has no sound to follow. Use "Add caption" for each line.'],
  [/^The edit changed/, 'You changed the video while it was listening. Press the button again.'], [/^Use non-overlapping/, 'Two lines of that file are at the same time.'], [/^(Choose SRT|Check the subtitle|Choose a list|Check the timed)/, 'That file has no words this page can read. Choose SRT, VTT, timed JSON or TXT.'],
];
const plain = m => { const hit = SAY.find(([k]) => k.test(m)), where = /It is the line from .*$/.exec(m)?.[0]; return hit ? [hit[1], where].filter(Boolean).join(' ') : m; };

// ---- from the voice ------------------------------------------------------------------------------
let heard = null, paintVoice = () => {}, size = null; const lastSaid = new Map();      // the listening that runs now; what shows it; what still has to be loaded, in MB
const listens = ctx => ctx.editor.parts?.speech?.speechForClip || null;
/** Is there a part that can listen in this copy of the page? */
export const canListen = ctx => !!listens(ctx);
/** Does it listen to this video right now? */
export const replacingText = ctx => job?.id === ctx.editor.id;
export const listening = ctx => heard?.id === ctx.editor.id;
/** The words of the video with their times on the timeline. When the video was cut while it listened, it looks up the new times:
 *  what was heard is kept, so that takes a moment. */
export async function hearWords(ctx, { signal, onProgress }) {
  const cut = () => JSON.stringify(ctx.editor.mainClips().map(c => [c.id, c.src, c.in, c.start, c.dur, c.speed]));
  for (let go = 0; ; go++) {
    const before = cut(), words = await listens(ctx)(ctx, ctx.editor.mainClips().map(c => c.id), { signal, onProgress });
    if (cut() === before || go > 2) return words;
  }
}
/** "Make captions from my voice". `have`: how many captions were made before. `make(words)`: the operations for the new ones. */
export function voiceBox(ctx, { have = 0, make }) {
  const id = ctx.editor.id, box = h('div', { class: 'cap-voice' });
  async function start() {
    if (ctx.commitWord && !await ctx.commitWord()) return;
    if (heard || job) return; const control = new AbortController(), here = heard = { id, control, at: 0, says: 'Getting ready' }; lastSaid.delete(id); paintVoice(); ctx.refreshWords?.(); let end = '', bad = false;
    try {
      const words = await hearWords(ctx, { signal: control.signal, onProgress: (f, text) => { here.at = f; here.says = String(text || '').replace(/, \d+%$/, '') || 'Listening'; paintVoice(true); } });
      control.signal.throwIfAborted();
      if (!words.length) { end = 'No words were heard in this video. You can type them yourself below.'; bad = true; }
      else { const r = await ctx.editor.edit(make(words), { label: 'Captions from your voice' }); if (r.ok) toast('Your captions are in. Play the video, and click a word that is wrong.'); else { end = r.error; bad = true; } }
    } catch (e) { bad = !control.signal.aborted; end = bad ? String(e?.message || 'That did not work.') : 'Stopped. Next time, the editor can reuse any speech it saved.'; }
    heard = null; size = null; if (end) lastSaid.set(id, end); if (bad) toast(end, true); paintVoice(); ctx.refreshWords?.();
  }
  const bar = h('progress', { max: 1, 'aria-label': 'Listening' }), says = h('span'), share = h('b'), running = h('div', { class: 'cap-listens' }, h('p', { role: 'status' }, says, share), bar, h('p', { class: 'quiet' }, 'You can go on with something else.'), h('button', { class: 'btn wide', type: 'button', onclick: () => heard?.control.abort() }, 'Stop'));
  const show = small => {
    const mine = heard?.id === id;
    if (mine) { says.textContent = heard.says; share.textContent = `${Math.floor(100 * heard.at)}%`; bar.value = heard.at; }
    if (small === true && mine && running.isConnected) return;
    if (mine) { put(box, running); return; }
    put(box, h('button', { class: `btn wide cap-hear${have ? '' : ' main big'}`, type: 'button', disabled: !!heard || !ctx.editor.mainClips().length, onclick: start }, icon('sound', 18), have ? 'Listen again' : 'Make captions from my voice'),
      h('p', { class: 'quiet' }, 'English only for now. Check the words: a few may need a small fix.'),
      lastSaid.has(id) ? h('p', { class: 'cap-said', role: 'status' }, lastSaid.get(id)) : null,
      h('p', { class: 'quiet' }, have ? `This replaces the ${have} captions made from your words. The ones you added yourself stay.` : `It listens on this computer. Your video is not sent anywhere.${size?.sizeMB ? ` The first time, it loads ${size.sizeMB} MB once.` : ''}`));
  };
  paintVoice = show; show();
  if (!size) ctx.editor.parts.speech.speechReady?.().then(r => { size = r; if (!have && !heard && box.isConnected) show(); }, () => {});
  return box;
}

// ---- from typed words ----------------------------------------------------------------------------/** Words for a video without sound: one after the other from the start, long words longer, at a pace that can be read. */
export function evenWords(text, long) {
  const words = String(text).split(/\s+/).filter(Boolean), size = words.map(w => w.length + 2), all = size.reduce((a, b) => a + b, 0), pace = Math.min(long / Math.max(1, all), 0.09); let at = 0;
  return words.map((word, i) => { const start = at; at += size[i] * pace; return { word, start, end: at }; });
}
/** The box itself. `have`: how many captions were made from words before. `more`: changes for the new ones (their look and place). */
export function wordsBox(ctx, { have = 0, more = () => [], make = null } = {}) {
  const id = ctx.editor.id, draft = drafts.get(id) || { text: '', file: null, says: '' }; drafts.set(id, draft);
  if (draft.says.startsWith('To time words for ') && ctx.captions().some(c => c.part === 'caption')) { draft.says = ''; toast('Caption added.'); }
  // Selecting a file takes precedence without erasing the draft. Editing or clearing switches back.
  const select = file => { draft.file = file; draft.says = ''; paint(); };
  const area = h('textarea', { rows: 4, maxlength: 100000, value: draft.text, 'aria-label': 'What you say in the video', placeholder: 'Type or paste everything you say in the video', oninput: e => { draft.text = e.target.value; select(null); } });
  const file = h('input', { type: 'file', hidden: true, accept: '.srt,.vtt,.json,.txt', 'aria-label': 'A file with the words', onchange: () => {
    const chosen = file.files[0]; if (!chosen) return;
    file.value = ''; // Allow the same file to be picked again after editing the draft.
    select(chosen);
    const box = area.closest('details'); if (box) box.open = true;
  } });
  const picker = [file, h('button', { class: 'btn wide', type: 'button', onclick: () => file.click() }, 'Choose SRT, VTT, JSON or TXT')];
  const clear = h('button', { class: 'btn plain', type: 'button', onclick: () => select(null) }, 'Clear file');
  const go = h('button', { class: 'btn main wide', type: 'button', onclick: () => start() }), stop = h('button', { class: 'btn plain', type: 'button', onclick: () => job?.control.abort() }, 'Stop'), says = h('p', { class: 'quiet', role: 'status' });
  const show = () => {
    const mine = job?.id === id; stop.hidden = !mine; go.disabled = !!job || !(draft.text.trim() || draft.file); area.readOnly = mine; clear.hidden = mine || !draft.file;
    go.textContent = mine ? job.says : have ? 'Replace the captions' : 'Make the captions';
    says.textContent = mine ? 'You can go on with something else.' : [draft.file && `Using ${draft.file.name}.`, draft.says].filter(Boolean).join(' '); says.hidden = !says.textContent;
  };
  async function start() {
    if (ctx.commitWord && !await ctx.commitWord()) return;
    if (job || heard) return; const source = draft.file, control = new AbortController(), here = job = { id, control, says: source ? 'Reading your file' : 'Listening to your video' }; let r;
    try {
      paint(); ctx.refreshWords?.();
      const options = { signal: control.signal, by: 'You', replace: true, more: more(), onProgress: f => { here.says = `Listening to your video, ${Math.round(100 * f)}%`; paint(); } };
      if (!source) {
        const text = draft.text.trim();
        // A clock in ordinary prose is not a subtitle cue.
        const timed = /^WEBVTT(?:\s|$)/.test(text) ||
          /^[ \t]*\d+:\d+[^\n]*(?:-->|->|→|\s+\d+:\d+)/m.test(text) ||
          /^\d+[ \t]*\r?\n[ \t]*(?:\d+:\d+|[^\n]*-->)/m.test(text);
        if (timed) {
          options.cues = true;
          try { options.words = readWords(text, ctx.editor.duration(), ctx.editor.size().fps); }
          catch { throw Error('Check the pasted subtitle times and put a blank line between captions.'); }
        } else options.transcript = text;
      }
      else {
        if (source.size > 8 * 1024 * 1024) throw Error('That file is too large. Words need less than 8 MB.');
        const inside = await source.text();
        if (/\.txt$/i.test(source.name)) options.transcript = inside;
        else {
          options.cues = /\.(srt|vtt)$/i.test(source.name);
          options.words = readWords(inside, ctx.editor.duration(), ctx.editor.size().fps);
        }
      }
      control.signal.throwIfAborted();
      const mute = make && options.transcript && ctx.editor.mainClips().every(c => ctx.editor.info(c.src)?.hasAudio === false || c.audio === false);
      if (mute) { r = await ctx.editor.edit(make(evenWords(options.transcript, ctx.editor.duration())), { label: 'Captions from your words' }); r.even = r.ok; }
      else r = await runSmart(ctx.editor, 'captions', options);
    } catch (e) { r = { ok: false, error: e instanceof SyntaxError ? 'Choose SRT' : e.message }; }
    finally { job = null; paint(); ctx.refreshWords?.(); }
    const stopped = control.signal.aborted && !r.ok;
    draft.says = stopped ? 'Stopped. Your words are still here.' : r.ok ? '' : plain(String(r.error || 'That did not work.'));
    toast(r.even ? 'Your captions are in. This video has no sound, so the words come one after the other. Drag a caption on the timeline to its moment.' : r.ok ? 'Your captions are in. Play the video and check that they fit. Undo takes them back.' : draft.says, !r.ok && !stopped); paint();
  }
  paint = show; show();
  const picked = ctx.pickedPictures().length, all = ctx.editor.mainClips().length;
  return { picker, typed: [h('p', { class: 'quiet' }, `SRT, VTT and timed JSON keep their times. Edit below to use typed words instead. Typed words and TXT follow the sound.${picked && all > 1 ? ' Typed words and TXT go on the piece you picked.' : ''}`), area, says, clear, go, stop,
    have ? h('p', { class: 'quiet' }, `This replaces the ${have} captions made from your words. The ones you added yourself stay.`) : null] };
}
