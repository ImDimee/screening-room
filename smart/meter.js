import { makeWorker } from '../core/worker.js';
// Closed over no page data. The same function runs in the worker and in the tests.
export function createMeter(rate, thresholdDb, minPause) {
  const db = x => x > 0 ? 20 * Math.log10(x) : null;
  const threshold = 10 ** (thresholdDb / 20);
  const blocks = [], ring = [], silences = [], moments = [];
  let frames = 0, peak = 0, windowPeak = 0, quiet = null, energy = 0;
  let last = 0, hopPeak = 0, baseline = 0, states;
  // BS.1770 K weighting. Second stage has an unscaled numerator.
  function filter(f, q, shelf) {
    const k = Math.tan(Math.PI * f / rate), d = 1 + k/q + k*k;
    const v = 10 ** (3.999843853973347/20), b = v ** 0.4996667741545416;
    const b0 = shelf ? (v + b*k/q + k*k)/d : 1;
    const b1 = shelf ? 2*(k*k-v)/d : -2;
    const b2 = shelf ? (v-b*k/q+k*k)/d : 1;
    const a1 = 2*(k*k-1)/d, a2 = (1-k/q+k*k)/d;
    let s = 0, t = 0;
    return x => {
      const y = b0*x + s;
      s = b1*x - a1*y + t;
      t = b2*x - a2*y;
      return y;
    };
  }
  function channel() {
    const high = filter(1681.974450955533, 0.7071752369554196, true);
    const low = filter(38.13547087602444, 0.5003270373238773, false);
    let a = 0, b = 0, c = 0;
    return x => {
      const y = low(high(x));
      energy += y*y;
      const amplitude = Math.abs(x);
      windowPeak = Math.max(windowPeak, amplitude);
      peak = Math.max(peak, amplitude);
      // Estimate inter-sample peaks at quarter-sample intervals near extrema.
      if ((b-a)*(c-b) <= 0 || (c-b)*(x-c) <= 0) {
        const p = (c-a)*0.5, q = a-2.5*b+2*c-0.5*x, r = 0.5*(x-a)+1.5*(b-c);
        for (let t = 0.25; t < 1; t += 0.25) peak = Math.max(peak, Math.abs(b+t*(p+t*(q+t*r))));
      }
      a = b; b = c; c = x;
    };
  }
  function endQuiet(end) {
    if (quiet !== null && end - quiet >= minPause - 1e-8) silences.push({start: quiet, end});
    quiet = null;
  }
  const step = Math.round(rate/100);
  function push(channels) {
    states ??= channels.map(channel);
    if (!channels.length || channels.length > 2 || channels.length !== states.length ||
        channels.some(v => v.length !== channels[0].length)) throw Error('Use mono or stereo sound.');
    for (let i = 0; i < channels[0].length; i++) {
      for (let c = 0; c < states.length; c++) states[c](channels[c][i]);
      if (++frames % step) continue;
      const from = (frames-step)/rate;
      if (windowPeak <= threshold) quiet ??= from;
      else endQuiet(from);
      hopPeak = Math.max(windowPeak, hopPeak);
      windowPeak = 0;
      if (frames % (10*step)) continue;
      const power = energy/(10*step);
      ring.push(power);
      if (ring.length > 4) ring.shift();
      if (ring.length === 4) {
        const mean = (ring[0]+ring[1]+ring[2]+ring[3])/4;
        if (mean > 10 ** ((-70+0.691)/10)) blocks.push(mean);
      }
      const now = frames/rate;
      if (hopPeak > 0.08 && power > Math.max(0.0001,baseline*4) && now-last >= 0.6) {
        moments.push({start: now-10*step/rate, end:now, db:db(hopPeak)});
        last = now;
      }
      baseline = 0.9*baseline + 0.1*power;
      energy = hopPeak = 0;
    }
  }
  function finish() {
    if (!Number.isFinite(energy+peak)) throw Error('Could not measure this sound.');
    endQuiet((frames-frames%step)/rate);
    const gate = blocks.reduce((s,x) => s+x,0)/(10*blocks.length);
    let sum = 0, count = 0;
    for (const x of blocks) if (x >= gate) {sum += x; count++;}
    return {silences,moments,lufs:count ? -0.691+10*Math.log10(sum/count) : null,peakDb:db(peak)};
  }
  return {push,finish};
}

function work() {
  let meter;
  self.onmessage = ({data}) => {
    try {
      if (data.init) meter = createMeter(...data.init);
      if (data.channels) meter.push(data.channels);
      self.postMessage(data.finish ? meter.finish() : true);
    } catch { self.postMessage({error:true}); }
  };
}

export function meterWorker(signal) {
  const worker = makeWorker(createMeter.toString()+'\n('+work.toString()+')();');
  let rejectPending;
  function stop() {
    worker.terminate();
    signal?.removeEventListener('abort',stop);
    rejectPending?.(signal?.reason ?? Error('Stopped.'));
  }
  signal?.addEventListener('abort',stop,{once:true});
  function send(data) {
    return new Promise((resolve,reject) => {
      signal?.throwIfAborted();
      rejectPending = reject;
      worker.onerror = () => reject(Error('This browser could not start the sound check.'));
      worker.onmessage = e => {
        rejectPending = null;
        if (e.data.error) reject(Error('Use a file with clear mono or stereo sound.'));
        else resolve(e.data);
      };
      worker.postMessage(data,data.channels?.map(x => x.buffer) ?? []);
    });
  }
  return {send,stop};
}
