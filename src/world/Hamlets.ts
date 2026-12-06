import * as THREE from 'three';
import { Biome } from '../data/biomes';
import { HAMLET_SLOTS, HamletSlot, hamletKind, hamletSize } from '../data/hamlets';
import type { HamletState, PlaceMode } from '../game/types';
import { MeshBuilder, BOX, CYL, CYL6, ICO } from '../util/geom';
import { Rng, fbm, smoothstep, clamp, hashString } from '../util/random';
import { builders } from './buildings';
import { getMaterials } from './materials';
import { getTextures } from './textures';
import { Terrain, terrainMaterial } from './Terrain';
import { Backdrop, VALLEY_WATER } from './Backdrop';
import { buildFoliageTree, foliageMaterials, foliageReady } from './foliage';
import { treeGeometry } from './Vegetation';
import { applyHaze } from '../gfx/haze';
import { TERRAIN_W, TERRAIN_CZ, TERRAIN_D } from './layout';

const TABLE = -2.6; // base del diorama (la «mesa»)
const ISLAND_R = 8;
const SMALL_R = 3.4;

type Ground = (x: number, z: number) => number;

/**
 * Aldeas vecinas ancladas al burgo.
 *  - Mesa (suelo/maqueta): islas de tierra con su corte de estratos, unidas al burgo por puentes de caballete.
 *  - Pared: aldeas en explanadas del valle, con caminos de tierra y puentes de piedra sobre el río.
 * Las parcelas libres se ven como islotes (o una estaca con banderín) que invitan a fundar.
 */
export class Hamlets {
  readonly group = new THREE.Group();
  private hazed = new Map<THREE.Material, THREE.Material>();
  private roadMat: THREE.MeshStandardMaterial | null = null;
  private topMat: THREE.MeshStandardMaterial | null = null;
  private flags: THREE.Object3D[] = [];
  private t = 0;
  /** Centros (para la cámara): id de parcela → punto. */
  readonly centers = new Map<string, THREE.Vector3>();

  constructor(private biome: Biome) {
    this.group.name = 'hamlets';
  }

  dispose() {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      c.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    this.flags = [];
    this.centers.clear();
  }

  rebuild(list: HamletState[], mode: PlaceMode, terrain: Terrain, backdrop: Backdrop | null) {
    this.dispose();
    const wall = mode === 'wall';
    if (wall && !backdrop?.ready) return;
    for (const slot of HAMLET_SLOTS) {
      const h = list.find((x) => x.slot === slot.id);
      if (wall) this.buildValley(slot, h, terrain, backdrop!);
      else this.buildIsland(slot, h, terrain);
    }
  }

  update(dt: number) {
    this.t += dt;
    this.flags.forEach((f, i) => { f.rotation.y = Math.sin(this.t * 2.2 + i) * 0.35; f.scale.x = 0.85 + Math.sin(this.t * 5 + i * 2) * 0.15; });
    for (const [orig, clone] of this.hazed) {
      const o = orig as THREE.MeshStandardMaterial, c = clone as THREE.MeshStandardMaterial;
      if (o.emissiveIntensity !== undefined) c.emissiveIntensity = o.emissiveIntensity;
    }
  }

  // ------------------------------------------------------------------ materiales
  private haze(obj: THREE.Object3D) {
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const one = (mat: THREE.Material) => {
        let c = this.hazed.get(mat);
        if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return mat; // la bruma sólo sabe de materiales PBR
        if (!c) { c = applyHaze(mat.clone()); this.hazed.set(mat, c); }
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material);
    });
  }

  private road(): THREE.MeshStandardMaterial {
    if (this.roadMat) return this.roadMat;
    const t = getTextures();
    const map = t.dirt.map.clone();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.needsUpdate = true;
    const nm = t.dirt.normalMap?.clone();
    if (nm) { nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.needsUpdate = true; }
    this.roadMat = new THREE.MeshStandardMaterial({ map, normalMap: nm ?? null, color: 0xc8b090, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return this.roadMat;
  }

  private top(): THREE.MeshStandardMaterial {
    return (this.topMat ??= terrainMaterial());
  }

  // ------------------------------------------------------------------ aldea
  /** Casas en corro alrededor de una plaza, mirando al centro; árboles alrededor. */
  private village(parent: THREE.Group, state: HamletState, cx: number, cz: number, ground: Ground, radius: number, scale: number, rng: Rng, approach: number) {
    const kind = hamletKind(state.kind);
    const n = hamletSize(state.level);
    const list = kind.buildings.slice(0, n);
    const ring = radius * 0.55;
    list.forEach((type, i) => {
      // El hueco del camino queda libre (en `approach`)
      const a = approach + Math.PI / n + (i / n) * Math.PI * 2 * 0.86 + 0.25;
      const r = ring * (i % 2 ? 1 : 0.82) + rng.range(-0.3, 0.3);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const res = builders[type](Math.min(3, state.level + (i % 3 === 0 ? 1 : 0)), new Rng(hashString(state.name) + i));
      const o = res.object;
      o.scale.setScalar(scale);
      o.position.set(x, ground(x, z) - 0.02, z);
      o.rotation.y = Math.atan2(cx - x, cz - z);
      o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      parent.add(o);
    });
    // Plaza con pozo o farol en el centro
    const plaza = builders[state.level >= 2 ? 'pozo' : 'farol'](1, new Rng(3));
    plaza.object.scale.setScalar(scale);
    plaza.object.position.set(cx, ground(cx, cz), cz);
    parent.add(plaza.object);
    // Árboles alrededor
    const trees: [number, number, number][] = [];
    for (let k = 0; k < 40 && trees.length < 8 + state.level * 3; k++) {
      const a = rng.next() * Math.PI * 2, r = radius * rng.range(0.78, 0.98);
      if (Math.abs(Math.atan2(Math.sin(a - approach), Math.cos(a - approach))) < 0.45) continue;
      trees.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, rng.range(0.7, 1.15) * scale]);
    }
    this.trees(parent, trees, ground, rng);
  }

  private trees(parent: THREE.Group, pts: [number, number, number][], ground: Ground, rng: Rng) {
    if (!pts.length) return;
    const kinds = this.biome.trees.filter((t) => t.kind !== 'shroom' && t.kind !== 'dead').map((t) => t.kind);
    const kind = kinds[0] ?? 'oak';
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const mats = pts.map(([x, z, sc]) => m.compose(p.set(x, ground(x, z) - 0.05, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * 6.28), s.setScalar(sc)).clone());
    const ft = foliageReady() ? buildFoliageTree(kind, new Rng(this.biome.seed + 5), { snowy: this.biome.id === 'nevado' }) : null;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      mats.forEach((mm, i) => inst.setMatrixAt(i, mm));
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      parent.add(inst);
    };
    if (ft) {
      const fm = foliageMaterials();
      if (ft.bark) add(ft.bark, fm.bark);
      if (ft.leaves) add(ft.leaves, fm.leaves);
      if (ft.fronds) add(ft.fronds, fm.fronds);
    } else {
      add(treeGeometry(kind, new Rng(this.biome.seed + 5), this.biome), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    }
  }

  /** Estaca con banderín y cartel: parcela libre para fundar una aldea. */
  private claimMarker(parent: THREE.Group, x: number, y: number, z: number, s: number) {
    const mats = getMaterials() as Record<string, THREE.Material>;
    const b = new MeshBuilder();
    b.add('timber', CYL6, 0, 0.9, 0, 0, 0, 0, 0.08, 1.8, 0.08);
    b.add('planks', BOX, 0.32, 1.15, 0, 0, 0, -0.06, 0.62, 0.3, 0.05);
    for (const [dx, dz] of [[-0.9, -0.6], [0.8, -0.7], [0.9, 0.7], [-0.8, 0.8]]) b.add('timber', CYL6, dx, 0.2, dz, 0, 0, 0, 0.05, 0.4, 0.05);
    const post = b.build(mats);
    post.castShadow = true;
    const g = new THREE.Group();
    g.add(post);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32).translate(0.25, 0, 0), new THREE.MeshStandardMaterial({ color: 0xc0392b, side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(0, 1.62, 0);
    g.add(flag);
    this.flags.push(flag);
    // Cuerda entre estacas
    const rope = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.012, 4, 32).rotateX(Math.PI / 2).scale(1, 1, 0.78), new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 1 }));
    rope.position.y = 0.36;
    g.add(rope);
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    parent.add(g);
  }

  // ------------------------------------------------------------------ mesa: islas y puentes
  private buildIsland(slot: HamletSlot, state: HamletState | undefined, terrain: Terrain) {
    const g = new THREE.Group();
    g.name = `hamlet-${slot.id}`;
    const [cx, cz] = slot.floor;
    const [axp, azp] = slot.floorAnchor;
    const rng = new Rng(hashString(slot.id) + 11);
    const R = state ? ISLAND_R : SMALL_R;
    const edgeY = clamp(terrain.getHeight(clamp(axp, -TERRAIN_W / 2 + 0.3, TERRAIN_W / 2 - 0.3), clamp(azp, TERRAIN_CZ - TERRAIN_D / 2 + 0.3, 10)), -0.1, 4.5);
    const topY = state ? edgeY - 0.15 : edgeY - 0.8;
    const approach = Math.atan2(azp - cz, axp - cx);
    // Punto del borde de la isla hacia el burgo
    const rad = (a: number) => R * (1 + 0.07 * Math.sin(a * 3 + slot.id.length) + 0.05 * Math.sin(a * 5 + 1.3));
    const ex = cx + Math.cos(approach) * rad(approach) * 0.97, ez = cz + Math.sin(approach) * rad(approach) * 0.97;
    const roadD = (x: number, z: number) => {
      const vx = ex - cx, vz = ez - cz, L2 = vx * vx + vz * vz;
      const t = clamp(((x - cx) * vx + (z - cz) * vz) / L2, 0.12, 1);
      return Math.hypot(x - (cx + vx * t), z - (cz + vz * t));
    };
    const ground: Ground = (x, z) => {
      const d = Math.hypot(x - cx, z - cz) / R;
      return topY + (fbm(x * 0.25, z * 0.25, 2, 7) - 0.5) * 0.35 * smoothstep(0.35, 0.8, d) - smoothstep(0.85, 1.05, d) * 0.12;
    };

    // Superficie: anillos irregulares con hierba, camino de tierra y borde de roca
    const RINGS = state ? 14 : 8, SEG = state ? 64 : 36;
    const pos: number[] = [], col: number[] = [], spl: number[] = [], uv: number[] = [];
    const cG = new THREE.Color(this.biome.grass), cGD = new THREE.Color(this.biome.grassDry), cD = new THREE.Color(this.biome.dirt);
    const c = new THREE.Color();
    const edge: [number, number, number][] = [];
    pos.push(cx, ground(cx, cz), cz); col.push(cD.r, cD.g, cD.b); spl.push(0.3, 0.7, 0); uv.push(cx, -cz);
    for (let r = 1; r <= RINGS; r++) for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const rr = rad(a) * (r / RINGS);
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      const y = ground(x, z);
      pos.push(x, y, z);
      uv.push(x, -z);
      const v = fbm(x * 0.2, z * 0.2, 2, 3);
      c.copy(cG).lerp(cGD, smoothstep(0.35, 0.75, v));
      const path = state ? 1 - smoothstep(0.7, 1.3, roadD(x, z)) : 0;
      const plaza = state ? 1 - smoothstep(1.4, 2.2, Math.hypot(x - cx, z - cz)) : 0;
      const dirt = Math.max(path, plaza);
      c.lerp(cD, dirt * 0.85);
      col.push(c.r, c.g, c.b);
      const rock = r === RINGS ? 0.4 : 0;
      spl.push(Math.max(0, 1 - dirt - rock), dirt, rock);
      if (r === RINGS) edge.push([x, y, z]);
    }
    const idx: number[] = [];
    for (let i = 0; i < SEG; i++) idx.push(0, 1 + ((i + 1) % SEG), 1 + i);
    for (let r = 1; r < RINGS; r++) for (let i = 0; i < SEG; i++) {
      const a = 1 + (r - 1) * SEG + i, b = 1 + (r - 1) * SEG + ((i + 1) % SEG);
      const a2 = a + SEG, b2 = b + SEG;
      idx.push(a, b, a2, b, b2, a2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('splat', new THREE.Float32BufferAttribute(spl, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // El triángulo central y los anillos van en sentido antihorario visto desde arriba: si no, se ve por debajo
    const top = new THREE.Mesh(geo, this.top());
    top.material.side = THREE.DoubleSide;
    top.receiveShadow = true;
    g.add(top);

    // Corte de estratos hasta la mesa (como el del burgo)
    const sp: number[] = [], su: number[] = [], sc: number[] = [];
    let dist = 0;
    for (let i = 0; i < edge.length; i++) {
      const [ax, ay, az] = edge[i], [bx, by, bz] = edge[(i + 1) % edge.length];
      const len = Math.hypot(bx - ax, bz - az);
      const u0 = dist / 4, u1 = (dist + len) / 4;
      sp.push(ax, TABLE, az, bx, TABLE, bz, bx, by, bz, ax, TABLE, az, bx, by, bz, ax, ay, az);
      su.push(u0, TABLE / 4, u1, TABLE / 4, u1, by / 4, u0, TABLE / 4, u1, by / 4, u0, ay / 4);
      for (let k = 0; k < 6; k++) sc.push(1, 1, 1);
      dist += len;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    sg.computeVertexNormals();
    const skirt = new THREE.Mesh(sg, terrain.skirt.material);
    skirt.receiveShadow = true;
    skirt.castShadow = true;
    g.add(skirt);

    if (state) {
      this.village(g, state, cx, cz, ground, R, 0.85, rng, approach);
      // Puente de caballete del borde del burgo al de la isla
      const A = new THREE.Vector3(axp, edgeY, azp), B = new THREE.Vector3(ex, ground(ex, ez), ez);
      g.add(this.trestle(A, B));
      // Cartel con el nombre a la entrada
      this.sign(g, ex + (cx - ex) * 0.12 + Math.sin(approach) * 1.1, ground(ex, ez), ez + (cz - ez) * 0.12 - Math.cos(approach) * 1.1, state.name, approach);
    } else {
      this.claimMarker(g, cx, ground(cx, cz), cz, 0.9);
      // Rocas y matojos
      const b = new MeshBuilder();
      for (let k = 0; k < 4; k++) {
        const a = rng.next() * 6.28, r = rng.range(1.5, 2.6);
        b.add('stone', ICO, cx + Math.cos(a) * r, ground(cx, cz) + 0.1, cz + Math.sin(a) * r, rng.next(), rng.next(), 0, rng.range(0.3, 0.6), rng.range(0.25, 0.4), rng.range(0.3, 0.6));
      }
      const rocks = b.build(getMaterials() as Record<string, THREE.Material>);
      rocks.castShadow = true;
      g.add(rocks);
      this.trees(g, [[cx + 2.2, cz - 1.2, 0.8], [cx - 1.8, cz + 1.9, 0.7]], ground, rng);
    }
    this.centers.set(slot.id, new THREE.Vector3(cx, topY + 0.5, cz));
    this.group.add(g);
  }

  /** Puente de caballete: tablones, barandilla de cuerda y patas en tijera hasta la mesa. */
  private trestle(A: THREE.Vector3, B: THREE.Vector3): THREE.Mesh {
    const b = new MeshBuilder();
    const dir = B.clone().sub(A);
    const len = Math.hypot(dir.x, dir.z);
    const ang = Math.atan2(dir.x, dir.z);
    const side = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
    const n = Math.ceil(len / 0.28);
    const sag = Math.min(0.5, len * 0.03);
    const at = (t: number) => A.clone().lerp(B, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * sag, 0));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p = at(t);
      const p2 = at(Math.min(1, t + 0.02)), p1 = at(Math.max(0, t - 0.02));
      const pitch = Math.atan2(p2.y - p1.y, 0.04 * len);
      b.add('planks', BOX, p.x, p.y + 0.03, p.z, -pitch, ang, (i % 3 - 1) * 0.015, 1.25, 0.06, 0.24);
    }
    // Largueros, barandillas y patas
    const posts = Math.max(2, Math.round(len / 1.6));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts, p = at(t);
      for (const s of [-1, 1]) {
        const q = p.clone().addScaledVector(side, s * 0.66);
        b.add('timber', CYL6, q.x, q.y + 0.35, q.z, 0, 0, 0, 0.07, 0.75, 0.07);
        if (i > 0 && i < posts) {
          const h = q.y - TABLE;
          b.add('timber', BOX, q.x, TABLE + h / 2, q.z, 0, ang, s * 0.12, 0.12, h, 0.12);
        }
      }
      if (i > 0 && i < posts) {
        const h = p.y - TABLE;
        b.add('timber', BOX, p.x, TABLE + h * 0.55, p.z, 0, ang, 0.7, 0.06, 1.7, 0.06);
        b.add('timber', BOX, p.x, TABLE + h * 0.55, p.z, 0, ang, -0.7, 0.06, 1.7, 0.06);
      }
    }
    for (const s of [-1, 1]) for (let i = 0; i < 24; i++) {
      const t0 = i / 24, t1 = (i + 1) / 24;
      const a = at(t0).addScaledVector(side, s * 0.66), c = at(t1).addScaledVector(side, s * 0.66);
      const m = a.clone().add(c).multiplyScalar(0.5);
      const l = a.distanceTo(c);
      const pitch = Math.atan2(c.y - a.y, Math.hypot(c.x - a.x, c.z - a.z));
      b.add('timber', BOX, m.x, m.y + 0.68, m.z, -pitch, ang, 0, 0.05, 0.05, l + 0.02);
      b.add('timber', BOX, m.x, m.y - 0.03, m.z, -pitch, ang, 0, 0.1, 0.12, l + 0.02);
    }
    const mesh = b.build(getMaterials() as Record<string, THREE.Material>);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'bridge';
    return mesh;
  }

  private sign(parent: THREE.Group, x: number, y: number, z: number, name: string, face: number) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#7a5530'; ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#3b2414'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 250, 58);
    ctx.fillStyle = '#f3dcb0'; ctx.font = '30px "IM Fell English SC", Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, 128, 34, 236);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const b = new MeshBuilder();
    for (const s of [-1, 1]) b.add('timber', CYL6, s * 0.55, 0.55, 0, 0, 0, 0, 0.07, 1.1, 0.07);
    const posts = b.build(getMaterials() as Record<string, THREE.Material>);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.34, 0.05), [0, 0, 0, 0, 1, 1].map((k) => (k ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }) : (getMaterials() as Record<string, THREE.Material>).planks)));
    board.position.y = 0.95;
    const g = new THREE.Group();
    g.add(posts, board);
    g.position.set(x, y, z);
    g.rotation.y = face + Math.PI / 2 + Math.PI;
    g.traverse((o) => { o.castShadow = true; });
    parent.add(g);
  }

  // ------------------------------------------------------------------ pared: valle, caminos y puentes de piedra
  private buildValley(slot: HamletSlot, state: HamletState | undefined, terrain: Terrain, bd: Backdrop) {
    const g = new THREE.Group();
    g.name = `hamlet-${slot.id}`;
    const ground: Ground = (x, z) => bd.groundAt(terrain, x, z);
    const [cx, cz] = slot.wall;
    const rng = new Rng(hashString(slot.id) + 23);
    if (state) {
      const approach = Math.atan2(slot.wallVia[1] - cz, slot.wallVia[0] - cx);
      this.village(g, state, cx, cz, ground, 8.5, 1.15, rng, approach);
      // Camino: borde del burgo → punto intermedio → entrada de la aldea
      const entry: [number, number] = [cx + Math.cos(approach) * 2.2, cz + Math.sin(approach) * 2.2];
      const pts = this.spline([slot.wallStart, slot.wallVia, entry], 0.45);
      g.add(this.valleyRoad(pts, ground, bd));
    } else {
      this.claimMarker(g, cx, ground(cx, cz), cz, 1.6);
    }
    this.haze(g);
    this.centers.set(slot.id, new THREE.Vector3(cx, ground(cx, cz) + 1, cz));
    this.group.add(g);
  }

  private spline(ctrl: [number, number][], step: number): THREE.Vector2[] {
    const curve = new THREE.CatmullRomCurve3(ctrl.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const n = Math.ceil(curve.getLength() / step);
    return curve.getSpacedPoints(n).map((p) => new THREE.Vector2(p.x, p.z));
  }

  /** Cinta de camino sobre el suelo; donde cruza agua u hondonadas se convierte en puente de piedra. */
  private valleyRoad(pts: THREE.Vector2[], ground: Ground, bd: Backdrop): THREE.Group {
    const out = new THREE.Group();
    const n = pts.length;
    const gy = pts.map((p) => ground(p.x, p.y));
    const wet = pts.map((p, i) => bd.waterAt(p.x, p.y) > 0.25 || gy[i] < VALLEY_WATER + 0.25);
    // Tramos de puente (agua más un margen a cada lado)
    const deck = gy.map((y) => y + 0.06);
    const spans: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      if (!wet[i]) continue;
      let j = i;
      while (j + 1 < n && wet[j + 1]) j++;
      const a = Math.max(0, i - 3), b = Math.min(n - 1, j + 3);
      spans.push([a, b]);
      i = j;
    }
    const sb = new MeshBuilder();
    for (const [a, b] of spans) {
      const level = Math.max(gy[a], gy[b], VALLEY_WATER + 0.9) + 0.15;
      for (let i = a; i <= b; i++) {
        const u = (i - a) / Math.max(1, b - a);
        deck[i] = Math.max(gy[i] + 0.06, level + Math.sin(u * Math.PI) * 0.45);
      }
      // Tablero, pretiles y pilas en arco
      for (let i = a; i < b; i++) {
        const p0 = pts[i], p1 = pts[i + 1];
        const mx = (p0.x + p1.x) / 2, mz = (p0.y + p1.y) / 2, my = (deck[i] + deck[i + 1]) / 2;
        const len = p0.distanceTo(p1);
        const ang = Math.atan2(p1.x - p0.x, p1.y - p0.y);
        const pitch = Math.atan2(deck[i + 1] - deck[i], len);
        sb.add('stone', BOX, mx, my - 0.18, mz, -pitch, ang, 0, 1.9, 0.36, len + 0.04, 0.6);
        const sx = Math.cos(ang), sz = -Math.sin(ang);
        for (const s of [-1, 1]) sb.add('stone', BOX, mx + sx * s * 0.9, my + 0.2, mz + sz * s * 0.9, -pitch, ang, 0, 0.2, 0.45, len + 0.04, 0.6);
        const g = Math.min(gy[i], gy[i + 1]);
        if ((i - a) % 4 === 2 && my - g > 0.6) {
          const h = my - g + 1.2;
          sb.add('stone', BOX, mx, my - 0.36 - h / 2, mz, 0, ang, 0, 1.7, h, 0.7, 0.6);
          sb.add('stone', CYL, mx, my - 0.36 - h / 2, mz, 0, ang, 0, 0.9, h, 0.9, 0.6);
        }
      }
    }
    if (spans.length) {
      const mesh = sb.build(getMaterials() as Record<string, THREE.Material>);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'bridge';
      out.add(mesh);
    }
    // Cinta del camino
    const W = 1.15;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[Math.min(n - 1, i + 1)], o = pts[Math.max(0, i - 1)];
      const tx = q.x - o.x, tz = q.y - o.y, tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl, nz = tx / tl;
      if (i > 0) dist += p.distanceTo(pts[i - 1]);
      const w = W * (0.9 + 0.1 * Math.sin(i * 0.7));
      for (const s of [-1, 1]) {
        const x = p.x + nx * s * w / 2, z = p.y + nz * s * w / 2;
        const y = deck[i] > gy[i] + 0.1 ? deck[i] + 0.01 : ground(x, z) + 0.06;
        pos.push(x, y, z);
        uv.push((s + 1) * 0.3, dist * 0.6);
      }
      if (i < n - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const road = new THREE.Mesh(geo, this.road());
    road.material.side = THREE.DoubleSide;
    road.receiveShadow = true;
    out.add(road);
    // Mojones y faroles a lo largo del camino
    const lb = new MeshBuilder();
    for (let i = 6; i < n - 4; i += 9) {
      const p = pts[i], q = pts[i + 1];
      const ang = Math.atan2(q.x - p.x, q.y - p.y);
      const s = i % 18 < 9 ? 1 : -1;
      const x = p.x + Math.cos(ang) * s * 0.95, z = p.y - Math.sin(ang) * s * 0.95;
      const y = Math.max(deck[i], ground(x, z));
      if (deck[i] > gy[i] + 0.1) continue;
      lb.add('timber', CYL6, x, y + 0.55, z, 0, 0, 0, 0.07, 1.1, 0.07);
      lb.add('glow', BOX, x, y + 1.12, z, 0, 0, 0, 0.14, 0.18, 0.14, 0);
    }
    if (lb.keys().length) {
      const lamps = lb.build(getMaterials() as Record<string, THREE.Material>);
      lamps.castShadow = true;
      out.add(lamps);
    }
    return out;
  }
}
