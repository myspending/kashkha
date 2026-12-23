"""Test harness: serves the app, fakes the internet (weather + the three AIs), iPhone-size Chrome."""
import json, os, re, sys, time, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from serve import start
from playwright.sync_api import sync_playwright

SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'shots')
os.makedirs(SHOTS, exist_ok=True)
CALLS = []

def wx(route, req):
    if 'geocoding' in req.url:
        body = {'results': [{'name': 'Cairo', 'country': 'Egypt', 'admin1': 'Cairo', 'latitude': 30.06, 'longitude': 31.25},
                            {'name': 'Baghdad', 'country': 'Iraq', 'admin1': 'Baghdad', 'latitude': 33.34, 'longitude': 44.4}]}
    else:
        body = {'current': {'temperature_2m': 21.4, 'apparent_temperature': 20.2, 'weather_code': 1, 'is_day': 1},
                'daily': {'temperature_2m_max': [23.1, 22.0], 'temperature_2m_min': [13.2, 12.5], 'weather_code': [1, 2], 'precipitation_probability_max': [0, 10]}}
    route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps(body))

def judge_answer(text):
    """Fake Gemini for the deal-news check: keeps headlines about a sale, names the brands it sees."""
    def prompt(o):
        if isinstance(o, str): return o if 'Headlines:\n' in o else ''
        if isinstance(o, dict): o = list(o.values())
        if isinstance(o, list):
            for v in o:
                r = prompt(v)
                if r: return r
        return ''
    try: p = prompt(json.loads(text))
    except ValueError: p = ''
    lines = [json.loads(l) for l in p.split('Headlines:\n', 1)[-1].split('\n') if l.strip().startswith('{')]
    deals = []
    for l in lines:
        t = l['t']
        if any(w in t.lower() for w in ('sale', 'offers', 'discount', 'تخفيضات')) and 'not a deal' not in t:
            deals.append({'i': l['i'], 'brands': [b for b in ['Zara', 'LC Waikiki', 'H&M', 'Nike', 'Bershka', 'Pull&Bear'] if b in t],
                          'country': l.get('c') or 'Egypt', 'title': t[:60], 'discount': '', 'ends': ''})
    return {'deals': deals}

PHOTO_ANSWERS, PAIR_ANSWERS = [], []      # tests: what the fake AI sees in the next photo / the next two photos, in order
def answer_for(text, has_image, search):
    if 'catalogue clothes' in text or 'every separate clothing item' in text or 'the main clothing item' in text:
        if 'back_box_2d' in text:
            return PAIR_ANSWERS.pop(0) if PAIR_ANSWERS else {'items': [{'photo': 1, 'box_2d': [60, 60, 940, 940], 'back_box_2d': [60, 60, 940, 940], 'name': 'Olive overshirt', 'type': 'outer', 'sub': 'overshirt', 'color': 'olive', 'pattern': 'solid', 'formality': 3, 'warmth': 3, 'side': 'front'}]}
        if PHOTO_ANSWERS: return PHOTO_ANSWERS.pop(0)
        if 'the main clothing item' in text:
            return {'items': [{'box_2d': [80, 120, 920, 880], 'name': 'Rust knit', 'type': 'top', 'sub': 'knit', 'color': 'orange', 'pattern': 'textured', 'formality': 3, 'warmth': 4}]}
        return {'items': [
            {'box_2d': [60, 40, 560, 470], 'name': 'Burgundy polo', 'type': 'top', 'sub': 'polo', 'color': 'burgundy', 'pattern': 'solid', 'formality': 2, 'warmth': 1},
            {'box_2d': [80, 540, 940, 960], 'name': 'Khaki chinos', 'type': 'bottom', 'sub': 'chinos', 'color': 'khaki', 'pattern': 'solid', 'formality': 3, 'warmth': 2},
            {'box_2d': [640, 60, 930, 460], 'name': 'Tan suede boots', 'type': 'shoes', 'sub': 'boots', 'color': 'tan', 'pattern': 'textured', 'formality': 3, 'warmth': 4}]}
    if 'outfit options made from my closet' in text:
        return {'picks': [{'n': 2, 'name': 'Quiet navy', 'why': 'Navy over white is crisp, and the loafers lift it for the office. Good for 23° with a cool evening.'},
                          {'n': 1, 'name': 'Olive easy', 'why': 'Olive and white feel relaxed but put together.'},
                          {'n': 3, 'name': 'Denim day', 'why': 'Light denim over black is simple contrast.'}]}
    if 'personal stylist inside the Kashkha app' in text:
        return {'reply': 'For dinner, go smart casual: the navy blazer over the white shirt, beige chinos and brown loafers. Clean, warm enough for 13° later.',
                'look': {'items': [2, 7, 11, 15, 17], 'name': 'Dinner navy', 'why': 'Navy and beige is a classic evening pair.'},
                'chips': ['Something more relaxed', 'Without the blazer']}
    if 'pick only real, current sales' in text:
        return judge_answer(text)
    if search or 'Search for sales' in text:
        return {'deals': [{'brand': 'Zara', 'country': 'Egypt', 'title': 'Winter sale on selected items', 'discount': 'up to 50%', 'ends': '31 Dec', 'url': 'https://www.zara.com/eg/'},
                          {'brand': 'H&M', 'country': 'UAE', 'title': 'Members get extra 20% off', 'discount': '20%', 'ends': '', 'url': 'https://ae.hm.com/'}]}
    if 'Reply with the word OK' in text:
        return 'OK'
    return {'reply': 'Hello'}

def google_429(model, kind):
    """The 429 answers Google really sends: over the daily or per-minute limit, or "limit: 0" (not in the free plan)."""
    quota = {'day': ('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '20'), 'minute': ('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '5'),
             'zero': ('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '0')}[kind]
    return {'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED',
                      'message': 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: '
                                 'https://ai.google.dev/gemini-api/docs/rate-limits.\n* Quota exceeded for metric: generativelanguage.googleapis.com/'
                                 f'generate_content_free_tier_requests, limit: {quota[1]}, model: {model}\nPlease retry in 41.2s.',
                      'details': [{'@type': 'type.googleapis.com/google.rpc.QuotaFailure', 'violations': [{'quotaMetric': 'generativelanguage.googleapis.com/generate_content_free_tier_requests',
                                   'quotaId': quota[0], 'quotaDimensions': {'location': 'global', 'model': model}, 'quotaValue': quota[1]}]},
                                  {'@type': 'type.googleapis.com/google.rpc.RetryInfo', 'retryDelay': '41s'}]}}

# sample deal news, as the helper on GitHub writes it (made up for tests)
def sample_feed():
    t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - 2 * 3600))
    d = lambda n: time.strftime('%Y-%m-%d', time.gmtime(time.time() - n * 86400))
    it = lambda i, b, c, title, disc, src, n, ends='': {'id': 'S%02d' % i, 'brands': b, 'country': c, 'title': title, 'orig': ' & '.join(b) + (' ' if b else '') + title, 'discount': disc, 'ends': ends,
                                                       'url': 'https://news.google.com/rss/articles/SAMPLE%02d' % i, 'source': src, 'date': d(n), 'ai': True}
    return {'v': 1, 'updated': t, 'every': 6, 'items': [
        it(1, ['Zara'], 'Egypt', 'Winter sale on most of the store', 'up to 50%', 'Sample News', 1, '31 Dec'),
        it(2, ['LC Waikiki'], 'Egypt', 'New Year offers on jackets and knitwear', '30%', 'Sample Daily', 2),
        it(3, ['H&M'], 'UAE', 'Member sale in Dubai stores', 'up to 60%', 'Sample Gulf', 1),
        it(4, [], 'Egypt', 'Mall winter sale weekend in Cairo', '', 'Sample Cairo', 3),
        it(5, ['Nike'], 'Iraq', 'Sportswear discount in Baghdad', '20%', 'Sample Iraq', 4),
        it(6, ['Bershka', 'Pull&Bear'], 'Egypt', 'End of season sale starts', 'up to 40%', 'Sample News', 5),
        it(7, ['Zara'], 'Egypt', 'reports record profit, not a deal', '', 'Sample Business', 2),
        {'id': 'BAD', 'title': 'no link', 'url': 'javascript:alert(1)'}], 'skip': []}

GH_CALLS = []
def github_api(route, req):
    """Fake GitHub API: start the deals check, its run (done at once), and the new deals.json."""
    h = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, X-GitHub-Api-Version',
         'Access-Control-Allow-Methods': 'GET, POST', 'Content-Type': 'application/json'}
    if req.method == 'OPTIONS': route.fulfill(status=204, headers=h); return
    GH_CALLS.append((req.method, req.url.split('api.github.com')[1], req.headers.get('authorization', '')))
    if req.method == 'POST' and req.url.endswith('/dispatches'): route.fulfill(status=204, headers=h); return
    if req.url.endswith('/user'): route.fulfill(status=200, headers=h, body=json.dumps({'login': 'myspending'})); return
    if req.url.endswith('/actions/workflows/deals.yml'): route.fulfill(status=200, headers=h, body=json.dumps({'name': 'Deals', 'state': 'active'})); return
    if '/runs' in req.url:
        t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        route.fulfill(status=200, headers=h, body=json.dumps({'workflow_runs': [{'created_at': t, 'status': 'completed', 'conclusion': 'success'}]})); return
    if '/contents/deals.json' in req.url:
        if os.environ.get('DEALS_FEED') == 'missing': route.fulfill(status=404, headers=h, body='{"message": "Not Found"}'); return
        d = sample_feed(); d['updated'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        route.fulfill(status=200, headers=h, body=json.dumps(d)); return
    route.fulfill(status=404, headers=h, body='{}')

FEED_CALLS = []
def deals_feed(route, req):
    FEED_CALLS.append(req.url)
    mode = os.environ.get('DEALS_FEED', 'sample')
    h = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
    if mode == 'missing': route.fulfill(status=404, headers=h, body='404: Not Found'); return
    body = open(mode, encoding='utf-8').read() if os.path.exists(mode) else json.dumps(sample_feed())
    route.fulfill(status=200, headers=h, body=body)

def gemini(route, req):
    if req.method == 'OPTIONS':
        route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, GET'}); return
    if req.method == 'GET':
        names = ['gemini-helium', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-3.5-flash-lite', 'gemini-flash-latest',
                 'gemini-flash-lite-latest', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-nano-banana-3', 'gemini-embedding-2']
        body = {'models': [{'name': 'models/' + n, 'supportedGenerationMethods': ['embedContent'] if 'embedding' in n else ['generateContent']} for n in names]}
        route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps(body)); return
    b = json.loads(req.post_data or '{}')
    text = json.dumps(b)
    model = re.search(r'/models/([^:]+):', req.url).group(1)
    CALLS.append(('gemini:' + model, text))
    if os.environ.get('GEMINI_SLOW') == model:
        time.sleep(5)
        try: route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*'}, body='{}')
        except Exception: pass
        return
    full = os.environ.get('GEMINI_429', '')
    if full == 'all' or (full and full == model):
        route.fulfill(status=429, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps(google_429(model, os.environ.get('GEMINI_429_KIND', 'day')))); return
    has_img = '"mime_type": "image/' in text
    ans = answer_for(text, has_img, 'google_search' in text)
    if isinstance(ans, dict) and '"mime_type": "audio/' in text and 'personal stylist inside the Kashkha app' in text:
        ans = {**ans, 'heard': 'شنو ألبس للعشاء الليلة؟'}
    out = ans if isinstance(ans, str) else json.dumps(ans)
    body = {'candidates': [{'content': {'parts': [{'text': out}], 'role': 'model'}, 'finishReason': 'STOP',
                            'groundingMetadata': {'groundingChunks': [{'web': {'uri': 'https://example.com/zara-sale', 'title': 'zara.com'}}]} if 'google_search' in text else {}}]}
    time.sleep(0.6)
    route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps(body))

def github(route, req):
    if req.method == 'OPTIONS':
        route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}); return
    text = req.post_data or ''
    CALLS.append(('github', text[:300]))
    ans = answer_for(text, 'image_url' in text, False)
    out = ans if isinstance(ans, str) else json.dumps(ans)
    route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps({'choices': [{'message': {'role': 'assistant', 'content': out}}]}))

def claude(route, req):
    if req.method == 'OPTIONS':
        route.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST'}); return
    text = req.post_data or ''
    CALLS.append(('claude', text[:300] + (' [web_search]' if 'web_search' in text else '')))
    ans = answer_for(text, '"image"' in text, 'web_search' in text)
    out = ans if isinstance(ans, str) else json.dumps(ans)
    route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps({'content': [{'type': 'text', 'text': out}]}))

def open_page(p, dark=False, w=390, h=844):
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--font-render-hinting=none', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
    ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=3, is_mobile=True, has_touch=True,
                         color_scheme='dark' if dark else 'light', locale='en-US', timezone_id='Africa/Cairo',
                         user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
    ctx.grant_permissions(['clipboard-read', 'clipboard-write', 'camera', 'microphone'], origin='http://127.0.0.1:8765')
    ctx.route(re.compile(r'https://(api|geocoding-api)\.open-meteo\.com/.*'), wx)
    ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), gemini)
    ctx.route(re.compile(r'https://models\.github\.ai/.*'), github)
    ctx.route(re.compile(r'https://api\.anthropic\.com/.*'), claude)
    ctx.route(re.compile(r'https://(www\.)?(google|gemini)\.com.*'), lambda r, q: r.fulfill(status=200, body='ok'))
    ctx.route(re.compile(r'https://raw\.githubusercontent\.com/.*/deals/deals\.json.*'), deals_feed)
    ctx.route(re.compile(r'https://api\.github\.com/.*'), github_api)
    page = ctx.new_page()
    errs = []
    page.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning') and 'GPU stall due to ReadPixels' not in m.text else None)
    page.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
    return br, ctx, page, errs

def shot(page, name, full=False):
    path = os.path.join(SHOTS, name + '.png')
    page.screenshot(path=path, full_page=full)
    return path
