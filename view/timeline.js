// The timeline strip: ruler, one row per track, waveforms, playhead.
// It displays and reports clicks; the edit view owns the player and the edits. Clips can be dragged, trimmed by their
// edges and cut, and each finished change is reported as one edit (web/core/edit.js).
import { h, clear, icon, clamp, fmtTime, KIND, add, put, slide } from './ui.js';
import { PEAKS_PER_SEC } from '../core/audio.js';
import { canSplit, trimLimits, firstFrame, lastFrame } from '../core/edit.js';
import { frameAt } from '../core/comp.js';

const QUIET = -40, LOUD = 12;   // dB: how far the volume line of a clip can be dragged
/** Where a loudness lies in its band, from 0 at the bottom to 1 at the top, and back. 0 dB lies at three quarters. */
export const heightOf = v => (v >= 0 ? 0.75 + (v / LOUD) * 0.25 : 0.75 * (1 - v / QUIET)), loudAt = p => (p >= 0.75 ? ((p - 0.75) / 0.25) * LOUD : QUIET * (1 - p / 0.75));
const SNAP_PX = 8;             // edit mode: edges within this many pixels of the playhead, a marker or another clip line up
const PEAK_COARSE_FACTOR = 16;  // 16x max-pooled overview preserves 100% transient recall at zoomed-out fits
const peakOverviewCache = new WeakMap();
const loudest = new WeakMap();
/** How much a wave is drawn bigger, so that a quiet recording still shows a clear one. Speech and pauses keep their difference. */
function boost(pk) {
  if (!loudest.has(pk)) { let m = 0; for (let i = 0; i < pk.length; i++) if (pk[i] > m) m = pk[i]; loudest.set(pk, Math.min(3, 1 / Math.max(m, 0.05))); }
  return loudest.get(pk);
}
/** Without this call after a change of the same list, the old overview would be drawn. */
export function waveChanged(pk) { peakOverviewCache.delete(pk); loudest.delete(pk); }

export function peakOverview16(pk) {
  let coarse = peakOverviewCache.get(pk);
  if (coarse) return coarse;
  const n = pk.length;
  const len = Math.ceil(n / PEAK_COARSE_FACTOR);
  coarse = new Float32Array(len);
  for (let j = 0, i = 0; j < len; j++) {
    const end = Math.min(n, i + PEAK_COARSE_FACTOR);
    let m = 0;
    for (; i < end; i++) if (pk[i] > m) m = pk[i];
    coarse[j] = m;
  }
  peakOverviewCache.set(pk, coarse);
  return coarse;
}

const PAD = 10;                 // px before 0:00
const ROW = { ruler: 26, visual: 28, audio: 44, slim: 8 };
const ZOOM_PER_PX = 1.0022;     // wheel zoom: one notch of a mouse wheel (100 px) zooms about 25 %

// Windows: letting go of Alt on its own moves the keyboard to the browser's menu (Chrome), after which Space no longer
// plays. Not when Alt was held to zoom the timeline.
let altZoomed = false;
addEventListener('keydown', e => { if (e.key === 'Alt' && !e.repeat) altZoomed = false; }, true);
addEventListener('keyup', e => { if (e.key === 'Alt' && altZoomed) { altZoomed = false; e.preventDefault(); } }, true);

function lanesOf(clips) {
  // Clips that overlap on one track are stacked in lanes so both stay visible.
  const ends = [], lane = new Map();
  for (const c of [...clips].sort((a, b) => a.start - b.start)) {
    // The pieces of a cut clip ("shot3~2") stay in that clip's lane when it is free, so they do not swap.
    const base = String(c.id).replace(/~\d+$/, ''), pref = base !== c.id ? lane.get(base) : undefined;
    let i = pref != null && ends[pref] <= c.start + 1e-4 ? pref : ends.findIndex(e => e <= c.start + 1e-4);
    if (i < 0) { i = ends.length; ends.push(0); }
    ends[i] = c.end; lane.set(c.id, i);
  }
  return { lane, count: Math.max(1, ends.length) };
}

export class TimelineView {
  constructor(root, cb) {
    this.root = root; this.cb = cb;
    this.comp = null; this.selectedClip = null;
    this.selected = new Set();      // every selected clip (edit mode can select several); selectedClip is the last one clicked
    this.edit = null;               // null (reviewing) | 'move' | 'cut'
    this.snap = true;
    this.pps = 40; this.t = 0; this.peaks = () => null; this.film = null; this.detail = null; this.rate = () => 1;
    this.mix = { muted: new Set(), solo: new Set() };
    this.loop = null; this.rows = []; this.dirty = false;

    this.heads = h('div', { class: 'tl-heads' });
    this.ruler = h('canvas', { class: 'tl-ruler' });
    this.content = h('div', { class: 'tl-content' });
    this.playhead = h('div', { class: 'tl-playhead' }, h('div', { class: 'tl-playhead-cap' }));
    this.loopEl = h('div', { class: 'tl-loop', hidden: true });
    this.cutLine = h('div', { class: 'tl-cutline', hidden: true });         // edit mode: where a click of the Cut tool cuts
    this.snapLine = h('div', { class: 'tl-snapline', hidden: true });       // edit mode: the line an edge snapped to
    this.tip = h('div', { class: 'tl-edit-tip', hidden: true });
    this.scroll = h('div', { class: 'tl-scroll' }, this.content);
    put(root, this.heads, this.scroll);

    this.scrollLeft = 0; this.scrollW = 0;
    this.scroll.addEventListener('scroll', () => {
      this.scrollLeft = this.scroll.scrollLeft;
      this.heads.scrollTop = this.scroll.scrollTop;
      this.paintSoon();
    }, { passive: true });
    root.addEventListener('wheel', e => this.onWheel(e), { passive: false });       // the track names too (zooming)
    this.content.addEventListener('pointerdown', e => this.onDown(e));
    this.content.addEventListener('pointermove', e => { if (!e.buttons) this.onHover(e); });
    this.content.addEventListener('pointerleave', () => { this.cutLine.hidden = true; });
    this.content.addEventListener('dblclick', e => {
      const el = e.target.closest('.tl-clip'), clip = el && this.clipById(el.dataset.id);
      if (clip && this.onVolume(clip, e.clientY)) { if (clip.gain) this.cb.editOp({ type: 'clipSound', id: clip.id, gain: 0 }); return; }     // back to how it was recorded
      if (el) this.cb.openClip?.(el.dataset.id);
    });
    this.autoFit = true;            // stays "whole video in view" until the user zooms in
    this.ro = new ResizeObserver(() => {
      this.scrollW = this.scroll.clientWidth;
      this.scrollLeft = this.scroll.scrollLeft;
      if (this.comp && this.autoFit && this.scrollW > 40) { this.pps = this.fitPps(); this.layout(); this.cb.zoomChanged && this.cb.zoomChanged(this.pps, this.pps, Math.max(this.pps, 900)); }
      else { this.layoutWidths(); this.paintSoon(); }
    });
    this.ro.observe(this.scroll);
  }

  destroy() { this.film?.destroy(); this.ro.disconnect(); this.cancelMount(); }

  cancelMount() {
    if (this.mountFrame) cancelAnimationFrame(this.mountFrame);
    this.mountFrame = 0;
    this.pendingClips = [];
  }

  mountClips(all = false) {
    if (!this.pendingClips?.length) return;
    const items = this.pendingClips.splice(0, all ? this.pendingClips.length : 24);
    for (const mount of items) mount();
    if (!all && this.pendingClips.length)
      this.mountFrame = requestAnimationFrame(() => this.mountClips());
  }

  /** Height that shows every row without scrolling. */
  neededHeight() { return ROW.ruler + this.rows.reduce((n, r) => n + r.height + 1, 0) + 16; }

  // ---- geometry ----------------------------------------------------------------------
  x(t) { return PAD + t * this.pps; }
  timeAt(clientX) {
    const r = this.scroll.getBoundingClientRect();
    const x = clientX - r.left + this.scroll.scrollLeft - PAD;
    return clamp(x / this.pps, 0, this.comp ? this.comp.duration : 0);
  }
  /** Pixels a second that show the whole video (the old floor of 2 showed only about 5 minutes of a 42-minute one). */
  fitPps() {
    if (!this.comp) return 40;
    const w = this.scroll.clientWidth - PAD * 2 - 6;
    return w > 0 ? Math.max(0.01, w / Math.max(0.1, this.comp.duration)) : 2;           // 2 while hidden (no width yet)
  }
  /** Zoom around a point of the screen (the pointer), else around the playhead, or the middle when it is out of view. */
  setZoom(pps, anchorClientX = null) {
    if (!this.comp) return;
    const min = this.fitPps(), max = Math.max(min, 900);
    const r = this.scroll.getBoundingClientRect(), vw = this.scroll.clientWidth;
    let ax = anchorClientX == null ? this.x(this.t) - this.scroll.scrollLeft : anchorClientX - r.left;
    if (anchorClientX == null && (ax < 0 || ax > vw)) ax = vw / 2;
    let tAnchor = (ax + this.scroll.scrollLeft - PAD) / this.pps;
    // Scroll positions are whole pixels. A run of wheel notches keeps zooming around the very same moment (the one
    // remembered from the last notch, while it is still within a pixel of the anchor), so it does not creep away.
    const k = this.zoomAnchor;
    if (k && Math.abs(this.x(k) - this.scroll.scrollLeft - ax) < 1) tAnchor = k;
    this.pps = clamp(pps, min, max);
    this.autoFit = this.pps <= min * 1.02;
    this.layout();
    this.scroll.scrollLeft = Math.max(0, PAD + tAnchor * this.pps - ax);
    this.zoomAnchor = tAnchor;
    this.cb.zoomChanged && this.cb.zoomChanged(this.pps, min, max);
  }
  fit() { this.setZoom(this.fitPps()); this.scroll.scrollLeft = 0; }
  isFit() { return this.pps <= this.fitPps() * 1.02; }

  // ---- data --------------------------------------------------------------------------
  setComp(comp, changed = null) {
    this.comp = comp;
    this.build(changed);
    if (this.autoFit) this.pps = this.fitPps();
    this.layout();
    this.cb.zoomChanged && this.cb.zoomChanged(this.pps, this.fitPps(), Math.max(this.fitPps(), 900));
  }
  /** The maker of the small pictures (film-strip.js). */
  setFilm(film) { this.film = film; this.paintSoon(); }
  setPeaks(fn) { this.peaks = fn; this.paintSoon(); }
  setMix(mix) { this.mix = mix; this.updateHeads(); this.paintSoon(); }
  setLoop(range) { this.loop = range; this.layoutOverlays(); }
  /** `clipId`: the clip shown in the bar; `all`: every selected clip (edit mode), default just that one. */
  setSelection(clipId, all = null) {
    this.selectedClip = clipId;
    this.selected = new Set(all ? [...all] : clipId ? [clipId] : []);
    if (clipId) this.selected.add(clipId);
    for (const el of this.content.querySelectorAll('.tl-clip.sel, .tl-clip.multi')) el.classList.remove('sel', 'multi');
    for (const id of this.selected) {
      const el = this.clipEl(id);
      if (el) el.classList.add(id === clipId ? 'sel' : 'multi');
    }
    this.paintSoon();
  }
  clipEl(id) { this.mountClips(true); return this.byId?.get(String(id)) || null; }
  setEdit(mode) {
    if (mode) this.mountClips(true);
    this.edit = mode || null;
    this.root.classList.toggle('editing', !!this.edit);
    this.root.classList.toggle('tool-cut', this.edit === 'cut');
    this.cutLine.hidden = true; this.paintSoon();
  }
  setSnap(on) { this.snap = !!on; }
  /** How high a row with sound is; the others follow. The next setComp draws it. */
  setRowHeight(px) { ROW.audio = px; ROW.visual = Math.max(22, Math.round(px * 0.64)); }
  setTime(t, follow = false) {
    this.t = t;
    const x = this.x(t);
    slide(this.playhead, x);
    if (follow) {
      const left = this.scrollLeft, w = this.scrollW || this.scroll.clientWidth;
      if (w > 0) {
        if (x > left + w - 30) { this.scrollLeft = Math.max(0, x - 60); this.scroll.scrollLeft = this.scrollLeft; }
        else if (x < left + 4) { this.scrollLeft = Math.max(0, x - w * 0.3); this.scroll.scrollLeft = this.scrollLeft; }
      }
    }
  }
  reveal(t) {
    const x = this.x(t), left = this.scroll.scrollLeft, w = this.scroll.clientWidth;
    this.scrollW = w;
    if (x < left + 20 || x > left + w - 20) { this.scrollLeft = Math.max(0, x - w / 2); this.scroll.scrollLeft = this.scrollLeft; }
  }

  // ---- building the rows -----------------------------------------------------------
  build(changed) {
    this.cancelMount();
    const comp = this.comp;
    const batch = !this.edit && comp.tracks.reduce((n,t) => n + t.clips.length, 0) > 32;
    const rootCS = getComputedStyle(document.documentElement);
    const resolveColor = v => {
      const m = /^var\((--[^,)]+)/.exec(String(v || '').trim());
      return (m ? rootCS.getPropertyValue(m[1]).trim() : String(v || '').trim()) || '#8b93a7';
    };
    clear(this.content); clear(this.heads);
    this.rows = []; this.byId = new Map();
    add(this.heads, h('div', { class: 'tl-head tl-head-ruler', style: { height: ROW.ruler + 'px' } }));
    this.noteEls = comp.markers.map(m => (m.name ? h('button', { class: 'tl-note', type: 'button', tabindex: '-1', title: `${m.name}\nPress: go there. Double-click: other words`, onpointerdown: e => e.stopPropagation(), onclick: () => { this.cb.seek(m.t, true); this.cb.seekEnd && this.cb.seekEnd(); }, ondblclick: e => { e.stopPropagation(); this.writeNote(m.t); } }, m.name) : null));
    this.noteAt = null; this.rulerWrap = h('div', { class: 'tl-ruler-wrap', style: { height: ROW.ruler + 'px' } }, this.ruler, ...this.noteEls);
    add(this.content, this.rulerWrap);

    // Top layer first, then sound.
    const visual = comp.tracks.filter(t => !t.isAudio).reverse(), audio = comp.tracks.filter(t => t.isAudio);
    for (const track of [...visual, ...audio]) {
      // Empty tracks are drop targets when moving clips between rows.
      const hasSound = track.isAudio || track.clips.some(c => c.type === 'video' && c.audio);
      const hasVideo = !track.isAudio && track.clips.some(c => c.type === 'video');
      const base = hasVideo && hasSound ? Math.round(ROW.audio * 1.4) : hasVideo || track.isAudio ? ROW.audio : ROW.visual;      // tall enough for a waveform, and for the small pictures of a video
      // A layer that is on for (nearly) the whole video is drawn as a slim bar, so it does not cost a full lane.
      const always = track.isAudio || hasSound ? [] : track.clips.filter(c => c.type !== 'video' && c.dur >= comp.duration * 0.8 && track.clips.length > 1);
      const normal = track.clips.filter(c => !always.includes(c));
      const { lane, count } = lanesOf(normal);
      const lanes = normal.length ? Math.min(count, 3) : 0;
      const slimH = always.length * ROW.slim;
      const height = Math.max(ROW.visual, slimH + lanes * base + (always.length ? 2 : 0));
      const geo = new Map();
      always.forEach((c, i) => geo.set(c.id, { top: 2 + i * ROW.slim, h: ROW.slim - 2, slim: true }));
      for (const c of normal) geo.set(c.id, { top: slimH + (always.length ? 2 : 0) + Math.min(lane.get(c.id) || 0, 2) * base + 2, h: base - 4, slim: false });
      const k = KIND[track.kind] || KIND.video;
      const color = resolveColor(k.color);
      const row = h('div', { class: `tl-row tl-track kind-${track.kind}${track.isAudio ? ' is-audio' : hasSound ? ' has-sound' : ''}`, style: { height: height + 'px', '--c': k.color }, dataset: { track: track.id } });
      let wave = null;
      if (hasSound || hasVideo) { wave = h('canvas', { class: 'tl-wave' }); add(row, wave); }
      const elements = new Map();
      const mount = clip => {
        const g = geo.get(clip.id);
        const el = h('div', {
          class: `tl-clip type-${clip.type}${g.slim ? ' slim' : ''}${clip.id === this.selectedClip ? ' sel' : this.selected.has(clip.id) ? ' multi' : ''}${changed && changed.has(clip.id) ? ' changed' : ''}`,
          dataset: { id: clip.id }, title: `${clip.label}\n${fmtTime(clip.start)} – ${fmtTime(clip.end)}  (${clip.dur.toFixed(2)}s)${g.slim ? '\nOn for the whole video' : ''}`,
          style: { top: g.top + 'px', height: g.h + 'px' },
        }, g.slim ? null : h('span', { class: 'tl-clip-label', style: clip.type === 'video' ? { background: 'rgba(5, 7, 12, 0.72)', color: '#ffffff', textShadow: 'none', padding: '0 5px', borderRadius: '3px', alignSelf: 'flex-start' } : {} }, clip.label));
        elements.set(clip, el); if (!this.byId.has(String(clip.id))) this.byId.set(String(clip.id), el);
        el.style.left = this.x(clip.start) + 'px';
        el.style.width = Math.max(3, clip.dur * this.pps - 1) + 'px';
        if (clip.type === 'video' && !g.slim) { el.style.setProperty('--clip-mix', '14%'); if (!(changed && changed.has(clip.id))) el.style.background = 'transparent'; }      // its pictures show through
        add(row, el);
      };
      for (const clip of track.clips) {
        if (batch) this.pendingClips.push(() => mount(clip));
        else mount(clip);
      }
      // Mute and hide are saved in the project and the export follows them; solo is for listening only.
      const muteBtn = hasSound ? h('button', { class: 'tl-mini mute', title: 'Mute this track (also in the finished video)', 'aria-label': `Mute ${track.name}`, onclick: () => this.cb.toggleMute(track.id) }, 'M') : null;
      const head = h('div', { class: `tl-head kind-${track.kind}${height >= 44 ? ' two-lines' : ''}`, style: { height: height + 'px', '--c': k.color }, dataset: { track: track.id } },
        h('span', { class: 'tl-head-ic' }, icon(k.icon, 13)),
        h('span', { class: 'tl-head-no', title: track.isAudio ? 'A sound row' : 'A picture row. A higher number lies over a lower one' }, track.isAudio ? `A${audio.indexOf(track) + 1}` : `V${visual.length - visual.indexOf(track)}`),
        h('span', { class: 'tl-head-name', title: `${track.name}\nDouble-click for a name of your own`, ondblclick: e => this.nameRow(track, e.currentTarget) }, track.name),
        h('span', { class: 'tl-head-btns' },
          muteBtn,
          hasSound ? h('button', { class: 'tl-mini solo', title: 'Solo: hear only this track (preview only)', 'aria-label': `Solo ${track.name}`, onclick: () => this.cb.toggleSolo(track.id) }, 'S') : null,
          !track.isAudio ? h('button', { class: 'tl-mini hide', title: 'Hide this track (its sound too, also in the finished video)', 'aria-label': `Hide ${track.name}`, onclick: () => this.cb.toggleHidden(track.id) }, icon('eye', 12)) : null));
      add(this.heads, head);
      add(this.content, row);
      this.rows.push({ track, row, head, wave, color, elements, geo, base, height, hasSound });
    }
    if (this.pendingClips.length) this.mountFrame = requestAnimationFrame(() => this.mountClips());
    this.markerEls = comp.markers.map(m => h('div', { class: 'tl-marker', title: m.name || '' }));
    add(this.content, ...this.markerEls, ...(this.bandEls || []), this.loopEl, this.cutLine, this.snapLine, this.tip, this.playhead);
    this.updateHeads(); this.fitHeads();
  }
  /** The column of the names is as wide as the longest one, in letters' own size, so it grows with the text size (timeline.css holds the limits). */
  fitHeads() {
    const g = this.pen ||= document.createElement('canvas').getContext('2d');
    g.font = `100px ${getComputedStyle(document.body).fontFamily}`;
    this.root.style.setProperty('--heads', (Math.max(0, ...this.rows.map(r => g.measureText(r.track.name || '').width)) / 100).toFixed(2));
  }
  /** Stretches an AI marked: [{ mark: 'out' | 'listen' | 'keep', from, to, label, why }]. Only to look at, the project does not change. */
  setBands(list) {
    for (const e of this.bandEls || []) e.remove();
    this.bands = list || [];
    this.bandEls = this.bands.map(b => h('div', { class: `tl-band ${b.mark}`, title: b.why || '' }, h('span', null, b.label || '')));
    if (this.comp) { add(this.content, ...this.bandEls); this.layoutOverlays(); }
  }

  /** A field on the ruler for a few words about this moment. Enter or a click elsewhere keeps them, Escape does not, no words takes the note away. */
  writeNote(t) {
    if (!this.cb.note || !this.comp || this.noteAt) return;
    const near = m => Math.abs(m.t - t), there = this.comp.markers.filter(m => near(m) <= 0.5 / this.comp.fps + 1e-3).sort((a, b) => near(a) - near(b))[0], at = there ? there.t : t; let over = false;
    const field = h('input', { class: 'tl-note-field', value: there?.name || '', maxlength: 120, placeholder: 'Your note', 'aria-label': 'Note on this moment', onpointerdown: e => e.stopPropagation() });
    const done = keep => {
      if (over) return; over = true; this.noteAt = null;
      const words = field.value.trim(); field.remove();
      if (keep && words !== (there?.name || '')) this.cb.note(at, words);
    };
    field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) done(true); else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });
    field.addEventListener('blur', () => done(true));
    this.noteAt = { t: at, field }; this.rulerWrap.append(field); this.placeNote(); field.focus({ preventScroll: true }); field.select();
  }

  /** The field stands at its moment, and at the end of what is seen it moves to the left so all of it can be read. */
  placeNote() {
    if (!this.noteAt) return;
    const { t, field } = this.noteAt, from = this.scroll.scrollLeft, last = from + this.scroll.clientWidth - field.offsetWidth - 6;
    field.style.left = Math.max(from + 4, Math.min(this.x(t), last)) + 'px';
  }

  /** Type another name for a row. Enter or a click elsewhere keeps it, Escape does not. */
  nameRow(track, el) {
    if (!this.cb.rename) return;
    let over = false;
    const field = h('input', { class: 'tl-head-field', value: track.name, maxlength: 40, spellcheck: false, 'aria-label': 'Name of this row' });
    const done = keep => {
      if (over) return; over = true;
      const name = field.value.trim(); field.replaceWith(el);
      if (keep && name && name !== track.name) this.cb.rename(track.id, name);
    };
    field.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) done(true); else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } });
    field.addEventListener('blur', () => done(true));
    el.replaceWith(field); field.focus(); field.select();
  }

  updateHeads() {
    const anySolo = this.mix.solo.size > 0;
    for (const r of this.rows) {
      const id = r.track.id;
      const own = !!r.track.muted;
      const muted = own || (anySolo && !this.mix.solo.has(id) && r.hasSound);
      r.head.classList.toggle('is-muted', own);
      r.head.classList.toggle('is-solo', this.mix.solo.has(id));
      r.head.classList.toggle('is-hidden', !!r.track.hidden);
      r.row.classList.toggle('dim', (muted && r.track.isAudio) || !!r.track.hidden);
    }
  }

  // ---- layout ------------------------------------------------------------------------
  layoutWidths() {
    if (!this.comp) return;
    this.scrollW = this.scroll.clientWidth;
    const w = Math.max(this.scrollW, PAD * 2 + this.comp.duration * this.pps + 4);
    this.content.style.width = w + 'px';
  }
  layout() {
    if (!this.comp) return;
    this.layoutWidths();
    for (const r of this.rows) {
      for (const [clip, el] of r.elements) {
        el.style.left = this.x(clip.start) + 'px';
        el.style.width = Math.max(3, clip.dur * this.pps - 1) + 'px';
      }
    }
    this.comp.markers.forEach((m, i) => { this.markerEls[i].style.left = this.x(m.t) + 'px'; if (this.noteEls[i]) this.noteEls[i].style.left = this.x(m.t) + 'px'; });
    this.placeNote();
    this.layoutOverlays();
    this.setTime(this.t);
    this.paintSoon();
  }
  layoutOverlays() {
    if (this.loop) { this.loopEl.hidden = false; this.loopEl.style.left = this.x(this.loop[0]) + 'px'; this.loopEl.style.width = Math.max(2, (this.loop[1] - this.loop[0]) * this.pps) + 'px'; }
    else this.loopEl.hidden = true;
    (this.bands || []).forEach((b, i) => { const s = this.bandEls[i].style; s.left = this.x(b.from) + 'px'; s.width = Math.max(2, (b.to - b.from) * this.pps) + 'px'; });
  }

  // ---- painting (ruler + waveforms, only what is on screen) ---------------------------
  paintSoon() { if (this.dirty) return; this.dirty = true; requestAnimationFrame(() => { this.dirty = false; this.paint(); }); }

  paint() {
    if (!this.comp) return;
    const dpr = window.devicePixelRatio || 1;
    const vw = this.scroll.clientWidth, left = this.scroll.scrollLeft;
    if (!vw) return;
    const t0 = (left - PAD) / this.pps, t1 = (left + vw - PAD) / this.pps;
    // ruler
    const c = this.ruler;
    if (c.width !== Math.round(vw * dpr) || c.height !== Math.round(ROW.ruler * dpr)) { c.width = Math.round(vw * dpr); c.height = Math.round(ROW.ruler * dpr); c.style.width = vw + 'px'; c.style.height = ROW.ruler + 'px'; }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, vw, ROW.ruler);
    const f = 1 / this.comp.fps;
    const steps = [[f, f], [0.1, 0.05], [0.25, 0.05], [0.5, 0.1], [1, 0.25], [2, 0.5], [5, 1], [10, 2], [15, 5], [30, 5], [60, 15], [120, 30], [300, 60], [600, 120], [1800, 300], [3600, 600]];
    const [major, minor] = steps.find(s => s[0] * this.pps >= 74) || steps[steps.length - 1];
    const perMajor = Math.round(major / minor), look = getComputedStyle(document.documentElement), named = (n, or) => look.getPropertyValue(n).trim() || or;
    const strong = named('--ruler-strong', '#88888888'), soft = named('--ruler', '#88888844'), words = named('--ruler-text', '#999');
    g.font = '11px "Segoe UI", system-ui, sans-serif'; g.textBaseline = 'middle';
    const iEnd = Math.floor((Math.min(this.comp.duration, t1) + 1e-6) / minor);
    for (let i = Math.max(0, Math.floor(t0 / minor)); i <= iEnd; i++) {
      const t = i * minor;
      const x = Math.round(this.x(t) - left) + 0.5;
      const isMajor = i % perMajor === 0;
      g.strokeStyle = isMajor ? strong : soft;
      g.beginPath(); g.moveTo(x, isMajor ? 13 : 19); g.lineTo(x, ROW.ruler); g.stroke();
      if (isMajor) { g.fillStyle = words; g.fillText(fmtTime(t, major < 1 ? 2 : 0), x + 4, 9); }
    }
    for (const m of this.comp.markers) {
      const x = this.x(m.t) - left;
      if (x < -80 || x > vw) continue;
      g.fillStyle = m.color || '#f6b93b';
      g.beginPath(); g.moveTo(x - 4, ROW.ruler - 9); g.lineTo(x + 4, ROW.ruler - 9); g.lineTo(x, ROW.ruler - 1); g.closePath(); g.fill();
      if (m.name) { g.font = '10px "Segoe UI", system-ui, sans-serif'; g.fillText(m.name, x + 7, ROW.ruler - 6); g.font = '11px "Segoe UI", system-ui, sans-serif'; }
    }
    // the small pictures of the videos, then the waves
    const missing = [];
    for (const r of this.rows) {
      if (!r.wave) continue;
      const cv = r.wave, hgt = r.height;
      if (cv.width !== Math.round(vw * dpr) || cv.height !== Math.round(hgt * dpr)) { cv.width = Math.round(vw * dpr); cv.height = Math.round(hgt * dpr); cv.style.width = vw + 'px'; cv.style.height = hgt + 'px'; }
      const w = cv.getContext('2d');
      w.setTransform(dpr, 0, 0, dpr, 0, 0);
      w.clearRect(0, 0, vw, hgt);
      w.fillStyle = r.color || '#8b93a7';
      w.globalAlpha = r.track.isAudio ? 0.9 : 0.55;
      for (const clip of r.track.clips) {
        if (clip.end < t0 || clip.start > t1) continue;
        const rate = clip.type === 'audio' ? (clip.rate || 1) : Math.abs(clip.speed ?? 1) || 1;
        const g = r.geo.get(clip.id);
        if (!g || g.slim) continue;
        const xa = Math.max(0, Math.floor(this.x(clip.start) - left)), xb = Math.min(vw, Math.ceil(this.x(clip.end) - left) - 1), isVideo = clip.type === 'video';
        if (isVideo) {
          w.globalAlpha = 0.3; w.fillStyle = r.color; w.fillRect(xa, g.top, xb - xa, g.h); w.globalAlpha = 1;
          if (this.film) this.paintFilm(w, clip, g, left, xa, xb, rate, missing);
        }
        const pk = this.peaks(clip.id);
        if (!pk) continue;
        if (this.detail && t1 - t0 < 45) this.detail(clip.id, Math.max(0, t0 - clip.start) * rate, Math.min(clip.dur, t1 - clip.start) * rate);
        // On a video the wave has a dark band of its own along the bottom; on sound it fills the clip.
        // There it stands on the ground of the band instead of hanging around its middle: twice as tall in the same room.
        const { top, hh } = this.bandOf(clip, g), mid = top + hh / 2;
        // A louder or quieter clip shows it, by half as much: a song set 16 dB down can still be read.
        const lift = typeof clip.gain === 'number' ? Math.pow(10, clip.gain / 40) : 1, more = boost(pk) * lift, fi = clip.fadeIn || 0, fo = clip.fadeOut || 0;
        if (isVideo) { w.globalAlpha = 0.62; w.fillStyle = '#05070c'; w.fillRect(xa, top, xb - xa, hh + 1); }
        w.globalAlpha = 1; w.fillStyle = isVideo ? '#e9eefc' : r.color || '#8b93a7';
        const perPx = (PEAKS_PER_SEC * rate) / this.pps;            // peaks per pixel
        const coarse = !clip.loop && perPx >= PEAK_COARSE_FACTOR * 2 ? peakOverview16(pk) : null;
        for (let x = xa; x < xb; x++) {
          const lt = (x + left - PAD) / this.pps - clip.start;
          const i0 = Math.floor(lt * rate * PEAKS_PER_SEC), i1 = Math.max(i0 + 1, Math.floor(i0 + perPx));
          let m = 0;
          if (clip.loop && pk.length) {
            m = pk[((i0 % pk.length) + pk.length) % pk.length];
          } else if (coarse) {
            const a = i0 < 0 ? 0 : i0, b = i1 > pk.length ? pk.length : i1;
            if (a < b) {
              const c0 = a >> 4, c1 = Math.min(coarse.length, (b + PEAK_COARSE_FACTOR - 1) >> 4);
              for (let c = c0; c < c1; c++) if (coarse[c] > m) m = coarse[c];
            }
          } else {
            for (let i = Math.max(0, i0); i < i1 && i < pk.length; i++) if (pk[i] > m) m = pk[i];
          }
          if (fi > 0 && lt < fi) m *= Math.max(0, lt / fi);
          if (fo > 0 && clip.dur - lt < fo) m *= Math.max(0, (clip.dur - lt) / fo);
          const v = Math.min(1, Math.pow(m * more, 0.72));
          if (isVideo) { const a = Math.max(1, v * (hh - 1)); w.fillRect(x, top + hh - a, 1, a); }
          else { const a = Math.max(0.5, v * (hh / 2 - 1)); w.fillRect(x, mid - a, 1, a * 2); }
        }
        // The volume line of a picked clip: take hold of it and drag it up or down.
        const at = this.volumeLine(clip);
        if (at != null && xb - xa > 12) {
          w.fillStyle = isVideo ? '#05070c' : named('--panel', '#111'); w.fillRect(xa, at - 1.5, xb - xa, 4);
          w.fillStyle = isVideo ? '#ffffff' : named('--text', '#fff'); w.fillRect(xa, at - 0.5, xb - xa, 2);
        }
      }
    }
    this.film?.want(missing);
  }

  /** Where in its row the wave of a clip is: the lower half of a video, all of a sound. */
  bandOf(clip, g) {
    if (clip.type !== 'video') return { top: g.top + 1, hh: g.h - 2 };
    const hh = Math.round(g.h * 0.5);
    return { top: g.top + g.h - hh - 1, hh };
  }
  /** How far down its row the volume line of a clip is, or null when there is none to drag. 0 dB lies at three quarters. */
  volumeLine(clip) {
    if (this.edit !== 'move' || !this.selected.has(clip.id) || typeof clip.gain !== 'number' || (clip.type !== 'audio' && !(clip.type === 'video' && clip.audio))) return null;
    const g = this.rowOf(clip)?.geo.get(clip.id); if (!g || g.slim) return null;
    const { top, hh } = this.bandOf(clip, g), v = clamp(clip.gain, QUIET, LOUD);
    return top + hh * (1 - heightOf(v));
  }
  onVolume(clip, clientY) {
    const at = this.volumeLine(clip);
    return at != null && Math.abs(clientY - this.rowOf(clip).row.getBoundingClientRect().top - at) <= 4;
  }

  /** The pictures of one clip, side by side; what is missing goes on the list. */
  paintFilm(w, clip, g, left, xa, xb, rate, missing) {
    const crop = clip.crop, ratio = this.film.shape(clip.src) || 16 / 9, cw = crop ? 1 - crop.l - crop.r : 1, ch = crop ? 1 - crop.t - crop.b : 1;
    const wide = Math.max(18, g.h * ratio * cw / ch), x0 = this.x(clip.start) - left, step = this.film.step(wide / this.pps * rate), from = clip.in || 0;
    w.save(); w.beginPath(); w.rect(xa, g.top, xb - xa, g.h); w.clip();
    for (let i = Math.max(0, Math.floor((xa - x0) / wide)); x0 + i * wide < xb; i++) {
      const sec = Math.max(0, Math.floor((from + (i * wide / this.pps) * rate) / step + 1e-6) * step), pic = this.film.get(clip.src, sec);
      if (!pic) { missing.push([clip.src, sec]); continue; }
      w.drawImage(pic, (crop?.l || 0) * pic.width, (crop?.t || 0) * pic.height, cw * pic.width, ch * pic.height, x0 + i * wide, g.top, wide + 0.5, g.h);
    }
    w.restore();
  }

  // ---- pointer -----------------------------------------------------------------------
  onWheel(e) {
    if (!this.comp) return;
    if (e.altKey || e.ctrlKey || e.metaKey) {
      // Alt + scroll zooms; Ctrl + scroll and a touchpad pinch too. Over the tracks it zooms around the pointer, over
      // the track names around the playhead.
      e.preventDefault();
      if (e.altKey) altZoomed = true;
      const d = clamp(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY, -300, 300);
      if (!d) return;
      const r = this.scroll.getBoundingClientRect();
      const overTracks = this.scroll.contains(e.target) || (e.clientX >= r.left && e.clientX < r.left + this.scroll.clientWidth && e.clientY < r.top);
      this.setZoom(this.pps * Math.pow(ZOOM_PER_PX, -d), overTracks ? e.clientX : null);
    } else if (!this.scroll.contains(e.target)) {
      return;                       // plain scrolling over the track names: as before
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      this.scroll.scrollLeft += e.deltaX || e.deltaY;
    } else if (this.scroll.scrollHeight <= this.scroll.clientHeight + 1) {
      e.preventDefault();
      this.scroll.scrollLeft += e.deltaY;
    }
  }

  onDown(e) {
    if (e.button !== 0 || e.isPrimary === false || !this.comp) return;
    const clipEl = e.target.closest('.tl-clip');
    if (this.edit && clipEl) { this.onEditDown(e, clipEl); return; }
    const t0 = this.timeAt(e.clientX);
    // Moving the red line with the ruler keeps what is selected, so "Cut here" still cuts that clip.
    if (!e.target.closest('.tl-ruler-wrap')) this.cb.select(clipEl ? clipEl.dataset.id : null);
    // While dragging, only the picture follows the pointer; letting go also moves the sound.
    let target = t0, frame = 0;
    const preview = () => {
      frame = 0;
      this.cb.seek({ scrubTime: target });
    };
    preview();
    this.content.setPointerCapture(e.pointerId);
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      target = this.timeAt(ev.clientX);
      if (!frame) frame = requestAnimationFrame(preview);
      // keep scrolling when the pointer is at an edge
      const r = this.scroll.getBoundingClientRect();
      if (ev.clientX > r.right - 24) this.scroll.scrollLeft += 14; else if (ev.clientX < r.left + 24) this.scroll.scrollLeft -= 14;
    };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      if (frame) cancelAnimationFrame(frame);
      this.content.removeEventListener('pointermove', move);
      this.content.removeEventListener('pointerup', up);
      this.content.removeEventListener('pointercancel', up);
      this.content.removeEventListener('lostpointercapture', up);
      if (ev.type === 'pointerup') target = this.timeAt(ev.clientX);
      this.cb.seek(target, true);
      this.cb.seekEnd && this.cb.seekEnd();
    };
    this.content.addEventListener('pointermove', move);
    this.content.addEventListener('pointerup', up);
    this.content.addEventListener('pointercancel', up);
    this.content.addEventListener('lostpointercapture', up);
  }

  // ---- edit mode: drag, trim and cut clips ---------------------------------------------
  clipById(id) { if (!this.comp) return null; for (const t of this.comp.tracks) { const c = t.clips.find(x => x.id === id); if (c) return c; } return null; }
  rowOf(clip) { return this.rows.find(r => r.track.id === clip.trackId) || null; }
  frame(t) { const fps = this.comp.fps; return Math.round(t * fps) / fps; }

  /** Which part of a clip the pointer is on: its start edge, its end edge or its body (edges are 6 px, less on tiny clips). */
  zoneOf(clipEl, clientX) {
    const r = clipEl.getBoundingClientRect();
    const edge = Math.min(6, r.width / 3);
    if (clientX - r.left <= edge) return 'start';
    if (r.right - clientX <= edge) return 'end';
    return 'body';
  }

  /** Times an edge may snap to: the playhead, the markers, the start and end, and the edges of the other clips. */
  snapPoints(skip = new Set()) {
    const pts = [0, this.comp.duration, this.t, ...this.comp.markers.map(m => m.t)];
    for (const tr of this.comp.tracks) for (const c of tr.clips) if (!skip.has(c.id)) pts.push(c.start, c.end);
    return pts;
  }
  /** The nearest snap point to any of `times` within SNAP_PX: returns the shift to apply (seconds) and the point. */
  snapShift(times, pts, ev) {
    if (!this.snap || (ev && ev.ctrlKey)) return { by: 0, at: null };
    let best = null;
    for (const t of times) for (const p of pts) { const d = (p - t) * this.pps; if (Math.abs(d) <= SNAP_PX && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, by: p - t, at: p }; }
    return best ? { by: best.by, at: best.at } : { by: 0, at: null };
  }
  showSnap(at) {
    if (at == null) { this.snapLine.hidden = true; return; }
    this.snapLine.hidden = false; this.snapLine.style.left = this.x(at) + 'px';
  }
  showTip(text, clientX, clientY) {
    if (!text) { this.tip.hidden = true; return; }
    const r = this.content.getBoundingClientRect();
    this.tip.hidden = false; this.tip.textContent = text;
    this.tip.style.left = Math.max(0, clientX - r.left + 14) + 'px'; this.tip.style.top = Math.max(0, clientY - r.top - 30) + 'px';
  }
  endEditUi() { this.showSnap(null); this.showTip(null); this.cutLine.hidden = true; }

  /** Where a Cut click would cut: the pointer's frame, or the playhead when it is within a few pixels. */
  cutTimeAt(clientX) {
    let t = this.timeAt(clientX);
    if (Math.abs((t - this.t) * this.pps) <= SNAP_PX && this.snap) return frameAt(this.t, this.comp.fps) / this.comp.fps;      // the picture that is shown
    return this.frame(t);
  }

  onHover(e) {
    if (!this.edit || !this.comp) { this.content.style.cursor = ''; return; }
    const clipEl = e.target.closest('.tl-clip');
    if (this.edit === 'cut') {
      if (!clipEl) { this.cutLine.hidden = true; this.content.style.cursor = ''; return; }
      const clip = this.clipById(clipEl.dataset.id);
      const t = this.cutTimeAt(e.clientX);
      const inside = clip && canSplit(clip, t, this.comp.fps);
      this.content.style.cursor = inside ? 'crosshair' : 'not-allowed';
      this.cutLine.hidden = !inside;
      if (inside) {
        // over one clip, or over every row with Shift (Shift+click cuts every clip there)
        const cr = clipEl.getBoundingClientRect(), base = this.content.getBoundingClientRect();
        Object.assign(this.cutLine.style, e.shiftKey ? { left: this.x(t) + 'px', top: ROW.ruler + 'px', height: (this.content.scrollHeight - ROW.ruler) + 'px' }
          : { left: this.x(t) + 'px', top: (cr.top - base.top) + 'px', height: cr.height + 'px' });
      }
      return;
    }
    this.cutLine.hidden = true;
    const clip = clipEl && this.clipById(clipEl.dataset.id);
    this.content.style.cursor = clipEl ? (this.zoneOf(clipEl, e.clientX) !== 'body' ? 'ew-resize' : clip && this.onVolume(clip, e.clientY) ? 'ns-resize' : 'grab') : '';
  }

  onEditDown(e, clipEl) {
    const id = clipEl.dataset.id, clip = this.clipById(id);
    if (!clip) return;
    e.preventDefault();
    if (this.edit === 'cut') {
      const t = this.cutTimeAt(e.clientX);
      this.cutLine.hidden = true;
      if (canSplit(clip, t, this.comp.fps)) this.cb.editOp(e.shiftKey ? { type: 'split', at: t } : { type: 'split', at: t, ids: [id] });
      return;
    }
    // Move tool. Shift + click adds a clip to the selection or takes it out (Ctrl is for dragging without snapping).
    if (e.shiftKey) {
      const set = new Set(this.selected);
      if (set.has(id)) set.delete(id); else set.add(id);
      const primary = set.has(id) ? id : [...set].pop() || null;
      this.cb.select(primary, set);
      return;
    }
    const zone = this.zoneOf(clipEl, e.clientX), loud = zone === 'body' && this.onVolume(clip, e.clientY);      // before it is picked there is no line to hit
    if (!this.selected.has(id)) this.cb.select(id, new Set([id]));
    else this.cb.select(id, this.selected);
    if (loud) this.dragVolume(e, clip); else if (zone === 'body') this.dragMove(e, clip); else this.dragTrim(e, clip, zone, clipEl);
  }

  /** Drag the volume line: up is louder. With Shift it goes in small steps. The wave follows at once, the sound when it is let go. */
  dragVolume(e, clip) {
    const was = clip.gain, { hh } = this.bandOf(clip, this.rowOf(clip).geo.get(clip.id)), t0 = this.timeAt(e.clientX);
    let y = e.clientY, high = heightOf(clamp(was, QUIET, LOUD)), moved = false, over = false;
    this.content.setPointerCapture(e.pointerId); this.content.style.cursor = 'ns-resize';
    const show = (v, ev) => { clip.gain = v; this.paintSoon(); this.showTip(`${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`, ev.clientX, ev.clientY); };
    const end = () => {
      over = true; clip.gain = was; this.paintSoon(); this.endEditUi(); this.content.style.cursor = '';
      this.content.removeEventListener('pointermove', move); this.content.removeEventListener('pointerup', up); this.content.removeEventListener('pointercancel', up);
      removeEventListener('keydown', onKey, true);
    };
    const onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(); } };
    const move = ev => {
      if (over || ev.pointerId !== e.pointerId) return;
      // A horizontal grab on the line still moves the clip. Commit to one axis.
      if (!moved && Math.abs(ev.clientX - e.clientX) >= 4 && Math.abs(ev.clientX - e.clientX) > Math.abs(ev.clientY - y)) {
        end();
        this.dragMove(e, clip, ev);
        return;
      }
      if (!moved && Math.abs(ev.clientY - y) < 3) return;
      const by = (y - ev.clientY) * (ev.shiftKey ? 0.2 : 1); y = ev.clientY; moved = true;
      high = clamp(high + by / hh, 0, 1); const want = loudAt(high);        // the line stays under the pointer, however fast it moves
      const v = Math.round(want * 2) / 2;
      show(ev.shiftKey ? Math.round(want * 10) / 10 : Math.abs(v) <= 1 ? 0 : v, ev);
    };
    const up = ev => {
      if (over || ev.pointerId !== e.pointerId) return;
      const v = clip.gain; end();
      if (ev.type !== 'pointerup') return;
      if (!moved) { this.cb.seek(t0, true); this.cb.seekEnd && this.cb.seekEnd(); return; }
      if (v !== was) this.cb.editOp({ type: 'clipSound', id: clip.id, gain: v });
    };
    addEventListener('keydown', onKey, true);
    this.content.addEventListener('pointermove', move); this.content.addEventListener('pointerup', up); this.content.addEventListener('pointercancel', up);
  }

  /** Listens to one drag until it ends, also when the browser takes the pointer away. Gives back how to stop listening. */
  hold(move, up, onKey) {
    const pairs = [['pointermove', move], ['pointerup', up], ['pointercancel', up], ['lostpointercapture', up]];
    for (const [k, f] of pairs) this.content.addEventListener(k, f);
    addEventListener('keydown', onKey, true);
    return () => { for (const [k, f] of pairs) this.content.removeEventListener(k, f); removeEventListener('keydown', onKey, true); };
  }
  /** At the left and right end of what is seen, the timeline goes on under the pointer. */
  scrollAlong(ev) {
    const r = this.scroll.getBoundingClientRect();
    if (ev.clientX > r.right - 24) this.scroll.scrollLeft += 14; else if (ev.clientX < r.left + 24) this.scroll.scrollLeft -= 14;
  }

  /** Drag the selected clips along the timeline (and, from one row, onto another row of the same kind). */
  dragMove(e, clip, firstMove) {
    const ids = [...this.selected];
    const clips = ids.map(i => this.clipById(i)).filter(Boolean);
    // Everything that goes along (the other half of the recording, its captions and sounds) moves in the hand too, and is nothing to snap to.
    const along = new Set([...ids, ...(this.cb.together?.(ids) || [])]), els = [...along].map(i => this.clipEl(i)).filter(Boolean), pts = this.snapPoints(along);
    const gs = Math.min(...clips.map(c => c.start)), ge = Math.max(...clips.map(c => c.end));
    const x0 = e.clientX, y0 = e.clientY, s0 = this.scroll.scrollLeft, t0 = this.timeAt(e.clientX);
    const oneRow = new Set(clips.map(c => c.trackId)).size === 1 ? this.rowOf(clip) : null;
    let moved = false, by = 0, target = null, cancelled = false;
    this.content.setPointerCapture(e.pointerId);
    this.content.style.cursor = 'grabbing';
    const onKey = ev => { if (ev.key === 'Escape') { cancelled = true; reset(); } };
    const reset = () => { for (const el of els) el.style.transform = ''; for (const r of this.rows) r.row.classList.remove('drop'); this.endEditUi(); };
    const move = ev => {
      if (cancelled) return;
      if (!moved && Math.abs(ev.clientX - x0) < 4 && Math.abs(ev.clientY - y0) < 6) return;
      moved = true; this.scrollAlong(ev);
      let d = (ev.clientX - x0 + this.scroll.scrollLeft - s0) / this.pps;
      const s = this.snapShift([gs + d, ge + d], pts, ev);
      d = this.frame(d + s.by);
      if (gs + d < 0) d = -this.frame(gs);
      by = d;
      // another row: only from a single row, onto a row of the same kind (pictures / sound)
      target = null;
      let dy = 0;
      if (oneRow) {
        const row = this.rows.find(r => { const b = r.row.getBoundingClientRect(); return ev.clientY >= b.top && ev.clientY < b.bottom; });
        if (row && row !== oneRow && row.track.isAudio === oneRow.track.isAudio) { target = row; dy = row.row.getBoundingClientRect().top - oneRow.row.getBoundingClientRect().top; }
      }
      for (const r of this.rows) r.row.classList.toggle('drop', r === target);
      for (const el of els) el.style.transform = `translate(${by * this.pps}px, ${ids.includes(el.dataset.id) ? dy : 0}px)`;
      this.showSnap(s.at != null && [gs + by, ge + by].some(t => Math.abs(t - s.at) < 1e-4) ? s.at : null);
      const lead = clips.length === 1 ? `${fmtTime(clip.start + by)}` : `${clips.length} clips`;
      this.showTip(`${by >= 0 ? '+' : '−'}${Math.abs(by).toFixed(2)} s, ${lead}${target ? ` → ${target.track.name}` : ''}`, ev.clientX, ev.clientY);
    };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      off(); this.content.style.cursor = '';
      if (cancelled) return;
      if (ev.type !== 'pointerup') { reset(); return; }                     // the hand was taken away by something else: nothing changes
      if (!moved) { reset(); this.cb.seek(t0, true); this.cb.seekEnd && this.cb.seekEnd(); return; }      // a click: as when reviewing
      this.endEditUi();
      for (const r of this.rows) r.row.classList.remove('drop');
      if (Math.abs(by) < 0.5 / this.comp.fps && !target) { reset(); return; }
      this.cb.editOp({ type: 'move', ids, by, ...(target ? { track: target.track.id } : {}) });
    };
    const off = this.hold(move, up, onKey);
    if (firstMove) move(firstMove);
  }

  /** Drag one edge of a clip: a shorter or longer clip, as far as its file allows. */
  dragTrim(e, clip, edge, el) {
    const lim = trimLimits(clip, this.cb.mediaInfo || (() => null), this.comp.fps);
    const pts = this.snapPoints(new Set([clip.id, ...(this.cb.together?.([clip.id]) || [])]));
    const x0 = e.clientX, s0 = this.scroll.scrollLeft;
    let at = edge === 'start' ? clip.start : clip.end, moved = false, cancelled = false;
    this.content.setPointerCapture(e.pointerId);
    const onKey = ev => { if (ev.key === 'Escape') { cancelled = true; reset(); } };
    const reset = () => { el.style.left = this.x(clip.start) + 'px'; el.style.width = Math.max(3, clip.dur * this.pps - 1) + 'px'; this.endEditUi(); };
    const move = ev => {
      if (cancelled) return;
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true; this.scrollAlong(ev);
      // the edge follows the pointer from where it was grabbed (anywhere in the 6 px edge), so it does not jump
      let t = (edge === 'start' ? clip.start : clip.end) + (ev.clientX - x0 + this.scroll.scrollLeft - s0) / this.pps;
      const s = this.snapShift([t], pts, ev);
      t = this.frame(t + s.by);
      if (edge === 'start') t = clamp(t, firstFrame(lim.startMin, this.comp.fps) / this.comp.fps, lim.startMax);
      else t = clamp(t, lim.endMin, Math.max(lim.endMin, lastFrame(lim.endMax, this.comp.fps) / this.comp.fps));
      at = t;
      const a = edge === 'start' ? t : clip.start, b = edge === 'start' ? clip.end : t;
      el.style.left = this.x(a) + 'px'; el.style.width = Math.max(3, (b - a) * this.pps - 1) + 'px';
      this.showSnap(s.at != null && Math.abs(s.at - t) < 1e-6 ? s.at : null);
      const ch = edge === 'start' ? clip.start - t : t - clip.end;
      const stop = (edge === 'start' && t <= lim.startMin + 1e-6 && lim.startMin > 0) || (edge === 'end' && t >= lim.endMax - 1e-6) ? ', end of the file' : '';
      this.showTip(`${edge === 'start' ? 'Start' : 'End'} ${fmtTime(t)}, ${ch >= 0 ? '+' : '−'}${Math.abs(ch).toFixed(2)} s, ${(b - a).toFixed(2)} s long${stop}`, ev.clientX, ev.clientY);
    };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      off();
      if (cancelled) return;
      if (ev.type !== 'pointerup') { reset(); return; }
      this.endEditUi();
      const now = edge === 'start' ? clip.start : clip.end;
      if (!moved || Math.abs(at - now) < 0.5 / this.comp.fps) { reset(); return; }
      this.cb.editOp({ type: 'trim', id: clip.id, edge, at });
    };
    const off = this.hold(move, up, onKey);
  }
}
