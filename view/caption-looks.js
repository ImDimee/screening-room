// How captions look, and how spoken words are put into short pages that pop up as they are said. Pure: no page, no settings.
// Sizes are for a picture whose short side is 1080.
import { isUnsure } from '../speech/names.js';
const POP = { font: 'Montserrat', weight: 800, fill: '#ffffff', stroke: '#0b0d10', uppercase: false, box: null, shadow: true, pop: true };
export const CAPTION_LOOKS = {
  popgreen: { name: 'Green word', pop: true, style: { ...POP, uppercase: true, size: 94, strokeWidth: 11, mode: 'reveal', highlight: '#4ade6a' } },
  pop: { name: 'White', pop: true, style: { ...POP, size: 96, strokeWidth: 11, mode: 'reveal' } },
  popone: { name: 'One big word', pop: true, style: { ...POP, uppercase: true, weight: 900, size: 140, strokeWidth: 15, mode: 'one' } },
  clean: { name: 'Clean', style: { weight: 800, size: 78, fill: '#ffffff', stroke: '#000000', strokeWidth: 9, uppercase: false, box: null } },
  lit: { name: 'Word lights up', style: { weight: 800, size: 78, fill: '#ffffff', stroke: '#000000', strokeWidth: 9, uppercase: false, box: null, mode: 'karaoke', highlight: '#5ee07a' } },
  follow: { name: 'Word by word', style: { weight: 800, size: 78, fill: '#ffffff', stroke: '#000000', strokeWidth: 9, uppercase: false, box: null, mode: 'reveal' } },
  single: { name: 'One word', style: { weight: 800, size: 118, fill: '#ffffff', stroke: '#000000', strokeWidth: 13, uppercase: false, box: null, mode: 'one' } },
  bold: { name: 'Big', style: { weight: 800, size: 98, fill: '#ffffff', stroke: '#000000', strokeWidth: 14, uppercase: true, box: null } },
  box: { name: 'In a box', style: { weight: 600, size: 66, fill: '#ffffff', stroke: null, strokeWidth: 0, uppercase: false, box: '#000000' } },
  quiet: { name: 'Quiet', style: { weight: 600, size: 56, fill: '#ffffff', stroke: '#000000', strokeWidth: 5, uppercase: false, box: null } },
};
/** A look as fields of a caption operation, at the size of this picture. Every field is named, so the look before leaves nothing behind. */
export function lookStyle(id, { width, height }) {
  const s = (CAPTION_LOOKS[id] || CAPTION_LOOKS.popgreen).style, k = Math.min(width, height) / 1080;
  return { ...s, font: s.font || 'Inter', size: Math.max(12, Math.round(s.size * k)), strokeWidth: Math.round((s.strokeWidth || 0) * k), box: s.box || null, highlight: s.highlight || null, shadow: !!s.shadow, pop: !!s.pop };
}
/** The widest a caption may be: 130 of 1080 stays free on both sides, outline included. */
/** Where words on the line between camera and game stand, as a share of the height. Under a small camera a little lower, so two lines stay off the mouth. */
export const wordsLine = seam => seam + Math.max(0, 608 / 1920 - seam) * 0.24;
export const safeWidth = width => Math.round(width * 0.74);

const BREAK = 0.4, HOLD = 0.6, REST = 0.25;           // a pause that starts a new page; how long a page waits for the next one; how long the last word stays
const SMALL = new Set('a an the to of in on at for and or but so if as is i my your his her our its it that this with from by'.split(' '));
const bare = s => s.toLowerCase().replace(/[^a-z0-9']/g, '');
/** Words with their times ([{ word | text, start, end }], in order) become pages of two or three words, the way people say them.
 *  A page never runs over a full stop or a pause, does not end on a small word when it can help it, and stays until the next one comes. */
export function captionPages(list, { most = 3, letters = 16, preserve = false } = {}) {
  const words = list.map(w => ({ text: String(w.word ?? w.text ?? '').trim(), start: w.start, end: w.end, check: w.check === true || isUnsure(w) })).filter(w => w.text && Number.isFinite(w.start)), runs = [];
  words.forEach((w, i) => { const p = words[i - 1]; if (!p || /[.!?…]["')]?$/.test(p.text) || w.start - p.end > BREAK) runs.push([]); runs.at(-1).push(w); });
  const pages = [];
  for (const run of runs) {
    // The best way to divide this run: cost[i] is the cost of everything from word i on.
    const n = run.length, cost = Array(n + 1).fill(Infinity), take = Array(n).fill(1); cost[n] = 0;
    for (let i = n - 1; i >= 0; i--) for (let k = 1; k <= Math.min(most, n - i); k++) {
      const page = run.slice(i, i + k), long = page.reduce((s, w) => s + w.text.length, k - 1), last = page[k - 1], time = (run[i + k]?.start ?? last.end) - page[0].start;
      if (k > 1 && long > letters) break;
      let c = 1 + cost[i + k]; if (k === 1 && long < 8 && n > 1) c += 1.6; if (time < 0.35 && n > k) c += 1.2;
      if (i + k < n && SMALL.has(bare(last.text))) c += 0.9; if (i + k < n && /[,;:]$/.test(last.text)) c -= 0.5; if (page.slice(0, -1).some(w => /[,;:]$/.test(w.text))) c += 0.6;
      if (c < cost[i] - 1e-9) { cost[i] = c; take[i] = k; }
    }
    for (let i = 0; i < n; i += take[i]) pages.push(run.slice(i, i + take[i]));
  }
  return pages.map((page, i) => {
    const next = pages[i + 1]?.[0].start ?? Infinity, last = page.at(-1), said = Math.max(last.end ?? 0, last.start + 0.12), end = next - said <= HOLD ? next : said + REST;
    // The word that is said stays lit until the next one starts. Full stops and commas at the end of a word are left out, as on real Shorts.
    const own = page.map((w, k) => [w.start, w.text.replace(/[.,;:…]+$/, '') || w.text, k + 1 < page.length ? page[k + 1].start : Math.min(end, said), ...(w.check ? [1] : [])]);
    return { start: page[0].start, end, text: own.map(w => w[1]).join(' '), words: own };
  }).filter(p => preserve || p.end - p.start > 0.02);
}
/** Captions from spoken words, as operations: the captions made from words before give way, those written by hand stay. `place`: { x, y, follow? } in pixels.
 *  `big`: 1.2 is a fifth bigger. */
export function captionOps(words, { look = 'popgreen', size, place, big = 1, replace = true, preserve = false }) {
  const pages = captionPages(words, CAPTION_LOOKS[look]?.style.mode === 'one' ? { most: 3, letters: 14, preserve } : { preserve }); if (!pages.length) return [];
  const own = lookStyle(look, size), style = { ...own, size: Math.round(own.size * big), strokeWidth: Math.round(own.strokeWidth * big), ...(CAPTION_LOOKS[look]?.style.mode ? {} : { mode: 'block' }), x: place?.x ?? Math.round(size.width / 2), y: place?.y ?? Math.round(size.height * (size.height > size.width ? 0.73 : 0.86)), maxWidth: safeWidth(size.width) };
  return [{ type: 'addCaptions', captions: pages, replace, style }, ...(place?.follow ? [{ type: 'styleCaptions', made: true, y: style.y, follow: place.follow }] : [])];
}
