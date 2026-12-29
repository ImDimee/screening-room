// Small helpers for the settings page and the command box. Words are always put in as words, never as HTML.
export function el(tag, props = null, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'data') Object.assign(e.dataset, v);
    else if (k === 'vars') for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(3)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}
const SHAPES = {
  look: 'M8 1.8a6.2 6.2 0 1 0 0 12.4c1.200 0 1.700-.800 1.300-1.700-.500-1.200.200-2.200 1.500-2.200h1.600c1.200 0 1.800-.900 1.800-2A6.300 6.300 0 0 0 8 1.800M4.800 8.300h.01M6.300 5.200h.01M9.800 5.200h.01',
  edit: 'M5.500 5.500L13 13M5.500 10.500L13 3M6 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  layout: 'M2 3h12v10H2zM10 3v7M2 10h12',
  keys: 'M1.500 4h13v8h-13zM4 6.500h.01M6.700 6.500h.01M9.300 6.500h.01M12 6.500h.01M5 9.500h6',
  ai: 'M7 2l1.300 3.700L12 7l-3.700 1.300L7 12 5.700 8.300 2 7l3.700-1.300zM12.500 10.500v4M10.500 12.500h4',
  speed: 'M2.200 11.500a6 6 0 1 1 11.600 0M8 10l3-3.500',
  data: 'M2.500 4c0-1.100 2.500-2 5.500-2s5.500.900 5.500 2-2.500 2-5.500 2-5.500-.900-5.500-2zM2.500 4v8c0 1.100 2.500 2 5.500 2s5.500-.900 5.500-2V4M2.500 8c0 1.100 2.500 2 5.500 2s5.500-.900 5.500-2',
  sliders: 'M2 5h6.500M12.500 5H14M2 11h1.500M7.500 11H14M12.500 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0M7.500 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0', fold: 'M3 3.500l4.500 4.500L3 12.500M8.500 3.500L13 8l-4.500 4.500',
  back: 'M10 3L5 8l5 5', reset: 'M3 3v3.500h3.500M3.300 6.300A5.300 5.300 0 1 1 2.700 9', search: 'M11.500 7a4.500 4.500 0 1 1-9 0 4.500 4.500 0 0 1 9 0M10.300 10.300L14 14',
  close: 'M4 4l8 8M12 4l-8 8', tick: 'M3 8.500l3.200 3.200L13 4.800', sun: 'M10.800 8a2.800 2.800 0 1 1-5.600 0 2.800 2.800 0 0 1 5.600 0M8 1.500v1.300M8 13.200v1.300M1.500 8h1.300M13.200 8h1.300M3.400 3.400l.9.9M11.700 11.700l.9.9M12.600 3.400l-.9.9M4.300 11.700l-.9.9',
  moon: 'M13.500 9.500A5.800 5.800 0 0 1 6.500 2.500a5.800 5.800 0 1 0 7 7', pc: 'M2 3h12v8H2zM6 14h4M8 11v3', gear: 'M10.200 8a2.200 2.200 0 1 1-4.400 0 2.200 2.200 0 0 1 4.400 0M8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M12.600 3.400l-1.400 1.400M4.800 11.200l-1.400 1.400',
};
const NS = 'http://www.w3.org/2000/svg';
export function sign(name, size = 16) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'sign' })) s.setAttribute(k, v);
  p.setAttribute('d', SHAPES[name] || SHAPES.gear); s.append(p);
  return s;
}
