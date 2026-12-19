import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv = start()
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
ok = lambda name, cond: print(('OK   ' if cond else 'FAIL ') + name)
U = "import('./js/ai.js').then(m => ({g: m.usage('gemini'), l: m.usage('gemini-lite'), now: Date.now()}))"
RESET = "import('./js/store.js').then(m => { m.S.usage = {}; m.saveUsage(); })"
def chat(page, text):
    tap(page, '[data-tab="stylist"]', 700)
    page.locator('#chIn').fill(text); tap(page, '[data-act="chSend"]', 3000)
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    tap(page, 'text=Try it with a sample closet', 1200)
    page.wait_for_timeout(1500)
    ok('new deals dot on Today', page.locator('[data-act="shop"][data-tab="deals"] .dot').count() == 1)
    tap(page, '[data-act="shop"][data-tab="deals"]', 1500)
    ok('opens on Deals with 4 news cards', page.locator('.deal').count() == 4)
    ok('updated line shows', 'updated 2 h ago' in page.locator('.feedhead').inner_text())
    ok('news links for each brand', page.locator('a.row[href*="tbm=nws"]').count() == 4)
    shot(page, '99-deals')
    tap(page, '[data-act="back"]', 700)
    ok('dot gone after seeing them', page.locator('[data-act="shop"][data-tab="deals"] .dot').count() == 0)
    n = len(FEED_CALLS); tap(page, '[data-act="shop"][data-tab="deals"]', 900)
    ok('no download again within 20 minutes', len(FEED_CALLS) == n)
    tap(page, '[data-act="dealsRefresh"]', 1200)
    ok('Refresh downloads again', len(FEED_CALLS) == n + 1)
    tap(page, '[data-act="back"]', 600)

    # limits: Google says which one
    tap(page, '[data-to="ai"]', 900)
    page.locator('[data-key="gemini"]').fill('AIzaTESTKEY123'); tap(page, '[data-act="aiTest"][data-p="gemini"]', 2500)
    tap(page, '[data-act="back"]', 600)
    page.evaluate(RESET)
    os.environ['GEMINI_429'] = 'gemini-helium'; os.environ['GEMINI_429_KIND'] = 'minute'
    chat(page, 'Dinner tonight, smart casual')
    u = page.evaluate(U)
    ok('per minute: Helium rests about a minute', 0 < u['g']['fullUntil'] - u['now'] < 90e3)
    ok('per minute: Flash-Lite answered', CALLS[-1][0] == 'gemini:gemini-flash-lite-latest')
    page.evaluate(RESET); os.environ['GEMINI_429_KIND'] = 'day'
    chat(page, 'Something for work tomorrow')
    u = page.evaluate(U)
    ok('per day: Helium full until the reset', u['g']['fullUntil'] - u['now'] > 30 * 60e3 and u['g']['fullUntil'] == u['g']['resetAt'])
    page.evaluate(RESET); os.environ['GEMINI_429_KIND'] = 'zero'
    chat(page, 'A look for a visit')
    u = page.evaluate(U)
    ok('limit 0: told it is not in the free plan, not "full"', u['g']['errKind'] == 'model' and 'free plan' in u['g']['err'] and not u['g']['fullUntil'])
    tap(page, '[data-act="profile"]', 900); page.locator('#ai').scroll_into_view_if_needed(); page.wait_for_timeout(300)
    ok('pill says pick a model', 'Pick a model' in page.inner_text('body'))
    shot(page, '99b-limit0')
    tap(page, '[data-act="back"]', 500); tap(page, '[data-tab="today"]', 800)
    os.environ['GEMINI_429'] = ''; os.environ['GEMINI_429_KIND'] = 'day'

    # no helper yet: only the links, no error
    os.environ['DEALS_FEED'] = 'missing'
    page.evaluate("import('./js/store.js').then(m => { delete m.S.cache.feed; m.saveCache(); })")
    tap(page, '[data-act="shop"][data-tab="deals"]', 1500)
    ok('no helper: no news block, links still there', page.locator('.feedhead').count() == 0 and page.locator('a.row[href*="tbm=nws"]').count() == 4)
    ok('no helper: no error box', page.locator('.warnbox').count() == 0)
    shot(page, '99c-deals-nohelper')
    tap(page, '[data-act="back"]', 500); tap(page, '[data-tab="today"]', 800)

    # Claude connected: a paid web search button appears
    tap(page, '[data-act="profile"]', 900)
    if page.locator('#ai-claude [data-act="aiOpen"]').count(): tap(page, '#ai-claude [data-act="aiOpen"]', 400)
    page.locator('[data-key="claude"]').fill('sk-ant-TESTKEY'); tap(page, '[data-act="aiTest"][data-p="claude"]', 2000)
    tap(page, '[data-act="back"]', 600); tap(page, '[data-tab="today"]', 800)
    tap(page, '[data-act="shop"][data-tab="deals"]', 900)
    ok('Claude search button shows', page.locator('[data-act="findDeals"]').count() == 1)
    tap(page, '[data-act="findDeals"]', 2500)
    ok('searched with Claude web search', CALLS[-1][0] == 'claude' and 'web_search' in CALLS[-1][1])
    ok('Claude results listed', 'found by claude' in page.inner_text('body').lower())
    shot(page, '99d-claude')
    print('\n'.join(e for e in errs if '429' not in e and '404' not in e) or 'no errors')
    br.close()
srv.shutdown()
