"""Turns the drawn clothes into phone-like photos: laid by hand on a bed, a floor or a carpet."""
import cv2, glob, os, sys
import numpy as np
W, H = 1200, 1600

def smooth(rng, h, w, cell, amp):
    g = rng.normal(0, 1, (h // cell + 3, w // cell + 3)).astype(np.float32)
    return cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC) * amp

def background(kind, rng):
    if kind == 'sheet':                                   # white bed sheet with soft folds
        f = smooth(rng, H, W, 170, 1.) + smooth(rng, H, W, 80, .35)
        s = cv2.Sobel(f, cv2.CV_32F, 1, 1, ksize=5); s = cv2.GaussianBlur(s, (0, 0), 14); s = s / (np.abs(s).max() + 1e-6)
        img = np.ones((H, W, 3), np.float32) * np.array([222, 228, 231], np.float32) * (1 + .055 * s[..., None])
    elif kind == 'wood':
        img = np.zeros((H, W, 3), np.float32)
        x = 0
        while x < W:
            w = int(rng.integers(170, 230)); base = np.array([92, 132, 172], np.float32) * rng.uniform(.9, 1.08)
            g = cv2.resize(rng.normal(0, 1, (H // 60 + 2, max(2, w // 5))).astype(np.float32), (w, H), interpolation=cv2.INTER_CUBIC)
            img[:, x:x + w] = (base * (1 + .05 * g[..., None]))[:, :max(0, min(w, W - x))]
            img[:, x:x + 3] *= .62
            x += w
    elif kind == 'carpet':
        n = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), 2.2); n /= n.std()
        img = np.ones((H, W, 3), np.float32) * np.array([138, 134, 130], np.float32) * (1 + .05 * n[..., None])
    else:                                                 # dark blue blanket
        f = smooth(rng, H, W, 150, 1.); s = cv2.GaussianBlur(cv2.Sobel(f, cv2.CV_32F, 1, 0, ksize=5), (0, 0), 12); s /= np.abs(s).max() + 1e-6
        img = np.ones((H, W, 3), np.float32) * np.array([110, 78, 60], np.float32) * (1 + .10 * s[..., None])
    return img

def lay(img, png, rng, box=None, rot=None, size=None, base=0):
    """puts a see-through picture on the background, a bit crooked and wavy, with a shadow"""
    g = cv2.imread(png, cv2.IMREAD_UNCHANGED).astype(np.float32)
    bx = box or (0, 0, W, H); bw, bh = bx[2] - bx[0], bx[3] - bx[1]
    k = (size or rng.uniform(.76, .86)) * min(bw / g.shape[1], bh / g.shape[0])
    a = (rng.uniform(-6, 6) if rot is None else rot) + base
    M = cv2.getRotationMatrix2D((g.shape[1] / 2, g.shape[0] / 2), a, k)
    if base % 180: k *= min(bw / g.shape[0], bh / g.shape[1]) / min(bw / g.shape[1], bh / g.shape[0]); M = cv2.getRotationMatrix2D((g.shape[1] / 2, g.shape[0] / 2), a, k)
    M[0, 2] += (bx[0] + bx[2]) / 2 - g.shape[1] / 2 + rng.uniform(-.02, .02) * bw
    M[1, 2] += (bx[1] + bx[3]) / 2 - g.shape[0] / 2 + rng.uniform(-.02, .02) * bh
    pre = g.copy(); pre[..., :3] *= g[..., 3:] / 255
    o = cv2.warpAffine(pre, M, (W, H), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR, borderValue=0)
    amp = .016 * min(bw, bh)
    xx, yy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    o = cv2.remap(o, xx + smooth(rng, H, W, 260, amp), yy + smooth(rng, H, W, 260, amp), cv2.INTER_LINEAR)
    al = o[..., 3:] / 255
    sh = cv2.GaussianBlur(np.roll(al[..., 0], (10, 6), (0, 1)), (0, 0), 14)
    img = img * (1 - .30 * sh[..., None])
    return img * (1 - al) + o[..., :3]

def light(img, rng):
    a = rng.uniform(0, 2 * np.pi); xx, yy = np.meshgrid(np.linspace(-1, 1, W), np.linspace(-1, 1, H))
    img = img * (rng.uniform(.93, 1.05) + rng.uniform(.03, .10) * (np.cos(a) * xx + np.sin(a) * yy))[..., None]
    img = img * np.array([rng.uniform(.97, 1.03), 1, rng.uniform(.97, 1.03)])
    return np.clip(img + rng.normal(0, 2.4, img.shape), 0, 255).astype(np.uint8)

def photo(out, items, kind, seed, bgseed):
    img = background(kind, np.random.default_rng(bgseed)); rng = np.random.default_rng(seed)
    for it in items: img = lay(img, it['png'], rng, it.get('box'), it.get('rot'), it.get('size'), it.get('base', 0))
    cv2.imwrite(out, light(img, rng), [cv2.IMWRITE_JPEG_QUALITY, 88])

if __name__ == '__main__':
    names = sorted({os.path.basename(f).rsplit('-', 1)[0] for f in glob.glob('g/*-front.png')})
    dark = {'tee-black', 'trousers-charcoal', 'shorts-black', 'jeans-dark', 'blazer-navy', 'polo-navy', 'tee-navy-backprint'}
    kinds = ['sheet', 'wood', 'carpet', 'blanket']
    for i, n in enumerate(names):
        for k in ('sheet', 'wood' if i % 2 else 'carpet'):
            if n in ('tee-white', 'shirt-white', 'knit-cream') and k == 'sheet': k = 'blanket'
            for s, side in enumerate(('front', 'back')):
                photo(f'p/{n}-{k}-{side}.jpg', [{'png': f'g/{n}-{side}.png'}], k, 1000 * i + 10 * kinds.index(k) + s, 77 * i + kinds.index(k))
    print(len(glob.glob('p/*.jpg')), 'photos')
