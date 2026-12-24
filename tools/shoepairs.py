# pairs from the side, made from single shoes with random offsets, light, blur and noise: does the near shoe come out clean? And single shoes must stay whole
import sys, threading, http.server, functools, io, base64, json
from playwright.sync_api import sync_playwright
from PIL import Image
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8799), functools.partial(Q, directory='/home/claude')); threading.Thread(target=srv.serve_forever, daemon=True).start()
S = '/kashkha-app/app/assets/samples/'; G = '/pairtest/g/'
fs = [S + n + '.webp' for n in ('sneakers-white', 'shoes-black', 'loafers-brown')] + [G + n + '.png' for n in ('sh-hightop', 'sh-hightop-left', 'sh-boot', 'sh-slide')]
LIM = float(sys.argv[1]) if len(sys.argv) > 1 else .9
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-background-networking']); pg = br.new_page(); pg.on('pageerror', lambda e: print('ERR', e)); pg.goto('http://127.0.0.1:8799/bench.html')
    open('/home/claude/kashkha-app/app/js/_dbg.js', 'w').write(open('/home/claude/kashkha-app/app/js/shoes3d.js').read() + '\nexport { nearShoe, twoShoes, above };')
    pg.evaluate("async () => { window.T3 = await import('/kashkha-app/app/js/tryon3d.js'); window.D = await import('/kashkha-app/app/js/_dbg.js'); window.N = await import('/kashkha-app/app/js/images.js'); }")
    out = pg.evaluate("""async ([fs, LIM]) => { const res = [], bad = []; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, U = (a, b) => a + (b - a) * rnd();
      const noise = (c, s) => { const x = T3.ctx2(c), im = x.getImageData(0, 0, c.width, c.height), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const e = (rnd() + rnd() + rnd() - 1.5) * s; d[i] += e; d[i + 1] += e; d[i + 2] += e; } x.putImageData(im, 0, 0); return c; };
      for (const f of fs) { const im = await N.loadImage(f); let one = T3.trimmed(N.toCanvas(im, 700)); if (/webp/.test(f)) one = D.nearShoe(one); one = T3.sized(one, 420, 420 * one.height / one.width); const w = one.width, h = one.height, name = f.split('/').pop().replace(/\\..*/, '');
        for (let n = 0; n < 40; n++) {
          const W = 900, H = 900, c = T3.cv(W, H), x = T3.ctx2(c), Xn = 240, Y = 800 - h, dx = U(-.35, .35) * (n % 3 ? 1 : .2), dy = U(.08, .38), z = U(.84, 1), hk = U(.95, 1.06), fw = w * z, fh = h * z * hk, fx = Xn + (w - fw) / 2 + dx * w, fy = 800 - dy * w - fh, solo = n < 7;
          if (!solo) { x.filter = `brightness(${U(.7, 1.05)}) blur(${U(0, 1.5)}px)`; x.drawImage(one, fx, fy, fw, fh); x.filter = 'none'; } x.save(); if (solo) { x.translate(450, 500); x.rotate(U(-.05, .05)); x.translate(-450, -500); } x.drawImage(one, Xn, Y); x.restore(); noise(c, U(6, 26));
          const t = T3.trimmed(c), t0 = performance.now(), nn = D.nearShoe(t), ms = performance.now() - t0; let best = 0;
          if (solo) best = (nn.width * nn.height) / (t.width * t.height);
          else { const a = T3.alphaOf(one), b = T3.alphaOf(nn), nw = nn.width, nh = nn.height; let sum = 0; for (const v of a) sum += v; for (let sx = -40; sx <= 40; sx += 2) for (let sy = -6; sy <= 6; sy += 2) { let both = 0, nb = 0; for (let y = 0; y < nh; y += 3) for (let q = 0; q < nw; q += 3) if (b[y * nw + q]) { nb++; const X1 = q + sx, Y1 = h - nh + y + sy; if (X1 >= 0 && X1 < w && Y1 >= 0 && Y1 < h && a[Y1 * w + X1]) both++; } best = Math.max(best, both * 9 / (sum + nb * 9 - both * 9)); } }
          const o = D.twoShoes(t); res.push({ name, solo, dx, dy, z, iou: best, ms, sure: o && o.sure, miss: o && o.miss, part: o && o.part, fx: o && o.dx, fy: o && o.dy, fz: o && o.z, wk: w / t.width }); if (best < LIM && bad.length < 49) bad.push([c.toDataURL(), nn.toDataURL()]);
        } }
      return { res, bad }; }""", [fs, LIM])
    br.close()
srv.shutdown(); import os; os.remove('/home/claude/kashkha-app/app/js/_dbg.js')
R = out['res']
for name in dict.fromkeys(r['name'] for r in R):
    v = [r for r in R if r['name'] == name]; one = [r for r in v if r['solo']]; two = [r for r in v if not r['solo']]; q = sorted(r['iou'] for r in two)
    print(f"{name:16} one shoe kept whole {sum(r['iou'] > .99 for r in one)}/{len(one)} (sure up to {max(r['sure'] for r in one):.2f}) | pairs {len(two)}: worst {q[0]:.2f}  10% {q[len(q) // 10]:.2f}  middle {q[len(q) // 2]:.2f}  below .9: {sum(x < .9 for x in q)}  not split: {sum(r['iou'] > .99 and 0 for r in two)} | {sum(r['ms'] for r in v) / len(v):.0f} ms")
json.dump(R, open('/tmp/pairs2.json', 'w'))
if out['bad']:
    n = len(out['bad']); S = Image.new('RGB', (7 * 300, ((n + 6) // 7) * 200), (120, 20, 110))
    for i, (a, b) in enumerate(out['bad']):
        for j, u in enumerate((a, b)):
            q = Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGBA'); q = q.crop(q.getbbox()); q.thumbnail((145, 195)); S.paste(q, ((i % 7) * 300 + j * 150, (i // 7) * 200), q)
    S.save('/tmp/vid/pairs.png')
