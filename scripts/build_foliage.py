#!/usr/bin/env python3
"""Fabrica los atlas de follaje a partir de hojas, frondas y hierba reales (Poly Haven, CC0).

  public/textures/foliage/leaves.webp  2×2 ramilletes de hojas (árboles de hoja ancha)
  public/textures/foliage/fronds.webp  4 frondas horizontales (ramas de coníferas)
  public/textures/foliage/grass.webp   4 matas de hierba
Los colores se dejan casi neutros (claros) para que el juego los tiña con el color del bioma.
El color se «sangra» hacia las zonas transparentes para que no salgan bordes oscuros.
Uso: python3 scripts/build_foliage.py
"""
import io, json, math, os, random, urllib.request
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public', 'textures', 'foliage')
os.makedirs(ROOT, exist_ok=True)
UA = {'User-Agent': 'walk-town-asset-script'}
random.seed(7)


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def rgba(asset, diff, alpha):
    f = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
    d = Image.open(io.BytesIO(get(f[diff]['1k']['png']['url']))).convert('RGB')
    a = Image.open(io.BytesIO(get(f[alpha]['1k']['png']['url']))).convert('L')
    d.putalpha(a.resize(d.size))
    return d


def components(img, min_frac=0.002, region=None, aspect=None):
    """Piezas sueltas de una imagen con alfa, cada una recortada y sin restos de las vecinas."""
    w, h = img.size
    s = 256
    m = np.asarray(img.getchannel('A').resize((s, s))) > 100
    if region:
        y0, y1 = int(region[0] * s), int(region[1] * s)
        m[:y0] = False
        m[y1:] = False
    label = np.zeros((s, s), np.int32)
    found = []
    nxt = 0
    for y in range(s):
        for x in range(s):
            if not m[y, x] or label[y, x]:
                continue
            nxt += 1
            q = deque([(y, x)])
            label[y, x] = nxt
            pts = 0
            x0 = x1 = x
            y0 = y1 = y
            while q:
                cy, cx = q.popleft()
                pts += 1
                x0, x1, y0, y1 = min(x0, cx), max(x1, cx), min(y0, cy), max(y1, cy)
                for ny in range(cy - 1, cy + 2):
                    for nx in range(cx - 1, cx + 2):
                        if 0 <= ny < s and 0 <= nx < s and m[ny, nx] and not label[ny, nx]:
                            label[ny, nx] = nxt
                            q.append((ny, nx))
            bw, bh = x1 - x0 + 1, y1 - y0 + 1
            if pts > min_frac * s * s and (not aspect or aspect[0] <= bw / bh <= aspect[1]):
                found.append((pts, nxt, (x0, y0, x1 + 1, y1 + 1)))
    found.sort(reverse=True)
    out = []
    k = w / s
    for _, lab, (x0, y0, x1, y1) in found:
        own = Image.fromarray(((label == lab) * 255).astype(np.uint8)).resize((w, h), Image.NEAREST).filter(ImageFilter.MaxFilter(7))
        box = (max(0, int(x0 * k) - 3), max(0, int(y0 * k) - 3), min(w, int(x1 * k) + 3), min(h, int(y1 * k) + 3))
        piece = img.crop(box)
        a = np.minimum(np.asarray(piece.getchannel('A')), np.asarray(own.crop(box)))
        piece.putalpha(Image.fromarray(a))
        out.append(piece)
    return out


def neutral(im, mean=0.84, keep=0.3):
    """Casi gris claro, con un poco del color original (el juego tiñe encima)."""
    a = np.asarray(im).astype(np.float32) / 255
    rgb, al = a[..., :3], a[..., 3:]
    w = al[..., 0] > 0.5
    luma = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    lm = luma[w].mean() if w.any() else 0.5
    g = luma / lm * mean
    chroma = rgb / np.maximum(luma[..., None], 1e-3)
    out = g[..., None] * ((1 - keep) + keep * chroma / np.maximum(chroma[w].mean(0), 1e-3))
    return Image.fromarray((np.clip(np.concatenate([out, al], -1), 0, 1) * 255).astype(np.uint8), 'RGBA')


def bleed(im):
    """Extiende el color de las hojas por debajo del alfa (evita halos en los mipmaps)."""
    a = np.asarray(im).astype(np.float32) / 255
    rgb, al = a[..., :3], a[..., 3:]
    acc = rgb * al
    wsum = al.copy()
    for r in (2, 6, 16, 40):
        acc_b = np.asarray(Image.fromarray((np.clip(acc, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(r))).astype(np.float32) / 255
        w_b = np.asarray(Image.fromarray((wsum[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(r))).astype(np.float32)[..., None] / 255
        fill = acc_b / np.maximum(w_b, 1e-3)
        rgb = np.where(al > 0.02, rgb, np.where(w_b > 0.01, fill, rgb))
        acc = rgb * np.maximum(al, (w_b > 0.01).astype(np.float32))
        wsum = np.maximum(al, (w_b > 0.01).astype(np.float32))
    return Image.fromarray((np.clip(np.concatenate([rgb, al], -1), 0, 1) * 255).astype(np.uint8), 'RGBA')


def save(im, name, size=None):
    if size:
        im = im.resize(size, Image.LANCZOS)
    im.save(os.path.join(ROOT, name), 'WEBP', quality=86, method=6)
    print('  ', name, os.path.getsize(os.path.join(ROOT, name)) // 1024, 'KB')


# ------------------------------------------------------------------ hojas
print('· hojas')
src = rgba('island_tree_02', 'leaves_diff', 'leaves_alpha')
leaves = [neutral(l) for l in components(src)[:8]]
CELL = 512


def cluster(seed):
    rnd = random.Random(seed)
    c = Image.new('RGBA', (CELL, CELL), (0, 0, 0, 0))
    d = ImageDraw.Draw(c)
    cx, cy = CELL / 2, CELL * 0.55
    # Ramitas
    tips = []
    for i in range(7):
        ang = -math.pi / 2 + rnd.uniform(-1.3, 1.3)
        L = rnd.uniform(0.28, 0.42) * CELL
        tx, ty = cx + math.cos(ang) * L, cy + math.sin(ang) * L * 0.9
        d.line([(cx, CELL * 0.98), (cx + (tx - cx) * 0.3, cy), (tx, ty)], fill=(92, 74, 56, 255), width=rnd.randint(3, 6))
        tips.append((tx, ty))
    # Hojas: de atrás (oscuras) a delante (claras)
    n = 70
    for k in range(n):
        depth = k / n
        r = math.sqrt(rnd.random()) * 0.4 * CELL
        a = rnd.uniform(0, math.tau)
        px, py = cx + math.cos(a) * r, cy - CELL * 0.08 + math.sin(a) * r * 0.85
        leaf = rnd.choice(leaves)
        L = rnd.uniform(0.15, 0.23) * CELL
        sc = L / leaf.size[1]
        lw = max(2, int(leaf.size[0] * sc * rnd.uniform(0.85, 1.1)))
        lh = max(2, int(leaf.size[1] * sc))
        im = leaf.resize((lw, lh), Image.LANCZOS)
        b = rnd.uniform(0.68, 0.86) + depth * 0.3
        arr = np.asarray(im).astype(np.float32)
        arr[..., :3] *= b
        im = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')
        out = math.atan2(px - cx, -(py - (cy + CELL * 0.1)))
        im = im.rotate(-math.degrees(out + rnd.uniform(-0.45, 0.45)), resample=Image.BICUBIC, expand=True)
        c.alpha_composite(im, (int(px - im.size[0] / 2), int(py - im.size[1] / 2)))
    return c


atlas = Image.new('RGBA', (CELL * 2, CELL * 2), (0, 0, 0, 0))
for i in range(4):
    atlas.alpha_composite(cluster(i * 31 + 5), ((i % 2) * CELL, (i // 2) * CELL))
save(bleed(atlas), 'leaves.webp')

# ------------------------------------------------------------------ frondas (coníferas)
print('· frondas')
src = rgba('fern_02', 'Diffuse', 'Alpha')
fronds = components(src)[:4]
atlas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
for i, f in enumerate(fronds):
    f = neutral(f, 0.78, 0.25).rotate(-90, expand=True)  # punta hacia la derecha
    f = f.resize((1024, 256), Image.LANCZOS)
    atlas.alpha_composite(f, (0, i * 256))
save(bleed(atlas), 'fronds.webp')

# ------------------------------------------------------------------ hierba
print('· hierba')
src = rgba('grass_medium_01', 'Diffuse', 'Alpha')
clumps = components(src, 0.003, (0.72, 1.0), (0.7, 3.2))[:4]
atlas = Image.new('RGBA', (1024, 256), (0, 0, 0, 0))
for i, g in enumerate(clumps):
    g = neutral(g, 0.8, 0.3)
    s = min(250 / g.size[0], 250 / g.size[1])
    g = g.resize((max(1, int(g.size[0] * s)), max(1, int(g.size[1] * s))), Image.LANCZOS)
    atlas.alpha_composite(g, (i * 256 + (256 - g.size[0]) // 2, 256 - g.size[1]))
save(bleed(atlas), 'grass.webp')
print('listo')
