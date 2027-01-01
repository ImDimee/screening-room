// Runs in <head>, before the first picture: puts the last look on the page, so a light page never blinks dark, or the other way round.
// web/settings/settings.js does the real work a moment later. Whatever goes wrong here, the page opens.
try {
  const root = document.documentElement, light = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  root.dataset.look = 'room'; root.dataset.mode = 'light';          // first visit: light, a whole set of colors, never a mix
  const last = JSON.parse(localStorage.getItem('screening-room-look') || 'null');
  if (last && last.marks) {
    for (const k of ['look', 'mode', 'corners', 'room', 'calm']) if (/^[a-z]{2,12}$/.test(last.marks[k] || '')) root.dataset[k] = last.marks[k];
    const turned = last.pc && light !== last.marks.mode;            // the PC changed its mode meanwhile: the saved accent was made for the other one
    if (last.pc) root.dataset.mode = light;
    for (const [k, v] of Object.entries(last.vars || {})) if (/^--[a-z0-9-]{1,20}$/.test(k) && /^[#\w.]{1,12}$/.test(v) && !(turned && k.startsWith('--accent'))) root.style.setProperty(k, v);
  }
} catch { /* the original look */ }
