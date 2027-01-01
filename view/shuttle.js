// J, K and L as in other video editors: J plays backwards, K stops, L plays forwards. Every further press of J or L is
// twice as fast, up to 8 times. The speed the person chose for the preview comes back as soon as it stops.
const MOST = 8, EVERY = 40;

export function shuttle(player, told = () => {}) {
  let back = 0, timer = 0, from = 0, since = 0, last = 0, own = 0;      // own: the chosen speed while L plays faster, else 0
  const say = () => told(back ? -back : own ? player.rate : 0);
  const calm = () => { if (!own) return; const r = own; own = 0; player.setRate(r); };
  function endBack() { if (!back) return; clearInterval(timer); timer = back = 0; }
  function run() {
    // A click on the timeline, Play, or another page in front: that wins.
    if (document.hidden || player.playing || Math.abs(player.time - last) > 0.002) { endBack(); say(); return; }
    player.seek(Math.max(0, from - ((performance.now() - since) / 1000) * back)); last = player.time;
    if (last <= 0) { endBack(); say(); }
  }
  const me = {
    get speed() { return back ? -back : player.playing ? player.rate : 0; },
    backward() {
      if (player.playing) player.pause();
      calm();
      if (!player.comp || (player.time <= 0 && !back)) return;
      back = back ? Math.min(MOST, back * 2) : 1;
      from = last = player.time; since = performance.now();
      if (!timer) timer = setInterval(run, EVERY);
      say();
    },
    forward() {
      if (back) { endBack(); player.play(); say(); return; }
      if (!player.playing) { player.play(); return; }
      if (player.rate >= MOST) return;
      const was = own || player.rate, next = Math.min(MOST, player.rate < 1 ? 1 : player.rate * 2);
      own = was; player.setRate(next); say();
    },
    stop() { endBack(); if (player.playing) player.pause(); calm(); say(); },
    toggle() { if (back) { endBack(); say(); } else player.toggle(); },
    /** Somebody chose a speed by hand: that one stays. */
    chosen() { own = 0; say(); },
    destroy() { endBack(); own = 0; },
  };
  // A field, a text or a caption somebody took hold of asks the player to stop: playing backwards stops with it.
  player.on('hold', () => { if (back) { endBack(); say(); } });
  // It stopped some other way (Space, the end of the video, an edit): back to the chosen speed.
  player.on('state', () => { if (own && !player.playing) { calm(); say(); } });
  return me;
}
