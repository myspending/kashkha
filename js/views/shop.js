/* Kashkha · Shopping: what's missing, deals at your brands, your shopping list */
import { $, esc, ic, ACT, toast, uid, plural } from '../util.js';
import { S, saveSettings, saveCache } from '../store.js';
import { shoppingGaps, dontBuy } from '../engine.js';
import { colorOf, tint } from '../palette.js';
import { anyAI, activeAI, findDeals, PROVIDERS } from '../ai.js';
import { theme, by, glyph } from '../ui.js';
import { app } from '../app.js';

const SH = { busy: false, err: '', gaps: null, sig: '' };
const list = () => S.settings.shopList || (S.settings.shopList = []);

function missing() {
  const sig = S.items.map(i => i.id + (i.laundry ? 'L' : '')).join('|');
  if (SH.sig !== sig) { SH.sig = sig; SH.gaps = null; }
  if (!SH.gaps) {
    setTimeout(() => { SH.gaps = shoppingGaps(5); if (app.ui.sub === 'shop') app.render({ same: true }); }, 30);
    return '<div class="working"><span class="spin lg"></span><p>Working out what would help most…</p></div>';
  }
  const warn = dontBuy();
  const onList = n => list().some(x => x.name === n && !x.done);
  return `<p class="help" style="margin-top:14px">Buys that add the most new looks to the clothes you already have.</p>
  ${SH.gaps.length ? SH.gaps.map(g => `<div class="gap">
      <span class="gi" style="--tint:${tint(colorOf(g.color).hex, theme())}">${glyph(g, 40)}</span>
      <div class="gt"><b>${esc(g.name)}</b><span class="gain">+${g.gain} looks</span><p>${esc(reason(g))}</p></div>
      <button class="btn xs ${onList(g.name) ? 'sec' : ''}" data-act="toList" data-v="${esc(g.name)}">${onList(g.name) ? ic('check', 14, 2.6) : ic('plus', 14, 2.6)}</button>
    </div>`).join('') : '<div class="empty"><p>Your closet covers the basics well. Nothing important is missing.</p></div>'}
  ${warn.length ? `<div class="h3">Don’t buy more</div>${warn.map(w => `<div class="warnbox">${ic('info', 18, 2.2)}<div><b>${esc(w.text.split('.')[0])}</b><p>${esc(w.items.slice(0, 4).map(i => i.name).join(', '))}</p></div></div>`).join('')}` : ''}
  <button class="cta-card press" data-act="buyCheck"><span class="ci">${ic('camera', 24, 2)}</span><span><b>Check before you buy</b><small>Take a photo in the shop: see how many looks it makes</small></span></button>`;
}
function reason(g) {
  const t = { top: 'goes under your layers and with your bottoms', outer: 'a layer that works over most of your tops', bottom: 'pairs with most of your tops', shoes: 'works with most of your outfits' }[g.type] || '';
  return `${colorOf(g.color).name} ${g.sub}: ${t}.`;
}
function deals() {
  const d = S.settings.deals, c = S.cache.deals;
  const canSearch = anyAI({ search: true });
  const ai = activeAI({ search: true });
  if (c && c.at) { S.cache.deals.seen = c.at; saveCache(); }
  const links = [];
  for (const b of d.brands) for (const k of d.countries) links.push([b, k]);
  return `<div class="card" style="margin-top:14px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
      <div style="min-width:0"><b style="font-size:14px">${esc(d.brands.join(', ') || 'No brands')}</b><div class="sub-t">${esc(d.countries.join(', ') || 'No countries')}</div></div>
      <button class="btn xs sec" data-act="profile" data-to="deals">Edit</button></div></div>
  <button class="btn press" style="width:100%;margin-top:12px" data-act="findDeals" ${SH.busy || !d.brands.length || !d.countries.length ? 'disabled' : ''}>${SH.busy ? '<span class="spin" style="border-color:rgba(255,255,255,.3);border-top-color:currentColor"></span>Searching the web…' : `${ic('search', 18, 2.2)}Find deals now`}</button>
  <p class="help">${canSearch ? `Searches the web with ${esc(by(ai || S.settings.ai.order.find(p => PROVIDERS[p].search && S.settings.ai[p].key)))}. With Gemini this is free (Google allows up to 500 web searches a day) and doesn’t use your daily requests.` : 'Searching for deals needs Gemini (free) or Claude connected in Profile › AI. Until then, use the quick links below.'}</p>
  ${SH.err ? `<div class="warnbox">${ic('info', 18, 2.2)}<div><b>Couldn’t search</b><p style="white-space:pre-line">${esc(SH.err)}</p></div></div>` : ''}
  ${c && c.items ? `<div class="h3">Found ${new Date(c.at).toLocaleDateString([], { day: 'numeric', month: 'short' })} · by ${esc(by(c.by))}</div>
    ${c.items.length ? c.items.map(x => `<a class="deal press" href="${esc(x.url || '#')}" target="_blank" rel="noopener">${x.discount ? `<span class="pct">${esc(x.discount)}</span>` : ''}<b>${esc(x.brand)}</b> · <span class="sub-t">${esc(x.country || '')}</span><small>${esc(x.title)}${x.ends ? ' · until ' + esc(x.ends) : ''}</small></a>`).join('') : '<p class="help">No current deals found for your brands.</p>'}` : ''}
  <div class="h3">Quick links</div>
  <div class="group">${links.slice(0, 12).map(([b, k]) => `<a class="row press" href="https://www.google.com/search?q=${encodeURIComponent(`${b} ${k} sale`)}" target="_blank" rel="noopener"><span class="ri">${ic('tag', 17, 2)}</span><span class="rt"><b>${esc(b)} sale</b><small>${esc(k)} · search Google</small></span>${ic('ext', 16, 2, 'chev')}</a>`).join('') || '<p class="help" style="padding:14px">Pick brands and countries first.</p>'}</div>
  <p class="help">Alerts while Kashkha is closed would need a small server, so the app shows new deals when you search here.</p>`;
}
function shopList() {
  const l = list();
  return `<form class="composer" style="margin-top:14px" data-act-form="listAdd" onsubmit="return false"><textarea id="listIn" rows="1" placeholder="Add something to buy" style="padding-left:12px"></textarea><button class="cbtn send press" data-act="listAdd" aria-label="Add">${ic('plus', 18, 2.6)}</button></form>
  ${l.length ? `<div class="group" style="margin-top:12px">${l.map(x => `<div class="row"><button class="ri press" data-act="listDone" data-id="${x.id}" style="${x.done ? 'background:var(--good);color:#fff' : ''}" aria-label="Done">${x.done ? ic('check', 16, 2.8) : ''}</button><span class="rt"><b style="${x.done ? 'text-decoration:line-through;color:var(--text3)' : ''}">${esc(x.name)}</b></span><button class="ibtn" data-act="listDel" data-id="${x.id}" aria-label="Delete" style="width:32px;height:32px">${ic('x', 14, 2.4)}</button></div>`).join('')}</div>
  ${l.some(x => x.done) ? '<div class="tlinks"><button data-act="listClear">Clear bought items</button></div>' : ''}` : '<div class="empty"><p>Nothing on your list. Add pieces from Missing, or type them above.</p></div>'}`;
}
export function render(args = {}) {
  const tab = args.tab || 'missing';
  const n = list().filter(x => !x.done).length;
  return `<div class="hdr"><button class="back press" data-act="back" aria-label="Back">${ic('back', 20, 2.4)}</button></div>
  <h1 class="ptitle" style="margin-top:16px">Shopping</h1>
  <div class="seg">${[['missing', 'Missing'], ['deals', 'Deals'], ['list', `List${n ? ' · ' + n : ''}`]].map(([k, v]) => `<button class="${tab === k ? 'on' : ''}" data-act="shopTab" data-v="${k}">${v}</button>`).join('')}</div>
  ${tab === 'missing' ? missing() : tab === 'deals' ? deals() : shopList()}`;
}
export function mount(el) {
  const ta = $('#listIn', el);
  if (ta) ta.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ACT.listAdd(); } });
}
ACT.shopTab = el => { app.ui.args.tab = el.dataset.v; app.render({ same: true }); };
ACT.toList = el => {
  const v = el.dataset.v, l = list();
  const i = l.findIndex(x => x.name === v && !x.done);
  if (i >= 0) l.splice(i, 1); else l.unshift({ id: uid(), name: v, done: false });
  saveSettings(); app.render({ same: true });
  toast(i >= 0 ? 'Removed from your list' : 'Added to your list');
};
ACT.listAdd = () => {
  const ta = $('#listIn');
  const v = ta && ta.value.trim();
  if (!v) return;
  list().unshift({ id: uid(), name: v.slice(0, 60), done: false });
  saveSettings(); app.render({ same: true });
  const t2 = $('#listIn'); if (t2) t2.focus();
};
ACT.listDone = el => { const x = list().find(i => i.id === el.dataset.id); if (x) { x.done = !x.done; saveSettings(); app.render({ same: true }); } };
ACT.listDel = el => { S.settings.shopList = list().filter(i => i.id !== el.dataset.id); saveSettings(); app.render({ same: true }); };
ACT.listClear = () => { S.settings.shopList = list().filter(i => !i.done); saveSettings(); app.render({ same: true }); };
ACT.findDeals = async () => {
  const d = S.settings.deals;
  SH.busy = true; SH.err = '';
  app.render({ same: true });
  try {
    const r = await findDeals(d.brands, d.countries);
    S.cache.deals = { at: Date.now(), items: r.deals.map(x => ({ ...x, url: x.url || (r.sources[0] || {}).url || '' })), sources: r.sources, by: r.by, seen: Date.now() };
    saveCache();
    toast(r.deals.length ? `Found ${plural(r.deals.length, 'deal')}` : 'No current deals found');
  } catch (e) {
    SH.err = e.fails ? e.fails.join('\n') : e.message;
  }
  SH.busy = false;
  if (app.ui.sub === 'shop') app.render({ same: true });
};
