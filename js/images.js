/* Kashkha · photos: load, crop, free background removal, colour, pictures to share */
import { nearest } from './palette.js';

export function loadImage(src) {
  return new Promise((res, rej) => {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { res(img); if (typeof src !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000); };
    img.onerror = () => rej(new Error('Could not open this picture.'));
    img.src = url;
  });
}
export function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
const ctx2d = c => c.getContext('2d', { willReadFrequently: true });
export function toCanvas(img, max = 1600) {
  const w = img.naturalWidth || img.videoWidth || img.width, h = img.naturalHeight || img.videoHeight || img.height;
  const k = Math.min(1, max / Math.max(w, h));
  const c = canvasOf(w * k, h * k);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export function fit(c, max) {
  if (Math.max(c.width, c.height) <= max) return c;
  const k = max / Math.max(c.width, c.height), o = canvasOf(c.width * k, c.height * k), x = ctx2d(o);
  x.imageSmoothingQuality = 'high';
  x.drawImage(c, 0, 0, o.width, o.height);
  return o;
}
export const toBlob = (c, type = 'image/png', q = .9) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Could not save the picture.')), type, q));
export async function toBase64(c, max = 1024, q = .85) {
  const s = fit(c, max);
  // AI needs no transparency: put it on white
  const o = canvasOf(s.width, s.height), x = o.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(s, 0, 0);
  return o.toDataURL('image/jpeg', q).split(',')[1];
}

/* does the picture already have a see-through background (an iPhone "Copy Subject" cut-out, a PNG sticker)? */
export function hasAlpha(c) {
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data;
  let t = 0, n = 0;
  for (let i = 3; i < d.length; i += 4 * 7) { n++; if (d[i] < 200) t++; }
  return t / n > .04;
}
/* crop to what is not see-through, keeping a small margin */
export function trimAlpha(c, pad = .04) {
  const w = c.width, h = c.height, d = ctx2d(c).getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  const p = Math.round(Math.max(x1 - x0, y1 - y0) * pad);
  x0 = Math.max(0, x0 - p); y0 = Math.max(0, y0 - p); x1 = Math.min(w - 1, x1 + p); y1 = Math.min(h - 1, y1 + p);
  const o = canvasOf(x1 - x0 + 1, y1 - y0 + 1);
  ctx2d(o).drawImage(c, -x0, -y0);
  return o;
}
/* box from the AI: [ymin, xmin, ymax, xmax], 0–1000 */
export function cropBox(c, box, pad = .05) {
  let [y0, x0, y1, x1] = box.map(v => Math.max(0, Math.min(1000, +v || 0)) / 1000);
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (x1 < x0) [x0, x1] = [x1, x0];
  const bw = x1 - x0, bh = y1 - y0;
  if (bw < .03 || bh < .03) return c;
  x0 = Math.max(0, x0 - bw * pad); x1 = Math.min(1, x1 + bw * pad); y0 = Math.max(0, y0 - bh * pad); y1 = Math.min(1, y1 + bh * pad);
  const o = canvasOf((x1 - x0) * c.width, (y1 - y0) * c.height);
  ctx2d(o).drawImage(c, -x0 * c.width, -y0 * c.height);
  return o;
}

/* ---------- free background removal ----------
 * Works on this phone, offline, no AI needed. Best on a plain background (a bed sheet, the floor, a wall):
 * the colour of the edges is taken as background, and everything joined to the edges with that colour is removed. */
export function autoCutout(src) {
  const W = src.width, H = src.height;
  const k = Math.min(1, 420 / Math.max(W, H));
  const w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
  const sm = canvasOf(w, h), sx = ctx2d(sm);
  sx.drawImage(src, 0, 0, w, h);
  const px = sx.getImageData(0, 0, w, h).data;
  const N = w * h;
  // light blur so fabric texture and noise don't break the fill
  const L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
  for (let i = 0; i < N; i++) { const [l, a, b] = lab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]); L[i] = l; A[i] = a; B[i] = b; }
  const bl = arr => { const o = new Float32Array(N); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) { s += arr[yy * w + xx]; n++; } } o[y * w + x] = s / n; } return o; };
  const Lb = bl(L), Ab = bl(A), Bb = bl(B);
  // background model: clusters of the border colours
  const band = Math.max(2, Math.round(Math.min(w, h) * .03)), border = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < band || y < band || x >= w - band || y >= h - band) border.push(y * w + x);
  const cl = kmeans(border.map(i => [Lb[i], Ab[i], Bb[i]]), 3).filter(c => c.n > border.length * .06);
  const dist = i => { let m = 1e9; for (const c of cl) { const d = Math.hypot((Lb[i] - c.c[0]) * .8, Ab[i] - c.c[1], Bb[i] - c.c[2]); if (d < m) m = d; } return m; };
  const D = new Float32Array(N);
  for (let i = 0; i < N; i++) D[i] = dist(i);
  let spread = 0;
  for (const i of border) spread += D[i];
  spread /= border.length;
  const T = Math.max(9, Math.min(26, spread * 2.6 + 6));
  // fill from the edges
  const bg = new Uint8Array(N), q = new Int32Array(N);
  let qh = 0, qt = 0;
  for (const i of border) if (D[i] < T * 1.15 && !bg[i]) { bg[i] = 1; q[qt++] = i; }
  while (qh < qt) {
    const i = q[qh++], x = i % w, y = (i / w) | 0;
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const j of nb) if (j >= 0 && !bg[j] && D[j] < T) { bg[j] = 1; q[qt++] = j; }
  }
  // keep the main piece (and pieces nearly as big), drop crumbs
  const lab2 = new Int32Array(N).fill(-1), sizes = [];
  for (let i = 0; i < N; i++) if (!bg[i] && lab2[i] < 0) {
    const id = sizes.length; let n = 0; qh = qt = 0; q[qt++] = i; lab2[i] = id;
    while (qh < qt) { const p = q[qh++]; n++; const x = p % w, y = (p / w) | 0; for (const j of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (j >= 0 && !bg[j] && lab2[j] < 0) { lab2[j] = id; q[qt++] = j; } }
    sizes.push(n);
  }
  const big = Math.max(0, ...sizes);
  const keepIds = new Set(sizes.map((n, i) => n >= big * .18 ? i : -1).filter(i => i >= 0));
  const fg = new Uint8Array(N);
  let area = 0, edgeTouch = 0, edgeN = 0;
  for (let i = 0; i < N; i++) if (!bg[i] && keepIds.has(lab2[i])) { fg[i] = 1; area++; }
  for (const i of border) { edgeN++; if (fg[i]) edgeTouch++; }
  // fill holes the background colour could not reach from outside (they belong to the piece)
  // and shave one pixel so no background halo is left
  const er = new Uint8Array(N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!fg[i]) continue;
    er[i] = (x > 0 && !fg[i - 1]) || (x < w - 1 && !fg[i + 1]) || (y > 0 && !fg[i - w]) || (y < h - 1 && !fg[i + w]) ? 0 : 1;
  }
  const cover = area / N, touch = edgeTouch / edgeN;
  const ok = cl.length > 0 && cover > .07 && cover < .9 && touch < .35 && spread < 9 && big > area * .7;
  // soft mask at full size
  const al = new Float32Array(N);
  for (let i = 0; i < N; i++) al[i] = er[i] ? 255 : fg[i] ? 120 : 0;
  const soft = bl(al);
  const m = canvasOf(w, h), mx = ctx2d(m), md = mx.createImageData(w, h);
  for (let i = 0; i < N; i++) { md.data[i * 4 + 3] = Math.round(soft[i]); }
  mx.putImageData(md, 0, 0);
  const out = canvasOf(W, H), ox = ctx2d(out);
  ox.drawImage(src, 0, 0);
  ox.globalCompositeOperation = 'destination-in';
  ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = 'high';
  ox.drawImage(m, 0, 0, W, H);
  return { canvas: ok ? trimAlpha(out) : src, ok, cover, touch, spread };
}
function lab(r, g, b) {
  const f = v => { v /= 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * .4124 + G * .3576 + B * .1805) / .95047, y = R * .2126 + G * .7152 + B * .0722, z = (R * .0193 + G * .1192 + B * .9505) / 1.08883;
  const t = v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  x = t(x); y = t(y); z = t(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function kmeans(pts, k, iters = 8) {
  if (!pts.length) return [];
  const step = Math.max(1, Math.floor(pts.length / k));
  let cs = Array.from({ length: k }, (_, i) => ({ c: [...pts[Math.min(pts.length - 1, i * step + (step >> 1))]], n: 0 }));
  for (let it = 0; it < iters; it++) {
    const acc = cs.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0, bd = 1e18;
      cs.forEach((c, i) => { const d = (p[0] - c.c[0]) ** 2 + (p[1] - c.c[1]) ** 2 + (p[2] - c.c[2]) ** 2; if (d < bd) { bd = d; bi = i; } });
      const a = acc[bi]; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++;
    }
    cs = acc.map((a, i) => a[3] ? { c: [a[0] / a[3], a[1] / a[3], a[2] / a[3]], n: a[3] } : { c: cs[i].c, n: 0 });
  }
  return cs.sort((a, b) => b.n - a.n);
}

/* main colour of a piece (ignores see-through pixels and, for photos, the edges) */
export function mainColor(c, photo) {
  const w = c.width, h = c.height, d = ctx2d(c).getImageData(0, 0, w, h).data, pts = [];
  const stepN = Math.max(1, Math.floor(Math.sqrt(w * h / 5000)));
  for (let y = 0; y < h; y += stepN) for (let x = 0; x < w; x += stepN) {
    if (photo && (x < w * .2 || x > w * .8 || y < h * .15 || y > h * .85)) continue;
    const i = (y * w + x) * 4;
    if (d[i + 3] < 200) continue;
    pts.push([d[i], d[i + 1], d[i + 2]]);
  }
  if (!pts.length) return { hex: '#888888', key: 'grey' };
  const cs = kmeans(pts, 3);
  const top = cs[0], second = cs[1];
  // a second colour that covers a lot of the piece makes it "multi" only if it's far from the first
  const hex = '#' + top.c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  let key = nearest(hex);
  if (second && second.n > top.n * .75) {
    const d2 = Math.hypot(...top.c.map((v, i) => v - second.c[i]));
    if (d2 > 140) key = 'multi';
  }
  return { hex, key };
}

/* ---------- pictures made for sharing (try-on, look card) ---------- */
export async function lookBoard(pieces, opt = {}) {
  // pieces: [{src, cut}] → a clean collage on a light background
  const W = opt.w || 1080, H = opt.h || 1350, pad = 60;
  const c = canvasOf(W, H), x = c.getContext('2d');
  x.fillStyle = opt.bg || '#F4F2EE'; x.fillRect(0, 0, W, H);
  const imgs = await Promise.all(pieces.map(p => loadImage(p.src).catch(() => null)));
  const n = imgs.length, cols = n <= 2 ? 1 : 2, rows = Math.ceil(n / cols);
  const cw = (W - pad * 2 - (cols - 1) * 30) / cols, chh = (H - pad * 2 - (rows - 1) * 30 - (opt.title ? 90 : 0)) / rows;
  imgs.forEach((im, i) => {
    if (!im) return;
    const col = i % cols, row = Math.floor(i / cols);
    const bx = pad + col * (cw + 30), by = pad + (opt.title ? 90 : 0) + row * (chh + 30);
    x.fillStyle = '#FFFFFF';
    roundRect(x, bx, by, cw, chh, 36); x.fill();
    const k = Math.min((cw - 60) / im.naturalWidth, (chh - 60) / im.naturalHeight);
    const iw = im.naturalWidth * k, ih = im.naturalHeight * k;
    x.save();
    if (!pieces[i].cut) { roundRect(x, bx + 20, by + 20, cw - 40, chh - 40, 24); x.clip(); const kk = Math.max((cw - 40) / im.naturalWidth, (chh - 40) / im.naturalHeight); x.drawImage(im, bx + cw / 2 - im.naturalWidth * kk / 2, by + chh / 2 - im.naturalHeight * kk / 2, im.naturalWidth * kk, im.naturalHeight * kk); }
    else { x.shadowColor = 'rgba(0,0,0,.18)'; x.shadowBlur = 30; x.shadowOffsetY = 14; x.drawImage(im, bx + (cw - iw) / 2, by + (chh - ih) / 2, iw, ih); }
    x.restore();
  });
  if (opt.title) {
    x.fillStyle = '#0F0F10'; x.font = '800 54px Bricolage, Inter, sans-serif'; x.fillText(opt.title, pad, pad + 56);
    x.fillStyle = '#A9A59C'; x.font = '800 30px Bricolage, Inter, sans-serif';
    const wm = 'kashkha'; x.fillText(wm, W - pad - x.measureText(wm).width, pad + 50);
  }
  return c;
}
export function roundRect(x, X, Y, w, h, r) {
  x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath();
}
