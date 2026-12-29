// Chooses between the first page and the editing page. The open project is kept in this tab, so a reload comes back to it.
import { h, put, tab } from './view/ui.js';
import { api, hasKey } from './view/api.js';
import { startView } from './view/start-view.js';
import { studio } from './view/studio.js';
import { startSettings, addData } from './settings/settings.js';

startSettings();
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

// The letters of the formats have to be there before the first caption is drawn on the picture.
const letters = ['Nunito', 'Arimo', 'Montserrat'].map(f => document.fonts?.load(`800 40px ${f}`).catch(() => null));
Promise.race([Promise.all(letters), new Promise(r => setTimeout(r, 1500))]).then(() => {
  if (hasKey()) open(tab.get('project'));
  else put(root, h('main', { class: 'start' }, h('div', { class: 'start-in' }, h('header', { class: 'start-head' }, h('h1', null, 'Screening Room')), h('p', { class: 'quiet' }, 'For your safety, this address alone is not enough. Start the program again and it opens this page itself:'), h('div', { class: 'code' }, h('code', null, 'node server/main.mjs --open')))));
});
