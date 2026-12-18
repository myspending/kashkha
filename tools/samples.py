"""Render the sample closet garments to transparent PNGs (trimmed, 2x)."""
import io, sys
sys.path.insert(0, "/home/claude/render")
from PIL import Image
from playwright.sync_api import sync_playwright
import v3  # noqa
import v2
import garments2 as g2
import garments3 as g3

OUT = "/home/claude/kashkha-app/app/assets/samples"
S = {
    "overshirt-olive": v2.overshirt("#6A6E44", w=420),
    "blazer-navy": g2.blazer("#22304D", w=420),
    "jacket-denim": v2.overshirt("#5B7BA6", w=420),
    "tee-white": v2.tee("#F6F5F1", w=400),
    "tee-black": v2.tee("#1E1E1E", w=400),
    "shirt-lightblue": g2.shirt("#A9C3DE", w=420),
    "shirt-white": g2.shirt("#F6F5F1", w=420),
    "polo-navy": g3.polo("#23304D", w=400),
    "knit-cream": g2.knit("#EDE5D6", w=420),
    "jeans-dark": v2.jeans("#2C3B5A", w=240),
    "chinos-beige": g2.chinos("#D4BF9A", w=240),
    "trousers-charcoal": g2.chinos("#3B3D42", w=240),
    "shorts-black": g2.shorts("#1E1E1E", w=300),
    "sneakers-white": v2.sneaker(w=440),
    "loafers-brown": g3.shoes("#6E4426", "loafer", "#2A1D14", w=440),
    "shoes-black": g3.shoes("#232323", "oxford", "#0E0E0E", w=440),
    "watch-brown": v2.watch(w=150),
}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_page(device_scale_factor=2, viewport={"width": 600, "height": 700})
    for name, svg in S.items():
        pg.set_content(f'<html><body style="margin:0;background:transparent">{v3.DEFS}<div id="g" style="display:inline-block;padding:20px">{svg}</div></body></html>')
        png = pg.locator("#g").screenshot(omit_background=True)
        im = Image.open(io.BytesIO(png)).convert("RGBA")
        box = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
        im = im.crop(box)
        m = 24
        canvas = Image.new("RGBA", (im.width + 2 * m, im.height + 2 * m), (0, 0, 0, 0))
        canvas.paste(im, (m, m))
        canvas.thumbnail((640, 640), Image.LANCZOS)
        canvas.save(f"{OUT}/{name}.png", optimize=False)
        print(name, canvas.size)
    b.close()
