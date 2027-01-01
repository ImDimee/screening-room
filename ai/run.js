// Does one request on the editor: listens to the sound when it has to, makes one change of everything, and can take it back.
// The editor and the sound functions come in from outside, so this runs in a test without a browser.
import { FORMATS, clipList, joinRanges, spreadWords, takeAway, toOps } from './changes.js';

export class Stopped extends Error {}
const check = signal => { if (signal?.aborted) throw new Stopped('Stopped. Nothing was changed.'); };

const plain = editor => { const p = editor.project(); return p?.raw ?? p; };
/** The project as the chat box needs it: every clip with a start and an end. */
export function readProject(editor) {
  const raw = plain(editor), size = editor.size();
  const tracks = (raw?.tracks || []).map(t => ({ kind: t.kind, name: t.name, hidden: t.hidden, clips: (t.clips || []).map(c => {
    const start = Number(c.start ?? c.at ?? 0), dur = Number(c.dur ?? (c.end != null ? c.end - start : 0));
    return { ...c, id: String(c.id), start, dur, end: start + dur };
  }) }));
  return { duration: editor.duration(), width: size.width, height: size.height, fps: size.fps, tracks, main: editor.mainClips() };
}
const stamp = editor => JSON.stringify(plain(editor));

export function runner(editor, smart) {
  const heardBefore = new Map();

  /** Quiet parts, loud moments and speech of the main video, in seconds on the timeline. Every piece is listened to once. */
  async function hear({ signal, onProgress = () => {} } = {}) {
    const clips = editor.mainClips(), out = { cuts: [], moments: [], speech: [], quiet: [] };
    const total = clips.reduce((n, c) => n + c.dur, 0) || 1; let done = 0, sound = 0;
    for (const c of clips) {
      check(signal);
      const speed = c.speed > 0 ? c.speed : 1, from = c.in || 0, to = from + c.dur * speed, key = [c.src, from, to].join('|');
      if (editor.info(c.src)?.hasAudio !== false) {
        let got = heardBefore.get(key);
        if (!got) {
          const file = editor.file(c.src);
          if (!file) throw new Error('The video file is not open any more. Open it again, then ask once more.');
          got = await smart.analyzeAudio({ file, start: from, end: to, words: [] }, { signal, onProgress: p => onProgress((done + c.dur * p) / total) });
          heardBefore.set(key, got);
        }
        sound++;
        const at = t => Math.min(c.start + c.dur, Math.max(c.start, c.start + (t - from) / speed)), span = x => [at(x.start), at(x.end)];
        out.cuts.push(...got.cuts.map(span)); out.moments.push(...got.moments.map(m => ({ start: at(m.start), end: at(m.end), db: m.db })));
        out.quiet.push(...got.silences.map(x => ({ src: c.src, a: x.start, b: x.end })));      // seconds in the file
        out.speech.push(...takeAway([[c.start, c.start + c.dur]], got.silences.map(span)));
      }
      done += c.dur; onProgress(done / total);
    }
    check(signal);
    if (!sound) throw new Error('This video has no sound, so quiet and loud parts cannot be found.');
    // A quiet stretch of the video stays when a voice on a row of its own speaks over it.
    const voices = readProject(editor).tracks.filter(t => t.kind === 'voice').flatMap(t => t.clips.map(c => [c.start, c.end]));
    out.cuts = takeAway(out.cuts, voices).filter(([a, b]) => b - a >= 0.1); out.speech = joinRanges(out.speech); out.moments.sort((a, b) => a.start - b.start);
    return out;
  }

  /** Spoken lines with their times -> single words on the timeline, laid over the parts with sound. inFile: the times are those of the file, not of the timeline. */
  async function fitLines(lines, { inFile, signal, onProgress } = {}) {
    let quiet = [];
    try { const x = await hear({ signal, onProgress }); quiet = inFile ? x.quiet.map(q => [q.a, q.b]) : takeAway([[0, editor.duration()]], x.speech); } catch (e) { check(signal); if (/not open/.test(e.message)) throw e; }
    const all = lines.flatMap(l => { const spans = takeAway([[l.from, l.to]], quiet); return spreadWords(l.text, spans.length ? spans : [[l.from, l.to]]); });
    if (!inFile) return all.filter(w => w.start < editor.duration());
    return editor.mainClips().flatMap(c => { const speed = c.speed > 0 ? c.speed : 1, from = c.in || 0, to = from + c.dur * speed, at = t => Math.min(c.start + c.dur, Math.max(c.start, c.start + (t - from) / speed));
      return all.filter(w => (w.start + w.end) / 2 >= from && (w.start + w.end) / 2 < to).map(w => ({ text: w.text, start: at(w.start), end: at(w.end) })); }).filter(w => w.end - w.start > 0.01).sort((a, b) => a.start - b.start);
  }

  /** What a list of changes still needs from the person: the words that are said, and for a format its line and the camera corner. */
  function needs(changes) {
    const format = changes.find(c => c?.do === 'format' && Object.hasOwn(FORMATS, c.format));
    return { words: changes.some(c => c?.do === 'captions' && !String(c.words || '').trim()), format: format ? { id: format.format, setup: typeof format.setup === 'string' ? format.setup : '' } : null };
  }

  /** give: { words, timed (words with times from fitLines), setup, face } from the person. -> { made, left, undo } ; nothing is changed when it throws. */
  async function run(changes, { by = 'Chat box', give = {}, signal, onStep = () => {} } = {}) {
    const before = stamp(editor), comp = readProject(editor), listen = () => hear({ signal, onProgress: p => onStep(`Listening for quiet and loud parts, ${Math.round(p * 100)}%`) });
    let once = null; const hearOnce = () => { once ??= listen(); return once; };
    const time = editor.time?.() ?? 0;
    onStep('Working out the changes');
    const list = changes.map(c => (c?.do === 'captions' && give.words ? { ...c, words: give.words } : c?.do === 'format' && give.setup != null ? { ...c, setup: give.setup } : c));
    // Speed and length move everything after them, so they come after all the rest, the last stretch first.
    // A fade at the start or the end belongs to the new start or end, so it comes last of all.
    const moves = list.some(c => ['cut', 'keep', 'silences', 'delete', 'split', 'length', 'speed'].includes(c?.do)), isFade = c => moves && c?.do === 'fade' && (!c.clip || ['all', 'music', 'voice', 'game'].includes(c.clip));
    const isLate = c => c?.do === 'speed' || c?.do === 'length' || isFade(c), from = c => (typeof c.from === 'number' ? c.from : -1);
    const late = [...list.filter(c => c?.do === 'speed').sort((a, b) => from(b) - from(a)), ...list.filter(c => c?.do === 'length').slice(-1), ...list.filter(isFade)].slice(0, 60);
    const plan = await toOps(list.filter(c => !isLate(c)), { comp, selection: editor.selection(), hear: hearOnce, smart, timed: give.timed, time });
    if (!plan.gone && late.length) throw new Error(plan.left[0] || 'Nothing was changed.');
    const f = plan.format;
    let words = [];
    if (f && give.timed?.length) words = give.timed; else if (f && give.words) { try { words = spreadWords(give.words, (await hearOnce()).speech); } catch (e) { if (e instanceof Stopped) throw e; plan.left.push(`The captions were left out. ${e.message}`); } }
    check(signal);
    if (stamp(editor) !== before) throw new Error('The project was changed while this was being worked out, so nothing was done. Ask again.');
    let steps = 0, moved = !!plan.gone?.length;
    const edit = async (ops, made) => {
      onStep('Making the changes');
      const r = await editor.edit(ops, { by, label: made.length === 1 ? made[0].text : `${made.length || 1} changes from the chat box` });
      if (r?.ok) { steps++; return true; }
      if (!steps) throw new Error(`${r?.error || 'The editor refused that change.'} Nothing was changed.`);
      plan.left.push(r?.error || 'The editor refused one of the changes.'); return false;
    };
    if (plan.ops.length) await edit(plan.ops, plan.made);
    const seen = t => t - (plan.gone || []).reduce((n, [a, b]) => n + Math.max(0, Math.min(t, b) - a), 0);          // where a time of before is now
    const films = () => { const now = readProject(editor); return clipList(now).filter(x => x.kind === 'video' && now.main.some(v => Math.abs(v.start - x.start) < 0.002)); };
    for (const c of late) {
      if (signal?.aborted) { if (!steps) throw new Stopped('Stopped. Nothing was changed.'); plan.left.push('Stopped before the rest was done.'); break; }
      try {
        const part = c.do === 'speed' && typeof c.from === 'number' && typeof c.to === 'number', now = part ? { ...c, clip: 'part', from: seen(c.from), to: Math.min(seen(c.to), editor.duration()) } : c;
        if (part && now.to - now.from < 0.1) { plan.left.push('That stretch is not in the video, so its speed was left as it is.'); continue; }
        if (part) {
          // The later place first: the piece before a cut keeps its name, the one behind it gets a new one.
          const ops = [now.to, now.from].map(t => ({ type: 'split', at: Math.round(t * 1000) / 1000, ids: films().filter(x => t > x.start + 0.04 && t < x.end - 0.04).map(x => x.id) })).filter(o => o.ids.length);
          if (ops.length && !(await edit(ops, []))) continue;
        }
        let heard = null; const p = await toOps([now], { comp: readProject(editor), selection: editor.selection(), hear: () => (heard ??= listen()), smart, time: seen(time) });
        plan.left.push(...p.left); if (!p.ops.length) continue;
        const was = films(), next = (all, x) => all.filter(y => y.id !== x.id && y.start >= x.start + 0.002).sort((a, b) => a.start - b.start)[0];
        if (!(await edit(p.ops, p.made))) continue;
        if (c.do === 'fade') { plan.made.push(...p.made.map(m => ({ ...m, text: `${m.text} of the new video` }))); continue; }
        moved = true; plan.made.push(...p.made);
        if (c.do !== 'speed') continue;
        // A piece that plays faster is shorter: close the hole behind it, unless there was one before.
        const is = films(), holes = p.ops.map(o => [was.find(x => x.id === o.id), is.find(x => x.id === o.id)]).filter(([a, b]) => a && b).flatMap(([a, b]) => { const n1 = next(was, a), n2 = next(is, b); return n1 && n2 && n1.start - a.end < 0.01 && n2.start - b.end > 0.01 ? [[Math.round(b.end * 1e6) / 1e6, Math.round(n2.start * 1e6) / 1e6]] : []; });
        if (holes.length) await edit([{ type: 'cutRanges', ranges: holes }], []);
      } catch (e) { if (!steps) throw e; plan.left.push(e?.message || 'One of the changes did not work.'); }
    }
    if (f) {
      onStep(`Making the ${FORMATS[f.id]} clip`);
      // Cuts made just now moved the words, so a format with words is only planned on an unchanged timeline.
      if (moved && words.length) { words = []; plan.left.push('The captions of the format were left out because the clip was cut in the same request. Ask for captions next.'); }
      const mid = stamp(editor);
      let r; try { r = await smart.applyFormat(editor, f.id, { face: give.face || null, text: f.setup, words, by, signal }); } catch (e) { r = { ok: false, error: e?.message }; }
      const worked = stamp(editor) !== mid;
      if (r && r.ok === false && !worked) {
        if (!steps) throw signal?.aborted ? new Stopped('Stopped. Nothing was changed.') : new Error(r.error || 'The format could not be made. Nothing was changed.');
        plan.left.push(r.error || 'The format could not be made.');
      } else if (worked) { steps++; plan.made.unshift({ t: 0, text: `${FORMATS[f.id]} format${f.setup ? `, with “${f.setup}”` : ''}` }); if (words.length) plan.made.push({ t: words[0].start, text: 'Captions from your words. Check their times.' }); } else plan.left.push('The format changed nothing.');
    }
    const after = stamp(editor);
    let undone = !steps;
    return {
      made: steps ? plan.made : [], left: [...new Set(plan.left)], changed: steps > 0,
      /** Takes the whole request back, but only while nothing newer is on top of it. */
      async undo() {
        if (undone) return { ok: true };
        if (stamp(editor) !== after) return { ok: false, error: 'You changed something after this. Take that back first with Undo at the top.' };
        for (let i = 0; i < steps; i++) await editor.undo();
        undone = stamp(editor) === before;
        return undone ? { ok: true } : { ok: false, error: 'That could not be taken back completely. Use Undo at the top.' };
      },
    };
  }
  return { hear, fitLines, needs, run, stamp: () => stamp(editor) };
}
