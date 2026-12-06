import * as THREE from 'three';
import { Biome } from '../data/biomes';
import { fbm, smoothstep, clamp, lerp, Rng } from '../util/random';
import { MeshBuilder, BOX, CYL, CONE8, prismGeometry } from '../util/geom';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TERRAIN_W, TERRAIN_D, TERRAIN_CZ, WATER_LEVEL, WALL_Z } from './layout';
import { Terrain, terrainMaterial, RIVER, FALLS, distToPolyline } from './Terrain';
import { getMaterials, MatKey } from './materials';
import { applyHaze } from '../gfx/haze';
import { quality } from '../gfx/quality';
import { HAMLET_SLOTS } from '../data/hamlets';

/**
 * El valle que se ve al fondo, más allá del burgo (sólo en modo pared): campos y bosques,
 * un río, el pueblo amurallado de Burgo Viejo en una loma, un castillo sobre un peñasco
 * y montañas nevadas en el horizonte. Todo se funde con el horizonte por perspectiva aérea.
 */

const X0 = -TERRAIN_W / 2, X1 = TERRAIN_W / 2; // rectángulo del terreno jugable
const Z0 = TERRAIN_CZ - TERRAIN_D / 2; // fondo del terreno (z = -23)
const ZW = WALL_Z; // el valle llega hasta el plano de la pared
const FAR_X = 135, FAR_Z = -185;
/** El valle queda más bajo que el burgo: el agua de allí abajo tiene su propio nivel. */
export const VALLEY_WATER = -3.6;
/** Explanadas del valle donde se pueden anclar aldeas vecinas. */
const SITES = HAMLET_SLOTS.map((s) => new THREE.Vector2(s.wall[0], s.wall[1]));
const ROADS = HAMLET_SLOTS.map((s) => [s.wallStart, s.wallVia, s.wall]);

const TOWN = new THREE.Vector2(-23, -64);
const CASTLE = new THREE.Vector2(27, -90);

/** Coordenadas de una rejilla que se espacia al alejarse (detalle cerca, poco lejos). */
function axis(start: number, edge: number, end: number, fine: number, grow: number, maxStep: number): number[] {
  const out: number[] = [];
  const dir = Math.sign(end - start);
  for (let v = start; dir * (edge - v) > 1e-6; v += dir * fine) out.push(v);
  out.push(edge);
  let step = fine, v = edge;
  while (dir * (end - v) > 1e-6) {
    step = Math.min(step * grow, maxStep);
    v = dir > 0 ? Math.min(v + step, end) : Math.max(v - step, end);
    out.push(v);
  }
  return out;
}

/** Copa con bultos suaves (sin facetas), sombreada por dentro. */
function lumpy(g: THREE.BufferGeometry, amt: number): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { k = 1 + (fbm(v.x * 4 + 3, v.z * 4 + v.y * 3, 2, 5) - 0.5) * amt * 8; seen.set(key, k); }
    p.setXYZ(i, v.x * k, v.y * (1 + (k - 1) * 0.5), v.z * k);
  }
  const m = mergeVertices(g.deleteAttribute('normal'));
  m.computeVertexNormals();
  return m;
}

const bump = (x: number, z: number, c: THREE.Vector2, r: number) => {
  const d = Math.hypot(x - c.x, z - c.y) / r;
  return d >= 1 ? 0 : (1 - d * d) ** 2;
};

export class Backdrop {
  readonly group = new THREE.Group();
  private windowMat: THREE.MeshStandardMaterial;
  readonly mats: Partial<Record<MatKey, THREE.Material>> = {};
  private river: number[][] | null = null;
  private mountainScale = 1;
  private snowLine = 24;
  private built = false;

  constructor(private biome: Biome) {
    this.group.name = 'backdrop';
    const b = biome;
    if (b.waterKind === 'river') this.river = [[-2.5, -23.5], [-6, -34], [-3, -48], [6, -58], [10, -72], [3, -88], [-8, -104], [-14, -125], [-10, -150]];
    if (b.waterKind === 'falls') this.river = [[-9.8, -23.5], [-13, -38], [-8, -52], [-2, -70], [-6, -92], [-16, -112], [-22, -140]];
    if (b.id === 'pantano') this.mountainScale = 0.45;
    if (b.id === 'costa') this.mountainScale = 0.7;
    if (b.id === 'nevado') this.snowLine = 13;
    if (b.id === 'canon' || b.id === 'arcana') this.snowLine = 999;
    // Materiales propios (con neblina): no se tocan los compartidos del burgo
    const base = getMaterials();
    for (const k of Object.keys(base) as MatKey[]) this.mats[k] = applyHaze(base[k].clone());
    this.windowMat = this.mats.window as THREE.MeshStandardMaterial;
    this.windowMat.emissive = new THREE.Color(0xffb35a);
  }

  // ------------------------------------------------------------- relieve
  waterAt(x: number, z: number): number {
    const b = this.biome;
    const n = fbm(x * 0.06, z * 0.06, 3, b.seed + 41) - 0.5;
    let w = 0;
    if (this.river) w = Math.max(w, 1 - smoothstep(1.4, 2.6, distToPolyline(x, z, this.river) + n * 1.5 - smoothstep(-30, -150, z) * 1.5));
    if (b.waterKind === 'lake') w = Math.max(w, 1 - smoothstep(26, 32, Math.hypot((x - 46) * 0.8, (z + 30) * 0.65) + n * 8));
    if (b.waterKind === 'sea') w = Math.max(w, smoothstep(-13, -17, x + n * 6 - smoothstep(-40, -120, z) * 14));
    if (b.waterKind === 'swamp' || b.waterKind === 'pond' || b.waterKind === 'oasis') {
      const p = fbm(x * 0.045 + 3, z * 0.045 - 5, 3, b.seed + 43);
      w = Math.max(w, smoothstep(b.waterKind === 'swamp' ? 0.6 : 0.68, b.waterKind === 'swamp' ? 0.66 : 0.74, p) * (1 - smoothstep(-60, -100, z)));
    }
    // Nunca bajo el pueblo ni el castillo
    let keep = (1 - smoothstep(10, 6, Math.hypot(x - TOWN.x, z - TOWN.y))) * (1 - smoothstep(9, 5, Math.hypot(x - CASTLE.x, z - CASTLE.y)));
    for (const c of SITES) keep *= 1 - smoothstep(10, 6.5, Math.hypot(x - c.x, z - c.y));
    return w * keep;
  }

  /** Altura del valle lejos del burgo (antes de enlazar con el borde del terreno). */
  private valley(x: number, z: number): number {
    const b = this.biome;
    const n = fbm(x * 0.035 + 11, z * 0.035 - 7, 4, b.seed + 21);
    // Fondo del valle bajo la meseta del burgo, que sube hacia los lados y el fondo
    let h = -2.6 + (n - 0.5) * 5 + smoothstep(-30, -70, z) * 1.5;
    const ax = Math.abs(x);
    h += smoothstep(22, 80, ax) * (5 + 18 * fbm(x * 0.05, z * 0.05, 4, b.seed + 23)) * this.mountainScale;
    const ridge = 1 - Math.abs(fbm(x * 0.021, z * 0.03, 5, b.seed + 29) * 2 - 1);
    h += smoothstep(-78, -142, z) * (12 + ridge * 36) * this.mountainScale;
    h += smoothstep(-160, -185, z) * 20 * this.mountainScale; // cierra el horizonte
    if (b.id === 'canon') { // mesetas de arenisca con cortes en escalón
      const k = 4.5, f = h / k;
      h = (Math.floor(f) + smoothstep(0.55, 0.8, f - Math.floor(f))) * k;
    }
    h += 8 * bump(x, z, TOWN, 18);
    h += 17 * Math.pow(bump(x, z, CASTLE, 11), 0.7);
    const w = this.waterAt(x, z);
    if (w > 0) h = lerp(h, Math.min(h, VALLEY_WATER - 1.2), w);
    // Explanadas para las aldeas vecinas
    for (const c of SITES) {
      const k = 1 - smoothstep(6, 11, Math.hypot(x - c.x, z - c.y));
      if (k > 0) h = lerp(h, this.siteLevel(c), k);
    }
    return h;
  }

  private siteCache = new Map<THREE.Vector2, number>();
  /** Altura de la explanada de una aldea: la del valle allí, sin bajar al agua. */
  private siteLevel(c: THREE.Vector2) {
    let v = this.siteCache.get(c);
    if (v === undefined) {
      const b = this.biome;
      const n = fbm(c.x * 0.035 + 11, c.y * 0.035 - 7, 4, b.seed + 21);
      v = Math.max(VALLEY_WATER + 1.4, -2.6 + (n - 0.5) * 5 + smoothstep(-30, -70, c.y) * 1.5 + smoothstep(22, 80, Math.abs(c.x)) * 6 * this.mountainScale);
      this.siteCache.set(c, v);
    }
    return v;
  }

  /** Altura del suelo del valle (o del burgo, dentro de su rectángulo). */
  groundAt(terrain: Terrain, x: number, z: number): number {
    return this.height(terrain, x, z);
  }

  private height(terrain: Terrain, x: number, z: number): number {
    const cx = clamp(x, X0, X1), cz = clamp(z, Z0, ZW);
    const d = Math.hypot(x - cx, z - cz);
    if (d === 0) return terrain.getHeight(x, z);
    return lerp(terrain.getHeight(cx, cz), this.valley(x, z), smoothstep(0, 18, d));
  }

  // ------------------------------------------------------------- montaje
  dispose() {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      (c as THREE.Mesh).geometry?.dispose();
    }
  }

  rebuild(terrain: Terrain) {
    this.dispose();
    const rng = new Rng(this.biome.seed * 3 + 17);
    this.buildGround(terrain);
    this.buildWater();
    this.buildForests(terrain, rng);
    this.buildTown(terrain, rng);
    this.buildCastle(terrain, rng);
    this.built = true;
  }

  get ready() {
    return this.built;
  }

  private buildGround(terrain: Terrain) {
    const b = this.biome;
    const xsR = axis(0, X1, FAR_X, 0.5, 1.12, 7);
    const xs = [...xsR.slice(1).map((v) => -v).reverse(), ...xsR];
    const zs = axis(ZW, Z0, FAR_Z, 0.5, 1.1, 7);
    const W = xs.length, H = zs.length;
    const pos = new Float32Array(W * H * 3);
    const uv = new Float32Array(W * H * 2);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = xs[i], z = zs[j], k = j * W + i;
      pos.set([x, this.height(terrain, x, z), z], k * 3);
      uv.set([x, -z], k * 2);
    }
    const idx: number[] = [];
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const inside = xs[i] >= X0 - 1e-6 && xs[i + 1] <= X1 + 1e-6 && zs[j + 1] >= Z0 - 1e-6;
      if (inside) continue;
      const a = j * W + i, c = a + W;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // Colores y capas como el terreno del burgo, más campos de cultivo y nieve en las cumbres
    const nor = geo.attributes.normal;
    const n = W * H;
    const colors = new Float32Array(n * 3), splat = new Float32Array(n * 3);
    const cG = new THREE.Color(b.grass), cGD = new THREE.Color(b.grassDry), cD = new THREE.Color(b.dirt), cR = new THREE.Color(b.rock);
    const cP = new THREE.Color(b.peak), snow = new THREE.Color(0xf4f6fa);
    const crops = [new THREE.Color(0xc8b25a), new THREE.Color(b.grassDry), new THREE.Color(0x8a6a3a), new THREE.Color(b.grass).multiplyScalar(1.15)];
    const c = new THREE.Color();
    const farm = b.id !== 'canon' && b.id !== 'pantano' && b.id !== 'arcana' && b.id !== 'nevado';
    for (let k = 0; k < n; k++) {
      const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
      const slope = 1 - nor.getY(k);
      const v = fbm(x * 0.08, z * 0.08, 3, b.seed + 3);
      c.copy(cG).lerp(cGD, smoothstep(0.35, 0.75, v));
      // Mosaico de parcelas alrededor del pueblo
      if (farm && slope < 0.08 && y > VALLEY_WATER + 0.3 && y < 6) {
        const near = 1 - smoothstep(24, 46, Math.hypot(x - TOWN.x, z - TOWN.y));
        const cx = Math.floor((x + z * 0.35) / 7), cz = Math.floor((z - x * 0.2) / 5);
        const pick = Math.abs(Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453) % 1;
        if (near > 0 && pick < 0.75) c.lerp(crops[Math.floor(pick * 5.33) % 4], near * 0.85);
      }
      const wl = Math.hypot(x - clamp(x, X0, X1), z - clamp(z, Z0, ZW)) < 18 ? Math.max(WATER_LEVEL, VALLEY_WATER) : VALLEY_WATER;
      c.lerp(cD, smoothstep(0.25, 0.05, y - wl) * 0.9);
      const rock = smoothstep(0.12, 0.38, slope);
      c.lerp(cR, rock);
      c.lerp(cP, smoothstep(this.snowLine * 0.5, this.snowLine * 0.85, y) * 0.5);
      const sn = smoothstep(this.snowLine, this.snowLine + 5, y + (v - 0.5) * 8) * (1 - smoothstep(0.35, 0.6, slope) * 0.7);
      c.lerp(snow, sn);
      colors.set([c.r, c.g, c.b], k * 3);
      const dirt = smoothstep(0.3, 0.06, y - wl) * (1 - rock);
      splat.set([Math.max(0, 1 - rock - dirt) * (1 - sn), dirt, rock + sn * 0.3], k * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('splat', new THREE.BufferAttribute(splat, 3));
    const mesh = new THREE.Mesh(geo, applyHaze(terrainMaterial()));
    mesh.receiveShadow = true;
    mesh.name = 'backdrop-ground';
    this.group.add(mesh);
  }

  private buildWater() {
    const b = this.biome;
    const mat = applyHaze(new THREE.MeshStandardMaterial({ color: new THREE.Color(b.waterDeep).lerp(new THREE.Color(b.water), 0.45), roughness: 0.06, metalness: 0.1, envMapIntensity: 1.4 }));
    // Tres tiras que rodean el terreno jugable (sin solaparse con su agua)
    const strips: [number, number, number, number][] = [
      [-FAR_X, FAR_X, FAR_Z, Z0], [-FAR_X, X0, Z0, ZW - 0.4], [X1, FAR_X, Z0, ZW - 0.4],
    ];
    const geos = strips.map(([x0, x1, z0, z1]) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2));
    for (const g of geos) {
      const m = new THREE.Mesh(g, mat);
      m.position.y = VALLEY_WATER;
      m.name = 'backdrop-water';
      this.group.add(m);
    }
  }

  // ------------------------------------------------------------- bosques
  private buildForests(terrain: Terrain, rng: Rng) {
    const b = this.biome;
    const kinds = b.trees.map((t) => t.kind);
    const conifer = kinds.includes('pine');
    const round = kinds.some((k) => k === 'oak' || k === 'birch' || k === 'autumn' || k === 'willow' || k === 'shroom' || k === 'crystal');
    const palms = kinds.includes('palm') || kinds.includes('cactus');
    const pal: Record<string, number[]> = {
      pine: b.id === 'nevado' ? [0x2a4a36, 0x31523c, 0x253f30] : [0x2b5230, 0x30583a, 0x264a2c],
      round: b.id === 'otono' ? [0xc8642a, 0xe09a2a, 0xa83a22, 0xd8b03a] : b.id === 'arcana' ? [0x5a9a8a, 0x7a6ab0, 0x4a8a7a] : [0x3f6a2a, 0x4f7a32, 0x5a8a3a, 0x46702e],
      palm: [0x5a8a3a, 0x6a9a3a],
    };
    const geoms: { geo: THREE.BufferGeometry; colors: number[] }[] = [];
    if (conifer || (!round && !palms)) {
      const g = new MeshBuilder();
      g.add('v', CYL, 0, 0.4, 0, 0, 0, 0, 0.18, 0.8, 0.18, 0, 0x4a3628);
      g.add('v', lumpy(new THREE.ConeGeometry(0.5, 1, 12, 3), 0.06), 0, 1.35, 0, 0, 0, 0, 1.5, 1.6, 1.5, 0, 0xffffff);
      g.add('v', lumpy(new THREE.ConeGeometry(0.5, 1, 12, 3), 0.06), 0, 2.2, 0, 0, 0.5, 0, 1.05, 1.4, 1.05, 0, 0xffffff);
      geoms.push({ geo: g.buildGeometry(), colors: pal.pine });
    }
    if (round) {
      const g = new MeshBuilder();
      g.add('v', CYL, 0, 0.6, 0, 0, 0, 0, 0.2, 1.2, 0.2, 0, 0x4a3628);
      g.add('v', lumpy(new THREE.IcosahedronGeometry(0.5, 2), 0.09), 0, 1.9, 0, 0, 0, 0, 1.9, 1.6, 1.9, 0, 0xffffff);
      g.add('v', lumpy(new THREE.IcosahedronGeometry(0.5, 2), 0.09), 0.4, 2.4, 0.2, 0, 1, 0, 1.2, 1.0, 1.2, 0, 0xffffff);
      geoms.push({ geo: g.buildGeometry(), colors: pal.round });
    }
    if (palms) {
      const g = new MeshBuilder();
      g.add('v', CYL, 0, 1.0, 0, 0, 0, 0.1, 0.14, 2.0, 0.14, 0, 0x7a6040);
      g.add('v', lumpy(new THREE.IcosahedronGeometry(0.5, 2), 0.08), 0.15, 2.1, 0, 0, 0, 0, 1.6, 0.5, 1.6, 0, 0xffffff);
      geoms.push({ geo: g.buildGeometry(), colors: pal.palm });
    }
    const mat = applyHaze(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    const budget = Math.round((b.id === 'canon' ? 900 : 4200) * b.treeDensity * (0.35 + 0.65 * quality().detail));
    const per = geoms.map(() => [] as THREE.Matrix4[]);
    const tints = geoms.map(() => [] as THREE.Color[]);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let placed = 0;
    for (let t = 0; t < budget * 6 && placed < budget; t++) {
      // Más intentos cerca del burgo (el borde del bosque continúa el del terreno)
      const u = rng.next();
      const x = rng.range(-FAR_X + 4, FAR_X - 4) * (u < 0.35 ? 0.35 : 1);
      const z = lerp(ZW - 3.5, FAR_Z + 20, u < 0.35 ? rng.next() ** 2 * 0.4 : rng.next());
      if (x > X0 - 0.8 && x < X1 + 0.8 && z > Z0 - 0.8) continue;
      const d = Math.hypot(x - clamp(x, X0, X1), z - clamp(z, Z0, ZW));
      const forest = fbm(x * 0.035 - 4, z * 0.035 + 9, 3, b.seed + 51);
      // Bosque denso a los lados del burgo; detrás, prados abiertos para no tapar el valle
      const corridor = Math.abs(x) < 18 && z < Z0 && z > Z0 - 30;
      const dens = smoothstep(0.42, 0.56, forest) * (corridor ? 0.15 : 1) + (d < 10 && !corridor ? 0.5 : 0);
      if (rng.next() > dens) continue;
      if (Math.hypot(x - TOWN.x, z - TOWN.y) < 16 || Math.hypot(x - CASTLE.x, z - CASTLE.y) < 10 || SITES.some((c) => Math.hypot(x - c.x, z - c.y) < 9) || ROADS.some((r) => distToPolyline(x, z, r) < 2.2)) continue;
      const h = this.height(terrain, x, z);
      if (h < VALLEY_WATER + 0.3 || h > this.snowLine - 3) continue;
      if (this.waterAt(x, z) > 0.3) continue;
      const e = 0.8;
      const sl = Math.hypot(this.height(terrain, x + e, z) - this.height(terrain, x - e, z), this.height(terrain, x, z + e) - this.height(terrain, x, z - e)) / (2 * e);
      if (sl > 0.9) continue;
      const k = rng.int(0, geoms.length - 1);
      const sc = rng.range(0.8, 1.3) * (1 + clamp(d / 70, 0, 1) * 0.8);
      q.setFromAxisAngle(up, rng.next() * 6.28);
      m.compose(p.set(x, h - 0.25, z), q, s.set(sc, sc * rng.range(0.85, 1.25), sc));
      per[k].push(m.clone());
      tints[k].push(new THREE.Color(rng.pick(geoms[k].colors)).offsetHSL(0, 0, rng.range(-0.04, 0.04)));
      placed++;
    }
    geoms.forEach((g, k) => {
      if (!per[k].length) return;
      const inst = new THREE.InstancedMesh(g.geo, mat, per[k].length);
      per[k].forEach((mm, i) => { inst.setMatrixAt(i, mm); inst.setColorAt(i, tints[k][i]); });
      inst.computeBoundingSphere();
      inst.name = 'backdrop-trees';
      this.group.add(inst);
    });
  }

  // ------------------------------------------------------------- Burgo Viejo
  private house(bd: MeshBuilder, rng: Rng, x: number, y: number, z: number, ry: number, w: number, d: number, h: number, wall: MatKey, roof: MatKey) {
    const c = Math.cos(ry), s = Math.sin(ry);
    const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    bd.add(wall, BOX, x, y + h / 2 - 0.5, z, 0, ry, 0, w, h + 1, d, 0.6);
    const rh = Math.min(w, d) * rng.range(0.45, 0.7);
    bd.add(roof, prismGeometry(w + 0.25, d + 0.35, rh), x, y + h - 0.02, z, 0, ry, 0, 1, 1, 1, 0.6);
    // Ventanas en la fachada (se encienden de noche)
    const nw = Math.max(1, Math.floor(w / 0.8));
    for (let f = 0; f < (h > 2 ? 2 : 1); f++) for (let i = 0; i < nw; i++) {
      if (rng.chance(0.3)) continue;
      const lx = -w / 2 + (i + 0.5) * (w / nw);
      const [wx, wz] = at(lx, d / 2 + 0.01);
      bd.add('window', BOX, wx, y + 0.75 + f * 1.05, wz, 0, ry, 0, 0.26, 0.34, 0.05, 0);
    }
    if (rng.chance(0.4)) {
      const [cx, cz] = at(w * 0.28, 0);
      bd.add('stone', BOX, cx, y + h + rh * 0.7, cz, 0, ry, 0, 0.26, 0.9, 0.26, 0.5);
    }
  }

  private buildTown(terrain: Terrain, rng: Rng) {
    const bd = new MeshBuilder();
    const b = this.biome;
    const H = (x: number, z: number) => this.height(terrain, x, z);
    const roofs: MatKey[] = b.roofBias ? [b.roofBias as MatKey, 'roofRed', 'roofSlate'] : ['roofRed', 'roofRed', 'roofSlate', 'roofThatch'];
    const walls: MatKey[] = ['plaster', 'plaster', 'stone', 'plaster'];
    const tx = TOWN.x, tz = TOWN.y;
    // Iglesia con campanario en el centro
    const cy = H(tx, tz);
    this.house(bd, rng, tx + 1.2, cy, tz, 0.2, 4.2, 2.2, 3.2, 'stone', 'roofSlate');
    bd.add('stone', BOX, tx - 1.6, cy + 3.2, tz + 0.4, 0, 0.2, 0, 1.6, 7.4, 1.6, 0.6);
    bd.add('roofSlate', CONE8, tx - 1.6, cy + 8.6, tz + 0.4, 0, 0.2, 0, 1.9, 3.6, 1.9, 0.6);
    bd.add('window', BOX, tx - 1.6, cy + 5.6, tz + 1.21, 0, 0.2, 0, 0.5, 0.7, 0.05, 0);
    // Casas en anillos alrededor de la plaza
    const taken: [number, number, number][] = [[tx, tz, 3.4]];
    for (let k = 0; k < 140 && taken.length < 70; k++) {
      const r = 4 + Math.sqrt(rng.next()) * 9.5, a = rng.next() * Math.PI * 2;
      const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r * 0.85;
      const w = rng.range(1.5, 2.6), d = rng.range(1.3, 1.9);
      const rad = Math.max(w, d) * 0.62;
      if (taken.some(([ox, oz, or]) => Math.hypot(ox - x, oz - z) < or + rad)) continue;
      taken.push([x, z, rad]);
      const ry = -a + Math.PI / 2 + rng.range(-0.25, 0.25) + (rng.chance(0.5) ? Math.PI : 0);
      this.house(bd, rng, x, H(x, z), z, ry, w, d, rng.range(1.3, 2.7), rng.pick(walls), rng.pick(roofs));
    }
    // Muralla con torres
    const R = 14.5, segs = 26;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      if (i === 5) continue; // puerta (hacia el burgo)
      const x0 = tx + Math.cos(a0) * R, z0 = tz + Math.sin(a0) * R * 0.85;
      const x1 = tx + Math.cos(a1) * R, z1 = tz + Math.sin(a1) * R * 0.85;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, len = Math.hypot(x1 - x0, z1 - z0);
      const y = Math.min(H(x0, z0), H(x1, z1));
      bd.add('stone', BOX, mx, y + 0.6, mz, 0, -Math.atan2(z1 - z0, x1 - x0), 0, len + 0.3, 3.2, 0.6, 0.6);
      if (i % 4 === 0) {
        bd.add('stone', CYL, x0, y + 1.6, z0, 0, 0, 0, 1.6, 4.6, 1.6, 0.6);
        bd.add('roofRed', CONE8, x0, y + 4.9, z0, 0, 0, 0, 2.0, 2.0, 2.0, 0.6);
      }
    }
    const mesh = bd.build(this.mats as Record<string, THREE.Material>);
    mesh.name = 'backdrop-town';
    this.group.add(mesh);
  }

  private buildCastle(terrain: Terrain, rng: Rng) {
    const bd = new MeshBuilder();
    const cx = CASTLE.x, cz = CASTLE.y;
    const y = this.height(terrain, cx, cz) - 0.6;
    const S = 5.2;
    // Torres en las esquinas y murallas entre ellas
    const corners: [number, number][] = [[-S, -S], [S, -S], [S, S], [-S, S]];
    corners.forEach(([ox, oz], i) => {
      const [nx, nz] = corners[(i + 1) % 4];
      bd.add('stone', BOX, cx + (ox + nx) / 2, y + 2.4, cz + (oz + nz) / 2, 0, ox === nx ? Math.PI / 2 : 0, 0, 2 * S, 4.8, 0.8, 0.6);
      bd.add('stone', CYL, cx + ox, y + 3.4, cz + oz, 0, 0, 0, 2.2, 6.8, 2.2, 0.6);
      bd.add('roofSlate', CONE8, cx + ox, y + 8.2, cz + oz, 0, 0, 0, 2.8, 3.0, 2.8, 0.6);
      bd.add('window', BOX, cx + ox, y + 5.4, cz + oz + 1.11, 0, 0, 0, 0.3, 0.5, 0.05, 0);
    });
    // Torre del homenaje
    bd.add('stone', BOX, cx, y + 5.5, cz, 0, 0.1, 0, 4.4, 11, 4.4, 0.6);
    for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) bd.add('stone', BOX, cx + i * 1.5, y + 11.3, cz + s * 2.05, 0, 0.1, 0, 0.7, 0.7, 0.5, 0.6);
    bd.add('stone', CYL, cx + 1.8, y + 7.5, cz - 1.8, 0, 0, 0, 1.4, 15, 1.4, 0.6);
    bd.add('roofSlate', CONE8, cx + 1.8, y + 16.6, cz - 1.8, 0, 0, 0, 1.9, 3.4, 1.9, 0.6);
    for (let f = 0; f < 3; f++) bd.add('window', BOX, cx + rng.range(-1.2, 1.2), y + 4 + f * 2.4, cz + 2.23, 0, 0.1, 0, 0.32, 0.55, 0.05, 0);
    // Estandarte
    bd.add('metal', CYL, cx + 1.8, y + 19.2, cz - 1.8, 0, 0, 0, 0.06, 2.2, 0.06, 0);
    bd.add('clothRed', BOX, cx + 2.4, y + 19.8, cz - 1.8, 0, 0, 0, 1.1, 0.6, 0.03, 0);
    const mesh = bd.build(this.mats as Record<string, THREE.Material>);
    mesh.name = 'backdrop-castle';
    this.group.add(mesh);
  }

  update(night: number) {
    this.windowMat.emissiveIntensity = 0.1 + night * 3.2;
  }
}
