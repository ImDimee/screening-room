// Alignment is an estimate. It never creates a word outside a measured sound interval.
const epsilon = 1e-8; // Decimal time subtraction can lose a fraction of a sample.
export function audibleSpans(start,end,silences) {
  const spans = [];
  let at = start;
  for (const gap of silences) {
    if (gap.start-at >= 0.06-epsilon) spans.push([at,Math.min(gap.start,end)]);
    at = Math.max(at,gap.end);
  }
  if (end-at >= 0.06-epsilon) spans.push([at,end]);
  return spans;
}

function distribute(text,spans,out) {
  if (typeof text !== 'string' || !text.trim()) throw Error('Enter the spoken words.');
  const tokens = text.trim().split(/\s+/u);
  if (tokens.some(t => t.length > 200)) throw Error('Separate long words with spaces.');
  if (!spans.length) throw Error('No sound under these words. Check the times.');
  const weight = tokens.map(t => Math.sqrt(Math.min(16,t.length))+(/[.!?,]$/.test(t) ? 0.6 : 0));
  let remaining = weight.reduce((sum,w) => sum+w,0);
  let duration = 0, capacity = 0;
  for (const [a,b] of spans) { duration += b-a; capacity += Math.floor((b-a+epsilon)/0.04); }
  if (capacity < tokens.length) throw Error('Too many words for this much sound. Check the times.');
  let from = 0;
  for (let i=0; i<spans.length && from<tokens.length; i++) {
    const [a,b] = spans[i], length = b-a, room = Math.floor((length+epsilon)/0.04);
    const aim = remaining*length/duration;
    capacity -= room;
    const minimum = Math.max(0,tokens.length-from-capacity,tokens.length-from >= spans.length-i ? 1 : 0);
    let to = from, sum = 0;
    while (to < tokens.length && to-from < room) {
      if (to-from >= minimum && sum+weight[to]*0.5 > aim) break;
      sum += weight[to++];
    }
    const spare = Math.max(0,length-0.04*(to-from));
    let time = a;
    for (let j=from; j<to; j++) {
      const end = j === to-1 ? b : time+0.04+spare*weight[j]/sum;
      out.push({text:tokens[j],start:time,end,measured:true});
      time = end;
    }
    remaining -= sum;
    duration -= length;
    from = to;
  }
}

export function fitWords(input,intervals) {
  if (!Array.isArray(intervals)) throw Error('Check the sound intervals.');
  const spans = [];
  for (const [a,b] of intervals) {
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a || a < (spans.at(-1)?.[0] ?? 0)) throw Error('Check the sound times.');
    if (spans.length && a <= spans.at(-1)[1]+1e-7) spans.at(-1)[1] = Math.max(b,spans.at(-1)[1]);
    else if (b-a >= 0.04-epsilon) spans.push([a,b]);
  }
  const out = [];
  if (typeof input === 'string') distribute(input,spans,out);
  else if (Array.isArray(input)) {
    let cursor = 0, previous = 0;
    for (const cue of input) {
      const start = cue.start ?? cue.from, end = cue.end ?? cue.to;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < previous-1e-6 || end <= start) throw Error('Use non-overlapping subtitle times.');
      previous = end;
      while (cursor < spans.length && spans[cursor][1] <= start) cursor++;
      const parts = [];
      for (let i=cursor; i<spans.length && spans[i][0] < end; i++) {
        const a = Math.max(start,spans[i][0]), b = Math.min(end,spans[i][1]);
        if (b-a >= 0.04-epsilon) parts.push([a,b]);
      }
      const clock = t => `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
      try { distribute(cue.text,parts,out); }
      catch (error) { throw Error(`${error.message} It is the line from ${clock(start)} to ${clock(end)}: "${String(cue.text ?? '').trim().slice(0,40)}".`); }
    }
  } else throw Error('Paste words or choose subtitles.');
  if (!out.length) throw Error('No words could be aligned.');
  return out;
}

// Each moveLine operation keys the seam and both linked pictures through the shared editor.
export function reactionMoves(moments,duration) {
  const moves = [];
  let ready = 0;
  for (const m of moments) {
    if (!Number.isFinite(m.start) || !Number.isFinite(m.db) || m.db < -8) continue;
    const at = Math.max(0,m.start-0.4), hold = m.db > -3 ? 2 : 1.25;
    if (at < ready || at+hold+0.8 > duration || moves.length >= 40) continue;
    moves.push({type:'moveLine',at,to:1270/1920,dur:0.4},{type:'moveLine',at:at+hold+0.4,to:0.5,dur:0.4});
    ready = at+hold+3.3;
  }
  return moves;
}
