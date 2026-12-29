// The settings: a clear list on the left, one section at a time on the right. Every change shows at once and is kept in this browser.
import { settings, LOOKS, ACCENTS, SHAPES, CAPTION_LOOKS, modeNow } from './store.js';
import { commands, pressed, showKey, find, TAKEN } from './commands.js';
import { el, sign } from './dom.js';
import { holdPage } from '../view/ui.js';
import { placeForVideo, projectWork } from '../local/files.js';

/* ---- what other parts put in ---- */
const fillers = new Map(), stores = new Map();
/** Fills a section: fillSection('ai', element => { …; return () => { tidy up } }). */
export function fillSection(id, fn) { fillers.set(id, fn); }
/** Adds a part to "Your data": { id, name, help?, save: async () => JSON, load: async data => {}, clear: async () => {} }; each of the three may be left out. */
export function addData(part) { if (part?.id && part.name) stores.set(part.id, part); }

/* ---- pieces ---- */
let count = 0;
const ears = [];                                       // what has to stop when the page closes or another section opens
const follow = (name, fn) => { ears.push(settings.on(name, fn)); fn(settings.get(name)); };

/** One line: name and explanation on the left, the control on the right, "back to the original" only when it was changed. */
function line(name, help, control, keys = [], { wide = false, original = '' } = {}) {
  const id = `set-${++count}`, back = el('button', { class: 'set-back', type: 'button', title: `Back to the original${original ? `: ${original}` : ''}`, 'aria-label': `${name}: back to the original`, onclick: () => settings.reset(...keys) }, sign('reset', 14));
  const box = el('div', { class: `set-row${wide ? ' wide' : ''}` }, el('div', { class: 'set-words' }, el('div', { class: 'set-name', id }, name, keys.length > 0 && back), help && el('p', { class: 'set-help', id: `${id}-help` }, help)), el('div', { class: 'set-control' }, control));
  const at = control.matches?.('input, select, button, [role]') ? control : control.querySelector?.('input, select, [role]');
  if (at) { at.setAttribute('aria-labelledby', id); if (help) at.setAttribute('aria-describedby', `${id}-help`); }
  const look = () => back.classList.toggle('on', keys.some(k => !settings.isOriginal(k)));
  for (const k of keys) ears.push(settings.on(k, look));
  look();
  return box;
}
const group = (title, ...rows) => el('section', { class: 'set-group' }, title && el('h3', null, title), el('div', { class: 'set-box' }, rows));

function toggle(name) {
  const b = el('button', { class: 'switch', type: 'button', role: 'switch', onclick: () => settings.set(name, !settings.get(name)) }, el('span', { class: 'switch-knob' }));
  follow(name, v => b.setAttribute('aria-checked', String(v)));
  return b;
}
/** A few choices next to each other; the arrow keys move between them. */
function choice(name, options) {
  const buttons = options.map(([value, words, picture]) => el('button', { type: 'button', role: 'radio', onclick: () => settings.set(name, value) }, picture, el('span', null, words)));
  const box = el('div', { class: 'choice', role: 'radiogroup' }, buttons);
  box.addEventListener('keydown', e => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const i = (options.findIndex(o => o[0] === settings.get(name)) + by + options.length) % options.length;
    settings.set(name, options[i][0]); buttons[i].focus();
  });
  follow(name, v => options.forEach((o, i) => { buttons[i].setAttribute('aria-checked', String(o[0] === v)); buttons[i].tabIndex = o[0] === v ? 0 : -1; }));
  return box;
}
function slider(name, { min, max, step, show }) {
  const words = el('output', { class: 'set-value' });
  const s = el('input', { type: 'range', min, max, step, oninput: () => settings.set(name, Number(s.value)) });
  follow(name, v => { s.value = v; words.textContent = show(v); s.setAttribute('aria-valuetext', show(v)); });
  return el('div', { class: 'slide' }, s, words);
}

/* ---- Appearance ---- */
/** A small editor drawn in the look itself, so a choice is seen before it is made. */
function mini(look, mode) {
  const clip = (c, a, w) => el('i', { class: 'mini-clip', vars: { '--c': `var(${c})`, left: `${a}%`, width: `${w}%` } });
  return el('div', { class: 'mini', 'aria-hidden': 'true', data: { look, mode, corners: LOOKS[look].corners || 'normal' } },
    el('div', { class: 'mini-top' }, el('i', { class: 'mini-word' }), el('i', { class: 'mini-main' })),
    el('div', { class: 'mini-mid' }, el('div', { class: 'mini-stage' }, el('i', { class: 'mini-video' })), el('div', { class: 'mini-side' }, el('i'), el('i'), el('i'))),
    el('div', { class: 'mini-tl' }, el('div', null, clip('--c-text', 8, 24), clip('--c-text', 40, 30)), el('div', null, clip('--c-video', 2, 44), clip('--c-video', 47, 49)), el('div', null, clip('--c-music', 2, 94)), el('b', { class: 'mini-now' })));
}
function lookCards() {
  const box = el('div', { class: 'looks', role: 'radiogroup', 'aria-label': 'Ready looks' });
  const draw = () => {
    const inside = box.contains(document.activeElement), now = settings.get('look'), mode = modeNow(), ids = Object.keys(LOOKS);
    box.replaceChildren(...ids.map((id, i) => el('button', { class: 'look-card', type: 'button', role: 'radio', 'aria-checked': String(id === now), tabindex: id === now ? '0' : '-1',
      onclick: () => pick(id), onkeydown: e => { const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (by) { e.preventDefault(); pick(ids[(i + by + ids.length) % ids.length]); } } },
    mini(id, mode), el('span', { class: 'look-name' }, LOOKS[id].name, id === now && sign('tick')), el('span', { class: 'set-help' }, LOOKS[id].help))));
    if (inside) box.querySelector('[aria-checked="true"]').focus();
  };
  // A ready look is complete: it brings its own accent and corners along.
  const pick = id => { settings.set('accent', ''); settings.set('corners', ''); settings.set('look', id); };
  ears.push(settings.on('look', draw)); draw();
  return box;
}
function accents() {
  const own = el('input', { type: 'color', class: 'own-colour', title: 'Your own color', 'aria-label': 'Your own color', oninput: () => settings.set('accent', own.value) });
  const options = [['', "This look's own"], ...Object.entries(ACCENTS).map(([n, c]) => [c, n])];
  const dots = options.map(([c, n]) => el('button', { class: `accent-dot${c ? '' : ' none'}`, type: 'button', title: n, 'aria-label': n, vars: c ? { '--c': c } : {}, onclick: () => settings.set('accent', c) }, c ? sign('tick', 14) : n));
  const mine = el('label', { class: 'own' }, own, 'Your own');
  follow('accent', v => {
    options.forEach(([c], i) => dots[i].setAttribute('aria-pressed', String(c === v)));
    mine.classList.toggle('on', !!v && !options.some(o => o[0] === v));
    if (v) own.value = v;
  });
  return el('div', { class: 'accent-dots' }, dots, mine);
}
const percent = v => `${Math.round(v * 100)}%`;
const appearance = () => [
  group('Light or dark', line('Mode', '"Like my PC" follows Windows when it changes.', choice('mode', [['pc', 'Like my PC', sign('pc')], ['light', 'Light', sign('sun')], ['dark', 'Dark', sign('moon')]]), ['mode'])),
  group('Ready looks', el('div', { class: 'set-row wide' }, lookCards())),
  group('Make it yours',
    line('Accent color', 'Buttons, picked things and the snap line. It is made lighter or darker where it would be hard to read.', accents(), ['accent'], { wide: true }),
    line('Text size', 'Letters and buttons grow together.', slider('textSize', { min: 0.9, max: 1.5, step: 0.05, show: percent }), ['textSize'], { original: '100%' }),
    line('Space', 'Tight shows more at once, roomy is calmer.', choice('room', [['tight', 'Tight'], ['normal', 'Normal'], ['roomy', 'Roomy']]), ['room']),
    line('Corners', '', choice('corners', [['', 'As the look'], ['square', 'Square'], ['soft', 'Soft'], ['round', 'Round']]), ['corners'])),
];

/* ---- Editing ---- */
const shapePicture = id => { const { width: w, height: h } = SHAPES[id], k = 15 / Math.max(w, h); return el('i', { class: 'shape', 'aria-hidden': 'true', vars: { width: `${w * k}px`, height: `${h * k}px` } }); };
function captionCards() {
  const ids = Object.keys(CAPTION_LOOKS);
  return choice('captionLook', ids.map(id => {
    const s = CAPTION_LOOKS[id].style, k = 0.17;
    return [id, CAPTION_LOOKS[id].name, el('span', { class: 'cap', 'aria-hidden': 'true' }, el('span', { vars: { 'font-size': `${s.size * k}px`, 'font-weight': s.weight, color: s.fill, 'text-transform': s.uppercase ? 'uppercase' : 'none', '-webkit-text-stroke': s.stroke ? `${s.strokeWidth * k * 2}px ${s.stroke}` : '0', 'paint-order': 'stroke fill', background: s.box || 'none', padding: s.box ? '1px 6px' : '0', 'border-radius': s.box ? '4px' : '0' } }, 'No way'))];
  }));
}
const seconds = v => `${Number(v.toFixed(2))} s`;
const editing = () => [
  group('Timeline', line('Snapping', 'Clips hold on to each other and to the white line when you drag them close.', toggle('snap'), ['snap'], { original: 'on' }),
    line('A picture lasts', 'How long a photo stays when you put it in.', slider('pictureSeconds', { min: 0.5, max: 15, step: 0.5, show: seconds }), ['pictureSeconds'], { original: '3 s' })),
  group('New videos', line('Picture shape', 'What a new project starts with. You can change it later.', choice('shape', Object.entries(SHAPES).map(([id, s]) => [id, `${s.name} ${id}`, shapePicture(id)])), ['shape'])),
  group('Captions', el('div', null, line('Caption look', 'How new captions look. Those already there stay as they are.', captionCards(), ['captionLook'], { wide: true }))),
  group('Quiet parts', line('How much quiet may stay', 'Quick uses at least 0.2 seconds, even if you choose less.', slider('pauseKeep', { min: 0.05, max: 1, step: 0.05, show: seconds }), ['pauseKeep'], { original: '0.25 s' })),
];

/* ---- Layout ---- */
function plan() {
  const box = el('div', { class: 'plan', 'aria-hidden': 'true' }), all = ['preview', 'toolsSide', 'clipSide', 'chatSide', 'hidePanel', 'hideChat', 'hideTimeline'];
  const draw = () => {
    if (settings.get('dock')) {
      const reset = el('button', { type: 'button', class: 'btn', onclick: () => settings.reset('dock') }, 'Back to normal');
      box.replaceChildren(line('Custom layout', 'Drag a panel by its heading, the playback row or the empty space in a toolbar. Choosing a place below also leaves this layout.', reset));
      box.style.height = 'auto';
      box.removeAttribute('aria-hidden');
      return;
    }
    box.style.removeProperty('height');
    box.setAttribute('aria-hidden', 'true');
    const s = Object.fromEntries(all.map(n => [n, settings.get(n)])), middle = [];
    const video = el('div', { class: 'plan-video' }, 'Video'), tools = el('div', null, 'Tools'), panel = s.hidePanel ? null : el('div', null, 'Clip'), chat = s.hideChat ? null : el('div', { class: 'plan-chat' }, 'AI chat');
    const right = s.toolsSide === 'right', core = s.preview === 'right' ? [panel, video] : [video, panel];
    if (s.clipSide !== 'beside') { core.splice(core.indexOf(panel), 1); core.splice(s.clipSide === 'left' ? 0 : 1, 0, panel); }
    middle.push(...(right ? [...core, tools] : s.preview === 'left' && s.clipSide !== 'left' ? [core[0], tools, core[1]] : [tools, ...core]));
    const work = el('div', { class: 'plan-work' }, el('div', { class: 'plan-mid' }, middle), s.hideTimeline ? null : el('div', { class: 'plan-tl' }, 'Timeline'));
    box.replaceChildren(...(s.chatSide === 'left' ? [chat, work] : [work, chat]).filter(Boolean));
  };
  for (const n of [...all, 'dock']) ears.push(settings.on(n, draw));
  draw();
  return box;
}
const layoutPage = () => [
  plan(),
  group('Places', line('Video', '', choice('preview', [['auto', 'Fits the video'], ['left', 'Left'], ['middle', 'Middle'], ['right', 'Right']]), ['preview']),
    line('Large picture for tall videos', 'On a wide window a tall video stands at the side from top to bottom. Only with "Fits the video" above.', toggle('tallPicture'), ['tallPicture'], { original: 'on' }),
    line('Tools', '', choice('toolsSide', [['auto', 'Fits the page'], ['left', 'Left'], ['right', 'Right']]), ['toolsSide']),
    line('Clip panel', '', choice('clipSide', [['beside', 'Beside the video'], ['left', 'Left'], ['right', 'Right']]), ['clipSide']),
    line('AI chat', '', choice('chatSide', [['left', 'Left'], ['right', 'Right']]), ['chatSide'])),
  group('Show', line('Clip panel', 'What can be changed on the clip you picked.', shown('hidePanel'), ['hidePanel']), line('AI chat', '', shown('hideChat'), ['hideChat']), line('Timeline', '', shown('hideTimeline'), ['hideTimeline']), line('First steps', 'The short list beside your video while no clip is picked.', shown('hideSteps'), ['hideSteps'])),
  group('Sizes', line('Height of a timeline row', '', slider('rowHeight', { min: 28, max: 96, step: 4, show: v => `${v}` }), ['rowHeight'], { original: '44' }),
    line('Widths and timeline height', 'Drag the edge between two parts. Double-click an edge, or press this, for the original sizes.', el('button', { class: 'btn', type: 'button', onclick: () => settings.reset('panelWidth', 'chatWidth', 'stackWidth', 'timelineHeight') }, 'Original sizes'))),
];
function shown(name) {
  const b = el('button', { class: 'switch', type: 'button', role: 'switch', onclick: () => settings.set(name, !settings.get(name)) }, el('span', { class: 'switch-knob' }));
  follow(name, v => b.setAttribute('aria-checked', String(!v)));
  return b;
}

/* ---- Shortcuts ---- */
let catching = null;                                   // set while a new key is awaited
function shortcuts() {
  const search = el('input', { type: 'search', placeholder: 'Find a shortcut', 'aria-label': 'Find a shortcut', oninput: () => draw() });
  const doubles = el('p', { class: 'set-warn', role: 'status' }), box = el('div', { class: 'keys' });
  const rowOf = (c, twice) => {
    const now = commands.keyList(c.id), waits = catching?.id === c.id;
    const say = waits ? el('div', { class: 'key-ask' }, catching.key
      ? [el('span', null, el('b', null, showKey(catching.key)), ` is used by "${catching.who[0].name}".`), el('button', { class: 'btn', type: 'button', onclick: () => take(c, catching.key, catching.who) }, 'Use it here'), el('button', { class: 'btn plain', type: 'button', onclick: stop }, 'Leave it')]
      : [el('span', null, catching.no || 'Press the new keys'), el('button', { class: 'btn plain', type: 'button', onclick: () => { commands.setKeys(c.id, []); stop(); } }, 'No key'), el('button', { class: 'btn plain', type: 'button', onclick: stop }, 'Cancel')]) : null;
    const clash = now.some(k => twice.has(k));
    return el('div', { class: `key-row${waits ? ' waits' : ''}`, data: { id: c.id } }, el('span', { class: 'key-name' }, c.name), say || [
      el('button', { class: `key-set${clash ? ' clash' : ''}`, type: 'button', 'aria-label': `${c.name}: ${now.length ? now.map(showKey).join(' or ') : 'no key'}. Change`, onclick: () => start(c.id) }, now.length ? now.map((k, i) => [i > 0 && ' or ', el('kbd', null, showKey(k))]) : 'No key'),
      el('button', { class: `set-back${commands.changed(c.id) ? ' on' : ''}`, type: 'button', title: 'Back to the original', 'aria-label': `${c.name}: back to the original`, onclick: () => commands.resetKeys(c.id) }, sign('reset', 14))]);
  };
  const draw = () => {
    const all = commands.all(), hits = search.value.trim() ? new Set(find(search.value.trim(), all)) : null, twice = commands.doubles();
    const some = hits ? all.filter(c => hits.has(c) || commands.keyList(c.id).some(k => k.toLowerCase() === search.value.trim().toLowerCase())) : all;
    doubles.replaceChildren(...[...twice].map(([k, who]) => el('span', null, el('b', null, showKey(k)), ` does two things: ${who.map(c => c.name).join(' and ')}. Only the first one works.`))); doubles.hidden = !twice.size;
    box.replaceChildren(...[...new Set(some.map(c => c.group))].map(g => group(g, some.filter(c => c.group === g).map(c => rowOf(c, twice)))));
    if (!some.length) box.append(el('p', { class: 'set-help' }, 'No shortcut by that name.'));
  };
  const focusRow = id => box.querySelector(`[data-id="${CSS.escape(id)}"] button`)?.focus();
  const start = id => { catching = { id }; draw(); focusRow(id); };
  const stop = () => { const id = catching?.id; catching = null; draw(); if (id) focusRow(id); };
  const take = (c, key, from = []) => { for (const w of from) commands.setKeys(w.id, commands.keyList(w.id).filter(k => k !== key)); commands.setKeys(c.id, [key]); stop(); };
  const onKey = e => {
    if (!catching || catching.key) { if (catching && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } return; }
    if (e.key === 'Tab' || (e.target.closest?.('.key-ask') && (e.key === 'Enter' || e.key === ' ') && e.target.matches('button:focus-visible') && catching.moved)) { catching.moved = true; return; }
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { stop(); return; }
    const key = pressed(e), c = commands.get(catching.id);
    if (!key || e.repeat || !c) return;
    if (TAKEN.includes(key)) { catching = { id: c.id, no: `${showKey(key)} belongs to the browser. Press another` }; draw(); focusRow(c.id); return; }
    const who = commands.whoHas(key, c.id);
    if (who.length) { catching = { id: c.id, key, who }; draw(); focusRow(c.id); } else take(c, key);
  };
  addEventListener('keydown', onKey, true);
  ears.push(() => { removeEventListener('keydown', onKey, true); catching = null; }, commands.on(draw), settings.on('keys', draw));
  draw();
  return [el('div', { class: 'keys-top' }, search, el('button', { class: 'btn', type: 'button', onclick: () => commands.resetKeys() }, 'All back to the original')), doubles, box];
}

/* ---- AI, Speed ---- */
function ai() {
  const place = el('div', { id: 'settings-ai' });
  const fn = fillers.get('ai');
  let done = null;
  if (fn) try { done = fn(place); } catch (e) { console.error(e); }
  const fact = (name, words) => el('div', { class: 'set-row' }, el('div', { class: 'set-words' }, el('div', { class: 'set-name' }, name), el('p', { class: 'set-help' }, words)));
  if (!place.childNodes.length) place.append(
    group('Built in', fact('What the chat box does by itself', 'Plain requests, like "cut the quiet parts" or "zoom in on the loud moments". No account needed. Press Undo all of it under the result before editing again.')),
    group('Your own AI', fact('How "Ask an AI" works', 'For bigger wishes. Write what you want, press "Ask an AI" and choose yours. This copies the request and opens the site. For the same chat, only the update is copied. Go back to that chat yourself. Send it, copy the answer, then press "Use clipboard answer". Check the changes before you apply them.'),
      fact('What leaves this PC', 'Only what you paste or attach somewhere yourself. The request includes your instructions, clip numbers, types and times, plus numbered caption words when available. It leaves out the files.')),
    group('Who may use them', fact('ChatGPT', '13 or older. Under 18 you need a parent\'s yes.'), fact('Claude', '18 or older.'), fact('Gemini', '13 or older, in some countries older. Not with a Family Link account.')));
  if (typeof done === 'function') ears.push(done);
  return [place];
}
const speed = () => [
  group('Preview', line('Picture quality', 'Lower is smoother on a slow PC. Your finished video is always made in full quality.', choice('quality', [[1, 'Full'], [0.5, 'Half'], [0.25, 'Quarter']]), ['quality'])),
  group('Page', line('Fewer moving effects', 'Boxes and buttons change at once instead of gliding.', toggle('calm'), ['calm'], { original: 'off' })),
];

/* ---- Your data ---- */
const LARGEST = 200e6, MOST = 1000;                     // what can be loaded again: a file above it is never written
const today = () => new Date().toLocaleDateString('sv');
/** 'written' only when the file is really on the disk, 'cancelled', or 'sent' when only the browser knows how its download ended. */
async function saveAs(name, words) {
  // A folder, never the browser's window for saving a file: that one empties the file somebody picks there (see local/files.js).
  let place;
  try { place = await placeForVideo(name); } catch (e) { console.error(e); }         // not allowed here: the ordinary download below
  if (place === null) return 'cancelled';
  if (place) return place.write(async () => {
    const file = await place.open();
    if ((await file.getFile()).size) throw new Error('There is already a file.');
    const out = await file.createWritable({ mode: 'exclusive' });
    try {
      if ((await file.getFile()).size) throw new Error('There is already a file.');
      await out.write(words);
      if ((await file.getFile()).size) throw new Error('There is already a file.');
      await out.close();
    } catch (e) { try { await out.abort(); } catch {} throw e; }
    const saved = await file.getFile();
    if (saved.size !== new Blob([words]).size || await saved.text() !== words) throw new Error('Incomplete backup.');
    return 'written';
  });
  const url = URL.createObjectURL(new Blob([words], { type: 'application/json' })), a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'sent';
}
/** The small pictures of the first page (view/pictures.js) and the project this tab had open (app.js). */
function forgetPictures() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('picture:')) localStorage.removeItem(k); } catch { /* nothing is kept then */ }
  try { sessionStorage.removeItem('project'); } catch { /* the same */ }
}
let saving = false, savedProjects, clearProjects;
const needBackup = 'Press Save a file first.';
function rememberBackup(value) {
  savedProjects = value;
  if (clearProjects) clearProjects.disabled = !value;
}
holdPage(() => saving);
function data() {
  const news = el('p', { class: 'set-news', role: 'status' }), say = (words, bad) => { news.textContent = words; news.classList.toggle('bad', !!bad); };
  const parts = [...stores.values()], can = what => parts.filter(p => typeof p[what] === 'function');
  const names = list => ['settings', ...list.map(p => p.name.toLowerCase())].join(' and ');
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => { const f = file.files[0]; file.value = ''; if (f) load(f); } });

  async function save() {
    if (saving) return;
    saving = true; rememberBackup(null); say('Saving...');
    try {
      const out = { kind: 'screening-room', version: 1, saved: today(), settings: settings.all(), parts: {} }, missed = [], notes = [];
      let short = false;
      for (const p of can('save')) try {
        const part = out.parts[p.id] = await p.save(), inside = Array.isArray(part?.projects) ? part.projects.length : null;
        if (inside === null) continue;
        if (part.partial) {
          short = true;
          notes.push(`Some browser data could not be read. Projects in this file: ${inside}. Do not clear.`);
          continue;
        }
        let all = inside;
        try { all = Math.max(inside, Number(await p.count?.()) || 0); } catch (e) { console.error(e); }
        if (all > inside) { short = true; notes.push(`Only ${inside} of your ${all} projects are in the file. The others are not fully saved in this browser yet, so do not clear.`); }
        else notes.push(inside === 1 ? '1 project is in the file.' : `${inside} projects are in the file.`);
      } catch (e) { console.error(e); missed.push(p.name.toLowerCase()); }
      if (missed.length) { say(`Not saved. This browser could not read everything (${missed.join(', ')}), so no file was written. Do not clear anything. Open the page again and try once more.`, true); return; }
      const words = JSON.stringify(out), many = Object.values(out.parts).some(p => p?.projects?.length > MOST);
      if (many || new Blob([words]).size > LARGEST) { say(`Not saved. This is more than one file can hold (${many ? `${MOST} projects` : `${LARGEST / 1e6} MB`}). Do not clear anything. Delete projects you do not need, then save again.`, true); return; }
      const how = await projectWork(() => saveAs(`Screening Room ${today()}.json`, words));
      if (!short && how === 'written') rememberBackup(out.parts.projects);
      if (how === 'cancelled') say('Not saved. You closed the window before choosing a folder.', true);
      else if (how === 'sent' && !short) say(needBackup);
      else say([short ? 'Not everything was saved.' : 'Saved.', ...notes].join(' '), short);
    } catch (e) { console.error(e); say('The file could not be written. Nothing was saved.', true); } finally { saving = false; }
  }
  async function clear(p) {
    if (saving) { say('Wait for saving or loading to finish before clearing.', true); return; }
    saving = true;
    try {
      if (p.id === 'projects' && !savedProjects) { say(needBackup, true); return; }
      await p.clear(savedProjects);
    }
    catch (e) { say(e.message || 'Projects could not be cleared.', true); return; }
    finally { saving = false; }
    if (p.id !== 'projects') { say(`${p.name}: cleared.`); return; }
    // The editing page behind this one could still keep a picture: once more when the page goes, then everything starts new.
    forgetPictures(); addEventListener('pagehide', forgetPictures, { once: true });
    say('Projects: cleared. The page opens again.'); location.reload();
  }
  async function load(f) {
    if (saving) { say('Wait for saving or loading to finish.', true); return; }
    saving = true; rememberBackup(null);
    try { await projectWork(() => readBackup(f)); } finally { saving = false; }
  }
  async function readBackup(f) {
    let raw;
    try {
      if (f.size > LARGEST) throw new Error('big');
      raw = JSON.parse(await f.text());
      if (raw?.kind !== 'screening-room' || raw.version !== 1 || !raw.settings || typeof raw.settings !== 'object' || Array.isArray(raw.settings) ||
          can('load').some(p => !Object.hasOwn(raw.parts || {}, p.id))) throw new Error('other');
    } catch { say('Could not read this backup. Choose a Screening Room file of 200 MB or less.', true); return; }
    const missed = [];
    for (const p of can('load')) if (Object.hasOwn(raw.parts || {}, p.id)) try { await p.load(raw.parts[p.id]); } catch (e) { console.error(e); missed.push(p.name); }
    if (missed.length) { say(`Trouble loading ${missed.join(', ')}. Settings unchanged. Check Projects before retrying.`, true); return; }
    settings.load(raw.settings);
    say(settings.kept ? 'Loaded.' : 'Settings could not be saved. Check Projects before retrying.', !settings.kept);
  }
  /** Asks a second time in the button itself; four seconds later it is an ordinary button again. */
  function sure(words, ask, fn) {
    let armed = 0;
    const b = el('button', { class: 'btn danger', type: 'button', onclick: async () => {
      if (!armed) { armed = setTimeout(() => { armed = 0; b.textContent = words; b.classList.remove('armed'); }, 4000); b.textContent = ask; b.classList.add('armed'); return; }
      clearTimeout(armed); armed = 0; b.textContent = words; b.classList.remove('armed');
      try { await fn(); } catch (e) { console.error(e); say('That did not work. Nothing else was changed.', true); }
    } }, words);
    ears.push(() => clearTimeout(armed));
    return b;
  }
  const clearButton = p => {
    const b = sure('Clear', 'Press again to clear', () => clear(p));
    if (p.id === 'projects') { clearProjects = b; b.disabled = !savedProjects; }
    return b;
  };
  return [
    group('Take it with you', line('Save to a file', `Your ${names(can('save'))} in one file. Restore deleted projects first. Keep your videos, pictures and sounds. Undo history is left out.`, el('button', { class: 'btn main', type: 'button', onclick: save }, 'Save a file')),
      line('Load a file', 'Adds project copies and replaces settings. Reconnect your original files.', el('div', null, file, el('button', { class: 'btn', type: 'button', onclick: () => file.click() }, 'Choose a file')))),
    news,
    group('Start again', line('Settings', 'Every setting and shortcut back to the original.', sure('Reset the settings', 'Press again to reset', () => { settings.reset(); say('All settings are back to the original.'); })),
      can('clear').map(p => line(p.name, p.id === 'projects' ? 'Check your backup before clearing. This also removes deleted projects. You cannot undo it. The backup leaves out Undo and Redo history, deleted projects, and the original sounds, pictures and videos.' : p.help || 'Clearing cannot be undone.', clearButton(p)))),
    el('p', { class: 'set-help' }, settings.kept ? 'Settings are kept in this browser. Check Projects separately.' : 'Settings could not be saved. Check Projects separately.'),
  ];
}

/* ---- the page itself ---- */
const SECTIONS = [
  ['appearance', 'Appearance', 'look', 'Colors, text and corners.', appearance, ['mode', 'look', 'accent', 'textSize', 'room', 'corners']],
  ['editing', 'Editing', 'edit', 'What new clips, captions and projects start with.', editing, ['snap', 'pictureSeconds', 'shape', 'captionLook', 'pauseKeep']],
  ['layout', 'Layout', 'layout', 'Where things are and how big.', layoutPage, ['dock', 'preview', 'tallPicture', 'toolsSide', 'clipSide', 'chatSide', 'rowHeight', 'hidePanel', 'hideChat', 'hideTimeline', 'panelWidth', 'chatWidth', 'stackWidth', 'timelineHeight']],
  ['shortcuts', 'Shortcuts', 'keys', 'Press a key to change it.', shortcuts, []],
  ['ai', 'AI', 'ai', 'The assistant in the chat box.', ai, []],
  ['speed', 'Speed', 'speed', 'For a PC that has to work hard.', speed, ['quality', 'calm']],
  ['data', 'Your data', 'data', 'Save it, load it, clear it.', data, []],
];
let shownPage = null, lastSection = 'appearance';
const hush = () => { for (const stop of ears.splice(0)) try { stop(); } catch (e) { console.error(e); } };

export function openSettings(section) {
  const want = SECTIONS.some(s => s[0] === section) ? section : lastSection;
  if (shownPage) { shownPage.go(want); return; }
  const came = document.activeElement;
  const main = el('div', { class: 'set-main', id: 'set-main', role: 'tabpanel', tabindex: '-1' });
  const tabs = SECTIONS.map(([id, name, mark]) => el('button', { class: 'set-tab', type: 'button', role: 'tab', id: `set-tab-${id}`, 'aria-controls': 'set-main', onclick: () => go(id) }, sign(mark), el('span', null, name)));
  const nav = el('nav', { class: 'set-nav' }, el('button', { class: 'set-leave', type: 'button', onclick: () => page.close() }, sign('back'), el('span', null, 'Back to editing')), el('div', { class: 'set-tabs', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings' }, tabs));
  const page = el('dialog', { class: 'settings', 'aria-label': 'Settings' }, nav, main);
  function go(id) {
    hush(); lastSection = id;
    const [, name, , about, build, keys] = SECTIONS.find(s => s[0] === id);
    tabs.forEach((t, i) => { const on = SECTIONS[i][0] === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    main.setAttribute('aria-labelledby', `set-tab-${id}`);
    let inside;
    try { inside = build(); } catch (e) { console.error(e); inside = [el('p', { class: 'set-help' }, 'This section could not be opened. The others still work.')]; }
    const back = keys.length > 0 && el('button', { class: 'btn plain set-all', type: 'button', onclick: () => settings.reset(...keys) }, sign('reset', 14), 'All of this back to the original');
    if (back) { const look = () => { back.disabled = keys.every(k => settings.isOriginal(k)); }; for (const k of keys) ears.push(settings.on(k, look)); look(); }
    main.replaceChildren(el('div', { class: 'set-in' }, el('header', { class: 'set-head' }, el('div', null, el('h2', null, name), el('p', { class: 'set-help' }, about)), back), inside));
    main.scrollTop = 0;
  }
  nav.addEventListener('keydown', e => {
    const i = tabs.indexOf(document.activeElement), to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault(); const n = (to + tabs.length) % tabs.length; go(SECTIONS[n][0]); tabs[n].focus();
  });
  page.addEventListener('cancel', e => { if (catching) e.preventDefault(); });
  page.addEventListener('close', () => { hush(); page.remove(); shownPage = null; came?.isConnected && came.focus?.(); });
  shownPage = { go }; document.body.append(page); go(want); page.showModal();
  tabs.find(t => t.tabIndex === 0).focus();
}
