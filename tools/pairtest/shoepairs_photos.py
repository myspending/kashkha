"""Pairs of shoes from the side as a phone would see them, on a floor: made from the drawn single shoes."""
import os, random
from PIL import Image, ImageEnhance, ImageFilter
import sys; sys.path.insert(0, '/home/claude/render'); sys.path.insert(0, '/home/claude/pairtest'); os.chdir('/home/claude/pairtest')
import mkphotos
random.seed(4)
def pair(n, out, dx, dy, z, kind, rot=0):
    one = Image.open(f'g/{n}.png').convert('RGBA'); one = one.resize((900, int(900 * one.height / one.width)), Image.LANCZOS); w, h = one.size
    far = one.resize((int(w * z), int(h * z)), Image.LANCZOS); a = far.getchannel('A'); far = ImageEnhance.Brightness(far.convert('RGB')).enhance(.86).convert('RGBA'); far.putalpha(a)
    W, H = int(w * 1.8), int(h + w * .8); S = Image.new('RGBA', (W, H), (0, 0, 0, 0)); X, Y = int(w * .4), H - h - 20
    S.alpha_composite(far, (int(X + (w - far.width) / 2 + dx * w), int(H - 20 - dy * w - far.height))); S.alpha_composite(one, (X, Y)); S = S.crop(S.getchannel('A').getbbox()); S.save(f'g/{out}.png')
    mkphotos.photo(f'z/{out}.jpg', [{'png': f'g/{out}.png', 'size': .8, 'rot': rot}], kind, 9000 + len(out), 60)
pair('sh-hightop', 'sh-pair-high', .06, .2, .92, 'wood', 1)
pair('sh-hightop-left', 'sh-pair-left', -.2, .16, .94, 'sheet', -2)
pair('sh-boot', 'sh-pair-boot', .02, .24, .9, 'sheet', 0)
pair('sh-slide', 'sh-pair-slide', -.05, .22, .93, 'wood', 2)
