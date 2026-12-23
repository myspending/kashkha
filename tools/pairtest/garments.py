"""Fronts and backs of made-up clothes, as see-through PNGs (test pictures only)."""
import io, sys
sys.path.insert(0, "/home/claude/render")
from PIL import Image
from playwright.sync_api import sync_playwright
import v3, v2
import garments2 as g2, garments3 as g3
from v2 import line, dots
B, W = "rgba(0,0,0,.22)", "rgba(255,255,255,.28)"

def svg(vb, s, w): return f'<svg viewBox="{vb}" width="{w}">{s}</svg>'
def folds(l="rgba(0,0,0,.12)", h="rgba(255,255,255,.3)"):
    return line("M84 92 Q78 150 86 208 M140 88 Q148 150 138 206 M66 130 Q110 142 156 128", l, 3.5, soft=True) + line("M112 70 Q108 130 114 204", h, 4, soft=True)

TEE = ("M84 16 Q110 30 136 16 L170 28 L206 62 Q209 66 206 70 L186 96 Q183 100 178 97 L162 86 L164 214 Q164 222 156 222 "
       "L64 222 Q56 222 56 214 L58 86 L42 97 Q37 100 34 96 L14 70 Q11 66 14 62 L50 28 Z")
TEE_B = TEE.replace("M84 16 Q110 30 136 16", "M84 16 Q110 20 136 16")
def tee_f(c, art=""): return v2.tee(c, w=400).replace("</svg>", art + "</svg>")
def tee_b(c, art=""):
    s = v2.shaded(TEE_B, c, grain=.18, edge="rgba(0,0,0,.08)")
    s += '<path d="M84 16 Q110 20 136 16 L133 22 Q110 27 87 22 Z" fill="#000" fill-opacity=".07" stroke="rgba(0,0,0,.14)" stroke-width=".8"/>'
    s += line("M21 67 L41 93 M199 67 L179 93 M57 214 H163", "rgba(0,0,0,.12)", 1) + folds() + art
    return svg("0 0 220 230", s, 400)
LOGO = '<g transform="translate(110 104)"><circle r="26" fill="#D8462F"/><path d="M-14 6 L0 -14 L14 6 Z" fill="#FFF4DC"/><rect x="-20" y="34" width="40" height="5" rx="2" fill="#D8462F"/></g>'
SMALL = '<g transform="translate(136 66)"><circle r="7" fill="#D8462F"/><path d="M-4 2 L0 -4 L4 2 Z" fill="#FFF4DC"/></g>'
BIG = '<g transform="translate(110 110)"><rect x="-40" y="-42" width="80" height="84" rx="8" fill="#D8462F"/><path d="M-26 20 L0 -26 L26 20 Z" fill="#FFF4DC"/></g>'

OV = ("M100 22 L78 30 Q56 36 44 46 L8 166 Q7 172 12 174 L28 180 Q33 181 35 176 L70 86 L69 240 Q69 248 77 248 "
      "L163 248 Q171 248 171 240 L170 86 L205 176 Q207 181 212 180 L228 174 Q233 172 232 166 L196 46 Q184 36 162 30 L140 22 Q120 16 100 22 Z")
def over_b(c):
    s = v2.shaded(OV, c)
    s += f'<path d="M92 24 Q120 12 148 24 L152 40 Q120 32 88 40 Z" fill="{c}" stroke="rgba(0,0,0,.28)" stroke-width="1"/><path d="M92 24 Q120 12 148 24 L152 40 Q120 32 88 40 Z" fill="url(#lt)"/>'
    s += line("M73 66 Q120 74 167 66 M112 70 V248 M128 70 V248 M78 30 Q73 58 70 86 M162 30 Q167 58 170 86", "rgba(0,0,0,.24)", 1.2)
    s += line("M14 150 L42 160 M226 150 L198 160 M71 240 H169", "rgba(0,0,0,.25)", 1)
    s += line("M92 110 Q98 170 92 236 M150 110 Q144 176 152 236 M44 80 Q36 120 26 150 M196 80 Q204 120 214 150", "rgba(0,0,0,.2)", 3, soft=True)
    return svg("0 0 240 256", s, 420)
SH = ("M76 20 L90 14 Q100 9 110 14 L124 20 L152 32 Q160 36 162 44 L184 140 L164 146 L140 70 L140 184 Q140 188 136 188 "
      "L64 188 Q60 188 60 184 L60 70 L36 146 L16 140 L38 44 Q40 36 48 32 Z")
def shirt_b(c):
    s = v2.shaded(SH, c, grain=.2, edge=g2._edge(c))
    s += f'<path d="M82 18 Q100 6 118 18 L120 30 Q100 23 80 30 Z" fill="{c}" stroke="rgba(0,0,0,.22)" stroke-width="1"/>'
    s += line("M58 46 Q100 54 142 46 M97 50 V188 M103 50 V188 M60 70 L76 20 M140 70 L124 20 M19 128 L39 134 M181 128 L161 134", "rgba(0,0,0,.18)", 1.1)
    s += line("M78 96 Q84 140 78 180 M122 100 Q116 140 124 180", "rgba(0,0,0,.12)", 3, soft=True)
    return svg("0 0 200 200", s, 420)
PO = ("M82 20 L96 14 Q110 8 124 14 L138 20 L170 30 L204 62 Q207 66 204 70 L186 94 Q183 98 178 95 L162 86 "
      "L164 212 Q164 220 156 220 L64 220 Q56 220 56 212 L58 86 L42 95 Q37 98 34 94 L16 70 Q13 66 16 62 L50 30 Z")
def polo_b(c):
    s = v2.shaded(PO, c, grain=.2, edge="rgba(0,0,0,.1)")
    s += f'<path d="M88 17 Q110 4 132 17 L136 32 Q110 23 84 32 Z" fill="{c}" stroke="{W}" stroke-width="1.2"/>'
    s += line("M21 66 L39 90 M199 66 L181 90 M57 210 H163", W, 1.1) + folds("rgba(0,0,0,.18)", "rgba(255,255,255,.18)")
    return svg("0 0 220 230", s, 400)
KN = ("M76 24 Q100 30 124 24 L152 32 Q160 36 162 44 L182 140 L162 146 L140 72 L140 184 Q140 188 136 188 L64 188 "
      "Q60 188 60 184 L60 72 L38 146 L18 140 L38 44 Q40 36 48 32 Z")
def knit_b(c):
    s = v2.shaded(KN, c, grain=.25, edge=g2._edge(c), extra=f'<path d="{KN}" fill="url(#rib)" opacity=".5"/>')
    s += line("M79 26 Q100 34 121 26 M62 174 H138 M21 130 L41 136 M179 130 L159 136 M60 72 L76 24 M140 72 L124 24", "rgba(0,0,0,.16)", 1.4)
    s += line("M84 80 Q90 130 84 178 M118 84 Q112 130 120 178", "rgba(0,0,0,.1)", 3.5, soft=True)
    return svg("0 0 200 200", s, 420)
TR = ("M28 10 L142 10 L150 290 Q150 296 144 296 L96 296 Q90 296 90 290 L85 110 L80 290 Q80 296 74 296 L26 296 Q20 296 20 290 Z")
def jeans_b(c, st="#C9A24A", denim=True):
    s = v2.shaded(TR, c, grain=.4, extra=f'<path d="{TR}" fill="url(#twill)"/>' if denim else "")
    s += '<path d="M28 10 H142 L142.6 26 H27.4 Z" fill="#000" fill-opacity=".14"/>'
    for x in (36, 82, 128): s += f'<rect x="{x}" y="7" width="6" height="22" rx="1.5" fill="{c}" stroke="rgba(0,0,0,.3)" stroke-width=".8"/>'
    s += line("M27 40 L85 56 L143 40 M85 26 V110 M34 60 H72 V96 L53 106 L34 96 Z M98 60 H136 V96 L117 106 L98 96 Z M23 284 H79 M91 284 H147", st, 1.2, "2.6 2" if denim else None)
    s += '<ellipse cx="52" cy="186" rx="20" ry="44" fill="#fff" fill-opacity=".06" filter="url(#soft2)"/><ellipse cx="118" cy="186" rx="20" ry="44" fill="#fff" fill-opacity=".06" filter="url(#soft2)"/>'
    s += line("M54 122 Q50 200 56 288 M116 122 Q120 200 114 288", "rgba(0,0,0,.2)", 3, soft=True)
    return svg("0 0 170 300", s, 240)
def shorts_b(c):
    d = "M28 10 H142 L150 150 Q150 156 144 156 H96 Q90 156 90 150 L85 70 L80 150 Q80 156 74 156 H26 Q20 156 20 150 Z"
    s = v2.shaded(d, c) + line("M29 22 H141 M85 22 V66 M98 44 H134 V78 H98 Z M22 144 H80 M90 144 H148", W, 1.2)
    return svg("0 0 170 160", s, 300)
BL = ("M74 20 L90 12 Q100 8 110 12 L126 20 L154 30 Q162 34 164 42 L186 144 L164 150 L142 72 L142 186 Q142 190 138 190 "
      "L62 190 Q58 190 58 186 L58 72 L36 150 L14 144 L36 42 Q38 34 46 30 Z")
def blazer_b(c):
    s = v2.shaded(BL, c)
    s += f'<path d="M82 16 Q100 5 118 16 L120 27 Q100 20 80 27 Z" fill="{c}" stroke="{W}" stroke-width="1"/>'
    s += line("M100 24 V160 M100 160 L98 190 M58 72 L74 20 M142 72 L126 20", W, 1.2) + line("M78 100 Q84 140 78 182 M122 104 Q116 140 124 182", "rgba(0,0,0,.25)", 3, soft=True)
    return svg("0 0 200 200", s, 420)

G = {
    "tee-white": (tee_f("#F6F5F1"), tee_b("#F6F5F1")), "tee-black": (tee_f("#1E1E1E"), tee_b("#1E1E1E")),
    "tee-grey": (tee_f("#9A9CA0"), tee_b("#9A9CA0")), "tee-sage-print": (tee_f("#8FA08A", LOGO), tee_b("#8FA08A")),
    "tee-navy-backprint": (tee_f("#23304D", SMALL), tee_b("#23304D", BIG)), "tee-burgundy": (tee_f("#6B1F2E"), tee_b("#6B1F2E")),
    "polo-navy": (g3.polo("#23304D", w=400), polo_b("#23304D")), "polo-green": (g3.polo("#2F5D45", w=400), polo_b("#2F5D45")),
    "shirt-white": (g2.shirt("#F6F5F1", w=420), shirt_b("#F6F5F1")), "shirt-lightblue": (g2.shirt("#A9C3DE", w=420), shirt_b("#A9C3DE")),
    "shirt-pink": (g2.shirt("#E3B9BC", w=420), shirt_b("#E3B9BC")),
    "overshirt-olive": (v2.overshirt("#6A6E44", w=420), over_b("#6A6E44")), "jacket-denim": (v2.overshirt("#5B7BA6", w=420), over_b("#5B7BA6")),
    "knit-cream": (g2.knit("#EDE5D6", w=420), knit_b("#EDE5D6")), "knit-rust": (g2.knit("#B4552D", w=420), knit_b("#B4552D")),
    "blazer-navy": (g2.blazer("#22304D", w=420), blazer_b("#22304D")),
    "jeans-dark": (v2.jeans("#2C3B5A", w=240), jeans_b("#2C3B5A")), "jeans-light": (v2.jeans("#7E9CBF", w=240), jeans_b("#7E9CBF")),
    "chinos-beige": (g2.chinos("#D4BF9A", w=240), jeans_b("#D4BF9A", "rgba(0,0,0,.24)", False)),
    "trousers-charcoal": (g2.chinos("#3B3D42", w=240), jeans_b("#3B3D42", "rgba(255,255,255,.2)", False)),
    "shorts-black": (g2.shorts("#1E1E1E", w=300), shorts_b("#1E1E1E")),
}
if __name__ == "__main__":
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        pg = b.new_page(device_scale_factor=3, viewport={"width": 600, "height": 700})
        for name, pair in G.items():
            for side, s in zip(("front", "back"), pair):
                pg.set_content(f'<html><body style="margin:0;background:transparent">{v3.DEFS}<div id="g" style="display:inline-block;padding:20px">{s}</div></body></html>')
                im = Image.open(io.BytesIO(pg.locator("#g").screenshot(omit_background=True))).convert("RGBA")
                im = im.crop(im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())
                im.save(f"g/{name}-{side}.png")
        b.close()
    print(len(G), "pieces")
