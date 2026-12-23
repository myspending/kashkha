"""Cut-outs on black, enlarged, to look at their edges."""
import sys, base64, io
sys.path.insert(0, '/home/claude/kashkha-app/tools')
from harness import *
from PIL import Image
srv = start(); out = sys.argv[1]
JS = """async b64 => { const im = await import('./js/images.js'); const c = im.toCanvas(await im.loadImage('data:image/jpeg;base64,' + b64), 1800); const t = performance.now(); const r = im.autoCutout(c); const ms = performance.now() - t; return { url: im.fit(r.canvas, 1000).toDataURL('image/png'), ok: r.ok, ms }; }"""
fs = ['s/overshirt-olive-front.jpg', 's/polo-navy-back.jpg', 'p/tee-black-sheet-front.jpg', 'p/tee-white-blanket-front.jpg', 'p/shirt-lightblue-carpet-front.jpg', 'p/knit-rust-sheet-back.jpg', 'p/chinos-beige-wood-front.jpg']
W = Image.new('RGB', (len(fs) * 420, 860), (19, 19, 21))
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p); page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(500)
    for i, f in enumerate(fs):
        r = page.evaluate(JS, base64.b64encode(open(f, 'rb').read()).decode()); print(f, r['ok'], round(r['ms']), 'ms')
        im = Image.open(io.BytesIO(base64.b64decode(r['url'].split(',')[1]))).convert('RGBA')
        t = im.copy(); t.thumbnail((400, 420)); W.paste(t, (i * 420 + 10, 5), t)
        x, y = int(im.width * .02), int(im.height * .22); z = im.crop((x, y, x + 140, y + 140)).resize((410, 410), Image.NEAREST); W.paste(z, (i * 420 + 5, 440), z)
    br.close()
srv.shutdown(); W.save(out)
