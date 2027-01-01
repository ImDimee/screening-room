// Easing, keyframes and deterministic randomness.
// Shared by the browser engine and the Node CLI (no DOM access in this file).

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const mapRange = (v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a || 1e-9));

// Each family is one plain curve for "in". "Out" is the same curve turned by half a turn, "inOut" is a half-size "in"
// followed by a half-size "out".
const out = f => x => 1 - f(1 - x);
const both = f => x => (x < 0.5 ? f(2 * x) / 2 : 1 - f(2 - 2 * x) / 2);
const power = n => x => x ** n;
const expo = x => (x <= 0 ? 0 : 2 ** (10 * (x - 1)));                     // doubles with every tenth of the way
const sine = x => 1 - Math.cos(x * Math.PI / 2);
const circ = x => 1 - Math.sqrt(1 - x * x);                               // a quarter of a circle
const back = pull => x => x * x * (x + pull * (x - 1));                   // the pull takes it below 0 first
const PULL = 1.70158;                                                     // about a tenth too far
/** A spring let go: it swings around its goal, ever smaller. */
const spring = x => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - 2 ** (-10 * x) * Math.cos(x * Math.PI * 20 / 3));
/** A ball that falls and jumps three times, each jump half as long as the one before. In elevenths of the whole time the
 *  fall takes 4 and the jumps 4, 2 and 1; under one gravity the height goes with the square of the time. */
function bounce(x) {
  let middle = 0, half = 4;
  const at = x * 11;
  for (let end = 4, long = 4; at > end && long >= 1; long /= 2) { half = long / 2; middle = end + half; end += long; }
  return 1 - (half * half - (at - middle) ** 2) / 16;
}

export const EASE = {
  linear: x => x,
  hold: x => (x >= 1 ? 1 : 0),
  step: x => (x >= 1 ? 1 : 0),
  outElastic: spring, inElastic: out(spring),
  outBounce: bounce, inBounce: out(bounce),
};
for (const [name, f, middle = f] of [['Quad', power(2)], ['Cubic', power(3)], ['Quart', power(4)], ['Quint', power(5)],
  ['Expo', expo], ['Sine', sine], ['Circ', circ], ['Back', back(PULL), back(PULL * 1.525)]])
  Object.assign(EASE, { [`in${name}`]: f, [`out${name}`]: out(f), [`inOut${name}`]: both(middle) });

// Friendly aliases the way people (and models) tend to write them.
const ALIAS = {
  easein: 'inCubic', easeout: 'outCubic', easeinout: 'inOutCubic', ease: 'inOutCubic',
  in: 'inCubic', out: 'outCubic', inout: 'inOutCubic', smooth: 'inOutSine',
  bounce: 'outBounce', elastic: 'outElastic', back: 'outBack', overshoot: 'outBack', snap: 'outExpo',
};
const LOWER = {};
for (const k of Object.keys(EASE)) LOWER[k.toLowerCase()] = k;

export function easeName(name) {
  if (typeof name !== 'string' || !name) return 'linear';
  if (EASE[name]) return name;
  let k = name.replace(/[-_\s]/g, '').toLowerCase();
  if (k.startsWith('ease') && k.length > 4 && LOWER[k.slice(4)]) k = k.slice(4);
  if (LOWER[k]) return LOWER[k];
  if (ALIAS[k]) return ALIAS[k];
  return null;
}

export function ease(name, x) {
  const fn = EASE[name] || EASE[easeName(name) || 'linear'];
  return fn(clamp(x));
}

// keys: [{ t, v, e }] sorted by t. The ease of a segment is taken from the key it arrives at.
export function evalKeys(keys, t) {
  const n = keys.length;
  if (n === 0) return 0;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = keys[lo], b = keys[hi];
  const span = b.t - a.t;
  if (span <= 0) return b.v;
  const x = (t - a.t) / span;
  return a.v + (b.v - a.v) * (EASE[b.e] || EASE.linear)(x);
}

// Animatable value: a number, or { k: [{t,v,e}] } (already normalized).
export function av(val, t, fallback = 0) {
  if (val == null) return fallback;
  if (typeof val === 'number') return val;
  if (val.k) return evalKeys(val.k, t);
  return fallback;
}

// Deterministic PRNG (same sequence in preview and in the render).
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash1(n) {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Smooth 1D value noise in [-1, 1].
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const a = hash1(i + seed * 7919) * 2 - 1, b = hash1(i + 1 + seed * 7919) * 2 - 1;
  const u = f * f * (3 - 2 * f);
  return a + (b - a) * u;
}
