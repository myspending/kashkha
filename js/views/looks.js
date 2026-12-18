/* Kashkha · Looks: every outfit your closet can make, the ones you saved, and what you wore */
import { esc, ic, ACT, plural, dayKey, monthName, pad2, openSheet, sheetHead, topSheet } from '../util.js';
import { S, itemById, wornOn } from '../store.js';
import { OCCASIONS, allLooks, fromIds, rescore, context, lookName, piecesOf } from '../engine.js';
import { lookCard, tintOf, isCut, img, piece } from '../ui.js';
import { colorOf } from '../palette.js';
import { app } from '../app.js';

const L = { seg: 'all', occ: 'All', never: false, warm: '', must: '', color: '', shown: 40, month: null };
export function setLooksFilter(f) { Object.assign(L, { seg: 'all', occ: 'All', never: false, warm: '', must: '', color: '', shown: 40 }, f); }

function filtered() {
  let list = allLooks();
  if (L.occ !== 'All') list = list.filter(l => l.occasion === L.occ);
  if (L.must) list = list.filter(l => l.ids.includes(L.must));
  if (L.never) {
    const worn = new Set(S.history.map(h => fromIds(h.items)).filter(Boolean).map(l => l.key));
    list = list.filter(l => !worn.has(l.key));
  }
  if (L.color) list = list.filter(l => [l.outer, l.top, l.bottom, l.shoes].some(p => p && p.color === L.color));
  if (L.warm === 'warm') list = list.filter(l => !l.outer && (l.top.warmth ?? 2) <= 2);
  if (L.warm === 'cool') list = list.filter(l => l.outer || (l.top.warmth ?? 2) >= 4);
  return list;
}
function allView() {
  if (!S.items.length) return empty('Your looks appear here', 'Add clothes and Kashkha works out every good outfit they make.');
  const list = filtered();
  const must = L.must && itemById(L.must);
  const counts = Object.fromEntries(OCCASIONS.map(o => [o.key, 0]));
  for (const l of allLooks()) counts[l.occasion] = (counts[l.occasion] || 0) + 1;
  return `<div class="chips">${['All', ...OCCASIONS.map(o => o.key)].map(k => `<button class="chip press ${L.occ === k ? 'on' : ''}" data-act="lkOcc" data-occ="${k}">${k}${k !== 'All' ? ` <span class="n">${counts[k] || 0}</span>` : ''}</button>`).join('')}</div>
  <div class="chips" style="margin-top:8px">
    <button class="chip sm press ${L.never ? 'on' : ''}" data-act="lkNever">Never worn</button>
    <button class="chip sm press ${L.warm === 'warm' ? 'on' : ''}" data-act="lkWarm" data-v="warm">${ic('sun', 14, 2.2)}Warm days</button>
    <button class="chip sm press ${L.warm === 'cool' ? 'on' : ''}" data-act="lkWarm" data-v="cool">${ic('wind', 14, 2.2)}Cool days</button>
    <button class="chip sm press ${L.color ? 'on' : ''}" data-act="lkColor">${L.color ? `<i style="width:12px;height:12px;border-radius:9px;background:${colorOf(L.color).hex};box-shadow:inset 0 0 0 1px rgba(127,127,127,.4)"></i>${esc(colorOf(L.color).name)} ${ic('x', 13, 2.6)}` : `${ic('drop', 14, 2.2)}Colour…`}</button>
    <button class="chip sm press ${must ? 'on' : ''}" data-act="lkWith">${must ? `With ${esc(must.name)} ${ic('x', 13, 2.6)}` : `${ic('plus', 14, 2.4)}With a piece…`}</button>
  </div>
  <div class="toolbar"><span class="count">${plural(list.length, 'look')}${L.occ !== 'All' ? ' for ' + esc(L.occ.toLowerCase()) : ''}</span></div>
  ${list.length ? `<div class="lgrid">${list.slice(0, L.shown).map(l => lookCard(l, { name: lookName(l), heart: true })).join('')}</div>
  ${list.length > L.shown ? `<button class="btn sec sm press" style="width:100%;margin-top:16px" data-act="lkMore">Show more (${list.length - L.shown} left)</button>` : ''}`
    : `<div class="empty"><p>No looks match. ${L.occ === 'Gym' ? 'Add sports clothes for gym looks.' : 'Try fewer filters.'}</p></div>`}`;
}
function savedView() {
  const looks = S.looks.filter(l => !(l.rating < 0)).map(s => { const l = fromIds(s.items); return l ? Object.assign(rescore(l, context(s.occasion || 'Work', null)), { name: s.name, occasion: s.occasion, sid: s.id, tryon: s.tryon }) : null; }).filter(Boolean);
  if (!looks.length) return empty('No saved looks yet', 'Tap the heart on any look to keep it here.');
  return `<div class="toolbar"><span class="count">${plural(looks.length, 'saved look')}</span></div>
  <div class="lgrid">${looks.map(l => lookCard(l, { name: l.name || lookName(l), heart: true })).join('')}</div>`;
}
function wornView() {
  const now = new Date();
  const m = L.month || { y: now.getFullYear(), m: now.getMonth() };
  L.month = m;
  const first = new Date(m.y, m.m, 1), days = new Date(m.y, m.m + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;     // weeks start on Monday
  const today = dayKey();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="d x"></span>');
  let worn = 0;
  const count = new Map();
  for (let d = 1; d <= days; d++) {
    const k = `${m.y}-${pad2(m.m + 1)}-${pad2(d)}`;
    const h = wornOn(k);
    if (h) {
      worn++;
      h.items.forEach(id => count.set(id, (count.get(id) || 0) + 1));
      const main = h.items.map(itemById).filter(Boolean).find(i => i.type === 'outer') || h.items.map(itemById).filter(Boolean).find(i => i.type === 'top');
      cells.push(`<button class="d has press ${k === today ? 'today' : ''} ${main && !isCut(main) ? 'ph' : ''}" style="--tint:${main ? tintOf(main) : 'var(--soft)'}" data-act="openWorn" data-day="${k}">${d}${main ? img(main) : ''}</button>`);
    } else cells.push(`<span class="d ${k === today ? 'today' : ''}">${d}</span>`);
  }
  const most = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => [itemById(id), n]).filter(x => x[0] && x[0].type !== 'accessory')[0];
  const canNext = m.y < now.getFullYear() || (m.y === now.getFullYear() && m.m < now.getMonth());
  return `<div class="cal">
    <div class="cal-h"><button class="ibtn press" data-act="calMove" data-d="-1" aria-label="Previous month">${ic('back', 18, 2.2)}</button><b>${monthName(m.m)} ${m.y}</b><button class="ibtn press" data-act="calMove" data-d="1" ${canNext ? '' : 'disabled style="opacity:.3"'} aria-label="Next month">${ic('chev', 18, 2.2)}</button></div>
    <div class="cal-g">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<span class="wd">${d}</span>`).join('')}${cells.join('')}</div>
  </div>
  <div class="stats" style="grid-template-columns:1fr 1fr">
    <div class="stat"><b>${worn}</b><small>${worn === 1 ? 'day logged' : 'days logged'}</small></div>
    <div class="stat"><b style="font-size:15px;line-height:1.25;padding-top:4px">${most ? esc(most[0].name) : '—'}</b><small>${most ? `most worn · ${plural(most[1], 'time')}` : 'most worn'}</small></div>
  </div>
  <p class="help" style="text-align:center">Log a look with “Wear this look” on Today.</p>`;
}
const empty = (h, p) => `<div class="empty"><h2>${esc(h)}</h2><p>${esc(p)}</p></div>`;

export function render() {
  return `<div class="hdr"><div class="hdr-l"><button class="logo press" data-act="profile" aria-label="Profile">k</button>
    <div class="hdr-t"><small>From your closet</small><b>${plural(S.items.length ? allLooks().length : 0, 'good look')}</b></div></div></div>
  <h1 class="title">Looks</h1>
  <div class="seg">${[['all', 'All looks'], ['saved', 'Saved'], ['worn', 'Worn']].map(([k, n]) => `<button class="${L.seg === k ? 'on' : ''}" data-act="lkSeg" data-v="${k}">${n}</button>`).join('')}</div>
  ${L.seg === 'all' ? allView() : L.seg === 'saved' ? savedView() : wornView()}`;
}
ACT.lkSeg = el => { L.seg = el.dataset.v; app.render({ same: true }); };
ACT.lkOcc = el => { L.occ = el.dataset.occ; L.shown = 40; app.render({ same: true }); };
ACT.lkNever = () => { L.never = !L.never; app.render({ same: true }); };
ACT.lkWarm = el => { L.warm = L.warm === el.dataset.v ? '' : el.dataset.v; app.render({ same: true }); };
ACT.lkMore = () => { L.shown += 40; app.render({ same: true }); };
ACT.lkWith = () => {
  if (L.must) { L.must = ''; app.render({ same: true }); return; }
  const items = S.items.filter(i => i.type !== 'accessory' && !i.laundry);
  openSheet(`${sheetHead('Looks with…', 'Pick a piece')}<div class="grid3">${items.map(it => piece(it, { sub: it.name })).join('').replace(/data-act="openItem"/g, 'data-act="lkPick"')}</div>`);
};
ACT.lkPick = el => { L.must = el.dataset.id; L.shown = 40; const t = topSheet(); if (t) t.close(); app.render({ same: true }); };
ACT.calMove = el => {
  const d = +el.dataset.d;
  let { y, m } = L.month;
  m += d;
  if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
  L.month = { y, m };
  app.render({ same: true });
};
ACT.lkColor = () => {
  if (L.color) { L.color = ''; app.render({ same: true }); return; }
  const cols = [...new Set(S.items.filter(i => i.type !== 'accessory' && !i.laundry).map(i => i.color))];
  openSheet(`${sheetHead('Looks with a colour')}<div class="swatches" style="gap:12px;margin-top:8px">${cols.map(c => `<button class="swc" style="width:48px;height:48px;background:${colorOf(c).hex}" data-act="lkPickColor" data-v="${c}" aria-label="${esc(colorOf(c).name)}"></button>`).join('')}</div><p class="help">Only colours you own are shown.</p>`);
};
ACT.lkPickColor = el => { L.color = el.dataset.v; L.shown = 40; const t = topSheet(); if (t) t.close(); app.render({ same: true }); };
