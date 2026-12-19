/* Kashkha · a 4-digit PIN asked before erasing everything (or restoring over it) */
import { $, ic, esc, openSheet, sleep } from '../util.js';
import { S, saveSettings } from '../store.js';

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
async function hash(pin, salt) {
  if (window.crypto && crypto.subtle) return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin)));
  let h = 7; for (const c of salt + pin) h = (h * 31 + c.charCodeAt(0)) | 0;
  return 'x' + h;
}
export const hasPin = () => !!(S.settings.pin && S.settings.pin.hash);

/* the keypad: resolves with the 4 digits that pass check(), or null if closed */
function keypad(title, sub, check, opt = {}) {
  return new Promise(res => {
    let done = false, val = '', fails = 0, lockedUntil = 0;
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    const s = openSheet(`<div class="pin">
      <span class="pin-ic">${ic('lock', 24, 2)}</span>
      <h2>${esc(title)}</h2><p>${esc(sub)}</p>
      <div class="dots" id="pinDots">${'<i></i>'.repeat(4)}</div>
      <div class="err" id="pinErr"></div>
      <div class="keys noswipe">${keys.map(k => k === '' ? '<span></span>' : `<button type="button" data-k="${k}" class="${k === 'del' ? 'ghost' : ''}" aria-label="${k === 'del' ? 'Delete' : k}">${k === 'del' ? ic('back', 24, 2.2) : k}</button>`).join('')}</div>
      ${opt.forgot ? '<button class="link pin-forgot" data-f="1">Forgot your PIN?</button><p class="help pin-help hide">Kashkha can’t be erased from inside without it. To start over, delete Kashkha from your Home Screen (touch and hold the icon › Delete App) and add it again: that removes everything.</p>' : ''}
    </div>`, { kind: 'pin', onClose: () => { if (!done) res(null); } });
    const dots = () => $('#pinDots', s.el).innerHTML = [0, 1, 2, 3].map(i => `<i class="${i < val.length ? 'on' : ''}"></i>`).join('');
    const err = t => { $('#pinErr', s.el).textContent = t; };
    s.el.addEventListener('click', async e => {
      if (e.target.closest('[data-f]')) { s.el.querySelector('.pin-help').classList.remove('hide'); return; }
      const b = e.target.closest('[data-k]');
      if (!b || done) return;
      if (Date.now() < lockedUntil) { err(`Too many tries. Wait ${Math.ceil((lockedUntil - Date.now()) / 1000)} seconds.`); return; }
      if (navigator.vibrate) navigator.vibrate(5);
      const k = b.dataset.k;
      if (k === 'del') { val = val.slice(0, -1); dots(); return; }
      if (val.length >= 4) return;
      val += k; dots(); err('');
      if (val.length < 4) return;
      await sleep(120);
      if (await check(val)) { done = true; const v = val; s.close(); res(v); return; }
      fails++;
      const d = $('#pinDots', s.el);
      d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
      if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
      val = ''; setTimeout(dots, 300);
      if (fails >= 5) { lockedUntil = Date.now() + 30000; fails = 0; err('Too many tries. Wait 30 seconds.'); }
      else err(opt.mismatch || 'Wrong PIN. Try again.');
    });
    // a hardware keyboard works too
    const onKey = e => { const b = /^[0-9]$/.test(e.key) ? s.el.querySelector(`[data-k="${e.key}"]`) : e.key === 'Backspace' ? s.el.querySelector('[data-k="del"]') : null; if (b) b.click(); };
    document.addEventListener('keydown', onKey);
    const prev = s.onClose;
    s.onClose = () => { document.removeEventListener('keydown', onKey); prev && prev(); };
  });
}
/* ask for the PIN: true when it's right */
export async function askPin(title = 'Enter your PIN', sub = '') {
  if (!hasPin()) return true;
  const { hash: h, salt } = S.settings.pin;
  const v = await keypad(title, sub, async p => (await hash(p, salt)) === h, { forgot: true });
  return v !== null;
}
/* choose a new PIN (typed twice) */
export async function createPin(title = 'Choose a PIN', sub = 'Kashkha asks for it before erasing everything. Pick 4 numbers you’ll remember.') {
  const first = await keypad(title, sub, async () => true);
  if (first === null) return false;
  await sleep(380);
  const second = await keypad('Enter it again', 'To make sure it’s right.', async p => p === first, { mismatch: 'Doesn’t match. Try again.' });
  if (second === null) return false;
  const salt = Math.random().toString(36).slice(2, 12);
  S.settings.pin = { salt, hash: await hash(second, salt), set: Date.now() };
  await saveSettings(true);
  return true;
}
