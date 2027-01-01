// Captions, and sounds or texts somebody tied to the video, stay with the pictures they belong to. When a piece of the video is moved,
// trimmed, played faster or taken away, this puts them where that same moment of the recording is now. Music and everything that is not
// tied stays alone. One place for all of these edits, in the same undo step. No DOM and no Node.
import { normalizeTimeline } from './comp.js';
import { cutHead, cutTail } from './edit.js';

const num = v => typeof v === 'number' && Number.isFinite(v), r6 = v => Math.round(v * 1e6) / 1e6, r3 = v => Math.round(v * 1e3) / 1e3, HAIR = 1e-3;

/** Captions go along by themselves; any text or sound can be tied (`on: 'video'`) or let go (`on: null`), see the edit 'tie'. */
export const goesAlong = c => (c?.type === 'text' || c?.type === 'audio') && (c.on === 'video' || (c.on === undefined && c.part === 'caption'));

const isNote = m => !!m && typeof m === 'object' && num(m.t) && !!m.name;

/** Every piece of the video itself: id -> where it stands and which stretch of its file it shows. */
function pieces(raw, comp) {
  const isMain = t => !t.isAudio && t.clips.some(c => c.type === 'video' && byId.get(c.id)?.part !== 'face'), byId = new Map(raw.tracks.flatMap(t => t.clips || []).map(c => [String(c.id), c])), row = comp.tracks.find(isMain);
  return new Map((row?.clips || []).filter(c => c.type === 'video').map(c => [c.id, c]));
}

/**
 * The way from old to new time inside one piece: new = to + (old - from) * k, for old times between a and b. Null: the piece is gone.
 * Forwards it is worked out from the place in the file, so a trimmed beginning does not move what comes after it.
 */
function way(was, now) {
  if (!now) return null;
  // Backwards or standing still: the same speed means only an edge was moved, or the whole piece.
  const v = was.speed ?? 1, w = now.speed ?? 1, onwards = v > 0 && w > 0, k = onwards ? v / w : v === w ? 1 : now.dur / was.dur;
  const from = onwards ? was.start + ((now.in || 0) - (was.in || 0)) / v : v === w && Math.abs(now.dur - was.dur) > 1e-5 ? now.start : was.start;
  return { from, to: now.start, k, a: Math.max(was.start, from), b: Math.min(was.end, from + now.dur / k) };
}
const still = (was, now) => !!now && Math.abs(was.start - now.start) < 1e-5 && Math.abs(was.dur - now.dur) < 1e-5 && Math.abs((was.in || 0) - (now.in || 0)) < 1e-5 && (was.speed ?? 1) === (now.speed ?? 1);

const wordParts = c => { const parts = [...String(c.text || '').matchAll(/\S+/g)]; return Array.isArray(c.words) && c.words.length > 1 && c.words.length === parts.length && c.words.every(w => Array.isArray(w) && num(w[0])) && c.wordsAt == null ? parts : null; };

/** `res`: what the edit gave back. `own`: the clips the edit changed itself; they are not moved a second time. */
export function follow(before, res, opts, own = []) {
  const raw = res.raw; if (raw.units === 'frames') return res;
  const notes = (Array.isArray(raw.markers) ? raw.markers : []).some(isNote); if (!notes && !raw.tracks.some(t => t.clips.some(goesAlong))) return res;
  const old = normalizeTimeline(structuredClone(before), opts).comp, fresh = normalizeTimeline(structuredClone(raw), opts).comp; if (!old || !fresh) return res;
  const was = pieces(before, old), all = new Map(fresh.tracks.flatMap(t => t.clips).map(c => [c.id, c])), one = 1 / old.fps, skip = new Set(own.map(String));
  const moved = [...was.values()].filter(c => !still(c, all.get(c.id))).map(c => ({ c, go: way(c, all.get(c.id)) })).sort((x, y) => x.c.start - y.c.start); if (!moved.length) return res;
  const seen = new Map(old.tracks.flatMap(t => t.clips).map(c => [c.id, c])), used = new Set(raw.tracks.flatMap(t => [String(t.id), ...t.clips.map(c => String(c.id))]));
  const name = id => { const stem = String(id).replace(/~\d+$/, ''); for (let n = 2; ; n++) if (!used.has(`${stem}~${n}`)) { used.add(`${stem}~${n}`); return `${stem}~${n}`; } };
  // The piece a moment belongs to. Where two pieces run into each other, the one that begins there.
  const pieceAt = t => { let hit = null; for (const c of was.values()) if (t >= c.start - 1e-5 && t < c.end - 1e-5 && (!hit || c.start > hit.start)) hit = c; return hit; };
  const change = new Map(moved.map(m => [m.c.id, m]));
  // A note with words is about what is seen there, so it goes along too. A bare marker is a place in time and stays.
  if (notes) raw.markers = raw.markers.flatMap(m => {
    const c = isNote(m) && change.get(pieceAt(m.t)?.id); if (!c) return [m];
    return c.go && m.t >= c.go.a - 1e-4 && m.t < c.go.b - 1e-4 ? [{ ...m, t: r6(Math.max(0, c.go.to + (m.t - c.go.from) * c.go.k)) }] : [];
  });

  for (const track of raw.tracks) {
    if (!track.clips.some(goesAlong)) continue;
    track.clips = track.clips.flatMap(c => {
      const s = seen.get(String(c.id)); if (!s || !goesAlong(c) || skip.has(String(c.id))) return [c];
      if (!moved.some(m => m.c.start < s.end - HAIR && m.c.end > s.start + HAIR)) return [c];
      const words = c.type === 'text' ? wordParts(c) : null;
      // Words without times cannot be divided: the whole text goes where its middle belongs.
      if (c.type === 'text' && !words) {
        const mid = (s.start + s.end) / 2, m = change.get(pieceAt(mid)?.id); if (!m) return [c];
        if (!m.go || mid < m.go.a || mid > m.go.b) return [];
        const a = s.start < m.c.start - HAIR ? s.start : Math.max(s.start, m.go.a), b = s.end > m.c.end + HAIR ? s.end : Math.min(s.end, m.go.b);
        return [put(structuredClone(c), s, a, b, m.go)];
      }
      // Divided at the edges of the pieces that changed; each part goes with its own piece.
      const edges = [s.start, ...moved.flatMap(m => [m.c.start, m.c.end, ...(m.go ? [m.go.a, m.go.b] : [])]).filter(t => t > s.start + HAIR && t < s.end - HAIR).sort((x, y) => x - y), s.end].filter((t, i, l) => !i || t > l[i - 1] + HAIR), parts = [];
      for (let i = 0; i + 1 < edges.length; i++) {
        const a = edges[i], b = edges[i + 1], mid = (a + b) / 2, m = change.get(pieceAt(mid)?.id), last = parts[parts.length - 1];
        if (m && (!m.go || mid < m.go.a || mid > m.go.b)) continue;
        const go = m?.go || { from: 0, to: 0, k: 1 }, to = t => go.to + (t - go.from) * go.k;
        if (last && Math.abs(last.b - a) < HAIR && last.go.k === go.k && Math.abs(last.end - to(a)) < 1e-4) { last.b = b; last.end = to(b); } else parts.push({ a, b, go, end: to(b) });
      }
      if (parts.length === 1 && parts[0].a === s.start && parts[0].b === s.end) return [put(structuredClone(c), s, s.start, s.end, parts[0].go)];
      const out = [];
      for (const p of parts) {
        const piece = structuredClone(c); let from = 0, to = 0;
        if (words) {
          const middle = i => { const w = c.words[i]; return s.start + (w[0] + (num(w[2]) ? w[2] : w[0])) / 2; }, mine = c.words.map((_, i) => i).filter(i => { const t = middle(i); return (t >= p.a || p === parts[0] && p.a === s.start) && (t < p.b || p === parts[parts.length - 1] && p.b === s.end); });
          if (!mine.length) continue;
          from = mine[0]; to = mine[mine.length - 1];
          piece.words = piece.words.slice(from, to + 1); piece.text = piece.text.slice(words[from].index, words[to + 1]?.index).trim();
        }
        if ((p.b - p.a) * p.go.k < one - 1e-4) continue;
        if (out.length) piece.id = name(c.id);
        out.push(put(piece, s, p.a, p.b, p.go));
      }
      return out;
    });
  }
  return res;
}

/** Keeps the part from a to b (old times) of a clip and puts it at its new time. */
function put(c, seen, a, b, go) {
  c.start = seen.start; c.dur = seen.dur;
  if (b < seen.end - 1e-5) cutTail(c, seen, b - seen.start, r6);
  if (a > seen.start + 1e-5) cutHead(c, seen, a - seen.start, r6);
  const start = go.to + (a - go.from) * go.k; c.start = r6(Math.max(0, start));
  if (Math.abs(go.k - 1) > 1e-6) {
    c.dur = r6(c.dur * go.k);
    if (c.type === 'audio') c.rate = r6((c.rate ?? 1) / go.k);
    if (Array.isArray(c.words)) c.words = c.words.map(w => (Array.isArray(w) ? [r3(w[0] * go.k), w[1], ...(num(w[2]) ? [r3(w[2] * go.k)] : [])] : w));
    if (Array.isArray(c.gain)) c.gain = c.gain.map(g => (Array.isArray(g) ? [r3(g[0] * go.k), ...g.slice(1)] : g));
  }
  for (const k of ['fadeIn', 'fadeOut']) if (c[k] > c.dur) c[k] = c.dur;
  for (const k of ['enter', 'exit']) if (c[k]?.dur > c.dur) c[k] = { ...c[k], dur: c.dur };
  return c;
}
