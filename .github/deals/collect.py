#!/usr/bin/env python3
"""Kashkha deals helper.

Runs on GitHub every 6 hours (free in a public repo). It reads sale news from
Google News for the brands and countries Kashkha offers, keeps the headlines
about real sales, and writes deals.json, which the app reads.
It needs no keys: GitHub Models is called with the workflow's own token.
If GitHub Models can't answer, a word filter picks the headlines instead.
"""
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

REPO = os.environ.get('GITHUB_REPOSITORY', 'myspending/kashkha')
TOKEN = os.environ.get('GITHUB_TOKEN', '')
KEEP_DAYS = 21          # how long a deal stays in the list
MAX_ITEMS = 200
MAX_ASK = 90            # headlines checked by the AI per run
UA = 'Mozilla/5.0 (X11; Linux x86_64) KashkhaDeals/1.0 (+https://github.com/%s)' % REPO

# brand: names as headlines write them, in English and Arabic (the first is the one searched)
BRANDS = {
    'Zara': ['Zara', 'زارا'],
    'H&M': ['H&M', 'اتش اند ام', 'H & M', 'اتش آند ام', 'إتش آند إم'],
    'Bershka': ['Bershka', 'بيرشكا', 'برشكا'],
    'Pull&Bear': ['Pull&Bear', 'بول اند بير', 'Pull & Bear', 'Pull and Bear', 'بول آند بير'],
    'Massimo Dutti': ['Massimo Dutti', 'ماسيمو دوتي'],
    'Stradivarius': ['Stradivarius', 'ستراديفاريوس'],
    'Mango': ['Mango', 'مانجو', 'مانغو'],
    'LC Waikiki': ['LC Waikiki', 'ال سي وايكيكي', 'LCW', 'إل سي وايكيكي', 'وايكيكي'],
    'DeFacto': ['DeFacto', 'ديفاكتو', 'De Facto', 'دي فاكتو'],
    'Max': ['Max Fashion', 'ماكس فاشون', 'Max Fashions', 'ماكس فاشن'],
    'Splash': ['Splash Fashions', 'سبلاش', 'Splash'],
    'Centrepoint': ['Centrepoint', 'سنتربوينت', 'Centerpoint', 'Centre Point', 'سنتر بوينت'],
    'Nike': ['Nike', 'نايكي'],
    'Adidas': ['Adidas', 'اديداس', 'أديداس'],
    'Uniqlo': ['Uniqlo', 'يونيكلو'],
}
# country: (Google News region, English words, Arabic words)
COUNTRIES = {
    'Egypt': ('EG', ['Egypt', 'Cairo', 'Alexandria'], ['مصر', 'القاهرة']),
    'Iraq': ('IQ', ['Iraq', 'Baghdad', 'Erbil', 'Basra'], ['العراق', 'بغداد', 'أربيل']),
    'Bahrain': ('BH', ['Bahrain', 'Manama'], ['البحرين']),
    'UAE': ('AE', ['UAE', 'Dubai', 'Abu Dhabi', 'Sharjah'], ['الإمارات', 'دبي', 'أبوظبي']),
    'Saudi Arabia': ('SA', ['Saudi', 'Riyadh', 'Jeddah'], ['السعودية', 'الرياض', 'جدة']),
    'Kuwait': ('KW', ['Kuwait'], ['الكويت']),
    'Qatar': ('QA', ['Qatar', 'Doha'], ['قطر', 'الدوحة']),
    'Jordan': ('JO', ['Jordan', 'Amman'], ['الأردن']),
}
# Google News editions: Arabic for Egypt, Saudi and the rest of the Arab world, English for the Gulf
ED = {'EG:ar': ('ar', 'EG'), 'SA:ar': ('ar', 'SA'), 'AE:ar': ('ar', 'AE'), 'AE:en': ('en', 'AE')}
SALE_Q_EN = '(sale OR sales OR discount OR offers OR deals OR "% off")'
SALE_Q_AR = '(تخفيضات OR خصم OR خصومات OR عروض OR أوكازيون)'
EVENT_Q_EN = '("shopping festival" OR "super sale" OR "white friday" OR "black friday" OR "mega sale" OR "end of season sale" OR "winter sale")'
EVENT_Q_AR = '("الجمعة البيضاء" OR "مهرجان التسوق" OR "مهرجان دبي للتسوق" OR "التخفيضات الشتوية" OR "الأوكازيون" OR "موسم التخفيضات" OR "تخفيضات نهاية الموسم")'
STORE_Q_EN = '(fashion OR clothes OR clothing OR mall OR malls OR stores OR brands)'
STORE_Q_AR = '(ملابس OR الملابس OR أزياء OR مول OR المولات OR المحلات OR الماركات)'
GROUPS = [['Zara', 'Bershka', 'Pull&Bear'], ['Massimo Dutti', 'Stradivarius', 'Mango'], ['LC Waikiki', 'DeFacto', 'Max'],
          ['Centrepoint', 'Splash', 'H&M'], ['Nike', 'Adidas', 'Uniqlo']]
# (country, edition, brand-group searches?, add the country's words to the search?)
PLAN = [('Egypt', 'EG:ar', True, False), ('Saudi Arabia', 'SA:ar', True, False), ('UAE', 'AE:en', True, True), ('UAE', 'AE:ar', False, True),
        ('Bahrain', 'AE:en', False, True), ('Kuwait', 'AE:en', False, True), ('Qatar', 'AE:en', False, True),
        ('Iraq', 'AE:ar', False, True), ('Jordan', 'AE:ar', False, True), ('Bahrain', 'AE:ar', False, True), ('Kuwait', 'AE:ar', False, True)]

SALE_EN = re.compile(r"\b(sale|sales|discounts?|discounted|offers?|deals?|clearance|promos?|promotions?|markdowns?|black friday|white friday|"
                     r"cyber monday|shopping festival|dsf|bogo|buy one get one)\b|\d+\s?%|%\s?off", re.I)
SALE_AR = ['تخفيض', 'خصم', 'خصوم', 'عروض', 'اوكازيون', 'الجمعه البيضاء', 'الجمعه السوداء', 'بلاك فرايداي', 'وايت فرايداي',
           'مهرجان التسوق', 'مهرجان دبي للتسوق', 'تنزيلات', 'كوبون', 'كود خصم', '%']
STORE_EN = re.compile(r"\b(fashion|clothes|clothing|apparel|wear|shoes|sneakers|mall|malls|stores?|shops?|retail(ers)?|brands?|outlets?|shopping)\b", re.I)
STORE_AR = ['ملابس', 'ازياء', 'مول', 'محلات', 'ماركات', 'براندات', 'احذيه', 'متاجر', 'تسوق']

NOT_DEAL = re.compile(r"\b(earnings|revenue|profit|profits|shares|stock|quarter|quarterly|fiscal|hiring|layoffs?|results|ceo|lawsuit|investors?)\b", re.I)
NOT_DEAL_AR = ['ارباح', 'ايرادات', 'سهم', 'اسهم', 'البورصه', 'الربع']
DIAG = os.environ.get('GITHUB_EVENT_NAME', 'push') != 'schedule'

AR_DIGITS = str.maketrans('٠١٢٣٤٥٦٧٨٩٪', '0123456789%')


def norm(s):
    """Lower case, one form of each Arabic letter, no marks: for matching and for spotting the same headline twice."""
    s = (s or '').translate(AR_DIGITS).lower()
    s = re.sub('[إأآٱ]', 'ا', s).replace('ى', 'ي').replace('ة', 'ه')
    s = re.sub('[\u064B-\u0652\u0640]', '', s)
    return ' ' + re.sub(r'[^\w%]+', ' ', s).strip() + ' '


def has_word(text_n, word):
    w = norm(word).strip()
    return any(' %s%s ' % (pre, w) in text_n for pre in ('', 'و', 'ب', 'ل', 'ف', 'ال', 'وال', 'بال', 'لل'))


def brands_in(text):
    t = norm(text)
    return [b for b, names in BRANDS.items() if any(has_word(t, n) for n in names)]


def is_sale(text):
    t = norm(text)
    return bool(SALE_EN.search(text.translate(AR_DIGITS))) or any(w in t for w in (norm(x).strip() for x in SALE_AR))


def is_store(text):
    t = norm(text)
    return bool(STORE_EN.search(text)) or any(norm(w).strip() in t for w in STORE_AR)


def country_in(text, fallback):
    """The country a headline names, if it names one; else the one it was searched for."""
    t = norm(text)
    for country, (_, en, ar) in COUNTRIES.items():
        if any(has_word(t, w) for w in en + ar):
            return country
    return fallback


def discount_in(text):
    t = text.translate(AR_DIGITS)
    m = re.search(r'(up to|upto|حتى|تصل (?:إلى|الى)|لغاية)?\s*(\d{1,2})\s?%', t, re.I)
    if not m:
        return ''
    return ('up to ' if m.group(1) else '') + m.group(2) + '%'


def ident(headline):
    return hashlib.sha1(norm(headline).encode()).hexdigest()[:12]


def get(url, timeout=25, headers=None, data=None):
    h = {'User-Agent': UA, 'Accept': 'application/rss+xml, application/xml;q=0.9, */*;q=0.8'}
    h.update(headers or {})
    req = urllib.request.Request(url, headers=h, data=data)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def rss_url(q, edition):
    lang, region = ED[edition]
    p = {'q': q, 'hl': 'en-' + region if lang == 'en' else 'ar', 'gl': region, 'ceid': edition}
    return 'https://news.google.com/rss/search?' + urllib.parse.urlencode(p)


def quote(w):
    return '"%s"' % w if ' ' in w or '&' in w else w


def queries():
    """(country, edition, search) for every search this run makes, about 35."""
    for country, edition, groups, add_place in PLAN:
        lang = ED[edition][0]
        _, en, ar = COUNTRIES[country]
        place = (' (' + ' OR '.join(quote(w) for w in (en if lang == 'en' else ar)) + ')') if add_place else ''
        names = (lambda b: BRANDS[b][0]) if lang == 'en' else (lambda b: BRANDS[b][1])
        sale, event, store = (SALE_Q_EN, EVENT_Q_EN, STORE_Q_EN) if lang == 'en' else (SALE_Q_AR, EVENT_Q_AR, STORE_Q_AR)
        if groups:
            for g in GROUPS:
                yield country, edition, '(' + ' OR '.join(quote(names(b)) for b in g) + ') ' + sale + place + ' when:14d'
        else:
            every = [names(b) for b in BRANDS]
            yield country, edition, '(' + ' OR '.join(quote(n) for n in every) + ') ' + sale + place + ' when:14d'
        yield country, edition, event + ' ' + store + place + ' when:14d'


def parse_rss(data):
    out = []
    root = ET.fromstring(data)
    for it in root.iter('item'):
        title = (it.findtext('title') or '').strip()
        src_el = it.find('source')
        src = (src_el.text or '').strip() if src_el is not None else ''
        if src and title.endswith(' - ' + src):
            title = title[: -len(src) - 3].strip()
        try:
            when = parsedate_to_datetime(it.findtext('pubDate') or '')
            when = when if when.tzinfo else when.replace(tzinfo=timezone.utc)
        except (TypeError, ValueError):
            when = None
        link = (it.findtext('link') or '').strip()
        if title and link.startswith('https://'):
            out.append({'t': title, 's': src, 'when': when, 'url': link})
    return out


def collect(now, stats):
    seen, found = {}, []
    for country, edition, q in queries():
        url = rss_url(q, edition)
        try:
            items = parse_rss(get(url))
            stats['ok'] += 1
        except (urllib.error.URLError, ET.ParseError, TimeoutError, ValueError, OSError) as e:
            stats['failed'].append('%s %s: %s' % (country, edition, str(getattr(e, 'code', '') or e)[:60]))
            items = []
        stats['queries'] += 1
        stats['headlines'] += len(items)
        if DIAG:
            stats.setdefault('diag', []).append({'c': country, 'e': edition, 'q': q[:70], 'n': len(items), 'top': [x['t'][:90] for x in items[:3]]})
        for x in items:
            if not x['when'] or now - x['when'] > timedelta(days=KEEP_DAYS) or x['when'] > now + timedelta(days=1):
                continue
            k = ident(x['t'])
            if k in seen:
                continue
            seen[k] = True
            found.append({'id': k, 't': x['t'], 's': x['s'], 'd': x['when'].strftime('%Y-%m-%d'), 'c': country_in(x['t'], country), 'url': x['url'], 'b': brands_in(x['t'])})
        time.sleep(1.2)
    # keep headlines that talk about a sale, at one of the brands or at clothing shops and malls, and aren't company news
    return [x for x in found if is_sale(x['t']) and (x['b'] or is_store(x['t'])) and not not_deal(x['t'])]


def not_deal(text):
    t = norm(text)
    return bool(NOT_DEAL.search(text)) or any(norm(w).strip() in t for w in NOT_DEAL_AR)


# ---------- GitHub Models ----------
PREFER = ['openai/gpt-4.1-mini', 'openai/gpt-4o-mini', 'openai/gpt-4.1-nano', 'openai/gpt-5-mini', 'openai/gpt-5-nano',
          'meta/llama-4-maverick-17b-128e-instruct-fp8', 'mistral-ai/mistral-small-2503']


def models():
    try:
        cat = json.loads(get('https://models.github.ai/catalog/models', headers={'Authorization': 'Bearer ' + TOKEN, 'Accept': 'application/json'}))
        ids = [m.get('id', '') for m in cat if isinstance(m, dict)]
        have = [m for m in PREFER if m in ids]
        return have + [m for m in ids if m.startswith('openai/') and 'mini' in m and m not in have][:2] or PREFER
    except Exception:  # noqa: BLE001 - the catalog is only a hint
        return PREFER


def chat(model, system, user):
    body = {'model': model, 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}],
            'temperature': 0.1, 'max_tokens': 3500, 'response_format': {'type': 'json_object'}}
    if re.search(r'gpt-5|/o\d', model):
        body.pop('temperature')
        body['max_completion_tokens'] = body.pop('max_tokens')
    req = urllib.request.Request('https://models.github.ai/inference/chat/completions', data=json.dumps(body).encode(), method='POST',
                                 headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=120) as r:
        raw, status, where = r.read().decode('utf-8', 'replace'), r.status, r.geturl()
    if not raw.strip():
        raise RuntimeError('empty answer, HTTP %s from %s' % (status, where[:80]))
    try:
        msg = json.loads(raw)['choices'][0]['message']
    except (ValueError, KeyError, IndexError, TypeError):
        raise RuntimeError('unexpected answer, HTTP %s: %s' % (status, raw[:160]))
    return msg.get('content') or ''


def as_json(text):
    """The JSON object in a model's answer, also when it's wrapped in ``` fences or has words around it."""
    t = re.sub(r'^```(?:json)?\s*|\s*```$', '', (text or '').strip())
    try:
        return json.loads(t)
    except ValueError:
        a, b = t.find('{'), t.rfind('}')
        if a >= 0 and b > a:
            return json.loads(t[a:b + 1])
        raise RuntimeError('answer was not JSON: ' + t[:120])


SYSTEM = 'You read news headlines about shops and pick only real, current sales or offers at clothing and shoe stores. Never invent anything: use only what a headline says.'


def ask_ai(batch, today):
    lines = '\n'.join(json.dumps({'i': i, 't': x['t'], 's': x['s'], 'd': x['d'], 'c': x['c']}, ensure_ascii=False) for i, x in enumerate(batch))
    user = f'''Today is {today}. Below are news headlines, one JSON object per line: i (number), t (headline), s (news site), d (date), c (country it was found for).
Answer only with JSON: {{"deals":[{{"i":0,"brands":["Zara"],"country":"Egypt","title":"","discount":"","ends":""}}]}}
Rules:
- Keep a headline only if it announces or describes a sale, discount, offer or sale season at a clothing, shoe or sportswear store or brand, or at a mall or shopping festival. Skip company results, store openings or closings, court cases, new collections without a discount, and anything that isn't about shopping.
- Skip a sale the headline says has already ended before today.
- Skip a sale in another country (for example a US or UK store, website or mall). Keep it only if it is in, or clearly for shoppers in, one of the countries below.
- brands: only names from this list that the headline mentions: {", ".join(BRANDS)}. Otherwise [].
- country: where the sale is, one of: {", ".join(COUNTRIES)}. Use c when the headline doesn't name a country.
- title: a short English description of the offer, at most 70 characters, without the brand name at the start. Example: "Winter sale, up to 50% off in all stores".
- discount: like "up to 50%", "30%" or "buy 1 get 1"; "" if the headline gives none.
- ends: the end date if the headline gives one, like "31 Dec"; else "".
Headlines:
{lines}'''
    tries = []
    for m in models():
        try:
            data = as_json(chat(m, SYSTEM, user))
            return m, data.get('deals') or []
        except urllib.error.HTTPError as e:
            tries.append('%s: HTTP %s %s' % (m, e.code, e.read()[:160].decode('utf-8', 'replace')))
            if e.code in (401, 403, 429):
                break          # no access, or the free limit for now: don't try the others
        except Exception as e:  # noqa: BLE001 - a bad answer: try the next model
            tries.append('%s: %s' % (m, str(e)[:200]))
        if len(tries) >= 3:
            break
    raise RuntimeError(' | '.join(tries) or 'no model answered')


def previous():
    try:
        d = json.loads(get('https://raw.githubusercontent.com/%s/deals/deals.json?t=%d' % (REPO, time.time()), headers={'Accept': 'application/json'}))
        return d if isinstance(d, dict) else {}
    except Exception:  # noqa: BLE001 - first run, or the file can't be read: start fresh
        return {}


def clean(s, n):
    return re.sub(r'\s+', ' ', str(s or '')).strip()[:n]


def main(out_path):
    now = datetime.now(timezone.utc)
    stats = {'queries': 0, 'ok': 0, 'failed': [], 'headlines': 0, 'candidates': 0, 'asked': 0, 'accepted': 0, 'ai': ''}
    prev = previous()
    old = [x for x in prev.get('items', []) if isinstance(x, dict) and x.get('id')]
    skip = set(prev.get('skip', []))
    cands = collect(now, stats)
    stats['candidates'] = len(cands)
    if stats['ok'] == 0 and old:
        # Google News didn't answer at all: keep the last list as it was
        prev['tried'] = now.strftime('%Y-%m-%dT%H:%M:%SZ')
        prev['stats'] = stats
        write(out_path, prev)
        return
    known = {x['id'] for x in old if x.get('ai')} | skip
    todo = sorted([x for x in cands if x['id'] not in known], key=lambda x: x['d'], reverse=True)[:MAX_ASK]
    new, model = [], ''
    try:
        for b in range(0, len(todo), 45):
            batch = todo[b:b + 45]
            model, picks = ask_ai(batch, now.strftime('%Y-%m-%d'))
            stats['asked'] += len(batch)
            kept = set()
            for p in picks:
                if not isinstance(p, dict) or not isinstance(p.get('i'), int) or not 0 <= p['i'] < len(batch):
                    continue
                x = batch[p['i']]
                kept.add(x['id'])
                brands = [b2 for b2 in (p.get('brands') or []) if b2 in BRANDS] or x['b']
                country = p.get('country') if p.get('country') in COUNTRIES else x['c']
                new.append({'id': x['id'], 'brands': brands, 'country': country, 'title': clean(p.get('title') or x['t'], 90),
                            'orig': clean(x['t'], 200), 'discount': clean(p.get('discount'), 24), 'ends': clean(p.get('ends'), 24),
                            'url': x['url'], 'source': clean(x['s'], 60), 'date': x['d'], 'ai': True})
            skip |= {x['id'] for x in batch if x['id'] not in kept}
        stats['ai'] = model
    except Exception as e:  # noqa: BLE001 - no AI this time: the word filter decides
        stats['ai'] = 'none: ' + str(e)[:200]
        done = {x['id'] for x in new}
        for x in todo:
            if x['id'] in done:
                continue
            new.append({'id': x['id'], 'brands': x['b'], 'country': x['c'], 'title': clean(x['t'], 90), 'orig': clean(x['t'], 200),
                        'discount': discount_in(x['t']), 'ends': '', 'url': x['url'], 'source': clean(x['s'], 60), 'date': x['d'], 'ai': False})
    stats['accepted'] = len(new)
    cutoff = (now - timedelta(days=KEEP_DAYS)).strftime('%Y-%m-%d')
    ids = {x['id'] for x in new}
    items = new + [x for x in old if x['id'] not in ids and x['id'] not in skip and x.get('date', '') >= cutoff]
    items.sort(key=lambda x: (x.get('date', ''), x.get('ai', False)), reverse=True)
    write(out_path, {'v': 1, 'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'every': 6, 'stats': stats,
                     'items': items[:MAX_ITEMS], 'skip': sorted(skip)[-1500:]})


def write(path, data):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    s = data.get('stats', {})
    print('queries %s/%s, headlines %s, candidates %s, asked %s, kept %s, ai %s, items %s' % (
        s.get('ok'), s.get('queries'), s.get('headlines'), s.get('candidates'), s.get('asked'), s.get('accepted'), s.get('ai'), len(data.get('items', []))))
    for f in s.get('failed', [])[:10]:
        print('failed:', f)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'out/deals.json')
