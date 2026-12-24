"""360° try-on: opens a look's Try on, checks the 3D picture, turns it round, hides the mannequin, saves; back photos on a piece."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
OUT = sys.argv[1] if len(sys.argv) > 1 else SHOTS
THEMES = sys.argv[2].split(',') if len(sys.argv) > 2 else ['light']
HIDE = "document.querySelector('#toast') && document.querySelector('#toast').classList.remove('in')"
TURN = "a => import('./js/util.js').then(u => { const t = u.topSheet(); t.t3.angle = a; t.t3.draw(); })"
# how much of the stage the clothes cover, and their average colour (to tell the picture really changed)
STATS = """() => { const c = document.querySelector('#t3 canvas'); const o = document.createElement('canvas'); o.width = 120; o.height = 150;
  const x = o.getContext('2d'); x.drawImage(c, 0, 0, 120, 150); const d = x.getImageData(0, 0, 120, 150).data; let n = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { n++; r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  return { cover: n / (120 * 150), rgb: n ? [r / n | 0, g / n | 0, b / n | 0] : null }; }"""
ok = True
def check(cond, msg):
    global ok
    print(('OK   ' if cond else 'FAIL ') + msg)
    ok = ok and cond
srv = start()
with sync_playwright() as p:
    for theme in THEMES:
        br, ctx, page, errs = open_page(p, dark=theme == 'dark')
        page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
        page.get_by_text('Try it with a sample closet').click(); page.wait_for_timeout(1800)
        page.evaluate("import('./js/store.js').then(s => { s.S.cache.spun3d = 1; })")
        page.locator('[data-tab="looks"]').first.click(); page.wait_for_timeout(1200)
        page.locator('.lk').nth(1).click(); page.wait_for_timeout(900)
        page.locator('[data-act="tryOn"]').first.click()
        page.wait_for_selector('#t3 canvas'); page.wait_for_function("!document.querySelector('#t3wait')", timeout=30000); page.wait_for_timeout(300)
        page.evaluate(HIDE)
        s0 = page.evaluate(STATS)
        check(s0['cover'] > .12, f'{theme}: the 3D picture shows clothes and mannequin ({s0["cover"]:.2f} of the stage)')
        page.screenshot(path=f'{OUT}/t3-{theme}-0.png')
        shots = {}
        for a in (40, 90, 180, 300):
            page.evaluate(TURN, a); page.wait_for_timeout(150)
            shots[a] = page.evaluate(STATS)
            page.screenshot(path=f'{OUT}/t3-{theme}-{a}.png')
        check(page.locator('#t3deg').inner_text() == '300°', f'{theme}: the angle reads 300°')
        check(shots[90]['cover'] < s0['cover'] * .8, f'{theme}: from the side it is narrower ({shots[90]["cover"]:.2f})')
        check(shots[180]['cover'] > s0['cover'] * .8, f'{theme}: the back is filled, not empty ({shots[180]["cover"]:.2f})')
        note = page.locator('#t3note').inner_text()
        check('are a guess' in note, f'{theme}: says which backs are a guess: "{note[:70]}…"')
        # the buttons turn it by a quarter
        page.evaluate(TURN, 0); page.locator('[data-act="t3Step"][data-v="90"]').click(); page.wait_for_timeout(800)
        check(page.locator('#t3deg').inner_text() == '90°', f'{theme}: the turn button goes to 90°')
        # dragging turns it
        box = page.locator('#t3 canvas').bounding_box()
        page.mouse.move(box['x'] + box['width'] * .3, box['y'] + box['height'] * .5); page.mouse.down()
        page.mouse.move(box['x'] + box['width'] * .7, box['y'] + box['height'] * .5, steps=8); page.mouse.up(); page.wait_for_timeout(900)
        check(page.locator('#t3deg').inner_text() != '90°', f'{theme}: dragging turns it ({page.locator("#t3deg").inner_text()})')
        # without the mannequin
        page.locator('[data-act="t3Body"]').click()
        page.wait_for_function("document.querySelector('#t3 canvas') && !document.querySelector('#t3wait')", timeout=30000); page.wait_for_timeout(300)
        page.evaluate(TURN, 0); page.wait_for_timeout(150); page.evaluate(HIDE)
        g0 = page.evaluate(STATS)
        page.screenshot(path=f'{OUT}/t3-{theme}-ghost.png')
        check(g0['cover'] < s0['cover'] and g0['cover'] > .08, f'{theme}: mannequin hidden: only the clothes ({g0["cover"]:.2f})')
        check('Show mannequin' in page.locator('[data-act="t3Body"]').inner_text(), f'{theme}: the button now says Show mannequin')
        page.evaluate(TURN, 160); page.wait_for_timeout(150); page.screenshot(path=f'{OUT}/t3-{theme}-ghost-160.png')
        page.locator('[data-act="t3Body"]').click(); page.wait_for_function("!document.querySelector('#t3wait')", timeout=30000)
        # save picture: downloads a jpeg here (no share sheet in this browser)
        with page.expect_download(timeout=15000) as dl:
            page.locator('[data-act="t3Save"]').click()
        check(dl.value.suggested_filename == 'kashkha-try-on.jpg', f'{theme}: Save picture gives kashkha-try-on.jpg')
        # On me still works
        page.locator('[data-act="tryMode"][data-v="me"]').click(); page.wait_for_timeout(500)
        check(page.locator('text=See it on you').count() > 0 or page.locator('text=Send to Gemini').count() > 0, f'{theme}: On me (Gemini) is still there')
        page.locator('[data-act="tryMode"][data-v="model"]').click(); page.wait_for_function("!document.querySelector('#t3wait')", timeout=30000)
        # close: the 3D is let go
        page.keyboard.press('Escape'); page.wait_for_timeout(500); page.keyboard.press('Escape'); page.wait_for_timeout(500)
        # Today's quick action opens it straight away
        page.locator('[data-tab="today"]').first.click(); page.wait_for_timeout(900)
        page.locator('[data-act="tryToday"]').click()
        page.wait_for_function("document.querySelector('#t3 canvas') && !document.querySelector('#t3wait')", timeout=30000)
        check(True, f'{theme}: Today › Try on 360° opens the 3D try-on')
        page.keyboard.press('Escape'); page.wait_for_timeout(500)
        if theme == THEMES[0]:
            # a back photo for a piece (the test camera gives a picture)
            page.locator('[data-tab="closet"]').first.click(); page.wait_for_timeout(900)
            page.locator('.pt').first.click(); page.wait_for_timeout(700)
            check(page.locator('text=Add a back photo').count() == 1, 'the piece page offers Add a back photo')
            page.locator('[data-act="itemBack"]').click(); page.wait_for_selector('.cam'); page.wait_for_timeout(1500)
            check('Back of the piece' in page.locator('.cam').inner_text(), 'the camera says Back of the piece')
            page.locator('[data-c="shoot"]').click(); page.wait_for_timeout(3500)
            has = page.evaluate("import('./js/store.js').then(s => s.S.items.filter(i => i.back).length)")
            check(has == 1, 'the back photo is saved with the piece')
            check(page.locator('text=Back photo').count() >= 1, 'the piece page now shows Back photo')
            page.locator('[data-act="itemBack"]').click(); page.wait_for_timeout(700)
            page.locator('[data-act="itemBackDel"]').click(); page.wait_for_timeout(1200)
            has = page.evaluate("import('./js/store.js').then(s => s.S.items.filter(i => i.back).length)")
            check(has == 0, 'Remove takes the back photo away')
            # shoes are worn: one on each foot, standing on the floor, toes forward
            r = page.evaluate("""async () => { const st = await import('./js/store.js'), t = await import('./js/tryon3d.js'), ui = await import('./js/ui.js'), out = [];
              for (const n of ['sneakers-white', 'shoes-black', 'loafers-brown']) { const it = st.S.items.find(i => i.sample === n), s = await t.buildScene({ shoes: { src: st.imgOf(it), cut: ui.isCut(it), sub: it.sub, name: it.name } }, { body: true });
                const f = { n: 0, l: 0, r: 0, z0: 1e9, z1: -1e9, y1: -1e9, bad: 0 }; for (const m of s.meshes.filter(m => m.key === 'shoes')) for (let i = 0; i < m.V.length; i += 8) { const [x, y, z] = m.V.subarray(i, i + 3); f.n++; if (![x, y, z].every(Number.isFinite)) f.bad++; if (x < 186) f.l++; else f.r++; f.z0 = Math.min(f.z0, z); f.z1 = Math.max(f.z1, z); f.y1 = Math.max(f.y1, y); }
                out.push([n, f, !!s.layout.feet]); } return out; }""")
            for n, f, worn in r: check(worn and f['n'] > 500 and not f['bad'] and abs(f['l'] - f['r']) < f['n'] * .02 and f['z1'] > 50 and -45 < f['z0'] < -8 and 594 < f['y1'] < 600, f'{n}: a shoe on each foot, toes forward ({f["z0"]:.0f} to {f["z1"]:.0f}, floor {f["y1"]:.0f})')
        bad = [e for e in errs if '404' not in e and '429' not in e and 'GPU stall' not in e and 'WebGL' not in e]
        check(not bad, f'{theme}: no errors' + ('' if not bad else ': ' + '; '.join(bad[:3])))
        br.close()
srv.shutdown()
print('ALL OK' if ok else 'SOME FAILED')
