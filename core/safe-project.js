// A project file is data only. This check runs before a project is opened, saved or exported, and refuses a file that
// holds code, commands, web addresses or values far outside what an ordinary video needs.
import { FORMAT, VIDEO_EXT, IMAGE_EXT, AUDIO_EXT, AUDIO_KINDS, extOf } from './comp.js';

export class UnsafeProject extends Error {}

export const MAX_BYTES = 5 * 1024 * 1024;
const BAD_KEYS = new Set(['code', 'command', 'commands', 'cmd', 'cwd', 'args', 'env', 'exec', 'eval', 'script', 'scripts', 'shell',
  'shader', 'glsl', 'uniforms', 'textures', 'params', 'module', 'plugin', 'plugins', 'final', 'finals', 'render', 'html',
  '__proto__', 'prototype', 'constructor']);
const BAD_TYPES = new Set(['code', 'canvas', 'script', 'draw', 'shader', 'glsl', 'html', 'module', 'plugin']);
const plain = v => String(v).replace(/[\s_-]/g, '').toLowerCase();
const refuse = why => { throw new UnsafeProject(`This project was not opened: ${why}. A project may only hold clips, text and settings.`); };

function walk(v, depth, count) {
  if (++count.n > 400000) refuse('it is far too large');
  if (depth > 12) refuse('it is nested too deeply');
  if (typeof v === 'number' && !Number.isFinite(v)) refuse('it holds a number that is not a number');
  if (typeof v === 'string' && v.length > 20000) refuse('it holds a very long text');
  if (!v || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1, count); return; }
  for (const k of Object.keys(v)) {
    const low = plain(k);
    if (BAD_KEYS.has(low) || BAD_KEYS.has(k) || /^on[a-z]+$/i.test(k)) refuse(`it holds "${k.slice(0, 40)}", which can run something on your PC`);
    walk(v[k], depth + 1, count);
  }
}

function checkSrc(src, kinds) {
  if (typeof src !== 'string' || !src) refuse('a clip has no usable file name');
  if (/^[a-z][a-z0-9+.-]+:/i.test(src)) refuse('it points to a web address or another kind of link');
  if (/^[\\/]{2}/.test(src)) refuse('it points to another computer');
  if (/[\u0000-\u001f]/.test(src)) refuse('a file name holds hidden characters');
  if (!kinds.some(set => set.has(extOf(src)))) refuse(`"${src.split(/[\\/]/).pop().slice(0, 60)}" is not a video, picture or sound`);
}

const list = (v, what, max) => {
  if (v == null) return [];
  if (!Array.isArray(v)) refuse(`"${what}" is not a list`);
  if (v.length > max) refuse(`it has more than ${max} ${what}`);
  return v;
};
const between = (v, a, b) => typeof v === 'number' && v >= a && v <= b;

/** Throws UnsafeProject with a plain message, or returns the project unchanged. */
export function checkProject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) refuse('it is not a project file');
  if (raw.format !== FORMAT) refuse('it was not made by this program');
  walk(raw, 0, { n: 0 });
  if (!between(raw.width, 16, 4096) || !between(raw.height, 16, 4096)) refuse('its picture size is not usable');
  if (!between(raw.fps, 1, 120)) refuse('its frame rate is not usable');
  if (raw.duration != null && !between(raw.duration, 0, 6 * 3600)) refuse('it is longer than six hours');
  if (raw.media != null) refuse('it uses short names for files, which this version does not know');
  for (const f of list(raw.fonts, 'fonts', 50)) if (f && f.src != null) refuse('it brings its own font file; only fonts of this PC can be used');
  list(raw.markers, 'markers', 5000);
  let clips = 0;
  for (const t of list(raw.tracks, 'tracks', 200)) {
    if (!t || typeof t !== 'object') refuse('a track is damaged');
    if (BAD_TYPES.has(plain(t.kind ?? '')) || BAD_TYPES.has(plain(t.type ?? ''))) refuse('it holds a code track, which can run something on your PC');
    for (const c of list(t.clips, 'clips', 5000)) {
      if (!c || typeof c !== 'object') refuse('a clip is damaged');
      if (++clips > 10000) refuse('it has more than 10000 clips');
      if (c.type != null && BAD_TYPES.has(plain(c.type))) refuse('it holds a code clip, which can run something on your PC');
      for (const k of ['start', 'at', 'dur', 'duration', 'end', 'in']) if (c[k] != null && !between(c[k], -1, 24 * 3600)) refuse(`a clip has a "${k}" that is not usable`);
      if (c.src != null) checkSrc(c.src, AUDIO_KINDS.has(t.kind) ? [AUDIO_EXT, VIDEO_EXT] : [VIDEO_EXT, IMAGE_EXT, AUDIO_EXT]);
    }
  }
  return raw;
}

/** Limits that show only when the times have been worked out: how long the video is, and how much plays at one moment. */
export const MOST = { seconds: 6 * 3600, videos: 8, pictures: 60, sounds: 32 };
export function checkLoad(comp) {
  if (!comp) return;
  const no = why => { throw new UnsafeProject(`That is too much for this version: ${why}.`); };
  if (!(comp.duration <= MOST.seconds)) no('a video can be up to six hours long');
  const steps = [];
  for (const t of comp.tracks) for (const c of t.clips) {
    const kinds = [...(c.type === 'video' ? ['videos'] : []), ...(c.type === 'audio' || c.audio ? ['sounds'] : []), ...(c.type === 'audio' || c.type === 'label' ? [] : ['pictures'])];
    for (const k of kinds) steps.push([c.start, 1, k], [c.end, -1, k]);
  }
  steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const now = { videos: 0, pictures: 0, sounds: 0 };
  for (const [, n, k] of steps) if ((now[k] += n) > MOST[k]) no(`at most ${MOST[k]} ${{ videos: 'videos', pictures: 'layers', sounds: 'sounds' }[k]} can play at the same moment`);
}

/** The text of a project file: size, JSON and content. */
export function parseProject(text) {
  if (text.length > MAX_BYTES) refuse('it is far too large');
  let raw;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { refuse('the file is damaged'); }
  return checkProject(raw);
}
