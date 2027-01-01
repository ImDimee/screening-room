// Speech to words, on this PC. Nothing is sent anywhere.
//   speechReady()                                                 -> { ready, sizeMB }   sizeMB: what still has to be loaded, once
//   speechToWords(pcm16k, { signal, onProgress })                 -> [{ word, start, end }]   mono, 16,000 values a second; seconds in that sound
//   speechForClip(ctx, clipIds, { signal, onProgress })           -> [{ word, start, end, clip }]   seconds on the timeline
// onProgress(fraction from 0 to 1, a line to show). Stop: abort the signal. What was heard is kept, also when it is stopped halfway.
import { RATE, pieces } from './engine.js';
import { keptFiles } from './files.js';
import { fullMarkOf } from '../local/files.js';
import { nextPiece } from './sound.js';
import { heardOf, keep, markOf, markOfSound, missing, wordsIn } from './kept.js';

const EDGE = 1, NEAR = 10, REST = 60000;                            // a second more on both sides, so no word is cut in two; pieces this near are heard in one go
let worker = null, opened = null, tell = null, wait = null, nr = 0, rest = 0, jobs = 0, line = Promise.resolve();
// Saving a video needs the memory. Whatever is listening right now goes on.
globalThis.addEventListener?.('saving-video', () => { if (!jobs && !wait) { clearTimeout(rest); close(); } });

export async function speechReady() {
  const { list, kept } = await keptFiles(), left = list.filter(f => !kept.has(f.path)).reduce((n, f) => n + f.bytes, 0);
  return { ready: !left, sizeMB: Math.ceil(left / 1e6) };
}

function close(error) { worker?.terminate(); worker = opened = null; const w = wait; wait = tell = null; w?.no(error || new Error('Stopped.')); }
function send(message, onTell, more = []) {
  return new Promise((ok, no) => { wait = { ok, no }; tell = onTell; worker.postMessage(message, more); }).finally(() => { wait = tell = null; });
}
function open(onTell) {
  if (opened) return opened;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { if (data.error) close(new Error(data.error)); else if (data.opened || data.words) wait?.ok(data.words); else tell?.(data); };
  worker.onerror = e => { e.preventDefault?.(); close(new Error('The speech part could not start in this browser. Use the newest Chrome or Edge.')); };
  const threads = globalThis.crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1;
  return (opened = send({ open: { threads } }, onTell));
}

/** One job after the other. `job` gets `hear(pcm, onPart)`; a stop ends the listening at once. */
function take(job, { signal, onProgress } = {}) {
  jobs++;
  const mine = line.then(async () => {
    signal?.throwIfAborted(); clearTimeout(rest);
    const show = (f, text) => { try { onProgress?.(Math.max(0, Math.min(1, f)), text); } catch { /* the listener's own trouble */ } };
    const stop = () => close(signal.reason); signal?.addEventListener('abort', stop, { once: true });
    let from = 0;                                                   // loading the files takes the first half, but only when there is something to load
    const hear = async (pcm, onPart) => {
      signal?.throwIfAborted(); // Stop may have run while decoding, before there was a worker to close.
      if (!opened) { let load = false; await open(m => { if (m.text === 'Starting') show(load ? 0.5 : 0, 'Starting'); else { load = true; from = 0.5; show(m.progress * 0.5, m.text); } }); }
      signal?.throwIfAborted();
      if (!loud(pcm)) return [];
      const copy = pcm.slice(); return (await send({ hear: copy, nr: ++nr }, m => onPart?.(m.at), [copy.buffer])).map(w => ({ word: w.text, start: w.start, end: w.end, sure: w.sure }));
    };
    try { const r = await job(hear, f => show(from + (1 - from) * f, `Listening, ${Math.floor(100 * f)}%`)); show(1, 'Done'); return r; }
    catch (e) { if (signal?.aborted) throw signal.reason; throw e; }
    finally { signal?.removeEventListener('abort', stop); rest = setTimeout(() => { if (!wait) close(); }, REST); }
  });
  // Count completion before a caller awaiting this job can start a save.
  const finished = () => { jobs--; };
  line = mine.then(finished, finished);
  return mine;
}
const loud = pcm => { for (let i = 0; i < pcm.length; i++) if (pcm[i] > 0.004 || pcm[i] < -0.004) return true; return false; };

export function speechToWords(pcm16k, options = {}) {
  return take(async (hear, show) => {
    if (!(pcm16k instanceof Float32Array) || !pcm16k.length) throw new Error('There is no sound to listen to.');
    const mark = await markOfSound(pcm16k), long = pcm16k.length / RATE, had = await heardOf(mark); if (!missing(had, 0, long).length) return wordsIn(had, 0, long).map(w => ({ ...w }));
    const words = [];
    for (const [a, b] of pieces(pcm16k)) for (const w of await hear(pcm16k.subarray(a, b), f => show((a + (b - a) * f) / pcm16k.length))) words.push({ word: w.word, start: w.start + a / RATE, end: w.end + a / RATE, sure: w.sure });
    await keep(mark, { from: 0, to: long, words }); return words.map(w => ({ ...w }));
  }, options);
}

// A large recording is only sampled. A new import must decode its requested
// pieces, but can reuse recent recognition of the exact same audio in this tab.
const recent = new Map(), temporaryIds = new WeakMap();
function temporaryId(file) {
  if (!temporaryIds.has(file)) temporaryIds.set(file, crypto.randomUUID());
  return temporaryIds.get(file);
}
async function hearPiece(pcm, hear, progress) {
  const key = await markOfSound(pcm);
  if (recent.has(key)) return recent.get(key);
  const words = await hear(pcm, progress);
  recent.set(key, words);
  if (recent.size > 100) recent.delete(recent.keys().next().value);
  return words;
}

export function speechForClip(ctx, clipIds, options = {}) {
  return take(async (hear, show) => {
    const { signal } = options, editor = ctx.editor ?? ctx, ids = new Set([clipIds ?? []].flat()), all = (editor.comp?.tracks || []).flatMap(t => t.clips.map(c => ({ ...c, off: !!(t.muted || c.muted || c.audio === false) })));
    const clips = (ids.size ? all.filter(c => ids.has(c.id)) : editor.mainClips()).filter(c => c.src && !c.off && (!c.type || ['video', 'audio'].includes(c.type)));
    if (!clips.length) throw new Error('Pick a clip with sound first.');
    const files = new Map();
    for (const c of clips) {
      const file = editor.file(c.src), info = editor.info?.(c.src), speed = typeof c.speed === 'number' ? c.speed : 1;
      if (!file) throw new Error('The video file is not open. Open it again and press the button again.');
      if (info?.hasAudio === false || !(speed > 0)) continue;
      const a = Math.max(0, c.in || 0), b = Math.min(a + c.dur * speed, info?.duration || Infinity); if (!(b > a)) continue;
      const f = files.get(c.src) || { file, end: info?.duration || Infinity, uses: [] }; f.uses.push({ id: c.id, at: c.start, a, b, speed }); files.set(c.src, f);
    }
    if (!files.size) throw new Error('This clip has no sound.');
    const jobs = [];
    for (const [src, f] of files) {
      const full = await fullMarkOf(f.file);
      f.sampled = !full;
      // Scoped marks for large files include the local media ID, never a filename.
      // Restored projects use local/ID.ext instead of ID/name.
      const id = /^(?:local\/)?([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})[/.]/i.exec(src)?.[1];
      f.mark = full ? 'file ' + full : (id || temporaryId(f.file)) + ' ' + await markOf(f.file);
      f.had = await heardOf(f.mark);
      const wide = []; for (const u of f.uses.slice().sort((x, y) => x.a - y.a)) { const l = wide.at(-1); if (l && u.a - l[1] < NEAR) l[1] = Math.max(l[1], u.b); else wide.push([u.a, u.b]); }
      for (const [a, b] of wide) if (f.uses.some(u => u.a < b && u.b > a && missing(f.had, u.a, u.b).length)) for (const [x, y] of missing(f.had, a, b)) jobs.push({ f, a: x, b: y });
    }
    const total = jobs.reduce((n, j) => n + j.b - j.a, 0); let done = 0;
    for (const { f, a, b } of jobs) {
      const end = Math.min(f.end, b + EDGE); let at = Math.max(0, a - EDGE), from = a;
      while (from < b) {
        signal?.throwIfAborted();
        const pcm = await nextPiece(f.file, at, end), next = at + pcm.length / RATE, to = end - next < 0.02 ? b : Math.min(b, next), here = at, base = done + from - a;
        const report = p => show((base + (to - from) * p) / total);
        const result = f.sampled ? await hearPiece(pcm, hear, report) : await hear(pcm, report);
        signal?.throwIfAborted();
        const words = result.map(w => ({ word: w.word, start: w.start + here, end: w.end + here, sure: w.sure }));
        if (to > from) await keep(f.mark, { from, to, words: words.filter(w => { const m = (w.start + w.end) / 2; return m >= from && m <= to; }) });
        from = Math.max(from, to); at = next; if (!(pcm.length > 0)) break;
      }
      done += b - a; show(done / total);
    }
    const out = [];
    for (const f of files.values()) { const parts = await heardOf(f.mark); for (const u of f.uses) for (const w of wordsIn(parts, u.a, u.b)) out.push({ word: w.word, start: u.at + (Math.max(u.a, w.start) - u.a) / u.speed, end: u.at + (Math.min(u.b, w.end) - u.a) / u.speed, clip: u.id, sure: w.sure }); }
    out.sort((x, y) => x.start - y.start || x.end - y.end);
    return out.filter((w, i) => !out.slice(Math.max(0, i - 3), i).some(v => v.word === w.word && v.clip !== w.clip && Math.abs(v.start - w.start) < 0.02));     // the same sound twice, as with a camera copy: once
  }, options);
}
