import { openMp4, decodeAac } from '../local/video-file.js';
import { meterWorker } from './meter.js';
import { proposeCuts, validateRange, validatePauses, cutOps, keepPieces } from './proposals.js';

// Read only the packets for one part. Never fall back to decoding a whole long movie.
async function* packets(file,t,start,end,signal) {
  if (!t?.simple || !t.codec || !t.n || typeof AudioDecoder === 'undefined')
    throw Error(`To time words for ${file.name || 'this file'}, use an MP4 with AAC sound or add captions by hand.`);
  if (t.channels > 2) throw Error('Choose mono or stereo sound.');
  let next = 0, offset = -1, bytes = new Uint8Array(0);
  async function get(i) {
    signal?.throwIfAborted();
    const pos = t.pos[i], size = t.size[i];
    if (pos < 0 || size > 1048576 || pos+size > file.size) throw Error('Incomplete sound packet.');
    if (pos < offset || pos+size > offset+bytes.length) {
      offset = pos;
      bytes = new Uint8Array(await file.slice(pos,pos+1048576).arrayBuffer());
    }
    return bytes.subarray(pos-offset,pos-offset+size);
  }
  let from = Math.max(start,t.pts[0]);
  end = Math.min(end,t.end);
  while (next+1 < t.n && t.pts[next+1] <= from) next++;
  while (from < end-0.00001) {
    const to = Math.min(from+6,end), a = Math.max(0,next-4);
    while (next < t.n && t.pts[next] < to) next++;
    if (next <= a || next-a > 4096) throw Error('Cannot read the sound timing.');
    const data = await decodeAac(t,get,a,Math.min(t.n,next+1),t.pts[a]);
    const begin = Math.round((from-data.from)*data.rate), length = Math.round((to-from)*data.rate);
    if (begin < 0 || begin+length > data.channels[0].length+1) throw Error('The sound is incomplete.');
    yield {from,rate:data.rate,channels:data.channels.map(v => v.slice(begin,begin+length))};
    from = to;
    if (next) next--;
  }
}

async function* wave(file,start,end,signal) {
  const view = async (pos,n) => new DataView(await file.slice(pos,pos+n).arrayBuffer());
  const head = await view(0,12);
  if (head.byteLength !== 12 || head.getUint32(0) !== 0x52494646 || head.getUint32(8) !== 0x57415645)
    throw Error('Use an MP4 with AAC sound or a WAV file.');
  let rate, count, bytes, kind;
  for (let p = 12,k = 0; p+8 <= file.size && k < 256; k++) {
    const h = await view(p,8), id = h.getUint32(0), n = h.getUint32(4,true);
    p += 8;
    if (id === 0x666d7420 && n >= 16) {
      const f = await view(p,16);
      kind = f.getUint16(0,true); count = f.getUint16(2,true);
      rate = f.getUint32(4,true); bytes = f.getUint16(14,true)/8;
      if (!([1,2].includes(count) && rate >= 8000 && rate <= 96000 &&
          (kind === 1 && [2,3,4].includes(bytes) || kind === 3 && bytes === 4))) break;
    }
    if (id === 0x64617461 && rate) {
      const stride = count*bytes, last = Math.min(Math.floor(n/stride),Math.round(end*rate));
      if (p+n > file.size) throw Error('The WAV file ends too early.');
      for (let i = Math.round(start*rate); i < last; i += 3*rate) {
        signal?.throwIfAborted();
        const frames = Math.min(last-i,3*rate), v = await view(p+i*stride,frames*stride);
        const channels = Array.from({length:count},() => new Float32Array(frames));
        let j = 0;
        for (let f = 0; f < frames; f++) for (let c = 0; c < count; c++,j+=bytes) {
          channels[c][f] = kind === 3 ? v.getFloat32(j,true) : bytes === 2 ? v.getInt16(j,true)/32768 :
            bytes === 3 ? (v.getUint16(j,true)+65536*v.getInt8(j+2))/8388608 : v.getInt32(j,true)/2147483648;
        }
        yield {from:i/rate,rate,channels};
      }
      return;
    }
    p += n+(n%2);
  }
  throw Error('Use a 16, 24 or 32 bit mono or stereo WAV file.');
}

export async function analyzeAudio({file,start=0,end,words=[]},options={}) {
  const {signal,onProgress,thresholdDb=-48,minPause=0.55,keepPause=0.24} = options;
  validateRange(start,end);
  validatePauses(minPause,keepPause);
  if (!Number.isFinite(thresholdDb) || thresholdDb < -90 || thresholdDb > -30) throw Error('Choose a quiet level between -90 and -30 dB.');
  signal?.throwIfAborted();
  const mp4 = await openMp4(file);
  const parts = mp4 ? packets(file,mp4.sound,start,end,signal) : wave(file,start,end,signal);
  const worker = meterWorker(signal);
  let origin, rate, duration = 0;
  try {
    for await (const part of parts) {
      signal?.throwIfAborted();
      if (!rate) {
        origin = part.from; rate = part.rate;
        await worker.send({init:[rate,thresholdDb,minPause]});
      }
      if (rate !== part.rate || Math.abs(part.from-origin-duration) > 0.001) throw Error('The sound timing changed.');
      duration += part.channels[0].length/rate;
      options.onSamples?.(part.channels,part.rate);
      await worker.send({channels:part.channels});
      onProgress?.(Math.min(0.999,duration/(end-start)));
    }
    if (!duration) throw Error('No sound in this selection.');
    const result = await worker.send({finish:true});
    for (const list of [result.silences,result.moments]) for (const item of list) {
      item.start += origin; item.end += origin;
    }
    result.audioStart = origin;
    result.audioEnd = origin+duration;
    result.cuts = proposeCuts(result.silences,words,origin,origin+duration,{minPause,keepPause});
    onProgress?.(1);
    signal?.throwIfAborted();
    return result;
  } finally { worker.stop(); }
}

export async function cutSilences(clip,file,options={}) {
  const speed = clip.speed ?? clip.rate ?? 1, start = clip.in ?? 0;
  if (!(speed > 0 && speed <= 10 && Number.isFinite(clip.start) && clip.start >= 0)) throw Error('Choose a clip with sound.');
  const result = await analyzeAudio({file,start,end:start+clip.dur*speed,words:options.words},options);
  const map = t => clip.start+(t-start)/speed;
  const mapped = result.cuts.map(c => ({start:map(c.start),end:map(c.end)}));
  const ops = cutOps(keepPieces(mapped,clip.start,clip.start+clip.dur,options.fps));
  return {...result,ops};
}
