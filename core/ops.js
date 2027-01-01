// Every change a person can make, as one function: applyOp(project, op, { mediaInfo }) returns a new project.
// Cutting, trimming, moving and deleting come from edit.js; text, sound, placing and adding files are here.
// No DOM and no Node: the server uses it now, and a page could use it too.
import { normalizeTimeline, FORMAT } from './comp.js';
import { applyEdit, dropSlivers, EditError } from './edit.js';
import { moreOps } from './more-ops.js';

export { EditError };

const num = v => typeof v === 'number' && Number.isFinite(v);
const r6 = v => Math.round(v * 1e6) / 1e6;
const COLOR = /^#[0-9a-f]{6}$/i;
const short = s => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 40 ? t.slice(0, 40) + '…' : t; };

function idMaker(raw) {
  const used = new Set();
  for (const t of raw.tracks) { used.add(String(t.id)); for (const c of t.clips || []) used.add(String(c.id)); }
  return stem => { let i = 1; while (used.has(stem + i)) i++; used.add(stem + i); return stem + i; };
}

function find(raw, id) {
  for (const track of raw.tracks) { const clip = track.clips.find(c => String(c.id) === String(id)); if (clip) return { track, clip }; }
  throw new EditError('That clip is not in the timeline any more.');
}

/** A new project around one video. `size` and `fps` come from the video itself. */
export function newProject({ title, src, info }) {
  const even = v => Math.max(16, Math.min(4096, Math.round(v / 2) * 2));
  const fps = [24, 25, 30, 50, 60].reduce((best, f) => (Math.abs(f - (info.fps || 30)) < Math.abs(best - (info.fps || 30)) ? f : best), 30);
  return {
    format: FORMAT, title, width: even(info.width), height: even(info.height), fps, background: '#000000', units: 'seconds',
    tracks: [{ id: 'video1', kind: 'video', name: 'Video', clips: [{ id: 'clip1', type: 'video', src, start: 0, in: 0, dur: r6(info.duration), audio: !!info.hasAudio }] }],
  };
}

const TEXT_FIELDS = {
  text: v => typeof v === 'string' && v.trim() && v.length <= 5000,
  size: v => num(v) && v >= 8 && v <= 1000,
  fill: v => COLOR.test(v),
  stroke: v => v === null || COLOR.test(v),
  strokeWidth: v => num(v) && v >= 0 && v <= 100,
  weight: v => [400, 600, 800].includes(v),
  uppercase: v => typeof v === 'boolean',
  align: v => ['left', 'center', 'right'].includes(v),
};
const PLACE_FIELDS = {
  x: v => num(v) && Math.abs(v) <= 20000, y: v => num(v) && Math.abs(v) <= 20000,
  scale: v => num(v) && v >= 0.01 && v <= 20, rotate: v => num(v) && Math.abs(v) <= 3600,
};

function setFields(clip, op, fields) {
  let n = 0;
  for (const [k, ok] of Object.entries(fields)) {
    if (!Object.hasOwn(op, k)) continue;
    if (!ok(op[k])) throw new EditError(k === 'text' ? 'Write some text first (up to 5,000 characters).' : `That value for "${k}" cannot be used.`);
    if (op[k] === null) delete clip[k]; else clip[k] = op[k];
    n++;
  }
  if (!n) throw new EditError('Nothing to change.');
}

/** Tracks an edit left empty go away, so the timeline stays tidy. */
function dropEmpty(raw, before) {
  const had = new Set(before.tracks.filter(t => (t.clips || []).length).map(t => String(t.id)));
  const left = raw.tracks.filter(t => t.clips.length || !had.has(String(t.id)));
  if (left.some(t => t.clips.length)) raw.tracks = left;
}

function own(before, op, opts) {
  const raw = structuredClone(before);
  const { comp } = normalizeTimeline(raw, opts);
  if (!comp) throw new EditError('This project cannot be read, so it cannot be changed.');
  const make = idMaker(raw);
  const done = (summary, ids = []) => ({ raw, summary, ids, select: ids, removed: [] });
  const free = (track, a, b) => track.clips.every(c => { const k = comp.tracks.flatMap(t => t.clips).find(x => x.id === String(c.id)); return !k || k.end <= a + 1e-4 || k.start >= b - 1e-4; });
  const at = num(op.at) ? Math.max(0, Math.min(comp.duration, op.at)) : 0;

  // A text row with room for this clip that can be seen: not hidden, and not under a picture row. If there is none, a new one.
  const textRow = clip => {
    const top = raw.tracks.findLastIndex(t => t.kind !== 'text' && !comp.tracks.find(x => x.id === String(t.id))?.isAudio);
    let track = raw.tracks.filter((t, i) => t.kind === 'text' && !t.hidden && i > top).reverse().find(t => free(t, clip.start, clip.start + clip.dur));
    if (!track) { track = { id: make('captions'), kind: 'text', name: 'Captions', clips: [] }; raw.tracks.push(track); }
    return track;
  };

  switch (op.type) {
    case 'addText': {
      const clip = { id: make('text'), type: 'text', start: r6(Math.min(at, Math.max(0, comp.duration - 0.5))), text: '', size: Math.round(comp.width * 0.075), fill: '#ffffff', stroke: '#000000', strokeWidth: Math.max(2, Math.round(comp.width * 0.009)), x: Math.round(comp.width / 2), y: Math.round(comp.height * 0.72) };
      clip.dur = r6(Math.min(num(op.dur) && op.dur > 0 ? op.dur : 3, comp.duration - clip.start));
      // Upright: it starts under a face camera in the upper third, grows downwards, and stays clear of both edges.
      if (comp.height > comp.width && !Object.hasOwn(op, 'y')) Object.assign(clip, { anchor: 'top', y: Math.round(comp.height * 0.34), maxWidth: Math.round(comp.width * 0.77) });
      const given = keys => Object.fromEntries(keys.filter(k => Object.hasOwn(op, k)).map(k => [k, op[k]]));
      setFields(clip, { text: op.text, ...given(['size']) }, TEXT_FIELDS);
      if (Object.hasOwn(op, 'x') || Object.hasOwn(op, 'y')) setFields(clip, given(['x', 'y']), PLACE_FIELDS);
      textRow(clip).clips.push(clip);
      return done(`Added text: ${short(clip.text)}`, [clip.id]);
    }
    case 'setTime': {                                                // start and end of a text or picture in one step
      const { track, clip } = find(raw, op.id);
      if (!['text', 'image'].includes(clip.type)) throw new EditError('Select a text or picture first.');
      if (!num(op.start) || !num(op.end) || op.start < 0 || op.end > comp.duration + 0.01 || op.end - op.start < 1 / comp.fps - 1e-6) throw new EditError(`Start and end must lie between 0 and ${comp.duration.toFixed(2)} seconds, the end after the start.`);
      delete clip.at; delete clip.end;
      clip.start = r6(op.start); clip.dur = r6(op.end - op.start);
      for (const k of ['enter', 'exit']) if (clip[k]?.dur > clip.dur) clip[k] = { ...clip[k], dur: clip.dur };
      const others = { clips: track.clips.filter(c => c !== clip) };
      if (!free(others, clip.start, clip.start + clip.dur)) {        // something else is there on this row: another row, or a new one
        track.clips = others.clips;
        if (clip.type === 'text') textRow(clip).clips.push(clip);
        else raw.tracks.splice(raw.tracks.indexOf(track) + 1, 0, { id: make('pictures'), kind: 'video', name: 'Picture', clips: [clip] });
      }
      return done('Changed when it is on screen', [clip.id]);
    }
    case 'canvas': {                                                 // another shape, such as upright; videos fill it by themselves
      const ok = v => Number.isInteger(v) && v >= 16 && v <= 4096 && v % 2 === 0;
      if (!ok(op.width) || !ok(op.height)) throw new EditError('Width and height must be even numbers from 16 to 4096.');
      const kx = op.width / comp.width, ky = op.height / comp.height;
      raw.width = op.width; raw.height = op.height;
      for (const c of raw.tracks.flatMap(t => t.clips)) {            // everything placed by hand keeps its place in the picture
        if (num(c.x)) c.x = Math.round(c.x * kx);
        if (num(c.y)) c.y = Math.round(c.y * ky);
        if (num(c.maxWidth)) c.maxWidth = Math.round(c.maxWidth * kx);
        if (c.type === 'text' && num(c.size)) c.size = Math.max(8, Math.min(1000, Math.round(c.size * kx)));
      }
      return { raw, summary: `Changed the picture to ${op.width} x ${op.height}`, ids: [], select: null, removed: [] };
    }
    case 'setText': {
      const { clip } = find(raw, op.id);
      if (clip.type !== 'text') throw new EditError('Select a text first.');
      if (Object.hasOwn(op, 'text')) delete clip.words;           // word times belong to the old words
      setFields(clip, op, TEXT_FIELDS);
      return done(`Changed text: ${short(clip.text)}`, [clip.id]);
    }
    case 'setPlace': {
      const { clip } = find(raw, op.id);
      if (!['text', 'video', 'image'].includes(clip.type)) throw new EditError('Select a text, picture or video first.');
      setFields(clip, op, PLACE_FIELDS);
      return done('Changed the place on screen', [clip.id]);
    }
    case 'addMedia': {
      const info = op.info;                                        // filled in by the server, never by the page
      if (!info) throw new EditError('That file could not be read.');
      const name = String(op.src).split(/[\\/]/).pop();
      if (op.kind === 'video') {
        const main = raw.tracks.find(t => t.kind === 'video' && t.clips.some(c => c.type === 'video'));
        const end = main ? Math.max(0, ...comp.tracks.find(t => t.id === String(main.id)).clips.map(c => c.end)) : 0;
        const clip = { id: make('clip'), type: 'video', src: op.src, start: r6(end), in: 0, dur: r6(info.duration), audio: !!info.hasAudio };
        if (main) main.clips.push(clip); else raw.tracks.unshift({ id: make('video'), kind: 'video', name: 'Video', clips: [clip] });
        return done(`Added ${name}`, [clip.id]);
      }
      if (op.kind === 'image') {
        const clip = { id: make('picture'), type: 'image', src: op.src, start: r6(Math.min(at, Math.max(0, comp.duration - 0.5))), dur: 3, fit: 'contain' };
        clip.dur = r6(Math.min(3, comp.duration - clip.start));
        const over = raw.tracks.findIndex(t => t.kind === 'text');       // pictures lie under the text
        raw.tracks.splice(over < 0 ? raw.tracks.length : over, 0, { id: make('pictures'), kind: 'video', name: 'Picture', clips: [clip] });
        return done(`Added ${name}`, [clip.id]);
      }
      const start = Math.min(at, comp.duration - 1 / comp.fps);
      const long = info.duration > 20;                               // a song: it starts well under the voice
      const clip = { id: make('sound'), type: 'audio', src: op.src, start: r6(start), in: 0, dur: r6(Math.min(info.duration, comp.duration - start)), gain: long ? -16 : -6 };
      raw.tracks.push({ id: make('audio'), kind: long ? 'music' : 'sfx', name: long ? 'Music' : 'Sound', clips: [clip] });
      return done(`Added ${name}`, [clip.id]);
    }
    case 'clipSound': {
      const { clip } = find(raw, op.id);
      const seen = comp.tracks.flatMap(t => t.clips).find(c => c.id === String(op.id));
      if (!seen || !(seen.type === 'audio' || (seen.type === 'video' && seen.audio))) throw new EditError('Select a clip with sound.');
      setFields(clip, op, { gain: v => num(v) && v >= -60 && v <= 24, fadeIn: v => num(v) && v >= 0 && v <= seen.dur, fadeOut: v => num(v) && v >= 0 && v <= seen.dur });
      return done(`Changed the sound of ${short(seen.label)}`, [clip.id]);
    }
    case 'setFade': {                                                // the picture comes in from nothing and goes back to it
      const { clip } = find(raw, op.id), seen = comp.tracks.flatMap(t => t.clips).find(c => c.id === String(op.id));
      if (!seen || !['text', 'video', 'image'].includes(clip.type)) throw new EditError('Select a text, picture or video first.');
      let n = 0;
      for (const [k, to] of [['in', 'enter'], ['out', 'exit']]) {
        if (!Object.hasOwn(op, k)) continue;
        if (!num(op[k]) || op[k] < 0 || op[k] > seen.dur) throw new EditError(`A fade can last from 0 to ${seen.dur.toFixed(2)} seconds here.`);
        if (op[k] === 0) delete clip[to]; else clip[to] = { type: 'fade', dur: r6(op[k]) };
        n++;
      }
      if (!n) throw new EditError('Nothing to change.');
      return done(`Changed the fade of ${short(seen.label)}`, [clip.id]);
    }
    case 'setSpeed': {                                               // the same stretch of the file, played faster or slower
      const { track, clip } = find(raw, op.id), seen = comp.tracks.flatMap(t => t.clips).find(c => c.id === String(op.id));
      if (!seen || !['video', 'audio'].includes(clip.type) || seen.loop) throw new EditError('Select a video or a sound first.');
      if (!num(op.speed) || op.speed < 0.1 || op.speed > 10) throw new EditError('The speed can be from 0.1 to 10 times.');
      const key = clip.type === 'audio' ? 'rate' : 'speed', was = Math.abs(clip[key] ?? 1);
      if (was === 0) throw new EditError('This clip stands still, so it has no speed.');
      clip[key] = (clip[key] ?? 1) < 0 ? -op.speed : op.speed;
      clip.dur = Math.max(r6(1 / comp.fps), r6(seen.dur * was / op.speed));
      for (const [k, to] of [['fadeIn', clip.dur], ['fadeOut', clip.dur]]) if (clip[k] > to) clip[k] = to;
      for (const k of ['enter', 'exit']) if (clip[k]?.dur > clip.dur) clip[k] = { ...clip[k], dur: clip.dur };
      // Longer than before: what follows on the same row moves back, so nothing is covered.
      const later = comp.tracks.find(t => t.id === String(track.id)).clips.filter(c => c.id !== seen.id && c.start >= seen.end - 1e-4);
      const by = later.length ? r6(seen.start + clip.dur - Math.min(...later.map(c => c.start))) : 0;
      if (by > 1e-4) for (const c of track.clips) if (later.some(x => x.id === String(c.id))) c.start = r6((c.start ?? c.at) + by);
      return done(`Changed the speed of ${short(seen.label)} to ${op.speed} times`, [clip.id]);
    }
    case 'trackSet': {
      const track = raw.tracks.find(t => String(t.id) === String(op.track));
      if (!track) throw new EditError('That track is not there any more.');
      const f = { muted: v => typeof v === 'boolean', hidden: v => typeof v === 'boolean', gain: v => num(v) && v >= -60 && v <= 24 };
      setFields(track, op, f);
      return { raw, summary: `Changed track ${track.name || track.id}`, ids: [], select: null, removed: [] };
    }
    case 'title': {
      if (typeof op.title !== 'string' || !op.title.trim() || op.title.length > 120) throw new EditError('Give the project a name (up to 120 characters).');
      raw.title = op.title.trim();
      return { raw, summary: 'Renamed the project', ids: [], select: null, removed: [] };
    }
    default: return null;
  }
}

/** opts.mediaInfo(src) -> { exists, duration, hasAudio, … }. Returns { raw, summary, ids, select, removed }. */
export function applyOp(before, op, opts = {}) {
  if (!op || typeof op !== 'object') throw new EditError('Unknown edit.');
  const more = moreOps(before, op, opts, own);
  // keepRanges stores the end in file units. Only follow content when the
  // old end matched it (allow for separately rounded start and length).
  const finish = result => {
    if ((op.type === 'duplicate' || op.type === 'setSpeed') && before.duration > 0) {
      const end = raw => {
        const { comp } = normalizeTimeline(raw, opts);
        const unit = comp.units === 'frames' ? comp.fps : 1;
        return Math.max(0, ...comp.tracks.flatMap(t => t.clips.map(c => c.end))) * unit;
      };
      if (Math.abs(before.duration - end(before)) <= 1.01e-6) result.raw.duration = end(result.raw);
    }
    return result;
  };
  // Whatever an edit leaves that is shorter than one picture goes away.
  const tidy = r => { const gone = dropSlivers(before, r.raw, 1 / (r.raw.fps || 30)); if (gone.size) { if (/^(add|set[TA]|duplicate)/.test(op.type) && (r.ids || []).length && r.ids.every(x => gone.has(String(x)))) throw new EditError("That would be shorter than one picture. Give it more time."); r.ids = (r.ids || []).filter(x => !gone.has(String(x))); if (Array.isArray(r.select)) r.select = r.select.filter(x => !gone.has(String(x))); } return r; };
  if (more && !more.again) { tidy(more); dropEmpty(more.raw, before); return finish(more); }
  if (more?.again) op = more.again;
  const mine = own(before, op, opts);
  if (mine) return finish(tidy(mine));
  if (!['split', 'trim', 'move', 'delete', 'ripple', 'extract'].includes(op.type)) throw new EditError('Unknown edit.');
  const res = applyEdit(before, op, opts);
  dropEmpty(res.raw, before);
  return res;
}
