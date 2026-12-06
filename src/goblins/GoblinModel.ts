import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { speciesById, Species } from '../data/species';
import { Slot } from '../data/wardrobe';
import { Personality } from '../data/styles';

export interface Appearance {
  species: string;
  skin: number;
  outfit: Record<Slot, string>;
  colors: Record<Slot, number>;
  scale: number;
  personality: Personality;
}

// ------------------------------------------------------------------ material
/**
 * Un solo material para todo el personaje. Cada vértice dice qué superficie es
 * (rugosidad, metal, trama de tela/pelo/malla y piel): así un duende entero son 6 mallas.
 *  - piel: dispersión subsuperficial (luz rojiza que «atraviesa») y borde suave
 *  - tela: trama tejida en relieve; malla: anillas; pelo: mechones
 * El relieve se apaga solo cuando el personaje está lejos (sin parpadeos).
 */
type SurfKey = 'skin' | 'lip' | 'cloth' | 'wool' | 'linen' | 'leather' | 'metal' | 'mail' | 'gold' | 'hair' | 'eye' | 'iris' | 'horn' | 'plant' | 'wood' | 'gem';
const SURF: Record<SurfKey, [number, number, number, number]> = {
  skin: [0.5, 0, 0, 1], lip: [0.35, 0, 0, 0.8],
  cloth: [0.88, 0, 0.8, 0], wool: [0.97, 0, 1.0, 0], linen: [0.9, 0, 0.55, 0],
  leather: [0.55, 0, 0.25, 0], metal: [0.3, 0.92, 0, 0], mail: [0.42, 0.9, 3, 0], gold: [0.26, 1, 0, 0],
  hair: [0.5, 0, 2, 0], eye: [0.06, 0, 0, 0], iris: [0.1, 0, 0, 0], horn: [0.42, 0, 0, 0],
  plant: [0.7, 0, 0, 0.45], wood: [0.8, 0, 0.2, 0], gem: [0.05, 0.3, 0, 0],
};

let sharedMat: THREE.MeshStandardMaterial | null = null;
export const goblinMaterial = () => {
  if (sharedMat) return sharedMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec4 surf;\nvarying vec4 vSurf;\nvarying vec3 vObj;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;\nvObj = position;');
    sh.fragmentShader = 'varying vec4 vSurf;\nvarying vec3 vObj;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (vSurf.z > 0.01) {
        float h; float F;
        if (vSurf.z > 2.5) { F = 380.0; vec3 g = fract(vObj * F) - 0.5; h = smoothstep(0.5, 0.15, length(g.xy)) + smoothstep(0.5, 0.15, length(g.zy)); }
        else if (vSurf.z > 1.5) { F = 520.0; h = sin(vObj.x * F + sin(vObj.y * 60.0) * 3.0) * sin(vObj.z * F * 0.8 + vObj.x * 200.0); }
        else { F = 420.0; h = sin(vObj.y * F + sin(vObj.x * F * 0.5) * 1.2) + 0.5 * sin((vObj.x + vObj.z) * F * 0.7); }
        float fade = clamp(1.6 - length(fwidth(vObj * F)) * 1.4, 0.0, 1.0);
        float k = (vSurf.z > 2.5 ? 1.2 : vSurf.z > 1.5 ? 0.5 : vSurf.z * 0.35) * 0.0012 * fade;
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
        float det = dot(dpx, r1);
        vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
        normal = normalize(abs(det) * normal - grad * k * 40.0);
      }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (vSurf.w > 0.01) {
        float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5);
        reflectedLight.indirectDiffuse += vSurf.w * diffuseColor.rgb * (vec3(0.2, 0.07, 0.05) + rim * vec3(0.35, 0.18, 0.12));
      }`);
  };
  m.customProgramCacheKey = () => 'goblin-v2';
  sharedMat = m;
  return m;
};

// ------------------------------------------------------------------ utilidades
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const smooth = (a: number, b: number, x: number) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const col = (c: THREE.ColorRepresentation) => new THREE.Color(c);
const shade = (c: THREE.ColorRepresentation, k: number) => new THREE.Color(c).multiplyScalar(k);
const mix = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), V(sx, sy, sz));

type ColorSpec = THREE.ColorRepresentation | ((p: THREE.Vector3) => THREE.Color);

/** Acumula piezas con su color y superficie y las funde en una sola geometría. */
class Parts {
  private list: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, color: ColorSpec, surf: SurfKey | ((p: THREE.Vector3) => SurfKey)) {
    const g = geo.clone();
    g.applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.index) g.setIndex([...Array(n).keys()]);
    const cols = new Float32Array(n * 3), surfs = new Float32Array(n * 4);
    const p = new THREE.Vector3();
    const fixed = typeof color === 'function' ? null : col(color);
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i);
      const c = fixed ?? (color as (p: THREE.Vector3) => THREE.Color)(p);
      cols.set([c.r, c.g, c.b], i * 3);
      surfs.set(SURF[typeof surf === 'function' ? surf(p) : surf], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('surf', new THREE.BufferAttribute(surfs, 4));
    this.list.push(g);
  }

  build(): THREE.BufferGeometry {
    const g = this.list.length ? mergeGeometries(this.list)! : new THREE.BufferGeometry();
    for (const x of this.list) x.dispose();
    g.computeBoundingSphere();
    return g;
  }
}

// Formas base (unitarias, compartidas)
const SPH = new THREE.SphereGeometry(1, 18, 12);
const SPH_LO = new THREE.SphereGeometry(1, 10, 7);
const CAP = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 10);

/** Extremidad cónica con tapas redondas: de y=0 hacia abajo hasta y=-len. */
function limb(r0: number, r1: number, len: number, seg = 12): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r1, -len - Math.cos(a) * r1)); }
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r0, Math.sin(a) * r0)); }
  return new THREE.LatheGeometry(pts, seg);
}

/** Perfil (radio, altura) girado alrededor del eje vertical. */
function lathe(profile: [number, number][], seg = 18, phiStart = 0, phiLen = Math.PI * 2) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg, phiStart, phiLen);
}

/** Gota: esfera estirada hacia +x en punta (orejas, narices, hojas, pétalos). */
function teardrop(sharp = 0.85, flat = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 16, 10);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), t = (x + 1) / 2;
    const k = 1 - Math.pow(t, 1.4) * sharp;
    p.setXYZ(i, x, p.getY(i) * k, p.getZ(i) * k * flat);
  }
  g.computeVertexNormals();
  return g;
}
const DROP = teardrop(0.85, 1);
const EAR = teardrop(0.9, 0.3);
const LEAF = teardrop(0.95, 0.15);

/** Cono con la punta doblada hacia atrás (gorros). */
function bentCone(r: number, h: number, bend: number, seg = 18): THREE.BufferGeometry {
  const prof: [number, number][] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push([r * Math.pow(1 - t, 1.1), t * h]); }
  const g = lathe(prof, seg);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = y / h;
    p.setZ(i, p.getZ(i) - bend * t * t * h);
    p.setY(i, y - bend * t * t * t * h * 0.35);
  }
  g.computeVertexNormals();
  return g;
}

function hash(n: number) {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const HAIR = [0x2a1c14, 0x4a2c1a, 0x7a3e1e, 0xb8884a, 0x8a8682, 0x1a1a1e, 0x9a5a2a];
const IRIS = [0x5a3a1e, 0x3a6a3a, 0x3a5a8a, 0xa07a2a, 0x6a4a2a, 0x4a7a6a];
const LINEN = 0xe6dcc6, METAL = 0x9a9aa2, GOLD = 0xd9a63e, DARK = 0x1a1614, LEATHER = 0x5a3a24;

/** Personaje por piezas con articulaciones (hombro, codo, cadera, rodilla) y cara expresiva. */
export class GoblinModel {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  head!: THREE.Group;
  torso!: THREE.Mesh;
  armL!: THREE.Group;
  armR!: THREE.Group;
  legL!: THREE.Group;
  legR!: THREE.Group;
  private foreL!: THREE.Group;
  private foreR!: THREE.Group;
  private shinL!: THREE.Group;
  private shinR!: THREE.Group;
  private lids!: THREE.Object3D;
  private blinkSeed = Math.random() * 10;
  height = 0.9;
  /** Centro de la cara y radio de la cabeza (para encuadrar retratos). */
  faceY = 0.7;
  headR = 0.1;

  constructor(public app: Appearance) {
    this.root.add(this.body);
    this.build();
  }

  rebuild(app: Appearance) {
    this.app = app;
    for (const c of [...this.body.children]) {
      this.body.remove(c);
      c.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    this.build();
  }

  private mesh(geo: THREE.BufferGeometry, shadow = true) {
    const m = new THREE.Mesh(geo, goblinMaterial());
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }

  private build() {
    const sp = speciesById(this.app.species);
    const L = sp.legLen * 1.65, T = sp.torsoH * 1.2, W = sp.torsoW * 0.92, R = sp.headR * 0.68;
    const neck = R * 0.28;
    const o = this.app.outfit, c = this.app.colors, skin = this.app.skin;
    const seed = hash(Math.round(skin) ^ (sp.id.length * 7919) ^ (o.hat.length * 31));
    const hair = sp.extra === 'beard' ? (seed < 0.5 ? 0xe8e4dc : 0xb8b4ae) : HAIR[Math.floor(seed * HAIR.length)];
    const iris = IRIS[Math.floor(hash(Math.round(skin) + 17) * IRIS.length)];

    // ---- Torso (con caderas, faldones y capa) ----
    const tp = new Parts();
    this.buildTorso(tp, o.shirt, c.shirt, o.pants, c.pants, W, T, L, skin);
    this.torso = this.mesh(tp.build());
    this.torso.position.y = L;

    // ---- Cabeza ----
    const hp = new Parts();
    const top = this.buildHead(hp, sp, skin, hair, iris, R, neck, o.hat !== 'none');
    this.buildHat(hp, o.hat, c.hat, R, top, sp, neck);
    this.head = new THREE.Group();
    this.head.add(this.mesh(hp.build()));
    this.head.position.y = L + T;
    // Párpados (parpadean)
    const lp = new Parts();
    const hs = this.headScale(sp);
    const eyeY = neck + R * 0.95 + R * 0.12 * hs.y, eyeZ = R * 0.8 * hs.z, er = R * 0.2;
    for (const s of [-1, 1]) lp.add(new THREE.SphereGeometry(er * 1.12, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), M(s * R * 0.36 * hs.x, 0, 0), shade(skin, 0.92), 'skin');
    const lids = this.mesh(lp.build(), false);
    lids.position.set(0, eyeY, eyeZ);
    this.lids = lids;
    this.head.add(lids);

    // ---- Brazos (hombro → codo → mano) ----
    const arm = (side: number) => {
      const up = new Parts(), lo = new Parts();
      this.buildArm(up, lo, o.shirt, c.shirt, T, W, skin, side);
      const g = new THREE.Group();
      g.add(this.mesh(up.build()));
      const fore = new THREE.Group();
      fore.position.y = -T * 0.44;
      fore.add(this.mesh(lo.build()));
      g.add(fore);
      g.position.set(side * W * 0.47, L + T * 0.86, 0);
      return { g, fore };
    };
    const al = arm(1), ar = arm(-1);
    this.armL = al.g; this.foreL = al.fore;
    this.armR = ar.g; this.foreR = ar.fore;

    // ---- Piernas (cadera → rodilla → pie) ----
    const leg = (side: number) => {
      const up = new Parts(), lo = new Parts();
      this.buildLeg(up, lo, o.pants, c.pants, o.shoes, c.shoes, L, W, skin, side);
      const g = new THREE.Group();
      g.add(this.mesh(up.build()));
      const shin = new THREE.Group();
      shin.position.y = -L * 0.5;
      shin.add(this.mesh(lo.build()));
      g.add(shin);
      g.position.set(side * W * 0.21, L, 0);
      return { g, shin };
    };
    const ll = leg(1), lr = leg(-1);
    this.legL = ll.g; this.shinL = ll.shin;
    this.legR = lr.g; this.shinR = lr.shin;

    this.body.add(this.torso, this.head, this.armL, this.armR, this.legL, this.legR);
    this.root.scale.setScalar(this.app.scale);
    this.height = (L + T + top) * this.app.scale;
    this.faceY = (L + T + neck + R * 0.95) * this.app.scale;
    this.headR = R * this.app.scale;
  }

  private headScale(sp: Species) {
    switch (sp.head) {
      case 'big': return { x: 1.12, y: 1.12, z: 1.1, jaw: 0.7 };
      case 'tall': return { x: 0.9, y: 1.3, z: 1.0, jaw: 0.6 };
      case 'block': return { x: 1.08, y: 1.02, z: 1.05, jaw: 0.92 };
      case 'pear': return { x: 0.98, y: 1.1, z: 1.05, jaw: 1.05 };
      default: return { x: 1, y: 1.1, z: 1.05, jaw: 0.66 };
    }
  }

  /** Cabeza esculpida: cráneo, mandíbula, pómulos, cuencas, cejas, ojos con iris y brillo, labios. */
  private buildHead(p: Parts, sp: Species, skin: number, hairCol: number, iris: number, R: number, neck: number, hat: boolean): number {
    const s = this.headScale(sp);
    const cy = neck + R * 0.95;
    // Cuello
    p.add(limb(R * 0.44, R * 0.52, neck + R * 0.45), M(0, neck + R * 0.5, -R * 0.06), skin, 'skin');
    // Cráneo esculpido
    const g = new THREE.SphereGeometry(1, 30, 22).rotateY(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    const bump = (c: THREE.Vector3, r: number, amt: number) => {
      const d = v.distanceTo(c) / r;
      v.addScaledVector(n, amt * Math.exp(-d * d * 2));
    };
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      n.copy(v);
      const jawK = smooth(-0.1, -0.95, v.y);
      v.x *= 1 - jawK * (1 - s.jaw);
      if (v.z > 0) v.z *= 1 + jawK * 0.12; else v.z *= (1.08 - jawK * 0.3);
      for (const sd of [-1, 1]) {
        bump(V(sd * 0.55, -0.22, 0.62), 0.34, 0.07);
        bump(V(sd * 0.36, 0.12, 0.88), 0.2, -0.08);
        bump(V(sd * 0.34, 0.33, 0.86), 0.2, 0.05);
      }
      bump(V(0, -0.85, 0.5), 0.3, 0.05);
      pos.setXYZ(i, v.x * R * s.x, cy + v.y * R * s.y, v.z * R * s.z);
    }
    g.computeVertexNormals();
    const blush = mix(skin, 0xd06a5a, 0.22);
    p.add(g, new THREE.Matrix4(), (q) => {
      const ch = Math.min(1, Math.exp(-((Math.abs(q.x) - R * 0.5) ** 2 + (q.y - cy + R * 0.2) ** 2) / (R * R * 0.08)) * (q.z > 0 ? 1 : 0));
      return col(skin).lerp(blush, ch * 0.8);
    }, 'skin');
    // Ojos: globo, iris, pupila, brillo de la córnea
    const ey = cy + R * 0.12 * s.y, ez = R * 0.8 * s.z, er = R * 0.2;
    for (const sd of [-1, 1]) {
      const ex = sd * R * 0.36 * s.x;
      p.add(SPH, M(ex, ey, ez, 0, 0, 0, er), 0xf4efe6, 'eye');
      p.add(new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, 0.62).rotateX(Math.PI / 2), M(ex, ey, ez, 0, sd * -0.06, 0, er * 1.01), iris, 'iris');
      p.add(new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, 0.28).rotateX(Math.PI / 2), M(ex, ey, ez, 0, sd * -0.06, 0, er * 1.02), DARK, 'iris');
      // Párpado inferior y ceja
      p.add(new THREE.TorusGeometry(er * 1.02, er * 0.14, 5, 12, Math.PI), M(ex, ey - er * 0.05, ez + er * 0.08, Math.PI + 0.35, 0, 0), shade(skin, 0.9), 'skin');
      const pers = this.app.personality;
      const tilt = pers === 'grunon' ? 0.42 : pers === 'timido' || pers === 'sonador' ? -0.3 : pers === 'travieso' ? (sd > 0 ? 0.3 : -0.12) : 0.06;
      p.add(CAP(er * 0.16, er * 1.5).rotateZ(Math.PI / 2), M(ex, ey + er * 1.55, ez + er * 0.3, 0, -sd * 0.25, sd * tilt), sp.extra === 'beard' ? hairCol : shade(hairCol, 0.9), 'hair');
    }
    // Nariz
    const nz = R * 0.93 * s.z, ny = cy - R * 0.12;
    const noseCol = mix(skin, 0xc8705a, 0.12);
    switch (sp.nose) {
      case 'long': p.add(DROP, M(0, ny, nz + R * 0.12, 0, -Math.PI / 2, -0.35, R * 0.48, R * 0.15, R * 0.14), noseCol, 'skin'); break;
      case 'hook': p.add(DROP, M(0, ny - R * 0.05, nz + R * 0.1, 0, -Math.PI / 2, -0.75, R * 0.42, R * 0.17, R * 0.15), noseCol, 'skin'); break;
      case 'bulb': p.add(SPH, M(0, ny - R * 0.05, nz + R * 0.04, 0, 0, 0, R * 0.25, R * 0.22, R * 0.22), mix(skin, 0xd06060, 0.35), 'skin'); break;
      case 'button': p.add(SPH, M(0, ny, nz, 0, 0, 0, R * 0.13, R * 0.11, R * 0.12), noseCol, 'skin'); break;
      default: break;
    }
    // Boca
    const lip = mix(skin, 0x8a3a3a, 0.45);
    const pers = this.app.personality;
    const my = cy - R * 0.5 * s.y, mz = R * 0.86 * s.z;
    if (pers === 'alegre' || pers === 'travieso' || pers === 'gloton') p.add(new THREE.TorusGeometry(R * 0.2, R * 0.045, 6, 14, Math.PI * 0.8), M(0, my + R * 0.1, mz, 0, 0, Math.PI * 1.1), lip, 'lip');
    else if (pers === 'grunon') p.add(new THREE.TorusGeometry(R * 0.18, R * 0.04, 6, 14, Math.PI * 0.7), M(0, my - R * 0.08, mz, 0, 0, Math.PI * 0.15), lip, 'lip');
    else p.add(CAP(R * 0.04, R * 0.26).rotateZ(Math.PI / 2), M(0, my, mz), lip, 'lip');
    // Orejas
    for (const sd of [-1, 1]) {
      const ex = sd * R * 0.94 * s.x, eyy = cy + R * 0.05;
      const inner = shade(skin, 0.88);
      switch (sp.ears) {
        case 'pointy': p.add(EAR, M(ex + sd * R * 0.35, eyy + R * 0.18, -R * 0.12, 0, sd * 0.35, sd * 0.42, sd * R * 0.55, R * 0.3, R * 0.3), inner, 'skin'); break;
        case 'long': p.add(EAR, M(ex + sd * R * 0.7, eyy + R * 0.12, -R * 0.15, 0, sd * 0.3, sd * 0.22, sd * R * 0.95, R * 0.36, R * 0.36), inner, 'skin'); break;
        case 'droopy': p.add(EAR, M(ex + sd * R * 0.35, eyy - R * 0.1, -R * 0.05, 0, sd * 0.2, -sd * 0.7, sd * R * 0.6, R * 0.32, R * 0.3), inner, 'skin'); break;
        case 'round': p.add(SPH, M(ex, eyy, -R * 0.05, 0, 0, 0, R * 0.12, R * 0.3, R * 0.24), inner, 'skin'); break;
        case 'leaf': p.add(LEAF, M(ex + sd * R * 0.35, eyy + R * 0.2, 0, 0, sd * 0.3, sd * 0.5, sd * R * 0.6, R * 0.32, R * 0.32), 0x6a9a3a, 'plant'); break;
        default: break;
      }
    }
    let top = cy + R * s.y;
    // Pelo: casquete y mechones (si la especie no lleva otra cosa en la cabeza)
    const hairy = sp.extra === 'none' || sp.extra === 'horns' || sp.extra === 'whiskers' || sp.extra === 'beard' || sp.extra === 'antlers';
    if (hairy) {
      p.add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.47), M(0, cy + R * 0.04, -R * 0.06, -0.62, 0, 0, R * s.x * 1.07, R * s.y * 1.06, R * s.z * 1.08), hairCol, 'hair');
      if (!hat) {
        // Mechones peinados hacia atrás y un flequillo
        for (let i = 0; i < 9; i++) {
          const a = (i / 8 - 0.5) * 2.0;
          p.add(DROP, M(Math.sin(a) * R * 0.6 * s.x, top - R * 0.16 - Math.abs(a) * R * 0.22, R * 0.25 * s.z - Math.abs(a) * R * 0.15, -0.45, Math.PI / 2 + a * 0.45, 0, R * 0.8, R * 0.15, R * 0.34), shade(hairCol, 0.88 + (i % 3) * 0.1), 'hair');
        }
        for (let k = -1; k <= 1; k++) p.add(DROP, M(k * R * 0.28 * s.x, cy + R * 0.72 * s.y, R * 0.55 * s.z, 0.95, -Math.PI / 2 - k * 0.3, 0, R * 0.42, R * 0.1, R * 0.24), shade(hairCol, 0.95), 'hair');
      }
      top += R * 0.06;
    }
    // Rasgos de especie
    switch (sp.extra) {
      case 'beard': {
        const b = mix(hairCol, 0xffffff, 0.1);
        p.add(DROP, M(0, cy - R * 1.15, R * 0.55, 0, Math.PI / 2, -Math.PI / 2 + 0.25, R * 1.0, R * 0.55, R * 0.42), b, 'hair');
        p.add(SPH, M(0, cy - R * 0.55, R * 0.55, 0, 0, 0, R * 0.8, R * 0.45, R * 0.5), b, 'hair');
        for (const sd of [-1, 1]) p.add(DROP, M(sd * R * 0.22, cy - R * 0.34, R * 0.92, 0, sd > 0 ? 0 : Math.PI, -0.35, R * 0.32, R * 0.08, R * 0.09), b, 'hair');
        break;
      }
      case 'moss':
        for (let i = 0; i < 9; i++) {
          const a = i * 2.39;
          p.add(SPH, M(Math.cos(a) * R * 0.6, top - R * 0.15 + (i % 3) * R * 0.05, Math.sin(a) * R * 0.55 - R * 0.1, 0, 0, 0, R * 0.42, R * 0.26, R * 0.42), mix(0x4a7a2a, 0x6a9a3a, (i % 3) / 2), 'plant');
        }
        top += R * 0.1;
        break;
      case 'bark':
        p.add(limb(R * 0.07, R * 0.04, R * 0.7), M(R * 0.2, top + R * 0.55, 0, 0, 0, -0.3), 0x5a4030, 'wood');
        p.add(LEAF, M(R * 0.42, top + R * 0.58, 0, 0, 0, 0.5, R * 0.45, R * 0.25, R * 0.25), 0x6a9a3a, 'plant');
        break;
      case 'petals':
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          p.add(LEAF, M(Math.cos(a) * R * 1.05, cy + Math.sin(a) * R * 1.05, -R * 0.3, 0, 0, a, R * 0.62, R * 0.36, R * 0.36), i % 2 ? 0xf2a8c0 : 0xf8d870, 'plant');
        }
        break;
      case 'cap':
        p.add(lathe([[0, 0], [1.0, 0.02], [1.02, 0.12], [0.85, 0.42], [0.5, 0.62], [0, 0.68]], 24), M(0, top - R * 0.5, 0, 0, 0, 0, R * 1.55, R * 1.5, R * 1.55), 0xc03a2a, 'plant');
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9;
          p.add(SPH_LO, M(Math.cos(a) * R * 0.95, top - R * 0.5 + R * 0.62 + (i % 2) * R * 0.1, Math.sin(a) * R * 0.95, 0, 0, 0, R * 0.2, R * 0.1, R * 0.2), 0xf6f0e6, 'skin');
        }
        top += R * 0.55;
        break;
      case 'horns': {
        for (const sd of [-1, 1]) {
          const curve = new THREE.CatmullRomCurve3([V(sd * R * 0.45, top - R * 0.25, R * 0.1), V(sd * R * 0.75, top + R * 0.2, -R * 0.15), V(sd * R * 0.85, top + R * 0.35, -R * 0.6), V(sd * R * 0.7, top + R * 0.1, -R * 0.9)]);
          const tube = new THREE.TubeGeometry(curve, 16, R * 0.11, 8);
          const tp = tube.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < tp.count; i++) {
            const t = Math.floor(i / 9) / 16;
            const cpt = curve.getPoint(t);
            const k = 1 - t * 0.85;
            tp.setXYZ(i, cpt.x + (tp.getX(i) - cpt.x) * k, cpt.y + (tp.getY(i) - cpt.y) * k, cpt.z + (tp.getZ(i) - cpt.z) * k);
          }
          tube.computeVertexNormals();
          p.add(tube, new THREE.Matrix4(), 0xe2d6bc, 'horn');
        }
        break;
      }
      case 'whiskers':
        for (const sd of [-1, 1]) for (let k = -1; k <= 1; k++) p.add(CAP(R * 0.008, R * 0.75).rotateZ(Math.PI / 2), M(sd * R * 0.6, ny - R * 0.05 + k * R * 0.07, nz - R * 0.05, 0, sd * 0.3, sd * k * 0.15), DARK, 'hair');
        break;
      case 'crystals':
        p.add(new THREE.OctahedronGeometry(1, 0), M(R * 0.5, top, 0, 0.3, 0, -0.4, R * 0.25, R * 0.6, R * 0.25), 0x7ad8ff, 'gem');
        p.add(new THREE.OctahedronGeometry(1, 0), M(-R * 0.3, top + R * 0.05, -R * 0.2, -0.2, 0, 0.3, R * 0.2, R * 0.45, R * 0.2), 0x9a7aff, 'gem');
        top += R * 0.4;
        break;
      case 'antlers':
        for (const sd of [-1, 1]) {
          const base = V(sd * R * 0.45, top - R * 0.2, -R * 0.05);
          const tipA = V(sd * R * 1.1, top + R * 0.9, -R * 0.2), tipB = V(sd * R * 0.6, top + R * 1.1, R * 0.1), mid = V(sd * R * 0.8, top + R * 0.4, -R * 0.1);
          for (const [a, b] of [[base, mid], [mid, tipA], [mid, tipB]] as const) {
            const len = a.distanceTo(b);
            const geo = limb(R * 0.07, R * 0.04, len);
            const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), b.clone().sub(a).normalize());
            p.add(geo, new THREE.Matrix4().compose(a, q, V(1, 1, 1)), 0xd8c8a8, 'horn');
          }
        }
        top += R * 0.6;
        break;
    }
    return top;
  }

  private buildHat(p: Parts, id: string, c: number, R: number, top: number, sp: Species, neck: number) {
    const s = this.headScale(sp);
    const cy = neck + R * 0.95;
    const y = cy + R * s.y * 0.45; // altura de la frente
    const rr = R * Math.max(s.x, s.z) * 1.08;
    const dk = shade(c, 0.6);
    switch (id) {
      case 'puntiagudo':
        p.add(new THREE.TorusGeometry(rr, R * 0.1, 8, 24).rotateX(Math.PI / 2), M(0, y, 0), dk, 'wool');
        p.add(bentCone(rr * 1.02, R * 2.4, 0.45), M(0, y, 0, -0.08, 0, 0), c, 'wool');
        break;
      case 'mago':
        p.add(lathe([[0, 0], [rr * 2.1, -R * 0.03], [rr * 2.2, R * 0.02], [rr * 1.9, R * 0.05], [rr * 1.0, R * 0.08], [0, R * 0.1]], 28), M(0, y - R * 0.08, 0, 0.05, 0, 0.04), c, 'wool');
        p.add(bentCone(rr * 0.98, R * 3.0, 0.35), M(0, y, 0, -0.05, 0, 0.06), c, 'wool');
        p.add(new THREE.CylinderGeometry(rr * 0.99, rr, R * 0.25, 24, 1, true), M(0, y + R * 0.16, 0), GOLD, 'gold');
        p.add(new THREE.OctahedronGeometry(1, 0), M(R * 0.4, y + R * 1.1, rr * 0.62, 0, 0.4, 0, R * 0.18, R * 0.18, R * 0.05), GOLD, 'gold');
        p.add(new THREE.OctahedronGeometry(1, 0), M(-R * 0.3, y + R * 1.7, rr * 0.45, 0, -0.4, 0, R * 0.13, R * 0.13, R * 0.04), GOLD, 'gold');
        break;
      case 'capucha': {
        // Capucha abierta por delante con su borde y una punta caída
        const hood = new THREE.SphereGeometry(1, 24, 16, Math.PI * 0.78, Math.PI * 1.44, 0, Math.PI * 0.72);
        p.add(hood, M(0, cy + R * 0.08, -R * 0.08, 0, 0, 0, R * s.x * 1.28, R * s.y * 1.25, R * s.z * 1.3), c, 'wool');
        p.add(DROP, M(0, cy + R * 0.2, -R * 1.45, 0.9, Math.PI / 2, 0, R * 0.9, R * 0.35, R * 0.3), c, 'wool');
        p.add(lathe([[R * 1.2, 0], [R * 1.5, -R * 0.45], [R * 0.7, -R * 0.6]], 18), M(0, neck * 0.9, -R * 0.05), c, 'wool');
        break;
      }
      case 'hojas':
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * Math.PI * 2;
          p.add(LEAF, M(Math.cos(a) * rr * 0.92, y + R * 0.12, Math.sin(a) * rr * 0.92, 0, -a, 0.8, R * 0.62, R * 0.3, R * 0.3), i % 3 === 0 ? 0xd8842a : mix(c, 0x9ac050, (i % 2) * 0.3), 'plant');
        }
        p.add(new THREE.TorusGeometry(rr * 0.95, R * 0.04, 5, 24).rotateX(Math.PI / 2), M(0, y + R * 0.05, 0), 0x6a4a2a, 'wood');
        break;
      case 'casco':
        p.add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), M(0, y - R * 0.25, 0, 0, 0, 0, rr * 1.04, R * 1.35, rr * 1.06), METAL, 'metal');
        p.add(new THREE.TorusGeometry(rr * 1.04, R * 0.06, 6, 24).rotateX(Math.PI / 2), M(0, y - R * 0.22, 0), shade(METAL, 0.8), 'metal');
        p.add(CAP(R * 0.05, R * 0.55), M(0, y - R * 0.5, rr * 1.0), shade(METAL, 0.8), 'metal');
        p.add(DROP, M(0, y + R * 1.25, -R * 0.4, 0, Math.PI / 2, -2.2, R * 0.95, R * 0.3, R * 0.16), c, 'wool');
        break;
      case 'boina':
        p.add(lathe([[0, 0], [rr * 0.95, 0], [rr * 1.35, R * 0.18], [rr * 1.3, R * 0.38], [rr * 0.8, R * 0.52], [0, R * 0.56]], 24), M(R * 0.12, y + R * 0.08, 0, 0, 0, -0.18), c, 'wool');
        p.add(SPH_LO, M(R * 0.05, y + R * 0.66, 0, 0, 0, 0, R * 0.1), dk, 'wool');
        p.add(LEAF, M(-R * 0.9, y + R * 0.75, -R * 0.2, 0, 0.3, 1.1, R * 1.1, R * 0.22, R * 0.22), 0xd8c8a0, 'plant');
        break;
      case 'setero':
        p.add(lathe([[0, 0], [rr * 1.5, 0.0], [rr * 1.55, R * 0.12], [rr * 1.2, R * 0.6], [rr * 0.6, R * 0.95], [0, R * 1.02]], 28), M(0, y, 0), c, 'cloth');
        for (let i = 0; i < 8; i++) {
          const a = i * 0.8;
          p.add(SPH_LO, M(Math.cos(a) * rr * 0.9, y + R * 0.68 + (i % 2) * R * 0.08, Math.sin(a) * rr * 0.9, 0, 0, 0, R * 0.17, R * 0.07, R * 0.17), 0xf6f0e6, 'cloth');
        }
        break;
      case 'corona':
        p.add(new THREE.CylinderGeometry(rr * 0.96, rr, R * 0.4, 28, 1, true), M(0, y + R * 0.18, 0), GOLD, 'gold');
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          p.add(new THREE.ConeGeometry(R * 0.11, R * 0.4, 8), M(Math.cos(a) * rr * 0.96, y + R * 0.55, Math.sin(a) * rr * 0.96), GOLD, 'gold');
          p.add(SPH_LO, M(Math.cos(a) * rr, y + R * 0.18, Math.sin(a) * rr, 0, 0, 0, R * 0.08), i % 2 ? 0xc0392b : 0x2f6bd0, 'gem');
        }
        break;
      case 'dormir':
        p.add(new THREE.TorusGeometry(rr, R * 0.13, 8, 24).rotateX(Math.PI / 2), M(0, y, 0), 0xf4f0e8, 'wool');
        p.add(bentCone(rr * 1.0, R * 3.2, 0.95), M(0, y, 0, -0.1, 0, 0), (q) => (Math.floor((q.y - y) / (R * 0.5)) % 2 ? shade(c, 0.75) : col(c)), 'wool');
        p.add(SPH, M(0, y + R * 1.0, -R * 2.6, 0, 0, 0, R * 0.26), 0xf4f0e8, 'wool');
        break;
      default:
        break;
    }
  }

  /** Torso con su ropa: el cuerpo es la prenda (como en los personajes de los juegos actuales). */
  private buildTorso(p: Parts, shirt: string, c: number, pants: string, pc: number, W: number, T: number, L: number, skin: number) {
    const belt = T * 0.13;
    const prof: [number, number][] = [[0, -0.02], [0.84, 0], [0.93, 0.1], [0.88, 0.28], [0.82, 0.4], [0.9, 0.6], [0.98, 0.78], [0.9, 0.9], [0.6, 0.97], [0.34, 1.0]];
    const body = lathe(prof.map(([r, y]) => [r * W * 0.5, y * T]), 22);
    body.scale(1, 1, 0.68);
    const pantsCol = pants === 'kilt' ? col(pc) : col(pc);
    const top = (main: THREE.ColorRepresentation) => (q: THREE.Vector3) => (q.y < belt ? pantsCol.clone() : col(main));
    const topSurf = (main: SurfKey) => (q: THREE.Vector3) => (q.y < belt ? (pants === 'cuero' ? 'leather' : 'cloth') : main);
    const beltRing = (color: THREE.ColorRepresentation = LEATHER) => {
      p.add(new THREE.TorusGeometry(W * 0.43, T * 0.04, 6, 24).rotateX(Math.PI / 2).scale(1, 1, 0.72), M(0, belt + T * 0.02, 0), color, 'leather');
      p.add(new THREE.BoxGeometry(W * 0.16, T * 0.1, W * 0.03), M(0, belt + T * 0.02, W * 0.3), GOLD, 'gold');
    };
    const skirt = (color: THREE.ColorRepresentation, len: number, flare: number, surf: SurfKey, start = belt) => {
      p.add(lathe([[W * 0.44, start], [W * 0.46 * (1 + flare * 0.4), start - len * 0.4], [W * 0.46 * (1 + flare), start - len]], 22).scale(1, 1, 0.78), new THREE.Matrix4(), (q) => shade(color, 0.85 + 0.15 * smooth(start - len, start, q.y)), surf);
    };
    // Hombros redondeados
    const shoulders = (color: THREE.ColorRepresentation, surf: SurfKey, k = 1) => {
      for (const sd of [-1, 1]) p.add(SPH, M(sd * W * 0.44, T * 0.86, 0, 0, 0, 0, W * 0.13 * k, W * 0.12 * k, W * 0.13 * k), color, surf);
    };
    switch (shirt) {
      case 'tunica':
        p.add(body, new THREE.Matrix4(), top(c), topSurf('linen'));
        shoulders(c, 'linen');
        skirt(c, L * 0.4, 0.25, 'linen');
        beltRing();
        break;
      case 'chaleco':
        p.add(body, new THREE.Matrix4(), top(LINEN), topSurf('linen'));
        shoulders(LINEN, 'linen');
        p.add(lathe(prof.slice(1, 8).map(([r, y]) => [r * W * 0.53, Math.max(belt * 0.8, y * T)]), 20, Math.PI * 0.62, Math.PI * 1.76).scale(1, 1, 0.74), new THREE.Matrix4(), c, 'wool');
        for (let k = 0; k < 3; k++) p.add(SPH_LO, M(W * 0.08, T * (0.32 + k * 0.18), W * 0.34, 0, 0, 0, W * 0.025), 0x2a2018, 'wood');
        break;
      case 'malla':
        p.add(body, new THREE.Matrix4(), (q) => (q.y < belt ? pantsCol.clone() : col(METAL)), (q) => (q.y < belt ? 'cloth' : 'mail'));
        shoulders(METAL, 'mail', 1.1);
        // Tabardo
        for (const z of [1, -1]) p.add(new THREE.BoxGeometry(W * 0.58, T * 0.95 + L * 0.35, W * 0.02), M(0, T * 0.42 - L * 0.17, z * W * 0.33), c, 'cloth');
        p.add(new THREE.OctahedronGeometry(1, 0), M(0, T * 0.6, W * 0.35, 0, 0, 0, W * 0.1, W * 0.13, W * 0.02), GOLD, 'gold');
        beltRing();
        break;
      case 'delantal':
        p.add(body, new THREE.Matrix4(), top(LINEN), topSurf('linen'));
        shoulders(LINEN, 'linen');
        p.add(lathe([[W * 0.47, T * 0.8], [W * 0.48, T * 0.4], [W * 0.5, 0], [W * 0.56, -L * 0.6]], 16, -Math.PI * 0.3, Math.PI * 0.6).scale(1, 1, 0.74), new THREE.Matrix4(), c, 'leather');
        p.add(new THREE.TorusGeometry(W * 0.45, T * 0.02, 5, 20).rotateX(Math.PI / 2).scale(1, 1, 0.72), M(0, T * 0.45, 0), shade(c, 0.6), 'leather');
        break;
      case 'toga':
        p.add(body, new THREE.Matrix4(), c, 'cloth');
        shoulders(c, 'cloth', 1.05);
        skirt(c, L * 0.9, 0.55, 'cloth', T * 0.3);
        p.add(new THREE.BoxGeometry(W * 0.13, T * 0.7 + L * 0.9, W * 0.02), M(0, T * 0.65 - (T * 0.7 + L * 0.9) / 2 + T * 0.3, W * 0.36), GOLD, 'gold');
        beltRing(shade(c, 0.5));
        break;
      case 'capa':
        p.add(body, new THREE.Matrix4(), top(0xa88a68), topSurf('linen'));
        shoulders(0xa88a68, 'linen');
        beltRing();
        // Capa: media campana desde los hombros hasta las rodillas
        p.add(lathe([[W * 0.42, T * 0.98], [W * 0.56, T * 0.8], [W * 0.62, T * 0.3], [W * 0.72, -L * 0.55]], 18, Math.PI * 0.55, Math.PI * 0.9).scale(1, 1, 0.85), new THREE.Matrix4(), (q) => shade(c, 0.8 + 0.2 * smooth(-L * 0.55, T, q.y)), 'wool');
        p.add(new THREE.TorusGeometry(W * 0.36, W * 0.07, 8, 20).rotateX(Math.PI / 2), M(0, T * 0.96, -W * 0.02), c, 'wool');
        p.add(SPH_LO, M(0, T * 0.93, W * 0.3, 0, 0, 0, W * 0.05), GOLD, 'gold');
        break;
      case 'jubon':
        p.add(body, new THREE.Matrix4(), top(c), topSurf('cloth'));
        for (const sd of [-1, 1]) p.add(SPH, M(sd * W * 0.47, T * 0.86, 0, 0, 0, 0, W * 0.21, W * 0.18, W * 0.2), shade(c, 0.85), 'cloth');
        for (let k = 0; k < 5; k++) p.add(SPH_LO, M(0, T * (0.2 + k * 0.15), W * 0.335 + (k === 2 ? 0.005 : 0), 0, 0, 0, W * 0.028), GOLD, 'gold');
        for (let k = 0; k < 4; k++) p.add(new THREE.TorusGeometry(W * 0.44, T * 0.012, 4, 22).rotateX(Math.PI / 2).scale(1, 1, 0.7), M(0, T * (0.25 + k * 0.16), 0), shade(c, 0.7), 'cloth');
        beltRing();
        break;
      case 'camisa':
      default:
        p.add(body, new THREE.Matrix4(), top(c), topSurf('linen'));
        shoulders(c, 'linen');
        // Escote abierto con cordones
        p.add(DROP, M(0, T * 0.86, W * 0.3, 0, Math.PI / 2, -Math.PI / 2, T * 0.2, W * 0.06, W * 0.02), mix(skin, 0x000000, 0.08), 'skin');
        for (let k = 0; k < 3; k++) for (const sd of [-1, 1]) p.add(CAP(W * 0.008, W * 0.12).rotateZ(Math.PI / 2 + sd * 0.5), M(0, T * (0.7 + k * 0.06), W * 0.335), 0x3a2618, 'leather');
        beltRing(0x5a3a28);
        break;
    }
    if (pants === 'kilt') {
      skirt(pc, L * 0.48, 0.2, 'wool');
      for (let k = 0; k < 4; k++) p.add(new THREE.TorusGeometry(W * 0.47 + k * 0.004, T * 0.008, 4, 22).rotateX(Math.PI / 2).scale(1, 1, 0.78), M(0, belt - L * (0.08 + k * 0.1), 0), shade(pc, 0.5), 'wool');
    }
  }

  private buildArm(up: Parts, lo: Parts, shirt: string, c: number, T: number, W: number, skin: number, side: number) {
    const A1 = T * 0.44, A2 = T * 0.4;
    let sleeve: THREE.ColorRepresentation = c;
    let surf: SurfKey = 'cloth';
    if (shirt === 'chaleco' || shirt === 'delantal' || shirt === 'camisa' || shirt === 'tunica') surf = 'linen';
    if (shirt === 'chaleco' || shirt === 'delantal') sleeve = LINEN;
    if (shirt === 'malla') { sleeve = METAL; surf = 'mail'; }
    if (shirt === 'capa') sleeve = 0xa88a68;
    const short = shirt === 'delantal';
    const wide = shirt === 'toga' || shirt === 'camisa';
    // Brazo
    up.add(limb(W * 0.125, W * 0.1, A1), new THREE.Matrix4(), sleeve, surf);
    // Antebrazo y puño
    if (short) lo.add(limb(W * 0.09, W * 0.07, A2), new THREE.Matrix4(), skin, 'skin');
    else lo.add(limb(W * 0.1, W * 0.08, A2 * 0.92), new THREE.Matrix4(), sleeve, surf);
    if (wide) lo.add(lathe([[W * 0.08, 0], [W * 0.12, -A2 * 0.5], [W * 0.15, -A2 * 0.9], [W * 0.07, -A2 * 0.92]], 14), new THREE.Matrix4(), sleeve, surf);
    if (!short) lo.add(limb(W * 0.058, W * 0.055, A2 * 0.12), M(0, -A2 * 0.86, 0), skin, 'skin');
    // Mano: palma, cuatro dedos y pulgar
    const hy = -A2 - W * 0.06;
    lo.add(SPH, M(0, hy, 0, 0, 0, 0, W * 0.045, W * 0.08, W * 0.065), skin, 'skin');
    for (let f = 0; f < 4; f++) {
      const z = (f - 1.5) * W * 0.03;
      const len = W * (f === 0 || f === 3 ? 0.05 : 0.065);
      lo.add(limb(W * 0.015, W * 0.013, len, 6), M(-side * W * 0.008, hy - W * 0.06, z, 0, 0, side * 0.15), skin, 'skin');
    }
    lo.add(limb(W * 0.017, W * 0.014, W * 0.05, 6), M(-side * W * 0.02, hy - W * 0.01, W * 0.055, 0.7, 0, side * 0.3), skin, 'skin');
  }

  private buildLeg(up: Parts, lo: Parts, id: string, c: number, shoe: string, sc: number, L: number, W: number, skin: number, side: number) {
    const H = L * 0.5;
    const pantsSurf: SurfKey = id === 'cuero' ? 'leather' : id === 'kilt' ? 'skin' : 'cloth';
    const thigh = (color: ColorSpec, r0 = W * 0.17, surf: SurfKey = pantsSurf) => up.add(limb(r0, W * 0.125, H), new THREE.Matrix4(), color, surf);
    const shin = (color: ColorSpec, r0 = W * 0.12, surf: SurfKey = pantsSurf) => lo.add(limb(r0, W * 0.085, H * 0.88), new THREE.Matrix4(), color, surf);
    switch (id) {
      case 'bombachos':
        up.add(SPH, M(0, -H * 0.5, 0, 0, 0, 0, W * 0.2, H * 0.62, W * 0.2), c, 'cloth');
        shin(0xe8e0d0, W * 0.09, 'wool');
        break;
      case 'cuero':
        thigh(c); shin(c);
        lo.add(SPH, M(0, -H * 0.02, W * 0.07, 0, 0, 0, W * 0.08, W * 0.09, W * 0.05), shade(c, 0.65), 'leather');
        break;
      case 'kilt':
        thigh(skin, W * 0.14, 'skin');
        lo.add(limb(W * 0.1, W * 0.08, H * 0.4), new THREE.Matrix4(), skin, 'skin');
        lo.add(limb(W * 0.09, W * 0.08, H * 0.5), M(0, -H * 0.38, 0), 0xe8e0d0, 'wool');
        break;
      case 'remendado':
        thigh(c); shin(c);
        up.add(new THREE.BoxGeometry(W * 0.12, W * 0.12, W * 0.02), M(side * W * 0.02, -H * 0.5, W * 0.14, 0, 0, 0.3), side > 0 ? 0xc9a13a : 0x8e2b2b, 'cloth');
        break;
      case 'rayas': {
        const stripe = (q: THREE.Vector3) => (Math.floor((q.y + 10) / (H * 0.22)) % 2 ? col(0xf0e8d8) : col(c));
        thigh(stripe); shin(stripe);
        break;
      }
      case 'cortos':
        thigh(c, W * 0.16);
        lo.add(limb(W * 0.095, W * 0.075, H * 0.88), new THREE.Matrix4(), skin, 'skin');
        break;
      case 'calzas':
      default:
        thigh(c, W * 0.16); shin(c, W * 0.115);
        break;
    }
    // Calzado
    const fy = -H + W * 0.06;
    const foot = (color: ColorSpec, surf: SurfKey, len = 1, h = 1) => lo.add(SPH, M(0, fy, W * 0.08 * len, 0, 0, 0, W * 0.1, W * 0.07 * h, W * 0.18 * len), color, surf);
    const sole = (color: THREE.ColorRepresentation = 0x2a1e16) => lo.add(new THREE.CylinderGeometry(1, 1, 1, 16), M(0, fy - W * 0.055, W * 0.08, 0, 0, 0, W * 0.1, W * 0.025, W * 0.18), color, 'leather');
    switch (shoe) {
      case 'botas':
        lo.add(limb(W * 0.11, W * 0.1, H * 0.42), M(0, -H * 0.5, 0), sc, 'leather');
        lo.add(new THREE.TorusGeometry(W * 0.11, W * 0.025, 6, 16).rotateX(Math.PI / 2), M(0, -H * 0.5, 0), shade(sc, 0.8), 'leather');
        foot(sc, 'leather'); sole();
        break;
      case 'puntiagudos':
        foot(sc, 'cloth', 1.1, 0.9);
        lo.add(bentCone(W * 0.06, W * 0.22, -0.9, 10).rotateX(Math.PI / 2), M(0, fy, W * 0.2), sc, 'cloth');
        lo.add(SPH_LO, M(0, fy + W * 0.09, W * 0.36, 0, 0, 0, W * 0.025), GOLD, 'gold');
        break;
      case 'zuecos':
        lo.add(SPH, M(0, fy, W * 0.09, 0, 0, 0, W * 0.12, W * 0.085, W * 0.2), sc, 'wood');
        lo.add(new THREE.CylinderGeometry(1, 1, 1, 16), M(0, fy - W * 0.06, W * 0.09, 0, 0, 0, W * 0.12, W * 0.04, W * 0.2), shade(sc, 0.8), 'wood');
        break;
      case 'sandalias':
        foot(skin, 'skin', 1, 0.85); sole(sc);
        for (let k = 0; k < 3; k++) lo.add(new THREE.TorusGeometry(W * 0.1, W * 0.012, 4, 14).rotateX(Math.PI / 2), M(0, fy + W * 0.02 + k * W * 0.06, k === 0 ? W * 0.08 : 0, 0, 0, 0, 1, 1, k === 0 ? 1.6 : 1), sc, 'leather');
        break;
      case 'hierro':
        lo.add(limb(W * 0.115, W * 0.11, H * 0.35), M(0, -H * 0.55, 0), METAL, 'metal');
        foot(METAL, 'metal', 1.05, 1.1);
        for (let k = 0; k < 3; k++) lo.add(new THREE.TorusGeometry(W * 0.1, W * 0.012, 4, 14, Math.PI).rotateX(-0.4), M(0, fy + W * 0.04, W * (0.1 + k * 0.05)), shade(METAL, 0.7), 'metal');
        break;
      case 'descalzo':
        foot(skin, 'skin', 1, 0.8);
        for (let k = -2; k <= 2; k++) lo.add(SPH_LO, M(k * W * 0.035, fy - W * 0.01, W * 0.24 - Math.abs(k) * W * 0.012, 0, 0, 0, W * 0.022), skin, 'skin');
        lo.add(SPH, M(0, fy + W * 0.04, W * 0.06, 0, 0, 0, W * 0.09, W * 0.03, W * 0.1), shade(sc, 1), 'hair');
        break;
      case 'cascabel':
      default:
        lo.add(limb(W * 0.11, W * 0.1, H * 0.25), M(0, -H * 0.65, 0), shade(sc, 0.85), 'cloth');
        foot(sc, 'cloth', 1.05);
        lo.add(bentCone(W * 0.05, W * 0.15, -0.8, 8).rotateX(Math.PI / 2), M(0, fy + W * 0.02, W * 0.22), sc, 'cloth');
        lo.add(SPH_LO, M(0, fy + W * 0.1, W * 0.34, 0, 0, 0, W * 0.035), GOLD, 'gold');
        sole();
        break;
    }
  }

  /** Animación procedural: caminar (con rodillas y codos), trabajar, saludar, bailar, charlar; y parpadeo. */
  animate(action: string, phase: number, t: number) {
    const sw = Math.sin(phase);
    const { legL, legR, armL, armR, head, body } = this;
    body.position.y = 0;
    body.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    armL.rotation.set(0, 0, 0.1);
    armR.rotation.set(0, 0, -0.1);
    legL.rotation.set(0, 0, 0);
    legR.rotation.set(0, 0, 0);
    this.foreL.rotation.set(-0.15, 0, 0);
    this.foreR.rotation.set(-0.15, 0, 0);
    this.shinL.rotation.set(0, 0, 0);
    this.shinR.rotation.set(0, 0, 0);
    this.torso.scale.set(1, 1 + Math.sin(t * 2.2 + this.blinkSeed) * 0.012, 1);
    switch (action) {
      case 'walk':
        legL.rotation.x = sw * 0.6;
        legR.rotation.x = -sw * 0.6;
        this.shinL.rotation.x = Math.max(0, Math.sin(phase - 1.2)) * 0.9;
        this.shinR.rotation.x = Math.max(0, Math.sin(phase + Math.PI - 1.2)) * 0.9;
        armL.rotation.x = -sw * 0.5;
        armR.rotation.x = sw * 0.5;
        this.foreL.rotation.x = -0.35 - Math.max(0, -sw) * 0.4;
        this.foreR.rotation.x = -0.35 - Math.max(0, sw) * 0.4;
        body.position.y = Math.abs(Math.cos(phase)) * 0.022;
        body.rotation.z = sw * 0.03;
        body.rotation.y = sw * 0.06;
        head.rotation.y = -sw * 0.05;
        break;
      case 'work': {
        const k = Math.sin(t * 7);
        armR.rotation.x = -1.7 + k * 0.8;
        this.foreR.rotation.x = -0.6 - k * 0.4;
        armL.rotation.x = -0.9 + k * 0.3;
        this.foreL.rotation.x = -0.9;
        body.rotation.x = 0.15 + k * 0.05;
        head.rotation.x = 0.25;
        this.shinL.rotation.x = this.shinR.rotation.x = 0.15;
        legL.rotation.x = legR.rotation.x = -0.08;
        break;
      }
      case 'wave':
        armR.rotation.z = -2.6;
        this.foreR.rotation.x = 0;
        this.foreR.rotation.z = Math.sin(t * 10) * 0.45;
        head.rotation.z = 0.12;
        body.position.y = Math.max(0, Math.sin(t * 5)) * 0.02;
        break;
      case 'dance':
        body.position.y = Math.abs(Math.sin(t * 6)) * 0.07;
        body.rotation.y = Math.sin(t * 3) * 0.6;
        armL.rotation.z = 2.2 + Math.sin(t * 6) * 0.4;
        armR.rotation.z = -2.2 - Math.sin(t * 6) * 0.4;
        this.foreL.rotation.x = this.foreR.rotation.x = -0.8;
        legL.rotation.x = Math.sin(t * 6) * 0.45;
        legR.rotation.x = -Math.sin(t * 6) * 0.45;
        this.shinL.rotation.x = Math.max(0, Math.sin(t * 6)) * 0.8;
        this.shinR.rotation.x = Math.max(0, -Math.sin(t * 6)) * 0.8;
        break;
      case 'talk':
        head.rotation.x = Math.sin(t * 6) * 0.07;
        head.rotation.z = Math.sin(t * 1.7) * 0.06;
        armR.rotation.x = -0.5 + Math.sin(t * 3) * 0.3;
        armR.rotation.z = -0.35;
        this.foreR.rotation.x = -1.0 + Math.sin(t * 3.3) * 0.3;
        break;
      case 'happy':
        body.position.y = Math.max(0, Math.sin(t * 9)) * 0.1;
        armL.rotation.z = 2.4;
        armR.rotation.z = -2.4;
        this.foreL.rotation.x = this.foreR.rotation.x = -0.3;
        this.shinL.rotation.x = this.shinR.rotation.x = Math.max(0, Math.sin(t * 9)) * 0.6;
        break;
      case 'sad':
        head.rotation.x = 0.4;
        armL.rotation.z = 0.04;
        armR.rotation.z = -0.04;
        body.rotation.x = 0.08;
        break;
      default: // idle: respira, mira alrededor y cambia el peso de pierna
        body.position.y = Math.sin(t * 2) * 0.004;
        head.rotation.y = Math.sin(t * 0.7 + phase) * 0.4;
        head.rotation.x = Math.sin(t * 0.5) * 0.06;
        body.rotation.z = Math.sin(t * 0.4 + phase) * 0.025;
        this.shinL.rotation.x = Math.max(0, Math.sin(t * 0.4 + phase)) * 0.15;
    }
    // Parpadeo cada pocos segundos
    const b = (t + this.blinkSeed) % 3.7;
    this.lids.rotation.x = b < 0.14 ? 0.95 * Math.sin((b / 0.14) * Math.PI) - 0.55 : -0.55;
  }
}
