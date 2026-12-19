/* Kashkha · Today: one look a day from your own clothes, for the weather and where you're going */
import { $, esc, ic, ACT, toast, dayKey, longDate, greeting, openSheet, sheetHead, topSheet, daysBetween } from '../util.js';
import { S, saveCache, logWear, unlogWear, wornOn, saveLook, deleteLook, savedLook, saveSettings, itemById } from '../store.js';
import { OCCASIONS, context, generate, diverse, alternatives, rescore, fromIds, why, lookName, missingBasics, TYPE, allLooks } from '../engine.js';
import { anyAI, pickLooks, activeAI } from '../ai.js';
import { getWeather, describe, searchCity, hereNow } from '../weather.js';
import { bento, skeletonBento, spark, by } from '../ui.js';
import { SAMPLES } from '../samples.js';
import { app } from '../app.js';
import { feed, feedState, loadFeed, newCount, judge } from '../deals.js';

export const T = { day: '', occ: '', wx: null, wxTried: false, ctx: null, seq: [], idx: 0, look: null, styling: false, enter: true, sig: '' };
export const defaultOcc = () => { const d = new Date().getDay(); return d === 5 || d === 6 ? 'Day out' : 'Work'; };

function sig() { return S.items.map(i => i.id + (i.updated || 0) + (i.laundry ? 'L' : '')).join('|') + S.looks.length; }
export function resetToday() { T.sig = ''; }

function build(keepLook) {
  const today = dayKey();
  if (T.day !== today) { T.day = today; T.occ = T.occ || defaultOcc(); }
  if (!T.occ) T.occ = defaultOcc();
  T.ctx = context(T.occ, T.wx);
  const list = generate(T.ctx, { limit: 300 });
  let seq = diverse(list, 30);
  // the AI's picks for today come first
  const pk = S.cache.picks && S.cache.picks[`${today}|${T.occ}`];
  if (pk) {
    const ai = pk.sets.map(s => { const l = fromIds(s.ids); return l && rescore(l, T.ctx); }).filter(Boolean)
      .map((l, i) => Object.assign(l, { name: pk.sets[i].name, why: pk.sets[i].why, by: pk.by }));
    seq = [...ai, ...seq.filter(l => !ai.some(a => a.key === l.key))];
  }
  // what you already wore today stays on screen
  const worn = wornOn(today);
  if (worn && (!worn.occasion || worn.occasion === T.occ)) {
    const l = fromIds(worn.items);
    if (l) { const r = rescore(l, T.ctx); r.name = worn.name || ''; r.why = worn.why || ''; r.by = worn.by; seq = [r, ...seq.filter(x => x.key !== r.key)]; }
  }
  T.seq = seq;
  let kept = null;
  if (keepLook && T.look) {
    // keep the look on screen only if every piece is still here and not in the laundry
    const fresh = fromIds(T.look.ids);
    if (fresh && T.look.ids.every(id => { const it = itemById(id); return it && !it.laundry; })) {
      kept = rescore(fresh, T.ctx);
      Object.assign(kept, { name: T.look.name, why: T.look.why, by: T.look.by, swapped: T.look.swapped });
    }
  }
  if (kept) T.look = kept; else { T.idx = 0; T.look = seq[0] || null; }
  T.sig = sig();
}

let styleTimer = 0;
function stylise() { clearTimeout(styleTimer); styleTimer = setTimeout(styleNow, 1200); }
async function styleNow() {
  if (app.ui.tab !== 'today' || app.ui.sub) return;
  const key = `${T.day}|${T.occ}`;
  if (T.styling || !anyAI() || !activeAI() || (S.cache.picks && S.cache.picks[key]) || T.seq.length < 2) return;
  if (S.cache.pickFail === key) return;
  T.styling = true;
  refreshInsight();
  const occ = T.occ, ctx = T.ctx;
  try {
    const cands = diverse(generate(ctx, { limit: 120 }), 8);
    const r = await pickLooks(cands, ctx);
    if (r.picks.length) {
      S.cache.picks = Object.fromEntries(Object.entries(S.cache.picks || {}).filter(([k]) => k.startsWith(T.day)));
      S.cache.picks[key] = { by: r.by, sets: r.picks.map(p => ({ ids: p.look.ids, name: p.name, why: p.why })) };
      saveCache();
      if (T.occ === occ) {
        const untouched = T.idx === 0 && !T.look.swapped && !wornOn(T.day);
        build(!untouched);
        if (app.ui.tab === 'today' && !app.ui.sub) app.render({ same: true, enter: untouched });
      }
    }
  } catch (e) {
    S.cache.pickFail = key;
    console.warn('AI pick failed', e.message);
  } finally { T.styling = false; refreshInsight(); }
}
function refreshInsight() {
  const el = $('#insight');
  if (el) el.outerHTML = insight();
}

const dealBtn = n => `<button class="dealbtn press" data-act="shop" data-tab="deals" aria-label="Deals${n ? ', ' + n + ' new' : ''}">${ic('bag', 19, 2.1)}<span>Deals</span>${n ? `<i class="n">${n > 9 ? '9+' : n}</i>` : ''}</button>`;
function header() {
  const w = T.wx, d = w ? describe(w.code) : null;
  const fresh = newCount();
  const showDot = () => {
    const b = $('.dealbtn'), n = newCount();
    if (b) b.outerHTML = dealBtn(n);
  };
  if (!feedState().busy && (!feed() || Date.now() - feed().at > 60 * 60e3)) loadFeed().then(() => { showDot(); judge().then(showDot); });
  return `<div class="hdr">
    <div class="hdr-l"><button class="logo press" data-act="profile" aria-label="Profile">k</button>
      <div class="hdr-t"><small>${esc(longDate())}</small><b>${S.settings.name ? 'Hi, ' + esc(S.settings.name) : esc(greeting())}</b></div></div>
    <div class="hdr-r">
      <button class="wx press" data-act="weather">${w ? `${ic(d.icon, 16, 2.2)}<span>${w.now}°</span><span class="city">${esc(w.city || '')}</span>` : T.wxTried ? `${ic('cloud', 16, 2.2)}—` : '<span class="spin" style="width:14px;height:14px;border-width:2px"></span>'}</button>
      ${dealBtn(fresh)}
    </div>
  </div>`;
}
function chips() {
  return `<div class="chips">${OCCASIONS.map(o => `<button class="chip press ${o.key === T.occ ? 'on' : ''}" data-act="occ" data-occ="${o.key}">${o.key}</button>`).join('')}</div>`;
}
function insight() {
  const l = T.look;
  if (!l) return '<div id="insight"></div>';
  const text = l.why || why(l, T.ctx);
  const who = l.by ? `Picked by ${by(l.by)}` : 'Picked by Kashkha';
  const tail = T.styling ? `<div class="styling" style="margin-top:4px"><span class="spin" style="width:14px;height:14px;border-width:2px"></span>Kash is styling with ${esc(by(activeAI()))}…</div>`
    : !anyAI() ? `<div class="by">${who} · <button class="link" style="font-size:11px" data-act="profile" data-to="ai">Connect a free AI for smarter picks</button></div>` : `<div class="by">${who}</div>`;
  return `<div class="card insight" id="insight"><span class="ic">${spark(18)}</span><div style="min-width:0;flex:1">
    <b>${esc(l.name || lookName(l))} · <em>${l.score}% match</em></b><p>${esc(text)}</p>${tail}</div></div>`;
}
function actions() {
  const l = T.look;
  const worn = wornOn(T.day);
  const isWorn = worn && l && fromIds(worn.items) && fromIds(worn.items).key === l.key;
  const saved = l && savedLook(l.ids);
  return `<div class="acts">
    ${isWorn ? `<button class="btn sec" data-act="unwear">${ic('check', 18, 2.6)}Wearing this today</button>` : `<button class="btn press" data-act="wear">${worn ? 'Wear this instead' : 'Wear this look'}</button>`}
    <button class="btn sq sec press" data-act="shuffle" aria-label="Another look">${ic('shuffle', 20, 2)}</button>
    <button class="btn sq sec press ${saved ? 'on-heart' : ''}" data-act="heartToday" aria-label="Save look">${ic('heart', 20, 2)}</button>
  </div>`;
}
/* your numbers and quick actions (all the same places as before, one tap closer) */
function extras() {
  const week = S.history.filter(h => daysBetween(h.day) < 7).length;
  const saved = S.looks.filter(l => !(l.rating < 0)).length;
  return `<div class="st4s">
    <button class="st4 press" data-act="go" data-tab="closet"><span class="si c1">${ic('closet', 18, 2)}</span><b>${S.items.length}</b><small>Pieces</small></button>
    <button class="st4 press" data-act="goLooks" data-v="all"><span class="si c2">${ic('looks', 18, 2)}</span><b id="nLooks">·</b><small>Looks</small></button>
    <button class="st4 press" data-act="goLooks" data-v="saved"><span class="si c3">${ic('heart', 18, 2)}</span><b>${saved}</b><small>Saved</small></button>
    <button class="st4 press" data-act="goLooks" data-v="worn"><span class="si c4">${ic('today', 18, 2)}</span><b>${week}</b><small>This week</small></button>
  </div>
  <div class="h3">Quick actions</div>
  <div class="qa">
    <button class="qai press" data-act="add"><span class="qi">${ic('camera', 22, 2)}</span><b>Add clothes</b></button>
    <button class="qai press" data-act="go" data-tab="stylist"><span class="qi">${ic('stylist', 22, 2)}</span><b>Ask the stylist</b></button>
    <button class="qai press" data-act="tryToday"><span class="qi">${ic('turn', 22, 2)}</span><b>Try on 360°</b></button>
    <button class="qai press" data-act="shop" data-tab="missing"><span class="qi">${ic('bag', 22, 2)}</span><b>What to buy</b></button>
  </div>`;
}
function onboarding() {
  const pics = ['overshirt-olive', 'tee-white', 'jeans-dark'].map(s => `<img src="assets/samples/${s}.webp" alt="">`).join('');
  return `${header()}
  <h1 class="title">Your closet,<br><span class="fit">styled daily.</span></h1>
  <div class="empty">
    <div class="art3">${pics}</div>
    <h2>Add your clothes once.</h2>
    <p>Take photos of your clothes. Every morning Kashkha puts together a look from them, for the weather and where you're going.</p>
    <button class="btn press" data-act="add" style="margin-top:18px">${ic('camera', 20, 2)}Add your first pieces</button>
    <button class="btn sec press" data-act="loadSamples">Try it with a sample closet</button>
  </div>`;
}
function partial(miss) {
  const names = miss.map(t => TYPE[t].one.toLowerCase());
  const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
  return `${header()}<h1 class="title">Today's <span class="fit">fit</span></h1>
  <div class="empty"><h2>Almost there</h2><p>To make a look, Kashkha needs at least one top, one bottom and one pair of shoes. Add ${esc(list)} next.</p>
  <button class="btn press" data-act="add" style="margin-top:16px">${ic('plus', 20, 2.2)}Add ${esc(names[0])}</button></div>`;
}

export function render() {
  if (!S.items.length) return onboarding();
  const miss = missingBasics();
  if (miss.length) return partial(miss);
  if (T.sig !== sig() || T.day !== dayKey()) build(T.sig === sig() ? false : !!T.look);
  const l = T.look;
  return `${header()}
  <h1 class="title">Today's <span class="fit">fit</span></h1>
  ${chips()}
  ${l ? bento(l, { swap: true, enter: T.enter }) + insight() + actions() + extras() : (T.seq.length ? skeletonBento() : `<div class="empty"><h2>No look for ${esc(T.occ.toLowerCase())}</h2><p>Nothing in your closet fits this one yet${T.occ === 'Gym' ? ': add sports clothes like a tee, shorts or joggers and trainers' : ''}.</p></div>`)}`;
}
export function mount() {
  T.enter = false;
  if ($('#nLooks')) setTimeout(() => { const el = $('#nLooks'); if (el) try { el.textContent = String(allLooks().length); } catch (e) { el.textContent = '—'; } }, 60);
  if (!T.wx && !T.wxTried) {
    getWeather().then(w => {
      T.wxTried = true;
      if (w) { T.wx = w; T.sig = ''; }
      if (app.ui.tab === 'today' && !app.ui.sub) app.render({ same: true });
      stylise();
    });
  } else stylise();
}

/* ---------- actions ---------- */
ACT.occ = el => {
  if (T.occ === el.dataset.occ) return;
  T.occ = el.dataset.occ; T.enter = true;
  build();
  app.render({ same: true });
};
ACT.swap = (el, ev) => {
  ev && ev.stopPropagation();
  const slot = el.dataset.slot, l = T.look;
  if (!l) return;
  const alts = alternatives(l, slot, T.ctx).filter(a => a.score >= 50 || a.it === null);
  if (alts.length < 2) { toast(`No other ${slot === 'outer' ? 'layer' : slot === 'shoes' ? 'shoes' : TYPE[slot].one.toLowerCase()} fits this look`); return; }
  const cur = l[slot] ? l[slot].id : null;
  T.swaps = T.swaps || {};
  const seen = T.swaps[slot] || (T.swaps[slot] = []);
  if (!seen.includes(cur)) seen.push(cur);
  let next = alts.find(a => !seen.includes(a.it ? a.it.id : null));
  if (!next) { T.swaps[slot] = [cur]; next = alts.find(a => (a.it ? a.it.id : null) !== cur); }
  seen.push(next.it ? next.it.id : null);
  const nl = rescore({ ...l, [slot]: next.it }, T.ctx);
  nl.swapped = true;
  T.look = nl;
  app.render({ same: true });
};
ACT.shuffle = () => {
  if (T.seq.length < 2) { toast('Add more clothes for more looks'); return; }
  T.idx = (T.idx + 1) % T.seq.length;
  T.look = T.seq[T.idx];
  T.swaps = {}; T.enter = true;
  app.render({ same: true });
};
ACT.wear = async () => {
  const l = T.look;
  if (!l) return;
  const prev = await logWear(l.ids, { occasion: T.occ, name: l.name || lookName(l), why: l.why || why(l, T.ctx), by: l.by || '', temp: T.wx ? T.wx.now : null });
  if (navigator.vibrate) navigator.vibrate(10);
  app.render({ same: true });
  toast(prev ? 'Changed today’s look' : 'Have a great day. Logged for today', { action: async () => { await unlogWear(T.day, prev); app.render({ same: true }); }, label: 'Undo' });
};
ACT.unwear = async () => {
  const prev = wornOn(T.day);
  if (!prev) return;
  await unlogWear(T.day);
  app.render({ same: true });
  toast('Removed from today', { action: async () => { await logWear(prev.items, prev); app.render({ same: true }); }, label: 'Undo' });
};
ACT.heartToday = async () => {
  const l = T.look;
  if (!l) return;
  const s = savedLook(l.ids);
  if (s) { await deleteLook(s.id); toast('Removed from saved looks'); }
  else { await saveLook({ items: l.ids, name: l.name || lookName(l), why: l.why || why(l, T.ctx), occasion: T.occ, score: l.score, rating: 1 }); toast('Saved to your looks'); }
  app.render({ same: true });
};
ACT.goLooks = async el => {
  const { setLooksFilter } = await import('./looks.js');
  setLooksFilter({ seg: el.dataset.v || 'all' });
  app.go('looks');
};
ACT.tryToday = async () => {
  if (!T.look) { toast('No look for today yet'); return; }
  const { openTryOn } = await import('./look.js');
  openTryOn(T.look.ids);
};
ACT.loadSamples = async () => {
  const { saveItem } = await import('../store.js');
  for (const it of SAMPLES) if (!S.items.some(x => x.id === it.id)) await saveItem({ ...it });
  T.sig = ''; T.enter = true;
  app.render();
  toast('Sample closet added. Remove it any time in Profile');
};

/* ---------- weather sheet ---------- */
ACT.weather = () => {
  const w = T.wx, d = w ? describe(w.code) : null;
  const s = openSheet(`${sheetHead('Weather')}
    ${w ? `<div class="card" style="display:flex;align-items:center;gap:16px;margin-top:8px">
      <div style="font:800 54px Bricolage,Inter;letter-spacing:-.04em">${w.now}°</div>
      <div><b style="font-size:16px">${esc(w.city)}</b><div class="sub-t">${esc(d.text)} · feels ${w.feels}°</div><div class="sub-t">High ${w.max}° · Low ${w.min}°${w.rain ? ` · Rain ${w.rain}%` : ''}</div></div>
      <span style="margin-left:auto;color:var(--sun)">${ic(d.icon, 34, 1.8)}</span></div>
      ${w.tomorrow ? `<p class="help">Tomorrow: ${w.tomorrow.max}° / ${w.tomorrow.min}°, ${esc(describe(w.tomorrow.code).text.toLowerCase())}.</p>` : ''}
      ${w.stale ? '<p class="help">Offline: showing the last weather Kashkha got.</p>' : ''}`
      : '<p class="help">Couldn’t get the weather. Check your internet connection.</p>'}
    <label class="field"><span>City</span><input class="inp" id="cityQ" placeholder="Search a city" value="" autocomplete="off"></label>
    <div id="cityRes" class="menu"></div>
    <button class="btn sec sm" data-act="cityHere" style="margin-top:12px;width:100%">${ic('person', 18, 2)}Use my location</button>
    <p class="help">Kashkha uses the day’s high and low to choose warm or light pieces.</p>`);
  const q = $('#cityQ', s.el);
  let t = 0;
  q.addEventListener('input', () => {
    clearTimeout(t);
    const v = q.value.trim();
    if (v.length < 2) { $('#cityRes', s.el).innerHTML = ''; return; }
    t = setTimeout(async () => {
      try {
        const res = await searchCity(v);
        $('#cityRes', s.el).innerHTML = res.length ? res.map((c, i) => `<button class="mrow press" data-act="pickCity" data-i="${i}"><span class="mi">${ic('sun', 20, 2)}</span><span><b>${esc(c.name)}</b><small>${esc([c.admin, c.country].filter(Boolean).join(', '))}</small></span></button>`).join('') : '<p class="help">No city found.</p>';
        s.el._cities = res;
      } catch (e) { $('#cityRes', s.el).innerHTML = '<p class="help">Can’t search right now.</p>'; }
    }, 350);
  });
};
ACT.pickCity = async el => {
  const s = el.closest('.sheet'), c = s._cities[+el.dataset.i];
  S.settings.weather = { name: c.name, lat: c.lat, lon: c.lon, auto: false };
  saveSettings();
  T.wx = await getWeather(true); T.sig = '';
  closeTop();
  app.render({ same: true });
  toast(`Weather for ${c.name}`);
};
ACT.cityHere = async el => {
  try {
    el.disabled = true;
    const p = await hereNow();
    S.settings.weather = { name: 'My location', lat: p.lat, lon: p.lon, auto: true };
    saveSettings();
    T.wx = await getWeather(true); T.sig = '';
    closeTop();
    app.render({ same: true });
  } catch (e) { toast(e.message); el.disabled = false; }
};
function closeTop() { const t = topSheet(); if (t) t.close(); }
