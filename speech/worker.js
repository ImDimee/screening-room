// The part that listens, away from the page so the page never stands still. It gets the files once, checks each one, and keeps them.
// In:  { open: { threads } }  { hear: Float32Array (mono, 16,000 values a second, at most 30 seconds), nr }
// Out: { progress, text }  { opened: true }  { at, nr }  { words, nr }  { error }
import * as ort from './runtime/ort.wasm.bundle.min.mjs';
import { hearStretch, RATE } from './engine.js';
import { keptFiles, wanted, STORE } from './files.js';
import { HINT, hintPieces } from './names.js';

let engine = null;
const say = m => postMessage(m), MB = n => Math.max(1, Math.round(n / 1e6));
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const right = async (f, b) => b.byteLength === f.bytes && hex(await crypto.subtle.digest('SHA-256', b)) === f.sha256;

/** One file from the internet address this page came from, with its progress. */
async function get(f, tell) {
  let r; try { r = await fetch(new URL(f.path, import.meta.url), { cache: 'no-store', redirect: 'error' }); } catch { throw new Error('The speech part could not be loaded. Check your internet and press the button again.'); }
  if (!r.ok) throw new Error('The speech part could not be loaded. Try again later.');
  const all = new Uint8Array(f.bytes), from = r.body.getReader(); let at = 0;
  for (;;) {
    let x; try { x = await from.read(); } catch { throw new Error('The internet stopped while the speech part was loading. Press the button again.'); }
    if (x.done) break;
    if (at + x.value.length > f.bytes) { from.cancel().catch(() => {}); at = -1; break; }
    all.set(x.value, at); at += x.value.length; tell(x.value.length);
  }
  if (at !== f.bytes || !(await right(f, all.buffer))) throw new Error('A file of the speech part is not the right one, so it was not used. Reload the page and try again.');
  return all.buffer;
}

async function files() {
  const { list, store, kept } = await keptFiles(), out = {}, missing = list.filter(f => !kept.has(f.path)), need = missing.reduce((n, f) => n + f.bytes, 0);
  if (need && store) {
    const room = await navigator.storage?.estimate?.().catch(() => null);
    if (room?.quota && room.quota - room.usage < need * 1.1) throw new Error(`Your PC needs ${MB(need * 1.1)} MB of free space for the speech part. Make some room and press the button again.`);
  }
  let had = 0, last = -1; const tell = n => { had += n; const p = Math.min(1, had / need), now = Math.floor(p * 100); if (now !== last) { last = now; say({ progress: p, text: `Loading the speech part, ${MB(Math.min(had, need))} of ${MB(need)} MB. Only the first time.` }); } };
  for (const f of list) {
    let b = null;
    if (kept.has(f.path)) { b = await (await store.match(wanted(f))).arrayBuffer().catch(() => null); if (!b || !(await right(f, b))) { await store.delete(wanted(f)); b = null; } }   // changed on the disk: fetched again
    if (!b) { b = await get(f, need ? tell : () => {}); if (store) await store.put(wanted(f), new Response(b.slice(0), { headers: { 'Content-Length': String(f.bytes) } })).catch(() => {}); }           // not kept is no reason not to work
    out[f.name] = b;
  }
  if (store) for (const n of await caches.keys()) if (n.startsWith('speech-model-') && n !== STORE) await caches.delete(n);
  return out;
}

async function open({ threads }) {
  const f = await files(); say({ progress: 1, text: 'Starting' });
  ort.env.logLevel = 'error'; ort.env.wasm.proxy = false; ort.env.wasm.numThreads = threads; ort.env.wasm.wasmBinary = f.runtime;
  const start = b => ort.InferenceSession.create(new Uint8Array(b), { executionProviders: ['wasm'] });
  const about = JSON.parse(new TextDecoder().decode(f.words)); about.before = about.none - 1; about.hint = hintPieces(HINT, about.words);
  engine = { ort, listen: await start(f.listen), write: await start(f.write), about };
}

let line = Promise.resolve();                                       // one thing after the other
onmessage = ({ data }) => { line = line.then(async () => {
  try {
    if (data.open) { await open(data.open); say({ opened: true }); }
    else if (data.hear) say({ words: await hearStretch(engine, data.hear, null, turn => say({ at: Math.min(0.97, 0.3 + turn / (data.hear.length / RATE * 5 + 5)), nr: data.nr })), nr: data.nr });
  } catch (e) { say({ error: e?.message || 'That did not work.' }); }
}); };
