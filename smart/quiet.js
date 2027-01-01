import { analyzeAudio } from './audio.js';

// Public times are seconds. Keep the sound-only result separate so Fight can
// leave events in the game alone even when the speaker is taking a breath.
const acoustic = new WeakMap();
export function fightGaps(quiet) {
  return acoustic.get(quiet) ?? quiet;
}

function soundRuns(pcm, rate) {
  if (!Number.isFinite(rate) || rate < 1000) throw Error('Check the sound sample rate.');
  const step = Math.round(rate / 100), levels = [];
  let peak = 0;
  for (let i = 0; i < pcm.length; i += step) {
    const stop = Math.min(i + step, pcm.length);
    let power = 0, top = 0;
    for (let j = i; j < stop; j++) {
      const value = pcm[j];
      if (!Number.isFinite(value)) throw Error('The sound could not be read.');
      power += value * value;
      top = Math.max(top, Math.abs(value));
    }
    const level = Math.max(Math.sqrt(power / (stop - i)), top / 5);
    levels.push(level);
    peak = Math.max(peak, level);
  }
  // Do not turn a quiet recording into one long pause. Both an absolute
  // ceiling and headroom below the speaker are required without a transcript.
  const threshold = Math.min(0.004, peak * 0.025);
  const runs = [];
  let left = 0;
  for (let i = 0; i <= levels.length; i++) {
    if (i < levels.length && levels[i] <= threshold) continue;
    if (i > left) runs.push([left * step / rate, Math.min(i * step, pcm.length) / rate]);
    left = i + 1;
  }
  return runs;
}

// The streaming decoder already measures sound. It can reuse the word
// protection without keeping another copy of a long recording.
export function protectedPauses(runs, start, end, words = [], options = {}) {
  const min = options.minPause ?? 0.6, pad = Math.max(0.1, (options.keepPause ?? 0.2) / 2);
  if (!Number.isFinite(min) || min <= 0 || !Number.isFinite(pad) || pad < 0)
    throw Error('Check how much of each pause to keep.');
  const speech = [];
  for (const w of words) {
    if (!Number.isFinite(w?.start) || !Number.isFinite(w.end) || w.end < w.start)
      throw Error('Check the times on the spoken words.');
    if (w.end >= start && w.start <= end) speech.push(w);
  }
  speech.sort((a,b) => a.start - b.start);
  const gaps = [];
  let edge = start;
  for (const w of speech) {
    if (w.start > edge) gaps.push([edge, w.start]);
    edge = Math.max(edge, w.end);
  }
  if (edge < end) gaps.push([edge, end]);
  const result = [], sound = [];
  let i = 0;
  function append(list, a, b) {
    if (b - a < min - 1e-8) return;
    const left = a <= start ? start : a + pad, right = b >= end ? end : b - pad;
    if (right - left >= 0.08 && right - left < end - start - 1e-8)
      list.push({start:left, end:right});
  }
  for (const [a,b] of gaps) {
    // Only trust word gaps bracketed by speech. At the edges an incomplete
    // transcript must never discard an untranscribed beginning or ending.
    const between = (a > start && b < end) || (options.completeTranscript && speech.length);
    if (between) append(result, a, b);
    while (i < runs.length && runs[i][1] <= a) i++;
    for (let j = i; j < runs.length && runs[j][0] < b; j++) {
      const l = Math.max(a, runs[j][0]), r = Math.min(b, runs[j][1]);
      append(sound, l, r);
      if (!between) append(result, l, r);
    }
  }
  acoustic.set(result, sound);
  return result;
}

export function quietParts(pcm, rate, options = {}) {
  const hasSound = !!pcm?.length;
  const runs = hasSound ? soundRuns(pcm, rate) : [];
  const duration = hasSound ? pcm.length / rate : options.duration;
  if (!Number.isFinite(duration) || duration <= 0) return [];
  return protectedPauses(runs, 0, duration, options.words, options);
}

// Round inwards. Do not leave a flash between cuts or eat the last picture.
export function safePauses(quiet, duration, fps = 30, words = [], whole = []) {
  const cuts = [], minimum = Math.ceil(0.3 * fps) + 1;
  const last = Math.floor(duration * fps + 1e-7);
  let cursor = 0;
  for (const q of quiet) {
    if (!Number.isFinite(q?.start) || !Number.isFinite(q.end) || q.start < 0 ||
        q.end > duration + 0.001 || q.end <= q.start)
      throw Error('Check the times of the quiet parts.');
    let a = Math.ceil(q.start * fps - 1e-7), b = Math.floor(q.end * fps + 1e-7);
    if (a || cursor) a = Math.max(a, cursor + minimum);
    if (b < last || !a) b = Math.min(b, last - minimum);
    const length = b - a;
    // An edge inside a filler moves to the filler's outer end: it stays whole, and the pause beside it still goes.
    for (const w of whole) {
      if (w.start < a / fps && a / fps < w.end) a = Math.max(a, Math.ceil(w.end * fps - 1e-7));
    }
    for (const w of [...whole].reverse()) {
      if (w.start < b / fps && b / fps < w.end) b = Math.min(b, Math.floor(w.start * fps + 1e-7));
    }
    if (b < last) b = Math.min(b, last - minimum);
    if (b - a < Math.min(0.08 * fps, length)) continue; // A filler took nearly all of it.
    if (b <= a || (!a && b >= last - minimum && q.end >= duration - 0.001)) continue;
    if (words.some(w => w.start < b / fps && w.end > a / fps)) continue;
    // Words that overlap each other can still leave an edge inside one. Then nothing is cut here.
    if (whole.some(w =>
        (w.start < a / fps && a / fps < w.end) || (w.start < b / fps && b / fps < w.end))) continue;
    cuts.push([a / fps,b / fps]);
    cursor = b;
  }
  return cuts;
}

export async function quietForClips(editor, { words = [], signal, onProgress } = {}) {
  const quiet = [], sound = [], clips = editor.mainClips();
  const snapshot = JSON.stringify(clips);
  const project = editor.project?.() ?? {};
  const tracks = (project.comp ?? project.raw ?? project).tracks ?? [];
  const other = tracks.filter(t => !t.muted).flatMap(t => t.clips)
    .filter(c => !c.muted && (c.type === 'audio' || (c.type === 'video' && c.audio !== false)));
  for (const [index, clip] of clips.entries()) {
    signal?.throwIfAborted();
    if (editor.info(clip.src)?.hasAudio === false) continue;
    const file = editor.file(clip.src);
    if (!file) throw Error('Open the video file again to check its sound.');
    const speed = clip.speed ?? 1, start = clip.in ?? 0;
    const measured = await analyzeAudio({file, start, end:start + speed * clip.dur}, {
      signal, minPause:Math.max(0.1, 0.6 * speed), keepPause:Math.min(0.24, 0.6 * speed),
      onProgress:f => onProgress?.((index + f) / clips.length)
    });
    const time = t => clip.start + (t - start) / speed;
    const runs = measured.silences.map(q => [time(q.start), time(q.end)]);
    const a = Math.max(clip.start, time(measured.audioStart));
    const b = Math.min(clip.start + clip.dur, time(measured.audioEnd));
    const gaps = protectedPauses(runs, a, b, words);
    const clear = q => !other.some(c => c.id !== clip.id && c.start < q.end && c.start + c.dur > q.start);
    quiet.push(...gaps.filter(clear));
    sound.push(...fightGaps(gaps).filter(clear));
  }
  if (snapshot !== JSON.stringify(editor.mainClips())) throw Error('The video changed. Try again.');
  acoustic.set(quiet, sound);
  return quiet;
}

export async function cutQuiet(editor, quiet) {
  const before = editor.duration();
  const ranges = safePauses(quiet, before, editor.size?.()?.fps ?? 30);
  if (!ranges.length) return {ok:true, seconds:0, summary:'No clear pauses to cut.'};
  const change = await editor.edit([{type:'cutRanges',ranges}], {by:'Quiet parts',label:'Cut the quiet parts'});
  if (!change.ok) return change;
  const seconds = Math.max(0, before - editor.duration());
  return {...change, seconds, summary:'Cut ' + seconds.toFixed(2) + ' seconds. Undo brings them back.'};
}
