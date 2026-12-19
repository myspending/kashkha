import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv = start()
ok = lambda name, cond: print(('OK   ' if cond else 'FAIL ') + name)
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
def digits(page, ds, wait=700):
    for d in ds: page.locator(f'.sheet.in [data-k="{d}"]').last.click(); page.wait_for_timeout(60)
    page.wait_for_timeout(wait)
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    tap(page, 'text=Try it with a sample closet', 1200)
    tap(page, '.hdr .logo', 800)
    # erase with no PIN: choose one first, then cancel at the last step
    page.locator('[data-act="eraseAll"]').scroll_into_view_if_needed(); tap(page, '[data-act="eraseAll"]', 700)
    ok('asks to choose a PIN', 'Choose a PIN first' in page.locator('.sheet.in').last.inner_text())
    shot(page, 'p1-choose')
    digits(page, '1397', 800)
    ok('asks to repeat', 'Enter it again' in page.locator('.sheet.in').last.inner_text())
    digits(page, '1111', 600)
    ok('mismatch is caught', 'match' in page.locator('#pinErr').last.inner_text())
    digits(page, '1397', 900)
    ok('final confirm shown', 'Erase everything?' in page.locator('.sheet.in').last.inner_text())
    tap(page, '.sheet.in [data-c="0"]', 700)
    ok('PIN now on', 'On: asked before erasing' in page.locator('.view').inner_text())
    # erase again: wrong PIN, then right PIN, then cancel
    tap(page, '[data-act="eraseAll"]', 700)
    shot(page, 'p2-enter')
    digits(page, '0000', 700)
    ok('wrong PIN refused', 'Wrong PIN' in page.locator('#pinErr').last.inner_text())
    shot(page, 'p3-wrong')
    digits(page, '1397', 900)
    ok('right PIN opens the last step', 'Erase everything?' in page.locator('.sheet.in').last.inner_text())
    tap(page, '.sheet.in [data-c="0"]', 600)
    ok('clothes still there', page.evaluate("import('./js/store.js').then(m => m.S.items.length)") == 17)
    # restore also asks
    tap(page, '[data-act="restore"]', 700)
    ok('restore asks for the PIN', 'restore a backup' in page.locator('.sheet.in').last.inner_text())
    page.keyboard.press('Escape'); page.wait_for_timeout(500)
    # backup has no PIN
    with page.expect_download() as dl:
        tap(page, '[data-act="backup"]', 1500)
    dl.value.save_as('/tmp/b.json'); d = json.load(open('/tmp/b.json'))
    ok('PIN not in backups', 'pin' not in d['settings'])
    print('\n'.join(errs) or 'no errors')
    br.close()
srv.shutdown()
