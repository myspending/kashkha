/* Kashkha · one look: details, wear, save, rate, share, try on (free) */
import { $, esc, ic, ACT, toast, openSheet, sheetHead, topSheet, dayKey, shortDate, sleep } from '../util.js';
import { S, saveLook, deleteLook, savedLook, logWear, unlogWear, wornOn, putBlob, blobURL, delBlob, saveSettings, imgOf } from '../store.js';
import { fromIds, rescore, context, why, lookName, piecesOf, OCC } from '../engine.js';
import { bento, isCut, theme } from '../ui.js';
import { lookBoard, loadImage, toCanvas, fit, toBlob, canvasOf } from '../images.js';
import { buildScene, makeTurn, dragTurn, FIG } from '../tryon3d.js';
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
  <div class="tipbox"><span class="ti">${ic('bulb', 18, 2)}</span><div><b>Why it works</b><p class="why">${esc((worn && worn.why) || l.why)}</p></div></div>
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
/* on a model: your own pictures on a mannequin (or on their own), in 3D, turned all the way round */
function modelView() {
  const body = S.settings.tryon.body !== false;
  return `<div class="t3 noswipe" id="t3"><div class="t3pod" id="t3pod"></div><canvas aria-label="The look in 3D. Drag to turn it"></canvas>
    <div class="t3wait" id="t3wait"><span class="spin lg"></span><b>${body ? 'Dressing the mannequin…' : 'Getting the clothes ready…'}</b></div><span class="t3deg" id="t3deg">0°</span></div>
  <div class="t3bar"><button class="ibtn press" data-act="t3Step" data-v="-90" aria-label="Turn left">${ic('ccw', 19, 2.1)}</button>
    <div class="t3hint"><b>Drag to turn</b><small>All the way round, 360°</small></div>
    <button class="ibtn press" data-act="t3Step" data-v="90" aria-label="Turn right">${ic('refresh', 19, 2.1)}</button></div>
  <div class="acts" style="margin-top:12px"><button class="btn sec sm press" data-act="t3Body" style="white-space:nowrap;padding:0 12px">${ic('person', 18, 2)}${body ? 'Hide mannequin' : 'Show mannequin'}</button><button class="btn sm press" data-act="t3Save">${ic('download', 18, 2)}Save picture</button></div>
  <p class="help" id="t3note" style="text-align:center"></p>`;
}
const T3_PIECES = ['top', 'outer', 'bottom', 'shoes', 'acc'];
function stop3d(t) {
  if (!t || !t.t3) return;
  t.t3.dead = true;
  cancelAnimationFrame(t.t3.raf);
  if (t.t3.stopDrag) t.t3.stopDrag();
  if (t.t3.T) t.t3.T.dispose();
  t.t3 = null;
}
const listNames = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '';
async function mount3d(t) {
  const host = $('#t3', t.el); if (!host) return;
  const canvas = $('canvas', host), dark = theme() === 'dark';
  const st = { angle: 0, dead: false, raf: 0 };
  t.t3 = st;
  let T = null;
  try { T = makeTurn(canvas, { fill: .86, cy: .03, light: [-.5, .65, .85], rim: dark ? .2 : .04, rimColor: dark ? [1, .93, .82] : [1, 1, 1] }); } catch (e) { T = null; }
  if (!T) { $('#t3wait', host).innerHTML = '<b>3D isn’t available on this browser</b>'; return; }
  st.T = T;
  const pieces = {};
  for (const k of T3_PIECES) {
    const it = t.look[k]; if (!it) continue;
    pieces[k] = { src: imgOf(it), cut: isCut(it), sub: it.sub, name: it.name.toLowerCase(), back: it.back ? await blobURL(it.back) : '', backCut: !!it.backCut };
  }
  let r;
  try { await sleep(30); r = await buildScene(pieces, { body: S.settings.tryon.body !== false }); }
  catch (e) { console.error(e); if (!st.dead) $('#t3wait', host).innerHTML = '<b>Couldn’t make the 3D view</b>'; return; }
  if (st.dead) return;
  T.setScene(r.meshes);
  const pod = $('#t3pod', host), deg = $('#t3deg', host);
  const draw = () => {
    if (st.dead) return;
    T.draw(st.angle, 4);
    const a = ((Math.round(st.angle) % 360) + 360) % 360;
    deg.textContent = a + '°';
    const f = T.project(FIG.CX, 597), rx = 110, ry = 24;
    pod.style.cssText = `left:${f.x - rx}px;top:${f.y - ry + 3}px;width:${rx * 2}px;height:${ry * 2 + 14}px`;
    let h = `<i class="side"></i><i class="top"></i><i class="ring"></i>${r.layout.feet ? '' : '<i class="sh"></i>'}`;
    // a soft shadow under each shoe
    if (r.layout.feet) for (const s of [-1, 1]) for (const z of [-14, 8, 30, 52]) {
      const p = T.project(FIG.CX + s * 27 + s * z * .12, 597, z, st.angle, 4), w = 37 * p.s, hh = w * .33;
      h += `<i class="fs" style="left:${p.x - f.x + rx - w}px;top:${p.y - f.y + ry - 3 - hh}px;width:${w * 2}px;height:${hh * 2}px"></i>`;
    }
    for (let i = 0; i < 24; i++) {
      const q = (i * 15 + st.angle) * Math.PI / 180, z = Math.cos(q);
      if (z > .05) h += `<i class="dot" style="left:${rx + Math.sin(q) * (rx - 10)}px;top:${ry + z * (ry - 5)}px;opacity:${.3 + .7 * z}"></i>`;
    }
    pod.innerHTML = h;
  };
  st.draw = draw;
  $('#t3wait', host).remove();
  draw();
  st.stopDrag = dragTurn(canvas, st, draw, () => { cancelAnimationFrame(st.raf); });
  const notes = [];
  const gs = r.info.guessed, real = Object.keys(pieces).filter(k => k !== 'acc' && pieces[k] && pieces[k].back).length;
  if (gs.length && !real) notes.push('The backs are a guess. To see a piece’s real back, add a back photo on its page.');
  else if (gs.length) notes.push(`The back${gs.length > 1 ? 's' : ''} of the ${listNames(gs)} ${gs.length > 1 ? 'are' : 'is'} a guess. Add a back photo on ${gs.length > 1 ? 'their pages' : 'its page'}.`);
  if (r.info.flatBack.length) notes.push(`The back photo of the ${listNames(r.info.flatBack)} has no clean cut-out, so its back is a guess. Take it again on a plain background.`);
  if (r.info.flat.length) notes.push(`The ${listNames(r.info.flat)} has no clean cut-out, so it shows as a photo.`);
  $('#t3note', t.el).textContent = notes.join(' ');
  // one slow turn when it opens, so you see it goes all the way round
  if (!S.cache.spun3d) { S.cache.spun3d = 1; spinTo(st, 360, 2600, () => { st.angle = 0; draw(); }); }
}
function spinTo(st, to, ms, done) {
  cancelAnimationFrame(st.raf);
  const from = st.angle, t0 = performance.now();
  const step = now => {
    if (st.dead) return;
    const k = Math.min(1, (now - t0) / ms), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    st.angle = from + (to - from) * e; st.draw();
    if (k < 1) st.raf = requestAnimationFrame(step); else if (done) done();
  };
  st.raf = requestAnimationFrame(step);
}
ACT.t3Step = el => { const t = trySheet(); if (!t || !t.t3 || !t.t3.draw) return; spinTo(t.t3, Math.round((t.t3.angle + +el.dataset.v) / 90) * 90, 520); };
ACT.t3Body = async () => {
  const t = trySheet(); if (!t) return;
  S.settings.tryon.body = S.settings.tryon.body === false;
  saveSettings();
  await drawTry(t);
};
ACT.t3Save = async () => {
  const t = trySheet(); if (!t || !t.t3 || !t.t3.draw) return;
  const src = $('#t3 canvas', t.el), dark = theme() === 'dark';
  t.t3.draw();
  const W = 1080, H = Math.round(W * src.height / src.width), c = canvasOf(W, H), x = c.getContext('2d');
  const g = x.createRadialGradient(W / 2, H * .34, 20, W / 2, H * .34, H * .8);
  g.addColorStop(0, dark ? '#2B2B30' : '#FFFFFF'); g.addColorStop(.6, dark ? '#151517' : '#EEEAFC'); g.addColorStop(1, dark ? '#0B0B0D' : '#E3DCFA');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.drawImage(src, 0, 0, W, H);
  x.font = '600 30px Inter, sans-serif'; x.fillStyle = dark ? 'rgba(246,243,236,.55)' : 'rgba(23,20,43,.45)';
  x.fillText(`kashkha · ${t.look.name}`, 44, H - 44);
  const blob = await toBlob(c, 'image/jpeg', .92), file = new File([blob], 'kashkha-try-on.jpg', { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: t.look.name }); } catch (e) { /* closed */ } }
  else download(blob, 'kashkha-try-on.jpg');
};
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
export async function openTryOn(ids) {
  const l = lookOf(ids);
  if (!l) { toast('This look has a piece that was deleted'); return; }
  await showTry(l);
}
async function showTry(look) {
  let t = null;
  t = openSheet('', { kind: 'tryon', onClose: () => stop3d(t) });
  t.look = look; t.mode = 'model';
  await drawTry(t);
}
ACT.tryOn = async () => {
  const s = lookSheet(); if (!s) return;
  await showTry(s.look);
};
async function drawTry(t) {
  stop3d(t);
  t.el.innerHTML = `<div class="grab"></div>${sheetHead('Try on', t.look.name)}
  <div class="seg" style="margin-top:6px"><button class="${t.mode === 'model' ? 'on' : ''}" data-act="tryMode" data-v="model">On a model · 360°</button><button class="${t.mode === 'me' ? 'on' : ''}" data-act="tryMode" data-v="me">On me</button></div>
  ${t.mode === 'model' ? modelView() : await meView(t.look)}`;
  if (t.mode === 'model') mount3d(t);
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
