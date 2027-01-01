// The way to a real AI without a key: the person pastes the request into their own ChatGPT, Claude or Gemini, and pastes the
// answer back. This page never opens a login, sends anything or reads another page by itself.

/** Ages as the makers state them on their own pages, read December 26, 2026. */
export const AIS = [
  { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/', age: 'ChatGPT is for 13 and older. Under 18 you need a parent’s okay.' },
  { id: 'claude', name: 'Claude', url: 'https://claude.ai/new', age: 'Claude is for 18 and older.' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app', age: 'Gemini is for 13 and older, in some countries older, and not for Family Link accounts.' },
];
const ENDS = ['give an empty list and say why in "say".', 'or nothing is said, answer {"lines":[]}'];
/** The first object in whatever was copied that is what we look for, or null. */
export function findJson(text, fits, ends = '') {
  // Somebody may copy the request along with the answer: its own examples are no answer, so only what comes after it counts.
  let s = String(text || '').slice(0, 600000);
  for (const e of ends ? [...ENDS, ends] : ENDS) { const i = s.replace(/\s/g, ' ').lastIndexOf(e); if (i >= 0) s = s.slice(i + e.length); }
  for (let from = s.indexOf('{'), tries = 0; from >= 0 && tries < 200; from = s.indexOf('{', from + 1), tries++) {
    let depth = 0, inside = false, end = -1;
    for (let i = from; i < s.length; i++) {
      const c = s[i];
      if (inside) { if (c === '\\') i++; else if (c === '"') inside = false; } else if (c === '"') inside = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { end = i; break; }
    }
    if (end < 0) continue;
    const piece = s.slice(from, end + 1);
    for (const p of [piece, piece.replace(/[“”]/g, '"')]) { try { const v = JSON.parse(p); if (v && typeof v === 'object' && fits(v)) return v; } catch { /* the next one */ } }
  }
  return null;
}
/** Words from outside: one line, no hidden signs, never longer than `max`. */
export const cleanText = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const when = v => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*(?:\d+:)?(?:\d+:)?\d+(?:\.\d+)?\s*s?\s*$/.test(v) ? v.replace('s', '').split(':').reduce((n, p) => n * 60 + parseFloat(p), 0) : NaN);
/** The spoken lines in a pasted answer, in order and never on top of each other. null when there is no such answer. */
export function readLines(text) {
  const v = findJson(text, x => Array.isArray(x.lines)); if (!v) return null;
  const out = [];
  for (const l of v.lines.slice(0, 5000).map(x => ({ from: when(x?.from), to: when(x?.to), text: typeof x?.text === 'string' ? x.text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, 400) : '' })).filter(x => x.text && x.from >= 0 && x.to > x.from && x.to < 86400).sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1]; if (last && l.from < last.to) { if (l.to - last.to < 0.05) continue; l.from = last.to; }
    out.push(l);
  }
  return out;
}