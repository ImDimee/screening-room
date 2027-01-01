// The fixed list of changes the chat box can make, and the check each one goes through before it is done.
// A built-in command and an AI's answer both become this same list. Anything not on it is left out and said so.
// No page and no network here: plain data in, operations of core/ops.js out.

export const DOES = ['cut', 'silences', 'delete', 'split', 'caption', 'captions', 'zoom', 'zoom loud', 'fade', 'transition', 'speed', 'volume', 'look', 'shape', 'format', 'title'];
export const SHAPES = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '3:4': [1440, 1920], '4:5': [1080, 1350] };
export const FORMATS = { 'white-bar': 'White bar', 'moving-line': 'Moving line' };
const TRANSITIONS = ['fade', 'dissolve', 'slide', 'zoom', 'wipe'];

const num = v => typeof v === 'number' && Number.isFinite(v);
const r3 = v => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const words = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max) : '');
export const clock = t => { const c = Math.max(0, Math.floor((t || 0) * 10 + 1e-6)), s = Math.floor(c / 10); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${c % 10 ? '.' + (c % 10) : ''}`; };
const long = s => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s * 10) / 10} s`);

/** Overlapping ranges become one. */
export function joinRanges(list) {
  const out = [];
  for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) { const last = out[out.length - 1]; if (last && a <= last[1] + 1e-3) last[1] = Math.max(last[1], b); else if (b > a) out.push([a, b]); }
  return out;
}
/** What is left of `from` when `off` is taken away. */
export function takeAway(from, off) {
  let left = joinRanges(from);
  for (const [a, b] of joinRanges(off)) left = left.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, a], [b, y]].filter(([p, q]) => q - p > 1e-3)));
  return left;
}

const kindOf = (track, clip) => (clip.type === 'text' ? 'caption' : clip.type === 'video' ? 'video' : clip.type === 'image' ? 'picture' : clip.type === 'audio' ? (track.kind === 'music' ? 'music' : 'sound') : null);

/** The clips with short names (C1, C2 ...), so an AI never needs an id, a file name or a path. */
export function clipList(comp) {
  const rows = [];
  for (const track of comp?.tracks || []) for (const clip of track.clips || []) {
    const kind = kindOf(track, clip);
    if (kind && clip.part !== 'face') rows.push({ id: String(clip.id),        // the face copy of a format follows its own video
      kind, row: track.name || track.kind, start: clip.start, end: clip.end ?? clip.start + clip.dur, clip, track });
  }
  rows.sort((a, b) => a.start - b.start || (a.kind === 'caption') - (b.kind === 'caption'));
  rows.forEach((r, i) => { r.name = `C${i + 1}`; });
  return rows;
}

/**
 * list: changes as on the fixed list. ctx: { comp (from run.js), selection: [ids], hear(): Promise<{ cuts, moments, speech }>, smart: { suggestZooms, makeCaptions } }
 * -> { ops, made: [{ t, text }], left: [sentences], format: null | { id, setup }, needWords }
 * All times are those of the video as it is now, so taking stretches out always comes last.
 */
const GROW = { big: 1.4, bigger: 1.3, small: 0.7, smaller: 0.77 };
const INK = { red: '#ff4040', blue: '#4da3ff', green: '#3ddc5b', yellow: '#ffe14d', white: '#ffffff', black: '#000000', orange: '#ff9a2e', pink: '#ff7ac8', purple: '#b57bff', cyan: '#3fe0f0', gold: '#ffc83d', gray: '#b8b8b8' };
const SILENT = 'This video is silent from start to end, so I cannot find quiet or loud parts in it.';
export async function toOps(list, ctx) {
  const comp = ctx.comp, made = [], left = [], total = comp?.duration || 0, frame = 1 / (comp?.fps || 30);
  const first = [], byClip = [], texts = [], cuts = [], zooms = [], styles = [];
  const shape = (Array.isArray(list) ? list : []).filter(c => c?.do === 'shape' && Object.hasOwn(SHAPES, c.shape)).pop(), [W, H] = shape ? SHAPES[shape.shape] : [comp?.width || 1920, comp?.height || 1080], usual = Math.round(Math.min(W, H) * 0.074);
  // With a face camera on top, "top" is the first free place under it.
  const most = v => Array.isArray(v) ? Math.max(...v.map(k => k[1])) : v, face = (comp?.tracks || []).filter(t => !t.hidden).flatMap(t => t.clips).find(c => c.part === 'face' && !c.hidden);
  const under = !shape && face ? most(face.y) + most(face.h) / 2 : 0, top = under > H * 0.1 && under < H * 0.45 ? under / H + 0.043 : 0.16;
  /** Size, place and color of words on the screen, in the numbers of the picture. */
  const dress = (c, was) => ({ ...(Object.hasOwn(GROW, c.size ?? '') ? { size: Math.round(clamp(was * GROW[c.size], 12, Math.min(W, H) * 0.2)) } : {}), ...(Object.hasOwn(INK, c.color ?? '') ? { fill: INK[c.color] } : {}),
    ...(['top', 'middle', 'bottom'].includes(c.place) ? { x: Math.round(W / 2), y: Math.round(H * { top, middle: 0.5, bottom: H > W ? 0.74 : 0.86 }[c.place]) } : {}) });
  let format = null, needWords = false, speeds = [];
  if (!comp || !(total > 0)) return { ops: [], made, left: ['Open a video first.'], format, needWords };
  const clips = clipList(comp), chosen = new Set((ctx.selection || []).map(String));
  // The face copy of a format stands for the video it was made from.
  const all = (comp.tracks || []).flatMap(t => t.clips); for (const f of all) if (f.part === 'face' && f.link && chosen.has(String(f.id))) for (const c of all) if (c.link === f.link && Math.abs(c.start - f.start) < 0.002) chosen.add(String(c.id));
  const no = why => { left.push(why); };
  const range = c => {
    if (!num(c.from) || !num(c.to)) { no('A change without a clear time was left out.'); return null; }
    const a = clamp(c.from, 0, total), b = clamp(c.to, 0, total);
    if (b - a < frame) { no(`${clock(c.from)} to ${clock(c.to)} is not inside the video, so that was left out.`); return null; }
    return [r3(a), r3(b)];
  };
  // Which clip is meant: its short name, "selected", or the only one there is.
  const pick = (c, kinds, what) => {
    const fit = clips.filter(x => kinds.includes(x.kind));
    if (typeof c.clip === 'string' && /^c\d{1,5}$/i.test(c.clip.trim())) {
      const one = clips.find(x => x.name === c.clip.trim().toUpperCase());
      if (one && kinds.includes(one.kind)) return [one];
      no(`${c.clip.trim().toUpperCase()} cannot ${what}, so that was left out.`); return [];
    }
    const films = fit.filter(x => x.kind === 'video');
    if (c.clip === 'all') return films.length ? films : fit;
    if (c.clip === 'captions') { const t = clips.filter(x => x.kind === 'caption' && x.clip.part !== 'bar'); if (!t.length) no('There are no captions yet.'); return t; }
    if (c.clip === 'voice') { const v = clips.filter(x => x.track.kind === 'voice'); return v.length ? v : films; }
    if (c.clip === 'game') return films;
    if (c.clip === 'joins') return films.filter(x => comp.main.some(v => Math.abs(v.start - x.start) < frame) && x.start > frame);
    if (c.clip === 'part') return films.filter(x => Math.min(x.end, c.to) - Math.max(x.start, c.from) > (x.end - x.start) / 2);
    if (c.clip === 'music') { const m = clips.filter(x => x.kind === 'music' && kinds.includes('music')); if (!m.length) no('There is no music in this video yet.'); return m; }
    const sel = fit.filter(x => chosen.has(x.id));
    if (sel.length) return sel;
    // Nothing is picked: a deletion never picks for the person. "This" is the piece at the white line; anything else means the whole video.
    if (what === 'be deleted') { no('Click the clip that should go first. Then say "delete this".'); return []; }
    if (fit.length === 1) return fit;
    if (what !== 'get a transition' && films.length) { const at = c.clip === 'this' ? films.filter(x => num(ctx.time) && ctx.time >= x.start - 1e-3 && ctx.time < x.end) : films; if (at.length) return at; }
    no(fit.length ? `Click the clip that should ${what}, then ask again.` : `There is no clip that can ${what}.`); return [];
  };

  for (const c of Array.isArray(list) ? list.slice(0, 500) : []) {
    const what = c && typeof c === 'object' ? c.do : null;
    switch (what) {
      case 'cut': { const r = range(c); if (r) { cuts.push(r); made.push({ t: r[0], text: `Took out ${clock(r[0])} to ${clock(r[1])}` }); } break; }
      case 'keep': {
        const r = range(c); if (!r) break;
        const off = takeAway([[0, total]], [r]).filter(([a, b]) => b - a > frame / 2); if (!off.length) { no('That is already the whole video.'); break; }
        cuts.push(...off); made.push({ t: r[0], text: `Kept ${clock(r[0])} to ${clock(r[1])} and took out the rest` }); break;
      }
      case 'length': {
        const goal = num(c.seconds) ? c.seconds : 0; if (goal < 0.5) { no('A length without a time was left out.'); break; }
        if (goal >= total - frame) { no(`The video is ${clock(total)} long now, so nothing had to go for the length.`); break; }
        let a = 0, why = 'from the start';
        if (c.how === 'loud') {
          const { moments } = await ctx.hear(); if (!moments.length) { no('No loud moments were found, so nothing was cut. Say which part to keep, like: keep 0:05 to 0:15.'); break; }
          const worth = m => 10 ** ((num(m.db) ? m.db : -12) / 20) * Math.max(0.1, m.end - m.start), sum = x => moments.reduce((n, m) => n + (m.start >= x - 1e-6 && m.end <= x + goal + 1e-6 ? worth(m) : 0), 0);
          const spots = moments.map(m => clamp(m.start - Math.min(1, goal / 4), 0, total - goal)); a = spots.reduce((best, x) => (sum(x) > sum(best) + 1e-9 ? x : best), spots[0]);
          why = 'the loudest part. I cannot tell if it is the best part';
        }
        cuts.push(...takeAway([[0, total]], [[a, a + goal]]).filter(([x, y]) => y - x > frame / 2)); made.push({ t: a, text: `Kept ${clock(a)} to ${clock(a + goal)}, ${why}` }); break;
      }
      case 'caption style': {
        const old = clips.filter(x => x.kind === 'caption' && x.clip.part !== 'bar'); if (!old.length && !texts.length) { no('There are no captions yet. Say "add captions" first.'); break; }
        const s = dress(c, old.length ? (num(old[0].clip.size) ? old[0].clip.size : usual) : usual); if (!Object.keys(s).length) { no('That look is not one I know. Say a size, a color or a place.'); break; }
        styles.push({ type: 'styleCaptions', ...(texts.length ? {} : { ids: old.map(x => x.id) }), ...s });
        made.push({ t: old[0]?.start || texts[0]?.start || 0, text: `Captions: ${[s.size && c.size, s.fill && c.color, s.y && `at the ${c.place}`].filter(Boolean).join(', ')}` }); break;
      }
      case 'bar text': {
        const bar = clips.find(x => x.kind === 'caption' && x.clip.part === 'bar'), text = words(c.text, 90); if (!bar || !text) { no('There is no white bar with words yet.'); break; }
        styles.push({ type: 'setText', id: bar.id, text }); made.push({ t: bar.start, text: `The bar says “${text}”` }); break;
      }
      case 'silences': {
        const heard = await ctx.hear(), found = joinRanges(heard.cuts), s = found.reduce((n, [a, b]) => n + b - a, 0);
        if (!heard.speech.length) { no(SILENT); break; }
        if (!found.length) { no('No quiet parts were found, so nothing was cut.'); break; }
        cuts.push(...found); made.push({ t: found[0][0], text: `Took out ${found.length} quiet ${found.length === 1 ? 'part' : 'parts'}, ${long(s)} in all` });
        break;
      }
      case 'delete': for (const x of pick(c, ['video', 'picture', 'caption', 'sound', 'music'], 'be deleted')) { byClip.push([2, { type: 'delete', ids: [x.id] }]); made.push({ t: x.start, text: `Deleted ${x.kind === 'caption' ? 'the caption' : `the ${x.kind}`} at ${clock(x.start)}` }); } break;
      case 'split': {
        if (!num(c.at) || c.at <= frame || c.at >= total - frame) { no('The place for the cut is not inside the video.'); break; }
        byClip.push([3, { type: 'split', at: r3(c.at) }]); made.push({ t: c.at, text: `Cut at ${clock(c.at)}` }); break;
      }
      case 'caption': {
        const text = words(c.text, 300), r = text ? range(c) : null;
        if (!text) no('An empty caption was left out.');
        if (r) { texts.push({ start: r[0], end: r[1], text, look: dress(c, usual) }); made.push({ t: r[0], text: `Caption “${text.length > 40 ? text.slice(0, 40) + '…' : text}”` }); }
        break;
      }
      case 'captions': {
        const said = words(c.words, 20000), known = ctx.timed?.length ? ctx.timed : null;
        if (!said && !known) { needWords = true; break; }
        const timed = known || spreadWords(said, (await ctx.hear()).speech);
        if (!timed.length) { no('No speech was found to put the words on.'); break; }
        const items = ctx.smart.makeCaptions(timed, { mode: 'group', maxWords: 4, maxChars: 24 }).map(i => ({ start: r3(i.start), end: r3(i.end), text: i.text, ...(i.words ? { words: i.words.map(w => [r3(w.start), w.text, r3(w.end)]) } : {}) }));
        texts.push(...items); made.push({ t: items[0]?.start || 0, text: `Added ${items.length} captions from your words. Check their times.` });
        break;
      }
      case 'zoom': case 'zoom loud': {
        let spots = [];
        if (what === 'zoom') { const r = range(c); if (r) spots = [{ a: r[0], b: r[1], scale: num(c.scale) ? clamp(c.scale, 1.02, 4) : 1.3 }]; }
        else {
          const heard = await ctx.hear();
          spots = ctx.smart.suggestZooms([], heard.moments).map(z => ({ a: z.time, b: Math.min(total, z.time + z.length), scale: clamp(z.strength, 1.02, 4) }));
          if (!spots.length) no(heard.speech.length ? 'No loud moments were found to zoom in on.' : SILENT);
        }
        for (const s of spots) {
          if (!comp.main.some(v => Math.min(s.b, v.start + v.dur) - Math.max(s.a, v.start) >= 0.15)) { no(`There is no video at ${clock(s.a)} to zoom in on.`); continue; }
          if (zooms.some(z => s.a < z.b && s.b > z.a)) { no(`Two zooms at ${clock(s.a)} would overlap, so only the first was made.`); continue; }
          zooms.push(s); made.push({ t: s.a, text: `Zoom at ${clock(s.a)}` });
        }
        break;
      }
      case 'fade': {
        const a = num(c.in) ? clamp(c.in, 0, 10) : 0, b = num(c.out) ? clamp(c.out, 0, 10) : 0;
        if (!a && !b) { no('A fade without a length was left out.'); break; }
        // what: 'sound' never touches the picture, 'picture' never the sound, nothing said is both. No clip named: in at the first clip of the row, out at the last one.
        const only = c.what === 'sound', heard = x => x.kind !== 'video' || x.clip.audio !== false, kinds = only ? ['video', 'sound', 'music'] : ['video', 'picture', 'caption', 'sound', 'music'];
        const edges = row => { const f = [...row].sort((p, q) => p.start - q.start)[0], l = [...row].sort((p, q) => q.end - p.end)[0]; return row.length ? f === l ? [[f, a, b]] : [...(a ? [[f, a, 0]] : []), ...(b ? [[l, 0, b]] : [])] : []; };
        let todo;
        if (['music', 'voice', 'game'].includes(c.clip)) todo = edges(pick(c, kinds, 'fade').filter(heard));
        else if (c.clip) todo = pick(c, kinds, 'fade').map(x => [x, a, b]);
        else {
          const row = clips.filter(x => (x.kind === 'video' || x.kind === 'picture') && comp.main.some(v => (v.id != null ? String(v.id) === x.id : Math.abs(v.start - x.start) < frame))), rest = only ? clips.filter(x => x.kind === 'music' || x.track.kind === 'voice') : [];
          todo = [...edges((row.length ? row : pick(c, kinds, 'fade')).filter(x => !only || (x.kind !== 'picture' && heard(x)))),
            ...rest.flatMap(x => { const i = x.start < 0.5 ? a : 0, o = x.end > total - 0.5 ? b : 0; return i || o ? [[x, i, o]] : []; })];
        }
        if (only && !todo.length && !left.length) no('There is no sound to fade.');
        for (const [x, i, o] of todo) {
          if (only && !heard(x)) { no(`The video at ${clock(x.start)} has no sound.`); continue; }
          const fit = v => r3(Math.min(v, (x.end - x.start) / 2)), isSound = x.kind === 'sound' || x.kind === 'music', ear = only || isSound || (x.kind === 'video' && x.clip.audio === true && c.what !== 'picture'), eye = !only && !isSound, at = i ? x.start : Math.max(x.start, x.end - fit(o));
          if (eye) byClip.push([1, { type: 'setFade', id: x.id, ...(i ? { in: fit(i) } : {}), ...(o ? { out: fit(o) } : {}) }]);
          if (ear) byClip.push([1, { type: 'clipSound', id: x.id, ...(i ? { fadeIn: fit(i) } : {}), ...(o ? { fadeOut: fit(o) } : {}) }]);
          made.push({ t: at, text: `Fade ${i && o ? 'in and out' : i ? 'in' : 'out'}, ${x.kind === 'video' ? (eye && ear ? 'picture and sound' : ear ? 'only the sound' : 'only the picture') : `the ${x.kind}`}, at ${clock(at)}` });
        }
        break;
      }
      case 'transition': {
        const type = TRANSITIONS.includes(c.type) ? c.type : 'fade';
        for (const x of pick(c, ['video', 'picture'], 'get a transition')) { byClip.push([1, { type: 'transition', id: x.id, kind: type, dur: r3(num(c.length) ? clamp(c.length, 0.1, 3) : 0.4) }]); made.push({ t: x.start, text: `Transition into the clip at ${clock(x.start)}` }); }
        break;
      }
      case 'speed': {
        if (!num(c.speed) || c.speed <= 0) { no('A speed change without a number was left out.'); break; }
        for (const x of pick(c, ['video', 'sound', 'music'], 'change speed')) { const speed = r3(clamp(c.speed, 0.1, 10)); speeds.push({ op: { type: 'setSpeed', id: x.id, speed }, made: { t: x.start, text: `Speed ${speed}x at ${clock(x.start)}` } }); }
        break;
      }
      case 'volume': {
        if (!num(c.db) && !num(c.change)) { no('A volume change without a number was left out.'); break; }
        for (const x of pick(c, ['video', 'sound', 'music'], 'change volume')) {
          if (x.kind === 'video' && x.clip.audio === false) { no(`The video at ${clock(x.start)} has no sound.`); continue; }
          const gain = Math.round(clamp(num(c.db) ? c.db : (x.clip.gain || 0) + c.change, -60, 24) * 10) / 10;
          byClip.push([1, { type: 'clipSound', id: x.id, gain }]); made.push({ t: x.start, text: gain <= -60 ? `Muted the ${x.kind} at ${clock(x.start)}` : `Volume of the ${x.kind} at ${clock(x.start)}: ${gain > 0 ? '+' : ''}${gain} dB` });
        }
        break;
      }
      case 'look': {
        const look = {};
        for (const [k, a, b] of [['bright', 0.2, 3], ['contrast', 0.2, 3], ['saturate', 0, 3], ['blur', 0, 40]]) if (num(c[k])) look[k === 'bright' ? 'brightness' : k] = r3(clamp(c[k], a, b));
        if (!Object.keys(look).length) { no('A color change without a number was left out.'); break; }
        for (const x of pick(c, ['video', 'picture'], 'change color')) { byClip.push([1, { type: 'setLook', ids: [x.id], ...look }]); made.push({ t: x.start, text: `Changed the picture at ${clock(x.start)}` }); }
        break;
      }
      case 'shape': {
        const s = Object.hasOwn(SHAPES, c.shape) ? SHAPES[c.shape] : null;
        if (!s) { no('That picture shape is not one of 9:16, 16:9, 1:1, 3:4 or 4:5.'); break; }
        first.push({ type: 'canvas', width: s[0], height: s[1] }); made.push({ t: 0, text: `Picture shape ${c.shape}` }); break;
      }
      case 'format': {
        if (!Object.hasOwn(FORMATS, c.format)) { no('That format is not in this version.'); break; }
        format = { id: c.format, setup: words(c.setup, 90) }; break;
      }
      case 'title': { const title = words(c.title, 120); if (title) { first.push({ type: 'title', title }); made.push({ t: 0, text: `Named the project “${title}”` }); } break; }
      default: no(`“${words(String(what ?? 'nothing'), 30)}” is not something this editor can do, so it was left out.`);
    }
  }

  const out = joinRanges(cuts), gone = out.reduce((n, [a, b]) => n + b - a, 0);
  if (out.length && total - gone < 0.5) return { ops: [], made: [], left: ['That would take out the whole video, so nothing was changed.'], format: null, needWords: false };
  const other = out.length || texts.length || styles.length || zooms.length || byClip.length;
  if (speeds.length && other) { no('Change the speed in a request of its own, so that the other times stay right.'); speeds = []; }
  const ops = [...first];
  for (const z of zooms) ops.push({ type: 'addZoom', at: r3(z.a), dur: r3(z.b - z.a), amount: r3(z.scale) });
  ops.push(...byClip.filter(x => x[0] === 1).map(x => x[1]));
  // One text, or a text with a look of its own, goes in by itself. Spoken words go in as one row of captions.
  const alone = texts.filter(t => !t.words && (texts.length === 1 || Object.keys(t.look || {}).length)).slice(0, 60), row = texts.filter(t => !alone.includes(t)).map(({ look, ...t }) => t);
  for (const t of alone) ops.push({ type: 'addText', text: t.text, at: t.start, dur: r3(t.end - t.start), ...t.look });
  if (row.length) ops.push({ type: 'addCaptions', captions: row.sort((a, b) => a.start - b.start).slice(0, 5000) });
  ops.push(...styles);
  const gone2 = byClip.filter(x => x[0] === 2).flatMap(x => x[1].ids);
  if (gone2.length) ops.push({ type: 'delete', ids: [...new Set(gone2)] });
  ops.push(...byClip.filter(x => x[0] === 3).map(x => x[1]));
  if (out.length) ops.push({ type: 'cutRanges', ranges: out.slice(0, 2000).map(([a, b]) => [r3(a), r3(b)]) });
  for (const s of speeds) { ops.push(s.op); made.push(s.made); }
  if (ops.length > 200) return { ops: [], made: [], left: ['That is more than 200 changes at once. Ask for a part of it.'], format: null, needWords: false };
  made.sort((a, b) => a.t - b.t);
  return { ops, made, left: [...new Set(left)], format, needWords, gone: out };
}

/** Typed words, laid over the stretches where somebody speaks: long words get more time. About right, never exact. */
export function spreadWords(text, speech) {
  const list = String(text).split(/\s+/).filter(Boolean), spans = joinRanges(speech || []), all = spans.reduce((n, [a, b]) => n + b - a, 0);
  if (!list.length || !(all > 0)) return [];
  const weight = list.map(w => w.length + 2 + (/[.!?]$/.test(w) ? 3 : /[,;:]$/.test(w) ? 1 : 0)), sum = weight.reduce((a, b) => a + b, 0);
  const at = d => { for (const [a, b] of spans) { if (d <= b - a + 1e-9) return a + d; d -= b - a; } return spans[spans.length - 1][1]; };
  let used = 0;
  return list.map((w, i) => {
    const a = used / sum * all; used += weight[i]; const b = used / sum * all;
    let start = at(a + 1e-6), end = at(b);
    const span = spans.find(([x, y]) => start >= x - 1e-6 && start < y); if (span && end > span[1]) end = span[1];      // a word never runs over a pause
    return { text: w, start, end: Math.max(end, start + 0.04) };
  });
}
