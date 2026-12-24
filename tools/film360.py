# the try-on screen in the app with the tee, the trousers and the shoe added through the camera: stills or every frame of the film
import sys, os, json; sys.path.insert(0, '/home/claude/kashkha-app/tools'); sys.path.insert(0, '/home/claude/guide')
from harness import *
import harness, base64
from camfeed import feed, show
S = '/home/claude/pairtest/s/'; MODE = sys.argv[1] if len(sys.argv) > 1 else 'stills'; DARK = 'light' not in sys.argv
OUT = '/tmp/fr2'; os.makedirs(OUT, exist_ok=True)
if MODE == 'film' and 'again' not in sys.argv: [os.remove(f'{OUT}/{f}') for f in os.listdir(OUT)]
srv = start()
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
T = lambda **k: {**{'box_2d': [60, 60, 940, 940], 'pattern': 'solid', 'formality': 2, 'warmth': 2, 'side': 'front'}, **k}
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p, dark=DARK); feed(ctx)
    src = open('/home/claude/kashkha-app/app/js/tryon3d.js').read(); a = 'Math.min(3, window.devicePixelRatio || 1)'; assert a in src
    ctx.route('**/js/tryon3d.js*', lambda r: r.fulfill(body=src.replace(a, '(window.__dpr || 3)'), content_type='text/javascript'))
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    tap(page, 'text=Try it with a sample closet', 1500)
    page.evaluate("import('./js/store.js').then(m => { m.S.settings.ai.gemini.key = 'AIzaTESTKEY123'; })")
    for name, tags in (('demo-tee', dict(name='White tee 2', type='top', sub='tee', color='white', pattern='graphic')), ('demo-trousers', dict(name='Blue trousers', type='bottom', sub='trousers', color='blue')), ('demo-shoe', dict(name='Orange sneakers', type='shoes', sub='sneakers', color='orange'))):
        harness.PHOTO_ANSWERS[:] = [{'items': [T(**tags)]}]
        show(page, S + name + '-front.jpg'); tap(page, '[data-act="add"]', 500)
        if name == 'demo-shoe' and MODE == 'stills': page.screenshot(path='/tmp/film/s-add.png')
        tap(page, '.sheet.in [data-act="camAdd"]', 900)
        if name == 'demo-shoe' and MODE == 'stills': page.screenshot(path='/tmp/film/s-cam.png')
        tap(page, '[data-c="shoot"]', 500)
        if name == 'demo-shoe': tap(page, '[data-c="skip"]', 200)
        else: show(page, S + name + '-back.jpg'); tap(page, '[data-c="shoot"]', 200)
        page.wait_for_selector('.sheet.in .rvi', timeout=25000); page.wait_for_timeout(400)
        if name == 'demo-shoe' and MODE == 'stills': page.screenshot(path='/tmp/film/s-review.png')
        tap(page, '.sheet.in [data-act="rvSave"]', 2200)
    page.wait_for_timeout(2500)
    r = page.evaluate("""async () => { const st = await import('./js/store.js'); const f = n => st.S.items.find(i => i.name === n).id; st.S.cache.spun3d = 1; window.__ids = ['White tee 2', 'Blue trousers', 'Orange sneakers'].map(f); st.S.items.find(i => i.name === 'White tee 2').name = 'White tee'; return st.S.items.find(i => i.name === 'Orange sneakers').cut; }"""); print('shoe cut out:', r)
    page.evaluate("import('./js/views/look.js').then(m => m.openTryOn(window.__ids))")
    page.wait_for_function("document.querySelector('#t3 canvas') && !document.querySelector('#t3wait')", timeout=30000); page.wait_for_timeout(700)
    print('note:', page.locator('#t3note').inner_text()); box = page.locator('#t3').bounding_box(); print(box)
    # z: how much closer (1 = the whole stage); the feet stay in the picture
    page.evaluate("""async () => { const u = await import('./js/util.js'), h = document.querySelector('#t3'), t = u.topSheet().t3; h.style.position = 'relative'; h.style.zIndex = 99;
      window.__set = (a, z) => { const f = t.T.project(186, 577), H = h.clientHeight, W = h.clientWidth, k = Math.min(1, (z - 1) / 1.8); window.__dpr = Math.min(8, 3 * z);
        // the point between the feet moves to the middle of the picture as it comes closer
        const ox = f.x, oy = f.y, tx = (W / 2 - f.x) * k, ty = (H * .7 - f.y) * k; h.style.transformOrigin = `${ox}px ${oy}px`; h.style.transform = z > 1 ? `translate(${tx}px, ${ty}px) scale(${z})` : ''; document.querySelector('#t3deg').style.opacity = z > 1.02 ? 0 : ''; t.angle = a; t.draw(); }; }""")
    shot = lambda f, a, z: (page.evaluate('([a, z]) => __set(a, z)', [a, z]), page.wait_for_timeout(16), page.screenshot(path=f, clip=box, type='jpeg', quality=96))
    if MODE == 'stills':
        for a, z in ((0, 1), (35, 1), (90, 1), (180, 1), (30, 2.8), (0, 2.8), (90, 2.8), (200, 2.8)): shot(f'/tmp/film/s-{a}-{z}.jpg', a, z)
        page.evaluate('__set(32, 1)'); page.wait_for_timeout(120); page.screenshot(path='/tmp/film/s-screen.png')
    else:
        ease = lambda k: k * k * k * (k * (k * 6 - 15) + 10)
        TL = [(0, 1)] * 22 + [(180 * ease(i / 78), 1) for i in range(1, 79)] + [(180, 1)] * 24 + [(180 + 180 * ease(i / 78), 1) for i in range(1, 79)] + [(360, 1)] * 8
        TL += [(30 * ease(i / 36), 1 + 1.8 * ease(i / 36)) for i in range(1, 37)] + [(30, 2.8)] * 18 + [(30 + 360 * ease(i / 165) , 2.8) for i in range(1, 166)] + [(390, 2.8)] * 26
        done, L = {}, []
        if 'again' in sys.argv: done = {(round(a, 2) % 360, round(z, 3)): f for f, a, z in json.load(open(f'{OUT}/list.json')) if z == 1}
        for a, z in TL:
            k = (round(a, 2) % 360, round(z, 3))
            if k not in done: f = f'{OUT}/{"z" if z > 1 else ""}{len(done):04d}.jpg'; shot(f, k[0], k[1]); done[k] = f
            L.append([done[k], a, z])
        json.dump(L, open(f'{OUT}/list.json', 'w')); print(len(L), 'frames', len(done), 'pictures')
    print([e for e in errs if '404' not in e and 'GPU stall' not in e] or 'no errors'); br.close()
srv.shutdown()
