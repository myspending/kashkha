"""Screenshots of the main screens in the current look, light and dark: python3 tools/shots_all.py OUTDIR [look] [screens]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/shots-all'
LOOK = sys.argv[2] if len(sys.argv) > 2 else 'lilac'
SCREENS = sys.argv[3].split(',') if len(sys.argv) > 3 else ['today', 'today2', 'closet', 'looks', 'look', 'add', 'profile', 'stylist']
os.makedirs(OUT, exist_ok=True)
SET = "([look, theme]) => import('./js/store.js').then(s => import('./js/app.js').then(a => { s.S.settings.look = look; s.S.settings.theme = theme; s.saveSettings(); a.applyTheme(); a.app.render({ same: true }); }))"
HIDE = "document.querySelector('#toast') && document.querySelector('#toast').classList.remove('in')"
srv = start()
with sync_playwright() as p:
    br, ctx, page, errs = open_page(p)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    page.get_by_text('Try it with a sample closet').click(); page.wait_for_timeout(1800)
    for theme in ['light', 'dark']:
        page.evaluate(SET, [LOOK, theme]); page.wait_for_timeout(300)
        for sc in SCREENS:
            page.evaluate("document.querySelectorAll('.sheet').length && import('./js/util.js').then(u => u.closeAll())"); page.wait_for_timeout(400)
            if sc in ('today', 'today2'):
                page.locator('[data-tab="today"]').first.click(); page.wait_for_timeout(900)
                page.evaluate('scrollTo(0,0)' if sc == 'today' else 'scrollTo(0, document.body.scrollHeight)'); page.wait_for_timeout(400)
            elif sc == 'closet':
                page.locator('[data-tab="closet"]').first.click(); page.wait_for_timeout(900); page.evaluate('scrollTo(0,0)')
            elif sc == 'looks':
                page.locator('[data-tab="looks"]').first.click(); page.wait_for_timeout(1400); page.evaluate('scrollTo(0,0)')
            elif sc == 'look':
                page.locator('[data-tab="looks"]').first.click(); page.wait_for_timeout(1200)
                page.locator('.lk').first.click(); page.wait_for_timeout(1000)
            elif sc == 'add':
                page.locator('[data-act="add"]').first.click(); page.wait_for_timeout(800)
            elif sc == 'profile':
                page.locator('[data-tab="today"]').first.click(); page.wait_for_timeout(600)
                page.locator('[data-act="profile"].logo').first.click(); page.wait_for_timeout(900)
            elif sc == 'stylist':
                page.locator('[data-tab="stylist"]').first.click(); page.wait_for_timeout(900)
            page.evaluate(HIDE); page.wait_for_timeout(150)
            page.screenshot(path=f'{OUT}/{theme}-{sc}.png')
            if sc == 'profile': page.locator('[data-act="back"]').first.click(); page.wait_for_timeout(500)
    print('\n'.join(e for e in errs if '404' not in e and '429' not in e) or 'no errors')
    br.close()
srv.shutdown()
