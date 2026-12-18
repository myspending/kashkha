/* Kashkha · one look: details, wear, save, rate, share, try on (free) */
import { $, esc, ic, ACT, toast, openSheet, sheetHead, topSheet, dayKey, shortDate, sleep } from '../util.js';
import { S, saveLook, deleteLook, savedLook, logWear, unlogWear, wornOn, putBlob, blobURL, delBlob, saveSettings, imgOf } from '../store.js';
import { fromIds, rescore, context, why, lookName, piecesOf, OCC } from '../engine.js';
import { bento, isCut } from '../ui.js';
import { lookBoard, loadImage, toCanvas, fit, toBlob } from '../images.js';
import { pickFiles } from './add.js';
import { app } from '../app.js';
import { T, resetToday } from './today.js';

function lookOf(ids) {
  const l = fromIds(ids);
  if (!l) return null;
  const s = savedLook(l.ids);
  const occ = (s && s.occasion) || bestOcc(l);
  const r = rescore(l, context(occ, null));
  r.occasion = occ; r.saved = s; r.name = (s && s.name) || lookName(r); r.why = (s && s.why) || why(r, { occasion: occ });
  return r;
}
function bestOcc(l) {
  let best = 'Work', bs = -1;
  for (const k of Object.keys(OCC)) { const sc = rescore(l, context(k, null)).score; if (sc > bs) { bs = sc; best = k; } }
  return best;
}
async function body(l, o = {}) {
  const worn = o.day ? wornOn(o.day) : null;
  const isToday = wornOn(dayKey()) && fromIds(wornOn(dayKey()).items) && fromIds(wornOn(dayKey()).items).key === l.key;
  const tryURL = l.saved && l.saved.tryon ? await blobURL(l.saved.tryon) : '';
  return `${sheetHead(l.name, `${l.occasion} · ${l.score}% match${worn ? ' · worn ' + shortDate(o.day) : ''}`)}
  ${bento(l, { big: true })}
  <p class="why">${esc((worn && worn.why) || l.why)}</p>
  ${tryURL ? `<div class="h3">On you</div><img src="${tryURL}" alt="You in this look" style="width:100%;border-radius:22px">` : ''}
  <div class="acts">
    ${isToday ? `<button class="btn sec">${ic('check', 18, 2.6)}Wearing today</button>` : `<button class="btn press" data-act="lkWear">Wear today</button>`}
    <button class="btn sec press" data-act="tryOn">${ic('person', 18, 2)}Try on</button>
  </div>
  <div class="acts" style="margin-top:10px">
    <button class="btn sec sm press ${l.saved && !(l.saved.rating < 0) ? 'on-heart' : ''}" data-act="lkSave">${ic('heart', 18, 2)}${l.saved && !(l.saved.rating < 0) ? 'Saved' : 'Save'}</button>
    <button class="btn sec sm press" data-act="lkRate" data-v="-1" aria-label="Not for me">${ic('thumbdown', 18, 2)}</button>
    <button class="btn sec sm press" data-act="lkShare" aria-label="Share">${ic('share', 18, 2)}</button>
  </div>
  ${worn && o.day !== dayKey() ? `<div class="tlinks"><button data-act="lkUnworn">${ic('trash', 15, 2)}Remove from ${esc(shortDate(o.day))}</button></div>` : ''}`;
}
export async function openLook(ids, o = {}) {
  const l = lookOf(ids);
  if (!l) { toast('This look has a piece that was deleted'); return; }
  const s = openSheet('<div class="working"><span class="spin"></span></div>', { kind: 'look' });
  s.look = l; s.day = o.day;
  s.el.innerHTML = '<div class="grab"></div>' + await body(l, o);
}
async function redraw(s) {
  s.look = lookOf(s.look.ids);
  if (!s.look) { s.close(); return; }
  s.el.innerHTML = '<div class="grab"></div>' + await body(s.look, { day: s.day });
}
const lookSheet = () => { const t = topSheet(); return t && t.look && !t.mode ? t : null; };
ACT.openLook = el => openLook(el.dataset.ids.split(','), { day: el.dataset.day });
ACT.openWorn = el => { const h = wornOn(el.dataset.day); if (h) openLook(h.items, { day: h.day }); };
ACT.heartLook = async (el, ev) => {
  ev && ev.stopPropagation();
  const ids = el.dataset.ids.split(',');
  const s = savedLook(ids);
  if (s && !(s.rating < 0)) { await deleteLook(s.id, true); el.classList.remove('on'); toast('Removed from saved'); }
  else { const l = lookOf(ids); await saveLook({ id: s ? s.id : undefined, items: l.ids, name: l.name, why: l.why, occasion: l.occasion, score: l.score, rating: 1 }); el.classList.add('on'); toast('Saved'); }
};
ACT.lkSave = async () => {
  const s = lookSheet(); if (!s) return;
  const l = s.look;
  if (l.saved && !(l.saved.rating < 0)) { await deleteLook(l.saved.id); toast('Removed from saved'); }
  else { await saveLook({ id: l.saved ? l.saved.id : undefined, items: l.ids, name: l.name, why: l.why, occasion: l.occasion, score: l.score, rating: 1, tryon: l.saved ? l.saved.tryon : '' }); toast('Saved to your looks'); }
  await redraw(s);
  app.render({ same: true });
};
ACT.lkRate = async () => {
  const s = lookSheet(); if (!s) return;
  const l = s.look;
  await saveLook({ id: l.saved ? l.saved.id : undefined, items: l.ids, name: l.name, occasion: l.occasion, rating: -1 });
  s.close();
  app.render({ same: true });
  toast('Got it. You’ll see fewer looks like this', { action: async () => { const x = savedLook(l.ids); if (x) await deleteLook(x.id); app.render({ same: true }); }, label: 'Undo' });
};
ACT.lkWear = async () => {
  const s = lookSheet(); if (!s) return;
  const l = s.look;
  const prev = await logWear(l.ids, { occasion: l.occasion, name: l.name, why: l.why });
  resetToday(); T.occ = l.occasion; T.look = null;
  await redraw(s);
  app.render({ same: true });
  toast('Logged for today', { action: async () => { await unlogWear(dayKey(), prev); resetToday(); app.render({ same: true }); }, label: 'Undo' });
};
ACT.lkUnworn = async () => {
  const s = lookSheet(); if (!s) return;
  await unlogWear(s.day);
  s.close();
  app.render({ same: true });
  toast('Removed');
};
ACT.lkShare = async () => {
  const s = lookSheet(); if (!s) return;
  const l = s.look;
  const c = await lookBoard(piecesOf(l).map(p => ({ src: imgOf(p), cut: isCut(p) })), { title: l.name });
  const blob = await toBlob(c, 'image/jpeg', .9);
  const file = new File([blob], 'kashkha-look.jpg', { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: l.name }); } catch (e) { /* closed */ }
  } else download(blob, 'kashkha-look.jpg');
};
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

/* ---------- try on: free only ---------- */
const FIG = (fill) => `<svg class="fig" viewBox="0 0 300 470" aria-hidden="true"><g fill="${fill}">
  <circle cx="150" cy="38" r="23"/><rect x="140" y="56" width="20" height="18" rx="6"/>
  <path d="M96 84c10-9 30-13 54-13s44 4 54 13l14 64c1 6-3 9-8 8l-10-3 2 92H98l2-92-10 3c-5 1-9-2-8-8z"/>
  <path d="M84 90c-8 30-12 70-12 112 0 10 12 12 14 2l12-84zM216 90c8 30 12 70 12 112 0 10-12 12-14 2l-12-84z"/>
  <path d="M104 240h44l-6 192c0 8-22 8-22 0zM152 240h44l-16 192c0 8-22 8-22 0z"/></g></svg>`;
function modelView(l) {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const im = (it, css) => it ? `<img class="on ${isCut(it) ? '' : 'ph'}" src="${esc(imgOf(it))}" style="${css}" alt="${esc(it.name)}">` : '';
  const shorts = l.bottom && l.bottom.sub === 'shorts';
  return `<div class="model">${FIG(dark ? '#2B2B30' : '#E2DED6')}
    ${im(l.bottom, `top:${shorts ? 226 : 222}px;height:${shorts ? 120 : 212}px;width:118px`)}
    ${im(l.shoes, 'top:418px;height:46px;width:128px')}
    ${im(l.top, `top:66px;height:${l.outer ? 168 : 184}px;width:${l.outer ? 150 : 172}px;z-index:2`)}
    ${im(l.outer, 'top:62px;height:186px;width:188px;z-index:3')}
    ${l.acc && isCut(l.acc) ? im(l.acc, 'top:236px;left:78%;height:34px;width:34px;z-index:4') : ''}
  </div>
  <p class="help" style="text-align:center">A quick paper-doll preview. Free and unlimited. Cut-out pieces look best.</p>`;
}
const PROMPT = l => `Dress the person in the first photo in the outfit shown in the second photo: ${piecesOf(l).map(p => p.name.toLowerCase()).join(', ')}. Keep their face, hair, body, pose and the background exactly the same. Make it a realistic full-length photo.`;
async function meView(l) {
  const ph = S.settings.tryon.photo ? await blobURL(S.settings.tryon.photo) : '';
  if (!ph) return `<div class="empty" style="margin-top:8px"><h2>See it on you</h2>
    <p>Add one full-length photo of you, standing, facing the camera. Then Kashkha prepares it with this look for the free Gemini app, which dresses you in it.</p>
    <button class="btn press" data-act="tryPhoto" style="margin-top:16px">${ic('image', 20, 2)}Choose a photo of you</button>
    <p class="help">Your photo stays on this phone until you share it with Gemini yourself.</p></div>`;
  return `<div style="display:flex;gap:12px;margin-top:10px;align-items:stretch">
      <img src="${ph}" alt="You" style="width:96px;height:140px;object-fit:cover;border-radius:18px;flex:none">
      <div class="card" style="flex:1"><b style="font-size:14px">Free with the Gemini app</b><p class="help" style="margin-top:4px">Gemini makes the picture for free; Google sets a daily limit. Kashkha never pays for this.</p></div>
    </div>
    <div class="menu" style="margin-top:12px">
      <button class="mrow press" data-act="tryShare"><span class="mi">1</span><span><b>Send to Gemini</b><small>Shares your photo and the outfit. Choose Gemini, or Save Images</small></span></button>
      <a class="mrow press" href="https://gemini.google.com/app" target="_blank" rel="noopener"><span class="mi">2</span><span><b>Open Gemini</b><small>Add both pictures, paste the words below, send</small></span></a>
      <button class="mrow press" data-act="tryResult"><span class="mi">3</span><span><b>Add the result</b><small>Choose Gemini’s picture to keep it with this look</small></span></button>
    </div>
    <div class="field"><span>Words for Gemini (copied when you send)</span><div class="card" style="font-size:13px;line-height:1.5;color:var(--text2)">${esc(PROMPT(l))}</div></div>
    <div class="tlinks"><button data-act="tryPhoto">${ic('image', 15, 2)}Change my photo</button><button data-act="tryCopy">${ic('paste', 15, 2)}Copy words</button></div>`;
}
ACT.tryOn = async () => {
  const s = lookSheet(); if (!s) return;
  const t = openSheet('', { kind: 'tryon' });
  t.look = s.look; t.mode = t.mode || 'model';
  await drawTry(t);
};
async function drawTry(t) {
  t.el.innerHTML = `<div class="grab"></div>${sheetHead('Try on', t.look.name)}
  <div class="seg" style="margin-top:6px"><button class="${t.mode === 'model' ? 'on' : ''}" data-act="tryMode" data-v="model">On a model</button><button class="${t.mode === 'me' ? 'on' : ''}" data-act="tryMode" data-v="me">On me</button></div>
  ${t.mode === 'model' ? modelView(t.look) : await meView(t.look)}`;
}
const trySheet = () => { const t = topSheet(); return t && t.mode ? t : null; };
ACT.tryMode = async el => { const t = trySheet(); if (!t) return; t.mode = el.dataset.v; await drawTry(t); };
ACT.tryPhoto = async () => {
  const files = await pickFiles(false);
  if (!files.length) return;
  const c = fit(toCanvas(await loadImage(files[0]), 1600), 1600);
  const old = S.settings.tryon.photo;
  S.settings.tryon.photo = await putBlob(await toBlob(c, 'image/jpeg', .9));
  saveSettings(true);
  if (old) await delBlob(old);
  const t = trySheet(); if (t) { t.mode = 'me'; await drawTry(t); }
};
ACT.tryCopy = async () => {
  const t = trySheet(); if (!t) return;
  try { await navigator.clipboard.writeText(PROMPT(t.look)); toast('Copied'); } catch (e) { toast('Couldn’t copy. Touch and hold the words to copy them.'); }
};
ACT.tryShare = async () => {
  const t = trySheet(); if (!t) return;
  const l = t.look;
  const me = await (await fetch(await blobURL(S.settings.tryon.photo))).blob();
  const board = await toBlob(await lookBoard(piecesOf(l).map(p => ({ src: imgOf(p), cut: isCut(p) })), { title: '' }), 'image/jpeg', .9);
  const files = [new File([me], 'me.jpg', { type: 'image/jpeg' }), new File([board], 'outfit.jpg', { type: 'image/jpeg' })];
  try { await navigator.clipboard.writeText(PROMPT(l)); } catch (e) { /* shown on screen anyway */ }
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, text: PROMPT(l) }); toast('Words copied. Paste them in Gemini'); } catch (e) { /* closed */ }
  } else { download(files[0], 'me.jpg'); await sleep(400); download(files[1], 'outfit.jpg'); toast('Saved 2 pictures. Words copied'); }
};
ACT.tryResult = async () => {
  const t = trySheet(); if (!t) return;
  const files = await pickFiles(false);
  if (!files.length) return;
  const c = fit(toCanvas(await loadImage(files[0]), 1600), 1400);
  const id = await putBlob(await toBlob(c, 'image/jpeg', .9));
  const l = t.look;
  const s = savedLook(l.ids);
  if (s && s.tryon) await delBlob(s.tryon);
  await saveLook({ id: s ? s.id : undefined, items: l.ids, name: l.name, why: l.why, occasion: l.occasion, score: l.score, rating: 1, tryon: id });
  t.close();
  const ls = lookSheet();
  if (ls) await redraw(ls);
  toast('Saved with this look');
};
