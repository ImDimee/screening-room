// Several clips at once: choose the videos, press one format, and every video becomes its own project with that format on it.
// The page opens them one after the other and does exactly what one press does for a single video. Then all of them can be saved.
import { h, put, icon, toast, holdPage } from './ui.js';
import { api } from './api.js';
import { pickFiles } from '../local/files.js';
import { ownCopy as copy } from '../local/own-copy.js';

// Keep unreadable handles in their original positions until the per-file error handler.
function ownCopy(file) {
  if (file.unavailable) throw Error('This file could not be read. Choose it again.');
  return copy(file);
}

const KEY = 'many', MOST = 20;
let kept = null;
const NOTICE = 'many-progress:', DAY = 86400000;
function note(key, text, initial = false) {
  if (!key) return;
  try {
    if (text && !initial && !localStorage.getItem(key)) return;
    if (text) localStorage.setItem(key, JSON.stringify({ at: Date.now(), text }));
    else localStorage.removeItem(key);
    return true;
  } catch {
    toast(text ? 'Cannot keep progress here. Keep this tab open.' : 'Could not clear the notice in this browser.', true);
  }
}
function notices() {
  const rows = [];
  let keys;
  try { keys = Object.keys(localStorage).filter(k => k.startsWith(NOTICE)); } catch { return rows; }
  for (const key of keys) {
    try {
      const item = JSON.parse(localStorage.getItem(key));
      if (!item || Date.now() - item.at >= DAY) { note(key, null); continue; }
      const row = h('div', { class: 'quiet' },
        h('p', { role: 'status' }, 'These clips may be open in another tab. If interrupted, check Projects and Downloads. ' + item.text),
        h('button', { class: 'btn plain', type: 'button', onclick: () => { if (note(key, null)) row.remove(); } }, 'Dismiss notice'));
      rows.push(row);
    } catch { /* Skip an unreadable entry. */ }
  }
  return rows;
}
// Only names and short status messages go outside the tab. No error details or project contents.
function progress(m) {
  if (m.opening) return 'Opening interrupted or still in progress. Check Projects. ' + m.opening.join(', ');
  return m.ids.map(id => {
    const r = m.done[id];
    const status = m.temporary?.[id] ? 'Latest edit not saved.' : !r ? 'Cut not confirmed.' :
      !r.ok ? 'Check this clip.' : r.download ? 'Check Downloads.' : r.changed ? 'Edited.' : 'Cut finished.';
    return m.titles[id] + ' — ' + status;
  }).join(' ');
}
/** What is being done: { format, name, ids, titles, at, done: { id: { ok, says } } }. It stays in this tab, a reload goes on with it. */
export function many() {
  if (kept) return kept;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEY));
    // A new document has no access to the old document's held writes.
    for (const id of Object.keys(kept?.temporary || {})) {
      // The active turn can still retry an uncommitted write after checking storage.
      // Completed rows must never export the older stored version.
      if (kept.ids[kept.at] === id && kept.done[id]?.ok) {
        delete kept.done[id];
        continue;
      }
      if (kept.done[id]) kept.done[id] = { ok: false, says: 'The latest edit was not saved. Check the project before exporting.' };
    }
  } catch { kept = null; }
  return kept;
}
export function batchStorage(id, unsaved) {
  const m = many();
  if (!m?.ids.includes(id) || !!m.temporary?.[id] === !!unsaved) return;
  if (unsaved) (m.temporary ||= {})[id] = true;
  else delete m.temporary[id];
  set(m);
}
let unreliable = false;
const unfinished = m => m && m.ids.slice(m.at).some(id => !m.done[id]);
holdPage(() => unreliable && unfinished(kept));
function set(value) {
  if (value) note(value.notice, progress(value));
  else note(kept?.notice, null);
  kept = value;
  try {
    if (value) sessionStorage.setItem(KEY, JSON.stringify(value));
    else sessionStorage.removeItem(KEY);
    unreliable = false;
  } catch {
    // Never leave a previous turn armed after a quota failure.
    try { sessionStorage.removeItem(KEY); } catch {}
    if (value && !unreliable) toast(unfinished(value)
      ? 'This tab cannot resume after a reload. Keep this tab open and check each clip.'
      : 'This list cannot be restored after a reload. Check Projects and Downloads.', true);
    unreliable = !!value;
  }
}
// Save the outcome before waiting for the preview. Reload can then finish this turn once.
export function noteFinished(id, result) {
  const m = many();
  if (m && m.ids[m.at] === id) { m.done[id] = result; set(m); }
}
// Save this identifier on the same undo entry as the edit. A session note
// can be absent after a committed write, or present after a failed write.
export function batchAuthor(id) {
  const turn = turnOf(id);
  return turn ? 'Batch ' + turn.format : null;
}
export async function resumeTurn(id) {
  const by = batchAuthor(id);
  if (!by) return false;
  const m = many(), result = m.done[id];
  let version;
  try { version = await api(`projects/${id}/version`); }
  catch {
    through(id, { ok: false, says: 'Could not read this project. Open it again to check.' });
    return true;
  }
  if (version.gone) through(id, { ok: false, missing: true, says: 'This project is no longer here.' });
  else if (result?.ok === false) through(id, result);
  else if (version.by === by) through(id, result || { ok: true, sig: version.sig, says: m.name + ' applied before reload. Check this clip.' });
  else return false; // The edit did not reach storage. Open the original and run it.
  return true;
}
/** The part of the work this project is, or null. */
export function turnOf(id) {
  const m = many();
  if (!m || m.ids[m.at] !== id) return null;
  const recovery = m.interrupted
    ? 'Opening was interrupted. Continuing with saved projects from ' + m.ids.map(k => m.titles[k]).join(', ')
    : '';
  return { format:m.format, says:`Clip ${m.at + 1} of ${m.ids.length}`, recovery };
}
const go = id => dispatchEvent(new CustomEvent('open-project', { detail: id }));
// A failed import still has a row, but never a project to visit.
function skipMissing(m) {
  while (m.at < m.ids.length && m.done[m.ids[m.at]]?.missing) m.at++;
}
/** This one is through, on to the next. `stop`: the person ended it, the rest stays as it was. */
export function through(id, result, stop = false) {
  const m = many(); if (!m || m.ids[m.at] !== id) return;
  m.done[id] = result; m.at = stop ? m.ids.length : m.at + 1; skipMissing(m); set(m);
  go(m.at < m.ids.length ? m.ids[m.at] : null);
}

// Repeated format names do not identify an edit. Compare actual project versions.
export function batchEdit(id, sig) {
  const m = many(), r = m?.done?.[id];
  if (!r?.ok || !sig || sig === r.sig) return false;
  r.sig = sig;
  r.changed = true;
  r.says = 'Edited since the first cut. Save uses the current project.';
  delete r.download;
  set(m);
  return true;
}

/** The button on the first page, the choice of the format, and the list when everything is done. */
export function manyBox(busy = () => {}, join = null) {
  const box = h('div', { class: 'many' }); let files = [], working = false, gone = false, stopped = false, job = null;
  let startup;
  function cancel() {
    stopped = true;
    startup?.abort();
    if (job) api(`export/${job}/cancel`, {}).catch(() => {});
  }
  let notice;
  const release = holdPage(() => working);
  const picker = h('button', { class: 'btn plain', type: 'button', onclick: pick }, icon('film'), 'Open several clips at once');
  const button = () => put(box, picker, notices());
  async function pick() {
    let got; try { got = await pickFiles(['video'], true, true); } catch (e) { toast(e.message, true); return; }
    if (got.length) take(got);
  }
  /** `dropped`: the person did not say yet whether these belong together. */
  let dropped = false;
  function take(got, drop = false) {
    if (gone || working || files.length || picker.disabled) return;
    if (many()) { toast('Press Done with these first.'); return; }
    dropped = drop;
    if (got.length > MOST) toast(`The first ${MOST} are taken. Do the others after that.`);
    files = got.slice(0, MOST);
    notice = NOTICE + crypto.randomUUID();
    note(notice, 'No format chosen. Not started: ' + files.map(f => f.name).join(', '), true);
    choose();
  }
  async function choose() {
    const { FORMATS } = await import('../smart/formats3.js'); if (gone) return; busy(true);
    put(box, h('h2', null, files.length === 1 ? 'One clip' : `${files.length} clips`), h('p', { class: 'quiet' }, files.map(f => f.name).join(', ')),
      h('p', null, 'Pick one format. Every clip gets its cuts, its layout and its captions.'),
      h('div', { class: 'many-formats' }, FORMATS.map(f => h('button', { class: 'btn wide', type: 'button', dataset: { many: f.id }, onclick: () => begin(f) }, h('b', null, f.name), h('span', null, f.says)))),
      dropped && join ? h('button', { class: 'btn', type: 'button', onclick: together }, 'Put them together in one video') : null,
      h('p', { class: 'quiet' }, 'This browser keeps a progress notice with file names. Dismiss it or press Done with these to clear it. Old notices are cleared when you next open this list after a day.'),
      h('button', { class: 'btn plain', type: 'button', onclick: () => { note(notice, null); files = []; busy(false); button(); } }, 'Not now'));
  }
  async function together() {
    const [first, ...others] = files;
    working = true;
    note(notice, null); files = [];
    put(box, h('p', { role: 'status' }, 'Opening your video'));
    try { await join(first, others); }
    finally {
      working = false;
      if (!gone) { busy(false); button(); }
    }
  }
  async function begin(f) {
    if (working) return; working = true;
    // File objects disappear on reload. Keep names and the ID of the write
    // in progress so we can finish saved projects and identify what to reselect.
    const m = { notice, format: f.id, name: f.name, ids: [], titles: {}, at: 0, done: {}, opening: files.map(file => file.name) };
    set(m);
    const onId = id => { if (gone) return; m.pending = id; set(m); };
    for (const file of files) {
      if (gone) return;
      note(notice, `Opening ${file.name}. Check for projects already created. No cuts started. ${files.map(f => f.name).join(', ')}`);
      put(box, h('p', { role: 'status' }, `Opening ${m.ids.length + 1} of ${files.length}`));
      let id;
      try {
        if (file.size === 0) throw Error('This file is empty.');
        if (!file.unavailable && !Number.isFinite(file.size)) throw Error('Could not read this file’s size. Choose it again.');
        const src = await ownCopy(file);
        if (gone) return;
        ({ id } = await api('projects', { src, onId }));
      } catch (e) {
        id = 'missing-' + m.ids.length;
        m.done[id] = { ok: false, missing: true, says: e?.message || 'Could not open this file.' };
      }
      if (gone) return;
      m.ids.push(id); m.titles[id] = file.name;
      m.pending = null; set(m);
    }
    finishOpening(m);
  }
  async function resumeOpening(m) {
    working = true;
    let saved = false;
    if (m.pending) {
      try { saved = !(await api(`projects/${m.pending}/version`)).gone; }
      catch { /* cannot confirm the write */ }
    }
    if (gone) return;
    for (let i = m.ids.length; i < m.opening.length; i++) {
      const id = saved ? m.pending : 'missing-' + i;
      if (!saved) m.done[id] = { ok: false, missing: true, says: 'Opening was interrupted by reload. Choose this file again.' };
      m.ids.push(id); m.titles[id] = m.opening[i]; saved = false;
    }
    m.interrupted = true;
    finishOpening(m);
  }
  function finishOpening(m) {
    m.opening = m.pending = null;
    working = false; files = []; skipMissing(m); set(m);
    if (m.at === m.ids.length) list(m); else go(m.ids[m.at]);
  }
  let refresh;
  function reviewHeading(m) {
    if (m.ids.some(id => m.done[id]?.changed))
      box.querySelector('h2').textContent = 'Check your edits before saving. Some clips have changed.';
  }
  function list(m) {
    const good = m.ids.filter(id => m.done[id]?.ok), rows = new Map();
    const save = good.length ? h('button', { class: 'btn main', type: 'button', onclick: () => saveAll(good, rows, save, stop, m) }, icon('out'), good.length === 1 ? 'Save the video' : `Save all ${good.length} videos`) : null;
    const stop = h('button', { class: 'btn', type: 'button', hidden: true, onclick: cancel }, 'Stop');
    put(box, h('h2', null, good.length === m.ids.length ? `${m.name} is on ${good.length === 1 ? 'your clip' : `all ${good.length} clips`}` : `${m.name} is on ${good.length} of ${m.ids.length} ${m.ids.length === 1 ? 'clip' : 'clips'}`),
      h('p', { class: 'quiet' }, 'Look at each one before you save. Only you can hear whether a joke still lands.'),
      m.ids.some(id => m.temporary?.[id] && m.done[id]?.ok)
        ? h('p', { role: 'status' }, 'Some projects are not saved. Keep this tab open. Check the project cards below.') : null,
      good.length ? h('p', { class: 'quiet' }, 'If downloads were blocked, allow them and press Save again. This requests every video again, including any you already received.') : null,
      h('ol', { class: 'many-list' }, m.ids.map(id => { const r = m.done[id], says = h('span', { class: 'says' }, r?.download || r?.says || 'Not done.'); rows.set(id, says); return h('li', { class: r?.ok ? '' : 'bad' }, h('div', null, h('b', null, m.titles[id]), says), r?.missing ? null : h('button', { class: 'btn', type: 'button', onclick: () => { if (!working) go(id); } }, 'Open')); })),
      h('div', { class: 'buttons' }, save, stop, h('button', { class: 'btn plain', type: 'button', onclick: () => { if (working) return; removeEventListener('focus', refresh); set(null); busy(false); button(); } }, 'Done with these')));
    reviewHeading(m);
    refresh = () => {
      if (gone || working || kept !== m) return;
      for (const id of good) {
        const seen = m.done[id].sig;
        api(`projects/${id}/version`).then(({ sig }) => {
          if (gone || working || kept !== m || m.done[id].sig !== seen) return;
          if (batchEdit(id, sig)) {
            rows.get(id).textContent = m.done[id].says;
            reviewHeading(m);
          }
        }).catch(() => {}); // Save checks availability again.
      }
    };
    addEventListener('focus', refresh);
    refresh();
  }
  async function saveAll(ids, rows, save, stop, m) {
    if (working) return; working = true; stopped = false; save.disabled = true; stop.hidden = false; let saved = 0;
    for (const id of ids) {
      const says = rows.get(id); if (stopped || gone) break;
      try {
        const now = await api(`projects/${id}`);
        if (batchEdit(id, now.sig)) reviewHeading(m);
        if (Object.values(now.media).some(x => !x.exists)) throw Error('Not saved. Press Open and choose its video again.');
        says.textContent = 'Saving';
        if (stopped || gone) throw Error('Stopped');
        startup = new AbortController();
        const result = m.done[id];
        result.download = 'Saving interrupted. Check Downloads before trying again.';
        set(m);
        job = (await api('export', {
          id, signal: startup.signal, sig: now.sig, scale: 1, fps: now.raw.fps || 30, even: true,
          onDownload() {
            if (kept !== m) return;
            result.download = 'Download requested. Check Downloads.';
            set(m);
          },
        })).job;
        for (let s; ;) {
          await new Promise(r => setTimeout(r, 700)); s = await api(`export/${job}`);
          if (s.state === 'running') { says.textContent = `Saving ${Math.floor(s.percent || 0)}%`; continue; }
          if (s.state === 'done') { says.textContent = 'Download requested. Check Downloads.'; saved++; } else throw Error(s.state === 'cancelled' ? 'Stopped' : s.say || 'Not saved');
          break;
        }
      } catch (e) { says.textContent = stopped ? 'Stopped' : e.message; }
      startup = null;
      job = null;
      if (kept === m) { m.done[id].download = says.textContent; set(m); }
    }
    working = false; save.disabled = false; stop.hidden = true;
    if (!gone) toast(`Downloads requested for ${saved} of ${ids.length}. Check that each video arrived and opens.`, saved < ids.length);
  }
  const m = many();
  if (m?.opening) {
    busy(true);
    put(box, h('p', { role: 'status' }, 'Checking interrupted opening. ' + m.opening.join(', ')));
    Promise.resolve().then(() => resumeOpening(m)); // let the start page finish mounting first
  } else if (m && m.at >= m.ids.length) { busy(true); list(m); } else { if (m) set(null); button(); }
  return { el: box, take, set opening(on) { picker.disabled = on; }, get occupied() { return working || files.length > 0; }, destroy() {
    gone = true; cancel();
    if (refresh) removeEventListener('focus', refresh);
    if (kept?.opening) set(null);
    release?.();
  } };
}
