/* Kashkha · try-on in 3D: your own clothes pictures on a mannequin (or on their own), turned all the way round.
 * Every picture is puffed up into a soft shape on one shared shell (so nothing pokes through), lit, and drawn
 * with plain WebGL. The back of a piece is its back photo if you added one, otherwise a guess made from the front.
 * Free, works offline, nothing leaves the phone. */
import { loadImage, autoCutout } from './images.js';

export const FIG = { W: 300, H: 620, CX: 150, CY: 310 };
const C = FIG.CX, PX = 3, G = 2, BACK = .92, ARM = 188, J = { y: 128, dx: 60 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/* round for arms and legs, flatter for a wide body: a chest is wider than it is deep */
const depthOf = R => R * (.96 - .34 * smooth(12, 66, R));
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const ctx2 = c => c.getContext('2d', { willReadFrequently: true });

/* ======================= the shape: one soft shell ======================= */
/* ∇²u = -1 inside the outline, u = 0 outside: sqrt(2u) is then the radius of a round tube with that outline */
function poisson(mask, nx, ny, h) {
  const u = new Float32Array(nx * ny), rhs = h * h, om = 1.92;
  const it = Math.min(700, 40 + 3 * Math.max(nx, ny));
  for (let n = 0; n < it; n++) {
    for (let y = 1; y < ny - 1; y++) {
      let i = y * nx + 1;
      for (let x = 1; x < nx - 1; x++, i++) {
        if (!mask[i]) continue;
        u[i] += om * ((u[i - 1] + u[i + 1] + u[i - nx] + u[i + nx] + rhs) * .25 - u[i]);
      }
    }
  }
  return u;
}
function boxBlur(a, W, H, r) {
  const t = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * W + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) { t[y * W + x] = s / n; s += a[y * W + Math.min(W - 1, x + r + 1)] - a[y * W + Math.max(0, x - r)]; } }
  for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) { a[y * W + x] = s / n; s += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } }
}
function alphaSampler(c, box) {
  const d = ctx2(c).getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, kx = W / box.w, ky = H / box.h;
  return (x, y) => {
    const X = Math.round((x - box.x) * kx - .5), Y = Math.round((y - box.y) * ky - .5);
    let m = 0;
    for (let dy = -2; dy <= 2; dy += 2) for (let dx = -2; dx <= 2; dx += 2) {
      const xx = X + dx, yy = Y + dy;
      if (xx >= 0 && yy >= 0 && xx < W && yy < H) m = Math.max(m, d[(yy * W + xx) * 4 + 3]);
    }
    return m / 255;
  };
}
/* layers, inner first: { tex, back?, shape, box: {x,y,w,h} in figure units, kind: 'skin'|'cloth', order, gloss, key } */
export function buildMeshes(layers) {
  const UW = FIG.W, UH = FIG.H;
  const uc = cv(UW, UH), ux = ctx2(uc);
  ux.imageSmoothingQuality = 'high';
  for (const L of layers) ux.drawImage(L.shape || L.tex, L.box.x, L.box.y, L.box.w, L.box.h);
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
  const u = poisson(ins, LW, LH, G), Z = new Float32Array(N), Rr = new Float32Array(N);
  for (let i = 0; i < N; i++) Rr[i] = ins[i] ? Math.sqrt(2 * u[i]) : 0;
  // near the edge the lattice is coarse: use the true distance to the outline, so the edge rolls round cleanly
  for (let y = 1; y < LH - 1; y++) for (let x = 1; x < LW - 1; x++) {
    const k = y * LW + x; if (!ins[k]) continue;
    const a = ua(x * G, y * G); if (a > .96) continue;
    const [gx, gy] = grad(x * G, y * G), g = Math.hypot(gx, gy); if (g < 1e-4) continue;
    const d = Math.max(0, (a - .5) / g), rho = Math.max(d, Math.hypot((u[k + 1] - u[k - 1]) / (2 * G), (u[k + LW] - u[k - LW]) / (2 * G)));
    const w = smooth(.72, .96, a);
    Rr[k] = Math.sqrt(Math.max(0, d * (2 * rho - d))) * (1 - w) + Rr[k] * w;
  }
  for (let i = 0; i < N; i++) Z[i] = depthOf(Rr[i]);
  const NF = new Float32Array(N * 3);
  const dz = R => (depthOf(R + .5) - depthOf(Math.max(0, R - .5))) / (R > .5 ? 1 : R + .5);
  for (let y = 1; y < LH - 1; y++) for (let x = 1; x < LW - 1; x++) {
    const k = y * LW + x; if (!ins[k]) continue;
    const gx = (u[k + 1] - u[k - 1]) / (2 * G), gy = (u[k + LW] - u[k - LW]) / (2 * G), f = dz(Rr[k]);
    let nx = -f * gx, ny = -f * gy, nz = Rr[k], l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const a = ua(x * G, y * G);
    if (a < .96) {
      const [ax, ay] = grad(x * G, y * G), g = Math.hypot(ax, ay);
      if (g > 1e-4) {
        const d = Math.max(0, (a - .5) / g), rho = Math.max(d + .01, Math.hypot(gx, gy)), Rt = Math.sqrt(Math.max(0, d * (2 * rho - d)));
        const ex = -ax / g * f * (rho - d), ey = -ay / g * f * (rho - d), ez = Rt, el = Math.hypot(ex, ey, ez) || 1, w = smooth(.72, .96, a);
        nx = ex / el * (1 - w) + nx * w; ny = ey / el * (1 - w) + ny * w; nz = ez / el * (1 - w) + nz * w;
        l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      }
    }
    NF[k * 3] = nx; NF[k * 3 + 1] = ny; NF[k * 3 + 2] = nz;
  }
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
    v = vx.length; rim.push(1); vx.push(x); vy.push(y); vz.push(0); vn.push(-gx / l, -gy / l, .02 / l); eid.set(key, v);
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
  // one mesh per layer on the shared points; outer layers sit a hair outside inner ones
  const meshes = [];
  layers.forEach((L, li) => {
    if (L.show === false) return;
    const off = (L.order ?? li) * .26;
    const pick = sampler => {
      const al = alphaSampler(sampler, L.box), memo = new Map();
      const bx0 = L.box.x - 3, bx1 = L.box.x + L.box.w + 3, by0 = L.box.y - 3, by1 = L.box.y + L.box.h + 3;
      return cell => {
        let v = memo.get(cell); if (v !== undefined) return v;
        const x = (cell % (LW - 1)) * G, y = Math.floor(cell / (LW - 1)) * G;
        v = x + G >= bx0 && x <= bx1 && y + G >= by0 && y <= by1 && (al(x + G / 2, y + G / 2) > .03 || al(x, y) > .03 || al(x + G, y + G) > .03 || al(x + G, y) > .03 || al(x, y + G) > .03);
        memo.set(cell, v); return v;
      };
    };
    const okF = pick(L.tex), okB = L.back ? pick(L.back) : okF;
    const use = new Map(), fl = [], bl = [];
    const add = (i, list) => { for (let j = 1; j < 4; j++) { const g = tris[i + j]; if (!use.has(g)) use.set(g, use.size); list.push(use.get(g)); } };
    for (let i = 0; i < tris.length; i += 4) { if (okF(tris[i])) add(i, fl); if (okB(tris[i])) add(i, bl); }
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
uniform mat4 uPV; uniform mat3 uR; uniform vec2 uC; uniform vec2 uOff; uniform float uMirror; uniform float uFloor;
varying vec3 vN; varying vec2 vT; varying vec3 vW; varying float vFade;
void main() {
  float y = aP.y, ny = aN.y;
  if (uMirror > .5) { y = 2.0 * uFloor - aP.y; ny = -aN.y; }
  vFade = uMirror > .5 ? smoothstep(uFloor - 170.0, uFloor, aP.y) : 1.0;
  vec3 p = uR * vec3(aP.x - uC.x, uC.y - y, aP.z);
  vN = uR * vec3(aN.x, -ny, aN.z);
  vT = aT; vW = p;
  gl_Position = uPV * vec4(p, 1.0);
  gl_Position.xy += uOff * gl_Position.w;
}`;
const FS = `
precision mediump float;
uniform sampler2D uTex; uniform float uSkin; uniform float uGloss; uniform vec3 uEye; uniform vec3 uL; uniform float uRimK; uniform vec3 uRimC;
uniform float uMir; uniform float uRefl;
varying vec3 vN; varying vec2 vT; varying vec3 vW; varying float vFade;
void main() {
  vec4 c = texture2D(uTex, vT);
  if (c.a < .5) discard;
  vec3 base = c.rgb / c.a, n = normalize(vN), V = normalize(uEye - vW), L = normalize(uL), L2 = normalize(vec3(.75, .05, .55));
  float w = clamp((dot(n, L) + .45) / 1.45, 0.0, 1.0), f = max(dot(n, L2), 0.0);
  float rim = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0), sp = pow(max(dot(n, normalize(L + V)), 0.0), 26.0);
  vec3 col = uSkin > .5
    ? base * (.46 + .58 * w + .12 * f) + vec3(1.0, .97, .92) * sp * (.10 + uGloss) + vec3(1.0) * rim * .07
    : base * (.62 + .44 * w + .08 * f) + vec3(1.0) * sp * uGloss + uRimC * rim * uRimK;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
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
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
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
      return { vb, ib, t, tb, nF: m.nF, nB: m.I.length - m.nF, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, bytes: big ? 4 : 2, skin: m.kind === 'skin' ? 1 : 0, gloss: m.gloss };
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
    const pass = mirror => {
      gl.uniform1f(U('uMirror'), mirror); gl.uniform1f(U('uMir'), mirror);
      for (const it of items) {
        gl.bindBuffer(gl.ARRAY_BUFFER, it.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.ib);
        gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 32, 0);
        gl.enableVertexAttribArray(aN); gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 32, 12);
        gl.enableVertexAttribArray(aT); gl.vertexAttribPointer(aT, 2, gl.FLOAT, false, 32, 24);
        gl.uniform1f(U('uSkin'), it.skin); gl.uniform1f(U('uGloss'), it.gloss); gl.uniform1i(U('uTex'), 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, it.t); gl.drawElements(gl.TRIANGLES, it.nF, it.type, 0);
        if (it.nB) { gl.bindTexture(gl.TEXTURE_2D, it.tb); gl.drawElements(gl.TRIANGLES, it.nB, it.type, it.nF * it.bytes); }
      }
    };
    if (o.reflect > 0) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); pass(1); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); }
    pass(0);
  }
  /* where a figure point lands on the canvas, in CSS px (for the podium under the feet) */
  function project(x, y, z = 0, deg = 0) {
    const w = canvas.clientWidth, h = canvas.clientHeight, fov = o.fov * Math.PI / 180, D = (FIG.H / 2) / o.fill / Math.tan(fov / 2), a = deg * Math.PI / 180;
    const X = (x - FIG.CX) * Math.cos(a) + z * Math.sin(a), Z = -(x - FIG.CX) * Math.sin(a) + z * Math.cos(a), Y = FIG.CY - y, t = 1 / Math.tan(fov / 2), cz = D - Z;
    return { x: ((t / (w / h)) * X / cz + 1) / 2 * w, y: (1 - (t * Y / cz + o.cy)) / 2 * h, s: t * h / 2 / cz };
  }
  function dispose() { try { free(); const l = gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); } catch (e) { /* gone */ } }
  return { gl, setScene, draw, project, dispose, opt: o };
}

/* ======================= placing your pictures on the figure ======================= */
function trimmed(src) {
  const c = cv(src.width, src.height), x = ctx2(c); x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let X = 0; X < c.width; X++) if (d[(y * c.width + X) * 4 + 3] > 24) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  const o = cv(x1 - x0 + 1, y1 - y0 + 1); ctx2(o).drawImage(c, -x0, -y0);
  return o;
}
const alphaOf = c => { const d = ctx2(c).getImageData(0, 0, c.width, c.height).data, a = new Uint8Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 110 ? 1 : 0; return a; };
function runsAt(a, W, y) { const r = []; let x = 0; while (x < W) { if (a[y * W + x]) { const s = x; while (x < W && a[y * W + x]) x++; r.push([s, x]); } else x++; } return r; }
/* the body of a top or jacket, and the middle line of each sleeve (in the picture's own pixels) */
function measureTop(c) {
  const W = c.width, H = c.height, a = alphaOf(c), mid = W / 2;
  const t = runsAt(a, W, Math.round(H * .62)).find(r => r[0] <= mid && r[1] >= mid);
  let tl = t ? t[0] : W * .22, tr = t ? t[1] : W * .78;
  if (tr - tl > W * .86) { tl = W * .2; tr = W * .8; }          // sleeves touching the body: guess the body's width
  const torsoW = tr - tl, L = [], R = [];
  for (let y = Math.round(H * .1); y < H; y++) for (const r of runsAt(a, W, y)) {
    if (r[1] < tl - 2) L.push({ x: (r[0] + r[1]) / 2, y, sep: 1 });
    else if (r[0] > tr + 2) R.push({ x: (r[0] + r[1]) / 2, y, sep: 1 });
    else if (r[0] <= mid && r[1] >= mid) {
      if (r[0] < tl - .14 * torsoW) L.push({ x: (r[0] + tl) / 2, y, sep: 0 });
      if (r[1] > tr + .14 * torsoW) R.push({ x: (r[1] + tr) / 2, y, sep: 0 });
    }
  }
  return { torsoW, L, R };
}
/* an inner top tucked under a jacket: only its collar, and anything longer than the jacket, shows */
function tuckUnder(inner, outer) {
  const o = cv(inner.c.width, inner.c.height), x = ctx2(o), k = inner.c.width / inner.box.w, ob = outer.box, ib = inner.box;
  const ox = (ob.x - ib.x) * k, oy = (ob.y - ib.y) * k, ow = ob.w * k, oh = ob.h * k;
  x.drawImage(outer.c, ox, oy, ow, oh);
  x.fillRect(ox + ow * .3, 0, ow * .4, Math.max(0, oy + oh * .14));        // only its collar, in the middle
  x.fillRect(0, oy + oh, o.width, o.height);
  x.globalCompositeOperation = 'source-in'; x.drawImage(inner.c, 0, 0);
  return o;
}
const ACC_AT = { watch: 'wrist', bracelet: 'wrist', bag: 'hand', belt: 'waist', cap: 'head', sunglasses: 'eyes', scarf: 'neck' };
export function layout(p) {
  const out = {}, put = (k, c, x, y, w, h, extra) => { out[k] = { c, box: { x, y, w, h }, ...extra }; };
  let sleeves = null;
  const topFit = (k, c, tw, y) => {
    const m = measureTop(c);
    let s = tw / m.torsoW, w = c.width * s, h = c.height * s;
    if (h > 330) { s *= 330 / h; w = c.width * s; h = c.height * s; }   // very long pieces: keep them on the figure
    if (w > 296) { s *= 296 / w; w = c.width * s; h = c.height * s; }
    const x = C - w / 2;
    put(k, c, x, y, w, h);
    const f = pts => pts.length > 3 ? { pts: pts.map(q => ({ x: x + q.x * s, y: y + q.y * s, sep: q.sep })), long: pts[pts.length - 1].y > c.height * .55 } : null;
    sleeves = { L: f(m.L), R: f(m.R) };
  };
  if (p.bottom) {
    const c = p.bottom.c, short = p.bottom.sub === 'shorts';
    const len = short ? 186 : 326, s = len / c.height, sx = Math.min(1, (short ? 124 : 112) / (c.width * s));
    put('bottom', c, C - c.width * s * sx / 2, 240, c.width * s * sx, len);
  }
  if (p.shoes) { const c = p.shoes.c, w = 112, h = Math.min(60, c.height * w / c.width); put('shoes', c, C - w / 2, 597 - h, w, h); }
  if (p.top) topFit('top', p.top.c, 124, 92);
  if (p.outer) topFit('outer', p.outer.c, 134, 88.5);
  if (p.top && p.outer) out.top.c = tuckUnder(out.top, out.outer);
  out.cuffs = arms(sleeves);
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
const clampX = (x, side) => C + side * Math.min(72, Math.max(46, side * (x - C)));
/* arms run down the middle of the sleeves; hands come out at the cuffs */
function arms(sl) {
  const lim = 26 * Math.PI / 180;
  const one = side => {
    const q = sl && sl[side < 0 ? 'L' : 'R'];
    let jx = C + side * J.dx, wx, wy;
    const jy = J.y;
    if (q) {
      const sep = q.pts.filter(p => p.sep), pts = sep.length > 4 ? sep : q.pts, use = pts.slice(Math.floor(pts.length * .35));
      let sy = 0, sx = 0, syy = 0, sxy = 0;
      for (const p of use) { sy += p.y; sx += p.x; syy += p.y * p.y; sxy += p.x * p.y; }
      const n = use.length, b = (n * sxy - sx * sy) / Math.max(1e-6, n * syy - sy * sy), a0 = (sx - b * sy) / n, end = pts[pts.length - 1];
      jx = clampX(a0 + b * jy, side);
      if (q.long) { wx = a0 + b * (end.y - 5); wy = end.y - 5; }
      else { const dx = end.x - jx, dy = end.y - jy, l = Math.hypot(dx, dy) || 1; wx = jx + dx / l * ARM; wy = jy + dy / l * ARM; }
    } else { wx = jx + side * 26; wy = jy + ARM; }
    let dx = wx - jx, dy = wy - jy; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    if (Math.abs(Math.atan2(dx, dy)) > lim) { dx = Math.sign(dx) * Math.sin(lim); dy = Math.cos(lim); }
    const len = q && q.long ? clamp(l, ARM - 40, ARM + 10) : ARM;
    return { jx, jy, x: jx + dx * len, y: jy + dy * len, dx, dy, ang: -Math.atan2(dx, dy) };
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
function bodyPath(x) { x.beginPath(); spline(x, HALF.map(([d, y]) => [C + d, y]).concat(HALF.slice().reverse().map(([d, y]) => [C - d, y]))); x.closePath(); }
function headPath(x) { x.beginPath(); spline(x, [[C, 10], [C + 17, 15], [C + 24.5, 36], [C + 21, 60], [C + 12, 74], [C, 79], [C - 12, 74], [C - 21, 60], [C - 24.5, 36], [C - 17, 15]]); x.closePath(); }
function armPath(x, a) {
  const nx = -a.dy, ny = a.dx, P = (t, w) => { const px = a.jx + (a.x - a.jx) * t, py = a.jy + (a.y - a.jy) * t; return [[px + nx * w, py + ny * w], [px - nx * w, py - ny * w]]; };
  const s0 = P(0, 15), s1 = P(.5, 11.5), s2 = P(1, 8.5);
  x.beginPath(); x.moveTo(...s0[0]); x.lineTo(...s1[0]); x.lineTo(...s2[0]); x.lineTo(...s2[1]); x.lineTo(...s1[1]); x.lineTo(...s0[1]); x.closePath();
  x.moveTo(a.jx + 15, a.jy); x.arc(a.jx, a.jy, 15, 0, Math.PI * 2);
  x.save(); x.translate(a.x, a.y); x.rotate(Math.atan2(a.dy, a.dx) - Math.PI / 2);
  x.moveTo(-8.5, -4); x.bezierCurveTo(-11, 10, -12, 24, -10, 36); x.bezierCurveTo(-8.5, 46, -4, 52, 1, 52);
  x.bezierCurveTo(6, 52, 9, 45, 9.5, 36); x.bezierCurveTo(11, 24, 11, 10, 8.5, -4); x.closePath();
  x.restore();
}
/* where a top or trousers cover the body, the body stays inside them (clothes laid a bit crooked would let a hip show at the side) */
function inside(L) {
  const lo = new Float32Array(FIG.H).fill(0), hi = new Float32Array(FIG.H).fill(FIG.W);
  for (const k of ['bottom', 'top', 'outer']) {
    const g = L[k];
    if (!g || (k === 'top' && L.outer)) continue;
    const W = Math.round(g.box.w), H = Math.round(g.box.h), s = cv(W, H); ctx2(s).drawImage(g.c, 0, 0, W, H);
    const a = alphaOf(s), rows = [];
    for (let y = k === 'bottom' ? 0 : Math.round(H * .4); y < H; y++) {
      const r = runsAt(a, W, y); if (!r.length) continue;
      const m = k === 'bottom' ? [r[0][0], r[r.length - 1][1]] : r.find(q => q[0] <= W / 2 && q[1] >= W / 2);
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
function mannequin(cuffs, color, L) {
  const c = cv(FIG.W * PX, FIG.H * PX), x = c.getContext('2d');
  x.scale(PX, PX); x.fillStyle = color;
  x.save();
  if (L) {
    const { lo, hi } = inside(L);
    x.beginPath(); x.moveTo(lo[0], 0);
    for (let y = 0; y < FIG.H; y++) { x.lineTo(lo[y], y); x.lineTo(lo[y], y + 1); }
    for (let y = FIG.H - 1; y >= 0; y--) { x.lineTo(hi[y], y + 1); x.lineTo(hi[y], y); }
    x.closePath(); x.clip();
  }
  bodyPath(x); x.fill();
  x.restore();
  headPath(x); x.fill();
  x.beginPath(); x.moveTo(C - 12, 68); x.lineTo(C + 12, 68); x.lineTo(C + 13.5, 98); x.lineTo(C - 13.5, 98); x.closePath(); x.fill();
  armPath(x, cuffs.L); x.fill(); armPath(x, cuffs.R); x.fill();
  x.strokeStyle = 'rgba(120,105,90,.22)'; x.lineWidth = .7;
  for (const a of [cuffs.L, cuffs.R]) { const nx = -a.dy * 8.6, ny = a.dx * 8.6; x.beginPath(); x.moveTo(a.x + nx, a.y + ny); x.lineTo(a.x - nx, a.y - ny); x.stroke(); }
  return c;
}
/* with no mannequin: the inside of the back of the collar, seen through the neck */
function collarLayer(piece) {
  const { c, box } = piece, d = ctx2(c).getImageData(0, 0, c.width, Math.max(1, Math.round(c.height * .14))).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  n = n || 1; r /= n; g /= n; b /= n;
  const W = 64, H = 40, o = cv(W * PX, H * PX), x = o.getContext('2d');
  x.scale(PX, PX);
  const col = k => `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`, gr = x.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, col(.78)); gr.addColorStop(.35, col(.56)); gr.addColorStop(1, col(.3));
  x.fillStyle = gr; x.beginPath(); x.ellipse(W / 2, H / 2, 22, 14, 0, 0, Math.PI * 2); x.fill();
  return { tex: o, box: { x: C - W / 2, y: box.y - 19, w: W, h: H } };
}
const texAt = (src, box) => { const o = cv(box.w * PX, box.h * PX); ctx2(o).drawImage(src, 0, 0, o.width, o.height); return o; };
/* grown by a hair with the colours carried outward, so an edge never shows a gap when it turns */
function grown(c, r = 1.6 * PX) {
  const o = cv(c.width, c.height), x = o.getContext('2d');
  x.drawImage(c, 0, 0); x.globalCompositeOperation = 'destination-over';
  for (const k of [1, .5]) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.drawImage(c, Math.cos(a) * r * k, Math.sin(a) * r * k); }
  return o;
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
/* the outline seen from behind: holes closed, and for a top or a jacket the opening at the neck (or all the way down) closed too */
function closed(on, w, h, torso) {
  const c = Uint8Array.from(on);
  let neck = null;
  if (torso) {
    let sum = 0, n = 0;
    for (let y = Math.round(h * .3); y < h * .6; y++) for (let x = 0; x < w; x++) if (c[y * w + x]) { sum += x; n++; }
    const cx = Math.round(n ? sum / n : w / 2);
    for (let y = 0, last = 0; y < h; y++) {
      if (c[y * w + cx]) { if (last) break; continue; }
      let a = cx, b = cx;
      while (a >= 0 && !c[y * w + a]) a--;
      while (b < w && !c[y * w + b]) b++;
      if (a < 0 || b >= w || b - a > w * .4 || (last && b - a > last * 1.5 + 4)) { if (last) break; continue; }      // below the hem only the sleeves are left
      for (let x = a + 1; x < b; x++) c[y * w + x] = 1;
      if (y < h * .3) neck = neck ? [Math.min(neck[0], a), Math.max(neck[1], b), y] : [a, b, y];
      last = b - a;
    }
  }
  const out = outside(c, w, h);
  for (let i = 0; i < c.length; i++) if (!out[i]) c[i] = 1;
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
/* the back of a piece when there's no back photo: the same cloth, without the front's buttons, pockets and lines,
   and closed where the front is open (a V-neck, the gap between lapels) */
export function guessBack(tex, torso) {
  const W = tex.width, H = tex.height, k = Math.min(1, 260 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), N = w * h;
  const sm = cv(w, h), sx = ctx2(sm); sx.drawImage(tex, 0, 0, w, h);
  const d = sx.getImageData(0, 0, w, h).data;
  const on = new Uint8Array(N); for (let i = 0; i < N; i++) on[i] = d[i * 4 + 3] > 100 ? 1 : 0;
  const full = closed(on, w, h, torso), { ch, wide } = clothAround(d, w, h);
  const blur = cv(w, h), bx = ctx2(blur), bi = bx.createImageData(w, h), mix = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const src = ch[3][i] > .2 ? ch : wide, a = Math.max(1e-3, src[3][i]);
    const r = src[0][i] / a, g = src[1][i] / a, b = src[2][i] / a;
    bi.data[i * 4] = r; bi.data[i * 4 + 1] = g; bi.data[i * 4 + 2] = b; bi.data[i * 4 + 3] = 255;
    const lum = v => .3 * v[0] + .59 * v[1] + .11 * v[2];
    const diff = Math.abs(lum([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]) - lum([r, g, b])) / 255;
    mix[i] = on[i] ? .72 + .28 * smooth(.03, .12, diff) : 1;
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
  const run = v => {
    const d = new Float32Array(w * h).fill(1e4);
    for (let i = 0; i < d.length; i++) if (on[i] === v) d[i] = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) d[i] = Math.min(d[i], d[i - 1] + 1); if (y) { d[i] = Math.min(d[i], d[i - w] + 1); if (x) d[i] = Math.min(d[i], d[i - w - 1] + 1.41); if (x < w - 1) d[i] = Math.min(d[i], d[i - w + 1] + 1.41); } }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 1); if (y < h - 1) { d[i] = Math.min(d[i], d[i + w] + 1); if (x) d[i] = Math.min(d[i], d[i + w - 1] + 1.41); if (x < w - 1) d[i] = Math.min(d[i], d[i + w + 1] + 1.41); } }
    return d;
  };
  const a = run(1), b = run(0), o = new Float32Array(w * h);
  for (let i = 0; i < o.length; i++) o[i] = Math.max(-lim, Math.min(lim, on[i] ? .5 - b[i] : a[i] - .5));
  return o;
}
/* a real back photo on the front's outline. Laid by hand, the two never have quite the same shape: the back is turned to face the
   same way, bent softly until its outline follows the front's, any gap left is filled with its own cloth, and its light is evened out */
export function fitBack(c, tex, torso) {
  const W = tex.width, H = tex.height;
  const flat = cv(W, H), fx = ctx2(flat);
  fx.translate(W, 0); fx.scale(-1, 1); fx.imageSmoothingQuality = 'high'; fx.drawImage(c, 0, 0, W, H); fx.setTransform(1, 0, 0, 1, 0, 0);
  const small = (src, m) => { const k = Math.min(1, m / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), s = cv(w, h), x = ctx2(s); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); return { w, h, d: x.getImageData(0, 0, w, h).data }; };
  const mask = d => { const on = new Uint8Array(d.length / 4); for (let i = 0; i < on.length; i++) on[i] = d[i * 4 + 3] > 127 ? 1 : 0; return on; };
  // 1. bend: on a small grid, push the back's outline towards the front's, keeping the push smooth
  const P = 5, a = small(tex, 104), b = small(flat, 104), w = a.w + 2 * P, h = a.h + 2 * P, N = w * h;
  const pad = (on, gw, gh) => { const o = new Uint8Array(N); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) o[(y + P) * w + x + P] = on[y * gw + x]; return o; };
  const shut = closed(mask(a.d), a.w, a.h, torso), free = shut.neck;
  const F = distances(pad(shut, a.w, a.h), w, h, 16), B = distances(pad(mask(b.d), b.w, b.h), w, h, 16);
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
  const gain = mf.map((v, c) => apart < 62 ? Math.max(.8, Math.min(1.25, (v + 6) / (mb[c] + 6))) : 1);
  const up = cv(W, H), px = ctx2(up); px.imageSmoothingQuality = 'high'; px.drawImage(fill, 0, 0, W, H);
  const U = px.getImageData(0, 0, W, H).data, T = ctx2(tex).getImageData(0, 0, W, H).data;
  const nk = full.neck ? [full.neck[0] * W / s.w - 2, full.neck[1] * W / s.w + 2, full.neck[2] * H / s.h + 4] : null;
  for (let i = 0; i < O.length; i += 4) {
    const own = O[i + 3], t = Math.max(0, Math.min(1, (own - 90) / 150)), X = (i >> 2) % W, Y = (i >> 2) / W | 0;
    for (let c = 0; c < 3; c++) O[i + c] = (O[i + c] * t + U[i + c] * (1 - t)) * gain[c];
    O[i + 3] = Math.max(T[i + 3], U[i + 3] > 200 ? 255 : 0, nk && Y < nk[2] && X > nk[0] && X < nk[1] ? own : 0);
  }
  ox.putImageData(im, 0, 0);
  return out;
}

/* ======================= a look → layers → meshes ======================= */
async function pictureOf(src, cut) {
  const im = await loadImage(src);
  const c = cv(im.naturalWidth || im.width, im.naturalHeight || im.height); c.getContext('2d').drawImage(im, 0, 0);
  const k = Math.min(1, 900 / Math.max(c.width, c.height)), s = k < 1 ? (() => { const o = cv(c.width * k, c.height * k); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o; })() : c;
  if (cut) return { c: trimmed(s), flat: false };
  const r = autoCutout(s);
  if (r.ok) return { c: trimmed(r.canvas), flat: false };
  // no clean cut-out: show the photo as a soft card
  const o = cv(s.width, s.height), x = o.getContext('2d'), rr = Math.min(s.width, s.height) * .12;
  x.beginPath(); x.roundRect ? x.roundRect(0, 0, s.width, s.height, rr) : x.rect(0, 0, s.width, s.height); x.clip(); x.drawImage(s, 0, 0);
  return { c: o, flat: true };
}
/* pieces: { top, outer, bottom, shoes, acc } of { src, cut, sub, back, backCut } */
export async function buildScene(pieces, o = {}) {
  const mode = o.body === false ? 'ghost' : 'mannequin', P = {}, info = { guessed: [], flat: [], flatBack: [] };
  await Promise.all(Object.entries(pieces).filter(([, v]) => v && v.src).map(async ([k, v]) => {
    const pic = await pictureOf(v.src, v.cut);
    P[k] = { c: pic.c, sub: v.sub, name: v.name, backSrc: v.back, backCut: v.backCut };
    if (pic.flat) info.flat.push(v.name);
  }));
  if (mode === 'ghost' && P.acc && ['head', 'eyes'].includes(ACC_AT[P.acc.sub])) delete P.acc;
  const L = layout(P), layers = [];
  if (mode === 'mannequin') layers.push({ tex: mannequin(L.cuffs, o.skin || '#ECE7DF', L), box: { x: 0, y: 0, w: FIG.W, h: FIG.H }, kind: 'skin', key: 'body', gloss: .06, order: 0 });
  if (mode === 'ghost' && (L.top || L.outer)) layers.push({ ...collarLayer(L.top || L.outer), kind: 'cloth', order: .5, key: 'inside' });
  const ord = { acc: L.acc && ['hand', 'neck'].includes(L.acc.at) ? 5 : 1, shoes: 1, bottom: 2, top: 3, outer: 4 };
  for (const k of ['acc', 'shoes', 'bottom', 'top', 'outer']) {
    if (!L[k]) continue;
    const tex = texAt(L[k].c, L[k].box), p = P[k], torso = k === 'top' || k === 'outer';
    let back = null;
    if (p && p.backSrc) {
      try {
        const b = await pictureOf(p.backSrc, p.backCut), r = (b.c.width / b.c.height) / (P[k].c.width / P[k].c.height), odd = Math.max(r, 1 / r);
        if (b.flat) info.flatBack.push(p.name);                       // no clean outline: its background would show
        else if (odd < (k === 'shoes' ? 1.35 : 1.7)) back = fitBack(b.c, tex, torso);
      } catch (e) { back = null; }
    }
    if (!back) { back = guessBack(tex, torso); if (k !== 'acc' && !info.flatBack.includes(p.name)) info.guessed.push(p.name); }
    layers.push({ tex, back, box: L[k].box, kind: 'cloth', key: k, order: ord[k], gloss: k === 'shoes' ? .05 : 0 });
  }
  const ready = layers.map(l => ({ ...l, shape: l.tex, tex: grown(l.tex), back: l.back ? grown(l.back) : null }));
  return { meshes: buildMeshes(ready), info, layout: L };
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
