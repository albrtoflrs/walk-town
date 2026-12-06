import * as THREE from 'three';
import { Rng, tileFbm, clamp } from '../util/random';

/**
 * Texturas PBR generadas por código (color + relieve -> normal map).
 * Así el juego pesa poco y no depende de descargas; más adelante se pueden
 * sustituir por texturas CC0 (Poly Haven) o generadas por IA con el mismo nombre.
 */

type Painter = (u: number, v: number, px: number, py: number) => [number, number, number, number]; // r,g,b,height

function paint(size: number, fn: Painter, normalStrength = 2) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, h] = fn(x / size, y / size, x, y);
      const i = (y * size + x) * 4;
      img.data[i] = clamp(r, 0, 255);
      img.data[i + 1] = clamp(g, 0, 255);
      img.data[i + 2] = clamp(b, 0, 255);
      img.data[i + 3] = 255;
      height[y * size + x] = h;
    }
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const normalMap = normalFromHeight(height, size, normalStrength);
  return { map, normalMap };
}

function normalFromHeight(h: Float32Array, size: number, strength: number): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export interface TexSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  /** AO (R), rugosidad (G) y metal (B) empaquetados, como los da Poly Haven. */
  arm?: THREE.Texture;
}

export interface Textures {
  stone: TexSet;
  plaster: TexSet;
  roof: TexSet;
  planks: TexSet;
  timber: TexSet;
  cobble: TexSet;
  thatch: TexSet;
  soil: TexSet;
  ground: TexSet;
  bark: TexSet;
  /** Yeso de la pared de tu habitación (modo maqueta). */
  wall: TexSet;
  /** Ladrillo viejo que asoma donde se rompió la pared. */
  brick: TexSet;
  /** Tejado de pizarra. */
  slate: TexSet;
  /** Capas del terreno en gris (se tiñen con los colores del bioma). */
  grass: TexSet;
  dirt: TexSet;
  rock: TexSet;
}

// ------------------------------------------------- texturas fotográficas (CC0)
/** Texturas de Poly Haven (CC0) a 512 px y 1024 px (calidad alta); ver public/textures/LICENSE.md. */
const PHOTO_KEYS = ['stone', 'plaster', 'roof', 'slate', 'planks', 'timber', 'cobble', 'thatch', 'soil', 'wall', 'brick', 'grass', 'dirt', 'rock', 'bark'] as const;
const photos: Partial<Record<keyof Textures, TexSet>> = {};

/** Descarga las texturas fotográficas. Si alguna falla se usa la procedural. Llamar antes de getTextures(). */
export async function loadPhotoTextures(maxAniso = 8, hd = false, onProgress?: (f: number) => void): Promise<void> {
  const loader = new THREE.TextureLoader();
  const base = `${import.meta.env.BASE_URL}textures/`;
  const dir = hd ? `${base}hd/` : base;
  let done = 0;
  await Promise.all(PHOTO_KEYS.map(async (k) => {
    try {
      // El mapa ARM es de baja frecuencia: siempre a 512 px para ahorrar memoria
      const [map, normalMap, arm] = await Promise.all([
        loader.loadAsync(`${dir}${k}.jpg`),
        loader.loadAsync(`${dir}${k}_n.jpg`),
        loader.loadAsync(`${base}${k}_arm.jpg`).catch(() => undefined),
      ]);
      map.colorSpace = THREE.SRGBColorSpace;
      for (const t of [map, normalMap, arm]) {
        if (!t) continue;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = maxAniso;
      }
      photos[k] = { map, normalMap, arm };
      onProgress?.(++done / PHOTO_KEYS.length);
    } catch (e) {
      console.warn('Textura no disponible, se usa la procedural:', k, e);
    }
  }));
}

function stoneWall(size: number): TexSet {
  const rng = new Rng(11);
  const rows = 8;
  const rowOffsets: number[] = [];
  const joints: number[][] = [];
  for (let r = 0; r < rows; r++) {
    rowOffsets.push(rng.next());
    const js: number[] = [0];
    let x = 0;
    while (x < 1) {
      x += rng.range(0.16, 0.32);
      js.push(Math.min(x, 1));
    }
    js[js.length - 1] = 1;
    joints.push(js);
  }
  return paint(size, (u, v) => {
    const r = Math.floor(v * rows);
    const fy = v * rows - r;
    const uu = (u + rowOffsets[r] * 0.5) % 1;
    const js = joints[r];
    let k = 0;
    while (k < js.length - 1 && js[k + 1] < uu) k++;
    const a = js[k], b = js[k + 1];
    const fx = (uu - a) / (b - a);
    const edge = Math.min(fx * (b - a) * 9, (1 - fx) * (b - a) * 9, fy * 1.6, (1 - fy) * 1.6);
    const n = tileFbm(u, v, 8, 4, 3);
    const tone = 0.75 + ((r * 7 + k * 13) % 9) / 30;
    const mortar = edge < 0.08;
    const h = mortar ? 0 : clamp(edge * 4, 0, 1) * 0.8 + n * 0.3;
    const base = mortar ? 0.55 : tone * (0.8 + n * 0.4);
    return [base * 205, base * 196, base * 182, h];
  }, 3);
}

function plaster(size: number): TexSet {
  return paint(size, (u, v) => {
    const n = tileFbm(u, v, 6, 5, 21);
    const stain = tileFbm(u, v, 2, 3, 22);
    const k = 0.9 + n * 0.12 - Math.max(0, stain - 0.6) * 0.4;
    return [k * 236, k * 226, k * 204, n];
  }, 1.2);
}

function roofTiles(size: number): TexSet {
  const rows = 8, cols = 6;
  return paint(size, (u, v) => {
    const r = Math.floor(v * rows);
    const fy = v * rows - r;
    const uu = (u * cols + (r % 2) * 0.5) % cols;
    const c = Math.floor(uu);
    const fx = uu - c;
    const arc = Math.pow(Math.abs(fx - 0.5) * 2, 2) * 0.35;
    const inTile = fy > arc;
    const n = tileFbm(u, v, 8, 3, 31);
    const shade = inTile ? 0.65 + fy * 0.4 : 0.35;
    const tone = 0.85 + ((r * 5 + c * 3) % 7) / 25;
    const k = shade * tone * (0.85 + n * 0.3);
    return [k * 255, k * 245, k * 235, inTile ? fy : 0];
  }, 4);
}

function planks(size: number): TexSet {
  const boards = 5;
  return paint(size, (u, v) => {
    const b = Math.floor(u * boards);
    const fx = u * boards - b;
    const grain = tileFbm(u * 0.3 + b * 0.17, v, 4, 3, 41 + b);
    const lines = Math.sin((v * 40 + grain * 8 + b * 3) * Math.PI) * 0.5 + 0.5;
    const gap = fx < 0.04 || fx > 0.96;
    const tone = 0.8 + (b % 3) * 0.08;
    const k = gap ? 0.3 : tone * (0.75 + lines * 0.15 + grain * 0.2);
    return [k * 170, k * 122, k * 80, gap ? 0 : 0.6 + lines * 0.1];
  }, 3);
}

function timber(size: number): TexSet {
  return paint(size, (u, v) => {
    const grain = tileFbm(u, v * 0.2, 6, 4, 51);
    const lines = Math.sin((u * 30 + grain * 10) * Math.PI) * 0.5 + 0.5;
    const k = 0.55 + lines * 0.15 + grain * 0.2;
    return [k * 110, k * 74, k * 48, lines];
  }, 2);
}

function cobble(size: number): TexSet {
  const rng = new Rng(61);
  const cells = 6;
  const pts: [number, number, number][] = [];
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) pts.push([(x + rng.range(0.2, 0.8)) / cells, (y + rng.range(0.2, 0.8)) / cells, rng.next()]);
  return paint(size, (u, v) => {
    let d1 = 9, d2 = 9, tone = 0;
    for (const [px, py, t] of pts) {
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const d = Math.hypot(u - px - ox, v - py - oy);
        if (d < d1) { d2 = d1; d1 = d; tone = t; } else if (d < d2) d2 = d;
      }
    }
    const edge = (d2 - d1) * cells;
    const h = clamp(edge * 3, 0, 1);
    const n = tileFbm(u, v, 8, 3, 62);
    const k = (h < 0.15 ? 0.4 : 0.7 + tone * 0.25) * (0.85 + n * 0.3);
    return [k * 190, k * 182, k * 170, h];
  }, 4);
}

function thatch(size: number): TexSet {
  return paint(size, (u, v) => {
    const n = tileFbm(u * 6, v * 0.5, 8, 3, 71);
    const strands = Math.sin((u * 90 + n * 12) * Math.PI) * 0.5 + 0.5;
    const rows = (v * 6) % 1;
    const k = 0.6 + strands * 0.25 + rows * 0.15;
    return [k * 214, k * 180, k * 110, strands * 0.5 + rows * 0.5];
  }, 3);
}

function soil(size: number): TexSet {
  const rng = new Rng(81);
  const bands = Array.from({ length: 8 }, () => rng.range(0.55, 1));
  return paint(size, (u, v) => {
    const wob = tileFbm(u, v, 4, 3, 82) * 0.15;
    const bi = Math.floor(((v + wob) % 1) * bands.length);
    const n = tileFbm(u, v, 16, 3, 83);
    const pebble = n > 0.68;
    const k = bands[bi] * (0.8 + n * 0.3);
    return pebble ? [k * 160, k * 150, k * 140, 1] : [k * 120, k * 86, k * 58, n * 0.4];
  }, 2);
}

function ground(size: number): TexSet {
  return paint(size, (u, v) => {
    const n = tileFbm(u, v, 8, 5, 91);
    const blades = tileFbm(u, v, 64, 2, 92);
    const k = 0.78 + n * 0.25 + blades * 0.12;
    return [k * 255, k * 255, k * 255, n * 0.5 + blades * 0.5];
  }, 1.5);
}

function bark(size: number): TexSet {
  return paint(size, (u, v) => {
    const n = tileFbm(u * 4, v * 0.6, 6, 4, 101);
    const ridges = Math.abs(Math.sin((u * 14 + n * 3) * Math.PI));
    const k = 0.5 + ridges * 0.35 + n * 0.15;
    return [k * 120, k * 92, k * 70, ridges];
  }, 3);
}

let cache: Textures | null = null;

export function getTextures(): Textures {
  if (cache) return cache;
  cache = {
    stone: photos.stone ?? stoneWall(256),
    plaster: photos.plaster ?? plaster(128),
    roof: photos.roof ?? roofTiles(256),
    planks: photos.planks ?? planks(256),
    timber: photos.timber ?? timber(128),
    cobble: photos.cobble ?? cobble(256),
    thatch: photos.thatch ?? thatch(128),
    soil: photos.soil ?? soil(256),
    ground: ground(256),
    bark: photos.bark ?? bark(128),
    wall: photos.wall ?? plaster(128),
    brick: photos.brick ?? stoneWall(256),
    slate: photos.slate ?? photos.roof ?? roofTiles(256),
    grass: photos.grass ?? ground(256),
    dirt: photos.dirt ?? ground(256),
    rock: photos.rock ?? ground(256),
  };
  return cache;
}
