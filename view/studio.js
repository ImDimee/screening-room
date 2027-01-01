// The editing page of version 2: tools on the left, the picture, the picked clip, the chat box, and the timeline under all of it.
// Every change goes through send(), one after the other, and each one can be undone.
import { h, put, clear, icon, toast, hideToast, fmtTime, readTime, clamp, pop, holdPage } from './ui.js';
import { api, local } from './api.js';
import { pickFile } from './start-view.js';
import { droppedFiles, pickFiles } from '../local/files.js';
import { batchAuthor, batchStorage, turnOf, through, batchEdit } from './many.js';
import { parts } from '../local/parts.js';
import { TimelineView, waveChanged } from './timeline.js';
import { FilmStrip } from './film-strip.js';
import { shuttle } from './shuttle.js';
import { levels } from './levels.js';
import { changesBetween } from './changes.js';
import { renderBox } from './render-box.js';
import { keepPicture } from './pictures.js';
import { canSplit } from '../core/edit.js';
import { Player } from '../core/player.js';
import { partners } from '../core/more-ops.js';
import { goesAlong } from '../core/follow.js';
import { makeShort } from './camera.js';
import { settings, commands, layout, openSettings, openCommands } from '../settings/settings.js';
import { mountChat } from '../ai/chat.js';
import { toolRail } from './tools.js';
import { inspector } from './inspector.js';
import { catchPlace, dragHelp, movesAll, newCaption, onLine, restyle, valueAt } from './captions.js';
import { Renderer } from '../core/draw.js';
let toldAll = false;                                   // dragging one caption moves all of them: said once

const btn = (ic, label, onclick, more = {}) => h('button', { class: `btn ${more.class || ''}`, type: 'button', title: more.title || label, 'aria-label': label, onclick }, ic ? icon(ic) : null, more.text === false ? null : label);
const still = v => typeof v === 'number';
let copied = null;                                    // what Ctrl+C took, also for another project in this visit

export function studio(root, id, leave) {
  let state = null, selected = null, all = new Set(), busy = false, gone = false, erased = false, fitted = false, news = null, newsFrom = null, aim = null, marks = [null, null];
  const canvas = h('canvas', { class: 'screen' }), over = h('div', { class: 'over' }), player = new Player(canvas);
  const title = h('input', { class: 'title', 'aria-label': 'Project name', maxlength: 120, spellcheck: false });
  const undo = btn('undo', 'Undo', () => step('undo'), { class: 'plain', text: false }), redo = btn('redo', 'Redo', () => step('redo'), { class: 'plain', text: false });
  const playBtn = h('button', { class: 'btn go', type: 'button', title: 'Play or pause (Space)', 'aria-label': 'Play or pause', onclick: () => shut.toggle() }, icon('play', 18));
  const fast = h('span', { class: 'fast', role: 'status' }), shut = shuttle(player, v => put(fast, v ? (v < 0 ? `Backwards ${-v}x` : `${v}x`) : null));
  const timeNow = h('b'), timeAll = h('span'), timeButton = h('button', { class: 'now', type: 'button', title: 'Click to type a time, like 0:06', onclick: () => typeTime() }, timeNow), clock = h('span', { class: 'clock' }, timeButton, timeAll, fast);
  const volume = h('input', { type: 'range', min: 0, max: 100, value: 100, title: 'How loud it plays here', 'aria-label': 'How loud it plays here', oninput: e => player.setVolume(e.target.value / 100) });
  const speed = h('select', { title: 'Speed of the preview', 'aria-label': 'Speed of the preview', onchange: e => { player.setRate(Number(e.target.value)); shut.chosen(); } }, [0.25, 0.5, 1, 1.5, 2, 4].map(v => h('option', { value: v, selected: v === 1 }, `${v}x`)));
  const problems = h('div', { class: 'problems', hidden: true }), line = h('div', { class: 'news', role: 'status' }), panel = h('aside', { class: 'panel', 'aria-label': 'The picked clip' });
  const rail = h('nav', { class: 'rail', 'aria-label': 'Tools' }), side = h('aside', { class: 'side', 'aria-label': 'Tool', hidden: true }), chat = h('div', { id: 'ai-chat' }), tlRoot = h('div', { class: 'tl' });
  const zoom = h('input', { type: 'range', min: 0, max: 1000, value: 0, title: 'Zoom the timeline (Ctrl and scroll)', 'aria-label': 'Zoom the timeline' });
  const bin = btn('bin', 'Delete', () => remove(), { title: 'Delete closes gaps left in the main video across all rows. Shift+Delete keeps the gap. Deleting just a caption leaves the timing alone.' }), snapBtn = btn('magnet', 'Snap', () => settings.set('snap', !settings.get('snap')), { class: 'plain', text: false, title: 'Clips snap together (Shift+N)' });
  const moveBtn = btn('move', 'Pick', () => tool('move'), { class: 'plain', text: false, title: 'Pick and move clips (V)' }), cutBtn = btn('cut', 'Knife', () => tool('cut'), { class: 'plain', text: false, title: 'Knife: every click cuts (C)' });
  const dup = btn('copy', 'Duplicate', () => duplicate(), { class: 'plain', text: false, title: 'Duplicate the picked clips (Ctrl+D)' }), loopBtn = btn('loop', 'Loop', () => loopPicked(), { class: 'plain', text: false, title: 'Play the picked clip again and again (Shift+L)' }), safeBtn = btn('grid', 'Safe area', () => safe(), { class: 'plain', text: false, title: 'Show where phones put buttons over the picture (F2)' });
  const lostFiles = () => Object.values(state?.media || {}).filter(m => m.lost).map(m => m.name);
  const cutHow = h('p', { class: 'cut-how' }, 'Take a piece out: press Cut here at its start and at its end, click the piece, press Delete.');
  const render = renderBox(id, () => player.comp, () => state?.sig, async () => {
    player.pause();
    if (ctx.commitWord && !await ctx.commitWord()) throw new Error('Check the caption correction before you save the video.');
    // A rejection that finished before Render was pressed still matters once.
    for (let last; last !== queue;) {
      last = queue;
      if (!await last && refusedRender !== last) {
        refusedRender = last;
        throw new Error('Your last edit was not saved. Check the cut before you save the video.');
      }
    }
  }, { lost: lostFiles, open: () => reopen() });
  const notSaved = h('div', { class: 'not-saved', role: 'status', hidden: true });
  const picture = h('div', { class: 'picture' }, canvas, over);
  const page = h('div', { class: 'edit studio' },
    h('header', { class: 'top' }, btn('left', 'Projects', () => goBack(), { class: 'plain' }), title, notSaved, line, undo, redo, btn('find', 'Find anything', () => openCommands(), { class: 'plain', text: false, title: 'Find any button or tool (Ctrl+P)' }), btn('gear', 'Settings', () => openSettings(), { class: 'plain', text: false }), render.button),
    problems, rail, side,
    h('section', { class: 'stage' }, picture, h('div', { class: 'play' }, h('span', { class: 'play-side' }, clock), h('span', { class: 'play-main' }, btn('start', 'To the start', () => player.seek(0), { text: false, class: 'plain', title: 'To the start (Home)' }), btn('back1', 'One picture back', () => player.step(-1), { text: false, class: 'plain' }), playBtn, btn('fwd1', 'One picture forward', () => player.step(1), { text: false, class: 'plain' }), btn('end', 'To the end', () => player.seek(player.duration), { text: false, class: 'plain', title: 'To the end (End)' })),
      h('span', { class: 'play-side right' }, speed, loopBtn, safeBtn, icon('sound'), volume, btn('full', 'Full screen', () => full(), { class: 'plain', text: false, title: 'Full screen (F)' })))),
    h('div', { class: 'right' }, panel, chat),
    h('div', { class: 'tlbar' }, h('div', { class: 'tools' }, moveBtn, cutBtn, h('span', { class: 'sep' }), btn('cut', 'Cut here', cutHere, { title: 'Cut at the white line (S)' }), bin, dup, h('span', { class: 'sep' }), btn('text', 'Add caption', addCaption, { title: 'Add at the white line or just after any captions there' }), btn('music', 'Add sound', () => addFiles(['audio']))),
      cutHow, h('div', { class: 'view' }, snapBtn, btn('minus', 'Smaller', () => zoomBy(0.7), { class: 'plain', text: false }), zoom, btn('plus', 'Bigger', () => zoomBy(1.4), { class: 'plain', text: false }), btn(null, 'Fit', () => tl.fit(), { class: 'plain', title: 'Show the whole video (0)' }))),
    tlRoot);
  put(root, page);

  const track = tid => player.comp.tracks.find(t => t.id === tid), clips = () => player.comp?.tracks.flatMap(t => t.clips) || [], known = { comp: null, ids: new Map() }, clipOf = cid => { if (known.comp !== player.comp) { known.comp = player.comp; known.ids = new Map(); for (const c of clips()) if (!known.ids.has(c.id)) known.ids.set(c.id, c); } return known.ids.get(cid) || null; }, rawOf = cid => { for (const t of state?.raw.tracks || []) { const c = t.clips.find(x => String(x.id) === String(cid)); if (c) return c; } return null; };
  const media = src => state?.media[src];
  /** The row the video itself is on, and its pieces. Videos laid over it are on other rows. */
  const mainPieces = () => (player.comp?.tracks || []).find(t => !t.isAudio && t.clips.some(c => c.type === 'video' && rawOf(c.id)?.part !== 'face'))?.clips.filter(c => c.type === 'video').sort((a, b) => a.start - b.start) || [];
  const captions = () => clips().filter(c => c.type === 'text').sort((a, b) => a.start - b.start).map(c => Object.assign(Object.create(c), { part: rawOf(c.id)?.part }));

  const tl = new TimelineView(tlRoot, {
    select: (cid, set) => { selected = cid; all = set ? new Set(set) : new Set(cid ? [cid] : []); picked(); },
    seek: t => player.seek(typeof t === 'object' ? t.scrubTime : t),
    openClip: () => panel.querySelector('textarea, input')?.focus(),
    toggleMute: tid => edit({ type: 'trackSet', track: tid, muted: !track(tid).muted }), toggleHidden: tid => edit({ type: 'trackSet', track: tid, hidden: !track(tid).hidden }),
    toggleSolo: tid => { const s = new Set(player.mix.solo); if (s.has(tid)) s.delete(tid); else s.add(tid); const mix = { muted: new Set(), solo: s }; player.setMix(mix); tl.setMix(mix); },
    zoomChanged: (pps, min, max) => { range = [min, max]; zoom.value = max > min ? 1000 * Math.log(pps / min) / Math.log(max / min) : 0; },
    rename: (tid, name) => edit({ type: 'trackSet', track: tid, name }, { keep: true }),
    note: (t, words) => edit(words ? { type: 'setMarker', at: t, label: words } : { type: 'deleteMarker', at: t }, { keep: true }),
    // What moves along with these clips: the other half of the recording, and the captions and sounds that belong to it.
    together: ids => { const both = partners(state.raw, ids), on = mainPieces().filter(c => both.includes(c.id)); return [...both, ...clips().filter(c => goesAlong(rawOf(c.id)) && on.some(p => (c.start + c.end) / 2 >= p.start && (c.start + c.end) / 2 < p.end)).map(c => c.id)]; },
    editOp: op => edit(op), mediaInfo: src => { const m = media(src); return m && m.exists ? { exists: true, ...m.probe } : null; },
  });
  const meter = levels(player); tlRoot.append(meter.el);
  // Small pictures along the videos and exact waves are extras: they wait while something plays, moves or renders.
  let moved = 0;
  tl.setFilm(new FilmStrip({ url: src => media(src)?.url || null, busy: () => (player.playing ? 'plays' : render.working?.() ? 'plays' : performance.now() - moved < 350), ready: () => tl.paintSoon() }));
  tl.detail = (cid, a, b) => { if (!player.playing && performance.now() - moved > 350) player.store?.detail(cid, a, b); };
  let range = [1, 900];
  zoom.addEventListener('input', () => { const [a, b] = range; tl.setZoom(a * Math.pow(b / a, zoom.value / 1000)); });
  const zoomBy = k => tl.setZoom(clamp(tl.pps * k, range[0], range[1]));
  const tool = m => { tl.setEdit(m); moveBtn.classList.toggle('on', m === 'move'); cutBtn.classList.toggle('on', m === 'cut'); };
  // Timeline drags prevent the default focus change. Commit Words before picking another clip.
  tlRoot.addEventListener('pointerdown', () => panel.querySelector('textarea:focus')?.blur(), true);
  // A plain click on a piece picks it and also brings the white line there.
  let pressed = null;
  tlRoot.addEventListener('pointerdown', e => { pressed = !e.button && !e.shiftKey && !e.ctrlKey && tl.edit === 'move' && e.target.closest?.('.tl-clip') ? [e.clientX, e.clientY] : null; }, true);
  tlRoot.addEventListener('pointerup', e => { if (pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) < 4) player.seek(clamp(tl.timeAt(e.clientX), 0, player.duration)); pressed = null; }, true);

  // ---- picking -------------------------------------------------------------------------
  const tell = new Map(['change', 'time', 'select', 'parts'].map(key => [key, new Set()])), shout = (what, ...a) => { for (const fn of tell.get(what)) try { fn(...a); } catch (e) { console.error(e); } };
  function picked() { tl.setSelection(selected, all); bin.disabled = dup.disabled = !all.size; drawPanel(); rails.refresh(); drawOver(); shout('select', [...all]); }
  const letGo = () => { selected = null; all = new Set(); picked(); };
  const pick = c => { selected = c.id; all = new Set([c.id]); tl.reveal(c.start); if (player.time < c.start || player.time >= c.end) player.seek(Math.min(c.start + c.dur / 2, c.start + 0.5)); picked(); };

  // ---- the clock and the picture ----------------------------------------------------------
  const showClock = t => { timeNow.textContent = fmtTime(t); timeAll.textContent = fmtTime(player.duration); };
  function typeTime() {
    player.pause();
    const field = h('input', { class: 'now', 'aria-label': 'Go to this time', value: fmtTime(player.time), spellcheck: false, autocomplete: 'off' }); let done = false;
    const leaveIt = go => {
      if (done) return;
      done = true;
      const text = field.value.trim(), t = go ? readTime(text) : null;
      field.replaceWith(timeButton);
      if (t == null) { if (go) toast('Type a time like 0:06', true); return; }
      // The clock truncates frame starts to hundredths. Restore that frame for its displayed label.
      const fps = player.comp.fps, start = Math.ceil(t * fps - 1e-6) / fps;
      player.seek(clamp(fmtTime(start) === text ? start : t, 0, player.duration));
    };
    field.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leaveIt(e.key === 'Enter'); } });
    field.addEventListener('blur', () => leaveIt(true)); timeButton.replaceWith(field); field.focus(); field.select();
  }
  let keeping = 0;
  const whole = () => !Object.values(state?.media || {}).some(m => m.lost);      // without its files the picture would be black
  const keepSoon = () => { clearTimeout(keeping); keeping = setTimeout(() => { if (!gone && !erased && !player.playing && whole()) keepPicture(id, canvas); }, 1500); };
  function fit() {
    if (!player.comp) return;
    const { width, height } = player.comp, bw = picture.clientWidth, bh = picture.clientHeight, k = Math.min(bw / width, bh / height); if (!(k > 0)) { for (const el of [canvas, over]) Object.assign(el.style, { width: '0px', height: '0px' }); return; }      // no room: nothing of the last size stays over the buttons
    const w = Math.floor(width * k), hh = Math.floor(height * k), at = { width: `${w}px`, height: `${hh}px`, left: `${Math.round((bw - w) / 2)}px`, top: `${Math.round((bh - hh) / 2)}px` };
    Object.assign(canvas.style, at); Object.assign(over.style, at);
    if (!settings.get('timelineHeight')) tlRoot.style.height = `${clamp(tl.neededHeight(), 150, Math.round(innerHeight * 0.36))}px`;
  }
  const eye = new ResizeObserver(fit); eye.observe(picture);
  let safeOn = false;
  const safe = () => { safeOn = !safeOn; safeBtn.classList.toggle('on', safeOn); drawOver(); };
  const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else page.querySelector('.stage').requestFullscreen?.().catch(() => toast('This browser does not allow full screen here.', true)); };

  /** The frame around the picked text, picture or video, with corners for its size. */
  function drawOver() {
    if (gone || !player.comp) return;
    const tall = player.comp.height > player.comp.width, kids = [];
    if (safeOn) kids.push(h('i', { class: 'safe', style: tall ? { inset: '11% 11% 20% 11%' } : { inset: '5%' } }));
    if (aim) kids.push(h('div', { class: 'aim' }, 'Click where it should zoom in. Esc stops.'));
    const c = selected && !player.playing && clipOf(selected), t = player.time, b = c && t >= c.start && t < c.end && !rawOf(c.id)?.link && !rawOf(c.id)?.part?.match(/bar|line|face/) ? boxOf(c) : null;
    if (b) { const W = player.comp.width, H = player.comp.height, p = v => `${v * 100}%`; kids.push(h('div', { class: 'grip', style: { left: p(b.x / W), top: p(b.y / H), width: p(b.w / W), height: p(b.h / H) } }, ['nw', 'ne', 'sw', 'se'].map(k => h('i', { class: k, dataset: { corner: k } })))); }
    if (b && held?.id === c.id) kids.unshift(...dragHelp(ctx, b, held.place).filter(Boolean));
    put(over, kids);
  }
  let held = null; const smalls = [null, null];       // the caption being dragged now; the small pictures the panels show
  /** The picture at the white line without any words, small, for the panels; `plain` leaves the look off too. Null while the video has no picture yet. */
  function stillPicture(plain = false) {
    const comp = player.comp; if (!comp || gone) return null;
    const frame = clamp(Math.floor(player.time * comp.fps + 1e-6), 0, comp.frames - 1), key = `${state?.sig} ${frame}`, which = plain ? 1 : 0; if (smalls[which]?.key === key) return smalls[which].canvas;
    const bare = { ...comp, tracks: comp.tracks.map(t => ({ ...t, clips: t.clips.filter(x => x.type !== 'text' && x.type !== 'fx').map(x => (plain && x.filter ? { ...x, filter: null } : x)) })) }, one = document.createElement('canvas'), draw = new Renderer(one, player.renderer.res);
    draw.setComp(bare, 360 / Math.max(comp.width, comp.height)); if (draw.activeVideoClips(frame).some(x => !draw.res.video(x))) return null;
    draw.draw(frame); smalls[which] = { key, canvas: one }; return one;
  }
  /** Where a clip is on the picture now, without its turn. */
  function boxOf(c) {
    const W = player.comp.width, H = player.comp.height, r = rawOf(c.id); if (!r) return null;
    const val = (k, or) => { const v = r[k]; if (still(v)) return v; if (Array.isArray(v)) { const t = player.time - c.start; let last = v[0][1]; for (let i = 0; i < v.length; i++) { if (t < v[i][0]) { if (!i) return v[0][1]; const p = v[i - 1]; return p[1] + (v[i][1] - p[1]) * (t - p[0]) / Math.max(1e-6, v[i][0] - p[0]); } last = v[i][1]; } return last; } return or; };
    const s = val('scale', 1), x = val('x', still(c.x) ? c.x : W / 2), y = val('y', still(c.y) ? c.y : H / 2);
    if (c.type === 'text') { const l = c._layout?.pages?.[0], hh = (l?.blockH || c.style.size * 1.2 * String(c.text).split('\n').length) * s, w = Math.min(W, (l?.blockW || l?.width || c.style.size * 0.56 * Math.max(...String(c.text).split('\n').map(q => q.length))) * s), ax = c.anchor?.[0] ?? 0.5, ay = c.anchor?.[1] ?? 0.5; return { x: x - w * ax, y: y - hh * ay, w, h: hh, s }; }
    if (!['image', 'video', 'shape'].includes(c.type)) return null;
    let w = val('w', W), hh = val('h', H); const probe = media(c.src)?.probe;
    if (r.fit === 'contain' && probe?.width) { const k = Math.min(w / probe.width, hh / probe.height); w = probe.width * k; hh = probe.height * k; }
    w *= s; hh *= s; return { x: x - w / 2, y: y - hh / 2, w, h: hh, s };
  }

  player.on('loaded', ok => {
    if (!ok) return;
    const shape = String(Math.round(player.comp.width / player.comp.height * 1000) / 1000); if (page.dataset.shape !== shape) { page.dataset.shape = shape; page.dispatchEvent(new Event('panel-empty')); }      // settings/layout.js places a tall video differently
    if (settings.get('quality') !== 1) player.renderer.setComp(player.comp, settings.get('quality'));
    tl.setComp(player.comp, news ? new Set(news.ids) : null); tl.setPeaks(cid => player.store?.peaks(cid) ?? null); tl.setMix(player.mix);
    all = new Set([...all].filter(clipOf)); if (selected && !clipOf(selected)) selected = [...all][0] || null;
    if (!fitted) { fitted = true; requestAnimationFrame(() => tl.fit()); }
    fit(); showClock(player.t); tl.setTime(player.t); picked(); drawNews(); keepSoon(); shout('change');
  }).on('audio', () => tl.setPeaks(cid => player.store?.peaks(cid) ?? null))
    .on('wave', w => { waveChanged(w); tl.paintSoon(); }).on('time', t => { moved = performance.now(); showClock(t); tl.setTime(t, player.playing); if (!player.playing) { keepSoon(); drawOver(); timePanel(); } shout('time', t); })
    .on('state', () => { put(playBtn, icon(player.playing ? 'pause' : 'play', 18)); loopBtn.classList.toggle('on', !!player.loop); tl.setLoop(player.loop); drawOver(); if (!player.playing) setTimeout(() => { if (!gone) tl.paintSoon(); }, 400); })
    .on('problems', drawProblems);
  // With keys on the picked clip its values follow the white line once it stands still.
  let timing = 0;
  const timePanel = () => { clearTimeout(timing); timing = setTimeout(() => { if (!gone && !erased && !player.playing && selected && ['x', 'y', 'scale', 'rotate', 'opacity'].some(k => Array.isArray(rawOf(selected)?.[k]))) drawPanel(); }, 160); };

  let refused = null, copies = [], accessNote = '';
  function drawProblems() {
    const lost = Object.values(state?.media || {}).filter(m => m.lost), bad = player.allProblems().filter(p => p.level === 'error' && !(lost.length && /not found|cannot be read|could not/i.test(p.msg))), making = copies.filter(c => c.problem || c.percent < 100);
    problems.hidden = !(bad.length || refused || making.length || lost.length);
    put(problems, lost.length ? [h('p', null, h('b', null, accessNote || 'Your browser asks before it reads your files again. '), `${lost.slice(0, 3).map(m => m.name).join(', ')}${lost.length > 3 ? ` and ${lost.length - 3} more` : ''}`), h('button', { class: 'btn main', type: 'button', onclick: reopen }, 'Open my files again')] : null,
      refused ? [h('p', { title: refused.problem }, 'Another program damaged this project. You still see the last good state.'), refused.canGoBack ? h('button', { class: 'btn', type: 'button', onclick: () => step('undo') }, 'Bring back the last good state') : null] : null,
      making.map(c => (c.problem ? h('p', null, c.problem) : h('p', null, `Your browser cannot play ${c.name}, so a playable copy is being made: ${c.percent}%. The saved video uses the original.`, h('progress', { max: 100, value: c.percent })))),
      bad.slice(0, 3).map(p => h('p', null, p.msg)), bad.length > 3 ? h('p', null, `and ${bad.length - 3} more`) : null);
  }
  async function reopen() {
    try { const next = await api.reopen(id); accessNote = next.denied ? next.say + ' ' : ''; if (!next.denied && next.say) toast(next.say, true); await show(next); drawProblems(); } catch (e) { toast(e.message, true); }
  }

  // One quiet line: who changed what. Who it was is only said when the project knows it.
  function drawNews() {
    if (!news) {
      const recovery = local && turnOf(id)?.recovery;
      if (recovery) put(line, h('span', { title:recovery }, recovery));
      else clear(line);
      return;
    }
    const showIt = () => { const c = news.ids.map(clipOf).filter(Boolean).sort((a, b) => (b.type === 'text') - (a.type === 'text') || a.start - b.start)[0]; if (c) pick(c); };
    put(line, h('span', { title: news.say }, `${news.by || 'Another program'} ${news.say}`), news.ids.length ? btn(null, 'Show it', showIt, { class: 'plain' }) : null, btn('close', 'Hide this line', () => { forget(); tl.setComp(player.comp); drawNews(); picked(); }, { class: 'plain', text: false }));
  }
  function forget() { news = newsFrom = null; }

  // ---- changes --------------------------------------------------------------------------
  async function show(next) {
    if (gone) return;
    if (!state && local && turnOf(id) && (next.undo || next.redo)) {
      through(id, { ok: false, says: 'Already edited. Check this project before saving it separately.' });
      return;
    }
    const naming = typingTitle();                      // a name that is being typed is never written over
    if (state?.unsaved && !next.unsaved) toast('Project saved.');
    state = next; render.changed?.(); damaged = 0; refused = null; if (!naming) title.value = next.raw.title || '';
    undo.disabled = next.undo == null; redo.disabled = next.redo == null;
    undo.title = next.undo ? `Undo: ${next.undo} (Ctrl+Z)` : 'Nothing to undo'; redo.title = next.redo ? `Redo: ${next.redo} (Ctrl+Y)` : 'Nothing to redo';
    if (local) batchStorage(id, next.unsaved);
    const u = next.unsaved; notSaved.hidden = !u;
    put(notSaved, u ? h('span', null, u.say) : null, u?.again ? btn(null, 'Try again', () => send('keep').then(ok => { if (ok && state.unsaved) toast('It still could not be saved.', true); }), { title: 'Try to save this project again' }) : null);
    if (local) batchEdit(id, next.sig);
    if (next.select) { selected = next.select[0] ?? null; all = new Set(next.select); }
    await player.load({ raw: next.raw, media: next.media });
  }
  async function showOutside(next) {
    const by = typeof next.by === 'string' && next.by.trim() ? next.by.trim().slice(0, 40) : null;
    if (!newsFrom || news?.by !== by) newsFrom = state.raw;
    const what = changesBetween(newsFrom, next.raw);
    if (what) news = { by, ...what }; else forget();
    await show(next);
  }
  let lastError = null;
  async function run(fn, quiet) {
    if (busy) return false;
    busy = true; lastError = null;
    try { const next = await fn(); if (!next) return true; forget(); await show(next); return true; }
    catch (e) { lastError = e.message; if (!quiet) toast(e.message, true); try { await show(await api(`projects/${id}`)); } catch {} return false; }
    finally { busy = false; }
  }
  // The version is the one on screen at the moment of the click, even if a newer one is just being shown.
  // A press while the one before is still being saved waits its turn; if that one fails, the later one is dropped.
  let chatFolded = false;
  let aiAsks = false;                                               // the own AI has a question open: its card needs the room of the first steps
  let refusedRender = null, showing = Promise.resolve(), queue = Promise.resolve(true), waiting = 0;
  const send = (what, op, more = {}) => {
    if (!state) return Promise.resolve(false);
    const { sig } = state, gestureWord = ctx.gestureWord, follows = waiting > 0; waiting++;
    const mine = queue.then(async before => {
      await showing;
      if (gone || (follows && !before) || (gestureWord && !await gestureWord)) return false;
      return run(async () => {
        if (more.expected && more.expected !== state.sig) throw Error('This project changed. Check it before trying again.');
        const now = typeof op === 'function' ? op() : op; if (op && !now) return null;
        if (ctx.replacingWords?.() && [now].flat().some(o => {
          const c = o?.id && rawOf(o.id);
          return c?.part === 'caption' && (c.made === 'words' || /^cap\d+$/.test(c.id)) && ['setWord','setText','moveWord'].includes(o.type);
        })) throw new Error('Wait for listening to finish before editing those words.');
        const next = await api(`projects/${id}/${what}`, { ...(now ? { op: now } : {}), ...(more.label ? { label: more.label } : {}), ...(more.by ? { by: more.by } : {}), sig: follows ? state.sig : sig });
        more.onSelect?.(next.select);
        const kind = Array.isArray(now) ? null : now?.type;
        if (kind === 'split') return { ...next, select: [], splitAt: now.at };
        if (more.keep || Array.isArray(now)) return { ...next, select: null };
        return next;
      }, more.quiet);
    }).finally(() => { waiting--; });
    queue = mine; return mine;
  };
  const edit = (op, more) => send('edit', op, more), step = which => { hideToast(); return send(which); };
  /** Back to the first page, after every change that is still waiting is saved. When one of them fails, the page stays so it can be seen. */
  let going = false, slow = 0;
  async function goBack() {
    if (going) return;
    going = true;
    try {
      if (ctx.commitWord && !await ctx.commitWord()) return;
      if (waiting) slow = setTimeout(() => toast('Saving your last change first.'), 600);
      for (let last, first = waiting > 0; last !== queue;) { last = queue; if (!(await last) && first && last === queue && lastError) return; }
      await showing;
    } finally { going = false; clearTimeout(slow); }
    if (!gone) leave();
  }

  // The same project may be changed from outside (another tab, a program): look every moment which version is there.
  let down = false, damaged = 0, watching = 0, later = false;
  const press = e => {
    down = e.type === 'pointerdown';
    if (down) delete ctx.gestureWord;
    else if (ctx.gestureWord) setTimeout(() => { if (!down) delete ctx.gestureWord; }, 0);
    if (!down && later) setTimeout(() => { if (later && !down && !gone) { later = false; drawPanel(); } }); };
  for (const k of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(k, press, true);
  let titleDirty = false;
  title.addEventListener('input', () => { titleDirty = true; });
  title.addEventListener('blur', () => { titleDirty = false; });
  const typingTitle = () => document.activeElement === title && !!state && (titleDirty || title.value !== (state.raw.title || ''));
  const typingHere = () => { const e = document.activeElement; return typingTitle() || !!tl.noteAt || panel.contains(e) && e.matches('textarea, input[type=number]') && e.value !== e.saved; };
  const typing = () => !!ctx.commitWord?.dirty() || typingHere();
  const letPage = holdPage(() => waiting > 0 || typing() || (!!state && title.value !== (state.raw.title || '')));
  async function watch() {
    if (gone) return;
    try {
      if (state && !busy && !waiting && !down && !typing()) {
        const v = await api(`projects/${id}/version`); if (gone) return;
        if (!v.busy && !busy && !waiting && !down && !typing()) {
          if (v.gone) { erased = true; toast('This project was deleted.', true); leave(); return; }
          damaged = v.problem ? damaged + 1 : 0; refused = damaged > 1 ? v : null; copies = v.copies || [];
          const ready = copies.length && copies.every(c => c.percent === 100) && Object.values(state.media).some(m => m.making);
          if (refused || copies.length) drawProblems();
          if (v.sig && (v.sig !== state.sig || ready)) { const outside = v.sig !== state.sig; showing = (async () => { const next = await api(`projects/${id}`); if (typing()) return; await (outside ? showOutside(next) : show(next)); })().catch(() => {}); await showing; }
        }
      }
    } catch {}
    if (!gone) watching = setTimeout(watch, 900);
  }
  watching = setTimeout(watch, 900);

  // ---- what the buttons do ----------------------------------------------------------------
  async function addCaption() {
    player.pause();
    const at = player.time;
    // Accept typing on the click itself. Resolve placement in the regular edit queue,
    // after earlier clicks, but always from the time this click saw.
    let cid;
    const draft = h('textarea', { rows: 1, 'aria-label': 'New caption', placeholder: 'Type your words' });
    draft.onblur = () => {
      const text = draft.value;
      if (text.trim()) edit(() => cid && { type: 'setText', id: cid, text }, { keep: true });
    };
    roomForVideo(false);
    put(panel, draft);
    const focus = field => {
      // A folded inspector can float over the picture without moving the Add button.
      if (page.classList.contains('no-panel')) {
        page.classList.add('caption-entry');
        field.addEventListener('blur', () => page.classList.remove('caption-entry'), { once: true });
      }
      field.focus();
    };
    focus(draft);
    const ok = await edit(() => newCaption(ctx, at), { label: 'Added a text', keep: true, onSelect: ids => { cid = ids[0]; } });
    if (gone || !draft.isConnected) return;
    const active = document.activeElement === draft;
    draft.onblur = null;
    draft.remove();
    if (!ok || !active || !cid) { drawPanel(); return; }
    pick(clipOf(cid));
    const words = panel.querySelector('textarea');
    if (!words) return;
    focus(words);
    if (!draft.value) { words.select(); return; }
    words.value = draft.value;
    words.setSelectionRange(draft.selectionStart, draft.selectionEnd);
    words.dispatchEvent(new Event('input'));
  }
  async function addText(style = {}) {
    player.pause();
    const { in: comes, text = 'Your words', ...rest } = style;
    if (!(await edit([{ type: 'addText', text, at: player.time, ...rest }, ...(comes ? [{ type: 'setAnimation', in: { type: comes, dur: 0.25 } }] : [])], { label: 'Added a text' }))) return;
    const c = captions().filter(x => x.text === text && Math.abs(x.start - player.time) < 0.6).pop(); if (!c) return;
    pick(clipOf(c.id)); const words = panel.querySelector('textarea'); words?.focus(); words?.select();
  }
  const add = async (src, o = {}, reveal = true) => {
    const ok = await edit({ type: 'addMedia', src, at: player.time, dur: settings.get('pictureSeconds'), ...o });
    const c = ok && reveal && !o.over && clipOf(selected);
    if (c?.type === 'video') { tl.reveal(c.start); player.seek(c.start); }
    return ok;
  };
  async function addFiles(kinds, files = null) {
    if (!files) player.pause();
    if (!files) { if (local) files = await pickFiles(kinds, true); else { const one = await pickFile('Add a file', kinds); files = one ? [one] : []; } }
    for (const f of files) if (!(await add(f, {}, f === files[files.length - 1]))) return;
  }
  /** Cuts the picked clips the line crosses, else the video itself, else whatever lies there. */
  function cutHere() {
    const at = player.comp ? player.onPicture(player.time) : 0, crossed = c => c && canSplit(c, at, player.comp.fps);
    return edit(() => {
      // A repeated press must not cut a different row after the first split clears selection.
      if (!all.size && state.splitAt === at) return null;
      const chosen = [...all].map(clipOf).filter(crossed), here = chosen.length ? chosen : mainPieces().filter(crossed);
      if (here.length) return { type: 'split', at, ids: here.map(c => c.id) };
      if (clips().some(crossed)) return { type: 'split', at };
      toast('Nothing to cut here. Put the white line inside a piece first.'); return null;
    });
  }
  /** A piece of the video goes with its time, on every row at once, so no gap is left, unless the gap is to stay. Anything else just goes. */
  async function remove(gap = 'close') {
    if (!all.size) { toast('Click a piece first, then press Delete.'); return; }
    const ids = [...all], both = new Set(partners(state.raw, ids)), out = mainPieces().filter(c => both.has(c.id));
    if (!(await edit(() => (ids.every(clipOf) ? { type: 'remove', ids, gap } : null)))) return;
    letGo(); if (out.length && gap !== 'keep') player.seek(Math.min(out[0].start, player.duration));
  }
  const duplicate = () => { if (all.size) edit({ type: 'duplicate', ids: [...all] }); else toast('Click a clip first.'); };
  function copy() {
    const list = [...all].map(cid => { const c = rawOf(cid), t = state.raw.tracks.find(x => x.clips.includes(c)); return c && { track: String(t.id), kind: t.kind, name: t.name, clip: { ...structuredClone(c), dur: clipOf(cid).dur, start: clipOf(cid).start } }; }).filter(Boolean);
    if (!list.length) { toast('Click a clip first.'); return; }
    copied = { id, list }; toast(list.length === 1 ? 'Copied. Ctrl+V puts it at the white line.' : `Copied ${list.length} clips. Ctrl+V puts them at the white line.`);
  }
  const paste = () => { if (!copied) return; if (copied.id !== id && copied.list.some(x => x.clip.src)) { toast('Only texts and shapes can go into another project. Add the video there first.', true); return; } edit({ type: 'paste', at: player.time, clips: copied.list }); };
  function loopPicked() {
    if (player.loop) { player.setLoop(null); return; }
    const c = selected && clipOf(selected), r = marks[0] != null && marks[1] > marks[0] ? marks : c ? [c.start, c.end] : [0, player.duration]; player.setLoop(r); if (player.time < r[0] || player.time > r[1]) player.seek(r[0]);
  }
  const toCut = way => { const t = player.time, edges = [...new Set([0, player.duration, ...clips().flatMap(c => [c.start, c.end])])].sort((a, b) => a - b), one = way > 0 ? edges.find(e => e > t + 0.01) : edges.reverse().find(e => e < t - 0.01); if (one != null) player.seek(Math.min(one, player.duration)); };
  const nudge = by => { if (all.size) edit({ type: 'move', ids: [...all], by: by / player.comp.fps }, { keep: true }); };
  const trimHere = edge => { const c = selected && clipOf(selected) || mainPieces().find(x => player.time > x.start && player.time < x.end); if (c && player.time > c.start && player.time < c.end) edit({ type: 'trim', id: c.id, edge, at: player.time }); };
  function zoomAt(amount) { player.pause(); aim = amount; drawOver(); over.classList.add('aiming'); }
  const stopAim = () => { aim = null; over.classList.remove('aiming'); drawOver(); };
  title.addEventListener('change', () => {
    const name = title.value;
    if (name.trim()) edit(() => name !== state.raw.title && { type: 'title', title: name });
  });
  title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur(); });

  // ---- beside the picture ----------------------------------------------------------------------
  const saveShort = local && typeof globalThis.showDirectoryPicker === 'function' ? 'Press Save video at the top, then Choose a folder and save.' : 'Press Save video at the top, then Save video in the box.';
  const SHORT = [['Make it upright', 'The length stays the same. Sides may be cut off. Switching layouts replaces the camera, bar and line.'], ['Put your words on it', 'Press Captions on the left, then Make captions from my voice. English for now. You can also type or paste them.'], ['Cut the quiet parts', 'Press Quick on the left, then Cut the quiet parts. Nobody is quiet for long? Go on.'], ['Save your video', saveShort]];
  const STEPS = [['Cut where the part you do not want starts', 'Click the row of times to put the white line there, then press Cut here.'], ['Cut where it ends', 'Put the white line there too, then press Cut here again.'], ['Take that part out', 'Click that piece in the timeline, then press Delete.'], ['Make it yours', 'Pick a tool on the left, or tell the chat box what you want.'], ['Save your video', 'Press Save video at the top, then choose where it goes.']];
  // With nothing to show beside the video, the video gets that room.
  const roomForVideo = yes => { const page = panel.closest('.edit'); if (page && page.classList.contains('nothing-picked') !== !!yes) { page.classList.toggle('nothing-picked', !!yes); panel.hidden = !!yes; page.dispatchEvent(new Event('panel-empty')); } };
  let clearFirst;
  function drawPanel() {
    if (down && panel.matches(':hover') && panel.childElementCount) { later = true; return; }
    // A transcript correction is outside this panel. Refresh Words when it saves.
    if (typingHere()) return;
    clearFirst?.(); clearFirst = null;
    const c = selected && clipOf(selected), top = panel.scrollTop; if (c || all.size > 1) roomForVideo(false);
    if (all.size > 1) {
      put(panel, h('div', { class: 'side-head' }, h('h2', null, `${all.size} clips picked`), btn('close', 'Let them go', letGo, { class: 'plain', text: false })), h('div', { class: 'group' }, btn('copy', 'Duplicate', duplicate), btn('bin', 'Delete', () => remove())), h('p', { class: 'quiet' }, 'Drag one of them and all move together. Looks on the left changes all of them.'));
    } else if (c) { inspector(ctx, c, panel); panel.scrollTop = top; }
    else {
      const pieces = mainPieces(), whole = media(pieces[0]?.src)?.probe?.duration, shorter = whole && pieces.reduce((n, x) => n + x.dur, 0) < whole - 0.25, cut = shorter || pieces.length > 1, wide = player.comp && player.comp.width > player.comp.height, words = captions().some(x => x.part === 'caption');
      // A clip that is short already has its own short way. Every step can be reached, the last one too.
      const isShort = whole && whole <= 60, steps = isShort ? SHORT : STEPS, next = isShort ? (wide ? 0 : !words ? 1 : cut ? 3 : 2) : !shorter ? Math.min(pieces.length, 3) - 1 : words || !wide ? 4 : 3, makes = isShort ? 0 : 3;
      const hidden = settings.get('hideSteps') || (aiAsks && !chatFolded && !settings.get('hideChat'));
      roomForVideo(!pieces.length || hidden); cutHow.hidden = !pieces.length || hidden;
      if (!pieces.length || (hidden && !(local && turnOf(id)))) { put(panel); return; }
      if (parts.formats?.FORMATS?.length && parts.first?.firstCut && parts.first.offered(id) && !cut && !words && pieces.length === 1 && clips().length === 1 && !pieces[0].in && pieces[0].speed === 1) {
        put(panel); clearFirst = parts.first.firstCut(ctx, panel); return;
      }
      put(panel, h('div', { class: 'side-head' }, h('h2', null, 'Your first clip'), btn('close', 'Close these steps', () => settings.set('hideSteps', true), { class: 'plain', text: false })), parts.first?.openFirst && parts.formats ? h('button', { class: 'btn wide', type: 'button', onclick: () => parts.first.openFirst(ctx) }, icon('spark'), 'Pick a format') : null, h('ol', { class: 'steps' }, steps.map(([what, how], i) => h('li', { class: i === next ? 'next' : i < next ? 'past' : '', 'aria-current': i === next ? 'step' : null }, h('span', { class: 'n', 'aria-label': i < next ? 'Done' : null }, i < next ? '✓' : i + 1), h('span', null, h('b', null, what), h('span', { class: 'how' }, how), i === makes && wide ? h('button', { class: `btn${i === next ? ' main' : ''}`, type: 'button', onclick: () => makeShort(ctx) }, 'Make a Short') : null)))));
      const tiny = pieces.filter(c => c.dur * tl.fitPps() < 3);
      if (tiny.length) panel.prepend(h('div', { class: 'group' }, h('b', null, 'Pick a short piece'),
        tiny.map(c => btn(null, `${fmtTime(c.start)} – ${fmtTime(c.end)}`, () => pick(c)))));
    }
  }

  const ctx = {
    wordInput() {
      undo.disabled = !ctx.commitWord?.dirty() && state?.undo == null;
      render.changed?.(!!ctx.commitWord?.dirty());
    },
    edit, pick, letGo, addText, addFiles, add, captions, zoomAt, raw: rawOf, redraw: () => { player.requestDraw(); drawOver(); }, still: stillPicture, part: name => clips().map(c => rawOf(c.id)).find(r => r?.part === name) || null, partClips: name => clips().filter(c => rawOf(c.id)?.part === name),
    size: () => ({ width: player.comp?.width || 1920, height: player.comp?.height || 1080, fps: player.comp?.fps || 30 }), has: part => clips().some(c => rawOf(c.id)?.part === part),
    files: () => Object.entries(state?.media || {}).map(([src, m]) => ({ src, name: m.name || src.split('/').pop(), file: m.file || (local ? null : m.exists ? src : null), kind: m.probe?.hasVideo ? 'video' : m.probe?.hasAudio ? 'audio' : 'image' })),
    pickedPictures: () => [...all].map(clipOf).filter(c => c && ['video', 'image'].includes(c.type)), pictures: () => { const p = ctx.pickedPictures(); return (p.length ? p : mainPieces()).map(c => rawOf(c.id)).filter(Boolean); },
    soundRows: () => (player.comp?.tracks || []).filter(t => t.isAudio || t.clips.some(c => c.type === 'video' && c.audio)),
    /** The piece whose beginning is the cut a transition would go on: the picked one, else the one nearest to the white line. */
    joint: () => { const p = mainPieces().slice(1), c = selected && p.find(x => x.id === selected); return c || p.sort((a, b) => Math.abs(a.start - player.time) - Math.abs(b.start - player.time))[0] || null; },
    show: (cid, by) => { const c = clipOf(cid); if (c) { player.seek(Math.max(0, c.start + by)); player.play(); } },
  };
  /** What the chat box and the smart tools may use. */
  const editor = ctx.editor = {
    parts, openFirst: () => parts.first?.openFirst?.(ctx),
    signature: () => state?.sig,
    applyPlan: async (format, input, expected) => {
      // A container can have readable metadata even when its picture will not play.
      if (mainPieces().some(c => player.videos.get(c.id)?.el.error))
        return { ok: false, error: 'This browser cannot play the picture in this video. Try another video.' };
      const ops = await format.plan(input);
      if (!Array.isArray(ops) || !ops.length) return { ok: false, error: 'No changes to make.' };
      if (expected && expected !== state.sig) return { ok: false, error: 'This project changed while preparing the cut. Check it before trying again.' };
      const result = await editor.edit(ops, { label: format.name, expected, by: local ? batchAuthor(id) : null });
      return { ...result, sig: state.sig };
    },
    id, project: () => (state ? structuredClone(state.raw) : null), get comp() { return player.comp; }, duration: () => player.duration, size: ctx.size, time: () => player.time,
    seek: t => player.seek(clamp(t, 0, player.duration)), play: () => player.play(), pause: () => player.pause(), selection: () => [...all], select: ids => { all = new Set(ids.filter(clipOf)); selected = [...all][0] || null; picked(); },
    mainClips: () => mainPieces().map(c => ({ id: c.id, src: c.src, start: c.start, dur: c.dur, in: c.in || 0, speed: still(c.speed) ? c.speed : 1, audio: c.audio })), file: src => media(src)?.file || null, info: src => { const m = media(src); return m ? { name: m.name, size: m.size, exists: !!m.exists, ...m.probe } : null; },
    edit: async (ops, more = {}) => { const before = new Set(clips().map(c => c.id)), ok = await edit(ops, { ...more, quiet: true }); return ok ? { ok: true, ids: clips().map(c => c.id).filter(x => !before.has(x)) } : { ok: false, error: lastError || 'That could not be done.' }; },
    undo: () => step('undo'), redo: () => step('redo'), on: (what, fn) => { tell.get(what)?.add(fn); return () => tell.get(what)?.delete(fn); },
  };
  const install = btn(null, 'Install editor', async () => {
    try { await parts.app.install(); }
    catch { toast('The app could not be installed.', true); }
    refreshParts();
  });
  function refreshParts() {
    const app = parts.app;
    if (app?.canInstall?.() && !app.isApp?.()) render.button.before(install);
    else install.remove();
    shout('parts', parts);
    if (state && !gone && !clearFirst) drawPanel();
  }
  const rails = toolRail(rail, side, ctx);
  for (const event of ['editor-parts', 'appchange', 'beforeinstallprompt', 'appinstalled']) addEventListener(event, refreshParts);
  refreshParts();

  // ---- the hand on the picture: pick, move, size, and the place of a zoom ----------------------------------
  const spot = e => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * player.comp.width, (e.clientY - b.top) / b.height * player.comp.height]; };
  picture.addEventListener('pointerdown', e => {
    if (e.button || !player.comp) return;
    const [px, py] = spot(e), W = player.comp.width, H = player.comp.height, t = player.time, live = c => t >= c.start && t < c.end;
    if (aim) { const a = aim; stopAim(); edit({ type: 'addZoom', at: t, x: clamp(px / W, 0, 1), y: clamp(py / H, 0, 1), amount: a, dur: 2 }).then(ok => { if (ok) { player.seek(t); toast('Added a zoom at the white line. Pick it to change how close it goes.'); } }); return; }
    const corner = e.target.dataset?.corner, inside = c => { const b = boxOf(c); return b && px > b.x - 12 && px < b.x + b.w + 12 && py > b.y - 12 && py < b.y + b.h + 12; };
    let c = selected && clipOf(selected);
    if (!corner) {
      const list = player.comp.tracks.filter(x => !x.isAudio && !x.hidden).flatMap(x => x.clips).filter(x => ['text', 'image', 'video', 'shape'].includes(x.type) && live(x) && !rawOf(x.id)?.part?.match(/bar|line/) && inside(x)), top = list.pop();
      if (!c || !live(c) || !inside(c) || (top?.type === 'text' && c.type !== 'text')) { if (!top) { letGo(); return; } if (top.id !== selected) { selected = top.id; all = new Set([top.id]); picked(); } c = clipOf(top.id); }
    }
    const r = rawOf(c.id), main = mainPieces(); if (!r || r.link || !corner && main.some(x => x.id === c.id) && !still(r.scale) && !still(r.x)) return;     // the video itself is not pulled away by accident
    const box = boxOf(c); if (!box) return;
    player.pause();
    const now = { x: c.x, y: c.y, scale: c.scale }, rides = r.follow === 'line';      // a caption that goes with the moving line may be taken off it
    const x0 = valueAt(c.x, t - c.start) ?? W / 2, y0 = valueAt(c.y, t - c.start) ?? H / 2, s0 = box?.s || 1, cx = box.x + box.w / 2, cy = box.y + box.h / 2, far = Math.max(8, Math.hypot(px - cx, py - cy)), keyed = ['x', 'y', 'scale'].filter(k => Array.isArray(r[k]) && !(k === 'y' && rides)); let x = x0, y = y0, s = s0, moved = false;
    if (keyed.length) { toast('Edit this movement in the clip panel.'); return; }
    picture.setPointerCapture(e.pointerId);
    const move = m => {
      const [mx, my] = spot(m); if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 3) return; moved = true;
      if (corner) { s = clamp(Math.round(s0 * Math.hypot(mx - cx, my - cy) / far * 100) / 100, 0.05, 20); c.scale = s; }
      else { x = Math.round(x0 + mx - px); y = Math.round(y0 + my - py); const hold = W / 80; if (c.type === 'text' && r.part !== 'bar') { const to = catchPlace(ctx, x, y); x = to.x; y = to.y; held = { id: c.id, place: to.place }; } else if (Math.abs(x - W / 2) < hold) x = Math.round(W / 2); if (Math.abs(y - H / 2) < hold) y = Math.round(H / 2); c.x = x; c.y = y; }
      Object.assign(r, corner ? { scale: s } : { x, y }); player.requestDraw(); drawOver();
    };
    const was = { x: r.x, y: r.y, scale: r.scale }, end = ev => {
      for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end]]) picture.removeEventListener(k, f);
      if (ev.type !== 'pointerup' || !moved) for (const [k, v] of Object.entries(was)) if (v === undefined) delete r[k]; else r[k] = v;
      const at = { x, y, ...(c.type === 'text' ? onLine(ctx, held?.place) : {}) }; held = null;
      drawOver(); // Clear guides immediately, even if the edit needs no reload.
      if (ev.type === 'pointerup' && moved && !corner && c.type === 'text' && movesAll(ctx, c)) { restyle(ctx, c, at); if (!toldAll) { toldAll = true; toast('All captions moved together. To move just one, untick "Change all captions together" on the left first.'); } } else if (ev.type === 'pointerup' && moved && c.type === 'text' && movesAll(ctx, c)) restyle(ctx, c, { size: clamp(Math.round(c.style.size * s / s0), 8, 1000), ...(c.style.stroke ? { strokeWidth: clamp(Math.round((c.style.strokeWidth || 0) * s / s0), 0, 100) } : {}) }); else if (ev.type === 'pointerup' && moved) edit({ type: 'setPlace', id: c.id, ...(corner ? { scale: s } : at) }); else { Object.assign(c, now); player.requestDraw(); drawOver(); }
    };
    picture.addEventListener('pointermove', move); picture.addEventListener('pointerup', end); picture.addEventListener('pointercancel', end);
  });

  // ---- keys, files let go over the page, settings -------------------------------------------------------------
  const C = (cid, name, keys, run2, more = {}) => ({ id: cid, name, keys, group: 'Edit', run: run2, ...more }), some = () => all.size > 0;
  const takeKeys = commands.add([
    C('play', 'Play or pause', 'Space', () => shut.toggle(), { group: 'Play', once: true }), C('play-back', 'Play backwards, again for faster', 'J', () => shut.backward(), { group: 'Play', once: true, words: 'reverse shuttle' }), C('stop', 'Stop', 'K', () => shut.stop(), { group: 'Play', words: 'pause shuttle' }), C('play-on', 'Play forwards, again for faster', 'L', () => shut.forward(), { group: 'Play', once: true, words: 'shuttle speed' }), C('cut', 'Cut here', ['S', 'Ctrl+K'], cutHere, { words: 'split blade' }), C('delete', 'Delete and close video gaps', ['Delete', 'Backspace'], () => remove(), { when: some, words: 'remove ripple' }), C('delete-gap', 'Delete and keep the gap', ['Shift+Delete', 'Shift+Backspace'], () => remove('keep'), { when: some, words: 'remove lift' }), C('tie', 'Picked sound or text goes along with the video', [], () => edit({ type: 'tie', ids: [...all], on: true }), { when: some, words: 'link attach' }), C('untie', 'Picked sound or text stands on its own', [], () => edit({ type: 'tie', ids: [...all], on: false }), { when: some, words: 'unlink detach' }), C('undo', 'Undo', 'Ctrl+Z', () => step('undo'), { when: () => state?.undo != null }), C('redo', 'Redo', ['Ctrl+Y', 'Ctrl+Shift+Z'], () => step('redo'), { when: () => state?.redo != null }),
    C('copy', 'Copy the picked clips', 'Ctrl+C', copy, { when: () => some() && !String(getSelection()) }), C('paste', 'Paste at the white line', 'Ctrl+V', paste, { when: () => !!copied }), C('duplicate', 'Duplicate', 'Ctrl+D', duplicate, { when: some }), C('all', 'Pick everything', 'Ctrl+A', () => editor.select(clips().map(c => c.id))), C('none', 'Let go of the picked clips', 'Escape', () => { if (aim) stopAim(); else letGo(); }, { when: () => some() || !!aim }),
    C('trim-start', 'Trim start of this piece to the white line', 'Q', () => trimHere('start'), { words: 'trim start' }), C('trim-end', 'Trim end of this piece to the white line', 'W', () => trimHere('end'), { words: 'trim end' }), C('tool-move', 'Pick and move', 'V', () => tool('move'), { group: 'Timeline' }), C('tool-cut', 'Knife', 'C', () => tool('cut'), { group: 'Timeline', words: 'razor blade' }),
    C('nudge-left', 'Move the picked clips one picture earlier', 'Alt+ArrowLeft', () => nudge(-1), { when: some }), C('nudge-right', 'Move the picked clips one picture later', 'Alt+ArrowRight', () => nudge(1), { when: some }),
    C('back', 'One picture back', 'ArrowLeft', () => player.step(-1), { group: 'Play' }), C('forward', 'One picture forward', 'ArrowRight', () => player.step(1), { group: 'Play' }), C('back-second', 'One second back', 'Shift+ArrowLeft',() => player.seek(Math.max(0, player.time - 1)), { group: 'Play' }), C('forward-second', 'One second forward', ['Shift+ArrowRight'], () => player.seek(Math.min(player.duration, player.time + 1)), { group: 'Play' }),
    C('last-cut', 'To the cut before', 'ArrowUp', () => toCut(-1), { group: 'Play' }), C('next-cut', 'To the next cut', 'ArrowDown', () => toCut(1), { group: 'Play' }), C('start', 'To the start', 'Home', () => player.seek(0), { group: 'Play' }), C('end', 'To the end', 'End', () => player.seek(player.duration), { group: 'Play' }), C('loop', 'Play the picked clip again and again', 'Shift+L', loopPicked, { group: 'Play' }),
    C('loop-in', 'Loop starts here', '[', () => { marks[0] = player.time; if (marks[1] > marks[0]) player.setLoop(marks); }, { group: 'Play' }), C('loop-out', 'Loop ends here', ']', () => { marks[1] = player.time; if (marks[0] != null && marks[1] > marks[0]) player.setLoop(marks); }, { group: 'Play' }),
    C('zoom-in', 'Timeline bigger', ['+', '='], () => zoomBy(1.4), { group: 'Timeline' }), C('zoom-out', 'Timeline smaller', '-', () => zoomBy(0.7), { group: 'Timeline' }), C('fit', 'Show the whole timeline', ['0', '\\'], () => tl.fit(), { group: 'Timeline' }), C('marker', 'Marker here', 'M', () => edit({ type: 'setMarker', at: player.time }, { keep: true }), { group: 'Timeline' }), C('note', 'Write a note on this moment', 'N', () => { shut.stop(); tl.writeNote(player.time); }, { group: 'Timeline' }), C('marker-off', 'Take the marker here away', 'Shift+M', () => edit({ type: 'deleteMarker', at: player.time, near: 0.3 }, { keep: true }), { group: 'Timeline' }),
    C('full', 'Full screen', 'F', full, { group: 'Play' }), C('safe', 'Safe area', 'F2', safe, { group: 'Play' }), C('add-text', 'Add a text', 'T', () => addText(), { group: 'Add' }), C('add-files', 'Add a video, picture or sound', 'I', () => addFiles(['video', 'image', 'audio']), { group: 'Add', words: 'import open' }), C('render', 'Save the finished video', 'Ctrl+E', () => render.button.click(), { group: 'File', words: 'export render mp4' }),
    ...[['quick', 'Cut the quiet parts and quick edits'], ['formats', 'Start with a format'], ['captions', 'Captions'], ['looks', 'Looks and colors'], ['transitions', 'Transitions'], ['effects', 'Zoom and effects'], ['sound', 'Music and sound'], ['shape', 'Picture shape']].map(([t, name]) => C(`tool-${t}`, name, [], () => rails.show(t), { group: 'Tools' })),
  ]);
  const overPage = e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = local ? 'copy' : 'none'; } };
  const drop = e => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (!local) { toast('Press Add files and choose it there.'); return; } droppedFiles(e).then(files => addFiles([], files)).catch(x => toast(x.message, true)); };
  const resized = () => fit();
  addEventListener('dragover', overPage); addEventListener('drop', drop); addEventListener('resize', resized);
  const snap = () => { tl.setSnap(settings.get('snap')); snapBtn.classList.toggle('on', settings.get('snap')); };
  const askedAi = e => { aiAsks = !!e.detail; if (!gone) drawPanel(); }; addEventListener('own-ai', askedAi);
  const stops = [() => removeEventListener('own-ai', askedAi), settings.on('snap', snap), settings.on('hideSteps', () => { if (!gone) drawPanel(); }), settings.on('look', () => { if (player.comp) { tl.setRowHeight?.(settings.get('rowHeight')); tl.setComp(player.comp); tl.setSelection(selected, all); fit(); } }), settings.on('quality', v => { if (player.comp) { player.renderer.setComp(player.comp, v); player.requestDraw(); } })];
  stops.push(settings.on('hideChat', () => { if (aiAsks && !gone) drawPanel(); }));
  snap(); tl.setRowHeight?.(settings.get('rowHeight')); tool('move'); drawPanel(); bin.disabled = dup.disabled = true;
  const unplace = layout(page, folded => {
    chatFolded = folded;
    if (aiAsks && !gone) drawPanel();
  });
  let chatBox = null;
  try { chatBox = mountChat(chat, editor, undefined, { showMarks: list => tl.setBands(list) }); } catch (e) { console.error(e); settings.set('hideChat', true); }
  api(`projects/${id}`).then(show).catch(e => {
    if (gone) return;
    erased = e.status === 404;
    if (local && turnOf(id)) {
      through(id, { ok: false, says: erased ? 'This project is no longer here.' : 'Could not read this project. Open it again to retry.' });
      return;
    }
    toast(e.message, true); leave();
  });

  return { player, editor, get pendingEdits() { return waiting ? queue : null; }, destroy() {
    if (!erased && !player.playing && whole()) keepPicture(id, canvas);
    gone = true; clearTimeout(watching); clearTimeout(keeping); clearTimeout(timing);
      clearFirst?.();
      for (const event of ['editor-parts', 'appchange', 'beforeinstallprompt', 'appinstalled']) removeEventListener(event, refreshParts);
    for (const k of ['pointerdown', 'pointerup', 'pointercancel']) removeEventListener(k, press, true);
    removeEventListener('dragover', overPage); removeEventListener('drop', drop); removeEventListener('resize', resized);
    shut.destroy(); meter.destroy(); takeKeys(); stops.forEach(f => f?.()); letPage(); eye.disconnect(); rails.destroy(); chatBox?.destroy?.(); unplace?.(); render.destroy();
    player.pause(true); player.suspended = true; for (const s of [...player.videos.values()]) player.releaseSlot(s);
    tl.destroy(); clear(root);
  } };
}
