"""One sneaker from the side, for the film: an orange upper, a white toe and sole, white laces."""
import io, sys, os
sys.path.insert(0, "/home/claude/render"); sys.path.insert(0, "/home/claude/pairtest"); os.chdir('/home/claude/pairtest')
from PIL import Image
from playwright.sync_api import sync_playwright
import v3, v2, mkphotos
from v2 import line
sh = lambda d, c, g=.2, e="rgba(0,0,0,.22)": v2.shaded(d, c, grain=g, edge=e)
UP = "M34 150 C26 128 24 104 30 78 C33 62 40 50 52 47 C64 45 71 54 82 62 C98 73 128 74 148 62 C160 54 168 40 180 32 C190 26 204 28 210 38 C214 46 222 54 236 64 C268 86 306 100 344 108 C384 116 424 120 440 150 Z"
SOLE = "M22 148 Q22 141 30 141 H440 Q458 142 462 152 Q464 170 446 177 Q436 180 424 180 H40 Q24 180 22 164 Z"
def shoe(c='#D9653B', toe='#F1EDE4', heel='#22325A', sole='#F4F1EA'):
    s = sh(UP, c, .3)
    clip = f'<clipPath id="u"><path d="{UP}"/></clipPath>'
    s += clip + f'<g clip-path="url(#u)">'
    s += f'<path d="M362 90 C352 112 354 134 366 156 H460 V90 Z" fill="{toe}"/><path d="M362 90 C352 112 354 134 366 156 H460 V90 Z" fill="url(#lt)"/>'                    # the toe
    s += f'<path d="M14 40 H74 C66 70 70 112 88 156 H14 Z" fill="{heel}"/><path d="M14 40 H74 C66 70 70 112 88 156 H14 Z" fill="url(#lt)"/>'                       # the heel
    s += '<path d="M168 60 C196 78 236 104 290 122 C262 128 214 124 184 112 C168 104 158 84 168 60 Z" fill="#fff" fill-opacity=".12"/></g>'
    s += line("M361 111 C354 124 356 136 366 144 M74 56 C68 82 72 116 86 146 M150 66 C146 92 156 122 176 144 M176 74 C206 98 250 116 300 122", "rgba(0,0,0,.34)", 1.5)
    s += line("M357 112 C350 124 352 136 361 143 M79 58 C73 84 77 116 91 145", "rgba(255,255,255,.35)", 1, dash="4 4")
    s += "".join(f'<path d="M{190 + i * 19} {60 + i * 11.4} L{212 + i * 22} {47 + i * 10.2}" stroke="#F7F4EC" stroke-width="7" stroke-linecap="round"/><path d="M{190 + i * 19} {64 + i * 11.4} L{212 + i * 22} {51 + i * 10.2}" stroke="rgba(0,0,0,.22)" stroke-width="1.2" stroke-linecap="round"/>' for i in range(6))
    s += '<path d="M52 47 C64 45 71 54 82 62 C98 73 128 74 148 62" fill="none" stroke="rgba(0,0,0,.30)" stroke-width="5" stroke-linecap="round"/>'
    s += sh(SOLE, sole, .08) + line("M26 160 H460", heel, 2.6) + line("M24 149 Q24 144 32 144 H440", "rgba(0,0,0,.20)", 1.2) + "".join(line(f"M{x} 168 V178", "rgba(0,0,0,.13)", 1.6) for x in range(300, 446, 12))
    return f'<svg viewBox="14 18 456 168" width="560">{s}</svg>'
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); pg = b.new_page(device_scale_factor=3, viewport={"width": 700, "height": 400})
    pg.set_content(f'<html><body style="margin:0;background:transparent">{v3.DEFS}<div id="g" style="display:inline-block;padding:20px">{shoe()}</div></body></html>'); pg.wait_for_timeout(150)
    im = Image.open(io.BytesIO(pg.locator("#g").screenshot(omit_background=True))).convert("RGBA"); im = im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()); im.save('g/demo-shoe.png'); b.close()
o = mkphotos.smooth; mkphotos.smooth = lambda rng, h, w, cell, amp: o(rng, h, w, cell, amp * (.12 if cell == 260 else 1))      # a shoe is stiff
mkphotos.photo('s/demo-shoe-front.jpg', [{'png': 'g/demo-shoe.png', 'box': (250, 400, 950, 880), 'size': .98, 'rot': -1.2}], 'wood', 9411, 25)
print(im.size)
