"""The two pieces for the 360 film: a white tee with a big print on the back, and blue trousers with pockets on the back."""
import io, sys
sys.path.insert(0, "/home/claude/render"); sys.path.insert(0, "/home/claude/pairtest")
from PIL import Image
from playwright.sync_api import sync_playwright
import v3, v2, mkphotos
from v2 import line, dots
from garments import TEE, TEE_B, TR, svg
FOLDS = lambda k: line("M80 78 Q75 140 83 210 M143 80 Q150 140 140 212 M63 120 Q90 128 112 122 M60 160 Q84 170 104 164 M160 150 Q140 160 122 156", f"rgba(0,0,0,{k})", 4, soft=True)
SUN = '<circle r="{r}" fill="#E2633A"/>'
SMALL = '<g transform="translate(140 62) scale(.2)"><circle r="34" fill="#E2633A"/><path d="M-46 14 Q-34 4 -23 14 T0 14 T23 14 T46 14 V44 H-46 Z" fill="#20304F"/></g>'
BIG = ('<g transform="translate(110 104)"><circle cy="-6" r="33" fill="#E2633A"/>'
       '<path d="M-46 12 Q-34.5 2 -23 12 T0 12 T23 12 T46 12 V20 Q34.5 30 23 20 T0 20 T-23 20 T-46 20 Z" fill="#20304F"/>'
       '<path d="M-46 26 Q-34.5 16 -23 26 T0 26 T23 26 T46 26 V32 Q34.5 42 23 32 T0 32 T-23 32 T-46 32 Z" fill="#20304F"/>'
       '<text y="-52" text-anchor="middle" font-family="Archivo Black, Arial Black, Arial" font-weight="900" font-size="17" letter-spacing="1.2" fill="#20304F">KASHKHA</text></g>')
def tee(c, back):
    d = TEE_B if back else TEE
    s = v2.shaded(d, c, grain=.16, edge="rgba(0,0,0,.10)")
    if back: s += '<path d="M84 16 Q110 20 136 16 L133 22 Q110 27 87 22 Z" fill="#000" fill-opacity=".05" stroke="rgba(0,0,0,.16)" stroke-width=".8"/>'
    else: s += '<path d="M88 18 Q110 36 132 18 Q110 27 88 18 Z" fill="#000" fill-opacity=".14"/><path d="M84 16 Q110 30 136 16 L132 18 Q110 36 88 18 Z" fill="#000" fill-opacity=".04" stroke="rgba(0,0,0,.14)" stroke-width=".8"/>'
    s += line("M21 67 L41 93 M199 67 L179 93 M57 214 H163", "rgba(0,0,0,.13)", 1) + line("M50 30 Q56 56 58 86 M170 30 Q164 56 162 86", "rgba(0,0,0,.10)", 1.2) + FOLDS(.075) + (BIG if back else SMALL)
    return svg("0 0 220 230", s, 400)
def trousers(c, back):
    s = v2.shaded(TR, c, grain=.3) + '<path d="M28 10 H142 L142.6 26 H27.4 Z" fill="#000" fill-opacity=".12"/>'
    for x in ((36, 82, 128) if back else (40, 66, 104, 128)): s += f'<rect x="{x}" y="7" width="6" height="22" rx="1.5" fill="{c}" stroke="rgba(0,0,0,.28)" stroke-width=".8"/>'
    if back: s += line("M27 40 L85 54 L143 40 M85 26 V108", "rgba(0,0,0,.26)", 1.2) + "".join(f'<path d="M{x} 60 H{x + 36} V96 L{x + 18} 105 L{x} 96 Z" fill="#000" fill-opacity=".07" stroke="rgba(0,0,0,.34)" stroke-width="1.3"/>' for x in (36, 98))
    else: s += dots([(85, 18)], 3.6) + line("M85 26 V100 M94 28 V72 Q94 82 85 88 M36 26 Q46 46 28 58 M134 26 Q124 46 142 58", "rgba(0,0,0,.26)", 1.2)
    s += line("M23 284 H79 M91 284 H147", "rgba(0,0,0,.24)", 1.1) + line("M52 118 Q48 200 56 288 M118 118 Q122 200 114 288 M40 150 Q52 158 66 152 M132 196 Q118 204 104 198", "rgba(0,0,0,.14)", 3.4, soft=True)
    return svg("0 0 170 300", s, 240)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(device_scale_factor=3, viewport={"width": 600, "height": 700})
    for name, f, c in (('demo-tee', tee, '#F4F2EC'), ('demo-trousers', trousers, '#50698C')):
        for side in ('front', 'back'):
            pg.set_content(f'<html><body style="margin:0;background:transparent">{v3.DEFS}<div id="g" style="display:inline-block;padding:20px">{f(c, side == "back")}</div></body></html>'); pg.wait_for_timeout(150)
            im = Image.open(io.BytesIO(pg.locator("#g").screenshot(omit_background=True))).convert("RGBA"); im = im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()); im.save(f"/home/claude/pairtest/g/{name}-{side}.png")
    b.close()
# laid by hand, but not as crumpled as the test photos
o = mkphotos.smooth; mkphotos.smooth = lambda rng, h, w, cell, amp: o(rng, h, w, cell, amp * (.45 if cell == 260 else 1))
CX, CY = 600, 641
for name, kind, bg in (('demo-tee', 'wood', 25), ('demo-trousers', 'sheet', 21)):
    for i, side in enumerate(('front', 'back')):
        w, h = 580, 740
        mkphotos.photo(f'/home/claude/pairtest/s/{name}-{side}.jpg', [{'png': f'/home/claude/pairtest/g/{name}-{side}.png', 'box': (CX - w // 2, CY - h // 2, CX + w // 2, CY + h // 2), 'size': .98, 'rot': [1.5, -2.0][i]}], kind, 900 + bg * 10 + i, bg)
S = Image.new('RGB', (2400, 800), 'white')
for k, n in enumerate(('demo-tee-front', 'demo-tee-back', 'demo-trousers-front', 'demo-trousers-back')): S.paste(Image.open(f'/home/claude/pairtest/s/{n}.jpg').resize((600, 800), Image.LANCZOS), (k * 600, 0))
S.save('/tmp/film/demo.png')
