// The chat box: say what you want, see it on the timeline, take it back with one press.
// Plain requests are done here at once, without an AI. Anything else goes to the person's own ChatGPT, Claude or Gemini:
// one press copies the request and opens the maker's page, and the person checks the list before applying it. This page sends nothing.
import { h, put, icon, shortTime } from '../view/ui.js';
import { analyzeAudio, makeCaptions, suggestZooms, applyFormat } from '../smart/index.js';
import { FORMATS, clipList, clock } from './changes.js';
import { tell, understand } from './understand.js';
import { readLines } from './ask.js';
import { readProject, runner, Stopped } from './run.js';
import { cameraBox } from './face.js';
import { assistant } from './assistant.js';

const CAN = ['Cut the first 3 seconds', 'Cut 0:05 to 0:08', 'Keep only 0:10 to 0:30', 'Cut the quiet parts', 'Make it 30 seconds long', 'Zoom in here', 'Zoom in on the loud moments', 'Slow this down', 'Speed it up 2x', 'Make the game quieter', 'Mute the music', 'Add text "wait for it"', 'Make the captions bigger and red', 'Make it vertical', 'Fade in and out', 'Make a Story Time clip', 'Make a Fight clip', 'Make a Funny Moment clip', 'Undo'];
/** Asked for one of the three starts by its name: they open as pictures of the person's own video. */
const START = /^(?:make|turn) (?:it |this )?(?:into )?(?:an? )?(?:story ?time|fight|funny moment)(?:,? (?:or |and )?(?:an? )?(?:story ?time|fight|funny moment))*(?: clip)?[.!]?$/i;
/** What fits the timeline as it is now, four at most. */
function ideas(s, starts) {
  const list = [];
  if (s.picked && s.pieces.length > 1) list.push(['cut', 'Delete this']);
  list.push(['cut', 'Cut the quiet parts']);
  if (starts && !s.bar) list.push(['film', 'Make a Story Time, Fight or Funny Moment']);
  list.push(['spark', 'Zoom in on the loud moments']);
  if (s.captions) list.push(['spark', 'Make the captions bigger']); else if (s.total > 60) list.push(['cut', 'Make it 30 seconds long']); else if (s.wide) list.push(['film', 'Make it vertical']);
  if (s.music) list.push(['spark', 'Make the music quieter']);
  return list.slice(0, 4);
}
const SEEN = 5;

/** Copies at the moment of the press, so it is done before the maker's page opens in front. */
function copyNow(text) {
  let done = false;
  const put1 = e => { e.clipboardData.setData('text/plain', text); e.preventDefault(); done = true; };
  document.addEventListener('copy', put1, true);
  try { document.execCommand('copy'); } catch { /* the other way below */ }
  document.removeEventListener('copy', put1, true);
  if (done) return Promise.resolve(true);
  return navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
}

export function mountChat(element, editor, smart = { analyzeAudio, makeCaptions, suggestZooms, applyFormat }) {
  const work = runner(editor, smart), leave = [];
  let running = null, gone = false, last = null, shown = '';
  const state = () => {
    const comp = readProject(editor), rows = clipList(comp), has = f => rows.some(f);
    return { total: editor.duration(), time: editor.time(), pieces: comp.main.map(v => [v.start, v.start + v.dur]), picked: editor.selection().length, wide: comp.width > comp.height, voice: has(x => x.track.kind === 'voice'), music: has(x => x.kind === 'music'),
      captions: has(x => x.kind === 'caption' && x.clip.part !== 'bar'), bar: has(x => x.kind === 'caption' && x.clip.part === 'bar') };
  };
  const log = h('div', { class: 'ai-log', role: 'log', 'aria-live': 'polite' });
  const input = h('textarea', { class: 'ai-input', rows: 2, maxlength: 600000, placeholder: 'Say what you want to change', 'aria-label': 'Say what you want to change' });
  const go = h('button', { class: 'btn main ai-go', type: 'submit' }, 'Do it');
  const own = h('button', { class: 'ai-link', type: 'button', onclick: () => { const t = input.value.trim(); if (!t) { input.focus(); note('Write what you want first. Then your own AI can plan it.'); return; } input.value = ''; fit(); offer(t, add(h('div', { class: 'ai-turn' }, h('div', { class: 'ai-said' }, t)))); } }, 'Ask an AI');
  const form = h('form', { class: 'ai-form' }, input, h('div', { class: 'ai-send' }, own, go));
  const start = h('div', { class: 'ai-start' }, h('p', { class: 'ai-hello' }, 'Type an edit. Press Undo all of it under the result before editing again.'),
    h('div', { class: 'ai-examples' }));
  const starts = () => !!(editor.openFirst && editor.parts?.first?.openFirst && editor.parts.formats);
  const suggest = () => {
    let list; try { list = ideas(state(), starts()); } catch { list = ideas({ pieces: [], total: 0 }); }
    const key = list.map(x => x[1]).join('|'); if (key === shown) return; shown = key;
    put(start.lastChild, list.map(([i, t]) => h('button', { class: 'ai-example', type: 'button', onclick: () => ask(t) }, icon(i), h('span', null, t))));
  };
  const root = h('section', { class: 'ai', 'aria-label': 'Ask for a change' },
    h('header', { class: 'ai-head' }, h('h2', null, 'Ask for a change'), h('span', { class: 'ai-state', title: 'Plain requests run inside this page. Bigger ones go through your own ChatGPT, Claude or Gemini.' }, 'Built in, no account')),
    log, form);
  log.append(start); put(element, root); suggest();
  for (const name of ['change', 'select']) { const off = editor.on?.(name, suggest); if (typeof off === 'function') leave.push(off); }
  addEventListener('editor-parts', suggest); leave.push(() => removeEventListener('editor-parts', suggest));

  // The newest answer stays in view, also when the box or an answer changes its size a moment later. Scrolling by hand ends that until the next answer.
  let stick = true;
  const bottom = () => { log.scrollTop = log.scrollHeight; };
  const down = target => {
    stick = !target;
    if (target) log.scrollTop += target.getBoundingClientRect().top - log.getBoundingClientRect().top - 4;
    else bottom();
  };
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (stick) bottom(); }) : null;
  sizes?.observe(log); sizes?.observe(start); leave.push(() => sizes?.disconnect());
  for (const name of ['wheel', 'touchmove', 'pointerdown']) log.addEventListener(name, () => { stick = false; }, { passive: true });
  const add = el => { start.classList.add('small'); log.append(el); sizes?.observe(el); while (log.children.length > 41) log.children[1].remove(); down(); return el; };
  const note = (text, bad = false) => add(h('div', { class: `ai-card${bad ? ' bad' : ''}` }, h('p', null, text)));
  const fit = () => { input.style.height = 'auto'; input.style.height = `${Math.min(140, input.scrollHeight + 2)}px`; };
  const busy = on => { running = on; go.textContent = on ? 'Stop' : 'Do it'; go.classList.toggle('main', !on); root.classList.toggle('busy', !!on); };

  form.addEventListener('submit', e => { e.preventDefault(); if (running) { running.abort(); return; } const t = input.value.trim(); if (!t) { input.focus(); return; } input.value = ''; fit(); ask(t); });
  input.addEventListener('input', fit);
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!running) form.requestSubmit(); } });
  // Typing in the box must never press a shortcut of the editor.
  root.addEventListener('keydown', e => { if (e.target.closest('textarea, input')) e.stopPropagation(); });

  function ask(text) {
    if (running) return;
    if (START.test(text.trim()) && starts()) { editor.openFirst(); return; }
    if (/^[\s\x60]*[\[{]|"(?:marks|changes|lines)"\s*:/.test(text)) { external.paste(text);return; }
    const turn = add(h('div', { class: 'ai-turn' }, h('div', { class: 'ai-said' }, text)));
    if (!(editor.duration() > 0)) { turn.append(h('div', { class: 'ai-card' }, h('p', null, 'Open a video first. Then ask again.'))); down(); return; }
    if (/^(?:please\s+)?(?:don['’]?t|do not|never)\s+(?:cut(?: out)?|remove|delete|trim)\s+(?:the\s+)?(?:first|last)\s+(?:\d+(?:\.\d+)?|one|two|three)\s*(?:s|secs?|seconds?)[.!]?$/i.test(text.trim())) {
      turn.append(h('div', { class: 'ai-card' }, h('p', null, 'Nothing changed. I left that part in place. This does not lock it against future edits.'))); down(); return;
    }
    const got = understand(text, state());
    if (got.action === 'help') { help(turn); return; }
    if (got.action) { back(got.action, turn); return; }
    if (!got.changes.length) { if (got.rest.length || !got.says.length) offer(text, turn, got); else { turn.append(h('div', { class: 'ai-card' }, got.says.map(t => h('p', null, t)))); down(); } return; }
    // Half understood or not sure: nothing is done before the person says yes.
    if (got.rest.length || got.asks.length || got.choice) { confirm(text, turn, got); return; }
    doIt(got.changes, { turn, tips: got.says });
  }
  function help(turn) {
    turn.append(h('div', { class: 'ai-card' }, h('p', null, 'I am not an AI. I know plain requests like these, also several in one line. Press one to put it in the box.'),
      h('div', { class: 'ai-makers' }, CAN.map(t => h('button', { class: 'ai-maker', type: 'button', onclick: () => { input.value = t; fit(); input.focus(); } }, t))), h('p', { class: 'quiet' }, 'For anything else, your own ChatGPT, Claude or Gemini can plan it. Then you paste its answer here.'))); down();
  }
  /** "Undo" and "redo", typed. */
  async function back(way, turn) {
    const was = work.stamp(); let text = '';
    if (way === 'undo' && last) { const u = await last(); if (u.ok) text = 'Taken back.'; last = null; }
    if (!text) { await editor[way](); text = work.stamp() !== was ? (way === 'undo' ? 'Took back the last change.' : 'Put back.') : way === 'undo' ? 'There is nothing to take back.' : 'There is nothing to put back.'; }
    turn.append(h('div', { class: 'ai-card' }, h('p', null, text))); down();
  }
  function confirm(text, turn, got) {
    const total = editor.duration(), stamp = work.stamp(), trouble = h('p', { class: 'ai-left', role: 'status' });
    const yes = (list, label, main) => h('button', { class: `btn${main ? ' main' : ''}`, type: 'button', onclick: () => { if (running) return; if (work.stamp() !== stamp) { trouble.textContent = 'The project changed after this. Ask again, so that the times fit.'; return; } card.remove(); doIt(list, { turn, tips: got.says }); } }, label);
    const plans = got.changes.map(c => tell(c, total)), cut = got.choice && got.changes.find(c => c.do === 'length');
    const card = h('div', { class: 'ai-card ask' }, got.rest.length ? h('p', null, `I did not understand “${got.rest.join('”, “').slice(0, 160)}”.`) : null, got.asks.map(t => h('p', null, t)),
      cut && plans.length === 1 ? h('p', null, `Which ${shortTime(cut.seconds)}? The rest is taken out.`) : [h('p', null, 'Nothing is done yet. I would do this:'), h('ul', { class: 'ai-done' }, plans.filter((_, i) => !(cut && got.changes[i] === cut)).map(t => h('li', null, h('span', null, t))))],
      h('div', { class: 'ai-row' }, cut ? got.choice.map(([how, label], i) => yes(got.changes.map(c => (c === cut ? { ...c, how } : c)), label, i === 0)) : yes(got.changes, got.rest.length ? 'Do only this' : got.judge && got.changes.length === 1 && got.changes[0].do === 'silences' ? 'Cut the quiet parts' : 'Yes, do it', true),
        h('button', { class: 'btn plain', type: 'button', onclick: () => { put(card, h('p', null, 'Left as it was.')); } }, 'No')), trouble,
      got.rest.length ? h('button', { class: 'ai-link', type: 'button', onclick: () => { card.remove(); offer(text, turn); } }, 'Let my own AI plan all of it') : got.judge ? h('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); offer(text, turn); } }, 'Ask an AI') : null);
    turn.append(card); down();
  }

  /** Asks for what only the person knows, then runs the list. */
  function doIt(changes, { turn, by = 'Chat box', say = '', tips = [] }) {
    const need = work.needs(changes);
    if (!need.words && !need.format) { run(changes, { turn, by, say, tips, give: {} }); return; }
    const bar = need.format?.id === 'white-bar', fitting = new AbortController();
    let timed = null, wait = false;
    const words = h('textarea', { class: 'ai-input', rows: 3, placeholder: 'Type what is said or paste timed lines', 'aria-label': 'What is said' });
    const heard = h('p', { class: 'quiet', role: 'status' });
    const line = bar ? h('input', { class: 'ai-input', maxlength: 90, value: need.format.setup, placeholder: 'Fighting an iron golem', 'aria-label': 'The line in the white bar' }) : null;
    const make = h('button', { class: 'btn main', type: 'button', onclick: () => finish() }, need.format ? `Make the ${FORMATS[need.format.id]} clip` : 'Add captions');
    const ready = () => { make.disabled = wait || (need.format ? !camera?.chosen() || (bar && !line.value.trim()) : !timed && !words.value.trim()); };
    const camera = need.format ? cameraBox(editor, () => ready()) : null;
    const close = () => { fitting.abort(); camera?.destroy(); card.remove(); };
    const finish = () => { const give = { timed, words: timed ? '' : words.value.trim(), ...(line ? { setup: line.value.trim() } : {}), face: camera?.value() || null }; close(); run(changes, { turn, by, say, tips, give }); };
    const read = async () => {
      const v = words.value, lines = readLines(v); timed = null; wait = false;
      if (!lines) {
        if (/"lines"|"from"|```/.test(v)) { wait = true; heard.textContent = 'That answer is not complete. Copy all of it, down to its last bracket, and paste it again.'; }
        ready(); return;
      }
      wait = true; ready();
      if (!lines.length) { heard.textContent = 'There are no spoken words in that answer. Type the words yourself.'; return; }
      try {
        const got = await work.fitLines(lines, { inFile: false, signal: fitting.signal, onProgress: p => { heard.textContent = `Laying the words over the sound, ${Math.round(p * 100)}%`; } });
        if (words.value !== v || fitting.signal.aborted) return;
        if (!got.length) { heard.textContent = 'None of those words lie in what is left of your video.'; return; }
        timed = got; wait = false; heard.textContent = `${got.length} words found, with their times.`; ready();

      } catch (e) { if (!fitting.signal.aborted) heard.textContent = e?.message || 'The words could not be laid over the sound.'; }
    };
    const card = h('div', { class: 'ai-card ask' },
      camera?.el, line && h('label', { class: 'ai-label' }, 'The line in the white bar. Say what the clip is about.', line),
      h('div', { class: 'ai-label' }, need.format ? 'Captions. You can leave this out.' : 'Type the spoken words or use the editor’s caption tool.'),heard,words,
      h('div', { class: 'ai-row' }, make, h('button', { class: 'btn plain', type: 'button', onclick: () => { close(); turn.append(h('div', { class: 'ai-card' }, h('p', null, 'Left as it was.'))); } }, 'Cancel')));
    line?.addEventListener('input', ready); words.addEventListener('input', read); leave.push(close);
    ready(); turn.append(card); down(); (line || words).focus({ preventScroll: true });
  }
  async function run(changes, { turn, by, say, tips = [], give }) {
    if (running) return;
    const stop = new AbortController(), step = h('span', null, 'Starting'), card = h('div', { class: 'ai-card work' }, h('span', { class: 'ai-spin', 'aria-hidden': 'true' }), step);
    turn.append(card); down(); busy(stop);
    try { const r = await work.run(changes, { by, give, signal: stop.signal, onStep: t => { step.textContent = t; } }); r.left.unshift(...tips); result(card, r, say); }
    catch (e) {
      const stopped = e instanceof Stopped || stop.signal.aborted;
      card.className = `ai-card${stopped ? '' : ' bad'}`; put(card, h('p', null, stopped ? 'Stopped. Nothing was changed.' : e?.message || 'That did not work. Nothing was changed.'));
    } finally { busy(null); if (!gone) down(); }
  }

  function result(card, r, say) {
    const rows = r.made.map(m => h('li', null, h('button', { class: 'ai-time', type: 'button', title: 'Go there', onclick: () => editor.seek(Math.min(m.t, editor.duration())) }, clock(m.t)), h('span', null, m.text)));
    const more = rows.length > SEEN ? h('button', { class: 'ai-link', type: 'button', onclick: () => { put(list, rows); more.remove(); } }, `Show all ${rows.length}`) : null, list = h('ul', { class: 'ai-done' }, rows.slice(0, SEEN));
    const take = async () => {
      undo.disabled = true; const u = await r.undo(); if (last === take) last = null;
      if (u.ok) { card.classList.add('undone'); put(undo, 'Taken back'); trouble.textContent = ''; } else { undo.disabled = false; trouble.textContent = u.error; }
      return u;
    };
    const undo = h('button', { class: 'btn', type: 'button', onclick: take }, icon('undo'), 'Undo all of it'), trouble = h('p', { class: 'ai-left', role: 'status' });
    if (r.changed) last = take;
    card.className = `ai-card${r.changed ? ' ok' : ''}`;
    put(card, h('p', { class: 'ai-title' }, r.changed ? `Done, ${r.made.length} ${r.made.length === 1 ? 'change' : 'changes'}` : 'Nothing was changed'), say ? h('p', null, `Your AI says: ${say}`) : null, rows.length ? list : null, more, r.changed && r.made.some(m => m.t > 0) ? h('p', { class: 'quiet' }, 'These times are from before the change.') : null,
      r.left.length ? h('div', { class: 'ai-left' }, r.left.slice(0, 6).map(t => h('p', null, t))) : null, r.changed ? h('div', { class: 'ai-row' }, undo) : null, trouble);
  }

  /** The way to a real AI: copy and open, then paste the answer. */
  const external=assistant({editor,root,add,down,copyNow,leave,input,fit})
  function offer(text,turn){external.offer(text,turn)}

  return { ask, destroy() { gone = true; running?.abort(); for (const f of leave) f(); put(element); } };
}
