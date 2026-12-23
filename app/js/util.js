/* Kashkha · small helpers: DOM, icons, toasts, sheets, dates */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
export const plural = (n, w, p) => `${n} ${n === 1 ? w : (p || w + 's')}`;
export const ACT = {};          // data-act="name" → ACT.name(el, event)
const BUS = new Map();
export const on = (ev, fn) => { if (!BUS.has(ev)) BUS.set(ev, new Set()); BUS.get(ev).add(fn); return () => BUS.get(ev).delete(fn); };
export const emit = (ev, data) => { (BUS.get(ev) || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); };

/* ---------- dates (device time) ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const pad2 = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const longDate = (d = new Date()) => `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
export const shortDate = k => { const d = fromKey(k); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
export const monthName = i => MONTHS[i];
export const daysBetween = (a, b = dayKey()) => Math.round((fromKey(b) - fromKey(a)) / 864e5);
export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
export function wornText(k) {
  if (!k) return 'Never worn';
  const n = daysBetween(k);
  return n <= 0 ? 'Worn today' : n === 1 ? 'Worn yesterday' : n < 14 ? `Worn ${n} days ago` : n < 60 ? `Worn ${Math.round(n / 7)} weeks ago` : `Not worn in ${Math.round(n / 30)} months`;
}

/* ---------- icons (24px grid, stroke) ---------- */
const P = {
  today: 'M4 9h16M8 3v3M16 3v3M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  closet: 'M10 5.5a2 2 0 1 1 2 2v1.6l8.6 6.1c.8.6.4 1.8-.6 1.8H4c-1 0-1.4-1.2-.6-1.8L12 9.1',
  looks: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  stylist: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z',
  plus: 'M12 5v14M5 12h14', bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0',
  shuffle: 'M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  back: 'M15 18l-6-6 6-6', chev: 'M9 6l6 6-6 6', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  image: 'M4 5h16v14H4zM4 15l4.5-4.5 4 4L15 12l5 5M15.5 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  paste: 'M9 4h6v3H9zM8 5H6v15h12V5h-2M9 12h6M9 16h4',
  search: 'M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM16 16l4 4',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v7h14v-7', download: 'M12 4v11M7 10l5 5 5-5M5 20h14', upload: 'M12 20V9M7 14l5-5 5 5M5 4h14',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01', bag: 'M5.5 8h13l-1 12.5h-11zM9 8V6.5a3 3 0 0 1 6 0V8',
  tag: 'M3 12V4h8l9 9-8 8zM7.5 8.5h.01', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M18 13l-6 6-6-6',
  thumbup: 'M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7',
  thumbdown: 'M7 13V4H4v9zM7 13l4 7a2 2 0 0 0 3-2l-1-4h5a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 16.8 4H7',
  drop: 'M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z', flip: 'M4 12a8 8 0 0 1 14-5.3M20 4v4h-4M20 12a8 8 0 0 1-14 5.3M4 20v-4h4',
  key: 'M14 10a4 4 0 1 0-3.9 4.6L9 16H7v2H5v2H3v-3l6.4-6.4A4 4 0 0 0 14 10zM15 9h.01', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  ext: 'M14 4h6v6M20 4l-9 9M19 14v6H4V5h6', mirror: 'M8 3h8v18H8zM11 7l2-2M11 11l4-4', person: 'M12 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 22l1-9-3-1 2-4h8l2 4-3 1 1 9',
  plane: 'M2 16l8-3V5.5a2 2 0 0 1 4 0V13l8 3v2l-8-2v3l2 2v1l-4-1-4 1v-1l2-2v-3l-8 2z', flash: 'M13 3L5 13h6l-1 8 8-10h-6z',
  wand: 'M4 20L15 9M17 3v3M15.5 4.5h3M20 8v2M19 9h2M10 4v2M9 5h2M14 7l3 3', moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  cloud: 'M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z', rain: 'M7 15h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7zM8 18l-1 3M12 18l-1 3M16 18l-1 3',
  sun: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  psun: 'M8 2v1.5M3.1 5.1l1 1M2 10h1.5M12.9 5.1l-1 1M5.5 11a3 3 0 1 1 5.6-1.5M9 20h9a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.5 1A3 3 0 0 0 9 20z',
  wind: 'M3 8h11a3 3 0 1 0-3-3M3 16h15a3 3 0 1 1-3 3M3 12h18', snow: 'M12 3v18M5 7l14 10M19 7L5 17',
  fog: 'M4 10h16M3 14h18M6 18h12M7 6h10', storm: 'M7 15h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7zM12 14l-2 4h4l-2 4',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1.1 1.3 1.1 2.2h5c0-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3z',
  ccw: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3',
  swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4',
  turn: 'M3.5 12c0 2.8 3.8 5 8.5 5s8.5-2.2 8.5-5-3.8-5-8.5-5M14.5 4.5 12 7l2.5 2.5',
  dots: 'M5 12h.01M12 12h.01M19 12h.01', lock: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3',
};
export const ic = (name, size = 20, sw = 1.9, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || P.info}"/></svg>`;

/* ---------- toast ---------- */
let tTimer = 0;
export function toast(msg, opt = {}) {
  const el = $('#toast');
  if (!el) return;
  clearTimeout(tTimer);
  el.innerHTML = `<span>${esc(msg)}</span>${opt.action ? `<button type="button">${esc(opt.label || 'Undo')}</button>` : ''}`;
  if (opt.action) $('button', el).onclick = () => { el.classList.remove('in'); opt.action(); };
  requestAnimationFrame(() => el.classList.add('in'));
  tTimer = setTimeout(() => el.classList.remove('in'), opt.ms || (opt.action ? 6000 : 2600));
}

/* ---------- bottom sheets ---------- */
const STACK = [];
export function openSheet(html, opt = {}) {
  const layer = $('#layer');
  const back = document.createElement('div');
  back.className = 'sheet-back';
  const el = document.createElement('div');
  el.className = 'sheet' + (opt.full ? ' full' : '') + (opt.cls ? ' ' + opt.cls : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="grab"></div>${html}`;
  layer.append(back, el);
  const entry = { el, alive: true, close, onClose: opt.onClose, kind: opt.kind };
  STACK.push(entry);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => { back.classList.add('in'); el.classList.add('in'); });
  back.addEventListener('click', () => close());
  // drag down on the grab bar or anywhere while scrolled to the top
  let y0 = null, dy = 0;
  el.addEventListener('touchstart', e => {
    if (e.target.closest('input,textarea,select,.noswipe')) return;
    if (el.scrollTop > 0 && !e.target.classList.contains('grab')) return;
    y0 = e.touches[0].clientY; dy = 0; el.style.transition = 'none';
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    if (dy > 0) el.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (y0 === null) return;
    el.style.transition = '';
    if (dy > 110) close(); else el.style.transform = '';
    y0 = null;
  });
  function close() {
    if (!entry.alive) return;
    entry.alive = false;
    const i = STACK.indexOf(entry);
    if (i >= 0) STACK.splice(i, 1);
    el.style.transform = '';
    el.classList.remove('in');
    back.classList.remove('in');
    setTimeout(() => { el.remove(); back.remove(); }, 380);
    if (!STACK.length) document.body.style.overflow = '';
    try { entry.onClose && entry.onClose(); } catch (e) { console.error(e); }
  }
  return entry;
}
export const topSheet = () => STACK[STACK.length - 1];
export const closeAll = () => [...STACK].reverse().forEach(s => s.close());
export function confirmSheet(title, text, ok = 'OK', danger = false) {
  return new Promise(res => {
    let done = false;
    const s = openSheet(`<div class="upd"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}</div>
      <div class="acts"><button class="btn sec" data-c="0">Cancel</button><button class="btn${danger ? ' danger' : ''}" data-c="1">${esc(ok)}</button></div>`,
      { onClose: () => { if (!done) res(false); } });
    s.el.addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      done = true; res(b.dataset.c === '1'); s.close();
    });
  });
}
export const sheetHead = (title, sub = '') => `<div class="sh-h"><div class="h2">${esc(title)}${sub ? `<div class="sub-t" style="font:500 13px Inter;letter-spacing:0;margin-top:4px">${esc(sub)}</div>` : ''}</div><button class="sh-x" data-act="closeSheet" aria-label="Close">${ic('x', 16, 2.4)}</button></div>`;
ACT.closeSheet = () => { const s = topSheet(); if (s) s.close(); };
