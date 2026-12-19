/* Kashkha · everything is kept on this phone, in IndexedDB ("kashkha") */
import { uid, dayKey, emit } from './util.js';

const DB_NAME = 'kashkha', DB_VER = 1;
const STORES = ['items', 'blobs', 'looks', 'history', 'chat', 'kv'];
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('items')) d.createObjectStore('items', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('looks')) d.createObjectStore('looks', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('history')) d.createObjectStore('history', { keyPath: 'day' });
      if (!d.objectStoreNames.contains('chat')) d.createObjectStore('chat', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
    };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); dbp = null; }; res(d); };
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked'));
  });
  return dbp;
}
function tx(store, mode, fn) {
  return db().then(d => new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    let out;
    try { out = fn(Array.isArray(store) ? store.map(s => t.objectStore(s)) : t.objectStore(store)); } catch (e) { rej(e); return; }
    t.oncomplete = () => res(out && 'result' in Object(out) && out instanceof IDBRequest ? out.result : out);
    t.onerror = t.onabort = () => rej(t.error || new Error('transaction failed'));
  }));
}
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const getAll = name => db().then(d => reqP(d.transaction(name).objectStore(name).getAll()));
const get = (name, key) => db().then(d => reqP(d.transaction(name).objectStore(name).get(key)));
const put = (name, val, key) => tx(name, 'readwrite', st => { key === undefined ? st.put(val) : st.put(val, key); });
const del = (name, key) => tx(name, 'readwrite', st => { st.delete(key); });
const clear = name => tx(name, 'readwrite', st => { st.clear(); });

/* ---------- state kept in memory ---------- */
export const BRANDS = ['Zara', 'H&M', 'Bershka', 'Pull&Bear', 'Massimo Dutti', 'Stradivarius', 'Mango', 'LC Waikiki', 'DeFacto', 'Max', 'Splash', 'Centrepoint', 'Nike', 'Adidas', 'Uniqlo'];
export const COUNTRIES = ['Egypt', 'Iraq', 'Bahrain', 'UAE', 'Saudi Arabia', 'Kuwait', 'Qatar', 'Jordan'];
export const S = { items: [], looks: [], history: [], chat: [], settings: null, usage: {}, cache: {} };

export const DEFAULT_SETTINGS = () => ({
  name: '', theme: 'auto', look: 'lilac', onboarded: false, ghKey: '', ghKeyOk: 0,
  style: { likes: [], avoid: [], vibes: ['Smart casual'], notes: '' },
  ai: {
    order: ['gemini', 'claude'], auto: true,
    gemini: { key: '', model: 'gemini-helium', limit: 20, backup: 'gemini-flash-lite-latest', backupLimit: 500 },
    claude: { key: '', model: 'claude-haiku-5-5', limit: 0 },
  },
  weather: { name: 'Cairo', lat: 30.0444, lon: 31.2357, auto: false },
  deals: { brands: ['Zara', 'H&M', 'Bershka', 'LC Waikiki'], countries: ['Egypt'], lastCheck: '' },
  tryon: { photo: '' },
});
function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return base;
  for (const k of Object.keys(saved)) {
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k])) base[k] = merge(base[k], saved[k]);
    else if (saved[k] !== undefined) base[k] = saved[k];
  }
  return base;
}

export async function load() {
  const [items, looks, history, chat, settings, usage, cache] = await Promise.all([
    getAll('items'), getAll('looks'), getAll('history'), getAll('chat'), get('kv', 'settings'), get('kv', 'usage'), get('kv', 'cache'),
  ]);
  S.items = items.sort((a, b) => (b.created || 0) - (a.created || 0));
  S.looks = looks.sort((a, b) => (b.created || 0) - (a.created || 0));
  S.history = history.sort((a, b) => a.day < b.day ? 1 : -1);
  S.chat = chat.sort((a, b) => a.ts - b.ts);
  S.settings = merge(DEFAULT_SETTINGS(), settings);
  // 1.0.0 used "Flash latest" by default; Gemini Helium is Google's newer free model
  if (S.settings.ai.gemini.model === 'gemini-flash-latest' && !S.settings.ai.gemini.picked) S.settings.ai.gemini.model = 'gemini-helium';
  // Google stopped the 2.x models for new keys (Dec 2026)
  if (/^gemini-2\./.test(S.settings.ai.gemini.model)) S.settings.ai.gemini.model = 'gemini-helium';
  if (/^gemini-2\./.test(S.settings.ai.gemini.backup || '')) S.settings.ai.gemini.backup = 'gemini-flash-lite-latest';
  // 1.0.9: the new Lilac look becomes everyone's look once (the others stay in Profile › Appearance)
  if ((S.settings.lookV || 0) < 2) { S.settings.look = 'lilac'; S.settings.lookV = 2; saveSettings(); }
  // GitHub Models closed on 30 July 2026
  delete S.settings.ai.github;
  S.settings.ai.order = S.settings.ai.order.filter(p => p === 'gemini' || p === 'claude');
  for (const p of ['gemini', 'claude']) if (!S.settings.ai.order.includes(p)) S.settings.ai.order.push(p);
  S.usage = usage || {};
  S.cache = cache || {};
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* ignore */ }
}

/* ---------- settings / kv ---------- */
let sTimer = 0;
export function saveSettings(now) {
  clearTimeout(sTimer);
  const go = () => put('kv', JSON.parse(JSON.stringify(S.settings)), 'settings').catch(console.error);
  if (now) return go();
  sTimer = setTimeout(go, 250);
}
export const saveUsage = () => put('kv', S.usage, 'usage').catch(console.error);
export const saveCache = () => put('kv', S.cache, 'cache').catch(console.error);
export const kvGet = k => get('kv', k);
export const kvSet = (k, v) => put('kv', v, k);

/* ---------- images ---------- */
const URLS = new Map();
export async function putBlob(blob, id = uid()) {
  const buf = await blob.arrayBuffer();         // stored as bytes: the most reliable form on iPhone
  await put('blobs', { id, type: blob.type || 'image/png', buf });
  return id;
}
export async function getBlob(id) {
  const r = await get('blobs', id);
  return r ? new Blob([r.buf], { type: r.type }) : null;
}
export async function blobURL(id) {
  if (!id) return '';
  if (URLS.has(id)) return URLS.get(id);
  const b = await getBlob(id);
  if (!b) return '';
  const u = URL.createObjectURL(b);
  URLS.set(id, u);
  return u;
}
export const cachedURL = id => URLS.get(id) || '';
export async function delBlob(id) {
  if (!id) return;
  if (URLS.has(id)) { URL.revokeObjectURL(URLS.get(id)); URLS.delete(id); }
  await del('blobs', id).catch(() => {});
}
/* picture of an item: samples ship with the app; your pieces live in IndexedDB */
export const imgOf = it => it ? (it.sample ? `assets/samples/${it.sample}.webp` : cachedURL(it.img)) : '';
export async function warmImages(list = S.items) { await Promise.all(list.filter(i => i.img && !i.sample).map(i => blobURL(i.img))); }

/* ---------- items ---------- */
export const itemById = id => S.items.find(i => i.id === id);
export async function saveItem(it) {
  it.updated = Date.now();
  if (!it.created) it.created = Date.now();
  await put('items', it);
  const i = S.items.findIndex(x => x.id === it.id);
  if (i >= 0) S.items[i] = it; else S.items.unshift(it);
  emit('closet');
  return it;
}
export async function deleteItem(id) {
  const it = itemById(id);
  if (!it) return;
  await del('items', id);
  if (it.img) await delBlob(it.img);
  if (it.back) await delBlob(it.back);
  S.items = S.items.filter(i => i.id !== id);
  // looks that used it are no longer whole
  for (const l of S.looks.filter(l => l.items.includes(id))) await deleteLook(l.id, true);
  emit('closet');
}

/* ---------- looks ---------- */
export const lookKey = ids => [...ids].sort().join('+');
export const savedLook = ids => S.looks.find(l => lookKey(l.items) === lookKey(ids));
export async function saveLook(l) {
  if (!l.id) l.id = uid();
  if (!l.created) l.created = Date.now();
  await put('looks', l);
  const i = S.looks.findIndex(x => x.id === l.id);
  if (i >= 0) S.looks[i] = l; else S.looks.unshift(l);
  emit('looks');
  return l;
}
export async function deleteLook(id, quiet) {
  const l = S.looks.find(x => x.id === id);
  if (l && l.tryon) await delBlob(l.tryon);
  await del('looks', id);
  S.looks = S.looks.filter(x => x.id !== id);
  if (!quiet) emit('looks');
}

/* ---------- what you wore ---------- */
export const wornOn = day => S.history.find(h => h.day === day);
export async function logWear(items, extra = {}, day = dayKey()) {
  const prev = wornOn(day);
  const entry = { day, items: [...items], ts: Date.now(), ...extra };
  await put('history', entry);
  S.history = [entry, ...S.history.filter(h => h.day !== day)].sort((a, b) => a.day < b.day ? 1 : -1);
  await recountWear(new Set([...(prev ? prev.items : []), ...items]));
  emit('worn');
  return prev || null;
}
export async function unlogWear(day, restore) {
  await del('history', day);
  const prev = wornOn(day);
  S.history = S.history.filter(h => h.day !== day);
  if (restore) { await put('history', restore); S.history.push(restore); S.history.sort((a, b) => a.day < b.day ? 1 : -1); }
  await recountWear(new Set([...(prev ? prev.items : []), ...(restore ? restore.items : [])]));
  emit('worn');
}
async function recountWear(ids) {
  for (const id of ids) {
    const it = itemById(id);
    if (!it) continue;
    const days = S.history.filter(h => h.items.includes(id)).map(h => h.day).sort();
    it.wearCount = days.length;
    it.lastWorn = days[days.length - 1] || '';
    await put('items', it);
  }
}

/* ---------- chat ---------- */
export async function addMsg(m) {
  m.id = m.id || uid(); m.ts = m.ts || Date.now();
  await put('chat', m);
  S.chat.push(m);
  return m;
}
export const saveMsg = m => put('chat', m);
export async function clearChat() {
  for (const m of S.chat) if (m.img) await delBlob(m.img);
  await clear('chat');
  S.chat = [];
}

/* ---------- backup ---------- */
const b64 = buf => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => { const bin = atob(s); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a.buffer; };
export async function exportAll() {
  const blobs = await getAll('blobs');
  const settings = JSON.parse(JSON.stringify(S.settings));
  // AI keys, the GitHub key and the PIN never leave this phone, not even in a backup
  for (const p of ['gemini', 'claude']) settings.ai[p].key = '';
  delete settings.pin;
  settings.ghKey = ''; settings.ghKeyOk = 0;
  return JSON.stringify({
    app: 'kashkha', v: 1, at: new Date().toISOString(),
    items: S.items, looks: S.looks, history: S.history, chat: S.chat, settings,
    blobs: blobs.map(b => ({ id: b.id, type: b.type, data: b64(b.buf) })),
  });
}
export async function importAll(text) {
  const d = JSON.parse(text);
  if (!d || d.app !== 'kashkha' || !Array.isArray(d.items)) throw new Error('This is not a Kashkha backup.');
  const keys = {}, pin = S.settings.pin, ghKey = S.settings.ghKey;
  for (const p of ['gemini', 'claude']) keys[p] = S.settings.ai[p].key;
  for (const s of ['items', 'blobs', 'looks', 'history', 'chat']) await clear(s);
  for (const u of URLS.values()) URL.revokeObjectURL(u);
  URLS.clear();
  await tx(['items', 'blobs', 'looks', 'history', 'chat'], 'readwrite', ([it, bl, lo, hi, ch]) => {
    (d.items || []).forEach(x => it.put(x));
    (d.blobs || []).forEach(x => bl.put({ id: x.id, type: x.type, buf: unb64(x.data) }));
    (d.looks || []).forEach(x => lo.put(x));
    (d.history || []).forEach(x => hi.put(x));
    (d.chat || []).forEach(x => ch.put(x));
  });
  const settings = merge(DEFAULT_SETTINGS(), d.settings || {});
  for (const p of ['gemini', 'claude']) settings.ai[p].key = keys[p] || '';
  if (pin) settings.pin = pin; else delete settings.pin;
  settings.ghKey = ghKey || ''; settings.ghKeyOk = S.settings.ghKeyOk || 0;
  await put('kv', settings, 'settings');
  await load();
  return S.items.length;
}
export async function eraseAll() {
  for (const s of STORES) await clear(s);
  for (const u of URLS.values()) URL.revokeObjectURL(u);
  URLS.clear();
  await load();
}
export const storeNames = STORES;
