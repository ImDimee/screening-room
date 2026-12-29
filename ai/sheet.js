// Small pictures from the video on one sheet, each with its time, for an AI that takes pictures but no video.
// The browser jumps from moment to moment by itself. The sheet stays in this page until the person copies or saves it.
import { h } from '../view/ui.js';

const WIDE = 1536, LABEL = 22, EACH = 48;

function event(v, name, ms, signal) {
  return new Promise((yes, no) => {
    const end = ok => { clearTimeout(timer); v.removeEventListener(name, good); v.removeEventListener('error', bad); signal?.removeEventListener('abort', bad); ok ? yes() : no(new Error('no picture')); };
    const good = () => end(true), bad = () => end(false), timer = setTimeout(bad, ms);
    v.addEventListener(name, good); v.addEventListener('error', bad); signal?.addEventListener('abort', bad);
  });
}

/** times: seconds on the timeline. -> [{ blob, times }], one for every 48 pictures. A moment without a video has no picture. */
export async function makeSheets(editor, times, { signal, onProgress = () => {} } = {}) {
  const clips = editor.mainClips(), video = h('video', { muted: true, playsinline: true, preload: 'auto' }), sheets = [];
  video.muted = true;
  let src = null, url = null, canvas = null, g = null, cell = null, used = [], bad = 0;
  const away = () => { video.removeAttribute('src'); video.load(); if (url) URL.revokeObjectURL(url); url = null; };
  const close = async () => {
    if (!used.length) return;
    const rows = Math.ceil(used.length / cell.cols), cut = h('canvas', { width: WIDE, height: rows * (cell.h + LABEL) });
    cut.getContext('2d').drawImage(canvas, 0, 0);
    const blob = await new Promise(r => cut.toBlob(r, 'image/png'));
    if (!blob) throw new Error('The pictures could not be made.');
    sheets.push({ blob, times: used }); used = [];
  };
  try {
    for (const [i, t] of times.entries()) {
      if (signal?.aborted) throw new Error('Stopped.');
      onProgress(i / times.length);
      const c = clips.find(x => t >= x.start && t < x.start + x.dur); if (!c) continue;
      try {
        if (src !== c.src) { away(); src = c.src; const file = editor.file(src); if (!file) throw new Error('no file'); url = URL.createObjectURL(file); const there = event(video, 'loadeddata', 10000, signal); video.src = url; await there; }
        const goal = Math.max(0.02, Math.min((c.in || 0) + (t - c.start) * (c.speed > 0 ? c.speed : 1), (video.duration || 0) - 0.05));
        if (Math.abs(video.currentTime - goal) > 0.001) { const there = event(video, 'seeked', 8000, signal); video.currentTime = goal; await there; }
        if (!video.videoWidth) throw new Error('no picture');
      } catch (e) { if (signal?.aborted) throw new Error('Stopped.'); if (++bad > 3) throw new Error('This browser cannot take pictures from this video.'); src = null; continue; }
      if (!cell) {
        // Pictures of an upright video stand closer together, so all of them stay easy to see.
        const ratio = video.videoWidth / video.videoHeight, cols = ratio >= 1.2 ? 6 : ratio >= 0.8 ? 7 : 10, w = Math.floor(WIDE / cols);
        cell = { cols, w, h: Math.round(Math.min(w / ratio, 320)) };
        canvas = h('canvas', { width: WIDE, height: Math.ceil(EACH / cols) * (cell.h + LABEL) }); g = canvas.getContext('2d');
      }
      const n = used.length, x = (n % cell.cols) * cell.w, y = Math.floor(n / cell.cols) * (cell.h + LABEL);
      if (!n) { g.fillStyle = '#101216'; g.fillRect(0, 0, canvas.width, canvas.height); }
      const s = Math.min((cell.w - 4) / video.videoWidth, (cell.h - 2) / video.videoHeight), w = video.videoWidth * s, hh = video.videoHeight * s;
      g.drawImage(video, x + (cell.w - w) / 2, y + (cell.h - hh) / 2, w, hh);
      g.fillStyle = '#ffffff'; g.font = '600 15px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`${Math.round(t * 10) / 10} s`, x + cell.w / 2, y + cell.h + LABEL / 2);
      used.push(t);
      if (used.length === EACH) await close();
    }
    await close(); onProgress(1);
    if (!sheets.length) throw new Error('There is no video here to take pictures from.');
    return sheets;
  } finally { away(); }
}
