"""What the phone's camera sees in the tests: one piece (or a few) lying on a bed, front up and then back up."""
from mkphotos import *
CX, CY = 600, 641                                   # the middle of the camera frame in a 1200 x 1600 picture
def one(name, kind, bg, w=560, h=760, base=0):
    for i, side in enumerate(('front', 'back')):
        photo(f's/{name}-{side}.jpg', [{'png': f'g/{name}-{side}.png', 'box': (CX - w // 2, CY - h // 2, CX + w // 2, CY + h // 2), 'size': .98, 'rot': [1.5, -2.0][i], 'base': base if side == 'back' else 0}], kind, 500 + bg * 10 + i, bg)
one('overshirt-olive', 'sheet', 3)
one('polo-navy', 'sheet', 4)
one('jacket-denim', 'wood', 5)
one('jeans-light', 'sheet', 6)
one('tee-sage-print', 'wood', 7)
# a few pieces: fronts, then each turned over in its place
P = [('polo-green', (285, 250, 590, 600)), ('chinos-beige', (610, 230, 900, 700)), ('shorts-black', (300, 640, 590, 960)), ('tee-burgundy', (610, 700, 915, 1020))]
for i, side in enumerate(('front', 'back')):
    photo(f's/few-{side}.jpg', [{'png': f'g/{n}-{side}.png', 'box': b, 'size': .95, 'rot': [2, -2.5][i] * (1 if k % 2 else -1)} for k, (n, b) in enumerate(P)], 'sheet', 900 + i, 11)
# the back photo taken upside down, for the turning check
import cv2
for n in ('overshirt-olive', 'jeans-light', 'polo-navy'):
    im = cv2.imread(f's/{n}-back.jpg'); cv2.imwrite(f's/{n}-back-upside.jpg', cv2.rotate(im[0:1282], cv2.ROTATE_180), [cv2.IMWRITE_JPEG_QUALITY, 90])
