// Served page only. A missing optional module must never block opening a project.
import { parts } from './parts.js';

async function attach(name, path) {
  if (parts[name]) return;
  try {
    parts[name] = await import(path);
    dispatchEvent(new Event('editor-parts'));
  } catch (e) {
    console.debug('Optional tool unavailable', name, e.message);
  }
}
attach('app', '../app/index.js');
attach('first', '../view/first-cut.js');
parts.speechLoading = attach('speech', '../speech/index.js');
parts.quietLoading = attach('quiet', '../smart/quiet.js');
attach('formats', '../smart/formats3.js');
attach('picks', '../ai/picks.js');
