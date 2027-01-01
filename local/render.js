// The finished video, made by the browser itself: no server, no FFmpeg, nothing leaves the PC. It draws with the same code
// as the preview, takes every video's exact picture (video-file.js), and the browser's own encoders make H.264 and AAC or Opus.
import { normalizeTimeline } from '../core/comp.js';
import { Renderer, sourceTime } from '../core/draw.js';
import { Resources } from '../core/media.js';
import { AudioStore, renderMix, evenLevel, readSoundsWith } from '../core/audio.js';
import { SAMPLE_TOP } from '../core/loudness.js';
import { openPictures, openMp4, readInfo, soundOf, waveOf, sketchOf, decodeAac, wakeable, breathe } from './video-file.js';
import { writeMp4, Mp4Stream } from './write-mp4.js';

export { readInfo };
export async function soundEncoder() {
  const opus = { ...AAC, codec: 'opus', opus: { frameDuration: 20000 } };
  for (const setup of [AAC, opus]) {
    try { if ((await AudioEncoder.isConfigSupported(setup)).supported) return setup; } catch {}
  }
  return null;
}
readSoundsWith({ sound: soundOf, wave: waveOf, sketch: sketchOf });

const RATE = 48000, AAC = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 };
const CANNOT = 'This browser cannot make a finished video. Open this page in Microsoft Edge or Google Chrome on Windows or Mac, updated to the newest version, and press Save video again.';
const stopped = () => new DOMException('Saving was stopped.', 'AbortError');

/** Leave room for AAC. Work on 5 ms at a time and look one step ahead. */
export class Limiter {
  constructor(top = SAMPLE_TOP) { Object.assign(this, { top, waiting: [], before: 1, gain: 1, rest: new Float32Array(0) }); }
  push(more, end = false) {
    const N = 480, all = new Float32Array(this.rest.length + more.length), out = [];          // 240 moments, left and right
    all.set(this.rest); all.set(more, this.rest.length);
    let p = 0;
    for (; p + N <= all.length || (end && p < all.length); p += N) this.waiting.push(this.look(all.slice(p, p + N)));
    this.rest = all.slice(Math.min(p, all.length));
    while (this.waiting.length > (end ? 0 : 1)) {
      const b = this.waiting.shift(), next = this.waiting[0], to = Math.min(b.need, next ? next.need : 1, this.gain + 0.02), from = this.gain;
      if (from < 1 || to < 1) for (let i = 0; i < b.data.length; i++) b.data[i] *= from + (to - from) * ((i >> 1) / 240);
      this.gain = to; out.push(b.data);
    }
    const sum = new Float32Array(out.reduce((s, x) => s + x.length, 0)); let q = 0;
    for (const x of out) { sum.set(x, q); q += x.length; }
    return sum;
  }
  look(data) {
    let most = 0; for (const v of data) { const a = Math.abs(v); if (a > most) most = a; }
    const need = most > this.top ? this.top / most : 1;
    if (!this.begun) { this.begun = true; this.gain = need; }
    return { data, need };
  }
}

/** Encoded audio out of a list of stretches of sound (left and right in turns). */
async function encodeSound(stretches, check = () => {}, setup = AAC) {
  const bell = wakeable(), chunks = []; let error = null, description = null, at = 0;
  const enc = new AudioEncoder({
    output: (c, meta) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); chunks.push(d); const x = meta?.decoderConfig?.description; if (x && !description) description = new Uint8Array(ArrayBuffer.isView(x) ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x.slice(0)); },
    error: e => { error = e; bell.wake(); },
  });
  enc.addEventListener('dequeue', () => bell.wake());
  const put = async data => {
    for (let p = 0; p < data.length; p += 9600) {
      check();
      while (!error && enc.encodeQueueSize > 20) await bell.wait();
      if (error) throw error;
      const part = data.slice(p, p + 9600), a = new AudioData({ format: 'f32', sampleRate: RATE, numberOfChannels: 2, numberOfFrames: part.length / 2, timestamp: Math.round(at * 1e6 / RATE), data: part });
      enc.encode(a); a.close(); at += part.length / 2;
    }
  };
  try {
    enc.configure(setup);
    for await (const s of stretches) await put(s);
    await put(new Float32Array(2 * 6144));                              // silence at the end, so the last moment comes out of the encoder
    await enc.flush();
  } finally { if (enc.state !== 'closed') enc.close(); }
  if (error) throw error;
  return { chunks, description: description || new Uint8Array([0x11, 0x90]) };
}

/** An encoder puts a little silence in front. How much, is measured with one click, so sound and picture stay together. */
async function soundDelay() {
  try {
    const at = 12000, test = new Float32Array(2 * 24000); for (let i = 0; i < 8; i++) test[2 * (at + i)] = test[2 * (at + i) + 1] = i % 2 ? -0.8 : 0.8;
    const { chunks, description } = await encodeSound([test]);
    const { channels: [v] } = await decodeAac({ codec: AAC.codec, rate: RATE, channels: 2, description }, i => chunks[i], 0, chunks.length, 0);
    let most = 0, where = 0; v.forEach((x, i) => { if (Math.abs(x) > most) { most = Math.abs(x); where = i; } });
    const delay = where - at - 3;
    if (most > 0.1 && delay > -8 && delay < 6000) return Math.max(0, delay);
  } catch {}
  return 1024;
}

/** RGB to the encoder's colours (BT.709, television range), one set of colours for every four pixels. */
function toYuv(px, stride, w, h, out) {
  const half = w >> 1; let y = 0, u = w * h, v = u + half * (h >> 1);
  for (let row = 0; row < h; row += 2) {
    let a = row * stride * 4, b = a + stride * 4, y2 = y + w;
    for (let x = 0; x < half; x++, a += 8, b += 8) {
      const r0 = px[a], g0 = px[a + 1], b0 = px[a + 2], r1 = px[a + 4], g1 = px[a + 5], b1 = px[a + 6], r2 = px[b], g2 = px[b + 1], b2 = px[b + 2], r3 = px[b + 4], g3 = px[b + 5], b3 = px[b + 6];
      out[y++] = (11966 * r0 + 40254 * g0 + 4064 * b0 + 1081344) >> 16; out[y++] = (11966 * r1 + 40254 * g1 + 4064 * b1 + 1081344) >> 16;
      out[y2++] = (11966 * r2 + 40254 * g2 + 4064 * b2 + 1081344) >> 16; out[y2++] = (11966 * r3 + 40254 * g3 + 4064 * b3 + 1081344) >> 16;
      const r = r0 + r1 + r2 + r3, g = g0 + g1 + g2 + g3, bl = b0 + b1 + b2 + b3;
      out[u++] = (-6596 * r - 22189 * g + 28784 * bl + 33685504) >> 18; out[v++] = (28784 * r - 26145 * g - 2639 * bl + 33685504) >> 18;
    }
    y = y2;
  }
}

// About 7 Mbit a second at 1080 x 1920 with 30 pictures: ten seconds stay under the 10 MB a free Discord account can send.
const pictureRate = (width, height, fps) => Math.round(Math.min(45e6, Math.max(width * height * fps * 0.1125, 5.6e6 * width * height / (1080 * 1920), 0.56e6)));
/** About how many bytes the finished video will have. */
export const expectedSize = (comp, { fps = comp.fps, scale = 1 } = {}) => Math.round(comp.duration * (pictureRate(comp.width * scale, comp.height * scale, fps) + AAC.bitrate) / 8);

async function pictureSetups(width, height, fps) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16), rate = blocks * fps;
  const bitrate = pictureRate(width, height, fps);
  const levels = [[0x1f, 3600, 108000], [0x28, 8192, 245760], [0x2a, 8704, 522240], [0x33, 36864, 983040], [0x34, 36864, 2073600], [0x3e, 139264, 16711680]].filter(l => blocks <= l[1] && rate <= l[2]).map(l => l[0].toString(16));
  const out = [];
  // The encoder that every PC has comes first: it gives the same result everywhere. The one of the graphics card is second.
  for (const hardwareAcceleration of ['prefer-software', 'no-preference']) for (const kind of ['6400', '4d00', '4200']) for (const level of levels) {
    const setup = { codec: `avc1.${kind}${level}`, width, height, bitrate, framerate: fps, hardwareAcceleration, latencyMode: 'quality', avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(setup)).supported) { out.push(setup); break; } } catch {}
  }
  return out;
}

/**
 * media[src] = { exists, url: 'blob:…', file: File, probe }. Gives back a Blob with the finished mp4.
 * onProgress({ done, total, say }); a stop through `signal` throws an error with the name AbortError.
 */
export async function renderLocal({ raw, media, fps, scale = 1, even = false, onProgress = () => {}, signal, out = null }) {
  const check = () => { if (signal?.aborted) throw stopped(); };
  check();
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') throw new Error(CANNOT);
  const info = src => { const m = media[src]; return m ? (m.exists ? { exists: true, ...m.probe } : { exists: false }) : null; };
  const { comp, problems } = normalizeTimeline(raw, { mediaInfo: info }), wrong = problems.find(p => p.level === 'error');
  if (!comp || wrong) throw new Error(wrong ? wrong.msg : 'The project cannot be read.');
  const gone = comp.tracks.filter(t => !t.hidden).flatMap(t => t.clips).find(c => c.src && !c.hidden && ['video', 'image', 'audio'].includes(c.type) && !(media[c.src]?.exists && (media[c.src].file || media[c.src].url)));
  if (gone) throw new Error(`The file "${String(gone.src).split(/[\\/]/).pop()}" is not here any more. Press Open my files again and choose the original file. No button? Check your project backup.`);
  globalThis.dispatchEvent?.(new Event('saving-video'));
  fps = fps || comp.fps;
  const canvas = document.createElement('canvas'), shown = new Map(), open = new Map(), res = new Resources(media);
  const renderer = new Renderer(canvas, { video: c => shown.get(c.id) || null, image: s => res.image(s), module: () => null, shader: () => null });
  renderer.setComp(comp, scale, true);
  const width = canvas.width, height = canvas.height, total = Math.max(1, Math.round(comp.duration * fps));
  const setups = await pictureSetups(width, height, fps);
  if (!setups.length) throw new Error(CANNOT);

  onProgress({ done: 0, total, say: 'Getting everything ready…' });
  await res.prepare(comp); check();
  if (res.problems.length) throw new Error(res.problems[0].msg);

  // The sound first: then both can be written side by side.
  const store = new AudioStore().open(comp, media); let sound = null;
  if (store.sounds) {
    // Linux Chrome can encode H.264 but may lack an AAC encoder. Keep AAC where available.
    const setup = await soundEncoder();
    if (!setup) throw new Error('This browser cannot save the sound. Use a browser with AAC or Opus encoding.');
    onProgress({ done: 0, total, say: 'Mixing the sound…' });
    const limiter = new Limiter(), length = Math.round(total / fps * RATE);
    const louder = even ? await evenLevel(comp, store, check) : 1;
    async function* mix() { for await (const s of renderMix(comp, store)) { check(); if (louder !== 1) for (let i = 0; i < s.length; i++) s[i] *= louder; yield limiter.push(s); } yield limiter.push(new Float32Array(0), true); }
    const encoded = await encodeSound(mix(), check, setup);
    if (setup === AAC) sound = { ...encoded, delay: await soundDelay(), length };
    else {
      // OpusHead stores pre-skip in samples at 48 kHz, little endian.
      const head = encoded.description;
      if (head.length < 19 || String.fromCharCode(...head.subarray(0, 8)) !== 'OpusHead') throw new Error(CANNOT);
      sound = { ...encoded, codec: 'opus', step: 960, delay: head[10] | (head[11] << 8), length };
    }
    store.parts = [];
  }

  const frameOf = n => Math.min(comp.frames - 1, Math.floor((n * comp.fps) / fps + 1e-6));
  const timeOf = (c, f) => {
    const len = info(c.src)?.duration || 0, t = sourceTime(c, (f - c.f0 + 0.5) / comp.fps, len);
    return len ? Math.min(Math.max(0, t), Math.max(0, len - 0.002)) : Math.max(0, t);
  };
  const closeAll = () => { for (const v of open.values()) v.close(); open.clear(); shown.clear(); };

  const stream = out ? new Mp4Stream(out, { fps, sound }) : null;
  async function pictures(setup) {
    await stream?.begin();
    const bell = wakeable(), chunks = [], yuv = new Uint8Array(width * height * 3 / 2); let error = null, description = null;
    const enc = new VideoEncoder({
      output: (c, meta) => {
        const data = new Uint8Array(c.byteLength); c.copyTo(data);
        const one = { data, n: Math.round(c.timestamp * fps / 1e6), key: c.type === 'key' };
        if (stream) { stream.add(one); chunks.push({ n: one.n, key: one.key }); } else chunks.push(one);
        const x = meta?.decoderConfig?.description; if (x && !description) description = new Uint8Array(ArrayBuffer.isView(x) ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x.slice(0));
      },
      error: e => { error = e; bell.wake(); },
    });
    enc.addEventListener('dequeue', () => bell.wake());
    try {
      enc.configure(setup);
      for (let n = 0; n < total; n++) {
        check();
        const f = frameOf(n), active = renderer.activeVideoClips(f);
        for (const [id, v] of open) if (!active.some(c => c.id === id)) { v.close(); open.delete(id); shown.delete(id); }
        for (const c of active) {
          if (!open.has(c.id)) open.set(c.id, await openPictures(media[c.src]));
          shown.set(c.id, await open.get(c.id).at(timeOf(c, f)));
        }
        renderer.draw(f);
        if (stream) { if (n % 60 === 0) await stream.work; if (stream.error) throw stream.error; }        // the disk keeps up, and a full one stops it here
        if (renderer.errors.size) throw new Error([...renderer.errors.values()][0]);
        toYuv(renderer.ctx.getImageData(0, 0, width, height).data, width, width, height, yuv);
        while (!error && enc.encodeQueueSize > 2) await bell.wait();
        if (error) throw error;
        const frame = new VideoFrame(yuv, { format: 'I420', codedWidth: width, codedHeight: height, timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } });
        enc.encode(frame, { keyFrame: n % Math.max(1, Math.round(fps * 2)) === 0 }); frame.close();
        onProgress({ done: n + 1, total, say: `Picture ${n + 1} of ${total}` });
        await breathe();
      }
      await enc.flush();
    } catch (e) { throw Object.assign(error || e, { encoder: !!error || e?.name === 'EncodingError' }); } finally { if (enc.state !== 'closed') enc.close(); closeAll(); }
    if (error) throw Object.assign(error, { encoder: true });
    const seen = new Set(chunks.map(c => c.n));
    if (chunks.length !== total || seen.size !== total || !chunks[0].key || !description) throw Object.assign(new Error('Some pictures did not come out.'), { encoder: true });
    return { chunks, description };
  }

  let video = null;
  for (const [i, setup] of setups.entries()) {
    try { video = await pictures(setup); break; } catch (e) {
      check();
      if (!e.encoder) throw e;
      if (i === setups.length - 1) throw new Error('The browser stopped while it was writing the video. Close other programs and press Save video again.');
    }
  }
  check();
  onProgress({ done: total, total, say: 'Writing the file…' });
  if (stream) { await stream.end({ width, height, description: video.description }); return null; }
  return writeMp4({ width, height, fps, video, sound });
}
