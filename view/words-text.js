// The words of the captions as one text to read. A click on a word goes to that moment and opens it; what is typed there takes
// its place, and the word keeps its time.
import { h, shortTime, toast } from './ui.js';
import { namesLike } from '../speech/names.js';

const PAUSE = 0.8, LONG = 40, STEP = 1200;            // a new paragraph after this pause or this many words; how many words are shown at once
const shown = new Map();                               // project: how many words it shows
const wordText = w => String(Array.isArray(w) ? w[1] : w.w ?? w.text ?? w.word ?? '');
const parts = text => /^([“‘"'([{]*)([\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*)([”’"')\]},.!?;:…]*)$/u.exec(text);

const roundTrips = r => typeof r?.text === 'string' &&
  r.text === (r.words?.length ? r.words.map(wordText) : r.text.trim().split(/\s+/)).join(' ');

/** The captions as paragraphs of words: [{ start, words: [{ id, word, text, start }] }]. `raw(id)` gives a caption as it is kept. Pure. */
export function paragraphs(captions, raw) {
  const out = []; let end = -Infinity;
  for (const c of [...captions].sort((a, b) => a.start - b.start)) {
    const r = raw(c.id) || {}, timed = Array.isArray(r.words) && r.words.length ? r.words : null, text = String(r.text ?? c.text ?? '').split(/\s+/).filter(Boolean), dur = Math.max(0.01, c.end - c.start);
    const words = timed ? timed.map((w, i) => ({ id: c.id, word: i, text: wordText(w), start: c.start + (Number(Array.isArray(w) ? w[0] : w.t ?? w.start) || 0), ...(Array.isArray(w) && w[3] ? { check: true } : {}) })) : text.map((w, i) => ({ id: c.id, word: i, text: w, start: c.start + dur * i / text.length }));
    if (!words.length) continue;
    if (!out.length || c.start - end > PAUSE || out[out.length - 1].words.length >= LONG) out.push({ start: c.start, words: [] });
    out[out.length - 1].words.push(...words); end = c.end;
  }
  return out;
}

/** Gives { el, now }: the text, and a way to mark the word at a moment. `again` draws it anew. */
export function wordsText(ctx, captions, again) {
  const id = ctx.editor.id, all = paragraphs(captions, ctx.raw), total = all.reduce((n, p) => n + p.words.length, 0), most = shown.get(id) || STEP, flat = [], el = h('div', { class: 'cap-text' });
  let lit = null, active = null, restructuring = false, dismissOffer = () => {};
  const controls = h('span', { class: 'cap-timing', role: 'group', 'aria-label': 'Edit word' });
  const button = w => (w.el = h('button', { class: `cap-word${w.check ? ' check' : ''}`, type: 'button', ...(w.check ? { title: 'Not sure about this word' } : {}), onclick: () => open(w) }, w.text));
  // Words the listening was not sure about. Nothing is changed by itself: a press goes to the first one.
  const checks = h('button', { class: 'btn wide cap-checks', type: 'button', onclick: () => { const w = flat.find(x => x.check); if (w) open(w); } });
  const countChecks = () => { const n = flat.filter(w => w.check).length; checks.hidden = !n; checks.textContent = n === 1 ? 'Check 1 marked word' : `Check ${n} marked words`; };
  const sure = w => { if (!w.check) return; w.check = false; w.el.classList.remove('check'); w.el.removeAttribute('title'); countChecks(); };
  async function open(w) {
    if (restructuring) return;
    if (active?.word === w) { active.focus(); return; }
    if (active && !await active.commit()) return;
    if (!w.el.isConnected) return;
    if (restructuring) return;
    // setWord rewrites the entire caption. Never silently discard different text or spacing.
    if (!roundTrips(ctx.raw(w.id))) {
      toast('This caption has separate text or spacing. Edit the full caption to keep it.', true);
      return;
    }
    if (ctx.replacingWords?.()) return;
    const identity = () => {
      const c = ctx.raw(w.id);
      return JSON.stringify([c?.text, c?.words, c?.start, c?.dur, c?.end]);
    };
    let expected = identity();
    const guard = new AbortController();
    const field = h('input', { class: 'cap-type', type: 'text', value: w.text, maxlength: 60, spellcheck: 'false', autocomplete: 'off', 'aria-label': `Correct the word ${w.text}` }); let done = false;
    const time = h('output', { 'aria-live': 'polite' });
    let held = 0, timer = 0;
    const display = () => { time.textContent = (w.start + held * 0.05).toFixed(2) + ' s'; };
    const cancel = () => { clearTimeout(timer); held = 0; display(); };
    const move = async steps => {
      cancel();
      if (!steps || done) return;
      field.focus({ preventScroll: true });
      if (!await save() || done || !field.isConnected) return;
      let moved = false;
      const ok = await ctx.edit(() => {
        if (identity() !== expected || ctx.replacingWords?.()) return null;
        moved = true;
        return { type: 'moveWord', id: w.id, word: w.word, steps };
      }, { keep: true });
      if (!moved) return refused(w.text);
      if (!ok || done || !field.isConnected) return;
      const fresh = paragraphs(ctx.captions().filter(c => c.id === w.id), ctx.raw)[0]?.words[w.word];
      if (!fresh) return;
      expected = identity(); w.start = fresh.start; display(); ctx.editor.seek(w.start + 0.02); preview();
    };
    const start = direction => {
      cancel();
      const tick = () => { held += direction; display(); timer = setTimeout(tick, Math.abs(held) === 1 ? 400 : 120); };
      tick();
    };
    const control = (label, direction) => {
      const b = h('button', { class: 'btn', type: 'button', title: label + ' by 0.05 seconds' }, label);
      b.addEventListener('pointerdown', e => {
        if (e.button || !e.isPrimary) return;
        e.preventDefault(); b.setPointerCapture(e.pointerId); start(direction);
      });
      b.addEventListener('pointerup', () => { if (held) move(held); });
      b.addEventListener('pointercancel', cancel);
      b.addEventListener('lostpointercapture', cancel);
      b.addEventListener('click', e => { if (!e.detail) move(direction); });
      return b;
    };
    const actual = () => ctx.editor.comp?.tracks.flatMap(t => t.clips).find(c => c.id === w.id);
    let draft = null;
    const restore = () => {
      if (!draft) return;
      draft.clip.text = draft.text; delete draft.clip._layout; draft = null; ctx.redraw();
    };
    const preview = () => {
      w.el.textContent = field.value.trim() || w.text;
      const c = actual(); if (!c) return;
      if (draft?.clip !== c) draft = { clip: c, text: c.text };
      let index = 0;
      const timed = ctx.raw(w.id)?.words;
      c.text = timed?.length
        ? timed.map((other, i) => i === w.word ? field.value.trim() || wordText(other) : wordText(other)).join(' ')
        : draft.text.replace(/\S+/g, token => index++ === w.word ? field.value.trim() || token : token);
      delete c._layout; ctx.redraw();
    };
    const saveNow = async (offer = false) => {
      let text = field.value.trim().replace(/\s+/g, ' ');
      const old = w.text, from = parts(old), to = parts(text);
      if (restructuring) return false;
      if (text === old) { restore(); return true; }
      const correction = from && to && from[2] !== to[2];
      const change = offer && correction;
      if (correction && text === to[2]) field.value = text = from[1] + text + from[3];
      // A deletion or an untimed split changes subsequent word indexes.
      const rebuild = !text || (text.includes(' ') && !ctx.raw(w.id)?.words?.length);
      if (rebuild) { restructuring = true; field.readOnly = true; }
      const side = el.closest('.side'), pending = new AbortController();
      let line;
      const dismiss = () => { pending.abort(); line?.remove(); };
      dismissOffer();
      dismissOffer = dismiss;
      if (change) for (const event of ['click', 'input', 'keydown']) {
        document.addEventListener(event, e => {
          if (line?.contains(e.target) || (event === 'keydown' && e.key === 'Tab')) return;
          dismiss();
        }, { capture: true, signal: pending.signal });
      }
      restore();
      w.text = text; w.el.textContent = text;
      let sentSingle = false;
      const savedSingle = await ctx.edit(() => {
        const r = ctx.raw(w.id);
        if (identity() !== expected || ctx.replacingWords?.() || !roundTrips(r) || (r.words?.length ? r.words.map(wordText) : r.text.split(' '))[w.word] !== old) return null;
        const editor = ctx.wordInspector;
        const area = editor?.id === w.id && editor.area.isConnected ? editor.area : null;
        // A second edit can start before the storage transaction completes.
        if (area && area.value === r.text && area.saved === r.text) {
          const tokens = r.words?.length ? r.words.map(wordText) : r.text.split(' ');
          tokens.splice(w.word, 1, ...(text ? [text] : []));
          area.value = area.saved = tokens.join(' ');
        }
        sentSingle = true;
        return { type: 'setWord', id: w.id, word: w.word, text };
      }, { keep: true });
      const ok = sentSingle && savedSingle;
      if (rebuild) { restructuring = false; field.readOnly = false; }
      if (!ok) return refused(old);
      if (change && ok && !pending.signal.aborted) {
        // Done can rebuild the transcript. Resolve both the anchor and the targets after saving.
        const anchor = controls.isConnected ? controls : side?.querySelectorAll('.cap-word')[flat.indexOf(w)];
        // setWord reconstructs text with single spaces. Skip clips where this would erase formatting or unrelated text.
        const safe = c => roundTrips(ctx.raw(c.id));
        const matches = () => paragraphs(ctx.captions().filter(c => ids.has(c.id) && safe(c)), ctx.raw)
          .flatMap(p => p.words).flatMap(other => {
            if (other.id === w.id && other.word === w.word) return [];
            const m = parts(other.text);
            if (!m || m[2].toLowerCase() !== from[2].toLowerCase() || m[2] === to[2]) return [];
            return [{ type: 'setWord', id: other.id, word: other.word, text: m[1] + to[2] + m[3] }];
          });
        const ids = new Set(captions.map(c => c.id));
        const snapshot = () => JSON.stringify(ctx.captions().filter(c => ids.has(c.id)).map(c => {
          const r = ctx.raw(c.id);
          return [c.id, r?.text, r?.words, c.start, c.end];
        }));
        const saved = snapshot(), ops = matches(), count = ops.length;
        if (anchor && count) {
          const apply = async () => {
            if (pending.signal.aborted || !line.isConnected) return;
            dismiss();
            // Validate at dispatch, after earlier queued edits. One array is one Undo.
            const targets = new Map(ops.map(op => [JSON.stringify([op.id, op.word]), op.text]));
            const visible = flat.filter(v => targets.has(JSON.stringify([v.id, v.word])));
            for (const v of visible) v.el.disabled = true;
            if (!done) field.focus({ preventScroll: true });
            let sent = false;
            const ok = await ctx.edit(() => {
              if (snapshot() !== saved) return null;
              sent = true;
              return ops;
            }, { keep: true });
            for (const v of visible) v.el.disabled = false;
            if (!sent || !ok) {
              toast('The other words changed. Only the first correction was kept. Check the captions before trying again.', true);
              if (el.isConnected && !active) again();
              else if (el.isConnected) {
                for (const v of visible) {
                  const r = ctx.raw(v.id);
                  const value = r?.words?.length ? r.words.map(wordText)[v.word] : r?.text?.split(/\s+/)[v.word];
                  if (value != null) v.el.textContent = v.text = value;
                }
              }
              return;
            }
            if (!el.isConnected) return;
            // Never rebuild over a new draft typed while the batch was saving.
            for (const v of visible) v.el.textContent = v.text = targets.get(JSON.stringify([v.id, v.word]));
            active?.refresh();
          };
          const label = 'Change the other ' + (count === 1 ? '' : count + ' ') + '"' + from[2] + '" too';
          line = h('span', { class: 'quiet cap-others', style: { display: 'block' } },
            h('button', { type: 'button', class: 'btn plain', title: 'Includes other capitalizations and names. Use the exact spelling “' + to[2] + '” for all matches.', style: { maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: 'inherit' }, onclick: apply }, label));
          anchor.after(line);
        }
      }
      if (!line) dismiss();
      if (ok && rebuild && el.isConnected) { finish(); again(); return true; }
      if (ok) { expected = identity(); sure(w); }
      if (!done && field.value.trim() !== w.text) preview();
      return ok;
    };
    let saving = null, conflict = false;
    function refused(old) {
      const r = ctx.raw(w.id), v = r?.words?.[w.word];
      const current = r?.words?.length ? (Array.isArray(v) ? v[1] : v?.w ?? v?.text ?? v?.word) : r?.text?.trim().split(/\s+/)[w.word];
      w.text = current ?? old; w.el.textContent = current ?? '';
      conflict = true;
      expected = identity();
      for (const slot of flat.filter(v => v.id === w.id)) {
        const value = r?.words?.length ? r.words.map(wordText)[slot.word] : r?.text?.trim().split(/\s+/)[slot.word];
        slot.el.textContent = slot.text = value ?? '';
      }
      time.textContent = 'Current caption: ' + (r?.text ?? 'removed');
      ctx.deferTranscript?.();
      toast('Correction not saved. Check the current word, then press Enter to retry or Escape to cancel.', true);
      field.focus({ preventScroll: true });
      return false;
    }
    function save(offer = false) {
      if (saving) return saving;
      if (done) return Promise.resolve(false);
      if (conflict && !offer) return Promise.resolve(refused(w.text));
      conflict = false;
      field.readOnly = true;
      saving = saveNow(offer).finally(() => { saving = null; field.readOnly = false; });
      return saving;
    }
    const finish = () => {
      if (done) return;
      if (ctx.commitWord === commit) delete ctx.commitWord;
      guard.abort();
      done = true; active = null; cancel(); restore(); controls.remove();
      ctx.wordInput?.();
      w.el.removeAttribute('aria-pressed'); w.el.textContent = w.text;
    };
    const commit = async (offer = false) => {
      if (!await save(offer)) return false;
      finish(); ctx.resumeTranscript?.(); return true;
    };
    commit.writing = () => !!saving;
    commit.dirty = () => !!saving || conflict || field.value.trim() !== w.text;
    ctx.commitWord = commit;
    const close = async keep => {
      if (saving) return false;
      if (keep && !await commit(true)) return false;
      if (!keep) { finish(); ctx.resumeTranscript?.(); }
      w.el.focus({ preventScroll: true }); return true;
    };
    const accept = h('button', { type: 'button', class: 'btn main', onclick: async () => {
      const side = el.closest('.side');
      if (!await close(true) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      // Saving typed text can rebuild the list before the confirmation.
      const word = w.el.isConnected ? w.el : side?.querySelectorAll('.cap-word')[flat.indexOf(w)];
      if (word?.textContent === w.text) word.animate([{ backgroundColor: 'var(--accent-soft)' }, { backgroundColor: 'color-mix(in srgb, var(--accent) 35%, var(--panel))' }, {}], 480);
    } }, 'Done');
    const right = async () => {
      if (saving || done) return;
      const ok = await ctx.edit(() => identity() === expected && !ctx.replacingWords?.() ? { type: 'setWord', id: w.id, word: w.word, text: w.text } : null, { keep: true });
      if (!ok || done) return;
      expected = identity(); sure(w); close(false);
    };
    const use = name => { const p = parts(w.text); field.value = (p ? p[1] : '') + name + (p ? p[3] : ''); preview(); close(true); };
    const help = w.check ? [h('button', { type: 'button', class: 'btn', onclick: right }, 'It is right'), ...namesLike(w.text).map(n => h('button', { type: 'button', class: 'btn', onclick: () => use(n) }, n))] : [];
    controls.replaceChildren(field, accept, ...help, control('Earlier', -1), control('Later', 1), time);
    controls.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); } };
    active = { word: w, finish, commit, focus: () => field.focus(), refresh: () => {
      if (field.value.trim() !== w.text) { draft = null; preview(); }
    } };
    field.addEventListener('input', () => { preview(); ctx.wordInput?.(); });
    // Only an action inside this document commits. Window blur and redraw do not.
    const outside = e => !done && !controls.contains(e.target);
    const gesture = e => e.target.closest?.('.tl,.picture') && !e.target.closest('button,input,select,textarea,a,[role="button"]');
    const action = e => e.target.closest?.('button,a,input,select,textarea,label,summary,[role="button"]') || e.target;
    const watch = (type, fn) => document.addEventListener(type, fn, {capture:true, signal:guard.signal});
    watch('pointerdown', async e => {
      if (!outside(e) || !commit.dirty() || e.button !== 0) return;
      if (gesture(e)) { ctx.gestureWord = commit(); return; }
      const target = action(e);
      e.preventDefault(); e.stopImmediatePropagation();
      if (await commit() && target.isConnected && target.matches?.('input,textarea,select')) target.focus({preventScroll:true});
    });
    watch('focusin', e => {
      if (!outside(e) || !e.relatedTarget || e.target === document.body || !commit.dirty()) return;
      void commit();
    });
    watch('click', async e => {
      if (gesture(e) || !outside(e) || !commit.dirty()) return;
      const target = action(e);
      e.preventDefault(); e.stopImmediatePropagation();
      if (await commit() && target.isConnected && !target.hidden && !target.disabled) {
        target.focus?.({preventScroll:true}); target.click?.();
      }
    });
    field.addEventListener('keyup', e => {
      if (held && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); move(held); }
    });
    field.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault(); if (!e.repeat) start(e.key === 'ArrowLeft' ? -1 : 1); return;
      }
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); close(true); }
      else if (e.key === 'Tab' && !e.isComposing) { void commit(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(false); }
    });
    ctx.editor.pause(); ctx.editor.seek(w.start + Math.max(0.02, 1 / ctx.size().fps));
    w.el.setAttribute('aria-pressed', 'true');
    let last = w.el;
    while (last.nextElementSibling && last.nextElementSibling.offsetTop === w.el.offsetTop) last = last.nextElementSibling;
    last.after(controls); display(); field.focus({ preventScroll: true }); field.select();
    controls.scrollIntoView({ block: 'nearest' });
  }
  let left = most;
  for (const p of all) {
    if (left <= 0) break; const some = p.words.slice(0, left); left -= some.length; flat.push(...some);
    el.append(h('div', { class: 'cap-say' }, h('time', null, shortTime(p.start)), h('p', null, some.flatMap(w => [button(w), ' ']))));
  }
  if (total > most) el.append(h('button', { class: 'btn wide', type: 'button', onclick: async () => { if (ctx.commitWord && !await ctx.commitWord()) return; shown.set(id, most + STEP); again(); } }, `Show more, ${total - most} words are left`));
  /** The word that is said at `t`. */
  const now = t => {
    let a = 0, b = flat.length; while (a < b) { const m = (a + b) >> 1; if (flat[m].start <= t + 1e-6) a = m + 1; else b = m; }
    const w = flat[a - 1] && t - flat[a - 1].start < 2 ? flat[a - 1] : null; if (w === lit && (!w || w.el.classList.contains('now'))) return;
    lit?.el.classList.remove('now'); lit = w; w?.el.classList.add('now');
  };
  now(ctx.editor.time()); countChecks();
  return { el: h('div', { class: 'cap-transcript' }, checks, el), now, destroy: () => { if (active) dismissOffer(); active?.finish(false); } };
}
