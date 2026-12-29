// The one door to look, settings, shortcuts and layout: other parts import from here.
import { settings, LOOKS, SHAPES, CAPTION_LOOKS, dress, modeNow } from './store.js';
import { commands } from './commands.js';
import { openCommands } from './command-box.js';
import { openSettings, fillSection, addData } from './settings-page.js';
import { layout } from './layout.js';

export { settings, commands, openCommands, openSettings, fillSection, addData, layout, modeNow, LOOKS, SHAPES, CAPTION_LOOKS };

let started = false;
/** Once, before the page is drawn. */
export function startSettings() {
  if (started) return;
  started = true;
  try { dress(); } catch (e) { console.error(e); }
  const look = 'Look and page', set = (name, v) => () => settings.set(name, v), not = (name, v) => () => settings.get(name) !== v;
  commands.add([
    { id: 'settings', name: 'Open the settings', group: look, keys: 'Ctrl+,', words: 'options preferences customize', run: () => openSettings() },
    { id: 'shortcuts', name: 'Show all shortcuts', group: look, keys: '?', words: 'keys keyboard help', run: () => openSettings('shortcuts') },
    { id: 'mode-dark', name: 'Dark mode', group: look, words: 'night black theme', when: not('mode', 'dark'), run: set('mode', 'dark') },
    { id: 'mode-light', name: 'Light mode', group: look, words: 'day white bright theme', when: not('mode', 'light'), run: set('mode', 'light') },
    { id: 'mode-pc', name: 'Light or dark like my PC', group: look, words: 'system windows automatic theme mode', when: not('mode', 'pc'), run: set('mode', 'pc') },
    ...Object.entries(LOOKS).map(([id, l]) => ({ id: `look-${id}`, name: `Look: ${l.name}`, group: look, words: 'theme style colours colors', when: not('look', id), run: () => { settings.set('accent', ''); settings.set('corners', ''); settings.set('look', id); } })),
    { id: 'text-bigger', name: 'Bigger text', group: look, words: 'size letters zoom', when: () => settings.get('textSize') < 1.5, run: () => settings.set('textSize', settings.get('textSize') + 0.1) },
    { id: 'text-smaller', name: 'Smaller text', group: look, words: 'size letters', when: () => settings.get('textSize') > 0.9, run: () => settings.set('textSize', settings.get('textSize') - 0.1) },
    { id: 'panel', name: 'Hide or show the clip panel', group: look, keys: 'Ctrl+B', words: 'sidebar side toggle', run: () => settings.set('hidePanel', !settings.get('hidePanel')) },
    { id: 'chat', name: 'Hide or show the AI chat', group: look, keys: 'Ctrl+J', words: 'assistant sidebar toggle', run: () => settings.set('hideChat', !settings.get('hideChat')) },
    { id: 'timeline', name: 'Hide or show the timeline', group: look, words: 'layout toggle', run: () => settings.set('hideTimeline', !settings.get('hideTimeline')) },
    { id: 'tools-side', name: 'Tools on the other side', group: look, words: 'layout buttons left right swap', run: () => settings.set('toolsSide', settings.get('toolsSide') === 'right' ? 'left' : 'right') },
    { id: 'video-auto', name: 'Video where it fits best', group: look, words: 'layout preview move large automatic', when: not('preview', 'auto'), run: set('preview', 'auto') },
    { id: 'video-left', name: 'Video on the left', group: look, words: 'layout preview move', when: not('preview', 'left'), run: set('preview', 'left') },
    { id: 'video-middle', name: 'Video in the middle', group: look, words: 'layout preview move', when: not('preview', 'middle'), run: set('preview', 'middle') },
    { id: 'video-right', name: 'Video on the right', group: look, words: 'layout preview move', when: not('preview', 'right'), run: set('preview', 'right') },
    { id: 'chat-side', name: 'AI chat on the other side', group: look, words: 'layout assistant left right swap', run: () => settings.set('chatSide', settings.get('chatSide') === 'right' ? 'left' : 'right') },
    { id: 'snap', name: 'Snapping on or off', group: 'Timeline', keys: 'Shift+N', words: 'magnet snap stick', run: () => settings.set('snap', !settings.get('snap')) },
    { id: 'quality-full', name: 'Preview: full quality', group: look, words: 'speed sharp', when: not('quality', 1), run: set('quality', 1) },
    { id: 'quality-half', name: 'Preview: half quality', group: look, words: 'speed faster smooth lag', when: not('quality', 0.5), run: set('quality', 0.5) },
    { id: 'quality-quarter', name: 'Preview: quarter quality', group: look, words: 'speed fastest smooth lag slow', when: not('quality', 0.25), run: set('quality', 0.25) },
  ]);
}
