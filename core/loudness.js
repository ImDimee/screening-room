// How loud a whole video is, measured the way broadcasters and YouTube do it (ITU BS.1770, EBU R128), at 48 kHz, and how
// much louder or quieter it has to be for an even -14. Pure arithmetic: no page and no sound card needed.
// Leave headroom for peaks between samples and for the browser's AAC encoder.
export const SAMPLE_TOP = 0.82;
export const RATE = 48000, TARGET = -14, CEILING = 20 * Math.log10(SAMPLE_TOP);
export const MOST_LIFT = 8, MOST_HELD = 2;
const BLOCK = RATE / 10;                       // 100 ms
const K1 = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] };
const K2 = { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] };
const loud = z => (z > 0 ? -0.691 + 10 * Math.log10(z) : -Infinity);

/** One side of the sound through the two filters that stand for the ear; gives the sum of the squares. */
class Ear {
  constructor() { this.s = new Float64Array(4); }
  run(x, i0, i1, by, side) {
    const [b0, b1, b2] = K1.b, [a1, a2] = K1.a, [c0, c1, c2] = K2.b, [d1, d2] = K2.a;
    let [s1, s2, t1, t2] = this.s, sum = 0;
    for (let i = i0; i < i1; i++) {
      const v = x[i * by + side], y = b0 * v + s1; s1 = b1 * v - a1 * y + s2; s2 = b2 * v - a2 * y;
      const z = c0 * y + t1; t1 = c1 * y - d1 * z + t2; t2 = c2 * y - d2 * z;
      sum += z * z;
    }
    // In silence these fade towards numbers so small that a processor needs 15 times as long for them.
    const tiny = v => (v > -1e-25 && v < 1e-25 ? 0 : v);
    this.s[0] = tiny(s1); this.s[1] = tiny(s2); this.s[2] = tiny(t1); this.s[3] = tiny(t2);
    return sum;
  }
}

/** Takes the mix in stretches of any length, left and right in turns. */
export class Loudness {
  constructor() { this.blocks = []; this.ears = [new Ear(), new Ear()]; this.fill = 0; this.sum = 0; this.most = 0; }
  push(x) {
    const n = x.length >> 1; let i = 0;
    while (i < n) {
      const to = i + Math.min(BLOCK - this.fill, n - i);
      this.sum += this.ears[0].run(x, i, to, 2, 0) + this.ears[1].run(x, i, to, 2, 1);
      for (let j = i * 2; j < to * 2; j++) { const a = x[j] < 0 ? -x[j] : x[j]; if (a > this.most) this.most = a; }
      this.fill += to - i; i = to;
      if (this.fill === BLOCK) this.close();
    }
  }
  close() { if (this.fill) this.blocks.push(this.sum / BLOCK); this.fill = 0; this.sum = 0; }
  /** The loudness of everything so far, without the silent parts, or null when it is all silence; and the highest peak in dB. */
  result() {
    this.close();
    const ms = this.blocks, parts = []; let sum = 0;
    for (let i = 0; i < ms.length; i++) { sum += ms[i]; if (i >= 4) sum -= ms[i - 4]; if (i >= 3) parts.push(Math.max(0, sum) / 4); }
    if (!parts.length && ms.length) parts.push(ms.reduce((a, b) => a + b, 0) / ms.length);      // shorter than 0.4 seconds
    const mean = l => l.reduce((a, b) => a + b, 0) / l.length, heard = parts.filter(z => loud(z) > -70);
    const peak = this.most > 0 ? 20 * Math.log10(this.most) : -Infinity;
    if (!heard.length) return { lufs: null, peak };
    const floor = loud(mean(heard)) - 10, kept = heard.filter(z => loud(z) > floor);
    return { lufs: kept.length ? loud(mean(kept)) : null, peak };
  }
}

/**
 * The dB to add for an even loudness. Never more than 8 louder, or the hiss of a room comes up with the voice, and the peaks
 * are held back by 2 dB at most: a quiet recording or one with hard peaks stays a little quieter instead of being squashed.
 */
export function evenGain({ lufs, peak }, target = TARGET, ceiling = CEILING) {
  if (lufs == null) return 0;
  const gain = Math.min(MOST_LIFT, target - lufs), over = peak + gain - ceiling;
  return Math.round((over > MOST_HELD ? gain - (over - MOST_HELD) : gain) * 100) / 100;
}
