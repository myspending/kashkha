#!/usr/bin/env python3
"""Writes app/sw.js with the list of every app file, and keeps the version in app/js/app.js the same.
Usage: python3 tools/release.py 1.0.1 "What's new|Another line"   (no args: keep version, refresh file list)"""
import os, re, sys, json, datetime
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
appjs = os.path.join(ROOT, 'js', 'app.js')
src = open(appjs).read()
cur = re.search(r"export const VERSION = '([\d.]+)'", src).group(1)
version = sys.argv[1] if len(sys.argv) > 1 else cur
notes = sys.argv[2] if len(sys.argv) > 2 else None
if notes is None:
    old = os.path.join(ROOT, 'sw.js')
    m = re.search(r"const NOTES = '([^']*)'", open(old).read()) if os.path.exists(old) else None
    notes = m.group(1) if m else 'First version.'
notes = notes.replace("'", '’')
open(appjs, 'w').write(re.sub(r"export const VERSION = '[\d.]+'", f"export const VERSION = '{version}'", src))
files = []
for d, _, fs in os.walk(ROOT):
    for f in fs:
        p = os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/')
        if p in ('sw.js',) or f.startswith('.'):
            continue
        files.append(p)
files.sort(key=lambda p: (p != 'index.html', p))
sw = f"""/* Kashkha · works offline. Made by tools/release.py: don't edit the list by hand. */
const VERSION = '{version}';
const RELEASED = '{datetime.date.today().isoformat()}';
const NOTES = '{notes}';
const CACHE = 'kashkha-' + VERSION;
const FILES = {json.dumps(['./'] + files, indent=2)};

self.addEventListener('install', event => {{
  event.waitUntil(
    caches.open(CACHE)
      // each file is fetched with this version in its address, so no older copy kept along the way can slip in
      .then(cache => Promise.all(FILES.map(f => fetch(new Request(f + (f.includes('?') ? '&' : '?') + 'v=' + VERSION, {{ cache: 'reload' }}))
        .then(res => {{ if (!res.ok) throw new Error('Could not download ' + f); return cache.put(f, res); }}))))
      .then(() => self.skipWaiting())
  );
}});
self.addEventListener('activate', event => {{
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('kashkha-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
}});
self.addEventListener('message', event => {{
  if (event.data === 'version' && event.ports && event.ports[0]) event.ports[0].postMessage(VERSION);
}});
self.addEventListener('fetch', event => {{
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // AI, weather: always live
  if (url.pathname.endsWith('/sw.js')) return;          // update checks always go to GitHub
  if (req.mode === 'navigate') {{
    event.respondWith(caches.open(CACHE).then(c => c.match('index.html')).then(hit => hit || fetch(req)));
    return;
  }}
  event.respondWith(
    caches.open(CACHE).then(cache => cache.match(req, {{ ignoreSearch: true }}).then(hit => hit || fetch(req).then(res => {{
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    }})))
  );
}});
"""
open(os.path.join(ROOT, 'sw.js'), 'w').write(sw)
print(f'version {version}, {len(files)} files')
