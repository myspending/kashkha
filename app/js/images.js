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

/* turn a picture by quarter turns, clockwise */
export function quarter(c, q) {
  q = ((q % 4) + 4) % 4;
  if (!q) return c;
  const o = q % 2 ? canvasOf(c.height, c.width) : canvasOf(c.width, c.height), x = ctx2d(o);
  x.translate(o.width / 2, o.height / 2); x.rotate(q * Math.PI / 2);
  x.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
}

/* ---------- free background removal ----------
 * Works on this phone, offline, no AI needed. Best on a plain background (a bed sheet, the floor, a wall):
 * the colour of the edges is taken as background, and everything joined to the edges with that colour is removed. */
/* small: shoes and accessories may fill only a little of the photo; for clothes, a small rest means the cut went wrong */
export function autoCutout(src, { small } = {}) {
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
  const q = new Int32Array(N);
  let qh = 0, qt = 0;
  const fill = T => {
    const bg = new Uint8Array(N);
    qh = qt = 0;
    for (const i of border) if (D[i] < T * 1.15 && !bg[i]) { bg[i] = 1; q[qt++] = i; }
    while (qh < qt) {
      const i = q[qh++], x = i % w, y = (i / w) | 0;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) if (j >= 0 && !bg[j] && D[j] < T) { bg[j] = 1; q[qt++] = j; }
    }
    // a ragged outline means the fill has eaten into cloth of nearly the same colour
    let rim = 0;
    for (let i = 0; i < N - w; i++) { if (bg[i] !== bg[i + w]) rim++; if (i % w < w - 1 && bg[i] !== bg[i + 1]) rim++; }
    return { bg, rough: rim / Math.sqrt(Math.max(1, N - qt)) };
  };
  let best = fill(T);
  if (best.rough > 8.5) for (const k of [.8, .64]) { const f = fill(T * k); if (f.rough < best.rough * .9) best = f; }
  const bg = best.bg;
  // the shadow around the piece is background too: the same colour, only darker, close to the edge, and unlike the cloth itself
  const reach = 9, step = new Uint8Array(N);
  let edge = [];
  for (let i = 0; i < N; i++) if (bg[i]) edge.push(i);
  const sides4 = i => { const x = i % w; return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < N - w ? i + w : -1]; };
  for (let d = 1, last = edge; d <= reach; d++) { const next = []; for (const i of last) for (const j of sides4(i)) if (j >= 0 && !bg[j] && !step[j]) { step[j] = d; next.push(j); } last = next; }
  const deep = [];
  for (let i = 0; i < N; i += 3) if (!bg[i] && !step[i]) deep.push([Lb[i], Ab[i], Bb[i]]);
  if (cl.length && deep.length > 60) {
    const cloth = kmeans(deep, 3).filter(c => c.n > deep.length * .1);
    // in narrow corners, like under an arm, a pixel that is mostly background is background
    const mostly = i => cloth.some(k => cl.some(c => {
      const dl = (k.c[0] - c.c[0]) * .8, da = k.c[1] - c.c[1], db = k.c[2] - c.c[2], L2 = dl * dl + da * da + db * db;
      if (L2 < 700) return false;
      const pl = (Lb[i] - c.c[0]) * .8, pa = Ab[i] - c.c[1], pb = Bb[i] - c.c[2], a = (pl * dl + pa * da + pb * db) / L2;
      return a < .42 && Math.hypot(pl - a * dl, pa - a * da, pb - a * db) < 6;
    }));
    const shade = i => {
      if (Math.min(...cloth.map(c => Math.hypot((Lb[i] - c.c[0]) * .8, Ab[i] - c.c[1], Bb[i] - c.c[2]))) < 11) return false;
      return cl.some(c => { const k = Lb[i] / Math.max(1, c.c[0]); return k > .58 && k < 1.02 && Math.abs(Ab[i] - c.c[1] * k) < 5 && Math.abs(Bb[i] - c.c[2] * k) < 6; });
    };
    for (let d = 0; d < reach && edge.length; d++) { const next = []; for (const i of edge) for (const j of sides4(i)) if (j >= 0 && !bg[j] && (shade(j) || (d < 5 && mostly(j)))) { bg[j] = 1; next.push(j); } edge = next; }
  }
  // striped clothes on a bed of the same colour as one of the stripes come out in shreds: join the shreds back into one piece
  const ragged = on => { let r = 0, n = 0; for (let i = 0; i < N; i++) { if (on[i]) n++; if (i % w < w - 1 && on[i] !== on[i + 1]) r++; if (i < N - w && on[i] !== on[i + w]) r++; } return r / Math.sqrt(Math.max(1, n)); };
  const grow = (on, r) => {
    const a = new Uint8Array(N), b = new Uint8Array(N);
    for (let y = 0; y < h; y++) for (let x = 0, last = -1e4; x < w + r; x++) { if (x < w && on[y * w + x]) last = x; if (x >= r && x - r < w && x - last <= 2 * r) a[y * w + x - r] = 1; }
    for (let x = 0; x < w; x++) for (let y = 0, last = -1e4; y < h + r; y++) { if (y < h && a[y * w + x]) last = y; if (y >= r && y - r < h && y - last <= 2 * r) b[(y - r) * w + x] = 1; }
    return b;
  };
  const cut = bg.map(v => 1 - v), torn = ragged(cut);
  if (torn > 10) { const whole = grow(grow(cut, 6).map(v => 1 - v), 6).map(v => 1 - v); if (ragged(whole) < torn * .6) for (let i = 0; i < N; i++) if (whole[i]) bg[i] = 0; }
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
  const ok = cl.length > 0 && cover > (small ? .012 : .07) && cover < .9 && touch < .35 && spread < 9 && (big > area * .7 || twins(fg, lab2, sizes, area, w));
  if (!ok) return { canvas: src, ok, cover, touch, spread, rough: best.rough, torn };
  const al = new Float32Array(N);
  for (let i = 0; i < N; i++) al[i] = er[i] ? 255 : fg[i] ? 120 : 0;
  return { canvas: trimAlpha(matte(src, fg, bl(al), w, h, px, cl.map(c => c.c))), ok, cover, touch, spread, rough: best.rough, torn };
}
/* two pieces that look like each other, straight or in a mirror, and make up the whole cut-out: a pair of shoes with a gap between them */
function twins(fg, ids, sizes, area, w) {
  const [a, b] = sizes.map((n, i) => [n, i]).sort((p, q) => q[0] - p[0]); if (!b || b[0] < a[0] * .62 || a[0] + b[0] < area * .93) return false;
  const G = 24, shape = id => {
    let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (let i = 0; i < fg.length; i++) if (fg[i] && ids[i] === id) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const W = x1 - x0 + 1, H = y1 - y0 + 1, g = new Uint8Array(G * G); for (let v = 0; v < G; v++) for (let u = 0; u < G; u++) { const i = (y0 + Math.floor((v + .5) * H / G)) * w + x0 + Math.floor((u + .5) * W / G); g[v * G + u] = fg[i] && ids[i] === id ? 1 : 0; }
    return { W, H, g };
  }, A = shape(a[1]), B = shape(b[1]);
  if (Math.max(A.W / B.W, B.W / A.W) > 1.35 || Math.max(A.H / B.H, B.H / A.H) > 1.35) return false;
  let same = 0, turned = 0, n = 0; for (let v = 0; v < G; v++) for (let u = 0; u < G; u++) { const p = A.g[v * G + u]; n += p + B.g[v * G + u]; same += p & B.g[v * G + u]; turned += p & B.g[v * G + G - 1 - u]; }
  const both = Math.max(same, turned); return both / Math.max(1, n - both) > .72;
}
/* The edge of the cut-out at full size. In a thin band around it, each pixel is a mix of cloth and background: how much is cloth comes
 * from the colours just inside and just outside, and the pixel gets the cloth's own colour, so no pale rim of the bed is left. */
function matte(src, fg, soft, w, h, px, beds) {
  const N = w * h, D = 3, depth = new Uint8Array(N);                // how far inside (cloth) or outside (background): 1, 2, 3 = deep
  const near = (i, f) => { const x = i % w, y = (i / w) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy; if ((dx || dy) && a >= 0 && b >= 0 && a < w && b < h) f(b * w + a); } };
  const ring = [];
  for (let i = 0; i < N; i++) { const x = i % w; if ((x > 0 && fg[i - 1] !== fg[i]) || (x < w - 1 && fg[i + 1] !== fg[i]) || (i >= w && fg[i - w] !== fg[i]) || (i < N - w && fg[i + w] !== fg[i])) { depth[i] = 1; ring.push(i); } }
  let last = ring;
  const layers = [ring];
  for (let d = 2; d <= D; d++) { const next = []; for (const i of last) near(i, j => { if (!depth[j] && fg[j] === fg[i]) { depth[j] = d; next.push(j); } }); layers.push(next); last = next; }
  // the cloth's colour carried outwards, and the background's carried inwards
  const carry = inside => {
    const c = new Uint8ClampedArray(N * 4), has = new Uint8Array(N);
    for (let i = 0; i < N; i++) { c[i * 4 + 3] = 255; if ((fg[i] === 1) === inside && (!depth[i] || depth[i] === D)) { has[i] = 1; for (let k = 0; k < 3; k++) c[i * 4 + k] = px[i * 4 + k]; } }
    const steps = [];
    for (let d = D - 1; d >= 1; d--) steps.push(layers[d - 1].filter(i => (fg[i] === 1) === inside));
    for (let d = 1; d <= D; d++) steps.push(layers[d - 1].filter(i => (fg[i] === 1) !== inside));
    steps.forEach((st, n) => {
      const got = [];
      for (const i of st) {
        let r = 0, g = 0, b = 0, m = 0;
        near(i, j => { if (has[j]) { r += c[j * 4]; g += c[j * 4 + 1]; b += c[j * 4 + 2]; m++; } });
        if (m) got.push([i, r / m, g / m, b / m]);
        else if (n < D - 1) got.push([i, px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]);      // a thin part, like a strap: its own colour
      }
      for (const [i, r, g, b] of got) { has[i] = 1; c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; }
    });
    return c;
  };
  const guide = new Uint8ClampedArray(N * 4);                       // red: 0 background, 128 the band, 255 cloth; green: the plain soft mask
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < N; i++) {
    guide[i * 4] = depth[i] && depth[i] < D ? 128 : fg[i] ? 255 : 0; guide[i * 4 + 1] = soft[i]; guide[i * 4 + 3] = 255;
    if (fg[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  x0 = Math.max(0, x0 - 5); y0 = Math.max(0, y0 - 5); x1 = Math.min(w, x1 + 6); y1 = Math.min(h, y1 + 6);
  const kx = src.width / w, ky = src.height / h, X = Math.round(x0 * kx), Y = Math.round(y0 * ky), W = Math.max(1, Math.round(x1 * kx) - X), H = Math.max(1, Math.round(y1 * ky) - Y);
  const small = canvasOf(w, h), sx = ctx2d(small), big = canvasOf(W, H), bx = ctx2d(big);
  bx.imageSmoothingEnabled = true; bx.imageSmoothingQuality = 'medium';
  const up = data => { sx.putImageData(new ImageData(data, w, h), 0, 0); bx.drawImage(small, X / kx, Y / ky, W / kx, H / ky, 0, 0, W, H); return bx.getImageData(0, 0, W, H).data; };
  const F = up(carry(true)), B = up(carry(false)), G = up(guide);
  const out = canvasOf(W, H), ox = ctx2d(out);
  ox.drawImage(src, -X, -Y);
  const im = ox.getImageData(0, 0, W, H), C = im.data, S = (a, b, v) => { const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return t * t * (3 - 2 * t); };
  for (let i = 0; i < C.length; i += 4) {
    const t = G[i] / 255;
    if (t > .985) continue;
    if (t < .015) { C[i + 3] = 0; continue; }
    const dr = F[i] - B[i], dg = F[i + 1] - B[i + 1], db = F[i + 2] - B[i + 2], cr = C[i] - B[i], cg = C[i + 1] - B[i + 1], cb = C[i + 2] - B[i + 2];
    const L = dr * dr + dg * dg + db * db, a = L > 1 ? Math.max(0, Math.min(1, (cr * dr + cg * dg + cb * db) / L)) : 0;
    const off = Math.sqrt((cr - a * dr) ** 2 + (cg - a * dg) ** 2 + (cb - a * db) ** 2);
    const sure = S(18, 48, Math.sqrt(L)) * (1 - S(30, 70, off));      // cloth and background differ, and this pixel is a mix of the two
    let v = sure * S(.12, .9, a) + (1 - sure) * S(.2, .9, G[i + 1] / 255);
    v = v * S(0, .4, t); v += (1 - v) * S(.6, 1, t);
    const own = 1 - sure * (1 - S(.8, .98, v));
    C[i] = C[i] * own + F[i] * (1 - own); C[i + 1] = C[i + 1] * own + F[i + 1] * (1 - own); C[i + 2] = C[i + 2] * own + F[i + 2] * (1 - own);
    C[i + 3] = Math.round(v * 255);
  }
  openGaps(C, W, H, beds);
  ox.putImageData(im, 0, 0);
  return out;
}
/* The gap between two trouser legs, or between a sleeve and the body, gets so narrow at its top that a strip of the bed is left in it.
 * From the top of every such gap, follow the strip up row by row, only while it is narrow, has the bed's colour (or its shadow) and is
 * clearly unlike the cloth on both sides. The wide part is taken out, the last thin part gets the colour of the cloth beside it. */
function openGaps(C, W, H, beds) {
  const at = (x, y) => (y * W + x) * 4, D = (p, q) => Math.hypot((p[0] - q[0]) * .8, p[1] - q[1], p[2] - q[2]);
  const cloth = (x, y) => { let r = 0, g = 0, b = 0, n = 0; for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) { const X = x + d, Y = y + e; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const i = at(X, Y); if (C[i + 3] > 200) { r += C[i]; g += C[i + 1]; b += C[i + 2]; n++; } } return n ? [r / n, g / n, b / n] : null; };
  const bed = (x, y, z) => {
    const i = at(x, y); if (C[i + 3] < 110) return true;
    const q = lab(C[i], C[i + 1], C[i + 2]), far = D(q, z);
    return far > 13 && beds.some(c => { const k = Math.min(1, q[0] / Math.max(1, c[0])), d = k > .58 ? Math.min(D(q, c), Math.hypot(q[1] - c[1] * k, q[2] - c[2] * k) + (1 - k) * 10) : D(q, c); return d < 11 && d < far * .6; });
  };
  // at its very end the strip is a hair of bed and cloth mixed: a colour on the way from the one to the other
  const mixed = (x, y, z) => { const i = at(x, y), q = lab(C[i], C[i + 1], C[i + 2]), a = [q[0] - z[0], q[1] - z[1], q[2] - z[2]]; return beds.some(c => { const v = [c[0] - z[0], c[1] - z[1], c[2] - z[2]], L = v[0] * v[0] + v[1] * v[1] + v[2] * v[2]; if (L < 250) return false; const t = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) / L; return t > .16 && Math.hypot(a[0] - t * v[0], a[1] - t * v[1], a[2] - t * v[2]) < 9; }); };
  let below = [];
  const tops = [];
  for (let y = H - 1; y >= 0; y--) {
    const gaps = []; let s = -1, first = false;                      // see-through runs with cloth on both sides
    for (let x = 0, i = at(0, y) + 3; x < W; x++, i += 4) { if (C[i] >= 110) { if (first && s >= 0) gaps.push({ s, e: x, age: 1, was: [[s, x]] }); first = true; s = -1; } else if (s < 0) s = x; }
    for (const g of gaps) for (const p of below) if (p.s < g.e + 1 && p.e > g.s - 1) { if (p.age >= g.age) { g.age = p.age + 1; g.was = p.was.slice(-13).concat([[g.s, g.e]]); } p.up = true; }
    // its top is rounded off: how wide it is a little lower down says how wide the strip above can be
    for (const p of below) if (!p.up && p.age > H * .02) { const q = p.was[0]; tops.push({ y: y + p.was.length, s: q[0], e: q[1] }); }
    below = gaps;
  }
  for (const t of tops) {
    let { s, e } = t, cut = true, miss = 0, hair = 0;
    const w0 = e - s; if (w0 > W * .06) continue;                     // a wide gap ends where it ends
    for (let y = t.y - 1, n = 0; y > 0 && n < H * .34; y--, n++) {
      const L = cloth(s - 7, y), R = cloth(e + 6, y); if (!L || !R) break;
      const l = lab(...L), r = lab(...R); if (D(l, r) > 22) break;
      const z = [0, 1, 2].map(c => (l[c] + r[c]) / 2);
      let a = -1, b = -1;
      if (hair) { for (let x = Math.max(1, s - 1); x < Math.min(W - 1, e + 1); x++) if (mixed(x, y, z)) { if (a < 0) a = x; b = x + 1; } }
      else for (let x = Math.max(1, s - 1); x < Math.min(W - 1, e + 1); x++) if (bed(x, y, z)) { if (a < 0) a = x; b = x + 1; } else if (b - a > 1) break; else a = b = -1;
      if (hair) { if (a < 0) { if (++miss > 4) break; continue; } if (++hair > H * .09) break; miss = 0; }
      else if (a < 0 || b - a < 2) { if (++miss > 2) { hair = 1; cut = false; miss = 0; y += 3; } continue; }
      else if (b - a > Math.min(e - s + 1, w0 + 1)) { if (++miss > 3) break; a = Math.max(a, s); b = Math.min(b, e); if (b - a < 2) continue; }
      else { miss = 0; s = a; e = b; }
      if (b - a < Math.max(3, w0 * .5)) cut = false;
      for (let x = a - 1; x <= b; x++) {
        const i = at(x, y), k = (x - a + 1) / (b - a + 1);
        if (cut && x >= a && x < b) { C[i + 3] = 0; continue; }
        for (let c = 0; c < 3; c++) C[i + c] = L[c] * (1 - k) + R[c] * k;
        if (cut) C[i + 3] = Math.min(C[i + 3], 130);
      }
    }
  }
}
export function lab(r, g, b) {
  const f = v => { v /= 255; return v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * .4124 + G * .3576 + B * .1805) / .95047, y = R * .2126 + G * .7152 + B * .0722, z = (R * .0193 + G * .1192 + B * .9505) / 1.08883;
  const t = v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  x = t(x); y = t(y); z = t(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function kmeans(pts, k, iters = 8) {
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
