// The Render button and the small box under it: how big the video gets, where it goes, how far it is.
// Editing goes on while it renders. The render that runs is remembered in this tab, so a reload finds it again.
import { h, icon, pop, holdPage, fmtSize, shortTime, tab } from './ui.js';
import { api, local } from './api.js';
import { placeForVideo, roomLeft } from '../local/files.js';
import { settings } from '../settings/settings.js';
import { audioParts } from '../core/audio.js';
import { expectedSize, soundEncoder } from '../local/render.js';

/** `comp()` gives the project as it is now, `sig()` the version on the screen, `before()` runs when a render starts; it waits until every edit is saved. */
export function renderBox(id, comp, sig, before, files = { lost: () => [], open: async () => {} }) {
  const word = h('span', null, 'Save video'), button = h('button', { class: 'btn main', type: 'button', 'aria-label': 'Save video', title: 'Make the finished video (mp4)' }, icon('out'), word);
  const box = pop(button, 'Save video'), KEY = `render:${id}`, choice = { size: 1, rate: 0 };
  let job = tab.get(KEY), gone = false, ready = false, made = null, starting = false;
  const release = holdPage(() => starting);
  let resultTitle, savedSig, typing = false;
  function changed(dirty = typing) {
    typing = dirty;
    if (!ready || !resultTitle || !local) return;
    const stale = typing || savedSig !== sig();
    for (const link of box.el.querySelectorAll('a')) link.hidden = stale;
    if (stale) {
      resultTitle.textContent = 'Earlier cut ready. Save the video again for your changes.';
    } else resultTitle.textContent = 'Your video is ready';
    if (box.isOpen) box.place();
  }
  const row = (label, el) => h('label', { class: 'row' }, h('span', null, label), el);
  const forget = () => { job = null; ready = false; tab.set(KEY, null); word.textContent = 'Save video'; };
  const now = () => `${sig()} ${choice.size} ${choice.rate} ${settings.get('evenLoudness')}`;

  /** After a reload the browser wants a yes before it reads the videos again. Without them nothing can be saved, so that comes first. */
  function openFirst() {
    const names = files.lost(); if (!names.length) return false;
    const open = h('button', { class: 'btn main', type: 'button', onclick: async () => { open.disabled = true; try { await files.open(); } finally { if (!gone && !job) ask(); } } }, 'Open my files again');
    box.fill(h('h2', null, 'Press Open my files again first'), h('p', null, `Your browser asks before it reads ${names.length === 1 ? names[0] : 'your files'} again. Allow it, then save your video.`), h('div', { class: 'buttons' }, open));
    return true;
  }

  /** What comes out, before anything is written. */
  async function ask() {
    if (openFirst()) return;
    const c = comp(); if (!c) { box.fill(h('p', null, 'The video is still opening. Try again in a moment.')); return; }
    const { width: W, height: H, fps } = c, short = Math.min(W, H), list = [1, ...[1080, 720, 480].filter(s => s < short).map(s => s / short)], rates = [...new Set([fps, 60, 30].filter(f => f <= fps))];
    const size = h('b'), room = h('p', { class: 'where', hidden: true }), go = h('button', { class: 'btn main', type: 'button', onclick: () => start() }, icon('out'), local && typeof globalThis.showDirectoryPicker === 'function' ? 'Choose a folder and save' : 'Save video');
    const plain = local && typeof globalThis.showDirectoryPicker === 'function' ? h('button', { class: 'btn', type: 'button', onclick: () => start(true) }, 'Save to Downloads') : null;
    let notice = null;
    if (local && audioParts(c).length) {
      const encoder = await soundEncoder();
      if (gone || job) return;
      if (!encoder) {
        box.fill(h('p', null, 'This browser cannot save the sound. Use a browser with AAC or Opus encoding. Your edits are still here.'));
        return;
      }
      if (encoder.codec === 'opus') notice = h('p', { class: 'where' }, 'This browser cannot encode AAC. Your MP4 will use Opus sound. Some players may play it without sound. Check it before sharing.');
    }
    const left = local ? await roomLeft() : null; if (gone || job) return;
    const count = () => {
      const big = expectedSize(c, { fps: choice.rate || fps, scale: choice.size }), tight = left != null && big > left;
      size.textContent = `about ${fmtSize(big)}`; room.hidden = !tight; if (plain) plain.hidden = big > 1.5e9;       // a long one cannot wait in memory
      room.textContent = tight ? `Downloads may need more space. Your browser has about ${fmtSize(left)} left. Choose a folder if offered or try a smaller size.` : '';
    };
    box.fill(h('h2', null, 'Make the finished video'), row('Size', h('select', { onchange: e => { choice.size = Number(e.target.value); count(); } }, list.map(s => h('option', { value: s, selected: s === choice.size }, `${Math.round(W * s / 2) * 2} x ${Math.round(H * s / 2) * 2}`)))),
      rates.length > 1 ? row('Pictures a second', h('select', { onchange: e => { choice.rate = Number(e.target.value); count(); } }, rates.map(f => h('option', { value: f, selected: f === (choice.rate || fps) }, String(f))))) : null,
      h('label', { class: 'row', title: 'Aims for an even overall volume. Very quiet sound or loud peaks can leave it quieter. The balance between clips stays the same.' }, h('span', null, 'Even loudness, as on YouTube'), h('input', { type: 'checkbox', checked: settings.get('evenLoudness'), onchange: e => settings.set('evenLoudness', e.target.checked) })),
      h('p', { class: 'row' }, h('span', null, `mp4, ${shortTime(c.duration)} long`), size), room, notice,
      local && typeof globalThis.showDirectoryPicker === 'function' ? h('p', { class: 'where' }, 'Pick a folder for the finished video. Leave the new file alone until saving finishes. If your browser refuses Downloads, pick a folder inside it or use Save to Downloads if shown for a short video.') : null,
      local ? h('p', { class: 'where' }, 'Saving can take a few minutes, longer on a slow PC. Keep this tab open.') : null,
      h('div', { class: 'buttons' }, go, plain));
    count();
  }

  async function start(downloads = false) {
    if (starting || openFirst()) return;
    starting = true;
    try {
      // The browser's own window for the place has to open inside the press itself.
      const place = local && !downloads ? await placeForVideo(api.finishedName(comp()?.title)) : undefined;
      if (place === null) return;
      box.fill(h('h2', null, 'Making your video'), h('p', { class: 'where', role: 'status' }, 'Starting'));
      if (!box.isOpen) box.open();
      if (local) tab.set(KEY, 'starting');
      if (await before() === false) throw new Error('Check your last edit before you save the video.');
      const c = comp(); if (!c) throw new Error('The video is still opening. Try again in a moment.');
      made = now();
      job = (await api('export', { id, sig: sig(), scale: choice.size, fps: choice.rate || c.fps, even: settings.get('evenLoudness'), ...(place ? { place } : {}) })).job;
      tab.set(KEY, job); follow();
    } catch (e) { failed(e.message); }
    finally { starting = false; }
  }
  function failed(why) {
    forget(); if (openFirst()) return;
    box.fill(h('h2', null, 'The video was not saved'), h('p', { role: 'status' }, why || 'Saving stopped.'), h('div', { class: 'buttons' }, h('button', { class: 'btn main', type: 'button', onclick: ask }, 'Try again')));
  }

  function finished(s) {
    if (local) tab.set(KEY, null);
    ready = true; settings.set('hideSteps', true);                 // whoever has a finished video knows the first steps
    const cut = Math.max(s.file.lastIndexOf('\\'), s.file.lastIndexOf('/')), folder = s.file.slice(0, cut), parts = folder.split(/[\\/]/), name = s.file.slice(cut + 1);
    const problem = h('p', { class: 'where', hidden: true }), quiet = { textDecoration: 'none' };
    const show = h('button', { class: 'btn main', type: 'button', onclick: () => api(`export/${job}/folder`, {}).catch(e => { problem.hidden = false; problem.textContent = e.message; box.place(); }) }, icon('folder'), 'Open its folder');
    savedSig = s.sig;
    resultTitle = h('h2', { class: 'done' }, 'Your video is ready');
    box.fill(resultTitle,
      h('p', { title: local ? null : folder }, s.placed ? 'It is in the folder you chose.' : local ? 'Your browser was asked to save it. Look in Downloads, and check that it opens before you close this page.' : `It is in ${parts.length > 4 ? `… \\ ${parts.slice(-3).join(' \\ ')}` : parts.join(' \\ ')}`),
      h('p', { class: 'file-made' }, icon('film', 18), h('span', { class: 'name' }, name), h('span', { class: 'where' }, fmtSize(s.size))), problem,
      h('div', { class: 'buttons' }, s.canOpen ? show : null, h('a', { class: s.canOpen ? 'btn' : 'btn main', href: s.url, target: '_blank', rel: 'noreferrer', style: quiet }, icon('play'), 'Watch it'),
        local && !s.placed ? h('a', { class: 'btn', href: s.url, download: name, style: quiet }, 'Save it again') : null, h('button', { class: 'btn', type: 'button', onclick: () => { forget(); ask(); } }, 'Choose another size')));
  }

  async function follow() {
    const bar = h('progress', { max: 100, value: 0 }), say = h('p', { class: 'where', role: 'status' }, 'Starting'), title = h('h2', null, 'Making your video');
    const stop = h('button', { class: 'btn', type: 'button', onclick: () => { stop.disabled = true; api(`export/${job}/cancel`, {}).catch(() => {}); } }, 'Stop');
    box.fill(title, bar, say, local ? h('p', { class: 'where' }, 'Keep this page open until it is done.') : null, h('div', { class: 'buttons' }, stop));
    for (let missed = 0; !gone && job;) {
      try {
        const s = await api(`export/${job}`); missed = 0;
        if (gone) return;
        if (s.state === 'running') { const n = Math.floor(s.percent || 0); bar.value = s.percent || 0; say.textContent = s.say; word.textContent = `Saving ${n}%`; title.textContent = `Making your video, ${n}%`; }
        else if (s.state === 'done') { word.textContent = 'Save video'; finished(s); changed(); if (!box.isOpen) box.open(); return; }
        else if (s.state === 'cancelled') { forget(); box.close(); return; }
        else { failed(s.say); return; }
      } catch (e) { if (e.status || ++missed > 5) { if (e.status === 404 && local) { failed('Interrupted. Save the video again.'); if (!box.isOpen) box.open(); } else failed(e.message); return; } }
      await new Promise(r => setTimeout(r, 700));
    }
  }
  // Pressed while it renders or when nothing changed since: the box as it is. Else it asks for the size and the place.
  button.addEventListener('click', () => { if (ready && box.isOpen && (made !== now() || local && (typing || savedSig !== sig()))) forget(); if (!job && box.isOpen) ask(); });
  if (job) follow();
  return { button, changed, working: () => !!job && !ready, destroy() { gone = true; release(); box.destroy(); } };
}
