/* Kashkha · deal news. A free helper on GitHub reads sale news once a day and saves deals.json
 * on the "deals" branch of this app's repo. Your free Gemini (Flash-Lite first) then keeps only the
 * headlines that are real, current sales: about 1 to 3 requests when there's news.
 * Check now starts the helper at once through GitHub's API, with a GitHub key kept on this phone. */
import { S, saveCache, saveSettings, COUNTRIES } from './store.js';
import { chain, judgeDeals } from './ai.js';
import { sleep } from './util.js';

const repo = (() => {
  const m = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  return m ? `${m[1]}/${location.pathname.split('/').filter(Boolean)[0] || 'kashkha'}` : 'myspending/kashkha';
})();
export const FEED = `https://raw.githubusercontent.com/${repo}/deals/deals.json`;
const API = `https://api.github.com/repos/${repo}`;
export const OWNER = repo.split('/')[0];
/* GitHub's page for a new key, filled in: a name, this account, only "Actions" (start a check), no end date */
export const KEY_URL = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Kashkha deals', description: 'Lets Kashkha start the deals check', target_name: repo.split('/')[0], expires_in: 'none', actions: 'write',
});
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

/* your countries first, in the order you picked them, then the rest */
export const countryRank = () => {
  const mineC = S.settings.deals.countries;
  return [...mineC, ...COUNTRIES.filter(c => !mineC.includes(c))];
};
/* the news that fits your brands: sales at your brands and sale events (malls, festivals), your countries first.
 * Not checked by Gemini (no Gemini key, or it couldn't answer): only clear cases, one of your brands in a known country. */
export function mine(f = feed()) {
  const out = { list: [], waiting: 0, checked: 0 };
  if (!f || !Array.isArray(f.items)) return out;
  const { brands } = S.settings.deals;
  const strict = !canJudge() || !!D.judgeErr;
  const rank = countryRank();
  for (const x0 of f.items) {
    const x = view(x0);
    if (!x) continue;
    if (!x.checked && !strict) { out.waiting++; continue; }
    if (!x.country || !rank.includes(x.country)) continue;
    if (x.brands.length ? !x.brands.some(b => brands.includes(b)) : !x.checked) continue;
    if (x.checked) out.checked++;
    out.list.push({ ...x, mine: S.settings.deals.countries.includes(x.country) });
  }
  const r = c => rank.indexOf(c);
  out.list.sort((a, b) => r(a.country) - r(b.country) || (a.brands.length ? 0 : 1) - (b.brands.length ? 0 : 1) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return out;
}
/* the number on Today's Deals button: new deals in your own countries */
export function newCount() {
  const f = feed();
  if (!f || !f.items) return 0;
  const seen = new Set(f.seen || []);
  return mine(f).list.filter(x => x.mine && !seen.has(x.id)).length;
}
export const hasNew = () => newCount() > 0;
export function markSeen() {
  const f = feed();
  if (!f || !f.items || !hasNew()) return;
  f.seen = [...new Set([...(f.seen || []), ...mine(f).list.map(x => x.id)])].slice(-800);
  saveCache();
}

/* get the newest file; asks at most every 20 minutes unless you tap Refresh */
export const hasKey = () => !!(S.settings.ghKey || '').trim();
const gh = (path, init = {}, base = API) => fetch(base + path, {
  ...init, cache: 'no-store',
  headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + S.settings.ghKey.trim(), ...(init.headers || {}) },
});
/* is the saved key accepted by GitHub, and does it reach the kashkha repo? (starts nothing) */
export async function testKey() {
  try {
    const u = await gh('/user', {}, 'https://api.github.com');
    if (u.status === 401) return { ok: false, msg: 'GitHub didn’t accept this key. Make a new one and paste it again.' };
    const r = await gh('/actions/workflows/deals.yml');
    if (r.ok) return { ok: true, msg: 'Key works' };
    return { ok: false, msg: 'GitHub answered ' + r.status + '. Check the key has the kashkha repo and Actions: Read and write.' };
  } catch (e) { return { ok: false, msg: navigator.onLine === false ? 'No internet right now.' : 'Can’t reach GitHub from the app right now.' }; }
}
export function loadFeed(force) {
  const f = feed();
  if (pending) return pending;
  if (!force && f && Date.now() - f.at < 20 * 60e3) return Promise.resolve(f);
  D.busy = true; D.err = '';
  pending = (async () => {
    try {
      // with your GitHub key, read it through GitHub's API: always the newest copy
      let r = hasKey() ? await gh('/contents/deals.json?ref=deals', { headers: { Accept: 'application/vnd.github.raw+json' } }).catch(() => null) : null;
      // no key, or GitHub turned the key down: read the public copy instead
      if (!r || r.status === 401 || r.status === 403) r = await fetch(`${FEED}?t=${Math.floor(Date.now() / 120e3)}`, { cache: 'no-store' });
      if (r.status === 404) S.cache.feed = { ...(f || {}), at: Date.now(), missing: true, items: f && f.items ? f.items : null };
      else if (!r.ok) throw new Error('HTTP ' + r.status);
      else {
        const d = await r.json();
        S.cache.feed = {
          at: Date.now(), missing: false, updated: str(d.updated, 30), every: +d.every || 24,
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

/* ---------- Check now: start the helper on GitHub and wait for it (about 2 minutes) ---------- */
const C = { running: false, msg: '', err: '' };
export const checkState = () => C;
export function saveKey(k) { S.settings.ghKey = String(k || '').trim(); saveSettings(true); }
export async function checkNow(step = () => {}) {
  if (C.running || !hasKey()) return false;
  C.running = true; C.err = ''; C.msg = 'Starting the check on GitHub…'; step();
  const t0 = Date.now();
  let ok = false;
  try {
    let r;
    try { r = await gh('/actions/workflows/deals.yml/dispatches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }) }); }
    catch (e) { throw new Error(navigator.onLine === false ? 'No internet right now.' : 'Can’t reach GitHub from the app. Try again in a minute.'); }
    if (r.status === 401) throw new Error('GitHub didn’t accept the key. Make a new one in Profile › Deals.');
    if (r.status === 403 || r.status === 404) throw new Error('This key can’t start the check. It needs Actions: “Read and write” and the kashkha repo.');
    if (r.status !== 204) throw new Error('GitHub answered ' + r.status + '. Try again in a minute.');
    C.msg = 'Reading the news… about 2 minutes'; step();
    let run = null;
    for (let i = 0; i < 45 && !(run && run.status === 'completed'); i++) {
      await sleep(window.__kPollMs || (i < 2 ? 4000 : 6000));
      try {
        const q = await gh('/actions/workflows/deals.yml/runs?event=workflow_dispatch&per_page=5');
        if (q.ok) run = ((await q.json()).workflow_runs || []).find(x => Date.parse(x.created_at) >= t0 - 20000) || run;
      } catch (e) { /* try again */ }
    }
    if (!run || run.status !== 'completed') throw new Error('The check is taking longer than usual. New deals will show here when it finishes.');
    if (run.conclusion !== 'success') throw new Error('The check stopped on GitHub. The last list is still here.');
    C.msg = 'Getting the new list…'; step();
    await loadFeed(true);
    if (D.err) throw new Error(D.err);
    C.msg = 'Gemini is checking new headlines…'; step();
    await judge(true);
    ok = true;
  } catch (e) { C.err = e.message; }
  C.running = false; C.msg = ''; step();
  return ok;
}
