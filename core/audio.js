// Sound: loading the pieces a timeline uses, and building the mix as a Web Audio graph.
// The same graph plays live in the preview and is rendered offline for the final file.
import { EASE, av } from './ease.js';
import { Loudness, evenGain } from './loudness.js';

export const SAMPLE_RATE = 48000;
const dB = v => Math.pow(10, v / 20);

/** Everything in the timeline that makes sound: audio clips, and video clips with "audio": true. */
export function audioParts(comp) {
  const out = [];
  for (const track of comp.tracks) {
    if (track.hidden) continue;
    for (const clip of track.clips) {
      if (clip.hidden || !clip.src) continue;
      if (clip.type === 'audio') out.push({ clip, track, rate: clip.rate || 1, reverse: !!clip.reverse });
      else if (clip.type === 'video' && clip.audio) {
        const sp = clip.speed ?? 1;
        if (sp !== 0) out.push({ clip, track, rate: Math.abs(sp), reverse: sp < 0, video: true });
      }
    }
  }
  return out;
}

// Sound is loaded in pieces of half a minute that begin at the same places of a file for every clip, so a cut loads
// nothing anew and a long video never has to be in memory whole. Neighbours overlap a little and fade into each other.
export const PIECE = 30, LAP = 0.01;

// In the version without a server the page holds the files itself. Whoever can read them says so here:
// { sound(file, from, seconds) -> AudioBuffer, wave(file, from, seconds) -> the loudest sample per 5 ms }.
let ownFiles = null;
export function readSoundsWith(reader) { ownFiles = reader; }
const fileNames = new WeakMap(); let fileCount = 0;
function nameOf(file) { if (!fileNames.has(file)) fileNames.set(file, `file:${++fileCount}?`); return fileNames.get(file); }

/** The pieces of one part: { url, at: seconds of the file where it begins, from, to: seconds of the clip it covers }. */
export function piecesOf(part, media) {
  const m = media[part.clip.src];
  if (!m || !m.exists || (m.probe && m.probe.hasAudio === false)) return [];
  if (m.file && ownFiles) return cutUp(part, m, nameOf(m.file)).map(x => ({ ...x, file: m.file }));
  return m.key ? cutUp(part, m, `/api/audio/${m.key}?v=${m.mtimeMs}`) : [];
}
function cutUp(part, m, base) {
  const c = part.clip, r = part.rate;
  if (c.loop) return [{ url: base, at: 0, from: 0, to: c.dur, whole: true }];
  const a = Math.max(0, c.in), b = Math.min(a + c.dur * r, m.probe?.duration || Infinity);
  if (part.reverse) return [{ url: `${base}&in=${a.toFixed(4)}&dur=${(c.dur * r + 0.06).toFixed(4)}`, at: a, from: 0, to: c.dur, whole: true }];
  const out = [];
  for (let n = Math.floor(a / PIECE + 1e-9); n * PIECE < b - 1e-6; n++) {
    out.push({ url: `${base}&in=${n * PIECE}&dur=${PIECE + 0.1}`, at: n * PIECE, from: Math.max(0, (n * PIECE - a) / r), to: Math.min(c.dur, ((n + 1) * PIECE + LAP - a) / r) });
  }
  return out;
}

// ---- decoded buffers, shared by every open timeline -----------------------------------

const bufferCache = new Map();      // url -> { promise, bytes, used }
let cacheBytes = 0;
const CACHE_LIMIT = 200 * 1024 * 1024;      // about eight minutes; what is playing or being mixed is held by its own graph
let decodeCtx = null;

async function fromServer(url) {
  const r = await fetch(url);
  if (!r.ok) { let msg = 'could not read the sound'; try { msg = (await r.json()).error || msg; } catch {} throw new Error(msg); }
  return decodeCtx.decodeAudioData(await r.arrayBuffer());
}
function fetchBuffer(url, file) {
  let e = bufferCache.get(url);
  if (e) { e.used = performance.now(); return e.promise; }
  if (!decodeCtx) decodeCtx = new OfflineAudioContext(2, 1, SAMPLE_RATE);
  e = { bytes: 0, used: performance.now() };
  const cut = new URLSearchParams(url.split('?')[1]);
  e.promise = (file ? ownFiles.sound(file, Number(cut.get('in') || 0), Number(cut.get('dur') || Infinity)) : fromServer(url)).then(buf => {
    if (bufferCache.get(url) !== e) return buf;                        // let go while it was still loading: it no longer counts
    e.bytes = buf.length * buf.numberOfChannels * 4; cacheBytes += e.bytes;
    if (cacheBytes > CACHE_LIMIT) {
      for (const [k, v] of [...bufferCache.entries()].sort((a, b) => a[1].used - b[1].used)) {
        if (cacheBytes <= CACHE_LIMIT * 0.8 || v === e) break;
        bufferCache.delete(k); cacheBytes -= v.bytes;
      }
    }
    return buf;
  }).catch(err => { bufferCache.delete(url); throw err; });
  bufferCache.set(url, e);
  return e.promise;
}

const reversedCache = new WeakMap();
function reversed(buf) {
  if (reversedCache.has(buf)) return reversedCache.get(buf);
  const out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
  for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = new Float32Array(buf.getChannelData(ch)); d.reverse(); out.copyToChannel(d, ch); }
  reversedCache.set(buf, out);
  return out;
}


export const PEAKS_PER_SEC = 200;

const fileWaves = new Map();        // address -> promise of the loudest sample per 5 ms of a whole file, made by the server
function fetchWave(url) {
  if (!fileWaves.has(url)) {
    fileWaves.set(url, fetch(url).then(async r => { if (!r.ok) throw new Error('no waveform'); return Float32Array.from(new Uint8Array(await r.arrayBuffer()), v => (v / 255) ** 2); })
      .catch(e => { fileWaves.delete(url); throw e; }));
  }
  return fileWaves.get(url);
}

export class AudioStore {
  constructor() { this.parts = []; this.problems = []; this.waves = new Map(); this.failed = new Set(); this.rough = new Map(); this.closed = false; this.busy = () => false; this.news = () => {}; }

  /** Finds out which pieces every sounding clip has. Nothing is loaded yet. */
  open(comp, media) {
    this.media = media;
    this.parts = audioParts(comp).map(p => ({ ...p, pieces: piecesOf(p, media).map(x => ({ ...x, buffer: null })) }));
    return this;
  }
  get sounds() { return this.parts.some(p => p.pieces.length); }

  /** Loads the pieces that sound from second `from` to second `to` of the timeline; those far behind are let go. */
  async need(from, to) {
    const jobs = [];
    for (const part of this.parts) for (const x of part.pieces) {
      const a = part.clip.start + x.from, b = part.clip.start + x.to;
      if (b < from - 1 || a > to + PIECE) { x.buffer = null; continue; }
      if (a >= to || b <= from || x.buffer) continue;
      jobs.push(fetchBuffer(x.url, x.file).then(buf => { x.buffer = part.reverse ? reversed(buf) : buf; }).catch(e => {
        if (this.failed.has(part.clip.id)) return;
        this.failed.add(part.clip.id);
        this.problems.push({ level: 'error', where: `clip "${part.clip.id}"`, msg: `sound could not be loaded: ${e.message || e}`, clipId: part.clip.id });
      }));
    }
    await Promise.all(jobs);
    return jobs.length;
  }

  /** The waveforms for the timeline: small, for the whole of each file. */
  async loadWaves() {
    // Two at a time: a long recording with hundreds of cuts would otherwise start hundreds of jobs after every single edit.
    const left = this.parts.slice().reverse(), work = async () => { while (left.length && !this.closed) await one(left.pop()); };
    const one = async part => {
      const c = part.clip, m = this.media[c.src];
      if (!part.pieces.length) return;
      try {
        if (part.pieces[0].file) {
          // Exact waves need the whole sound. In a big recording that would read it from end to end, so there a short
          // piece every few seconds gives the outline first; what is looked at closely is made exact by detail().
          // The size of the whole file counts, however short the piece is: the pieces of a cut recording are still all of it.
          const long = m.probe?.duration || c.dur * part.rate;
          if (!c.loop && m.file.size > 3e8 && ownFiles.sketch) {
            const w = new Float32Array(Math.max(1, Math.ceil(c.dur * part.rate * PEAKS_PER_SEC)));
            this.waves.set(c.id, w); this.rough.set(c.id, { part, file: m.file, from: Math.max(0, c.in), done: new Set(), exact: [] });
            await ownFiles.sketch(m.file, long, Math.max(0, c.in), w, { stop: () => this.closed, wait: () => this.busy(), ready: () => this.news(w) , keep: (a, b) => this.rough.get(c.id).exact.some(x => a < x[1] && b > x[0]) });
            if (part.reverse) { w.reverse(); this.news(w); }
            return;
          }
          const w = await ownFiles.wave(m.file, c.loop ? 0 : Math.max(0, c.in), c.loop ? Infinity : c.dur * part.rate);
          this.waves.set(c.id, part.reverse ? w.slice().reverse() : w);
          return;
        }
        const all = await fetchWave(`/api/waveform/${m.key}?v=${m.mtimeMs}`);
        const from = Math.round((c.loop ? 0 : Math.max(0, c.in)) * PEAKS_PER_SEC);
        const cut = c.loop ? all : all.subarray(from, from + Math.ceil(c.dur * part.rate * PEAKS_PER_SEC));
        this.waves.set(c.id, part.reverse ? cut.slice().reverse() : cut);
      } catch {}                                 // a missing waveform is no reason to stop
    };
    await Promise.all([work(), work()]);
  }
  peaks(clipId) { return this.waves.get(clipId) ?? null; }
  /** Makes the wave exact between two seconds of a clip's own sound. Asked again and again while it is on screen. */
  async detail(clipId, a, b) {
    const r = this.rough.get(clipId), w = this.waves.get(clipId);
    if (!r || !w || r.part.reverse || this.looking || this.busy()) return;
    const PIECE_OF = 15, n = Array.from({ length: Math.ceil(b / PIECE_OF) - Math.floor(a / PIECE_OF) }, (_, i) => Math.floor(a / PIECE_OF) + i).find(i => !r.done.has(i));
    if (n === undefined) return;
    this.looking = true; r.done.add(n);
    try {
      const at = n * PIECE_OF, got = await ownFiles.wave(r.file, r.from + at, PIECE_OF), to = Math.round(at * PEAKS_PER_SEC);
      w.set(got.subarray(0, Math.max(0, w.length - to)), to); r.exact.push([at, at + PIECE_OF]); this.news(w);
    } catch {} finally { this.looking = false; }
  }
}

// ---- the mix ------------------------------------------------------------------------

// Keys → a list of straight segments (eased segments are cut into short pieces).
function flatten(val, dur, map = v => v) {
  if (val == null) return null;
  if (typeof val === 'number') return [{ t: 0, v: map(val) }];
  const keys = val.k, out = [];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (i > 0) {
      const a = keys[i - 1];
      for (let s = 1; s < 8; s++) {
        const x = s / 8;
        out.push({ t: a.t + (k.t - a.t) * x, v: map(a.v + (k.v - a.v) * (EASE[k.e] || EASE.linear)(x)) });
      }
    }
    out.push({ t: k.t, v: map(k.v) });
  }
  return out;
}

function valueAt(keys, t) {
  if (t <= keys[0].t) return keys[0].v;
  const n = keys.length;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  for (let i = 1; i < n; i++) if (t <= keys[i].t) { const a = keys[i - 1], b = keys[i]; return a.v + (b.v - a.v) * ((t - a.t) / ((b.t - a.t) || 1e-9)); }
  return keys[n - 1].v;
}

// Schedule keys on an AudioParam. `lt0` = the key-time that plays at context time `when`.
function automate(param, keys, lt0, when, rate) {
  if (!keys || !keys.length) return;
  // Its first value already now: a start that rounds to just before `when` let one sample through at full volume.
  param.value = valueAt(keys, lt0);
  param.setValueAtTime(valueAt(keys, lt0), when);
  for (const k of keys) if (k.t > lt0) param.linearRampToValueAtTime(k.v, when + (k.t - lt0) / rate);
}

/**
 * Pieces of one sound that follow on without a jump: the same file on the same row, the second starting where the
 * first ends, in the file and on the timeline (what a cut leaves, edit.js). Returns the clip ids
 * that carry on from the piece before (`prev`) and into the piece after (`next`).
 */
export function joinedPieces(parts) {
  const groups = new Map();
  for (const p of parts) {
    if (p.clip.loop) continue;
    const k = `${p.track.id}|${p.clip.src}|${p.rate}|${p.reverse ? 1 : 0}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const prev = new Set(), next = new Set();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.clip.start - b.clip.start);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1].clip, b = list[i].clip, r = list[i].rate;
      if (Math.abs(a.end - b.start) > 1e-3) continue;
      // forwards the second piece starts in the file where the first one ends; backwards it ends where the first starts
      const on = list[i].reverse ? Math.abs(b.in + b.dur * r - a.in) < 2e-3 : Math.abs(a.in + a.dur * r - b.in) < 2e-3;
      if (on) { next.add(a.id); prev.add(b.id); }
    }
  }
  return { prev, next };
}

function duckKeys(comp, track) {
  const d = track.duck;
  const under = new Set(d.under.map(s => s.toLowerCase()));
  const spans = [];
  for (const t of comp.tracks) {
    if (t === track || t.muted || t.hidden) continue;
    if (!(under.has(t.kind) || under.has(t.id.toLowerCase()) || under.has(t.name.toLowerCase()))) continue;
    for (const c of t.clips) if (!c.hidden && (c.type === 'audio' || (c.type === 'video' && c.audio))) spans.push([c.start, c.end]);
  }
  if (!spans.length) return null;
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] - last[1] <= d.attack + d.release) last[1] = Math.max(last[1], s[1]);
    else merged.push([s[0], s[1]]);
  }
  const low = dB(d.by), keys = [];
  let prevEnd = -Infinity;
  for (const [s, e] of merged) {
    const a = Math.max(s - d.attack, prevEnd, 0);
    if (s <= 0) keys.push({ t: 0, v: low });
    else { if (!keys.length && a > 0) keys.push({ t: 0, v: 1 }); keys.push({ t: a, v: 1 }, { t: Math.max(s, a + 0.001), v: low }); }
    keys.push({ t: e, v: low }, { t: e + d.release, v: 1 });
    prevEnd = e + d.release;
  }
  return keys;
}

/**
 * Build and start the mix.
 * @param opts { from, to: seconds of the timeline to play, at: context time when `from` plays, rate: preview speed, dest }
 * Pieces of sound that are not loaded yet are left out; load them and call more().
 */
export function buildGraph(ctx, comp, store, opts = {}) {
  const from = opts.from || 0, to = opts.to ?? Infinity, at = opts.at ?? ctx.currentTime, rate = opts.rate || 1;
  const master = ctx.createGain();
  master.gain.value = opts.volume ?? 1;
  master.connect(opts.dest || ctx.destination);
  // The level meter listens before the volume knob of the preview: it shows how loud the video is, not the speakers.
  const sum = opts.listen ? ctx.createGain() : master;
  if (opts.listen) { sum.connect(master); sum.connect(opts.listen); }
  const buses = new Map();
  const sources = new Set();
  const mix = opts.mix || null;                 // review-time mute / solo, preview only
  const audible = id => !mix || (!mix.muted.has(id) && (mix.solo.size === 0 || mix.solo.has(id)));
  const busFor = track => {
    let b = buses.get(track.id);
    if (b) return b;
    const gain = ctx.createGain(), duck = ctx.createGain();
    const live = comp.tracks.find(x => x.id === track.id) || track;     // the comp playing now (a reload can leave the store a step behind)
    const level = live.muted ? 0 : dB(live.gain || 0);
    gain.gain.value = audible(track.id) ? level : 0;
    gain.connect(duck); duck.connect(sum);
    if (track.duck) { const keys = duckKeys(comp, track); if (keys) automate(duck.gain, keys, from, at, rate); }
    b = { gain, duck, level, track: live };
    buses.set(track.id, b);
    return b;
  };

  const joins = joinedPieces(store.parts);
  const waiting = [];                                               // pieces that have not been started yet
  for (const part of store.parts) {
    const { clip, track } = part;
    if (!part.pieces.length || clip.end <= from + 1e-4 || clip.start >= to) continue;
    const bus = busFor(track);
    const lt0 = Math.max(0, from - clip.start);                      // clip-local time that plays first
    const when = at + Math.max(0, clip.start - from) / rate;
    const input = ctx.createGain();
    let node = input;
    const lp = flatten(clip.lowpass, clip.dur), hp = flatten(clip.highpass, clip.dur);
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7; automate(f.frequency, lp, lt0, when, rate); node.connect(f); node = f; }
    if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.Q.value = 0.7; automate(f.frequency, hp, lt0, when, rate); node.connect(f); node = f; }

    const g = ctx.createGain();
    automate(g.gain, flatten(clip.gain ?? 0, clip.dur, dB), lt0, when, rate);
    node.connect(g); node = g;

    // fades, plus a few milliseconds at each edge so cuts never click — except where the user cut one sound in two and
    // left the pieces side by side (joinedPieces): there it plays on as one, without a dip.
    const jp = joins.prev.has(clip.id), jn = joins.next.has(clip.id);
    const fi = jp ? 0 : Math.max(0.004, clip.fadeIn || 0), fo = jn ? 0 : Math.max(0.004, clip.fadeOut || 0);
    const env = ctx.createGain();
    const keys = [{ t: 0, v: fi > 0 ? 0 : 1 }];
    if (fi > 0) keys.push({ t: Math.min(fi, clip.dur / 2), v: 1 });
    keys.push({ t: Math.max(clip.dur - fo, clip.dur / 2), v: 1 }, { t: clip.dur, v: fo > 0 ? 0 : 1 });
    automate(env.gain, keys, lt0, when, rate);
    node.connect(env); node = env;

    if (clip.pan) { const p = ctx.createStereoPanner(); p.pan.value = clip.pan; node.connect(p); node = p; }
    node.connect(bus.gain);
    for (const x of part.pieces) if (x.to > lt0 + 1e-6) waiting.push({ part, x, input, last: jn ? 0 : 0.02 });
  }

  // Where a sound begins in its file and on the timeline, both on whole samples: then every piece plays its samples
  // exactly as they are, and neighbours fit together exactly.
  const whole = v => Math.round(v * SAMPLE_RATE) / SAMPLE_RATE;
  function startPiece({ part, x, input, last }, now) {
    const { clip } = part, buf = x.buffer, exact = part.rate * rate === 1, snap = exact ? whole : v => v;
    const start = snap(clip.start), inAt = start + snap(clip.in - clip.start);
    let t0 = x.whole ? 0 : Math.max(0, (x.at - inAt) / part.rate);     // clip-local time where this piece comes in
    let t = Math.max(t0, from - start, 0);
    const late = now - (at + (start + t - from) / rate);
    if (late > 0) t += late * rate;                                    // it arrived too late: go on where the sound is by now
    let offset;
    if (clip.loop) offset = (clip.in + t * part.rate) % buf.duration;
    else if (part.reverse) offset = Math.max(0, buf.duration - clip.dur * part.rate) + t * part.rate;   // the wanted stretch sits at the end of the flipped buffer
    else offset = inAt + t * part.rate - x.at;
    if (exact && !x.whole) offset = whole(offset);
    const stop = x.to >= clip.dur - 1e-9 ? clip.dur : x.to;
    if (t >= stop || (!clip.loop && offset >= buf.duration)) return;
    const src = ctx.createBufferSource(), when = at + (start + t - from) / rate;
    src.buffer = buf; src.loop = !!clip.loop; src.playbackRate.value = part.rate * rate;
    const lap = LAP / part.rate, comes = !x.whole && t0 > 0, goes = stop < clip.dur;
    if (comes || goes) {                                               // fade over into the neighbour
      const g = ctx.createGain(), keys = [{ t: t0, v: comes ? 0 : 1 }, { t: t0 + lap, v: 1 }];
      if (goes) keys.push({ t: stop - lap, v: 1 }, { t: stop, v: 0 });
      automate(g.gain, keys, t, when, rate);
      src.connect(g); g.connect(input);
    } else src.connect(input);
    try {
      src.start(when, Math.max(0, offset));
      src.stop(when + (stop - t) / rate + (goes ? 0 : last));          // a clip that carries on stops exactly where the next starts
      sources.add(src);
      src.onended = () => { sources.delete(src); src.disconnect(); };
    } catch {}
  }
  /** Starts every loaded piece that begins before second `until` of the timeline. */
  function more(until = Infinity) {
    for (let i = waiting.length - 1; i >= 0; i--) {
      const w = waiting[i];
      if (!w.x.buffer || w.part.clip.start + w.x.from > until) continue;
      waiting.splice(i, 1);
      startPiece(w, ctx.currentTime);
    }
  }
  more(opts.until);

  return {
    master, buses, more,
    /** Review-time mute / solo (preview only). state: { muted:Set<trackId>, solo:Set<trackId> } */
    setMix(state) {
      const anySolo = state.solo.size > 0;
      for (const [id, b] of buses) {
        const on = !state.muted.has(id) && (!anySolo || state.solo.has(id));
        b.gain.gain.setTargetAtTime(on ? b.level : 0, ctx.currentTime, 0.012);
      }
    },
    /** A track's own "muted" changed while playing (a music row's M, kept for the render): new levels, then the review mix. */
    refreshLevels(state) {
      for (const b of buses.values()) b.level = b.track.muted ? 0 : dB(b.track.gain || 0);
      this.setMix(state || { muted: new Set(), solo: new Set() });
    },
    setVolume(v) { master.gain.setTargetAtTime(v, ctx.currentTime, 0.015); },
    stop() {
      waiting.length = 0;
      for (const s of sources) { try { s.stop(); } catch {} try { s.disconnect(); } catch {} }
      try { sum.disconnect(); master.disconnect(); } catch {}
    },
  };
}

/**
 * The mix, rendered faster than real time and handed out in stretches of `len` seconds: left and right in turns, 32-bit
 * float (no clipping on the way to the encoder). Each stretch starts a second early, so filters are in full swing.
 */
export async function* renderMix(comp, store, len = PIECE) {
  const total = Math.ceil(comp.duration * SAMPLE_RATE);
  for (let a = 0; a * SAMPLE_RATE < total; a += len) {
    const n = Math.min(len * SAMPLE_RATE, total - a * SAMPLE_RATE), early = Math.min(1, a), b = a + n / SAMPLE_RATE;
    await store.need(a - early, b);
    if (store.problems.length) throw new Error(store.problems[0].msg);
    const ctx = new OfflineAudioContext(2, n + early * SAMPLE_RATE, SAMPLE_RATE);
    buildGraph(ctx, comp, store, { from: a - early, to: b, at: 0, rate: 1 });
    const done = await ctx.startRendering(), l = done.getChannelData(0), r = done.getChannelData(1), out = new Float32Array(n * 2);
    for (let i = 0, j = early * SAMPLE_RATE; i < n; i++, j++) { out[2 * i] = l[j]; out[2 * i + 1] = r[j]; }
    yield out;
  }
}

/** The factor that brings the whole mix to an even -14 (loudness.js). It costs one more pass over the sound. */
export async function evenLevel(comp, store, check = () => {}) {
  const ear = new Loudness();
  for await (const stretch of renderMix(comp, store)) { check(); ear.push(stretch); }
  return dB(evenGain(ear.result()));
}

export { av };
