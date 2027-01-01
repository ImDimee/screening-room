// The editing page: the picture, the timeline, and beside the picture either the captions or the picked clip.
import { h, put, clear, icon, toast, fmtTime, shortTime, readTime, clamp, pop, KIND, holdPage } from './ui.js';
import { api } from './api.js';
import { pickFile, takeDrops } from './start-view.js';
import { TimelineView } from './timeline.js';
import { changesBetween } from './changes.js';
import { renderBox } from './render-box.js';
import { keepPicture } from './pictures.js';
import { Player } from '../core/player.js';

const btn = (ic, label, onclick, more = {}) => h('button', { class: `btn ${more.class || ''}`, title: more.title || label, 'aria-label': label, onclick }, ic ? icon(ic) : null, more.text === false ? null : label);
const KEYS = [['Space', 'Play or pause'], ['S', 'Cut here'], ['Delete', 'Delete the picked piece'], ['Ctrl Z', 'Undo'], ['Ctrl Y', 'Redo'], ['Arrows', 'One picture back or forward'], ['Ctrl scroll', 'Zoom the timeline'], ['Shift click', 'Pick several clips']];

export function editView(root, id, leave) {
  let state = null, selected = null, all = new Set(), busy = false, gone = false, erased = false, fitted = false;
  let news = null, newsFrom = null;                  // what another program changed since the person's own last change
  const opened = new Set();                          // which folded parts of the panel are open
  const canvas = h('canvas', { class: 'screen' });
  const player = new Player(canvas);
  const title = h('input', { class: 'title', 'aria-label': 'Project name', maxlength: 120, spellcheck: false });
  const undo = btn('undo', 'Undo', () => step('undo'), { class: 'plain' }), redo = btn('redo', 'Redo', () => step('redo'), { class: 'plain', text: false });
  const playBtn = h('button', { class: 'btn go', title: 'Play or pause (Space)', 'aria-label': 'Play or pause', onclick: () => player.toggle() }, icon('play', 18));
  // The time of the white line. A click turns it into a field, so an exact time can be typed.
  const timeNow = h('b'), timeAll = h('span'), timeButton = h('button', { class: 'now', title: 'Click to type a time, like 0:06', onclick: () => typeTime() }, timeNow), clock = h('span', { class: 'clock' }, timeButton, timeAll);
  const volume = h('input', { type: 'range', min: 0, max: 100, value: 100, 'aria-label': 'How loud it plays here', oninput: e => player.setVolume(e.target.value / 100) });
  const problems = h('div', { class: 'problems', hidden: true });
  const line = h('div', { class: 'news', role: 'status' });
  const panel = h('aside', { class: 'panel', 'aria-label': 'Captions and the picked clip' });
  const tlRoot = h('div', { class: 'tl' });
  const zoom = h('input', { type: 'range', min: 0, max: 1000, value: 0, title: 'Zoom the timeline (Ctrl and scroll)', 'aria-label': 'Zoom the timeline' });
  const bin = btn('bin', 'Delete', () => remove(), { title: 'Take the picked piece out; the gap closes by itself (Delete key)', class: 'take-out' });
  const more = btn(null, 'More', null, { class: 'plain' }), moreBox = pop(more, 'More', 'menu'), sizes = h('div');
  const render = renderBox(id, () => player.comp, () => state?.sig, () => { player.pause(); return queue; });
  const together = h('input', { type: 'checkbox', checked: true, onchange: e => tl.setSnap(e.target.checked) });
  moreBox.fill(btn('film', 'Add a video or picture', () => { moreBox.close(); addFile('Add a video or picture', ['video', 'image']); }),
    h('label', { class: 'row' }, h('span', null, 'Clips snap together'), together), h('label', { class: 'row' }, h('span', null, 'Loudness here'), volume), sizes,
    h('dl', null, KEYS.map(([k, what]) => [h('dt', null, k), h('dd', null, what)])));

  // Stays until the project is really stored. Only the one-file version can be without a place to store it.
  const notSaved = h('div', { class: 'not-saved', role: 'status', hidden: true });
  const page = h('div', { class: 'edit' },
    h('header', { class: 'top' }, btn('left', 'Projects', leave, { class: 'plain' }), title, notSaved, line, undo, redo, render.button),
    problems, h('section', { class: 'stage' }, canvas), panel,
    h('div', { class: 'bar' },
      h('div', { class: 'tools' }, btn('cut', 'Cut here', cutHere, { title: 'Cut at the white line (S)' }), bin, btn('text', 'Add caption', addText, { title: 'It starts at the white line' }), btn('music', 'Add sound', () => addFile('Add a sound', ['audio'])), more),
      h('div', { class: 'play' }, btn('back1', 'One picture back', () => player.step(-1), { text: false, class: 'plain' }), playBtn, btn('fwd1', 'One picture forward', () => player.step(1), { text: false, class: 'plain' }), clock),
      h('div', { class: 'view' }, zoom, btn(null, 'Fit', () => tl.fit(), { class: 'plain', title: 'Show the whole video' }))),
    tlRoot);
  put(root, page);

  const tl = new TimelineView(tlRoot, {
    select: (cid, set) => { selected = cid; all = set ? new Set(set) : new Set(cid ? [cid] : []); tl.setSelection(selected, all); drawPanel(); },
    seek: t => player.seek(typeof t === 'object' ? t.scrubTime : t),
    openClip: () => panel.querySelector('textarea, input')?.focus(),
    toggleMute: tid => { const t = track(tid); edit({ type: 'trackSet', track: tid, muted: !t.muted }); },
    toggleHidden: tid => { const t = track(tid); edit({ type: 'trackSet', track: tid, hidden: !t.hidden }); },
    toggleSolo: tid => { const s = new Set(player.mix.solo); if (s.has(tid)) s.delete(tid); else s.add(tid); const mix = { muted: new Set(), solo: s }; player.setMix(mix); tl.setMix(mix); },
    zoomChanged: (pps, min, max) => { zoomRange = [min, max]; zoom.value = max > min ? 1000 * Math.log(pps / min) / Math.log(max / min) : 0; },
    editOp: op => edit(op),
    mediaInfo: src => { const m = state?.media[src]; return m && m.exists ? { exists: true, ...m.probe } : null; },
  });
  // A plain click on a piece picks it and also brings the white line there.
  let pressed = null;
  tlRoot.addEventListener('pointerdown', e => { pressed = !e.button && !e.shiftKey && !e.ctrlKey && e.target.closest?.('.tl-clip') ? [e.clientX, e.clientY] : null; }, true);
  tlRoot.addEventListener('pointerup', e => { if (pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) < 4) player.seek(clamp(tl.timeAt(e.clientX), 0, player.duration)); pressed = null; }, true);
  let zoomRange = [1, 900];
  zoom.addEventListener('input', () => { const [a, b] = zoomRange; tl.setZoom(a * Math.pow(b / a, zoom.value / 1000)); });

  const track = tid => player.comp.tracks.find(t => t.id === tid);
  const clipOf = cid => player.comp?.tracks.flatMap(t => t.clips).find(c => c.id === cid) || null;
  const captions = () => (player.comp?.tracks || []).flatMap(t => t.clips).filter(c => c.type === 'text').sort((a, b) => a.start - b.start);
  /** Picks a clip from a list: it is shown in the timeline and in the picture. */
  const pick = c => {
    selected = c.id; all = new Set([c.id]); tl.setSelection(selected, all); tl.reveal(c.start);
    if (player.time < c.start || player.time >= c.end) player.seek(Math.min(c.start + c.dur / 2, c.start + 0.5));
    drawPanel();
  };

  // ---- what the player reports ---------------------------------------------------------
  const showClock = t => { timeNow.textContent = fmtTime(t); timeAll.textContent = fmtTime(player.duration); };
  function typeTime() {
    player.pause();
    const field = h('input', { class: 'now', 'aria-label': 'Go to this time', value: fmtTime(player.time), spellcheck: false, autocomplete: 'off' });
    let done = false;
    const leaveIt = go => {
      if (done) return; done = true;
      const t = go ? readTime(field.value) : null;
      field.replaceWith(timeButton);
      if (t != null) player.seek(clamp(t, 0, player.duration)); else if (go) toast('Type a time like 0:06', true);
    };
    field.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leaveIt(e.key === 'Enter'); } });
    field.addEventListener('blur', () => leaveIt(true));
    timeButton.replaceWith(field); field.focus(); field.select();
  }
  let keeping = 0;
  const keepSoon = () => { clearTimeout(keeping); keeping = setTimeout(() => { if (!gone && !erased && !player.playing) keepPicture(id, canvas); }, 1500); };
  const fitRows = () => { tlRoot.style.height = `${clamp(tl.neededHeight(), 130, Math.round(innerHeight * 0.42))}px`; };
  player.on('loaded', ok => {
    if (!ok) return;
    const { width, height } = player.comp;
    page.classList.toggle('tall', width / height < 0.9); page.style.setProperty('--ratio', String(width / height));
    tl.setComp(player.comp, news ? new Set(news.ids) : null); tl.setPeaks(cid => player.store?.peaks(cid) ?? null); tl.setMix(player.mix);
    if (selected && !clipOf(selected)) { selected = null; all = new Set(); }
    tl.setSelection(selected, all); tl.setTime(player.t);
    if (!fitted) { fitted = true; tl.fit(); }
    put(sizes, width > height ? btn('film', 'Make it upright for Shorts', () => { moreBox.close(); edit({ type: 'canvas', width: 1080, height: 1920 }); }, { title: 'The middle of the picture stays; the sides are cut off' }) : null, render.sizes()); fitRows(); showClock(player.t); drawPanel(); drawNews(); keepSoon();
  }).on('audio', () => tl.setPeaks(cid => player.store?.peaks(cid) ?? null))
    .on('time', t => { showClock(t); tl.setTime(t, player.playing); if (!player.playing) keepSoon(); })
    .on('state', () => put(playBtn, icon(player.playing ? 'pause' : 'play', 18)))
    .on('problems', drawProblems);

  let refused = null, copies = [];
  function drawProblems() {
    const bad = player.allProblems().filter(p => p.level === 'error');
    const making = copies.filter(c => c.problem || c.percent < 100);
    problems.hidden = !(bad.length || refused || making.length);
    put(problems,
      refused ? [h('p', { title: refused.problem }, `Another program damaged this project. You still see the last good state.`), refused.canGoBack ? h('button', { class: 'btn', onclick: () => step('undo') }, 'Bring back the last good state') : null] : null,
      making.map(c => (c.problem ? h('p', null, c.problem) : h('p', null, `Your browser cannot play ${c.name}, so a playable copy is being made: ${c.percent}%. The render uses the original.`, h('progress', { max: 100, value: c.percent })))),
      bad.slice(0, 4).map(p => h('p', null, p.msg)), bad.length > 4 ? h('p', null, `and ${bad.length - 4} more`) : null);
  }

  // One quiet line: who changed what. Who it was is only said when the project knows it.
  function drawNews() {
    const showIt = () => { const c = news.ids.map(clipOf).filter(Boolean).sort((a, b) => (b.type === 'text') - (a.type === 'text') || a.start - b.start)[0]; if (c) pick(c); };
    const hide = () => { forgetNews(); tl.setComp(player.comp); tl.setSelection(selected, all); drawNews(); drawPanel(); };
    if (!news) { clear(line); return; }
    put(line, h('span', { title: news.say }, `${news.by || 'Another program'} ${news.say}`),
      news.ids.length ? btn(null, 'Show it', showIt, { class: 'plain' }) : null, btn('close', 'Hide this line', hide, { class: 'plain', text: false }));
  }
  function forgetNews() { news = newsFrom = null; }

  // ---- changes --------------------------------------------------------------------------
  async function show(next) {
    if (gone) return;
    state = next; damaged = 0; refused = null;
    title.value = next.raw.title || '';
    undo.disabled = next.undo == null; redo.disabled = next.redo == null;
    undo.title = next.undo ? `Undo: ${next.undo} (Ctrl+Z)` : 'Nothing to undo';
    redo.title = next.redo ? `Redo: ${next.redo} (Ctrl+Y)` : 'Nothing to redo';
    const u = next.unsaved; notSaved.hidden = !u;
    put(notSaved, u ? h('span', null, u.say) : null, u?.again ? btn(null, 'Try again', () => send('keep').then(ok => { if (ok && state.unsaved) toast('It still could not be saved.', true); }), { title: 'Try to save this project again' }) : null);
    if (next.select) { selected = next.select[0] ?? null; all = new Set(next.select); }
    await player.load({ raw: next.raw, media: next.media });
  }
  /** The project as another program left it. Several changes in a row by the same one are told as one. */
  async function showOutside(next) {
    const by = typeof next.by === 'string' && next.by.trim() ? next.by.trim().slice(0, 40) : null;
    if (!newsFrom || news?.by !== by) newsFrom = state.raw;
    const what = changesBetween(newsFrom, next.raw);
    if (what) news = { by, ...what }; else forgetNews();
    await show(next);
  }
  async function run(fn) {
    if (busy) return false;
    busy = true;
    try { const next = await fn(); if (!next) return true; forgetNews(); await show(next); return true; }
    catch (e) {
      toast(e.message, true);
      try { await show(await api(`projects/${id}`)); } catch {}
      return false;
    } finally { busy = false; }
  }
  // The version is the one on screen at the moment of the click, even if a newer one is just being shown.
  // A press while the one before is still being saved waits its turn; if that one fails, the later one is dropped.
  // `op` may be a function: it is asked when its turn has come, and nothing is sent when it gives nothing.
  let showing = Promise.resolve(), queue = Promise.resolve(true), waiting = 0;
  const send = (what, op) => {
    if (!state) return Promise.resolve(false);
    const { sig } = state, follows = waiting > 0;
    waiting++;
    const mine = queue.then(async before => {
      await showing;
      if (gone || (follows && !before)) return false;
      return run(async () => {
        const now = typeof op === 'function' ? op() : op;
        if (op && !now) return null;
        const next = await api(`projects/${id}/${what}`, { ...(now ? { op: now } : {}), sig: follows ? state.sig : sig });
        // After a cut nothing is picked: which of the two pieces goes is the person's own choice.
        return now?.type === 'split' ? { ...next, select: [] } : next;
      });
    }).finally(() => { waiting--; });
    queue = mine; return mine;
  };
  const edit = op => send('edit', op);
  const step = which => send(which);

  // Another program (an AI assistant with the command line tool, say) may change the same project: ask every moment which
  // version is there. Never while a mouse button is down or a field holds words that are not saved yet.
  let down = false, damaged = 0, watching = 0, later = false;
  // The panel is not drawn anew under a pressed mouse button, or the press would miss its button.
  const press = e => { down = e.type === 'pointerdown'; if (!down && later) setTimeout(() => { if (later && !down && !gone) { later = false; drawPanel(); } }); };
  for (const k of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(k, press, true);
  const typing = () => { const e = document.activeElement; return panel.contains(e) && e.matches('textarea, input[type=number]') && e.value !== e.saved; };
  const letGo = holdPage(() => waiting > 0 || typing() || (!!state && title.value !== (state.raw.title || '')));
  async function watch() {
    if (gone) return;
    try {
      if (state && !busy && !waiting && !down && !typing()) {
        const v = await api(`projects/${id}/version`);
        if (gone) return;
        if (!v.busy && !busy && !waiting && !down && !typing()) {
          if (v.gone) { erased = true; toast('This project was deleted.', true); leave(); return; }
          // A file is often damaged for a blink while it is being written; only the second look counts.
          damaged = v.problem ? damaged + 1 : 0;
          refused = damaged > 1 ? v : null;
          copies = v.copies || [];
          drawProblems();
          const ready = copies.length && copies.every(c => c.percent === 100) && Object.values(state.media).some(m => m.making);
          if (v.sig && (v.sig !== state.sig || ready)) {
            const outside = v.sig !== state.sig;
            showing = (async () => { const next = await api(`projects/${id}`); await (outside ? showOutside(next) : show(next)); })().catch(() => {});
            await showing;
          }
        }
      }
    } catch {}                                       // the next press of a button says it if the program is gone
    if (!gone) watching = setTimeout(watch, 700);
  }
  watching = setTimeout(watch, 700);

  /** The row the video itself is on, and its pieces. Videos laid over it are on other rows. */
  const mainPieces = () => (player.comp?.tracks || []).find(t => !t.isAudio && t.clips.some(c => c.type === 'video'))?.clips.filter(c => c.type === 'video').sort((a, b) => a.start - b.start) || [];

  async function addText() {
    player.pause();
    if (!(await edit({ type: 'addText', text: 'Your caption', at: player.time }))) return;
    const c = selected && clipOf(selected);
    if (!c || c.type !== 'text') return;
    if (player.time < c.start || player.time >= c.end) player.seek(c.start);
    const words = panel.querySelector('textarea'); words?.focus(); words?.select();
  }
  /** One caption from the first to the last picture. */
  const wholeVideo = cid => edit(() => ({ type: 'setTime', id: cid, start: 0, end: player.duration }));
  async function addFile(name, kinds, src = null) {
    src ||= await pickFile(name, kinds);
    if (src) edit({ type: 'addMedia', src, at: player.time });
  }
  /** Cuts the picked clips the line crosses, else the video itself, else whatever lies there. */
  function cutHere() {
    const at = player.time, step = 1 / (player.comp?.fps || 30), crossed = c => c && at >= c.start + step - 1e-6 && at <= c.end - step + 1e-6;
    edit(() => {
      const picked = [...all].map(clipOf).filter(crossed), here = picked.length ? picked : mainPieces().filter(crossed);
      if (here.length) return { type: 'split', at, ids: here.map(c => c.id) };
      if (player.comp.tracks.some(t => t.clips.some(crossed))) return { type: 'split', at };
      toast('Nothing to cut here. Put the white line inside a piece first.'); return null;
    });
  }
  /** A piece of the video goes with its time, on every row at once, so no gap is left. Anything else just goes. */
  async function remove() {
    const picked = [...all].map(clipOf).filter(Boolean), pieces = mainPieces(), ids = new Set(picked.map(c => c.id));
    if (!picked.length) { toast('Click a piece first, then press Delete.'); return; }
    const alone = c => !pieces.some(o => o !== c && o.start < c.end - 1e-4 && o.end > c.start + 1e-4), out = pieces.filter(c => ids.has(c.id) && alone(c));
    if (out.length && out.length === pieces.length) { toast('This is the whole video. Cut it first, then delete one piece.'); return; }
    if (!out.length) { edit(() => (picked.every(c => clipOf(c.id)) ? { type: 'delete', ids: [...ids] } : null)); return; }
    const line = out[0].start;
    if (!(await edit(() => (out.every(c => clipOf(c.id)) ? { type: 'extract', ranges: out.map(c => [c.start, c.end]) } : null)))) return;
    selected = null; all = new Set(); tl.setSelection(null); player.seek(Math.min(line, player.duration));
    const rest = picked.filter(c => !out.includes(c) && clipOf(c.id));
    if (rest.length) await edit({ type: 'delete', ids: rest.map(c => c.id) });
    drawPanel();
  }
  title.addEventListener('change', () => { if (title.value.trim() && title.value !== state.raw.title) edit({ type: 'title', title: title.value }); });
  title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur(); });

  // ---- beside the picture: the captions, or the picked clip ---------------------------------
  const row = (label, el) => h('label', { class: 'row' }, h('span', null, label), el);
  const number = (value, set, more = {}) => h('input', { type: 'number', step: 'any', value: String(value), ...more, onchange: e => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) set(v); } });
  const still = v => typeof v === 'number';
  const group = (...kids) => h('div', { class: 'group' }, ...kids);

  function drawCaptions() {
    const list = captions(), by = c => news?.ids.includes(c.id) && news.by;
    if (!list.length) { drawSteps(); return; }
    put(panel, h('div', { class: 'side-head' }, h('h2', null, 'Captions')),
      h('div', { class: 'captions' }, list.map(c => h('button', { class: 'caption', onclick: () => pick(c) }, h('time', null, shortTime(c.start)), h('span', null, c.text), by(c) ? h('span', { class: 'who' }, by(c)) : null))));
  }

  // Until the first caption is there, this place says how a clip is made. The step that comes next is the bright one.
  const STEPS = [['Cut where the part you do not want starts', 'Click the row of times to put the white line there, then press Cut here.'], ['Cut where it ends', 'Click the row of times there too, then press Cut here again.'],
    ['Take that part out', 'Click that piece in the timeline, then press Delete.'], ['Add your words', 'Press Add caption and type.'], ['Render', 'Press Render at the top. You get the finished video.']];
  function drawSteps() {
    const pieces = mainPieces(), whole = state?.media[pieces[0]?.src]?.probe?.duration;
    if (!pieces.length) { put(panel); return; }
    const jump = pieces.some((c, i) => i && (c.src !== pieces[i - 1].src || Math.abs((c.in || 0) - ((pieces[i - 1].in || 0) + pieces[i - 1].dur * (still(pieces[i - 1].speed) ? pieces[i - 1].speed : 1))) > 0.1));
    const shorter = whole && pieces.reduce((n, c) => n + c.dur, 0) < whole - 0.25;
    const next = jump || shorter ? 3 : Math.min(pieces.length, 3) - 1;
    put(panel, h('div', { class: 'side-head' }, h('h2', null, 'Make a clip')),
      h('ol', { class: 'steps' }, STEPS.map(([what, how], i) => h('li', { class: i === next ? 'next' : i < next ? 'past' : '', 'aria-current': i === next ? 'step' : null }, h('span', { class: 'n' }, i + 1), h('span', null, h('b', null, what), h('span', { class: 'how' }, how))))));
  }

  function drawPanel() {
    if (down && panel.matches(':hover') && panel.childElementCount) { later = true; return; }
    const c = selected && clipOf(selected);
    bin.disabled = !c; bin.classList.toggle('take-out', c?.type === 'video');
    if (!c) { drawCaptions(); return; }
    const W = player.comp.width, H = player.comp.height, r2 = v => Math.round(v * 100) / 100, isText = c.type === 'text', seen = ['text', 'image', 'video'].includes(c.type);
    const kind = c.type === 'audio' ? 'Sound' : c.type === 'image' ? 'Picture' : KIND[c.type]?.name === 'Picture' ? 'Video' : KIND[c.type]?.name || 'Clip';
    const first = [], rest = [];
    if (isText) {
      const s = c.style, set = o => edit({ type: 'setText', id: c.id, ...o });
      // The picture shows the words while they are typed; they are saved when the field is left.
      const showWords = words => { if (c.words) return; c.text = words; delete c._layout; player.requestDraw(); };
      const all = c.start < 0.05 && c.end > player.duration - 0.05;
      first.push(group(h('textarea', { rows: 2, value: c.text, 'aria-label': 'Words', placeholder: 'Type your words', oninput: e => showWords(e.target.value),
        onchange: e => { if (e.target.value.trim()) set({ text: e.target.value }); else { e.target.value = e.target.saved; showWords(e.target.saved); } } }),
        h('p', { class: 'quiet' }, 'Drag the words in the picture to move them.'),
        all ? null : btn('text', 'Show it the whole video', () => wholeVideo(c.id))),
        group(row('Size', number(r2(s.size), v => set({ size: v }), { min: 8, max: 1000 })),
          row('Color', h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(s.fill) ? s.fill : '#ffffff', onchange: e => set({ fill: e.target.value }) })),
          row('Outline', h('span', { class: 'two' }, h('input', { type: 'color', 'aria-label': 'Outline color', value: /^#[0-9a-f]{6}$/i.test(s.stroke) ? s.stroke : '#000000', onchange: e => set({ stroke: e.target.value }) }), number(r2(s.strokeWidth), v => set({ strokeWidth: v, ...(s.stroke ? {} : { stroke: '#000000' }) }), { min: 0, max: 100, 'aria-label': 'Outline width' })))));
      rest.push(group(row('Weight', h('select', { onchange: e => set({ weight: Number(e.target.value) }) }, [[400, 'Normal'], [600, 'Half bold'], [800, 'Bold']].map(([v, n]) => h('option', { value: v, selected: Number(s.weight) === v }, n)))),
        row('All capitals', h('input', { type: 'checkbox', checked: !!s.uppercase, onchange: e => set({ uppercase: e.target.checked }) }))));
    }
    if (c.type === 'audio' || (c.type === 'video' && c.audio)) {
      const set = o => edit({ type: 'clipSound', id: c.id, ...o }), g = still(c.gain) ? c.gain : 0, say = h('output', null, `${r2(g)} dB`);
      first.push(group(row('Loudness', h('span', { class: 'two' }, h('input', { type: 'range', min: -40, max: 12, step: 0.5, value: String(g), oninput: e => { say.textContent = `${e.target.value} dB`; }, onchange: e => set({ gain: e.target.valueAsNumber }) }), say))));
      rest.push(group(row('Sound fades in', number(r2(c.fadeIn), v => set({ fadeIn: v }), { min: 0, step: 0.1 })), row('Sound fades out', number(r2(c.fadeOut), v => set({ fadeOut: v }), { min: 0, step: 0.1 }))));
    }
    const time = [row('Starts at', number(r2(c.start), v => edit({ type: 'move', ids: [c.id], by: v - c.start }), { min: 0, step: 0.1 })),
      row('Ends at', number(r2(c.end), v => edit({ type: 'trim', id: c.id, edge: 'end', at: v }), { min: 0, step: 0.1 }))];
    if (['video', 'audio'].includes(c.type) && !c.loop) {
      const sp = c.type === 'audio' ? c.rate : c.speed;
      if (still(sp) && sp !== 0) time.push(row('Speed', number(r2(Math.abs(sp)), v => edit({ type: 'setSpeed', id: c.id, speed: v }), { min: 0.1, max: 10, step: 0.1 })));
    }
    first.push(group(...time));
    if (seen) {
      const set = o => edit({ type: 'setPlace', id: c.id, ...o }), fade = o => edit({ type: 'setFade', id: c.id, ...o });
      rest.push(group(row('From the left', number(r2(still(c.x) ? c.x : W / 2), v => set({ x: v }))), row('From the top', number(r2(still(c.y) ? c.y : H / 2), v => set({ y: v }))),
        row('Scale', number(r2(still(c.scale) ? c.scale : 1), v => set({ scale: v }), { min: 0.01, max: 20, step: 0.05 }))),
        group(row('Fades in', number(r2(c.enter?.type === 'fade' ? c.enter.dur : 0), v => fade({ in: v }), { min: 0, step: 0.1 })), row('Fades out', number(r2(c.exit?.type === 'fade' ? c.exit.dur : 0), v => fade({ out: v }), { min: 0, step: 0.1 }))));
    }
    put(panel, h('div', { class: 'side-head' }, h('h2', { title: c.label }, isText || !c.label ? kind : c.label),
      btn('close', 'Done with this clip', () => { selected = null; all = new Set(); tl.setSelection(null); drawPanel(); }, { class: 'plain', text: false })),
      h('div', { class: 'groups' }, first),
      h('details', { open: opened.has(c.type), ontoggle: e => { if (e.target.open) opened.add(c.type); else opened.delete(c.type); } }, h('summary', null, 'More settings'), h('div', { class: 'groups' }, rest)));
    for (const e of panel.querySelectorAll('textarea, input')) e.saved = e.value;
  }

  // A click on a caption in the picture picks it; dragging moves the picked caption or picture.
  canvas.addEventListener('pointerdown', e => {
    if (e.button || !player.comp) return;
    const t = player.time, box = canvas.getBoundingClientRect(), k = player.comp.width / box.width, W = player.comp.width, H = player.comp.height;
    let c = selected && clipOf(selected);
    if (!c || !['text', 'image'].includes(c.type) || t < c.start || t >= c.end) {
      const y = (e.clientY - box.top) * k, tall = x => x._layout?.pages?.[0]?.blockH || x.style.size * 1.2 * String(x.text).split('\n').length;
      c = captions().filter(x => t >= x.start && t < x.end && Math.abs((still(x.y) ? x.y : H / 2) + (0.5 - (x.anchor?.[1] ?? 0.5)) * tall(x) - y) < tall(x) / 2 + x.style.size * 0.25).pop();
      if (!c) return;
      pick(c);
    }
    const x0 = still(c.x) ? c.x : W / 2, y0 = still(c.y) ? c.y : H / 2;
    let x = x0, y = y0;
    canvas.setPointerCapture(e.pointerId);
    const move = m => {
      x = Math.round(x0 + (m.clientX - e.clientX) * k); y = Math.round(y0 + (m.clientY - e.clientY) * k);
      if (Math.abs(x - W / 2) < 14) x = Math.round(W / 2);            // the middle holds a little
      c.x = x; c.y = y; player.requestDraw();
    };
    const end = ev => {
      canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', end); canvas.removeEventListener('pointercancel', end);
      if (ev.type === 'pointerup' && (x !== x0 || y !== y0)) edit({ type: 'setPlace', id: c.id, x, y });
      else { c.x = x0; c.y = y0; player.requestDraw(); }
    };
    canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  });

  const keys = e => {
    if (document.querySelector('dialog[open]')) return;
    const typing = e.target.closest?.('textarea, select, input:not([type=range]):not([type=checkbox]):not([type=color])');
    if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 'z') { e.preventDefault(); step(e.shiftKey ? 'redo' : 'undo'); return; }
    if (e.ctrlKey && k === 'y') { e.preventDefault(); step('redo'); return; }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const act = { ' ': () => player.toggle(), s: cutHere, delete: remove, backspace: remove,
      arrowleft: () => player.step(e.shiftKey ? -10 : -1), arrowright: () => player.step(e.shiftKey ? 10 : 1), home: () => player.seek(0), end: () => player.seek(player.duration) }[k];
    if (act) { e.preventDefault(); act(); }
  };
  const resized = () => { if (player.comp) fitRows(); };
  const noDrops = takeDrops(file => addFile('', [], file), 'Press Add sound, or More and then Add a video or picture.');
  addEventListener('keydown', keys); addEventListener('resize', resized);
  tl.setEdit('move'); drawPanel();
  api(`projects/${id}`).then(show).catch(e => { erased = e.status === 404; toast(e.message, true); leave(); });

  return { player, destroy() {
    if (!erased && !player.playing) keepPicture(id, canvas);
    gone = true; clearTimeout(watching); clearTimeout(keeping);
    for (const k of ['pointerdown', 'pointerup', 'pointercancel']) removeEventListener(k, press, true);
    removeEventListener('keydown', keys); removeEventListener('resize', resized); noDrops(); letGo();
    render.destroy(); moreBox.destroy();
    player.pause(true); player.suspended = true; for (const s of [...player.videos.values()]) player.releaseSlot(s);
    tl.destroy(); clear(root);
  } };
}
