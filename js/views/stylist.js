/* Kashkha · Stylist: chat with your AI stylist about your own clothes */
import { $, esc, ic, ACT, toast, confirmSheet, dayKey } from '../util.js';
import { S, addMsg, saveMsg, clearChat, putBlob, blobURL, cachedURL, logWear, saveLook, deleteLook, savedLook, wornOn, itemById } from '../store.js';
import { fromIds, rescore, context, variant, generate, diverse, lookName, why, missingBasics } from '../engine.js';
import { stylistReply, anyAI, activeAI, usage, PROVIDERS } from '../ai.js';
import { loadImage, toCanvas, toBase64, fit, toBlob } from '../images.js';
import { tintOf, isCut, img, by } from '../ui.js';
import { pickFiles } from './add.js';
import { T, defaultOcc, resetToday } from './today.js';
import { app } from '../app.js';

const C = { busy: false, att: null, draft: '' };
const V = { on: false, rec: null, stream: null, chunks: [], t0: 0, timer: 0, raf: 0, ac: null };
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const recHTML = () => `<button class="cbtn press" data-act="recCancel" aria-label="Cancel">${ic('trash', 18, 2)}</button><span class="recdot"></span><span class="rect" id="recT">${mmss((Date.now() - V.t0) / 1000)}</span>
      <span class="wave" id="recW">${'<i></i>'.repeat(26)}</span><button class="cbtn send press" data-act="recSend" aria-label="Send voice message">${ic('up', 18, 2.6)}</button>`;
const DEFAULT_CHIPS = ['What should I wear tonight?', 'Dinner, smart casual', 'Warmer', 'More formal', 'Other shoes'];
const LOCAL = { Warmer: 'warmer', 'More formal': 'formal', 'More relaxed': 'casual', 'Other shoes': 'shoes' };

function status() {
  const p = activeAI();
  if (!anyAI()) return '<small><i style="background:var(--text3)"></i>Not connected</small>';
  if (!p) return '<small><i style="background:#E5484D"></i>Free limits used up for today</small>';
  const u = usage(p);
  return `<small><i></i>${esc(PROVIDERS[p].name)} · ${PROVIDERS[p].free ? `${u.left} of ${u.limit} left today` : 'paid'}</small>`;
}
function lookCard(m) {
  const l = fromIds(m.look.ids);
  if (!l) return '';
  const ps = [l.outer, l.top, l.bottom, l.shoes].filter(Boolean).slice(0, 4);
  const sv = savedLook(l.ids);
  const worn = wornOn(dayKey()) && fromIds(wornOn(dayKey()).items) && fromIds(wornOn(dayKey()).items).key === l.key;
  return `<div class="clook">
    <div class="ch"><b>${esc(m.look.name || lookName(l))}</b><span class="pill ok">${rescore(l, context(T.occ || defaultOcc(), T.wx)).score}%</span></div>
    <div class="cg">${ps.map(p => `<span class="${isCut(p) ? '' : 'ph'}" style="--tint:${tintOf(p)}" data-act="openItem" data-id="${esc(p.id)}">${img(p)}</span>`).join('')}</div>
    ${m.look.why ? `<p class="help" style="margin-top:8px">${esc(m.look.why)}</p>` : ''}
    <div class="ca">
      <button class="btn ${worn ? 'sec' : ''} press" data-act="chWear" data-id="${m.id}">${worn ? ic('check', 16, 2.6) + 'Wearing' : 'Wear it'}</button>
      <button class="btn sec sq press ${sv ? 'on-heart' : ''}" style="width:40px" data-act="chSave" data-id="${m.id}" aria-label="Save">${ic('heart', 17, 2)}</button>
      <button class="btn sec press" data-act="chip" data-t="Another one">Another</button>
    </div></div>`;
}
function msgHTML(m) {
  const url = m.img ? cachedURL(m.img) : '';
  if (m.role === 'me') return `<div class="msg me" dir="auto">${url ? `<img src="${url}" alt="">` : ''}${m.voice ? `<span class="vtag">${ic('mic', 15, 2.2)}${m.text ? '' : `Voice message · ${mmss(m.voice)}`}</span>` : ''}${esc(m.text)}</div>`;
  return `<div class="msg ai ${m.err ? 'err' : ''}" dir="auto">${esc(m.text)}${(m.sources || []).length ? m.sources.slice(0, 3).map(s => `<a class="src" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>`).join('') : ''}</div>${m.look ? lookCard(m) : ''}`;
}
function welcome() {
  const name = S.settings.name ? ', ' + esc(S.settings.name) : '';
  if (!anyAI()) return `<div class="msg ai">Hi${name}! I’m Kash, your stylist. Connect a free AI and I’ll chat about your clothes: where you’re going, what goes with what, what to buy.\n\nThe quick buttons below already work without it.</div>
    <div class="clook" style="width:100%"><b style="font:800 17px Bricolage">Connect a free AI</b><p class="help">Gemini is free. Takes 2 minutes.</p><div class="ca"><button class="btn press" data-act="profile" data-to="ai">Set up AI</button></div></div>`;
  return `<div class="msg ai">Hi${name}! I’m Kash. Tell me where you’re going and I’ll dress you from your own closet. You can also send me a photo of something you want to buy.</div>`;
}
export function render() {
  const chips = (S.chat.length && S.chat[S.chat.length - 1].chips && S.chat[S.chat.length - 1].chips.length) ? [...S.chat[S.chat.length - 1].chips, 'Warmer', 'Other shoes'] : DEFAULT_CHIPS;
  return `<div class="chat-h">
    <div class="av"><span>k</span></div>
    <button class="t" data-act="profile" data-to="ai" style="text-align:left"><b>Kash · Your AI stylist</b>${status()}</button>
    ${S.chat.length ? `<button class="ibtn press" data-act="chClear" aria-label="Clear chat">${ic('trash', 17, 2)}</button>` : ''}
  </div>
  <div class="msgs" id="msgs">${welcome()}${S.chat.map(msgHTML).join('')}${C.busy ? '<div class="typing" id="typing"><i></i><i></i><i></i></div>' : ''}</div>
  <div class="dock">
    <div class="qchips">${[...new Set(chips)].slice(0, 6).map(c => `<button class="press" data-act="chip" data-t="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="composer ${V.on ? 'rec' : C.draft.trim() || C.att ? 'has-text' : ''}" id="composer">${V.on ? recHTML() : `
      ${C.att ? `<span class="att"><img src="${C.att.url}" alt=""><button data-act="chUnattach" aria-label="Remove photo">${ic('x', 10, 3)}</button></span>` : `<button class="cbtn" data-act="chAttach" aria-label="Add a photo">${ic('camera', 20, 2)}</button>`}
      <textarea id="chIn" rows="1" dir="auto" placeholder="Ask Kash…" enterkeyhint="send">${esc(C.draft)}</textarea>
      <button class="cbtn send mic press" data-act="chMic" aria-label="Voice message">${ic('mic', 20, 2.2)}</button>
      <button class="cbtn send press" data-act="chSend" aria-label="Send">${ic('up', 18, 2.6)}</button>`}
    </div>
  </div>`;
}
export async function mount(el) {
  // pictures you sent: load once, then draw again
  const missing = S.chat.filter(m => m.img && !cachedURL(m.img));
  if (missing.length) { await Promise.all(missing.map(m => blobURL(m.img))); if (app.ui.tab === 'stylist' && !app.ui.sub) { app.render({ same: true }); return; } }
  const ta = $('#chIn', el);
  if (!ta) { keyboardAware($('.dock', el)); return; }      // recording a voice message
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', () => { C.draft = ta.value; grow(); const c = $('#composer', el); if (c) c.classList.toggle('has-text', !!(ta.value.trim() || C.att)); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); ACT.chSend(); } });
  grow();
  requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
  keyboardAware($('.dock', el));
}
function keyboardAware(dock) {
  const vv = window.visualViewport;
  if (!vv || !dock) return;
  const bar = document.getElementById('tabbar');
  const fit = () => {
    if (!document.body.contains(dock)) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); bar.style.display = ''; return; }
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    if (kb > 80) { dock.style.bottom = kb + 'px'; bar.style.display = 'none'; }
    else { dock.style.bottom = ''; bar.style.display = ''; }
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
}
const rerender = () => { app.render({ same: true }); requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })); };

function currentLook() {
  for (let i = S.chat.length - 1; i >= 0; i--) if (S.chat[i].look) { const l = fromIds(S.chat[i].look.ids); if (l) return l; }
  return T.look || null;
}
async function localReply(text) {
  const kind = LOCAL[text];
  const ctx = context(T.occ || defaultOcc(), T.wx);
  if (missingBasics().length) return { text: 'Add at least a top, a bottom and shoes first, then I can put looks together.' };
  let base = currentLook();
  if (!base) { base = generate(ctx, { limit: 1 })[0]; }
  let l = null, intro = '';
  if (kind) {
    l = base && variant(base, kind, ctx);
    intro = { warmer: 'A warmer take:', formal: 'Dressed up a notch:', casual: 'More relaxed:', shoes: 'Same look, other shoes:' }[kind];
  } else {
    const list = diverse(generate(ctx, { limit: 120 }), 12).filter(x => !base || x.key !== base.key);
    l = list[Math.floor(Math.random() * Math.min(5, list.length))];
    intro = 'How about this:';
  }
  if (!l) return { text: 'That’s the best your closet can do for that right now.' };
  return { text: intro, look: { ids: l.ids, name: lookName(l), why: why(l, ctx) }, by: 'local' };
}
async function send(text, voice) {
  text = (text || '').trim();
  if ((!text && !C.att && !voice) || C.busy || (V.on && !voice)) return;      // a quick button can't jump in while you record
  const att = C.att;
  C.att = null; C.draft = '';
  let imgId = '', b64 = '';
  if (att) { imgId = await putBlob(att.blob); b64 = await toBase64(att.canvas, 1024); URL.revokeObjectURL(att.url); }
  const mine = await addMsg(voice ? { role: 'me', text: '', voice: voice.secs } : { role: 'me', text: text || 'What do you think of this?', img: imgId });
  C.busy = true;
  rerender();
  let reply;
  const quick = !voice && (LOCAL[text] || text === 'Another one' || text === 'Surprise me');
  try {
    if (!anyAI()) {
      reply = quick ? await localReply(text) : { text: 'I need an AI to understand messages. Connect a free one in Profile › AI. The quick buttons below work without it.', chips: ['Warmer', 'More formal', 'Other shoes'] };
    } else {
      // the AI sees which clothes were in the looks it suggested before
      const hist = S.chat.map(m => m.role === 'ai' && m.look ? { ...m, text: `${m.text}\n(Outfit: ${m.look.ids.map(id => (itemById(id) || {}).name).filter(Boolean).join(', ')})` } : m);
      const tl = T.look ? [T.look.outer, T.look.top, T.look.bottom, T.look.shoes].filter(Boolean).map(p => p.name).join(', ') : '';
      const r = await stylistReply(hist, S.items, { wx: T.wx, occasion: T.occ || defaultOcc(), today: tl }, b64, voice && voice.audio);
      reply = { text: r.reply || 'Here you go.', look: r.look, chips: r.chips, by: r.by };
      if (voice && r.heard) { mine.text = r.heard; await saveMsg(mine); }
    }
  } catch (e) {
    const local = quick ? await localReply(text) : null;
    reply = local || { text: (e.fails ? 'Your AIs can’t answer right now:\n' + e.fails.join('\n') : e.message), err: true };
  }
  await addMsg({ role: 'ai', ...reply });
  C.busy = false;
  if (app.ui.tab === 'stylist' && !app.ui.sub) rerender();
  else toast('Kash replied', { action: () => app.go('stylist'), label: 'Open' });
}
ACT.chSend = () => { const ta = $('#chIn'); send(ta ? ta.value : C.draft); };

/* ---------- voice messages: Gemini hears them (one request, like a typed message) ---------- */
ACT.chMic = async () => {
  if (V.on || V.starting || C.busy) return;
  if (!anyAI()) { toast('Voice messages need a free AI: set up Gemini in Profile › AI'); return; }
  if (!anyAI({ audio: true })) { toast('Voice messages need Gemini (free). Claude can’t hear audio'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('This phone can’t record here. Use the mic on your keyboard'); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  let ac = null;
  try { ac = AC ? new AC() : null; } catch (e) { ac = null; }       // made during your tap, so the iPhone lets it run
  const closeAC = () => { try { ac && ac.close(); } catch (e) { /* closed */ } };
  V.starting = true;
  try { V.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) {
    V.starting = false; closeAC();
    toast(e && e.name === 'NotAllowedError' ? 'Allow the microphone for Kashkha when your iPhone asks (or in Settings › Apps › Safari › Microphone)' : 'Couldn’t start the microphone. Use the mic on your keyboard');
    return;
  }
  V.starting = false;
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
  try { V.rec = new MediaRecorder(V.stream, type ? { mimeType: type } : undefined); }
  catch (e) { V.stream.getTracks().forEach(t => t.stop()); closeAC(); toast('This phone can’t record here. Use the mic on your keyboard'); return; }
  V.chunks = []; V.on = true; V.t0 = Date.now(); V.ac = ac;
  V.rec.ondataavailable = e => { if (e.data && e.data.size) V.chunks.push(e.data); };
  V.rec.start();
  document.addEventListener('visibilitychange', onHide);
  if (navigator.vibrate) navigator.vibrate(10);
  const box = $('#composer');
  if (box) { box.className = 'composer rec'; box.innerHTML = recHTML(); }
  // the bars move with your voice
  try {
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const an = ac.createAnalyser(); an.fftSize = 256;
    ac.createMediaStreamSource(V.stream).connect(an);
    const data = new Uint8Array(an.fftSize), hist = new Array(26).fill(0);
    let peak = 0, last = performance.now();
    const tick = () => {
      if (!V.on) return;
      an.getByteTimeDomainData(data);
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      if (performance.now() - last >= 50) {
        last = performance.now();
        hist.push(Math.min(1, peak / 60)); hist.shift(); peak = 0;
        document.querySelectorAll('#recW i').forEach((b, i) => { b.style.height = (4 + hist[i] * 22) + 'px'; });
      }
      V.raf = requestAnimationFrame(tick);
    };
    tick();
  } catch (e) { /* no bars: fine */ }
  V.timer = setInterval(() => {
    const s = (Date.now() - V.t0) / 1000, t = $('#recT');
    if (t) t.textContent = mmss(s);
    if (s >= 60) stopRec(true);              // a minute at most
    if (!$('#recT')) stopRec(false);          // you left the chat
  }, 200);
};
ACT.recSend = () => stopRec(true);
ACT.recCancel = () => stopRec(false);
const onHide = () => { if (document.hidden) stopRec(false); };      // you left the app while recording: nothing is sent
const inChat = () => app.ui.tab === 'stylist' && !app.ui.sub;
async function stopRec(go) {
  if (!V.on) return;
  V.on = false;
  clearInterval(V.timer); cancelAnimationFrame(V.raf);
  document.removeEventListener('visibilitychange', onHide);
  const secs = (Date.now() - V.t0) / 1000;
  await new Promise(res => { V.rec.onstop = res; try { V.rec.stop(); } catch (e) { res(); } });
  V.stream.getTracks().forEach(t => t.stop());
  try { V.ac && V.ac.close(); } catch (e) { /* closed */ }
  const blob = new Blob(V.chunks, { type: (V.rec.mimeType || 'audio/mp4') });
  V.rec = null; V.stream = null; V.ac = null; V.chunks = [];
  if (!go) { if (inChat()) app.render({ same: true }); return; }
  if (secs < .8 || !blob.size) { toast('Too short. Tap the mic, say your message, then tap send'); if (inChat()) app.render({ same: true }); return; }
  const audio = await toWav(blob);
  send('', { secs, audio });
}
/* the recording as a small WAV (16 kHz, mono): a format Gemini always takes */
async function toWav(blob) {
  const buf = await blob.arrayBuffer();
  const b64 = ab => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.readAsDataURL(new Blob([ab])); });
  try {
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
    const audio = await new Promise((res, rej) => { const p = ac.decodeAudioData(buf.slice(0), res, rej); if (p && p.then) p.then(res, rej); });
    try { ac.close(); } catch (e) { /* closed */ }
    const rate = 16000, len = Math.max(1, Math.ceil(audio.duration * rate));
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, off = new OAC(1, len, rate);
    const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
    const out = await new Promise((res, rej) => { off.oncomplete = e => res(e.renderedBuffer); const p = off.startRendering(); if (p && p.then) p.then(res, rej); });
    const d = out.getChannelData(0), wav = new ArrayBuffer(44 + d.length * 2), v = new DataView(wav);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + d.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, d.length * 2, true);
    for (let i = 0; i < d.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 0x7FFF, true);
    return { b64: await b64(wav), mime: 'audio/wav' };
  } catch (e) {
    return { b64: await b64(buf), mime: (blob.type || 'audio/mp4').split(';')[0] };
  }
}
ACT.chip = el => send(el.dataset.t);
ACT.chAttach = async () => {
  const files = await pickFiles(false);
  if (!files.length) return;
  const c = fit(toCanvas(await loadImage(files[0]), 1400), 1400);
  const blob = await toBlob(c, 'image/jpeg', .85);
  C.att = { canvas: c, blob, url: URL.createObjectURL(blob) };
  const ta = $('#chIn'); if (ta) C.draft = ta.value;
  app.render({ same: true });
};
ACT.chUnattach = () => { if (C.att) URL.revokeObjectURL(C.att.url); C.att = null; app.render({ same: true }); };
ACT.chClear = async () => {
  if (!await confirmSheet('Clear the chat?', 'Your clothes and looks stay.', 'Clear', true)) return;
  await clearChat();
  app.render({ same: true });
};
ACT.chWear = async el => {
  const m = S.chat.find(x => x.id === el.dataset.id);
  const l = m && fromIds(m.look.ids);
  if (!l) return;
  await logWear(l.ids, { occasion: T.occ || defaultOcc(), name: m.look.name || lookName(l), why: m.look.why || '', by: m.by });
  resetToday(); T.look = null;
  app.render({ same: true });
  toast('Logged for today');
};
ACT.chSave = async el => {
  const m = S.chat.find(x => x.id === el.dataset.id);
  const l = m && fromIds(m.look.ids);
  if (!l) return;
  const s = savedLook(l.ids);
  if (s) { await deleteLook(s.id, true); toast('Removed from saved'); }
  else { await saveLook({ items: l.ids, name: m.look.name || lookName(l), why: m.look.why || '', occasion: T.occ || defaultOcc(), rating: 1 }); toast('Saved to your looks'); }
  app.render({ same: true });
};
