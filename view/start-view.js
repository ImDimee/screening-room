import { notice } from '../counts.js';
import { openFiles } from '../app/index.js';
// The first page: open a video, or go on with a project. Also the file picker, used for adding files later.
import { h, put, icon, toast, dialog, fmtSize, copyButton } from './ui.js';
import { api, local, pickLocalFile } from './api.js';
import { keptPicture } from './pictures.js';
import { droppedFiles, pickWithInput, canPoint } from '../local/files.js';
import { openSettings, settings, SHAPES } from '../settings/settings.js';
import { manyBox } from './many.js';
import { kindOfSrc } from '../core/comp.js';
import { readLink, forgetLink, loadClip } from '../local/from-link.js';
import { tidyCopies } from '../local/own-copy.js';

const KIND_ICON = { video: 'film', image: 'picture', audio: 'music' };
const day = ms => {
  const d = new Date(ms), now = new Date(), days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 864e5);
  const time = d.toLocaleTimeString([], { timeStyle: 'short' });
  return days === 0 ? `Today, ${time}` : days === 1 ? `Yesterday, ${time}` : d.toLocaleDateString([], { dateStyle: 'medium' });
};

/** Files dropped anywhere on the page. Only the browser version may read them; the other one says what to press. Returns the undo. */
export function takeDrops(use, instead) {
  const over = e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = local ? 'copy' : 'none'; } };
  // The files are asked for at once, inside the event; the browser gives a pointer with each, so nothing has to be copied.
  const drop = e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (local) droppedFiles(e).then(files => { if (files.length) use(files[0], files.slice(1)); }).catch(x => toast(x.message, true)); else toast(instead); };
  addEventListener('dragover', over); addEventListener('drop', drop);
  return () => { removeEventListener('dragover', over); removeEventListener('drop', drop); };
}

/** Pick a file: the browser's own window, or the chosen folders. `kinds`: which files may be picked. Resolves to a file or a path, or null. */
export function pickFile(title, kinds) {
  if (local) return pickLocalFile(kinds);
  return new Promise(resolve => {
    const list = h('div', { class: 'files' }), where = h('div', { class: 'files-where' });
    const d = dialog(title, where, list);
    d.el.addEventListener('close', () => resolve(null));
    const show = async folder => {
      let got;
      try { got = await api(`files?folder=${encodeURIComponent(folder || '')}`); } catch (e) { toast(e.message, true); return; }
      put(where, got.folder ? h('button', { class: 'btn', onclick: () => show(got.up) }, icon('left'), 'Back') : h('button', { class: 'btn', onclick: () => choose('') }, icon('plus'), 'Choose a folder'), h('span', null, got.folder || 'Your video folders'));
      const rows = got.entries.filter(e => e.dir || kinds.includes(e.kind));
      const line = e => h('button', { class: 'file', onclick: () => { if (e.dir) show(e.path); else { resolve(e.path); d.close(); } } },
        icon(e.dir ? 'folder' : KIND_ICON[e.kind], 18), h('span', { class: 'file-name' }, got.folder ? e.name : e.path), h('span', { class: 'file-more' }, e.dir ? '' : `${fmtSize(e.size)}, ${day(e.changed)}`));
      put(list, rows.map(e => (got.folder ? line(e) : h('div', { class: 'file-row' }, line(e), h('button', { class: 'btn icon', title: 'Take this folder off the list (nothing is deleted)', 'aria-label': `Take ${e.name} off the list`, onclick: () => change({ remove: e.path }) }, icon('close'))))),
      rows.length ? null : h('p', { class: 'empty' }, got.folder ? 'Nothing here that can be opened.' : 'No video folder yet. Choose the one your videos are in.'),
      got.more ? h('p', { class: 'empty' }, `${got.more} more files are not shown.`) : null);
    };
    const change = async what => { try { await api('folders', what); } catch (e) { toast(e.message, true); return; } show(''); };
    // Walking through the PC to choose a folder: only names of folders are shown here.
    const choose = async at => {
      let got;
      try { got = await api(`folders?at=${encodeURIComponent(at)}`); } catch (e) { toast(e.message, true); return; }
      put(where, h('button', { class: 'btn', onclick: () => (got.at ? choose(got.up) : show('')) }, icon('left'), 'Back'), h('span', null, got.at || 'Which drive?'), h('span', { class: 'gap' }), got.at && got.up ? h('button', { class: 'btn main', onclick: () => change({ add: got.at }) }, 'Use this folder') : null);
      put(list, got.folders.map(f => h('button', { class: 'file', onclick: () => choose(f.path) }, icon('folder', 18), h('span', { class: 'file-name' }, f.name))), got.folders.length ? null : h('p', { class: 'empty' }, 'No folders in here.'));
    };
    show('');
  });
}

/** The project's picture: what was last on the editing page, else a frame of its video, else a plain sign. */
function picture(p) {
  const box = h('span', { class: 'card-pic' }), kept = keptPicture(p.id);
  if (kept) return put(box, h('img', { src: kept, alt: '' }));
  put(box, icon('film', 28));
  if (!p.problem) box.fetch = async () => {
    const { raw, media } = await api(`projects/${p.id}`), clip = raw.tracks.flatMap(t => t.clips).find(c => c.type === 'video' && media[c.src]?.url);
    if (!clip || !box.isConnected) return;
    await new Promise(done => {
      const v = h('video', { preload: 'auto', src: `${media[clip.src].url}#t=${(clip.in || 0) + 0.5}`, onloadeddata: () => { put(box, v); done(); }, onerror: done });
      v.muted = true; setTimeout(done, 6000);
    });
  };
  return box;
}

export function startView(root, open, returning = false) {
  if (local) try {
    for (const key of Object.keys(sessionStorage).filter(k => k.startsWith('render:'))) {
      const job = sessionStorage.getItem(key);
      if (!job || job === 'starting') continue;
      api('export/' + job).catch(e => {
        if (e.status === 404 && sessionStorage.getItem(key) === job) {
          sessionStorage.removeItem(key);
          toast('Interrupted. Save the video again.', true);
        }
      });
    }
  } catch { /* This page may not have session storage. */ }
  const list = h('div', { class: 'cards' }), aside = h('div'), lacks = h('div'); let gone = false, linked = null;
  const video = file => kindOfSrc(file.name) === 'video';
  let opening = false;
  const start = async (src, others = [], together = false) => {
    if (gone || opening) return;
    if (several && !together) {
      if (several.occupied) { toast('Finish the current selection first.'); return; }
      if (others.length && [src, ...others].every(video)) { several.take([src, ...others], true); return; }
    }
    if (several) several.opening = true;
    opening = true; word.textContent = 'Opening your video'; go.disabled = tryIt.disabled = true;
    try {
      // The video first; pictures, sounds and more videos that came with it go into the same project.
      if (local && !video(src)) { const i = others.findIndex(video); if (i >= 0) [src, others[i]] = [others[i], src]; }
      const shape = !settings.isOriginal('shape') && SHAPES[settings.get('shape')], ops = [...(shape ? [{ type: 'canvas', width: shape.width, height: shape.height }] : []), ...others.map(f => ({ type: 'addMedia', src: f, at: 0 }))];
      const label = 'Put the files in';
      const { id } = await api('projects', together ? { src, recover: local, join: { op: ops, label } } : { src, recover: local });
      if (!together && ops.length) { const now = await api(`projects/${id}`); await api(`projects/${id}/edit`, { op: ops, sig: now.sig, label }).catch(e => toast(e.message, true)); }
      if (!gone) open(id);
    }
    catch (e) { toast(e.message, true); if (several) several.opening = false; opening = false; word.textContent = 'Open a video'; go.disabled = tryIt.disabled = false; }
  };
  const alternate = h('button', { class: 'btn plain', hidden: true, onclick: async () => {
    const [src] = await pickWithInput(['video'], false);
    if (src) start(src);
  } }, 'Choose another way');
  const pick = async () => {
    const src = await pickFile('Open a video', ['video']);
    if (src) start(src);
    else if (local && canPoint()) alternate.hidden = false;
  };
  // One clear step, always in the same place; the projects come under it.
  const word = h('span', null, 'Open a video'), go = h('button', { class: 'btn main huge', onclick: pick }, icon('folder', 24), word);
  const tryIt = h('button', { class: 'btn plain', hidden: true }, 'Try the example video');
  const first = h('div', { class: returning ? 'first low' : 'first' }, go, h('p', null, local ? 'Or drop a video on this page. Your video itself is never changed.' : 'Your video itself is never changed.'), alternate, tryIt);
  let choosing = false;
  const full = h('div', { hidden: true }, h('h2', null, 'Projects'), list), several = local ? manyBox(on => { choosing = on; first.hidden = on || !!linked; }, (src, others) => start(src, others, true)) : null;
  put(root, h('main', { class: 'start' }, h('div', { class: 'start-in' },
    h('header', { class: 'start-head' }, h('h1', null, 'Screening Room'), h('span', { class: 'gap' }), h('button', { class: 'btn plain', type: 'button', title: 'Colors, layout, shortcuts', onclick: () => openSettings() }, icon('gear'), 'Settings')),
    notice ? h('p', { class: 'quiet' }, notice) : null,
    h('section', { 'aria-label': 'Projects' }, lacks, first, several?.el, full, aside))));
  // A clip from the Discord comes with its link. It is asked for once, and the link leaves the address bar before anything else.
  async function fromLink() {
    let link; try { link = readLink(location.hash); } catch (e) { forgetLink(); toast(e.message, true); return; }
    if (!link) return; forgetLink(); linked = new AbortController();
    const bar = h('progress', { max: 1, 'aria-label': 'Loading your clip' }), says = h('p', { role: 'status' }, 'Loading your clip'), box = h('div', { class: 'first low' }, says, bar, h('button', { class: 'btn', type: 'button', onclick: () => linked.abort() }, 'Stop'));
    first.hidden = true; first.before(box);
    let file;
    try {
      file = await loadClip(link, { signal: linked.signal, onProgress: (f, n) => { if (f != null) bar.value = f; says.textContent = `Loading your clip, ${fmtSize(n)}`; } });
    } catch (e) { if (!gone && !linked.signal.aborted) toast(e.message, true); }
    // Stop controls the transfer. Once complete, show the usual opening state.
    const stopped = linked.signal.aborted;
    linked = null; box.remove(); first.hidden = choosing;
    if (file && !gone && !stopped) await start(file);
  }
  if (local) { tidyCopies(); fromLink(); }
  const closeActions = openFiles(start, droppedFiles, toast);
  const noDrops = takeDrops(start, 'Press "Open a video" and choose it there.');
  // A helper program that is not installed is said here at once, with the line that installs it.
  const look = () => api('setup').then(({ missing }) => { if (gone) return; put(lacks, (missing || []).map(line => {
    const [, what, words] = /^(.*?):? (winget .*)$/.exec(line) || [null, line, ''];
    return h('div', { class: 'lack' }, h('p', null, what), words ? h('div', { class: 'code' }, h('code', null, words), copyButton(words)) : null);
  }), missing?.length ? h('button', { class: 'btn', onclick: look }, 'Look again') : null); }, () => {});
  look();
  const failed = e => { load(); toast(e.message, true); };
  const back = p => api(`projects/${p.id}/back`, { revision: p.revision }).then(load, failed);
  const remove = p => api(`projects/${p.id}/delete`, { revision: p.revision }).then(deleted => { load(); toast(`Deleted "${p.title}". Your videos are still there.`, false, { label: 'Undo', run: () => back(deleted) }); }, failed);
  const load = () => api('projects').then(async ({ projects, deleted, example }) => {
    if (gone) return;
    const pics = [];
    put(list, projects.map(p => { const pic = picture(p); pics.push(pic); return h('div', { class: 'card' },
      h('button', { class: 'project', disabled: !!p.problem, title: p.title, onclick: () => open(p.id) }, pic, h('span', { class: 'project-name' }, p.title), h('span', { class: `project-more${p.unsaved ? ' unsaved' : ''}` }, p.problem || (p.unsaved ? 'Not saved' : day(p.changed)))),
      h('button', { class: 'btn icon bin', title: 'Delete this project (your videos stay)', 'aria-label': `Delete ${p.title}`, onclick: () => remove(p) }, icon('bin'))); }));
    full.hidden = !projects.length; first.classList.toggle('low', !!projects.length);
    tryIt.hidden = !example; tryIt.onclick = () => start(example);
    put(aside, deleted.length ? h('details', { class: 'gone', open: !projects.length }, h('summary', null, `Deleted projects (${deleted.length})`),
      deleted.map(p => h('div', { class: 'row' }, h('span', null, p.title, p.unsaved ? ' (Not saved)' : ''), h('button', { class: 'btn', 'aria-label': `Put back ${p.title}`, onclick: () => back(p) }, icon('undo'), 'Put back')))) : null);
    // One video after the other, only for projects this browser has not shown yet.
    for (const pic of pics.slice(0, 12)) { if (gone) return; try { await pic.fetch?.(); } catch {} }
  }, e => {
    if (e.status === 503) setTimeout(() => { if (!gone) load(); }, 1500);
    else toast(e.message, true);
  });
  load();
  return { destroy() { gone = true; linked?.abort(); several?.destroy(); noDrops(); closeActions?.(); } };
}
