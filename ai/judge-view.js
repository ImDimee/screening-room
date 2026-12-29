// "Let my own AI judge it", as the person sees it: what goes to the AI is shown first, its answer becomes marks with a reason each,
// and nothing is cut before a press. This page sends nothing by itself.
import { h, put, icon, toast } from '../view/ui.js';
import { clipList, clock, joinRanges, FORMATS } from './changes.js';
import { AIS } from './ask.js';
import { readProject } from './run.js';
import { FORMAT_MAX, TASTE_MAX, pickTimes, readFormat, readJudgement, writeJudgeRequest } from './judge.js';
import { makeSheets } from './sheet.js';
import { FORMAT_TEXTS, GUIDE, SHOW_UNTESTED } from './texts.js';

const TASTE = 'screening-room.my-taste', SAY = { out: 'Take out', keep: 'Keep', listen: 'Listen' };
const kept = { get() { try { return (localStorage.getItem(TASTE) || '').slice(0, TASTE_MAX); } catch { return ''; } }, set(v) { try { localStorage.setItem(TASTE, v.slice(0, TASTE_MAX)); } catch { /* then only for now */ } } };
const long = s => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s * 10) / 10} s`);

/** The words on the timeline: what the captions say, and when. */
const wordsOf = editor => clipList(readProject(editor)).filter(c => c.kind === 'caption' && c.clip.part !== 'bar' && !c.track.hidden && !c.clip.hidden).map(c => ({ start: c.start, end: c.end, text: String(c.clip.text || '') }));

export function judging({ editor, work, down, run, doIt, copyNow, pickBox, showPicked, showMarks, leave }) {
  let open = null;

  /** The request: words, pictures, and what the AI should know. `kind` is the name of a format to start with. */
  function ask(wish, turn, kind = '') {
    open?.end(); showMarks([]);
    const stop = new AbortController(), stamp = work.stamp(), duration = editor.duration(), words = wordsOf(editor), urls = [];
    let heard = null, sheets = [], shared = null, text = '';
    const formats = FORMAT_TEXTS.filter(f => f.tested || SHOW_UNTESTED).map(f => ({ ...readFormat(f.text), id: f.id, tested: f.tested }));
    const state = h('p', { class: 'quiet', role: 'status' }), wrong = h('p', { class: 'ai-left', role: 'status' }), told = h('p', { class: 'quiet', role: 'status' }), plainText = pickBox('The request to copy');
    const seen = h('textarea', { class: 'ai-input ai-sent', rows: 9, readonly: true, 'aria-label': 'The text your AI gets' }), pics = h('div', { class: 'ai-sheets' }), shareState = h('p', { class: 'ai-left', role: 'status' });
    const taste = h('textarea', { class: 'ai-input', rows: 2, maxlength: TASTE_MAX, placeholder: 'For example: I like quiet, awkward endings', 'aria-label': 'My taste', oninput: () => { kept.set(taste.value); write(); } }); taste.value = kept.get();
    const choose = h('select', { class: 'ai-input', 'aria-label': 'Kind of clip', onchange: () => write() }, h('option', { value: '' }, 'No special kind'), formats.map(f => h('option', { value: f.id }, `${f.name}${f.tested ? '' : ' (not tested yet)'}`)));
    if (formats.some(f => f.id === kind)) choose.value = kind;
    const format = () => (choose.value === 'shared' ? shared : formats.find(f => f.id === choose.value)) || null;
    const file = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, onchange: async () => {
      const f = file.files[0]; file.value = ''; if (!f) return;
      const got = f.size > FORMAT_MAX * 4 ? readFormat('x'.repeat(FORMAT_MAX + 1)) : readFormat(await f.text());
      if (got.error) { shareState.textContent = got.error; return; }
      shared = got; shareState.textContent = ''; choose.querySelector('[value=shared]')?.remove(); choose.append(h('option', { value: 'shared' }, `${got.name} (your file)`)); choose.value = 'shared'; write();
    } });
    /** A format is only a text, so it can be saved, changed in any text program and given to somebody else. */
    const saveFormat = () => { const f = format(); if (!f) { shareState.textContent = 'Pick a kind of clip first.'; return; } save(new Blob([f.text + '\n'], { type: 'text/plain' }), `${f.name.replace(/[^\w ]+/g, '').trim() || 'format'}.txt`); };
    const write = () => { text = writeJudgeRequest(wish, { duration, words, heard, pictures: sheets.reduce((n, s) => n + s.times.length, 0), sheets: sheets.length, guide: GUIDE, format: format(), taste: taste.value }); seen.value = text; };

    const links = AIS.map(a => h('a', { class: 'ai-maker', href: a.url, target: '_blank', rel: 'noopener noreferrer', title: `Copies the text and opens ${a.name}`, onclick: () => {
      told.textContent = `Copied. Paste it into ${a.name} with Ctrl+V, but do not send it yet. ${a.age}`; const t = text; paste.hidden = false; down();
      copyNow(t).then(ok => { if (!ok) { told.textContent = `Your browser did not copy it. The text is selected below. Press Ctrl+C, then paste it into ${a.name} with Ctrl+V. ${a.age}`; showPicked(plainText, t); } });
    } }, a.name));
    const pictureStep = h('div', { class: 'ai-step', hidden: true });
    const box = h('textarea', { class: 'ai-input', rows: 2, placeholder: 'Paste the answer here', 'aria-label': 'Paste the answer here', oninput: () => read(box.value) });
    const paste = h('div', { class: 'ai-paste' }, h('label', { class: 'ai-label' }, h('b', null, '3'), 'Send it, copy the whole answer and paste it here.', box), wrong);
    const ready = h('div', { class: 'ai-step', hidden: true },
      h('p', { class: 'ai-label' }, 'This is all that leaves your PC, and only when you paste it: the text below', h('span', { class: 'ai-andpics' }, ' and the small pictures'), '. Not your video, not its sound, no file names.'), pics, seen,
      h('div', { class: 'ai-label' }, h('b', null, '1'), 'Press yours. That copies the text and opens it.'), h('div', { class: 'ai-makers' }, links), told, plainText, pictureStep, paste);
    const card = h('div', { class: 'ai-card ask ai-judge' },
      h('p', null, 'Your own AI looks for the good part and says why. You see its marks first. Nothing is cut before you say so.'),
      h('label', { class: 'ai-label' }, 'Kind of clip', choose),
      h('div', { class: 'ai-row' }, h('button', { class: 'ai-link', type: 'button', onclick: () => file.click() }, 'Use a format file'), h('button', { class: 'ai-link', type: 'button', onclick: saveFormat }, 'Save this format as a file'), file), shareState,
      h('label', { class: 'ai-label' }, 'My taste, if you like', taste),
      words.length ? null : h('div', { class: 'ai-left' }, h('p', null, 'There are no captions yet, so your AI cannot know what is said. It judges much better with the words.'), h('button', { class: 'btn', type: 'button', onclick: () => { end(); card.remove(); doIt([{ do: 'captions' }], { turn }); } }, 'Add captions first')),
      state, ready);
    const end = () => { stop.abort(); for (const u of urls.splice(0)) URL.revokeObjectURL(u); };
    leave.push(end);
    function read(value) {
      if (!value.trim()) { wrong.textContent = ''; return; }
      const got = readJudgement(value, duration, { words, quiet: heard?.cuts || [] });
      if (!got) { wrong.textContent = value.includes('WHAT I WANT') ? 'That is the request, not the answer. Paste it into your AI, then copy what it answers.' : 'There are no marks in that. Copy the whole answer, down to its last bracket, and paste it again.'; return; }
      if (work.stamp() !== stamp) { wrong.textContent = 'You changed the project after this, so the times do not fit any more. Ask again.'; return; }
      end(); open = null; card.remove(); show(got, turn, format());
    }
    open = { end, read }; turn.append(card); write(); down();

    (async () => {
      state.textContent = 'Listening for quiet and loud parts';
      try { heard = await work.hear({ signal: stop.signal, onProgress: p => { state.textContent = `Listening for quiet and loud parts, ${Math.round(p * 100)}%`; } }); } catch { /* it says so in the text */ }
      if (stop.signal.aborted) return;
      let note = '';
      try { sheets = await makeSheets(editor, pickTimes(duration, heard?.moments), { signal: stop.signal, onProgress: p => { state.textContent = `Making small pictures, ${Math.round(p * 100)}%`; } }); } catch (e) { note = `${e.message} Your AI gets the words only.`; }
      if (stop.signal.aborted) return;
      write(); state.textContent = note;
      put(pics, sheets.map((s, i) => { const u = URL.createObjectURL(s.blob); urls.push(u); return h('img', { src: u, alt: `Small pictures from the video${sheets.length > 1 ? `, sheet ${i + 1}` : ''}` }); }));
      if (sheets.length) {
        put(pictureStep, h('div', { class: 'ai-label' }, h('b', null, '2'), 'Come back here for the pictures. Put them into the same message, then send it.'), sheets.map((s, i) => {
          const nr = sheets.length > 1 ? ` ${i + 1}` : '';
          return h('div', { class: 'ai-row' }, h('button', { class: 'btn', type: 'button', onclick: async e => { const b = e.currentTarget; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': s.blob })]); b.textContent = `Pictures${nr} copied`; } catch { b.textContent = 'Not copied. Save them instead'; } } }, `Copy the pictures${nr}`),
            h('button', { class: 'btn', type: 'button', onclick: () => save(s.blob, `pictures${nr.trim() ? '-' + nr.trim() : ''}.png`) }, `Save the pictures${nr}`));
        })); pictureStep.hidden = false;
      } else ready.querySelector('.ai-andpics').remove();
      ready.hidden = false; down();
    })();
  }

  function save(blob, name) { const u = URL.createObjectURL(blob), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); }

  /** The answer: what it is about, and every mark with its reason. The person ticks what goes. */
  function show(got, turn, format = null) {
    const stamp = work.stamp(), trouble = h('p', { class: 'ai-left', role: 'status' }), rows = got.marks.filter(m => m.mark !== 'keep').map(m => ({ ...m, on: m.mark === 'out' }));
    const go = t => h('button', { class: 'ai-time', type: 'button', title: 'Go there', onclick: () => editor.seek(Math.min(t, editor.duration())) }, clock(t));
    const ranges = () => joinRanges(rows.filter(r => r.on).map(r => [r.from, r.to]));
    const bands = () => [...(got.setup ? [{ mark: 'keep', ...got.setup, label: 'Setup' }] : []), ...(got.payoff ? [{ mark: 'keep', ...got.payoff, label: 'Payoff' }] : []), ...rows.map(r => ({ mark: r.on ? 'out' : r.mark === 'listen' ? 'listen' : 'stay', from: r.from, to: r.to, why: r.why, label: r.on ? SAY.out : r.mark === 'listen' ? SAY.listen : '' })).filter(b => b.mark !== 'stay')];
    const cut = h('button', { class: 'btn main', type: 'button', onclick: () => {
      if (work.stamp() !== stamp) { trouble.textContent = 'You changed the project after this, so the times do not fit any more. Undo that, or ask again.'; return; }
      trouble.textContent = ''; run(ranges().map(([from, to]) => ({ do: 'cut', from, to })), { turn, by: 'Your AI', say: '', give: {} });
    } });
    const draw = () => { const r = ranges(), s = r.reduce((n, [a, b]) => n + b - a, 0); cut.disabled = !r.length; cut.textContent = r.length ? `Take out the ticked parts, ${long(s)}` : 'Nothing is ticked'; showMarks(work.stamp() === stamp ? bands() : []); };
    const layout = format?.layout, ends = [got.setup && ['Setup', got.setup], got.payoff && ['Payoff', got.payoff]].filter(Boolean);
    const line = h('input', { class: 'ai-input', maxlength: 90, value: got.line, 'aria-label': 'The line on the screen' });
    turn.append(h('div', { class: 'ai-card ai-judged' },
      h('p', { class: 'ai-title' }, 'What your AI thinks'), got.about ? h('p', null, got.about) : null,
      ends.length ? h('ul', { class: 'ai-done' }, ends.map(([name, x]) => h('li', null, go(x.from), h('span', null, h('b', null, name), x.why ? ` ${x.why}` : '')))) : null,
      rows.length ? h('ul', { class: 'ai-marks' }, rows.map(r => h('li', { class: r.mark }, go(r.from), h('label', null, h('input', { type: 'checkbox', checked: r.on, onchange: e => { r.on = e.currentTarget.checked; draw(); } }), h('span', null, h('b', null, `${SAY[r.mark]}, ${long(r.to - r.from)}`), r.why ? ` ${r.why}` : ''))))) : h('p', null, 'It marked nothing to take out.'),
      rows.some(r => r.mark === 'listen') ? h('p', { class: 'quiet' }, '“Listen” means your AI is not sure. It stays in unless you tick it.') : null,
      got.left.length ? h('div', { class: 'ai-left' }, got.left.slice(0, 5).map(t => h('p', null, t))) : null,
      rows.length ? h('div', { class: 'ai-row' }, cut) : null,
      layout || got.line ? h('label', { class: 'ai-label' }, 'A line for the screen', line) : null,
      layout ? h('div', { class: 'ai-row' }, h('button', { class: 'btn', type: 'button', onclick: () => doIt([{ do: 'format', format: layout, setup: line.value.trim() }], { turn }) }, icon('film'), `After the cut, make it a ${FORMATS[layout]} clip`)) : null, trouble));
    draw(); down();
    const off = editor.on?.('change', draw); if (typeof off === 'function') { leave.push(off); open = { end: () => { off(); showMarks([]); }, read: null }; }
  }

  return {
    ask,
    /** An answer pasted into the big box: it belongs to the request that is open, else it stands for itself. */
    pasted(value, turn) {
      if (open?.read) { const got = readJudgement(value, editor.duration()); if (!got) return false; open.read(value); return true; }
      const got = readJudgement(value, editor.duration(), { words: wordsOf(editor) }); if (!got) return false;
      open?.end(); show(got, turn); return true;
    },
    toast,
  };
}
