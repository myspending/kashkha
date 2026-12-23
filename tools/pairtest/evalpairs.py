import sys, os, json, base64, glob, re, time
sys.path.insert(0, '/home/claude/kashkha-app/tools')
from harness import *
srv = start()
JS = """async (list) => {
  const im = await import('./js/images.js'), sd = await import('./js/sides.js');
  const out = [], ds = []; let t = 0;
  for (const [name, b64] of list) {
    const c = im.toCanvas(await im.loadImage('data:image/jpeg;base64,' + b64), 1800);
    const t0 = performance.now(); const d = sd.describe(c); t += performance.now() - t0; ds.push(d);
    out.push({ name, cut: !!d.mask, ratio: +d.ratio.toFixed(2) });
  }
  const pairs = [];
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) { const m = sd.alike(ds[i], ds[j]); pairs.push([i, j, +m.col.toFixed(1), +m.colMax.toFixed(1), m.shape === null ? null : +m.shape.toFixed(3)]); }
  return { out, pairs, ms: t / list.length };
}"""
fs = sorted(glob.glob('p/*.jpg'))
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(500)
    r = page.evaluate(JS, [[os.path.basename(f)[:-4], base64.b64encode(open(f, 'rb').read()).decode()] for f in fs])
    br.close()
srv.shutdown()
json.dump(r, open('/tmp/pairs.json', 'w'))
n = [o['name'] for o in r['out']]
print('ms per photo', round(r['ms']), ' clean cut-outs:', sum(o['cut'] for o in r['out']), 'of', len(n))
print('no cut-out:', [o['name'] for o in r['out'] if not o['cut']])
key = lambda s: s.rsplit('-', 1)[0]                    # piece + background
true = [q for q in r['pairs'] if key(n[q[0]]) == key(n[q[1]])]
print('\nreal pairs:'); [print(f'  {key(n[q[0]]):32s} col {q[2]:5} max {q[3]:5} shape {q[4]}') for q in true]
bg = lambda s: s.rsplit('-', 2)[1]
false = [q for q in r['pairs'] if key(n[q[0]]) != key(n[q[1]]) and n[q[0]].rsplit('-', 2)[0] != n[q[1]].rsplit('-', 2)[0] and bg(n[q[0]]) == bg(n[q[1]])]
sure = [q for q in false if q[4] is not None and q[4] > .78 and q[3] < 9]
print('\nreal pairs that pass "sure":', sum(1 for q in true if q[4] is not None and q[4] > .78 and q[3] < 9), 'of', len(true))
print('real pairs that pass "maybe":', sum(1 for q in true if q[2] < 15 and (q[4] is None or q[4] > .5)), 'of', len(true))
print('different pieces that pass "sure" if side by side:', len(sure), 'of', len(false)); [print('  ', n[q[0]], '|', n[q[1]], q[2:]) for q in sure[:20]]
