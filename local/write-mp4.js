// Writes an mp4: H.264 pictures at a constant rate, AAC or Opus sound, the table of contents in front so it plays while it loads.
const RATE = 48000;

const u8 = (...v) => new Uint8Array(v), u16 = (...v) => new Uint8Array(v.flatMap(x => [x >> 8 & 255, x & 255]));
const u32s = v => { const b = new Uint8Array(4 * v.length), d = new DataView(b.buffer); v.forEach((x, i) => d.setUint32(4 * i, x < 0 ? x + 4294967296 : x)); return b; };
const u32 = (...v) => u32s(v);
const text = s => Uint8Array.from(s, c => c.charCodeAt(0));
function join(parts) { const b = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let at = 0; for (const p of parts) { b.set(p, at); at += p.length; } return b; }
const box = (type, ...parts) => { const inside = join(parts); return join([u32(inside.length + 8), text(type), inside]); };
const full = (type, version, flags, ...parts) => box(type, u32(version * 16777216 + flags), ...parts);
const MATRIX = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824);

/** Equal neighbours together: [[how many, value], …] */
function runs(list) { const out = []; for (const v of list) { const l = out.at(-1); if (l && l[1] === v) l[0]++; else out.push([1, v]); } return out; }

function sampleTables(samples, places, big) {                          // samples: sizes; places: { at, count } per stretch in the file
  const rows = []; places.forEach((p, i) => { if (rows.at(-1)?.[1] !== p.count) rows.push([i + 1, p.count]); });
  return [full('stsc', 0, 0, u32s([rows.length, ...rows.flatMap(r => [r[0], r[1], 1])])), full('stsz', 0, 0, u32(0, samples.length), u32s(samples)),
    big ? full('co64', 0, 0, u32(places.length), u32s(places.flatMap(p => [Math.floor(p.at / 4294967296), p.at % 4294967296]))) : full('stco', 0, 0, u32(places.length), u32s(places.map(p => p.at)))];
}
function descriptor(tag, ...parts) { const inside = join(parts); return join([u8(tag, 128, 128, 128, inside.length), inside]); }

/**
 * The same file written while it is being made, straight into `out` (a file the person chose), so nothing waits in memory:
 * pictures and sound go out in turns, the table of contents comes last.
 */
export class Mp4Stream {
  constructor(out, { fps, sound }) { Object.assign(this, { out, fps, sound, group: Math.max(1, Math.round(fps / 2)), front: null }); this.reset(); }
  reset() { this.at = 0; this.s = 0; this.waiting = []; this.chunks = []; this.vPlaces = []; this.sPlaces = []; this.work = Promise.resolve(); this.error = null; }
  async begin() {
    await this.work.catch(() => {}); this.reset();
    this.front = join([box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41')), u32(1), text('mdat'), u32(0, 16)]);
    await this.out.truncate(0); await this.out.write({ type: 'write', position: 0, data: this.front });
  }
  later(parts) {
    // The place is worked out now; by the time it is written, more may have been added behind it.
    const data = join(parts), position = this.front.length + this.at - data.length;
    this.work = this.work.then(() => this.out.write({ type: 'write', position, data }));
    this.work.catch(e => { this.error = e; });
  }
  put(list, places) { if (!list.length) return []; places.push({ at: this.at, count: list.length }); for (const d of list) this.at += d.length; return list; }
  add(chunk) { this.waiting.push(chunk.data); this.chunks.push({ size: chunk.data.length, n: chunk.n, key: chunk.key }); if (this.waiting.length >= this.group) this.flush(false); }
  flush(last) {
    const parts = [...this.put(this.waiting, this.vPlaces)]; this.waiting = [];
    if (this.sound) {
      const until = last ? this.sound.chunks.length : Math.min(this.sound.chunks.length, Math.ceil(this.chunks.length / this.fps * RATE / (this.sound.step || 1024)));
      parts.push(...this.put(this.sound.chunks.slice(this.s, until), this.sPlaces)); this.s = Math.max(this.s, until);
    }
    if (parts.length) this.later(parts);
  }
  async end({ width, height, description }) {
    this.flush(true); await this.work;
    const base = this.front.length, inside = this.at + 16;
    const moov = writeMp4({ width, height, fps: this.fps, video: { chunks: this.chunks, description }, sound: this.sound, done: { vPlaces: this.vPlaces, sPlaces: this.sPlaces, base, big: base + this.at > 4e9 } });
    await this.out.write({ type: 'write', position: base + this.at, data: moov });
    await this.out.write({ type: 'write', position: base - 8, data: u32(Math.floor(inside / 4294967296), inside % 4294967296) });
  }
}

/** video: { chunks: [{ data, n, key }], description }, sound: { chunks, description, delay, length } or null. With `done` only the table of contents. */
export function writeMp4({ width, height, fps, video, sound, done = null }) {
  const scale = Math.round(fps * 1000), step = 1000, total = video.chunks.length, length = Math.round(total / fps * RATE);
  // Pictures may come out of the encoder in another order than they are shown.
  const late = video.chunks.reduce((m, c, i) => Math.max(m, i - c.n), 0), offsets = video.chunks.map((c, i) => (c.n - i + late) * step);

  // Half a second of pictures, half a second of sound, and so on.
  const data = [], vPlaces = [], sPlaces = [], group = Math.max(1, Math.round(fps / 2)); let at = 0, s = 0;
  const put = (list, places) => { if (!list.length) return; places.push({ at, count: list.length }); for (const d of list) { data.push(d); at += d.length; } };
  if (done) { vPlaces.push(...done.vPlaces); sPlaces.push(...done.sPlaces); }
  else for (let i = 0; i < total; i += group) {
    put(video.chunks.slice(i, i + group).map(c => c.data), vPlaces);
    if (sound) { const last = i + group >= total, until = last ? sound.chunks.length : Math.min(sound.chunks.length, Math.ceil((i + group) / fps * RATE / (sound.step || 1024))); put(sound.chunks.slice(s, until), sPlaces); s = Math.max(s, until); }
  }

  const head = (id, vol, w, h) => full('tkhd', 0, 3, u32(0, 0, id, 0, length, 0, 0), u16(0, 0, vol, 0), MATRIX, u32(w * 65536, h * 65536));
  const edit = from => box('edts', full('elst', 0, 0, u32(1, length, from, 65536)));
  const media = (kind, name, ts, dur, own, stbl) => box('mdia', full('mdhd', 0, 0, u32(0, 0, ts, dur), u16(0x55c4, 0)), full('hdlr', 0, 0, u32(0), text(kind), u32(0, 0, 0), text(name), u8(0)),
    box('minf', own, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), box('stbl', ...stbl)));
  const build = (base, big) => {
    const move = list => list.map(p => ({ at: p.at + base, count: p.count })), tracks = [];
    const entry = box('avc1', u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 65535), box('avcC', video.description), box('colr', text('nclx'), u16(1, 1, 1), u8(0)), box('pasp', u32(1, 1)));
    const keys = video.chunks.flatMap((c, i) => (c.key ? [i + 1] : [])), shown = runs(offsets);
    tracks.push(box('trak', head(1, 0, width, height), edit(late * step), media('vide', 'Video', scale, total * step, full('vmhd', 0, 1, u16(0, 0, 0, 0)), [
      full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, u32(1, total, step)), ...(late ? [full('ctts', 0, 0, u32s([shown.length, ...shown.flat()]))] : []), full('stss', 0, 0, u32s([keys.length, ...keys])),
      ...sampleTables(video.chunks.map(c => c.size ?? c.data.length), move(vPlaces), big)])));
    if (sound) {
      const step = sound.step || 1024, n = sound.chunks.length, most = sound.chunks.reduce((m, c) => Math.max(m, c.length), 0);
      const esds = full('esds', 0, 0, descriptor(3, u16(2), u8(0), descriptor(4, u8(0x40, 0x15, most >> 16 & 255, most >> 8 & 255, most & 255), u32(192000, 192000), descriptor(5, sound.description)), descriptor(6, u8(2))));
      // OpusHead is little endian, dOps uses network byte order. Stereo mapping family 0.
      const opus = sound.codec === 'opus';
      const config = opus ? box('dOps', u8(0, 2), u16(sound.delay), u32(RATE), u16(0), u8(0)) : esds;
      tracks.push(box('trak', head(2, 256, 0, 0), edit(opus ? 0 : sound.delay), media('soun', 'Sound', RATE, n * step, full('smhd', 0, 0, u32(0)), [
        full('stsd', 0, 0, u32(1), box(opus ? 'Opus' : 'mp4a', u32(0), u16(0, 1), u32(0, 0), u16(2, 16, 0, 0), u32(RATE * 65536), config)), full('stts', 0, 0, u32(1, n, step)),
        ...sampleTables(sound.chunks.map(c => c.length), move(sPlaces), big)])));
    }
    return box('moov', full('mvhd', 0, 0, u32(0, 0, RATE, length, 65536), u16(256, 0), u32(0, 0), MATRIX, u32(0, 0, 0, 0, 0, 0, 3)), ...tracks);
  };
  if (done) return build(done.base, done.big);
  const type = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41')), big = at > 4e9;
  const front = type.length + build(0, big).length + (big ? 16 : 8);
  const mdat = big ? join([u32(1), text('mdat'), u32(Math.floor((at + 16) / 4294967296), (at + 16) % 4294967296)]) : join([u32(at + 8), text('mdat')]);
  return new Blob([type, build(front, big), mdat, ...data], { type: 'video/mp4' });
}
