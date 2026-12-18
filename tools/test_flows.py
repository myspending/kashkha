import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
DARK = '--dark' in sys.argv
P = 'd-' if DARK else ''
srv = start()
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p, dark=DARK)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(1200)
    tap(page, 'text=Try it with a sample closet', 1500)
    page.evaluate("document.querySelector('#toast').classList.remove('in')")
    shot(page, P + '10-today-full', full=True)
    # swap the top, shuffle
    tap(page, '.tile[data-slot="top"] .swap', 600); shot(page, P + '11-swap')
    tap(page, '[data-act="shuffle"]', 700)
    tap(page, '[data-act="wear"]', 700); shot(page, P + '12-worn')
    tap(page, '[data-act="heartToday"]', 600)
    # item sheet
    tap(page, '.tile[data-slot="bottom"]', 900); shot(page, P + '13-item')
    tap(page, '.sheet.in [data-act="editItem"]', 700); shot(page, P + '14-edit')
    tap(page, '.sheet.in [data-act="closeSheet"]', 400); tap(page, '.sheet.in [data-act="closeSheet"]', 400)
    # closet
    tap(page, '[data-tab="closet"]', 1200); shot(page, P + '20-closet', full=True)
    # looks
    tap(page, '[data-tab="looks"]', 1200); shot(page, P + '30-looks', full=False)
    tap(page, '.lk', 900); shot(page, P + '31-look-sheet')
    tap(page, '.sheet.in [data-act="tryOn"]', 900); shot(page, P + '32-tryon-model')
    tap(page, '.sheet.in [data-act="tryMode"][data-v="me"]', 600); shot(page, P + '33-tryon-me')
    page.keyboard.press('Escape'); page.wait_for_timeout(400); page.keyboard.press('Escape'); page.wait_for_timeout(400)
    tap(page, '[data-act="lkSeg"][data-v="saved"]', 600); shot(page, P + '34-saved')
    tap(page, '[data-act="lkSeg"][data-v="worn"]', 600); shot(page, P + '35-worn')
    # stylist without AI
    tap(page, '[data-tab="stylist"]', 900); shot(page, P + '40-stylist-noai')
    tap(page, '.qchips [data-t="Warmer"]', 1200); shot(page, P + '41-stylist-warmer')
    # profile
    tap(page, '[data-act="profile"]', 900); shot(page, P + '50-profile', full=True)
    print('\n'.join(errs) or 'no errors')
    br.close()
srv.shutdown()
