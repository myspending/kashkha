"""App icons: black tile, white k, small gold dot. Full-bleed for iOS, padded for maskable."""
import base64
from playwright.sync_api import sync_playwright
F = "/home/claude/kashkha-app/app/fonts/brico-800.woff2"
OUT = "/home/claude/kashkha-app/app/icons"
font = base64.b64encode(open(F, "rb").read()).decode()


def html(scale):
    return f"""<html><head><style>@font-face{{font-family:B;src:url(data:font/woff2;base64,{font}) format('woff2');font-weight:800}}
body{{margin:0}}#i{{width:1024px;height:1024px;position:relative;overflow:hidden;
background:radial-gradient(120% 90% at 30% 10%,#2A2A2E 0%,#141416 45%,#0A0A0B 100%)}}
#k{{position:absolute;left:0;right:0;top:50%;transform:translateY(-54%) scale({scale});text-align:center;font-family:B;font-weight:800;
font-size:760px;line-height:1;color:#F7F5F0;letter-spacing:-.04em}}
#d{{display:inline-block;width:120px;height:120px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#F1E2C4,#C9AE80);margin-left:18px;vertical-align:baseline}}
</style></head><body><div id="i"><div id="k">k<span id="d"></span></div></div></body></html>"""


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 1024, "height": 1024})
    for name, scale in (("full", 1.0), ("mask", 0.72)):
        pg.set_content(html(scale))
        pg.wait_for_timeout(300)
        pg.locator("#i").screenshot(path=f"/tmp/icon-{name}.png")
    b.close()
from PIL import Image
full = Image.open("/tmp/icon-full.png").convert("RGB")
mask = Image.open("/tmp/icon-mask.png").convert("RGB")
for size, name, src in ((180, "apple-touch-icon.png", full), (192, "icon-192.png", full), (512, "icon-512.png", full), (512, "icon-maskable-512.png", mask), (64, "favicon.png", full)):
    src.resize((size, size), Image.LANCZOS).save(f"{OUT}/{name}")
full.resize((256, 256), Image.LANCZOS).save("/home/claude/render/check_icon.png")
print("icons ok")
