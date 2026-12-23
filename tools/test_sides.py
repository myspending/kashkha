"""Front and back when adding clothes: the camera's two steps, a few pieces turned over, photos matched by themselves,
fixing a pair by hand, no AI, no camera, the piece page and the 360° try-on. Pictures: /home/claude/pairtest (made-up clothes)."""
import sys, os, json, base64; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
import harness
from camfeed import feed, show
S = '/home/claude/pairtest/s/'
DARK = os.environ.get('DARK') == '1'
P = 'sides-dark-' if DARK else 'sides-'
srv = start()
bad = []
def ok(name, cond):
    print(('OK   ' if cond else 'FAIL ') + name)
    if not cond: bad.append(name)
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
def gem(): return [c for c in CALLS if c[0].startswith('gemini:')]
def images(call): return call[1].count('"mime_type": "image/')
def items(page): return page.evaluate("import('./js/store.js').then(m => m.S.items.filter(i => !i.isSample).map(i => ({ name: i.name, type: i.type, color: i.color, cut: i.cut, back: !!i.back, backCut: !!i.backCut })))")
def hide_toast(page): page.evaluate("document.querySelector('#toast').classList.remove('in')")
def review(page): page.wait_for_selector('.sheet.in .rvi', timeout=25000); page.wait_for_timeout(500)
def open_cam(page):
    tap(page, '[data-act="add"]', 500); tap(page, '.sheet.in [data-act="camAdd"]', 700)
def pick(page, files, sel='.sheet.in [data-act="pickAdd"]', menu=True):
    if menu: tap(page, '[data-act="add"]', 500)
    with page.expect_file_chooser() as fc: page.locator(sel).last.click()
    fc.value.set_files(files)
T = lambda **k: {**{'box_2d': [60, 60, 940, 940], 'pattern': 'solid', 'formality': 3, 'warmth': 3, 'side': 'front'}, **k}
OVER = dict(name='Olive overshirt', type='outer', sub='overshirt', color='olive')
POLO = dict(name='Navy polo', type='top', sub='polo', color='navy')
JEANS = dict(name='Light jeans', type='bottom', sub='jeans', color='light-blue')
# where a side's picture is wider: the top half (shoulders and sleeves) or the bottom half. A shirt the right way up is wider near the top
UPRIGHT = """async sel => { const im = document.querySelector(sel); const c = document.createElement('canvas'); c.width = c.height = 60; const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0, 60, 60); const d = x.getImageData(0, 0, 60, 60).data; const w = y => { let n = 0; for (let i = 0; i < 60; i++) if (d[(y * 60 + i) * 4 + 3] > 128) n++; return n; };
  let top = 0, bot = 0; for (let y = 6; y < 30; y++) top += w(y); for (let y = 30; y < 54; y++) bot += w(y); return { top, bot }; }"""

with sync_playwright() as p:
    br, ctx, page, errs = open_page(p, dark=DARK); feed(ctx)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    tap(page, 'text=Try it with a sample closet', 1200)

    # ---------- no AI ----------
    show(page, S + 'polo-navy-front.jpg'); open_cam(page)
    ok('camera starts on Front', 'on' in page.locator('.slot[data-c="front"]').get_attribute('class') and not page.locator('.cam.canskip').count())
    shot(page, P + '1-front')
    tap(page, '[data-c="shoot"]', 600)
    ok('after the front it moves to Back by itself', 'on' in page.locator('.slot[data-c="back"]').get_attribute('class') and 'done' in page.locator('.slot[data-c="front"]').get_attribute('class'))
    ok('Front only can be tapped now', page.locator('.cam.canskip .skip').is_visible() and page.locator('.skip').inner_text() == 'Front only')
    shot(page, P + '2-turn')
    # the front once more, then the back
    tap(page, '.slot[data-c="front"]', 200); ok('tap Front: take it again', 'front again' in page.locator('.cam .hint').inner_text())
    tap(page, '[data-c="shoot"]', 500)
    show(page, S + 'polo-navy-back.jpg'); page.wait_for_timeout(1500); shot(page, P + '3-back')
    tap(page, '[data-c="shoot"]', 200); review(page)
    ok('no AI: review shows Front and Back', page.locator('.sheet.in .sd.im').count() == 2 and [x.inner_text() for x in page.locator('.sheet.in .sl').all()] == ['Front', 'Back'])
    ok('camera is off after both photos', page.evaluate("window.__cam.live.readyState") == 'ended' and not page.locator('.cam').count())
    ok('both sides cut out', page.locator('.sheet.in .sd.im.ph').count() == 0)
    shot(page, P + '4-review-noai')
    page.locator('.sheet.in [data-rv="type"]').select_option('top'); page.wait_for_timeout(200)
    page.locator('.sheet.in [data-rv="sub"]').select_option('polo'); page.locator('.sheet.in .nm').fill('My polo')
    tap(page, '.sheet.in [data-act="rvSave"]', 1800)
    ok('saved with its back', any(i['name'] == 'My polo' and i['back'] and i['backCut'] and i['cut'] for i in items(page)))
    # photos, no AI: only a clear pair is matched
    pick(page, [S + 'overshirt-olive-front.jpg', S + 'overshirt-olive-back.jpg', S + 'jeans-light-front.jpg']); review(page)
    ok('no AI: 3 photos become 2 pieces, one with its back', page.locator('.sheet.in .rvi').count() == 2 and page.locator('.sheet.in .sd.im').count() == 3 and '1 back matched' in page.locator('.sheet.in .okbox').inner_text())
    shot(page, P + '5-photos-noai')
    page.keyboard.press('Escape'); page.wait_for_timeout(500)

    # ---------- Gemini ----------
    page.evaluate("import('./js/store.js').then(m => { m.S.settings.ai.gemini.key = 'AIzaTESTKEY123'; })")
    # one piece with the camera: one request, one photo in it
    harness.PHOTO_ANSWERS[:] = [{'items': [T(**OVER)]}]
    n0 = len(gem()); show(page, S + 'overshirt-olive-front.jpg'); open_cam(page)
    tap(page, '[data-c="shoot"]', 500); show(page, S + 'overshirt-olive-back.jpg'); tap(page, '[data-c="shoot"]', 200); review(page)
    calls = gem()[n0:]
    ok(f'one piece: one request ({len(calls)}) with one photo', len(calls) == 1 and images(calls[0]) == 1)
    ok('named by the AI, both sides shown', page.locator('.sheet.in .nm').input_value() == 'Olive overshirt' and page.locator('.sheet.in .sd.im').count() == 2)
    shot(page, P + '6-review')
    # swap, and swap again
    src = lambda i: page.locator('.sheet.in .sd.im img').nth(i).get_attribute('src')
    a, b = src(0), src(1); tap(page, '.sheet.in [data-act="rvSwap"]', 300)
    ok('swap: the two pictures change places', (src(0), src(1)) == (b, a)); tap(page, '.sheet.in [data-act="rvSwap"]', 300)
    # a picture's own sheet: show the background, remove the back, take it again
    tap(page, '.sheet.in .sd[data-side="back"]', 600); shot(page, P + '7-back-sheet')
    tap(page, '.sheet.in [data-act="sdBg"]', 900); ok('back: original background shown', page.locator('.sheet.in .sd[data-side="back"].ph').count() == 1)
    tap(page, '.sheet.in .bgr[data-side="back"]', 700); ok('back: background removed again', page.locator('.sheet.in .sd[data-side="back"].ph').count() == 0)
    tap(page, '.sheet.in .sd[data-side="back"]', 600); tap(page, '.sheet.in [data-act="sdDrop"]', 700)
    ok('back removed: Add the back shows', page.locator('.sheet.in .addb').is_visible() and page.locator('.sheet.in .sd.im').count() == 1)
    shot(page, P + '8-no-back')
    show(page, S + 'overshirt-olive-back-upside.jpg'); tap(page, '.sheet.in .addb', 900)
    ok('Add the back opens the camera for the back', 'Back of the piece' in page.locator('.cam').inner_text())
    tap(page, '[data-c="shoot"]', 2200)
    u = page.evaluate(UPRIGHT, '.sheet.in .sd[data-side="back"] img')
    ok(f'a back taken upside down is turned the right way up (top {u["top"]}, bottom {u["bot"]})', u['top'] > u['bot'] * 1.15)
    # save and go straight on to the next piece
    hide_toast(page); tap(page, '.sheet.in [data-act="rvSaveNext"]', 2600)
    ok('Add, then the next piece: saved, camera open on Front', page.locator('.cam.two').count() == 1 and 'on' in page.locator('.slot[data-c="front"]').get_attribute('class') and any(i['name'] == 'Olive overshirt' and i['back'] for i in items(page)))
    # Back first, then Front
    harness.PHOTO_ANSWERS[:] = [{'items': [T(**JEANS)]}]
    show(page, S + 'jeans-light-back.jpg'); tap(page, '.slot[data-c="back"]', 200); tap(page, '[data-c="shoot"]', 500)
    ok('back first: it asks for the front next', 'on' in page.locator('.slot[data-c="front"]').get_attribute('class') and not page.locator('.cam.canskip').count())
    show(page, S + 'jeans-light-front.jpg'); tap(page, '[data-c="shoot"]', 200); review(page)
    ok('back first works too', page.locator('.sheet.in .sd.im').count() == 2 and page.locator('.sheet.in .nm').input_value() == 'Light jeans')
    tap(page, '.sheet.in [data-act="rvSave"]', 1800)
    # the AI thinks the first photo is the back: a hint, no surprise change
    harness.PHOTO_ANSWERS[:] = [{'items': [T(**{**POLO, 'side': 'back'})]}]
    show(page, S + 'polo-navy-back.jpg'); open_cam(page); tap(page, '[data-c="shoot"]', 500); show(page, S + 'polo-navy-front.jpg'); tap(page, '[data-c="shoot"]', 200); review(page)
    ok('sides mixed up: a hint to swap', 'looks like the back' in page.locator('.sheet.in .rvi').inner_text())
    tap(page, '.sheet.in [data-act="rvSwap"]', 300); ok('after the swap the hint goes', 'looks like the back' not in page.locator('.sheet.in .rvi').inner_text())
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    # Front only
    harness.PHOTO_ANSWERS[:] = [{'items': [T(**POLO)]}]
    show(page, S + 'polo-navy-front.jpg'); open_cam(page); tap(page, '[data-c="shoot"]', 500); tap(page, '.skip', 200); review(page)
    ok('Front only: no back, Add the back offered', page.locator('.sheet.in .sd.im').count() == 1 and page.locator('.sheet.in .addb').is_visible())
    page.keyboard.press('Escape'); page.wait_for_timeout(500)

    # a few pieces: the fronts, then each turned over where it is
    few = [('Green polo', 'top', 'polo', 'green', [150, 225, 385, 500]), ('Beige chinos', 'bottom', 'chinos', 'beige', [130, 500, 450, 760]), ('Black shorts', 'bottom', 'shorts', 'black', [390, 240, 610, 500]), ('Burgundy tee', 'top', 'tee', 'burgundy', [425, 500, 650, 770])]
    show(page, S + 'few-front.jpg'); open_cam(page); tap(page, '[data-c="multi"]', 300); shot(page, P + '9-few-front')
    g = page.evaluate("(() => { const g = document.querySelector('.guide').getBoundingClientRect(); const k = Math.max(innerWidth / 1200, innerHeight / 1600), ox = (1200 * k - innerWidth) / 2, oy = (1600 * k - innerHeight) / 2; return [(g.left - g.width * .06 + ox) / k, (g.top - g.height * .06 + oy) / k, g.width * 1.12 / k, g.height * 1.12 / k]; })()")
    full = [('polo-green', 285, 250, 590, 600), ('chinos-beige', 610, 230, 900, 700), ('shorts-black', 300, 640, 590, 960), ('tee-burgundy', 610, 700, 915, 1020)]
    box = lambda x0, y0, x1, y1: [round((y0 - g[1]) / g[3] * 1000), round((x0 - g[0]) / g[2] * 1000), round((y1 - g[1]) / g[3] * 1000), round((x1 - g[0]) / g[2] * 1000)]
    harness.PAIR_ANSWERS[:] = [{'items': [T(photo=1, box_2d=box(*f[1:]), back_box_2d=box(*f[1:]) if i != 2 else None, name=q[0], type=q[1], sub=q[2], color=q[3]) for i, (f, q) in enumerate(zip(full, few))] + [T(photo=2, back_box_2d=None, name='Ghost', type='top', sub='tee', color='white')]}]
    n0 = len(gem()); tap(page, '[data-c="shoot"]', 600)
    ok('a few pieces: asks to turn them over', 'Turn each piece over' in page.locator('.cam .hint').inner_text() and page.locator('.skip').inner_text() == 'Fronts only')
    show(page, S + 'few-back.jpg'); page.wait_for_timeout(1500); shot(page, P + '10-few-back'); tap(page, '[data-c="shoot"]', 200); review(page)
    calls = gem()[n0:]
    ok(f'a few pieces: one request ({len(calls)}) with both photos', len(calls) == 1 and images(calls[0]) == 2 and 'Photo 1 shows up to 4' in calls[0][1])
    ok('4 pieces, 3 with a back', page.locator('.sheet.in .rvi').count() == 4 and page.locator('.sheet.in .sd[data-side="back"]').count() == 3 and page.locator('.sheet.in .addb').count() == 1)
    ok('every side cut out', page.locator('.sheet.in .sd.im.ph').count() == 0)
    shot(page, P + '11-few-review')
    page.keyboard.press('Escape'); page.wait_for_timeout(500)

    # photos from the library: Kashkha finds the pairs, the AI says which side is the front
    harness.PAIR_ANSWERS[:] = [{'items': [T(photo=1, back_box_2d=[60, 60, 940, 940], **OVER)]}, {'items': [T(photo=2, back_box_2d=[60, 60, 940, 940], **POLO)]}]
    harness.PHOTO_ANSWERS[:] = [{'items': [T(**JEANS)]}]
    n0 = len(gem())
    pick(page, [S + 'overshirt-olive-front.jpg', S + 'overshirt-olive-back.jpg', S + 'polo-navy-back.jpg', S + 'polo-navy-front.jpg', S + 'jeans-light-front.jpg']); page.wait_for_timeout(700); shot(page, P + '12-matching'); review(page)
    calls = gem()[n0:]
    ok(f'5 photos: 3 requests ({len(calls)}), 2 + 2 + 1 photos', [images(c) for c in calls] == [2, 2, 1])
    ok('3 pieces: two with a back', page.locator('.sheet.in .rvi').count() == 3 and page.locator('.sheet.in .sd[data-side="back"]').count() == 2)
    ok('it says they were matched: ' + page.locator('.sheet.in .okbox').inner_text(), '2 backs matched' in page.locator('.sheet.in .okbox').inner_text())
    # the polo's front (picked second) must be on the Front side: its buttons are light dots, the back has none
    LIGHT = """async i => { const im = document.querySelectorAll('.sheet.in .rvi')[1].querySelectorAll('.sd.im img')[i]; const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 220 && d[k] > 170 && d[k + 1] > 165 && d[k + 2] > 150) n++; return n; }"""
    lf, lb = page.evaluate(LIGHT, 0), page.evaluate(LIGHT, 1)
    ok(f'the front the AI chose is on the Front side (light button pixels {lf} / {lb})', lf > lb * 1.5 + 20)
    shot(page, P + '13-photos-review')
    # not the same piece: split it, then join it again by hand
    tap(page, '.sheet.in .rvi:nth-child(1) .sd[data-side="back"]', 600); tap(page, '.sheet.in [data-act="sdSplit"]', 700)
    ok('split: the back becomes a piece of its own', page.locator('.sheet.in .rvi').count() == 4 and page.locator('.sheet.in .sd[data-side="back"]').count() == 1)
    tap(page, '.sheet.in .rvi:nth-child(1) .addb', 700); shot(page, P + '14-join')
    ok('Add the back offers the other photos', page.locator('.sheet.in .pk').count() == 2)
    page.locator('.sheet.in .pk').first.click(); page.wait_for_timeout(700)
    ok('joined by hand', page.locator('.sheet.in .rvi').count() == 3 and page.locator('.sheet.in .sd[data-side="back"]').count() == 2)
    n1 = len(items(page)); t0 = time.time(); tap(page, '.sheet.in [data-act="rvSave"]', 300); page.wait_for_selector('.sheet.in .rvi', state='detached', timeout=20000)
    ok('3 pieces saved in %.1f s' % (time.time() - t0), len(items(page)) == n1 + 3); page.wait_for_timeout(500)
    # two look-alikes the AI says are different: two pieces
    harness.PAIR_ANSWERS[:] = [{'items': [T(photo=1, back_box_2d=None, **POLO), T(photo=2, back_box_2d=None, **{**POLO, 'name': 'Navy polo 2', 'side': 'front'})]}]
    pick(page, [S + 'polo-navy-front.jpg', S + 'polo-navy-back.jpg']); review(page)
    ok('AI says different pieces: not joined', page.locator('.sheet.in .rvi').count() == 2 and page.locator('.sheet.in .okbox').count() == 0)
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    # the AI lists both sides one by one: joined by kind, colour and side
    harness.PAIR_ANSWERS[:] = [{'items': [T(photo=1, back_box_2d=None, **{**POLO, 'side': 'back'}), T(photo=2, **{**POLO, 'side': 'front'})]}]
    pick(page, [S + 'polo-navy-back.jpg', S + 'polo-navy-front.jpg']); review(page)
    ok('listed one by one, front and back: joined', page.locator('.sheet.in .rvi').count() == 1 and page.locator('.sheet.in .sd.im').count() == 2)
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    # Gemini's limit is reached: the photos are still matched on the phone, nothing is lost
    os.environ['GEMINI_429'] = 'all'
    show(page, S + 'polo-navy-front.jpg'); open_cam(page); tap(page, '[data-c="shoot"]', 500); show(page, S + 'polo-navy-back.jpg'); tap(page, '[data-c="shoot"]', 200); review(page)
    ok('limit reached: both sides kept, a note about the AI', page.locator('.sheet.in .sd.im').count() == 2 and 'couldn’t help' in page.locator('.sheet.in').last.inner_text())
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    pick(page, [S + 'overshirt-olive-front.jpg', S + 'overshirt-olive-back.jpg', S + 'polo-navy-front.jpg', S + 'jeans-light-front.jpg']); review(page)
    ok('limit reached, photos: 3 pieces, the clear pair kept', page.locator('.sheet.in .rvi').count() == 3 and page.locator('.sheet.in .sd[data-side="back"]').count() == 1)
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    os.environ['GEMINI_429'] = ''
    page.evaluate("import('./js/store.js').then(m => { m.S.usage = {}; })")
    # a whole wardrobe at once: 26 picked, the first 24 taken, 12 pieces with their backs, one request each
    P2 = '/home/claude/pairtest/p/'
    names = ['blazer-navy-carpet', 'chinos-beige-wood', 'jacket-denim-carpet', 'jeans-dark-wood', 'knit-rust-carpet', 'overshirt-olive-wood', 'polo-green-carpet', 'shirt-pink-wood', 'shorts-black-wood', 'tee-burgundy-wood', 'tee-sage-print-carpet', 'trousers-charcoal-carpet', 'knit-cream-wood']
    n0 = len(gem()); t0 = time.time()
    pick(page, [P2 + f'{n}-{s}.jpg' for n in names for s in ('front', 'back')]); page.wait_for_timeout(600)
    ok('26 photos picked: says it took the first 24', 'first 24' in page.locator('#toast').inner_text()); page.wait_for_selector('.sheet.in .rvi', timeout=90000); page.wait_for_timeout(500)
    nr, nb = page.locator('.sheet.in .rvi').count(), page.locator('.sheet.in .sd[data-side="back"]').count()
    ok(f'24 photos: {nr} pieces, {nb} with a back, {len(gem()) - n0} requests, {time.time() - t0:.0f} s', nr == 12 and nb == 12 and len(gem()) - n0 == 12)
    shot(page, P + '17-wardrobe'); page.keyboard.press('Escape'); page.wait_for_timeout(500)
    # a broken file among the photos: a note, the rest goes on; a broken back photo in the camera: it stays open
    open('/tmp/broken.jpg', 'wb').write(b'not a picture')
    harness.PAIR_ANSWERS[:] = [{'items': [T(photo=1, back_box_2d=[60, 60, 940, 940], **OVER)]}]
    pick(page, [S + 'overshirt-olive-front.jpg', '/tmp/broken.jpg', S + 'overshirt-olive-back.jpg']); review(page)
    ok('a broken photo is skipped, the others go on', page.locator('.sheet.in .rvi').count() == 1 and page.locator('.sheet.in .sd.im').count() == 2)
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    show(page, S + 'polo-navy-front.jpg'); open_cam(page); tap(page, '[data-c="shoot"]', 500)
    with page.expect_file_chooser() as fc: page.locator('.cam [data-c="lib"]').click()
    fc.value.set_files('/tmp/broken.jpg'); page.wait_for_timeout(700)
    ok('a broken back photo: the camera stays open', page.locator('.cam.canskip').count() == 1 and 'couldn’t be opened' in page.locator('#toast').inner_text())
    harness.PHOTO_ANSWERS[:] = [{'items': [T(**POLO)]}]
    with page.expect_file_chooser() as fc: page.locator('.cam [data-c="lib"]').click()
    fc.value.set_files(S + 'polo-navy-back.jpg'); review(page)
    ok('front from the camera, back from Photos', page.locator('.sheet.in .sd.im').count() == 2)
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    # no camera allowed: the iPhone's own camera screen, then Add the back
    page.evaluate("window.__cam.deny = true"); harness.PHOTO_ANSWERS[:] = [{'items': [T(**POLO)]}]
    tap(page, '[data-act="add"]', 500)
    with page.expect_file_chooser() as fc: page.locator('.sheet.in [data-act="camAdd"]').last.click()
    fc.value.set_files(S + 'polo-navy-front.jpg'); review(page)
    with page.expect_file_chooser() as fc: page.locator('.sheet.in .addb').last.click()
    fc.value.set_files(S + 'polo-navy-back.jpg'); page.wait_for_timeout(2500)
    ok('no camera access: front and back still work', page.locator('.sheet.in .sd.im').count() == 2)
    page.keyboard.press('Escape'); page.wait_for_timeout(500); page.evaluate("window.__cam.deny = false")

    # ---------- the piece page and the try-on ----------
    tap(page, '[data-tab="closet"]', 900); hide_toast(page)
    page.locator('.pt:has-text("Olive overshirt"):not(:has-text("Sample"))').first.click(); page.wait_for_timeout(900)
    hero = page.locator('.sheet.in .hero > img')
    f0 = hero.get_attribute('src'); ok('piece page: Front and Back switch', page.locator('.sheet.in .fb button').count() == 2); shot(page, P + '15-piece-front')
    tap(page, '.sheet.in .fb [data-v="back"]', 700); f1 = hero.get_attribute('src'); shot(page, P + '16-piece-back')
    ok('Back shows the back photo', f1 != f0 and f1.startswith('blob:') and 'Back of' in hero.get_attribute('alt'))
    tap(page, '.sheet.in .fb [data-v="front"]', 700); ok('and Front again', hero.get_attribute('src') == f0)
    # a new back from the piece page, upside down: turned the right way up
    show(page, S + 'overshirt-olive-back-upside.jpg'); tap(page, '.sheet.in [data-act="itemBack"]', 700); tap(page, '.sheet.in [data-act="itemBackNew"]', 1000); tap(page, '[data-c="shoot"]', 3000)
    tap(page, '.sheet.in .fb [data-v="back"]', 700)
    u = page.evaluate(UPRIGHT, '.sheet.in .hero > img'); ok(f'new back from the piece page is the right way up (top {u["top"]}, bottom {u["bot"]})', u['top'] > u['bot'] * 1.15)
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    r = page.evaluate("""async () => { const st = await import('./js/store.js'), t = await import('./js/tryon3d.js'), ui = await import('./js/ui.js');
      const I = st.S.items, mine = I.find(i => i.name === 'Olive overshirt' && i.back), top = I.find(i => i.sample === 'tee-white'), bottom = I.find(i => i.name === 'Light jeans' && i.back), shoes = I.find(i => i.sample === 'sneakers-white');
      const src = async it => ({ src: st.imgOf(it), cut: ui.isCut(it), sub: it.sub, name: it.name, back: it.back ? await st.blobURL(it.back) : '', backCut: !!it.backCut });
      const s = await t.buildScene({ outer: await src(mine), top: await src(top), bottom: await src(bottom), shoes: await src(shoes) }, { body: true }); return s.info; }""")
    ok('360° try-on uses the real backs: guessed only ' + str(r['guessed']), 'Olive overshirt' not in r['guessed'] and 'Light jeans' not in r['guessed'] and len(r['guessed']) == 2)
    # everything is in a backup, and deleting a piece deletes both photos
    k = page.evaluate("""async () => { const st = await import('./js/store.js'); const d = JSON.parse(await st.exportAll()); const ids = new Set(d.blobs.map(b => b.id)); const its = d.items.filter(i => i.back);
      const all = its.length > 0 && its.every(i => ids.has(i.back) && ids.has(i.img)); const it = st.S.items.find(i => i.back), b = it.back; await st.deleteItem(it.id); return { all, gone: !(await st.getBlob(b)) }; }""")
    ok('backs are in the backup, and go when the piece goes', k['all'] and k['gone'])
    e2 = [e for e in errs if '429' not in e and 'Failed to load resource' not in e]
    ok('no errors: ' + str(e2[:3]), not e2)
    br.close()
srv.shutdown()
print('ALL OK' if not bad else f'{len(bad)} FAILED')
