# Kashkha: developer notes (branch `dev`)

`main` is the live site (GitHub Pages: https://myspending.github.io/kashkha/). It holds only the app files.
`dev` holds the source (`app/`), the tools and tests (`tools/`) and these notes. Nothing on `dev` is deployed.

## What it is
A Home Screen web app for iPhone: a daily outfit from photos of the user's own clothes.
Tabs: Today · Closet · + · Looks · Stylist. Profile opens from the "k" logo. Shopping opens from the bag icon (Today) or the black banner (Closet).
Design: "Bento", light and dark (dark has the gold Noir touch). English UI. Plain ES modules, no build step.

## What is where
- `app/index.html`, `app/css/app.css` (all styles, light + dark tokens), `app/sw.js` (made by `tools/release.py`), `app/manifest.webmanifest`, `app/icons/`, `app/fonts/` (Bricolage, Inter, Instrument Serif italic), `app/assets/samples/` (17 sample garments, WebP).
- `app/js/app.js`: start-up, router (`app.render/go/push/back`), tab bar, theme, service worker, Check for updates. `VERSION` lives here and in `sw.js`.
- `app/js/store.js`: IndexedDB `kashkha` (items, blobs = photos as bytes, looks, history by day, chat, kv: settings/usage/cache), backup export/import (AI keys are never exported).
- `app/js/engine.js`: the outfit engine (works offline): scoring (formality per occasion, weather warmth, colour pairs, shoes rules, recency, taste), `generate`, `allLooks`, swaps, variants, why-text, look names, shopping gaps (`BASICS` + `gain`), don't-buy, buy verdict.
- `app/js/ai.js`: Gemini / GitHub Models / Claude from the browser, auto-switch when one is full (429) or unreachable, usage meter (Gemini resets at Pacific midnight = 10:00 Cairo, GitHub rolling 24 h). Gemini: main `gemini-helium` (free, ~20/day), then the hidden twin provider `gemini-lite` (`gemini-flash-lite-latest`, ~500/day, same key, own meter). No web search on Gemini: since 1 Dec 2026 Google's free plan has none for new keys (`gemini-2.5-*` are 404 "no longer available to new users"; search on 3.x/Helium answers 429 "limit: 0"). Only Claude searches (paid). 429s are read: `limit: 0` = not in the free plan (pill "Pick a model"), `PerMinute` = rest ~1 min, `PerDay` = full until 10:00 Cairo; when Google doesn't say and the phone counted few requests, it's treated as per minute. Newer Gemini models get `thinkingLevel: low` and no temperature. Jobs: `tagPhoto`, `pickLooks`, `stylistReply`, `findDeals`.
- `app/js/images.js`: loading, crop by AI boxes (0–1000), free background removal (`autoCutout`: edge-colour flood fill, offline), main colour, share pictures.
- `app/js/weather.js`: Open-Meteo (no key), city search, location.
- `app/js/views/`: today, closet, item (sheet + editor), add (menu, in-app camera, photos, paste cut-out, review, check before you buy), looks (all/saved/worn calendar), look (sheet, share, try-on: paper doll + "On me" through the free Gemini app), stylist (chat), profile, shop (missing, deals, list).
- `tools/`: `release.py` (writes sw.js file list, bumps VERSION in app.js + sw.js), `serve.py`, `harness.py` (Playwright + Chrome, iPhone size, fakes weather and the three AIs), tests `test_flows.py`, `test_ai.py`, `test_more.py`, `test_misc.py`, `test_dark.py`; `samples.py`, `icons.py` (need the mockup renderer in /home/claude/render).

## Set up in a new session
```
git clone -b dev https://github.com/myspending/kashkha /home/claude/kashkha-dev
pip install playwright --break-system-packages     # Chrome: /usr/bin/google-chrome
```
Tests read photos from /home/claude/testimg (three.jpg, single.jpg, cutout.png): make them again with any plain-background clothes photos.

## Release
1. `python3 tools/release.py 1.0.1 "What's new|Another line"` (writes VERSION in app.js and sw.js, the file list and RELEASED).
2. Run the tests. 3. Copy `app/*` to the root of `main` (keep `.nojekyll`), commit, push. Users update from Profile › Check for updates.

## Rules
- AI keys live only in the user's IndexedDB on the phone. Never put keys in files, backups, commits or chat.
- Try-on must stay free: the paper doll, or the user's own Gemini app. Never a paid image API.
- Don't help get around shops' anti-bot protection, and don't rotate several accounts to dodge AI limits (switching between different AI services is fine).
- Never use real user photos in tests or samples.
- The user writes in English or Arabic and wants short answers; show pictures before big design changes.

## Status (Dec 19, 2026)
- 1.0.1: Gemini Helium (released Dec 18, 2026) as main model, Flash-Lite backup, free deal search. Image models (Nano Banana) have no free API tier: try-on on the user stays in the free Gemini app.
- 1.0.0: first version. Tested in Chrome at iPhone size with faked AIs and weather. Not yet tested: real Gemini/GitHub/Claude keys, GitHub Models from a browser (CORS unknown), iPhone camera and paste in Safari.
- 1.0.5: Deals no longer use Gemini web search (not free for new keys). `app/js/deals.js` reads `deals.json` from the `deals` branch (raw.githubusercontent.com), filters by the chosen brands/countries, shows a dot on Today's bag for unseen news. Until a helper writes that file, Deals shows one Google news link per brand. Honest 429 messages (see ai.js above).
- Deals helper (written, NOT installed: needs the user's OK because it's a scheduled job on their GitHub): `helper/deals.yml` (goes to `.github/workflows/`) + `helper/collect.py` (goes to `.github/deals/`). Every 6 h: Google News RSS for the 15 brands x 8 countries (English + Arabic), word filter, GitHub Models with the workflow's own GITHUB_TOKEN (`models: read`, no secrets) picks the real sales, force-pushes a one-commit `deals` branch with `deals.json`. Keeps 21 days, max 200 items.
