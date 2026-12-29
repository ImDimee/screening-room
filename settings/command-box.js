// Ctrl+P or F1: type what you want, Enter does it. The list is the one in commands.js.
import { commands, find } from './commands.js';
import { el, sign } from './dom.js';

const LAST = 'screening-room-last-commands';
const lately = () => { try { const a = JSON.parse(localStorage.getItem(LAST) || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 4) : []; } catch { return []; } };
const remember = id => { try { localStorage.setItem(LAST, JSON.stringify([id, ...lately().filter(x => x !== id)].slice(0, 4))); } catch { /* only comfort */ } };

let box = null;
export function openCommands(words = '') {
  if (box) { box.close(); return; }
  let rows = [], at = 0;
  const field = el('input', { class: 'cmd-field', type: 'text', placeholder: 'What do you want to do?', 'aria-label': 'What do you want to do?', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'cmd-list', 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', value: words });
  const listBox = el('div', { class: 'cmd-list', id: 'cmd-list', role: 'listbox', 'aria-label': 'Commands' });
  const me = box = el('dialog', { class: 'cmd', 'aria-label': 'Quick commands' },
    el('div', { class: 'cmd-top' }, sign('search', 18), field), listBox,
    el('div', { class: 'cmd-foot' }, el('span', null, el('kbd', null, 'Up'), el('kbd', null, 'Down'), 'choose'), el('span', null, el('kbd', null, 'Enter'), 'do it'), el('span', null, el('kbd', null, 'Esc'), 'close')));
  const point = i => {
    if (!rows.length) { field.removeAttribute('aria-activedescendant'); return; }
    at = (i + rows.length) % rows.length;
    rows.forEach((r, n) => { r.node.setAttribute('aria-selected', String(n === at)); });
    field.setAttribute('aria-activedescendant', rows[at].node.id);
    rows[at].node.scrollIntoView({ block: 'nearest' });
  };
  const go = i => { const r = rows[i]; if (!r) return; me.close(); r.go(); };
  const fill = () => {
    const typed = field.value.trim().slice(0, 300), open = commands.all().filter(c => !c.hidden && c.id !== 'commands' && commands.can(c.id));
    rows = []; listBox.replaceChildren(); at = 0;
    const put = (name, keys, more, go) => {
      const i = rows.length, node = el('div', { class: 'cmd-row', role: 'option', id: `cmd-${i}`, onclick: () => goAt(i), onpointermove: () => { if (at !== i) point(i); } }, el('span', { class: 'cmd-name' }, name), more && el('span', { class: 'cmd-more' }, more), keys.length > 0 && el('span', { class: 'cmd-keys' }, el('kbd', null, keys)));
      rows.push({ node, go }); listBox.append(node);
    };
    const goAt = i => go(i);
    const command = c => put(c.name, commands.keysOf(c.id), typed ? c.group : '', () => { remember(c.id); commands.run(c.id); });
    const title = t => listBox.append(el('div', { class: 'cmd-group', role: 'presentation' }, t));
    if (typed) find(typed, open).slice(0, 40).forEach(command);
    else {
      const last = lately().map(id => open.find(c => c.id === id)).filter(Boolean);
      if (last.length) { title('Used lately'); last.forEach(command); }
      for (const g of new Set(open.map(c => c.group))) { title(g); open.filter(c => c.group === g && !last.includes(c)).forEach(command); }
    }
    if (typed && commands.ask) { const say = commands.ask; put(`Ask the AI: ${typed}`, '', '', () => say(typed)); }
    if (!rows.length) listBox.append(el('p', { class: 'cmd-none' }, 'Nothing by that name. Try a shorter word, like "cut" or "dark".'));
    point(0);
  };
  field.addEventListener('input', fill);
  me.addEventListener('keydown', e => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (step) { e.preventDefault(); point(Math.abs(step) === 1 ? at + step : Math.min(rows.length - 1, Math.max(0, at + step))); }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(at); }
    else if (e.key === 'Tab') e.preventDefault();
  });
  me.addEventListener('pointerdown', e => { if (e.target === me) me.close(); });
  me.addEventListener('close', () => { me.remove(); if (box === me) box = null; });
  document.body.append(me); me.showModal(); fill(); field.focus(); field.select();
}
commands.add({ id: 'commands', name: 'Quick commands', group: 'Look and page', keys: ['Ctrl+P', 'F1'], typing: true, words: 'search find command palette', run: () => openCommands() });
