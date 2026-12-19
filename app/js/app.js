/* Kashkha · start-up, screens, tab bar, theme, updates */
import { $, ACT, ic, esc, on, toast, openSheet, closeAll, sleep, topSheet } from './util.js';
import { S, load, warmImages, saveSettings } from './store.js';
import * as today from './views/today.js';
import * as closet from './views/closet.js';
import * as looks from './views/looks.js';
import * as stylist from './views/stylist.js';
import * as profile from './views/profile.js';
import * as shop from './views/shop.js';
import './views/item.js';
import './views/look.js';
import './views/add.js';

export const VERSION = '1.0.10';
const VIEWS = { today, closet, looks, stylist, profile, shop };
const TABS = [['today', 'Today', 'today'], ['closet', 'Closet', 'closet'], ['add', '', 'plus'], ['looks', 'Looks', 'looks'], ['stylist', 'Stylist', 'stylist']];
const ui = { tab: 'today', sub: null, args: {}, scroll: {} };

function render(o = {}) {
  const name = ui.sub || ui.tab, v = VIEWS[name];
  const key = ui.sub ? 'sub:' + ui.sub : ui.tab;
  const y = window.scrollY;
  let html = '';
  try { html = v.render(ui.args); }
  catch (e) { console.error(e); html = `<div class="empty"><h2>Something went wrong</h2><p>${esc(e.message)}</p></div>`; }
  $('#view').innerHTML = `<div class="view ${ui.sub ? 'sub' : ''} ${o.same ? 'noanim' : ''}"><div class="aura"></div>${html}</div>`;
  tabbar();
  if (o.same) window.scrollTo(0, y);
  else window.scrollTo(0, o.keepScroll ? (ui.scroll[key] || 0) : 0);
  try { v.mount && v.mount($('#view .view'), ui.args); } catch (e) { console.error(e); }
}
function tabbar() {
  const bar = $('#tabbar');
  bar.classList.toggle('hidden', !!ui.sub);
  bar.innerHTML = TABS.map(([k, label, icon]) => k === 'add'
    ? `<button class="tab press" data-act="add" aria-label="Add clothes"><span class="tab-plus">${ic('plus', 24, 2.4)}</span></button>`
    : `<button class="tab press ${!ui.sub && ui.tab === k ? 'on' : ''}" data-act="go" data-tab="${k}" aria-label="${label}">${ic(icon, 23, ui.tab === k && !ui.sub ? 2.2 : 1.8)}<span>${label}</span></button>`).join('');
}
function go(tab) {
  if (ui.sub) { ui.sub = null; ui.args = {}; }
  else if (ui.tab === tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  ui.scroll[ui.tab] = window.scrollY;
  ui.tab = tab;
  closeAll();
  render({ keepScroll: true });
}
function push(name, args = {}) {
  ui.scroll[ui.tab] = window.scrollY;
  ui.sub = name; ui.args = args;
  closeAll();
  render();
}
function back() {
  ui.sub = null; ui.args = {};
  render({ keepScroll: true });
}
export const app = { ui, render, go, push, back };

ACT.go = el => go(el.dataset.tab);
ACT.back = () => back();
ACT.profile = el => push('profile', { to: el && el.dataset.to });
ACT.shop = el => push('shop', { tab: (el && el.dataset.tab) || 'missing' });

/* ---------- theme ---------- */
const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
/* the look (Lilac, Bento, Liquid Glass, Noir, Editorial) and light or dark; colours for the status bar */
export const LOOKS = {
  lilac: { name: 'Lilac', sub: 'Lavender; dark: black and gold', bar: ['#F6F4FD', '#0B0B0D'] },
  bento: { name: 'Bento', sub: 'Clean tiles', bar: ['#FFFFFF', '#0D0D0F'] },
  glass: { name: 'Liquid Glass', sub: 'See-through glass', bar: ['#EDF0F7', '#090B16'] },
  noir: { name: 'Noir', sub: 'Black and gold', bar: ['#F6F1E7', '#070707'] },
  editorial: { name: 'Editorial', sub: 'A fashion magazine', bar: ['#FBF9F4', '#111111'] },
};
export function applyTheme() {
  const t = S.settings.theme === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : S.settings.theme;
  const look = LOOKS[S.settings.look] ? S.settings.look : 'lilac';
  document.documentElement.setAttribute('data-theme', t);
  document.documentElement.setAttribute('data-look', look);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', LOOKS[look].bar[t === 'dark' ? 1 : 0]);
  try { localStorage.setItem('kashkha.theme', S.settings.theme); localStorage.setItem('kashkha.look', look); } catch (e) { /* ignore */ }
}
if (mq) mq.addEventListener ? mq.addEventListener('change', () => { if (S.settings && S.settings.theme === 'auto') { applyTheme(); render({ same: true }); } }) : null;

/* ---------- clicks ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  Promise.resolve().then(() => fn(el, e)).catch(err => { console.error(err); toast(err.message || 'Something went wrong'); });
});
// iPhone: the keyboard's Go/Return on a single-line field
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { const t = topSheet(); if (t) t.close(); }
});

/* live updates between screens */
on('closet', () => { today.resetToday(); });
on('looks', () => { if (!ui.sub && ui.tab === 'looks') render({ same: true }); });

/* ---------- service worker and updates ---------- */
let updating = false;
function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:' || /localhost|127\.0\.0\.1/.test(location.hostname) && !location.search.includes('sw')) return;
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had && !updating) toast('Kashkha was updated.', { action: () => location.reload(), label: 'Reload', ms: 15000 });
    had = true;
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
const verParts = v => String(v).split('.').map(n => parseInt(n, 10) || 0);
export function newer(a, b) {
  const x = verParts(a), y = verParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
async function latestInfo() {
  const r = await fetch('sw.js?check=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text(), v = t.match(/const VERSION = '([\d.]+)'/);
  if (!v) throw new Error('no version');
  const d = t.match(/const RELEASED = '([\d-]*)'/), n = t.match(/const NOTES = '([^']*)'/);
  return { version: v[1], date: d ? d[1] : '', notes: String(n ? n[1] : '').split('|').map(x => x.trim()).filter(Boolean) };
}
const updBox = (icon, title, sub, rest = '') => `<div class="upd"><div class="big ${icon === 'ok' ? 'ok' : ''}">${icon === 'wait' ? '<span class="spin lg"></span>' : ic(icon === 'ok' ? 'check' : icon === 'new' ? 'download' : 'info', 30, 2.4)}</div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${rest}`;
const okBtn = '<div class="acts"><button class="btn sec" data-act="closeSheet">OK</button></div>';
ACT.checkUpdate = async () => {
  if (updating) return;
  const s = openSheet(updBox('wait', 'Checking for updates…', `You have version ${VERSION}`));
  const show = h => { if (s.alive) s.el.innerHTML = '<div class="grab"></div>' + h; };
  let info;
  const t0 = Date.now();
  try { info = await latestInfo(); }
  catch (e) { show(updBox('warn', 'Can’t check right now', navigator.onLine === false ? 'You’re offline. Connect and try again.' : 'Couldn’t reach GitHub. Try again in a moment.', okBtn)); return; }
  await sleep(Math.max(0, 700 - (Date.now() - t0)));
  if (!newer(info.version, VERSION)) { show(updBox('ok', 'You’re up to date', `Kashkha ${VERSION}`, okBtn)); return; }
  show(updBox('new', 'Update available', `Version ${esc(info.version)}`, (info.notes.length ? `<div class="card" style="margin-top:12px"><b>What’s new</b><ul style="margin:6px 0 0;padding-left:18px">${info.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : '')
    + '<p class="help" style="text-align:center">Your clothes, looks and keys stay on this phone.</p><div class="acts"><button class="btn sec" data-act="closeSheet">Not now</button><button class="btn" data-act="updateNow">Update now</button></div>'));
  s.el._latest = info.version;
};
ACT.updateNow = async el => {
  const s = topSheet();
  const latest = s && s.el._latest;
  updating = true;
  if (s) s.el.innerHTML = '<div class="grab"></div>' + updBox('wait', `Updating to ${esc(latest || '')}…`, 'Keep the app open. It restarts by itself.');
  const restart = async () => { await sleep(400); window.scrollTo(0, 0); location.reload(); };
  const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  const reg = sw ? await sw.getRegistration().catch(() => null) : null;
  if (!reg) { await restart(); return; }
  const swapped = new Promise(res => sw.addEventListener('controllerchange', () => res(true), { once: true }));
  try { await reg.update(); } catch (e) { /* checked below */ }
  const nw = reg.installing || reg.waiting;
  if (!nw) { if (await Promise.race([swapped, sleep(2000).then(() => false)])) { await restart(); return; } await restart(); return; }
  const failed = new Promise(res => nw.addEventListener('statechange', () => { if (nw.state === 'redundant') res(false); }));
  const ok = await Promise.race([swapped, failed, sleep(90000).then(() => false)]);
  updating = false;
  if (ok) { await restart(); return; }
  if (s && s.alive) s.el.innerHTML = '<div class="grab"></div>' + updBox('warn', 'Update didn’t finish', 'Nothing was changed. Check your internet and try again.', okBtn);
};

/* ---------- start ---------- */
async function start() {
  const t0 = Date.now();
  try { await load(); }
  catch (e) {
    $('#view').innerHTML = `<div class="view"><div class="empty"><h2>Can’t open your closet</h2><p>${esc(e.message)}. If you're in Private Browsing, open Kashkha from the Home Screen instead.</p></div></div>`;
    $('#splash') && $('#splash').remove();
    return;
  }
  applyTheme();
  await warmImages();
  if (location.hash.slice(1) && VIEWS[location.hash.slice(1)] && ['today', 'closet', 'looks', 'stylist'].includes(location.hash.slice(1))) ui.tab = location.hash.slice(1);
  render();
  registerSW();
  const sp = $('#splash');
  if (sp) {
    await sleep(Math.max(0, 650 - (Date.now() - t0)));
    sp.classList.add('out');
    setTimeout(() => sp.remove(), 500);
  }
  if (!S.settings.onboarded) { S.settings.onboarded = true; saveSettings(); }
}
start();
