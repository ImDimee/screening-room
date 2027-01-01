// Reading a video or sound file inside the browser, without a server: what is in an mp4 or mov, its exact pictures and
// its sound. Only the parts that are needed are read from the disk. Files of another kind go through the browser's own
// player, which is slower but shows the same pictures.

export const wakeable = () => {                       // something others can wait for: await w.wait(), woken by w.wake()
  let go = null, p = null;
  return { wait() { return p || (p = new Promise(r => { go = r; })); }, wake() { const g = go; go = p = null; g?.(); } };
};
const channel = new MessageChannel(), breathing = [];
channel.port1.onmessage = () => breathing.shift()?.();
/** Lets the page do other things for a moment. A timer would be held back to one a second in a page nobody looks at. */
export const breathe = () => new Promise(r => { breathing.push(r); channel.port2.postMessage(0); });

// ---- the boxes of an mp4 ---------------------------------------------------------------

const nameAt = (d, p) => String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3));
const u64 = (d, p) => d.getUint32(p) * 4294967296 + d.getUint32(p + 4);

function* boxes(d, from, to) {
  for (let p = from; p + 8 <= to;) {
    let size = d.getUint32(p), head = 8;
    if (size === 1 && p + 16 <= to) { size = u64(d, p + 8); head = 16; } else if (size === 0) size = to - p;
    if (size < head || p + size > to) return;
    yield { type: nameAt(d, p + 4), at: p + head, end: p + size };
    p += size;
  }
}
function box(d, parent, ...names) {
  let b = parent;
  for (const n of names) { let hit = null; for (const x of boxes(d, b.at, b.end)) if (x.type === n) { hit = x; break; } if (!hit) return null; b = hit; }
  return b;
}
/** Finds a box by its name anywhere in a stretch: older camera files put it deeper than the others. */
function search(d, from, to, name) {
  for (let p = from; p + 8 <= to; p++) if (nameAt(d, p + 4) === name) { const size = d.getUint32(p); if (size >= 8 && p + size <= to) return { at: p + 8, end: p + size }; }
  return null;
}
const hex = v => v.toString(16).padStart(2, '0').toUpperCase(), two = v => String(v).padStart(2, '0');

function videoCodec(d, entry, type) {
  const inner = { at: entry.at + 78, end: entry.end }, u = p => d.getUint8(p);
  const bytes = b => new Uint8Array(d.buffer.slice(d.byteOffset + b.at, d.byteOffset + b.end));
  if (/^avc[13]$/.test(type)) { const b = box(d, inner, 'avcC'); return b && { name: 'h264', codec: `avc1.${hex(u(b.at + 1))}${hex(u(b.at + 2))}${hex(u(b.at + 3))}`, description: bytes(b) }; }
  if (/^(hvc1|hev1)$/.test(type)) {
    const b = box(d, inner, 'hvcC'); if (!b) return null;
    const first = u(b.at + 1); let flags = d.getUint32(b.at + 2), back = 0;
    for (let i = 0; i < 32; i++) { back = (back * 2) + (flags & 1); flags >>>= 1; }
    const limits = []; for (let i = 0; i < 6; i++) limits.push(u(b.at + 6 + i));
    while (limits.length && !limits.at(-1)) limits.pop();
    return { name: 'hevc', codec: [type, `${['', 'A', 'B', 'C'][first >> 6]}${first & 31}`, back.toString(16).toUpperCase(), `${first & 32 ? 'H' : 'L'}${u(b.at + 12)}`, ...limits.map(v => v.toString(16).toUpperCase())].join('.'), description: bytes(b) };
  }
  if (type === 'av01') { const b = box(d, inner, 'av1C'); if (!b) return null; const x = u(b.at + 1), y = u(b.at + 2); return { name: 'av1', codec: `av01.${x >> 5}.${two(x & 31)}${y & 128 ? 'H' : 'M'}.${y & 64 ? (y & 32 ? '12' : '10') : '08'}` }; }
  if (type === 'vp09') { const b = box(d, inner, 'vpcC'); return b && { name: 'vp9', codec: `vp09.${two(u(b.at + 4))}.${two(u(b.at + 5))}.${two(u(b.at + 6) >> 4)}` }; }
  return { name: type.trim(), codec: null };
}

function soundCodec(d, entry, type) {
  const out = { name: type.trim(), codec: null, channels: d.getUint16(entry.at + 16), rate: d.getUint32(entry.at + 24) / 65536 };
  if (type !== 'mp4a') return out;
  out.name = 'aac';
  const b = search(d, entry.at + 20, entry.end, 'esds'); if (!b) return out;
  let p = b.at + 4;
  const next = () => { const tag = d.getUint8(p++); let len = 0, v; do { v = d.getUint8(p++); len = len * 128 + (v & 127); } while (v & 128); return { tag, len }; };
  let t = next(); if (t.tag !== 3) return out;
  const flags = d.getUint8(p + 2); p += 3 + (flags & 128 ? 2 : 0) + (flags & 64 ? 1 + d.getUint8(p) : 0) + (flags & 32 ? 2 : 0);
  t = next(); if (t.tag !== 4) return out;
  if (d.getUint8(p) !== 0x40) { out.name = 'mp3'; return out; }
  p += 13; t = next(); if (t.tag !== 5) return out;
  out.description = new Uint8Array(d.buffer.slice(d.byteOffset + p, d.byteOffset + p + t.len));
  const kind = out.description[0] >> 3;
  if (![2, 5, 29].includes(kind)) return out;
  const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000], i = ((out.description[0] & 7) << 1) | (out.description[1] >> 7);
  if (rates[i]) out.rate = rates[i];
  out.codec = `mp4a.40.${kind}`;
  return out;
}

/** One track: every sample with its place in the file, its size and the second at which it is shown or heard. */
function track(d, trak, movieScale) {
  const media = box(d, trak, 'mdia'), stbl = media && box(d, media, 'minf', 'stbl'), hdlr = media && box(d, media, 'hdlr'), mdhd = media && box(d, media, 'mdhd');
  if (!stbl || !hdlr || !mdhd) return null;
  const kind = { vide: 'video', soun: 'sound' }[nameAt(d, hdlr.at + 8)]; if (!kind) return null;
  const table = n => box(d, stbl, n), stsd = table('stsd'), stts = table('stts'), stsc = table('stsc'), stsz = table('stsz'), place = table('stco') || table('co64');
  if (!stsd || !stts || !stsc || !stsz || !place) return null;
  const scale = d.getUint32(mdhd.at + (d.getUint8(mdhd.at) ? 20 : 12)), n = d.getUint32(stsz.at + 8), entries = [...boxes(d, stsd.at + 8, stsd.end)], entry = entries[0];
  if (!entry || !n || !scale) return null;
  const same = d.getUint32(stsz.at + 4), size = new Uint32Array(n), pos = new Float64Array(n), dts = new Float64Array(n), pts = new Float64Array(n), key = new Uint8Array(n);
  for (let i = 0; i < n; i++) size[i] = same || d.getUint32(stsz.at + 12 + 4 * i);
  let i = 0, t = 0, last = 0;
  for (let k = 0, m = d.getUint32(stts.at + 4); k < m; k++) for (let c = d.getUint32(stts.at + 8 + 8 * k), by = last = d.getUint32(stts.at + 12 + 8 * k); c > 0 && i < n; c--) { dts[i++] = t; t += by; }
  pts.set(dts);
  const ctts = table('ctts');
  if (ctts) { i = 0; for (let k = 0, m = d.getUint32(ctts.at + 4); k < m; k++) for (let c = d.getUint32(ctts.at + 8 + 8 * k), by = d.getInt32(ctts.at + 12 + 8 * k); c > 0 && i < n; c--) pts[i++] += by; }
  const wide = !table('stco'), places = d.getUint32(place.at + 4), rows = d.getUint32(stsc.at + 4); i = 0;
  for (let row = 0; row < rows; row++) {
    const first = d.getUint32(stsc.at + 8 + 12 * row) - 1, per = d.getUint32(stsc.at + 12 + 12 * row), until = row + 1 < rows ? d.getUint32(stsc.at + 20 + 12 * row) - 1 : places;
    for (let c = first; c < until && i < n; c++) { let p = wide ? u64(d, place.at + 8 + 8 * c) : d.getUint32(place.at + 8 + 4 * c); for (let k = 0; k < per && i < n; k++) { pos[i] = p; p += size[i++]; } }
  }
  if (i < n) return null;
  const stss = table('stss');
  if (stss) for (let k = 0, m = d.getUint32(stss.at + 4); k < m; k++) { const s = d.getUint32(stss.at + 8 + 4 * k) - 1; if (s < n) key[s] = 1; } else key.fill(1);

  // The list of edits says where on the clock of the file the track begins.
  let shift = 0, end = Infinity, simple = entries.length === 1;
  const elst = box(d, trak, 'edts', 'elst');
  if (elst) {
    const v1 = d.getUint8(elst.at) === 1, step = v1 ? 20 : 12; let wait = 0, real = 0;
    for (let k = 0, m = d.getUint32(elst.at + 4); k < m; k++) {
      const p = elst.at + 8 + step * k, dur = (v1 ? u64(d, p) : d.getUint32(p)) / movieScale, from = v1 ? d.getInt32(p + 8) * 4294967296 + d.getUint32(p + 12) : d.getInt32(p + 4);
      if (from < 0) { if (!real) wait += dur; continue; }
      if (++real === 1) { shift = wait - from / scale; if (dur > 0) end = wait + dur; }
    }
    if (real > 1) simple = false;
  }
  let stop = 0;
  for (let k = 0; k < n; k++) { dts[k] = dts[k] / scale + shift; pts[k] = pts[k] / scale + shift; stop = Math.max(stop, pts[k]); }
  const length = t / scale, tail = last / scale;
  const out = { kind, n, size, pos, pts, key, simple, end: Math.min(end, stop + tail), length };
  if (kind === 'sound') return Object.assign(out, soundCodec(d, entry, entry.type));
  const tkhd = box(d, trak, 'tkhd'), m = tkhd.at + (d.getUint8(tkhd.at) ? 52 : 40);
  Object.assign(out, orientation(d, m));
  out.width = d.getUint16(entry.at + 24); out.height = d.getUint16(entry.at + 26);
  return Object.assign(out, videoCodec(d, entry, entry.type) || {});
}

const opened = new WeakMap();
/** What an mp4 or mov holds: { video, sound }, or null when the file is something else. */
export function openMp4(file) {
  if (!opened.has(file)) opened.set(file, read(file).catch(() => null));
  return opened.get(file);
}
async function read(file) {
  for (let p = 0, k = 0; p + 8 <= file.size && k < 10000; k++) {
    const d = new DataView(await file.slice(p, p + 16).arrayBuffer());
    let size = d.getUint32(0); const type = nameAt(d, 4);
    if (!/^[a-z0-9 ]{4}$/i.test(type)) return null;
    if (size === 1) size = u64(d, 8); else if (size === 0) size = file.size - p;
    if (size < 8) return null;
    if (type === 'moov') {
      const m = new DataView(await file.slice(p, p + size).arrayBuffer()), all = { at: 8, end: m.byteLength }, head = box(m, all, 'mvhd'), out = { video: null, sound: null };
      const scale = m.getUint32(head.at + (m.getUint8(head.at) ? 20 : 12));
      for (const b of boxes(m, all.at, all.end)) if (b.type === 'trak') { const t = track(m, b, scale); if (t && !out[t.kind]) out[t.kind] = t; }
      return out.video || out.sound ? out : null;
    }
    p += size;
  }
  return null;
}

/** The pictures of an mp4 written in pieces, as CapCut writes them: every piece has its own list. Null for any other file. */
export async function piecesOf(file) { try { return await readPieces(file); } catch { return null; } }
async function readPieces(file) {
  let out = null, id = 0, usual = null, scale = 0, shift = 0, clock = 0; const pos = [], size = [], pts = [], key = [];
  for (let p = 0, k = 0; p + 8 <= file.size; k++) {
    if (k > 40000) return null;
    const h = new DataView(await file.slice(p, p + 16).arrayBuffer()), type = nameAt(h, 4); let long = h.getUint32(0);
    if (!/^[a-z0-9 ]{4}$/i.test(type)) return null;
    if (long === 1) long = u64(h, 8); else if (long === 0) long = file.size - p;
    if (long < 8) return null;
    if (type === 'moov') {
      const d = new DataView(await file.slice(p, p + long).arrayBuffer()), all = { at: 8, end: d.byteLength }, more = box(d, all, 'mvex'), head = box(d, all, 'mvhd');
      if (!more || !head) return null;
      const movie = d.getUint32(head.at + (d.getUint8(head.at) ? 20 : 12));
      for (const trak of boxes(d, all.at, all.end)) {
        if (trak.type !== 'trak' || out) continue;
        const hdlr = box(d, trak, 'mdia', 'hdlr'), mdhd = box(d, trak, 'mdia', 'mdhd'), tkhd = box(d, trak, 'tkhd'), stsd = box(d, trak, 'mdia', 'minf', 'stbl', 'stsd'), stsz = box(d, trak, 'mdia', 'minf', 'stbl', 'stsz');
        if (!hdlr || nameAt(d, hdlr.at + 8) !== 'vide' || !mdhd || !tkhd || !stsd) continue;
        const kinds = [...boxes(d, stsd.at + 8, stsd.end)], v1 = d.getUint8(tkhd.at) === 1;
        if (kinds.length !== 1 || (stsz && d.getUint32(stsz.at + 8))) return null;                // pictures in both places: left to the player
        scale = d.getUint32(mdhd.at + (d.getUint8(mdhd.at) ? 20 : 12)); id = d.getUint32(tkhd.at + (v1 ? 20 : 12));
        const elst = box(d, trak, 'edts', 'elst');
        if (elst) {
          const wide = d.getUint8(elst.at) === 1; let wait = 0, real = 0;
          for (let n = 0, m = d.getUint32(elst.at + 4); n < m; n++) {
            const q = elst.at + 8 + (wide ? 20 : 12) * n, dur = (wide ? u64(d, q) : d.getUint32(q)) / movie, from = wide ? d.getInt32(q + 8) * 4294967296 + d.getUint32(q + 12) : d.getInt32(q + 4);
            if (from < 0) { if (!real) wait += dur; } else if (++real === 1) shift = wait - from / scale; else return null;
          }
        }
        const m = tkhd.at + (v1 ? 52 : 40), codec = videoCodec(d, kinds[0], kinds[0].type);
        if (!scale || !codec?.codec) return null;
        out = { kind: 'video', simple: true, ...orientation(d, m), width: d.getUint16(kinds[0].at + 24), height: d.getUint16(kinds[0].at + 26), ...codec };
      }
      if (!out) return null;
      for (const x of boxes(d, more.at, more.end)) if (x.type === 'trex' && d.getUint32(x.at + 4) === id) usual = { dur: d.getUint32(x.at + 12), size: d.getUint32(x.at + 16), flags: d.getUint32(x.at + 20) };
    } else if (type === 'moof') {
      if (!out) return null;
      const d = new DataView(await file.slice(p, p + long).arrayBuffer()); let first = true;
      for (const traf of boxes(d, 8, d.byteLength)) {
        if (traf.type !== 'traf') continue;
        const tfhd = box(d, traf, 'tfhd'); if (!tfhd) return null;
        const flags = d.getUint32(tfhd.at) & 0xffffff, mine = d.getUint32(tfhd.at + 4) === id, lone = first; first = false;
        if (!mine) continue;
        let q = tfhd.at + 8, base = p; const use = { dur: 0, size: 0, flags: 0, ...usual };
        if (flags & 1) { base = u64(d, q); q += 8; } else if (!(flags & 0x20000) && !lone) return null;      // counted from the end of another track's part: left to the player
        if (flags & 2) q += 4;
        if (flags & 8) { use.dur = d.getUint32(q); q += 4; }
        if (flags & 16) { use.size = d.getUint32(q); q += 4; }
        if (flags & 32) { use.flags = d.getUint32(q); q += 4; }
        const tfdt = box(d, traf, 'tfdt'); if (tfdt) clock = d.getUint8(tfdt.at) ? u64(d, tfdt.at + 4) : d.getUint32(tfdt.at + 4);
        let place = null;
        for (const run of boxes(d, traf.at, traf.end)) {
          if (run.type !== 'trun') continue;
          const f = d.getUint32(run.at) & 0xffffff, n = d.getUint32(run.at + 4); let r = run.at + 8, one = null;
          if (f & 1) { place = base + d.getInt32(r); r += 4; } else if (place === null) return null;
          if (f & 4) { one = d.getUint32(r); r += 4; }
          for (let i = 0; i < n; i++) {
            let dur = use.dur, bytes = use.size, mark = i === 0 && one !== null ? one : use.flags, later = 0;
            if (f & 0x100) { dur = d.getUint32(r); r += 4; } if (f & 0x200) { bytes = d.getUint32(r); r += 4; }
            if (f & 0x400) { mark = d.getUint32(r); r += 4; } if (f & 0x800) { later = d.getInt32(r); r += 4; }
            if (!bytes || place + bytes > file.size || later < 0) return null;                  // counted backwards: programs disagree about the start, so the player decides
            pos.push(place); size.push(bytes); pts.push((clock + later) / scale + shift); key.push(mark & 0x10000 ? 0 : 1); place += bytes; clock += dur;
          }
        }
      }
    }
    p += long;
  }
  return out && pos.length && key[0] ? Object.assign(out, { n: pos.length, pos, size, pts, key }) : null;
}

/** Reads samples one after another; nearby ones come from the disk together. */
class Samples {
  constructor(file, track) { this.file = file; this.track = track; this.from = 0; this.data = new Uint8Array(0); }
  async get(i) {
    const { pos, size } = this.track, a = pos[i], b = a + size[i];
    if (a < this.from || b > this.from + this.data.length) { this.from = a; this.data = new Uint8Array(await this.file.slice(a, Math.max(b, a + 2 ** 20)).arrayBuffer()); }
    const s = this.data.subarray(a - this.from, b - this.from);
    if (s.length < size[i]) throw new Error('The file ends too early.');
    return s;
  }
}

// ---- pictures ---------------------------------------------------------------------------

/** The exact picture of a video at any second: the last one that has started by then. */
class DecodedPictures {
  constructor(file, t) {
    this.t = t; this.samples = new Samples(file, t); this.bell = wakeable(); this.frames = []; this.now = null; this.error = null; this.next = -1; this.wanted = -Infinity; this.lost = 0;
    this.order = Float64Array.from({ length: t.n }, (_, i) => i).sort((a, b) => t.pts[a] - t.pts[b]);
    this.config = { codec: t.codec, codedWidth: t.width, codedHeight: t.height, ...(t.description ? { description: t.description } : {}) };
    this.stamp = i => Math.round(t.pts[i] * 1e6);
  }
  static async can(t) {
    if (!t?.codec || !t.simple || typeof VideoDecoder === 'undefined') return false;
    try { return (await VideoDecoder.isConfigSupported({ codec: t.codec, codedWidth: t.width, codedHeight: t.height, ...(t.description ? { description: t.description } : {}) })).supported; } catch { return false; }
  }
  start(i) {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    for (const f of this.frames) f.close();
    this.frames = []; this.error = null; this.next = i; this.flushed = this.flushing = false;
    const mine = this.decoder = new VideoDecoder({
      output: f => { if (this.decoder !== mine || f.timestamp < this.wanted) f.close(); else this.frames.push(f); this.bell.wake(); },
      error: e => { if (this.decoder === mine) this.error = e; this.bell.wake(); },
    });
    mine.addEventListener('dequeue', () => this.bell.wake());
    mine.configure(this.config);
  }
  async at(time) {
    const { t, order } = this;
    let a = 0, b = t.n - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (t.pts[order[m]] <= time) a = m; else b = m - 1; }
    const i = order[a], stamp = this.stamp(i);
    if (this.now?.timestamp === stamp) return this.now;
    // Decoding begins at a full picture. One that comes later in the file but is shown earlier does not count.
    let from = i; while (from > 0 && !(t.key[from] && t.pts[from] <= t.pts[i])) from--;
    const back = stamp < this.wanted; this.wanted = stamp;
    if (back || this.next < 0 || this.error || from > this.next || (this.flushed && !this.frames.some(f => f.timestamp === stamp))) this.start(from);
    for (let quiet = 0; ;) {
      if (this.error) throw this.error;
      this.frames = this.frames.filter(f => f.timestamp >= stamp || (f.close(), false));
      const hit = this.frames.findIndex(f => f.timestamp === stamp);
      if (hit >= 0) { this.now?.close(); this.now = this.frames.splice(hit, 1)[0]; this.now.width = this.now.displayWidth; this.now.height = this.now.displayHeight; return this.now; }
      if (this.frames.length || (this.flushed && !this.flushing)) throw new Error('A picture is missing.');
      if (this.next < t.n && this.decoder.decodeQueueSize < 4) {
        const k = this.next++, data = await this.samples.get(k);
        if (this.error) continue;
        this.decoder.decode(new EncodedVideoChunk({ type: t.key[k] ? 'key' : 'delta', timestamp: this.stamp(k), data }));
        await breathe();
        continue;
      }
      if (this.next >= t.n && !this.flushed) { this.flushed = this.flushing = true; const d = this.decoder; d.flush().catch(e => { if (this.decoder === d) this.error = e; }).then(() => { if (this.decoder === d) this.flushing = false; this.bell.wake(); }); }
      let timer; const heard = await Promise.race([this.bell.wait().then(() => true), new Promise(r => { timer = setTimeout(r, 5000, false); })]); clearTimeout(timer);
      if (!heard && ++quiet > 3) throw new Error('The video stopped answering.');
    }
  }
  close() { this.now?.close(); this.now = null; for (const f of this.frames) f.close(); this.frames = []; if (this.decoder && this.decoder.state !== 'closed') this.decoder.close(); this.decoder = null; }
}

/** The same through the browser's player, for everything else it can play. */
class PlayerPictures {
  constructor(url, fps, length) { this.url = url; this.length = length || 0; this.step = 1 / (fps || 30); this.now = null; this.first = 0; this.shift = 0; }
  async open() {
    const v = this.v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.playsInline = true;
    await new Promise((y, n) => { v.onloadeddata = y; v.onerror = () => n(new Error('This browser cannot play one of the videos.')); v.src = this.url; });
    // In some recordings the first picture comes a moment after the sound. Before it there is nothing to find.
    try { const f = new VideoFrame(v); this.first = f.timestamp / 1e6; f.close(); } catch { this.first = 0; }
  }
  seek(to) {
    const v = this.v; this.shown = false;
    // The player says when it has drawn a picture for the new place. Behind another tab it never says so.
    if (v.requestVideoFrameCallback) { v.cancelVideoFrameCallback(this.call || 0); this.call = v.requestVideoFrameCallback(() => { this.shown = true; }); }
    return new Promise((y, n) => { v.onseeked = y; v.onerror = () => n(new Error('One of the videos cannot be read to its end.')); v.currentTime = to; });
  }
  async at(time) {
    if (!this.v) await this.open();
    let v = this.v, tries = 0;
    // Some files tell the player their length in steps. Asked for a place it does not know yet, it would give another picture.
    if (this.length && time > v.duration - 0.002 && v.duration < this.length - 0.05) {
      for (let grown = performance.now(), known = v.duration, asked = 0; v.duration < Math.min(this.length - 0.05, time + 0.002) && performance.now() - grown < 8000;) {
        await new Promise(r => setTimeout(r, 20)); const now = performance.now();
        if (v.duration > known) { known = v.duration; grown = now; }
        else if (now - grown > 300 && now - asked > 1000) { asked = now; await this.seek(Math.max(0, known - 0.002)); }       // it reads on when it is sent to the end it knows
      }
      if (v.duration < this.length - 0.05 && time > v.duration - 0.002) this.length = 0;       // it stays shorter: not waited for again
    }
    const to = Math.min(time, Math.max(0, (Number.isFinite(v.duration) ? v.duration : time) - 0.002));
    await this.seek(to);
    // "Seeked" can come a moment before the new picture does: look at the time the picture itself carries.
    let stays = null, since = 0;
    for (const start = performance.now(); ;) {
      const f = new VideoFrame(v), own = to - f.timestamp / 1e6, late = own + this.shift, waited = performance.now() - start, before = to < this.first && Math.abs(f.timestamp / 1e6 - this.first) < 0.002;
      // Some files count their pictures from another start than the player does. What the player has drawn here, and keeps, is the picture of this place.
      if (!this.shown || stays !== f.timestamp) { stays = this.shown ? f.timestamp : null; since = performance.now(); }
      const kept = stays !== null && performance.now() - since > 400;
      if (kept && !before && late <= -0.002) this.shift -= late;
      if (kept || before || (late > -0.002 && late < this.step * 1.1) || (this.shown && own > -0.002 && own < this.step * 1.1) || (late > -0.002 && waited > 1500) || (to < this.step && waited > 1500)) {
        this.now?.close(); this.now = f; f.width = f.displayWidth; f.height = f.displayHeight; return f;
      }
      f.close();
      // A later picture that stays: the player did not draw the new one. Asked again, then with a new player, before saving stops.
      if (waited > 2000 * (tries + 1) && tries < 3) {
        if (++tries < 3) await this.seek(tries === 1 ? 0 : Math.max(0, to - 1)); else { this.close(); await this.open(); v = this.v; }
        await this.seek(to);
      }
      if (waited > 12000) throw new Error('A picture of one of the videos cannot be found. Keep this page in front while it saves, then try again.');
      await new Promise(r => setTimeout(r, 5));
    }
  }
  close() { this.now?.close(); this.now = null; if (this.v) { this.v.onerror = null; this.v.removeAttribute('src'); this.v.load(); this.v = null; } }
}

/** { at(second) -> a picture to draw, valid until the next call; close() } */
export async function openPictures({ file, url, probe }) {
  const t = (await openMp4(file))?.video ?? await piecesOf(file);
  let inner = (await DecodedPictures.can(t)) ? new DecodedPictures(file, t) : new PlayerPictures(url, probe?.fps, probe?.duration);
  let canvas = null, drawn = null;
  return {
    async at(time) {
      let f;
      try { f = await inner.at(time); } catch (e) {
        if (inner instanceof PlayerPictures) throw e;
        inner.close(); inner = new PlayerPictures(url, probe?.fps, probe?.duration); canvas = drawn = null;
        f = await inner.at(time);
      }
      if ((!t?.turn && !t?.reflect) || inner instanceof PlayerPictures) return f;
      if (drawn === f) return canvas;
      const side = t.turn % 180 !== 0;                                 // filmed with the phone turned
      canvas ||= document.createElement('canvas');
      canvas.width = side ? f.height : f.width; canvas.height = side ? f.width : f.height;
      const c = canvas.getContext('2d');
      c.translate(canvas.width / 2, canvas.height / 2); c.rotate(t.turn * Math.PI / 180); if (t.reflect) c.scale(1, -1); c.drawImage(f, -f.width / 2, -f.height / 2, f.width, f.height);
      drawn = f;
      return canvas;
    },
    close() { inner.close(); canvas = drawn = null; },
  };
}

// ---- sound ------------------------------------------------------------------------------

const RATE = 48000;
let ctx = null;
const decodeWhole = async data => (ctx ||= new OfflineAudioContext(2, 1, RATE)).decodeAudioData(data);

/** Decodes samples a to b of an AAC track: { rate, channels: [Float32Array], from: second of the first value }. */
export async function decodeAac({ codec, rate, channels, description }, get, a, b, second) {
  const bell = wakeable(), got = []; let error = null;
  const d = new AudioDecoder({ output: x => { const ch = []; for (let c = 0; c < x.numberOfChannels; c++) { const v = new Float32Array(x.numberOfFrames); x.copyTo(v, { planeIndex: c, format: 'f32-planar' }); ch.push(v); } got.push({ rate: x.sampleRate, ch }); x.close(); }, error: e => { error = e; bell.wake(); } });
  d.addEventListener('dequeue', () => bell.wake());
  try {
    d.configure({ codec, sampleRate: rate, numberOfChannels: channels || 2, ...(description ? { description } : {}) });
    for (let i = a; i < b; i++) {
      while (!error && d.decodeQueueSize > 40) await bell.wait();
      if (error) throw error;
      d.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round((i - a) * 1024e6 / rate), data: await get(i) }));
    }
    await d.flush();
  } finally { if (d.state !== 'closed') d.close(); }
  if (error) throw error;
  if (!got.length) throw new Error('no sound came out');
  const out = got[0].rate, n = got.reduce((s, x) => s + x.ch[0].length, 0), all = got[0].ch.map(() => new Float32Array(n));
  let p = 0; for (const x of got) { all.forEach((v, c) => v.set(x.ch[c] || x.ch[0], p)); p += x.ch[0].length; }
  return { rate: out, channels: all, from: second };
}

/** A float wave file in memory, so the browser's good resampler can do its work. */
function wave({ rate, channels }) {
  const n = channels[0].length, k = channels.length, b = new ArrayBuffer(58 + n * k * 4), d = new DataView(b), word = (p, s) => [...s].forEach((c, i) => d.setUint8(p + i, c.charCodeAt(0)));
  word(0, 'RIFF'); d.setUint32(4, 50 + n * k * 4, true); word(8, 'WAVEfmt '); d.setUint32(16, 18, true); d.setUint16(20, 3, true); d.setUint16(22, k, true); d.setUint32(24, rate, true);
  d.setUint32(28, rate * k * 4, true); d.setUint16(32, k * 4, true); d.setUint16(34, 32, true); word(38, 'fact'); d.setUint32(42, 4, true); d.setUint32(46, n, true); word(50, 'data'); d.setUint32(54, n * k * 4, true);
  for (let i = 0, p = 58; i < n; i++) for (let c = 0; c < k; c++, p += 4) d.setFloat32(p, channels[c][i], true);
  return b;
}

const wholes = new WeakMap();
function whole(file) {
  if (!wholes.has(file)) {
    const p = (async () => { if (file.size > 4e8) throw new Error('this file is too long for its kind; an mp4 with AAC sound works'); return decodeWhole(await file.arrayBuffer()); })();
    p.catch(() => wholes.delete(file)); wholes.set(file, p);
  }
  return wholes.get(file);
}

/** The sound of a file from one second on, `seconds` long; what the file does not have is silent. */
export async function soundOf(file, from, seconds) {
  const t = (await openMp4(file))?.sound;
  let got = null;
  if (t?.codec && t.simple && typeof AudioDecoder !== 'undefined') {
    if (seconds === Infinity) seconds = Math.max(0.01, t.end - from);
    let a = 0; for (let z = t.n; a + 1 < z;) { const m = (a + z) >> 1; if (t.pts[m] <= from) a = m; else z = m; }      // hours of sound have hundreds of thousands
    a = Math.max(0, a - 4);                                           // the first ones need those before them
    let b = a; while (b < t.n && t.pts[b] < from + seconds + 0.05) b++;
    const s = new Samples(file, t);
    try {
      got = await decodeAac(t, i => s.get(i), a, Math.max(b, a + 1), t.pts[a]);
      if (got.rate !== RATE) { const x = await decodeWhole(wave(got)); got = { rate: RATE, from: got.from, channels: Array.from({ length: x.numberOfChannels }, (_, c) => x.getChannelData(c)) }; }
    } catch { got = null; }
  }
  if (!got) {
    // Whole-file decoding starts at the first audio sample, omitting a leading empty MP4 edit.
    const x = await whole(file), start = t?.simple && t.pts[0] > 0 ? t.pts[0] : 0;
    if (seconds === Infinity) { if (from === start) return x; seconds = Math.max(0.01, start + x.duration - from); }
    got = { rate: RATE, from: start, channels: Array.from({ length: x.numberOfChannels }, (_, c) => x.getChannelData(c)) };
  }
  const out = new AudioBuffer({ length: Math.max(1, Math.round(seconds * RATE)), numberOfChannels: got.channels.length, sampleRate: RATE }), skip = Math.round((from - got.from) * RATE);
  got.channels.forEach((v, c) => { const cut = v.subarray(Math.max(0, skip), Math.max(0, skip + out.length)); if (cut.length) out.copyToChannel(cut, c, Math.max(0, -skip)); });
  return out;
}

const PEAKS = 200, PART = 30, waves = new WeakMap();
/** The loudest sample per 5 ms, for the drawing on the timeline. */
export async function waveOf(file, from, seconds) {
  if (seconds === Infinity) seconds = ((await openMp4(file))?.sound?.end ?? (await whole(file)).duration) - from;
  if (!waves.has(file)) waves.set(file, new Map());
  const parts = waves.get(file), out = new Float32Array(Math.max(1, Math.ceil(seconds * PEAKS))), first = Math.round(from * PEAKS);
  for (let n = Math.floor(from / PART); n * PART < from + seconds; n++) {
    if (!parts.has(n)) {                                               // the promise is kept at once, so nobody decodes a part twice
      const job = (async () => {
        const b = await soundOf(file, n * PART, PART), p = new Float32Array(PART * PEAKS), by = RATE / PEAKS;
        for (let c = 0; c < b.numberOfChannels; c++) { const v = b.getChannelData(c); for (let i = 0; i < v.length; i++) { const k = (i / by) | 0, x = Math.abs(v[i]); if (x > p[k]) p[k] = x; } }
        await breathe(); return p;
      })();
      job.catch(() => parts.delete(n)); parts.set(n, job);
    }
    const p = await parts.get(n), at = n * PART * PEAKS - first;
    for (let i = Math.max(0, -at); i < p.length && i + at < out.length; i++) out[i + at] = p[i];
  }
  return out;
}

const outlines = new WeakMap();
/** The outline of a long recording's sound: a third of a second out of every cell of the file, a coarse round first and
 *  then the cells between. Fills `out` (200 values a second from `from` on); every cell is read once per file. */
export async function sketchOf(file, long, from, out, { stop, wait, ready, keep }) {
  const CELLS = 256, cell = long / CELLS, seconds = out.length / PEAKS, first = Math.max(0, Math.floor(from / cell)), last = Math.min(CELLS - 1, Math.floor((from + seconds) / cell));
  if (!outlines.has(file)) outlines.set(file, new Map());
  const known = outlines.get(file), asked = known.asked ||= new Map();       // `asked`: cells that somebody is reading right now
  const fill = (n, span) => {
    const a = Math.max(0, Math.round((n * cell - from) * PEAKS)), b = Math.min(out.length, Math.round(((n + span) * cell - from) * PEAKS)), v = known.get(n);
    // A little up and down, so the outline looks like sound and not like steps; the height is what was measured.
    for (let i = a; i < b; i++) if (!keep((i - 1) / PEAKS, (i + 1) / PEAKS)) out[i] = v * (0.72 + 0.28 * Math.abs(Math.sin(i * 12.9898)));
  };
  let all = true; for (let n = first; n <= last && all; n++) all = known.has(n);
  if (all) { for (let n = first; n <= last; n++) fill(n, 1); ready(); return; }                 // after an edit nothing is read again
  for (const step of [8, 4, 2, 1]) {
    for (let n = first - (first % step); n <= last; n += step) {
      if (stop()) return;
      if (known.has(n)) { fill(n, step); continue; }
      while (wait()) { await new Promise(r => setTimeout(r, 400)); if (stop()) return; }
      if (!asked.has(n)) {
        const job = soundOf(file, Math.min(long - 0.35, (n + 0.5) * cell), 0.3).then(b => { let m = 0; for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) if (Math.abs(x) > m) m = Math.abs(x); known.set(n, m); });
        job.catch(() => {}).then(() => asked.delete(n)); asked.set(n, job);
      }
      await asked.get(n); fill(n, step);
      if (n % (step * 8) === 0) ready();
      await new Promise(r => setTimeout(r, 4));
    }
    ready();
  }
}

// ---- what is known about a file -----------------------------------------------------------

const near = v => { for (const f of [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 120, 144, 240]) if (Math.abs(v - f) / f < 0.0004) return f; return Math.round(v * 1000) / 1000; };

/** Pictures a second out of the times of pictures that were shown one after the other. Times come in whole milliseconds in some files, so
 *  the steps are counted over the whole stretch. 0 when there is too little to tell. */
export function rateOf(times) {
  const steps = []; for (let i = 1; i < times.length; i++) if (times[i] > times[i - 1] + 1e-4) steps.push(times[i] - times[i - 1]);
  if (steps.length < 6) return 0;
  const small = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 4)], long = steps.reduce((a, b) => a + b, 0), fps = steps.reduce((n, s) => n + Math.max(1, Math.round(s / small)), 0) / long;
  const known = [24, 25, 30, 48, 50, 60, 90, 120].find(f => Math.abs(fps - f) / f < 0.02);
  return known || (fps > 1 && fps <= 240 ? Math.round(fps * 100) / 100 : 0);
}
/** Plays half a second without sound and looks when each picture comes. A file that does not tell is taken as 60: a picture is
 *  then shown twice at worst, never left out. */
async function countPictures(v) {
  if (typeof v.requestVideoFrameCallback !== 'function') return 60;
  const times = []; let over = false;
  try {
    if (v.currentTime > 0) await new Promise(y => { v.onseeked = y; v.currentTime = 0; setTimeout(y, 1500); });
    await new Promise(y => {
      const next = (_, m) => { if (over) return; times.push(m.mediaTime); if (times.length > 40 || m.mediaTime - times[0] > 0.6) y(); else v.requestVideoFrameCallback(next); };
      v.requestVideoFrameCallback(next); v.onended = y; setTimeout(y, 2000); v.play().catch(y);
    });
  } catch { /* counted from what came */ }
  over = true; v.onended = null; v.pause();
  return rateOf(times) || 60;
}

/** { duration, hasVideo, hasAudio, width, height, fps, vcodec, acodec } */
export async function readInfo(file) {
  const m = await openMp4(file);
  if (m) {
    const { video: v, sound: s } = m, side = v?.turn % 180 !== 0;
    // Sound often runs a few milliseconds longer than the pictures; counting that would double the last picture.
    const long = Math.max(v?.end || 0, s?.end || 0), duration = v && long - v.end < 0.1 ? v.end : long;
    return { duration, hasVideo: !!v, hasAudio: !!s, width: v ? (side ? v.height : v.width) : 0, height: v ? (side ? v.width : v.height) : 0, fps: v ? near(v.n / v.length) : 0, vcodec: v?.name || '', acodec: s?.name || '' };
  }
  const url = URL.createObjectURL(file), v = document.createElement('video'), info = { duration: 0, hasVideo: false, hasAudio: false, width: 0, height: 0, fps: 0, vcodec: '', acodec: '' };
  try {
    v.muted = true; v.preload = 'auto';
    await new Promise((y, n) => { v.onloadeddata = y; v.onerror = () => n(new Error('This file cannot be read. An mp4 video works best.')); v.src = url; });
    if (!Number.isFinite(v.duration)) await new Promise(y => { v.onseeked = y; v.currentTime = 1e7; });     // some recorders leave the length out
    info.duration = Number.isFinite(v.duration) ? v.duration : v.currentTime;
    info.width = v.videoWidth; info.height = v.videoHeight; info.hasVideo = v.videoWidth > 0; info.fps = info.hasVideo ? await countPictures(v) : 0;
  } finally { v.onerror = null; v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  try { info.hasAudio = !info.hasVideo || (await whole(file)).length > 0; } catch {}
  return info;
}

// Track matrices can reflect as well as rotate. The first column gives the local x axis.
// A negative determinant reverses the local y axis. Native video already applies both.
function orientation(d, m) {
  const a = d.getInt32(m), b = d.getInt32(m+4), c = d.getInt32(m+12), e = d.getInt32(m+16);
  return { turn: (Math.round(Math.atan2(b, a) * 2 / Math.PI) * 90 + 360) % 360, reflect: a*e < b*c };
}
