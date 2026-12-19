#!/usr/bin/env python3
"""Kashkha deals helper.

Runs on GitHub once a day, or when the app's Check now asks (free in a public repo). It reads sale news from
Google News for the brands and countries Kashkha offers, keeps the headlines
about real sales, and writes deals.json, which the app reads.
It needs no keys. A word filter keeps headlines about sales in the Arab world;
the app then asks your own free Gemini (Flash-Lite) which ones are real deals.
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
# (country, edition, brand-group searches?, add the country's words?) - Google ignores place words in long OR
# searches, so most searches are per edition, plus a short one per smaller country
PLAN = [('Egypt', 'EG:ar', True, False), ('Saudi Arabia', 'SA:ar', False, False), ('UAE', 'AE:ar', False, False), ('UAE', 'AE:en', True, False)]
SHORT = [('Iraq', 'AE:ar', 'تخفيضات ملابس العراق'), ('Iraq', 'AE:ar', 'عروض ملابس بغداد'), ('Bahrain', 'AE:en', 'Bahrain sale mall'),
         ('Bahrain', 'AE:ar', 'تخفيضات البحرين'), ('Kuwait', 'AE:ar', 'تخفيضات الكويت'), ('Qatar', 'AE:en', 'Qatar sale mall'),
         ('Jordan', 'AE:ar', 'تخفيضات الأردن'), ('UAE', 'AE:en', 'Dubai Shopping Festival sale')]
# news sites and the country they write about (for headlines that don't name a place)
SOURCES = {'Egypt': ['اليوم السابع', 'مصراوي', 'الأهرام', 'بوابة الأهرام', 'المصري اليوم', 'الوطن', 'صدى البلد', 'الشروق', 'القاهرة 24', 'البوابة نيوز',
                     'الدستور', 'فيتو', 'مصر تايمز', 'أهل مصر', 'الفجر', 'Ahram Online', 'Egypt Independent', 'Daily News Egypt', 'Egyptian Streets'],
           'UAE': ['البيان', 'الخليج', 'الإمارات اليوم', 'الاتحاد', 'Gulf News', 'Khaleej Times', 'The National', "What's On", 'Time Out Dubai', 'Lovin Dubai', 'Emirates 24|7'],
           'Saudi Arabia': ['عكاظ', 'الرياض', 'سبق', 'المدينة', 'اليوم', 'الوطن السعودية', 'Arab News', 'Saudi Gazette'],
           'Bahrain': ['أخبار الخليج', 'الأيام', 'البلاد', 'Alayam.com', 'albiladpress', 'Akhbar Al Khaleej', 'GDN Online', 'Daily Tribune', 'News of Bahrain'],
           'Kuwait': ['القبس', 'الأنباء', 'الراي', 'Arab Times', 'Kuwait Times'], 'Qatar': ['الراية', 'الشرق', 'الوطن القطرية', 'The Peninsula', 'Gulf Times'],
           'Iraq': ['السومرية', 'شفق نيوز', 'المدى', 'بغداد اليوم', 'Rudaw', 'Kurdistan24', 'Shafaq News'], 'Jordan': ['الغد', 'الرأي', 'عمون', 'Jordan Times']}
EDITION_HOME = {'EG:ar': 'Egypt', 'SA:ar': 'Saudi Arabia'}
PLACE_EN = re.compile(r"\b(uae|dubai|abu dhabi|sharjah|ajman|emirates|bahrain|manama|kuwait|qatar|doha|saudi|riyadh|jeddah|ksa|egypt|cairo|"
                      r"alexandria|iraq|baghdad|erbil|basra|jordan|amman|gcc|gulf|middle east|mena|dsf)\b", re.I)

SALE_EN = re.compile(r"\b(sale|sales|discounts?|discounted|offers?|deals?|clearance|promos?|promotions?|markdowns?|black friday|white friday|"
                     r"cyber monday|shopping festival|dsf|bogo|buy one get one)\b|\d+\s?%|%\s?off", re.I)
SALE_AR = ['تخفيض', 'خصم', 'خصوم', 'عروض', 'اوكازيون', 'الجمعه البيضاء', 'الجمعه السوداء', 'بلاك فرايداي', 'وايت فرايداي',
           'مهرجان التسوق', 'مهرجان دبي للتسوق', 'تنزيلات', 'كوبون', 'كود خصم', '%']
STORE_EN = re.compile(r"\b(fashion|clothes|clothing|apparel|wear|shoes|sneakers|mall|malls|stores?|shops?|retail(ers)?|brands?|outlets?|shopping)\b", re.I)
STORE_AR = ['ملابس', 'ازياء', 'مول', 'محلات', 'ماركات', 'براندات', 'احذيه', 'متاجر', 'تسوق', 'علامه تجاريه', 'علامات تجاريه', 'العلامات التجاريه',
            'مراكز التسوق', 'المراكز التجاريه', 'الموضه', 'فاشون']
# Arabic words that on their own mean shop sales (the app's Gemini check drops the few that aren't)
STRONG_AR = ['تخفيضات', 'خصومات', 'اوكازيون', 'الجمعه البيضاء', 'الجمعه السوداء', 'بلاك فرايداي', 'وايت فرايداي', 'مهرجان التسوق', 'مهرجان دبي للتسوق', 'تنزيلات']

NOT_DEAL = re.compile(r"\b(earnings|revenue|profit|profits|shares|stock|quarter|quarterly|fiscal|hiring|layoffs?|results|ceo|lawsuit|investors?)\b", re.I)
NOT_DEAL_AR = ['ارباح', 'ايرادات', 'سهم', 'اسهم', 'البورصه', 'الربع']
DIAG = os.environ.get('GITHUB_EVENT_NAME', 'push') == 'push'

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


def strong_ar(text):
    t = norm(text)
    return any(norm(w).strip() in t for w in STRONG_AR)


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
    """(country, edition, search) for every search this run makes, about 20."""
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
    for country, edition, q in SHORT:
        yield country, edition, q + ' when:14d'


def source_country(src):
    s2 = norm(src)
    for country, names in SOURCES.items():
        if any(norm(n).strip() and norm(n).strip() == s2.strip() for n in names):
            return country
    return ''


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
            try:
                data = get(url)
            except urllib.error.HTTPError as e:
                if e.code not in (429, 503):
                    raise
                time.sleep(12)
                data = get(url)
            items = parse_rss(data)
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
            place = country_in(x['t'], '') or source_country(x['s']) or EDITION_HOME.get(edition, '')
            found.append({'id': k, 't': x['t'], 's': x['s'], 'd': x['when'].strftime('%Y-%m-%d'), 'c': place, 'url': x['url'], 'b': brands_in(x['t']),
                          'ar': bool(re.search('[\u0600-\u06FF]', x['t']))})
        time.sleep(2)
    # keep headlines about a sale, at one of the brands or at clothing shops and malls, that aren't company news;
    # an English headline must also name a place in the Arab world (English results are mostly US and UK news)
    return [x for x in found if is_sale(x['t']) and (x['b'] or is_store(x['t']) or (x['ar'] and strong_ar(x['t']))) and not not_deal(x['t'])
            and (x['ar'] or PLACE_EN.search(x['t']) or x['c'] in ('Egypt', 'UAE', 'Saudi Arabia', 'Bahrain', 'Kuwait', 'Qatar', 'Iraq', 'Jordan') and x['s'] and source_country(x['s']))]


def not_deal(text):
    t = norm(text)
    return bool(NOT_DEAL.search(text)) or any(norm(w).strip() in t for w in NOT_DEAL_AR)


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
    stats = {'queries': 0, 'ok': 0, 'failed': [], 'headlines': 0, 'candidates': 0, 'accepted': 0}
    prev = previous()
    old = [x for x in prev.get('items', []) if isinstance(x, dict) and x.get('id') and 'ai' not in x]   # 'ai' marks the first, unfiltered runs
    cands = collect(now, stats)
    stats['candidates'] = len(cands)
    if stats['ok'] == 0 and old:
        # Google News didn't answer at all: keep the last list as it was
        prev['tried'] = now.strftime('%Y-%m-%dT%H:%M:%SZ')
        prev['stats'] = stats
        write(out_path, prev)
        return
    new = [{'id': x['id'], 'brands': x['b'], 'country': x['c'], 'title': clean(x['t'], 200), 'orig': clean(x['t'], 200),
            'discount': discount_in(x['t']), 'ends': '', 'url': x['url'], 'source': clean(x['s'], 60), 'date': x['d']} for x in cands]
    stats['accepted'] = len(new)
    cutoff = (now - timedelta(days=KEEP_DAYS)).strftime('%Y-%m-%d')
    ids = {x['id'] for x in new}
    items = new + [x for x in old if x['id'] not in ids and x.get('date', '') >= cutoff]
    items.sort(key=lambda x: x.get('date', ''), reverse=True)
    write(out_path, {'v': 2, 'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'every': 24, 'stats': stats, 'items': items[:MAX_ITEMS]})


def write(path, data):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    s = data.get('stats', {})
    print('queries %s/%s, headlines %s, candidates %s, items %s' % (s.get('ok'), s.get('queries'), s.get('headlines'), s.get('candidates'), len(data.get('items', []))))
    for f in s.get('failed', [])[:10]:
        print('failed:', f)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'out/deals.json')
