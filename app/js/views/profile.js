/* Kashkha · Profile: your style, theme, AI keys and limits, weather, deals, data, updates */
import { $, esc, ic, ACT, toast, confirmSheet, plural, on } from '../util.js';
import { S, saveSettings, exportAll, importAll, eraseAll, blobURL, delBlob, warmImages, BRANDS, COUNTRIES } from '../store.js';
export { BRANDS, COUNTRIES };
import { allLooks } from '../engine.js';
import { COLORS } from '../palette.js';
import { PROVIDERS, usage, conf, test, timeOf, geminiModels, bestGemini, bestLite, saveAI } from '../ai.js';
import { pickFiles } from './add.js';
import { download } from './look.js';
import { resetToday } from './today.js';
import { app, applyTheme, VERSION, LOOKS } from '../app.js';
import { hasPin, askPin, createPin } from './pin.js';

export const VIBES = ['Minimal', 'Smart casual', 'Classic', 'Streetwear', 'Sporty', 'Bold colour'];
const P = { open: {}, testing: {}, testMsg: {} };

const swatches = (sel, act) => `<div class="swatches">${COLORS.filter(c => c.key !== 'multi').map(c => `<button class="swc ${sel.includes(c.key) ? 'on' : ''}" style="background:${c.hex}" data-act="${act}" data-v="${c.key}" aria-label="${c.name}" title="${c.name}"></button>`).join('')}</div>`;
const section = (title, inner, id = '') => `<div class="h3"${id ? ` id="${id}"` : ''}>${title}</div>${inner}`;

const pretty = m => !m ? 'None' : m === 'gemini-helium' ? 'Helium' : m === 'gemini-flash-lite-latest' ? 'Flash-Lite' : m === 'gemini-flash-latest' ? 'Flash' : m.replace(/^gemini-/, '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).replace('Flash Lite', 'Flash-Lite');
function meterHTML(u, extra = '') {
  const pct = Math.round(100 * u.left / u.limit);
  return `<div class="meter"><i class="${pct < 20 ? 'low' : pct < 50 ? 'mid' : ''}" style="width:${pct}%"></i></div><div class="meta"><span><b style="color:var(--text)">${u.left}</b> of ${u.limit} free left${extra}</span><span>${u.fullUntil ? 'full until ' + timeOf(u.fullUntil) : u.resetAt ? 'resets ' + timeOf(u.resetAt) : ''}</span></div>`;
}
function liteHTML() {
  const g = S.settings.ai.gemini;
  if (!g.backup) return '<p class="help">No backup model: when the main one is full, the next AI in your list is used.</p>';
  const lu = usage('gemini-lite');
  return `<div class="meta" style="margin-top:12px"><span><b style="color:var(--text)">Backup: ${esc(pretty(g.backup))}</b></span><span>used when ${esc(pretty(g.model))} is full</span></div>${meterHTML(lu)}`;
}
function aiCard(p, i, n) {
  const cfg = S.settings.ai[p], Pr = PROVIDERS[p], u = usage(p), open = P.open[p];
  const liteOK = p === 'gemini' && cfg.backup && !usage('gemini-lite').full;
  const pill = !cfg.key ? '<span class="pill off">Not set</span>'
    : u.fullUntil && liteOK ? '<span class="pill ok">Using Flash-Lite</span>'
    : u.fullUntil ? `<span class="pill warn">Full until ${timeOf(u.fullUntil)}</span>`
      : u.err && u.err !== 'full' ? `<span class="pill warn">${u.errKind === 'auth' ? 'Check key' : u.errKind === 'model' ? 'Pick a model' : u.errKind === 'network' ? 'Can’t reach' : 'Try again'}</span>`
        : Pr.free && u.left === 0 ? '<span class="pill warn">Your daily limit</span>' : '<span class="pill ok">Ready</span>';
  const meter = Pr.free
    ? (p === 'gemini' ? `<div class="meta" style="margin-top:8px"><span><b style="color:var(--text)">Main: ${esc(pretty(cfg.model))}</b></span></div>` : '') + meterHTML(u) + (p === 'gemini' ? liteHTML() : '')
    : `<div class="meta"><span>Paid per use · ${plural(u.used, 'request')} today</span><span>${u.total ? plural(u.total, 'request') + ' in all' : ''}</span></div>`;
  const models = p === 'gemini' && S.cache.geminiModels && S.cache.geminiModels.length ? [...new Set([cfg.model, ...S.cache.geminiModels])] : [...new Set([cfg.model, ...Pr.models])];
  return `<div class="ai-card" id="ai-${p}">
    <div class="top"><span class="ai-logo" style="background:${Pr.color}">${Pr.letter}</span>
      <div style="flex:1;min-width:0"><b style="font-size:15px">${Pr.name}</b> ${pill}<div class="sub-t" style="font-size:12px">${Pr.free ? 'Free' : 'Paid'} · ${esc(Pr.by)}${i === 0 ? ' · used first' : ''}</div></div>
      <div class="order-btns"><button data-act="aiUp" data-p="${p}" ${i === 0 ? 'disabled style="opacity:.3"' : ''} aria-label="Move up">${ic('up', 15, 2.4)}</button><button data-act="aiDown" data-p="${p}" ${i === n - 1 ? 'disabled style="opacity:.3"' : ''} aria-label="Move down">${ic('down', 15, 2.4)}</button></div></div>
    ${cfg.key ? meter : ''}
    ${u.err && u.err !== 'full' && cfg.key ? `<p class="help" style="color:var(--warn)">${esc(u.err)}</p>` : ''}
    ${!(open || !cfg.key) && P.testMsg[p] && P.testMsg[p].ok && P.testMsg[p].msg !== 'Connected' ? `<p class="help" style="color:var(--good);font-weight:600">${esc(P.testMsg[p].msg)}</p>` : ''}
    ${open || !cfg.key ? `
      <label class="field"><span>API key</span><input class="inp" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" data-key="${p}" value="${esc(cfg.key)}" placeholder="${Pr.keyHint}"></label>
      <div class="kv" style="margin-top:10px">
        <label class="field" style="margin:0"><span>Model</span><select class="inp" data-model="${p}">${models.map(m => `<option ${m === cfg.model ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label>
        ${Pr.free ? `<label class="field" style="margin:0"><span>Free per day</span><input class="inp" type="number" inputmode="numeric" min="1" max="5000" data-limit="${p}" value="${esc(cfg.limit)}"></label>` : '<span></span>'}
      </div>
      ${p === 'gemini' ? `<div class="kv" style="margin-top:10px">
        <label class="field" style="margin:0"><span>Backup model</span><select class="inp" data-backup>${[...new Set(['', cfg.backup, ...((S.cache.geminiModels || []).filter(m => /lite/.test(m))), ...PROVIDERS['gemini-lite'].models])].map(m => `<option value="${esc(m)}" ${m === (cfg.backup || '') ? 'selected' : ''}>${m ? esc(m) : 'None'}</option>`).join('')}</select></label>
        <label class="field" style="margin:0"><span>Backup per day</span><input class="inp" type="number" inputmode="numeric" min="1" max="5000" data-blimit value="${esc(cfg.backupLimit || 500)}"></label></div>` : ''}
      <p class="help">${esc(Pr.limitNote)}.</p>
      <div class="acts" style="margin-top:10px"><button class="btn sm press" data-act="aiTest" data-p="${p}">${P.testing[p] ? '<span class="spin" style="width:16px;height:16px;border-width:2px;border-color:rgba(255,255,255,.3);border-top-color:currentColor"></span>Testing…' : 'Save and test'}</button>${cfg.key ? `<button class="btn sec sm" data-act="aiRemove" data-p="${p}">Remove</button>` : ''}</div>
      ${P.testMsg[p] ? `<p class="help" style="color:${P.testMsg[p].ok ? 'var(--good)' : 'var(--warn)'};font-weight:600">${esc(P.testMsg[p].msg)}</p>` : ''}
      <details style="margin-top:10px"><summary class="link" style="cursor:pointer">How to get ${Pr.free ? 'a free' : 'a'} key</summary>${keyHelp(p)}</details>`
    : `<div class="tlinks" style="justify-content:flex-start;margin-top:8px"><button data-act="aiOpen" data-p="${p}">${ic('key', 15, 2)}Key, model and limit</button></div>`}
  </div>`;
}
function keyHelp(p) {
  if (p === 'gemini') return `<ol class="help"><li>Open <a class="link" href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener">aistudio.google.com/api-keys</a> and sign in with Google. Close any “upgrade” window: never choose a plan or tap “Set up billing”.</li><li>Open your key (or tap <b>Create API key</b>), then tap <b>Copy key</b>. The list shows it shortened, so copy it from the key itself. New keys start with <b>AQ.</b></li><li>Paste it above and tap Save and test.</li></ol><p class="help">Free, no card. Kashkha uses Helium (about 20 a day), then Flash-Lite (about 500 a day). On the free plan Google may use what you send to improve its products.</p>`;
  return `<ol class="help"><li>Open <a class="link" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com › API keys</a>.</li><li>Create a key and add some credit (you pay per use, a few cents a day at most here).</li><li>Paste it above.</li></ol><p class="help">A Claude.ai subscription (Pro) doesn’t include this: the API is billed separately.</p>`;
}

export function render(args = {}) {
  const st = S.settings, s = st.style, a = st.ai;
  const looksN = S.items.length ? allLooks().length : 0;
  const samples = S.items.some(i => i.isSample);
  return `<div class="hdr"><button class="back press" data-act="back" aria-label="Back">${ic('back', 20, 2.4)}</button></div>
  <h1 class="ptitle" style="margin-top:16px">Profile</h1>
  <div class="card" style="display:flex;align-items:center;gap:14px;margin-top:14px;padding:16px">
    <span class="logo" style="width:56px;height:56px;border-radius:18px;font-size:30px">k</span>
    <div style="flex:1;min-width:0"><input class="inp" data-name value="${esc(st.name)}" placeholder="Your name" maxlength="30" style="height:42px;background:var(--bg)">
    <div class="sub-t" style="margin-top:6px">${plural(S.items.length, 'piece')} · ${plural(looksN, 'look')} · ${plural(S.history.length, 'day')} logged</div></div>
  </div>

  ${section('Your style', `<div class="card">
    <div class="field" style="margin-top:0"><span>Style</span><div class="chips" style="margin:0;padding:0;flex-wrap:wrap">${VIBES.map(v => `<button class="chip sm ${s.vibes.includes(v) ? 'on' : ''}" data-act="vibe" data-v="${v}">${v}</button>`).join('')}</div></div>
    <div class="field"><span>Colours you love</span>${swatches(s.likes, 'likeC')}</div>
    <div class="field"><span>Colours you don’t wear</span>${swatches(s.avoid, 'avoidC')}</div>
    <label class="field"><span>Anything else for your stylist</span><textarea class="inp" data-notes rows="2" maxlength="300" placeholder="e.g. No shorts outside the gym. I like slim fits.">${esc(s.notes)}</textarea></label>
  </div>`)}

  ${section('Appearance', `<div class="looks">${Object.entries(LOOKS).map(([k, l]) => `<button class="lp press ${(st.look || 'lilac') === k ? 'on' : ''}" data-act="lookSet" data-v="${k}" aria-label="${esc(l.name)}"><span class="mini ${k}"><i class="t"></i><span class="g"><i></i><i></i><i></i><i></i></span><i class="b"></i></span><b>${esc(l.name)}</b><small>${esc(l.sub)}</small></button>`).join('')}</div>
    <div class="seg" style="margin-top:12px">${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, n]) => `<button class="${st.theme === k ? 'on' : ''}" data-act="themeSet" data-v="${k}">${n}</button>`).join('')}</div><p class="help">Automatic follows your iPhone.</p>`)}

  ${section('AI', `<p class="help" style="margin-top:0">Kashkha uses AI to name your clothes, pick the day’s look and chat. Your keys stay on this iPhone. They’re never in backups.</p>
    <div class="group"><div class="row"><span class="ri">${ic('refresh', 18, 2)}</span><span class="rt"><b>Switch automatically</b><small>When one is out of free requests or can’t answer, use the next</small></span><button class="sw ${a.auto ? 'on' : ''}" data-act="aiAuto" role="switch" aria-checked="${a.auto}" aria-label="Switch automatically"></button></div></div>
    ${a.order.map((p, i) => aiCard(p, i, a.order.length)).join('')}
    <p class="help">The meters count Kashkha’s own requests. If Google says the limit is reached sooner, the AI is marked full until it resets.</p>`, 'ai')}

  ${section('Weather', `<div class="group"><button class="row press" data-act="weather"><span class="ri">${ic('sun', 18, 2)}</span><span class="rt"><b>${esc(st.weather.name)}</b><small>Used to choose warm or light pieces</small></span>${ic('chev', 18, 2, 'chev')}</button></div>`)}

  ${section('Deals', `<div class="card">
    <div class="field" style="margin-top:0"><span>Brands</span><div class="chips" style="margin:0;padding:0;flex-wrap:wrap">${BRANDS.map(b => `<button class="chip sm ${st.deals.brands.includes(b) ? 'on' : ''}" data-act="brand" data-v="${esc(b)}">${esc(b)}</button>`).join('')}</div></div>
    <div class="field"><span>Countries</span><div class="chips" style="margin:0;padding:0;flex-wrap:wrap">${COUNTRIES.map(c => `<button class="chip sm ${st.deals.countries.includes(c) ? 'on' : ''}" data-act="country" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
    <p class="help">Deals show in this order: ${esc([...st.deals.countries, 'then other countries'].join(', '))}. To move a country to the end, tap it off and on again.</p>
  </div>
  <div class="group" style="margin-top:10px"><button class="row press" data-act="ghKey"><span class="ri">${ic('key', 17, 2)}</span><span class="rt"><b>GitHub key for Check now</b><small>${st.ghKey ? (st.ghKeyOk ? 'Saved on this iPhone · works' : 'Saved on this iPhone · not tested yet') : 'Not set: needed only to check deals before the daily check'}</small></span>${st.ghKey ? (st.ghKeyOk ? '<span class="pill ok">Works</span>' : '<span class="pill">Saved</span>') : ''}${ic('chev', 18, 2, 'chev')}</button></div>`, 'deals')}

  ${section('Try-on photo', `<div class="group"><div class="row"><span class="ri" id="tryThumb" style="overflow:hidden;padding:0">${ic('person', 18, 2)}</span><span class="rt"><b>${st.tryon.photo ? 'Your photo is set' : 'No photo yet'}</b><small>A full-length photo for “On me”</small></span>
    <button class="btn xs sec" data-act="profTryPhoto">${st.tryon.photo ? 'Change' : 'Add'}</button>${st.tryon.photo ? `<button class="btn xs sec" data-act="profTryRemove" style="margin-left:6px">Remove</button>` : ''}</div></div>`)}

  ${section('Your data', `<div class="group">
    <button class="row press" data-act="backup"><span class="ri">${ic('download', 18, 2)}</span><span class="rt"><b>Back up</b><small>Save a file with your clothes, photos and looks</small></span>${ic('chev', 18, 2, 'chev')}</button>
    <button class="row press" data-act="restore"><span class="ri">${ic('upload', 18, 2)}</span><span class="rt"><b>Restore from a backup</b><small>Replaces what’s on this iPhone</small></span>${ic('chev', 18, 2, 'chev')}</button>
    <button class="row press" data-act="${samples ? 'removeSamples' : 'loadSamples'}"><span class="ri">${ic('closet', 18, 2)}</span><span class="rt"><b>${samples ? 'Remove the sample clothes' : 'Add the sample closet'}</b><small>${samples ? 'Your own clothes stay' : '17 example pieces to try the app'}</small></span>${ic('chev', 18, 2, 'chev')}</button>
    <div class="row"><span class="ri">${ic('lock', 18, 2)}</span><span class="rt"><b>PIN for erasing</b><small>${hasPin() ? 'On: asked before erasing or restoring' : 'Off: set one so nothing is erased by mistake'}</small></span><button class="btn xs sec" data-act="pinSet">${hasPin() ? 'Change' : 'Set PIN'}</button></div>
    <button class="row press" data-act="eraseAll"><span class="ri" style="color:#D93A3F">${ic('trash', 18, 2)}</span><span class="rt"><b style="color:#D93A3F">Erase everything</b><small>Clothes, looks, chat, keys and settings. Asks for your PIN</small></span></button>
  </div>`)}

  ${section('App', `<div class="group">
    <div class="row"><span class="ri">${ic('info', 18, 2)}</span><span class="rt"><b>Version</b></span><span class="rv">${VERSION}</span></div>
    <button class="row press" data-act="checkUpdate"><span class="ri">${ic('refresh', 18, 2)}</span><span class="rt"><b>Check for updates</b></span>${ic('chev', 18, 2, 'chev')}</button>
  </div>
  <p class="help" style="text-align:center;margin-top:18px">Kashkha keeps everything on this iPhone.</p>`)}`;
}
export async function mount(el, args = {}) {
  const st = S.settings;
  const nm = $('[data-name]', el);
  nm.addEventListener('input', () => { st.name = nm.value.trim(); saveSettings(); });
  const notes = $('[data-notes]', el);
  notes.addEventListener('input', () => { st.style.notes = notes.value; saveSettings(); });
  el.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.model) { st.ai[t.dataset.model].model = t.value; if (t.dataset.model === 'gemini') st.ai.gemini.picked = true; saveAI(); app.render({ same: true }); }
    if (t.dataset.backup !== undefined) { st.ai.gemini.backup = t.value; saveAI(); app.render({ same: true }); }
    if (t.dataset.blimit !== undefined) { st.ai.gemini.backupLimit = Math.max(1, Math.min(5000, parseInt(t.value, 10) || 500)); saveAI(); app.render({ same: true }); }
    if (t.dataset.limit) { st.ai[t.dataset.limit].limit = Math.max(1, Math.min(5000, parseInt(t.value, 10) || 1)); saveAI(); app.render({ same: true }); }
  });
  el.addEventListener('input', e => { const t = e.target; if (t.dataset.key) { st.ai[t.dataset.key].key = t.value.trim(); P.testMsg[t.dataset.key] = null; saveSettings(); } });
  if (st.tryon.photo) { const u = await blobURL(st.tryon.photo); const th = $('#tryThumb', el); if (u && th) th.innerHTML = `<img src="${u}" alt="" style="width:100%;height:100%;object-fit:cover">`; }
  if (args.to) { const a = $('#' + args.to, el); args.to = ''; if (a) setTimeout(() => window.scrollTo({ top: a.getBoundingClientRect().top + window.scrollY - 20, behavior: 'smooth' }), 80); }
}
on('usage', () => { if (app.ui.sub === 'profile' && !document.activeElement.matches('input,textarea,select')) app.render({ same: true }); });

const toggle = (arr, v) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];
ACT.vibe = el => { S.settings.style.vibes = toggle(S.settings.style.vibes, el.dataset.v); saveSettings(); resetToday(); app.render({ same: true }); };
ACT.likeC = el => { const s = S.settings.style; s.likes = toggle(s.likes, el.dataset.v); s.avoid = s.avoid.filter(x => x !== el.dataset.v); saveSettings(); resetToday(); app.render({ same: true }); };
ACT.avoidC = el => { const s = S.settings.style; s.avoid = toggle(s.avoid, el.dataset.v); s.likes = s.likes.filter(x => x !== el.dataset.v); saveSettings(); resetToday(); app.render({ same: true }); };
ACT.themeSet = el => { S.settings.theme = el.dataset.v; saveSettings(); applyTheme(); app.render({ same: true }); };
ACT.lookSet = el => { S.settings.look = el.dataset.v; saveSettings(); applyTheme(); app.render({ same: true }); toast(LOOKS[el.dataset.v].name); };
ACT.aiAuto = () => { S.settings.ai.auto = !S.settings.ai.auto; saveAI(); app.render({ same: true }); };
ACT.aiOpen = el => { P.open[el.dataset.p] = true; app.render({ same: true }); };
const move = (p, d) => { const o = S.settings.ai.order, i = o.indexOf(p), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; saveAI(); app.render({ same: true }); };
ACT.aiUp = el => move(el.dataset.p, -1);
ACT.aiDown = el => move(el.dataset.p, 1);
ACT.aiTest = async el => {
  const p = el.dataset.p, cfg = S.settings.ai[p];
  const inp = document.querySelector(`[data-key="${p}"]`);
  if (inp) cfg.key = inp.value.trim();
  saveSettings(true);
  if (!cfg.key) { P.testMsg[p] = { ok: false, msg: 'Paste a key first.' }; app.render({ same: true }); return; }
  P.testing[p] = true; P.testMsg[p] = null;
  app.render({ same: true });
  if (p === 'gemini') {
    // which models this key can use (listing them doesn't use up free requests)
    try {
      S.cache.geminiModels = await geminiModels();
      const best = bestGemini(S.cache.geminiModels, cfg.model);
      if (best !== cfg.model) { cfg.model = best; saveSettings(true); }
      if (cfg.backup) { const lite = bestLite(S.cache.geminiModels, cfg.backup); if (lite !== cfg.backup) { cfg.backup = lite; saveSettings(true); } }
    } catch (e) { /* the test below says what's wrong */ }
  }
  const r = await test(p);
  P.testing[p] = false; P.testMsg[p] = r;
  if (r.ok) P.open[p] = false;
  app.render({ same: true });
  toast(r.ok ? `${PROVIDERS[p].name} is connected` : `${PROVIDERS[p].name}: ${r.msg}`);
};
ACT.aiRemove = async el => {
  const p = el.dataset.p;
  if (!await confirmSheet(`Remove the ${PROVIDERS[p].name} key?`, 'You can paste it again any time.', 'Remove', true)) return;
  S.settings.ai[p].key = ''; P.testMsg[p] = null; P.open[p] = false;
  saveAI(); app.render({ same: true });
};
ACT.brand = el => { const d = S.settings.deals; d.brands = toggle(d.brands, el.dataset.v); saveSettings(); app.render({ same: true }); };
ACT.ghKey = async () => {
  const { keySheet } = await import('./shop.js');
  if (!S.settings.ghKey) { keySheet('save'); return; }
  if (await confirmSheet('Remove the GitHub key?', 'Check now will ask for a key again. The daily check keeps working.', 'Remove', true)) { S.settings.ghKey = ''; S.settings.ghKeyOk = 0; saveSettings(true); app.render({ same: true }); }
};
ACT.country = el => { const d = S.settings.deals; d.countries = toggle(d.countries, el.dataset.v); saveSettings(); app.render({ same: true }); };
ACT.profTryPhoto = async () => {
  const { loadImage, toCanvas, fit, toBlob } = await import('../images.js');
  const { putBlob } = await import('../store.js');
  const files = await pickFiles(false);
  if (!files.length) return;
  const old = S.settings.tryon.photo;
  S.settings.tryon.photo = await putBlob(await toBlob(fit(toCanvas(await loadImage(files[0]), 1600), 1600), 'image/jpeg', .9));
  saveSettings(true);
  if (old) await delBlob(old);
  app.render({ same: true });
};
ACT.profTryRemove = async () => { const old = S.settings.tryon.photo; S.settings.tryon.photo = ''; saveSettings(true); await delBlob(old); app.render({ same: true }); };
ACT.backup = async () => {
  const text = await exportAll();
  const blob = new Blob([text], { type: 'application/json' });
  const name = `Kashkha backup ${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  download(blob, name);
};
ACT.pinSet = async () => {
  if (hasPin() && !await askPin('Enter your current PIN', 'Then choose a new one.')) return;
  if (await createPin(hasPin() ? 'Choose a new PIN' : 'Choose a PIN')) { app.render({ same: true }); toast('PIN saved'); }
};
ACT.restore = async () => {
  if (hasPin() && !await askPin('Enter your PIN', 'To restore a backup over what’s on this iPhone')) return;
  const files = await pickFiles(false, 'application/json,.json');
  if (!files.length) return;
  if (!await confirmSheet('Restore this backup?', 'What’s on this iPhone now is replaced by the backup. Your AI keys stay.', 'Restore', true)) return;
  try {
    const n = await importAll(await files[0].text());
    await warmImages();
    resetToday(); applyTheme();
    app.render({ same: true });
    toast(`Restored ${plural(n, 'piece')}`);
  } catch (e) { toast(e.message || 'Couldn’t read that file'); }
};
ACT.eraseAll = async () => {
  // a PIN first, so nothing is erased by a stray tap
  if (hasPin()) { if (!await askPin('Enter your PIN', 'To erase everything on this iPhone')) return; }
  else if (!await createPin('Choose a PIN first', 'Kashkha asks for it before erasing everything, so nothing is lost by mistake.')) return;
  await new Promise(r => setTimeout(r, 380));
  if (!await confirmSheet('Erase everything?', 'All clothes, photos, looks, chat, AI keys and settings are deleted from this iPhone. This can’t be undone.', 'Erase', true)) { app.render({ same: true }); return; }
  await eraseAll();
  resetToday(); applyTheme();
  app.back();
  toast('Everything was erased');
};
