// The compositor: draws one frame of a timeline onto a 2D canvas.
// Preview and final render both call Renderer.draw(frame) — one code path, so they cannot disagree.
import { EASE, av, clamp, lerp } from './ease.js';
import { drawTextClip } from './text.js';
import { sharedFx } from './fx.js';

const BLEND = new Set(['source-over', 'screen', 'multiply', 'overlay', 'lighter', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'xor']);
const BLEND_ALIAS = { add: 'lighter', normal: 'source-over', plus: 'lighter' };

/** Source time (seconds in the file) shown at clip-local time lt. */
export function sourceTime(clip, lt, srcDuration, continuous = false) {
  const sp = clip.speed ?? 1;
  let t;
  if (sp >= 0) t = clip.in + lt * sp;
  else t = clip.in + (clip.dur - lt) * -sp;       // negative speed: the same stretch of the file, backwards
  if (!continuous) t += clip.pictureShift || 0;
  if (clip.loop && srcDuration > 0) t = ((t % srcDuration) + srcDuration) % srcDuration;
  // Half a millisecond forward: when a time falls exactly between two source frames (2x speed does this on every
  // frame), preview and render must pick the same one.
  return t + 0.0005;
}

function transitionState(tr, p, isExit, W, H) {
  // p = presence: 0 (not there) → 1 (fully there). For an exit it runs 1 → 0 as time passes.
  let e;
  if (isExit) { const q = 1 - p; e = 1 - (tr.ease ? EASE[tr.ease](q) : EASE.inCubic(q)); }     // leave slowly, then fast
  else e = tr.ease ? EASE[tr.ease](p) : EASE.outCubic(p);                                        // arrive fast, settle
  const k = (1 - e) * tr.amount;
  const o = { a: 1, dx: 0, dy: 0, s: 1, r: 0, blur: 0, flash: 0, wipe: null };
  const dirX = tr.from === 'right' ? 1 : tr.from === 'left' ? -1 : 0;
  const dirY = tr.from === 'bottom' ? 1 : tr.from === 'top' ? -1 : 0;
  switch (tr.type) {
    case 'fade': o.a = clamp(p); break;
    case 'pop': o.s = isExit ? Math.max(0, e) : lerp(0.5, 1, EASE.outBack(p)); o.a = clamp(p * 3); break;
    case 'zoom': o.s = 1 + k * 0.35; o.a = clamp(p * 2); break;
    case 'punch': o.s = 1 + k * 0.18; break;
    case 'slide': o.dx = (dirX || (dirY ? 0 : -1)) * W * k; o.dy = dirY * H * k; break;
    case 'rise': o.dy = H * 0.12 * k; o.a = clamp(p * 1.5); break;
    case 'drop': o.dy = -H * 0.12 * k; o.a = clamp(p * 1.5); break;
    case 'whip': o.dx = (dirX || -1) * W * 0.9 * k; o.blur = 60 * k; break;
    case 'spin': o.r = (dirX || 1) * 0.5 * k; o.s = 1 + 0.25 * k; o.a = clamp(p * 2); break;
    case 'blur': o.blur = 40 * k; o.a = clamp(p * 1.5); break;
    case 'flash': o.flash = 1 - clamp(p); break;
    case 'wipe': o.wipe = { p: clamp(e), from: tr.from || 'left' }; break;
    default: o.a = clamp(p);
  }
  return o;
}

function fillStyleOf(ctx, fill, w, h) {
  if (fill && typeof fill === 'object' && Array.isArray(fill.gradient) && fill.gradient.length > 1) {
    const ang = ((fill.angle ?? 90) * Math.PI) / 180;
    const cx = 0, cy = 0, r = (Math.abs(Math.cos(ang)) * w + Math.abs(Math.sin(ang)) * h) / 2;
    let g;
    if (fill.type === 'radial') g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) / 2);
    else g = ctx.createLinearGradient(cx - Math.cos(ang) * r, cy - Math.sin(ang) * r, cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
    fill.gradient.forEach((c, i) => { try { g.addColorStop(i / (fill.gradient.length - 1), c); } catch {} });
    return g;
  }
  return typeof fill === 'string' ? fill : '#ffffff';
}

export class Renderer {
  /**
   * @param canvas  target canvas (sized by setComp)
   * @param res     resource lookups: { video(clip) -> HTMLVideoElement|null, image(src) -> CanvasImageSource|null,
   *                module(clip) -> { draw }|null, shader(clip) -> string|null }
   */
  constructor(canvas, res, opts = {}) {
    this.canvas = canvas;
    this.res = res;
    this.ctx = canvas.getContext('2d', { alpha: !!opts.alpha, colorSpace: 'srgb' });
    this.comp = null;
    this.errors = new Map();        // clip id -> message (things that only show up while drawing)
    this.onError = null;
    this.hiddenTracks = new Set();
    this.scale = 1;
  }

  setComp(comp, scale = 1, evenSize = false) {
    this.comp = comp;
    this.scale = scale;
    const unit = evenSize ? 2 : 1;
    const pixels = n => Math.max(2, Math.round(n * scale / unit) * unit);
    const w = pixels(comp.width), h = pixels(comp.height);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.errors.clear();
  }

  fail(clip, msg) {
    const prev = this.errors.get(clip.id);
    if (prev === msg) return;
    this.errors.set(clip.id, msg);
    if (this.onError) this.onError(clip, msg);
  }

  /** Clips whose picture is on screen at this frame (used to know which videos must be ready). */
  activeVideoClips(frame) {
    const out = [];
    for (const track of this.comp.tracks) {
      if (track.isAudio || track.hidden || this.hiddenTracks.has(track.id)) continue;
      for (const clip of track.clips) if (clip.type === 'video' && !clip.hidden && frame >= clip.f0 && frame < clip.f1) out.push(clip);
    }
    return out;
  }

  draw(frame) {
    const { ctx, comp } = this;
    if (!comp) return;
    const W = comp.width, H = comp.height, fps = comp.fps;
    const T = frame / fps;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    ctx.fillStyle = comp.background || '#000';
    ctx.fillRect(0, 0, W, H);
    const env = { W, H, fps, frame, T };
    for (const track of comp.tracks) {
      if (track.isAudio || track.hidden || this.hiddenTracks.has(track.id)) continue;
      for (const clip of track.clips) {
        if (clip.hidden || frame < clip.f0 || frame >= clip.f1 || clip.type === 'label' || clip.type === 'audio') continue;
        const lt = (frame - clip.f0) / fps;
        ctx.save();
        try { this.drawClip(clip, lt, env); }
        catch (e) { this.fail(clip, String(e && e.message ? e.message : e)); }
        ctx.restore();
      }
    }
  }

  /** Draw only overlay clips onto a transparent canvas, skipping the base video clip(s). */
  drawOverlay(frame, skipIds) {
    const { ctx, comp } = this;
    if (!comp) return;
    const W = comp.width, H = comp.height, fps = comp.fps;
    const T = frame / fps;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    ctx.clearRect(0, 0, W, H);
    const env = { W, H, fps, frame, T };
    for (const track of comp.tracks) {
      if (track.isAudio || track.hidden || this.hiddenTracks.has(track.id)) continue;
      for (const clip of track.clips) {
        if (clip.hidden || frame < clip.f0 || frame >= clip.f1 || clip.type === 'label' || clip.type === 'audio') continue;
        if (skipIds && skipIds.has(clip.id)) continue;
        const lt = (frame - clip.f0) / fps;
        ctx.save();
        try { this.drawClip(clip, lt, env); }
        catch (e) { this.fail(clip, String(e && e.message ? e.message : e)); }
        ctx.restore();
      }
    }
  }

  drawClip(clip, lt, env) {
    const { ctx } = this;
    const { W, H } = env;
    let alpha = clamp(av(clip.opacity, lt, 1));
    if (clip.type === 'fx') {
      // A format's automatic zoom would cut the title off again.
      if (env.wholeWidth && clip.fx?.zoom != null && this.comp.tracks[clip.trackIndex]?.name === 'Zooms') {
        const { zoom, x, y, ...fx } = clip.fx;
        if (!Object.keys(fx).length) return;
        clip = { ...clip, fx };
      }
      if (alpha <= 0) return;
      const err = sharedFx().applyBuiltin(ctx, this.canvas, clip, lt, this.fxEnv(env), alpha);
      if (err) this.fail(clip, err);
      return;
    }

    // transitions
    let tin = null, tout = null;
    if (clip.type !== 'text') {
      if (clip.enter && lt < clip.enter.dur) tin = transitionState(clip.enter, lt / clip.enter.dur, false, W, H);
      if (clip.exit && lt > clip.dur - clip.exit.dur) tout = transitionState(clip.exit, (clip.dur - lt) / clip.exit.dur, true, W, H);
    }
    let dx = 0, dy = 0, ts = 1, tr = 0, tblur = 0, flash = 0, wipe = null;
    for (const t of [tin, tout]) {
      if (!t) continue;
      alpha *= t.a; dx += t.dx; dy += t.dy; ts *= t.s; tr += t.r; tblur = Math.max(tblur, t.blur); flash = Math.max(flash, t.flash); if (t.wipe) wipe = t.wipe;
    }
    if (alpha <= 0.001 && !flash) return;

    const x = av(clip.x, lt, W / 2) + dx, y = av(clip.y, lt, H / 2) + dy;
    const sc = av(clip.scale, lt, 1) * ts;
    const sx = sc * av(clip.scaleX, lt, 1) * (clip.flipH ? -1 : 1), sy = sc * av(clip.scaleY, lt, 1) * (clip.flipV ? -1 : 1);
    const rot = (av(clip.rotate, lt, 0) * Math.PI) / 180 + tr;

    if (clip.blend) {
      const b = BLEND_ALIAS[clip.blend] || clip.blend;
      if (BLEND.has(b)) ctx.globalCompositeOperation = b;
    }
    // CSS-style filter
    let filter = '';
    if (clip.filter) {
      const f = clip.filter;
      if (f.brightness != null) filter += `brightness(${av(f.brightness, lt, 1)}) `;
      if (f.contrast != null) filter += `contrast(${av(f.contrast, lt, 1)}) `;
      if (f.saturate != null) filter += `saturate(${av(f.saturate, lt, 1)}) `;
      if (f.grayscale != null) filter += `grayscale(${av(f.grayscale, lt, 0)}) `;
      if (f.sepia != null) filter += `sepia(${av(f.sepia, lt, 0)}) `;
      if (f.invert != null) filter += `invert(${av(f.invert, lt, 0)}) `;
      if (f.hue != null) filter += `hue-rotate(${av(f.hue, lt, 0)}deg) `;
      if (f.blur != null) tblur = Math.max(tblur, av(f.blur, lt, 0));
    }
    if (tblur > 0.2) filter += `blur(${(tblur * this.scale).toFixed(1)}px)`;
    if (filter) ctx.filter = filter.trim();

    if (wipe) {
      ctx.beginPath();
      const p = wipe.p;
      if (wipe.from === 'right') ctx.rect(W * (1 - p), 0, W * p, H);
      else if (wipe.from === 'top') ctx.rect(0, 0, W, H * p);
      else if (wipe.from === 'bottom') ctx.rect(0, H * (1 - p), W, H * p);
      else ctx.rect(0, 0, W * p, H);
      ctx.clip();
    }

    if (clip.wholeWidth) {
      const src = this.res.video(clip), sw = src?.videoWidth || src?.width, sh = src?.videoHeight || src?.height;
      if (!sw || !sh || src.readyState < 2) return;
      env.wholeWidth = true;
      // Read the current game rectangle, including a moving seam or an overlaid white bar.
      let top = clip.stackedGame ? Math.max(0, av(clip.y, lt, H / 2) - av(clip.h, lt, H) / 2) : 0;
      for (const t of this.comp.tracks) if (!t.hidden && !this.hiddenTracks.has(t.id)) for (const bar of t.clips) {
        if (!bar.gameBar || bar.hidden || env.frame < bar.f0 || env.frame >= bar.f1) continue;
        const time = (env.frame - bar.f0) / env.fps;
        top = Math.max(top, av(bar.y, time, 0) + av(bar.h, time, 0) / 2);
      }
      // Round to the real pixel grid, including even-sized MP4 frames.
      const width = this.canvas.width / this.scale;
      // Let the blur reach under a fractional seam. The face or line paints above it.
      const bleed = Math.floor(top * this.scale) / this.scale;
      top = Math.ceil(top * this.scale) / this.scale;
      const height = this.canvas.height / this.scale - top;
      if (height <= 0) return;
      const k = Math.min(width / sw, height / sh), dw = sw * k, dh = sh * k;
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.beginPath(); ctx.rect(0, bleed, width, top + height - bleed); ctx.clip();
      if (clip.flipH || clip.flipV) {
        ctx.translate(clip.flipH ? width : 0, clip.flipV ? 2 * top + height : 0);
        ctx.scale(clip.flipH ? -1 : 1, clip.flipV ? -1 : 1);
      }
      if (dw < width || dh < height || bleed < top) {
        // Extend the blurred image past the clip to avoid dark edges from transparent samples.
        const blur = width / 40, pad = blur * 3, bw = width + pad * 2, bh = height + pad * 2;
        const cover = Math.max(bw / sw, bh / sh), cw = bw / cover, ch = bh / cover;
        ctx.save();
        ctx.filter = filter.trim() + ' brightness(55%) blur(' + blur * this.scale + 'px)';
        ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, -pad, top - pad, bw, bh);
        ctx.restore();
      }
      ctx.drawImage(src, 0, 0, sw, sh, (width - dw) / 2, top + (height - dh) / 2, dw, dh);
      return;
    }
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    ctx.globalAlpha = alpha;
    const anchor = clip.anchor || [0.5, 0.5];

    if (clip.type === 'video' || clip.type === 'image') {
      const src = clip.type === 'video' ? this.res.video(clip) : this.res.image(clip.src);
      const sw0 = src ? (src.videoWidth || src.naturalWidth || src.width || 0) : 0, sh0 = src ? (src.videoHeight || src.naturalHeight || src.height || 0) : 0;
      if (src && sw0 && sh0 && !(clip.type === 'video' && src.readyState < 2)) {
        const bw = av(clip.w, lt, W), bh = av(clip.h, lt, H);
        const cr = clip.crop || { l: 0, t: 0, r: 0, b: 0 };
        const cx = cr.l * sw0, cy = cr.t * sh0, cw = sw0 * (1 - cr.l - cr.r), ch = sh0 * (1 - cr.t - cr.b);
        let dw, dh;
        if (clip.fit === 'fill') { dw = bw; dh = bh; }
        else if (clip.fit === 'none') { dw = cw; dh = ch; }
        else { const k = clip.fit === 'contain' ? Math.min(bw / cw, bh / ch) : Math.max(bw / cw, bh / ch); dw = cw * k; dh = ch * k; }
        const bx = -anchor[0] * bw, by = -anchor[1] * bh;
        const overflow = dw > bw + 0.5 || dh > bh + 0.5;
        if (clip.radius > 0 || (overflow && (bw < W - 0.5 || bh < H - 0.5 || rot || sx !== 1 || sy !== 1 || x !== W / 2 || y !== H / 2))) {
          ctx.beginPath();
          if (clip.radius > 0 && ctx.roundRect) ctx.roundRect(bx, by, bw, bh, clip.radius); else ctx.rect(bx, by, bw, bh);
          ctx.clip();
        }
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, cx, cy, cw, ch, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);
      }
    } else if (clip.type === 'shape') {
      const bw = av(clip.w, lt, W), bh = av(clip.h, lt, H);
      ctx.translate((0.5 - anchor[0]) * bw, (0.5 - anchor[1]) * bh);
      ctx.fillStyle = fillStyleOf(ctx, clip.fill, bw, bh);
      ctx.beginPath();
      if (clip.shape === 'circle' || clip.shape === 'ellipse') ctx.ellipse(0, 0, bw / 2, bh / 2, 0, 0, Math.PI * 2);
      else if (clip.radius > 0 && ctx.roundRect) ctx.roundRect(-bw / 2, -bh / 2, bw, bh, clip.radius);
      else ctx.rect(-bw / 2, -bh / 2, bw, bh);
      ctx.fill();
      if (clip.stroke && clip.strokeWidth > 0) { ctx.strokeStyle = clip.stroke; ctx.lineWidth = clip.strokeWidth; ctx.stroke(); }
    } else if (clip.type === 'text') {
      drawTextClip(ctx, clip, lt, env, alpha, anchor);
    }

    if (flash > 0) {
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      ctx.filter = 'none'; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = flash;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    }
  }

  fxEnv(env) {
    // Effects run on the real canvas pixels (which may be a scaled-down preview).
    return { ...env, W: this.canvas.width, H: this.canvas.height, scale: this.scale };
  }
}
