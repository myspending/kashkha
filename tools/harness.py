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

def answer_for(text, has_image, search):
    if 'catalogue clothes' in text or 'every separate clothing item' in text or 'the main clothing item' in text:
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
    if search or 'Search for sales' in text:
        return {'deals': [{'brand': 'Zara', 'country': 'Egypt', 'title': 'Winter sale on selected items', 'discount': 'up to 50%', 'ends': '31 Dec', 'url': 'https://www.zara.com/eg/'},
                          {'brand': 'H&M', 'country': 'UAE', 'title': 'Members get extra 20% off', 'discount': '20%', 'ends': '', 'url': 'https://ae.hm.com/'}]}
    if 'Reply with the word OK' in text:
        return 'OK'
    return {'reply': 'Hello'}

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
        route.fulfill(status=429, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps({'error': {'code': 429, 'message': 'Resource has been exhausted', 'status': 'RESOURCE_EXHAUSTED'}})); return
    has_img = 'inline_data' in text
    ans = answer_for(text, has_img, 'google_search' in text)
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
    CALLS.append(('claude', text[:300]))
    ans = answer_for(text, '"image"' in text, 'web_search' in text)
    out = ans if isinstance(ans, str) else json.dumps(ans)
    route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}, body=json.dumps({'content': [{'type': 'text', 'text': out}]}))

def open_page(p, dark=False, w=390, h=844):
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--font-render-hinting=none', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
    ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=3, is_mobile=True, has_touch=True,
                         color_scheme='dark' if dark else 'light', locale='en-US', timezone_id='Africa/Cairo',
                         user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
    ctx.grant_permissions(['clipboard-read', 'clipboard-write', 'camera'], origin='http://127.0.0.1:8765')
    ctx.route(re.compile(r'https://(api|geocoding-api)\.open-meteo\.com/.*'), wx)
    ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), gemini)
    ctx.route(re.compile(r'https://models\.github\.ai/.*'), github)
    ctx.route(re.compile(r'https://api\.anthropic\.com/.*'), claude)
    ctx.route(re.compile(r'https://(www\.)?(google|gemini)\.com.*'), lambda r, q: r.fulfill(status=200, body='ok'))
    page = ctx.new_page()
    errs = []
    page.on('console', lambda m: errs.append(f'console.{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
    return br, ctx, page, errs

def shot(page, name, full=False):
    path = os.path.join(SHOTS, name + '.png')
    page.screenshot(path=path, full_page=full)
    return path
