import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv = start()
T = '/home/claude/testimg/'
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
def hide_toast(page): page.evaluate("document.querySelector('#toast').classList.remove('in')")
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(1000)
    tap(page, 'text=Try it with a sample closet', 1200)
    # connect Gemini from the link on the insight card
    tap(page, '[data-to="ai"]', 1200)
    page.locator('[data-key="gemini"]').fill('AIzaTESTKEY123'); page.wait_for_timeout(200)
    tap(page, '[data-act="aiTest"][data-p="gemini"]', 2500)
    hide_toast(page)
    page.locator('#ai').scroll_into_view_if_needed(); page.wait_for_timeout(300)
    shot(page, '60-ai-connected')
    tap(page, '[data-act="back"]', 300)
    page.wait_for_timeout(2500)
    shot(page, '61-today-ai')
    print('calls after today:', [c[0] for c in CALLS])
    # stylist with AI
    tap(page, '[data-tab="stylist"]', 600)
    page.locator('#chIn').fill('Dinner tonight, smart casual')
    tap(page, '[data-act="chSend"]', 2500)
    shot(page, '62-stylist-ai')
    # add from photos: 3 pieces in one photo
    with page.expect_file_chooser() as fc:
        tap(page, '[data-act="add"]', 500); tap(page, '.sheet.in [data-act="pickAdd"]', 100)
    fc.value.set_files(T + 'three.jpg'); page.wait_for_timeout(4000)
    shot(page, '63-review')
    sh = page.locator('.sheet.in').last
    sh.evaluate('e => e.scrollTop = 10000'); page.wait_for_timeout(300); shot(page, '63b-review-bottom')
    tap(page, '.sheet.in [data-act="rvSave"]', 2000)
    tap(page, '[data-tab="closet"]', 1000); hide_toast(page); shot(page, '64-closet-added')
    # paste a cut-out from the clipboard
    page.evaluate("""async () => { const b = await (await fetch('/../../testimg/cutout.png').catch(()=>null)); }""")
    data = base64.b64encode(open(T + 'cutout.png', 'rb').read()).decode()
    page.evaluate("""async (d) => { const bin = atob(d), a = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) a[i]=bin.charCodeAt(i);
        await navigator.clipboard.write([new ClipboardItem({'image/png': new Blob([a], {type:'image/png'})})]); }""", data)
    tap(page, '[data-act="add"]', 500); tap(page, '.sheet.in [data-act="pasteAdd"]', 3000)
    shot(page, '65-paste-review')
    tap(page, '.sheet.in [data-act="rvSave"]', 1500)
    # check before you buy: camera, then the library button
    tap(page, '[data-act="add"]', 500); tap(page, '.sheet.in [data-act="buyCheck"]', 1500)
    shot(page, '66-camera')
    with page.expect_file_chooser() as fc:
        tap(page, '.cam [data-c="lib"]', 100)
    fc.value.set_files(T + 'single.jpg'); page.wait_for_timeout(3500)
    shot(page, '67-buy')
    page.locator('.sheet.in').last.evaluate('e => e.scrollTop = 10000'); page.wait_for_timeout(300); shot(page, '67b-buy-bottom')
    page.keyboard.press('Escape'); page.wait_for_timeout(400)
    # shopping
    tap(page, '#gapBanner', 1500); shot(page, '70-shop-missing')
    tap(page, '[data-act="toList"]', 500)
    tap(page, '[data-act="shopTab"][data-v="deals"]', 500); tap(page, '[data-act="findDeals"]', 2500); hide_toast(page); shot(page, '71-shop-deals')
    tap(page, '[data-act="shopTab"][data-v="list"]', 500); shot(page, '72-shop-list')
    # Gemini full: switches to GitHub Models
    os.environ['GEMINI_429'] = 'all'
    tap(page, '[data-act="back"]', 400); tap(page, '[data-act="profile"]', 800)
    page.locator('#ai-github [data-act="aiOpen"]').count() and tap(page, '#ai-github [data-act="aiOpen"]', 400)
    page.locator('[data-key="github"]').fill('github_pat_TEST'); tap(page, '[data-act="aiTest"][data-p="github"]', 1500)
    tap(page, '[data-act="back"]', 300); tap(page, '[data-tab="stylist"]', 600)
    page.locator('#chIn').fill('Something for a family visit')
    tap(page, '[data-act="chSend"]', 2500)
    shot(page, '73-switched')
    tap(page, '.chat-h [data-act="profile"]', 1200); page.wait_for_timeout(400); shot(page, '74-meters')
    print('calls:', [c[0] for c in CALLS])
    print('\n'.join(errs) or 'no errors')
    br.close()
srv.shutdown()
