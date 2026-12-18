/* Kashkha · outfit engine. Works offline, free: the AI only polishes its choices. */
import { S, lookKey, savedLook } from './store.js';
import { COLOR, colorOf, luminance } from './palette.js';
import { dayKey, daysBetween } from './util.js';

export const TYPES = [
  { key: 'top', name: 'Tops', one: 'Top', subs: ['tee', 'shirt', 'polo', 'knit', 'hoodie', 'sweatshirt', 'henley', 'turtleneck', 'tank', 'sport top'] },
  { key: 'outer', name: 'Outerwear', one: 'Outerwear', subs: ['overshirt', 'blazer', 'jacket', 'bomber', 'cardigan', 'coat', 'puffer', 'gilet', 'suit jacket'] },
  { key: 'bottom', name: 'Bottoms', one: 'Bottom', subs: ['jeans', 'chinos', 'trousers', 'shorts', 'joggers', 'cargo', 'suit trousers', 'sweatpants'] },
  { key: 'shoes', name: 'Shoes', one: 'Shoes', subs: ['sneakers', 'loafers', 'dress shoes', 'boots', 'sandals', 'slides', 'trainers'] },
  { key: 'accessory', name: 'Accessories', one: 'Accessory', subs: ['watch', 'belt', 'cap', 'sunglasses', 'bag', 'scarf', 'bracelet'] },
];
export const TYPE = Object.fromEntries(TYPES.map(t => [t.key, t]));
export const PATTERNS = ['solid', 'striped', 'checked', 'printed', 'textured'];
export const OCCASIONS = [
  { key: 'Day out', f: 2, why: 'easy and relaxed' },
  { key: 'Work', f: 3, why: 'smart, not stiff' },
  { key: 'Event', f: 4, why: 'sharp enough for an event' },
  { key: 'Visit', f: 2.5, why: 'neat but relaxed for a visit' },
  { key: 'Gym', f: 1, why: 'made to move in' },
];
export const OCC = Object.fromEntries(OCCASIONS.map(o => [o.key, o]));
const SPORT = new Set(['tee', 'tank', 'sport top', 'hoodie', 'sweatshirt', 'shorts', 'joggers', 'sweatpants', 'sneakers', 'trainers', 'cap', 'watch']);
export const FORMALITY = ['', 'Sporty', 'Casual', 'Smart casual', 'Smart', 'Formal'];
export const WARMTH = ['None', 'Very light', 'Light', 'Medium', 'Warm', 'Very warm'];

/* sensible defaults for a new piece */
export function guessFor(type, sub) {
  const f = { tee: 1, tank: 1, 'sport top': 1, hoodie: 1, sweatshirt: 2, henley: 2, polo: 2, shirt: 3, knit: 3, turtleneck: 3, overshirt: 2, jacket: 2, bomber: 2, cardigan: 3, gilet: 2, puffer: 2, blazer: 4, 'suit jacket': 5, coat: 4, jeans: 2, chinos: 3, trousers: 4, 'suit trousers': 5, shorts: 1, joggers: 1, sweatpants: 1, cargo: 2, sneakers: 2, trainers: 1, loafers: 3, 'dress shoes': 4, boots: 3, sandals: 1, slides: 1 }[sub];
  const w = { tee: 1, tank: 0, 'sport top': 1, polo: 1, shirt: 2, henley: 2, knit: 4, turtleneck: 4, hoodie: 3, sweatshirt: 3, overshirt: 3, jacket: 3, bomber: 4, cardigan: 3, gilet: 3, blazer: 3, 'suit jacket': 3, coat: 5, puffer: 5, jeans: 3, chinos: 2, trousers: 3, 'suit trousers': 3, shorts: 1, joggers: 2, sweatpants: 3, cargo: 3, sneakers: 2, trainers: 2, loafers: 2, 'dress shoes': 2, boots: 4, sandals: 0, slides: 0 }[sub];
  return { formality: f || (type === 'accessory' ? 3 : 2), warmth: w ?? (type === 'accessory' ? 0 : 2) };
}

/* ---------- weather → how warm the look should be ---------- */
export function feels(wx) {
  if (!wx || wx.max == null) return null;
  return Math.round((wx.max * 2 + (wx.min ?? wx.max)) / 3);
}
function warmthTarget(t) {
  // warmth of top + outer that feels right
  if (t == null) return null;
  if (t >= 30) return [0, 2];
  if (t >= 25) return [1, 2];
  if (t >= 21) return [2, 5];
  if (t >= 17) return [4, 6];
  if (t >= 12) return [5, 8];
  return [7, 10];
}

/* ---------- colour rules ---------- */
const GOOD = {
  navy: 'white cream beige khaki grey lightblue brown camel tan olive denim charcoal burgundy sage',
  olive: 'white cream beige khaki black navy denim indigo brown tan grey camel',
  black: 'white grey charcoal beige cream olive denim indigo camel khaki sage burgundy',
  white: '*', cream: '*', beige: 'navy white black brown olive lightblue denim indigo burgundy charcoal green tan',
  khaki: 'navy white black brown olive lightblue denim indigo burgundy', grey: 'white black navy lightblue burgundy pink charcoal indigo denim',
  charcoal: 'white black lightblue grey navy burgundy pink beige cream', indigo: '*', denim: 'white black navy grey beige olive cream khaki indigo charcoal',
  brown: 'navy beige white cream olive denim indigo lightblue khaki sage', lightblue: 'navy white beige khaki grey charcoal indigo brown tan camel',
  camel: 'navy black white cream grey indigo denim olive', tan: 'navy white cream olive indigo denim lightblue',
  burgundy: 'navy grey beige white charcoal denim indigo cream khaki', sage: 'white cream beige navy black indigo denim',
};
const goodPair = (a, b) => { const g = GOOD[a] || '', h = GOOD[b] || ''; return g === '*' || h === '*' || g.split(' ').includes(b) || h.split(' ').includes(a); };
const hueOf = hex => { const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
const neutral = key => (COLOR[key] || {}).neutral !== false && key !== 'multi';
const memo = fn => { const m = new Map(); return k => { let v = m.get(k); if (v === undefined) { v = fn(k); m.set(k, v); } return v; }; };
const isDenim = it => ['denim', 'indigo'].includes(it.color) || ['jeans'].includes(it.sub) || (it.sub === 'jacket' && it.color === 'denim');
/* a small, steady nudge per day so equally good looks take turns */
const jitter = (key, day) => { let h = 2166136261; const t = key + day; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000 * 2.4; };
const lum = memo(key => luminance(colorOf(key).hex));

/* ---------- scoring a look ---------- */
// look = { outer?, top, bottom, shoes, acc? } of items
export function score(look, ctx = {}) {
  const occ = OCC[ctx.occasion] || OCC.Work;
  const F = occ.f;
  let s = 94;
  const parts = [look.outer, look.top, look.bottom, look.shoes].filter(Boolean);
  const W = { outer: .8, top: 1, bottom: 1, shoes: 1.15 };
  // 1. formality for the occasion, and pieces at the same level
  for (const slot of ['outer', 'top', 'bottom', 'shoes']) {
    const it = look[slot];
    if (!it) continue;
    const d = Math.abs((it.formality || 2) - F);
    s -= W[slot] * (d <= .5 ? 0 : d * 6 + (d >= 2 ? 6 : 0));
  }
  const fs = parts.map(p => p.formality || 2), spread = Math.max(...fs) - Math.min(...fs);
  if (spread > 2) s -= (spread - 2) * 10;
  // gym: sports clothes only
  if (ctx.occasion === 'Gym') { for (const p of parts) if (!SPORT.has(p.sub)) s -= 24; if (look.outer && !['hoodie', 'jacket', 'gilet'].includes(look.outer.sub)) s -= 18; }
  else for (const p of parts) if (['joggers', 'sweatpants', 'trainers', 'tank', 'sport top'].includes(p.sub)) s -= ctx.occasion === 'Day out' ? 6 : 16;
  // 2. weather
  const t = ctx.temp;
  const tw = warmthTarget(t);
  if (tw) {
    const up = (look.top ? look.top.warmth ?? 2 : 0) + (look.outer ? look.outer.warmth ?? 3 : 0);
    if (up < tw[0]) s -= (tw[0] - up) * 7; else if (up > tw[1]) s -= (up - tw[1]) * 7;
    if (look.outer && t >= 28) s -= 22;
    if (!look.outer && t < 14) s -= 18;
    if (look.bottom && look.bottom.sub === 'shorts' && t < 25 && ctx.occasion !== 'Gym') s -= 22;
    if (look.bottom && (look.bottom.warmth ?? 2) >= 3 && t >= 34) s -= 4;
    if (look.shoes && ['sandals', 'slides'].includes(look.shoes.sub) && t < 22) s -= 18;
    if (look.shoes && look.shoes.sub === 'boots' && t >= 27) s -= 12;
  } else if (look.bottom && look.bottom.sub === 'shorts' && look.outer && (look.outer.warmth ?? 3) >= 4) s -= 20;
  if (look.bottom && look.bottom.sub === 'shorts' && ['Work', 'Event', 'Visit'].includes(ctx.occasion)) s -= 26;
  // 3. colour
  const vis = parts.map(p => p.color);
  const accents = vis.filter(c => !neutral(c));
  const uniqAcc = [...new Set(accents)];
  if (uniqAcc.length === 2) {
    const h1 = hueOf(colorOf(uniqAcc[0]).hex), h2 = hueOf(colorOf(uniqAcc[1]).hex), dh = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
    s -= dh < 35 || (dh > 150 && dh < 210) ? 6 : 14;
  } else if (uniqAcc.length > 2) s -= 22;
  const pats = parts.filter(p => p.pattern && p.pattern !== 'solid' && p.pattern !== 'textured').length;
  if (pats >= 2) s -= 12 * (pats - 1);
  const pairs = [[look.outer || look.top, look.bottom], [look.outer, look.top], [look.bottom, look.shoes]].filter(([a, b]) => a && b);
  let good = 0;
  for (const [a, b] of pairs) {
    if (a.color === b.color) continue;
    if (goodPair(a.color, b.color)) good++;
    else if (!neutral(a.color) || !neutral(b.color)) s -= 6;
  }
  s += Math.min(5, good * 2);
  // contrast: some light-dark difference, unless the whole look is one colour family
  if (look.top && look.bottom) {
    const top = look.outer || look.top;
    const dTop = Math.abs(lum(top.color) - lum(look.bottom.color)), dIn = look.outer ? Math.abs(lum(look.outer.color) - lum(look.top.color)) : 0;
    const tonal = new Set(vis.map(c => (COLOR[c] || {}).family)).size === 1;
    if (Math.max(dTop, dIn) < .06 && !tonal) s -= 9;
    if (look.top.color === look.bottom.color && !['black', 'white', 'cream'].includes(look.top.color)) s -= 6;
  }
  // classic clashes
  const sc = look.shoes && look.shoes.color, bc = look.bottom && look.bottom.color;
  if (sc && ['brown', 'tan', 'camel'].includes(sc) && ['black'].includes(bc) && (look.shoes.formality || 2) >= 3) s -= 12;
  if (bc === 'black' && look.top && look.top.color === 'navy' && !look.outer) s -= 5;
  if (look.outer && look.bottom && isDenim(look.outer) && isDenim(look.bottom)) s -= Math.abs(lum(look.outer.color) - lum(bc)) < .08 ? 14 : 5;
  // 4. shoes with the rest
  if (look.shoes) {
    const sh = look.shoes.sub, b = look.bottom ? look.bottom.sub : '';
    if (sh === 'dress shoes' && ['jeans', 'shorts', 'joggers', 'cargo', 'sweatpants'].includes(b)) s -= b === 'jeans' ? 7 : 26;
    if (['sandals', 'slides'].includes(sh) && ['Work', 'Event', 'Visit'].includes(ctx.occasion)) s -= 25;
    if (sh === 'loafers' && ['joggers', 'sweatpants'].includes(b)) s -= 20;
  }
  // accessory: leather that matches the shoes
  if (look.acc && look.shoes && look.acc.sub === 'watch') { if (look.acc.color === look.shoes.color) s += 2; }
  // 5. what you wore lately
  const today = ctx.day || dayKey();
  const dc = ctx._days || (ctx._days = new Map());
  for (const p of [look.top, look.bottom]) {
    if (!p || !p.lastWorn) continue;
    let d = dc.get(p.lastWorn);
    if (d === undefined) { d = daysBetween(p.lastWorn, today); dc.set(p.lastWorn, d); }
    if (d >= 0 && d <= 1) s -= 9; else if (d >= 0 && d <= 3) s -= 4;
  }
  const needKey = (ctx.recent && ctx.recent.size) || (ctx.disliked && ctx.disliked.size) || (ctx.saved && ctx.saved.size);
  const k = needKey ? lookKey(parts.map(p => p.id)) : '';
  if (needKey && ctx.recent && ctx.recent.has(k)) s -= 20;
  // 6. your taste
  const st = (S.settings && S.settings.style) || {};
  for (const p of parts) {
    if ((st.avoid || []).includes(p.color)) s -= 15;
    if ((st.likes || []).includes(p.color)) s += 2;
  }
  if (needKey && ctx.disliked && ctx.disliked.has(k)) s -= 40;
  const sv = needKey && ctx.saved && ctx.saved.get(k);
  if (sv) s += sv.rating > 0 ? 4 : 2;
  return Math.max(30, Math.min(99, Math.round(s)));
}

/* ---------- making looks ---------- */
const usable = it => it && !it.laundry;
export function pools(items = S.items) {
  const p = { top: [], outer: [], bottom: [], shoes: [], accessory: [] };
  for (const it of items) if (usable(it) && p[it.type]) p[it.type].push(it);
  return p;
}
export function missingBasics(items = S.items) {
  const p = pools(items);
  return ['top', 'bottom', 'shoes'].filter(t => !p[t].length);
}
function bestAcc(look, accs) {
  if (!accs.length) return null;
  const w = accs.filter(a => a.sub === 'watch');
  const pick = (w.length ? w : accs).map(a => [a, (look.shoes && a.color === look.shoes.color ? 2 : 0) + (a.formality ? -Math.abs(a.formality - (look.top ? look.top.formality : 2)) * .2 : 0) + Math.random() * .01]);
  pick.sort((a, b) => b[1] - a[1]);
  return pick[0][0];
}
export function context(occasion, wx, extra = {}) {
  const recent = new Set(S.history.filter(h => daysBetween(h.day) <= 10 && daysBetween(h.day) >= 1).map(h => lookKey(h.items.filter(id => { const it = S.items.find(i => i.id === id); return it && it.type !== 'accessory'; }))));
  const disliked = new Set(S.looks.filter(l => l.rating < 0).map(l => lookKey(l.items)));
  const saved = new Map(S.looks.filter(l => !(l.rating < 0)).map(l => [lookKey(l.items.filter(id => { const it = S.items.find(i => i.id === id); return it && it.type !== 'accessory'; })), l]));
  return { occasion, temp: feels(wx), wx, recent, disliked, saved, day: dayKey(), ...extra };
}
/* every look the closet can make for this occasion and weather, best first */
export function generate(ctx, opt = {}) {
  const p = pools(opt.items);
  if (!p.top.length || !p.bottom.length || !p.shoes.length) return [];
  const cap = (arr, n, f) => arr.length <= n ? arr : arr.map(x => [x, f(x)]).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
  const fitF = it => -Math.abs((it.formality || 2) - (OCC[ctx.occasion] || OCC.Work).f) + (it.lastWorn ? 0 : .1) + Math.random() * .05;
  const c = { ...(opt.caps || { top: 40, bottom: 28, shoes: 16, outer: 16 }) };
  const size = () => Math.min(p.top.length, c.top) * Math.min(p.bottom.length, c.bottom) * Math.min(p.shoes.length, c.shoes) * (Math.min(p.outer.length, c.outer) + 1);
  const budget = opt.budget || 20000;
  for (let guard = 0; size() > budget && guard < 60; guard++) {
    // trim the biggest pool first, never below a useful choice
    const k = ['top', 'bottom', 'shoes', 'outer'].map(t => [t, Math.min(p[t].length, c[t])]).sort((a, b) => b[1] - a[1])[0];
    c[k[0]] = Math.max({ top: 8, bottom: 6, shoes: 4, outer: 3 }[k[0]], k[1] - 1);
    if (c[k[0]] === k[1]) break;
  }
  let tops = cap(p.top, c.top, fitF), bottoms = cap(p.bottom, c.bottom, fitF), shoes = cap(p.shoes, c.shoes, fitF), outers = [null, ...cap(p.outer, c.outer, fitF)];
  if (opt.must) {
    // only looks with this piece: fix its slot, keep the others
    const m = [...p.top, ...p.bottom, ...p.shoes, ...p.outer].find(x => x.id === opt.must);
    if (!m) return [];
    if (m.type === 'top') tops = [m]; else if (m.type === 'bottom') bottoms = [m]; else if (m.type === 'shoes') shoes = [m]; else if (m.type === 'outer') outers = [m];
  }
  const out = [];
  for (const top of tops) for (const bottom of bottoms) for (const sh of shoes) for (const outer of outers) {
    const look = { outer, top, bottom, shoes: sh };
    const sc = score(look, ctx);
    if (sc < (opt.min ?? 55)) continue;
    const k = [outer, top, bottom, sh].filter(Boolean).map(x => x.id).sort().join('+');
    out.push({ ...look, score: sc, rank: sc + jitter(k, ctx.day || '') });
  }
  out.sort((a, b) => b.rank - a.rank);
  const res = out.slice(0, opt.limit || 400);
  for (const l of res) { l.acc = bestAcc(l, p.accessory); l.ids = idsOf(l); l.key = lookKey(l.ids.filter(id => !l.acc || id !== l.acc.id)); }
  return res;
}
export const idsOf = l => [l.outer, l.top, l.bottom, l.shoes, l.acc].filter(Boolean).map(i => i.id);
export const piecesOf = l => [l.outer, l.top, l.bottom, l.shoes, l.acc].filter(Boolean);
export function fromIds(ids) {
  const l = {};
  for (const id of ids || []) {
    const it = S.items.find(i => i.id === id);
    if (!it) continue;
    const slot = it.type === 'accessory' ? 'acc' : it.type;
    if (!l[slot]) l[slot] = it;
  }
  if (!l.top || !l.bottom || !l.shoes) return null;
  l.ids = idsOf(l);
  l.key = lookKey(l.ids.filter(id => !l.acc || id !== l.acc.id));
  return l;
}
/* pick looks that don't repeat each other */
export function diverse(list, n = 8) {
  const out = [];
  for (const l of list) {
    if (out.length >= n) break;
    if (out.some(o => overlap(o, l) >= 3)) continue;
    out.push(l);
  }
  for (const l of list) { if (out.length >= n) break; if (!out.includes(l)) out.push(l); }
  return out;
}
const overlap = (a, b) => ['outer', 'top', 'bottom', 'shoes'].filter(s => a[s] && b[s] && a[s].id === b[s].id).length;

/* swap one piece for the next best one */
export function alternatives(look, slot, ctx) {
  const p = pools();
  const pool = slot === 'acc' ? p.accessory : slot === 'outer' ? [null, ...p.outer] : p[slot];
  return pool.map(it => { const l = { ...look, [slot]: it }; return { it, score: score(l, ctx) }; })
    .sort((a, b) => b.score - a.score);
}
export function rescore(look, ctx) {
  const l = { ...look };
  l.score = score(l, ctx);
  l.ids = idsOf(l);
  l.key = lookKey(l.ids.filter(id => !l.acc || id !== l.acc.id));
  return l;
}
/* chat quick buttons without AI: warmer, more formal, more relaxed, other shoes */
export function variant(look, kind, ctx) {
  if (kind === 'shoes') {
    const alt = alternatives(look, 'shoes', ctx).filter(a => a.it && a.it.id !== (look.shoes && look.shoes.id));
    return alt.length ? rescore({ ...look, shoes: alt[0].it }, ctx) : null;
  }
  const occ = OCC[ctx.occasion] || OCC.Work;
  const c2 = { ...ctx };
  if (kind === 'warmer') c2.temp = (ctx.temp ?? 22) - 6;
  if (kind === 'cooler') c2.temp = (ctx.temp ?? 22) + 6;
  const target = kind === 'formal' ? Math.min(5, occ.f + 1) : kind === 'casual' ? Math.max(1, occ.f - 1) : null;
  const list = generate(c2, { limit: 200, min: 40 }).filter(l => l.key !== look.key);
  let best = null, bs = -1e9;
  for (const l of list) {
    let v = l.score - overlapPenalty(look, l);
    if (target) { const f = avgF(l); v += (kind === 'formal' ? f - avgF(look) : avgF(look) - f) * 25; }
    if (kind === 'warmer') v += (warm(l) - warm(look)) * 6;
    if (v > bs) { bs = v; best = l; }
  }
  return best ? rescore(best, ctx) : null;
}
const avgF = l => { const p = [l.outer, l.top, l.bottom, l.shoes].filter(Boolean); return p.reduce((a, b) => a + (b.formality || 2), 0) / p.length; };
const warm = l => (l.top ? l.top.warmth || 0 : 0) + (l.outer ? l.outer.warmth || 0 : 0);
const overlapPenalty = (a, b) => overlap(a, b) >= 3 ? 8 : 0;

/* ---------- words: why it works (no AI needed) ---------- */
const nm = it => it.name.replace(/^(a|the)\s+/i, '').toLowerCase();
const cn = key => colorOf(key).name.toLowerCase();
export function why(look, ctx = {}) {
  const top = look.outer || look.top, b = look.bottom, out = [];
  if (top && b) {
    const acc = [look.outer, look.top, look.bottom, look.shoes].filter(p => p && !neutral(p.color));
    const fams = new Set([look.outer, look.top, look.bottom].filter(Boolean).map(p => (COLOR[p.color] || {}).family));
    if (look.outer && isDenim(look.outer) && isDenim(b)) out.push(`Two shades of denim, kept apart by the ${cn(look.top.color)} ${look.top.sub || 'top'}.`);
    else if (fams.size === 1) out.push(`One colour family head to toe looks sharp and intentional.`);
    else if (acc.length === 1) out.push(`The ${cn(acc[0].color)} is the one pop of colour; everything else stays calm.`);
    else if (top.color !== b.color && goodPair(top.color, b.color)) out.push(`${cap(cn(top.color))} with ${cn(b.color)} is an easy, proven pair${look.outer && look.top && look.top.color !== top.color ? `, and the ${cn(look.top.color)} ${look.top.sub || 'top'} adds contrast` : ''}.`);
    else out.push(`Simple neutrals that always work together.`);
  }
  const t = ctx.temp, wx = ctx.wx;
  if (t != null && look.outer && wx && wx.min != null && wx.min < 17) out.push(`${Math.round(wx.max)}° today and ${Math.round(wx.min)}° later: the ${look.outer.sub || 'layer'} covers both.`);
  else if (t != null && !look.outer && t >= 27) out.push(`Light pieces for ${t}°.`);
  else if (look.shoes) {
    const sh = look.shoes.sub;
    out.push(sh === 'sneakers' ? `${cap(nm(look.shoes))} keep it relaxed.` : sh === 'loafers' ? `${cap(nm(look.shoes))} dress it up a notch.` : sh === 'dress shoes' ? `${cap(nm(look.shoes))} finish it properly.` : sh === 'boots' ? `Boots give it weight for a cooler day.` : `Right level for ${(ctx.occasion || 'the day').toLowerCase()}.`);
  }
  const fresh = [look.top, look.bottom].find(p => p && p.lastWorn && daysBetween(p.lastWorn) >= 21);
  if (fresh && out.length > 1) out[1] = `And you haven't worn the ${nm(fresh)} in a while.`;
  return out.filter(Boolean).slice(0, 2).join(' ');
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const TITLE = { indigo: 'Indigo', denim: 'Denim', lightblue: 'Sky blue', multi: 'Print', charcoal: 'Charcoal', cream: 'Cream' };
const tname = key => TITLE[key] || colorOf(key).name;
export function lookName(look) {
  const top = look.outer || look.top, b = look.bottom;
  if (!top || !b) return 'Your look';
  const all = [look.outer, look.top, look.bottom].filter(Boolean).map(p => p.color);
  if (all.every(c => c === 'black')) return 'All black';
  if (new Set(all.map(c => (COLOR[c] || {}).family)).size === 1) return `Tonal ${tname(top.color).toLowerCase()}`;
  // a layer names the look by what shows on top: "Olive over cream"; without one, top and bottom: "Navy & beige"
  if (look.outer && look.top) return look.outer.color === look.top.color ? `Layered ${tname(look.outer.color).toLowerCase()}` : `${tname(look.outer.color)} over ${tname(look.top.color).toLowerCase()}`;
  return top.color === b.color ? `Tonal ${tname(top.color).toLowerCase()}` : `${tname(top.color)} & ${tname(b.color).toLowerCase()}`;
}

/* ---------- all looks the closet makes (Looks tab) ---------- */
let allCache = { sig: '', list: [] };
const closetSig = () => S.items.map(i => i.id + (i.updated || 0) + (i.laundry ? 'L' : '') + (i.lastWorn || '')).join('|') + '#' + S.looks.map(l => l.id + (l.rating || 0)).join('|') + '#' + JSON.stringify((S.settings || {}).style || {});
export function allLooks(opt = {}) {
  const sig = closetSig() + (opt.must || '') + (opt.min || '');
  if (!opt.must && allCache.sig === sig) return allCache.list;
  const res = new Map();
  for (const o of OCCASIONS) {
    const ctx = context(o.key, null);
    for (const l of generate(ctx, { limit: 800, min: opt.min || 80, must: opt.must, caps: { top: 26, bottom: 16, shoes: 9, outer: 9 }, budget: 9000 })) {
      const prev = res.get(l.key);
      if (!prev || prev.score < l.score) res.set(l.key, { ...l, occasion: o.key });
    }
  }
  const list = [...res.values()].sort((a, b) => b.score - a.score);
  if (!opt.must) allCache = { sig, list };
  return list;
}

/* ---------- what to buy ---------- */
export const BASICS = [
  ['White tee', 'top', 'tee', 'white', 1, 1], ['Grey tee', 'top', 'tee', 'grey', 1, 1], ['Black tee', 'top', 'tee', 'black', 1, 1],
  ['White oxford shirt', 'top', 'shirt', 'white', 3, 2], ['Light blue shirt', 'top', 'shirt', 'lightblue', 3, 2], ['Navy polo', 'top', 'polo', 'navy', 2, 1],
  ['Navy knit', 'top', 'knit', 'navy', 3, 4], ['Grey knit', 'top', 'knit', 'grey', 3, 4], ['Cream knit', 'top', 'knit', 'cream', 3, 4],
  ['Olive overshirt', 'outer', 'overshirt', 'olive', 2, 3], ['Navy blazer', 'outer', 'blazer', 'navy', 4, 3], ['Denim jacket', 'outer', 'jacket', 'denim', 2, 3],
  ['Camel coat', 'outer', 'coat', 'camel', 4, 5], ['Black bomber', 'outer', 'bomber', 'black', 2, 4],
  ['Dark denim jeans', 'bottom', 'jeans', 'indigo', 2, 3], ['Black jeans', 'bottom', 'jeans', 'black', 2, 3], ['Beige chinos', 'bottom', 'chinos', 'beige', 3, 2],
  ['Navy chinos', 'bottom', 'chinos', 'navy', 3, 2], ['Grey trousers', 'bottom', 'trousers', 'grey', 4, 3], ['Black shorts', 'bottom', 'shorts', 'black', 1, 1],
  ['White sneakers', 'shoes', 'sneakers', 'white', 2, 2], ['Brown loafers', 'shoes', 'loafers', 'brown', 3, 2], ['Black leather shoes', 'shoes', 'dress shoes', 'black', 4, 2],
  ['Brown suede boots', 'shoes', 'boots', 'brown', 3, 4], ['Black running shoes', 'shoes', 'trainers', 'black', 1, 2],
].map(([name, type, sub, color, formality, warmth]) => ({ id: 'basic-' + name, name, type, sub, color, formality, warmth, pattern: 'solid', virtual: true }));
const fam = c => (COLOR[c] || {}).family;
export const similar = (a, b) => a.type === b.type && fam(a.color) === fam(b.color) && (a.sub === b.sub || a.type !== 'top' || (['tee', 'polo', 'tank'].includes(a.sub) === ['tee', 'polo', 'tank'].includes(b.sub)));
/* how many good new looks one piece would add to your closet */
export function gain(piece, items = S.items, min = 80) {
  const withIt = [...items.filter(usable), { ...piece, id: piece.id || 'new-piece', laundry: false }];
  let n = 0;
  const seen = new Set();
  for (const o of OCCASIONS) {
    const ctx = context(o.key, null);
    for (const l of generate(ctx, { items: withIt, must: piece.id || 'new-piece', min, limit: 2000, caps: { top: 24, bottom: 14, shoes: 9, outer: 9 } })) if (!seen.has(l.key)) { seen.add(l.key); n++; }
  }
  return n;
}
export function shoppingGaps(limit = 3) {
  const items = S.items.filter(usable);
  const res = [];
  for (const b of BASICS) {
    if (items.some(it => similar(it, b))) continue;
    const g = gain(b, items);
    if (g > 0) res.push({ ...b, gain: g });
  }
  res.sort((a, b) => b.gain - a.gain);
  return res.slice(0, limit);
}
export function dontBuy() {
  const groups = new Map();
  for (const it of S.items) {
    if (it.type === 'accessory') continue;
    const k = it.type + ':' + fam(it.color) + ':' + (it.type === 'top' ? (['tee', 'polo', 'tank'].includes(it.sub) ? 'casual' : it.sub) : it.sub);
    groups.set(k, [...(groups.get(k) || []), it]);
  }
  return [...groups.values()].filter(g => g.length >= 3).map(g => ({ items: g, text: `You have ${g.length} ${colorOf(g[0].color).name.toLowerCase()} ${g[0].sub === 'tee' ? 'tees' : (g[0].sub || TYPE[g[0].type].one).toLowerCase() + 's'}. Skip more of these.` }));
}
export function buyVerdict(piece) {
  const items = S.items.filter(usable);
  const sim = items.filter(it => similar(it, piece));
  const g = gain(piece, items);
  const good = sim.length === 0 ? g >= 4 : sim.length === 1 ? g >= 10 : false;
  return { good, gain: g, similar: sim };
}
/* best look in the closet that uses one piece */
export function looksWith(id, n = 6) {
  return allLooks({ must: id, min: 72 }).slice(0, n);
}
