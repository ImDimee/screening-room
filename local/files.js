// Where the person's files lie. A video is never copied: the browser keeps a pointer to it (a file handle), its name, size and
// date. Without a pointer the file is asked for again by name. Only small pictures and sounds are kept themselves.

const SMALL = 20 * 1024 * 1024;
const handles = new WeakMap();                         // File -> its pointer, while this page is open

export const canPoint = () => typeof globalThis.showOpenFilePicker === 'function';
const ENDINGS = {
  video: { 'video/*': ['.mp4', '.mov', '.m4v', '.webm', '.mkv'] },
  image: { 'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif'] },
  audio: { 'audio/*': ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'] },
};

async function fromHandle(handle) {
  const file = await handle.getFile();
  handles.set(file, handle);
  return file;
}

export function pickWithInput(kinds, many) {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = many;
    input.accept = kinds.map(k => k + '/*').join(',');
    input.onchange = () => resolve([...input.files]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/** The browser's own window for choosing files. Gives back a list of files, empty when nothing was chosen. */
export async function pickFiles(kinds = ['video'], many = false) {
  if (canPoint()) {
    try {
      const accept = Object.assign({}, ...kinds.map(k => ENDINGS[k]));
      const got = await globalThis.showOpenFilePicker({ multiple: many, types: [{ description: 'Files for the video', accept }] });
      return await Promise.all(got.map(fromHandle));
    } catch (e) {
      if (e?.name === 'AbortError') return [];
    }
  }
  return pickWithInput(kinds, many);
}

/** Files let go over the page. It must be asked at once, inside the event; the answer comes later. */
export function droppedFiles(event) {
  const items = [...event.dataTransfer?.items || []].filter(i => i.kind === 'file');
  if (!items.length) return Promise.resolve([...event.dataTransfer?.files || []]);
  return Promise.all(items.map(item => {
    const plain = item.getAsFile();
    let asked = null;
    try { asked = item.getAsFileSystemHandle?.(); } catch {}
    return Promise.resolve(asked).then(x => (x?.kind === 'file' ? fromHandle(x) : x ? null : plain)).catch(() => plain);
  })).then(list => list.filter(Boolean));
}

/** What the browser remembers about a file. Never the video itself. */
export function toKeep({ file, probe, kind }) {
  const record = { probe, name: file.name, size: file.size, date: file.lastModified, kind };
  const handle = handles.get(file);
  if (handle) record.handle = handle;
  if (kind !== 'video' && file.size <= (handle ? 1e6 : SMALL)) record.small = file;
  if (file.builtIn) record.builtIn = true;
  return record;
}
/** The same without its pointer, for a browser that cannot keep one. */
export const withoutPointer = ({ handle, ...rest }) => rest;
/** How many bytes a record really takes. */
export const keptBytes = record => (record.small ? record.small.size : 0);

/** Taken without a question only when name, size and date all fit: another recording must never slip into a video. */
const same = (file, r) => file.size === r.size && file.name === r.name && Math.abs(file.lastModified - r.date) < 2500;
const about = f => `"${f.name}" from ${new Date(f.lastModified ?? f.date).toLocaleString()}`;

/** The file behind a record, when it can be read without asking. `builtIn()` gives the page's own example. */
export async function fileOf(record, builtIn) {
  if (record.small) return record.small;
  if (record.builtIn) return builtIn();
  if (!record.handle) return null;
  try {
    if (await record.handle.queryPermission({ mode: 'read' }) !== 'granted') return null;
    const file = await fromHandle(record.handle);
    return same(file, record) ? file : null;
  } catch { return null; }
}

/** One press on "Open my files again". `lost`: [[src, record], …]. Gives back { found: Map(src -> file), say }. */
export async function askAgain(lost) {
  const found = new Map(), left = [], asked = new Set();
  let changed = '', denied = false;
  for (const [src, record] of lost) {
    let file = null;
    if (record.handle) {
      try {
        if (await record.handle.requestPermission({ mode: 'read' }) === 'granted') {
          file = await fromHandle(record.handle);
          if (!same(file, record)) { changed = record.name; file = null; }
        }
        else denied = true;
      } catch (e) { if (e.name === 'NotAllowedError') denied = true; }
    }
    if (file) found.set(src, file); else left.push([src, record]);
  }
  if (!denied && left.length && !(left.every(([, r]) => r.handle) && found.size)) {
    const kinds = [...new Set(left.map(([, r]) => r.kind || 'video'))];
    let files = [];
    try { files = await pickFiles(kinds, true); } catch {}
    for (const [src, record] of left) {
      let hit = files.find(f => same(f, record));
      if (!hit) {                                              // renamed, moved or copied: the person says so for this one file, or it stays missing
        const maybe = files.filter(f => f.size === record.size && !asked.has(f) && !left.some(([, r]) => same(f, r)));
        const one = maybe.find(f => f.name === record.name) || (maybe.length === 1 ? maybe[0] : null);
        if (one && confirm(`Is this the same recording?\n\nThis project was made with ${about(record)}.\nYou chose ${about(one)}.\nBoth are equally large.`)) { hit = one; asked.add(one); }
      }
      if (hit) found.set(src, hit);
      else if (files.length) changed ||= record.name;
    }
  }
  return { found, denied, say: denied ? 'File access was denied. Press “Open my files again” to ask again.' : changed ? `That is not the same file as "${changed}". Choose the one this project was made with.` : null };
}
export const pointerOf = file => handles.get(file) || null;

/**
 * Asks for the folder the finished video should go to. Gives back { name, open }, null when it was cancelled, undefined when this
 * browser has no such window. Never the browser's window for saving a file: it empties the file somebody picks there at once, and that
 * can be their own recording. Here a new file gets a name that is still free, and a file that is already there is never opened for writing.
 */
export async function placeForVideo(name) {
  if (typeof globalThis.showDirectoryPicker !== 'function') return undefined;
  let folder;
  try { folder = await globalThis.showDirectoryPicker({ id: 'finished-videos', mode: 'readwrite', startIn: 'videos' }); }
  catch (e) { if (e?.name === 'AbortError') return null; throw new Error('Your browser did not open that folder. Choose another one.'); }
  const locks = globalThis.navigator?.locks;
  const place = { name: await freeName(folder, name),
    write: (fn, signal) => locks ? locks.request('editor-output:' + name.normalize().toLowerCase(), signal ? { signal } : {}, fn) : fn(),
    async open() {
    // Edits may still have been saving while the picker was open.
    const unique = locks ? name : name.replace(/(\.[^.]+)$/, ' ' + crypto.randomUUID() + '$1');
    place.name = await freeName(folder, unique);
    return folder.getFileHandle(place.name, { create: true });
  } };
  return place;
}
async function freeName(folder, name) {
  const dot = name.lastIndexOf('.'), stem = name.slice(0, dot), end = name.slice(dot);
  for (let n = 1; n < 1000; n++) {
    const next = n === 1 ? name : `${stem} ${n}${end}`;
    try { await folder.getFileHandle(next); }
    catch (e) { if (e?.name === 'NotFoundError') return next; if (e?.name !== 'TypeMismatchError') throw new Error('That folder cannot be read. Choose another one.'); }
  }
  throw new Error('That folder already holds too many videos with this name. Choose another one.');
}

/** The last look before the first byte is written. `records` are the files of all projects. */
export async function refuseOriginal(handle, records) {
  const no = () => { throw new Error('That is one of your original videos. Nothing was written, so your recording stays safe. Choose another folder.'); };
  for (const r of records) if (r?.handle && await handle.isSameEntry(r.handle)) no();
  if ((await handle.getFile()).size) no();                          // a new file is empty; anything else is somebody's
}

/** About how much this browser may still use. Only a rough limit: a browser does not say how full the disk is. */
export async function roomLeft() {
  try { const e = await navigator.storage.estimate(); return e.quota ? Math.max(0, e.quota - e.usage) : null; } catch { return null; }
}
export const FULL = 'There is too little space. Free some space or choose another disk and press Save video again. An empty file may remain.';
export const isFull = e => e?.name === 'QuotaExceededError' || /quota|no space|disk.*full/i.test(e?.message || '');

// File handles have no atomic create-if-absent. Never remove an entry whose ownership is uncertain.
export async function saveVideo(place, records, signal, render, finishing) {
  const write = () => writeVideo(place, records, signal, render, finishing);
  return place.write ? place.write(write, signal) : write();
}

// Active backups, restores and renders share this lock. Clear must have it alone.
export function projectWork(fn, clear = false) {
  const locks = globalThis.navigator?.locks;
  if (!locks) return fn();
  return locks.request('editor-projects', clear ? { ifAvailable: true } : { mode: 'shared' }, lock => {
    if (!lock) throw new Error('Wait for saving or loading to finish before clearing projects.');
    return fn();
  });
}

async function writeVideo(place, records, signal, render, finishing) {
  let out, expected = 0, committed = false;
  try {
    signal.throwIfAborted();
    const target = await place.open();
    await refuseOriginal(target, records);
    out = await target.createWritable({ mode: 'exclusive' });
    await refuseOriginal(target, []);
    signal.throwIfAborted();
    await render({
      async truncate(size) { await out.truncate(size); expected = size; },
      async write(chunk) {
        await out.write(chunk);
        expected = Math.max(expected, chunk.position + chunk.data.byteLength);
      }
    });
    if (!Number.isSafeInteger(expected) || expected <= 0) throw new Error('No complete video was written.');
    await refuseOriginal(target, []);
    signal.throwIfAborted();
    finishing();
    await out.close();
    committed = true;
    const file = await target.getFile();
    if (file.size !== expected) throw new Error('The saved video has the wrong size. Do not use it. Choose another folder and save again.');
    // Check readability at both ends after closing the file.
    const n = Math.min(4096, expected);
    for (const offset of new Set([0, expected - n])) {
      if ((await file.slice(offset, offset + n).arrayBuffer()).byteLength !== n)
        throw new Error('The saved file could not be read back.');
    }
    return file;
  } catch (e) {
    if (!committed) try { await out?.abort(); } catch {}
    if (isFull(e)) throw e;
    if (committed) throw new Error('Could not verify the saved video. Check the folder before trying again. ' + e.message);
    if (['NotAllowedError', 'SecurityError'].includes(e.name)) throw new Error('Folder access was lost. Choose the folder again and allow saving.');
    if (e.name === 'NotFoundError') throw new Error('The folder or file disappeared. Choose an available folder and save again.');
    if (e.name === 'NoModificationAllowedError') throw new Error('Another program is using this file. Choose another folder or try again.');
    throw e;
  }
}
