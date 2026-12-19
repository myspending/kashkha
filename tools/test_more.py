import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv = start()
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
def hide_toast(page): page.evaluate("document.querySelector('#toast').classList.remove('in')")
def state(page, js): return page.evaluate(js)
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(1000)
    tap(page, 'text=Try it with a sample closet', 1200); hide_toast(page)
    # laundry: put today's top in the laundry, Today must change
    top_before = page.locator('.tile[data-slot="top"]').get_attribute('data-id')
    tap(page, f'.tile[data-id="{top_before}"]', 800)
    tap(page, '.sheet.in [data-act="laundry"]', 600); page.keyboard.press('Escape'); page.wait_for_timeout(500)
    tap(page, '[data-tab="closet"]', 600); tap(page, '[data-tab="today"]', 800)
    top_after = page.locator('.tile[data-slot="top"]').get_attribute('data-id')
    print('laundry changes today top:', top_before, '->', top_after, 'OK' if top_before != top_after else 'FAIL')
    # weather: change city
    tap(page, '[data-act="weather"]', 600)
    page.locator('#cityQ').fill('Bagh'); page.wait_for_timeout(900)
    shot(page, '80-weather')
    tap(page, '.sheet.in [data-act="pickCity"][data-i="1"]', 900)
    print('city now:', page.locator('.wx').inner_text())
    # theme: dark from profile
    tap(page, '[data-act="profile"]', 800)
    page.locator('[data-name]').fill('Mustafa'); page.wait_for_timeout(400)
    tap(page, '[data-act="themeSet"][data-v="dark"]', 400)
    print('theme:', state(page, "document.documentElement.getAttribute('data-theme')"))
    tap(page, '[data-act="themeSet"][data-v="auto"]', 400)
    # check for updates (same version on the server)
    page.locator('[data-act="checkUpdate"]').scroll_into_view_if_needed(); tap(page, '[data-act="checkUpdate"]', 1500)
    shot(page, '81-update'); print('update sheet:', page.locator('.sheet.in .upd h2').last.inner_text())
    page.keyboard.press('Escape'); page.wait_for_timeout(400)
    # backup and restore
    with page.expect_download() as dl:
        tap(page, '[data-act="backup"]', 1500)
    path = '/tmp/kashkha-backup.json'; dl.value.save_as(path)
    data = json.load(open(path))
    print('backup items:', len(data['items']), 'keys empty:', all(not data['settings']['ai'][k]['key'] for k in ('gemini', 'github', 'claude')), 'size KB:', os.path.getsize(path) // 1024)
    # erase, then restore
    tap(page, '[data-act="eraseAll"]', 700)
    for _ in range(2):
        for d in '2580': page.locator(f'.sheet.in [data-k="{d}"]').last.click(); page.wait_for_timeout(60)
        page.wait_for_timeout(800)
    tap(page, '.sheet.in [data-c="1"]', 1200)
    print('after erase items:', state(page, "document.querySelectorAll('.tile').length"), 'onboarding:', page.locator('text=Your closet,').count())
    tap(page, '[data-act="profile"]', 800)
    with page.expect_file_chooser() as fc:
        tap(page, '[data-act="restore"]', 200)    # PIN was erased with everything else
    fc.value.set_files(path); page.wait_for_timeout(600)
    tap(page, '.sheet.in [data-c="1"]', 1500)
    print('after restore toast:', page.locator('#toast').inner_text())
    tap(page, '[data-act="back"]', 1000)
    print('tiles after restore:', page.locator('.tile').count(), '| name kept:', page.locator('.hdr-t b').first.inner_text())
    shot(page, '82-restored')
    print('\n'.join(errs) or 'no errors')
    br.close()
srv.shutdown()
