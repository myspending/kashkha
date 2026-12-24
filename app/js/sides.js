/* Kashkha · front and back: which photos show the same piece, and turning a back photo the same way up as its front.
 * All on the phone. With an AI connected, the AI confirms each pair and says which side is the front (ai.js, tagPair). */
import { canvasOf, fit, toBlob, hasAlpha, trimAlpha, cropBox, autoCutout, quarter, lab, kmeans } from './images.js';

const ctx = c => c.getContext('2d', { willReadFrequently: true });
const G = 40;                                   // a piece's outline, squeezed into a 40 × 40 grid

/* a photo in short: the outline of the piece, its proportions and its main colours */
export function describe(c) {
  const s = fit(c, 420);
  let cut = null;
  if (hasAlpha(s)) cut = trimAlpha(s, 0);
  else { const r = autoCutout(s); if (r.ok) cut = trimAlpha(r.canvas, 0); }
  let mask = null;
  if (cut) {
    const m = canvasOf(G, G), x = ctx(m);
    x.imageSmoothingQuality = 'high'; x.drawImage(cut, 0, 0, G, G);
    const d = x.getImageData(0, 0, G, G).data;
    mask = new Uint8Array(G * G);
    for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  }
  // no clean cut-out: the middle of the photo is the piece
  const N = 56, k = canvasOf(N, N), x = ctx(k), src = cut || s;
  if (cut) x.drawImage(src, 0, 0, N, N);
  else x.drawImage(src, src.width * .24, src.height * .2, src.width * .52, src.height * .6, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data, pts = [];
  for (let i = 0; i < N * N; i++) if (d[i * 4 + 3] > 215) pts.push(lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]));
  const cols = kmeans(pts, 3).filter(q => q.n).map(q => ({ c: q.c, w: q.n / Math.max(1, pts.length) }));
  return { mask, ratio: src.width / src.height, cols };
}

/* the same outline? the back is the front seen in a mirror; q = quarter turns of b, clockwise */
function outline(a, b, q) {
  let same = 0, mirrored = 0, na = 0, nb = 0;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const A = a.mask[y * G + x], at = u => q === 0 ? y * G + u : q === 1 ? (G - 1 - u) * G + y : q === 2 ? (G - 1 - y) * G + (G - 1 - u) : u * G + (G - 1 - y);
    const B = b.mask[at(x)], M = b.mask[at(G - 1 - x)];
    na += A; nb += B; same += A & B; mirrored += A & M;
  }
  const best = Math.max(same, mirrored), iou = best / Math.max(1, na + nb - best);
  const r = a.ratio / (q % 2 ? 1 / b.ratio : b.ratio);
  return iou * Math.sqrt(Math.min(r, 1 / r));
}
const far = (p, q) => Math.hypot((p[0] - q[0]) * .6, p[1] - q[1], p[2] - q[2]);      // light changes more than colour between two photos
const oneWay = (a, b) => a.cols.length && b.cols.length ? a.cols.reduce((s, c) => s + c.w * Math.min(...b.cols.map(d => far(c.c, d.c))), 0) : 99;
export function alike(a, b) {
  const ab = oneWay(a, b), ba = oneWay(b, a);
  return { col: Math.min(ab, ba), colMax: Math.max(ab, ba), shape: a.mask && b.mask ? Math.max(outline(a, b, 0), outline(a, b, 2)) : null };
}

/* photos → [{ i, j, sure }] in the order you picked them; j is the other side of the same piece, or null.
 * With an AI to confirm (ai = true) a likely pair is enough; without one, only photos next to each other that match well. */
export function pairUp(ds, ai) {
  const cand = [];
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) {
    const m = alike(ds[i], ds[j]), near = j - i === 1;
    const sure = near && m.shape !== null && m.shape > .78 && m.colMax < 9;
    const maybe = m.col < 15 && (m.shape === null || m.shape > .5);
    if (sure || (ai && maybe)) cand.push({ i, j, sure, s: (1 - m.col / 20) * .35 + (m.shape === null ? .5 : m.shape) * .55 + (near ? .1 : 0) });
  }
  cand.sort((a, b) => b.s - a.s);
  const mate = new Map();
  for (const c of cand) if (!mate.has(c.i) && !mate.has(c.j)) { mate.set(c.i, c); mate.set(c.j, null); }
  const out = [];
  for (let i = 0; i < ds.length; i++) {
    const c = mate.get(i);
    if (c) out.push({ i, j: c.j, sure: c.sure });
    else if (c === undefined) out.push({ i, j: null, sure: false });
  }
  return out;
}

/* how far to turn the back (0–3 quarter turns) so it's the same way up as the front */
export function turnsToMatch(front, back) {
  if (!front.mask || !back.mask) return 0;
  const v = [0, 1, 2, 3].map(q => outline(front, back, q));
  let best = 0;
  for (let q = 1; q < 4; q++) if (v[q] > v[best]) best = q;
  return best && v[best] > .72 && v[best] > v[0] + .1 ? best : 0;
}

/* ---------- one side of a piece: { canvas, photo, cut, canCut } ---------- */
const isBox = b => Array.isArray(b) && b.length === 4;
export function makeSide(c, box, pad = .06, small = false) {
  if (hasAlpha(c)) return { canvas: trimAlpha(isBox(box) ? cropBox(c, box, pad) : c), photo: null, cut: true, canCut: false };
  const crop = isBox(box) ? cropBox(c, box, pad) : c, r = autoCutout(crop, { small });
  // no bigger than what's saved: a dozen pieces with both sides must fit in an iPhone's picture memory
  return { canvas: fit(r.ok ? r.canvas : crop, 1000), photo: fit(crop, 1100), cut: r.ok, canCut: r.ok };
}
/* the back, cut out and the same way up as the front. box: where the AI saw it; like: where the front was in its photo */
export function makeBack(c, front, box, like, small) {
  let d = makeSide(c, box, undefined, small);
  if (!d.cut && isBox(box)) { const f = makeSide(c, null, undefined, small); if (f.cut) d = f; }
  if (!d.cut && isBox(like)) { const f = makeSide(c, [like[0], 1000 - like[3], like[2], 1000 - like[1]], .14, small); if (f.cut) d = f; }
  if (front && front.cut && d.cut) {
    const q = turnsToMatch(describe(front.canvas), describe(d.canvas));
    if (q) { d.canvas = quarter(d.canvas, q); if (d.photo) d.photo = quarter(d.photo, q); }
  }
  return d;
}
/* a side as a file to keep: see-through PNG for a cut-out, JPEG for a plain photo */
export const sideBlob = (d, max) => toBlob(fit(d.cut ? d.canvas : (d.photo || d.canvas), max), d.cut ? 'image/png' : 'image/jpeg', .88);
