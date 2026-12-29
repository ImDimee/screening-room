// The editing page is made of five separate panels. Each one has a name, a place and a size, saved together in one record.
// Nothing here touches the page: `arrange` only works out where every panel goes, layout.js puts them there.
// A new place, a new panel or a saved layout with a name is added here and nowhere else.

/** areas: the pieces of the page a panel is made of (class names) and the name of the spot each one stands on. least, most: its size in pixels.
 *  The first place is the one the page chooses by itself; the others are a person's choice and win over it. */
export const PANELS = {
  picture: { name: 'Video', areas: { picture: '.stage' }, places: ['auto', 'left', 'middle', 'right'] },
  tools: { name: 'Tools', areas: { tools: '.rail', tool: '.side' }, places: ['auto', 'left', 'right'] },
  clip: { name: 'Clip', areas: { clip: '.panel' }, places: ['beside', 'left', 'right'], least: 200, most: 720 },
  ask: { name: 'AI chat', areas: { ask: '#ai-chat' }, places: ['right', 'left'], least: 220, most: 720 },
  timeline: { name: 'Timeline', areas: { 'timeline-bar': '.tlbar', timeline: '.tl' }, places: ['under'], least: 110, most: 1200 },
};

/** Which setting is which field of the record. `true` at the end: the setting says the opposite (hidden, shown). */
const FIELDS = {
  preview: ['picture', 'place'], tallPicture: ['picture', 'large'],
  toolsSide: ['tools', 'place'],
  hidePanel: ['clip', 'shown', true], panelWidth: ['clip', 'size'], clipSide: ['clip', 'place'],
  chatSide: ['ask', 'place'], hideChat: ['ask', 'shown', true], chatWidth: ['ask', 'size'], stackWidth: ['ask', 'stacked'],      // stacked: the width of the column clip and chat share on a narrow page; 0: as the chat
  timelineHeight: ['timeline', 'size'], hideTimeline: ['timeline', 'shown', true],
};
export const PANEL_SETTINGS = Object.keys(FIELDS);
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v), turn = (v, not) => (not && typeof v === 'boolean' ? !v : v);

/** The settings as they are saved: everything about the panels in one record, `panels`. */
export function pack(flat) {
  const out = {}, panels = {};
  for (const [name, v] of Object.entries(flat)) {
    const f = Object.hasOwn(FIELDS, name) ? FIELDS[name] : null;
    if (f) (panels[f[0]] ||= {})[f[1]] = turn(v, f[2]); else out[name] = v;
  }
  if (Object.keys(panels).length) out.panels = panels;
  return out;
}
/** Back to single settings. What an earlier version saved one by one is still understood; the record wins, but only with a
 *  value that is good: `good(name, value)` says so. A broken new one never pushes out a useful old one. */
export function unpack(saved, good = () => true) {
  if (!plain(saved)) return saved;
  const { panels, ...out } = saved;
  if (plain(panels)) for (const [name, [panel, field, not]] of Object.entries(FIELDS)) {
    if (Object.hasOwn(panels, panel) && plain(panels[panel]) && Object.hasOwn(panels[panel], field)) { const v = turn(panels[panel][field], not); if (good(name, v) || !Object.hasOwn(out, name)) out[name] = v; }
  }
  return out;
}
/** The complete record, with the original for everything nobody changed. */
export function record(get) {
  const out = Object.fromEntries(Object.entries(PANELS).map(([id, p]) => [id, { name: p.name, place: p.places[0], size: 0, shown: true }]));
  for (const [name, [panel, field, not]] of Object.entries(FIELDS)) out[panel][field] = turn(get(name), not);
  return out;
}

const VIDEO = 340, SHARE = 0.45;                                // the video keeps this many pixels, and this part of the window
const BESIDE = 540;                                             // clip and chat stand side by side only when both get a useful width
const STRIP = 34;                                               // what is left of a panel that was put away
const LEAST_WIDE = 260, LEAST_HIGH = 134;                       // never less than this for the picture: other parts give way first
const WORK = 1600, LEAST_WORK = 760;                            // beside a large picture: the most and the least room for clip, chat and timeline
export const between = (v, a, b) => Math.max(a, Math.min(b, v));

// A saved split has an axis, a share and two children. Leaves are panel IDs.
// Keep this separate from the older per-panel settings so reset can restore them.
export function checkedDock(tree) {
  if (tree === null) return null;
  const seen = new Set();
  function valid(node, depth) {
    if (typeof node === 'string') {
      if (!Object.hasOwn(PANELS, node) || seen.has(node)) return false;
      seen.add(node);
      return true;
    }
    return depth < 4 && Array.isArray(node) && node.length === 4 &&
      ['x', 'y'].includes(node[0]) && Number.isFinite(node[1]) && node[1] > 0 && node[1] < 1 &&
      valid(node[2], depth + 1) && valid(node[3], depth + 1);
  }
  return valid(tree, 0) && seen.size === Object.keys(PANELS).length ? structuredClone(tree) : undefined;
}

export function movePanel(tree, id, target, side) {
  const trim = n => {
    if (typeof n === 'string') return n === id ? null : n;
    const a = trim(n[2]), b = trim(n[3]);
    return a && b ? [n[0], n[1], a, b] : a || b;
  };
  const across = side === 'left' || side === 'right', first = side === 'left' || side === 'top';
  const share = target ? .5 : id === 'tools' && across ? .09 : .3;
  function insert(n) {
    if (!target || n === target) return [across ? 'x' : 'y', first ? share : 1 - share, first ? id : n, first ? n : id];
    return typeof n === 'string' ? n : [n[0], n[1], insert(n[2]), insert(n[3])];
  }
  return checkedDock(insert(trim(tree))) ?? tree;
}

// A cut remembers the actual starting pixel, even if a minimum already limited it.
export function pull(tree, cut, delta) {
  const copy = structuredClone(tree);
  let n = copy;
  for (const step of cut.path) n = n[step];
  n[1] = between(cut.start + delta, cut.min, cut.max) / cut.length;
  return copy;
}

export function divide(tree, w, h, { rail = 74, open = false, bar = 48, empty = false, hidePanel = false, hideChat = false, hideTimeline = false } = {}) {
  const sizes = {
    tools: [rail + (open ? 180 : 0), 96], picture: [260, 158],
    clip: [hidePanel ? 34 : 200, 100], ask: [hideChat ? 34 : 220, 140],
    timeline: [310, bar + (hideTimeline ? 0 : 110)],
  };
  const boxes = {}, cuts = [];
  function measure(n, path) {
    if (typeof n === 'string') return n === 'clip' && empty && !hidePanel ? null : { id: n, size: sizes[n] };
    const a = measure(n[2], [...path, 2]), b = measure(n[3], [...path, 3]);
    if (!a || !b) return a || b;
    const axis = n[0] === 'x' ? 0 : 1;
    const size = a.size.map((v, i) => i === axis ? v + b.size[i] : Math.max(v, b.size[i]));
    return { a, b, axis, path, size, share: n[1] };
  }
  function put(n, r) {
    if (n.id) { boxes[n.id] = r; return; }
    const { axis, path, a, b } = n, key = axis ? 'h' : 'w', pos = axis ? 'y' : 'x';
    const length = r[key], min = a.size[axis], max = length - b.size[axis];
    const folded = child => axis ? child.id === 'timeline' && hideTimeline :
      (child.id === 'ask' && hideChat) || (child.id === 'clip' && hidePanel);
    const start = folded(a) ? min : folded(b) ? max : between(Math.round(length * n.share), min, max);
    if (!folded(a) && !folded(b)) cuts.push({ ...r, axis, path, start, length, min, max });
    put(a, { ...r, [key]: start });
    put(b, { ...r, [pos]: r[pos] + start, [key]: length - start });
  }
  const root = measure(tree, []);
  if (root.size[0] > w || root.size[1] > h) return null;
  put(root, { x: 0, y: 0, w, h });
  return { boxes, cuts };
}

/**
 * Where everything goes. p: the record. room: what the page measures right now.
 *   wide, high       the page                         rail, side   widths of the tool buttons and of the open tool
 *   around           height of what stands over and under the video (play: the playback row alone, bar: the row over the timeline)
 *   shape            width of the video through its height
 *   empty            no clip is picked                textSize     1 is normal
 *   own              { picture, clip, ask }: the person chose that place or width            held   the panel whose edge is in the hand
 * Back come the columns, rows and areas of the page, and
 *   folded { clip, ask }   no room for it at this moment: its strip shows it over the picture. Nothing about it is saved.
 *   floats                 the open tool lies over the picture        scrolls   not even the controls fit in the height
 *   before { clip, ask }   it stands left of the picture              mostTall  how high the timeline can be
 */
export function arrange(p, { wide, high, rail = 0, side = 0, around = 120, play = 48, bar = 0, shape = 1, empty = false, textSize = 1, own = {}, held = '' }) {
  const leastClip = PANELS.clip.least, leastAsk = PANELS.ask.least, askLeft = p.ask.place === 'left'; let noClip = !p.clip.shown, noAsk = !p.ask.shown;
  empty = empty && !noClip;
  const video = Math.max(VIDEO, wide * SHARE);
  // Counted as if a tool is open, so opening one never turns the page over.
  const toolWidth = Math.max(side, (wide <= 1360 ? 236 : 270) * textSize);
  // An upright video on a wide page: the picture stands at one side from top to bottom, the timeline lies under the rest only.
  const canBeLarge = shape < 0.9 && wide >= 1000 && high >= 480 && !own.picture && wide - rail - toolWidth - VIDEO >= leastAsk, large = canBeLarge && !!p.picture.large;
  let left = large ? Math.round(between((high - around) * shape + 32, VIDEO, wide * 0.42)) : 0;
  const narrow = wide - rail - toolWidth - (large ? left : video) < BESIDE * textSize;
  // A stack is a state of the page, not of one of the two: only for panels that stand at the same side, with a width of its own.
  let stacked = narrow && !noClip && !noAsk && (large || p.clip.place === 'beside' || p.clip.place === p.ask.place), floats = false; const folded = { clip: false, ask: false };
  if (!large) {
    // The picture keeps its least width: first the open tool lies over it, then the chat gives way, then the clip panel.
    const picture = () => wide - rail - (floats ? 0 : side) - (stacked ? leastAsk : (empty ? 0 : noClip ? STRIP : leastClip) + (noAsk ? STRIP : leastAsk));
    if (side && picture() < LEAST_WIDE) floats = true;
    if (!noAsk && picture() < LEAST_WIDE) { folded.ask = noAsk = true; stacked = false; }
    if (!noClip && !empty && picture() < LEAST_WIDE) folded.clip = noClip = true;
  }
  const free = wide - rail - (floats ? 0 : side), space = Math.max(leastAsk, free - video);
  let clip = empty || stacked ? 0 : noClip ? STRIP : p.clip.size, ask = noAsk ? STRIP : (stacked && p.ask.stacked) || p.ask.size;
  const clipSeen = !noClip && !empty && !stacked, wideAsk = large && !noAsk && !clipSeen;      // large: the clip takes the room that is left, without it the chat
  if (large) {
    // Widths a person chose are kept. What nobody needs goes to the picture, so a very wide window has no endless clip panel.
    const rest = free - left, work = Math.min(rest, WORK);
    let a = noAsk ? STRIP : between(ask, leastAsk, Math.max(leastAsk, work - 270)), c = noClip ? STRIP : Math.max(leastClip, own.clip ? Math.min(p.clip.size, work - a) : work - a);
    if (!noAsk && (noClip || (own.clip && !own.ask))) a = Math.max(a, work - c);
    if (!noClip) c = Math.max(c, Math.min(rest, LEAST_WORK) - a);
    if (stacked) { ask = Math.max(leastAsk, work); left += Math.max(0, rest - work); } else {
      left += Math.max(0, rest - (clipSeen || wideAsk ? a + c : work));
      if (clipSeen) clip = c;
      ask = wideAsk ? Math.max(leastAsk, a + c - clip) : a;
    }
  } else {
    // One of the two is put away on a narrow page: the other one with its strip is no wider than the two were together,
    // so the video never gets smaller by it. Only while its width is the original; a width somebody dragged stays.
    if (narrow && noClip !== noAsk) {
      const most = Math.max(leastAsk, Math.min(between(p.ask.size, leastAsk, space) - STRIP, 280 * textSize));
      if (noAsk && !own.clip) clip = Math.min(clip, most);
      if (noClip && !own.ask) ask = Math.min(ask, most);
    }
    if (stacked || empty) { if (!noAsk) ask = between(ask, leastAsk, space); }
    else if (clip + ask > space) {
      if (held === 'clip') clip = Math.max(leastClip, space - ask);             // the edge in the hand stops; the other panel keeps its size
      else if (held === 'ask') ask = Math.max(leastAsk, space - clip);
      if (clip + ask > space) {                                 // both give way together, down to their least
        const give = Math.min(1, (clip + ask - space) / Math.max(1, (noClip ? 0 : clip - leastClip) + (noAsk ? 0 : ask - leastAsk)));
        if (!noClip) clip -= (clip - leastClip) * give;
        if (!noAsk) ask -= (ask - leastAsk) * give;
      }
    }
  }
  const fill = 'minmax(0, 1fr)', px = n => `${Math.round(n)}px`, place = p.picture.place, clipPlace = p.clip.place, toolsPlace = p.tools.place;
  let order;
  if (large) {
    // From the picture outwards. A chat on the left turns the whole row around, so the timeline stays in one piece.
    const out = askLeft ? 'left' : 'right', two = clipPlace === out ? ['ask', 'clip'] : ['clip', 'ask'], own = toolsPlace === 'left' || toolsPlace === 'right';
    order = !own ? ['picture', 'tools', 'tool', ...two] : toolsPlace === out ? ['picture', ...two, 'tool', 'tools'] : ['tools', 'picture', 'tool', ...two];
    if (askLeft) order.reverse();
  } else {
    // The tool buttons stand at the outside from top to bottom, so all of them fit in a low window. The chat stands outside of them.
    const toolsRight = toolsPlace === 'right', inner = toolsRight ? (place === 'right' ? ['clip', 'picture', 'tool'] : ['picture', 'clip', 'tool'])
      : place === 'left' ? ['picture', 'tool', 'clip'] : place === 'right' ? ['tool', 'clip', 'picture'] : ['tool', 'picture', 'clip'];
    if (clipPlace === 'left' || clipPlace === 'right') {
      inner.splice(inner.indexOf('clip'), 1);
      inner.splice(clipPlace === 'left' ? (inner[0] === 'tool' ? 1 : 0) : inner.at(-1) === 'tool' ? inner.length - 1 : inner.length, 0, 'clip');
    }
    order = toolsRight ? [...inner, 'tools'] : ['tools', ...inner];
    if (askLeft) order.unshift('ask'); else order.push('ask');
  }
  if (stacked) order = order.filter(n => n !== 'clip');
  const width = { picture: large ? px(left) : fill, tools: 'auto', tool: large && !clipSeen && !wideAsk ? fill : 'auto', clip: large && clipSeen ? fill : px(clip), ask: wideAsk ? fill : px(ask) };
  const whole = large ? ['picture', 'tools'] : ['ask', 'tools'];            // these stand from the top bar down to the bottom
  const row = (inner, ends = true) => `"${order.map(n => (ends && whole.includes(n) ? n : inner || n)).join(' ')}"`;
  // The controls and a useful picture come first; the timeline gets what is left of the height.
  const noTimeline = !p.timeline.shown, least = PANELS.timeline.least, mostTall = Math.round(Math.max(least, Math.min(PANELS.timeline.most, high * 0.62, high - around - bar - LEAST_HIGH + 24)));
  const scrolls = around + bar + LEAST_HIGH - 24 + (noTimeline ? 0 : least) > high, tall = noTimeline || !p.timeline.size ? 0 : between(p.timeline.size, least, mostTall);
  return {
    columns: order.map(n => width[n]).join(' '), rows: `auto auto ${scrolls ? `minmax(${px(play + LEAST_HIGH)}, 1fr)` : fill} auto ${noTimeline ? '0px' : tall ? px(tall) : 'auto'}`,
    areas: [row('top', false), row('problems', false), row(''), row('timeline-bar'), row('timeline')].join(' '),
    clip, ask, tall, mostTall, left, large, canBeLarge, stacked, wideAsk, empty, floats, folded, scrolls, noTimeline, before: { clip: order.indexOf('clip') >= 0 && order.indexOf('clip') < order.indexOf('picture'), ask: order.indexOf('ask') < order.indexOf('picture') }, toolsRight: order.indexOf('tools') > order.indexOf('picture'),
  };
}
