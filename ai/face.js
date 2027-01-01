// "Where is your camera?": a still of the video, and a box the person puts over the face camera in it.
import { h, put } from '../view/ui.js';

const CORNERS = [['Top left', 0, 0], ['Top right', 1, 0], ['Bottom left', 0, 1], ['Bottom right', 1, 1]];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** -> { el, value(): { x, y, w, h } as parts of 1, or null while nothing is picked, chosen(), destroy() } */
export function cameraBox(editor, changed = () => {}) {
  let box = null, from = null, url = null, video = null;
  const mark = h('div', { class: 'ai-face-mark', hidden: true }), canvas = h('canvas', { class: 'ai-face-still', width: 480, height: 270 });
  const field = h('div', { class: 'ai-face', title: 'Drag over your camera' }, canvas, mark);
  const buttons = CORNERS.map(([name, x, y]) => h('button', { class: 'ai-pick', type: 'button', onclick: () => set({ x: x * 0.74, y: y * 0.74, w: 0.26, h: 0.26 }) }, name));
  const draw = () => {
    mark.hidden = !box;
    if (box) Object.assign(mark.style, { left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` });
    changed();
  };
  const set = b => { box = b; draw(); };
  const place = e => { const r = field.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  field.addEventListener('pointerdown', e => { from = place(e); field.setPointerCapture(e.pointerId); e.preventDefault(); });
  field.addEventListener('pointermove', e => {
    if (!from) return; const [x, y] = place(e), w = Math.abs(x - from[0]), hh = Math.abs(y - from[1]);
    if (w > 0.03 && hh > 0.03) set({ x: Math.min(x, from[0]), y: Math.min(y, from[1]), w, h: hh });
  });
  for (const n of ['pointerup', 'pointercancel']) field.addEventListener(n, () => { from = null; });

  const now = editor.time(), clips = editor.mainClips(), clip = clips.find(c => now >= c.start && now < c.start + c.dur) || clips[0], file = clip && editor.file(clip.src);
  if (file) {
    url = URL.createObjectURL(file); video = document.createElement('video'); video.muted = true; video.preload = 'auto';
    video.addEventListener('loadedmetadata', () => { canvas.height = Math.round(480 * (video.videoHeight / video.videoWidth || 9 / 16)); video.currentTime = (clip.in || 0) + Math.max(0, Math.min(clip.dur - 0.05, now - clip.start)) * (clip.speed || 1) + 0.01; });
    video.addEventListener('seeked', () => { canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height); free(); }, { once: true });
    video.src = url;
  }
  const free = () => { if (url) { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); url = null; } };
  const el = put(h('div', { class: 'ai-camera' }), h('div', { class: 'ai-label' }, 'Where is your camera? Pick a corner or drag a box over it.'), field, h('div', { class: 'ai-picks' }, buttons), h('p', { class: 'quiet' }, 'This format puts your face on top, so your camera has to be in the video.'));
  return { el, value: () => box && { ...box }, chosen: () => !!box, destroy: free };
}
