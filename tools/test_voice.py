"""Voice messages in the stylist chat: mic button, recording bar, WAV sent to Gemini, the words shown, cancel, limits."""
import sys, os, json, base64, struct; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv = start()
DARK = os.environ.get('DARK') == '1'
P = 'voice-dark-' if DARK else 'voice-'
def tap(page, sel, wait=500):
    loc = page.locator(sel); (loc.last if sel.startswith('.sheet') else loc.first).click(); page.wait_for_timeout(wait)
ok = lambda name, cond: print(('OK   ' if cond else 'FAIL ') + name)
toast = lambda page: page.locator('#toast').inner_text()
msgs = lambda page: page.evaluate("import('./js/store.js').then(m => m.S.chat.map(x => ({ role: x.role, text: x.text, voice: x.voice || 0 })))")
def gem_calls(): return [c for c in CALLS if c[0].startswith('gemini:')]
def wav_of(body):
    b = json.loads(body)
    for c in b['contents']:
        for part in c['parts']:
            d = part.get('inline_data')
            if d and d['mime_type'].startswith('audio/'): return d['mime_type'], base64.b64decode(d['data'])
    return None, b''

with sync_playwright() as p:
    br, ctx, page, errs = open_page(p, dark=DARK)
    page.goto('http://127.0.0.1:8765/'); page.wait_for_timeout(900)
    tap(page, 'text=Try it with a sample closet', 1200)
    tap(page, '[data-tab="stylist"]', 900)
    # the mic and send swap like a messaging app
    ok('mic shows when the box is empty', page.locator('[data-act="chMic"]').is_visible() and not page.locator('[data-act="chSend"]').is_visible())
    page.locator('#chIn').fill('Hello'); page.wait_for_timeout(150)
    ok('typing hides the mic and shows send', not page.locator('[data-act="chMic"]').is_visible() and page.locator('[data-act="chSend"]').is_visible())
    page.locator('#chIn').fill(''); page.wait_for_timeout(150)
    ok('empty box: mic again', page.locator('[data-act="chMic"]').is_visible())
    # no AI: a note, nothing recorded
    tap(page, '[data-act="chMic"]', 500)
    ok('no AI: says to set up Gemini, no recording: ' + toast(page), 'Gemini' in toast(page) and page.locator('.composer.rec').count() == 0)
    # only Claude: it can't hear
    page.evaluate("import('./js/store.js').then(m => { m.S.settings.ai.claude.key = 'sk-ant-TEST'; })")
    tap(page, '[data-act="chMic"]', 500)
    ok('only Claude: says Claude can’t hear audio: ' + toast(page), 'Claude can’t hear' in toast(page) and page.locator('.composer.rec').count() == 0)
    page.evaluate("import('./js/store.js').then(m => { m.S.settings.ai.claude.key = ''; })")
    # connect Gemini
    tap(page, '[data-act="profile"][data-to="ai"]', 1000)
    page.locator('[data-key="gemini"]').fill('AIzaTESTKEY123')
    tap(page, '[data-act="aiTest"][data-p="gemini"]', 2500)
    tap(page, '[data-act="back"]', 400); tap(page, '[data-tab="stylist"]', 800)

    # record about 2.5 seconds, then send
    n0 = len(gem_calls()); m0 = len(msgs(page))
    tap(page, '[data-act="chMic"]', 2500)
    ok('recording bar shows', page.locator('.composer.rec').count() == 1 and page.locator('.recdot').is_visible())
    ok('timer counts: ' + page.locator('#recT').inner_text(), page.locator('#recT').inner_text() in ('0:02', '0:03'))
    hs = page.evaluate("[...document.querySelectorAll('#recW i')].map(b => parseFloat(b.style.height) || 4)")
    ok('bars move with the sound: max %.1fpx' % max(hs), max(hs) > 6)
    shot(page, P + '1-recording')
    # the screen redraws while you speak: the recording carries on
    page.evaluate("import('./js/app.js').then(m => m.app.render({ same: true }))"); page.wait_for_timeout(600)
    ok('redraw keeps the recording bar', page.locator('.composer.rec').count() == 1 and page.locator('#recT').inner_text() in ('0:03', '0:04'))
    tap(page, '[data-act="recSend"]', 250)
    ok('voice bubble while Kash listens: ' + page.locator('.msg.me').last.inner_text(), 'Voice message · 0:0' in page.locator('.msg.me').last.inner_text())
    shot(page, P + '2-sent')
    page.wait_for_timeout(2200)
    calls = gem_calls()[n0:]
    ok('one Gemini request for the voice message: ' + str([c[0] for c in calls]), len(calls) == 1)
    mime, wav = wav_of(calls[-1][1]) if calls else (None, b'')
    ok('sent as WAV: ' + str(mime), mime == 'audio/wav' and wav[:4] == b'RIFF' and wav[8:12] == b'WAVE')
    if len(wav) > 44:
        ch, rate = struct.unpack('<HI', wav[22:28]); n = struct.unpack('<I', wav[40:44])[0]
        secs = n / 2 / rate
        ok('16 kHz mono, %.1f s long' % secs, ch == 1 and rate == 16000 and 2.0 < secs < 5.5)
        import array; a = array.array('h', wav[44:44 + n]); peak = max(abs(x) for x in a)
        ok('the WAV has sound in it (peak %d)' % peak, peak > 500)
    ok('the AI is asked to write what it heard', calls and '\\"heard\\"' in calls[-1][1] and 'voice recording' in calls[-1][1])
    me = [m for m in msgs(page) if m['role'] == 'me'][-1]
    ok('your words are saved with the voice message: ' + me['text'], me['text'] == 'شنو ألبس للعشاء الليلة؟' and me['voice'] > 2)
    b = page.locator('.msg.me').last
    ok('bubble shows the words, right to left: ' + b.inner_text(), 'شنو ألبس' in b.inner_text() and b.evaluate("e => getComputedStyle(e).direction") == 'rtl')
    ok('Kash answered with a look', page.locator('.clook').count() >= 1 and len(msgs(page)) == m0 + 2)
    shot(page, P + '3-answered')

    # cancel: nothing sent
    n0 = len(gem_calls()); m0 = len(msgs(page))
    tap(page, '[data-act="chMic"]', 1200); tap(page, '[data-act="recCancel"]', 800)
    ok('cancel: no message, no request, box back', len(gem_calls()) == n0 and len(msgs(page)) == m0 and page.locator('#chIn').count() == 1)
    # too short
    tap(page, '[data-act="chMic"]', 300); tap(page, '[data-act="recSend"]', 700)
    ok('too short: a note, nothing sent: ' + toast(page), 'Too short' in toast(page) and len(gem_calls()) == n0 and len(msgs(page)) == m0)
    # leaving the chat while recording stops it
    page.evaluate("(() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__streams = []; navigator.mediaDevices.getUserMedia = c => g(c).then(s => { window.__streams.push(s); return s; }); })()")
    tap(page, '[data-act="chMic"]', 1000)
    live = page.evaluate("window.__streams.at(-1).getAudioTracks()[0].readyState")
    tap(page, '[data-tab="closet"]', 900)
    ended = page.evaluate("window.__streams.at(-1).getAudioTracks()[0].readyState")
    tap(page, '[data-tab="stylist"]', 800)
    ok('left the chat: microphone off (%s → %s), nothing sent' % (live, ended), live == 'live' and ended == 'ended' and page.locator('.composer.rec').count() == 0 and len(gem_calls()) == n0 and len(msgs(page)) == m0)
    # a minute at most: it sends by itself
    tap(page, '[data-act="chMic"]', 1200)
    page.evaluate("(() => { const r = Date.now.bind(Date); window.__now = r; Date.now = () => r() + 61000; })()")
    page.wait_for_timeout(700)
    page.evaluate("Date.now = window.__now")
    page.wait_for_timeout(2200)
    ok('after a minute it sends by itself, microphone off', len(gem_calls()) == n0 + 1 and len(msgs(page)) == m0 + 2 and page.evaluate("window.__streams.at(-1).getAudioTracks()[0].readyState") == 'ended')
    # typed messages still work as before
    n0 = len(gem_calls())
    page.locator('#chIn').fill('Dinner tonight, smart casual'); tap(page, '[data-act="chSend"]', 2500)
    tc = gem_calls()[n0:]
    ok('typed message: one request, no audio', len(tc) == 1 and '"mime_type": "audio/' not in tc[-1][1] and '\\"heard\\"' not in tc[-1][1])
    # microphone not allowed
    page.evaluate("(() => { navigator.mediaDevices.__gum = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); })()")
    tap(page, '[data-act="chMic"]', 600)
    ok('mic not allowed: says how to allow it: ' + toast(page), 'Allow the microphone' in toast(page) and page.locator('.composer.rec').count() == 0)
    page.evaluate("(() => { navigator.mediaDevices.getUserMedia = navigator.mediaDevices.__gum; })()")
    # Gemini full: the voice message stays, the error shows, Claude is not tried
    page.evaluate("import('./js/store.js').then(m => { m.S.settings.ai.claude.key = 'sk-ant-TEST'; })")
    os.environ['GEMINI_429'] = 'all'
    nc = len(CALLS)
    tap(page, '[data-act="chMic"]', 1500); tap(page, '[data-act="recSend"]', 2500)
    os.environ['GEMINI_429'] = ''
    who = [c[0] for c in CALLS[nc:]]
    ok('Gemini full: Claude not asked to hear: ' + str(who), 'claude' not in who and any(w.startswith('gemini') for w in who))
    ok('the error shows in the chat', page.locator('.msg.ai.err').count() >= 1)
    page.evaluate("import('./js/store.js').then(m => { m.S.settings.ai.claude.key = ''; })")
    shot(page, P + '4-after')
    bad = [e for e in errs if 'GPU stall' not in e and '429' not in e and 'Failed to load resource' not in e]
    ok('no errors: ' + str(bad[:3]), not bad)
    br.close()
srv.shutdown()
