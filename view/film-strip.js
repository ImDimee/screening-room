// Small pictures along the video clips of the timeline. They are made one at a time, only for what is on screen, only
// while nothing plays, and only a limited number is kept. The browser jumps to each moment by itself, so a long
// recording is never read as a whole. A video the browser cannot show simply has no pictures here.
const KEEP = 320, HIGH = 96, STEPS = [0.25, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600];
const wait = ms => new Promise(r => setTimeout(r, ms));

export class FilmStrip {
  /** url(src): the video's address, or null. busy(): true while the program has something better to do. ready(): there is a new picture. */
  constructor({ url, busy, ready }) {
    this.url = url; this.busy = busy; this.ready = ready;
    this.kept = new Map(); this.shapes = new Map(); this.bad = new Set(); this.wanted = []; this.at = null; this.works = false; this.gone = false;
  }
  destroy() { this.gone = true; this.letGo(); this.kept.clear(); }
  letGo() { const v = this.at?.video; this.at = null; if (v) { v.removeAttribute('src'); v.load(); } }

  /** Width against height of a video, once one picture of it was made. */
  shape(src) { return this.shapes.get(src) || 0; }
  /** The step between two pictures for a place on the timeline that lasts `seconds`. */
  step(seconds) { return STEPS.findLast(s => s <= seconds) || STEPS[0]; }
  /** The picture, or null when it still has to be made. */
  get(src, t) {
    const key = `${t}|${src}`, pic = this.kept.get(key);
    if (pic) { this.kept.delete(key); this.kept.set(key, pic); }               // used now, so it goes last
    return pic || null;
  }
  /** What is on screen and has no picture yet: [[src, seconds]]. A newer list takes the place of the older one. */
  want(list) { this.wanted = list.filter(([src]) => !this.bad.has(src)).slice(0, 120); if (this.wanted.length && !this.works) this.work(); }

  async work() {
    this.works = true; let idle = 0;
    try {
      while (!this.gone) {
        if (this.busy() || document.hidden) { if (this.at && this.busy() === 'plays') this.letGo(); if (!this.wanted.length) break; await wait(300); continue; }
        const next = this.wanted.shift();
        if (!next) { if (++idle > 20) break; await wait(150); continue; }       // a while later the video is let go
        idle = 0;
        const [src, t] = next;
        if (this.kept.has(`${t}|${src}`) || this.bad.has(src)) continue;
        try { await this.make(src, t); } catch { if (!this.gone && !this.busy()) { this.fails = (this.fails || 0) + 1; if (this.fails > 2) { this.bad.add(src); this.fails = 0; } this.letGo(); } }
        await wait(15);
      }
    } finally { this.letGo(); this.works = false; }
  }
  event(v, name, ms) {
    return new Promise((yes, no) => {
      const end = ok => { clearTimeout(timer); v.removeEventListener(name, good); v.removeEventListener('error', bad); ok ? yes() : no(new Error(name)); };
      const good = () => end(true), bad = () => end(false), timer = setTimeout(bad, ms);
      v.addEventListener(name, good); v.addEventListener('error', bad);
    });
  }
  async make(src, t) {
    if (this.at?.src !== src) {
      this.letGo();
      const url = this.url(src); if (!url) { this.bad.add(src); return; }
      const video = document.createElement('video'); video.muted = true; video.preload = 'metadata'; video.playsInline = true;
      this.at = { src, video }; const there = this.event(video, 'loadedmetadata', 8000); video.src = url; await there;
    }
    const v = this.at.video, goal = Math.max(0.02, Math.min(t, (v.duration || 0) - 0.05));       // a jump to where it already stands is never answered
    if (Math.abs(v.currentTime - goal) > 0.001 || v.readyState < 2) { const there = this.event(v, 'seeked', 6000); v.currentTime = goal; await there; }
    if (this.gone || !v.videoWidth) throw new Error('no picture');
    const ratio = v.videoWidth / v.videoHeight, pic = document.createElement('canvas');
    pic.height = HIGH; pic.width = Math.max(8, Math.round(HIGH * ratio)); pic.getContext('2d').drawImage(v, 0, 0, pic.width, pic.height);
    this.shapes.set(src, ratio); this.kept.set(`${t}|${src}`, pic); this.fails = 0;
    while (this.kept.size > KEEP) this.kept.delete(this.kept.keys().next().value);
    this.ready();
  }
}
