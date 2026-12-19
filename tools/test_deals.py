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
    ok('opens on Deals with 5 news cards', page.locator('.deal').count() == 5)
    ok('updated line shows', 'updated 2 h ago' in page.locator('.feedhead').inner_text())
    ok('no more Google links', page.locator('a.row[href*="tbm=nws"]').count() == 0 and 'More sale news' not in page.inner_text('body'))
    heads = [h.lower() for h in page.locator('.h3').all_inner_texts()]
    ok('Egypt first, other countries last: ' + str(heads), heads[:1] == ['egypt'] and heads[-1] == 'other countries')
    shot(page, '99-deals')
    tap(page, '[data-act="dealB"][data-v="Zara"]', 400)
    ok('Zara filter', page.locator('.deal').count() == 2 and all('Zara' in t for t in page.locator('.deal b').all_inner_texts()))
    tap(page, '[data-act="dealC"][data-v="other"]', 400)
    ok('Zara in other countries: none', page.locator('.deal').count() == 0 and 'No Zara deals in other countries' in page.inner_text('body'))
    tap(page, '[data-act="dealB"][data-v=""]', 400)
    ok('other countries: the UAE deal', page.locator('.deal').count() == 1 and 'UAE' in page.locator('.deal').inner_text())
    tap(page, '[data-act="dealC"][data-v=""]', 400)
    tap(page, '[data-act="back"]', 700)
    ok('dot gone after seeing them', page.locator('[data-act="shop"][data-tab="deals"] .dot').count() == 0)
    n = len(FEED_CALLS); tap(page, '[data-act="shop"][data-tab="deals"]', 900)
    ok('no download again within 20 minutes', len(FEED_CALLS) == n)
    # Check now: first time asks for the GitHub key, then starts the check and loads the new list
    page.evaluate('window.__kPollMs = 300')
    tap(page, '[data-act="dealsCheck"]', 700)
    ok('setup sheet for the key', 'one-time setup' in page.locator('.sheet.in').last.inner_text() and 'target_name=myspending' in page.locator('.sheet.in a.link').first.get_attribute('href'))
    shot(page, '99e-key-setup')
    page.locator('#ghKeyIn').fill('nonsense'); tap(page, '[data-act="ghKeySave"]', 500)
    ok('wrong key refused', page.locator('.sheet.in').count() == 1)
    page.locator('#ghKeyIn').fill('github_pat_TESTKEY1234567890abcdefXYZ'); tap(page, '[data-act="ghKeySave"]', 3500)
    disp = [c for c in GH_CALLS if c[0] == 'POST']
    ok('check started with the key', len(disp) == 1 and disp[0][1].endswith('/actions/workflows/deals.yml/dispatches') and disp[0][2] == 'Bearer github_pat_TESTKEY1234567890abcdefXYZ')
    ok('new list read through the API', any('/contents/deals.json' in c[1] for c in GH_CALLS))
    ok('updated just now', 'updated just now' in page.locator('.feedhead').inner_text())
    bk = page.evaluate("import('./js/store.js').then(m => m.exportAll()).then(t => JSON.parse(t).settings.ghKey)")
    ok('key not in backups', bk == '')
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
    ok('per day: Helium full until the reset', u['g']['fullUntil'] > u['now'] and u['g']['fullUntil'] == u['g']['resetAt'])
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
    ok('no helper yet: says so, with Check now', 'No deals collected yet' in page.locator('.feedhead').inner_text() and page.locator('[data-act="dealsCheck"]').count() == 1)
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
