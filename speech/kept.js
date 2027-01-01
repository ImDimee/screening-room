// What was heard once is kept on this PC, so no part of a file is listened to twice. No file names are kept, only a fingerprint of the file.
import { VERSION } from './list.js';

// c: includes the independent reading without the vocabulary hint.
const MOST = 200, hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const digest = async b => hex(await crypto.subtle.digest('SHA-256', b));

const marks = new WeakMap();
/** A fingerprint of a file from its size and three places in it. Fast, also for a very large file. */
export function markOf(file) {
  if (!marks.has(file)) {
    const part = 262144, at = [0, Math.max(0, Math.floor(file.size / 2) - part / 2), Math.max(0, file.size - part)], p = new Blob([`${file.size} `, ...at.map(a => file.slice(a, a + part))]).arrayBuffer().then(digest);
    p.catch(() => marks.delete(file)); marks.set(file, p);
  }
  return marks.get(file);
}
export const markOfSound = pcm => digest(pcm.buffer.byteLength === pcm.byteLength ? pcm.buffer : pcm.slice().buffer);

let base = null;
const db = () => (base ||= new Promise((ok, no) => {
  const r = indexedDB.open('speech-words', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('heard'); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); base = null; }; ok(r.result); };
}).catch(e => { base = null; throw e; }));
const ask = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('heard', mode), r = fn(t.objectStore('heard')); t.oncomplete = () => ok(r?.result); t.onabort = t.onerror = () => no(t.error); }); };

const here = new Map();                                             // also when the browser keeps nothing
const good = v => Array.isArray(v?.parts) && v.parts.every(p => Number.isFinite(p.from) && p.to > p.from && Array.isArray(p.words));
/** The parts of a file that were heard before: [{ from, to, words }], in order. */
export async function heardOf(mark) {
  const key = `${VERSION}c ${mark}`; if (here.has(key)) return here.get(key);
  let v = null; try { v = await ask('readonly', s => s.get(key)); } catch { /* nothing kept */ }
  if (here.has(key)) return here.get(key);
  const parts = good(v) ? v.parts : []; here.set(key, parts); return parts;
}
export async function keep(mark, part) {
  await heardOf(mark);
  const key = `${VERSION}c ${mark}`, parts = [...here.get(key), part].sort((a, b) => a.from - b.from); here.set(key, parts);
  try {
    await ask('readwrite', s => s.put({ parts, when: Date.now() }, key));
    const n = await ask('readonly', s => s.count()); if (n <= MOST) return;
    const [keys, all] = [await ask('readonly', s => s.getAllKeys()), await ask('readonly', s => s.getAll())];
    const old = keys.map((k, i) => [all[i]?.when || 0, k]).sort((a, b) => a[0] - b[0]).slice(0, n - MOST);
    await ask('readwrite', s => { for (const [, k] of old) s.delete(k); });
  } catch { /* it still works, it is only heard again next time */ }
}

/** The stretches inside [from, to] that nobody has listened to yet. */
export function missing(parts, from, to) {
  const out = []; let at = from;
  for (const p of parts) { if (p.to <= at) continue; if (p.from >= to) break; if (p.from > at + 0.05) out.push([at, p.from]); at = Math.max(at, p.to); }
  if (to > at + 0.05) out.push([at, to]);
  return out;
}
/** The words whose middle lies inside [from, to], each once. */
export function wordsIn(parts, from, to) {
  const out = []; let done = from;
  for (const p of parts) { const a = Math.max(done, p.from), b = Math.min(to, p.to); if (b <= a) continue; for (const w of p.words) { const m = (w.start + w.end) / 2; if (m >= a && (m < b || b === to && m <= b)) out.push(w); } done = b; }
  return out;
}
