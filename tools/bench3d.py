# quick bench for the 3D model: outfits x angles on one sheet, straight from the test photos
import sys, os, threading, http.server, functools, base64, json, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw
import io
P = '/pairtest/p/'; SM = '/kashkha-app/app/assets/samples/'
def g(name, bg='sheet', sub=None, back=True): return dict(src=f'{P}{name}-{bg}-front.jpg', back=f'{P}{name}-{bg}-back.jpg' if back else None, sub=sub or name.split('-')[0], name=name)
SH = dict(src=SM + 'sneakers-white.webp', cut=True, sub='sneakers', name='sneakers')
if not os.path.exists('/home/claude' + SH['src']): SH = None
def sm(n, sub): return dict(src=SM + n + '.webp', cut=True, sub=sub, name=n)
def sh(n, sub): return dict(src=f'/pairtest/z/{n}.jpg', sub=sub, name=n)
def wear(n, sub, b='shorts-black'): return dict(top=g('tee-white', 'wood'), bottom=g(b), shoes=sh(n, sub))
OUTFITS = {
  'k-topup': wear('sh-top-up', 'sneakers'), 'k-topdown': wear('sh-top-down', 'sneakers'), 'k-one': wear('sh-one-top', 'sneakers'), 'k-high': wear('sh-hightop', 'sneakers'), 'k-left': wear('sh-hightop-left', 'sneakers'), 'k-boot': wear('sh-boot', 'boots'), 'k-slide': wear('sh-slide', 'slides'),
  'j-topup': wear('sh-top-up', 'sneakers', 'jeans-light'), 'j-topdown': wear('sh-top-down', 'sneakers', 'jeans-light'), 'j-one': wear('sh-one-top', 'sneakers', 'jeans-light'), 'j-high': wear('sh-hightop', 'sneakers', 'jeans-light'), 'j-boot': wear('sh-boot', 'boots', 'jeans-light'), 'j-slide': wear('sh-slide', 'slides', 'jeans-light'),
  'tee': dict(top=g('tee-navy-backprint'), bottom=g('chinos-beige', 'wood'), shoes=SH),
  'polo': dict(top=g('polo-navy'), bottom=g('jeans-light'), shoes=SH),
  'jacket': dict(outer=g('jacket-denim'), top=g('tee-white', 'wood'), bottom=g('trousers-charcoal'), shoes=SH),
  'shirt': dict(top=g('shirt-lightblue'), bottom=g('chinos-beige'), shoes=SH),
  'knit': dict(top=g('knit-rust'), bottom=g('jeans-dark'), shoes=SH),
  'blazer': dict(outer=g('blazer-navy'), top=g('tee-grey'), bottom=g('jeans-dark', 'wood'), shoes=SH),
  'shorts': dict(top=g('tee-sage-print'), bottom=g('shorts-black'), shoes=SH),
  'overshirt': dict(outer=g('overshirt-olive'), top=g('tee-black'), bottom=g('chinos-beige'), shoes=SH),
  'noback': dict(top=g('shirt-pink', back=False), bottom=g('jeans-light', back=False), shoes=SH),
  's1': dict(top=sm('polo-navy', 'polo'), bottom=sm('chinos-beige', 'chinos'), shoes=sm('sneakers-white', 'sneakers'), acc=sm('watch-brown', 'watch')),
  's2': dict(outer=sm('blazer-navy', 'blazer'), top=sm('shirt-white', 'shirt'), bottom=sm('trousers-charcoal', 'trousers'), shoes=sm('shoes-black', 'shoes'), acc=sm('watch-brown', 'watch')),
  's3': dict(outer=sm('jacket-denim', 'jacket'), top=sm('tee-white', 'tee'), bottom=sm('jeans-dark', 'jeans'), shoes=sm('loafers-brown', 'loafers')),
  's4': dict(top=sm('knit-cream', 'knit'), bottom=sm('jeans-dark', 'jeans'), shoes=sm('sneakers-white', 'sneakers')),
  's5': dict(outer=sm('overshirt-olive', 'overshirt'), top=sm('tee-black', 'tee'), bottom=sm('shorts-black', 'shorts'), shoes=sm('sneakers-white', 'sneakers')),
  's6': dict(top=sm('shirt-lightblue', 'shirt'), bottom=sm('chinos-beige', 'chinos'), shoes=sm('loafers-brown', 'loafers')),
  'demo': dict(top=dict(src='/pairtest/s/demo-tee-front.jpg', back='/pairtest/s/demo-tee-back.jpg', sub='tee', name='demo-tee'), bottom=dict(src='/pairtest/s/demo-trousers-front.jpg', back='/pairtest/s/demo-trousers-back.jpg', sub='trousers', name='demo-trousers'), shoes=SH),
  'demo3': dict(top=dict(src='/pairtest/s/demo-tee-front.jpg', back='/pairtest/s/demo-tee-back.jpg', sub='tee', name='demo-tee'), bottom=dict(src='/pairtest/s/demo-trousers-front.jpg', back='/pairtest/s/demo-trousers-back.jpg', sub='trousers', name='demo-trousers'), shoes=dict(src='/pairtest/s/demo-shoe-front.jpg', sub='sneakers', name='demo-shoe')),
  'demo4': dict(top=g('tee-white', 'wood'), bottom=g('shorts-black'), shoes=dict(src='/pairtest/s/demo-shoe-front.jpg', sub='sneakers', name='demo-shoe')),
  'stripes': dict(top=g('zz-breton', back=False), bottom=g('shorts-black'), shoes=SH), 'vshirt': dict(top=g('zz-vshirt', 'carpet', back=False), bottom=g('trousers-charcoal'), shoes=SH),
  'tank': dict(top=dict(src='/pairtest/z/zy-tank.jpg', sub='tee', name='tank'), bottom=g('jeans-dark', 'wood'), shoes=SH),
  'hoodie': dict(top=dict(src='/pairtest/z/zy-hoodie.jpg', sub='hoodie', name='hoodie'), bottom=g('jeans-dark', 'wood'), shoes=SH),
  'coat': dict(outer=dict(src='/pairtest/z/zy-coat.jpg', sub='coat', name='coat'), top=g('shirt-white', 'blanket'), bottom=g('jeans-dark', 'wood'), shoes=SH),
  'folded': dict(top=dict(src='/pairtest/z/zy-folded.jpg', sub='tee', name='folded'), bottom=g('jeans-dark', 'wood'), shoes=SH),
  'down': dict(top=dict(src='/pairtest/z/zy-down.jpg', sub='shirt', name='down'), bottom=g('jeans-dark', 'wood'), shoes=SH),
  'half': dict(top=dict(src='/pairtest/z/zy-half.jpg', sub='tee', name='half'), bottom=g('jeans-dark', 'wood'), shoes=SH),
  'topless': dict(bottom=g('jeans-light'), shoes=SH),
}
names = [a for a in sys.argv[1:] if a in OUTFITS] or [k for k in OUTFITS if k[1] != '-']
ang = [int(a[1:]) for a in sys.argv[1:] if a.startswith('@')] or [0, 40, 90, 180, 220]
body = '-ghost' not in sys.argv; dark = '-light' not in sys.argv
size = next((int(a[2:]) for a in sys.argv[1:] if a.startswith('-h')), 620); out = next((a[2:] for a in sys.argv[1:] if a.startswith('-o')), '/tmp/film/bench.png')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8799), functools.partial(Q, directory='/home/claude')); threading.Thread(target=srv.serve_forever, daemon=True).start()
W = int(size * .74)
open('/home/claude/bench.html', 'w').write(f'<!doctype html><body style="margin:0;background:{"#101013" if dark else "#EDEBF4"}"><canvas id=c style="width:{W}px;height:{size}px;display:block"></canvas>')
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = br.new_context(viewport={'width': W, 'height': size}, device_scale_factor=2).new_page()
    pg.on('console', lambda m: m.type in ('error', 'warning') and 'favicon' not in m.text and '404' not in m.text and 'GPU stall' not in m.text and print('  console:', m.text[:300])); pg.on('pageerror', lambda e: print('  ERR', str(e)[:500]))
    pg.goto('http://127.0.0.1:8799/bench.html')
    pg.evaluate("async () => { window.t3 = await import('/kashkha-app/app/js/tryon3d.js'); window.T = t3.makeTurn(document.getElementById('c'), { cy: 0 }); }")
    rows = []
    for n in names:
        o = {k: v for k, v in OUTFITS[n].items() if v}
        r = pg.evaluate("async ([o, body]) => { const t = performance.now(), s = await t3.buildScene(o, { body }); T.setScene(s.meshes); const L = s.layout; return { ms: Math.round(performance.now() - t), info: Object.values(s.info).flat().length, box: ['top', 'outer'].filter(k => L[k]).map(k => [L[k].box.x, L[k].box.y, L[k].box.w, L[k].box.h].map(Math.round)), sl: L.sleeves && ['L', 'R'].map(k => L.sleeves[k] && { x: Math.round(L.sleeves[k].x), y: Math.round(L.sleeves[k].y), ang: +(L.sleeves[k].ang * 57.3).toFixed(1), len: Math.round(L.sleeves[k].len), cap: L.sleeves[k].cap && [L.sleeves[k].cap.x, L.sleeves[k].cap.y, L.sleeves[k].cap.r].map(Math.round), E: L.sleeves[k].E && [L.sleeves[k].E.x, L.sleeves[k].E.y].map(Math.round), long: L.sleeves[k].long }) }; }", [o, body])
        print(n, json.dumps(r))
        if '-dump' in sys.argv:  # DUMP the pictures that are wrapped round the shape
            for i, d in enumerate(pg.evaluate("async ([o, body]) => { const s = await t3.buildScene(o, { body }); return s.meshes.flatMap(m => [m.tex, m.back].filter(Boolean).map((c, j) => [m.key + (j ? '-back' : '-front'), c.toDataURL()])); }", [o, body])): open(f'/tmp/film/tex-{n}-{d[0]}.png', 'wb').write(base64.b64decode(d[1].split(',')[1]))
        row = []
        for a in ang:
            pg.evaluate("a => T.draw(a, 0)", a); row.append(Image.open(io.BytesIO(pg.locator('#c').screenshot())).convert('RGB'))
        rows.append(row)
    br.close()
srv.shutdown()
w, h = rows[0][0].size; per = max(1, min(len(rows), 2 if len(ang) > 4 else 3)); k = 1
cols = len(ang) * per; R = (len(rows) + per - 1) // per; tw = min(w, 2500 // cols); th = int(h * tw / w)
S = Image.new('RGB', (tw * cols, th * R), 'white')
for i, row in enumerate(rows):
    for j, im in enumerate(row): S.paste(im.resize((tw, th), Image.LANCZOS), ((i % per) * len(ang) * tw + j * tw, (i // per) * th))
S.save(out); print(S.size)
