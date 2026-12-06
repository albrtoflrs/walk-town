import * as THREE from 'three';
import { applyWeather } from './Weather';
import { Biome, TreeKind } from '../data/biomes';
import { MeshBuilder, CYL, CYL6, CONE, ICO, SPHERE, jitter } from '../util/geom';
import { Rng } from '../util/random';
import { Terrain } from './Terrain';
import { buildFoliageTree, foliageMaterials, foliageReady, grassClump, FoliageTree } from './foliage';
import { getTextures } from './textures';
import { TERRAIN_W, TERRAIN_D, TERRAIN_CZ, GRID_X0, GRID_W, GRID_Z_FRONT, WATER_LEVEL, isCut, wallCut, WALL_Z } from './layout';

export const windUniform = { value: 0 };

/** Parche del shader estándar para que el follaje se mezca con el viento. */
export function windify(mat: THREE.Material, strength = 0.04, base = 0.5) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(0.0);
      #endif
      float sway = sin(uWindTime*1.3 + ip.x*0.5 + ip.z*0.7) * ${strength.toFixed(3)} + sin(uWindTime*2.9 + ip.x*1.3) * ${(strength * 0.35).toFixed(3)};
      float k = max(0.0, transformed.y - ${base.toFixed(2)});
      transformed.x += sway * k;
      transformed.z += sway * 0.6 * k;`,
    );
  };
  mat.customProgramCacheKey = () => `wind${strength}${base}`;
}

function foliage(b: MeshBuilder, rng: Rng, x: number, y: number, z: number, s: number, color: number, seed: number) {
  const g = jitter(new THREE.IcosahedronGeometry(0.5, 1), 0.07, seed);
  const c = new THREE.Color(color).offsetHSL(rng.range(-0.02, 0.02), 0, rng.range(-0.05, 0.05));
  b.add('v', g, x, y, z, rng.next(), rng.next(), 0, s, s * 0.85, s, 0, c);
}

export function treeGeometry(kind: TreeKind, rng: Rng, biome: Biome): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const trunk = 0x5a4030;
  switch (kind) {
    case 'oak':
    case 'autumn': {
      b.add('v', CYL6, 0, 0.8, 0, 0, 0, 0, 0.32, 1.6, 0.32, 0, trunk);
      b.add('v', CYL6, 0.25, 1.4, 0, 0, 0, -0.7, 0.12, 0.8, 0.12, 0, trunk);
      const cols = kind === 'oak' ? [0x3f6a2a, 0x4f7a32, 0x5a8a3a] : [0xc8642a, 0xe09a2a, 0xa83a22, 0xd8b03a];
      for (let i = 0; i < 5; i++) foliage(b, rng, rng.range(-0.6, 0.6), rng.range(1.9, 2.8), rng.range(-0.6, 0.6), rng.range(1.0, 1.5), rng.pick(cols), i + 7);
      break;
    }
    case 'birch': {
      b.add('v', CYL6, 0, 1.1, 0, 0, 0, 0, 0.18, 2.2, 0.18, 0, 0xe8e4dc);
      for (let i = 0; i < 4; i++) b.add('v', CYL6, 0, 0.4 + i * 0.45, 0, 0, i, 0, 0.19, 0.06, 0.19, 0, 0x2a2622);
      for (let i = 0; i < 4; i++) foliage(b, rng, rng.range(-0.4, 0.4), rng.range(2.0, 3.0), rng.range(-0.4, 0.4), rng.range(0.7, 1.0), rng.pick([0x8ab04a, 0x9ac05a, 0x7aa040]), i + 3);
      break;
    }
    case 'pine': {
      b.add('v', CYL6, 0, 0.5, 0, 0, 0, 0, 0.22, 1.0, 0.22, 0, trunk);
      const col = biome.id === 'nevado' ? 0x2f4f3a : 0x2f5a32;
      for (let i = 0; i < 4; i++) {
        const s = 1.7 - i * 0.35;
        b.add('v', jitter(new THREE.ConeGeometry(0.5, 1, 8, 1).toNonIndexed(), 0.04, i + 1), 0, 1.0 + i * 0.62, 0, 0, rng.next(), 0, s, 1.1, s, 0, new THREE.Color(col).offsetHSL(0, 0, i * 0.02));
        if (biome.id === 'nevado') b.add('v', CONE, 0, 1.25 + i * 0.62, 0, 0, 0, 0, s * 0.7, 0.5, s * 0.7, 0, 0xf4f6fa);
      }
      break;
    }
    case 'willow': {
      b.add('v', CYL6, 0, 0.9, 0, 0, 0, 0, 0.38, 1.8, 0.38, 0, 0x4a3a2a);
      foliage(b, rng, 0, 2.3, 0, 2.0, 0x6a8a3a, 2);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.add('v', CONE, Math.cos(a) * 0.85, 1.4, Math.sin(a) * 0.85, Math.PI, 0, 0, 0.5, 1.6, 0.5, 0, 0x7a9a4a);
      }
      break;
    }
    case 'palm': {
      let x = 0, y = 0;
      for (let i = 0; i < 6; i++) {
        b.add('v', CYL6, x, y + 0.25, 0, 0, 0, -0.08 * i, 0.2 - i * 0.015, 0.52, 0.2 - i * 0.015, 0, i % 2 ? 0x8a6a40 : 0x7a5a38);
        x += 0.04 * i; y += 0.5;
      }
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        b.add('v', new THREE.BoxGeometry(1, 0.04, 0.3), x + Math.cos(a) * 0.55, y - 0.1, Math.sin(a) * 0.55, 0, -a, -0.45, 1.2, 1, 1, 0, 0x4a8a3a);
      }
      break;
    }
    case 'cactus': {
      b.add('v', CYL, 0, 0.8, 0, 0, 0, 0, 0.35, 1.6, 0.35, 0, 0x5a8a4a);
      b.add('v', SPHERE, 0, 1.6, 0, 0, 0, 0, 0.35, 0.3, 0.35, 0, 0x5a8a4a);
      for (const s of [-1, 1]) {
        b.add('v', CYL, s * 0.35, 0.8 + s * 0.1, 0, 0, 0, Math.PI / 2, 0.2, 0.4, 0.2, 0, 0x5a8a4a);
        b.add('v', CYL, s * 0.52, 1.05 + s * 0.1, 0, 0, 0, 0, 0.2, 0.5, 0.2, 0, 0x5a8a4a);
      }
      b.add('v', ICO, 0, 1.78, 0, 0, 0, 0, 0.15, 0.15, 0.15, 0, 0xe86aa0);
      break;
    }
    case 'dead': {
      b.add('v', CYL6, 0, 0.9, 0, 0, 0, 0.05, 0.26, 1.8, 0.26, 0, 0x6a5a4a);
      for (let i = 0; i < 4; i++) b.add('v', CYL6, Math.cos(i * 1.7) * 0.3, 1.3 + i * 0.2, Math.sin(i * 1.7) * 0.3, Math.sin(i) * 0.9, 0, Math.cos(i * 1.7) * 0.9, 0.08, 0.9, 0.08, 0, 0x6a5a4a);
      break;
    }
    case 'crystal': {
      for (let i = 0; i < 5; i++) {
        const h = rng.range(0.8, 2.2);
        b.add('v', new THREE.OctahedronGeometry(0.5, 0), rng.range(-0.4, 0.4), h / 2, rng.range(-0.4, 0.4), rng.range(-0.3, 0.3), rng.next(), rng.range(-0.3, 0.3), 0.35, h, 0.35, 0, rng.pick([0x9a7aff, 0x7ad8ff, 0xd8a8ff]));
      }
      break;
    }
    case 'shroom': {
      b.add('v', CYL, 0, 0.8, 0, 0, 0, 0, 0.3, 1.6, 0.3, 0, 0xeee4d0);
      const cap = rng.pick([0xc03a2a, 0xd8862a, 0x8a5ab0]);
      b.add('v', new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.5, 0, 0, 0, 0, 1.8, 0.9, 1.8, 0, cap);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.1;
        b.add('v', ICO, Math.cos(a) * 0.55, 1.78, Math.sin(a) * 0.55, 0, 0, 0, 0.16, 0.08, 0.16, 0, 0xffffff);
      }
      break;
    }
  }
  return b.buildGeometry();
}

/** Roca redondeada con relieve (sin facetas). */
function smoothRock(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, 4);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 7 + seed) * Math.sin(v.y * 6.3 + seed * 0.7) * Math.sin(v.z * 7.7) * 0.12
      + Math.sin(v.x * 17 + v.z * 13 + seed) * 0.025;
    v.multiplyScalar(1 + n);
    if (v.y < -0.1) v.y = -0.1 + (v.y + 0.1) * 0.3; // base plana, asentada en el suelo
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Árboles, rocas, hierba y flores instanciados (una llamada de dibujo por tipo). */
export class Vegetation {
  readonly group = new THREE.Group();
  private material: THREE.MeshStandardMaterial;
  private glowMat: THREE.MeshStandardMaterial;

  constructor(private biome: Biome) {
    this.material = applyWeather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    windify(this.material, 0.035, 1.2);
    this.glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, emissive: 0x6a4aff, emissiveIntensity: 0.6, transparent: true, opacity: 0.92 });
  }

  rebuild(terrain: Terrain, rows: number) {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
    }
    const b = this.biome;
    const rng = new Rng(b.seed * 7 + rows);
    const zBack = GRID_Z_FRONT - rows;
    const outsideGrid = (x: number, z: number, margin: number) =>
      x < GRID_X0 - margin || x > GRID_X0 + GRID_W + margin || z < zBack - margin;

    // --- Árboles ---
    const total = b.trees.reduce((s, t) => s + t.weight, 0);
    const pickKind = () => {
      let r = rng.next() * total;
      for (const t of b.trees) { if ((r -= t.weight) <= 0) return t.kind; }
      return b.trees[0].kind;
    };
    const variants = new Map<TreeKind, THREE.BufferGeometry[]>();
    const photo = foliageReady();
    const fol = new Map<TreeKind, (FoliageTree | null)[]>();
    const placements = new Map<string, THREE.Matrix4[]>();
    const count = Math.round(230 * b.treeDensity);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let tries = 0, placed = 0;
    const taken: [number, number][] = [];
    while (placed < count && tries < count * 12) {
      tries++;
      const x = rng.range(-TERRAIN_W / 2 + 0.6, TERRAIN_W / 2 - 0.6);
      const z = TERRAIN_CZ + rng.range(-TERRAIN_D / 2 + 0.6, TERRAIN_D / 2 - 0.6);
      if (!outsideGrid(x, z, 0.9)) continue;
      // En la pared: nada de árboles en la repisa (taparían el burgo) ni flotando delante del muro
      if (wallCut.on && z > WALL_Z - 2.2) continue;
      const h = terrain.getHeight(x, z);
      if (h < WATER_LEVEL + 0.15 || terrain.slope(x, z) > 1.1) continue;
      // Menos árboles delante para no tapar la vista de la aldea
      if (z > GRID_Z_FRONT + 0.5 && rng.chance(0.75)) continue;
      // Y un claro justo detrás de la última terraza, para que se vea el fondo del valle
      // y un pasillo de prados detrás, con árboles sueltos, que deja ver el fondo
      if (z < zBack && Math.abs(x) < 8.5 && rng.chance(z > zBack - 3.5 ? 0.8 : 0.94)) continue;
      if (taken.some(([tx, tz]) => (tx - x) ** 2 + (tz - z) ** 2 < 0.9)) continue;
      taken.push([x, z]);
      const kind = pickKind();
      if (photo && !fol.has(kind)) fol.set(kind, [0, 1, 2].map((v) => buildFoliageTree(kind, new Rng(b.seed + v * 13 + kind.length), { snowy: b.id === 'nevado' })));
      if (!variants.has(kind) && !fol.get(kind)?.[0]) variants.set(kind, [0, 1, 2].map((v) => treeGeometry(kind, new Rng(b.seed + v * 13 + kind.length), b)));
      const v = rng.int(0, 2);
      const key = `${kind}:${v}`;
      const sc = rng.range(0.75, 1.25) * (z > GRID_Z_FRONT ? 0.8 : 1);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * Math.PI * 2);
      m.compose(p.set(x, h - 0.05, z), q, s.set(sc, sc * rng.range(0.9, 1.15), sc));
      if (!placements.has(key)) placements.set(key, []);
      placements.get(key)!.push(m.clone());
      placed++;
    }
    for (const [key, mats] of placements) {
      const [kind, v] = key.split(':') as [TreeKind, string];
      const ft = fol.get(kind)?.[+v];
      if (ft) {
        const fm = foliageMaterials();
        for (const [geo, mat, shadow] of [[ft.bark, fm.bark, true], [ft.leaves, fm.leaves, true], [ft.fronds, fm.fronds, true]] as const) {
          if (!geo) continue;
          const inst = new THREE.InstancedMesh(geo, mat, mats.length);
          mats.forEach((mm, i) => inst.setMatrixAt(i, mm));
          inst.castShadow = shadow;
          inst.receiveShadow = true;
          inst.computeBoundingSphere();
          inst.name = 'trees';
          this.group.add(inst);
        }
        continue;
      }
      const geo = variants.get(kind)![+v];
      const inst = new THREE.InstancedMesh(geo, kind === 'crystal' ? this.glowMat : this.material, mats.length);
      mats.forEach((mm, i) => inst.setMatrixAt(i, mm));
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      inst.name = 'trees';
      this.group.add(inst);
    }

    // --- Rocas ---
    const rockGeo = new MeshBuilder();
    const rockG = smoothRock(b.seed);
    const rocks: THREE.Matrix4[] = [];
    for (let i = 0; i < 90; i++) {
      const x = rng.range(-TERRAIN_W / 2 + 0.4, TERRAIN_W / 2 - 0.4), z = TERRAIN_CZ + rng.range(-TERRAIN_D / 2 + 0.4, TERRAIN_D / 2 - 0.4);
      if (!outsideGrid(x, z, 0.5) || isCut(x, z, 0.5)) continue;
      const sc = rng.range(0.25, 0.9);
      q.setFromEuler(new THREE.Euler(rng.next(), rng.next() * 6, rng.next()));
      m.compose(p.set(x, terrain.getHeight(x, z) - sc * 0.15, z), q, s.set(sc, sc * rng.range(0.5, 0.9), sc));
      rocks.push(m.clone());
    }
    const rt = getTextures().rock;
    const rockMesh = new THREE.InstancedMesh(rockG, applyWeather(new THREE.MeshStandardMaterial({ color: new THREE.Color(b.rock).multiplyScalar(1.5), map: rt.map, normalMap: rt.normalMap, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.92, aoMap: rt.arm ?? null })), rocks.length);
    rocks.forEach((mm, i) => rockMesh.setMatrixAt(i, mm));
    rockMesh.castShadow = rockMesh.receiveShadow = true;
    this.group.add(rockMesh);

    // --- Hierba y flores ---
    const tuft = new MeshBuilder();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      tuft.add('v', new THREE.ConeGeometry(0.04, 0.35, 3), Math.cos(a) * 0.05, 0.16, Math.sin(a) * 0.05, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, 1, 1, 1, 0, new THREE.Color(b.grass).offsetHSL(0, 0.05, 0.05 + i * 0.02));
    }
    const tuftG = tuft.buildGeometry();
    const flower = new MeshBuilder();
    flower.add('v', new THREE.CylinderGeometry(0.01, 0.01, 0.3, 3), 0, 0.15, 0, 0, 0, 0, 1, 1, 1, 0, 0x4a7a2a);
    flower.add('v', ICO, 0, 0.3, 0, 0, 0, 0, 0.1, 0.06, 0.1, 0, 0xffffff);
    const flowerG = flower.buildGeometry();
    const nT = Math.round((photo ? 2200 : 1600) * b.grassTufts);
    const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    windify(grassMat, 0.15, 0.0);
    const tufts = photo
      ? new THREE.InstancedMesh(grassClump(rng.int(0, 3), 0.6, 0.42), foliageMaterials().grass, nT)
      : new THREE.InstancedMesh(tuftG, grassMat, nT);
    const grassCol = new THREE.Color(b.grass);
    const flowers = new THREE.InstancedMesh(flowerG, grassMat, Math.round(nT * 0.25));
    let ti = 0, fi = 0;
    for (let i = 0; i < nT * 3 && (ti < nT || fi < flowers.count); i++) {
      const x = rng.range(-TERRAIN_W / 2 + 0.2, TERRAIN_W / 2 - 0.2), z = TERRAIN_CZ + rng.range(-TERRAIN_D / 2 + 0.2, TERRAIN_D / 2 - 0.2);
      if (!outsideGrid(x, z, 0.05) || isCut(x, z, 0.15)) continue;
      const h = terrain.getHeight(x, z);
      if (h < WATER_LEVEL + 0.05 || terrain.slope(x, z) > 0.7) continue;
      const sc = rng.range(0.7, 1.4);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * 6.28);
      m.compose(p.set(x, h, z), q, s.set(sc, sc, sc));
      if (rng.chance(0.2) && fi < flowers.count) {
        flowers.setMatrixAt(fi, m);
        flowers.setColorAt(fi, new THREE.Color(rng.pick(b.flowers)));
        fi++;
      } else if (ti < nT) {
        if (photo) tufts.setColorAt(ti, grassCol.clone().offsetHSL(rng.range(-0.02, 0.02), rng.range(-0.05, 0.05), rng.range(-0.06, 0.08)).multiplyScalar(1.15));
        tufts.setMatrixAt(ti++, m);
      }
    }
    tufts.count = ti;
    flowers.count = fi;
    tufts.receiveShadow = true;
    this.group.add(tufts, flowers);

    // --- Nenúfares/juncos en aguas tranquilas ---
    if (b.waterKind === 'pond' || b.waterKind === 'swamp' || b.waterKind === 'lake') {
      const pad = new THREE.CircleGeometry(0.22, 10, 0.3, Math.PI * 1.8).rotateX(-Math.PI / 2);
      const pads = new THREE.InstancedMesh(pad, new THREE.MeshStandardMaterial({ color: 0x4a7a3a, roughness: 0.7 }), 70);
      let k = 0;
      for (let i = 0; i < 900 && k < 70; i++) {
        const x = rng.range(-12, 12), z = rng.range(-11, 11);
        const h = terrain.getHeight(x, z);
        if (h > WATER_LEVEL - 0.15 || h < WATER_LEVEL - 0.8 || isCut(x, z, 0.3)) continue;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * 6.28);
        const sc = rng.range(0.6, 1.3);
        m.compose(p.set(x, WATER_LEVEL + 0.012, z), q, s.set(sc, 1, sc));
        pads.setMatrixAt(k++, m);
      }
      pads.count = k;
      pads.renderOrder = 3;
      this.group.add(pads);
    }
  }
}
