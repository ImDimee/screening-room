// Loading what a timeline needs besides video and sound: pictures and fonts.
// Nothing here can run anything: a project is data only. The renderer also asks for `module` and `shader`; they are
// always empty in this program (web/core/safe-project.js refuses files that hold them).
import { fontsChanged, fontString } from './text.js';

const loadedFonts = new Set();
const urlCache = new Map();        // url -> Promise<image>; shared by every open project

function loadImage(url) {
  if (!urlCache.has(url)) {
    urlCache.set(url, new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => (img.decode ? img.decode().then(() => resolve(img), () => resolve(img)) : resolve(img));
      img.onerror = () => { urlCache.delete(url); reject(new Error('could not load the image')); };
      img.src = url;
    }));
  }
  return urlCache.get(url);
}

export class Resources {
  constructor(media) {
    this.media = media || {};
    this.images = new Map();     // src -> image
    this.problems = [];
  }

  url(src) { const m = this.media[src]; return m && m.exists && m.url ? m.url : null; }
  info(src) { const m = this.media[src]; return m ? { exists: !!m.exists, ...(m.probe || {}) } : null; }
  image(src) { return this.images.get(src) || null; }
  module() { return null; }
  shader() { return null; }

  async prepare(comp) {
    const jobs = [];
    const bad = (clip, msg) => this.problems.push({ level: 'error', where: clip ? `clip "${clip.id}"` : 'file', msg, clipId: clip ? clip.id : undefined });

    for (const f of comp.fonts) {
      if (!f.src) continue;
      const url = this.url(f.src);
      if (!url) { bad(null, `font file not found: ${f.src}`); continue; }
      const key = `${f.family}|${f.weight}|${f.style}|${url}`;
      if (loadedFonts.has(key)) continue;
      jobs.push((async () => {
        try {
          const face = new FontFace(f.family, `url("${url}")`, { weight: f.weight, style: f.style });
          await face.load();
          document.fonts.add(face);
          loadedFonts.add(key);
        } catch { bad(null, `font "${f.family}" could not be loaded`); }
      })());
    }

    for (const track of comp.tracks) {
      for (const clip of track.clips) {
        if (clip.type !== 'image' || !clip.src || this.images.has(clip.src)) continue;
        const url = this.url(clip.src);
        if (!url) continue;                                     // missing files are already reported by the timeline check
        this.images.set(clip.src, null);
        jobs.push(loadImage(url).then(img => this.images.set(clip.src, img), () => { this.images.delete(clip.src); bad(clip, `could not open image ${clip.src}`); }));
      }
    }
    await Promise.all(jobs);
    // Fonts named without a file (installed fonts) need no loading, but layout must be redone once fonts arrive.
    try {
      const families = new Set();
      for (const track of comp.tracks) for (const clip of track.clips) if (clip.type === 'text') families.add(fontString(clip.style));
      await Promise.all([...families].map(f => document.fonts.load(f).catch(() => {})));
    } catch {}
    fontsChanged();
  }
}
