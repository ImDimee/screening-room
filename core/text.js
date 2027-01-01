// Text and caption drawing: layout (wrapping, balancing, word timing) and per-word / per-letter motion.
import { EASE, clamp, lerp, hash1, hashStr } from './ease.js';

let fontEpoch = 0;
export function fontsChanged() { fontEpoch++; }

export function fontString(st, size = st.size) {
  const fam = /[",]/.test(st.font) ? st.font : `"${st.font}", "Segoe UI", system-ui, sans-serif`;
  return `${st.italic ? 'italic ' : ''}${st.weight || 400} ${size}px ${fam}`;
}

function setFont(ctx, st) {
  ctx.font = fontString(st);
  try { ctx.letterSpacing = `${st.letterSpacing || 0}px`; } catch {}
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
}

function wrapWords(widths, spaceW, maxW) {
  const lines = [];
  let cur = [], w = 0;
  for (let i = 0; i < widths.length; i++) {
    const add = cur.length ? spaceW + widths[i] : widths[i];
    if (cur.length && w + add > maxW) { lines.push(cur); cur = [i]; w = widths[i]; }
    else { cur.push(i); w += add; }
  }
  if (cur.length) lines.push(cur);
  return lines;
}

// Mirror word positions on Arabic or Hebrew lines, preserving logical indices for timing.
// Leave mixed-script lines alone until full bidi layout is available.
export function rtlLine(text) {
  const letters = text.match(/\p{Letter}/gu);
  return !!letters && letters.every(ch => /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(ch));
}

// Lay out one page (a run of words that is on screen together).
function layoutPage(ctx, st, words, startIndex) {
  // words: [{ text, br }]  br = hard line break after this word
  const metrics = words.map(w => ctx.measureText(w.text));
  const widths = metrics.map(m => m.width);
  const spaceW = ctx.measureText(' ').width;
  // split into paragraphs on hard breaks, wrap each
  const lines = [];
  let para = [];
  const flush = () => {
    if (!para.length) return;
    const pw = para.map(i => widths[i]);
    let wrapped = wrapWords(pw, spaceW, st.maxWidth);
    if (st.balance && wrapped.length > 1) {
      // Narrow the width as far as the line count allows, so lines come out even.
      let lo = Math.max(...pw), hi = st.maxWidth;
      const n = wrapped.length;
      for (let it = 0; it < 12; it++) {
        const mid = (lo + hi) / 2;
        if (wrapWords(pw, spaceW, mid).length <= n) hi = mid; else lo = mid;
      }
      wrapped = wrapWords(pw, spaceW, hi);
    }
    for (const l of wrapped) lines.push(l.map(k => para[k]));
    para = [];
  };
  words.forEach((w, i) => { para.push(i); if (w.br) flush(); });
  flush();

  const m = ctx.measureText('Hgjy');
  const ascent = m.fontBoundingBoxAscent ?? st.size * 0.8, descent = m.fontBoundingBoxDescent ?? st.size * 0.2;
  const lineH = st.size * (st.lineHeight || 1.14);
  const lineInfos = lines.map(idx => {
    let w = 0;
    idx.forEach((k, j) => { w += widths[k] + (j ? spaceW : 0); });
    return { idx, width: w };
  });
  const blockW = Math.max(1, ...lineInfos.map(l => l.width));
  const blockH = lines.length * lineH;
  const out = { words: [], lines: [], blockW, blockH, lineH, ascent, descent };
  lineInfos.forEach((l, li) => {
    let x = st.align === 'left' ? 0 : st.align === 'right' ? blockW - l.width : (blockW - l.width) / 2;
    const top = li * lineH;
    const base = top + (lineH - (ascent + descent)) / 2 + ascent;
    const line = { x, y: top, w: l.width, h: lineH, base, words: [] };
    line.rtl = rtlLine(l.idx.map(k => words[k].text).join(' '));
    for (const k of l.idx) {
      const wd = { i: startIndex + k, text: words[k].text, x, y: top, w: widths[k], h: lineH, base, line: li };
      if (line.rtl) wd.x = line.x + line.w - (x - line.x) - wd.w;
      wd.inkLeft = -(metrics[k].actualBoundingBoxLeft ?? 0);
      wd.inkRight = metrics[k].actualBoundingBoxRight ?? wd.w;
      out.words.push(wd); line.words.push(wd);
      x += widths[k] + spaceW;
    }
    out.lines.push(line);
  });
  return out;
}

function buildLayout(ctx, clip) {
  const st = clip.style;
  setFont(ctx, st);
  const raw = st.uppercase ? clip.text.toUpperCase() : clip.text;
  const tokens = [];
  raw.split('\n').forEach((line, li, arr) => {
    const ws = line.split(/\s+/).filter(Boolean);
    ws.forEach((w, wi) => tokens.push({ text: w, br: wi === ws.length - 1 && li < arr.length - 1 }));
  });
  // word timings
  const timed = clip.words && clip.words.length ? clip.words : null;
  const times = tokens.map((_, i) => (timed && timed[Math.min(i, timed.length - 1)] ? timed[Math.min(i, timed.length - 1)].t : 0));
  const ends = tokens.map((_, i) => {
    const e = timed && timed[i] && timed[i].end != null ? timed[i].end : null;
    return e != null ? e : (i + 1 < tokens.length ? times[i + 1] : clip.dur);
  });
  // pages
  const group = clip.mode === 'one' ? Math.max(1, clip.group || 1) : (clip.group || 0);
  const pages = [];
  if (group > 0) {
    for (let i = 0; i < tokens.length; i += group) {
      const slice = tokens.slice(i, i + group).map((t, k, a) => ({ ...t, br: k === a.length - 1 ? false : t.br }));
      const page = layoutPage(ctx, st, slice, i);
      page.t0 = i === 0 ? 0 : times[i];
      page.t1 = i + group < tokens.length ? times[i + group] : clip.dur;
      pages.push(page);
    }
  } else {
    const page = layoutPage(ctx, st, tokens, 0);
    page.t0 = 0; page.t1 = clip.dur;
    pages.push(page);
  }
  return { epoch: fontEpoch, pages, times, ends, timed: !!timed, count: tokens.length };
}

function getLayout(ctx, clip) {
  if (!clip._layout || clip._layout.epoch !== fontEpoch) clip._layout = buildLayout(ctx, clip);
  return clip._layout;
}

// ---- motion presets -----------------------------------------------------------------

function enterState(type, p, size, W, from, amt, seed) {
  // p: 0 → 1
  const o = { a: 1, dx: 0, dy: 0, s: 1, r: 0, blur: 0 };
  switch (type) {
    case 'fade': o.a = p; break;
    case 'pop': o.s = 1 - 0.65 * amt * (1 - EASE.outBack(p)); o.a = clamp(p * 8); break;   // there at once: a word that fades in reads as grey
    case 'rise': o.dy = (1 - EASE.outCubic(p)) * size * 0.7 * amt; o.a = clamp(p * 1.6); break;
    case 'drop': o.dy = -(1 - EASE.outBounce(p)) * size * 1.3 * amt; o.a = clamp(p * 4); break;
    case 'slam': o.s = 1 + (1 - EASE.outExpo(p)) * 1.9 * amt; o.a = clamp(p * 2.5); break;
    case 'zoom': o.s = lerp(0.6, 1, EASE.outCubic(p)); o.a = p; break;
    case 'slide': { const dir = from === 'right' ? 1 : from === 'top' || from === 'bottom' ? 0 : -1; const v = from === 'top' ? -1 : from === 'bottom' ? 1 : 0;
      const k = (1 - EASE.outCubic(p)) * amt; o.dx = dir * W * 0.3 * k; o.dy = v * W * 0.3 * k; o.a = clamp(p * 2); break; }
    case 'blur': o.blur = (1 - p) * size * 0.28 * amt; o.a = clamp(p * 1.5); break;
    case 'spin': o.r = -(1 - EASE.outCubic(p)) * 0.9 * amt; o.s = lerp(0.5, 1, EASE.outCubic(p)); o.a = clamp(p * 2); break;
    case 'type': o.a = p > 0 ? 1 : 0; break;
    default: o.a = p;
  }
  return o;
}

function exitState(type, q, size, W, from, amt, seed) {
  // q: 0 → 1
  const o = { a: 1, dx: 0, dy: 0, s: 1, r: 0, blur: 0 };
  switch (type) {
    case 'fade': case 'soft': o.a = 1 - q; break;
    case 'pop': o.s = Math.max(0, 1 - EASE.inBack(q)); o.a = 1 - clamp(q * 1.2); break;
    case 'rise': o.dy = -EASE.inCubic(q) * size * 0.9 * amt; o.a = 1 - q; break;
    case 'fall': o.dy = EASE.inQuad(q) * size * 3 * amt; o.r = q * (hash1(seed) - 0.5) * 0.9; o.a = 1 - EASE.inCubic(q); break;
    case 'zoom': o.s = 1 + EASE.inCubic(q) * 0.9 * amt; o.a = 1 - q; break;
    case 'scatter': {
      const ang = hash1(seed * 3 + 1) * Math.PI * 2, sp = 0.6 + hash1(seed * 3 + 2) * 0.9;
      const d = EASE.outCubic(q) * size * 3.2 * amt * sp;
      o.dx = Math.cos(ang) * d; o.dy = Math.sin(ang) * d * 0.8 + q * q * size * 2.2 * amt;
      o.r = (hash1(seed * 3 + 3) - 0.5) * 5 * q; o.s = 1 - 0.35 * q; o.a = 1 - EASE.inQuad(q); break;
    }
    case 'blur': o.blur = q * size * 0.3 * amt; o.a = 1 - q; break;
    case 'slide': { const dir = from === 'left' ? -1 : from === 'top' || from === 'bottom' ? 0 : 1; const v = from === 'top' ? -1 : from === 'bottom' ? 1 : 0;
      const k = EASE.inCubic(q) * amt; o.dx = dir * W * 0.3 * k; o.dy = v * W * 0.3 * k; o.a = 1 - clamp(q * 1.2); break; }
    case 'drop': o.dy = EASE.inCubic(q) * size * 1.6 * amt; o.a = 1 - q; break;
    default: o.a = 1 - q;
  }
  return o;
}

const IDENT = { a: 1, dx: 0, dy: 0, s: 1, r: 0, blur: 0 };

function makeFill(ctx, fill, x0, y0, x1, y1) {
  if (fill && typeof fill === 'object' && Array.isArray(fill.gradient) && fill.gradient.length > 1) {
    const horiz = (fill.angle ?? 90) < 45;
    const g = horiz ? ctx.createLinearGradient(x0, 0, x1, 0) : ctx.createLinearGradient(0, y0, 0, y1);
    fill.gradient.forEach((c, i) => { try { g.addColorStop(i / (fill.gradient.length - 1), c); } catch {} });
    return g;
  }
  return typeof fill === 'string' ? fill : '#ffffff';
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
}

/**
 * Draw a text clip. The caller has already moved the context to the clip's position
 * (origin = the block's anchor point) and applied clip opacity through `alpha`.
 */
export function drawTextClip(ctx, clip, lt, env, alpha, anchor) {
  const st = clip.style;
  const L = getLayout(ctx, clip);
  setFont(ctx, st);
  const size = st.size, W = env.W;
  const page = L.pages.length === 1 ? L.pages[0] : (L.pages.find(p => lt >= p.t0 - 1e-6 && lt < p.t1 - 1e-6) || (lt < L.pages[0].t0 ? null : L.pages[L.pages.length - 1]));
  if (!page) return;
  const ox = -anchor[0] * page.blockW, oy = -anchor[1] * page.blockH;
  const enter = clip.enter, exit = clip.exit;
  const mode = clip.mode;
  const reveal = L.timed && (mode === 'reveal' || mode === 'one');
  const needChars = (enter && enter.per === 'char') || (exit && exit.per === 'char');
  const exitStart = exit ? (clip.exitAt != null ? clip.exitAt : clip.dur - exit.dur) : Infinity;
  const pageCount = page.words.length;
  const seedBase = hashStr(clip.id);

  // Draw units (words, or letters when a motion works per letter).
  const units = [];
  for (const wd of page.words) {
    const localIndex = wd.i - page.words[0].i;
    const appear = reveal ? L.times[wd.i] : null;
    if (reveal && lt < appear - 1e-6) continue;                          // not said yet
    const active = L.timed && lt >= L.times[wd.i] - 1e-6 && lt < L.ends[wd.i] - 1e-6;
    const past = L.timed && lt >= L.ends[wd.i] - 1e-6;
    if (needChars) {
      let x = wd.x;
      const chars = [...wd.text];
      chars.forEach((ch, ci) => {
        const w = ctx.measureText(ch).width;
        units.push({ text: ch, x, base: wd.base, w, wd, localIndex, ci, cn: chars.length, active, past, appear });
        x = wd.x + ctx.measureText(chars.slice(0, ci + 1).join('')).width;
      });
    } else units.push({ text: wd.text, x: wd.x, base: wd.base, w: wd.w, wd, localIndex, ci: 0, cn: 1, active, past, appear });
  }
  if (!units.length) return;

  const hl = st.highlight && typeof st.highlight === 'object' ? st.highlight : (typeof st.highlight === 'string' ? { fill: st.highlight } : null);
  let charCounter = 0;
  const charIndexOf = new Map();
  if (needChars) for (const u of units) charIndexOf.set(u, charCounter++);

  const center = (per, u) => {
    if (per === 'all') return [page.blockW / 2, page.blockH / 2];
    if (per === 'line') { const l = page.lines[u.wd.line]; return [l.x + l.w / 2, l.y + l.h / 2]; }
    if (per === 'word') return [u.wd.x + u.wd.w / 2, u.wd.y + u.wd.h / 2];
    return [u.x + u.w / 2, u.wd.y + u.wd.h / 2];
  };
  const indexOf = (per, u) => (per === 'all' ? 0 : per === 'line' ? u.wd.line : per === 'word' ? u.localIndex : charIndexOf.get(u) ?? u.localIndex);
  const countOf = per => (per === 'all' ? 1 : per === 'line' ? page.lines.length : per === 'word' ? pageCount : Math.max(1, charCounter));

  // A motion that works on the whole block moves everything together, background box included.
  let blockE = null, blockX = null;
  if (enter && enter.per === 'all') {
    const p = (lt - page.t0) / enter.dur;
    if (p <= 0 && enter.type !== 'type') return;
    if (p < 1) blockE = enterState(enter.type, enter.ease ? EASE[enter.ease](clamp(p)) : clamp(p), size, W, enter.from, enter.amount, seedBase);
  }
  if (exit && exit.per === 'all' && lt >= exitStart) {
    const q = clamp((lt - exitStart) / exit.dur);
    if (q > 0) blockX = exitState(exit.type, exit.ease ? EASE[exit.ease](q) : q, size, W, exit.from, exit.amount, seedBase + 3);
  }

  for (const u of units) {
    let E = IDENT, X = IDENT, ec = null, xc = null;
    if (enter && enter.per !== 'all') {
      let t0;
      if (reveal && enter.per !== 'all' && enter.per !== 'line') t0 = u.appear + (enter.per === 'char' ? u.ci * enter.stagger : 0);
      else if (reveal && enter.per === 'line') t0 = L.times[page.lines[u.wd.line].words[0].i];
      else t0 = page.t0 + indexOf(enter.per, u) * enter.stagger;
      // Timed pop words are visible on their first frame. The reveal gate above excludes future words.
      let p = (lt - t0) / enter.dur;
      if (reveal && enter.per === 'word' && enter.type === 'pop') p = Math.max(p, 1 / 8);
      if (p < 1) {
        if (p <= 0 && enter.type !== 'type') { u.skip = true; continue; }
        E = enterState(enter.type, enter.ease ? EASE[enter.ease](clamp(p)) : clamp(p), size, W, enter.from, enter.amount, seedBase + indexOf(enter.per, u));
        ec = center(enter.per, u);
      }
    }
    if (exit && exit.per !== 'all' && lt >= exitStart) {
      const n = countOf(exit.per), i = indexOf(exit.per, u);
      const own = n > 1 ? exit.dur * 0.62 : exit.dur;
      const delay = n > 1 ? (exit.dur - own) * (i / (n - 1)) : 0;
      const q = clamp((lt - exitStart - delay) / own);
      if (q > 0) {
        X = exitState(exit.type, exit.ease ? EASE[exit.ease](q) : q, size, W, exit.from, exit.amount, seedBase + i * 7 + 3);
        xc = center(exit.per, u);
      }
    }
    // karaoke highlight pulse
    let hs = 1;
    if (hl && u.active && mode !== 'block') {
      const since = lt - L.times[u.wd.i];
      const pulse = EASE.outBack(clamp(since / 0.12));
      hs = 1 + ((hl.scale ?? 1) - 1) * pulse;
    }
    u.E = E; u.X = X; u.ec = ec; u.xc = xc; u.hs = hs;
    u.alpha = E.a * X.a;
  }

  // Keep the original line breaks and baselines. Only the ink already visible
  // on this line counts towards its centre, including the current word's pop.
  const shifts = [];
  if (reveal && st.align === 'center') {
    const bounds = [];
    for (const u of units) {
      if (u.skip || u.alpha <= 0.002) continue;
      const wd = u.wd, mid = wd.x + wd.w / 2;
      const edge = x => {
        x = mid + (x - mid) * u.hs;
        if (u.ec) x = u.ec[0] + (x - u.ec[0]) * u.E.s;
        if (u.xc) x = u.xc[0] + (x - u.xc[0]) * u.X.s;
        return x;
      };
      const b = bounds[wd.line] ||= [Infinity, -Infinity];
      b[0] = Math.min(b[0], edge(needChars ? u.x : wd.x + wd.inkLeft));
      b[1] = Math.max(b[1], edge(needChars ? u.x + u.w : wd.x + wd.inkRight));
    }
    bounds.forEach(([a,b], i) => { shifts[i] = (page.blockW - a - b) / 2; });
  }
  let blockAlpha = alpha;
  ctx.save();
  const fit = pageFit(page, st);
  if (fit < 1) ctx.scale(fit, fit);
  ctx.translate(ox, oy);
  for (const B of [blockX, blockE]) {
    if (!B) continue;
    const cx = page.blockW / 2, cy = page.blockH / 2;
    ctx.translate(cx + B.dx, cy + B.dy); if (B.r) ctx.rotate(B.r); if (B.s !== 1) ctx.scale(B.s, B.s); ctx.translate(-cx, -cy);
    blockAlpha *= B.a;
    if (B.blur > 0.3) ctx.filter = `blur(${B.blur.toFixed(1)}px)`;
  }
  if (blockAlpha <= 0.002) { ctx.restore(); return; }

  // background box (per line by default)
  if (st.box && typeof st.box === 'object') {
    const b = st.box, padX = b.padX ?? size * 0.35, padY = b.padY ?? size * 0.12, rad = b.radius ?? size * 0.22;
    let ba = 1;
    if (enter && enter.per !== 'all') ba = Math.min(ba, clamp((lt - page.t0) / Math.min(0.15, enter.dur)));
    if (exit && exit.per !== 'all' && lt >= exitStart) ba = Math.min(ba, 1 - clamp((lt - exitStart) / exit.dur));
    if (ba > 0) {
      ctx.globalAlpha = blockAlpha * ba;
      ctx.fillStyle = b.color || 'rgba(0,0,0,0.6)';
      if (b.per === 'block') { roundRect(ctx, -padX, -padY, page.blockW + padX * 2, page.blockH + padY * 2, rad); ctx.fill(); }
      else page.lines.forEach((l, li) => {
        // The box covers only what is on screen so far (it grows as words are said or letters are typed).
        let x0 = Infinity, x1 = -Infinity;
        for (const u of units) if (!u.skip && u.alpha > 0.002 && u.wd.line === li) { x0 = Math.min(x0, u.x); x1 = Math.max(x1, u.x + u.w); }
        if (x1 < x0) return;
        roundRect(ctx, x0 + (shifts[li] || 0) - padX, l.y + (l.h - (page.ascent + page.descent)) / 2 - padY, x1 - x0 + padX * 2, page.ascent + page.descent + padY * 2, rad); ctx.fill();
      });
    }
  }

  const apply = u => {
    if (u.xc) { ctx.translate(u.xc[0] + u.X.dx, u.xc[1] + u.X.dy); if (u.X.r) ctx.rotate(u.X.r); if (u.X.s !== 1) ctx.scale(u.X.s, u.X.s); ctx.translate(-u.xc[0], -u.xc[1]); }
    if (u.ec) { ctx.translate(u.ec[0] + u.E.dx, u.ec[1] + u.E.dy); if (u.E.r) ctx.rotate(u.E.r); if (u.E.s !== 1) ctx.scale(u.E.s, u.E.s); ctx.translate(-u.ec[0], -u.ec[1]); }
    if (u.hs !== 1) { const cx = u.wd.x + u.wd.w / 2, cy = u.wd.y + u.wd.h / 2; ctx.translate(cx, cy); ctx.scale(u.hs, u.hs); ctx.translate(-cx, -cy); }
  };
  const fillFor = u => {
    if (hl && mode !== 'block') {
      if (u.active && hl.fill) return makeFill(ctx, hl.fill, 0, u.wd.y, page.blockW, u.wd.y + u.wd.h);
      if (u.past && hl.past) return makeFill(ctx, hl.past, 0, u.wd.y, page.blockW, u.wd.y + u.wd.h);
    }
    return makeFill(ctx, st.fill, 0, u.wd.y + (u.wd.h - (page.ascent + page.descent)) / 2, page.blockW, u.wd.y + (u.wd.h + page.ascent + page.descent) / 2);
  };
  const each = fn => {
    for (const u of units) {
      if (u.skip || u.alpha <= 0.002) continue;
      const blur = Math.max(u.E.blur, u.X.blur);
      const shift = shifts[u.wd.line] || 0;
      const moved = shift || u.xc || u.ec || u.hs !== 1 || blur > 0.3;
      if (moved) { ctx.save(); if (shift) ctx.translate(shift, 0); apply(u); if (blur > 0.3) ctx.filter = `blur(${blur.toFixed(1)}px)`; }
      ctx.globalAlpha = blockAlpha * u.alpha;
      ctx.direction = page.lines[u.wd.line].rtl ? 'rtl' : 'ltr';
      fn(u);
      if (moved) ctx.restore();
    }
  };

  // highlight box behind the active word
  if (hl && hl.box && mode !== 'block') {
    const b = typeof hl.box === 'object' ? hl.box : { color: hl.box };
    const padX = b.padX ?? size * 0.16, padY = b.padY ?? size * 0.04, rad = b.radius ?? size * 0.18;
    each(u => {
      if (!u.active || u.ci !== 0) return;
      ctx.fillStyle = b.color || '#ffe600';
      roundRect(ctx, u.wd.x - padX, u.wd.y + (u.wd.h - (page.ascent + page.descent)) / 2 - padY, u.wd.w + padX * 2, page.ascent + page.descent + padY * 2, rad);
      ctx.fill();
    });
  }

  ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  const sh = st.shadow && typeof st.shadow === 'object' ? st.shadow : null;
  const glow = st.glow && typeof st.glow === 'object' ? st.glow : (typeof st.glow === 'string' ? { color: st.glow } : null);
  const hasStroke = st.stroke && st.strokeWidth > 0;

  if (glow) {
    ctx.shadowColor = glow.color || '#ffffff'; ctx.shadowBlur = glow.blur ?? size * 0.5; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = glow.color || '#ffffff';
    each(u => { ctx.fillText(u.text, u.x, u.base); if ((glow.strength ?? 1) > 1) ctx.fillText(u.text, u.x, u.base); });
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
  }
  if (sh) { ctx.shadowColor = sh.color || 'rgba(0,0,0,0.6)'; ctx.shadowBlur = sh.blur ?? size * 0.15; ctx.shadowOffsetX = sh.x ?? 0; ctx.shadowOffsetY = sh.y ?? size * 0.06; }
  if (hasStroke) {
    ctx.strokeStyle = st.stroke; ctx.lineWidth = st.strokeWidth * 2;
    each(u => ctx.strokeText(u.text, u.x, u.base));
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
  }
  each(u => { ctx.fillStyle = fillFor(u); ctx.fillText(u.text, u.x, u.base); });
  ctx.restore();
}

function pageFit(page, style) {
  const width = page.blockW + (style.strokeWidth || 0);
  return style.maxWidth > 0 && width > style.maxWidth ? style.maxWidth / width : 1;
}

export function measureTextClip(ctx, clip) {
  const L = getLayout(ctx, clip);
  const p = L.pages[0];
  return { w: Math.max(...L.pages.map(pg => pg.blockW * pageFit(pg, clip.style))), h: Math.max(...L.pages.map(pg => pg.blockH * pageFit(pg, clip.style))), lines: p.lines.length };
}
