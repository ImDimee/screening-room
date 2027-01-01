// Words with their times from sound, on this PC. No page, no internet: the caller hands over the runtime, the two model files and the word list.
// Sound is mono, 16,000 values a second. Follows the published way of Whisper: sound picture, one word piece at a time, times from where it listened.
export const RATE = 16000;
const FRAMES = 3000, HOP = 160, WIN = 400, BINS = WIN / 2 + 1, MELS = 80;
let tables;

function prepare() {
  if (tables) return tables;
  const cos = new Float32Array(WIN), sin = new Float32Array(WIN), hann = new Float32Array(WIN);
  for (let i = 0; i < WIN; i++) { const a = 2 * Math.PI * i / WIN; cos[i] = Math.cos(a); sin[i] = Math.sin(a); hann[i] = 0.5 - 0.5 * Math.cos(a); }
  const toMel = f => (f < 1000 ? f * 3 / 200 : 15 + Math.log(f / 1000) * 27 / Math.log(6.4)), toHz = m => (m < 15 ? m * 200 / 3 : 1000 * Math.exp((m - 15) * Math.log(6.4) / 27));
  const top = toMel(RATE / 2), at = Array.from({ length: MELS + 2 }, (_, i) => toHz(top * i / (MELS + 1))), bank = [];
  for (let m = 0; m < MELS; m++) {
    const [a, b, c] = [at[m], at[m + 1], at[m + 2]], row = [];
    for (let k = 0; k < BINS; k++) { const f = k * RATE / WIN, w = Math.max(0, Math.min((f - a) / (b - a), (c - f) / (c - b))) * 2 / (c - a); if (w > 0) row.push([k, w]); }
    bank.push(row);
  }
  return (tables = { cos, sin, hann, bank });
}

/** The sound picture of at most 30 seconds: 80 rows, 3000 columns. */
export function picture(sound) {
  const { cos, sin, hann, bank } = prepare(), all = FRAMES * HOP, out = new Float32Array(MELS * FRAMES), power = new Float32Array(BINS), cut = new Float32Array(WIN);
  const at = i => { if (i < 0) i = -i; if (i >= all) i = 2 * all - 2 - i; return i < sound.length ? sound[i] : 0; };
  let most = -Infinity;
  for (let t = 0; t < FRAMES; t++) {
    let any = false;
    for (let i = 0; i < WIN; i++) { const v = at(t * HOP - WIN / 2 + i); if (v) any = true; cut[i] = v * hann[i]; }
    if (any) for (let k = 0; k < BINS; k++) { let re = 0, im = 0; for (let i = 0, j = 0; i < WIN; i++) { re += cut[i] * cos[j]; im -= cut[i] * sin[j]; j += k; if (j >= WIN) j -= WIN; } power[k] = re * re + im * im; }
    else power.fill(0);
    for (let m = 0; m < MELS; m++) { let s = 0; for (const [k, w] of bank[m]) s += power[k] * w; const v = Math.log10(Math.max(s, 1e-10)); out[m * FRAMES + t] = v; if (v > most) most = v; }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], most - 8) + 4) / 4;
  return out;
}

/** The word list keeps bytes as letters. This turns them back. */
function bytesOf() {
  const back = new Map(), plain = [[33, 126], [161, 172], [174, 255]]; let extra = 256;
  for (let b = 0; b < 256; b++) back.set(String.fromCharCode(plain.some(([a, z]) => b >= a && b <= z) ? b : extra++), b);
  return back;
}

/** Word pieces to words. A piece that starts with a space starts a word; marks such as a comma stay with the word before them. */
export function joinPieces(pieces, words) {
  const back = bytesOf(), text = new TextDecoder(), list = [];
  pieces.forEach((id, i) => {
    const bytes = [...words[id]].map(c => back.get(c)), starts = bytes[0] === 32, mark = /^[\s]*[.,!?;:…"')\]}%-]+$/.test(text.decode(new Uint8Array(bytes)));
    if (!list.length || (starts && !mark)) list.push({ bytes, from: i, to: i + 1 }); else { const l = list.at(-1); l.bytes.push(...bytes); l.to = i + 1; }
  });
  return list.map(w => ({ text: text.decode(new Uint8Array(w.bytes)).trim(), from: w.from, to: w.to })).filter(w => w.text);
}

/** Where it listened for each piece. rows: one array of [heads][frames] scores for each piece, in order. -> the time of each row's start, in seconds. */
export function placeInTime(rows, frames) {
  const heads = rows[0].length, n = rows.length, sum = Array.from({ length: n }, () => new Float32Array(frames));
  for (let h = 0; h < heads; h++) {
    const soft = rows.map(r => {
      const src = r[h], w = new Float32Array(frames), near = []; let top = -Infinity, total = 0;
      for (let t = 0; t < frames; t++) { near.length = 0; for (let d = -3; d <= 3; d++) { let i = t + d; if (i < 0) i = -i; if (i >= frames) i = 2 * frames - 2 - i; near.push(src[Math.max(0, Math.min(frames - 1, i))]); } near.sort((a, b) => a - b); w[t] = near[3]; if (w[t] > top) top = w[t]; }
      for (let t = 0; t < frames; t++) total += (w[t] = Math.exp(w[t] - top));
      for (let t = 0; t < frames; t++) w[t] /= total;
      return w;
    });
    for (let t = 0; t < frames; t++) {
      let mean = 0, off = 0; for (const w of soft) mean += w[t]; mean /= n; for (const w of soft) off += (w[t] - mean) ** 2; off = Math.sqrt(off / n) || 1;
      for (let i = 0; i < n; i++) sum[i][t] += (soft[i][t] - mean) / off / heads;
    }
  }
  // The cheapest way through: always forward in time and in the words.
  const wide = frames + 1, cost = new Float32Array((n + 1) * wide).fill(Infinity), step = new Uint8Array((n + 1) * wide); cost[0] = 0;
  for (let i = 1; i <= n; i++) for (let t = 1; t <= frames; t++) {
    const a = cost[(i - 1) * wide + t - 1], b = cost[(i - 1) * wide + t], c = cost[i * wide + t - 1], how = a < b && a < c ? 0 : b < a && b < c ? 1 : 2;
    cost[i * wide + t] = (how === 0 ? a : how === 1 ? b : c) - sum[i - 1][t - 1]; step[i * wide + t] = how;
  }
  const start = new Array(n).fill(0);
  for (let i = n, t = frames; i > 0 && t > 0;) { start[i - 1] = (t - 1) / 50; const how = step[i * wide + t]; if (how !== 2) i--; if (how !== 1) t--; }
  return start;
}

/** The quietest place 15 to 28 seconds after `from`. */
export function quietCut(sound, from) {
  const win = RATE / 5, step = RATE / 50; let best = from + 28 * RATE, low = Infinity;
  for (let i = from + 15 * RATE; i + win <= from + 28 * RATE; i += step) { let e = 0; for (let j = i; j < i + win; j += 4) e += sound[j] * sound[j]; if (e < low) { low = e; best = i + win / 2; } }
  return best;
}

/** Cuts long sound where it is quiet. */
export function pieces(sound) {
  const list = []; let from = 0;
  while (sound.length - from > 29 * RATE) { const cut = quietCut(sound, from); list.push([from, cut]); from = cut; }
  list.push([from, sound.length]); return list;
}

/** A silence before a word is counted as part of that word. After the end of a sentence a word of more than 1.2 s is shortened again, to twice the usual length. */
export function afterPauses(words) {
  const long = words.map(w => w.end - w.start).filter(x => x > 0).sort((a, b) => a - b), most = 2 * Math.min(0.7, long[long.length >> 1] ?? 0.7);
  return words.map((w, i) => {
    if (w.end - w.start <= Math.max(1.2, most)) return w;
    if (!i || /[.!?]["')]?$/.test(words[i - 1].text)) return { ...w, start: w.end - most };
    return w;
  });
}

/** A word that is said to begin in a silence, or in the last bit of the word before it, begins where the sound comes back. Sound that never gets quiet (a game under the voice) moves nothing. */
export function toSound(words, sound) {
  const S = RATE / 50, level = [], hiss = []; for (let i = 0; i + S <= sound.length; i += S) { let e = 0, turns = 0; for (let j = i; j < i + S; j++) { e += sound[j] * sound[j]; if (j > i && (sound[j] < 0) !== (sound[j - 1] < 0)) turns++; } level.push(10 * Math.log10(e / S + 1e-9)); hiss.push(turns > S * 0.28); }
  const quiet = ([...level].sort((a, b) => a - b)[Math.floor(level.length * 0.9)] ?? 0) - 20, gaps = [];
  for (let i = 0; i < level.length; i++) if (level[i] < quiet) { let j = i; while (j < level.length && level[j] < quiet) j++; if (j < level.length) { let to = j; while (to > i && j - to < 6 && hiss[to - 1] && level[to - 1] > quiet - 12) to--; gaps.push([i / 50, to / 50]); } i = j; } // a soft f, s or th belongs to the word
  const out = words.map(w => ({ ...w }));
  out.forEach((w, i) => {
    const gap = gaps.find(([a, b]) => b > w.start + 0.01 && b <= w.end + 0.02 && (a <= w.start + 0.04 ? b - Math.max(a, w.start) >= 0.04 : a <= w.start + 0.15 && b - a >= 0.16)); if (!gap) return;
    if (i && out[i - 1].end > gap[0]) out[i - 1].end = Math.max(out[i - 1].start, gap[0]);
    w.start = gap[1]; w.end = Math.max(w.end, w.start + 0.04);
  });
  return out;
}

/** One stretch of at most 30 seconds -> [{ text, start, end }] in seconds from its start. */
export async function hearStretch({ ort, listen, write, about }, sound, signal, onTurn) {
  if (sound.length < RATE / 10) return [];
  const heard = await listen.run({ mel: new ort.Tensor('float32', picture(sound), [1, MELS, FRAMES]) });
  const primary = await decode(ort, write, about, heard, sound, signal, onTurn);
  if (!about.hint?.length) return primary;
  signal?.throwIfAborted();
  const plain = await decode(ort, write, {...about,hint:[]}, heard, sound, signal);
  return compareReadings(primary, plain);
}

// Match in order within a small time window. Do not substitute guesses for words.
export function compareReadings(primary, plain) {
  if (!plain.length) return primary.map(w=>({...w,sure:0}));
  const key = w => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const out = primary.map(w => ({...w}));
  let cursor = 0, lastMatch = -1;
  for (const w of out) {
    const j = plain.findIndex((v,i) => i >= cursor && Math.abs(v.start-w.start) <= .55 && key(v) === key(w));
    if (j < 0) { w.sure = 0; continue; }
    if (j>cursor) w.sure=0;
    cursor = j + 1;
    if (w === out.at(-1)) lastMatch = j;
  }
  const extra = plain.at(-1), last = out.at(-1);
  if (last && lastMatch >= 0 && lastMatch === plain.length-2 && extra.sure >= .65 &&
      extra.end-extra.start >= .06 && extra.start > last.start && extra.start >= last.end-.22 &&
      key(extra) !== key(last) && !/^(um+|uh+)$/.test(key(extra))) {
    last.end = Math.min(last.end,extra.start);
    out.push({...extra,sure:0});
  }
  if (last && cursor<plain.length && out.at(-1)===last) last.sure=0;
  // A hint can suppress hesitations. Restore only isolated candidates in
  // empty time. The cut still needs a measured dip on both sides.
  for (const v of plain) {
    if (!/^(u+h*m+|u+h+|erm+)$/.test(key(v)) || v.sure < .55 || v.end-v.start < .08) continue;
    const i = out.findIndex(w => w.start >= v.end);
    if (i > 0 && out[i-1].end <= v.start) out.splice(i,0,{...v});
  }
  return out;
}

async function decode(ort, write, about, heard, sound, signal, onTurn) {
  const never = new Set(about.never), first = new Set(about.first), rows = [], got = [];
  // `about.hint`: word pieces the model reads first, as if they were written before this stretch. It helps with names and is never part of the answer.
  const hint = about.hint?.length ? [about.before, ...about.hint] : [], lead = hint.length + 1, chance = [];
  let feed = { ...heard }, ids = [...hint, about.start, about.plain], sure = 0, none = 0;
  for (let i = 0; i < about.layers; i++) for (const k of ['k', 'v']) feed[`past_${k}${i}`] = new ort.Tensor('float32', new Float32Array(0), [1, about.heads, 0, about.size]);
  for (let turn = 0; turn < 220; turn++) {
    signal?.throwIfAborted(); onTurn?.(turn);
    const r = await write.run({ ...feed, tokens: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]) }), [, heads, n, wide] = r.where.dims;
    for (let i = turn ? 0 : lead; i < n; i++) rows.push(Array.from({ length: heads }, (_, h) => r.where.data.slice((h * n + i) * wide, (h * n + i + 1) * wide)));
    const s = r.scores.data; let best = -1, top = -Infinity, all = 0, peak = -Infinity;
    for (let i = 0; i < s.length; i++) if (s[i] > peak) peak = s[i];
    for (let i = 0; i < s.length; i++) all += Math.exp(s[i] - peak);
    if (!turn && about.none != null) none = Math.exp(s[about.none] - peak) / all;
    for (let i = 0; i < about.start; i++) if (s[i] > top && !never.has(i) && !(turn === 0 && first.has(i))) { top = s[i]; best = i; }
    sure += top - peak - Math.log(all);
    if (best === about.end) break;
    got.push(best); chance.push(Math.exp(top - peak) / all); ids = [best];
    // The same few pieces over and over: it is stuck. Keep them once.
    for (let w = 1; w <= 12 && got.length >= w * 5; w++) { const tail = got.slice(-w).join(); let same = 1; while (same < 5 && got.slice(-w * (same + 1), -w * same).join() === tail) same++; if (same === 5) { got.length -= w * 4; chance.length = got.length; rows.length = got.length + 1; turn = 999; break; } }
    for (let i = 0; i < about.layers; i++) for (const k of ['k', 'v']) feed[`past_${k}${i}`] = r[`next_${k}${i}`];
  }
  if (!got.length || (none > 0.6 && sure / (got.length + 1) < -1)) return [];
  const long = sound.length / RATE, start = placeInTime(rows.slice(0, got.length + 1), Math.max(8, Math.min(1500, Math.ceil(long * 50))));
  const words = afterPauses(toSound(joinPieces(got, about.words).map(w => ({ text: w.text, start: Math.min(long, start[w.from]), end: Math.min(long, start[w.to]), sure: Math.round(100 * Math.min(...chance.slice(w.from, w.to))) / 100 })), sound));
  // A final token placed exactly on the exclusive end would disappear
  // when the transcript is clipped to the recording.
  const last=words.at(-1), prev=words.at(-2);
  if (last && last.start >= long && long >= .04) {
    const at=Math.max(prev?.start ?? 0,long-.12);
    if (at < long) {
      if (prev) prev.end=Math.min(prev.end,at);
      last.start=at; last.end=long; last.sure=0;
    }
  }
  return words;
}

export async function hear(engine, sound, { signal, onProgress } = {}) {
  const out = [], cuts = pieces(sound);
  for (const [from, to] of cuts) { for (const w of await hearStretch(engine, sound.subarray(from, to), signal)) out.push({ ...w, start: w.start + from / RATE, end: w.end + from / RATE }); onProgress?.(to / sound.length); }
  return out;
}
