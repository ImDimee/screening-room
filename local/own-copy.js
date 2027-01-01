// Clips this browser keeps itself: the ones that came by a link, and short ones a person opened. A page may not open a
// person's files again after a reload without asking, so these would be lost in the middle of the work. They never leave this PC.
import { keepHandle, roomLeft } from './files.js';

const FOLDER = 'clips-from-links', MOST = 1024 * 1024 * 1024, SPARE = 2 * MOST, DAYS = 14;
/** One video opened alone is kept up to this size: a clip, not an evening of recording. */
export const ONE = 300 * 1024 * 1024;
export const mine = new WeakSet();                     // files that are such a copy already
const folder = async create => (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create });

/** An empty place for a clip with this name. */
export async function placeFor(name) {
  const own = await (await folder(true)).getDirectoryHandle(crypto.randomUUID(), { create: true });
  return own.getFileHandle(name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim() || 'clip.mp4', { create: true });
}
/** The same file, kept here. The file itself when it is too large, there is too little room, or this browser cannot do it. */
export async function ownCopy(file, most = MOST) {
  let writer = null;
  try {
    const room = await roomLeft();
    if (mine.has(file) || file.builtIn || file.size > most || (room != null && room < file.size + SPARE)) return file;
    const place = await placeFor(file.name); writer = await place.createWritable();
    await file.stream().pipeTo(writer); writer = null;
    const copy = await keepHandle(place, file.type || 'video/mp4');
    if (copy.size !== file.size) return file;
    mine.add(copy); return copy;
  } catch { await writer?.abort?.().catch(() => {}); return file; }
}
/** Copies older than two weeks go. Their projects stay and ask for the video by its name, like any other project. */
export async function tidyCopies(days = DAYS) {
  try {
    const top = await folder(false), old = [];
    for await (const [name, own] of top.entries()) {
      let newest = 0; if (own.kind === 'directory') for await (const f of own.values()) if (f.kind === 'file') newest = Math.max(newest, (await f.getFile()).lastModified);
      if (newest && Date.now() - newest > days * 864e5) old.push(name);
    }
    for (const name of old) await top.removeEntry(name, { recursive: true }).catch(() => {});
  } catch { /* nothing is kept here */ }
}
export async function dropCopies() { try { await (await navigator.storage.getDirectory()).removeEntry(FOLDER, { recursive: true }); } catch { /* nothing was kept */ } }
