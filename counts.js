// Deploy only with an approved same-origin relay, access logs off.
// Names, IDs, project data, timestamps and saved dates never leave the page.
const enabled = false;
export const notice = enabled ? 'We count daily opens, returns, clip loads, style presses and finished exports without saving names, IP addresses or clips in those counts, and this browser remembers the last day you opened the editor.' : '';
const allowed = new Set(['open','return','load','style','export']);
function send(kind) {
  if (!enabled || !allowed.has(kind)) return;
  fetch(new URL('./daily-count', import.meta.url), {method:'POST', body:kind,
    credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer',
    keepalive:true, mode:'same-origin'}).catch(()=>{});
}
export function count(kind) {
  if (!enabled || !allowed.has(kind)) return;
  if (kind !== 'open') return send(kind);
  const open = () => {
    const today = new Date().toISOString().slice(0,10);
    try {
      const key='last-editor-day',last=localStorage.getItem(key);
      localStorage.setItem(key,today);
      send(last && last < today ? 'return' : 'open');
    } catch { send('open'); }
  };
  if (navigator.locks) navigator.locks.request('editor-count',open).catch(()=>{});
  else open();
}
