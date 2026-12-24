# every test photo through the old and the new background remover: where do they differ, and does it look right
import sys, io, glob, os, base64, threading, http.server, functools, json
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageDraw
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8799), functools.partial(Q, directory='/home/claude')); threading.Thread(target=srv.serve_forever, daemon=True).start()
fs = sorted(glob.glob('/home/claude/pairtest/p/*.jpg')) + sorted(glob.glob('/home/claude/pairtest/s/*.jpg'))
if len(sys.argv) > 1: fs = [f for f in fs if any(a in f for a in sys.argv[1:])]
JS = """async f => { const c = N.toCanvas(await N.loadImage(f), 1800), t0 = performance.now(), a = O.autoCutout(c), t1 = performance.now(), b = N.autoCutout(c), t2 = performance.now();
 const A = a.canvas, B = b.canvas; if (A.width !== B.width || A.height !== B.height) return { size: [A.width, A.height, B.width, B.height], b: B.toDataURL(), a: A.toDataURL(), torn: b.torn, n: -1, ms: [t1 - t0, t2 - t1] };
 const x = A.getContext('2d').getImageData(0, 0, A.width, A.height).data, y = B.getContext('2d').getImageData(0, 0, A.width, A.height).data; let n = 0; for (let i = 3; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) > 60) n++;
 return { torn: b.torn, n, share: n / (A.width * A.height), a: n > 30 || f.includes('zz-') ? A.toDataURL() : '', b: n > 30 || f.includes('zz-') ? B.toDataURL() : '', ms: [t1 - t0, t2 - t1] }; }"""
out = []; ALL = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = br.new_page(); pg.goto('http://127.0.0.1:8799/bench.html'); pg.on('pageerror', lambda e: print('ERR', e))
    pg.evaluate("async () => { window.O = await import('/backup/app-1.0.12/js/images.js'); window.N = await import('/kashkha-app/app/js/images.js'); }")
    T = [0, 0]
    for f in fs:
        r = pg.evaluate(JS, f.replace('/home/claude', '')); T[0] += r['ms'][0]; T[1] += r['ms'][1]
        ALL.append((os.path.basename(f)[:-4], r))
        if r['n'] > 30 or r['n'] < 0 or 'zz-' in f: out.append((r['n'], os.path.basename(f)[:-4], r))
    print(len(fs), 'photos; ms old/new', round(T[0] / len(fs)), round(T[1] / len(fs))); br.close()
srv.shutdown()
print('TORN', sorted([(round(r.get('torn') or 0, 1), n) for n, r in ALL], reverse=True)[:22]); out.sort(key=lambda q: -q[0]); print([(n, f) for n, f, _ in out])
im = lambda u: Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGBA')
cols = 12; S = Image.new('RGB', (cols * 205, ((len(out) + cols // 2 - 1) // (cols // 2)) * 330), (120, 20, 110)); d = ImageDraw.Draw(S)
for i, (n, f, r) in enumerate(out):
    for j, u in enumerate((r['a'], r['b'])):
        t = im(u); t.thumbnail((200, 300)); S.paste(t, (((i % (cols // 2)) * 2 + j) * 205, (i // (cols // 2)) * 330 + 20), t)
    d.text(((i % (cols // 2)) * 410 + 4, (i // (cols // 2)) * 330 + 4), f, fill='white')
S.save('/tmp/film/gaps.png'); print(S.size)
