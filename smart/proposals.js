const between = (x,a,b) => Number.isFinite(x) && x >= a && x <= b;
export function validateRange(start,end) {
  if (!between(start,0,Number.MAX_SAFE_INTEGER) || !Number.isFinite(end) || end <= start) throw Error('Check the start and end times.');
}
export function validatePauses(minPause,keepPause) {
  if (!between(minPause,0.1,60) || !between(keepPause,0,minPause)) throw Error('Keep less than the pause length.');
}
function sorted(items) {
  if (!Array.isArray(items)) throw Error('Provide timed words or sounds.');
  let last = -1;
  for (const item of items) {
    validateRange(item?.start,item?.end);
    if (item.start < last) throw Error('Put the times in order.');
    last = item.start;
  }
}

export function proposeCuts(silences,words,start,end,{minPause,keepPause}) {
  validateRange(start,end);
  validatePauses(minPause,keepPause);
  sorted(silences); sorted(words);
  // Only shorten internal quiet stretches. Never remove a whole selection or
  // a syllable marked as speech, even if it falls below the acoustic threshold.
  const cuts = [], pad = Math.max(0.10,keepPause/2);
  let index = 0, previous = -1;
  for (const gap of silences) {
    if (gap.start < previous) throw Error('Silences overlap.');
    previous = gap.end;
    if (gap.start <= start+0.001 || gap.end >= end-0.001) continue;
    let left = gap.start;
    function add(right) {
      if (right-left >= Math.max(minPause,2*pad+0.08)-1e-8) cuts.push({start:left+pad,end:right-pad});
    }
    while (index < words.length && words[index].end <= left) index++;
    for (let j = index; j < words.length && words[j].start < gap.end; j++) {
      add(words[j].start);
      left = Math.max(left,words[j].end);
    }
    add(gap.end);
  }
  return keepPieces(cuts,start,end);
}

// Never expand a cut into a word. Retain enough of the quiet shoulder for the
// shortest surviving piece to be at least 300 ms even after frame rounding.
// Run in source time for standalone analysis and again in timeline time after
// speed conversion, using each existing edit as a hard boundary.
export function keepPieces(cuts,start,end,fps=24) {
  const safe = [];
  const margin = 0.30+1/(Number.isFinite(fps) && fps > 0 ? fps : 24);
  let left = start;
  for (const cut of cuts) {
    const a = Math.max(cut.start,left+margin), b = Math.min(cut.end,end-margin);
    if (b-a < 0.08-1e-8) continue;
    safe.push({start:a,end:b});
    left = b;
  }
  return safe;
}

export function cutOps(cuts) {
  if (cuts.length > 2000) throw Error('Select a shorter section to cut fewer than 2,001 pauses.');
  return cuts.length ? [{type:'cutRanges',ranges:cuts.map(c => [c.start,c.end])}] : [];
}

export function makeCaptions(words,{mode='group',maxWords=4,maxChars=24,safeMargin=0.12,style='plain'}={}) {
  sorted(words);
  if (!['group','word'].includes(mode) || !Number.isInteger(maxWords) || !between(maxWords,1,12) ||
      !Number.isInteger(maxChars) || !between(maxChars,1,100) || !between(safeMargin,1/9,0.4) ||
      !['plain','bold','white-bar','moving-line'].includes(style)) throw Error('Check the caption settings.');
  const result = [];
  let group;
  for (const w of words) {
    if (typeof w.text !== 'string' || !w.text.trim() || w.text.length > 500) throw Error('Check the caption words.');
    const text = w.text.trim(), word = {text,start:w.start,end:w.end};
    if (!group || mode === 'word' || (w.measured && w.start > group.end+1e-7) ||
        group.words.length >= Math.min(maxWords,style === 'moving-line' ? 7 : 3) ||
        group.text.length+1+text.length > maxChars || w.start-group.end >= 0.1 || /[.!?]$/.test(group.text)) {
      if (group && w.start === group.start) throw Error('Separate words with identical start times.');
      if (group && !w.measured && w.start-group.end < 0.1) group.end = w.start;
      group = {start:w.start,end:w.end,text,words:[word],safeMargin,style};
      result.push(group);
    } else {
      group.text += ' '+text;
      group.end = Math.max(group.end,w.end);
      group.words.push(word);
    }
  }
  // A long overlapping word may still be sounding when a later word ends.
  let through = 0;
  for (let i = 0; i < result.length; i++) {
    const item = result[i];
    for (const w of item.words) through = Math.max(through,w.end);
    item.end = Math.min(result[i+1]?.start ?? Infinity,Math.max(item.end,through));
    for (const w of item.words) w.end = Math.min(w.end,item.end);
  }
  return result;
}

export function suggestZooms(words,moments) {
  sorted(words); sorted(moments);
  const hits = [];
  let i = 0;
  for (const m of moments) {
    if (!between(m.db,-22,24)) continue;
    while (i < words.length && words[i].end < m.start-0.12) i++;
    const word = words[i]?.start <= m.end+0.12 ? words[i] : null;
    const strong = word && /[!?]$/.test(word.text);
    if (!word && m.db < -8) continue;
    const time = Math.max(0,(word?.start ?? m.start)-0.06);
    if (hits.length && time-hits.at(-1).time < 2.5) continue;
    hits.push({time,length:strong ? 0.85 : 0.55,strength:strong ? 1.15 : 1.08});
  }
  return hits;
}

export function proposeLevels(clips,{targetLufs=-14,peakDb=-1,musicBelow=15,effectBelow=8}={}) {
  if (targetLufs !== -14 || peakDb !== -1 || !between(musicBelow,9,30) || !between(effectBelow,6,30))
    throw Error('Check the sound settings.');
  const seen = new Set();
  const entries = clips.map(({id,role,lufs,peakDb:peak}) => {
    if (typeof id !== 'string' || !id || seen.has(id) || !['voice','music','effect','mix'].includes(role) ||
        !(lufs === null || between(lufs,-100,40)) || !(peak === null || between(peak,-400,40))) throw Error('Check the measured sound levels.');
    seen.add(id);
    return {id,role,lufs,peakDb:peak};
  });
  const cap = x => x.peakDb == null ? 0 : Math.min(24,peakDb-0.5-x.peakDb);
  let voice = targetLufs;
  for (const x of entries) if (x.role === 'voice' && x.lufs !== null) voice = Math.min(voice,x.lufs+cap(x));
  const proposed = entries.map(x => {
    const target = x.role === 'music' ? voice-musicBelow : x.role === 'effect' ? voice-effectBelow : targetLufs;
    const gain = Math.min(cap(x),x.lufs === null ? 0 : target-x.lufs);
    return {...x,gainDb:Math.max(-60,Math.floor(gain*100)/100)};
  });
  return {clips:proposed,targetLufs,peakDb};
}
