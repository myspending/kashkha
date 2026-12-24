/* Kashkha · one piece: details, laundry, edit, delete */
import { $, $$, esc, ic, ACT, toast, openSheet, sheetHead, topSheet, confirmSheet, shortDate, wornText, plural, sleep } from '../util.js';
import { S, itemById, saveItem, deleteItem, putBlob, delBlob, blobURL, imgOf } from '../store.js';
import { loadImage, toCanvas } from '../images.js';
import { makeBack, sideBlob } from '../sides.js';
import { TYPES, TYPE, PATTERNS, FORMALITY, WARMTH, looksWith, guessFor } from '../engine.js';
import { COLORS, colorOf } from '../palette.js';
import { tintOf, isCut, img, subName } from '../ui.js';
import { app } from '../app.js';

function body(it) {
  const c = colorOf(it.color), shoe = it.type === 'shoes';
  const cpw = it.price && it.wearCount ? Math.round(it.price / it.wearCount) : null;
  return `${sheetHead(it.name, `${subName(it)} · ${c.name}`)}
  <div class="hero ${isCut(it) ? '' : 'photo'} ${it.back ? 'two' : ''}" style="--tint:${tintOf(it)}">${img(it)}${it.back ? `<div class="fb"><button class="on" data-act="itSide" data-v="front">${shoe ? 'One side' : 'Front'}</button><button data-act="itSide" data-v="back">${shoe ? 'Other side' : 'Back'}</button></div>` : ''}</div>
  <div class="tags">
    <span class="tag"><i style="background:${c.hex}"></i>${esc(c.name)}</span>
    <span class="tag">${esc(TYPE[it.type] ? TYPE[it.type].one : it.type)}${it.sub ? ' · ' + esc(it.sub) : ''}</span>
    ${it.pattern && it.pattern !== 'solid' ? `<span class="tag">${esc(it.pattern)}</span>` : ''}
    <span class="tag">${esc(FORMALITY[it.formality] || 'Casual')}</span>
    ${it.type !== 'accessory' ? `<span class="tag">${esc(WARMTH[it.warmth ?? 2] || '')} warmth</span>` : ''}
  </div>
  <div class="stats">
    <div class="stat"><b>${it.wearCount || 0}</b><small>${(it.wearCount || 0) === 1 ? 'time worn' : 'times worn'}</small></div>
    <div class="stat"><b>${it.lastWorn ? esc(shortDate(it.lastWorn)) : '—'}</b><small>last worn</small></div>
    <div class="stat"><b id="itLooks"><span class="spin" style="width:16px;height:16px;border-width:2px"></span></b><small>looks it makes</small></div>
  </div>
  ${cpw != null ? `<p class="help">Cost per wear: ${cpw.toLocaleString()} (price ${Number(it.price).toLocaleString()} ÷ ${plural(it.wearCount, 'wear')}).</p>` : ''}
  <div class="group" style="margin-top:14px">
    <div class="row"><span class="ri">${ic('drop', 18, 2)}</span><span class="rt"><b>In the laundry</b><small>Left out of looks until it’s back</small></span><button class="sw ${it.laundry ? 'on' : ''}" data-act="laundry" data-id="${esc(it.id)}" role="switch" aria-checked="${!!it.laundry}" aria-label="In the laundry"></button></div>
    <button class="row press" data-act="looksWith" data-id="${esc(it.id)}"><span class="ri">${ic('looks', 18, 2)}</span><span class="rt"><b>Looks with this</b><small>Every outfit it goes in</small></span>${ic('chev', 18, 2, 'chev')}</button>
    <button class="row press" data-act="editItem" data-id="${esc(it.id)}"><span class="ri">${ic('edit', 18, 2)}</span><span class="rt"><b>Edit details</b><small>Name, type, colour, how dressy</small></span>${ic('chev', 18, 2, 'chev')}</button>
    <button class="row press" data-act="itemBack" data-id="${esc(it.id)}"><span class="ri">${ic('turn', 18, 2)}</span><span class="rt"><b>${shoe ? (it.back ? 'Photo of the other side' : 'Add the other side') : it.back ? 'Back photo' : 'Add a back photo'}</b><small>${it.back ? 'Shown when you turn the try-on round' : shoe ? 'Optional: the inner side of the shoe in the 360° try-on' : 'Optional: its real back in the 360° try-on'}</small></span>${it.back ? '<img class="bth" alt="">' : ic('chev', 18, 2, 'chev')}</button>
  </div>
  <button class="btn danger sm" style="width:100%;margin-top:14px" data-act="deleteItem" data-id="${esc(it.id)}">${ic('trash', 17, 2)}Delete from closet</button>
  <p class="help" style="text-align:center">${esc(it.isSample ? 'Sample piece' : 'Added ' + new Date(it.created || Date.now()).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }))}${it.lastWorn ? ' · ' + esc(wornText(it.lastWorn)) : ''}</p>`;
}
export function openItem(id) {
  const it = itemById(id);
  if (!it) return;
  const s = openSheet(body(it), { kind: 'item' });
  s.itemId = id;
  if (it.back) blobURL(it.back).then(u => { const im = $('.bth', s.el); if (im) im.src = u; });
  setTimeout(() => {
    let n = 0;
    try { n = looksWith(id, 999).length; } catch (e) { n = 0; }
    const el = $('#itLooks', s.el);
    if (el) el.textContent = it.laundry ? '0' : String(n);
  }, 60);
}
ACT.openItem = el => openItem(el.dataset.id);
/* the big picture: turn it to the back photo and round again */
ACT.itSide = async el => {
  const s = topSheet(), it = s && itemById(s.itemId), hero = s && $('.hero', s.el), im = hero && $('img', hero);
  if (!im || el.classList.contains('on')) return;
  const back = el.dataset.v === 'back', src = back ? await blobURL(it.back) : imgOf(it);
  $$('.fb button', hero).forEach(b => b.classList.toggle('on', b === el));
  im.classList.add('edge');
  await sleep(150);
  im.src = src; im.alt = `${back ? 'Back of ' : ''}${it.name}`;
  hero.classList.toggle('photo', back ? !it.backCut : !isCut(it));
  im.classList.remove('edge');
};
ACT.laundry = async el => {
  const it = itemById(el.dataset.id);
  it.laundry = !it.laundry;
  el.classList.toggle('on', it.laundry);
  el.setAttribute('aria-checked', String(it.laundry));
  await saveItem(it);
  toast(it.laundry ? `${it.name} is in the laundry` : `${it.name} is back`);
  app.render({ same: true });
};
ACT.looksWith = async el => {
  const { setLooksFilter } = await import('./looks.js');
  setLooksFilter({ must: el.dataset.id });
  app.go('looks');
};
ACT.deleteItem = async el => {
  const it = itemById(el.dataset.id);
  if (!await confirmSheet(`Delete ${it.name}?`, 'It’s removed from your closet and from saved looks. This can’t be undone.', 'Delete', true)) return;
  const s = topSheet();
  if (s && s.itemId === it.id) s.close();
  await deleteItem(it.id);
  app.render({ same: true });
  toast('Deleted');
};

/* ---------- back photo (for the 360° try-on) ---------- */
function reopen(it) {
  const under = topSheet();
  if (under && under.itemId === it.id) { under.close(); setTimeout(() => openItem(it.id), 320); }
}
async function saveBack(it, canvas) {
  toast('Cutting out the back…');
  await sleep(40);
  // the front shows which way up it goes
  let front = null;
  if (isCut(it)) { try { front = { canvas: toCanvas(await loadImage(imgOf(it)), 600), cut: true }; } catch (e) { front = null; } }
  const d = makeBack(canvas, front, null, null, it.type === 'shoes' || it.type === 'accessory');
  const old = it.back;
  it.back = await putBlob(await sideBlob(d, 900)); it.backCut = !!d.cut;
  await saveItem(it);
  if (old) await delBlob(old);
  reopen(it);
  toast(it.type === 'shoes' ? 'Photo added' : d.cut ? 'Back photo added' : 'Back photo added. No clean cut-out, so its background may show');
}
async function newBack(it) {
  const { camera } = await import('./add.js');
  const r = await camera({ mode: 'back', shoe: it.type === 'shoes', onFallback: c => saveBack(it, c) });
  if (r && r.canvases && r.canvases[0]) await saveBack(it, r.canvases[0]);
}
ACT.itemBack = async el => {
  const it = itemById(el.dataset.id); if (!it) return;
  if (!it.back) { await newBack(it); return; }
  openSheet(`${sheetHead(it.type === 'shoes' ? 'The other side' : 'Back photo', it.name)}
    <div class="hero ${it.backCut ? '' : 'photo'}" style="--tint:${tintOf(it)}"><img src="${esc(await blobURL(it.back))}" alt="Back of ${esc(it.name)}"></div>
    <p class="help">${it.type === 'shoes' ? 'The inner side of the shoe in the 360° try-on.' : 'Shown when you turn the 360° try-on to the back.'}</p>
    <div class="acts"><button class="btn sec press" data-act="itemBackNew" data-id="${esc(it.id)}">${ic('camera', 18, 2)}Change</button><button class="btn danger press" data-act="itemBackDel" data-id="${esc(it.id)}">${ic('trash', 17, 2)}Remove</button></div>`, { kind: 'back' });
};
ACT.itemBackNew = async el => {
  const it = itemById(el.dataset.id); if (!it) return;
  const t = topSheet(); if (t && t.kind === 'back') t.close();
  await newBack(it);
};
ACT.itemBackDel = async el => {
  const it = itemById(el.dataset.id); if (!it || !it.back) return;
  const t = topSheet(); if (t && t.kind === 'back') t.close();
  const old = it.back; it.back = ''; it.backCut = false;
  await saveItem(it); await delBlob(old);
  setTimeout(() => reopen(it), 340);
  toast('Back photo removed');
};

/* ---------- edit ---------- */
export function editorHTML(d, o = {}) {
  const t = TYPE[d.type] || TYPE.top;
  return `<label class="field"><span>Name</span><input class="inp" name="name" value="${esc(d.name || '')}" maxlength="40" placeholder="e.g. Olive overshirt"></label>
  <div class="field"><span>Type</span><div class="chips noswipe" style="margin:0;padding:0;flex-wrap:wrap">${TYPES.map(x => `<button class="chip sm ${x.key === d.type ? 'on' : ''}" data-act="edType" data-v="${x.key}">${x.one}</button>`).join('')}</div></div>
  <div class="field"><span>Kind</span><div class="chips noswipe" style="margin:0;padding:0;flex-wrap:wrap">${t.subs.map(x => `<button class="chip sm ${x === d.sub ? 'on' : ''}" data-act="edSub" data-v="${x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div></div>
  <div class="field"><span>Colour</span><div class="swatches">${COLORS.map(c => `<button class="swc ${c.key === d.color ? 'on' : ''}" style="background:${c.key === 'multi' ? 'conic-gradient(#C8323C,#E9C84A,#3F7A4A,#2F5DA8,#6A4C93,#C8323C)' : c.hex}" data-act="edColor" data-v="${c.key}" aria-label="${c.name}" title="${c.name}"></button>`).join('')}</div></div>
  <div class="field"><span>Pattern</span><div class="chips noswipe" style="margin:0;padding:0;flex-wrap:wrap">${PATTERNS.map(x => `<button class="chip sm ${x === (d.pattern || 'solid') ? 'on' : ''}" data-act="edPattern" data-v="${x}">${x[0].toUpperCase() + x.slice(1)}</button>`).join('')}</div></div>
  <div class="field"><span>How dressy</span><div class="chips noswipe" style="margin:0;padding:0;flex-wrap:wrap">${[1, 2, 3, 4, 5].map(v => `<button class="chip sm ${v === d.formality ? 'on' : ''}" data-act="edF" data-v="${v}">${FORMALITY[v]}</button>`).join('')}</div></div>
  ${d.type !== 'accessory' ? `<div class="field"><span>How warm</span><div class="chips noswipe" style="margin:0;padding:0;flex-wrap:wrap">${[0, 1, 2, 3, 4, 5].map(v => `<button class="chip sm ${v === (d.warmth ?? 2) ? 'on' : ''}" data-act="edW" data-v="${v}">${WARMTH[v]}</button>`).join('')}</div></div>` : ''}
  ${o.price !== false ? `<label class="field"><span>Price (optional, for cost per wear)</span><input class="inp" name="price" inputmode="decimal" value="${d.price ? esc(d.price) : ''}" placeholder="e.g. 1200"></label>` : ''}`;
}
function editor(it) {
  const d = { ...it };
  const s = openSheet(`${sheetHead('Edit details')}<form id="edForm" onsubmit="return false">${editorHTML(d)}</form>
    <div class="acts"><button class="btn sec" data-act="closeSheet">Cancel</button><button class="btn" data-act="saveEdit">Save</button></div>`, { kind: 'edit' });
  s.draft = d; s.itemId = it.id;
}
function redraw(s) {
  const f = $('#edForm', s.el);
  const name = $('[name=name]', f).value, price = $('[name=price]', f) ? $('[name=price]', f).value : '';
  s.draft.name = name; s.draft.price = price;
  f.innerHTML = editorHTML(s.draft);
}
const draftOf = el => { const s = topSheet(); return s && s.draft ? s : null; };
ACT.editItem = el => editor(itemById(el.dataset.id));
ACT.edType = el => { const s = draftOf(el); if (!s) return; const d = s.draft; d.type = el.dataset.v; d.sub = TYPE[d.type].subs[0]; Object.assign(d, guessFor(d.type, d.sub)); redraw(s); };
ACT.edSub = el => { const s = draftOf(el); if (!s) return; s.draft.sub = el.dataset.v; Object.assign(s.draft, guessFor(s.draft.type, s.draft.sub)); redraw(s); };
ACT.edColor = el => { const s = draftOf(el); if (!s) return; s.draft.color = el.dataset.v; redraw(s); };
ACT.edPattern = el => { const s = draftOf(el); if (!s) return; s.draft.pattern = el.dataset.v; redraw(s); };
ACT.edF = el => { const s = draftOf(el); if (!s) return; s.draft.formality = +el.dataset.v; redraw(s); };
ACT.edW = el => { const s = draftOf(el); if (!s) return; s.draft.warmth = +el.dataset.v; redraw(s); };
ACT.saveEdit = async () => {
  const s = topSheet();
  if (!s || !s.draft) return;
  redraw(s);
  const d = s.draft;
  const it = itemById(s.itemId);
  Object.assign(it, { name: (d.name || '').trim() || it.name, type: d.type, sub: d.sub, color: d.color, pattern: d.pattern || 'solid', formality: d.formality, warmth: d.warmth, price: parseFloat(String(d.price || '').replace(/[^\d.]/g, '')) || 0 });
  await saveItem(it);
  s.close();
  // the details sheet underneath shows the new values
  const under = topSheet();
  if (under && under.itemId === it.id) { under.close(); setTimeout(() => openItem(it.id), 320); }
  app.render({ same: true });
  toast('Saved');
};
