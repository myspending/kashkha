/* Kashkha · shared pieces of the interface */
import { esc, ic, wornText } from './util.js';
import { S, imgOf, savedLook } from './store.js';
import { tint, colorOf } from './palette.js';
import { TYPE, FORMALITY, piecesOf } from './engine.js';

export const theme = () => document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
export const tintOf = it => it ? tint(it.color === 'multi' ? '#9A8F86' : colorOf(it.color).hex, theme()) : 'var(--soft)';
export const isCut = it => it && (it.sample || it.cut);
export const img = (it, alt = '') => it ? `<img src="${esc(it.preview || imgOf(it))}" alt="${esc(alt || it.name || '')}" decoding="async" draggable="false">` : '';
export const subName = it => it ? (it.sub ? it.sub[0].toUpperCase() + it.sub.slice(1) : TYPE[it.type] ? TYPE[it.type].one : '') : '';
export const itemLine = it => `${subName(it)} · ${colorOf(it.color).name}`;

/* bento tile for one piece */
export function tile(it, o = {}) {
  if (!it) return '';
  const cls = ['tile', 'press', isCut(it) ? '' : 'photo', o.cls || '', o.enter ? 'enter' : ''].filter(Boolean).join(' ');
  return `<div class="${cls}" style="--tint:${tintOf(it)}${o.delay ? `;animation-delay:${o.delay}ms` : ''}" data-act="${o.act || 'openItem'}" data-id="${esc(it.id)}"${o.slot ? ` data-slot="${o.slot}"` : ''}>
    <div class="art">${img(it)}</div>
    <div class="lbl"><b>${esc(it.name)}</b><small>${esc(o.sub || subName(it))}</small></div>
    ${o.swap ? `<button class="swap press" data-act="swap" data-slot="${o.slot}" aria-label="Swap ${esc(it.name)}">${ic('refresh', 14, 2.2)}</button>` : ''}
  </div>`;
}
/* the wide tile: shoes, plus the accessory beside them */
export function wideTile(shoes, acc, o = {}) {
  if (!shoes) return '';
  return `<div class="tile wide press ${isCut(shoes) ? '' : 'photo'} ${o.enter ? 'enter' : ''}" style="--tint:${tintOf(shoes)}${o.delay ? `;animation-delay:${o.delay}ms` : ''}" data-act="openItem" data-id="${esc(shoes.id)}">
    <div class="art">${img(shoes)}${acc && isCut(acc) && isCut(shoes) ? img(acc) : ''}</div>
    <div class="lbl" style="right:46%"><b>${esc(shoes.name)}</b><small>${esc(acc ? acc.name : subName(shoes))}</small></div>
    ${o.swap ? `<button class="swap press" data-act="swap" data-slot="shoes" aria-label="Swap ${esc(shoes.name)}">${ic('refresh', 14, 2.2)}</button>` : ''}
  </div>`;
}
/* the outfit as a bento: with a layer, the layer is the big tile */
export function bento(look, o = {}) {
  if (!look) return '';
  const sw = !!o.swap, e = !!o.enter;
  const cls = o.big ? 'lbig' : 'bento';
  if (look.outer) {
    return `<div class="${cls}">
      ${tile(look.outer, { cls: 'r2', slot: 'outer', swap: sw, enter: e, delay: 0 })}
      ${tile(look.top, { slot: 'top', swap: sw, enter: e, delay: 60 })}
      ${tile(look.bottom, { slot: 'bottom', swap: sw, enter: e, delay: 120 })}
      ${wideTile(look.shoes, look.acc, { swap: sw, enter: e, delay: 180 })}
    </div>`;
  }
  return `<div class="${cls}">
    ${tile(look.top, { cls: 'r2', slot: 'top', swap: sw, enter: e, delay: 0 })}
    ${tile(look.bottom, { cls: 'r2', slot: 'bottom', swap: sw, enter: e, delay: 80 })}
    ${wideTile(look.shoes, look.acc, { swap: sw, enter: e, delay: 160 })}
  </div>`;
}
/* small mosaic card for a look (Looks tab, chat) */
export function mosaic(look, o = {}) {
  const ps = [look.outer, look.top, look.bottom, look.shoes].filter(Boolean);
  const n = ps.length;
  const cells = ps.map(p => `<span class="${isCut(p) ? '' : 'ph'}" style="--tint:${tintOf(p)}">${img(p)}</span>`).join('');
  const saved = savedLook(look.ids || piecesOf(look).map(p => p.id));
  return `<div class="mc ${n === 3 ? 'n3' : ''}">${cells}${o.heart ? `<button class="heart ${saved ? 'on' : ''}" data-act="heartLook" data-ids="${esc((look.ids || []).join(','))}" aria-label="Save look">${ic('heart', 15, 2)}</button>` : ''}</div>`;
}
export function lookCard(look, o = {}) {
  const ids = (look.ids || piecesOf(look).map(p => p.id)).join(',');
  const name = o.name || look.name || '';
  // a div, not a button: the heart inside is its own button
  return `<div class="lk press" role="button" tabindex="0" data-act="${o.act || 'openLook'}" data-ids="${esc(ids)}"${o.day ? ` data-day="${o.day}"` : ''}>
    ${mosaic(look, o)}
    <div class="lkn"><b>${esc(name)}</b><span class="vpill">View${ic('chev', 12, 2.6)}</span></div>
    <small>${o.small || `<span class="s">${look.score || ''}${look.score ? '%' : ''}</span><span>${esc(look.occasion || '')}</span>`}</small>
  </div>`;
}
export function piece(it, o = {}) {
  const old = it.lastWorn ? false : !it.isSample && (Date.now() - (it.created || 0)) > 30 * 864e5;
  return `<button class="pt press ${isCut(it) ? '' : 'photo'}" data-act="openItem" data-id="${esc(it.id)}">
    <div class="sq" style="--tint:${tintOf(it)}">${img(it)}${it.laundry ? `<span class="badge">${ic('drop', 11, 2.4)}Laundry</span>` : it.isSample ? '<span class="badge">Sample</span>' : ''}</div>
    <b>${esc(it.name)}</b>
    <small class="${old ? 'old' : ''}">${esc(o.sub || (it.lastWorn ? wornText(it.lastWorn) : 'Not worn yet'))}</small>
  </button>`;
}
export const formalityName = f => FORMALITY[f] || '';
export const spark = (size = 18) => ic('stylist', size, 2);
export function skeletonBento() {
  return `<div class="bento"><div class="sk r2"></div><div class="sk"></div><div class="sk"></div><div class="sk wide" style="height:92px"></div></div>`;
}
export const by = p => p ? ({ gemini: 'Gemini', 'gemini-lite': 'Gemini', github: 'GitHub Models', claude: 'Claude', local: 'Kashkha' }[p] || p) : 'Kashkha';

/* simple garment shapes, for pieces you don't own yet (shopping) */
const GLYPH = {
  tee: 'M9.2 3.5 12 4.6l2.8-1.1L20 6.6l-1.9 3.6-2.1-1V20H8V9.2l-2.1 1L4 6.6z',
  long: 'M9.2 3.5 12 4.6l2.8-1.1 4.7 2.6.9 12.6h-2.6l-.9-9.3V20.5H7.1v-11l-.9 9.3H3.6l.9-12.6z',
  coat: 'M9.2 3 12 4.2 14.8 3l4.7 2.7 1 14.8h-2.7l-.9-10.4v12.2H7.1V10.1l-.9 10.4H3.5l1-14.8z',
  trousers: 'M7 3h10l1.1 18h-4.4L12 9.6 10.3 21H5.9z',
  shorts: 'M6.8 6h10.4l1.2 9.5h-5L12 11l-1.4 4.5h-5z',
  shoe: 'M2.5 16.5c0-2.6 1.3-5 3.4-5h3.7l3.3 2.3h5.6c2.2 0 3.5 1.2 3.5 3.1V18h-19.5z',
};
export function glyph(it, size = 36) {
  const sub = it.sub || '', t = it.type;
  const d = t === 'shoes' ? GLYPH.shoe : t === 'bottom' ? (sub === 'shorts' ? GLYPH.shorts : GLYPH.trousers) : t === 'outer' ? (['coat', 'puffer'].includes(sub) ? GLYPH.coat : GLYPH.long) : (['tee', 'polo', 'tank', 'sport top'].includes(sub) ? GLYPH.tee : GLYPH.long);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="${colorOf(it.color).hex}" stroke="rgba(0,0,0,.18)" stroke-width=".6" stroke-linejoin="round"/></svg>`;
}
