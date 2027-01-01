// A clip that was cut in the Discord opens here by its link: <editor address>#clip=<link>. What stands behind # is never sent to
// the server of this page. Only the one store the clips lie in is read, nothing is ever sent there, and the link leaves the
// address bar at once. The clip is kept in this browser, so a reload still has it.
import { CLIP_STORE } from './clip-store.js';
import { keepHandle } from './files.js';
import { placeFor, mine } from './own-copy.js';

const MOST = 1024 * 1024 * 1024;                       // a cut is at most three minutes: anything above this is not one
const say = text => Object.assign(Error(text), { plain: true });

/** The link in this address, or null. Says plainly what is wrong with one that may not be opened. */
export function readLink(hash, store = CLIP_STORE) {
  if (!/^#clip=/.test(hash || '')) return null;
  let link; try { link = new URL(decodeURIComponent(hash.slice(6))); } catch { throw say('This link is not complete. Press the button in the Discord again.'); }
  if (!store || link.origin !== store || link.username || link.password) throw say('Only clips from our clips Discord open by a link. Download other videos and drop them on this page.');
  if (!/\.mp4$/i.test(link.pathname)) throw say('This link is not a video. Download the file and open it from there.');
  return link;
}
/** Take the link out of the address bar and out of the history of this tab. */
export const forgetLink = () => history.replaceState(history.state, '', location.pathname + location.search);

const nameOf = link => {
  const own = /filename="?([^";]+)"?/i.exec(link.searchParams.get('response-content-disposition') || '')?.[1] || `clip-${link.pathname.split('/').at(-1)}`;
  const name = own.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80) || 'clip.mp4';
  return /\.mp4$/i.test(name) ? name : `${name}.mp4`;
};

/** Load it. `onProgress(share or null, bytes)`. Gives back a File like one the person picked. */
export async function loadClip(link, { signal, onProgress = () => {} } = {}) {
  let r;
  try { r = await fetch(link, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error' }); }
  catch (e) { signal?.throwIfAborted(); throw say('The clip could not be loaded. Check your internet, then press the button in the Discord again.'); }
  if (r.status === 403 || r.status === 404) throw say('This link has run out. Press "Cut a clip" in the Discord again, and open the new one.');
  if (!r.ok || !r.body) throw say('The clip could not be loaded. Press the button in the Discord again in a moment.');
  const all = Number(r.headers.get('Content-Length')) || 0; if (all > MOST) { r.body.cancel(); throw say('This file is too large to open by a link. Download it and open it from there.'); }
  const name = nameOf(link), type = 'video/mp4', kept = await placeFor(name).catch(() => null), parts = [];
  let writer = null, got = 0;
  try { writer = await kept?.createWritable(); } catch { /* No place in this browser: it stays in memory until the page closes. */ }
  const reader = r.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      got += value.length; if (got > MOST) throw say('This file is too large to open by a link. Download it and open it from there.');
      if (writer) await writer.write(value); else parts.push(value);
      onProgress(all ? got / all : null, got);
    }
    if (all && got !== all) throw say('The clip did not arrive whole. Press the button in the Discord again.');
    await writer?.close();
  } catch (e) {
    reader.cancel().catch(() => {}); await writer?.abort().catch(() => {});
    signal?.throwIfAborted(); throw e.plain ? e : e.name === 'QuotaExceededError' ? say('This browser has no room left for the clip. Download it and open it from there.') : say('The clip did not arrive whole. Press the button in the Discord again.');
  }
  if (!writer) return new File(parts, name, { type });
  const file = await keepHandle(kept, type); mine.add(file); return file;
}
