// Which files the speech part needs, and which of them this browser already keeps.
import { VERSION, FILES } from './list.js';

export const STORE = `speech-model-${VERSION}`;
/** The name a file is kept under. It holds the fingerprint, so an old one can never be taken for a new one. */
export const wanted = f => new Request(new URL(`${f.path}?${f.sha256.slice(0, 16)}`, import.meta.url));

export async function keptFiles() {
  let store = null; const kept = new Set();
  try { store = await caches.open(STORE); for (const f of FILES) if (await store.match(wanted(f))) kept.add(f.path); } catch { store = null; kept.clear(); }       // a private window may not keep anything
  return { list: FILES, store, kept };
}
