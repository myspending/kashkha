/* Kashkha · shoes on the feet. One photo of a shoe, or of a pair, becomes a left and a right shoe standing on the floor, toes forward.
 * From the side: the outline of the nearer shoe is puffed up until it is as wide as a shoe, with a flat sole and an open collar.
 * From above: the outline gives the shape of the sole, the height is that of a usual shoe. */
import { FIG, PX, cv, ctx2, clamp, smooth, alphaOf, runsAt, away, sized, turned, trimmed, boxBlur, mirrored, lean, wrap, fitBack, meet, shell } from './tryon3d.js';
import { lab } from './images.js';

export const FEET = 27, FLOOR = 597, SHOE = 98;                 // the middle of each foot from the middle of the figure, the floor, how long a shoe is
const OUT = 7 * Math.PI / 180, K = .5;                           // toes turned out a little; a shoe is shaped at twice its size, for a smooth outline
const curve = pts => x => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return p + (q - p) * smooth(0, 1, (x - a) / (b - a)); } return pts[pts.length - 1][1]; };
/* half the width of a sole along its length, heel to toe (1 = the ball of the foot), round at both ends */
const PLAN = curve([[0, .7], [.1, .76], [.2, .8], [.36, .77], [.52, .87], [.68, .99], [.76, 1], [.88, .95], [1, .86]]);
const HEEL = d => Math.sqrt(Math.max(0, 1 - (clamp(.13 - d, 0, .13) / .13) ** 2)), TOE = u => Math.sqrt(Math.max(0, 1 - (Math.max(0, u - .8) / .2) ** 2.3));      // d: from the back of the heel
const median = v => v.length ? v.sort((p, q) => p - q)[v.length >> 1] : 0;

/* the shoes in a picture that don't touch each other: their boxes, the biggest first */
function apart(c) {
  const k = Math.min(1, 160 / Math.max(c.width, c.height)), s = sized(c, c.width * k, c.height * k), W = s.width, H = s.height, on = alphaOf(s), out = [];
  for (let i = 0; i < on.length; i++) {
    if (!on[i]) continue;
    const q = [i], b = { x0: W, y0: H, x1: 0, y1: 0, n: 0 }; on[i] = 0;
    while (q.length) { const j = q.pop(), x = j % W, y = (j / W) | 0; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; for (const t of [x ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y ? j - W : -1, y < H - 1 ? j + W : -1]) if (t >= 0 && on[t]) { on[t] = 0; q.push(t); } }
    out.push(b);
  }
  out.sort((p, q) => q.n - p.n);
  return out.filter(b => b.n > out[0].n * .45).map(b => ({ x: b.x0 / k, y: b.y0 / k, w: (b.x1 - b.x0 + 1) / k, h: (b.y1 - b.y0 + 1) / k }));
}
const only = (c, b) => { const o = cv(b.w, b.h); ctx2(o).drawImage(c, -b.x, -b.y); return trimmed(o); };
/* how much of the outline stays the same in a mirror (1 = all of it) */
function alike(c) {
  const s = sized(c, 90, Math.max(8, 90 * c.height / c.width)), a = alphaOf(s), b = alphaOf(mirrored(s)); let both = 0, any = 0;
  for (let i = 0; i < a.length; i++) { both += a[i] & b[i]; any += a[i] | b[i]; }
  return both / Math.max(1, any);
}

/* ---------- from the side ---------- */
/* The nearer shoe of a pair. The other one has nearly the same shape, only a little further along and higher up. So the picture is tried as two
   copies of one shoe, moved by every likely amount: with the right one the two copies make the whole outline, there's a line in the picture
   where the near one lies over the far one, and the part of the far one that shows looks like the same part of the near one */
function twoShoes(c) {
  const k = Math.min(1, 120 / c.width, Math.sqrt(5200 / (c.width * c.height * .6))), M = 5, s = cv(c.width * k + 2 * M, c.height * k + 2 * M), W = s.width, H = s.height, N = W * H, sx = ctx2(s), px = [];
  sx.imageSmoothingQuality = 'high'; sx.drawImage(c, M, M, c.width * k, c.height * k);
  const on = alphaOf(s), d = sx.getImageData(0, 0, W, H).data; for (let i = 0; i < N; i++) if (on[i]) px.push(i);
  const lum = new Float32Array(N), soft = new Float32Array(N), cover = new Float32Array(N); for (const i of px) { cover[i] = 1; soft[i] = lum[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]; }
  for (const a of [soft, cover]) { boxBlur(a, W, H, 4); boxBlur(a, W, H, 4); }
  const deep = away(on.map(v => 1 - v), W, H), fine = new Float32Array(N), step = new Float32Array(N), line = new Float32Array(N); for (const i of px) fine[i] = lum[i] - soft[i] / Math.max(.05, cover[i]);
  for (const i of px) if (deep[i] > 2.5) { let t = 0; for (let q = 0; q < 3; q++) t += (d[(i + 1) * 4 + q] - d[(i - 1) * 4 + q]) ** 2 + (d[(i + W) * 4 + q] - d[(i - W) * 4 + q]) ** 2; step[i] = Math.sqrt(t); }
  let usual = 0, un = 0; for (const i of px) if (deep[i] > 3.5) { let v = 0; for (let b = -W; b <= W; b += W) for (let a = -1; a <= 1; a++) v = Math.max(v, step[i + a + b]); line[i] = v; usual += v; un++; }
  usual = Math.max(1, usual / Math.max(1, un));
  const near = new Uint8Array(N), seen = new Uint8Array(N), P = Int32Array.from(px), n = P.length, all = [], low = new Int32Array(W).fill(-1); for (const i of px) low[i % W] = Math.max(low[i % W], (i / W) | 0);
  const put = (dx, dy, z) => {
    const ax = W / 2 * (1 - z) + dx * W, ay = (H - 1) * (1 - z) - dy * W; near.fill(0); seen.fill(0); let m = 0, miss = 0;
    for (let q = 0; q < n; q++) { const i = P[q], y = (i / W) | 0, X = Math.round(ax + (i - y * W) * z), Y = Math.round(ay + y * z); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (on[j]) { near[i] = 1; seen[i] = 1; seen[j] = 1; m++; } }
    for (let q = 0; q < n; q++) if (!seen[P[q]]) miss++;
    return { dx, dy, z, ax, ay, v: miss / n * 6 + m / n, part: m / n, miss: miss / n };
  };
  const judge = o => {
    put(o.dx, o.dy, o.z); let e = 0, m = 0, a1 = 0, b1 = 0, ab = 0, aa = 0, bb = 0, t = 0;
    for (let q = 0; q < n; q++) {
      const i = P[q]; if (!near[i]) continue;
      if (deep[i] > 3.5 && !(near[i - 1] && near[i + 1] && near[i - W] && near[i + W])) { e += line[i]; m++; }
      if (deep[i] < 2) continue; const y = (i / W) | 0, j = Math.round(o.ay + y * o.z) * W + Math.round(o.ax + (i - y * W) * o.z); if (near[j] || deep[j] < 2) continue;
      const a = fine[i], b = fine[j]; a1 += a; b1 += b; ab += a * b; aa += a * a; bb += b * b; t++;
    }
    const va = aa / t - (a1 / t) ** 2, vb = bb / t - (b1 / t) ** 2; o.sure = (m > 6 ? e / m / usual * .5 : 0) + (t > 20 ? (ab / t - a1 * b1 / t / t) / Math.sqrt(Math.max(1e-6, va * vb)) : 0);
    // at the end where the far one sticks out, its sole is higher up than the near one's
    let l = W, r = 0; for (let q = 0; q < n; q++) if (near[P[q]]) { const x = P[q] % W; if (x < l) l = x; if (x > r) r = x; }
    let up = 0, cols = 0; const side = (a, b, f) => { let floor = 0, k = 0; for (let x = f; k < W * .12 && x >= l && x <= r; x += a > f ? -1 : 1) { floor = Math.max(floor, low[x]); k++; } for (let x = a; x < b; x++) if (low[x] >= 0) { up += clamp((floor - low[x]) / (o.dy * W), 0, 1.2); cols++; } };
    side(r + 1, W, r); side(0, l, l); if (cols) o.sure += (up / cols - .5) * Math.min(1, cols / (W * .05)) * .8;
    return o;
  };
  for (const z of [1, .93, .86]) for (let dx = -.42; dx <= .421; dx += .02) for (let dy = .05; dy <= .5 && dy * W < H * .7; dy += .015) all.push(put(dx, dy, z));
  const by = o => o.v - .45 * Math.min(2, o.sure); let best = all.sort((p, q) => p.v - q.v).slice(0, 60).map(judge).sort((p, q) => by(p) - by(q))[0]; if (!best) return null;
  for (const [ez, ed] of [[.035, .01], [.018, .005]]) { const b = best; for (const z of [-ez, 0, ez]) for (const x of [-ed, 0, ed]) for (const y of [-ed, 0, ed]) { const o = judge(put(b.dx + x, b.dy + y, Math.min(1.02, b.z + z))); if (by(o) < by(best)) best = o; } }
  return { ...best, ax: (best.ax + M * best.z - M) / k, ay: (best.ay + M * best.z - M) / k };      // a point (x, y) of the near shoe is at (ax + x·z, ay + y·z) on the other one
}
function nearShoe(c) {
  const two = apart(c); if (two.length > 1) return only(c, two[0].y + two[0].h > two[1].y + two[1].h ? two[0] : two[1]);      // not touching: the one in front
  const o = twoShoes(c), k = Math.min(1, 480 / c.width), s = sized(c, c.width * k, c.height * k), W = s.width, H = s.height, on = alphaOf(s), m = new Float32Array(W * H);
  if (!o || o.miss > .06 || o.part > .86 || o.sure < .68 + .5 * smooth(.58, .7, o.part)) return c;      // one shoe
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = Math.round(o.ax * k + x * o.z), Y = Math.round(o.ay * k + y * o.z); if (on[y * W + x] && X >= 0 && Y >= 0 && X < W && Y < H && on[Y * W + X]) m[y * W + x] = 1; }
  boxBlur(m, W, H, 1); boxBlur(m, W, H, 1);
  const a = cv(W, H), im = ctx2(a).createImageData(W, H); for (let i = 0; i < m.length; i++) im.data[i * 4 + 3] = clamp((m[i] - .5) * 3 + .5, 0, 1) * 255; ctx2(a).putImageData(im, 0, 0);
  const r = sized(c, c.width, c.height), x = ctx2(r); x.globalCompositeOperation = 'destination-in'; x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, r.width, r.height);
  return trimmed(r);
}
/* the two points a shoe rests on: the heel and the ball of the foot (the edge under the middle of the outline seen from below) */
function stand(low) {
  const hull = [], W = low.length;
  for (let x = 0; x < W; x++) { if (low[x] < 0) continue; const p = [x, low[x]]; while (hull.length > 1) { const [a, b] = hull.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) hull.pop(); else break; } hull.push(p); }
  const i = Math.max(1, hull.findIndex(q => q[0] >= W * .5)); return hull.length > 1 ? [hull[i - 1][0], hull[i][0]] : [0, W - 1];
}
/* standing on the floor: the line it rests on made level */
function level(c) {
  const W = c.width, H = c.height, on = alphaOf(c), low = new Int32Array(W).fill(-1);
  for (let x = 0; x < W; x++) for (let y = H - 1; y >= 0; y--) if (on[y * W + x]) { low[x] = y; break; }
  const [a, b] = stand(low), s = (low[b] - low[a]) / Math.max(1, b - a);
  return b - a > W * .2 && Math.abs(s) > .008 && Math.abs(s) < .3 ? turned(c, -Math.atan(s)) : c;
}
/* a flat sole: where it's only a little above the floor (an uneven edge, a warped photo) it's carried down to it. A real heel and a raised toe stay */
function flat(c) {
  const W = c.width, H = c.height, x = ctx2(c), im = x.getImageData(0, 0, W, H), d = im.data, S = new Uint8ClampedArray(d);
  for (let X = 0; X < W; X++) {
    let b = H - 1; while (b >= 0 && S[(b * W + X) * 4 + 3] < 128) b--; if (b < H * .3) continue;
    const g = (H - 1 - b) / W, u = X / W, keep = Math.max(smooth(.03, .065, g), smooth(.78, .92, u), 1 - smooth(0, .03, u)), to = Math.round(b + (H - 1 - b) * (1 - keep)), part = Math.round(W * .035); if (to <= b) continue;
    for (let y = to; y > b - part; y--) { const f = Math.max(0, Math.min(b, Math.round(b - part + (y - b + part) * part / (part + to - b)))); for (let k = 0; k < 4; k++) d[(y * W + X) * 4 + k] = S[(f * W + X) * 4 + k]; }
    for (let y = to + 1; y < H; y++) d[(y * W + X) * 4 + 3] = 0;
  }
  x.putImageData(im, 0, 0);
  return c;
}
/* how high the shoe is in every column */
function heights(c) { const W = c.width, H = c.height, on = alphaOf(c), h = new Float32Array(W); for (let x = 0; x < W; x++) { let y = 0; while (y < H && !on[y * W + x]) y++; h[x] = H - y; } return h; }
/* which way it points: the toe is the low end (on slides and sandals the strap is nearer the toe) */
function toeRight(c, sub) {
  const h = heights(c), W = h.length, avg = (a, b) => { let s = 0, n = 0; for (let x = Math.round(a * W); x < b * W; x++) { s += h[x]; n++; } return s / Math.max(1, n); };
  const top0 = Math.max(...h), low = W > top0 * 1.9 && Math.max(avg(.02, .16), avg(.84, .98)) < top0 * .52;
  if (low || sub === 'slides' || sub === 'sandals') { let s = 0, n = 0; for (let x = 0; x < W; x++) if (h[x] > top0 * .6) { s += x; n++; } return s / Math.max(1, n) > W / 2; }
  return avg(.02, .24) > avg(.76, .98);
}
function sideShoe(c, sub) { const n = level(nearShoe(c)); return toeRight(n, sub) ? n : mirrored(n); }

function fromSide(P, back) {
  const n = sideShoe(P.c, P.sub), L = SHOE / K, h = clamp(n.height / n.width * L, 36, 156), box = { x: 80, y: FIG.H - 60 - h, w: L, h }, tex = flat(sized(n, box.w * PX, box.h * PX));
  let b = null;
  if (back) { const m = mirrored(sideShoe(back, P.sub)), r = (m.width / m.height) / (n.width / n.height); if (r > .72 && r < 1.4) { b = fitBack(m, tex, false); meet(tex, b); } }
  // its outline in figure units: how high it is in every column, and where the back of the heel is in every row
  const s = sized(tex, L, h), W = s.width, H = s.height, on = alphaOf(s), q = heights(s), top = i => q[clamp(Math.round(i), 0, W - 1)], open = !['slides', 'sandals'].includes(P.sub);
  const soft = (v, r) => Float32Array.from(v, (_, i) => { let t = 0, n = 0; for (let k = -r; k <= r; k++) if (v[i + k] >= 0) { t += v[i + k]; n++; } return n ? t / n : 0; });
  const first = new Float32Array(H).fill(-1); for (let y = H - 1; y >= 0; y--) { const r = runsAt(on, W, y); first[y] = r.length ? r[0][0] : y < H - 1 ? first[y + 1] : 0; }
  const even = soft(q, 5), heel = soft(first, 3), rear = y => heel[clamp(Math.round(y), 0, H - 1)];
  // the opening for the foot: from the top corner at the heel to the top of the tongue
  let t = Math.round(L * .36); for (let i = Math.round(L * .26); i < L * .6; i++) if (top(i) > top(t) + .5) t = i;
  let high = 0; for (let i = 0; i < L * .3; i++) high = Math.max(high, top(i));
  let a = 0; while (a < L * .24 && top(a) < high * .9) a++;
  const e = Math.max(a + L * .16, t - L * .03), hold = cv(FIG.W, FIG.H);
  if (open) {
    const x = ctx2(hold), y0 = h - top(a + 3); x.beginPath(); x.moveTo(box.x + rear(y0 + 1), box.y - 30);
    for (let y = y0 + 1; y <= y0 + 7; y++) x.lineTo(box.x + rear(y), box.y + y);
    for (let i = a; i <= e; i += 2) x.lineTo(box.x + i, box.y + h - top(i) + 7);
    x.lineTo(box.x + e, box.y - 30); x.closePath(); x.fill();
  }
  // how thick it is: as wide as the sole down there, rounding off towards the top; at the collar it stays open
  const thick = (X, Y, R) => {
    const i = clamp(Math.round(X - box.x), 0, W - 1), u = i / L, up = box.y + h - Y, v = clamp(up / Math.max(8, even[i]), 0, 1), k = open ? 1 - smooth(e - 6, e + 26, i) : 0;
    const dome = Math.sqrt(Math.max(0, 1 - Math.max(0, (v - .3) / .7) ** 2.3)), T = 36 * PLAN(u) * HEEL((X - box.x - rear(Y - box.y)) / L) * TOE(u) * (dome * (1 - k) + (1 - .14 * smooth(.25, 1, v)) * k), m = R * 1.35 + 400 * (1 - smooth(20, 46, up));
    return T * m / Math.pow(T ** 4 + m ** 4, .25);
  };
  const f = wrap(tex, box, 1.2), g = b && wrap(b, box, 1.2);
  const m = shell([{ tex: f.tex, back: g && g.tex, box: f.box, shape: tex, sbox: box, kind: 'cloth', key: 'shoes', order: 1, gloss: .05 }], open ? [hold] : [], [], { thick })[0];
  if (!m) return null;
  plate(m, box, f.box, s, thick);
  const mid = open ? (a + e) / 2 : L * .25, collar = Math.min(...Array.from({ length: 9 }, (_, i) => top(a + 4 + (e - a - 8) * i / 8))) * K;
  return { mesh: pair(m, box.x + mid, box.y + h), collar: clamp(collar, 12, 70), bed: open ? null : clamp(top(L * .12) * K - 1, 3, 16) };
}
/* the underside, along the bottom of the outline: you can't look into the shoe where the toe is raised or under the arch */
function plate(m, box, tb, s, thick) {
  const W = s.width, H = s.height, on = alphaOf(s), low = []; for (let x = 0; x < W; x++) { let y = H - 1; while (y > 0 && !on[y * W + x]) y--; low.push(y); }
  const n0 = m.V.length / 8, N = 60, V = new Float32Array(N * 16), I = [], ev = x => { let t = 0, n = 0; for (let k = -3; k <= 3; k++) if (low[x + k] !== undefined) { t += low[x + k]; n++; } return t / n; };
  for (let i = 0; i < N; i++) {
    const x = clamp(Math.round((.5 - .5 * Math.cos(Math.PI * i / (N - 1))) * (W - 1)), 1, W - 2), y = ev(x) + .5, d = (ev(Math.min(W - 1, x + 2)) - ev(Math.max(0, x - 2))) / 4, l = Math.hypot(d, 1), X = box.x + x + d / l * .9, Y = box.y + y - .9 / l, nl = Math.hypot(d, .35), T = Math.min(thick(X, Y, 1e3) * .92, 1.7 * Math.min(x, W - 1 - x));
    for (const e of [0, 1]) V.set([X, Y, e ? T : -T, -d / nl, .35 / nl, 0, (X - tb.x) / tb.w, (box.y + Math.max(0, y - 3) - tb.y) / tb.h], (i * 2 + e) * 8);
    if (i) { const a = n0 + i * 2 - 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const all = new Float32Array(m.V.length + V.length); all.set(m.V); all.set(V, m.V.length);
  const J = new (all.length / 8 > 65535 ? Uint32Array : Uint16Array)(m.I.length + I.length); J.set(m.I.subarray(0, m.nF)); J.set(I, m.nF); J.set(m.I.subarray(m.nF), m.nF + I.length);
  m.V = all; m.I = J; m.nF += I.length;
}
/* a bare foot, seen in slides and sandals. bed: how high the footbed is */
const FOOT_W = curve([[0, .56], [.08, .68], [.25, .72], [.45, .74], [.62, .92], [.72, 1], [.84, .95], [1, .7]]), FOOT_H = curve([[0, 15], [.06, 23], [.14, 30], [.26, 33], [.36, 28], [.46, 21.5], [.56, 16], [.7, 11], [.85, 8], [1, 6]]);
export function bareFoot(f, bed, color) {
  const NV = 40, NX = 20, V = [], I = [], cs = Math.cos(f * OUT), sn = Math.sin(f * OUT), len = SHOE * .9;
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NX; i++) {
    const v = .5 - .5 * Math.cos(Math.PI * j / NV), q = -Math.cos(Math.PI * i / NX), t = Math.abs(2 * v - 1), hw = 14 * FOOT_W(v) * Math.sqrt(Math.max(0, 1 - (Math.max(0, t - .84) / .16) ** 2)), x = q * hw, z = (v * .9 + .05 - .25) * SHOE;
    V.push([FIG.CX + f * FEET + x * cs + z * sn, FLOOR - bed - FOOT_H(v) * Math.pow(Math.max(0, 1 - Math.abs(q) ** (4.6 - 2 * smooth(.3, .6, v))), .5) * Math.sqrt(Math.max(0, 1 - t ** 12)), z * cs - x * sn, 0, 0, 0, .5, .5]);
    if (j && i) { const a = (j - 1) * (NX + 1) + i - 1, b = a + NX + 1; I.push(a, b, b + 1, a, b + 1, a + 1); }
  }
  const tex = cv(4, 4), x = ctx2(tex); x.fillStyle = color; x.fillRect(0, 0, 4, 4);
  return { ...solid(V, I), tex, back: null, kind: 'skin', gloss: .06, order: 0, key: 'foot' };
}
/* triangles → a mesh; which way each point faces comes from the triangles round it */
function solid(V, I) {
  for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [V[I[i]], V[I[i + 1]], V[I[i + 2]]], u = [b[0] - a[0], a[1] - b[1], b[2] - a[2]], w = [c[0] - a[0], a[1] - c[1], c[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const p of [a, b, c]) { p[3] += n[0]; p[4] -= n[1]; p[5] += n[2]; } }
  const all = new Float32Array(V.length * 8); V.forEach((p, i) => { const l = Math.hypot(p[3], p[4], p[5]) || 1; all.set([p[0], p[1], p[2], p[3] / l, p[4] / l, p[5] / l, p[6], p[7]], i * 8); });
  return { V: all, I: Uint16Array.from(I), nF: I.length };
}
/* the shaped shoe, turned to face forward, once for each foot; the side in the photo is the outer side of both */
function pair(m, x0, y0) {
  const n = m.V.length / 8, V = new Float32Array(m.V.length * 2), nF = m.nF, nB = m.I.length - nF, I = 2 * n > 65535 ? new Uint32Array(m.I.length * 2) : new Uint16Array(m.I.length * 2);
  [-1, 1].forEach((f, s) => {
    const c = Math.cos(f * OUT), d = Math.sin(f * OUT), o = s * n;
    for (let i = 0; i < n; i++) {
      const a = i * 8, b = (o + i) * 8, X = m.V[a + 2] * K * f, Z = (m.V[a] - x0) * K, nX = m.V[a + 5] * f, nZ = m.V[a + 3];
      V[b] = FIG.CX + f * FEET + X * c + Z * d; V[b + 1] = FLOOR + (m.V[a + 1] - y0) * K; V[b + 2] = Z * c - X * d;
      V[b + 3] = nX * c + nZ * d; V[b + 4] = m.V[a + 4]; V[b + 5] = nZ * c - nX * d; V[b + 6] = m.V[a + 6]; V[b + 7] = m.V[a + 7];
    }
    const put = (from, len, to) => { for (let i = 0; i < len; i += 3) { I[to + i] = o + m.I[from + i]; I[to + i + 1] = o + m.I[from + i + (f > 0 ? 2 : 1)]; I[to + i + 2] = o + m.I[from + i + (f > 0 ? 1 : 2)]; } };
    put(0, nF, s * nF); put(nF, nB, 2 * nF + s * nB);
  });
  return { ...m, V, I, nF: 2 * nF };
}

/* ---------- from above ---------- */
/* both shoes with their toes at the bottom of the picture, left and right as you'd see them on someone in front of you */
function twoFromAbove(c) {
  const dip = c => { const W = c.width, H = c.height, on = alphaOf(c), v = new Float32Array(W); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on[y * W + x]) v[x]++; const peak = (a, b) => Math.max(...v.slice(Math.round(a * W), Math.round(b * W))); let at = W >> 1; for (let i = Math.round(W * .34); i < W * .66; i++) if (v[i] < v[at]) at = i; return { at, deep: v[at] / Math.max(1, Math.min(peak(.05, .4), peak(.6, .95))) }; };
  const lying = c.width > c.height * 1.45 || (c.width > c.height * .62 && dip(c).deep > .5 && dip(turned(c, Math.PI / 2)).deep < dip(c).deep * .9), s = lying ? turned(c, Math.PI / 2) : c, two = apart(s);
  let parts;
  if (two.length > 1) parts = two.slice(0, 2).sort((p, q) => p.x + p.w / 2 - q.x - q.w / 2).map(b => only(s, b));
  else if (s.width < s.height * .62) parts = [s];
  else { const at = dip(s).at, cut = (a, b) => { const o = cv(b - a, s.height); ctx2(o).drawImage(s, -a, 0); return trimmed(o); }; parts = [cut(0, at), cut(at, s.width)]; }
  // toes at the bottom
  if (parts.reduce((t, q) => t + toeDown(q), 0) < 0) { parts = parts.map(q => turned(q, Math.PI)); if (parts.length > 1) parts.reverse(); }
  return parts;
}
/* more than 0: the toe is at the bottom. The toe end is the wider one, and at the heel end you look into the shoe: another colour in the middle than round it */
function toeDown(c) {
  const s = sized(c, 60, clamp(60 * c.height / c.width, 60, 240)), W = s.width, H = s.height, d = ctx2(s).getImageData(0, 0, W, H).data, on = alphaOf(s);
  const wide = (a, b) => { let t = 0, n = 0; for (let y = Math.round(a * H); y < b * H; y++) { const r = runsAt(on, W, y); if (r.length) t += r[r.length - 1][1] - r[0][0]; n++; } return t / Math.max(1, n); };
  const hole = (a, b) => {
    const m = [0, 0, 0, 0], e = [0, 0, 0, 0];
    for (let y = Math.round(a * H); y < b * H; y++) { const r = runsAt(on, W, y); if (!r.length) continue; const l = r[0][0], w = r[r.length - 1][1] - l; for (let x = l; x < l + w; x++) { const t = Math.abs((x + .5 - l) / w - .5) * 2, q = t < .42 ? m : t > .62 && t < .84 ? e : null; if (!q) continue; const i = (y * W + x) * 4, k = lab(d[i], d[i + 1], d[i + 2]); q[0] += k[0]; q[1] += k[1]; q[2] += k[2]; q[3]++; } }
    return m[3] && e[3] ? Math.hypot(m[0] / m[3] - e[0] / e[3], m[1] / m[3] - e[1] / e[3], m[2] / m[3] - e[2] / e[3]) : 0;
  };
  return clamp((wide(.64, .88) - wide(.12, .36)) / W / .12, -1, 1) * .8 + clamp((hole(.14, .36) - hole(.64, .86)) / 14, -1, 1);
}
const TOP = curve([[0, 21], [.05, 28], [.13, 31], [.25, 28], [.36, 31], [.42, 31], [.52, 25.5], [.64, 19.5], [.76, 15.5], [.88, 12.5], [.96, 10], [1, 8]]), SOLE = 6.5;
const STRAP = curve([[0, 8], [.36, 8], [.46, 21], [.52, 24], [.62, 20], [.74, 15.5], [.82, 12], [.88, 8], [1, 7.5]]);      // slides: a flat footbed with a strap over it
function oneFromAbove(c, f, bare) {
  const TALL = bare ? STRAP : TOP;
  const a0 = alphaOf(c), pts = []; for (let y = Math.round(c.height * .1); y < c.height * .9; y += 3) { const r = runsAt(a0, c.width, y); if (r.length) pts.push({ y, x: (r[0][0] + r[r.length - 1][1]) / 2 }); }
  const b = lean(pts); if (Math.abs(b) > .02 && Math.abs(b) < .45) c = turned(c, Math.atan(b));
  const wd = clamp(c.width / c.height * SHOE, 30, 41), box = { x: 0, y: 0, w: wd, h: SHOE }, tex = sized(c, wd * PX * 2, SHOE * PX * 2), W = tex.width, H = tex.height, on = alphaOf(tex);
  // an outline, evened out: its left and right edge in every row, and where a point of it is. q: -1 left edge, 1 right edge; v: 0 heel, 1 toe
  const outline = m => {
    const lo = new Float32Array(H), hi = new Float32Array(H); let l = W * .3, r = W * .7, y0 = -1, y1 = 0;
    for (let y = 0; y < H; y++) { const q = runsAt(m, W, y); if (q.length) { l = q[0][0]; r = q[q.length - 1][1]; if (y0 < 0) y0 = y; y1 = y; } lo[y] = l; hi[y] = r; }
    const flat = v => { const o = Float32Array.from(v); for (let y = y0; y <= y1; y++) { let s = 0, n = 0; for (let k = -9; k <= 9; k++) if (y + k >= y0 && y + k <= y1) { s += v[y + k]; n++; } o[y] = s / n; } return o; };
    return { A: flat(lo), B: flat(hi), y0: Math.max(0, y0), y1 };
  };
  const out = outline(on), { A, B } = out, foot = (A[Math.round(H * .25)] + B[Math.round(H * .25)]) / 2;
  const at = (g, v, q) => { const y = g.y0 + clamp(v, 0, 1) * (g.y1 - g.y0), i = Math.round(y), end = Math.sqrt(Math.max(0, 1 - (Math.max(0, Math.abs(2 * v - 1) - .93) / .07) ** 2)), m = (g.A[i] + g.B[i]) / 2, px = m + q * (g.B[i] - g.A[i]) / 2 * end; return { px, py: y, x: (px - foot) / W * wd, z: (y / H - .25) * SHOE, v: y / H }; };
  // the edge of the sole seen beside the upper: how far in from the outline its colour goes (0: no edge to be seen)
  const D = ctx2(tex).getImageData(0, 0, W, H).data, rgb = (x, y) => { const i = (y * W + clamp(Math.round(x), 0, W - 1)) * 4; return lab(D[i], D[i + 1], D[i + 2]); }, rims = [];
  for (let y = Math.round(H * .08); y < H * .95; y += 6) for (const [e, t] of [[A[y], 1], [B[y], -1]]) {
    const w = (B[y] - A[y]) / 2, c = rgb(e + t * 4, y); let n = 4; while (n < w * .5) { const q = rgb(e + t * n, y); if (Math.hypot((q[0] - c[0]) * .8, q[1] - c[1], q[2] - c[2]) > 15) break; n += 1; }
    rims.push(n);
  }
  rims.sort((p, q) => p - q); const typ = rims[rims.length >> 1] || 0, rim = typ > W * .16 ? 0 : (rims[Math.floor(rims.length * .7)] || 0) + 2;
  const inner = rim ? (() => { const d = away(on.map(v => 1 - v), W, H); return outline(on.map((v, i) => { const x = i % W, y = (i / W) | 0; return v && Math.min(d[i], x + 1, W - x, y + 1, H - y) > rim ? 1 : 0; })); })() : out;
  // where that edge is wider than usual, its colour would run up the side of the upper: there the upper gets its own colour from further in
  if (rim) {
    const d = away(on.map(v => 1 - v), W, H), avg = (a, b) => { const v = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 3) if (d[i] > a && d[i] < b) { const k = lab(D[i * 4], D[i * 4 + 1], D[i * 4 + 2]); for (let c = 0; c < 3; c++) v[c] += k[c]; n++; } return v.map(x => x / Math.max(1, n)); };
    const edge = avg(3, typ * .7), own = avg(rim * 1.5, rim * 3), far = (k, c) => Math.hypot((k[0] - c[0]) * .8, k[1] - c[1], k[2] - c[2]), run = new Uint8Array(W * H), q = [];
    const more = i => { if (run[i] || !on[i] || d[i] < rim * .6 || d[i] > rim * 2.6) return; const k = lab(D[i * 4], D[i * 4 + 1], D[i * 4 + 2]); if (far(k, edge) < far(k, own) * 1.7) { run[i] = 1; q.push(i); } };
    for (let i = 0; i < d.length; i++) if (d[i] < rim) more(i);
    while (q.length) { const i = q.pop(), x = i % W; if (x) more(i - 1); if (x < W - 1) more(i + 1); if (i >= W) more(i - W); if (i < d.length - W) more(i + W); }
    const from = new Int32Array(W * H), clear = away(run, W, H); away(clear.map((v, i) => v > 4 && d[i] > rim ? 1 : 0), W, H, from);
    const x = ctx2(tex), im = x.getImageData(0, 0, W, H);
    for (let i = 0; i < d.length; i++) if (d[i] > rim - 1 && clear[i] <= 4 && from[i] >= 0) for (let c = 0; c < 3; c++) im.data[i * 4 + c] = D[from[i] * 4 + c];
    x.putImageData(im, 0, 0);
  }
  const NV = 48, NX = 28, V = [], I = [], t = wrap(tex, { x: 0, y: 0, w: tex.width / PX, h: tex.height / PX }, 1.4), tb = t.box, cs = Math.cos(f * OUT), sn = Math.sin(f * OUT), row = j => .5 - .5 * Math.cos(Math.PI * j / NV);
  const push = (p, up, s = p) => { V.push([FIG.CX + f * FEET + p.x * cs + p.z * sn, FLOOR - up, p.z * cs - p.x * sn, 0, 0, 0, (s.px / PX - tb.x) / tb.w, (s.py / PX - tb.y) / tb.h]); return V.length - 1; };
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  // the upper: a dome over the inside of that edge
  const rows = []; for (let j = 0; j <= NV; j++) { const r = []; for (let i = 0; i <= NX; i++) { const q = -Math.cos(Math.PI * i / NX), p = at(inner, row(j), q); r.push(push(p, SOLE + (TALL(p.v) - SOLE) * Math.pow(Math.max(0, 1 - Math.abs(q) ** (5 - 2.4 * smooth(.3, .6, p.v))), .55) * Math.sqrt(Math.max(0, 1 - Math.abs(2 * row(j) - 1) ** 14)))); } rows.push(r); }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NX; i++) quad(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1]);
  // the sole: its edge as seen from above, then its side in the same colour
  for (const e of [-1, 1]) {
    let last = null;
    for (let j = 0; j <= NV; j++) {
      const v = row(j), o = at(out, v, e), k = at(inner, v, e), c = { px: o.px + (k.px - o.px) * .5, py: o.py + (k.py - o.py) * .5 }, up = rim ? SOLE - .8 : SOLE, s = rim ? c : { px: o.px - e * 5, py: clamp(o.py, 5, H - 6) };
      const cur = [push(k, SOLE, c), push(o, up, s), push(o, up, s), push(o, 0, s)];
      if (last) for (const m of rim ? [0, 2] : [2]) e > 0 ? quad(last[m], cur[m], cur[m + 1], last[m + 1]) : quad(last[m + 1], cur[m + 1], cur[m], last[m]);
      last = cur;
    }
  }
  // the opening for the foot
  if (!bare) { const x = ctx2(t.tex), M = -tb.x * PX; x.globalCompositeOperation = 'destination-out'; x.beginPath(); for (let k = 0; k < 64; k++) { const a = Math.PI * 2 * k / 64, p = at(inner, .235 + .165 * Math.sin(a), .72 * Math.cos(a)); x.lineTo(p.px + M, p.py + M); } x.closePath(); x.fill(); }
  return { ...solid(V, I), tex: t.tex, back: null, kind: 'cloth', gloss: .05, order: 1, key: 'shoes' };
}
function fromAbove(P) {
  const q = twoFromAbove(P.c), l = q[0], r = q[1] || mirrored(q[0]), bare = ['slides', 'sandals'].includes(P.sub);
  return { mesh: [oneFromAbove(l, -1, bare), oneFromAbove(r, 1, bare)], collar: bare ? 14 : 26, bed: bare ? SOLE + 1 : null };
}

/* is it a picture from above? Then a shoe's outline, and that of a pair side by side, is much the same in a mirror; from the side it isn't: one half is the flat sole */
function above(c, sub) {
  const r = c.width / c.height, two = apart(c), lie = q => alike(turned(q, Math.PI / 2));
  if (two.length > 1) { const [a, b] = two, tall = a.h > a.w * 1.2 && b.h > b.w * 1.2, wide = a.w > a.h * 1.2 && b.w > b.h * 1.2; return tall || (wide && Math.min(lie(only(c, a)), lie(only(c, b))) > .76); }
  if (r < .62) return true;
  if (r >= 1.45) return lie(c) > .8;
  return Math.max(alike(c), sub === 'boots' ? 0 : lie(c)) > (sub === 'boots' ? .84 : .76);
}
/* P: { c, sub }, the cut-out; back: the cut-out of the other photo, if there is one. Gives the meshes and how high the collar stands */
export function wearShoes(P, back) {
  const r = above(P.c, P.sub) ? fromAbove(P) : fromSide(P, back && !above(back, P.sub) ? back : null);
  return r && { ...r, meshes: [].concat(r.mesh) };
}
