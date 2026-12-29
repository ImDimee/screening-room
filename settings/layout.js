// Puts the five panels of the editing page (panels.js) where they belong, and lets the edges between them be dragged.
// It works on BASE's class names: .edit > .top .problems .rail .side .stage(.play) .right(.panel, #ai-chat .ai-head) .tlbar .tl.
import { settings } from './store.js';
import { PANELS, PANEL_SETTINGS, arrange, between, record, divide, movePanel, pull } from './panels.js';
import { el, sign } from './dom.js';

const WATCH = [...PANEL_SETTINGS, 'dock', 'hideSteps', 'textSize', 'room'];
const EDGES = { panelWidth: 'clip', chatWidth: 'ask', stackWidth: 'ask', timelineHeight: 'timeline' };      // the edge that is dragged, and whose size it is
const limit = which => Object.fromEntries(Object.entries(EDGES).map(([name, id]) => [name, PANELS[id][which]])), LEAST = limit('least'), MOST = limit('most');

/** Speed and volume of the preview go behind one button when the row under the video gets short. */
function shortPlayBar(edit) {
  const bar = edit.querySelector('.play'), right = bar?.querySelector('.play-side.right'), speed = right?.querySelector('select'), loud = right?.querySelector('input[type=range]');
  if (!speed || !loud) return () => {};
  const mark = loud.previousElementSibling?.matches('svg') ? loud.previousElementSibling : null;
  const box = el('span', { class: 'play-extra', id: 'play-extra' }, el('span', { class: 'play-word' }, 'Speed'), speed, el('span', { class: 'play-word' }, 'Volume'), mark, loud);
  const more = el('button', { class: 'btn plain play-more', type: 'button', title: 'Speed and volume', 'aria-label': 'Speed and volume', 'aria-expanded': 'false', 'aria-controls': 'play-extra' }, sign('sliders', 18));
  right.prepend(box, more);
  const open = yes => { box.classList.toggle('open', yes); more.classList.toggle('on', yes); more.setAttribute('aria-expanded', String(yes)); };
  more.addEventListener('click', () => { open(!box.classList.contains('open')); if (box.classList.contains('open')) speed.focus(); });
  const away = e => { if (box.classList.contains('open') && !box.contains(e.target) && !more.contains(e.target)) open(false); };
  const esc = e => { if (e.key === 'Escape' && box.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); open(false); more.focus(); } };
  addEventListener('pointerdown', away, true); addEventListener('keydown', esc, true);
  return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); };
}


// Start with the order and proportions the person is looking at, including the
// tall-video layout and a shared Clip/Chat column. Only a drop saves this tree.
function seed(at, wide, high, rail, side, time) {
  const row = at.areas.split('"')[5].split(' ').filter(n => n !== 'tool');
  const middle = row.filter(n => n !== 'tools' && n !== (at.large ? 'picture' : 'ask'));
  const width = { tools: rail + side, ask: at.ask, clip: at.clip || 220, picture: at.left };
  if (!at.large) width.picture = Math.max(260, wide - width.tools - at.ask - at.clip);
  const split = (a, b) => ['x', a.w / (a.w + b.w), a.tree, b.tree];
  const item = id => ({ tree: id === 'ask' && at.stacked ? ['y', .46, 'clip', 'ask'] : id, w: Math.max(1, width[id]) });
  const inner = middle.map(item).reduce((a, b) => ({ tree: split(a, b), w: a.w + b.w }));
  let work = { tree: ['y', between(1 - time / high, .25, .85), inner.tree, 'timeline'], w: inner.w };
  for (const id of ['tools', at.large ? 'picture' : 'ask']) {
    const part = item(id);
    const first = row.indexOf(id) < row.indexOf(middle[0]);
    work = { tree: first ? split(part, work) : split(work, part), w: part.w + work.w };
  }
  return work.tree;
}

// The panels stay in their original DOM parents. Grid lines at every rectangle
// boundary let the player, clip selection and text focus survive a move.
function tracks(boxes, rail, bar, open, hidden) {
  const parts = { ...boxes }, tool = boxes.tools, time = boxes.timeline;
  if (open) {
    parts.tools = { ...tool, w: rail };
    parts.tool = { ...tool, x: tool.x + rail, w: tool.w - rail };
  }
  const top = Math.min(bar, time.h);
  parts['timeline-bar'] = { ...time, h: top };
  parts.timeline = { ...time, y: time.y + top, h: hidden ? 0 : time.h - top };
  const entries = Object.entries(parts);
  const lines = (pos, size) => [...new Set(Object.values(parts).flatMap(r => [r[pos], r[pos] + r[size]]))].sort((a, b) => a - b);
  const xs = lines('x', 'w'), ys = lines('y', 'h');
  const pixels = v => v.slice(1).map((p, i) => (p - v[i]) + 'px').join(' ');
  const row = (name, y) => '"' + xs.slice(0, -1).map(x => name || entries.find(([, r]) =>
    x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)?.[0] || '.').join(' ') + '"';
  return { columns: pixels(xs), rows: 'auto auto ' + pixels(ys),
    areas: [row('top'), row('problems'), ...ys.slice(0, -1).map(y => row('', y))].join(' ') };
}

function docking(edit, changed, busy) {
  const handles = [];
  const rail = edit.querySelector('.rail'), bar = edit.querySelector('.tlbar');
  let view, tree, draft, stop, room, origin, railWidth, automatic;
  const calculate = t => divide(t, room.w, room.h, room);
  const absolute = r => ({ left: origin.x + r.x, top: origin.y + r.y, width: r.w, height: r.h });
  const rect = (node, values) => {
    for (const [key, value] of Object.entries(values)) node.style[key] = value + 'px';
  };
  function update(at, p, wide, high, header) {
    const base = edit.getBoundingClientRect();
    origin = { x: base.left, y: base.top + header - edit.scrollTop };
    if (!edit.classList.contains('docked')) railWidth = rail.offsetWidth || 74;
    room = { w: wide, h: high - header, rail: railWidth, open: !edit.querySelector('.side').hidden,
      bar: Math.max(40, bar.scrollHeight + 1), empty: at.empty, hidePanel: !p.clip.shown, hideChat: !p.ask.shown, hideTimeline: !p.timeline.shown };
    const saved = draft || settings.get('dock');
    view = saved && calculate(saved);
    // The previous grid may still be on screen during a reset. Measure at drag start.
    automatic = () => seed(at, wide, room.h, room.rail, edit.querySelector('.side').offsetWidth,
      bar.offsetHeight + edit.querySelector('.tl').offsetHeight);
    tree = view ? saved : null;
    edit.classList.toggle('docked', !!view);
    rail.classList.toggle('wide-rail', !!view && !room.open && view.boxes.tools.w >= 160);
    const cuts = view?.cuts || [];
    while (handles.length > cuts.length) handles.pop().remove();
    if (!view) return false;
    Object.assign(at, tracks(view.boxes, room.rail, room.bar, room.open, room.hideTimeline), {
      large: false, canBeLarge: false, stacked: false, floats: false, scrolls: false, tall: !room.hideTimeline,
      folded: { clip: false, ask: false }, toolsRight: view.boxes.tools.x > view.boxes.picture.x,
    });
    cuts.forEach((cut, i) => {
      let edge = handles[i];
      if (!edge) {
        edge = el('div', { role: 'separator', tabindex: '0', 'aria-label': 'Resize panels', title: 'Drag to resize panels' });
        handles.push(edge); edit.append(edge);
        edge.addEventListener('keydown', e => {
          const c = view.cuts[i], by = (c.axis ? { ArrowUp: -16, ArrowDown: 16 } : { ArrowLeft: -16, ArrowRight: 16 })[e.key];
          if (!by) return;
          e.preventDefault(); e.stopPropagation(); settings.set('dock', pull(tree, c, by));
        });
      }
      edge.className = 'look-edge dock-edge ' + (cut.axis ? 'up' : 'across');
      edge.setAttribute('aria-orientation', cut.axis ? 'horizontal' : 'vertical');
      for (const [key, value] of Object.entries({ min: cut.min, max: cut.max, now: cut.start })) edge.setAttribute('aria-value' + key, value);
      const node = cut.path.reduce((n, step) => n[step], tree);
      edge.dataset.panel = typeof node[3] === 'string' ? node[3] : '';
      rect(edge, { left: cut.x + (cut.axis ? 0 : cut.start - 4), top: cut.y + (cut.axis ? cut.start - 4 : 0),
        width: cut.axis ? cut.w : 9, height: cut.axis ? 9 : cut.h });
    });
    return true;
  }

  function destination(id, x, y) {
    const nearest = (left, top, width, height, scale) => {
      const dx = x - left, dy = y - top;
      if (dx < 0 || dy < 0 || dx > width || dy > height) return;
      const sides = [['left', dx], ['right', width - dx], ['top', dy], ['bottom', height - dy]];
      if (scale) for (const s of sides) s[1] /= ['left', 'right'].includes(s[0]) ? width : height;
      return sides.sort((a, b) => a[1] - b[1])[0];
    };
    const outer = nearest(origin.x, origin.y, room.w, room.h);
    if (!outer) return;
    if (outer[1] <= 18) return movePanel(tree, id, '', outer[0]);
    for (const [name, panel] of Object.entries(PANELS)) {
      if (name === id) continue;
      const pieces = Object.values(panel.areas).map(q => edit.querySelector(q)?.getBoundingClientRect()).filter(b => b?.width && b.height);
      if (!pieces.length) continue;
      const left = Math.min(...pieces.map(b => b.left)), top = Math.min(...pieces.map(b => b.top));
      const hit = nearest(left, top, Math.max(...pieces.map(b => b.right)) - left, Math.max(...pieces.map(b => b.bottom)) - top, true);
      if (hit) return movePanel(tree, id, name, hit[0]);
    }
  }
  function down(e) {
    if (stop || busy() || e.button || !e.isPrimary || e.target.closest('button,input,textarea,select,a,label,summary,[contenteditable],[role="button"]')) return;
    const i = handles.indexOf(e.target);
    const head = e.target.closest('.ai-head,.side-head,.first-panel > h2,.tlbar,.play,.rail');
    if (i < 0 && !head) return;
    const id = head?.closest('#ai-chat') ? 'ask' : head?.closest('.panel') ? 'clip' :
      head?.matches('.tlbar') ? 'timeline' : head?.matches('.play') ? 'picture' : 'tools';
    if (!view) tree = automatic();
    const cut = i >= 0 && view.cuts[i], start = tree;
    let moved = false, candidate, preview;
    e.preventDefault(); e.stopPropagation();
    const controller = new AbortController(), listen = (type, fn) => addEventListener(type, fn, { capture: true, signal: controller.signal });
    function move(m) {
      if (m.pointerId !== e.pointerId) return;
      const dx = m.clientX - e.clientX, dy = m.clientY - e.clientY;
      if (!moved && Math.hypot(dx, dy) < (cut ? 2 : 5)) return;
      moved = true;
      if (cut) {
        draft = pull(start, cut, cut.axis ? dy : dx);
        changed();
        return;
      }
      edit.classList.add('docking');
      const next = destination(id, m.clientX, m.clientY), box = next && calculate(next)?.boxes[id];
      candidate = box && next;
      if (!box) { preview?.remove(); return; }
      preview ||= el('div', { class: 'dock-preview', 'aria-hidden': 'true' });
      rect(preview, absolute(box));
      if (!preview.isConnected) edit.append(preview);
    }
    function finish(commit) {
      controller.abort(); stop = null;
      preview?.remove(); edit.classList.remove('docking', 'sizing');
      const result = draft || candidate; draft = null;
      if (commit && moved && result) settings.set('dock', result);
      if (cut && moved) changed();
      if (edit.hasPointerCapture(e.pointerId)) edit.releasePointerCapture(e.pointerId);
    }
    if (cut) edit.classList.add('sizing');
    stop = () => finish(false);
    listen('pointermove', move);
    listen('pointerup', u => { if (u.pointerId === e.pointerId) { if (moved) move(u); finish(true); } });
    listen('pointercancel', u => { if (u.pointerId === e.pointerId) finish(false); });
    listen('lostpointercapture', u => { if (u.target === edit && u.pointerId === e.pointerId) finish(false); });
    listen('blur', b => { if (b.target === window) finish(false); });
    listen('keydown', k => { if (k.key === 'Escape') { k.preventDefault(); k.stopImmediatePropagation(); finish(false); } });
    edit.setPointerCapture(e.pointerId);
  }
  edit.addEventListener('pointerdown', down, true);
  return { update, close() {
    stop?.(); edit.removeEventListener('pointerdown', down, true);
    handles.forEach(h => h.remove()); edit.classList.remove('docked'); rail.classList.remove('wide-rail');
  } };
}

export function layout(edit) {
  const now = {}, tl = edit.querySelector('.tl');
  const edge = (name, label, way) => el('div', { class: `look-edge ${way}`, role: 'separator', tabindex: '0', title: 'Drag for another size. Double-click for the original', 'aria-label': label, 'aria-orientation': way === 'up' ? 'horizontal' : 'vertical', data: { for: name } });
  const edges = { panelWidth: edge('panelWidth', 'Width of the clip panel', 'across'), chatWidth: edge('chatWidth', 'Width of the AI chat', 'across'), stackWidth: edge('stackWidth', 'Width of clip and chat', 'across'), timelineHeight: edge('timelineHeight', 'Height of the timeline', 'up') };
  // A panel with no room at this moment is shown over the picture by its strip, and put back by it.
  let peek = '';
  const strip = (name, words, mark, id) => el('button', { class: 'look-strip', type: 'button', title: `Show ${words}`, 'aria-label': `Show ${words}`, onclick: () => { if (settings.get(name)) settings.set(name, false); else { peek = peek === id ? '' : id; again(); } } }, sign(mark), el('span', null, words));
  const strips = { hidePanel: strip('hidePanel', 'Clip', 'edit', 'clip'), hideChat: strip('hideChat', 'AI chat', 'ai', 'ask') };
  const fold = el('button', { class: 'btn plain look-fold', type: 'button', title: 'Put the chat away. One press on its strip brings it back', 'aria-label': 'Put the chat away', onclick: () => { if (peek === 'ask') { peek = ''; again(); } else settings.set('hideChat', true); } }, sign('fold'));
  const large = el('button', { class: 'btn plain look-large', type: 'button', title: 'Large picture at the side, from top to bottom. Press again for the picture above the timeline', 'aria-label': 'Large picture', onclick: () => settings.set('tallPicture', !settings.get('tallPicture')) }, sign('layout'));
  const under = el('button', { class: 'btn plain look-under', type: 'button', onclick: () => settings.set('hideTimeline', !settings.get('hideTimeline')) }, sign('fold'));
  edit.append(...Object.values(edges), ...Object.values(strips)); edit.querySelector('.tlbar > .view')?.append(large, under);
  edit.classList.add('placed');
  edit.addEventListener('panel-empty', () => again());         // nothing to show beside the video: the video gets that room
  for (const b of edit.querySelectorAll('.rail-btn')) if (!b.title) b.title = b.textContent;      // a low window shows only the pictures
  const barDone = shortPlayBar(edit);
  let held = '';
  const dock = docking(edit, () => again(), () => !!held);

  /** Measures the page, lets panels.js work out where every panel goes, and puts them there. */
  function place() {
    const p = record(settings.get), wide = edit.clientWidth || innerWidth, high = edit.clientHeight || innerHeight, own = n => now[n] !== undefined || !settings.isOriginal(n);
    for (const [name, id] of Object.entries(EDGES)) if (now[name] !== undefined) p[id][name === 'stackWidth' ? 'stacked' : 'size'] = now[name];
    const tallOf = q => edit.querySelector(q)?.offsetHeight || 0, width = q => edit.querySelector(`:scope > ${q}`)?.offsetWidth || 0;
    const at = arrange(p, {
      wide, high, rail: width('.rail'), side: width('.side'), shape: Number(edit.dataset.shape) || 1, empty: edit.classList.contains('nothing-picked'), textSize: settings.get('textSize'),
      around: tallOf(':scope > .top') + tallOf(':scope > .problems') + (tallOf('.stage > .play') || 48) + 24, play: tallOf('.stage > .play') || 48, bar: tallOf(':scope > .tlbar'),
      own: { picture: settings.get('preview') !== 'auto', clip: own('panelWidth'), ask: own('chatWidth') }, held: EDGES[held] || '',
    });
    const custom = dock.update(at, p, wide, high, tallOf(':scope > .top') + tallOf(':scope > .problems'));
    edit.style.gridTemplateColumns = at.columns; edit.style.gridTemplateAreas = at.areas; edit.style.gridTemplateRows = at.rows; edit.style.setProperty('--tl-most', `${at.mostTall}px`);
    if (!at.folded[peek]) peek = '';
    const noClip = !p.clip.shown || at.folded.clip, noAsk = !p.ask.shown || at.folded.ask, noTime = at.noTimeline;
    for (const [name, yes] of [['no-panel', noClip], ['no-chat', noAsk], ['stacked', at.stacked], ['tl-set', !!at.tall], ['big-picture', at.large], ['no-timeline', noTime], ['tool-floats', at.floats], ['tools-right', at.toolsRight], ['scrolls', at.scrolls], ['peek-clip', peek === 'clip'], ['peek-ask', peek === 'ask']]) edit.classList.toggle(name, yes);
    large.hidden = !at.canBeLarge; large.classList.toggle('on', at.large); large.setAttribute('aria-pressed', String(at.large));
    under.title = noTime ? 'Show the timeline' : 'Put the timeline away'; under.setAttribute('aria-label', under.title); under.classList.toggle('on', noTime); under.setAttribute('aria-expanded', String(!noTime));
    for (const [id, s] of [['clip', strips.hidePanel], ['ask', strips.hideChat]]) s.setAttribute('aria-expanded', String(peek === id));
    edges.panelWidth.hidden = noClip || at.stacked || at.empty || at.large; edges.chatWidth.hidden = noAsk || at.wideAsk || at.stacked; edges.stackWidth.hidden = !at.stacked || at.large; edges.timelineHeight.hidden = noTime; strips.hidePanel.hidden = !noClip; strips.hideChat.hidden = !noAsk;
    if (custom) for (const edge of Object.values(edges)) edge.hidden = true;
    edges.panelWidth.dataset.at = at.before.clip ? 'end' : 'start'; edges.chatWidth.dataset.at = edges.stackWidth.dataset.at = at.before.ask ? 'end' : 'start';
    for (const [name, v] of [['panelWidth', at.clip], ['chatWidth', at.ask], ['stackWidth', at.ask], ['timelineHeight', at.tall || tl?.offsetHeight || 0]]) { edges[name].setAttribute('aria-valuenow', Math.round(v)); edges[name].setAttribute('aria-valuemin', LEAST[name]); edges[name].setAttribute('aria-valuemax', name === 'timelineHeight' ? at.mostTall : MOST[name]); }
    const head = edit.querySelector('#ai-chat .ai-head'); if (head && fold.parentNode !== head) head.append(fold);      // the chat is put in after this ran the first time
  }
  let asked = 0;
  const tellPage = () => { if (!asked) asked = requestAnimationFrame(() => { asked = 0; dispatchEvent(new Event('resize')); }); };
  const again = () => { place(); tellPage(); };

  const size = name => Number(edges[name].getAttribute('aria-valuenow'));
  const HIDE = { panelWidth: 'hidePanel', chatWidth: 'hideChat', stackWidth: 'hideChat' };
  let drop = null;
  for (const [name, e] of Object.entries(edges)) {
    const up = name === 'timelineHeight', sense = () => (up || e.dataset.at === 'start' ? -1 : 1);
    e.addEventListener('pointerdown', down => {
      if (down.button || held) return;
      down.preventDefault();
      const from = size(name), start = up ? down.clientY : down.clientX; let want = from, moved = false;
      held = name; e.classList.add('held'); edit.classList.add('sizing');
      try { e.setPointerCapture(down.pointerId); } catch { /* the window hears it anyway */ }
      // The window listens, not the edge: the edge moves away under the hand.
      const move = m => { if (m.pointerId !== down.pointerId) return; want = from + ((up ? m.clientY : m.clientX) - start) * sense(); moved = moved || Math.abs(want - from) > 2; if (moved) { now[name] = between(Math.round(want), LEAST[name], MOST[name]); again(); } };
      const end = u => {
        if (u && u.pointerId !== down.pointerId) return;
        removeEventListener('pointermove', move, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true);
        const got = size(name); held = ''; drop = null; delete now[name]; e.classList.remove('held'); edit.classList.remove('sizing');
        if (u?.type === 'pointerup' && moved) { if (HIDE[name] && want < LEAST[name] * 0.55) settings.set(HIDE[name], true); else settings.set(name, got); }     // dragged nearly shut: put away
        if (u) again();
      };
      drop = () => end(null);
      addEventListener('pointermove', move, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
    });
    e.addEventListener('dblclick', () => settings.reset(name));
    e.addEventListener('keydown', k => {
      const by = (up ? { ArrowUp: 1, ArrowDown: -1 } : { ArrowRight: sense(), ArrowLeft: -sense() })[k.key];
      if (k.key === 'Home') { k.preventDefault(); k.stopPropagation(); settings.reset(name); } else if (by) { k.preventDefault(); k.stopPropagation(); settings.set(name, between(size(name) + by * 16, LEAST[name], MOST[name])); }
    });
  }
  const stops = WATCH.map(n => settings.on(n, again));
  const eye = typeof ResizeObserver === 'function' ? new ResizeObserver(() => place()) : null;
  eye?.observe(edit); for (const q of ['.rail', '.side', '.tlbar', '.top', '.problems']) { const p = edit.querySelector(`:scope > ${q}`); if (p) eye?.observe(p); }
  const cancel = e => { if (held && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); drop?.(); again(); } };
  addEventListener('keydown', cancel, true);
  stops.push(() => { removeEventListener('keydown', cancel, true); dock.close(); });
  again();
  return () => { drop?.(); barDone(); stops.forEach(f => f()); eye?.disconnect(); cancelAnimationFrame(asked); [...Object.values(edges), ...Object.values(strips), fold, large, under].forEach(e => e.remove()); edit.classList.remove('placed'); edit.style.removeProperty('--tl-most'); for (const p of ['gridTemplateColumns', 'gridTemplateAreas', 'gridTemplateRows']) edit.style[p] = ''; };
}
