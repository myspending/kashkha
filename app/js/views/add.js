/* Kashkha · adding clothes: camera in the app, photos, paste a cut-out; and "check before you buy" */
import { $, esc, ic, ACT, toast, openSheet, sheetHead, topSheet, uid, plural, sleep } from '../util.js';
import { S, saveItem, putBlob, warmImages } from '../store.js';
import { TYPE, TYPES, PATTERNS, guessFor, buyVerdict, generate, context, OCCASIONS } from '../engine.js';
import { COLOR, COLORS, colorOf } from '../palette.js';
import { loadImage, toCanvas, fit, toBlob, toBase64, hasAlpha, trimAlpha, autoCutout, mainColor } from '../images.js';
import { describe, pairUp, makeSide, makeBack, sideBlob } from '../sides.js';
import { anyAI, tagPhoto, tagPair, activeAI } from '../ai.js';
import { tintOf, by, mosaic, glyph, piece as pieceHTML } from '../ui.js';
import { editorHTML } from './item.js';
import { app } from '../app.js';

/* ---------- the + menu ---------- */
ACT.add = () => {
  const ai = anyAI({ vision: true });
  openSheet(`${sheetHead('Add to your closet')}
  <div class="bigpick">
    <button class="bp press" data-act="camAdd"><span class="bpi">${ic('camera', 24, 2)}</span><b>Take photos</b><small>The front, then the back</small></button>
    <button class="bp press" data-act="pickAdd"><span class="bpi">${ic('image', 24, 2)}</span><b>Choose from Photos</b><small>Fronts and backs together</small></button>
  </div>
  <div class="menu" style="margin-top:10px">
    <button class="mrow press" data-act="pasteAdd"><span class="mi">${ic('paste', 22, 2)}</span><span><b>Paste a cut-out</b><small>iPhone: touch and hold the clothes in Photos › Copy</small></span></button>
    <button class="mrow press" data-act="buyCheck"><span class="mi hot">${ic('bag', 22, 2)}</span><span><b>Check before you buy</b><small>Photo in the shop: does it go with your clothes?</small></span></button>
  </div>
  <div class="tipbox"><span class="ti">${ic('bulb', 18, 2)}</span><div><b>Tip</b><p>${ai ? `Your AI (${esc(by(activeAI({ vision: true }) || S.settings.ai.order[0]))}) names each piece and its colour. ` : 'Connect a free AI in Profile and it names each piece for you. '}For the cleanest cut-out, lay clothes flat on a plain bed or floor in daylight. Shoes: one shoe, from the side. The back is optional: the 360° try-on shows it.</p></div></div>`, { kind: 'addmenu' });
};
const closeTop = () => { const t = topSheet(); if (t) t.close(); };
ACT.camAdd = async () => { closeTop(); const r = await camera({ mode: 'add' }); if (r) process(r.canvases, r.multi, { back: r.back, cam: !r.lib }); };
ACT.pickAdd = async () => { closeTop(); const files = await pickFiles(true); if (files.length) process(files, true); };
ACT.pasteAdd = async () => {
  closeTop();
  const blob = await pasteImage();
  if (blob) process([toCanvas(await loadImage(blob), 1800)], false);
};
ACT.buyCheck = async () => { closeTop(); const r = await camera({ mode: 'buy' }); if (r) buyFlow(r.canvases[0]); };

/* ---------- picking files ---------- */
const MANY = 24;                     // photos at once: 12 pieces with their backs
export function pickFiles(multiple, accept = 'image/*') {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept; inp.multiple = !!multiple;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    let done = false;
    inp.addEventListener('change', () => { done = true; const n = inp.files.length; res([...inp.files].slice(0, MANY)); inp.remove(); if (n > MANY) toast(`Took the first ${MANY} photos. Add the rest after these`, { ms: 5000 }); });
    inp.addEventListener('cancel', () => { done = true; res([]); inp.remove(); });
    // older browsers don't say when the picker was closed without a choice. (Newer ones do: no guessing, because an iPhone can take
    // many seconds to hand over a lot of photos after the picker closes)
    if (!('oncancel' in inp)) window.addEventListener('focus', () => setTimeout(() => { if (!done) { res([]); inp.remove(); } }, 4000), { once: true });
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

/* ---------- camera in the app ----------
 * Adding (mode 'add'): two buttons, Front and Back. After the front it moves to the back by itself; "Front only" skips it.
 * Modes 'front' and 'back' take one side again, 'buy' is the shop check. */
export function camera({ mode, onFallback, shoe }) {
  return new Promise(async res => {
    const add = mode === 'add';
    let multi = false, stream = null, facing = 'environment', closed = false, busy = false, side = 'front';
    const got = { front: null, back: null };
    const el = document.createElement('div');
    el.className = 'cam' + (add ? ' two' : '');
    el.innerHTML = `<video playsinline muted autoplay></video><img class="still hide" alt="">
      <div class="guide"></div><div class="flash"></div>
      <div class="top"><button data-c="close" aria-label="Close">${ic('x', 20, 2.4)}</button>
        ${add ? `<div class="mode"><button class="on" data-c="one">One piece</button><button data-c="multi">A few pieces</button></div>` : `<div class="mode"><button class="on" style="pointer-events:none">${shoe ? 'Other side of the shoe' : mode === 'back' ? 'Back of the piece' : mode === 'front' ? 'Front of the piece' : 'Check before you buy'}</button></div>`}
        <button data-c="flip" aria-label="Switch camera">${ic('flip', 19, 2.2)}</button></div>
      ${add ? `<div class="turnit" aria-hidden="true"><span>${glyph({ type: 'top', sub: 'tee', color: 'white' }, 74)}</span><b>Now turn it over</b></div>` : ''}
      <div class="hint" aria-live="polite"></div>
      ${add ? `<div class="slots"><button class="slot" data-c="front"><span class="th">1</span><b>Front</b></button><button class="slot" data-c="back"><span class="th">2</span><b>Back</b></button></div>` : ''}
      <div class="bar"><button class="side" data-c="lib" aria-label="Choose from Photos">${ic('image', 22, 2)}</button><button class="shutter" data-c="shoot" aria-label="Take photo"><span></span></button>${add ? `<button class="skip" data-c="skip">Front only</button>` : '<span></span>'}</div>`;
    document.body.appendChild(el);
    const video = $('video', el);
    const draw = () => {
      const back = side === 'back', again = !!got[side];
      $('.guide', el).classList.toggle('multi', multi);
      $('.hint', el).textContent = mode === 'buy' ? 'Fill the frame with the piece you’re thinking of buying'
        : shoe ? 'The same shoe, from its other side'
        : mode === 'back' ? 'Turn the piece over and fill the frame with its back'
        : mode === 'front' ? 'Fill the frame with the front of the piece'
        : again ? `Take the ${back ? 'back' : 'front'} again`
        : multi ? (back ? 'Turn each piece over where it is, then take the photo' : 'Lay up to 4 pieces apart from each other')
        : back ? 'Turn it over and take the back' : 'The front first, on a plain background. Shoes: one shoe, from the side';
      if (!add) return;
      for (const s of ['front', 'back']) {
        const b = $(`.slot[data-c="${s}"]`, el);
        b.classList.toggle('on', s === side);
        b.classList.toggle('done', !!got[s]);
        b.setAttribute('aria-pressed', String(s === side));
        $('b', b).textContent = (s === 'front' ? 'Front' : 'Back') + (multi ? 's' : '');
      }
      $('.skip', el).textContent = multi ? 'Fronts only' : 'Front only';
      el.classList.toggle('canskip', !!got.front && !got.back);
      $('.mode', el).classList.toggle('gone', !!(got.front || got.back));      // the photo is taken: no more switching
    };
    const finish = r => {
      if (closed) return;
      closed = true;
      if (stream) stream.getTracks().forEach(t => t.stop());
      el.style.transition = 'opacity .2s'; el.style.opacity = '0';
      setTimeout(() => el.remove(), 220);
      res(r);
    };
    const done = () => finish({ canvases: [got.front], back: got.back, multi });
    // adding: keep this side, then go to the other one; with both sides, on to the review
    const keep = c => {
      got[side] = c;
      const th = $(`.slot[data-c="${side}"] .th`, el);
      th.style.backgroundImage = `url(${fit(c, 160).toDataURL('image/jpeg', .7)})`; th.textContent = '';
      if (got.front && got.back) { side = ''; draw(); $('.hint', el).textContent = 'Front and back taken'; setTimeout(done, 450); return; }
      side = side === 'front' ? 'back' : 'front';
      draw();
      busy = false;
      if (side === 'back') { const t = $('.turnit', el); $('b', t).textContent = multi ? 'Now turn them over' : 'Now turn it over'; t.classList.remove('go'); void t.offsetWidth; t.classList.add('go'); }
    };
    // no camera in this browser: the iPhone's own camera screen
    async function fallback() {
      finish(null);
      const files = await pickFilesCapture();
      if (!files.length) return;
      const c = toCanvas(await loadImage(files[0]), 1800);
      if (onFallback) onFallback(c); else if (mode === 'buy') buyFlow(c); else process([c], false, { cam: true });
    }
    async function start() {
      if (stream) stream.getTracks().forEach(t => t.stop());
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
        if (closed) { stream.getTracks().forEach(t => t.stop()); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
      } catch (e) { fallback(); }
    }
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-c]');
      if (!b || (busy && b.dataset.c !== 'close')) return;
      const c = b.dataset.c;
      if (c === 'close') finish(null);
      if (c === 'one' || c === 'multi') {
        multi = c === 'multi';
        $$('.mode button', el).forEach(x => x.classList.toggle('on', x.dataset.c === c));
        draw();
      }
      if (c === 'front' || c === 'back') { side = c; draw(); }
      if (c === 'skip') done();
      if (c === 'flip') { facing = facing === 'environment' ? 'user' : 'environment'; start(); }
      if (c === 'lib') {
        const several = add && !got.front && !got.back && side === 'front';      // nothing taken yet: pick everything at once
        const files = await pickFiles(several);
        if (!files.length || closed) return;
        busy = true;
        if (several) { finish({ canvases: files, multi: true, lib: true }); return; }
        try { const pic = await openPhoto(files[0], 1800); if (add) keep(pic); else finish({ canvases: [pic], multi: false, lib: true }); }
        catch (err) { busy = false; toast('This photo couldn’t be opened'); }
      }
      if (c === 'shoot') {
        if (!video.videoWidth) { toast('Camera is starting…'); return; }
        busy = true;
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
        cv.getContext('2d', { willReadFrequently: true }).drawImage(video, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
        await sleep(120);
        if (closed) return;
        const shot = fit(cv, 1800);
        if (add) keep(shot); else finish({ canvases: [shot], multi: false });
      }
    });
    draw();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { fallback(); return; }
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
const validColor = c => COLOR[c] ? c : null, isSmall = t => !!t && (t.type === 'shoes' || t.type === 'accessory');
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
    side: t.side === 'back' ? 'back' : t.side === 'front' ? 'front' : '',
  };
}
function local(c, cut) {
  const col = mainColor(c, !cut);
  const g = guessFor('top', 'tee');
  return { name: '', type: 'top', sub: 'tee', color: col.key, pattern: 'solid', ...g, needsType: true };
}
/* a photo to work on: straight from the camera, or a file you picked (opened only when it's its turn, so many photos fit in memory) */
const openPhoto = async (p, max) => p instanceof HTMLCanvasElement ? (max < 1000 ? fit(p, max) : p) : toCanvas(await loadImage(p), max);
/* opt.back: the back, taken with the camera right after the front. Photos you picked are matched up by themselves. */
async function process(photos, multi, opt = {}) {
  const s = openSheet(`<div class="working"><span class="spin lg"></span><b>Finding your clothes…</b><p id="wkStep">${plural(photos.length + (opt.back ? 1 : 0), 'photo')}</p></div>`, { full: true, kind: 'review' });
  const step = t => { const e = $('#wkStep', s.el); if (e) e.textContent = t; };
  const ai = anyAI({ vision: true }), info = { byAI: '', aiErr: '', cam: !!opt.cam, paired: 0 };
  const see = async fn => { try { const r = await fn(); info.byAI = r.by; return r.items; } catch (e) { info.aiErr = e.message; return []; } };
  // which photos belong together
  let jobs = photos.map(f => ({ f }));
  if (opt.back) jobs = [{ f: photos[0], b: opt.back, told: true }];
  else if (photos.length > 1) {
    step('Matching fronts and backs…');
    await sleep(30);
    const ds = [], good = [];
    for (const f of photos) {
      if (!s.alive) return;
      try { ds.push(describe(await openPhoto(f, 420))); good.push(f); } catch (e) { toast('One photo couldn’t be opened'); }
      await sleep(0);
    }
    jobs = pairUp(ds, ai).map(x => ({ f: good[x.i], b: x.j === null ? null : good[x.j], sure: x.sure }));
  }
  const pieces = [];
  const add = (f, b, tags, from) => pieces.push({ id: uid(), ...f, b: b || null, from, ...tags });
  const named = (t, d) => clean(t, mainColor(d.canvas, !d.cut).key);
  // big photos are let go as soon as their piece is cut out (iPhones allow only so much picture memory)
  const letGo = c => { if (c && !pieces.some(p => [p, p.b].some(d => d && (d.canvas === c || d.photo === c)))) c.width = c.height = 0; };
  for (let n = 0; n < jobs.length; n++) {
    if (!s.alive) return;
    const j = jobs[n];
    step(jobs.length > 1 ? `Piece ${n + 1} of ${jobs.length}` : ai ? 'Asking your AI what’s in the photo…' : 'Removing the background…');
    await sleep(30);
    let cf, cb;
    try { cf = await openPhoto(j.f, 1800); cb = j.b ? await openPhoto(j.b, 1800) : null; } catch (e) { toast('One photo couldn’t be opened'); continue; }
    // two photos in one question: a few pieces turned over, or photos that look like the two sides of one piece
    if (cb && (multi || !j.told)) {
      const found = ai ? await see(async () => tagPair(await toBase64(cf), await toBase64(cb), !!j.told)) : [];
      if (!s.alive) return;
      step('Removing the background…');
      await sleep(20);
      const used = new Set();
      for (const t of found) {
        const second = /2/.test(String(t.photo ?? ''));
        if (second && j.told) continue;                                   // only seen from the back
        const fc = second ? cb : cf, bc = second ? cf : cb;
        const f = makeSide(fc, t.box_2d, undefined, isSmall(t)), back = Array.isArray(t.back_box_2d) && t.back_box_2d.length === 4;
        if (back) { used.add(bc); if (!j.told) info.paired++; }
        used.add(fc);
        add(f, back ? makeBack(bc, f, t.back_box_2d, null, isSmall(t)) : null, named(t, f), back ? null : second ? j.b : j.f);
        await sleep(0);
      }
      if (used.size) {                                                    // a photo the AI said nothing about is looked at on its own
        if (!j.told) for (const [c, src] of [[cf, j.f], [cb, j.b]]) if (!used.has(c)) jobs.splice(n + 1, 0, { f: src });
      } else if (!j.told && !j.sure) {                                    // no answer, and not clearly the same piece: two pieces
        jobs.splice(n + 1, 0, { f: j.f, quiet: true }, { f: j.b, quiet: true });
      } else {                                                            // no answer: your photos in order, front first
        if (!j.told) info.paired++;
        const f = makeSide(cf);
        add(f, makeBack(cb, f), local(f.canvas, f.cut));
      }
    } else {
      // one photo (with the camera: the front, and the back that came with it)
      const alpha = hasAlpha(cf), pic = alpha ? trimAlpha(cf) : cf;
      const found = ai && !j.quiet ? await see(async () => tagPhoto(await toBase64(pic), alpha ? false : multi)) : [];
      if (!s.alive) return;
      step('Removing the background…');
      await sleep(20);
      if (found.length) {
        for (const t of found.slice(0, multi && !alpha ? 4 : 1)) {
          const f = makeSide(pic, alpha ? null : t.box_2d, undefined, isSmall(t));
          add(f, cb ? makeBack(cb, f, null, t.box_2d, isSmall(t)) : null, named(t, f), cb ? null : j.f);
        }
      } else {
        const f = makeSide(pic);
        add(f, cb ? makeBack(cb, f) : null, local(f.canvas, f.cut), null);
      }
    }
    if (j.f !== cf) letGo(cf);
    if (cb && j.b !== cb) letGo(cb);
  }
  if (!s.alive) return;
  // a front and a back the AI named one by one: the same kind and colour, seen from different sides
  for (const p of [...pieces]) {
    if (p.b || !p.from || p.side !== 'front') continue;
    const q = pieces.find(o => o !== p && !o.b && o.from && o.from !== p.from && o.side === 'back' && o.type === p.type && o.sub === p.sub && o.color === p.color);
    if (q) { p.b = sideOf(q); pieces.splice(pieces.indexOf(q), 1); info.paired++; }
  }
  for (const p of pieces) { p.url = await previewURL(p); if (p.b) p.b.url = await previewURL(p.b); }
  review(s, pieces, info);
}
async function previewURL(d) {
  if (d.url) URL.revokeObjectURL(d.url);
  return URL.createObjectURL(await sideBlob(d, 600));
}

/* ---------- review: each piece with its front and back ---------- */
const SIDE = ['canvas', 'photo', 'cut', 'canCut', 'cutCanvas', 'url'];
const sideOf = p => Object.fromEntries(SIDE.map(k => [k, p[k]]));
const sideTile = (p, i, side, big) => {
  const d = side === 'back' ? p.b : p, name = side === 'back' ? 'Back' : 'Front';
  return `<div class="im sd press ${d.cut ? '' : 'ph'}" role="button" tabindex="0" data-act="rvSide" data-i="${i}" data-side="${side}" aria-label="${name} photo: change" style="--tint:${tintOf(p)}"><img src="${d.url}" alt=""><span class="sl">${name}</span>${big && d.canCut ? `<button class="bgr" data-act="rvBg" data-i="${i}" data-side="${side}">${d.cut ? 'Show original' : 'Cut out'}</button>` : ''}</div>`;
};
function reviewHTML(st) {
  const ps = st.pieces, one = ps.length === 1;
  if (!ps.length) return `${sheetHead('Nothing to add')}<p class="help">No clothes were found. Try again with the piece filling the photo.</p><div class="acts"><button class="btn" data-act="closeSheet">OK</button></div>`;
  return `${sheetHead(one ? 'Add this piece' : `Add ${ps.length} pieces`, st.byAI ? `Named by ${by(st.byAI)} · check and fix anything` : 'Pick what each piece is')}
  ${st.aiErr && !st.byAI ? `<div class="warnbox" style="margin-bottom:10px">${ic('info', 18, 2.2)}<div><b>The AI couldn’t help this time</b><p>${esc(st.aiErr.split('\n')[0])}</p></div></div>` : ''}
  ${st.paired ? `<div class="okbox">${ic('swap', 17, 2.2)}<span>${plural(st.paired, 'back')} matched. Wrong? Tap it to fix.</span></div>` : ''}
  <div class="rv">${ps.map((p, i) => `
    <div class="rvi ${one ? 'one' : ''}">
      <div class="sides">${sideTile(p, i, 'front', one)}${p.b ? sideTile(p, i, 'back', one) + `<button class="swp press" data-act="rvSwap" data-i="${i}" aria-label="Swap front and back">${ic('swap', 15, 2.4)}</button>`
        : p.type === 'accessory' ? '' : `<button class="sd addb press" data-act="rvBack" data-i="${i}"><span>${ic('plus', one ? 20 : 16, 2.4)}</span><b>${one ? 'Add the back' : 'Back'}</b>${one ? '<small>Optional</small>' : ''}</button>`}</div>
      <input class="nm" data-i="${i}" value="${esc(p.name)}" placeholder="Name, e.g. ${esc(colorOf(p.color).name)} ${esc(p.sub)}" maxlength="40">
      <div class="opts">
        <select data-rv="type" data-i="${i}" aria-label="Type">${TYPES.map(t => `<option value="${t.key}" ${t.key === p.type ? 'selected' : ''}>${t.one}</option>`).join('')}</select>
        <select data-rv="sub" data-i="${i}" aria-label="Kind">${TYPE[p.type].subs.map(x => `<option value="${x}" ${x === p.sub ? 'selected' : ''}>${x[0].toUpperCase() + x.slice(1)}</option>`).join('')}</select>
        <select data-rv="color" data-i="${i}" aria-label="Colour">${COLORS.map(c => `<option value="${c.key}" ${c.key === p.color ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
      </div>
      <div class="lnk">
        <button class="rm" data-act="rvEdit" data-i="${i}">${ic('edit', 14, 2)}More details</button>
        <button class="rm" data-act="rvRemove" data-i="${i}">${ic('x', 14, 2.4)}Remove</button>
      </div>
      ${p.needsType ? '<p class="help">Check the type: Kashkha guessed it.</p>' : p.b && !p.from && st.cam && p.side === 'back' ? `<p class="help">Your first photo looks like the back. Tap ${ic('swap', 13, 2.4)} to swap them.</p>` : ''}
    </div>`).join('')}</div>
  <div class="acts"><button class="btn press" data-act="rvSave">${ic('check', 20, 2.6)}${one ? 'Add to closet' : `Add ${ps.length} pieces`}</button></div>
  <div class="tlinks">${st.cam ? `<button data-act="rvSaveNext">${ic('plus', 15, 2.4)}Add, then the next piece</button>` : ''}<button data-act="camAgain">${ic('camera', 15, 2)}${st.cam ? 'Start again' : 'Take another photo'}</button></div>`;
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
    if (t.dataset.rv === 'type') { p.type = t.value; p.sub = TYPE[p.type].subs[0]; Object.assign(p, guessFor(p.type, p.sub)); p.needsType = false; redraw(s); smallCut(s, p); }
    else if (t.dataset.rv === 'sub') { p.sub = t.value; Object.assign(p, guessFor(p.type, p.sub)); p.needsType = false; }
    else if (t.dataset.rv === 'color') { p.color = t.value; redraw(s); }
  });
  s.el.addEventListener('input', e => { const t = e.target; if (t.classList.contains('nm')) s.rv.pieces[+t.dataset.i].name = t.value; });
  const prevClose = s.onClose;
  s.onClose = () => { for (const p of s.rv.pieces) for (const d of [p, p.b]) if (d && d.url) URL.revokeObjectURL(d.url); prevClose && prevClose(); };
}
/* now it's known to be shoes or an accessory: something small in the photo can be cut out after all */
async function smallCut(s, p) {
  if (!isSmall(p) || p.cut || p.canCut || !p.photo) return;
  await sleep(30);
  const d = makeSide(p.photo, null, undefined, true); if (!d.cut || !s.alive || p.cut) return;
  const b = p.b && !p.b.cut && p.b.photo ? makeBack(p.b.photo, d, null, null, true) : null;
  Object.assign(p, d); p.color = mainColor(p.canvas, false).key; p.url = await previewURL(p); if (b && b.cut) { Object.assign(p.b, b); p.b.url = await previewURL(p.b); }
  if (s.alive) redraw(s);
}
function redraw(s) { const y = s.el.scrollTop; s.el.innerHTML = '<div class="grab"></div>' + reviewHTML(s.rv); s.el.scrollTop = y; }
const rvSheet = () => { const t = topSheet(); return t && t.rv ? t : null; };
async function flipBg(d) {
  if (!d.canCut) return;
  if (d.cut) { d.cutCanvas = d.canvas; d.canvas = d.photo; d.cut = false; }
  else { d.canvas = d.cutCanvas || autoCutout(d.photo, { small: true }).canvas; d.cut = true; }
  d.url = await previewURL(d);
}
ACT.rvBg = async el => {
  const s = rvSheet(); if (!s) return;
  const p = s.rv.pieces[+el.dataset.i];
  await flipBg(el.dataset.side === 'back' ? p.b : p);
  redraw(s);
};
function swapSides(p) { const f = sideOf(p); Object.assign(p, sideOf(p.b)); p.b = f; p.side = 'front'; }
ACT.rvSwap = el => { const s = rvSheet(); if (!s) return; const p = s.rv.pieces[+el.dataset.i]; if (p && p.b) { swapSides(p); redraw(s); } };
/* a new photo of one side, for a piece in the review */
async function setSide(s, p, side, c) {
  if (!s.alive) return;
  toast('Removing the background…');
  await sleep(40);
  const d = side === 'back' ? makeBack(c, p, null, null, isSmall(p)) : makeSide(c, null, undefined, isSmall(p));
  d.url = await previewURL(d);
  const old = side === 'back' ? p.b : p;
  if (old && old.url) URL.revokeObjectURL(old.url);
  if (side === 'back') p.b = d; else { p.cutCanvas = null; Object.assign(p, d); p.side = 'front'; }
  redraw(s);
}
async function shootSide(s, p, side) {
  const use = c => setSide(s, p, side, c);
  const r = await camera({ mode: side, onFallback: use });
  if (r && r.canvases && r.canvases[0]) await use(r.canvases[0]);
}
async function pickSide(s, p, side) {
  const files = await pickFiles(false);
  if (!files.length) return;
  let c;
  try { c = await openPhoto(files[0], 1800); } catch (e) { toast('This photo couldn’t be opened'); return; }
  await setSide(s, p, side, c);
}
/* + Back: straight to the camera; with other photos in this review, one of them may be the back */
ACT.rvBack = el => {
  const s = rvSheet(); if (!s) return;
  const p = s.rv.pieces[+el.dataset.i], others = s.rv.pieces.filter(q => q !== p && !q.b);
  if (!others.length) { shootSide(s, p, 'back'); return; }
  const t = openSheet(`${sheetHead('Add the back', p.name)}
  <div class="bigpick">
    <button class="bp press" data-act="sdShoot"><span class="bpi">${ic('camera', 24, 2)}</span><b>Take a photo</b><small>Turn it over</small></button>
    <button class="bp press" data-act="sdPick"><span class="bpi">${ic('image', 24, 2)}</span><b>Choose from Photos</b><small>A photo of its back</small></button>
  </div>
  <div class="h3">Or is it one of these?</div>
  <div class="pks">${others.map(q => `<button class="pk press" data-act="sdJoin" data-id="${esc(q.id)}" style="--tint:${tintOf(q)}" aria-label="${esc(q.name || 'This photo')}"><img src="${q.url}" alt=""></button>`).join('')}</div>`, { kind: 'side' });
  t.at = { s, p, side: 'back' };
};
/* tap a picture: change that side */
ACT.rvSide = el => {
  const s = rvSheet(); if (!s) return;
  const side = el.dataset.side, back = side === 'back', p = s.rv.pieces[+el.dataset.i], d = back ? p.b : p;
  const row = (act, icon, t, sub) => `<button class="mrow press" data-act="${act}"><span class="mi">${ic(icon, 20, 2)}</span><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  const t = openSheet(`${sheetHead(back ? 'Back photo' : 'Front photo', p.name)}
  <div class="hero ${d.cut ? '' : 'photo'}" style="--tint:${tintOf(p)};height:230px"><img src="${d.url}" alt=""></div>
  <div class="menu" style="margin-top:12px">
    ${row('sdShoot', 'camera', 'Take it again')}
    ${row('sdPick', 'image', 'Choose from Photos')}
    ${p.b ? row('sdSwap', 'swap', 'Swap front and back', 'If they’re the wrong way round') : ''}
    ${d.canCut ? row('sdBg', 'wand', d.cut ? 'Show the original background' : 'Remove the background') : ''}
    ${back ? row('sdSplit', 'closet', 'Not the same piece', 'Add it as a piece of its own') + row('sdDrop', 'trash', 'Remove the back') : ''}
  </div>`, { kind: 'side' });
  t.at = { s, p, side };
};
const atSide = () => { const t = topSheet(); if (!t || !t.at) return null; t.close(); return t.at; };
ACT.sdShoot = () => { const a = atSide(); if (a) shootSide(a.s, a.p, a.side); };
ACT.sdPick = () => { const a = atSide(); if (a) pickSide(a.s, a.p, a.side); };
ACT.sdSwap = () => { const a = atSide(); if (a && a.p.b) { swapSides(a.p); redraw(a.s); } };
ACT.sdBg = async () => { const a = atSide(); if (!a) return; await flipBg(a.side === 'back' ? a.p.b : a.p); redraw(a.s); };
ACT.sdDrop = () => { const a = atSide(); if (!a || !a.p.b) return; if (a.p.b.url) URL.revokeObjectURL(a.p.b.url); a.p.b = null; redraw(a.s); };
ACT.sdSplit = () => {
  const a = atSide(); if (!a || !a.p.b) return;
  const { p, s } = a, d = p.b, ps = s.rv.pieces;
  p.b = null;
  ps.splice(ps.indexOf(p) + 1, 0, { ...p, id: uid(), ...d, b: null, name: '', price: 0, side: '', color: mainColor(d.canvas, !d.cut).key });
  s.rv.paired = Math.max(0, (s.rv.paired || 0) - 1);
  redraw(s);
};
ACT.sdJoin = el => {
  const a = atSide(); if (!a) return;
  const ps = a.s.rv.pieces, q = ps.find(x => x.id === el.dataset.id);
  if (!q || q === a.p) return;
  a.p.b = sideOf(q); ps.splice(ps.indexOf(q), 1);
  redraw(a.s);
};
ACT.rvRemove = el => { const s = rvSheet(); if (!s) return; const p = s.rv.pieces.splice(+el.dataset.i, 1)[0]; for (const d of [p, p && p.b]) if (d && d.url) URL.revokeObjectURL(d.url); redraw(s); };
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
async function saveReview(el) {
  const s = rvSheet(); if (!s || s.saving) return false;
  s.saving = true;
  el.disabled = true;
  const main = $('[data-act="rvSave"]', s.el);
  main.disabled = true;
  main.innerHTML = '<span class="spin" style="border-color:rgba(255,255,255,.3);border-top-color:currentColor"></span>Saving…';
  let n = 0;
  try {
    for (const p of [...s.rv.pieces]) {
      const img = await putBlob(await sideBlob(p, 1000));
      const back = p.b ? { back: await putBlob(await sideBlob(p.b, 900)), backCut: !!p.b.cut } : {};
      await saveItem({
        id: uid(), name: (p.name || '').trim() || `${colorOf(p.color).name} ${p.sub}`, type: p.type, sub: p.sub, color: p.color, pattern: p.pattern || 'solid',
        formality: p.formality, warmth: p.warmth, cut: !!p.cut, img, ...back, price: p.price || 0, wearCount: 0, lastWorn: '', laundry: false, created: Date.now() + n,
      });
      n++;
      p.saved = true;
    }
  } catch (e) {
    console.error(e);
    s.rv.pieces = s.rv.pieces.filter(p => !p.saved);        // the ones already in the closet aren't added twice
    s.saving = false; redraw(s);
    toast('Couldn’t save. Your iPhone may be out of space');
    return false;
  }
  await warmImages();
  s.close();
  app.render({ same: app.ui.tab !== 'today' });
  toast(n === 1 ? 'Added to your closet' : `${n} pieces added to your closet`);
  return true;
}
ACT.rvSave = el => saveReview(el);
ACT.rvSaveNext = async el => { if (await saveReview(el)) { await sleep(300); ACT.camAdd(); } };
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
