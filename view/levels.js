// The two level bars beside the timeline: how loud the left and the right side are at this moment, from -48 to 0 dB.
// They run only while something plays. The top part turns red when the sound comes above -1 dB, where a render holds it back.
import { h } from './ui.js';

const LOW = -48, HOT = -1, WARM = -9, FALL = 26, HOLD = 1200;       // FALL: dB a second

export function levels(player) {
  const canvas = h('canvas'), el = h('div', { class: 'tl-levels', title: 'How loud the video is right now. Red: too loud', role: 'img', 'aria-label': 'Sound level' }, canvas);
  let ears = null, heard = null, raf = 0, last = 0, bar = [LOW, LOW], top = [LOW, LOW], topAt = [0, 0], colors = null;
  player.listen = ctx => {
    if (ears) return ears.into;
    const into = ctx.createChannelSplitter(2), sides = [0, 1].map(i => { const a = ctx.createAnalyser(); a.fftSize = 2048; a.smoothingTimeConstant = 0; into.connect(a, i); return a; });
    heard = new Float32Array(2048); ears = { into, sides };
    return into;
  };
  const place = v => Math.max(0, Math.min(1, (v - LOW) / -LOW));
  function draw() {
    const dpr = window.devicePixelRatio || 1, w = el.clientWidth, high = el.clientHeight;
    if (!w || !high) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(high * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(high * dpr); }
    const g = canvas.getContext('2d'), pad = 6, room = high - pad * 2, wide = Math.max(3, Math.floor((w - 9) / 2)), y = v => pad + room * (1 - place(v));
    if (!colors) { const s = getComputedStyle(document.documentElement), c = (n, or) => s.getPropertyValue(n).trim() || or; colors = { empty: c('--line', '#8884'), good: c('--ok', '#3fa66b'), warm: c('--warn', '#d9a441'), hot: c('--bad', '#d9534f') }; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, high);
    for (let i = 0; i < 2; i++) {
      const x = 3 + i * (wide + 3);
      g.fillStyle = colors.empty; g.fillRect(x, pad, wide, room);
      for (const [from, to, color] of [[LOW, WARM, colors.good], [WARM, HOT, colors.warm], [HOT, 0, colors.hot]]) {
        if (bar[i] <= from) break;
        const a = y(Math.min(bar[i], to)), b = y(from); g.fillStyle = color; g.fillRect(x, a, wide, b - a);
      }
      if (top[i] > LOW) { g.fillStyle = top[i] > HOT ? colors.hot : top[i] > WARM ? colors.warm : colors.good; g.fillRect(x, y(top[i]) - 1, wide, 2); }
    }
  }
  function tick(now) {
    raf = 0;
    const gone = last ? Math.min(0.2, (now - last) / 1000) : 0; last = now;
    for (let i = 0; i < 2; i++) {
      let most = 0;
      if (ears && player.playing) { ears.sides[i].getFloatTimeDomainData(heard); for (const v of heard) { const a = v < 0 ? -v : v; if (a > most) most = a; } }
      const db = most > 0 ? Math.max(LOW, 20 * Math.log10(most)) : LOW;
      bar[i] = Math.max(db, bar[i] - FALL * gone, LOW);
      if (db >= top[i]) { top[i] = db; topAt[i] = now; } else if (now - topAt[i] > HOLD) top[i] = Math.max(LOW, top[i] - FALL * gone);
    }
    draw();
    if (player.playing || bar.some(v => v > LOW) || top.some(v => v > LOW)) raf = requestAnimationFrame(tick); else last = 0;
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const eye = new ResizeObserver(() => draw());
  eye.observe(el); player.on('state', () => { colors = null; if (player.playing) wake(); });
  return { el, draw, destroy() { cancelAnimationFrame(raf); raf = 0; eye.disconnect(); player.listen = null; if (ears) for (const n of [ears.into, ...ears.sides]) n.disconnect(); ears = null; } };
}
