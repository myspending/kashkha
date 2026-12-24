"""Made-up shoes, photographed the ways people do: from the side, from above, one shoe, a pair, boots, slides."""
import io, sys, os
sys.path.insert(0, "/home/claude/render"); sys.path.insert(0, "/home/claude/pairtest"); os.chdir('/home/claude/pairtest')
from PIL import Image
from playwright.sync_api import sync_playwright
import v3, v2, mkphotos
from v2 import line
sh = lambda d, c, g=.2: v2.shaded(d, c, grain=g, edge="rgba(0,0,0,.25)")
# one sneaker from above, toe up: 100 wide, 262 long
UP = "M50 4 C78 4 92 30 93 66 C94 96 88 118 86 140 C84 170 88 196 84 226 C80 250 66 260 50 260 C34 260 20 250 16 226 C13 200 16 172 13 142 C10 118 6 98 8 70 C10 32 24 4 50 4 Z"
IN = "M50 12 C74 12 85 34 86 66 C87 96 81 118 79 140 C77 170 81 194 77 222 C74 242 64 251 50 251 C36 251 26 242 23 222 C20 196 23 170 20 142 C17 118 13 98 15 70 C17 36 28 12 50 12 Z"
def top(c, sole, lace="#F2F0EA"):
    s = sh(UP, sole, .1) + sh(IN, c, .2)
    s += '<path d="M50 14 C70 14 80 30 82 52 C64 44 36 44 18 54 C20 32 32 14 50 14 Z" fill="#000" fill-opacity=".10"/>'
    s += '<path d="M36 92 C40 80 60 80 64 92 L70 160 C60 152 40 152 31 160 Z" fill="#fff" fill-opacity=".18" stroke="rgba(0,0,0,.25)"/>'
    s += "".join(f'<path d="M{30 - i * .6} {100 + i * 13} L{70 + i * .8} {96 + i * 13}" stroke="{lace}" stroke-width="5" stroke-linecap="round"/><path d="M{30 - i * .6} {100 + i * 13} L{70 + i * .8} {96 + i * 13}" stroke="rgba(0,0,0,.2)" stroke-width="1" transform="translate(0 3)"/>' for i in range(5))
    s += '<path d="M50 160 C70 158 74 178 72 206 C71 230 62 240 50 240 C38 240 29 230 28 206 C26 178 30 158 50 160 Z" fill="#26221F"/><path d="M50 168 C64 168 67 184 66 206 C65 224 58 232 50 232 C42 232 35 224 34 206 C33 184 36 168 50 168 Z" fill="#4A433D"/>'
    return s
def pair(c, sole, gap=14, down=False):
    g = f'<g>{top(c, sole)}</g><g transform="translate({200 + gap} 0) scale(-1 1)">{top(c, sole)}</g>'
    return f'<svg viewBox="-4 -4 {208 + gap} 272" width="420">' + (f'<g transform="rotate(180 {100 + gap / 2} 132)">{g}</g>' if down else g) + '</svg>'
one = lambda c, sole: f'<svg viewBox="-4 -4 108 272" width="230">{top(c, sole)}</svg>'
HI = "M18 176 L14 60 C12 40 16 22 20 14 C40 8 72 8 92 14 C98 34 104 60 120 84 C150 104 190 116 222 124 C244 130 252 146 252 164 L252 176 Z"
def hightop(c, sole, toe=1):
    s = sh(HI, c) + sh("M10 172 H254 Q262 172 262 182 V190 Q262 200 250 200 H20 Q8 200 8 190 V182 Q8 172 10 172 Z", sole, .1)
    s += "".join(f'<path d="M{84 + i * 9} {26 + i * 14} L{112 + i * 12} {30 + i * 13}" stroke="#F4F2EC" stroke-width="5" stroke-linecap="round"/>' for i in range(6)) + '<circle cx="48" cy="52" r="15" fill="#fff" fill-opacity=".8" stroke="rgba(0,0,0,.3)"/>' + line("M214 124 C206 140 206 160 210 172 M20 100 C44 96 60 120 62 172", "rgba(0,0,0,.35)", 1.6)
    return f'<svg viewBox="0 0 270 206" width="480">{s if toe > 0 else f"<g transform=\'translate(270 0) scale(-1 1)\'>{s}</g>"}</svg>'
BOOT = "M22 224 L18 40 C18 24 20 14 24 10 H92 C96 14 98 24 98 40 C98 80 100 118 116 136 C150 150 196 160 224 174 C244 186 250 202 250 224 Z"
def boot(c, sole):
    s = sh(BOOT, c) + sh("M16 222 H254 Q258 222 258 228 V236 H100 V248 Q100 254 94 254 H22 Q14 254 14 246 V228 Q14 222 16 222 Z", sole, .1) + line("M58 14 C54 80 56 120 50 222 M118 138 C110 160 108 190 110 222", "rgba(0,0,0,.35)", 2)
    return f'<svg viewBox="0 0 268 260" width="430">{s}</svg>'
def slide(c, sole):
    s = sh("M8 84 C30 76 60 80 90 84 C130 90 190 92 232 88 C246 88 252 96 252 104 C252 116 244 122 230 122 H24 C10 122 4 112 4 100 C4 92 4 86 8 84 Z", sole, .1) + sh("M112 88 C120 40 150 20 186 26 C212 32 226 60 230 90 C196 98 144 96 112 88 Z", c)
    return f'<svg viewBox="0 0 258 128" width="480">{s}</svg>'
G = {'sh-top-up': (pair('#5C6B78', '#ECE9E1'), 'wood'), 'sh-top-down': (pair('#A83E32', '#F1EFE9', 10, True), 'carpet'), 'sh-one-top': (one('#2E2E30', '#E9E6DD'), 'sheet'), 'sh-hightop': (hightop('#1F2B47', '#F1EEE6'), 'sheet'), 'sh-hightop-left': (hightop('#7A2F2B', '#F1EEE6', -1), 'wood'), 'sh-boot': (boot('#7B5230', '#2A1D14'), 'sheet'), 'sh-slide': (slide('#24272C', '#3A3E45'), 'sheet')}
os.makedirs('z', exist_ok=True)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(device_scale_factor=3, viewport={"width": 700, "height": 900})
    for i, (n, (s, kind)) in enumerate(G.items()):
        pg.set_content(f'<html><body style="margin:0;background:transparent">{v3.DEFS}<div id="g" style="display:inline-block;padding:20px">{s}</div></body></html>'); im = Image.open(io.BytesIO(pg.locator("#g").screenshot(omit_background=True))).convert("RGBA")
        im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()).save(f'g/{n}.png'); mkphotos.photo(f'z/{n}.jpg', [{'png': f'g/{n}.png', 'size': .7, 'rot': [3, -4, 5, 2, -3, 1, 2][i]}], kind, 7000 + i, 40 + i)
    b.close()
S = Image.new('RGB', (7 * 340, 460), 'white')
for i, n in enumerate(G): S.paste(Image.open(f'z/{n}.jpg').resize((336, 448), Image.LANCZOS), (i * 340, 0))
S.save('/tmp/vid/shoescenes.png')
