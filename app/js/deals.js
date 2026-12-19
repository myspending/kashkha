/* Kashkha · deal news. A free helper on GitHub reads sale news every 6 hours and saves deals.json
 * on the "deals" branch of this app's repo. Your free Gemini (Flash-Lite first) then keeps only the
 * headlines that are real, current sales in your countries: about 1 to 3 requests when there's news.
 * Until the helper has written the file, the Deals screen shows only links. */
import { S, saveCache } from './store.js';
import { chain, judgeDeals } from './ai.js';

const repo = (() => {
  const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  return m ? `${m[1]}/${location.pathname.split('/').filter(Boolean)[0] || 'kashkha'}` : 'myspending/kashkha';
})();
export const FEED = `https://raw.githubusercontent.com/${repo}/deals/deals.json`;
const D = { busy: false, err: '', judging: false, judgeErr: '', judgeErrAt: 0 };
let pending = null, judging = null;
export const feedState = () => D;
export const feed = () => S.cache.feed || null;
const verdicts = () => (S.cache.dealsAI || (S.cache.dealsAI = {}));

const str = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
function clean(x) {
  if (!x || typeof x !== 'object' || !/^https:\/\//.test(x.url || '') || !str(x.title, 220)) return null;
  return {
    id: str(x.id, 24) || str(x.url, 200), brands: Array.isArray(x.brands) ? x.brands.filter(b => typeof b === 'string').slice(0, 4) : [],
    country: str(x.country, 30), title: str(x.title, 220), orig: str(x.orig, 220), discount: str(x.discount, 24), ends: str(x.ends, 24),
    url: str(x.url, 600), source: str(x.source, 60), date: /^\d{4}-\d\d-\d\d$/.test(x.date || '') ? x.date : '',
  };
}

/* Gemini can check the headlines (free models only: this never spends Claude credit) */
export const canJudge = () => chain({}).some(p => p === 'gemini' || p === 'gemini-lite');

/* what to show for one headline: Gemini's reading of it, or null when Gemini said it isn't a deal */
function view(x) {
  const j = verdicts()[x.id];
  if (!j) return { ...x, checked: false };
  if (!j.k) return null;
  return { ...x, brands: j.b || [], country: j.c || x.country, title: j.t || x.title, discount: j.d || x.discount, ends: j.e || x.ends, checked: true };
}

/* the news that fits your brands and countries: brand sales first, then sale events (malls, festivals).
 * Not checked by Gemini (no Gemini key, or it couldn't answer): only clear cases, one of your brands in one of your countries. */
export function mine(f = feed()) {
  const out = { brand: [], events: [], waiting: 0, checked: 0 };
  if (!f || !Array.isArray(f.items)) return out;
  const { brands, countries } = S.settings.deals;
  const strict = !canJudge() || !!D.judgeErr;
  for (const x0 of f.items) {
    const x = view(x0);
    if (!x) continue;
    if (!x.checked && !strict) { out.waiting++; continue; }
    if (!x.country || (countries.length && !countries.includes(x.country))) continue;
    if (x.brands.length) { if (x.brands.some(b => brands.includes(b))) out.brand.push(x); }
    else if (x.checked) out.events.push(x);
    if (x.checked) out.checked++;
  }
  return out;
}
export function hasNew() {
  const f = feed();
  if (!f || !f.items) return false;
  const seen = new Set(f.seen || []), m = mine(f);
  return [...m.brand, ...m.events].some(x => !seen.has(x.id));
}
export function markSeen() {
  const f = feed();
  if (!f || !f.items || !hasNew()) return;
  const m = mine(f);
  f.seen = [...new Set([...(f.seen || []), ...m.brand.map(x => x.id), ...m.events.map(x => x.id)])].slice(-800);
  saveCache();
}

/* get the newest file; asks at most every 20 minutes unless you tap Refresh */
export function loadFeed(force) {
  const f = feed();
  if (pending) return pending;
  if (!force && f && Date.now() - f.at < 20 * 60e3) return Promise.resolve(f);
  D.busy = true; D.err = '';
  pending = (async () => {
    try {
      const r = await fetch(`${FEED}?t=${Math.floor(Date.now() / 120e3)}`, { cache: 'no-store' });
      if (r.status === 404) S.cache.feed = { ...(f || {}), at: Date.now(), missing: true, items: f && f.items ? f.items : null };
      else if (!r.ok) throw new Error('HTTP ' + r.status);
      else {
        const d = await r.json();
        S.cache.feed = {
          at: Date.now(), missing: false, updated: str(d.updated, 30), every: +d.every || 6,
          items: (Array.isArray(d.items) ? d.items : []).map(clean).filter(Boolean).slice(0, 250), seen: f && f.seen ? f.seen : [],
        };
        // forget Gemini's answers about headlines that left the list
        const ids = new Set(S.cache.feed.items.map(x => x.id)), v = verdicts();
        for (const k of Object.keys(v)) if (!ids.has(k)) delete v[k];
      }
      saveCache();
    } catch (e) {
      D.err = navigator.onLine === false ? 'No internet right now.' : 'Couldn’t get the latest deals. Try again in a bit.';
    }
    D.busy = false; pending = null;
    return feed();
  })();
  return pending;
}

/* ask Gemini about headlines it hasn't seen yet, 40 at a time, at most 3 requests per go.
 * After a failure it waits 10 minutes before trying again by itself (Refresh tries at once). */
export function judge(force) {
  if (judging) return judging;
  const f = feed();
  if (!f || !f.items || !canJudge()) return Promise.resolve(false);
  if (!force && D.judgeErr && Date.now() - D.judgeErrAt < 10 * 60e3) return Promise.resolve(false);
  const v = verdicts();
  const todo = f.items.filter(x => !(x.id in v));
  if (!todo.length) return Promise.resolve(false);
  D.judging = true; D.judgeErr = '';
  judging = (async () => {
    for (let b = 0; b < Math.min(todo.length, 120); b += 40) {
      const batch = todo.slice(b, b + 40);
      try {
        const picks = await judgeDeals(batch);
        const kept = new Map(picks.map(p => [p.i, p]));
        batch.forEach((x, i) => {
          const p = kept.get(i);
          v[x.id] = p ? { k: 1, b: p.brands, c: p.country, t: p.title, d: p.discount, e: p.ends } : { k: 0 };
        });
        saveCache();
      } catch (e) {
        D.judgeErr = e.fails ? e.fails.join(' · ') : e.message;
        D.judgeErrAt = Date.now();
        break;
      }
    }
    D.judging = false; judging = null;
    return true;
  })();
  return judging;
}
