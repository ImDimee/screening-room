// Live preview: plays a timeline in real time, straight from its files. Nothing is written anywhere.
// Sound is the master clock; picture follows it, so what you hear and what you see stay together.
import { Renderer, sourceTime } from './draw.js';
import { Resources } from './media.js';
import { AudioStore, buildGraph } from './audio.js';
import { normalizeTimeline, frameAt } from './comp.js';

let actx = null;
export function audioContext() {
  if (!actx) actx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  return actx;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Player {
  constructor(canvas) {
    this.canvas = canvas;
    this.handlers = {};
    this.comp = null; this.media = {}; this.res = null; this.store = null;
    this.problems = [];              // from the timeline check and from loading
    this.runtime = new Map();        // clip id -> message, found while drawing
    this.videos = new Map();         // clip id -> slot
    this.renderer = new Renderer(canvas, {
      // While a video is busy jumping to a new spot it has no picture to give; show the last one it had instead of black.
      video: clip => { const s = this.videos.get(clip.id); return s ? (s.el.readyState >= 2 ? s.el : s.hold || null) : null; },
      image: src => (this.res ? this.res.image(src) : null),
      module: clip => (this.res ? this.res.module(clip) : null),
      shader: clip => (this.res ? this.res.shader(clip) : null),
    });
    this.renderer.onError = (clip, msg) => { this.runtime.set(clip.id, msg); this.emit('problems'); };
    this.t = 0; this.playing = false; this.rate = 1; this.loop = null; this.volume = 1;
    this.mix = { muted: new Set(), solo: new Set() };
    this.graph = null; this.raf = 0; this.gen = 0; this.suspended = false;
    this.audioReady = Promise.resolve(); this.audioLoaded = false; this.buffering = false;
    this.tick = this.tick.bind(this);
  }

  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  emit(name, ...a) { for (const fn of this.handlers[name] || []) { try { fn(...a); } catch (e) { console.error(e); } } }

  get duration() { return this.comp ? this.comp.duration : 0; }
  get frame() { return this.comp ? this.frameOf(this.time) : 0; }
  frameOf(t) { return clamp(frameAt(t, this.comp.fps), 0, this.comp.frames - 1); }
  /** Standing still, the time is always the beginning of the picture that is shown: a cut, a text or a note made now starts right there. */
  onPicture(t) { return this.frameOf(t) / this.comp.fps; }

  /** All problems worth showing: file check, loading, and drawing. */
  allProblems() {
    const out = [...this.problems];
    for (const [id, msg] of this.runtime) out.push({ level: 'error', where: `clip "${id}"`, msg, clipId: id });
    return out;
  }

  /**
   * Load (or live-reload) a project payload from the server: { raw, media, parseError }.
   * Keeps the playhead where it is. Returns false when the file cannot be used (the old picture stays up).
   */
  async load(payload) {
    const gen = ++this.gen;
    if (!payload.raw) {
      this.problems = [{ level: 'error', where: 'file', msg: payload.parseError || 'The timeline could not be read.' }];
      this.emit('problems'); this.emit('loaded', false);
      return false;
    }
    const media = payload.media || {};
    const { comp, problems } = normalizeTimeline(payload.raw, {
      mediaInfo: src => { const m = media[src]; return m ? (m.exists ? { exists: true, ...(m.probe || {}) } : { exists: false }) : null; },
    });
    if (!comp) { this.problems = problems; this.emit('problems'); this.emit('loaded', false); return false; }
    const res = new Resources(media);
    await res.prepare(comp);
    if (gen !== this.gen) return false;

    const wasPlaying = this.playing;
    if (wasPlaying) this.pause(true);
    // Keep video elements whose file did not change, so a live reload does not blink.
    const keepUrls = new Map();
    for (const track of comp.tracks) for (const clip of track.clips) if (clip.type === 'video') keepUrls.set(clip.id, res.url(clip.src));
    for (const [id, slot] of [...this.videos]) if (keepUrls.get(id) !== slot.url) this.releaseSlot(slot);

    const first = !this.comp;
    this.comp = comp; this.media = media; this.res = res;
    this.problems = [...problems, ...res.problems];
    this.runtime.clear();
    this.renderer.setComp(comp, 1);
    this.t = clamp(this.t, 0, Math.max(0, comp.duration - 1 / comp.fps));
    if (!wasPlaying) this.t = this.onPicture(this.t);
    if (this.loop && this.loop[1] > comp.duration) this.loop = null;
    this.emit('loaded', true, first);
    this.emit('problems');
    this.requestDraw();

    // Sound loads in the background, only what is about to be heard; playback waits for its first seconds.
    if (this.store) this.store.closed = true;                          // its jobs end now, not when they happen to notice
    const store = this.store = new AudioStore().open(comp, media);
    this.audioLoaded = false;
    this.audioReady = this.needSound(3).then(() => { if (gen === this.gen) this.audioLoaded = true; });
    store.busy = () => this.playing; store.news = w => { if (gen === this.gen) this.emit('wave', w); else store.closed = true; };
    store.loadWaves().then(() => { if (gen === this.gen) this.emit('audio'); });
    if (wasPlaying) this.play();
    return true;
  }

  /** Loads the sound of the next seconds and, while playing, adds it to what plays. */
  async needSound(seconds) {
    const { store, gen } = this, t = this.time, had = store.problems.length;
    await store.need(t, t + seconds);
    if (gen !== this.gen) return;
    if (store.problems.length > had) { this.problems = [...this.problems, ...store.problems.slice(had)]; this.emit('problems'); }
    this.graph?.more(this.time + 60);
  }

  // ---- transport ---------------------------------------------------------------------

  get time() {
    if (!this.playing || this.buffering) return this.t;
    const ctx = audioContext();
    let heard;
    const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
    if (ts && ts.performanceTime > 0 && ts.contextTime > 0) heard = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    else heard = ctx.currentTime - (ctx.outputLatency || 0);
    if (ctx.state !== 'running') heard = this.ctxAt + (performance.now() - this.wallAt) / 1000;       // no sound device: wall clock
    return this.tStart + Math.max(0, heard - this.ctxAt) * this.rate;
  }

  async play() {
    if (!this.comp || this.playing) return;
    const end = this.loop ? this.loop[1] : this.comp.duration;
    if (this.t >= end - 1.5 / this.comp.fps) this.t = this.loop ? this.loop[0] : 0;
    this.playing = true; this.buffering = true;
    this.emit('state');
    const ctx = audioContext();
    try { if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 400))]); } catch {}
    await this.audioReady;
    await this.needSound(3);
    if (!this.playing || this.graph) return;
    this.buffering = false;
    this.startGraph();
    this.emit('state');
    this.requestDraw();
  }

  startGraph() {
    const ctx = audioContext();
    if (this.graph) this.graph.stop();
    this.ctxAt = ctx.currentTime + 0.06;
    this.wallAt = performance.now() + 60;
    this.tStart = this.t;
    this.graph = this.store ? buildGraph(ctx, this.comp, this.store, { from: this.t, at: this.ctxAt, rate: this.rate, mix: this.mix, volume: this.volume, until: this.t + 60, listen: this.listen?.(ctx) }) : null;
    this.needSound(30 * Math.max(1, this.rate));
    clearInterval(this.soundTimer);
    this.soundTimer = setInterval(() => { if (this.playing) this.needSound(30 * Math.max(1, this.rate)); else clearInterval(this.soundTimer); }, 4000);
  }

  pause(quiet = false) {
    if (!quiet) this.emit('hold');                    // also when it stands still already: playing backwards (J) is a clock of its own
    if (!this.playing) return;
    this.t = clamp(this.time, 0, this.comp.duration);
    this.playing = false; this.buffering = false;
    if (this.graph) { this.graph.stop(); this.graph = null; }
    for (const s of this.videos.values()) if (!s.el.paused) s.el.pause();
    if (!quiet) { this.t = this.onPicture(this.t); this.emit('state'); this.requestDraw(); }
  }

  toggle() { this.playing ? this.pause() : this.play(); }

  seek(t) {
    if (!this.comp) return;
    this.t = clamp(t, 0, Math.max(0, this.comp.duration - 1 / this.comp.fps));
    if (!this.playing) this.t = this.onPicture(this.t);
    if (this.playing && !this.buffering) this.startGraph();
    this.emit('time', this.t, this.frame);
    this.requestDraw();
  }

  step(frames) {
    if (!this.comp) return;
    if (this.playing) this.pause();
    const f = clamp(this.frame + frames, 0, this.comp.frames - 1);
    this.seek(f / this.comp.fps);
  }

  setRate(r) {
    const t = this.time;
    this.rate = r; this.t = t;
    if (this.playing && !this.buffering) this.startGraph();
    this.emit('state');
  }

  setLoop(range) { this.loop = range && range[1] - range[0] > 0.05 ? [range[0], range[1]] : null; this.emit('state'); }
  setVolume(v) { this.volume = v; if (this.graph) this.graph.setVolume(v); }
  setMix(mix) { this.mix = mix; if (this.graph) this.graph.setMix(mix); }
  /** A track's own "muted" in the comp changed (a music row's M): what is playing follows at once. */
  refreshLevels() { if (this.graph && this.graph.refreshLevels) this.graph.refreshLevels(this.mix); }
  setHiddenTracks(set) { this.renderer.hiddenTracks = set; this.requestDraw(); }

  // ---- drawing -----------------------------------------------------------------------

  requestDraw() { if (!this.raf && !this.suspended) this.raf = requestAnimationFrame(this.tick); }

  tick() {
    this.raf = 0;
    const comp = this.comp;
    if (!comp || this.suspended) return;
    let t = this.time;
    if (this.playing && !this.buffering) {
      const end = this.loop ? this.loop[1] : comp.duration;
      if (t >= end - 0.5 / comp.fps) {
        if (this.loop) { this.t = this.loop[0]; this.startGraph(); t = this.t; }
        else { this.pause(true); this.t = Math.max(0, comp.duration - 1 / comp.fps); t = this.t; this.emit('state'); this.emit('ended'); }
      }
    }
    const frame = this.frameOf(t);
    this.syncVideos(t, frame);
    if (!this.waitsForPicture(frame)) this.renderer.draw(frame);
    this.emit('time', t, frame);
    if (this.playing) this.raf = requestAnimationFrame(this.tick);
  }

  /** Right after a cut or a jump a video has no picture yet: the one on the screen stays, for three seconds at most, instead of black. */
  waitsForPicture(frame) {
    const waits = this.renderer.activeVideoClips(frame).some(c => { const s = this.videos.get(c.id); return s && s.el.readyState < 2 && !s.hold && !s.el.error && !this.runtime.has(c.id); });
    if (!waits) { this.waitFrom = 0; clearTimeout(this.waitTimer); this.waitTimer = 0; return false; }
    const now = performance.now(); this.waitFrom ||= now;
    if (now - this.waitFrom > 3000) return false;
    this.waitTimer ||= setTimeout(() => { this.waitTimer = 0; this.requestDraw(); }, 3050);
    return true;
  }

  // ---- video elements ----------------------------------------------------------------

  releaseSlot(slot) {
    this.videos.delete(slot.clip.id);
    try { slot.el.pause(); slot.el.removeAttribute('src'); slot.el.load(); } catch {}
  }

  ensureSlot(clip) {
    let s = this.videos.get(clip.id);
    if (s) { s.clip = clip; return s; }
    const url = this.res.url(clip.src);
    if (!url) return null;
    const warmed = this.takeWarmVideo?.(url);
    const el = warmed || document.createElement('video');
    el.muted = true; el.playsInline = true; el.preload = 'auto'; el.disableRemotePlayback = true;
    s = { el, clip, url, seeking: false, want: null };
    el.addEventListener('seeked', () => {
      s.seeking = false;
      if (s.want != null) { const w = s.want; s.want = null; this.seekSlot(s, w); }
      // The sound of a file often runs a little longer than its picture; there the last picture is the right one.
      else if (el.readyState < 2 && el.duration - el.currentTime < 0.5 && (s.back = (s.back || 0) + 1) < 6) this.seekSlot(s, el.currentTime - 0.05);
      this.requestDraw();
    });
    el.addEventListener('loadeddata', () => this.requestDraw());
    el.addEventListener('loadedmetadata', () => { if (s.want != null) { const w = s.want; s.want = null; this.seekSlot(s, w); } });
    el.addEventListener('error', () => {
      this.runtime.set(clip.id, 'this video file cannot be played in the browser (re-encode it as H.264 MP4)');
      this.emit('problems');
    });
    if (!warmed) el.src = url;
    this.videos.set(clip.id, s);
    return s;
  }

  seekSlot(s, target) {
    const el = s.el;
    if (el.readyState < 1) { s.want = target; return; }
    if (isFinite(el.duration)) target = clamp(target, 0, Math.max(0, el.duration - 0.002));
    if (s.seeking) { s.want = target; return; }
    if (Math.abs(el.currentTime - target) < 0.003) return;
    this.holdFrame(s);
    s.seeking = true;
    el.currentTime = target;
  }

  /** Keep a copy of the picture a video shows right now, to draw while it seeks. */
  holdFrame(s) {
    const el = s.el;
    if (el.readyState < 2 || !el.videoWidth) return;
    const k = Math.min(1, this.comp.width / el.videoWidth, this.comp.height / el.videoHeight) || 1;
    const w = Math.max(2, Math.round(el.videoWidth * Math.max(k, 0.5))), h = Math.max(2, Math.round(el.videoHeight * Math.max(k, 0.5)));
    if (!s.hold) s.hold = document.createElement('canvas');
    if (s.hold.width !== w || s.hold.height !== h) { s.hold.width = w; s.hold.height = h; }
    try { s.hold.getContext('2d').drawImage(el, 0, 0, w, h); } catch { s.hold = null; }
  }

  syncVideos(t, frame) {
    const comp = this.comp, fps = comp.fps;
    const keep = new Set();
    // Videos only start running once the clock is actually moving (sound takes a moment to reach the speakers
    // after Play); until then they sit on their exact frame, so the picture never gets a head start.
    const live = this.playing && !this.buffering && t > this.tStart + 1e-4;
    for (const track of comp.tracks) {
      if (track.isAudio || track.hidden || this.renderer.hiddenTracks.has(track.id)) continue;
      for (const clip of track.clips) {
        if (clip.type !== 'video' || clip.hidden) continue;
        if (t < clip.start - 1.2 || t >= clip.end + 0.05) continue;
        const s = this.ensureSlot(clip);
        if (!s) continue;
        keep.add(clip.id);
        const el = s.el;
        const inside = frame >= clip.f0 && frame < clip.f1;
        const srcDur = isFinite(el.duration) ? el.duration : 0;
        const sp = clip.speed ?? 1;
        const want = sp * this.rate;                                   // a browser plays from 0.0625 to 16 times; outside of that every picture is looked up by itself
        if (inside && live && want >= 0.0625 && want <= 16) {
          // Free-running playback, nudged to stay on the clock.
          let now = sourceTime(clip, t - clip.start, srcDur);
          if (srcDur) now = Math.min(now, srcDur - 0.002);
          el.loop = !!clip.loop;
          if (el.paused) {
            if (Math.abs(el.currentTime - now) > 0.05 && !s.seeking) { this.holdFrame(s); s.seeking = true; el.currentTime = now; }
            el.playbackRate = want;
            el.play().catch(() => {});
          } else if (!s.seeking) {
            const drift = el.currentTime - now;                     // + means the picture is ahead of the clock
            if (Math.abs(drift) > 0.2) { this.holdFrame(s); s.seeking = true; el.currentTime = now; }
            else {
              // Steer gently back onto the clock: a few percent faster or slower, in proportion to the gap.
              const rate = Math.abs(drift) < 0.006 ? want : clamp(want * (1 - clamp(drift * 2.5, -0.12, 0.12)), 0.0625, 16);
              if (Math.abs(el.playbackRate - rate) > want * 0.004) el.playbackRate = rate;
            }
          }
        } else {
          if (!el.paused) el.pause();
          // Paused, scrubbing, or about to start: sit on the exact frame (sampled at the frame's centre, like the render).
          const lt = inside ? (frame - clip.f0 + 0.5) / fps : 0.5 / fps;
          this.seekSlot(s, sourceTime(clip, lt, srcDur));
        }
      }
    }
    for (const [id, s] of [...this.videos]) if (!keep.has(id)) this.releaseSlot(s);
  }

  // ---- lifecycle ---------------------------------------------------------------------

  /** Called when this timeline's tab is hidden: stop and let go of the decoders. */
  suspend() {
    this.pause();
    this.suspended = true;
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    for (const s of [...this.videos.values()]) this.releaseSlot(s);
  }
  resume() { this.suspended = false; this.requestDraw(); }

  destroy() {
    this.gen++;
    this.suspend();
    this.handlers = {};
    if (this.store) this.store.closed = true;
    clearTimeout(this.waitTimer);
    this.comp = null; this.store = null; this.res = null;
  }
}
