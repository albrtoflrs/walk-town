#!/usr/bin/env python3
"""Descarga las texturas CC0 de Poly Haven y las prepara para el juego.

Para cada material genera dos calidades:
  public/textures/<k>.jpg, <k>_n.jpg, <k>_arm.jpg        (512 px, calidad media/baja)
  public/textures/hd/<k>.jpg, <k>_n.jpg, <k>_arm.jpg     (1024 px, calidad alta)
El color medio se ajusta a la paleta del juego (los materiales lo tiñen después);
las capas del terreno se normalizan a gris medio para teñirlas con el color del bioma.
Uso: python3 scripts/fetch_textures.py
"""
import io, json, os, sys, urllib.request
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', 'public')
OUT = os.path.join(ROOT, 'textures')
HD = os.path.join(OUT, 'hd')
os.makedirs(HD, exist_ok=True)

# clave -> (recurso de Poly Haven, modo de color)
#   match:<hex>  ajusta el color medio a ese tono (los materiales multiplican encima)
#   gray:<v>     en escala de grises con ese valor medio (se tiñe por material)
#   detail:<c>   gris con media 0.5 y contraste c (capa de terreno teñida por el bioma)
SETS = {
    'stone':   ('stone_wall_04', 'match:a09a91'),
    'plaster': ('clay_plaster', 'match:c3b59f'),
    'roof':    ('clay_roof_tiles_02', 'gray:0.65'),
    'slate':   ('roof_slates_02', 'gray:0.55'),
    'planks':  ('old_planks_02', 'match:795a3f'),
    'timber':  ('rough_wood', 'match:574130'),
    'cobble':  ('cobblestone_floor_01', 'match:968e82'),
    'thatch':  ('thatch_roof_angled', 'match:988359'),
    'soil':    ('excavated_soil_wall', 'match:5f462f'),
    'wall':    ('clay_plaster', 'wall'),
    'brick':   ('castle_brick_07', 'match:7a553d'),
    'grass':   ('leafy_grass', 'detail:1.35'),
    'dirt':    ('forest_ground_04', 'detail:1.1'),
    'rock':    ('rock_face_03', 'detail:1.0'),
    'bark':    ('bark_brown_02', 'gray:0.62'),
}
HDRI = ('kloofendal_48d_partly_cloudy_puresky', os.path.join(ROOT, 'env', 'sky_1k.hdr'))

UA = {'User-Agent': 'walk-town-asset-script'}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()

def files(asset):
    return json.loads(get(f'https://api.polyhaven.com/files/{asset}'))

def pick(f, kind):
    for k in ([kind] if kind != 'Diffuse' else ['Diffuse', 'diffuse']):
        if k in f:
            return f[k]['1k']['jpg']['url']
    raise KeyError(kind)

def to_np(b):
    return np.asarray(Image.open(io.BytesIO(b)).convert('RGB')).astype(np.float32) / 255.0

def color_fix(img, mode):
    if mode.startswith('match:'):
        target = np.array([int(mode[6 + i * 2: 8 + i * 2], 16) for i in range(3)], np.float32) / 255.0
        lin = img ** 2.2
        mean = lin.reshape(-1, 3).mean(0)
        lin = lin * ((target ** 2.2) / np.maximum(mean, 1e-4))
        return np.clip(lin, 0, 1) ** (1 / 2.2)
    if mode.startswith('gray:'):
        g = (img @ np.array([0.299, 0.587, 0.114], np.float32))[..., None].repeat(3, -1)
        return np.clip(g * (float(mode[5:]) / max(g.mean(), 1e-4)), 0, 1)
    if mode.startswith('detail:'):
        g = img @ np.array([0.299, 0.587, 0.114], np.float32)
        g = 0.5 + (g / max(g.mean(), 1e-4) * 0.5 - 0.5) * float(mode[7:])
        return np.clip(g[..., None].repeat(3, -1), 0, 1)
    if mode == 'wall':  # yeso de habitación: casi blanco, poco contraste
        g = (img @ np.array([0.299, 0.587, 0.114], np.float32))[..., None].repeat(3, -1)
        g = 0.86 + (g - g.mean()) * 0.35
        return np.clip(g * np.array([1.0, 0.985, 0.96], np.float32), 0, 1)
    return img

def save(arr, path, size, q):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8))
    if im.size[0] != size:
        im = im.resize((size, size), Image.LANCZOS)
    im.save(path, quality=q, optimize=True, progressive=True)

only = set(sys.argv[1:])
for key, (asset, mode) in SETS.items():
    if only and key not in only:
        continue
    print('·', key, asset, flush=True)
    f = files(asset)
    diff = color_fix(to_np(get(pick(f, 'Diffuse'))), mode)
    nor = to_np(get(pick(f, 'nor_gl')))
    arm = to_np(get(pick(f, 'arm')))
    if mode == 'wall':
        nor = 0.5 + (nor - 0.5) * 0.5  # relieve suave
        nor[..., 2] = 1.0 - (1.0 - nor[..., 2]) * 0.5
    for d, size, q in ((HD, 1024, 82), (OUT, 512, 84)):
        save(diff, os.path.join(d, f'{key}.jpg'), size, q)
        save(nor, os.path.join(d, f'{key}_n.jpg'), size, q)
        save(arm, os.path.join(d, f'{key}_arm.jpg'), size, q - 6)

if only:
    sys.exit(0)
os.makedirs(os.path.dirname(HDRI[1]), exist_ok=True)
print('· hdri', HDRI[0], flush=True)
open(HDRI[1], 'wb').write(get(files(HDRI[0])['hdri']['1k']['hdr']['url']))
print('listo')
