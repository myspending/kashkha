/* Kashkha · adding clothes: camera in the app, photos, paste a cut-out; and "check before you buy" */
import { $, esc, ic, ACT, toast, openSheet, sheetHead, topSheet, uid, plural, sleep } from '../util.js';
import { S, saveItem, putBlob, warmImages } from '../store.js';
import { TYPE, TYPES, PATTERNS, guessFor, buyVerdict, generate, context, OCCASIONS } from '../engine.js';
import { COLOR, COLORS, colorOf } from '../palette.js';
import { loadImage, toCanvas, fit, toBlob, toBase64, hasAlpha, trimAlpha, cropBox, autoCutout, mainColor } from '../images.js';
import { anyAI, tagPhoto, activeAI } from '../ai.js';
import { tintOf, by, mosaic, piece as pieceHTML } from '../ui.js';
import { editorHTML } from './item.js';
import { app } from '../app.js';

/* ---------- the + menu ---------- */
ACT.add = () => {
  const ai = anyAI({ vision: true });
  openSheet(`${sheetHead('Add to your closet')}
  <div class="bigpick">
    <button class="bp press" data-act="camAdd"><span class="bpi">${ic('camera', 24, 2)}</span><b>Take photos</b><small>One piece, or up to 4</small></button>
    <button class="bp press" data-act="pickAdd"><span class="bpi">${ic('image', 24, 2)}</span><b>Choose from Photos</b><small>Pick several at once</small></button>
  </div>
  <div class="menu" style="margin-top:10px">
    <button class="mrow press" data-act="pasteAdd"><span class="mi">${ic('paste', 22, 2)}</span><span><b>Paste a cut-out</b><small>iPhone: touch and hold the clothes in Photos › Copy</small></span></button>
    <button class="mrow press" data-act="buyCheck"><span class="mi hot">${ic('bag', 22, 2)}</span><span><b>Check before you buy</b><small>Photo in the shop: does it go with your clothes?</small></span></button>
  </div>
  <div class="tipbox"><span class="ti">${ic('bulb', 18, 2)}</span><div><b>Tip</b><p>${ai ? `Your AI (${esc(by(activeAI({ vision: true }) || S.settings.ai.order[0]))}) names each piece and its colour. ` : 'Connect a free AI in Profile and it names each piece for you. '}For the cleanest cut-out, lay clothes flat on a plain bed or floor in daylight.</p></div></div>`, { kind: 'addmenu' });
};
const closeTop = () => { const t = topSheet(); if (t) t.close(); };
ACT.camAdd = async () => { closeTop(); const r = await camera({ mode: 'add' }); if (r) process(r.canvases, r.multi); };
ACT.pickAdd = async () => { closeTop(); const files = await pickFiles(true); if (files.length) process(await Promise.all(files.map(f => loadImage(f).then(i => toCanvas(i, 1800)))), true); };
ACT.pasteAdd = async () => {
  closeTop();
  const blob = await pasteImage();
  if (blob) process([toCanvas(await loadImage(blob), 1800)], false);
};
ACT.buyCheck = async () => { closeTop(); const r = await camera({ mode: 'buy' }); if (r) buyFlow(r.canvases[0]); };

/* ---------- picking files ---------- */
export function pickFiles(multiple, accept = 'image/*') {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept; inp.multiple = !!multiple;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    let done = false;
    inp.addEventListener('change', () => { done = true; res([...inp.files].slice(0, 12)); inp.remove(); });
    inp.addEventListener('cancel', () => { done = true; res([]); inp.remove(); });
    // when the picker is closed without a choice
    window.addEventListener('focus', () => setTimeout(() => { if (!done) { res([]); inp.remove(); } }, 800), { once: true });
    inp.click();
  });
}
async function pasteImage() {
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      const items = await navigator.clipboard.read();
      for (const ci of items) { const t = ci.types.find(x => x.startsWith('image/')); if (t) return await ci.getType(t); }
    }
  } catch (e) { /* show the paste box */ }
  return new Promise(res => {
    let got = false;
    const s = openSheet(`${sheetHead('Paste a cut-out')}
      <ol class="help" style="font-size:13.5px;line-height:1.6;padding-left:18px;margin-top:6px">
        <li>In Photos, open a picture of the piece.</li><li>Touch and hold the clothes until they light up, then tap <b>Copy</b>.</li><li>Come back, touch and hold the box below, and tap <b>Paste</b>.</li></ol>
      <div id="pasteBox" contenteditable="true" class="noswipe" style="margin-top:12px;height:140px;border-radius:20px;border:2px dashed var(--soft2);display:grid;place-items:center;color:var(--text3);font-weight:600;font-size:14px;-webkit-user-select:text;user-select:text;outline:none">Touch and hold here › Paste</div>`, { onClose: () => { if (!got) res(null); } });
    const box = $('#pasteBox', s.el);
    box.addEventListener('paste', e => {
      e.preventDefault();
      const f = [...(e.clipboardData.files || [])].find(x => x.type.startsWith('image/')) || [...(e.clipboardData.items || [])].map(i => i.kind === 'file' ? i.getAsFile() : null).find(x => x && x.type.startsWith('image/'));
      if (f) { got = true; s.close(); res(f); } else toast('No picture on the clipboard');
    });
    box.addEventListener('input', () => { box.innerHTML = 'Touch and hold here › Paste'; });
  });
}

/* ---------- camera in the app ---------- */
export function camera({ mode, onFallback }) {
  return new Promise(async res => {
    const multiOK = mode === 'add';
    let multi = false, stream = null, facing = 'environment', closed = false;
    const el = document.createElement('div');
    el.className = 'cam';
    el.innerHTML = `<video playsinline muted autoplay></video><img class="still hide" alt="">
      <div class="guide"></div><div class="flash"></div>
      <div class="top"><button data-c="close" aria-label="Close">${ic('x', 20, 2.4)}</button>
        ${multiOK ? `<div class="mode"><button class="on" data-c="one">One piece</button><button data-c="multi">A few pieces</button></div>` : `<div class="mode"><button class="on" style="pointer-events:none">${mode === 'back' ? 'Back of the piece' : 'Check before you buy'}</button></div>`}
        <button data-c="flip" aria-label="Switch camera">${ic('flip', 19, 2.2)}</button></div>
      <div class="hint">${mode === 'buy' ? 'Fill the frame with the piece you’re thinking of buying' : mode === 'back' ? 'Turn the piece over and fill the frame with its back' : 'Fill the frame with one piece, on a plain background'}</div>
      <div class="bar"><button class="side" data-c="lib" aria-label="Choose from Photos">${ic('image', 22, 2)}</button><button class="shutter" data-c="shoot" aria-label="Take photo"><span></span></button><span class="side" style="opacity:0"></span></div>`;
    document.body.appendChild(el);
    const video = $('video', el);
    const finish = r => {
      if (closed) return;
      closed = true;
      if (stream) stream.getTracks().forEach(t => t.stop());
      el.style.transition = 'opacity .2s'; el.style.opacity = '0';
      setTimeout(() => el.remove(), 220);
      res(r);
    };
    async function start() {
      if (stream) stream.getTracks().forEach(t => t.stop());
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
        video.srcObject = stream;
        await video.play().catch(() => {});
      } catch (e) {
        // no camera access in this browser: fall back to the iPhone camera screen
        finish(null);
        const files = await pickFilesCapture();
        if (files.length) {
          const c = toCanvas(await loadImage(files[0]), 1800);
          if (onFallback) onFallback(c); else if (mode === 'buy') buyFlow(c); else process([c], false);
        }
      }
    }
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      const c = b.dataset.c;
      if (c === 'close') finish(null);
      if (c === 'one' || c === 'multi') {
        multi = c === 'multi';
        $$('.mode button', el).forEach(x => x.classList.toggle('on', x.dataset.c === c));
        $('.guide', el).classList.toggle('multi', multi);
        $('.hint', el).textContent = multi ? 'Lay up to 4 pieces apart from each other' : 'Fill the frame with one piece, on a plain background';
      }
      if (c === 'flip') { facing = facing === 'environment' ? 'user' : 'environment'; start(); }
      if (c === 'lib') {
        const files = await pickFiles(mode === 'add');
        if (!files.length) return;
        const cs = await Promise.all(files.map(f => loadImage(f).then(i => toCanvas(i, 1800))));
        finish({ canvases: cs, multi: mode === 'add' });
      }
      if (c === 'shoot') {
        if (!video.videoWidth) { toast('Camera is starting…'); return; }
        $('.flash', el).classList.remove('go'); void el.offsetWidth; $('.flash', el).classList.add('go');
        if (navigator.vibrate) navigator.vibrate(8);
        // keep only what is inside the frame on screen (plus a little)
        const vw = video.videoWidth, vh = video.videoHeight, W = el.clientWidth, H = el.clientHeight;
        const k = Math.max(W / vw, H / vh), ox = (vw * k - W) / 2, oy = (vh * k - H) / 2;
        const g = $('.guide', el).getBoundingClientRect();
        const pad = 0.06;
        const sx = Math.max(0, (g.left - g.width * pad + ox) / k), sy = Math.max(0, (g.top - g.height * pad + oy) / k);
        const sw = Math.min(vw - sx, g.width * (1 + pad * 2) / k), sh = Math.min(vh - sy, g.height * (1 + pad * 2) / k);
        const cv = document.createElement('canvas');
        cv.width = Math.round(sw); cv.height = Math.round(sh);
        cv.getContext('2d').drawImage(video, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        await sleep(120);
        finish({ canvases: [fit(cv, 1800)], multi });
      }
    });
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { finish(null); const files = await pickFilesCapture(); if (files.length) { const c = toCanvas(await loadImage(files[0]), 1800); if (onFallback) onFallback(c); else if (mode === 'buy') buyFlow(c); else process([c], false); } return; }
    start();
  });
}
const $$ = (s, el) => [...el.querySelectorAll(s)];
function pickFilesCapture() {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', () => { res([...inp.files]); inp.remove(); });
    inp.click();
  });
}

/* ---------- from photos to pieces ---------- */
const validColor = c => COLOR[c] ? c : null;
function clean(t, fallbackColor) {
  const type = TYPE[t.type] ? t.type : 'top';
  const subs = TYPE[type].subs;
  const sub = subs.includes(String(t.sub || '').toLowerCase()) ? String(t.sub).toLowerCase() : subs[0];
  const g = guessFor(type, sub);
  const f = Math.round(+t.formality), w = Math.round(+t.warmth);
  return {
    name: String(t.name || '').trim().slice(0, 40) || `${colorOf(validColor(t.color) || fallbackColor).name} ${sub}`,
    type, sub, color: validColor(t.color) || fallbackColor || 'grey',
    pattern: PATTERNS.includes(t.pattern) ? t.pattern : 'solid',
    formality: f >= 1 && f <= 5 ? f : g.formality, warmth: w >= 0 && w <= 5 ? w : g.warmth,
  };
}
function local(c, cut) {
  const col = mainColor(c, !cut);
  const g = guessFor('top', 'tee');
  return { name: '', type: 'top', sub: 'tee', color: col.key, pattern: 'solid', ...g, needsType: true };
}
async function process(canvases, multi) {
  const s = openSheet(`<div class="working"><span class="spin lg"></span><b>Finding your clothes…</b><p id="wkStep">${plural(canvases.length, 'photo')}</p></div>`, { full: true, kind: 'review' });
  const step = t => { const e = $('#wkStep', s.el); if (e) e.textContent = t; };
  const pieces = [];
  const ai = anyAI({ vision: true });
  let byAI = '', aiErr = '';
  for (let n = 0; n < canvases.length; n++) {
    if (!s.alive) return;
    const c = canvases[n];
    step(canvases.length > 1 ? `Photo ${n + 1} of ${canvases.length}` : ai ? 'Asking your AI what’s in the photo…' : 'Removing the background…');
    await sleep(30);
    if (hasAlpha(c)) {
      const cut = trimAlpha(c);
      let tags = null;
      if (ai) { try { const r = await tagPhoto(await toBase64(cut), false); tags = r.items[0]; byAI = r.by; } catch (e) { aiErr = e.message; } }
      const col = mainColor(cut, false).key;
      pieces.push({ id: uid(), canvas: cut, photo: null, cut: true, ...(tags ? clean(tags, col) : local(cut, true)) });
      continue;
    }
    let found = [];
    if (ai) {
      try { const r = await tagPhoto(await toBase64(c), multi); found = r.items; byAI = r.by; }
      catch (e) { aiErr = e.message; }
    }
    step('Removing the background…');
    await sleep(20);
    if (found.length) {
      for (const t of found.slice(0, multi ? 4 : 1)) {
        const crop = Array.isArray(t.box_2d) && t.box_2d.length === 4 ? cropBox(c, t.box_2d, .06) : c;
        const r = autoCutout(crop);
        const col = mainColor(r.ok ? r.canvas : crop, !r.ok).key;
        pieces.push({ id: uid(), canvas: r.ok ? r.canvas : crop, photo: crop, cut: r.ok, canCut: r.ok, ...clean(t, col) });
      }
    } else {
      const r = autoCutout(c);
      pieces.push({ id: uid(), canvas: r.ok ? r.canvas : c, photo: c, cut: r.ok, canCut: r.ok, ...local(r.ok ? r.canvas : c, r.ok) });
    }
  }
  if (!s.alive) return;
  for (const p of pieces) p.url = await previewURL(p);
  review(s, pieces, { byAI, aiErr });
}
async function previewURL(p) {
  if (p.url) URL.revokeObjectURL(p.url);
  const b = await toBlob(fit(p.cut ? p.canvas : (p.photo || p.canvas), 600), p.cut ? 'image/png' : 'image/jpeg', .85);
  return URL.createObjectURL(b);
}
function reviewHTML(st) {
  const ps = st.pieces;
  if (!ps.length) return `${sheetHead('Nothing to add')}<p class="help">No clothes were found. Try again with the piece filling the photo.</p><div class="acts"><button class="btn" data-act="closeSheet">OK</button></div>`;
  return `${sheetHead(ps.length === 1 ? 'Add this piece' : `Add ${ps.length} pieces`, st.byAI ? `Named by ${by(st.byAI)} · check and fix anything` : 'Pick what each piece is')}
  ${st.aiErr && !st.byAI ? `<div class="warnbox" style="margin-bottom:10px">${ic('info', 18, 2.2)}<div><b>The AI couldn’t help this time</b><p>${esc(st.aiErr.split('\n')[0])}</p></div></div>` : ''}
  <div class="rv">${ps.map((p, i) => `
    <div class="rvi">
      <div class="im ${p.cut ? '' : 'ph'}" style="--tint:${tintOf(p)}"><img src="${p.url}" alt="">${p.canCut ? `<button class="bgr" data-act="rvBg" data-i="${i}">${p.cut ? 'Show original' : 'Remove background'}</button>` : ''}</div>
      <div style="min-width:0">
        <input class="nm" data-i="${i}" value="${esc(p.name)}" placeholder="Name, e.g. ${esc(colorOf(p.color).name)} ${esc(p.sub)}" maxlength="40">
        <div class="opts">
          <select data-rv="type" data-i="${i}" aria-label="Type">${TYPES.map(t => `<option value="${t.key}" ${t.key === p.type ? 'selected' : ''}>${t.one}</option>`).join('')}</select>
          <select data-rv="sub" data-i="${i}" aria-label="Kind">${TYPE[p.type].subs.map(x => `<option value="${x}" ${x === p.sub ? 'selected' : ''}>${x[0].toUpperCase() + x.slice(1)}</option>`).join('')}</select>
          <select data-rv="color" data-i="${i}" aria-label="Colour">${COLORS.map(c => `<option value="${c.key}" ${c.key === p.color ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
        </div>
        <button class="rm" data-act="rvEdit" data-i="${i}">${ic('edit', 14, 2)}More details</button>
        <button class="rm" data-act="rvRemove" data-i="${i}" style="margin-left:12px">${ic('x', 14, 2.4)}Remove</button>
        ${p.needsType ? '<p class="help" style="margin-top:4px;color:var(--warn)">Check the type: Kashkha guessed it.</p>' : ''}
      </div>
    </div>`).join('')}</div>
  <div class="acts"><button class="btn press" data-act="rvSave">${ic('check', 20, 2.6)}${ps.length === 1 ? 'Add to closet' : `Add ${ps.length} pieces`}</button></div>
  <div class="tlinks"><button data-act="camAgain">${ic('camera', 15, 2)}Take another photo</button></div>`;
}
function review(s, pieces, info) {
  s.rv = { pieces, ...info };
  s.el.innerHTML = '<div class="grab"></div>' + reviewHTML(s.rv);
  s.el.classList.remove('full');
  s.el.addEventListener('change', e => {
    const t = e.target;
    if (!t.dataset || t.dataset.i === undefined) return;
    const p = s.rv.pieces[+t.dataset.i];
    if (!p) return;
    if (t.dataset.rv === 'type') { p.type = t.value; p.sub = TYPE[p.type].subs[0]; Object.assign(p, guessFor(p.type, p.sub)); p.needsType = false; redraw(s); }
    else if (t.dataset.rv === 'sub') { p.sub = t.value; Object.assign(p, guessFor(p.type, p.sub)); p.needsType = false; }
    else if (t.dataset.rv === 'color') { p.color = t.value; redraw(s); }
  });
  s.el.addEventListener('input', e => { const t = e.target; if (t.classList.contains('nm')) s.rv.pieces[+t.dataset.i].name = t.value; });
  const prevClose = s.onClose;
  s.onClose = () => { for (const p of s.rv.pieces) if (p.url) URL.revokeObjectURL(p.url); prevClose && prevClose(); };
}
function redraw(s) { const y = s.el.scrollTop; s.el.innerHTML = '<div class="grab"></div>' + reviewHTML(s.rv); s.el.scrollTop = y; }
const rvSheet = () => { const t = topSheet(); return t && t.rv ? t : null; };
ACT.rvBg = async el => {
  const s = rvSheet(); if (!s) return;
  const p = s.rv.pieces[+el.dataset.i];
  if (!p.canCut) return;
  if (p.cut) { p.cutCanvas = p.canvas; p.canvas = p.photo; p.cut = false; }
  else { p.canvas = p.cutCanvas || autoCutout(p.photo).canvas; p.cut = true; }
  p.url = await previewURL(p);
  redraw(s);
};
ACT.rvRemove = el => { const s = rvSheet(); if (!s) return; const p = s.rv.pieces.splice(+el.dataset.i, 1)[0]; if (p && p.url) URL.revokeObjectURL(p.url); redraw(s); };
ACT.rvEdit = el => {
  const s = rvSheet(); if (!s) return;
  const i = +el.dataset.i, p = s.rv.pieces[i];
  const e = openSheet(`${sheetHead('Details')}<form id="edForm" onsubmit="return false">${editorHTML(p, { price: true })}</form><div class="acts"><button class="btn" data-act="rvEditDone">Done</button></div>`);
  e.draft = { ...p }; e.rvIndex = i; e.rvOwner = s;
};
ACT.rvEditDone = () => {
  const e = topSheet(); if (!e || !e.rvOwner) return;
  const f = $('#edForm', e.el);
  e.draft.name = $('[name=name]', f).value;
  e.draft.price = $('[name=price]', f) ? $('[name=price]', f).value : '';
  const p = e.rvOwner.rv.pieces[e.rvIndex];
  Object.assign(p, { name: e.draft.name, type: e.draft.type, sub: e.draft.sub, color: e.draft.color, pattern: e.draft.pattern, formality: e.draft.formality, warmth: e.draft.warmth, price: parseFloat(String(e.draft.price || '').replace(/[^\d.]/g, '')) || 0, needsType: false });
  const owner = e.rvOwner;
  e.close();
  redraw(owner);
};
ACT.rvSave = async el => {
  const s = rvSheet(); if (!s) return;
  el.disabled = true;
  el.innerHTML = '<span class="spin" style="border-color:rgba(255,255,255,.3);border-top-color:currentColor"></span>Saving…';
  let n = 0;
  for (const p of s.rv.pieces) {
    const c = fit(p.cut ? p.canvas : (p.photo || p.canvas), 1000);
    const blob = await toBlob(c, p.cut ? 'image/png' : 'image/jpeg', .88);
    const img = await putBlob(blob);
    await saveItem({
      id: uid(), name: (p.name || '').trim() || `${colorOf(p.color).name} ${p.sub}`, type: p.type, sub: p.sub, color: p.color, pattern: p.pattern || 'solid',
      formality: p.formality, warmth: p.warmth, cut: !!p.cut, img, price: p.price || 0, wearCount: 0, lastWorn: '', laundry: false, created: Date.now() + n,
    });
    n++;
  }
  await warmImages();
  s.close();
  app.render({ same: app.ui.tab !== 'today' });
  toast(n === 1 ? 'Added to your closet' : `${n} pieces added to your closet`);
};
ACT.camAgain = async () => { const s = rvSheet(); if (s) s.close(); await sleep(300); ACT.camAdd(); };

/* ---------- check before you buy ---------- */
async function buyFlow(c) {
  const s = openSheet(`<div class="working"><span class="spin lg"></span><b>Checking it against your closet…</b><p>Counting the new looks it would make</p></div>`, { kind: 'buy' });
  let t = null, byAI = '';
  const cut = autoCutout(c);
  const shown = cut.ok ? cut.canvas : c;
  if (anyAI({ vision: true })) {
    try { const r = await tagPhoto(await toBase64(c), false); t = r.items[0]; byAI = r.by; } catch (e) { /* choose by hand below */ }
  }
  const col = mainColor(shown, !cut.ok).key;
  const p = t ? clean(t, col) : { ...local(shown, cut.ok), name: 'This piece' };
  p.id = 'new-piece'; p.cut = cut.ok; p.virtual = true;
  p.preview = URL.createObjectURL(await toBlob(fit(shown, 700), cut.ok ? 'image/png' : 'image/jpeg', .85));
  s.buy = { p, canvas: c, cut: cut.ok, shown, byAI };
  s.onClose = () => URL.revokeObjectURL(p.preview);
  drawBuy(s);
}
function drawBuy(s) {
  const { p, byAI } = s.buy;
  const v = buyVerdict(p);
  // two good looks with it
  const items = [...S.items.filter(i => !i.laundry), p];
  const looks = [];
  for (const o of OCCASIONS) {
    const l = generate(context(o.key, null), { items, must: p.id, min: 70, limit: 1 })[0];
    if (l && !looks.some(x => x.key === l.key)) looks.push({ ...l, occasion: o.key });
    if (looks.length >= 2) break;
  }
  s.el.innerHTML = `<div class="grab"></div>${sheetHead('Before you buy', byAI ? `${p.name} · seen by ${by(byAI)}` : 'Check the type below')}
  <div class="hero ${p.cut ? '' : 'photo'}" style="--tint:${tintOf(p)};height:220px"><img src="${p.preview}" alt=""></div>
  ${!byAI ? `<div class="field"><span>What is it?</span><div class="chips noswipe" style="margin-top:0">${TYPES.filter(x => x.key !== 'accessory').map(x => `<button class="chip sm ${x.key === p.type ? 'on' : ''}" data-act="buyType" data-v="${x.key}">${x.one}</button>`).join('')}</div></div>` : ''}
  <div class="verdict ${v.good ? 'good' : 'bad'}"><span class="vi">${ic(v.good ? 'check' : 'x', 24, 2.8)}</span><div>
    <b>${v.good ? 'Good buy' : v.similar.length >= 2 ? 'Skip it' : v.gain < 4 ? 'Not much use' : 'Think twice'}</b>
    <p>${v.gain ? `Makes ${v.gain} new ${v.gain === 1 ? 'look' : 'looks'} with your clothes` : 'Goes with almost nothing you own'}${v.similar.length ? ` · you have ${v.similar.length} similar` : ''}</p></div></div>
  ${v.similar.length ? `<div class="h3">Similar in your closet</div><div class="grid3" style="margin-top:0">${v.similar.slice(0, 3).map(it => pieceHTML(it)).join('')}</div>` : ''}
  ${looks.length ? `<div class="h3">Looks it would make</div><div class="lgrid" style="margin-top:0">${looks.map(l => `<div class="lk">${mosaic(l)}<b>${esc(l.occasion || '')}</b><small><span class="s">${l.score}% match</span></small></div>`).join('')}</div>` : ''}
  <div class="acts"><button class="btn sec" data-act="closeSheet">Done</button><button class="btn" data-act="buyAdd">${ic('plus', 18, 2.4)}I bought it</button></div>`;
}
const buySheet = () => { const t = topSheet(); return t && t.buy ? t : null; };
ACT.buyType = el => { const s = buySheet(); if (!s) return; const p = s.buy.p; p.type = el.dataset.v; p.sub = TYPE[p.type].subs[0]; Object.assign(p, guessFor(p.type, p.sub)); drawBuy(s); };
ACT.buyAdd = async () => {
  const s = buySheet(); if (!s) return;
  const { p, canvas, cut, shown } = s.buy;
  const pieces = [{ id: uid(), canvas: shown, photo: canvas, cut, canCut: cut, ...p, name: p.name === 'This piece' ? '' : p.name, needsType: !s.buy.byAI && !p.type }];
  for (const x of pieces) x.url = await previewURL(x);
  s.close();
  await sleep(300);
  const r = openSheet('', { kind: 'review' });
  review(r, pieces, { byAI: s.buy.byAI });
};
