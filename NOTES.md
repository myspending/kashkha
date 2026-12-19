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
- `app/js/ai.js`: Gemini / Claude from the browser (GitHub Models removed in 1.0.6: retired by GitHub on 30 July 2026), auto-switch when one is full (429) or unreachable, usage meter (Gemini resets at Pacific midnight = 10:00 Cairo). Gemini: main `gemini-helium` (free, ~20/day), then the hidden twin provider `gemini-lite` (`gemini-flash-lite-latest`, ~500/day, same key, own meter). No web search on Gemini: since 1 Dec 2026 Google's free plan has none for new keys (`gemini-2.5-*` are 404 "no longer available to new users"; search on 3.x/Helium answers 429 "limit: 0"). Only Claude searches (paid). 429s are read: `limit: 0` = not in the free plan (pill "Pick a model"), `PerMinute` = rest ~1 min, `PerDay` = full until 10:00 Cairo; when Google doesn't say and the phone counted few requests, it's treated as per minute. Newer Gemini models get `thinkingLevel: low` and no temperature. Jobs: `tagPhoto`, `pickLooks`, `stylistReply`, `findDeals`.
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
- Deals helper (installed 19 Dec 2026 with the user's OK): `helper/deals.yml` (goes to `.github/workflows/`) + `helper/collect.py` (goes to `.github/deals/`). Every 6 h: ~24 Google News RSS searches (local editions EG:ar, SA:ar, AE:ar, AE:en; brand groups + sale events + short per-country searches; Google ignores place words in long OR searches), word filter (sale word + brand/store word, strong Arabic sale words, English needs an Arab-world place or a known local news site), force-pushes a one-commit `deals` branch with `deals.json` (v2). Keeps 21 days, max 200 items. Runs from `push`/`workflow_dispatch` add `stats.diag` (top headlines per search) for tuning. No AI on GitHub: GitHub Models was retired on 30 July 2026.
- 1.0.6: the app asks the user's free Gemini (`only: ['gemini-lite','gemini']`, never Claude) which headlines are real current sales (`judgeDeals`, 40 per request, max 3 per go, 10 min pause after a failure); verdicts cached in `S.cache.dealsAI` by headline id. Without Gemini: only clear matches (my brand + my country). GitHub Models provider removed (store.js migrates `order`).

- 1.0.7: Looks (Profile › Appearance): `data-look` = bento (app.css) | glass | noir | editorial (`css/looks.css`), each light + dark; `LOOKS` in app.js (names + status-bar colours); index.html sets look/theme early from localStorage. Deals: helper runs once a day (cron 04:17 UTC) + `workflow_dispatch`; Deals screen ranks your countries in the order picked (toggle off/on moves one to the end), then other countries; brand/country filter chips; the Google news links are gone. Check now: fine-grained GitHub key (pre-filled link: name, owner, `actions=write`, no expiry; user picks the kashkha repo) kept in `settings.ghKey` on the phone, never in backups; app POSTs `actions/workflows/deals.yml/dispatches`, polls the run, then reads deals.json through the contents API (raw.githubusercontent caches ~5 min).
- 1.0.8: Deals filter is a button (sliders) opening a sheet with tick boxes: any countries (yours first, then the rest) and any of your brands + Sale events; nothing ticked = all (`SH.fC`, `SH.fB`). Today: labelled Deals pill (`.dealbtn`) with the number of new deals in your countries (`newCount()`); the weather pill hides the city under 410px wide. GitHub key: no X-GitHub-Api-Version header; `testKey()` (GET /user + GET the workflow) when saved from Profile, `settings.ghKeyOk` shown as "works"; a refused key falls back to the public raw file.
- 1.0.9: new default look **Lilac** (css/lilac.css): light = lavender background, white cards, purple gradient (`--grad`) buttons and chips; dark = black, charcoal cards, gold gradient. Inspired by the user's ChatGPT reference; screens, steps and features unchanged. Everyone moves to Lilac once (`settings.lookV = 2`); the other looks stay in Profile › Appearance. New pieces on every look: Today numbers (`.st4s`: pieces, looks, saved, worn this week) and Quick actions (`.qa`: add, stylist, try on 360°, what to buy); a View pill on look cards; the look's reason in a tip box (`.tipbox`); two big tiles at the top of Add (`.bigpick`); a floating + in the tab bar (Lilac).
- 1.0.9: **360° try-on** (js/tryon3d.js), replacing the paper doll in Try on › On a model. Each cut-out is placed on a figure (sleeve lines give the arm pose), all outlines are joined into one shell that is puffed up (Poisson, round edges via marching squares), each picture is drawn on that shell in order with WebGL 1. Front and back sheets; the back uses the piece's back photo (`item.back`, `item.backCut`, added from the piece's page, mirrored onto the front's box) or a guess (`guessBack`: the same cloth with buttons and lines blurred away, V-necks closed). Mannequin on/off (`settings.tryon.body`), drag with glide, ±90° buttons, one slow full turn per app session, Save picture (jpeg). Pieces without a clean cut-out are cut out on the fly, or shown as a soft photo card. Test: tools/test_tryon.py. Prototype and the 3 design pictures: /home/claude/tryon-proto.
- 1.0.10: Lilac: Delete buttons kept their red text (the gradient button colour had made it white). Try-on: an inner top under a jacket keeps only its middle collar, so its shoulders don't show from the side.
