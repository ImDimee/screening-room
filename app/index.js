// Only the static distribution includes this marker. Keep the server edition independent.
const marker = document.querySelector('meta[name="editor-build"]');
let promptEvent, registration, applying = false;
let offlineNote = '';
const changed = () => window.dispatchEvent(new Event('appchange'));
export const isApp = () => matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;
export const canInstall = () => !!promptEvent && !isApp();
export const installHelp = 'To install, open this page in Microsoft Edge and choose Apps in the menu.';
export async function install() {
  if (!canInstall()) { if (!isApp()) alert(installHelp); return false; }
  const event = promptEvent;
  promptEvent = null;
  changed();
  try {
    await event.prompt();
    return (await event.userChoice).outcome === 'accepted';
  } catch { alert(installHelp); return false; }
}
export const updateReady = () => !!(registration?.waiting && navigator.serviceWorker.controller);
export async function update() {
  if (!updateReady() || applying) return false;
  // Offer a restart only on the home screen, after all writes have finished.
  const { safeToRestart } = await import('../local/api.js');
  if (!safeToRestart?.() || sessionStorage.getItem('project') || !document.querySelector('.start') ||
      document.querySelector('.start .first button:disabled, dialog[open]')) {
    alert('Finish saving and go back to your projects first.');
    return false;
  }
  applying = true;
  document.documentElement.inert = true;
  const release = () => { applying = false; document.documentElement.inert = false; };
  const timer = setTimeout(release, 5000);
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    clearTimeout(timer);
    release();
    alert('Close the other editor windows first.');
  };
  registration.waiting.postMessage('update', [channel.port2]);
  return true;
}
export const applyUpdate = update;

if (marker) {
  addEventListener('beforeinstallprompt', event => { event.preventDefault(); promptEvent = event; changed(); });
  const persist = () => navigator.storage?.persist?.().catch(() => {});
  if (isApp()) persist();
  addEventListener('appinstalled', () => { promptEvent = null; persist(); changed(); });
  matchMedia('(display-mode: standalone)').addEventListener('change', changed);
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker;
    const failed = () => {
      offlineNote = registration?.active || sw.controller
        ? 'The offline update is not ready yet. Reload the page while you are online.'
        : 'Offline use is not ready yet. Reload the page while you are online.';
      changed();
    };
    sw.addEventListener('controllerchange', () => {
      if (sw.controller) offlineNote = '';
      if (applying) location.reload();
      else changed();
    });
    const adopt = reg => {
      if (!reg || registration === reg) return;
      registration = reg;
      const watch = () => {
        const worker = reg.installing;
        if (!worker) return;
        const progress = () => {
          if (reg !== registration) return;
          if (worker.state === 'redundant') {
            worker.removeEventListener('statechange', progress);
            if (!reg.installing && !reg.waiting) failed();
            return;
          }
          if (worker.state === 'installed' || worker.state === 'activated') {
            worker.removeEventListener('statechange', progress);
            offlineNote = '';
          }
          setTimeout(changed, 0);
        };
        worker.addEventListener('statechange', progress);
        progress();
      };
      watch();
      reg.addEventListener('updatefound', watch);
      if (reg.active || reg.waiting) offlineNote = '';
      else if (!reg.installing) return failed();
      changed();
    };
    // Opened without internet, register() can fail or take very long although the saved program is running.
    // The program already there is used at once, without waiting for register().
    sw.ready.then(adopt);
    const register = () => sw.register('./sw.js', { updateViaCache: 'none' }).then(adopt).catch(async error => {
      const saved = await sw.getRegistration();
      if (!saved?.active) throw error;
      adopt(saved);
    }).catch(failed);
    register();
    addEventListener('online', () => {
      if (registration?.installing) return;
      if (registration?.active) registration.update().catch(() => {});
      else register();
    });
  }
}

// Use the same checks and file references as dragging files onto the home screen.
export function openFiles(use, droppedFiles, toast) {
  if (!marker) return;
  const home = document.querySelector('.start .first');
  const note = document.createElement('div');
  note.className = 'quiet';
  note.setAttribute('role', 'status');
  const refresh = () => {
    home.querySelectorAll('[data-app-action]').forEach(el => el.remove());
    if (!isApp() || updateReady()) {
      const button = document.createElement('button');
      button.dataset.appAction = 'true';
      button.className = 'btn';
      button.textContent = updateReady() ? 'Update' : 'Install editor';
      button.onclick = updateReady() ? update : install;
      home.append(button);
    }
    if (offlineNote) {
      if (note.textContent !== offlineNote) note.textContent = offlineNote;
      if (!note.isConnected) home.prepend(note);
    } else note.remove();
  };
  refresh();
  addEventListener('appchange', refresh);
  let active = true;
  const cleanup = () => { active = false; removeEventListener('appchange', refresh); };
  if (!window.launchQueue) return cleanup;
  launchQueue.setConsumer(async ({ files }) => {
    if (!files?.length) return;
    try {
      const items = files.map(file => ({ kind: 'file', getAsFile: () => null, getAsFileSystemHandle: () => file }));
      const list = await droppedFiles({ dataTransfer: { items } });
      if (!active || applying || !list.length || sessionStorage.getItem('project')) throw Error();
      await use(list[0], list.slice(1));
    } catch { toast('Go back to your projects and open the video there.', true); }
  });
  return cleanup;
}
