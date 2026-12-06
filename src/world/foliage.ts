import * as THREE from 'three';
import { applyWeather } from './Weather';
import { Rng } from '../util/random';
import { getTextures } from './textures';
import { windify } from './Vegetation';

/**
 * Follaje con hojas fotográficas: ramilletes de hojas reales en tarjetas con transparencia,
 * frondas para las coníferas, hierba en matas y troncos con corteza. Las normales de las hojas
 * salen del centro de la copa, así la luz baña la copa entera como un volumen suave
 * (como en los juegos actuales) en vez de marcar facetas.
 */

let tex: { leaves: THREE.Texture; fronds: THREE.Texture; grass: THREE.Texture } | null = null;

export async function loadFoliageTextures(maxAniso = 4): Promise<void> {
  const loader = new THREE.TextureLoader();
  const base = `${import.meta.env.BASE_URL}textures/foliage/`;
  try {
    const [leaves, fronds, grass] = await Promise.all(['leaves', 'fronds', 'grass'].map((n) => loader.loadAsync(`${base}${n}.webp`)));
    for (const t of [leaves, fronds, grass]) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
    }
    grass.wrapS = THREE.ClampToEdgeWrapping;
    tex = { leaves, fronds, grass };
  } catch (e) {
    console.warn('Follaje fotográfico no disponible; se usa el sencillo.', e);
  }
}

export const foliageReady = () => !!tex;

// ------------------------------------------------------------------ materiales
type FolMats = { leaves: THREE.MeshStandardMaterial; fronds: THREE.MeshStandardMaterial; grass: THREE.MeshStandardMaterial; bark: THREE.MeshStandardMaterial };
let mats: FolMats | null = null;

/** Luz que atraviesa las hojas: las caras a contraluz se iluminan un poco en vez de quedar negras. */
function translucent(mat: THREE.MeshStandardMaterial, amount: number) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev.call(mat, shader, r);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse += diffuseColor.rgb * ${amount.toFixed(2)} * (0.35 + 0.65 * max(0.0, -dot(normal, vec3(0.0, 0.0, 1.0))));`,
    );
  };
}

export function foliageMaterials(): FolMats {
  if (mats) return mats;
  const t = tex!;
  const card = (map: THREE.Texture, alphaTest: number, rough: number) =>
    new THREE.MeshStandardMaterial({ map, alphaTest, vertexColors: true, side: THREE.DoubleSide, roughness: rough, metalness: 0 });
  const leaves = card(t.leaves, 0.42, 0.72);
  windify(leaves, 0.03, 1.0);
  translucent(leaves, 0.22);
  leaves.customProgramCacheKey = () => 'leaves';
  const fronds = card(t.fronds, 0.4, 0.78);
  windify(fronds, 0.025, 1.2);
  translucent(fronds, 0.16);
  fronds.customProgramCacheKey = () => 'fronds';
  const grass = card(t.grass, 0.36, 0.9);
  windify(grass, 0.12, 0.0);
  grass.customProgramCacheKey = () => 'grassCards';
  const bk = getTextures().bark;
  const bark = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, map: bk.map, normalMap: bk.normalMap, normalScale: new THREE.Vector2(1.2, 1.2),
    aoMap: bk.arm ?? null, roughnessMap: bk.arm ?? null,
  });
  windify(bark, 0.012, 1.6);
  applyWeather(leaves, 0.9);
  applyWeather(fronds, 0.9);
  applyWeather(bark, 0.6);
  mats = { leaves, fronds, grass, bark };
  return mats;
}

// ------------------------------------------------------------------ geometría
class Geo {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: THREE.Color) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }

  get empty() {
    return this.idx.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();

/** Tarjeta: base en `base`, crece por `up` (alto h) y se abre por `right` (ancho w). */
function card(g: Geo, base: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, w: number, h: number,
  rect: [number, number, number, number], color: THREE.Color, normalOf: (p: THREE.Vector3) => THREE.Vector3, shadeBase = 1) {
  const [u0, v0, u1, v1] = rect;
  const corners: [number, number, number, number][] = [[-0.5, 0, u0, v0], [0.5, 0, u1, v0], [0.5, 1, u1, v1], [-0.5, 1, u0, v1]];
  const first = g.pos.length / 3;
  for (const [x, y, u, v] of corners) {
    const p = base.clone().addScaledVector(right, x * w).addScaledVector(up, y * h);
    const c = y === 0 && shadeBase !== 1 ? color.clone().multiplyScalar(shadeBase) : color;
    g.vert(p, normalOf(p), u, v, c);
  }
  g.idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
}

/** Celda del atlas de hojas (2×2). */
const leafCell = (i: number): [number, number, number, number] => {
  const cx = i % 2, cy = Math.floor(i / 2) % 2;
  return [cx * 0.5 + 0.01, 1 - (cy + 1) * 0.5 + 0.01, cx * 0.5 + 0.49, 1 - cy * 0.5 - 0.01];
};
/** Fila del atlas de frondas (4 filas, la base a la izquierda). */
const frondRow = (i: number): [number, number, number, number] => [0, 1 - ((i % 4) + 1) * 0.25, 1, 1 - (i % 4) * 0.25];
/** Mata de hierba (4 columnas). */
export const grassCell = (i: number): [number, number, number, number] => [(i % 4) * 0.25 + 0.004, 0.0, (i % 4) * 0.25 + 0.246, 1];

/** Tronco cónico con corteza (y su UV ajustada para que la corteza no se estire). */
function limb(g: Geo, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, color: THREE.Color, sides = 7, segs = 3) {
  const axis = b.clone().sub(a);
  const len = axis.length();
  axis.normalize();
  const side = Math.abs(axis.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP;
  const ux = new THREE.Vector3().crossVectors(axis, side).normalize();
  const uz = new THREE.Vector3().crossVectors(axis, ux).normalize();
  const first = g.pos.length / 3;
  const around = Math.max(1, Math.round((r0 + r1) * 6));
  for (let j = 0; j <= segs; j++) {
    const t = j / segs;
    const r = r0 + (r1 - r0) * t;
    const c = color.clone().multiplyScalar(0.75 + 0.25 * t);
    const center = a.clone().addScaledVector(axis, len * t);
    for (let i = 0; i <= sides; i++) {
      const ang = (i / sides) * Math.PI * 2;
      const n = ux.clone().multiplyScalar(Math.cos(ang)).addScaledVector(uz, Math.sin(ang));
      g.vert(center.clone().addScaledVector(n, r), n, (i / sides) * around, t * len * 1.6, c);
    }
  }
  const row = sides + 1;
  for (let j = 0; j < segs; j++) for (let i = 0; i < sides; i++) {
    const p = first + j * row + i;
    g.idx.push(p, p + 1, p + row, p + 1, p + row + 1, p + row);
  }
}

export interface FoliageTree {
  bark: THREE.BufferGeometry | null;
  leaves: THREE.BufferGeometry | null;
  fronds: THREE.BufferGeometry | null;
}

/** Copa de hoja ancha: ramilletes alrededor de varios centros, con sombra interior. */
function crown(g: Geo, rng: Rng, blobs: { c: THREE.Vector3; r: number }[], colors: number[], center: THREE.Vector3, radius: number) {
  const normalOf = (p: THREE.Vector3) => tmp.copy(p).sub(center).multiply(new THREE.Vector3(1, 0.8, 1)).normalize().clone();
  for (const b of blobs) {
    const n = Math.round(12 + b.r * b.r * 20);
    for (let k = 0; k < n; k++) {
      // Más hojas en la piel de la copa que dentro
      const dir = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)).normalize();
      const d = Math.pow(rng.next(), 0.45) * b.r;
      const p = b.c.clone().addScaledVector(dir, d);
      const out = p.clone().sub(center).normalize();
      const up = out.clone().multiplyScalar(0.7).addScaledVector(UP, 0.55).add(new THREE.Vector3(rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3))).normalize();
      const right = new THREE.Vector3().crossVectors(up, new THREE.Vector3(rng.range(-1, 1), rng.range(-0.2, 0.2), rng.range(-1, 1)).normalize()).normalize();
      const size = b.r * rng.range(0.85, 1.25);
      const depth = THREE.MathUtils.clamp(p.distanceTo(center) / radius, 0, 1);
      const col = new THREE.Color(rng.pick(colors)).offsetHSL(rng.range(-0.015, 0.015), rng.range(-0.05, 0.05), rng.range(-0.04, 0.04));
      col.multiplyScalar(0.5 + 0.55 * depth + (p.y > center.y ? 0.08 : -0.05));
      card(g, p.clone().addScaledVector(up, -size * 0.45), right, up, size, size, leafCell(rng.int(0, 3)), col, normalOf, 0.8);
    }
  }
}

export function buildFoliageTree(kind: string, rng: Rng, opts: { snowy?: boolean }): FoliageTree | null {
  const bark = new Geo(), leaves = new Geo(), fronds = new Geo();
  const trunkCol = new THREE.Color(0x8a7462);
  switch (kind) {
    case 'oak':
    case 'autumn': {
      const h = rng.range(1.5, 1.9);
      const top = new THREE.Vector3(rng.range(-0.08, 0.08), h, rng.range(-0.08, 0.08));
      limb(bark, new THREE.Vector3(0, -0.1, 0), top, 0.2, 0.11, trunkCol, 8, 4);
      const blobs: { c: THREE.Vector3; r: number }[] = [{ c: new THREE.Vector3(0, h + 0.75, 0), r: 0.85 }];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rng.range(-0.3, 0.3);
        const c = new THREE.Vector3(Math.cos(a) * rng.range(0.55, 0.85), h + rng.range(0.25, 0.9), Math.sin(a) * rng.range(0.55, 0.85));
        blobs.push({ c, r: rng.range(0.55, 0.75) });
        limb(bark, top.clone().setY(h - 0.25 + i * 0.05), c.clone().multiplyScalar(0.8).setY(c.y - 0.1), 0.07, 0.03, trunkCol, 5, 2);
      }
      const cols = kind === 'oak' ? [0x4a7a30, 0x5a8a38, 0x3f6e2c, 0x6a9a40] : [0xd0702c, 0xe4a032, 0xb0402a, 0xd8b440];
      crown(leaves, rng, blobs, cols, new THREE.Vector3(0, h + 0.6, 0), 1.6);
      break;
    }
    case 'birch': {
      const h = rng.range(2.1, 2.5);
      limb(bark, new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.05, h + 0.6, 0), 0.11, 0.05, new THREE.Color(0xf2eee6), 6, 4);
      const blobs = [] as { c: THREE.Vector3; r: number }[];
      for (let i = 0; i < 5; i++) blobs.push({ c: new THREE.Vector3(rng.range(-0.35, 0.35), h - 0.3 + i * 0.28, rng.range(-0.35, 0.35)), r: 0.5 - i * 0.04 });
      crown(leaves, rng, blobs, [0x9ac050, 0x88b048, 0xa8c860], new THREE.Vector3(0, h + 0.2, 0), 1.0);
      break;
    }
    case 'willow': {
      const h = 1.7;
      limb(bark, new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, h, 0), 0.26, 0.16, new THREE.Color(0x7a6a58), 8, 3);
      crown(leaves, rng, [{ c: new THREE.Vector3(0, h + 0.5, 0), r: 1.0 }, { c: new THREE.Vector3(0.5, h + 0.3, 0.3), r: 0.7 }, { c: new THREE.Vector3(-0.5, h + 0.3, -0.2), r: 0.7 }], [0x7a9a48, 0x6a8a3a], new THREE.Vector3(0, h + 0.3, 0), 1.4);
      // Cortinas colgantes de frondas
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2 + rng.range(-0.2, 0.2);
        const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const base = out.clone().multiplyScalar(rng.range(0.85, 1.15)).setY(h + 0.6);
        const right = new THREE.Vector3(-out.z, 0, out.x);
        const down = new THREE.Vector3(0, -1, 0).addScaledVector(out, 0.15).normalize();
        const L = rng.range(1.4, 1.9);
        // La fronda va de la base (u=0) a la punta (u=1): la orientamos colgando
        const rect = frondRow(rng.int(0, 3));
        const c = new THREE.Color(0x8aa850).multiplyScalar(rng.range(0.8, 1));
        const nrm = () => out.clone().addScaledVector(UP, 0.3).normalize();
        const f = fronds.pos.length / 3;
        const w = 0.35;
        for (const [s, t] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] as const) {
          const p = base.clone().addScaledVector(right, s * w).addScaledVector(down, t * L);
          fronds.vert(p, nrm(), rect[0] + t * (rect[2] - rect[0]), s < 0 ? rect[1] : rect[3], c);
        }
        fronds.idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
      }
      break;
    }
    case 'pine': {
      const H = rng.range(3.0, 3.6);
      limb(bark, new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, H, 0), 0.17, 0.03, new THREE.Color(0x7a5a48), 7, 4);
      const tiers = 8;
      const base = new THREE.Color(opts.snowy ? 0x3c5c48 : 0x3a6a3a);
      for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1);
        const y = 0.7 + t * (H - 0.9);
        const R = (1 - t) * 1.25 + 0.22;
        const k = Math.round(7 + (1 - t) * 4);
        for (let j = 0; j < k; j++) {
          const a = (j / k) * Math.PI * 2 + i * 0.7 + rng.range(-0.15, 0.15);
          const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
          const droop = rng.range(0.25, 0.45) + (1 - t) * 0.15;
          const dir = out.clone().multiplyScalar(Math.cos(droop)).setY(-Math.sin(droop)).normalize();
          const side = new THREE.Vector3(-out.z, 0, out.x);
          const tilt = side.clone().multiplyScalar(0.85).addScaledVector(UP, 0.5).normalize();
          const rect = frondRow(rng.int(0, 3));
          const col = base.clone().offsetHSL(rng.range(-0.01, 0.01), 0, rng.range(-0.04, 0.04)).multiplyScalar(0.62 + 0.45 * t + 0.1 * rng.next());
          const snowCol = opts.snowy && rng.chance(0.7) ? col.clone().lerp(new THREE.Color(0xf2f6fa), 0.55) : col;
          const w = R * 0.55;
          const nrm = (p: THREE.Vector3) => tmp.set(p.x, (p.y - y) * 0.5 + 0.55, p.z).normalize().clone();
          const root = new THREE.Vector3(0, y, 0);
          for (const [vec, c] of [[tilt, snowCol], [UP.clone().multiplyScalar(-0.3).addScaledVector(side, 0.95).normalize(), col]] as const) {
            const f = fronds.pos.length / 3;
            for (const [s, tt] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] as const) {
              const p = root.clone().addScaledVector(dir, tt * R).addScaledVector(vec, s * w * (0.4 + tt * 0.6));
              fronds.vert(p, nrm(p), rect[0] + tt * (rect[2] - rect[0]), s < 0 ? rect[1] : rect[3], tt === 0 ? c.clone().multiplyScalar(0.6) : c);
            }
            fronds.idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
          }
        }
      }
      break;
    }
    case 'palm': {
      let x = 0, y = 0;
      for (let i = 0; i < 6; i++) {
        const a = new THREE.Vector3(x, y, 0);
        x += 0.05 * i; y += 0.5;
        limb(bark, a, new THREE.Vector3(x, y, 0), 0.17 - i * 0.012, 0.16 - i * 0.012, new THREE.Color(i % 2 ? 0xb08a60 : 0x9a7a52), 7, 1);
      }
      const top = new THREE.Vector3(x, y, 0);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const L = rng.range(1.3, 1.7);
        const side = new THREE.Vector3(-out.z, 0, out.x);
        const rect = frondRow(rng.int(0, 3));
        const col = new THREE.Color(0x5a9a40).multiplyScalar(rng.range(0.75, 1));
        const f = fronds.pos.length / 3;
        for (const [s, t] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] as const) {
          const p = top.clone().addScaledVector(out, t * L).addScaledVector(side, s * 0.6 * (0.5 + t * 0.5));
          p.y += Math.sin(t * Math.PI * 0.8) * 0.35 - t * t * 0.7;
          fronds.vert(p, out.clone().addScaledVector(UP, 0.8).normalize(), rect[0] + t * (rect[2] - rect[0]), s < 0 ? rect[1] : rect[3], col);
        }
        fronds.idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
      }
      break;
    }
    default:
      return null;
  }
  return { bark: bark.empty ? null : bark.build(), leaves: leaves.empty ? null : leaves.build(), fronds: fronds.empty ? null : fronds.build() };
}

/** Mata de hierba: tres tarjetas cruzadas con la base oscura (oclusión). */
export function grassClump(cell: number, w = 0.55, h = 0.4): THREE.BufferGeometry {
  const g = new Geo();
  const white = new THREE.Color(1, 1, 1);
  const nrm = () => UP.clone();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    card(g, new THREE.Vector3(0, -0.02, 0), right, UP, w, h, grassCell(cell + i), white, nrm, 0.45);
  }
  return g.build();
}
