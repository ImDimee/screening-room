// What another program (an AI assistant, say) changed, in plain words: compares the project before and after.
import { shortTime } from './ui.js';

const KINDS = { text: 'a caption', audio: 'a sound', image: 'a picture', video: 'a video', fx: 'an effect' };
const clipsOf = raw => new Map(raw.tracks.flatMap(t => (t.clips || []).map(c => [String(c.id), { c, row: t.id }])));
const base = id => id.replace(/~\d+$/, '');
const start = c => c.start ?? c.at ?? 0;

/** -> { ids: the clips that are new or different, say: "cut at 0:08 and added a caption at 0:09" }, or null when nothing differs. */
export function changesBetween(was, now) {
  const a = clipsOf(was), b = clipsOf(now), ids = [], acts = [];
  const cutFrom = new Set();
  for (const [id, { c }] of b) if (!a.has(id)) {
    const old = a.get(base(id));
    ids.push(id);
    if (old && old.c.type === c.type && old.c.src === c.src && old.c.text === c.text) { cutFrom.add(base(id)); acts.push([start(c), `cut at ${shortTime(start(c))}`]); }
    else acts.push([start(c), `added ${KINDS[c.type] || 'a clip'} at ${shortTime(start(c))}`]);
  }
  for (const [id, { c }] of a) if (!b.has(id)) acts.push([start(c), `removed ${KINDS[c.type] || 'a clip'} at ${shortTime(start(c))}`]);
  for (const [id, { c, row }] of b) {
    const old = a.get(id);
    if (!old || (JSON.stringify(old.c) === JSON.stringify(c) && old.row === row)) continue;
    if (cutFrom.has(base(id))) continue;                       // the first piece of a cut clip is only shorter
    ids.push(id);
    const what = (KINDS[c.type] || 'a clip').replace(/^an? /, 'the '), t = shortTime(start(c)), same = k => JSON.stringify(old.c[k]) === JSON.stringify(c[k]);
    acts.push([start(c), !same('text') ? `changed the caption at ${t}` : !same('dur') || !same('in') ? `trimmed ${what} at ${t}` : start(old.c) !== start(c) || old.row !== row ? `moved ${what} to ${t}`
      : !same('gain') || !same('fadeIn') || !same('fadeOut') ? `changed the sound at ${t}` : `changed ${what} at ${t}`]);
  }
  const rows = raw => JSON.stringify(raw.tracks.map(t => [t.id, !!t.muted, !!t.hidden, t.gain ?? 0]));
  if (!acts.length && was.title !== now.title) acts.push([0, 'renamed the project']);
  if (!acts.length && rows(was) !== rows(now)) acts.push([0, 'changed a row']);
  if (!acts.length) return JSON.stringify(was) === JSON.stringify(now) ? null : { ids, say: 'changed the project' };
  const said = [...new Set(acts.sort((x, y) => x[0] - y[0]).map(x => x[1]))];
  return { ids, say: said.length < 3 ? said.join(' and ') : `made ${said.length} changes, the first at ${shortTime(acts[0][0])}` };
}
