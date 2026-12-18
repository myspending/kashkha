/* Kashkha · Closet: all your pieces, filters, what you forget to wear, what's missing */
import { esc, ic, ACT, plural, daysBetween } from '../util.js';
import { S } from '../store.js';
import { TYPES, shoppingGaps } from '../engine.js';
import { piece } from '../ui.js';
import { app } from '../app.js';

const C = { f: 'all', sort: 'new', gapsSig: '', gaps: null };
const FILTERS = () => [
  ['all', 'All', S.items.length],
  ...TYPES.map(t => [t.key, t.name, S.items.filter(i => i.type === t.key).length]).filter(f => f[2]),
  ['forgotten', 'Forgotten', forgotten().length],
  ['laundry', 'Laundry', S.items.filter(i => i.laundry).length],
].filter(f => f[0] === 'all' || f[2] > 0);
const forgotten = () => S.items.filter(i => !i.isSample && !i.laundry && (i.lastWorn ? daysBetween(i.lastWorn) >= 30 : Date.now() - (i.created || 0) > 21 * 864e5));
const SORTS = { new: 'Newest', most: 'Most worn', least: 'Least worn' };

function list() {
  let l = C.f === 'all' ? S.items.slice() : C.f === 'forgotten' ? forgotten() : C.f === 'laundry' ? S.items.filter(i => i.laundry) : S.items.filter(i => i.type === C.f);
  if (C.sort === 'most') l.sort((a, b) => (b.wearCount || 0) - (a.wearCount || 0));
  else if (C.sort === 'least') l.sort((a, b) => (a.wearCount || 0) - (b.wearCount || 0) || (a.lastWorn || '').localeCompare(b.lastWorn || ''));
  else l.sort((a, b) => (b.created || 0) - (a.created || 0));
  return l;
}
function gapBanner() {
  const sig = S.items.map(i => i.id + (i.laundry ? 'L' : '')).join('|');
  if (C.gapsSig !== sig) { C.gapsSig = sig; C.gaps = null; }
  if (!C.gaps) {
    // worked out after the screen is drawn, so the closet opens at once
    setTimeout(() => {
      try { C.gaps = shoppingGaps(3); } catch (e) { C.gaps = []; }
      const b = document.getElementById('gapBanner');
      if (b) b.outerHTML = bannerHTML();
    }, 30);
  }
  return bannerHTML();
}
function bannerHTML() {
  if (!C.gaps) return '<div id="gapBanner" class="banner sk" style="height:68px;background:var(--soft)"></div>';
  if (!C.gaps.length) return '<div id="gapBanner"></div>';
  const total = C.gaps.reduce((a, g) => a + g.gain, 0);
  return `<button id="gapBanner" class="banner press" data-act="shop" data-tab="missing" style="width:100%;text-align:left">
    <div style="flex:1;min-width:0"><b>${C.gaps.length === 1 ? '1 piece' : C.gaps.length + ' pieces'} would add ${total} looks</b><p>${esc(C.gaps.map(g => g.name).join(', '))}</p></div>
    <span class="btn xs">See</span></button>`;
}
export function render() {
  const items = list();
  if (!S.items.length) {
    return `<div class="hdr"><div class="hdr-l"><button class="logo press" data-act="profile">k</button></div></div>
    <h1 class="title">Closet</h1>
    <div class="empty"><h2>Nothing here yet</h2><p>Add photos of your clothes: one piece at a time, or up to four in one photo.</p>
    <button class="btn press" data-act="add" style="margin-top:16px">${ic('camera', 20, 2)}Add clothes</button>
    <button class="btn sec press" data-act="loadSamples">Try a sample closet</button></div>`;
  }
  const samples = S.items.some(i => i.isSample);
  return `<div class="hdr"><div class="hdr-l"><button class="logo press" data-act="profile" aria-label="Profile">k</button>
    <div class="hdr-t"><small>Your closet</small><b>${plural(S.items.length, 'piece')}</b></div></div>
    <div class="hdr-r"><button class="ibtn press" data-act="closetSort" aria-label="Sort">${ic('sliders', 18, 2)}</button><button class="ibtn press" data-act="add" aria-label="Add">${ic('plus', 20, 2.2)}</button></div></div>
  <h1 class="title">Closet</h1>
  <div class="chips">${FILTERS().map(([k, n, c]) => `<button class="chip press ${C.f === k ? 'on' : ''}" data-act="closetF" data-f="${k}">${n} <span class="n">${c}</span></button>`).join('')}</div>
  ${gapBanner()}
  <div class="toolbar"><span class="count">${C.f === 'forgotten' ? 'Not worn in a month or more' : C.f === 'laundry' ? 'Not used in looks until they’re back' : plural(items.length, 'piece')}</span><button class="link" data-act="closetSort">${SORTS[C.sort]} ${ic('down', 13, 2.4)}</button></div>
  ${items.length ? `<div class="grid3">${items.map(it => piece(it)).join('')}</div>` : `<div class="empty"><p>${C.f === 'forgotten' ? 'Nothing forgotten. You wear everything you own.' : 'Nothing here.'}</p></div>`}
  ${samples ? `<div class="tlinks"><button data-act="removeSamples">${ic('trash', 15, 2)}Remove the sample clothes</button></div>` : ''}`;
}
ACT.closetF = el => { C.f = el.dataset.f; app.render({ same: true }); };
ACT.closetSort = () => {
  const keys = Object.keys(SORTS);
  C.sort = keys[(keys.indexOf(C.sort) + 1) % keys.length];
  app.render({ same: true });
};
ACT.removeSamples = async () => {
  const { confirmSheet } = await import('../util.js');
  if (!await confirmSheet('Remove the sample clothes?', 'Your own clothes stay. Looks made with samples are removed.', 'Remove')) return;
  const { deleteItem } = await import('../store.js');
  for (const it of S.items.filter(i => i.isSample)) await deleteItem(it.id);
  C.f = 'all';
  app.render({ same: true });
};
