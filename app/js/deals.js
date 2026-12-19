/* Kashkha · deal news. A free helper on GitHub reads sale news every few hours and saves deals.json
 * on the "deals" branch of this app's repo. Reading it uses none of your AI requests.
 * Until the helper is set up the file isn't there, and the Deals screen shows only links. */
import { S, saveCache } from './store.js';

const repo = (() => {
  const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  return m ? `${m[1]}/${location.pathname.split('/').filter(Boolean)[0] || 'kashkha'}` : 'myspending/kashkha';
})();
export const FEED = `https://raw.githubusercontent.com/${repo}/deals/deals.json`;
const D = { busy: false, err: '' };
let pending = null;
export const feedState = () => D;
export const feed = () => S.cache.feed || null;

const str = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
function clean(x) {
  if (!x || typeof x !== 'object' || !/^https:\/\//.test(x.url || '') || !str(x.title, 140)) return null;
  return {
    id: str(x.id, 24) || str(x.url, 200), brands: Array.isArray(x.brands) ? x.brands.filter(b => typeof b === 'string').slice(0, 4) : [],
    country: str(x.country, 30), title: str(x.title, 140), orig: str(x.orig, 220), discount: str(x.discount, 24), ends: str(x.ends, 24),
    url: str(x.url, 600), source: str(x.source, 60), date: /^\d{4}-\d\d-\d\d$/.test(x.date || '') ? x.date : '',
  };
}

/* the news that fits your brands and countries: brand sales first, then sale events (malls, festivals) */
export function mine(f = feed()) {
  if (!f || !Array.isArray(f.items)) return { brand: [], events: [] };
  const { brands, countries } = S.settings.deals;
  const here = x => !countries.length || countries.includes(x.country);
  return {
    brand: f.items.filter(x => here(x) && x.brands.some(b => brands.includes(b))),
    events: f.items.filter(x => here(x) && !x.brands.length),
  };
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
