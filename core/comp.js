// Timeline normalization and validation.
// Turns a project file into the strict structure the engine draws from, and lists every problem it
// finds. Shared by the browser (preview, export) and the server, so the same file is judged the same
// way everywhere. No DOM access in this file.

import { easeName } from './ease.js';

export const FORMAT = 'own-editor/1';
export const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi']);
export const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'avif']);
export const AUDIO_EXT = new Set(['wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'aif', 'aiff', 'wma']);
export const AUDIO_KINDS = new Set(['voice', 'sfx', 'music', 'audio']);

const TRACK_KIND_ALIAS = {
  video: 'video', visual: 'video', visuals: 'video', footage: 'video', image: 'video', images: 'video', overlay: 'video',
  overlays: 'video', graphics: 'video', background: 'video', picture: 'video', shapes: 'video',
  text: 'text', caption: 'text', captions: 'text', title: 'text', titles: 'text', subtitles: 'text',
  fx: 'fx', effects: 'fx', effect: 'fx', adjustment: 'fx', post: 'fx',
  voice: 'voice', vo: 'voice', voiceover: 'voice', narration: 'voice', dialogue: 'voice', dialog: 'voice', speech: 'voice',
  sfx: 'sfx', sound: 'sfx', sounds: 'sfx', soundeffects: 'sfx', audiofx: 'sfx', foley: 'sfx',
  music: 'music', song: 'music', bgm: 'music', score: 'music', bed: 'music',
  audio: 'audio', mix: 'audio', other: 'audio',
};

const CLIP_TYPE_ALIAS = {
  video: 'video', clip: 'video', footage: 'video', movie: 'video',
  image: 'image', img: 'image', picture: 'image', photo: 'image', still: 'image',
  shape: 'shape', solid: 'shape', rect: 'shape', color: 'shape', gradient: 'shape', circle: 'shape',
  text: 'text', caption: 'text', title: 'text', subtitle: 'text',
  fx: 'fx', effect: 'fx', effects: 'fx', adjust: 'fx', adjustment: 'fx',
  audio: 'audio', sound: 'audio', sfx: 'audio', music: 'audio', voice: 'audio',
  label: 'label', marker: 'label', guide: 'label', info: 'label', note: 'label',
};

export const VISUAL_TYPES = new Set(['video', 'image', 'shape', 'text', 'fx']);

const KNOWN_CLIP_KEYS = new Set([
  'id', 'name', 'type', 'note', 'start', 'at', 'dur', 'duration', 'end', 'src', 'in', 'offset', 'speed', 'pictureShift', 'loop',
  'x', 'y', 'w', 'h', 'scale', 'scaleX', 'scaleY', 'rotate', 'opacity', 'anchor', 'fit', 'crop', 'radius', 'blend',
  'filter', 'flipH', 'flipV', 'enter', 'exit', 'audio', 'gain', 'role',
  'shape', 'fill', 'stroke', 'strokeWidth',
  'text', 'words', 'wordsAt', 'mode', 'group', 'style', 'align', 'maxWidth', 'exitAt',
  'font', 'weight', 'italic', 'size', 'lineHeight', 'letterSpacing', 'uppercase', 'shadow', 'glow', 'box', 'highlight', 'balance',
  'fadeIn', 'fadeOut', 'rate', 'pan', 'lowpass', 'highpass', 'reverse',
  // fx parameters
  'zoom', 'shake', 'shakeFreq', 'ca', 'vignette', 'grain', 'flash', 'exposure', 'contrast', 'saturate', 'temperature',
  'fade', 'glitch', 'pixelate', 'bloom', 'bloomThreshold', 'blur', 'scanlines', 'tint', 'seed', 'hidden', 'muted',
  // what this program writes down for itself: which clips belong together, what a clip is for, the chosen look
  'link', 'part', 'look', 'made', 'follow', 'wholeWidth',
]);

export const FX_PARAMS = ['zoom', 'x', 'y', 'rotate', 'shake', 'shakeFreq', 'ca', 'vignette', 'grain', 'flash', 'exposure',
  'contrast', 'saturate', 'temperature', 'fade', 'glitch', 'pixelate', 'bloom', 'bloomThreshold', 'blur', 'scanlines'];

export const TEXT_STYLE_KEYS = ['font', 'weight', 'italic', 'size', 'lineHeight', 'letterSpacing', 'uppercase', 'fill', 'stroke',
  'strokeWidth', 'shadow', 'glow', 'box', 'align', 'maxWidth', 'highlight', 'balance'];

export function extOf(src) {
  const m = /\.([a-z0-9]+)$/i.exec(String(src || ''));                // file names, never web addresses: # and ? are ordinary letters
  return m ? m[1].toLowerCase() : '';
}

export function kindOfSrc(src) {
  const e = extOf(src);
  if (VIDEO_EXT.has(e)) return 'video';
  if (IMAGE_EXT.has(e)) return 'image';
  if (AUDIO_EXT.has(e)) return 'audio';
  if (e === 'ttf' || e === 'otf' || e === 'woff' || e === 'woff2') return 'font';
  return 'other';
}

export function baseName(p) {
  return String(p || '').split(/[\\/]/).pop() || '';
}

export function fmtTime(t, fps = 60, withFrames = false) {
  if (t == null || !isFinite(t)) return '–';
  const neg = t < 0; t = Math.abs(t);
  const m = Math.floor(t / 60), s = t - m * 60;
  if (withFrames) {
    const whole = Math.floor(s + 1e-9), f = Math.floor((s - whole) * fps + 1e-6);
    return `${neg ? '-' : ''}${m}:${String(whole).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
  }
  return `${neg ? '-' : ''}${m}:${s.toFixed(2).padStart(5, '0')}`;
}

const isNum = v => typeof v === 'number' && isFinite(v);

function parseNum(v, base) {
  if (isNum(v)) return v;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s.endsWith('%')) { const n = parseFloat(s); return isFinite(n) && base != null ? (n / 100) * base : NaN; }
    const n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  }
  return NaN;
}

// number | "50%" | [a, b, ...] (evenly spread over the clip) | [[t, v, ease?], ...] | { keys: [...] }
function animatable(v, ctx) {
  const { u, base, dur, problems, where, key } = ctx;
  if (v == null) return undefined;
  if (isNum(v) || typeof v === 'string') {
    const n = parseNum(v, base);
    if (isNaN(n)) { problems.push({ level: 'error', where, msg: `"${key}" is not a number: ${JSON.stringify(v)}` }); return undefined; }
    return n;
  }
  let arr = Array.isArray(v) ? v : (v && Array.isArray(v.keys) ? v.keys : null);
  if (!arr || arr.length === 0) { problems.push({ level: 'error', where, msg: `"${key}" must be a number or a keyframe list` }); return undefined; }
  let keys;
  if (arr.every(a => !Array.isArray(a) && typeof a !== 'object')) {
    if (arr.length === 1) return parseNum(arr[0], base);
    keys = arr.map((a, i) => ({ t: (dur * i) / (arr.length - 1), v: parseNum(a, base), e: 'linear' }));
  } else {
    keys = arr.map(a => {
      if (Array.isArray(a)) return { t: parseNum(a[0]) * u, v: parseNum(a[1], base), e: a[2] };
      return { t: parseNum(a.t ?? a.time) * u, v: parseNum(a.v ?? a.value, base), e: a.e ?? a.ease };
    });
  }
  for (const k of keys) {
    if (isNaN(k.t) || isNaN(k.v)) { problems.push({ level: 'error', where, msg: `"${key}" has a keyframe that is not [time, value, ease?]` }); return undefined; }
    const en = k.e == null ? 'linear' : easeName(k.e);
    if (!en) { problems.push({ level: 'warn', where, msg: `"${key}" uses unknown ease "${k.e}" (using linear)` }); k.e = 'linear'; } else k.e = en;
  }
  keys.sort((a, b) => a.t - b.t);
  return { k: keys };
}

function normTransition(v, u, isText, hasWords, problems, where, which) {
  if (v == null || v === false || v === 'none' || v === 'cut') return null;
  const o = typeof v === 'string' ? { type: v } : { ...v };
  if (!o.type) { problems.push({ level: 'warn', where, msg: `"${which}" has no type` }); return null; }
  o.type = String(o.type).toLowerCase();
  if (o.to && !o.from) o.from = o.to;
  o.dur = isNum(o.dur) ? o.dur * u : (isNum(o.duration) ? o.duration * u : (o.type === 'flash' ? 0.25 : 0.3));
  if (o.dur <= 0) return null;
  const en = o.ease == null ? null : easeName(o.ease);
  if (o.ease != null && !en) problems.push({ level: 'warn', where, msg: `"${which}" uses unknown ease "${o.ease}"` });
  o.ease = en;
  o.amount = isNum(o.amount) ? o.amount : 1;
  if (isText) {
    o.per = o.per || (hasWords ? 'word' : (o.type === 'scatter' || o.type === 'fall' || o.type === 'type') ? 'char' : 'all');
    if (!['all', 'line', 'word', 'char'].includes(o.per)) { problems.push({ level: 'warn', where, msg: `"${which}.per" must be all, line, word or char` }); o.per = 'all'; }
    o.stagger = isNum(o.stagger) ? o.stagger * u : (o.per === 'char' ? 0.018 : o.per === 'word' ? 0.05 : o.per === 'line' ? 0.08 : 0);
  }
  return o;
}

function inferTrackKind(t, aliases) {
  const k = String(t.kind || '').replace(/[\s_-]/g, '').toLowerCase();
  if (TRACK_KIND_ALIAS[k]) return TRACK_KIND_ALIAS[k];
  const n = String(t.name || t.id || '').toLowerCase();
  if (/voice|narrat|dialog|\bvo\b|speech/.test(n)) return 'voice';
  if (/sfx|sound|foley|whoosh|impact/.test(n)) return 'sfx';
  if (/music|song|score|bgm|\bbed\b/.test(n)) return 'music';
  if (/caption|text|title|subtitle/.test(n)) return 'text';
  if (/\bfx\b|effect|adjust|grade|post/.test(n)) return 'fx';
  const first = (t.clips || [])[0];
  if (first) {
    const ty = inferClipType(first, null, aliases);
    if (ty === 'audio') return 'audio';
    if (ty === 'text') return 'text';
    if (ty === 'fx') return 'fx';
  }
  return 'video';
}

function inferClipType(c, trackKind, aliases) {
  if (c.type != null) {
    const k = String(c.type).replace(/[\s_-]/g, '').toLowerCase();
    if (CLIP_TYPE_ALIAS[k]) return CLIP_TYPE_ALIAS[k];
    return null;
  }
  if (c.src) {
    const k = kindOfSrc(aliases && aliases[c.src] != null ? aliases[c.src] : c.src);      // "src" may be a name from "media"
    if (k === 'video') return AUDIO_KINDS.has(trackKind) ? 'audio' : 'video';
    if (k === 'image' || k === 'audio') return k;
  }
  if (c.text != null || c.words != null) return 'text';
  if (c.shape != null || c.fill != null) return 'shape';
  if (trackKind === 'text') return 'text';
  if (trackKind === 'fx') return 'fx';
  if (AUDIO_KINDS.has(trackKind)) return 'audio';
  return null;
}

function defaultTextStyle(W) {
  return {
    font: '"Segoe UI", system-ui, sans-serif', weight: 800, italic: false, size: Math.round(W * 0.067), lineHeight: 1.14,
    letterSpacing: 0, uppercase: false, fill: '#ffffff', stroke: null, strokeWidth: 0, shadow: null, glow: null, box: null,
    align: 'center', maxWidth: Math.round(W * 0.86), highlight: null, balance: true,
  };
}

function normWords(c, u, problems, where) {
  if (c.words == null) return null;
  if (!Array.isArray(c.words)) { problems.push({ level: 'error', where, msg: '"words" must be a list' }); return null; }
  const abs = String(c.wordsAt || 'clip').toLowerCase() === 'timeline';
  const start = (c.start ?? c.at ?? 0) * u;
  const out = [];
  for (const w of c.words) {
    let t, e, s;
    if (Array.isArray(w)) { t = w[0]; s = w[1]; e = w[2]; }
    else if (w && typeof w === 'object') { t = w.t ?? w.start ?? w.time; e = w.end; s = w.w ?? w.word ?? w.text; }
    else if (isNum(w)) { t = w; s = null; }
    if (!isNum(t)) { problems.push({ level: 'error', where, msg: '"words" entries need a time: [time, "word"]' }); return null; }
    let tt = t * u, ee = isNum(e) ? e * u : null;
    if (abs) { tt -= start; if (ee != null) ee -= start; }
    out.push({ t: tt, end: ee, w: s == null ? null : String(s) });
  }
  return out;
}

/** The number of the picture that is on the screen at this time. The preview, stepping, cutting and trimming all ask here, so a cut
 *  lands on the picture a person is looking at. Times are kept with six digits, so one can lie a hair before its picture. */
export const frameAt = (t, fps) => Math.max(0, Math.floor((t + 2e-5) * fps));

/**
 * @param raw   a parsed project file
 * @param opts  { mediaInfo(src) -> { exists, duration, hasAudio, hasVideo, width, height, fps } | null }
 */
export function normalizeTimeline(raw, opts = {}) {
  const problems = [];
  const mediaInfo = opts.mediaInfo || (() => null);
  const P = (level, where, msg, extra) => problems.push({ level, where, msg, ...(extra || {}) });

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { comp: null, problems: [{ level: 'error', where: 'file', msg: 'The timeline must be a JSON object.' }] };
  }
  if (raw.format !== FORMAT) P('warn', 'file', `"format" should be "${FORMAT}" (found ${JSON.stringify(raw.format)})`);

  const W = isNum(raw.width) && raw.width > 0 ? Math.round(raw.width) : 0;
  const H = isNum(raw.height) && raw.height > 0 ? Math.round(raw.height) : 0;
  const fps = isNum(raw.fps) && raw.fps > 0 ? raw.fps : 0;
  if (!W || !H) P('error', 'file', '"width" and "height" are required: the video\'s own shape, and the finished video\'s exact size (for example 1080 x 1920 or 1920 x 1080).');
  if (!fps) P('error', 'file', '"fps" is required (for example 60).');
  const comp = {
    format: FORMAT,
    title: String(raw.title || 'Untitled'),
    width: W || 1080, height: H || 1920, fps: fps || 60,
    background: typeof raw.background === 'string' ? raw.background : '#000000',
    units: String(raw.units || 'seconds').toLowerCase() === 'frames' ? 'frames' : 'seconds',
    fonts: [], styles: {}, tracks: [], markers: [], srcs: [],
  };
  if (raw.units != null && !['seconds', 'frames'].includes(String(raw.units).toLowerCase())) P('warn', 'file', '"units" must be "seconds" or "frames"');
  const u = comp.units === 'frames' ? 1 / comp.fps : 1;
  const CW = comp.width, CH = comp.height;
  const aliases = raw.media && typeof raw.media === 'object' ? raw.media : {};
  const srcSet = new Set();
  const useSrc = s => { const r = aliases[s] != null ? String(aliases[s]) : String(s); srcSet.add(r); return r; };

  // fonts
  if (Array.isArray(raw.fonts)) {
    for (const f of raw.fonts) {
      if (!f || !f.family) { P('warn', 'fonts', 'a font entry needs "family"'); continue; }
      comp.fonts.push({ family: String(f.family), src: f.src ? useSrc(f.src) : null, weight: f.weight != null ? String(f.weight) : 'normal', style: f.style || 'normal' });
    }
  }
  // styles
  const baseStyle = defaultTextStyle(CW);
  if (raw.styles && typeof raw.styles === 'object') {
    for (const [name, st] of Object.entries(raw.styles)) if (st && typeof st === 'object') comp.styles[name] = st;
  }
  // markers
  if (Array.isArray(raw.markers)) {
    for (const m of raw.markers) {
      const t = isNum(m) ? m : (m && isNum(m.t) ? m.t : NaN);
      if (isNaN(t)) continue;
      comp.markers.push({ t: t * u, name: m && m.name ? String(m.name) : '', color: m && m.color ? String(m.color) : null });
    }
    comp.markers.sort((a, b) => a.t - b.t);
  }

  if (!Array.isArray(raw.tracks) || raw.tracks.length === 0) P('error', 'file', '"tracks" is required: a list of tracks, back layer first.');
  const ids = new Set();
  let maxEnd = 0;
  const tracksIn = Array.isArray(raw.tracks) ? raw.tracks : [];
  const gameRow = tracksIn.find(t => Array.isArray(t?.clips) && t.clips.some(c => c?.type === 'video' && c.part !== 'face'));
  tracksIn.forEach((tr, ti) => {
    if (!tr || typeof tr !== 'object') { P('error', `track ${ti + 1}`, 'a track must be an object'); return; }
    const kind = inferTrackKind(tr, aliases);
    const track = {
      id: String(tr.id || `${kind}${ti + 1}`), name: String(tr.name || tr.id || kind[0].toUpperCase() + kind.slice(1)), kind,
      isAudio: AUDIO_KINDS.has(kind), index: comp.tracks.length,
      gain: isNum(tr.gain) ? tr.gain : 0, muted: !!tr.muted, hidden: !!tr.hidden, duck: null, clips: [],
    };
    if (tr.duck && typeof tr.duck === 'object') {
      const d = tr.duck;
      track.duck = {
        under: Array.isArray(d.under) ? d.under.map(String) : [String(d.under || 'voice')],
        by: isNum(d.by) ? -Math.abs(d.by) : -8,
        attack: isNum(d.attack) ? d.attack * u : 0.12, release: isNum(d.release) ? d.release * u : 0.35,
      };
    }
    let cursor = 0;
    const clipsIn = Array.isArray(tr.clips) ? tr.clips : [];
    if (!Array.isArray(tr.clips)) P('error', `track "${track.name}"`, '"clips" must be a list');
    clipsIn.forEach((c, ci) => {
      const tWhere = `track "${track.name}" clip ${ci + 1}`;
      if (!c || typeof c !== 'object') { P('error', tWhere, 'a clip must be an object'); return; }
      const type = inferClipType(c, kind, aliases);
      let id = c.id != null ? String(c.id) : `${track.id}.${ci + 1}`;
      const where = `clip "${id}" (${track.name})`;
      if (!type) { P('error', where, c.type != null ? `unknown clip type "${c.type}"` : 'cannot tell what kind of clip this is: add "type" (video, image, text, shape, fx, audio, label)', { clipId: id }); return; }
      if (ids.has(id)) { P('error', where, `duplicate clip id "${id}"`, { clipId: id }); id = `${id}#${ci + 1}`; }
      ids.add(id);
      for (const k of Object.keys(c)) if (!KNOWN_CLIP_KEYS.has(k)) P('warn', where, `unknown field "${k}" is ignored`, { clipId: id });

      const startRaw = c.start ?? c.at;
      const start = isNum(startRaw) ? startRaw * u : cursor;
      if (startRaw != null && !isNum(startRaw)) P('error', where, '"start" must be a number', { clipId: id });
      const src = c.src != null ? useSrc(c.src) : null;
      const info = src ? mediaInfo(src) : null;
      if (src && info && info.exists === false) P('error', where, `file not found: ${src}`, { clipId: id });
      const speed = isNum(c.speed) ? c.speed : 1;
      const srcIn = isNum(c.in) ? c.in * u : (isNum(c.offset) ? c.offset * u : 0);
      const rate = isNum(c.rate) && c.rate > 0 ? c.rate : 1;

      let dur = isNum(c.dur) ? c.dur * u : (isNum(c.duration) ? c.duration * u : (isNum(c.end) ? c.end * u - start : NaN));
      if (isNaN(dur)) {
        const sd = info && isNum(info.duration) ? info.duration : NaN;
        if (type === 'audio' && !isNaN(sd)) dur = Math.max(0, (sd - srcIn) / rate);
        else if (type === 'video' && !isNaN(sd) && speed !== 0) dur = Math.max(0, (sd - srcIn) / Math.abs(speed));
        else { dur = NaN; }
      }
      const clip = { id, name: c.name ? String(c.name) : '', type, trackId: track.id, trackIndex: track.index, index: track.clips.length,
        start, dur, end: start + dur, note: c.note ? String(c.note) : '', src, hidden: !!c.hidden };
      clip._needsDur = isNaN(dur);
      const A = (key, base, fallbackKey) => animatable(c[key] ?? (fallbackKey ? c[fallbackKey] : undefined), { u, base, dur: isNaN(dur) ? 1 : dur, problems, where, key });

      if (VISUAL_TYPES.has(type)) {
        clip.opacity = A('opacity');
        clip.blend = c.blend ? String(c.blend) : null;
        if (type !== 'fx') {
          clip.x = A('x', CW); clip.y = A('y', CH);
          clip.scale = A('scale'); clip.scaleX = A('scaleX'); clip.scaleY = A('scaleY'); clip.rotate = A('rotate');
          let ax = 0.5, ay = 0.5;
          if (typeof c.anchor === 'string') {
            const s = c.anchor.toLowerCase();
            if (s.includes('left')) ax = 0; if (s.includes('right')) ax = 1; if (s.includes('top')) ay = 0; if (s.includes('bottom')) ay = 1;
          } else if (Array.isArray(c.anchor) && isNum(c.anchor[0]) && isNum(c.anchor[1])) { ax = c.anchor[0]; ay = c.anchor[1]; }
          clip.anchor = [ax, ay];
          if (c.filter && typeof c.filter === 'object') {
            clip.filter = {};
            for (const fk of ['brightness', 'contrast', 'saturate', 'grayscale', 'sepia', 'invert', 'hue', 'blur']) {
              if (c.filter[fk] != null) clip.filter[fk] = animatable(c.filter[fk], { u, dur: isNaN(dur) ? 1 : dur, problems, where, key: 'filter.' + fk });
            }
            for (const fk of Object.keys(c.filter)) if (!(fk in clip.filter)) P('warn', where, `unknown filter "${fk}"`, { clipId: id });
          }
          const isText = type === 'text';
          const hasWords = Array.isArray(c.words);
          clip.enter = normTransition(c.enter, u, isText, hasWords, problems, where, 'enter');
          clip.exit = normTransition(c.exit, u, isText, false, problems, where, 'exit');
        }
      }

      if (type === 'video' || type === 'image') {
        if (!src) P('error', where, `a ${type} clip needs "src"`, { clipId: id });
        clip.fit = ['cover', 'contain', 'fill', 'none'].includes(c.fit) ? c.fit : 'cover';
        if (tr === gameRow && type === 'video' && c.wholeWidth === true && c.part !== 'face') clip.wholeWidth = true;
        if (c.fit != null && clip.fit !== c.fit) P('warn', where, '"fit" must be cover, contain, fill or none', { clipId: id });
        clip.w = A('w', CW); clip.h = A('h', CH);
        clip.radius = isNum(c.radius) ? c.radius : 0;
        clip.flipH = !!c.flipH; clip.flipV = !!c.flipV;
        if (c.crop && typeof c.crop === 'object') {
          clip.crop = { l: +c.crop.l || 0, t: +c.crop.t || 0, r: +c.crop.r || 0, b: +c.crop.b || 0 };
          if (clip.crop.l + clip.crop.r >= 1 || clip.crop.t + clip.crop.b >= 1) { P('error', where, '"crop" removes the whole picture (values are fractions 0-1)', { clipId: id }); clip.crop = null; }
        }
        if (type === 'video') {
          clip.in = srcIn; clip.speed = speed;
          if (isNum(c.pictureShift)) clip.pictureShift = c.pictureShift * u;
          clip.loop = !!c.loop;
          clip.audio = c.audio === true;   // a video clip is silent unless it says "audio": true
          clip.gain = animatable(c.gain ?? 0, { u, dur: isNaN(dur) ? 1 : dur, problems, where, key: 'gain' });
          clip.role = ['voice', 'sfx', 'music', 'audio'].includes(c.role) ? c.role : 'audio';
          clip.fadeIn = isNum(c.fadeIn) ? c.fadeIn * u : 0; clip.fadeOut = isNum(c.fadeOut) ? c.fadeOut * u : 0;
          if (info && info.exists !== false) {
            if (info.hasVideo === false) P('error', where, `${baseName(src)} has no picture`, { clipId: id });
            if (clip.audio && info.hasAudio === false) { P('warn', where, `"audio" is on but ${baseName(src)} has no sound`, { clipId: id }); clip.audio = false; }
            if (isNum(info.duration) && !isNaN(dur) && !clip.loop && speed > 0 && srcIn + dur * speed > info.duration + 0.06) {
              P('warn', where, `runs ${(srcIn + dur * speed - info.duration).toFixed(2)}s past the end of ${baseName(src)} (the last frame will hold)`, { clipId: id });
            }
          }
        }
      } else if (type === 'shape') {
        clip.shape = ['rect', 'circle', 'ellipse'].includes(c.shape) ? c.shape : 'rect';
        clip.fill = c.fill ?? '#ffffff';
        clip.stroke = c.stroke || null; clip.strokeWidth = isNum(c.strokeWidth) ? c.strokeWidth : 0;
        clip.w = A('w', CW); clip.h = A('h', CH);
        clip.radius = isNum(c.radius) ? c.radius : 0;
      } else if (type === 'text') {
        const words = normWords(c, u, problems, where);
        let text = c.text != null ? String(c.text) : (words ? words.map(w => w.w ?? '').join(' ') : '');
        if (!text.trim()) P('error', where, 'a text clip needs "text" (or "words")', { clipId: id });
        clip.text = text;
        clip.words = words;
        const named = typeof c.style === 'string' ? comp.styles[c.style] : null;
        if (typeof c.style === 'string' && !named) P('warn', where, `style "${c.style}" is not defined in "styles"`, { clipId: id });
        const inline = c.style && typeof c.style === 'object' ? c.style : null;
        const st = { ...baseStyle, ...(named || {}), ...(inline || {}) };
        for (const k of TEXT_STYLE_KEYS) if (c[k] !== undefined) st[k] = c[k];
        st.size = parseNum(st.size, CW); if (isNaN(st.size) || st.size <= 0) st.size = baseStyle.size;
        st.maxWidth = parseNum(st.maxWidth, CW); if (isNaN(st.maxWidth) || st.maxWidth <= 0) st.maxWidth = baseStyle.maxWidth;
        st.strokeWidth = isNum(st.strokeWidth) ? st.strokeWidth : 0;
        if (st.stroke && !st.strokeWidth) st.strokeWidth = Math.max(2, Math.round(st.size * 0.08));
        st.align = ['left', 'center', 'right'].includes(st.align) ? st.align : 'center';
        clip.style = st;
        clip.mode = ['block', 'reveal', 'karaoke', 'one'].includes(c.mode) ? c.mode : (words ? 'reveal' : 'block');
        if (c.mode != null && clip.mode !== c.mode) P('warn', where, '"mode" must be block, reveal, karaoke or one', { clipId: id });
        if (!words && clip.mode !== 'block') { P('warn', where, `mode "${clip.mode}" needs "words" timings`, { clipId: id }); clip.mode = 'block'; }
        clip.group = isNum(c.group) && c.group >= 1 ? Math.floor(c.group) : 0;
        clip.exitAt = isNum(c.exitAt) ? c.exitAt * u : null;
      } else if (type === 'fx') {
        clip.fx = {};
        for (const k of FX_PARAMS) {
          if (c[k] != null) { const a = animatable(c[k], { u, dur: isNaN(dur) ? 1 : dur, problems, where, key: k, base: k === 'x' ? CW : k === 'y' ? CH : undefined }); if (a !== undefined) clip.fx[k] = a; }
        }
        clip.seed = isNum(c.seed) ? c.seed : 1;
        if (Object.keys(clip.fx).length === 0) P('warn', where, 'this fx clip sets no effect', { clipId: id });
      } else if (type === 'audio') {
        if (!src) P('error', where, 'an audio clip needs "src"', { clipId: id });
        clip.in = srcIn; clip.rate = rate; clip.loop = !!c.loop; clip.reverse = !!c.reverse;
        clip.gain = animatable(c.gain ?? 0, { u, dur: isNaN(dur) ? 1 : dur, problems, where, key: 'gain' });
        clip.fadeIn = isNum(c.fadeIn) ? c.fadeIn * u : 0; clip.fadeOut = isNum(c.fadeOut) ? c.fadeOut * u : 0;
        clip.pan = isNum(c.pan) ? Math.max(-1, Math.min(1, c.pan)) : 0;
        clip.lowpass = A('lowpass'); clip.highpass = A('highpass');
        clip.text = c.text != null ? String(c.text) : '';
        clip.audio = true;
        if (info && info.exists !== false) {
          if (info.hasAudio === false) P('error', where, `${baseName(src)} has no sound`, { clipId: id });
          if (isNum(info.duration) && !isNaN(dur) && !clip.loop && srcIn + dur * rate > info.duration + 0.06) {
            P('warn', where, `runs ${(srcIn + dur * rate - info.duration).toFixed(2)}s past the end of ${baseName(src)} (silence after that)`, { clipId: id });
          }
        }
      } else if (type === 'label') {
        clip.text = c.text != null ? String(c.text) : '';
      }
      clip.label = clip.name || (type === 'text' ? clip.text.replace(/\s+/g, ' ') : type === 'audio' ? (clip.text || baseName(src)) :
        type === 'label' ? clip.text : type === 'fx' ? 'fx: ' + Object.keys(clip.fx).join(', ') : src ? baseName(src) : type);
      if (type === 'shape' && (c.part === 'bar' || c.part === 'line')) clip.gameBar = true;
      if (clip.wholeWidth && c.link) clip.stackedGame = true;
      track.clips.push(clip);
      if (!clip._needsDur) { cursor = clip.end; if (clip.end > maxEnd) maxEnd = clip.end; }
      else cursor = start;
    });
    comp.tracks.push(track);
  });

  // duration
  let duration = isNum(raw.duration) && raw.duration > 0 ? raw.duration * u : 0;
  if (!duration) duration = maxEnd;
  // Clips without a length run to the next clip on their track, or to the end.
  for (const track of comp.tracks) {
    track.clips.forEach((clip, i) => {
      if (!clip._needsDur) return;
      const next = track.clips.slice(i + 1).find(c => c.start > clip.start);
      const end = next ? next.start : Math.max(duration, clip.start);
      clip.dur = Math.max(0, end - clip.start); clip.end = clip.start + clip.dur;
      if (clip.type !== 'audio' && clip.type !== 'video') P('warn', `clip "${clip.id}" (${track.name})`, 'has no "dur": it runs to the next clip on its track', { clipId: clip.id });
    });
  }
  for (const track of comp.tracks) for (const clip of track.clips) if (clip.end > maxEnd) maxEnd = clip.end;
  if (!duration) duration = maxEnd;
  if (!duration || duration <= 0) { P('error', 'file', 'the timeline has no length: give "duration" or clips with "dur"'); duration = 1; }
  comp.duration = duration;
  comp.frames = Math.max(1, Math.round(duration * comp.fps));
  comp.duration = comp.frames / comp.fps;

  for (const track of comp.tracks) {
    track.clips = track.clips.filter(clip => {
      const where = `clip "${clip.id}" (${track.name})`;
      if (!(clip.dur > 0)) { P('error', where, 'has no length ("dur" must be more than 0)', { clipId: clip.id }); return false; }
      if (clip.start < -1e-6) P('warn', where, 'starts before 0', { clipId: clip.id });
      if (clip.start >= comp.duration) { P('warn', where, `starts after the end of the video (${comp.duration.toFixed(2)}s)`, { clipId: clip.id }); }
      else if (clip.end > comp.duration + 1.5 / comp.fps) P('warn', where, `runs past the end of the video by ${(clip.end - comp.duration).toFixed(2)}s`, { clipId: clip.id });
      clip.f0 = Math.round(clip.start * comp.fps);
      clip.f1 = Math.max(clip.f0 + 1, Math.round(clip.end * comp.fps));
      delete clip._needsDur;
      return true;
    });
    track.clips.forEach((c, i) => { c.index = i; });
  }
  // A sound that is a picture or two longer than the last video must not end the film in black: the last picture stays.
  const shown = comp.tracks.filter(t => !t.isAudio).flatMap(t => t.clips).filter(c => c.type === 'video' || c.type === 'image'), last = Math.max(0, ...shown.map(c => c.f1));
  if (last < comp.frames && comp.frames - last <= 2) for (const c of shown) if (c.f1 === last) c.f1 = comp.frames;
  if (!comp.tracks.some(t => t.clips.length)) P('error', 'file', 'the timeline has no clips');
  comp.srcs = [...srcSet];
  return { comp, problems };
}

/** Every file a raw timeline points to (used by the server before normalization). */
export function collectSrcs(raw) {
  const out = new Set();
  if (!raw || typeof raw !== 'object') return [];
  const aliases = raw.media && typeof raw.media === 'object' ? raw.media : {};
  const add = s => { if (typeof s === 'string' && s) out.add(aliases[s] != null ? String(aliases[s]) : s); };
  if (Array.isArray(raw.fonts)) for (const f of raw.fonts) if (f && f.src) add(f.src);
  if (Array.isArray(raw.tracks)) {
    for (const t of raw.tracks) {
      if (!t || !Array.isArray(t.clips)) continue;
      for (const c of t.clips) {
        if (!c || typeof c !== 'object') continue;
        if (c.src) add(c.src);
      }
    }
  }
  return [...out];
}

/** What differs between two versions of a timeline. */
export function diffComps(a, b) {
  const skip = new Set(['index', 'trackIndex', 'f0', 'f1']);
  const sig = c => JSON.stringify(c, (k, v) => (k[0] === '_' || skip.has(k) ? undefined : v));
  const A = new Map(), B = new Map();
  for (const t of a.tracks) for (const c of t.clips) A.set(c.id, sig(c));
  for (const t of b.tracks) for (const c of t.clips) B.set(c.id, sig(c));
  const added = [], removed = [], changed = [];
  for (const [id, s] of B) { if (!A.has(id)) added.push(id); else if (A.get(id) !== s) changed.push(id); }
  for (const id of A.keys()) if (!B.has(id)) removed.push(id);
  const settings = a.width !== b.width || a.height !== b.height || a.fps !== b.fps || a.duration !== b.duration || a.title !== b.title;
  return { added, removed, changed, settings, any: added.length + removed.length + changed.length > 0 || settings };
}

export function countProblems(problems) {
  let errors = 0, warns = 0;
  for (const p of problems) (p.level === 'error' ? errors++ : warns++);
  return { errors, warns };
}
