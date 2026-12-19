/* Kashkha · Shopping: what's missing, deals at your brands, your shopping list */
import { $, esc, ic, ACT, toast, uid, plural, openSheet, sheetHead, topSheet } from '../util.js';
import { S, saveSettings, saveCache } from '../store.js';
import { shoppingGaps, dontBuy } from '../engine.js';
import { colorOf, tint } from '../palette.js';
import { anyAI, findDeals } from '../ai.js';
import { feed, feedState, loadFeed, mine, markSeen, judge, canJudge, countryRank, checkState, checkNow, hasKey, saveKey, KEY_URL } from '../deals.js';
import { theme, by, glyph } from '../ui.js';
import { app } from '../app.js';

const SH = { busy: false, err: '', gaps: null, sig: '', dealC: '', dealB: '' };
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
const ago = t => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60e3));
  return !t || isNaN(m) ? '' : m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const dayOf = k => { const d = /^\d{4}-\d\d-\d\d$/.test(k || '') ? new Date(k + 'T12:00:00') : null; return d ? d.toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''; };
const dealCard = (x, place = true) => `<a class="deal press" href="${esc(x.url)}" target="_blank" rel="noopener">${x.discount ? `<span class="pct">${esc(x.discount)}</span>` : ''}<b>${esc(x.brands.join(' · ') || 'Sale event')}</b>${place ? ` · <span class="sub-t">${esc(x.country)}</span>` : ''}<small>${esc(x.title)}${x.ends ? ' · until ' + esc(x.ends) : ''}</small><small class="src">${esc(x.source)}${x.date ? ' · ' + esc(dayOf(x.date)) : ''}</small></a>`;
const spin = '<span class="spin" style="width:13px;height:13px;border-width:2px"></span>';
/* filters: country (yours in your order, then "Other") and brand (yours, then "Sale events") */
function dealFilters(list) {
  const d = S.settings.deals, rank = countryRank();
  const nC = c => list.filter(x => c === 'other' ? !x.mine : x.country === c).length;
  const nB = b => list.filter(x => b === 'events' ? !x.brands.length : x.brands.includes(b)).length;
  const chip = (act, v, label, n, on) => `<button class="chip sm ${on ? 'on' : ''} ${n ? '' : 'zero'}" data-act="${act}" data-v="${esc(v)}">${esc(label)}${n ? ` <span class="n">${n}</span>` : ''}</button>`;
  const others = rank.filter(c => !d.countries.includes(c));
  return `<div class="chips fchips">${chip('dealC', '', 'All countries', list.length, !SH.dealC)}${d.countries.map(c => chip('dealC', c, c, nC(c), SH.dealC === c)).join('')}${others.length ? chip('dealC', 'other', 'Other countries', nC('other'), SH.dealC === 'other') : ''}</div>
  <div class="chips fchips">${chip('dealB', '', 'All brands', list.length, !SH.dealB)}${d.brands.map(b => chip('dealB', b, b, nB(b), SH.dealB === b)).join('')}${chip('dealB', 'events', 'Sale events', nB('events'), SH.dealB === 'events')}</div>`;
}
function feedBlock(f, st, ck) {
  if (!f) return st.busy ? '<div class="working" style="padding:28px 0"><span class="spin lg"></span><p>Getting the latest deals…</p></div>' : '';
  const m = mine(f);
  const busy = ck.running || st.busy;
  const head = `<div class="feedhead"><span>${ic('bell', 15, 2.2)}${f.missing || !f.items ? 'No deals collected yet' : `Sale news · updated ${esc(ago(f.updated))}`}</span><button class="btn xs sec" data-act="dealsCheck" ${busy ? 'disabled' : ''}>${busy ? spin : 'Check now'}</button></div>`;
  const status = ck.running ? `<p class="help" style="display:flex;gap:8px;align-items:center">${spin}${esc(ck.msg)}</p>`
    : ck.err ? `<div class="warnbox">${ic('info', 18, 2.2)}<div><b>Couldn’t check now</b><p>${esc(ck.err)}</p></div></div>`
      : st.judging ? `<p class="help" style="display:flex;gap:8px;align-items:center">${spin}Gemini is checking new headlines…</p>`
        : !canJudge() ? '<p class="help">Showing only clear matches. Connect Gemini (free) in Profile › AI and it will pick the real deals from all the news.</p>'
          : st.judgeErr ? `<p class="help">Gemini couldn’t check new headlines right now (${esc(st.judgeErr.slice(0, 120))}), so these are only clear matches.</p>` : '';
  if (f.missing || !f.items) return head + status;
  // the list, filtered, grouped by country in your order
  const pick = m.list.filter(x => (!SH.dealC || (SH.dealC === 'other' ? !x.mine : x.country === SH.dealC))
    && (!SH.dealB || (SH.dealB === 'events' ? !x.brands.length : x.brands.includes(SH.dealB))));
  const groups = [];
  for (const x of pick) {
    const g = x.mine ? x.country : 'Other countries';
    if (!groups.length || groups[groups.length - 1].g !== g) groups.push({ g, items: [] });
    groups[groups.length - 1].items.push(x);
  }
  const what = [SH.dealB === 'events' ? 'sale events' : SH.dealB ? SH.dealB + ' deals' : 'deals', SH.dealC === 'other' ? 'in other countries' : SH.dealC ? 'in ' + SH.dealC : ''].filter(Boolean).join(' ');
  const body = groups.length ? groups.map(g => `<div class="h3">${esc(g.g)}</div>${g.items.slice(0, 30).map(x => dealCard(x, g.g === 'Other countries')).join('')}`).join('')
    : st.judging && m.waiting ? '' : `<p class="help" style="margin-top:14px">No ${esc(what)} in the news from the last 3 weeks.</p>`;
  return head + status + (m.list.length ? dealFilters(m.list) : '') + body;
}
function deals() {
  const d = S.settings.deals, f = feed(), st = feedState(), ck = checkState(), c = S.cache.deals;
  const again = () => { if (app.ui.sub === 'shop' && app.ui.args.tab === 'deals') app.render({ same: true }); };
  if (!st.busy && !ck.running && (!f || Date.now() - f.at > 20 * 60e3)) loadFeed().then(() => { again(); judge().then(j => j && again()); });
  else if (!st.judging && !ck.running && f && f.items) judge().then(j => j && again());
  markSeen();
  const claude = anyAI({ search: true });
  return `<div class="card" style="margin-top:14px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
      <div style="min-width:0"><b style="font-size:14px">${esc(d.brands.join(', ') || 'No brands')}</b><div class="sub-t">${esc(d.countries.join(', ') || 'No countries')}</div></div>
      <button class="btn xs sec" data-act="profile" data-to="deals">Edit</button></div></div>
  ${feedBlock(f, st, ck)}
  ${claude ? `<button class="btn sec press" style="width:100%;margin-top:18px" data-act="findDeals" ${SH.busy || !d.brands.length || !d.countries.length ? 'disabled' : ''}>${SH.busy ? '<span class="spin"></span>Searching the web…' : `${ic('search', 18, 2.2)}Search the web with Claude`}</button>
  <p class="help">Uses your Claude credit (paid). Google’s free plan has no web search for new keys.</p>
  ${SH.err ? `<div class="warnbox">${ic('info', 18, 2.2)}<div><b>Couldn’t search</b><p style="white-space:pre-line">${esc(SH.err)}</p></div></div>` : ''}
  ${c && c.items && c.by === 'claude' ? `<div class="h3">Found by Claude · ${new Date(c.at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</div>
    ${c.items.length ? c.items.map(x => `<a class="deal press" href="${esc(/^https:\/\//.test(x.url || '') ? x.url : '#')}" target="_blank" rel="noopener">${x.discount ? `<span class="pct">${esc(x.discount)}</span>` : ''}<b>${esc(x.brand)}</b> · <span class="sub-t">${esc(x.country || '')}</span><small>${esc(x.title)}${x.ends ? ' · until ' + esc(x.ends) : ''}</small></a>`).join('') : '<p class="help">No current deals found for your brands.</p>'}` : ''}` : ''}
  <p class="help" style="margin-top:18px">Kashkha checks sale news once a day on GitHub, even when the app is closed. Tap <b>Check now</b> to check sooner. Your free Gemini Flash-Lite picks the real deals: about 1 to 3 of its 500 daily requests when there’s news.</p>`;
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
    S.cache.deals = { at: Date.now(), items: r.deals.map(x => ({ ...x, url: x.url || (r.sources[0] || {}).url || '' })), sources: r.sources, by: r.by };
    saveCache();
    toast(r.deals.length ? `Found ${plural(r.deals.length, 'deal')}` : 'No current deals found');
  } catch (e) {
    SH.err = e.fails ? e.fails.join('\n') : e.message;
  }
  SH.busy = false;
  if (app.ui.sub === 'shop') app.render({ same: true });
};
ACT.dealC = el => { SH.dealC = el.dataset.v; app.render({ same: true }); };
ACT.dealB = el => { SH.dealB = el.dataset.v; app.render({ same: true }); };
const redraw = () => { if (app.ui.sub === 'shop' && app.ui.args.tab === 'deals') app.render({ same: true }); };
ACT.dealsCheck = async () => {
  if (!hasKey()) { keySheet(); return; }
  const ok = await checkNow(redraw);
  if (ok) toast('Deals checked');
};
/* one-time setup for Check now: a GitHub key that can only start the deals check */
export function keySheet(after = '') {
  openSheet(`${sheetHead('Check now: one-time setup', 'A GitHub key that can only start the deals check')}
    <p class="help" style="margin-top:4px">Kashkha checks the news once a day on your GitHub. To start a check yourself, it needs a key from GitHub. The key stays on this iPhone and is never in backups.</p>
    <ol class="steps">
      <li><a class="link" href="${esc(KEY_URL)}" target="_blank" rel="noopener">Open GitHub’s key page</a>. Name and permission are already filled in.</li>
      <li>Under <b>Repository access</b>, tap <b>Only select repositories</b>, then pick <b>kashkha</b>.</li>
      <li>Scroll down, tap <b>Generate token</b>, then copy the key.</li>
      <li>Come back here and paste it below.</li>
    </ol>
    <label class="field"><span>GitHub key</span><input class="inp" id="ghKeyIn" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></label>
    <button class="btn press" style="width:100%;margin-top:14px" data-act="ghKeySave">${after === 'save' ? 'Save' : 'Save and check now'}</button>`);
}
ACT.ghKeySave = async () => {
  const v = ($('#ghKeyIn') || {}).value || '';
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(v.trim())) { toast('That doesn’t look like a GitHub key. It starts with github_pat_'); return; }
  saveKey(v);
  const t = topSheet(); if (t) t.close();
  toast('Key saved on this iPhone');
  if (app.ui.sub === 'shop') { app.render({ same: true }); if (await checkNow(redraw)) toast('Deals checked'); }
  else app.render({ same: true });
};
