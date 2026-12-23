import sys, os, json, base64, glob, random
sys.path.insert(0, '/home/claude/kashkha-app/tools')
from harness import *
srv = start()
JS = """async ({ list, sets }) => {
  const im = await import('./js/images.js'), sd = await import('./js/sides.js');
  const D = {};
  for (const [name, b64] of list) D[name] = sd.describe(im.toCanvas(await im.loadImage('data:image/jpeg;base64,' + b64), 1800));
  return sets.map(s => [sd.pairUp(s.map(n => D[n]), true), sd.pairUp(s.map(n => D[n]), false)]);
}"""
fs = sorted(glob.glob('p/*.jpg')); names = [os.path.basename(f)[:-4] for f in fs]
key = lambda s: s.rsplit('-', 1)[0]
rnd = random.Random(5); sets, kinds = [], []
for bg in ('sheet', 'wood', 'carpet'):
    ks = sorted({key(n) for n in names if n.rsplit('-', 2)[1] == bg})
    for _ in range(40):
        pick = rnd.sample(ks, min(6, len(ks)))
        a = [f'{k}-{s}' for k in pick for s in ('front', 'back')]
        sets.append(a); kinds.append('in order'); b = a[:]; rnd.shuffle(b); sets.append(b); kinds.append('shuffled')
        c = []                                                 # some pieces have a front only
        for i, k in enumerate(pick): c += [f'{k}-front'] + ([f'{k}-back'] if i % 2 else [])
        sets.append(c); kinds.append('some fronts only')
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(500)
    r = page.evaluate(JS, {'list': [[n, base64.b64encode(open(f, 'rb').read()).decode()] for n, f in zip(names, fs)], 'sets': sets})
    br.close()
srv.shutdown()
for w, label in ((0, 'with AI (candidates)'), (1, 'without AI (sure only)')):
    for k in ('in order', 'shuffled', 'some fronts only'):
        good = bad = real = 0
        for s, kind, res in zip(sets, kinds, r):
            if kind != k: continue
            real += len(s) - len({key(n) for n in s})
            for u in res[w]:
                if u['j'] is None: continue
                if key(s[u['i']]) == key(s[u['j']]): good += 1
                else: bad += 1
        print(f'{label:24s} {k:18s} found {good}/{real} real pairs, wrong {bad}')
