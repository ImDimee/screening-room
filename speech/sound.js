// Sound for the speech part: one short piece of a file at a time, mono, 16,000 values a second. A long recording is never in memory as a whole.
import { soundOf } from '../local/video-file.js';
import { RATE, quietCut } from './engine.js';

const FROM = 48000, STEP = FROM / RATE, HALF = 48;
let filter = null;
function lowPass() {                                                // keeps what is under 7.6 kHz, so nothing higher folds back into the voice
  if (filter) return filter;
  filter = new Float32Array(2 * HALF + 1); let sum = 0;
  for (let i = -HALF; i <= HALF; i++) { const x = 2 * 7600 / FROM * i, w = 0.42 + 0.5 * Math.cos(Math.PI * i / HALF) + 0.08 * Math.cos(2 * Math.PI * i / HALF); filter[i + HALF] = (i ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * w; sum += filter[i + HALF]; }
  for (let i = 0; i < filter.length; i++) filter[i] /= sum;
  return filter;
}

/** Channels at 48,000 values a second -> one channel at 16,000. */
export function toMono16k(channels) {
  const n = channels[0].length, one = channels.length === 1 ? channels[0] : new Float32Array(n), f = lowPass(), out = new Float32Array(Math.floor(n / STEP));
  if (channels.length > 1) for (const c of channels) for (let i = 0; i < n; i++) one[i] += c[i] / channels.length;
  for (let o = 0; o < out.length; o++) { const at = o * STEP; let s = 0; for (let i = Math.max(-HALF, -at), z = Math.min(HALF, n - 1 - at); i <= z; i++) s += one[at + i] * f[i + HALF]; out[o] = s; }
  return out;
}

/** The next piece from second `from` on, at most 29 seconds, cut where it is quiet unless it reaches `to`. */
export async function nextPiece(file, from, to) {
  const long = Math.min(29, to - from), b = await soundOf(file, from, long), pcm = toMono16k(Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)));
  return to - from > 29 ? pcm.subarray(0, quietCut(pcm, 0)) : pcm;
}
