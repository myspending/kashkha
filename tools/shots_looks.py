"""Screenshots of every look, light and dark: Today, Closet, Deals, Profile › Appearance."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
OUT = '/home/claude/looks'
srv = start()
SET = "([look, theme]) => import('./js/store.js').then(s => import('./js/app.js').then(a => { s.S.settings.look = look; s.S.settings.theme = theme; s.saveSettings(); a.applyTheme(); a.app.render({ same: true }); }))"
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    page.get_by_text('Try it with a sample closet').click(); page.wait_for_timeout(1800)
    page.evaluate("document.querySelector('#toast') && document.querySelector('#toast').classList.remove('in')")
    screens = sys.argv[1].split(',') if len(sys.argv) > 1 else ['today', 'closet', 'deals', 'profile']
    for look in ['bento', 'glass', 'noir', 'editorial']:
        for theme in ['light', 'dark']:
            page.evaluate(SET, [look, theme]); page.wait_for_timeout(300)
            for sc in screens:
                if sc == 'today':
                    page.locator('[data-tab="today"]').first.click(); page.wait_for_timeout(900); page.evaluate('scrollTo(0,0)'); page.wait_for_timeout(300)
                elif sc == 'closet':
                    page.locator('[data-tab="closet"]').first.click(); page.wait_for_timeout(900); page.evaluate('scrollTo(0,0)')
                elif sc == 'looks':
                    page.locator('[data-tab="looks"]').first.click(); page.wait_for_timeout(1200); page.evaluate('scrollTo(0,0)')
                elif sc == 'deals':
                    page.locator('[data-tab="today"]').first.click(); page.wait_for_timeout(600)
                    page.locator('[data-act="shop"][data-tab="deals"]').first.click(); page.wait_for_timeout(1200); page.evaluate('scrollTo(0, 380)')
                elif sc == 'profile':
                    page.locator('[data-tab="today"]').first.click(); page.wait_for_timeout(600)
                    page.locator('[data-act="profile"].logo').first.click(); page.wait_for_timeout(900)
                    page.evaluate("[...document.querySelectorAll('.h3, h2, .sec-h')].find(e => /Appearance/i.test(e.textContent)).scrollIntoView({block: 'start'}); scrollBy(0, -16)"); page.wait_for_timeout(400)
                page.evaluate("document.querySelector('#toast') && document.querySelector('#toast').classList.remove('in')")
                page.screenshot(path=f'{OUT}/{look}-{theme}-{sc}.png')
                if sc in ('deals', 'profile'): page.locator('[data-act="back"]').first.click(); page.wait_for_timeout(500)
    print('\n'.join(e for e in errs if '404' not in e and '429' not in e) or 'no errors')
    br.close()
srv.shutdown()
