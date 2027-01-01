import { count } from '../counts.js';
// Browser edition. Only files handed to the page are accepted. Project records
// refer to immutable media by local IDs, so editing never rewrites a large video.
import { dropCopies, ownCopy, ONE, mine } from './own-copy.js';
import { collectSrcs, kindOfSrc, normalizeTimeline } from '../core/comp.js';
import { applyOp, newProject } from '../core/ops.js';
import { checkProject, checkLoad, MAX_BYTES } from '../core/safe-project.js';
import { toast, holdPage } from '../view/ui.js';
import { renderLocal, expectedSize } from './render.js';
import { readInfo } from './video-file.js';
import { pickFiles, markOf, isMark, toKeep, withoutPointer, keptBytes, fileOf, askAgain, roomLeft, isFull, FULL, saveVideo, projectWork } from './files.js';

export const local = true;
export const hasKey = () => true;
const uid = () => crypto.randomUUID();
const fail = (status, message) => Object.assign(new Error(message), { status });
const stale = () => fail(409, 'This project changed. Check the latest version before editing again.');
const files = new Map(), jobs = new Map();
// Projects this browser has not stored: the newest record, the stored revision it started from (`base`), the files that
// wait with it, and whether another tab stored something newer meanwhile (`clash`). They stay here until a save is confirmed.
const held = new Map();
let opening, warned = false, writing = 0, dataBusy = 0, clearing = false;
holdPage(() => writing > 0 || [...jobs.values()].some(j => j.state === 'running') || held.size > 0 || dataBusy > 0);

function warn() {
  if (warned) return;
  warned = true;
  toast('Your browser could not open its saved projects.', true);
}

function database() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('screening-room-2', 1);     // a new name: the first version kept whole videos in its own
    request.onupgradeneeded = () => {
      for (const store of ['projects', 'files']) request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      resolve(db);
    };
    request.onerror = request.onblocked = () => reject(new Error('Storage unavailable.'));
  }).catch(() => { warn(); opening = null; return null; });
  return opening;
}

/** Reads or fails aloud. */
async function mustRead(store, key) {
  const db = await database();
  if (!db) throw new Error('Storage unavailable.');
  return new Promise((resolve, reject) => {
    const records = db.transaction(store).objectStore(store);
    const q = key === undefined ? records.getAll() : records.get(key);
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}
async function read(store, key) {
  try { return await mustRead(store, key); } catch {
    if (store === 'projects') {
      const error = fail(503, 'Could not read your saved projects. Trying again.');
      toast(error.message, true);
      throw error;
    }
    warn();
  }
}

async function find(id) {
  return held.get(id)?.record || await read('projects', id);
}

// Compare and commit in one transaction, including across tabs. A failure leaves the stored version as it was.
async function store(record, base, additions) {
  const db = await database();
  if (!db) throw new Error('Storage unavailable.');
  await new Promise((resolve, reject) => {
    let tx;
    try { tx = db.transaction(['projects', 'files'], 'readwrite'); } catch (e) { opening = null; throw e; }
    const projects = tx.objectStore('projects'), q = projects.get(record.id);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    q.onsuccess = () => {
      if (q.result?.revision !== base) { reject(stale()); tx.abort(); return; }
      try {
        for (const entry of additions) {                       // a pointer, a name, a size and a date; never a video itself
          const kept = toKeep(entry);
          try { tx.objectStore('files').add(kept, entry.src); } catch (e) { if (e.name !== 'DataCloneError') throw e; tx.objectStore('files').add(withoutPointer(kept), entry.src); }
        }
        projects.put(record, record.id);
      } catch { tx.abort(); }
    };
  });
}

/** A file that already failed is not copied again at every edit while the browser itself says it has no room for it. */
async function noRoom(additions) {
  const need = additions.reduce((n, a) => n + keptBytes(toKeep(a)), 0), room = need ? await roomLeft() : null;
  return room != null && need > room;
}

// Every change of a project that is not stored yet tries again, from the last stored version on and with all its files.
async function save(record, previous, additions = [], sure = false) {
  const mine = held.get(record.id), base = mine ? mine.base : previous, all = [...mine?.additions || [], ...additions];
  let clash = false;
  record.changed = Date.now();
  record.revision = uid();
  try {
    if (mine && !sure && await noRoom(all)) throw new Error('No room.');
    await store(record, base, all);
    held.delete(record.id);
    return;
  } catch (e) {
    clash = e?.status === 409;                 // another tab stored a newer version: that one is never written over
    if (clash && !mine) throw e;
  }
  held.set(record.id, { record: structuredClone(record), base, additions: all, clash });
}

/** What is known about the files that wait with projects not stored yet, and about a file this page has open. */
const waiting = () => new Map([...held.values()].flatMap(v => v.additions.map(a => [a.src, toKeep(a)])));
const openNow = src => { const f = files.get(src); return f && toKeep({ file: f.file, probe: f.probe, kind: kindOfSrc(src) }); };

function unsaved(id) {
  const x = held.get(id);
  return x ? { say: x.clash ? 'Not saved. Another tab changed this project too. Keep this tab open. In Settings, open Your data and press Save a file. Check the project count. Save video saves only the video.' :
    'Not saved. Keep this tab open. In Settings, open Your data and press Save a file. Check the project count. Save video saves only the video.', again: !x.clash } : null;
}

export const pickLocalFile = async (kinds = ['video']) => (await pickFiles(kinds))[0] || null;

let example;
function exampleVideo() {
  if (example) return example;
  const encoded = globalThis.document?.getElementById('example-video')?.textContent.trim();
  if (!encoded) return null;
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  example = Object.assign(new File([bytes], 'Example.mp4', { type: 'video/mp4' }), { builtIn: true });
  return example;
}

function loaded(element, event, url) {
  return new Promise((resolve, reject) => {
    const finish = ok => {
      clearTimeout(timer);
      element['on' + event] = element.onerror = null;
      if (ok) resolve();
      else reject(fail(415, 'This browser cannot open that file. Try an MP4 video, a PNG picture or a WAV sound.'));
    };
    const timer = setTimeout(() => finish(false), 15000);
    element['on' + event] = () => finish(true);
    element.onerror = () => finish(false);
    element.src = url;
  });
}



async function inspect(file, first = false) {
  if (!(file instanceof File) || !file.size) throw fail(415, 'Choose a file from this computer.');
  const kind = kindOfSrc(file.name);
  if (first && kind !== 'video') throw fail(415, 'Choose a video to start.');
  if (!['video', 'audio', 'image'].includes(kind)) throw fail(415, 'Choose a video, picture or sound.');
  const src = uid() + '/' + file.name.replace(/[\\/\x00-\x1f]/g, '_');
  await markOf(file);                                          // kept with its name, size and date (toKeep)
  const url = URL.createObjectURL(file);
  const probe = { hasVideo: kind === 'video', hasAudio: kind === 'audio', size: file.size };
  try {
    if (kind === 'image') {
      const image = new Image();
      await loaded(image, 'load', url);
      Object.assign(probe, { width: image.naturalWidth, height: image.naturalHeight });
    } else {
      Object.assign(probe, await readInfo(file));
      if (!Number.isFinite(probe.duration) || probe.duration <= 0) throw fail(415, 'The browser could not read the length of this file.');
      if (kind === 'video' && (!probe.hasVideo || !probe.width)) throw fail(415, 'This browser cannot play the picture in this video.');
      if (kind === 'audio' && !probe.hasAudio) throw fail(415, 'This browser could not read the sound.');
    }
    return { src, file, kind, probe };
  } finally { URL.revokeObjectURL(url); }
}

function remember({ src, file, probe }) {
  if (!files.has(src)) files.set(src, { file, probe, exists: true, url: URL.createObjectURL(file),
    name: file.name, size: file.size, mtimeMs: file.lastModified });
  return files.get(src);
}

// Check for cached files moved on disk when the project is opened or relinked.
async function checkFiles(raw) {
  await Promise.all(collectSrcs(raw).map(async src => {
    const entry = files.get(src);
    if (!entry) return;
    try { await entry.file.slice(0, 1).arrayBuffer(); }
    catch {
      if (files.get(src) !== entry) return;
      files.delete(src);
      URL.revokeObjectURL(entry.url);
    }
  }));
}

async function mediaOf(raw) {
  const media = Object.create(null);
  await Promise.all(collectSrcs(raw).map(async src => {
    if (files.has(src)) { media[src] = files.get(src); return; }
    const record = await read('files', src), file = record && await fileOf(record, exampleVideo);
    media[src] = file ? remember({ src, file, probe: record.probe }) : { exists: false, lost: !!record, name: record?.name || src.split('/').pop(), probe: record?.probe };
  }));
  return media;
}

/** "Open my files again": asks for the files of a project that this visit may not read yet. Must be called by a press. */
async function reopen(id) {
  const record = await find(id), lost = [], project = [];
  await checkFiles(record.raw);
  for (const src of collectSrcs(record.raw)) {
    const kept = await read('files', src) || openNow(src);
    if (kept) project.push(kept);
    if (!files.has(src) && kept && !await fileOf(kept, exampleVideo)) lost.push([src, kept]);
  }
  const { found, say, denied } = await askAgain(lost, project, readInfo);
  for (const [src, file] of found) remember({ src, file, probe: lost.find(l => l[0] === src)[1].probe });
  return { ...await payload(record), say, denied, left: lost.length - found.size };
}

function validate(raw, media) {
  checkProject(raw);
  if (new Blob([JSON.stringify(raw)]).size > MAX_BYTES) throw fail(422, 'This project is too large.');
  const { comp, problems } = normalizeTimeline(raw, { mediaInfo: src => ({ ...media[src]?.probe, exists: !!media[src]?.exists }) });
  const bad = problems.find(p => p.level === 'error' && !/file not found/.test(p.msg));
  if (bad) throw fail(422, bad.msg);
  checkLoad(comp);
  return comp;
}

async function payload(record) {
  const { id, raw, sig, undo, redo } = record;
  checkProject(raw);
  return { id, raw: structuredClone(raw), sig, media: await mediaOf(raw), undo: undo.at(-1)?.label || null, redo: redo.at(-1)?.label || null, by: undo.at(-1)?.by || null, unsaved: unsaved(id) };
}

// Persist the original reference and identity first. Expose the new handle only
// after the writer has closed, the contents match and the file row still exists.
// A closed tab therefore leaves either a complete copy or the original relink path.
function recoverLater(entry) {
  const {file,src}=entry;
  if(file.builtIn || file.size>ONE || mine.has(file))return;
  dataBusy++;
  const work=async()=>{
    const row=await read('files',src);
    if(!row || !row.mark || row.recovery || clearing)return;
    const copy=await ownCopy(file,ONE);
    if(copy===file || copy.size!==file.size || await markOf(copy)!==row.mark)return;
    const saved=toKeep({...entry,file:copy});
    if(!saved.handle || clearing)return;
    const db=await database();if(!db)return;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('files','readwrite'), store=tx.objectStore('files'),q=store.get(src);
      tx.onabort=()=>reject(tx.error);tx.oncomplete=resolve;
      q.onsuccess=()=>{
        const old=q.result;
        if(!old || old.recovery || old.mark!==row.mark || old.date!==row.date || old.size!==row.size)return;
        try{store.put({...old,recovery:{handle:saved.handle,name:saved.name,date:saved.date,size:saved.size}},src)}
        catch{tx.abort()}
      };
    });
  };
  setTimeout(()=>projectWork(work).catch(()=>{}).finally(()=>{dataBusy--}),450);
}
async function create(file, onId, join, recover=false) {
  const entry = await inspect(file, true);
  const title = file.name.replace(/\.[^.]+$/, '').slice(0, 100).trim() || 'Video';
  const raw = newProject({ title, src: entry.src, info: entry.probe });
  validate(raw, { [entry.src]: { exists: true, probe: entry.probe } });
  const id = uid();
  onId?.(id); // A batch can recover this project even if the page closes during the write.
  const record = { id, raw, sig: uid(), undo: [], redo: [], deleted: false };
  // A join is one write. Keep the first clip as the Undo step only if all files open.
  if (join) await change(record, 'edit', { ...join, sig: record.sig }, entry);
  else {
    await save(record, undefined, [entry]);
    remember(entry);
  }
  if (recover && !held.has(id)) recoverLater(entry);
  count('load');
  return { id };
}

async function change(record, action, body, first = null) {
  if (body?.sig !== record.sig) throw stale();
  const before = { raw: record.raw, sig: record.sig }, additions = first ? [first] : [];
  let summary, select = null;
  if (action === 'edit') {
    const ops = Array.isArray(body.op) ? body.op : [body.op];
    if (!ops.length || ops.length > 500) throw fail(422, ops.length ? 'That is too much for one step (up to 500 changes).' : 'Choose an edit first.');
    const media = first ? { [first.src]: { exists: true, probe: first.probe } } : await mediaOf(record.raw);
    const mediaInfo = src => media[src] && { ...media[src].probe, exists: media[src].exists };
    let result;
    for (const value of ops) {
      const op = { ...value };
      delete op.info;
      if (op.id === undefined && result?.ids?.length) op.id = result.ids[0];
      if (op.type === 'addMedia') {
        const entry = await inspect(op.src);
        additions.push(entry);
        op.kind = entry.kind;
        op.src = entry.src;
        op.info = entry.probe;
        media[entry.src] = { exists: true, probe: entry.probe };
      }
      result = applyOp(result?.raw || record.raw, op, { mediaInfo });
      checkProject(result.raw);
      summary ??= result.summary;
    }
    validate(result.raw, media);
    record.raw = result.raw;
    record.sig = uid();
    select = result.select;
    if (typeof body.label === 'string' && body.label.trim()) summary = body.label.trim().slice(0, 80);
    record.undo.push({ ...before, label: summary, by: typeof body.by === 'string' ? body.by.slice(0, 40) : null });
    record.redo = [];
    let bytes = 0;
    for (let i = record.undo.length - 1; i >= 0; i--) {
      bytes += JSON.stringify(record.undo[i]).length;
      if (record.undo.length - i > 100 || bytes > 20 * 1024 * 1024) { record.undo.splice(0, i + 1); break; }
    }
  } else {
    const step = record[action].pop();
    if (!step) throw fail(409, 'Nothing to ' + action + '.');
    record[action === 'undo' ? 'redo' : 'undo'].push({ ...before, label: step.label });
    record.raw = checkProject(step.raw);
    record.sig = step.sig;
    summary = (action === 'undo' ? 'Undone: ' : 'Redone: ') + step.label;
  }
  await save(record, record.revision, additions);
  additions.forEach(remember);
  if (first) return;
  return { ...await payload(record), summary, select };
}

function cleanName(title) {
  let stem = String(title || '').replace(/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 90).replace(/[\uD800-\uDBFF]$/, '');
  // Leave room for " edited.mp4", a space + UUID without Web Locks, and " 999".
  const encoder = new TextEncoder();
  while (encoder.encode(stem).length > 203) stem = stem.slice(0, -1).replace(/[\uD800-\uDBFF]$/, '');
  stem = stem.replace(/[. ]+$/, '');
  if (!stem || /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i.test(stem)) stem = 'Video';
  return stem + ' edited.mp4';        // the source often lies in Downloads too; nobody should mix them up
}

async function startRender(record, body) {
  if (record.sig !== body.sig) throw stale();
  if ([...jobs.values()].some(j => j.state === 'running')) throw fail(409, 'A video is already being saved.');
  const { id, raw, media, sig } = await payload(record);
  const comp = validate(raw, media);
  const scale = body.scale ?? 1, fps = body.fps ?? comp.fps;
  if (!(scale >= 0.1 && scale <= 1 && fps >= 1 && fps <= comp.fps)) throw fail(422, 'Choose a valid size and frame rate.');
  const controller = new AbortController(), signal = controller.signal;
  const job = uid(), state = { job, state: 'running', project: id, sig, percent: 0, say: 'Preparing', controller };
  const onProgress = (percent, say) => {
    if (signal.aborted) return;
    const value = percent?.total ? 100 * percent.done / percent.total : Number(percent?.percent ?? percent);
    state.percent = Math.min(99, Math.max(0, value || 0));
    state.say = percent?.say || say || 'Making your video';
  };
  const place = body.place || null, big = expectedSize(comp, { fps, scale });
  if (!place) {
    const available = await roomLeft();
    if (available != null && available < big) throw fail(422, 'There is too little browser storage for this video. Free some space or choose a folder on another drive.');
  }
  // Without a chosen place the video has to wait in memory until the browser saves it, so only short ones may go that way.
  if (!place && big > 1.5e9) throw fail(422, `This video would be about ${(big / 1e9).toFixed(1)} GB. This browser cannot write that straight to your disk. Open this page in Microsoft Edge or Google Chrome.`);
  body.signal?.throwIfAborted(); // Stop during the media or storage checks.
  jobs.set(job, state);
  projectWork(async () => {
    const render = out => renderLocal({ raw, media, fps, scale, even: body.even === true, onProgress, signal, out });
    if (!place) return render(null);
    const records = [...await mustRead('files'), ...waiting().values(), ...[...files.keys()].map(openNow)];
    return saveVideo(place, records, signal, render, () => { state.finishing = true; state.say = 'Finishing the file'; });
  }).then(blob => {
    if (signal.aborted) return;
    if (!(blob instanceof Blob) || !blob.size) throw new Error('No video was made.');
    const name = place?.name || cleanName(raw.title), url = URL.createObjectURL(blob);
    if (!place) {
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      body.onDownload?.();
      link.remove();
    }
    count('export');
    Object.assign(state, { state: 'done', say: 'Done', percent: 100, size: blob.size, file: name, url, canOpen: false, placed: !!place });
  }).catch(error => {
    if (!signal.aborted) Object.assign(state, { state: 'failed', say: isFull(error) ? FULL : error.message || 'Saving stopped.' });
  }).finally(() => {
    try {
      const key = 'render:' + id;
      if (sessionStorage.getItem(key) === job) sessionStorage.removeItem(key);
    } catch {}
  });
  return { job };
}

async function route(path, body) {
  const [what, id, action] = path.split('/');
  if (what === 'setup') return { missing: [] };
  if (what === 'export') {
    if (!id && body) {
      const record = await find(body.id);
      if (!record || record.deleted) throw fail(404, 'Open a project first.');
      return startRender(record, body);
    }
    const item = jobs.get(id);
    if (!item) throw fail(404, 'Saving ended when the page closed.');
    if (action === 'cancel' && item.state === 'running' && !item.finishing) {
      item.controller.abort();
      Object.assign(item, { state: 'cancelled', say: 'Saving was cancelled.' });
    }
    const { controller, ...info } = item;
    return info;
  }
  if (what !== 'projects') throw fail(404, 'That action is unavailable in this edition.');
  if (!id) {
    if (body) return create(body.src, body.onId, body.join, body.recover);
    // Without any storage (a private window) the open projects are still listed. A failed read of real storage is an error.
    const all = new Map((await database() && await read('projects') || []).map(r => [r.id, r]));
    for (const [key, value] of held) all.set(key, value.record);
    const projects = [], deleted = [];
    for (const p of [...all.values()].sort((a, b) => b.changed - a.changed)) {
      const { title, width, height } = p.raw;
      (p.deleted ? deleted : projects).push({ id: p.id, revision: p.revision, title, width, height, changed: p.changed, unsaved: held.has(p.id) });
    }
    return { projects, deleted, example: exampleVideo() };
  }
  const current = await find(id);
  if (action === 'version') return !current || current.deleted ? { gone: true } :
    { sig: current.sig, label: current.undo.at(-1)?.label || null, by: current.undo.at(-1)?.by || null, copies: [] };
  if (!current || (current.deleted && action !== 'back')) throw fail(404, 'That project is no longer here.');
  if (!action) { await checkFiles(current.raw); return payload(current); }
  const record = structuredClone(current);
  if (action === 'delete' || action === 'back') {
    if (body?.revision !== record.revision) throw stale();
    record.deleted = action === 'delete';
    await save(record, record.revision);
    return { id, revision: record.revision };
  }
  if (action === 'keep') {
    if (held.has(id)) await save(record, record.revision, [], true);
    return payload(await find(id));
  }
  if (['edit', 'undo', 'redo'].includes(action)) return change(record, action, body);
  throw fail(404, 'Unknown action.');
}

let pending = Promise.resolve();
export function idleForUpdate() {
  return !dataBusy && !clearing && writing === 0 && held.size === 0 && ![...jobs.values()].some(job => job.state === 'running');
}
export function localApi(path, body) {
  // Reads stay responsive while a file is being opened. Writes are serialized.
  if (body === undefined) return route(path);
  if (clearing) return Promise.reject(fail(409, 'Wait for clearing to finish.'));
  const counts = path.startsWith('projects') || path === 'export' ? 1 : 0;
  writing += counts;
  const next = pending.then(() => path.startsWith('projects') ? projectWork(() => route(path, body)) : route(path, body)).finally(() => { writing -= counts; });
  pending = next.catch(() => {});
  return next;
}

/** Every project with its newest version, also the ones not stored yet. When another tab stored something else meanwhile, both are in it. */
async function everything(records) {
  const all = [];
  for (const p of records ?? await mustRead('projects')) if (!p.deleted && (!held.has(p.id) || held.get(p.id).base !== p.revision)) all.push(p);
  for (const { record } of held.values()) if (!record.deleted) all.push(all.some(p => p.id === record.id) ? { ...record, raw: { ...record.raw, title: `${String(record.raw.title || 'Video').slice(0, 100)} copy` } } : record);
  return all;
}

/** All projects as plain text for "Your data". Videos, pictures and sounds are not in it: only their name, size and date, so they can be picked again. */
const snapshots = new WeakMap();
const usableFile = f => typeof f?.name === 'string' && f.name && Number.isSafeInteger(f.size) && f.size > 0;
const revisions = records => JSON.stringify(records.map(p => [p.id, p.revision, p.sig, !!p.deleted]));
async function backup() {
  let partial = false;
  const rescue = error => {
    if (!held.size) throw error;
    partial = true;
  };
  const records = await mustRead('projects').catch(rescue) || [], eligible = !held.size && !writing;
  const projects = [], about = {}, waits = waiting();
  const all = await everything(records);
  for (const p of all) {
    let whole = true;
    for (const src of collectSrcs(p.raw)) if (!about[src]) {
      const r = waits.get(src) || await mustRead('files', src).catch(rescue) || openNow(src);
      if (usableFile(r)) about[src] = { name: r.name, size: r.size, date: r.date, kind: r.kind, probe: r.probe, ...(isMark(r.mark) ? { mark: r.mark } : {}), ...(r.builtIn ? { builtIn: true } : {}) };
      else whole = false;
    }
    if (whole) try { validate(p.raw, about); projects.push(p.raw); }
    catch { /* Omit damaged projects and keep clearing locked. */ }
  }
  const data = { projects, files: about };
  if (partial) return { ...data, partial: true };
  if (eligible && !held.size && projects.length === all.length) snapshots.set(data, revisions(records));
  return data;
}

/** Puts saved projects next to the ones that are there. Everything is checked like a stranger's file, and gets new names inside. */
async function restore(data) {
  if (!Array.isArray(data?.projects) || data.projects.length > 1000) throw fail(422, 'Choose a backup with a list of up to 1,000 projects.');
  const word = (v, n) => String(v ?? '').slice(0, n), num = v => (Number.isFinite(v) && v >= 0 ? v : 0);
  const db = await database(); if (!db) throw new Error('Storage unavailable.');
  const batch = data.projects.map(one => {
    const raw = structuredClone(checkProject(one)), names = new Map(), additions = [];
    for (const src of collectSrcs(raw)) {
      const f = Object.hasOwn(data.files || {}, src) ? data.files[src] : {}, p = f.probe || {}, kind = ['video', 'image', 'audio'].includes(f.kind) ? f.kind : kindOfSrc(src), to = `local/${uid()}${/\.[a-z0-9]{2,5}$/i.exec(src)?.[0] || '.mp4'}`;
      if (!usableFile(f)) throw fail(422, 'A file name or size is missing from this backup.');
      names.set(src, to);
      additions.push([to, { name: word(f.name, 200) || 'your file', size: num(f.size), date: num(f.date), kind, ...(isMark(f.mark) ? { mark: f.mark } : {}), ...(f.builtIn === true ? { builtIn: true } : {}),
        probe: { hasVideo: p.hasVideo === true, hasAudio: p.hasAudio === true, size: num(p.size), width: num(p.width), height: num(p.height), duration: num(p.duration), fps: num(p.fps) } }]);
    }
    for (const t of raw.tracks || []) for (const c of t.clips || []) if (names.has(c.src)) c.src = names.get(c.src);
    validate(raw, Object.fromEntries(additions));
    const record = { id: uid(), raw, sig: uid(), undo: [], redo: [], deleted: false, changed: Date.now(), revision: uid() };
    return { record, additions };
  });
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['projects', 'files'], 'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('Not saved.'));
    try {
      for (const { record, additions } of batch) {
        for (const [src, r] of additions) tx.objectStore('files').add(r, src);
        tx.objectStore('projects').add(record, record.id);
      }
    } catch (e) { tx.abort(); reject(e); }
  });
}

async function clearAll(saved) {
  const expected = snapshots.get(saved);
  const reason = 'Projects changed or are not fully saved. Save a new backup before clearing.';
  if (!expected || !idleForUpdate()) throw new Error(reason);
  clearing = true;
  try {
    await projectWork(async () => {
      const db = await database();
      if (!db) throw new Error('Storage unavailable.');
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['projects', 'files'], 'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || new Error(reason));
        const q = tx.objectStore('projects').getAll();
        q.onsuccess = () => {
          if (writing || held.size || dataBusy || revisions(q.result) !== expected) { tx.abort(); return; }
          tx.objectStore('projects').clear();
          tx.objectStore('files').clear();
        };
      });
      snapshots.delete(saved);
      await dropCopies();
    }, true);
  } finally { clearing = false; }
}

async function dataTask(fn) {
  if (clearing) throw new Error('Wait for clearing to finish.');
  dataBusy++;
  try { return await projectWork(fn); } finally { dataBusy--; }
}

export const api = localApi;
api.reopen = reopen;
api.data = { save: () => pending.then(() => dataTask(backup)), load: data => dataTask(() => restore(data)), clear: clearAll, count: async () => (await everything()).length };
api.finishedName = cleanName;

export const safeToRestart = () => idleForUpdate();
