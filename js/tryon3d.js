/* Kashkha · try-on in 3D: your own clothes pictures on a mannequin (or on their own), turned all the way round.
 * Every picture is puffed up into a soft shape on one shared shell (so nothing pokes through), lit, and drawn
 * with plain WebGL. The back of a piece is its back photo if you added one, otherwise a guess made from the front.
 * Free, works offline, nothing leaves the phone. */
import { loadImage, autoCutout, lab } from './images.js';
import { wearShoes, bareFoot, FEET } from './shoes3d.js';

export const FIG = { W: 372, H: 620, CX: 186, CY: 310 };
export const PX = 3;
const C = FIG.CX, G = 2, BACK = .92, ARM = 188, J = { y: 128, dx: 60 };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/* round for arms and legs, flatter for a wide body: a chest is wider than it is deep */
const depthOf = R => R * (.96 - .34 * smooth(12, 66, R));
export const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const ctx2 = c => c.getContext('2d', { willReadFrequently: true });

/* ======================= the shape: one soft shell ======================= */
/* ∇²u = -1 inside the outline, u = 0 outside: sqrt(2u) is then the radius of a round tube with that outline.
   sole: points where the shape stands on the floor and doesn't close */
function poisson(mask, nx, ny, h, sole) {
  const u = new Float32Array(nx * ny), rhs = h * h;
  let x0 = nx, x1 = 0, y0 = ny, y1 = 0;
  for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) if (mask[y * nx + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  let it = Math.min(700, 40 + 3 * Math.max(x1 - x0, y1 - y0)), om = 1.92;
  if (!sole && Math.max(x1 - x0, y1 - y0) > 70) {
    const cx = (nx + 1) >> 1, cy = (ny + 1) >> 1, m = new Uint8Array(cx * cy);
    for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) m[y * cx + x] = mask[y * 2 * nx + x * 2];
    const v = poisson(m, cx, cy, h * 2);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * nx + x; if (!mask[i]) continue;
      const a = y >> 1, b = x >> 1, c = Math.min(cy - 1, a + (y & 1)), d = Math.min(cx - 1, b + (x & 1));
      u[i] = (v[a * cx + b] + v[a * cx + d] + v[c * cx + b] + v[c * cx + d]) / 4;
    }
    it = 80; om = 1.75;
  }
  for (let n = 0; n < it; n++) {
    for (let y = y0; y <= y1; y++) {
      let i = y * nx + x0;
      for (let x = x0; x <= x1; x++, i++) {
        if (!mask[i]) continue;
        if (sole && sole[i]) u[i] += 1.6 * ((u[i - 1] + u[i + 1] + u[i - nx] + rhs) / 3 - u[i]);
        else u[i] += om * ((u[i - 1] + u[i + 1] + u[i - nx] + u[i + nx] + rhs) * .25 - u[i]);
      }
    }
  }
  return u;
}
export function boxBlur(a, W, H, r) {
  const t = new Float32Array(a.length), k = 1 / (2 * r + 1), sum = new Float32Array(W);
  for (let y = 0, o = 0; y < H; y++, o += W) {
    let s = 0; for (let x = -r; x <= r; x++) s += a[o + clamp(x, 0, W - 1)];
    const L = a[o], R = a[o + W - 1];
    for (let x = 0; x < W; x++) { t[o + x] = s * k; s += (x + r + 1 < W ? a[o + x + r + 1] : R) - (x - r > 0 ? a[o + x - r] : L); }
  }
  for (let y = -r; y <= r; y++) { const o = clamp(y, 0, H - 1) * W; for (let x = 0; x < W; x++) sum[x] += t[o + x]; }
  for (let y = 0, o = 0; y < H; y++, o += W) {
    const n = Math.min(H - 1, y + r + 1) * W, p = Math.max(0, y - r) * W;
    for (let x = 0; x < W; x++) { a[o + x] = sum[x] * k; sum[x] += t[n + x] - t[p + x]; }
  }
}
/* which cells of the mesh a picture reaches */
function reaches(c, box, LW, LH) {
  const s = sized(c, box.w, box.h), W = s.width, H = s.height, d = ctx2(s).getImageData(0, 0, W, H).data, kx = box.w / W / G, ky = box.h / H / G, on = new Uint8Array((LW - 1) * (LH - 1));
  const ix = v => clamp(Math.floor(box.x / G + v * kx), 0, LW - 2), iy = v => clamp(Math.floor(box.y / G + v * ky), 0, LH - 2);
  for (let y = 0; y < H; y++) { const r0 = iy(y - .7) * (LW - 1), r1 = iy(y + 1.7) * (LW - 1); for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 5) { const a = ix(x - .7), b = ix(x + 1.7); on[r0 + a] = on[r0 + b] = on[r1 + a] = on[r1 + b] = 1; } }
  return on;
}
/* layers, inner first: { tex, back?, shape, box: {x,y,w,h} in figure units, kind: 'skin'|'cloth', order, gloss, key }
 * The clothes share one shell; the figure has its own, inside it: an arm stays an arm where a sleeve ends.
 * hold: outlines (figure size) that keep the clothes open at the neck, cuffs and hems; arms: [{ mask, body, x, y, r }] the sleeves,
 * each a round tube of its own beside the body */
export function buildMeshes(layers, hold = [], arms = []) {
  const skin = layers.filter(l => l.kind === 'skin'), cloth = layers.filter(l => l.kind !== 'skin');
  return [...(skin.length ? shell(skin, [], []) : []), ...(cloth.length ? shell(cloth, hold, arms) : [])];
}
const EDGE = 4;
export function shell(layers, hold, arms, { thick } = {}) {
  const UW = FIG.W, UH = FIG.H;
  const drawn = (list, more) => { const c = cv(UW, UH), x = ctx2(c); x.imageSmoothingQuality = 'high'; for (const L of list) for (const pic of [L.shape || L.tex, L.shapeBack]) if (pic) { const b = L.shape ? L.sbox || L.box : L.box; x.drawImage(pic, b.x, b.y, b.w, b.h); } for (const h of more) x.drawImage(h, 0, 0); return c; };
  const shoes = layers.filter(L => L.key === 'shoes'), rest = drawn(layers.filter(L => L.key !== 'shoes'), hold), uc = shoes.length ? cv(UW, UH) : rest, ux = ctx2(uc);
  if (shoes.length) { ux.drawImage(rest, 0, 0); const c = drawn(shoes, []); ux.drawImage(c, 0, 0); arms = arms.concat({ mask: alphaOf(c), body: alphaOf(rest), r: 0, x: 0, y: 0, floor: 1 }); }
  const ud = ux.getImageData(0, 0, UW, UH).data, UA = new Float32Array(UW * UH);
  for (let i = 0; i < UA.length; i++) UA[i] = ud[i * 4 + 3] / 255;
  boxBlur(UA, UW, UH, 2); boxBlur(UA, UW, UH, 2);
  const ua = (x, y) => {
    x -= .5; y -= .5;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const g = (X, Y) => (X < 0 || Y < 0 || X >= UW || Y >= UH) ? 0 : UA[Y * UW + X];
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
  };
  const grad = (x, y) => [(ua(x + .7, y) - ua(x - .7, y)) / 1.4, (ua(x, y + .7) - ua(x, y - .7)) / 1.4];
  const LW = Math.floor(UW / G) + 1, LH = Math.floor(UH / G) + 1, N = LW * LH;
  const ins = new Uint8Array(N);
  for (let y = 1; y < LH - 1; y++) for (let x = 1; x < LW - 1; x++) ins[y * LW + x] = ua(x * G, y * G) >= .5 ? 1 : 0;
  // the parts: everything but the sleeves, then each sleeve with a round shoulder reaching into the body
  const main = Uint8Array.from(ins), masks = [main], sole = new Uint8Array(N);
  for (const q of arms) {
    const m = new Uint8Array(N), ds = away(q.mask, UW, UH), db = away(q.body, UW, UH);
    for (let y = 1; y < LH - 1; y++) for (let x = 1; x < LW - 1; x++) {
      const k = y * LW + x, j = Math.min(UH - 1, y * G) * UW + Math.min(UW - 1, x * G); if (!ins[k]) continue;
      const near = ds[j] < 5 && ds[j] < db[j];
      if (!ds[j] || near || Math.hypot(x * G - q.x, y * G - q.y) < q.r) m[k] = 1;
      if (near) main[k] = 0;
    }
    if (q.floor) {                                                    // shoes stand on the floor: they are as wide at the sole as above it
      let low = 0; for (let k = 0; k < N; k++) if (m[k]) low = Math.floor(k / LW);
      for (let k = 0; k < N - LW; k++) if (m[k] && !m[k + LW] && !ins[k + LW] && Math.floor(k / LW) > low - 3) sole[k] = 1;
    }
    masks.push(m);
  }
  const dz = R => (depthOf(R + .5) - depthOf(Math.max(0, R - .5))) / (R > .5 ? 1 : R + .5);
  const round = (mask, floor) => {
    const u = poisson(mask, LW, LH, G, floor && sole), Z = new Float32Array(N), M = new Float32Array(N * 3);
    for (let y = 1; y < LH - 1; y++) for (let x = 1; x < LW - 1; x++) {
      const k = y * LW + x; if (!mask[k]) continue;
      const gx = (u[k + 1] - u[k - 1]) / (2 * G), gy = (u[k + LW] - u[k - LW]) / (2 * G), a = ua(x * G, y * G);
      let R = Math.sqrt(2 * u[k]), d = -1, ax = 0, ay = 0, g = 0, rho = 0;
      // near the edge the lattice is coarse: use the true distance to the outline, so the edge rolls round cleanly
      if (a < .96) { [ax, ay] = grad(x * G, y * G); g = Math.hypot(ax, ay); if (g > 1e-4 && !(floor && ay < 0 && -ay > Math.abs(ax) * .8)) { d = clamp((a - .5) / g, 0, EDGE); rho = Math.max(d + .01, Math.hypot(gx, gy)); } }
      const w = smooth(.72, .96, a), Rt = d >= 0 ? Math.sqrt(Math.max(0, d * (2 * rho - d))) : 0;
      if (floor && thick) R = thick(x * G, y * G, R);
      if (d >= 0) R = Rt * (1 - w) + R * w;
      Z[k] = floor && thick ? R : depthOf(R);
      const f = dz(R);
      let nx = -f * gx, ny = -f * gy, nz = R, l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      if (d >= 0) {
        const ex = -ax / g * f * (rho - d), ey = -ay / g * f * (rho - d), ez = Rt, el = Math.hypot(ex, ey, ez) || 1;
        nx = ex / el * (1 - w) + nx * w; ny = ey / el * (1 - w) + ny * w; nz = ez / el * (1 - w) + nz * w;
      }
      M[k * 3] = nx; M[k * 3 + 1] = ny; M[k * 3 + 2] = nz;
    }
    // with a thickness of its own, which way the surface faces comes from the finished shape
    if (floor && thick) for (let k = LW; k < N - LW; k++) {
      if (!mask[k]) continue;
      const z = j => mask[j] ? Z[j] : 0, dn = sole[k] ? Z[k] : z(k + LW), a = ua((k % LW) * G, Math.floor(k / LW) * G), w = sole[k] ? 1 : smooth(.6, .97, a);
      let nx = -(z(k + 1) - z(k - 1)) / (2 * G), ny = -(dn - z(k - LW)) / (2 * G), l = Math.hypot(nx, ny, 1); nx /= l; ny /= l;
      M[k * 3] = M[k * 3] * (1 - w) + nx * w; M[k * 3 + 1] = M[k * 3 + 1] * (1 - w) + ny * w; M[k * 3 + 2] = M[k * 3 + 2] * (1 - w) + w / l;
    }
    return { Z, M };
  };
  const { Z, M: NF } = round(main);
  const fold = new Uint8Array(N);
  for (const m of masks.slice(1)) {
    const b = round(m, m === masks[masks.length - 1] && shoes.length);
    for (let k = 0; k < N; k++) {
      if (!m[k]) continue;
      const za = Z[k], zb = b.Z[k], K = 6 * Math.min(1, (za + zb) / 12) + .01, h = main[k] ? clamp(.5 + .5 * (zb - za) / K, 0, 1) : 1;      // the higher of the two, with a soft valley between
      Z[k] = za * (1 - h) + zb * h + K * h * (1 - h) * .5;
      for (let c = 0; c < 3; c++) NF[k * 3 + c] = NF[k * 3 + c] * (1 - h) + b.M[k * 3 + c] * h;
      if (main[k] ? Math.abs(za - zb) < 9 : main[k - 1] | main[k + 1] | main[k - LW] | main[k + LW]) fold[k] = 1;
    }
  }
  for (let n = 0; n < 3; n++) {
    const z0 = Float32Array.from(Z), n0 = Float32Array.from(NF), all = [-LW - 1, -LW, -LW + 1, -1, 1, LW - 1, LW, LW + 1], wt = [1, 2, 1, 2, 2, 1, 2, 1];
    for (let k = LW; k < N - LW; k++) {
      if (!fold[k]) continue;
      let z = z0[k] * 4, w = 4; const v = [n0[k * 3] * 4, n0[k * 3 + 1] * 4, n0[k * 3 + 2] * 4];
      for (let i = 0; i < 8; i++) { const j = k + all[i]; if (!ins[j]) continue; z += z0[j] * wt[i]; w += wt[i]; for (let c = 0; c < 3; c++) v[c] += n0[j * 3 + c] * wt[i]; }
      Z[k] = z / w; for (let c = 0; c < 3; c++) NF[k * 3 + c] = v[c] / w;
    }
  }
  for (let k = 0; k < N; k++) { const l = Math.hypot(NF[k * 3], NF[k * 3 + 1], NF[k * 3 + 2]) || 1; NF[k * 3] /= l; NF[k * 3 + 1] /= l; NF[k * 3 + 2] /= l; }
  // the outline itself: a point on every lattice edge it crosses (marching squares)
  const vx = [], vy = [], vz = [], vn = [], rim = [], eid = new Map(), lat = new Int32Array(N).fill(-1);
  const vert = k => { if (lat[k] < 0) { lat[k] = vx.length; rim.push(0); vx.push((k % LW) * G); vy.push(Math.floor(k / LW) * G); vz.push(Z[k]); vn.push(NF[k * 3], NF[k * 3 + 1], NF[k * 3 + 2]); } return lat[k]; };
  const cross = (a, b) => {
    const key = a < b ? a * N + b : b * N + a; let v = eid.get(key);
    if (v !== undefined) return v;
    const i0 = ins[a] ? a : b, o0 = ins[a] ? b : a;
    const px = (o0 % LW) * G, py = Math.floor(o0 / LW) * G, qx = (i0 % LW) * G, qy = Math.floor(i0 / LW) * G;
    let lo = 0, hi = 1;
    for (let n = 0; n < 8; n++) { const t = (lo + hi) / 2; if (ua(px + (qx - px) * t, py + (qy - py) * t) >= .5) hi = t; else lo = t; }
    const t = (lo + hi) / 2, x = px + (qx - px) * t, y = py + (qy - py) * t, [gx, gy] = grad(x, y), l = Math.hypot(gx, gy, .02) || 1;
    v = vx.length; vx.push(x); vy.push(y); eid.set(key, v);
    if (sole[i0] && o0 === i0 + LW) { rim.push(0); vz.push(Z[i0]); vn.push(NF[i0 * 3], NF[i0 * 3 + 1], NF[i0 * 3 + 2]); }
    else { rim.push(1); vz.push(0); vn.push(-gx / l, -gy / l, .02 / l); }
    return v;
  };
  const tris = [];
  for (let y = 0; y < LH - 1; y++) for (let x = 0; x < LW - 1; x++) {
    const c0 = y * LW + x, c1 = c0 + 1, c2 = c0 + LW + 1, c3 = c0 + LW, cell = y * (LW - 1) + x;
    const m = ins[c0] | ins[c1] << 1 | ins[c2] << 2 | ins[c3] << 3;
    if (!m) continue;
    if (m === 15) { tris.push(cell, vert(c0), vert(c3), vert(c1), cell, vert(c1), vert(c3), vert(c2)); continue; }
    const pts = [];
    for (const [a, b] of [[c0, c1], [c1, c2], [c2, c3], [c3, c0]]) { if (ins[a]) pts.push(vert(a)); if (ins[a] !== ins[b]) pts.push(cross(a, b)); }
    if ((m === 5 || m === 10) && ua((x + .5) * G, (y + .5) * G) < .5) { tris.push(cell, pts[0], pts[1], pts[5], cell, pts[2], pts[3], pts[4]); continue; }
    for (let i = 1; i < pts.length - 1; i++) tris.push(cell, pts[0], pts[i], pts[i + 1]);
  }
  for (let i = 0; i < tris.length; i += 4) {
    const a = tris[i + 1], b = tris[i + 2], c = tris[i + 3];
    if ((vx[b] - vx[a]) * (vy[c] - vy[a]) - (vx[c] - vx[a]) * (vy[b] - vy[a]) > 0) { tris[i + 2] = c; tris[i + 3] = b; }
  }
  // one mesh per layer on the shared points; outer layers sit a hair outside inner ones
  const meshes = [];
  layers.forEach((L, li) => {
    const off = (L.order ?? li) * .26;
    const okF = reaches(L.tex, L.box, LW, LH), okB = L.back ? reaches(L.back, L.box, LW, LH) : okF;
    const use = new Map(), fl = [], bl = [];
    const add = (i, list) => { for (let j = 1; j < 4; j++) { const g = tris[i + j]; if (!use.has(g)) use.set(g, use.size); list.push(use.get(g)); } };
    for (let i = 0; i < tris.length; i += 4) { if (okF[tris[i]]) add(i, fl); if (okB[tris[i]]) add(i, bl); }
    const n = use.size, V = new Float32Array(n * 2 * 8);
    for (const [g, i] of use) {
      const px = vx[g], py = vy[g], z = vz[g], nx = vn[g * 3], ny = vn[g * 3 + 1], nz = vn[g * 3 + 2];
      const s = (px - L.box.x) / L.box.w, t = (py - L.box.y) / L.box.h, a = i * 8, b = (n + i) * 8;
      const bln = Math.hypot(nx * BACK, ny * BACK, nz) || 1, bnx = nx * BACK / bln, bny = ny * BACK / bln, bnz = -nz / bln;
      if (rim[g]) { const ox = px + nx * off, oy = py + ny * off; V[a] = ox; V[a + 1] = oy; V[a + 2] = 0; V[b] = ox; V[b + 1] = oy; V[b + 2] = 0; }
      else {
        V[a] = px + nx * off; V[a + 1] = py + ny * off; V[a + 2] = z + nz * off;
        V[b] = px + bnx * off; V[b + 1] = py + bny * off; V[b + 2] = -z * BACK + bnz * off;
      }
      V[a + 3] = nx; V[a + 4] = ny; V[a + 5] = nz; V[a + 6] = s; V[a + 7] = t;
      V[b + 3] = bnx; V[b + 4] = bny; V[b + 5] = bnz; V[b + 6] = s; V[b + 7] = t;
    }
    const I = 2 * n > 65535 ? new Uint32Array(fl.length + bl.length) : new Uint16Array(fl.length + bl.length);
    I.set(fl, 0);
    for (let i = 0; i < bl.length; i += 3) { I[fl.length + i] = n + bl[i]; I[fl.length + i + 1] = n + bl[i + 2]; I[fl.length + i + 2] = n + bl[i + 1]; }
    meshes.push({ V, I, nF: fl.length, tex: L.tex, back: L.back || null, kind: L.kind || 'cloth', gloss: L.gloss || 0, order: L.order ?? li, key: L.key });
  });
  return meshes;
}

/* ======================= drawing ======================= */
const VS = `
attribute vec3 aP; attribute vec3 aN; attribute vec2 aT;
uniform mat4 uPV; uniform mat3 uR; uniform vec2 uC; uniform vec2 uOff; uniform float uMirror; uniform float uFloor; uniform float uBias;
varying vec3 vN; varying vec2 vT; varying vec3 vW; varying float vFade;
void main() {
  float y = aP.y, ny = aN.y;
  if (uMirror > .5) { y = 2.0 * uFloor - aP.y; ny = -aN.y; }
  vFade = uMirror > .5 ? smoothstep(uFloor - 170.0, uFloor, aP.y) : 1.0;
  vec3 p = uR * vec3(aP.x - uC.x, uC.y - y, aP.z);
  vN = uR * vec3(aN.x, -ny, aN.z);
  vT = aT; vW = p;
  gl_Position = uPV * vec4(p, 1.0);
  // the outer piece wins where the cloth faces you, the inner one where you look inside
  vec4 q = uPV * vec4(p.xy, p.z + uBias * clamp(vN.z * 4.0, -1.0, 1.0), 1.0);
  gl_Position.z = q.z / q.w * gl_Position.w;
  gl_Position.xy += uOff * gl_Position.w;
}`;
const FS = d => `${d ? '#extension GL_OES_standard_derivatives : enable\n' : ''}#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTex; uniform float uSkin; uniform float uGloss; uniform vec3 uEye; uniform vec3 uL; uniform float uRimK; uniform vec3 uRimC;
uniform float uMir; uniform float uRefl; uniform float uCov;
varying vec3 vN; varying vec2 vT; varying vec3 vW; varying float vFade;
void main() {
  vec4 c = texture2D(uTex, vT);
  float cov = 1.0;
  ${d ? 'if (uCov > .5) cov = clamp((c.a - .5) / max(fwidth(c.a), .004) + .5, 0.0, 1.0); else' : ''} if (c.a < .5) discard;
  if (cov < .06) discard;
  if (uSkin < .5 && gl_FrontFacing == (uMir > .5)) c.rgb *= .5;
  vec3 base = c.rgb / c.a, n = normalize(vN), V = normalize(uEye - vW), L = normalize(uL), L2 = normalize(vec3(.75, .05, .55));
  float w = clamp((dot(n, L) + .45) / 1.45, 0.0, 1.0), f = max(dot(n, L2), 0.0);
  float rim = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0), sp = pow(max(dot(n, normalize(L + V)), 0.0), 26.0);
  vec3 col = uSkin > .5
    ? base * (.46 + .58 * w + .12 * f) + vec3(1.0, .97, .92) * sp * (.10 + uGloss) + vec3(1.0) * rim * .07
    : base * (.62 + .44 * w + .08 * f) + vec3(1.0) * sp * uGloss + uRimC * rim * uRimK;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), cov);
  if (uMir > .5) { float a = uRefl * vFade * vFade; gl_FragColor = vec4(gl_FragColor.rgb * a, a); }
}`;
function persp(fovy, asp, n, f) {
  const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f);
  return m;
}
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
export function makeTurn(canvas, opt = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  gl.getExtension('OES_element_index_uint');
  const msaa = gl.getParameter(gl.SAMPLES) > 1; let der = !!gl.getExtension('OES_standard_derivatives');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  let fs; try { fs = sh(gl.FRAGMENT_SHADER, FS(der)); } catch (e) { der = false; fs = sh(gl.FRAGMENT_SHADER, FS(false)); }
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, fs); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const U = n => gl.getUniformLocation(pr, n), aP = gl.getAttribLocation(pr, 'aP'), aN = gl.getAttribLocation(pr, 'aN'), aT = gl.getAttribLocation(pr, 'aT');
  const o = Object.assign({ fov: 18, fill: .9, cy: 0, light: [-.55, .62, .85], rim: .035, rimColor: [1, 1, 1], reflect: 0, floor: 597 }, opt);
  let items = [];
  const texOf = src => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const free = () => { for (const it of items) { gl.deleteBuffer(it.vb); gl.deleteBuffer(it.ib); gl.deleteTexture(it.t); if (it.tb !== it.t) gl.deleteTexture(it.tb); } items = []; };
  function setScene(meshes) {
    free();
    items = meshes.map(m => {
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.V, gl.STATIC_DRAW);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.I, gl.STATIC_DRAW);
      const t = texOf(m.tex), tb = m.back ? texOf(m.back) : t;
      const big = m.I instanceof Uint32Array;
      return { vb, ib, t, tb, nF: m.nF, nB: m.I.length - m.nF, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, bytes: big ? 4 : 2, skin: m.kind === 'skin' ? 1 : 0, gloss: m.gloss, order: m.order };
    });
  }
  function draw(deg = 0, tiltDeg = 0) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    const fov = o.fov * Math.PI / 180, D = (FIG.H / 2) / o.fill / Math.tan(fov / 2);
    gl.uniformMatrix4fv(U('uPV'), false, mul(persp(fov, w / h, D * .5, D * 1.6), new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -D, 1])));
    const a = deg * Math.PI / 180, b = tiltDeg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    gl.uniformMatrix3fv(U('uR'), false, new Float32Array([ca, sa * sb, -sa * cb, 0, cb, sb, sa, -ca * sb, ca * cb]));
    gl.uniform2f(U('uC'), FIG.CX, FIG.CY); gl.uniform2f(U('uOff'), 0, o.cy);
    gl.uniform3f(U('uEye'), 0, 0, D); gl.uniform3fv(U('uL'), o.light);
    gl.uniform1f(U('uRimK'), o.rim); gl.uniform3fv(U('uRimC'), o.rimColor);
    gl.uniform1f(U('uFloor'), o.floor); gl.uniform1f(U('uRefl'), o.reflect);
    const soft = der && msaa && !o.reflect;
    gl.uniform1f(U('uCov'), soft ? 1 : 0);
    if (soft) { gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
    const pass = mirror => {
      gl.uniform1f(U('uMirror'), mirror); gl.uniform1f(U('uMir'), mirror);
      for (const it of items) {
        gl.bindBuffer(gl.ARRAY_BUFFER, it.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.ib);
        gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 32, 0);
        gl.enableVertexAttribArray(aN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 32, 12);
        gl.enableVertexAttribArray(aT); gl.vertexAttribPointer(aT, 2, gl.FLOAT, false, 32, 24);
        gl.uniform1f(U('uBias'), it.order * .5); gl.uniform1f(U('uSkin'), it.skin); gl.uniform1f(U('uGloss'), it.gloss); gl.uniform1i(U('uTex'), 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, it.t); gl.drawElements(gl.TRIANGLES, it.nF, it.type, 0);
        if (it.nB) { gl.bindTexture(gl.TEXTURE_2D, it.tb); gl.drawElements(gl.TRIANGLES, it.nB, it.type, it.nF * it.bytes); }
      }
    };
    if (o.reflect > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); pass(1); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); }
    pass(0);
  }
  /* where a figure point lands on the canvas, in CSS px (for the podium under the feet) */
  function project(x, y, z = 0, deg = 0, tilt = 0) {
    const w = canvas.clientWidth, h = canvas.clientHeight, fov = o.fov * Math.PI / 180, D = (FIG.H / 2) / o.fill / Math.tan(fov / 2), a = deg * Math.PI / 180, b = tilt * Math.PI / 180;
    const X = (x - FIG.CX) * Math.cos(a) + z * Math.sin(a), Z0 = -(x - FIG.CX) * Math.sin(a) + z * Math.cos(a), Y0 = FIG.CY - y, Y = Y0 * Math.cos(b) - Z0 * Math.sin(b), Z = Y0 * Math.sin(b) + Z0 * Math.cos(b), t = 1 / Math.tan(fov / 2), cz = D - Z;
    return { x: ((t / (w / h)) * X / cz + 1) / 2 * w, y: (1 - (t * Y / cz + o.cy)) / 2 * h, s: t * h / 2 / cz };
  }
  function dispose() { try { free(); const l = gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } catch (e) { /* gone */ } }
  return { gl, setScene, draw, project, dispose, opt: o };
}

/* ======================= placing your pictures on the figure ======================= */
export function trimmed(src) {
  const w = src.width, h = src.height, c = cv(w, h), x = ctx2(c); x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < h; y++) for (let X = 0; X < w; X++, i += 4) if (d[i] > 24) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0 || (!x0 && !y0 && x1 === w - 1 && y1 === h - 1)) return c;
  const o = cv(x1 - x0 + 1, y1 - y0 + 1); ctx2(o).drawImage(c, -x0, -y0);
  return o;
}
export const alphaOf = c => { const d = ctx2(c).getImageData(0, 0, c.width, c.height).data, a = new Uint8Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 110 ? 1 : 0; return a; };
export function runsAt(a, W, y) { const r = []; let x = 0; while (x < W) { if (a[y * W + x]) { const s = x; while (x < W && a[y * W + x]) x++; r.push([s, x]); } else x++; } return r; }
/* how deep inside the outline each pixel is (two passes, good to a few percent) */
function depthIn(a, W, H) {
  const d = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!a[i]) continue; d[i] = !x || !y ? 1 : Math.min(d[i - 1] + 1, d[i - W] + 1, d[i - W - 1] + 1.41, x < W - 1 ? d[i - W + 1] + 1.41 : 1); }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (!a[i]) continue; d[i] = x === W - 1 || y === H - 1 ? Math.min(d[i], 1) : Math.min(d[i], d[i + 1] + 1, d[i + W] + 1, d[i + W + 1] + 1.41, x ? d[i + W - 1] + 1.41 : 1); }
  return d;
}
/* how far every pixel is from the ones that are on; from, if given, gets the nearest of them */
export function away(on, w, h, from) {
  const N = w * h, d = new Float32Array(N), D = 1.4142;
  for (let i = 0; i < N; i++) { if (!on[i]) d[i] = 1e4; if (from) from[i] = on[i] ? i : -1; }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    let v = d[i], k = -1, t; if (v === 0) continue;
    if (x > 0 && (t = d[i - 1] + 1) < v) { v = t; k = i - 1; }
    if (y > 0) { if ((t = d[i - w] + 1) < v) { v = t; k = i - w; } if (x > 0 && (t = d[i - w - 1] + D) < v) { v = t; k = i - w - 1; } if (x < w - 1 && (t = d[i - w + 1] + D) < v) { v = t; k = i - w + 1; } }
    if (k >= 0) { d[i] = v; if (from) from[i] = from[k]; }
  }
  for (let y = h - 1, i = N - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) {
    let v = d[i], k = -1, t; if (v === 0) continue;
    if (x < w - 1 && (t = d[i + 1] + 1) < v) { v = t; k = i + 1; }
    if (y < h - 1) { if ((t = d[i + w] + 1) < v) { v = t; k = i + w; } if (x < w - 1 && (t = d[i + w + 1] + D) < v) { v = t; k = i + w + 1; } if (x > 0 && (t = d[i + w - 1] + D) < v) { v = t; k = i + w - 1; } }
    if (k >= 0) { d[i] = v; if (from) from[i] = from[k]; }
  }
  return d;
}
/* the last pixels of a cut-out are always a little mixed with the bed: every pixel nearer than IN to the outline, and every one outside it,
   takes the colour of the nearest cloth further in. Thin parts, like a strap, have no "further in" and keep their own */
function repaint(d, a, w, h, IN) {
  const N = w * h, deep = depthIn(a, w, h), on = new Uint8Array(N), src = new Int32Array(N);
  for (let i = 0; i < N; i++) on[i] = deep[i] > IN ? 1 : 0;
  const dd = away(on, w, h, src); let thin = 0;
  for (let i = 0; i < N; i++) if (a[i] && dd[i] > IN * 2.2 && deep[i] >= Math.min(IN, 2)) { on[i] = 1; thin = 1; }
  if (thin) away(on, w, h, src);
  const q = new Uint8ClampedArray(d);
  for (let i = 0; i < N; i++) {
    const j = src[i]; if (j < 0 || j === i || dd[i] > IN + 9) continue;
    let r = 0, g = 0, b = 0, n = 0;
    for (let t = -2; t <= 2; t++) for (let z = -2; z <= 2; z += 2) { const k = j + t * 2 * w + z; if (k >= 0 && k < N && on[k]) { r += d[k * 4]; g += d[k * 4 + 1]; b += d[k * 4 + 2]; n++; } }
    if (n) { q[i * 4] = r / n; q[i * 4 + 1] = g / n; q[i * 4 + 2] = b / n; } else { q[i * 4] = d[j * 4]; q[i * 4 + 1] = d[j * 4 + 1]; q[i * 4 + 2] = d[j * 4 + 2]; }
  }
  return q;
}
/* the outline of a cut-out without its little bumps */
function evened(d, w, h, r) {
  const f = new Float32Array(w * h), a = new Uint8Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  if (r) { boxBlur(f, w, h, r); boxBlur(f, w, h, r); }
  for (let i = 0; i < f.length; i++) a[i] = f[i] > .5 ? 1 : 0;
  return a;
}
function clean(c, rim) {
  const w = c.width, h = c.height, x = ctx2(c), im = x.getImageData(0, 0, w, h), q = repaint(im.data, evened(im.data, w, h, 0), w, h, rim);
  im.data.set(q); x.putImageData(im, 0, 0);
  return c;
}
export const sized = (c, w, h) => { const o = cv(w, h), x = ctx2(o); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; };
export function turned(c, rad) {
  if (Math.abs(rad) < .004) return c;
  const co = Math.abs(Math.cos(rad)), si = Math.abs(Math.sin(rad)), o = cv(c.width * co + c.height * si + 2, c.width * si + c.height * co + 2), x = ctx2(o);
  x.imageSmoothingQuality = 'high'; x.translate(o.width / 2, o.height / 2); x.rotate(rad); x.drawImage(c, -c.width / 2, -c.height / 2);
  return trimmed(o);
}
/* the slope of a line of points (x over y), leaving out the odd ones */
export function lean(pts) {
  let use = pts;
  for (let n = 0, b = 0, a0 = 0; n < 3; n++) {
    let sy = 0, sx = 0, syy = 0, sxy = 0; const m = use.length; if (m < 8) return 0;
    for (const p of use) { sy += p.y; sx += p.x; syy += p.y * p.y; sxy += p.x * p.y; }
    b = (m * sxy - sx * sy) / Math.max(1e-6, m * syy - sy * sy); a0 = (sx - b * sy) / m;
    if (n === 2) return b;
    const e = use.map(p => Math.abs(p.x - a0 - b * p.y)).sort((p, q) => p - q)[Math.floor(m * .8)] + .5;
    use = use.filter(p => Math.abs(p.x - a0 - b * p.y) <= e);
  }
  return 0;
}
/* where a top's body is: rows of it from the armpits to the hem, and its usual left and right edge */
function bodyOf(c) {
  const W = c.width, H = c.height, k = Math.min(1, 150 / Math.max(W, H)), sm = sized(c, Math.max(8, Math.round(W * k)), Math.max(8, Math.round(H * k)));
  const w = sm.width, h = sm.height, d = depthIn(alphaOf(sm), w, h);
  let bi = 0; for (let i = 0; i < d.length; i++) if (d[i] > d[bi]) bi = i;                    // the thickest spot is the middle of the body
  const bx = (bi % w + .5) / k, by = ((bi / w | 0) + .5) / k, a = alphaOf(c), rows = [];
  for (let y = Math.round(Math.max(H * .2, by - d[bi] / k * .7)); y < H; y += 2) { const r = runsAt(a, W, y).find(q => q[0] <= bx && q[1] >= bx); if (r) rows.push({ y, l: r[0], r: r[1], w: r[1] - r[0] }); }
  if (rows.length < 10) return null;
  const ws = rows.map(r => r.w).sort((p, q) => p - q), usual = ws[Math.floor(ws.length * .3)], body = rows.filter(r => r.w > usual * .86 && r.w < usual * 1.1);
  if (body.length < 6) return null;
  const mid = f => body.map(f).sort((p, q) => p - q)[body.length >> 1];
  return { a, W, H, body, tl: mid(r => r.l), tr: mid(r => r.r), bw: mid(r => r.w), end: body[body.length - 1].y };
}
/* the neck over the figure's neck, and the shoulders sloping down like the figure's: laid flat they are straighter than on a body.
   Moves only the part above the armpits, smoothly; u = pixels in one figure unit */
function settle(c, b, u) {
  const { a, W, H, tl, tr } = b, cx = (tl + tr) / 2, top = x => { x = clamp(Math.round(x), 0, W - 1); for (let y = 0; y < H * .6; y++) if (a[y * W + x]) return y; return -1; };
  const t = []; let hi = H; for (let x = Math.round(tl + 6 * u); x < tr - 6 * u; x += 2) { const y = top(x); if (y >= 0) { t.push([x, y]); hi = Math.min(hi, y); } }
  if (t.length < 10) return c;
  const near = t.filter(q => q[1] <= hi + 7 * u), nx = (near[0][0] + near[near.length - 1][0]) / 2, off = clamp(cx - nx, -13 * u, 13 * u);
  const edge = side => { const e = side < 0 ? tl : tr, y = top(e - side * 2 * u), n = t.filter(q => (q[0] - nx) * side > 12 * u && (q[0] - nx) * side < 26 * u).map(q => q[1]); return { y, drop: y < 0 || !n.length ? 0 : clamp(18 * u - (y - Math.min(...n)), 0, 14 * u) }; };
  const L = edge(-1), R = edge(1), y1 = Math.max(L.y, R.y) + 78 * u, last = Math.min(H, Math.ceil(y1) + 1);
  if (Math.abs(off) < u && L.drop < u && R.drop < u) return c;
  const pad = Math.ceil(14 * u), OH = H + pad, S = ctx2(c).getImageData(0, 0, W, H).data, o = cv(W, OH), ox = ctx2(o), im = ox.createImageData(W, last), D = im.data;
  for (let y = 0; y < last; y++) for (let x = 0; x < W; x++) {
    const q = x < cx ? L : R, d = Math.abs(x - cx) / u, e = q.drop * clamp((d - 14) / 48, 0, 1) ** 1.5, from = q.y + 6 * u;
    let sy = y; for (let n = 0; n < 3; n++) sy = y - e * (1 - smooth(from, y1, sy));
    const sx = x - off * (1 - smooth(hi + 8 * u, y1, y)), X = Math.floor(sx), Y = Math.floor(sy), p = sx - X, r = sy - Y;
    let R0 = 0, G0 = 0, B0 = 0, A0 = 0;
    for (let k = 0; k < 4; k++) { const xx = X + (k & 1), yy = Y + (k >> 1); if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const i = (yy * W + xx) * 4, w = ((k & 1) ? p : 1 - p) * ((k >> 1) ? r : 1 - r) * S[i + 3]; R0 += S[i] * w; G0 += S[i + 1] * w; B0 += S[i + 2] * w; A0 += w; }
    if (A0 > .5) { const i = (y * W + x) * 4; D[i] = R0 / A0; D[i + 1] = G0 / A0; D[i + 2] = B0 / A0; D[i + 3] = A0; }
  }
  ox.putImageData(im, 0, 0); ox.drawImage(c, 0, last, W, H - last, 0, last, W, H - last);
  return trimmed(o);
}
/* one sleeve (side -1 = left in the picture): where it leaves the shoulder, which way it points, how long and how wide it is */
function sleeveOf(b, side, u) {
  const { a, W, H, bw } = b, edge = Math.round(side < 0 ? b.tl - 1.5 * u : b.tr + 1.5 * u), on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && a[y * W + x];
  if (edge < 1 || edge > W - 2) return null;
  let y0 = 0; while (y0 < H && !on(edge, y0)) y0++;
  if (y0 > H * .6) return null;
  let y1 = y0, off = 0; for (let y = y0; y < H && off < 4; y++) if (on(edge, y)) { y1 = y; off = 0; } else off++;
  if (y1 - y0 > bw * .72) y1 = Math.round(y0 + bw * .42);                                      // the sleeve lies against the body
  const run = y1 - y0; if (run < bw * .1) return null;
  const part = new Uint8Array(W * H), q = [], all = [];
  const push = (x, y) => { if ((side < 0 ? x <= edge : x >= edge) && on(x, y) && !part[y * W + x]) { part[y * W + x] = 1; q.push(y * W + x); } };
  for (let y = y0; y <= y1; y++) push(edge, y);
  let n = 0, sx = 0, sy = 0;
  while (q.length) { const i = q.pop(), x = i % W, y = (i / W) | 0; n++; sx += x; sy += y; if (n % 5 === 0) all.push([x, y]); push(x - 1, y); push(x + 1, y); push(x, y - 1); push(x, y + 1); }
  if (n < bw * bw * .03) return null;
  let J = { x: edge, y: y0 + run * .48 }, ang = Math.atan2((sx / n - J.x) * side, sy / n - J.y), len = 0, half = run / 2;
  for (let k = 0; k < 2; k++) {                                                                // from the shoulder to the middle of the cuff
    const dx = Math.sin(ang) * side, dy = Math.cos(ang), al = all.map(p => (p[0] - J.x) * dx + (p[1] - J.y) * dy), so = al.slice().sort((p, r) => p - r);
    len = so[Math.floor(so.length * .985)] || 1; half = Math.min(run / 2, n / Math.max(1, len) / 2 * 1.06);
    const end = all.filter((p, i) => al[i] > len * .86), ex = end.reduce((t, p) => t + p[0], 0) / end.length, ey = end.reduce((t, p) => t + p[1], 0) / end.length;
    J = { x: edge, y: y0 + Math.min(run * .5, half / Math.max(.35, Math.sin(ang))) }; ang = Math.atan2((ex - J.x) * side, ey - J.y);
  }
  return { side, edge, y0, y1, J, ang, len, half, part, long: len > bw * .9 };
}
/* turns a sleeve about the top of the shoulder. The cloth bends over a short stretch after the seam, the rest of the sleeve turns as it is */
function bendSleeve(b, sl, by, u) {
  const { W, H } = b, { part, edge, y0, y1, side } = sl, T = { x: edge - side * u, y: y0 + 3 * u }, soft = Math.max(sl.half * .7, 13 * u), st = Math.max(4, 4 * u);
  let x0 = W, x1 = -1, t0 = H, t1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (part[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < t0) t0 = y; if (y > t1) t1 = y; }
  x0 -= 3; t0 -= 3; t1 += 3; x1 += 3;
  const nx = Math.ceil((x1 - x0) / st), ny = Math.ceil((t1 - t0) / st), P = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + i * st, y = t0 + j * st, out = (x - edge) * side, cy = clamp(y, y0, y1), t = out <= 0 ? 0 : Math.hypot(out, y - cy), w = smooth(0, 1, t / soft), an = side * by * w, c = Math.cos(an), s = Math.sin(an);
    P.push([x, y, T.x + (x - T.x) * c - (y - T.y) * s, T.y + (x - T.x) * s + (y - T.y) * c, t / soft]);
  }
  const cells = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i; cells.push([k, k + 1, k + nx + 2, k + nx + 1, P[k][4]]); }
  cells.sort((p, q) => p[4] - q[4]);
  // the sleeve's middle line after the turn
  const c = Math.cos(side * by), s = Math.sin(side * by), mx = sl.J.x - T.x, my = sl.J.y - T.y;
  sl.J = { x: T.x + mx * c - my * s, y: T.y + mx * s + my * c };
  return { P, cells, soft: 3.5 * u };
}
/* the picture put back together: the body, then each sleeve on top as it hangs, a little over the side of the body, with a soft shadow.
   Also gives the outline of each part and the middle of each cuff */
function assemble(c, b, sleeves, u) {
  const { W, H } = b, src = ctx2(c).getImageData(0, 0, W, H).data;
  let x0 = 0, y0 = 0, x1 = W, y1 = H;
  for (const q of sleeves) if (q.bend) for (const p of q.bend.P) { x0 = Math.min(x0, p[2]); y0 = Math.min(y0, p[3]); x1 = Math.max(x1, p[2]); y1 = Math.max(y1, p[3]); }
  x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
  const w = Math.ceil(x1) - x0 + 2, h = Math.ceil(y1) - y0 + 2, N = w * h, o = cv(w, h), ox = ctx2(o), im = ox.createImageData(w, h), D = im.data;
  const outline = T => { const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = T[i * 4 + 3] > 110 ? 1 : 0; return m; };
  const mine = new Uint8Array(W * H);                                 // which sleeve a pixel belongs to, edges included
  sleeves.forEach((q, n) => {
    q.fat = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (q.part[y * W + x]) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) { const i = Y * W + X; q.fat[i] = 1; if (q.side < 0 ? X < q.edge - 1 : X > q.edge + 1) mine[i] = n + 1; } }
  });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x, i = k * 4; if (!src[i + 3] || mine[k]) continue;
    const j = ((y - y0) * w + x - x0) * 4; D[j] = src[i]; D[j + 1] = src[i + 1]; D[j + 2] = src[i + 2]; D[j + 3] = src[i + 3];
  }
  const body = outline(D), q4 = [0, 0, 0, 0];
  const over = (T, i, p, al) => { const da = T[i + 3] / 255, oa = al + da * (1 - al); for (let k = 0; k < 3; k++) T[i + k] = (p[k] * al + T[i + k] * da * (1 - al)) / oa; T[i + 3] = oa * 255; };
  sleeves.forEach((b, n) => {
    const S = new Uint8ClampedArray(N * 4);
    if (!b.bend) {
      for (let k = 0; k < mine.length; k++) if (mine[k] === n + 1 && src[k * 4 + 3]) { const j = (((k / W | 0) - y0) * w + k % W - x0) * 4; for (let c = 0; c < 4; c++) S[j + c] = src[k * 4 + c]; }
    } else {
      const dark = new Float32Array(N), P = b.bend.P;
      const get = (fx, fy) => {                                     // the sleeve's own pixels, smoothly
        const X = Math.floor(fx), Y = Math.floor(fy), p = fx - X, v = fy - Y; let r = 0, g = 0, bl = 0, al = 0;
        for (let k = 0; k < 4; k++) {
          const xx = X + (k & 1), yy = Y + (k >> 1); if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          if (!(b.side < 0 ? xx <= b.edge + 2 : xx >= b.edge - 2)) continue;
          const i = (yy * W + xx) * 4, q = ((k & 1) ? p : 1 - p) * ((k >> 1) ? v : 1 - v) * src[i + 3] / 255;
          r += src[i] * q; g += src[i + 1] * q; bl += src[i + 2] * q; al += q;
        }
        if (al < .004) return false;
        q4[0] = r / al; q4[1] = g / al; q4[2] = bl / al; q4[3] = al; return true;
      };
      const tri = (A, B, C3) => {
        const ax = A[2] - x0, ay = A[3] - y0, bx = B[2] - x0, by = B[3] - y0, cx = C3[2] - x0, cy = C3[3] - y0, den = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), far = Math.min(A[4], B[4], C3[4]) > .55;
        if (Math.abs(den) < 1e-6) return;
        const X0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), X1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), Y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), Y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
        for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
          const p = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / den, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / den;
          if (p < -.002 || v < -.002 || p + v > 1.002) continue;
          const sx = A[0] + (B[0] - A[0]) * p + (C3[0] - A[0]) * v, sy = A[1] + (B[1] - A[1]) * p + (C3[1] - A[1]) * v, rx = Math.round(sx), ry = Math.round(sy);
          if (!(rx >= 0 && ry >= 0 && rx < W && ry < H && b.fat[ry * W + rx]) || !get(sx, sy)) continue;
          over(S, (y * w + x) * 4, q4, q4[3]);
          if (far) dark[y * w + x] = Math.max(dark[y * w + x], q4[3]);
        }
      };
      for (const [p, q, r, t] of b.bend.cells) { tri(P[p], P[q], P[r]); tri(P[p], P[r], P[t]); }
      b.mask = outline(S);
      // the cloth that folds under the arm stays behind the arm, not on the chest
      for (let y = 0; y < h; y++) {
        const lim = 4 * u * smooth(b.y0 + 3 * u, b.y0 + 30 * u, y + y0);
        for (let x = 0; x < w; x++) { const k = y * w + x; if (!body[k] || !S[k * 4 + 3]) continue; const inw = (x + x0 - b.edge) * -b.side, g = 1 - smooth(lim - .6 * u, lim + .6 * u, inw); if (g < 1) { S[k * 4 + 3] *= g; dark[k] *= g; } }
      }
      const rr = Math.max(1, Math.round(b.bend.soft)); boxBlur(dark, w, h, rr); boxBlur(dark, w, h, rr);
      for (let i = 0, j = 0; i < N; i++, j += 4) if (D[j + 3] && S[j + 3] < 255 && dark[i] > .004) { const k = 1 - .4 * dark[i]; D[j] *= k; D[j + 1] *= k; D[j + 2] *= k; }
    }
    if (!b.mask) b.mask = outline(S);
    for (let j = 0; j < S.length; j += 4) if (S[j + 3]) { q4[0] = S[j]; q4[1] = S[j + 1]; q4[2] = S[j + 2]; over(D, j, q4, S[j + 3] / 255); }
    // the middle of the cuff
    const dx = Math.sin(b.ang) * b.side, dy = Math.cos(b.ang), jx = b.J.x - x0, jy = b.J.y - y0; let m = 0, ex = 0, ey = 0, big = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (S[(y * w + x) * 4 + 3] > 110) { const t = (x - jx) * dx + (y - jy) * dy; if (t > big) big = t; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (S[(y * w + x) * 4 + 3] > 110 && (x - jx) * dx + (y - jy) * dy > big - 9 * u) { m++; ex += x; ey += y; }
    b.len = Math.min(b.len, big); b.E = { x: ex / Math.max(1, m) + x0, y: ey / Math.max(1, m) + y0 };
  });
  for (const b of sleeves) crease(D, w, h, body, b, b.edge - x0, -y0, u);
  plug(D, w, h, 110 * u * u);
  ox.putImageData(im, 0, 0);
  return { c: o, dx: -x0, dy: -y0, body, w, h };
}
/* where a sleeve hangs right next to the body, the narrow gap between them is filled with a darker fold of the same cloth */
function crease(D, w, h, body, q, edge, dy, u) {
  const X0 = Math.max(0, Math.round(edge - 18 * u)), X1 = Math.min(w, Math.round(edge + 18 * u)), W = X1 - X0; if (W < 4) return;
  const part = a => { const o = new Uint8Array(W * h); for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) o[y * W + x] = a[y * w + x + X0]; return o; };
  const A = part(body), B = part(q.mask), a = away(A, W, h), b = away(B, W, h), R = 4.5 * u;
  const fill = [], y0 = Math.max(0, Math.round(q.y0 + 24 * u) + dy), y1 = Math.min(h, Math.round(q.E.y - 5 * u) + dy);
  for (let k = y0 * W; k < y1 * W; k++) { const r = R * clamp((y1 - (k / W)) / (30 * u), 0, 1); if (!A[k] && !B[k] && a[k] < r && b[k] < r) fill.push(k); }
  for (const k of fill) {
    // between the cloth on its left and on its right
    const x = k % W + X0, y = (k / W) | 0, s = [];
    for (const t of [-1, 1]) for (let n = 1; n < 9 * u; n++) {
      const X = x + n * t; if (X < 0 || X >= w) break;
      const i = y * w + X; if (!body[i] && !q.mask[i]) continue;
      const j = (body[i + t * 3 * u] || q.mask[i + t * 3 * u] ? i + t * 3 * u : i) * 4; s.push([n, D[j], D[j + 1], D[j + 2]]); break;
    }
    if (!s.length) continue;
    const t = s.length > 1 ? s[0][0] / (s[0][0] + s[1][0]) : 0, e = s[s.length - 1], dim = 1 - .2 * smooth(0, 1.6 * u, Math.min(a[k], b[k])), i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) D[i + c] = (s[0][c + 1] * (1 - t) + e[c + 1] * t) * dim;
    D[i + 3] = 255;
  }
}
/* small holes with cloth all round (where a sleeve meets the body) are filled with the cloth beside them */
function plug(D, w, h, most) {
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || D[i * 4 + 3] > 110) continue;
    const q = [i], all = []; let open = false; seen[i] = 1;
    while (q.length) {
      const k = q.pop(), x = k % w, y = (k / w) | 0; if (all.length <= most) all.push(k);
      if (!x || !y || x === w - 1 || y === h - 1) { open = true; continue; }
      for (const n of [k - 1, k + 1, k - w, k + w]) if (!seen[n] && D[n * 4 + 3] <= 110) { seen[n] = 1; q.push(n); }
    }
    if (open || all.length > most) continue;
    let left = all;
    for (let n = 0; left.length && n < 60; n++) {
      const next = [], put = [];
      for (const k of left) {
        let r = 0, g = 0, b = 0, m = 0;
        for (const j of [k - 1, k + 1, k - w, k + w, k - w - 1, k - w + 1, k + w - 1, k + w + 1]) if (D[j * 4 + 3] > 200) { r += D[j * 4]; g += D[j * 4 + 1]; b += D[j * 4 + 2]; m++; }
        if (m) put.push([k, r / m, g / m, b / m]); else next.push(k);
      }
      for (const [k, r, g, b] of put) { D[k * 4] = r; D[k * 4 + 1] = g; D[k * 4 + 2] = b; D[k * 4 + 3] = 255; }
      left = next;
    }
  }
}
const HANG = 12 * Math.PI / 180, HANG_T = 19 * Math.PI / 180;            // how far long and short sleeves hang from the body
/* a top or jacket as it would hang on someone: upright, the body bodyW units wide, the neck in the middle, the shoulders sloping,
   the sleeves turned down from wherever they lay */
export function hang(c, bodyW) {
  const u = PX;
  let b = bodyOf(c);
  const plain = () => { const s = Math.min(bodyW * PX / (c.width * .6), 450 * PX / c.height), o = sized(c, c.width * s, c.height * s); return { c: o, tl: o.width * .2, tr: o.width * .8, L: null, R: null }; };
  if (!b) return plain();
  const slope = b.body.length > 14 && b.body[b.body.length - 1].y - b.body[0].y > b.bw * .3 ? lean(b.body.map(r => ({ y: r.y, x: (r.l + r.r) / 2 }))) : 0;
  if (Math.abs(slope) < .3) { c = turned(c, Math.atan(slope)); b = bodyOf(c); if (!b) return plain(); }
  const s = Math.min(bodyW * PX / b.bw, 450 * PX / c.height);
  c = clean(sized(c, c.width * s, c.height * s), 2.6 * PX); b = bodyOf(c); if (!b) return plain();
  c = settle(c, b, u); b = bodyOf(c); if (!b) return plain();
  const L = sleeveOf(b, -1, u), R = sleeveOf(b, 1, u), m = { c, tl: b.tl, tr: b.tr, L, R }, sl = [L, R].filter(Boolean);
  if (!sl.length) return m;
  for (const q of sl) {
    const to = q.long ? HANG : HANG_T, by = q.ang - to;
    if (by > .07 && q.ang < 2.3) { q.bend = bendSleeve(b, q, by, u); q.ang = to; }
  }
  const r = assemble(c, b, sl, u), w = r.w, h = r.h;
  // no empty rows or columns left
  const d = alphaOf(r.c); let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const nw = x1 - x0 + 1, nh = y1 - y0 + 1, o = cv(nw, nh), mx = r.dx - x0, my = r.dy - y0; ctx2(o).drawImage(r.c, -x0, -y0);
  const crop = a => { const n = new Uint8Array(nw * nh); for (let y = 0; y < nh; y++) n.set(a.subarray((y + y0) * w + x0, (y + y0) * w + x0 + nw), y * nw); return n; };
  m.c = o; m.body = crop(r.body); m.tl += mx; m.tr += mx;
  m.top = sl.reduce((t, q) => t + q.y0 + my, 0) / sl.length;             // where the shoulders end
  for (const q of sl) {
    const cr = clamp(q.half, 14 * u, 21 * u);
    q.cap = { x: q.edge - q.side * 2 * u + mx, y: q.y0 + 2 * u + cr + my, r: cr };
    q.J = { x: q.J.x + mx, y: q.J.y + my }; q.E = { x: q.E.x + mx, y: q.E.y + my };
    q.mask = crop(q.mask); q.part = q.fat = q.bend = null;
  }
  return m;
}
/* trousers, shorts and skirts: upright */
function upright(c) {
  const a = alphaOf(c), pts = [];
  for (let y = Math.round(c.height * .06); y < c.height * .94; y += 3) { const r = runsAt(a, c.width, y); if (r.length) pts.push({ y, x: (r[0][0] + r[r.length - 1][1]) / 2 }); }
  const b = pts.length > 20 ? lean(pts) : 0;
  return Math.abs(b) < .2 ? turned(c, Math.atan(b)) : c;
}
/* a top is worn over the trousers: above its hem no part of them shows beside it (laid flat, a shirt can be narrower than a waistband),
   and what's well under it is left out, so it can't peep through. Gives a function that does this to a picture of the trousers */
function underTop(L) {
  const b = L.bottom, lo = new Float32Array(FIG.H), hi = new Float32Array(FIG.H).fill(-1), end = new Float32Array(FIG.W).fill(-1e4);
  let hem = 0;
  for (const k of ['outer', 'top']) {
    const g = L[k], over = hem; if (!g) continue;
    const W = Math.round(g.box.w), H = Math.round(g.box.h), a = alphaOf(sized(g.c, W, H)), mid = Math.round(C - g.box.x), rows = [], at = f => rows.map(f).sort((p, q) => p - q)[rows.length >> 1];
    for (let y = Math.round(H * .4); y < H; y++) { const r = runsAt(a, W, y).find(q => q[0] <= mid && q[1] >= mid); if (r) rows.push([y, r[0], r[1]]); }
    if (rows.length < 8) continue;
    const usual = at(r => r[2] - r[1]), l = Math.max(0, at(r => r[1]) + 2), r = Math.min(W, at(q => q[2]) - 2);
    for (const [y, x0, x1] of rows) { const Y = Math.round(g.box.y + y); if (x1 - x0 < usual * .8 || Y <= over || Y >= FIG.H) continue; lo[Y] = g.box.x + x0; hi[Y] = g.box.x + x1; hem = Math.max(hem, Y); }
    for (let x = l; x < r; x++) { let y = H - 1; while (y > 0 && !a[y * W + x]) y--; const X = Math.round(g.box.x + x); if (X >= 0 && X < FIG.W) end[X] = Math.max(end[X], g.box.y + y); }
  }
  if (hem < b.box.y + 4) return null;
  return pic => {
    const w = pic.width, h = pic.height, c = cv(w, h), x = ctx2(c), kx = w / b.box.w, ky = h / b.box.h; x.drawImage(pic, 0, 0);
    const im = x.getImageData(0, 0, w, h), d = im.data;
    for (let v = 0; v < h; v++) {
      const Y = Math.floor(b.box.y + v / ky); if (Y > hem || Y < 0) continue;
      const side = Y < hem - 3 && hi[Y] >= 0, a = side ? (lo[Y] - b.box.x + 1.5) * kx : -1, e = side ? (hi[Y] - b.box.x - 1.5) * kx : 1e6;
      for (let u = 0; u < w; u++) if (u < a || u > e || Y < end[clamp(Math.round(b.box.x + u / kx), 0, FIG.W - 1)] - 24) d[(v * w + u) * 4 + 3] = 0;
    }
    x.putImageData(im, 0, 0);
    return c;
  };
}
/* an inner top under a jacket: it shows in the jacket's opening, at the collar, and where it's longer than the jacket */
function tuckUnder(inner, outer) {
  const k = inner.c.width / inner.box.w, ob = outer.box, ib = inner.box;
  const ox = (ob.x - ib.x) * k, oy = (ob.y - ib.y) * k, ow = ob.w * k, oh = ob.h * k, mid = (C - ib.x) * k;
  // the opening: the V at the neck, or all the way down if the jacket is open
  const W = Math.round(ob.w), H = Math.round(ob.h), a = alphaOf(sized(outer.c, W, H)), full = closed(a, W, H, true), gap = away(full.map((v, i) => v && !a[i] && Math.abs(i % W - (C - ob.x)) < 46 ? 1 : 0), W, H);
  const mask = f => { const v = cv(W, H), vx = ctx2(v), im = vx.createImageData(W, H); for (let i = 0; i < gap.length; i++) im.data[i * 4 + 3] = clamp(f(i), 0, 1) * 255; vx.putImageData(im, 0, 0); return v; };
  const v = mask(i => 4 - gap[i]), near = mask(i => Math.max(14 - gap[i], (i / W | 0) - H + 12));
  return pic => {
    const o = cv(inner.c.width, inner.c.height), x = ctx2(o);
    // under the jacket itself: only next to the opening and the hem, and a little inside the edges
    x.drawImage(outer.c, ox, oy, ow, oh);
    x.globalCompositeOperation = 'destination-in'; for (const [dx, dy] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) x.drawImage(outer.c, ox + dx * k, oy + dy * k, ow, oh); x.drawImage(near, ox, oy, ow, oh);
    x.globalCompositeOperation = 'source-over'; x.drawImage(v, ox, oy, ow, oh);
    x.fillRect(mid - 27 * k, 0, 54 * k, Math.max(0, oy + oh * .06));          // its collar, in the middle
    x.fillRect(mid - 60 * k, oy + oh, 120 * k, o.height);
    x.globalCompositeOperation = 'source-in'; x.drawImage(pic, 0, 0);
    return o;
  };
}
const ACC_AT = { watch: 'wrist', bracelet: 'wrist', bag: 'hand', belt: 'waist', cap: 'head', sunglasses: 'eyes', scarf: 'neck' };
export function layout(p) {
  const out = {}, put = (k, c, x, y, w, h, extra) => { out[k] = { c, box: { x, y, w, h }, ...extra }; };
  let sleeves = null;
  const wear = (k, m, y) => {                                   // m: from hang(), already the right size
    const x = C - (m.tl + m.tr) / 2 / PX; if (m.top) y = clamp(y + 22 - m.top / PX, 76, 97);        // the shoulders on the figure's shoulders
    put(k, m.c, x, y, m.c.width / PX, m.c.height / PX);
    const mw = m.c.width, mh = m.c.height;
    const at = a => { const o = new Uint8Array(FIG.W * FIG.H); if (a) for (let Y = 0; Y < FIG.H; Y++) for (let X = 0; X < FIG.W; X++) { const u = Math.round((X - x) * PX), v = Math.round((Y - y) * PX); if (u >= 0 && v >= 0 && u < mw && v < mh && a[v * mw + u]) o[Y * FIG.W + X] = 1; } return o; };
    const body = m.body && at(m.body);
    const f = q => q ? { x: x + q.J.x / PX, y: y + q.J.y / PX, ang: q.ang, len: q.len / PX, long: q.long, E: { x: x + q.E.x / PX, y: y + q.E.y / PX }, cap: { x: x + q.cap.x / PX, y: y + q.cap.y / PX, r: q.cap.r / PX }, mask: at(q.mask), body } : null;
    sleeves = { L: f(m.L), R: f(m.R) };
  };
  if (p.bottom) {
    const c = p.bottom.c, short = p.bottom.sub === 'shorts', a = alphaOf(c), ws = [];
    for (let y = Math.round(c.height * .14); y < c.height * .3; y += 2) { const r = runsAt(a, c.width, y); if (r.length) ws.push(r[r.length - 1][1] - r[0][0]); }
    const hip = ws.length ? ws.sort((x, y) => x - y)[ws.length >> 1] : c.width;
    const len = short ? 186 : p.feet ? clamp(597 - p.feet.collar + 7, 566, 577) - 240 : 326, s = len / c.height, sx = Math.min(1, 110 / (hip * s), 168 / (c.width * s));
    put('bottom', c, C - c.width * s * sx / 2, 240, c.width * s * sx, len);
  }
  if (p.feet) out.feet = p.feet;
  if (p.shoes && !p.feet) { const c = p.shoes.c, w = 112, h = Math.min(60, c.height * w / c.width); put('shoes', c, C - w / 2, 597 - h, w, h); }
  if (p.top) wear('top', p.top, 92);
  if (p.outer) wear('outer', p.outer, 88.5);
  if (p.top && p.outer) out.tuck = tuckUnder(out.top, out.outer);
  out.sleeves = sleeves; out.cuffs = arms(sleeves);
  if (p.acc) {
    const c = p.acc.c, at = ACC_AT[p.acc.sub] || 'wrist', ar = c.width / c.height;
    if (at === 'wrist') {
      const w = out.cuffs.R, S = Math.ceil(Math.hypot(c.width, c.height)), rc = cv(S, S), x = rc.getContext('2d');
      x.translate(S / 2, S / 2); x.rotate(-Math.PI / 2 + w.ang); x.drawImage(c, -c.width / 2, -c.height / 2);   // the strap goes round the wrist
      const W = S * 27 / c.height;
      put('acc', rc, w.x - W / 2 + w.dx * 6, w.y - W / 2 + w.dy * 6, W, W, { at });
    } else if (at === 'hand') { const h = 78, w = h * ar, hd = out.cuffs.L; put('acc', c, hd.x - w / 2, hd.y + 18, w, h, { at }); }
    else if (at === 'waist') { const w = 114, h = w / ar; put('acc', c, C - w / 2, 246 - h / 2, w, h, { at }); }
    else if (at === 'head') { const w = 58, h = w / ar; put('acc', c, C - w / 2, 4, w, h, { at }); }
    else if (at === 'eyes') { const w = 46, h = w / ar; put('acc', c, C - w / 2, 40 - h / 2, w, h, { at }); }
    else if (at === 'neck') { const w = 70, h = Math.min(130, w / ar); put('acc', c, C - w / 2, 82, w, h, { at }); }
  }
  return out;
}
/* arms come out of the middle of the cuffs: a hand from a long sleeve, the rest of the arm from a short one */
function arms(sl) {
  const one = side => {
    const q = sl && sl[side < 0 ? 'L' : 'R'], g = !q ? 11 * Math.PI / 180 : q.long ? q.ang * .85 : clamp(q.ang, .05, .22), dx = Math.sin(g) * side, dy = Math.cos(g), sx = C + side * J.dx;
    const inside = q ? Math.hypot(q.E.x - sx, q.E.y - J.y) : 0, out = q ? Math.max(q.long ? 2 : 60, (q.long ? ARM - 44 : ARM) - inside) : ARM;       // from the cuff to the wrist
    const x = (q ? q.E.x : sx) + dx * out, y = (q ? q.E.y : J.y) + dy * out;
    return { jx: x - dx * ARM, jy: y - dy * ARM, x, y, dx, dy, ang: -Math.atan2(dx, dy), from: q ? clamp(1 - (out + 20) / ARM, 0, .9) : 0 };
  };
  return { L: one(-1), R: one(1) };
}

/* the store mannequin, front view (its back looks the same) */
function spline(x, pts) {
  const n = pts.length, P = i => pts[(i + n) % n];
  x.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    x.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
}
const HALF = [[1, 330], [7, 372], [11, 420], [12.5, 452], [14, 486], [16.5, 528], [18, 556], [14, 572], [15, 588], [27, 592], [39, 588], [38, 572], [32, 556],
  [38, 512], [40.5, 482], [39, 452], [43, 418], [50, 370], [55, 322], [55, 292], [51, 268], [46, 246], [50, 214], [56, 182], [57, 158],
  [62, 140], [64, 122], [57, 112], [41, 104], [22, 98], [13, 92], [12, 76]];
/* in shoes: the ankle goes straight down */
const SHOD = [...HALF.slice(0, 5), [16, 524], [17.6, 550], [18.2, 572], [18.8, 590], [27, 593], [35.2, 590], [35.8, 572], [36.4, 550], [37.5, 524], ...HALF.slice(14)];
function bodyPath(x, shod) { const H = shod ? SHOD : HALF; x.beginPath(); spline(x, H.map(([d, y]) => [C + d, y]).concat(H.slice().reverse().map(([d, y]) => [C - d, y]))); x.closePath(); }
function headPath(x) { x.beginPath(); spline(x, [[C, 10], [C + 17, 15], [C + 24.5, 36], [C + 21, 60], [C + 12, 74], [C, 79], [C - 12, 74], [C - 21, 60], [C - 24.5, 36], [C - 17, 15]]); x.closePath(); }
function drawArm(x, a) {
  const nx = -a.dy, ny = a.dx, P = (t, w) => { const px = a.jx + (a.x - a.jx) * t, py = a.jy + (a.y - a.jy) * t; return [[px + nx * w, py + ny * w], [px - nx * w, py - ny * w]]; };
  const f = a.from || 0, wide = t => t < .5 ? 15 - 7 * t : 14.5 - 6 * t, r0 = wide(f), T0 = [f, f + (1 - f) * .33, f + (1 - f) * .66, 1].map(t => P(t, wide(t)));
  x.beginPath(); x.moveTo(...T0[0][0]); for (const q of T0.slice(1)) x.lineTo(...q[0]); for (const q of T0.slice().reverse()) x.lineTo(...q[1]); x.closePath(); x.fill();
  x.beginPath(); x.arc(a.jx + (a.x - a.jx) * f, a.jy + (a.y - a.jy) * f, r0, 0, Math.PI * 2); x.fill();
  x.save(); x.translate(a.x, a.y); x.rotate(Math.atan2(a.dy, a.dx) - Math.PI / 2);
  x.beginPath(); x.moveTo(-8.5, -4); x.bezierCurveTo(-11, 10, -12, 24, -10, 36); x.bezierCurveTo(-8.5, 46, -4, 52, 1, 52);
  x.bezierCurveTo(6, 52, 9, 45, 9.5, 36); x.bezierCurveTo(11, 24, 11, 10, 8.5, -4); x.closePath(); x.fill();
  x.restore();
}
/* where a top or trousers cover the body, the body stays inside them (clothes laid a bit crooked would let a hip show at the side) */
function inside(L) {
  const lo = new Float32Array(FIG.H).fill(0), hi = new Float32Array(FIG.H).fill(FIG.W);
  for (const k of ['bottom', 'top', 'outer']) {
    const g = L[k];
    if (!g || (k === 'top' && L.outer)) continue;
    const W = Math.round(g.box.w), H = Math.round(g.box.h), s = cv(W, H); ctx2(s).drawImage(g.c, 0, 0, W, H);
    const a = alphaOf(s), rows = [], mid = Math.round(C - g.box.x);
    for (let y = k === 'bottom' ? 0 : Math.round(H * .4); y < H; y++) {
      const r = runsAt(a, W, y); if (!r.length) continue;
      const m = k === 'bottom' ? [r[0][0], r[r.length - 1][1]] : r.find(q => q[0] <= mid && q[1] >= mid);
      if (m) rows.push([y, m[0], m[1]]);
    }
    if (rows.length < 8) continue;
    const wide = rows.map(r => r[2] - r[1]).sort((p, q) => p - q)[rows.length >> 1] * .72;
    for (const [y, x0, x1] of rows) {
      const Y = Math.round(g.box.y + y);
      if (x1 - x0 < wide || Y < 0 || Y >= FIG.H) continue;
      const a0 = g.box.x + x0 + 1.5, a1 = g.box.x + x1 - 1.5;
      if (hi[Y] === FIG.W && lo[Y] === 0) { lo[Y] = a0; hi[Y] = a1; } else { lo[Y] = Math.min(lo[Y], a0); hi[Y] = Math.max(hi[Y], a1); }
    }
  }
  return { lo, hi };
}
/* the figure: head, neck and body in one picture, each arm in its own; from each, only what shows and a little way under the clothes.
   A body hidden in the clothes would only peep out, under an arm or between the legs.
   Also gives the outlines that keep the clothes open where the figure comes out: the neck, the cuffs and the hems */
function mannequin(cuffs, color, L) {
  const W = FIG.W, H = FIG.H, c = cv(W, H), x = ctx2(c), N = W * H, UNDER = 15;
  const cloth = cv(W, H), kx = ctx2(cloth);
  for (const k of ['shoes', 'bottom', 'top', 'outer']) if (L[k]) { const b = L[k].box; const f = k === 'top' ? L.tuck : k === 'bottom' ? L.trim : null; kx.drawImage(f ? f(L[k].c) : L[k].c, b.x, b.y, b.w, b.h); }
  if (L.feet) for (const f of [-1, 1]) kx.fillRect(C + f * FEET - 15, 597 - L.feet.collar + 3, 30, L.feet.collar);
  const cover = alphaOf(cloth), sl = L.sleeves || {}, hem = L.bottom ? L.bottom.box.y + L.bottom.box.h - 5 : 0;
  const add = (paint, shows, beside, under = UNDER, more = []) => {
    const p = cv(W, H), px = ctx2(p); px.fillStyle = color; paint(px);
    const im = px.getImageData(0, 0, W, H), d = im.data, see = new Uint8Array(N), near = beside && new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const X = i % W, Y = (i / W) | 0;
      if (d[i * 4 + 3] > 20 && !cover[i] && shows(X, Y)) see[i] = 1;
      if (beside && cover[i] && beside(X, Y)) near[i] = 1;
    }
    // an arm close to the body: a small gap, or the side of the clothes would stay open
    const far = away(see, W, H), by = beside && away(near, W, H), hold = cv(W, H), hx = ctx2(hold), hi = hx.createImageData(W, H);
    for (let i = 0; i < N; i++) {
      const keep = see[i] || (cover[i] && far[i] < under); if (!keep) d[i * 4 + 3] = 0;
      hi.data[i * 4 + 3] = keep && !(by && by[i] < 5) ? d[i * 4 + 3] : 0;
    }
    for (const i of more) if (!(by && by[i] < 5)) hi.data[i * 4 + 3] = 255;
    px.putImageData(im, 0, 0); hx.putImageData(hi, 0, 0); x.drawImage(p, 0, 0);
    return hold;
  };
  const body = q => {
    const { lo, hi } = inside(L);
    q.save(); q.beginPath(); q.moveTo(lo[0], 0);
    for (let y = 0; y < H; y++) { q.lineTo(lo[y], y); q.lineTo(lo[y], y + 1); }
    for (let y = H - 1; y >= 0; y--) { q.lineTo(hi[y], y + 1); q.lineTo(hi[y], y); }
    q.closePath(); q.clip(); bodyPath(q, !!L.feet); q.fill(); q.restore();
    headPath(q); q.fill();
    q.beginPath(); q.moveTo(C - 12, 68); q.lineTo(C + 12, 68); q.lineTo(C + 13.5, 98); q.lineTo(C - 13.5, 98); q.closePath(); q.fill();
  };
  // the body shows at the neck, below the trousers, and at the sides only when there are no sleeves
  const hold = { body: add(body, (X, Y) => Y < 104 || (Y < 200 ? !(sl.L || sl.R) || Math.abs(X - C) < 44 : Y < 262 || Y > hem), null, L.top || L.outer ? UNDER : 44) };
  for (const [k, side] of [['L', -1], ['R', 1]]) {
    const a = cuffs[k], q = sl[k], past = (X, Y) => q ? (X - q.x) * Math.sin(q.ang) * side + (Y - q.y) * Math.cos(q.ang) - q.len : Y - 180;
    // the end of the sleeve carried on a little: an open cuff
    const more = [];
    if (q) for (let i = 0; i < N; i++) { const X = i % W, Y = (i / W) | 0; if (q.mask[i] && past(X, Y) > -8) for (let d = 3; d <= 15; d += 3) { const u = Math.round(X + Math.sin(q.ang) * side * d), v = Math.round(Y + Math.cos(q.ang) * d); if (u >= 0 && v >= 0 && u < W && v < H) more.push(v * W + u); } }
    hold[k] = add(p => {
      drawArm(p, a);
      p.strokeStyle = 'rgba(120,105,90,.2)'; p.lineWidth = .9;
      const nx = -a.dy * 8.6, ny = a.dx * 8.6; p.beginPath(); p.moveTo(a.x + nx, a.y + ny); p.lineTo(a.x - nx, a.y - ny); p.stroke();
    }, (X, Y) => !q || past(X, Y) > -2, (X, Y) => (X - C) * side > 0 && past(X, Y) > 3, UNDER, more);      // an arm shows from the cuff on
  }
  return { pic: c, hold };
}
const texAt = (src, box) => sized(src, box.w * PX, box.h * PX);
/* a picture ready to wrap round the shape: some empty space around it, its rim repainted with the cloth just inside (the last pixels of
   a cut-out are always a little mixed with the bed; on a turning edge they'd stretch into a seam), and grown by a hair so no gap shows */
const ROOM = 4;
export function wrap(c, box, rim) {
  const m = ROOM * PX, w = c.width + 2 * m, h = c.height + 2 * m, N = w * h, o = cv(w, h), x = ctx2(o);
  x.drawImage(c, m, m);
  const im = x.getImageData(0, 0, w, h), a = evened(im.data, w, h, rim > 1 ? 2 : 0), q = repaint(im.data, a, w, h, Math.round(rim * PX)), OUT = 1.6 * PX, far = away(a, w, h);
  for (let i = 0; i < N; i++) q[i * 4 + 3] = clamp(OUT + .5 - far[i], 0, 1) * 255;
  im.data.set(q); x.putImageData(im, 0, 0);
  return { tex: o, box: { x: box.x - ROOM, y: box.y - ROOM, w: box.w + 2 * ROOM, h: box.h + 2 * ROOM } };
}
/* the front and the back meet at the sides, but two photos never have quite the same light: near the sides both lean towards the middle of the two */
export function meet(f, b) {
  const W = f.width, H = f.height, k = Math.min(1, 150 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), N = w * h;
  const small = c => { const o = cv(w, h), x = ctx2(o); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, ch = [0, 1, 2, 3].map(() => new Float32Array(N)), odd = frontOnly(d, Uint8Array.from(ch[0], (v, i) => d[i * 4 + 3] > 127 ? 1 : 0), w, h).odd; for (let i = 0; i < N; i++) { const a = odd[i] ? 0 : d[i * 4 + 3] / 255; ch[3][i] = a; for (let c = 0; c < 3; c++) ch[c][i] = d[i * 4 + c] * a; } for (const a of ch) { boxBlur(a, w, h, 3); boxBlur(a, w, h, 3); } return { d, ch }; };
  const F = small(f), B = small(b), on = new Uint8Array(N); for (let i = 0; i < N; i++) on[i] = F.d[i * 4 + 3] > 127 || B.d[i * 4 + 3] > 127 ? 1 : 0;
  const deep = depthIn(on, w, h), reach = 17 * PX * k, mul = [0, 1].map(() => { const o = cv(w, h); return { o, im: ctx2(o).createImageData(w, h) }; });
  for (let i = 0; i < N; i++) {
    const t = Math.min(F.ch[3][i], B.ch[3][i]) > .06 ? 1 - smooth(0, reach, deep[i]) : 0;
    for (let c = 0; c < 3; c++) { const g = t ? clamp((B.ch[c][i] / B.ch[3][i] + 14) / (F.ch[c][i] / F.ch[3][i] + 14), .62, 1.6) ** (t / 2) : 1; mul[0].im.data[i * 4 + c] = 128 * g; mul[1].im.data[i * 4 + c] = 128 / g; }
    mul[0].im.data[i * 4 + 3] = mul[1].im.data[i * 4 + 3] = 255;
  }
  [f, b].forEach((c, n) => {
    ctx2(mul[n].o).putImageData(mul[n].im, 0, 0);
    const u = cv(W, H), ux = ctx2(u); ux.imageSmoothingQuality = 'high'; ux.drawImage(mul[n].o, 0, 0, W, H);
    const m = ux.getImageData(0, 0, W, H).data, x = ctx2(c), im = x.getImageData(0, 0, W, H), d = im.data;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { d[i] *= m[i] / 128; d[i + 1] *= m[i + 1] / 128; d[i + 2] *= m[i + 2] / 128; }
    x.putImageData(im, 0, 0);
  });
}
/* empty pixels you can reach from the left, right or bottom edge are outside; the rest (open only at the top) are holes */
function outside(on, w, h) {
  const out = new Uint8Array(w * h), q = [];
  const seed = i => { if (!on[i] && !out[i]) { out[i] = 1; q.push(i); } };
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  for (let x = 0; x < w; x++) seed((h - 1) * w + x);
  while (q.length) { const i = q.pop(), x = i % w, y = (i / w) | 0; if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (y > 0) seed(i - w); if (y < h - 1) seed(i + w); }
  return out;
}
/* the outline seen from behind: holes closed, and for a top or a jacket the opening at the neck (or all the way down) closed too,
   with the shallow curve a back neckline has */
function closed(on, w, h, torso) {
  const c = Uint8Array.from(on);
  let neck = null;
  if (torso) {
    let sum = 0, n = 0;
    for (let y = Math.round(h * .3); y < h * .6; y++) for (let x = 0; x < w; x++) if (c[y * w + x]) { sum += x; n++; }
    const cx = Math.round(n ? sum / n : w / 2), dip = [];
    for (let y = 0, last = 0; y < h; y++) {
      if (c[y * w + cx]) { if (last) break; continue; }
      let a = cx, b = cx;
      while (a >= 0 && !c[y * w + a]) a--;
      while (b < w && !c[y * w + b]) b++;
      if (a < 0 || b >= w || b - a > w * .4 || (last && b - a > last * 1.5 + 4)) { if (last) break; continue; }      // below the hem only the sleeves are left
      dip.push([y, a, b]);
      last = b - a;
    }
    if (dip.length) {
      const [y0, a0, b0] = dip[0], y1 = dip[dip.length - 1][0], deep = Math.min((y1 - y0) * .34, h * .03), mid = (a0 + b0) / 2, half = Math.max(1, (b0 - a0) / 2);
      for (const [y, a, b] of dip) for (let x = a + 1; x < b; x++) if (y - y0 >= deep * (1 - Math.min(1, ((x - mid) / half) ** 2))) c[y * w + x] = 1;
      neck = [a0, b0, Math.min(y1, Math.round(h * .3))];
    }
  }
  // empty spots you can't reach from outside belong to the piece; the open neckline above the curve doesn't
  const out = outside(c, w, h);
  for (let i = 0; i < c.length; i++) if (!out[i] && !(neck && ((i / w) | 0) <= neck[2] && i % w > neck[0] && i % w < neck[1])) c[i] = 1;
  c.neck = neck;                                  // the opening at the neck: left, right and lowest row
  return c;
}
/* the cloth's colour near every pixel: a blur of the colours, divided by the blur of the coverage; wide = where cloth is further away */
function clothAround(d, w, h) {
  const N = w * h, ch = [new Float32Array(N), new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < N; i++) { const a = d[i * 4 + 3] / 255; ch[3][i] = a; for (let c = 0; c < 3; c++) ch[c][i] = d[i * 4 + c] * a; }
  const r1 = Math.max(2, Math.round(w * .035));
  for (const a of ch) { boxBlur(a, w, h, r1); boxBlur(a, w, h, r1); }
  const wide = ch.map(a => Float32Array.from(a));
  const r2 = Math.max(3, Math.round(w * .07));
  for (const a of wide) { boxBlur(a, w, h, r2); boxBlur(a, w, h, r2); }
  return { ch, wide };
}
/* what only the front of a plain piece has: a print, a logo, buttons, the lining or a label seen in an open neck. On a striped or patterned
   piece nothing is left out: its back has the pattern too */
function frontOnly(d, on, w, h) {
  const N = w * h, odd = new Uint8Array(N), at = []; for (let i = 0; i < N; i++) if (on[i]) at.push(i);
  if (at.length < 50) return { odd, pattern: false, main: [128, 128, 128] };
  const mid = f => { const v = []; for (let k = 0; k < at.length; k += 3) v.push(f(at[k])); v.sort((p, q) => p - q); return v[v.length >> 1]; };
  const L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
  for (const i of at) { const q = lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); L[i] = q[0]; A[i] = q[1]; B[i] = q[2]; }
  const m = [mid(i => L[i]), mid(i => A[i]), mid(i => B[i])], off = i => Math.hypot((L[i] - m[0]) * .6, A[i] - m[1], B[i] - m[2]);
  let same = 0; for (const i of at) if (off(i) < 16) same++;
  let pattern = same <= at.length * .5;
  if (!pattern) {
    // a print sits in one place, a pattern is everywhere
    const n = new Float32Array(64), o = new Float32Array(64);
    for (const i of at) { const c = ((i / w | 0) * 8 / h | 0) * 8 + ((i % w) * 8 / w | 0); n[c]++; if (off(i) > 20) o[c]++; }
    let cells = 0, hit = 0; for (let c = 0; c < 64; c++) if (n[c] > w * h / 64 * .4) { cells++; if (o[c] > n[c] * .12) hit++; }
    pattern = hit > cells * .6;
  }
  if (!pattern) for (const i of at) if (off(i) > 20) { odd[i] = 1; for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < N && on[j]) odd[j] = 1; }
  return { odd, pattern, main: [0, 1, 2].map(c => mid(i => d[i * 4 + c])) };
}
/* the back of a piece when there's no back photo: the same cloth, without the front's buttons, pockets and lines,
   and closed where the front is open (a V-neck, the gap between lapels) */
export function guessBack(tex, torso) {
  const W = tex.width, H = tex.height, k = Math.min(1, 260 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), N = w * h;
  const sm = cv(w, h), sx = ctx2(sm); sx.drawImage(tex, 0, 0, w, h);
  const d = sx.getImageData(0, 0, w, h).data;
  const on = new Uint8Array(N); for (let i = 0; i < N; i++) on[i] = d[i * 4 + 3] > 100 ? 1 : 0;
  const { odd, main, pattern } = frontOnly(d, on, w, h), full = closed(on, w, h, torso);
  for (let i = 0; i < N; i++) if (odd[i]) d[i * 4 + 3] = 0;
  const { ch, wide } = clothAround(d, w, h);
  const blur = cv(w, h), bx = ctx2(blur), bi = bx.createImageData(w, h), mix = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const src = ch[3][i] > .2 ? ch : wide, a = src[3][i], plain = a < .02;       // too far from any plain cloth: its usual colour
    const r = plain ? main[0] : src[0][i] / a, g = plain ? main[1] : src[1][i] / a, b = plain ? main[2] : src[2][i] / a;
    bi.data[i * 4] = r; bi.data[i * 4 + 1] = g; bi.data[i * 4 + 2] = b; bi.data[i * 4 + 3] = 255;
    const lum = v => .3 * v[0] + .59 * v[1] + .11 * v[2];
    const diff = Math.abs(lum([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]) - lum([r, g, b])) / 255;
    mix[i] = !on[i] || odd[i] ? 1 : pattern ? 0 : .72 + .28 * smooth(.03, .12, diff);
  }
  bx.putImageData(bi, 0, 0);
  const mixC = cv(w, h), mx = ctx2(mixC), mi = mx.createImageData(w, h);
  for (let i = 0; i < N; i++) { const v = mix[i] * 255; mi.data[i * 4] = v; mi.data[i * 4 + 3] = full[i] ? 255 : 0; }
  mx.putImageData(mi, 0, 0);
  // back to full size: the front where it's plain cloth, the cloth colour over buttons and lines, holes filled
  const up = src => { const o = cv(W, H), x = ctx2(o); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
  const B = up(blur), M = up(mixC), F = ctx2(tex).getImageData(0, 0, W, H), f = F.data;
  for (let i = 0; i < W * H; i++) {
    const t = M[i * 4] / 255, a = Math.max(f[i * 4 + 3], M[i * 4 + 3] > 127 ? 255 : 0);
    for (let c = 0; c < 3; c++) f[i * 4 + c] = f[i * 4 + 3] > 8 ? f[i * 4 + c] * (1 - t) + B[i * 4 + c] * t : B[i * 4 + c];
    f[i * 4 + 3] = a;
  }
  const o = cv(W, H); o.getContext('2d').putImageData(F, 0, 0);
  return o;
}
/* how far each pixel is from the outline (minus inside, plus outside), up to lim */
function distances(on, w, h, lim) {
  const a = away(on, w, h), b = away(on.map(v => 1 - v), w, h), o = new Float32Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = Math.max(-lim, Math.min(lim, on[i] ? .5 - b[i] : a[i] - .5));
  return o;
}
/* a real back photo (seen in a mirror, so it faces the same way) on the front's outline. Laid by hand, the two never have quite the
   same shape: the back is bent softly until its outline follows the front's, any gap left is filled with its own cloth, and its light is evened out */
export function fitBack(c, tex, torso) {
  const W = tex.width, H = tex.height;
  const flat = cv(W, H), fx = ctx2(flat);
  fx.imageSmoothingQuality = 'high'; fx.drawImage(c, 0, 0, W, H);
  const small = (src, m) => { const k = Math.min(1, m / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), s = cv(w, h), x = ctx2(s); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); return { w, h, d: x.getImageData(0, 0, w, h).data }; };
  const mask = d => { const on = new Uint8Array(d.length / 4); for (let i = 0; i < on.length; i++) on[i] = d[i * 4 + 3] > 127 ? 1 : 0; return on; };
  // 1. bend: on a small grid, push the back's outline towards the front's, keeping the push smooth
  const P = 5, a = small(tex, 104), b = small(flat, 104), w = a.w + 2 * P, h = a.h + 2 * P, N = w * h;
  const pad = (on, gw, gh) => { const o = new Uint8Array(N); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) o[(y + P) * w + x + P] = on[y * gw + x]; return o; };
  const shut = closed(mask(a.d), a.w, a.h, torso), free = shut.neck;
  // slits, like the one between two trouser legs, are never at quite the same spot in the two photos: only the outline round them counts
  const solid = on => { const wide = away(on, w, h).map(v => v <= 2.5 ? 0 : 1); return away(wide, w, h).map(v => v > 2.5 ? 1 : 0); };
  const F = distances(solid(pad(shut, a.w, a.h)), w, h, 16), B = distances(solid(pad(mask(b.d), b.w, b.h)), w, h, 16);
  const ux = new Float32Array(N), uy = new Float32Array(N), sb = new Float32Array(N);
  const at = (f, x, y) => { x = x < 0 ? 0 : x > w - 1.001 ? w - 1.001 : x; y = y < 0 ? 0 : y > h - 1.001 ? h - 1.001 : y; const x0 = x | 0, y0 = y | 0, p = x - x0, q = y - y0, i = y0 * w + x0; return (f[i] * (1 - p) + f[i + 1] * p) * (1 - q) + (f[i + w] * (1 - p) + f[i + w + 1] * p) * q; };
  for (let n = 0; n < 90; n++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; sb[i] = at(B, x + ux[i], y + uy[i]); }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, e = F[i] - sb[i];
      if (e > -.05 && e < .05) continue;
      if (free && y < P + free[2] + 4 && x > P + free[0] - 3 && x < P + free[1] + 3) continue;      // the collar at the back has its own shape
      const gx = (sb[i + 1] - sb[i - 1]) / 2, gy = (sb[i + w] - sb[i - w]) / 2, g = gx * gx + gy * gy, s = e / (g + e * e * .25 + .08);
      const mx = s * gx, my = s * gy, l = Math.hypot(mx, my), z = l > .9 ? .9 / l : 1;
      ux[i] += mx * z; uy[i] += my * z;
    }
    const r = n < 45 ? 2 : 1;
    boxBlur(ux, w, h, r); boxBlur(uy, w, h, r);
  }
  // 2. draw it bent, at full size
  const S = fx.getImageData(0, 0, W, H).data, out = cv(W, H), ox = ctx2(out), im = ox.createImageData(W, H), O = im.data, kx = a.w / W, ky = a.h / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const gx = (x + .5) * kx - .5 + P, gy = (y + .5) * ky - .5 + P;
    let sx = x + at(ux, gx, gy) / kx, sy = y + at(uy, gx, gy) / ky;
    sx = sx < 0 ? 0 : sx > W - 1.001 ? W - 1.001 : sx; sy = sy < 0 ? 0 : sy > H - 1.001 ? H - 1.001 : sy;
    const x0 = sx | 0, y0 = sy | 0, p = sx - x0, q = sy - y0, j = (y0 * W + x0) * 4, o = (y * W + x) * 4;
    const w0 = (1 - p) * (1 - q) * S[j + 3], w1 = p * (1 - q) * S[j + 7], w2 = (1 - p) * q * S[j + W * 4 + 3], w3 = p * q * S[j + W * 4 + 7], t = w0 + w1 + w2 + w3;
    if (t > 0) for (let c = 0; c < 3; c++) O[o + c] = (S[j + c] * w0 + S[j + 4 + c] * w1 + S[j + W * 4 + c] * w2 + S[j + W * 4 + 4 + c] * w3) / t;
    O[o + 3] = t;
  }
  ox.putImageData(im, 0, 0);
  // 3. gaps: the back's own cloth, carried outwards; 4. the same light as the front (two photos are never lit quite the same)
  const s = small(out, 260), f = small(tex, 260), n = s.w * s.h, { ch, wide } = clothAround(s.d, s.w, s.h);
  const fill = cv(s.w, s.h), lx = ctx2(fill), li = lx.createImageData(s.w, s.h), fo = mask(f.d), full = closed(fo, s.w, s.h, torso);
  for (let i = 0; i < n; i++) { const src = ch[3][i] > .2 ? ch : wide, t = Math.max(1e-3, src[3][i]); for (let c = 0; c < 3; c++) li.data[i * 4 + c] = src[c][i] / t; li.data[i * 4 + 3] = full[i] && !fo[i] ? 255 : 128; }
  lx.putImageData(li, 0, 0);
  const mid = (d, c) => { const v = []; for (let i = 0; i < n; i += 3) if (d[i * 4 + 3] > 240) v.push(d[i * 4 + c]); v.sort((x, y) => x - y); return v.length ? v[v.length >> 1] : 128; };
  const mf = [0, 1, 2].map(c => mid(f.d, c)), mb = [0, 1, 2].map(c => mid(s.d, c)), apart = Math.hypot(...mf.map((v, c) => v - mb[c]));
  // mostly the same change for red, green and blue: a white print on dark cloth must stay white
  const each = mf.map((v, c) => (v + 24) / (mb[c] + 24)), all = clamp((each[0] + each[1] + each[2]) / 3, .82, 1.2), gain = each.map(v => apart < 62 ? all * clamp(v / all, .965, 1.035) : 1);
  const up = cv(W, H), px = ctx2(up); px.imageSmoothingQuality = 'high'; px.drawImage(fill, 0, 0, W, H);
  const U = px.getImageData(0, 0, W, H).data, T = ctx2(tex).getImageData(0, 0, W, H).data;
  const nk = full.neck ? [full.neck[0] * W / s.w - 2, full.neck[1] * W / s.w + 2, full.neck[2] * H / s.h + 4] : null;
  for (let i = 0; i < O.length; i += 4) {
    const own = O[i + 3], t = Math.max(0, Math.min(1, (own - 90) / 150)), X = (i >> 2) % W, Y = (i >> 2) / W | 0;
    for (let c = 0; c < 3; c++) O[i + c] = (O[i + c] * t + U[i + c] * (1 - t)) * gain[c];
    // at the neck the back keeps its own edge, everywhere else it takes the front's outline
    O[i + 3] = nk && Y < nk[2] && X > nk[0] && X < nk[1] ? Math.max(T[i + 3], own) : Math.max(T[i + 3], U[i + 3] > 200 ? 255 : 0);
  }
  ox.putImageData(im, 0, 0);
  return out;
}

/* ======================= a look → layers → meshes ======================= */
const sleep0 = () => new Promise(r => setTimeout(r, 0));                 // lets the screen breathe between pieces
export const mirrored = c => { const o = cv(c.width, c.height), x = ctx2(o); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(c, 0, 0); return o; };
/* the figure's own colour, a little wider than the figure */
function grown(c, color) {
  const w = c.width, h = c.height, o = cv(w, h), x = ctx2(o); x.fillStyle = color; x.fillRect(0, 0, w, h); x.drawImage(c, 0, 0);
  const im = x.getImageData(0, 0, w, h), far = away(alphaOf(c), w, h);
  for (let i = 0; i < far.length; i++) im.data[i * 4 + 3] = clamp(3.5 - far[i], 0, 1) * 255;
  x.putImageData(im, 0, 0);
  return o;
}
async function pictureOf(src, cut, small) {
  const im = await loadImage(src);
  const c = cv(im.naturalWidth || im.width, im.naturalHeight || im.height); c.getContext('2d').drawImage(im, 0, 0);
  const k = Math.min(1, 900 / Math.max(c.width, c.height)), s = k < 1 ? (() => { const o = cv(c.width * k, c.height * k); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o; })() : c;
  if (cut) return { c: trimmed(s), flat: false };
  const r = autoCutout(s, { small });
  if (r.ok) return { c: trimmed(r.canvas), flat: false };
  // no clean cut-out: show the photo as a soft card
  const o = cv(s.width, s.height), x = o.getContext('2d'), rr = Math.min(s.width, s.height) * .12;
  x.beginPath(); x.roundRect ? x.roundRect(0, 0, s.width, s.height, rr) : x.rect(0, 0, s.width, s.height); x.clip(); x.drawImage(s, 0, 0);
  return { c: o, flat: true };
}
/* how high up the hem is over the feet, where it's highest */
function hemOver(g) {
  const W = Math.round(g.box.w), H = Math.round(g.box.h), a = alphaOf(sized(g.c, W, H)); let up = H;
  for (const f of [-1, 1]) for (let d = -11; d <= 11; d++) { const x = Math.round(C + f * FEET + d - g.box.x); if (x < 0 || x >= W) continue; let y = H - 1; while (y > 0 && !a[y * W + x]) y--; if (y > H * .8) up = Math.min(up, y); }
  return g.box.y + up;
}
/* a mesh without what's above a height */
function below(m, y0) {
  const at = i => m.V[m.I[i] * 8 + 1], keep = (a, b) => { const o = []; for (let i = a; i < b; i += 3) if (Math.max(at(i), at(i + 1), at(i + 2)) > y0) o.push(m.I[i], m.I[i + 1], m.I[i + 2]); return o; };
  const f = keep(0, m.nF), b = keep(m.nF, m.I.length); return f.length + b.length === m.I.length ? m : { ...m, I: m.I.constructor.from(f.concat(b)), nF: f.length };
}
const worn = new Map();                                                  // the last few shoes, ready to wear
/* pieces: { top, outer, bottom, shoes, acc } of { src, cut, sub, back, backCut } */
export async function buildScene(pieces, o = {}) {
  const mode = o.body === false ? 'ghost' : 'mannequin', P = {}, info = { guessed: [], flat: [], flatBack: [] };
  await Promise.all(Object.entries(pieces).filter(([, v]) => v && v.src).map(async ([k, v]) => {
    const pic = await pictureOf(v.src, v.cut, k === 'shoes' || k === 'acc');
    P[k] = { c: pic.c, flat: pic.flat, sub: v.sub, name: v.name, backSrc: v.back, backCut: v.backCut };
    if (pic.flat) info.flat.push(v.name);
  }));
  if (mode === 'ghost' && P.acc && ['head', 'eyes'].includes(ACC_AT[P.acc.sub])) delete P.acc;
  const WIDE = { top: 124, outer: 134 };
  for (const k in WIDE) if (P[k]) Object.assign(P[k], P[k].flat ? { tl: P[k].c.width * .1, tr: P[k].c.width * .9, L: null, R: null, c: sized(P[k].c, WIDE[k] * 1.25 * PX, WIDE[k] * 1.25 * PX * P[k].c.height / P[k].c.width) } : hang(P[k].c, WIDE[k]));
  if (P.bottom && !P.bottom.flat) P.bottom.c = upright(P.bottom.c);
  await sleep0();
  // shoes are shapes of their own: one on each foot
  if (P.shoes && !P.shoes.flat) {
    const q = pieces.shoes, id = [q.src, q.cut, q.sub, q.back].join('|');
    try {
      if (!worn.has(id)) {
        const b = q.back ? await pictureOf(q.back, q.backCut, true) : null;
        worn.set(id, wearShoes(P.shoes, b && !b.flat ? b.c : null)); if (worn.size > 5) worn.delete(worn.keys().next().value);
      }
      P.feet = worn.get(id);
    } catch (e) { console.warn('shoes', e); }
    await sleep0();
  }
  const L = layout(P), layers = [];
  if (L.bottom && (L.top || L.outer) && !(P.bottom.flat || (P.top && P.top.flat) || (P.outer && P.outer.flat))) L.trim = underTop(L);
  const { pic, hold } = mannequin(L.cuffs, o.skin || '#ECE7DF', L);
  if (mode === 'mannequin') layers.push({ tex: pic, box: { x: 0, y: 0, w: FIG.W, h: FIG.H }, kind: 'skin', key: 'body', gloss: .06, order: 0 });
  const ord = { acc: L.acc && ['hand', 'neck'].includes(L.acc.at) ? 5 : 1, shoes: 1, bottom: 2, top: 3, outer: 4 };
  for (const k of ['acc', 'shoes', 'bottom', 'top', 'outer']) {
    if (!L[k]) continue;
    let tex = texAt(L[k].c, L[k].box), back = null;
    const p = P[k], torso = k === 'top' || k === 'outer';
    if (p && p.backSrc) {
      try {
        const b = await pictureOf(p.backSrc, p.backCut);
        if (b.flat) info.flatBack.push(p.name);                       // no clean outline: its background would show
        else {
          let m = mirrored(b.c);
          m = torso && !p.flat ? hang(m, WIDE[k]).c : k === 'bottom' ? upright(m) : m;
          const r = (m.width / m.height) / (tex.width / tex.height * (k === 'bottom' ? P[k].c.width / P[k].c.height * tex.height / tex.width : 1)), odd = Math.max(r, 1 / r);
          if (odd < (k === 'shoes' ? 1.35 : 1.7)) back = fitBack(m, tex, torso);
        }
      } catch (e) { console.warn('back photo', e); back = null; }
    }
    if (!back) { back = k === 'shoes' ? sized(tex, tex.width, tex.height) : guessBack(tex, torso); if (k !== 'acc' && !info.flatBack.includes(p.name)) info.guessed.push(p.name); }
    if (k !== 'acc') meet(tex, back);
    const f = k === 'top' ? L.tuck : k === 'bottom' ? L.trim : null; if (f) { tex = f(tex); back = f(back); }
    layers.push({ tex, back, box: L[k].box, kind: 'cloth', key: k, order: ord[k], gloss: k === 'shoes' ? .05 : 0 });
    await sleep0();
  }
  const ready = layers.map(l => {
    if (l.kind === 'skin') return { ...l, shape: l.tex, tex: grown(l.tex, o.skin || '#ECE7DF'), back: null };
    const rim = l.key === 'acc' ? .7 : 2, f = wrap(l.tex, l.box, rim), b = l.back ? wrap(l.back, l.box, rim) : null;
    return { ...l, shape: l.tex, shapeBack: l.back, sbox: l.box, box: f.box, tex: f.tex, back: b && b.tex };
  });
  const arms = [];
  for (const k of ['L', 'R']) {
    const q = L.sleeves && L.sleeves[k]; if (!q) continue;
    const a = alphaOf(hold[k]); for (let i = 0; i < a.length; i++) if (q.mask[i]) a[i] = 1;
    arms.push({ ...q.cap, mask: a, body: q.body });
  }
  // trousers go on a little below their hem, so the leg ends in an open edge and not in a gathered one
  const hem = cv(FIG.W, FIG.H);
  if (L.bottom && !P.bottom.flat && !L.shoes) { const b = L.bottom.box, x = ctx2(hem); x.beginPath(); x.rect(0, b.y + b.h - 18, FIG.W, 60); x.clip(); for (let d = 4; d <= 20; d += 4) x.drawImage(L.bottom.c, b.x, b.y + d, b.w, b.h); }
  // the part of a boot inside a trouser leg is left out, so it can't come through the cloth
  const hemY = L.feet && L.bottom && !P.bottom.flat ? hemOver(L.bottom) - 7 : 0, feet = L.feet ? L.feet.meshes.map(m => below(m, hemY)) : []; if (L.feet && L.feet.bed && mode === 'mannequin') feet.push(...[-1, 1].map(f => bareFoot(f, L.feet.bed, o.skin || '#ECE7DF')));
  return { meshes: [...buildMeshes(ready, [hold.body, hold.L, hold.R, hem], arms), ...feet], info, layout: L };
}

/* turning with a finger: all the way round, with a little glide */
export function dragTurn(el, st, redraw, onStart) {
  let x0 = 0, a0 = 0, v = 0, last = 0, lt = 0, raf = 0, down = false;
  el.addEventListener('pointerdown', e => { down = true; x0 = e.clientX; a0 = st.angle; v = 0; last = e.clientX; lt = performance.now(); cancelAnimationFrame(raf); onStart && onStart(); try { el.setPointerCapture(e.pointerId); } catch (er) { /* fine */ } });
  el.addEventListener('pointermove', e => {
    if (!down) return;
    const t = performance.now(); v = (e.clientX - last) / Math.max(1, t - lt) * 16; last = e.clientX; lt = t;
    st.angle = a0 + (e.clientX - x0) * .55; redraw();
  });
  const up = () => {
    if (!down) return; down = false;
    const step = () => { v *= .93; st.angle += v * .55; redraw(); if (Math.abs(v) > .05) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  return () => cancelAnimationFrame(raf);
}
