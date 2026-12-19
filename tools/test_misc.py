import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv = start()
T = '/home/claude/testimg/'
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
def hide_toast(page): page.evaluate("document.querySelector('#toast').classList.remove('in')")
def esc(page): page.keyboard.press('Escape'); page.wait_for_timeout(450)
ok = lambda name, cond: print(('OK   ' if cond else 'FAIL ') + name)
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.route(re.compile(r'.*/sw\.js\?check=.*'), lambda r, q: r.fulfill(status=200, body="const VERSION = '9.9.9';\nconst RELEASED = '2026-12-20';\nconst NOTES = 'Faster looks|New colours';", headers={'Content-Type': 'text/javascript'}))
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    tap(page, 'text=Try it with a sample closet', 1200); hide_toast(page)
    # add a photo without AI: one piece, guessed type, edit with More details, toggle background
    with page.expect_file_chooser() as fc:
        tap(page, '[data-act="add"]', 400); tap(page, '.sheet.in [data-act="pickAdd"]', 100)
    fc.value.set_files(T + 'single.jpg'); page.wait_for_timeout(2500)
    shot(page, '90-noai-review')
    ok('no-AI review shows a guessed type note', page.locator('.sheet.in').last.inner_text().find('Kashkha guessed') >= 0)
    tap(page, '.sheet.in [data-act="rvBg"]', 700); ok('background toggle shows original', page.locator('.sheet.in .bgr').last.inner_text() == 'Remove background')
    tap(page, '.sheet.in [data-act="rvBg"]', 700)
    tap(page, '.sheet.in [data-act="rvEdit"]', 600)
    tap(page, '.sheet.in [data-act="edSub"][data-v="knit"]', 300)
    tap(page, '.sheet.in [data-act="edColor"][data-v="orange"]', 300)
    page.locator('.sheet.in [name=name]').last.fill('Rust knit')
    tap(page, '.sheet.in [data-act="rvEditDone"]', 600)
    ok('review got edits', page.locator('.sheet.in .nm').last.input_value() == 'Rust knit')
    tap(page, '.sheet.in [data-act="rvSave"]', 1500)
    tap(page, '[data-tab="closet"]', 800)
    ok('closet has 18 pieces', '18 pieces' in page.locator('.hdr-t b').first.inner_text())
    # closet filters and sort
    tap(page, '[data-act="closetF"][data-f="top"]', 400); ok('tops filter', page.locator('.pt').count() == 7)
    tap(page, '[data-act="closetSort"]', 300); tap(page, '[data-act="closetF"][data-f="all"]', 300)
    # item: delete the new piece
    tap(page, '.pt:has-text("Rust knit")', 700); tap(page, '.sheet.in [data-act="deleteItem"]', 400); tap(page, '.sheet.in [data-c="1"]', 900)
    ok('deleted', '17 pieces' in page.locator('.hdr-t b').first.inner_text())
    # looks: colour filter, thumbs down, share
    tap(page, '[data-tab="looks"]', 900)
    n0 = page.locator('.toolbar .count').inner_text()
    tap(page, '[data-act="lkColor"]', 500); tap(page, '.sheet.in [data-act="lkPickColor"][data-v="olive"]', 600)
    ok('colour filter: ' + n0 + ' -> ' + page.locator('.toolbar .count').inner_text(), page.locator('.toolbar .count').inner_text() != n0)
    shot(page, '91-looks-colour')
    tap(page, '.lk', 800)
    with page.expect_download() as dl:
        tap(page, '.sheet.in [data-act="lkShare"]', 1500)
    ok('share made a picture', dl.value.suggested_filename == 'kashkha-look.jpg'); dl.value.save_as('/tmp/look.jpg')
    tap(page, '.sheet.in [data-act="lkRate"]', 800); ok('thumbs down toast', 'fewer looks' in page.locator('#toast').inner_text())
    # try on: me with a photo, share (download fallback), then add a result
    tap(page, '.lk', 800); tap(page, '.sheet.in [data-act="tryOn"]', 600); tap(page, '.sheet.in [data-act="tryMode"][data-v="me"]', 500)
    with page.expect_file_chooser() as fc:
        tap(page, '.sheet.in [data-act="tryPhoto"]', 100)
    fc.value.set_files(T + 'single.jpg'); page.wait_for_timeout(1200)
    shot(page, '92-tryon-me-ready')
    with page.expect_download() as dl:
        tap(page, '.sheet.in [data-act="tryShare"]', 1500)
    page.wait_for_timeout(800)
    with page.expect_file_chooser() as fc:
        tap(page, '.sheet.in [data-act="tryResult"]', 100)
    fc.value.set_files(T + 'three.jpg'); page.wait_for_timeout(1500)
    ok('try-on result kept on the look', page.locator('.sheet.in img[alt="You in this look"]').count() == 1)
    shot(page, '93-look-with-tryon')
    esc(page)
    # stylist: attach a photo without AI
    tap(page, '[data-tab="stylist"]', 700)
    with page.expect_file_chooser() as fc:
        tap(page, '[data-act="chAttach"]', 100)
    fc.value.set_files(T + 'single.jpg'); page.wait_for_timeout(900)
    page.locator('#chIn').fill('Does this go with my clothes?'); tap(page, '[data-act="chSend"]', 1200)
    shot(page, '94-chat-photo')
    ok('photo message shown', page.locator('.msg.me img').count() >= 1)
    tap(page, '.qchips [data-t="Other shoes"]', 1000)
    tap(page, '[data-act="chSave"]', 500); tap(page, '[data-act="chWear"]', 600)
    # shopping list with Enter
    tap(page, '[data-tab="closet"]', 800); tap(page, '#gapBanner', 1200); tap(page, '[data-act="shopTab"][data-v="list"]', 400)
    page.locator('#listIn').fill('Brown belt'); page.keyboard.press('Enter'); page.wait_for_timeout(400)
    tap(page, '[data-act="listDone"]', 300); tap(page, '[data-act="listClear"]', 300)
    ok('list cleared', page.locator('.empty').count() == 1)
    tap(page, '[data-act="back"]', 400)
    # profile: AI order and removal, style chips, update available
    tap(page, '[data-act="profile"]', 700)
    tap(page, '[data-act="aiDown"][data-p="gemini"]', 300)
    ok('order changed', page.locator('.ai-card').first.get_attribute('id') == 'ai-claude')
    tap(page, '[data-act="vibe"][data-v="Minimal"]', 300); tap(page, '[data-act="likeC"][data-v="navy"]', 300); tap(page, '[data-act="avoidC"][data-v="navy"]', 300)
    page.locator('[data-act="checkUpdate"]').scroll_into_view_if_needed(); tap(page, '[data-act="checkUpdate"]', 1400)
    shot(page, '95-update-available')
    ok('update offered', page.locator('.sheet.in .upd h2').last.inner_text() == 'Update available')
    print('\n'.join(e for e in errs if '404' not in e) or 'no errors')
    br.close()
srv.shutdown()
