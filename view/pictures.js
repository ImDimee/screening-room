// The small picture of each project on the first page. The editing page keeps what was last on its screen, in this browser only.
const KEEP = 40, NAME = 'picture:';

/** Keeps the picture that is on the canvas now; nothing when it is still empty. */
export function keepPicture(id, canvas) {
  try {
    if (!canvas.width || !canvas.height) return;
    const k = Math.min(1, 480 / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas');
    c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data; let light = 0;
    for (let i = 0; i < d.length; i += 400) light += d[i] + d[i + 1] + d[i + 2];
    if (light / (d.length / 400) < 12) return;
    const all = Object.keys(localStorage).filter(x => x.startsWith(NAME) && x !== NAME + id).map(x => [x, JSON.parse(localStorage.getItem(x)).at]).sort((a, b) => b[1] - a[1]);
    for (const [x] of all.slice(KEEP - 1)) localStorage.removeItem(x);
    localStorage.setItem(NAME + id, JSON.stringify({ at: Date.now(), src: c.toDataURL('image/jpeg', 0.85) }));
  } catch {}                                       // no room or not allowed: the page then shows a frame of the video
}
export function keptPicture(id) { try { return JSON.parse(localStorage.getItem(NAME + id))?.src || null; } catch { return null; } }
