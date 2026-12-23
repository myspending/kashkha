/* Kashkha · AI: Gemini (free) and Claude (paid). Keys stay on this phone.
 * When one is full for the day (or can't be reached), the next one in your order is used. */
import { S, saveUsage, saveSettings, BRANDS, COUNTRIES } from './store.js';
import { emit } from './util.js';
import { COLORS } from './palette.js';
import { TYPES, PATTERNS } from './engine.js';

export const PROVIDERS = {
  gemini: {
    name: 'Gemini', by: 'Google', color: 'linear-gradient(135deg,#4285F4,#9B72CB 55%,#D96570)', letter: 'G',
    free: true, vision: true, audio: true, search: false, keyHint: 'AQ.… (or AIza…)', keyUrl: 'https://aistudio.google.com/api-keys',
    models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-flash-latest'],
    limitNote: 'Google doesn’t publish the free number. AI Studio shows it under Rate limits (about 20 a day)', resets: 'pacific',
  },
  // the same Gemini key, a lighter model with its own, bigger free allowance: used when the main one is full
  'gemini-lite': {
    name: 'Gemini Flash-Lite', by: 'Google', twin: 'gemini', color: 'linear-gradient(135deg,#4285F4,#9B72CB 55%,#D96570)', letter: 'G',
    free: true, vision: true, audio: true, search: false, models: ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    limitNote: 'About 500 free a day', resets: 'pacific',
  },
  claude: {
    name: 'Claude', by: 'Anthropic', color: 'linear-gradient(135deg,#D97757,#B4552F)', letter: 'C',
    free: false, vision: true, search: true, keyHint: 'sk-ant-…', keyUrl: 'https://console.anthropic.com/settings/keys',
    models: ['claude-haiku-5-5', 'claude-sonnet-5-5'],
    limitNote: 'Paid per use from your Anthropic credit', resets: 'none',
  },
};

/* ---------- usage meter ---------- */
const ptDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const localDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
function ptOffsetHours(t = Date.now()) {
  try {
    const s = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', timeZoneName: 'shortOffset' }).formatToParts(new Date(t)).find(p => p.type === 'timeZoneName').value;
    const m = /GMT([+-]\d+)/.exec(s);
    return m ? +m[1] : -8;
  } catch (e) { return -8; }
}
export function nextPacificMidnight(t = Date.now()) {
  const [y, m, d] = ptDay(t).split('-').map(Number);
  const off = ptOffsetHours(t);
  return Date.UTC(y, m - 1, d + 1, 0, 0) - off * 3600e3;
}
function u(p) {
  const x = S.usage[p] || (S.usage[p] = { day: '', n: 0, log: [], fullUntil: 0, err: '', total: 0 });
  if (!x.log) x.log = [];
  const now = Date.now();
  if (PROVIDERS[p].resets === 'pacific') { const d = ptDay(now); if (x.day !== d) { x.day = d; x.n = 0; } }
  else if (PROVIDERS[p].resets === 'rolling') { x.log = x.log.filter(t => now - t < 864e5); x.n = x.log.length; }
  else { const d = localDay(now); if (x.day !== d) { x.day = d; x.n = 0; } }
  if (x.fullUntil && x.fullUntil < now) { x.fullUntil = 0; if (x.err === 'full') x.err = ''; }
  return x;
}
/* key, model and daily limit of each AI (Flash-Lite shares the Gemini key) */
export function conf(p) {
  const a = S.settings.ai;
  if (p === 'gemini-lite') return { key: a.gemini.key, model: a.gemini.backup, limit: +a.gemini.backupLimit || 500 };
  return a[p];
}
export function usage(p) {
  const x = u(p), cfg = conf(p), P = PROVIDERS[p];
  const limit = P.free ? Math.max(1, +cfg.limit || (p === 'gemini' ? 20 : p === 'gemini-lite' ? 500 : 150)) : 0;
  const left = P.free ? Math.max(0, limit - x.n) : null;
  let resetAt = 0;
  if (P.resets === 'pacific') resetAt = nextPacificMidnight();
  else if (P.resets === 'rolling' && x.log.length) resetAt = Math.min(...x.log) + 864e5;
  return { used: x.n, limit, left, full: !!x.fullUntil || (P.free && left === 0), fullUntil: x.fullUntil, resetAt, err: x.err, errKind: x.errKind || '', total: x.total || 0, ready: !!(cfg.key && cfg.model !== '') };
}
export const timeOf = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
function count(p) {
  const x = u(p);
  x.n++; x.total = (x.total || 0) + 1;
  if (PROVIDERS[p].resets === 'rolling') x.log.push(Date.now());
  x.err = ''; x.errKind = ''; x.lastOk = Date.now();
  saveUsage(); emit('usage');
}
function markFull(p, until) {
  const x = u(p);
  x.fullUntil = until || (PROVIDERS[p].resets === 'pacific' ? nextPacificMidnight() : Date.now() + 3600e3);
  x.err = 'full';
  saveUsage(); emit('usage');
}
function markErr(p, msg, kind = '') { const x = u(p); x.err = msg; x.errKind = kind; saveUsage(); emit('usage'); }

/* which AIs can do this job, in your order */
export function chain(need = {}) {
  const a = S.settings.ai;
  const ok = p => PROVIDERS[p] && conf(p).key && conf(p).model !== '' && (!need.search || PROVIDERS[p].search) && (!need.vision || PROVIDERS[p].vision) && (!need.audio || PROVIDERS[p].audio);
  const list = [];
  for (const p of a.order) {
    if (ok(p)) list.push(p);
    // Gemini's lighter model comes right after the main one (same key, separate free allowance)
    if (p === 'gemini' && !need.search && ok('gemini-lite')) list.push('gemini-lite');
  }
  if (a.auto) return list;
  return list.slice(0, list[1] === 'gemini-lite' ? 2 : 1);
}
export const anyAI = need => chain(need).length > 0;
export function activeAI(need) {
  for (const p of chain(need)) { const s = usage(p); if (!s.full) return p; }
  return null;
}

/* ---------- calling the AIs ---------- */
class AIError extends Error { constructor(kind, msg, retryAt, daily) { super(msg); this.kind = kind; this.retryAt = retryAt; this.daily = !!daily; } }
const withTimeout = (ms, fn) => { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); return fn(c.signal).finally(() => clearTimeout(t)); };
async function http(url, init, ms = 60000) {
  let r;
  try { r = await withTimeout(ms, signal => fetch(url, { ...init, signal })); }
  catch (e) { throw new AIError(e.name === 'AbortError' ? 'timeout' : 'network', e.name === 'AbortError' ? 'Took too long to answer.' : 'Can’t reach it from the app.'); }
  let body = null, text = '';
  try { text = await r.text(); body = JSON.parse(text); } catch (e) { body = null; }
  if (!r.ok) {
    const msg = (body && (body.error && (body.error.message || body.error.code) || body.message)) || text.slice(0, 200) || ('HTTP ' + r.status);
    const ra = +(r.headers.get('retry-after') || 0);
    if (r.status === 429) {
      // Google says which limit it is: "limit: 0" means not in the free plan at all; per minute means wait a minute; per day means done until the reset
      if (/limit:\s*0\b|"quotaValue":\s*"0"/.test(text)) throw new AIError('notfree', 'Not included in Google’s free plan for your key.');
      const wait = +((text.match(/"retryDelay":\s*"(\d+)/) || [])[1] || 0) || ra;
      if (/PerMinute|per minute/i.test(text)) throw new AIError('limit', 'Too many in one minute. Try again in a minute.', Date.now() + Math.max(wait, 20) * 1000);
      if (/PerDay|per day/i.test(text)) throw new AIError('limit', 'Free limit for today reached.', 0, true);
      throw new AIError('limit', 'Free limit reached.', ra ? Date.now() + ra * 1000 : 0);
    }
    if (r.status === 404 && /no longer available to new users/i.test(text)) throw new AIError('model', 'Google stopped this model for new keys. Pick another in AI settings.');
    if (r.status === 401 || r.status === 403 || /api key|API_KEY|unauthori|invalid.*key|permission/i.test(msg)) throw new AIError('auth', 'Key not accepted. Check it in AI settings.');
    if (/credit balance|billing|quota/i.test(msg) && r.status === 400) throw new AIError('limit', 'No credit or quota left.');
    if (r.status === 404) throw new AIError('model', 'This model is not available. Pick another in AI settings.');
    if (r.status >= 500) throw new AIError('busy', 'Busy right now. Trying the next one.');
    throw new AIError('bad', String(msg).slice(0, 220));
  }
  return body;
}

const newGen = m => /helium|hydrogen|neon|carbon|gemini-(3|4)|flash-latest|flash-lite-latest/.test(m);
async function gemini(req, model, noThink) {
  const key = S.settings.ai.gemini.key.trim();
  const contents = req.messages.map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [...(m.images || []).map(i => ({ inline_data: { mime_type: i.mime || 'image/jpeg', data: i.b64 } })), ...(m.audio ? [{ inline_data: { mime_type: m.audio.mime, data: m.audio.b64 } }] : []), { text: m.text || ' ' }],
  }));
  const body = { contents, generationConfig: {} };
  // newer models: keep Google's default temperature, and think a little only, for quick answers
  if (newGen(model)) { if (!noThink) body.generationConfig.thinkingConfig = { thinkingLevel: req.quick ? 'minimal' : 'low' }; }
  else body.generationConfig.temperature = req.temperature ?? .7;
  if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
  if (req.search) body.tools = [{ google_search: {} }];
  else if (req.json) body.generationConfig.responseMimeType = 'application/json';
  let j;
  try {
    j = await http(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
    }, req.timeout || 90000);
  } catch (e) {
    if (e.kind === 'bad' && !noThink && /think/i.test(e.message)) return gemini(req, model, true);
    throw e;
  }
  const cand = j && j.candidates && j.candidates[0];
  if (!cand) throw new AIError('bad', (j && j.promptFeedback && j.promptFeedback.blockReason) ? 'Gemini would not answer this.' : 'Empty answer.');
  const text = ((cand.content && cand.content.parts) || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
  const sources = ((cand.groundingMetadata && cand.groundingMetadata.groundingChunks) || []).map(c => c.web).filter(Boolean).map(w => ({ url: w.uri, title: w.title }));
  if (!text) throw new AIError('bad', cand.finishReason === 'SAFETY' ? 'Gemini would not answer this.' : 'Empty answer.');
  return { text, sources };
}
async function claude(req) {
  const cfg = S.settings.ai.claude;
  const messages = req.messages.map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: [...(m.images || []).map(i => ({ type: 'image', source: { type: 'base64', media_type: i.mime || 'image/jpeg', data: i.b64 } })), { type: 'text', text: m.text || ' ' }],
  }));
  const body = { model: cfg.model || 'claude-haiku-5-5', max_tokens: req.maxTokens || 2000, messages, temperature: req.temperature ?? .7 };
  if (req.system) body.system = req.system + (req.json ? '\nAnswer with JSON only, no other text.' : '');
  if (req.search) { body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }]; delete body.temperature; }
  const j = await http('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.key.trim(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify(body),
  }, req.search ? 120000 : req.timeout);
  const blocks = (j && j.content) || [];
  const text = blocks.filter(b => b.type === 'text').map(b => b.text).join('');
  const sources = [];
  for (const b of blocks) for (const c of (b.citations || [])) if (c.url && !sources.some(s => s.url === c.url)) sources.push({ url: c.url, title: c.title || c.url });
  if (!text) throw new AIError('bad', 'Empty answer.');
  return { text, sources };
}
/* Web search: since 1 Dec 2026 Google's free plan has no web search for new keys (it answers "limit: 0"), so only Claude searches */
const CALL = {
  gemini: req => gemini(req, conf('gemini').model || 'gemini-helium'),
  'gemini-lite': req => gemini(req, conf('gemini-lite').model || 'gemini-flash-lite-latest'),
  claude,
};

/* ask the first AI that can answer; switch when one is full or unreachable */
export async function ask(req) {
  let list = chain({ vision: req.messages.some(m => m.images && m.images.length), audio: req.messages.some(m => m.audio), search: req.search });
  if (req.only) list = req.only.filter(p => list.includes(p));      // e.g. only the free Gemini models, lighter one first
  if (!list.length) throw new AIError('none', req.search ? 'Searching the web needs a Claude key (paid). Google’s free plan has no web search for new keys.' : 'Connect a free AI first (Profile › AI).');
  const fails = [];
  // AIs with requests left first; one that only reached the limit you set (not the real one) is still tried last
  const st = p => usage(p);
  const order = [...list.filter(p => !st(p).full), ...list.filter(p => st(p).full && !st(p).fullUntil)];
  for (const p of list) if (st(p).fullUntil) fails.push(`${PROVIDERS[p].name}: free limit used up until ${timeOf(st(p).fullUntil)}`);
  for (const p of order) {
    try {
      const res = await CALL[p](req);
      count(p);
      if (req.json) {
        const data = parseJSON(res.text);
        if (data === undefined) throw new AIError('bad', 'The answer was not in the right shape.');
        return { data, text: res.text, sources: res.sources, by: p };
      }
      return { text: res.text, sources: res.sources, by: p };
    } catch (e) {
      const err = e instanceof AIError ? e : new AIError('bad', e.message || String(e));
      if (err.kind === 'limit') markFull(p, limitUntil(p, err));
      else if (err.kind === 'notfree') markErr(p, err.message, 'model');
      else if (err.kind === 'auth' || err.kind === 'model' || err.kind === 'network') markErr(p, err.message, err.kind);
      fails.push(`${PROVIDERS[p].name}: ${err.message}`);
    }
  }
  const e = new AIError('all', fails.join('\n'));
  e.fails = fails;
  throw e;
}
export function parseJSON(t) {
  if (t == null) return undefined;
  let s = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(s); } catch (e) { /* look inside */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}'), c = s.indexOf('['), d = s.lastIndexOf(']');
  const tries = [];
  if (a >= 0 && b > a) tries.push(s.slice(a, b + 1));
  if (c >= 0 && d > c) tries.push(s.slice(c, d + 1));
  for (const x of tries) { try { return JSON.parse(x); } catch (e) { /* next */ } }
  return undefined;
}

/* until when an AI that said "limit" should rest. Google doesn't always say which limit:
 * if this phone has counted only a few requests today, it's the per-minute one, so try again in a minute */
function limitUntil(p, err) {
  if (err.retryAt) return err.retryAt;
  if (!err.daily && PROVIDERS[p].resets === 'pacific' && usage(p).left > 2) return Date.now() + 60e3;
  return 0;
}

/* test a key: a tiny request that also proves the app can reach it */
export async function test(p) {
  const ms = (typeof window !== 'undefined' && window.__kTestMs) || 60000;
  const req = { messages: [{ role: 'user', text: 'Reply with the word OK.' }], temperature: 0, maxTokens: 10, timeout: ms, quick: true };
  try {
    await CALL[p](req);
    count(p);
    return { ok: true, msg: 'Connected' };
  } catch (e) {
    if (e.kind === 'limit') {
      const until = limitUntil(p, e); markFull(p, until);
      return { ok: false, msg: until && until - Date.now() < 5 * 60e3 ? 'Works, but busy for a minute. Try again in a minute.' : 'Works, but the free limit is used up for now.' };
    }
    // Gemini: if the main model is slow or busy, check the key with the lighter one
    if (e.kind === 'notfree') e.kind = 'model';
    if (p === 'gemini' && (e.kind === 'timeout' || e.kind === 'busy' || e.kind === 'model') && conf('gemini-lite').model) {
      try {
        await CALL['gemini-lite'](req);
        count('gemini-lite');
        const x = u('gemini'); x.err = ''; x.errKind = ''; saveUsage(); emit('usage');
        return { ok: true, msg: e.kind === 'model' ? 'Connected. Helium isn’t available on this key, so Flash-Lite will answer.' : 'Connected. Helium is slow right now, so Flash-Lite answered. Kashkha uses whichever is quicker to reply.' };
      } catch (e2) { e = e2.kind === 'auth' ? e2 : e; }
    }
    if (e.kind === 'timeout' || e.kind === 'busy') { return { ok: false, msg: 'Google is slow right now. Your key is probably fine: try again in a minute.' }; }
    markErr(p, e.message, e.kind);
    return { ok: false, msg: e.kind === 'network' ? 'Can’t reach it from the app (no internet, or blocked by the service).' : e.message };
  }
}
/* Gemini: the best model this key can use, if the one set isn't there */
export function bestGemini(list, current) {
  if (!list.length) return current;
  // Gemini Helium (Dec 2026) is Google's newest free model; "Flash latest" was the old default here
  if (list.includes('gemini-helium') && (!current || current === 'gemini-flash-latest' || !list.includes(current))) return 'gemini-helium';
  if (list.includes(current)) return current;
  if (list.includes('gemini-flash-latest')) return 'gemini-flash-latest';
  const ver = n => { const m = /^gemini-(\d+(?:\.\d+)?)-flash$/.exec(n); return m ? parseFloat(m[1]) : -1; };
  const plain = list.filter(n => ver(n) >= 0).sort((a, b) => ver(b) - ver(a));
  if (plain.length) return plain[0];
  return list.find(n => !/lite/.test(n)) || list[0];
}
/* Gemini: find the newest free Flash model this key can use */
export async function geminiModels() {
  const key = S.settings.ai.gemini.key.trim();
  const j = await http('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } }, 20000);
  return ((j && j.models) || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => m.name.replace(/^models\//, '')).filter(n => /^gemini-/.test(n) && !/image|tts|audio|live|embedding|omni|transcribe|decision|neon|carbon|robotics|computer|preview-\d\d-\d\d|exp/.test(n) && !/^gemini-[12]\./.test(n));
}
/* the lighter backup this key can use */
export function bestLite(list, current) {
  if (!list.length) return current;
  if (current && list.includes(current)) return current;
  return ['gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].find(m => list.includes(m)) || current;
}

/* ---------- jobs ---------- */
const COLOR_KEYS = COLORS.map(c => c.key).join('|');
const SUBS = TYPES.map(t => `${t.key}: ${t.subs.join(', ')}`).join('; ');
const STYLE = () => {
  const s = S.settings.style;
  const bits = [];
  if (s.vibes && s.vibes.length) bits.push('Style: ' + s.vibes.join(', '));
  if (s.likes && s.likes.length) bits.push('Likes colours: ' + s.likes.join(', '));
  if (s.avoid && s.avoid.length) bits.push('Avoids colours: ' + s.avoid.join(', '));
  if (s.notes) bits.push('Notes: ' + s.notes.slice(0, 300));
  return bits.join('. ');
};
const CATALOGUE = 'You catalogue clothes from photos for a personal wardrobe app. Be precise about colours and garment types.';
const TAGS = `- name: short, like "Olive overshirt" or "White sneakers"
- type: one of top|outer|bottom|shoes|accessory (outer = worn over a top: jacket, overshirt, blazer, coat, cardigan)
- sub: one of (${SUBS})
- color: main colour, one of ${COLOR_KEYS}
- pattern: one of ${PATTERNS.join('|')}
- formality: 1 sporty, 2 casual, 3 smart casual, 4 smart, 5 formal
- warmth: 0 (none) to 5 (very warm)
- side: front or back, the side of the item that faces the camera (the front of a top has the lower neckline, buttons or zip; the front of trousers has the fly)`;
export async function tagPhoto(b64, many = true) {
  const r = await ask({
    system: CATALOGUE, json: true, temperature: .2,
    messages: [{
      role: 'user', images: [{ b64 }],
      text: `List ${many ? 'every separate clothing item, pair of shoes or accessory (at most 4)' : 'the main clothing item'} in this photo. If someone is wearing them, list what they wear.
For each item give:
- box_2d: [ymin, xmin, ymax, xmax] around the item, each 0-1000
${TAGS}
Answer as JSON: {"items":[{...}]}. If there are no clothes, answer {"items":[]}.`,
    }],
  });
  const items = Array.isArray(r.data) ? r.data : (r.data && r.data.items) || [];
  return { items: items.slice(0, 4), by: r.by };
}
/* two photos in one request. sides = true: photo 1 is the fronts and photo 2 the same pieces turned over;
 * otherwise they only look alike, and the AI says whether they are the front and back of one piece, and which is which */
export async function tagPair(b1, b2, sides) {
  const r = await ask({
    system: CATALOGUE, json: true, temperature: .2,
    messages: [{
      role: 'user', images: [{ b64: b1 }, { b64: b2 }],
      text: `${sides ? 'Photo 1 shows up to 4 clothing items from the front. Photo 2 shows the same items turned over to show their backs, usually in the same places.' : 'Here are photo 1 and photo 2. They may show the front and the back of the same clothing item, or two different items that look alike.'}
List every separate clothing item, pair of shoes or accessory (at most 4 per photo). If an item is in both photos, once from the front and once from the back, list it only ONCE.
For each item give:
- photo: 1 or 2, the photo that shows its FRONT (or the only photo it is in)
- box_2d: [ymin, xmin, ymax, xmax] around the item in that photo, each 0-1000
- back_box_2d: [ymin, xmin, ymax, xmax] around the very same item in the other photo, or null if it isn't there. It must be the same piece: same colour, fabric, cut and seams. Two pieces that only look alike are two items, each with back_box_2d null.
${TAGS}
Answer as JSON: {"items":[{...}]}. If there are no clothes, answer {"items":[]}.`,
    }],
  });
  const items = Array.isArray(r.data) ? r.data : (r.data && r.data.items) || [];
  return { items: items.slice(0, 8), by: r.by };
}
const short = it => `${it.name} (${it.type}${it.sub ? ', ' + it.sub : ''}, ${it.color}, formality ${it.formality})`;
export async function pickLooks(cands, ctx) {
  const wx = ctx.wx ? `${ctx.wx.city || ''}: now ${ctx.wx.now}°C, high ${ctx.wx.max}°, low ${ctx.wx.min}°` : 'unknown';
  const r = await ask({
    system: 'You are Kash, a sharp, friendly personal stylist. You pick outfits from the user\'s own clothes and explain in plain words.',
    json: true, temperature: .6,
    messages: [{
      role: 'user',
      text: `Occasion: ${ctx.occasion}. Weather: ${wx}. ${STYLE()}
Here are outfit options made from my closet:
${cands.map((l, i) => `${i + 1}. ${[l.outer, l.top, l.bottom, l.shoes, l.acc].filter(Boolean).map(short).join(' + ')}`).join('\n')}
Pick the 3 best for today, best first. For each give a 2-3 word name and a "why" of at most 22 words: why the colours and pieces work, and the weather or occasion if useful.
Answer as JSON: {"picks":[{"n":1,"name":"...","why":"..."}]}`,
    }],
  });
  const picks = (r.data && r.data.picks) || [];
  return { picks: picks.filter(p => Number.isInteger(+p.n) && cands[+p.n - 1]).map(p => ({ look: cands[+p.n - 1], name: String(p.name || '').slice(0, 40), why: String(p.why || '').slice(0, 220) })), by: r.by };
}
export async function stylistReply(history, closet, ctx, img, audio) {
  const list = closet.map((it, i) => `${i + 1}. ${short(it)}${it.laundry ? ' [in laundry]' : ''}${it.lastWorn ? ' [last worn ' + it.lastWorn + ']' : ''}`).join('\n');
  const wx = ctx.wx ? `Weather in ${ctx.wx.city || 'my city'}: now ${ctx.wx.now}°C, high ${ctx.wx.max}°, low ${ctx.wx.min}°.` : '';
  const sys = `You are Kash, the user's personal stylist inside the Kashkha app. Be warm, direct and brief (2-4 short sentences). Use plain English.
You know the user's closet (numbered list below). When you suggest an outfit, use only items from this list that are not in the laundry, and include a top, a bottom and shoes (outerwear and an accessory are optional).
${wx} Today is ${new Date().toDateString()}. Occasion picked on the Today screen: ${ctx.occasion || 'none'}.${ctx.today ? ' The look suggested on the Today screen: ' + ctx.today + '.' : ''} ${STYLE()}
Closet:
${list || '(empty)'}
Always answer as JSON: {${audio ? '"heard":"exactly what the user said in the recording, in their words and language", ' : ''}"reply":"...", "look": {"items":[numbers], "name":"2-3 words", "why":"max 20 words"} or null, "chips":["up to 3 short follow-up suggestions"]}.
If the user sends a photo of a piece they are thinking of buying, say honestly whether it adds something new to their closet and what it would go with.${audio ? '\nThe user\'s last message is a voice recording (Arabic or English). Listen to it and answer what they said.' : ''}`;
  const msgs = history.slice(-10).map(m => ({ role: m.role === 'me' ? 'user' : 'assistant', text: m.role === 'me' ? (m.text || (m.voice ? '(voice message)' : '')) : (m.text || '') }));
  if (img && msgs.length) msgs[msgs.length - 1].images = [{ b64: img }];
  if (audio && msgs.length) { msgs[msgs.length - 1].audio = audio; msgs[msgs.length - 1].text = msgs[msgs.length - 1].text || '(voice message)'; }
  // the conversation must start with the user
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  const r = await ask({ system: sys, json: true, messages: msgs, temperature: .7 });
  const d = r.data || {};
  let look = null;
  if (d.look && Array.isArray(d.look.items)) {
    const ids = d.look.items.map(n => closet[+n - 1]).filter(Boolean).map(it => it.id);
    if (ids.length >= 3) look = { ids, name: String(d.look.name || '').slice(0, 40), why: String(d.look.why || '').slice(0, 200) };
  }
  return { reply: String(d.reply || r.text || '').slice(0, 1200), look, chips: (d.chips || []).slice(0, 3).map(String), heard: String(d.heard || '').slice(0, 600), by: r.by };
}
export async function findDeals(brands, countries) {
  const r = await ask({
    search: true, temperature: .2, maxTokens: 2500,
    system: 'You find current, real clothing sales using web search. Never invent offers. Use only what you find in search results from this month.',
    messages: [{
      role: 'user',
      text: `Today is ${new Date().toDateString()}. Search for sales, discounts or promo events happening now (or announced for the next 2 weeks) at these brands: ${brands.join(', ')}, in these countries: ${countries.join(', ')}.
Answer only with JSON: {"deals":[{"brand":"","country":"","title":"short description","discount":"e.g. up to 50%","ends":"date or empty","url":"link to the source"}]}.
List at most 10. If you find nothing current for a brand, leave it out.`,
    }],
  });
  const d = parseJSON(r.text);
  const deals = ((d && d.deals) || []).filter(x => x && x.brand && x.title).slice(0, 12);
  return { deals, sources: r.sources || [], by: r.by };
}
/* deal news: which collected headlines are real, current sales in your countries (free Gemini only, Flash-Lite first) */
export async function judgeDeals(items) {
  const lines = items.map((x, i) => JSON.stringify({ i, t: x.orig || x.title, s: x.source, d: x.date, c: x.country || '' })).join('\n');
  const r = await ask({
    only: ['gemini-lite', 'gemini'], json: true, temperature: .1, maxTokens: 3000,
    system: 'You read news headlines about shops and pick only real, current sales or offers at clothing and shoe stores. Never invent anything: use only what a headline says.',
    messages: [{
      role: 'user',
      text: `Today is ${new Date().toDateString()}. Below are news headlines, one JSON object per line: i (number), t (headline), s (news site), d (date), c (country, if known).
Answer only with JSON: {"deals":[{"i":0,"brands":["Zara"],"country":"Egypt","title":"","discount":"","ends":""}]}
Rules:
- Keep a headline only if it announces or describes a sale, discount, offer or sale season at a clothing, shoe or sportswear store or brand, or at a mall or shopping festival. Skip company results, store openings or closings, court cases, new collections without a discount, and anything that isn't about shopping.
- Skip a sale the headline says has already ended before today.
- Skip a sale in another country (for example a US or UK store, website or mall). Keep it only if it is in, or clearly for shoppers in, one of: ${COUNTRIES.join(', ')}.
- brands: only names from this list that the headline mentions: ${BRANDS.join(', ')}. Otherwise [].
- country: where the sale is, one of the countries above. Use c when the headline doesn't name one; if both are missing, judge from the news site.
- title: a short English description of the offer, at most 70 characters, without the brand name at the start. Example: "Winter sale, up to 50% off in all stores".
- discount: like "up to 50%", "30%" or "buy 1 get 1"; "" if the headline gives none.
- ends: the end date if the headline gives one, like "31 Dec"; else "".
Headlines:
${lines}`,
    }],
  });
  const d = r.data || {};
  return (Array.isArray(d.deals) ? d.deals : []).filter(p => p && Number.isInteger(p.i) && p.i >= 0 && p.i < items.length).map(p => ({
    i: p.i, brands: (Array.isArray(p.brands) ? p.brands : []).filter(b => BRANDS.includes(b)),
    country: COUNTRIES.includes(p.country) ? p.country : (items[p.i].country || ''),
    title: String(p.title || '').slice(0, 90), discount: String(p.discount || '').slice(0, 24), ends: String(p.ends || '').slice(0, 24), by: r.by,
  }));
}
export function saveAI() { saveSettings(); emit('usage'); }
