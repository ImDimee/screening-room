import { count } from './counts.js';
// Chooses between the first page and the editing page. The open project is kept in this tab, so a reload comes back to it.
import { h, put, tab } from './view/ui.js';
import { api, hasKey, local } from './view/api.js';
import { startView } from './view/start-view.js';
import { many, resumeTurn } from './view/many.js';
import { studio } from './view/studio.js';
import { startSettings, addData } from './settings/settings.js';

startSettings(); count('open');
if (api.data) addData({ id: 'projects', name: 'Projects', ...api.data, async save() {
  if (await view?.pendingEdits === false) throw new Error('Check your last edit before backing up.');
  return api.data.save();
} });
const root = document.getElementById('app');
let view = null;

function open(id) {
  view?.destroy();
  tab.set('project', id);
  api.reportEditor?.(id || null);
  view = id ? studio(root, id, () => open(null)) : startView(root, open, !!view);
}

// Several clips are opened one after the other (view/many.js).
addEventListener('open-project', e => open(e.detail));

// The active turn and its results are one checkpoint. The separate project pointer may have failed.
function resumeProject() {
  if (/^#clip=/.test(location.hash)) return null;
  const batch = local && many();
  if (batch?.opening) return null;
  return (batch && batch.ids[batch.at]) || tab.get('project');
}

// The letters of the formats have to be there before the first caption is drawn on the picture.
const letters = ['Nunito', 'Arimo', 'Montserrat'].map(f => document.fonts?.load(`800 40px ${f}`).catch(() => null));
Promise.race([Promise.all(letters), new Promise(r => setTimeout(r, 1500))]).then(async () => {
  if (hasKey()) {
    const id = resumeProject();
    if (local && id && await resumeTurn(id)) return;
    open(id);
  }
  else put(root, h('main', { class: 'start' }, h('div', { class: 'start-in' }, h('header', { class: 'start-head' }, h('h1', null, 'Screening Room')), h('p', { class: 'quiet' }, 'For your safety, this address alone is not enough. Start the program again and it opens this page itself:'), h('div', { class: 'code' }, h('code', null, 'node server/main.mjs --open')))));
});
