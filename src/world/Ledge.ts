import * as THREE from 'three';
import { Biome } from '../data/biomes';
import { MeshBuilder, ICO, CYL, jitter } from '../util/geom';
import { Rng, fbm, smoothstep } from '../util/random';
import { getMaterials } from './materials';
import { getTextures } from './textures';
import { Terrain } from './Terrain';
import { WALL_Z, LEDGE_HALF_W, ledgeFront } from './layout';

const N = 72;

/**
 * La repisa que sale del muro (solo modo pared): la masa de tierra y raíces que
 * cuelga bajo el borde, el corte de tierra en el plano de la pared, los tornapuntas
 * de madera que la sostienen y las enredaderas que caen.
 */
export class Ledge {
  readonly group = new THREE.Group();
  /** Bombillas de la guirnalda (para las partículas de luz nocturna). */
  glows: THREE.Vector3[] = [];
  private soilMat: THREE.MeshStandardMaterial;
  private vineMat: THREE.MeshStandardMaterial;

  constructor(private biome: Biome) {
    const t = getTextures();
    const map = t.soil.map.clone();
    map.needsUpdate = true;
    // Algo de luz propia: la cara inferior nunca recibe sol y quedaría negra
    this.soilMat = new THREE.MeshStandardMaterial({ map, normalMap: t.soil.normalMap, vertexColors: true, roughness: 1, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16 });
    this.vineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
    this.group.name = 'ledge';
  }

  rebuild(terrain: Terrain) {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      (c as THREE.Mesh).geometry?.dispose();
    }
    this.group.add(this.underside(terrain), this.cutFace(terrain), this.supports(), this.vines(terrain), this.decor(terrain));
  }

  /** Masa de tierra bajo la repisa: un "loft" de varias capas que se estrechan hacia el muro. */
  private underside(terrain: Terrain): THREE.Mesh {
    const b = this.biome;
    const layers: { k: number; y: number | null; out: number }[] = [
      { k: 1.0, y: null, out: 0 },
      { k: 1.0, y: -0.28, out: 0.07 }, // labio de hierba que sobresale
      { k: 0.97, y: -0.95, out: 0 },
      { k: 0.82, y: -1.9, out: 0 },
      { k: 0.55, y: -2.85, out: 0 },
      { k: 0.24, y: -3.55, out: 0 },
      { k: 0, y: -3.95, out: -0.45 },
    ];
    const cols = [
      new THREE.Color(b.grass).multiplyScalar(0.75),
      new THREE.Color(b.grass).multiplyScalar(0.5),
      new THREE.Color(0xffffff),
      new THREE.Color(0xd8c8b8),
      new THREE.Color(b.rock).lerp(new THREE.Color(0xffffff), 0.3),
      new THREE.Color(b.rock),
      new THREE.Color(b.rock).multiplyScalar(0.7),
    ];
    const pos: number[] = [], col: number[] = [], uv: number[] = [];
    const grid: THREE.Vector3[][] = [];
    for (let i = 0; i <= N; i++) {
      // Más muestras en los extremos, donde la curva cambia rápido
      const s = -Math.cos((i / N) * Math.PI);
      const x = s * (LEDGE_HALF_W + 0.05);
      const zf = Math.max(ledgeFront(x), WALL_Z - 0.3); // los extremos se esconden tras el muro
      const D = zf - WALL_Z;
      const top = terrain.getHeight(x, zf - 0.02);
      const row: THREE.Vector3[] = [];
      layers.forEach((L, li) => {
        const n = fbm(x * 0.6 + li * 3.1, li * 1.7, 3, 41) - 0.5;
        const y = L.y === null ? top : Math.min(top - 0.05, L.y * (0.55 + 0.45 * smoothstep(0, 2.5, D)) + n * 0.5 * (li > 1 ? 1 : 0.2));
        const z = WALL_Z + D * L.k + L.out + (li > 1 && li < 6 ? n * 0.35 * Math.min(D, 1) : 0);
        row.push(new THREE.Vector3(x, y, z));
      });
      grid.push(row);
    }
    for (let i = 0; i < N; i++) {
      for (let l = 0; l < layers.length - 1; l++) {
        const A0 = grid[i][l], A1 = grid[i + 1][l], B0 = grid[i][l + 1], B1 = grid[i + 1][l + 1];
        const tri = (p: THREE.Vector3, c: THREE.Color) => {
          pos.push(p.x, p.y, p.z);
          col.push(c.r, c.g, c.b);
          uv.push(p.x / 3, p.y / 3);
        };
        tri(A0, cols[l]); tri(B0, cols[l + 1]); tri(B1, cols[l + 1]);
        tri(A0, cols[l]); tri(B1, cols[l + 1]); tri(A1, cols[l]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.soilMat);
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = 'ledgeUnderside';
    return m;
  }

  /** Corte vertical de tierra justo en el plano de la pared (se ve por el hueco a los lados de la repisa). */
  private cutFace(terrain: Terrain): THREE.Mesh {
    const pos: number[] = [], uv: number[] = [], col: number[] = [];
    const z = WALL_Z - 0.06;
    const bottom = -4.2;
    const step = 0.25;
    const half = 11; // sólo hace falta dentro del hueco
    const c1 = new THREE.Color(0xffffff), c2 = new THREE.Color(this.biome.rock).multiplyScalar(0.8);
    for (let x = -half; x < half - 0.001; x += step) {
      const x2 = x + step;
      const ya = terrain.getHeight(x, z), yb = terrain.getHeight(x2, z);
      const v = [[x, ya, c1], [x, bottom, c2], [x2, bottom, c2], [x, ya, c1], [x2, bottom, c2], [x2, yb, c1]] as const;
      for (const [px, py, c] of v) {
        pos.push(px, py, z);
        uv.push(px / 3, py / 3);
        col.push(c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.soilMat);
    m.receiveShadow = true;
    m.name = 'wallCutFace';
    return m;
  }

  /** Tornapuntas de madera clavados al muro + cabezas de vigas asomando por el borde. */
  private supports(): THREE.Mesh {
    const b = new MeshBuilder();
    // Cabezas de vigas que asoman bajo el borde
    for (let x = -7; x <= 7.01; x += 1.75) {
      const zf = ledgeFront(x);
      b.box('timber', 0.2, 0.2, 0.7, x, -0.55, zf - 0.2, 0, 0.8);
    }
    const m = b.build(getMaterials());
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /** Guirnalda de farolillos en el borde, barriles y cajas en las esquinas. */
  private decor(terrain: Terrain): THREE.Mesh {
    const b = new MeshBuilder();
    const rng = new Rng(this.biome.seed + 909);
    this.glows = [];
    const postsX = [-7.2, -3.6, 0, 3.6, 7.2];
    const tops: THREE.Vector3[] = [];
    for (const x of postsX) {
      const z = ledgeFront(x) - 0.45;
      const y = terrain.getHeight(x, z);
      const h = 1.25;
      b.box('timber', 0.11, h, 0.11, x, y + h / 2, z, rng.range(-0.1, 0.1), 0.6, rng.range(-0.04, 0.04));
      b.box('timber', 0.2, 0.06, 0.2, x, y + h, z, 0, 0.6);
      tops.push(new THREE.Vector3(x, y + h - 0.02, z));
    }
    const bulbCols = [0xffd27a, 0xffb060, 0xfff0b0];
    for (let k = 0; k < tops.length - 1; k++) {
      const a = tops[k], c = tops[k + 1];
      const segs = 14;
      let prev = a.clone();
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const p = a.clone().lerp(c, t);
        p.y -= Math.sin(t * Math.PI) * 0.38; // catenaria
        const d = p.clone().sub(prev);
        const mid = prev.clone().add(p).multiplyScalar(0.5);
        b.add('metal', new THREE.BoxGeometry(1, 1, 1), mid.x, mid.y, mid.z, 0, -Math.atan2(d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)), d.length(), 0.015, 0.015, 0);
        if (i % 2 === 0 && i < segs) {
          b.add('glow', ICO, p.x, p.y - 0.06, p.z, 0, 0, 0, 0.07, 0.09, 0.07, 0, rng.pick(bulbCols));
          this.glows.push(new THREE.Vector3(p.x, p.y - 0.06, p.z));
        }
        prev = p;
      }
    }
    // Barriles y cajas en las esquinas de la repisa
    for (const side of [-1, 1]) {
      const x0 = side * 7.9;
      const z0 = ledgeFront(x0) - 0.9;
      const y0 = terrain.getHeight(x0, z0);
      for (let i = 0; i < 3; i++) {
        const x = x0 - side * i * 0.42 + rng.range(-0.05, 0.05), z = z0 + rng.range(-0.25, 0.25);
        b.add('planks', CYL, x, y0 + 0.24, z, 0, rng.next(), 0, 0.36, 0.48, 0.36, 0.5);
        b.add('metal', CYL, x, y0 + 0.36, z, 0, 0, 0, 0.375, 0.03, 0.375, 0);
        b.add('metal', CYL, x, y0 + 0.12, z, 0, 0, 0, 0.375, 0.03, 0.375, 0);
      }
      b.box('planks', 0.42, 0.36, 0.42, x0 + side * 0.1, y0 + 0.18, z0 - 0.55, rng.range(-0.3, 0.3), 0.5);
      b.box('planks', 0.32, 0.28, 0.32, x0 + side * 0.08, y0 + 0.5, z0 - 0.55, rng.range(-0.4, 0.4), 0.5);
    }
    const m = b.build(getMaterials());
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = 'ledgeDecor';
    return m;
  }

  /** Enredaderas que cuelgan del borde de la repisa. */
  private vines(terrain: Terrain): THREE.Mesh {
    const b = new MeshBuilder();
    const rng = new Rng(this.biome.seed + 303);
    const greens = [0x3f6a2a, 0x4f7a32, 0x5f8a3a, 0x355a26, 0x6a9a44];
    const leaf = jitter(ICO.clone(), 0.08, 3);
    for (let v = 0; v < 26; v++) {
      const x = rng.range(-LEDGE_HALF_W * 0.88, LEDGE_HALF_W * 0.88);
      const zf = ledgeFront(x);
      const y0 = terrain.getHeight(x, zf - 0.05) - 0.15;
      const len = rng.range(0.9, 3.2);
      const sway = rng.range(-0.25, 0.25);
      const steps = Math.round(len / 0.11);
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const y = y0 - t * len;
        const off = Math.sin(t * 3 + v) * 0.06;
        const lx = x + sway * t * t + off;
        const lz = zf + 0.08 + t * 0.12 * (1 - t);
        const s = 0.16 * (1 - t * 0.55) * rng.range(0.8, 1.2);
        b.add('v', leaf, lx + rng.range(-0.06, 0.06), y, lz + rng.range(-0.04, 0.04), rng.next() * 3, rng.next() * 3, 0, s, s * 0.45, s, 0, new THREE.Color(rng.pick(greens)));
        if (rng.chance(0.06)) b.add('v', ICO, lx, y - 0.04, lz + 0.06, 0, 0, 0, 0.07, 0.07, 0.07, 0, rng.pick([0xf0e0f8, 0xffd0e0, 0xfff0a0]));
      }
    }
    const m = new THREE.Mesh(b.buildGeometry(), this.vineMat);
    m.castShadow = true;
    m.name = 'vines';
    return m;
  }
}
