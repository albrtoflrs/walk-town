import * as THREE from 'three';
import { MeshBuilder, BOX, CYL, CYL6, CONE, CONE8, DODECA, ICO, prismGeometry, jitter } from '../util/geom';
import { getMaterials, MatKey } from './materials';
import { Rng } from '../util/random';

/** Resultado de construir un edificio: malla + puntos de humo/luz + partes animadas. */
export interface BuildResult {
  object: THREE.Group;
  smoke: THREE.Vector3[];
  glows: THREE.Vector3[];
  spinners: THREE.Object3D[];
  bobbers: THREE.Object3D[];
}

const ROOFS: MatKey[] = ['roofRed', 'roofSlate', 'roofThatch', 'roofMoss'];

function finish(b: MeshBuilder, extra: Partial<BuildResult> = {}): BuildResult {
  const mesh = b.build(getMaterials());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  return { object: g, smoke: extra.smoke ?? [], glows: extra.glows ?? [], spinners: extra.spinners ?? [], bobbers: extra.bobbers ?? [] };
}

/** Tejado a dos aguas con cumbrera a lo largo de X. */
function gableRoof(b: MeshBuilder, key: string, w: number, d: number, baseY: number, rh: number, ov = 0.15, gableKey = 'plaster', cx = 0, cz = 0) {
  const ang = Math.atan2(rh, d / 2);
  const len = Math.hypot(d / 2, rh) + ov;
  b.add(gableKey, prismGeometry(w, d, rh), cx, baseY, cz);
  const t = 0.09;
  for (const s of [1, -1]) {
    const zc = cz + s * (Math.cos(ang) * (len / 2 - ov / 2)) + s * 0.0;
    const yc = baseY + rh / 2 - Math.sin(ang) * (ov / 2) + t / 2;
    b.add(key, BOX, cx, yc, zc, s * ang, 0, 0, w + ov * 2, t, len, 1.2);
  }
  // Cumbrera
  b.add('timber', BOX, cx, baseY + rh + 0.03, cz, 0, 0, 0, w + ov * 2, 0.09, 0.12);
}

function windowAt(b: MeshBuilder, x: number, y: number, z: number, ry: number, w = 0.28, h = 0.34) {
  const dx = Math.sin(ry), dz = Math.cos(ry);
  b.add('window', BOX, x, y, z, 0, ry, 0, w, h, 0.04, 0);
  b.add('timber', BOX, x + dx * 0.02, y, z + dz * 0.02, 0, ry, 0, w + 0.06, 0.04, 0.04);
  b.add('timber', BOX, x + dx * 0.02, y, z + dz * 0.02, 0, ry, 0, 0.04, h, 0.04);
  b.add('timber', BOX, x + dx * 0.03, y - h / 2 - 0.03, z + dz * 0.03, 0, ry, 0, w + 0.1, 0.05, 0.08);
  // Jardinera con flores en algo más de la mitad de las ventanas (determinista por posición)
  const hsh = Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + ry) * 43758.5453) % 1;
  if (hsh < 0.6) {
    const by = y - h / 2 - 0.1;
    b.add('planks', BOX, x + dx * 0.08, by, z + dz * 0.08, 0, ry, 0, w + 0.06, 0.09, 0.1, 0.5);
    const cols = [0xd8486a, 0xf0a030, 0xb070e0, 0xf4e8f0, 0xe85030, 0xf0d040];
    const c1 = cols[Math.floor(hsh * 97) % cols.length], c2 = cols[Math.floor(hsh * 61 + 2) % cols.length];
    const n = 4;
    for (let k = 0; k < n; k++) {
      const off = (k / (n - 1) - 0.5) * w;
      const px = x + Math.cos(ry) * off + dx * 0.09, pz = z - Math.sin(ry) * off + dz * 0.09;
      b.add('vcolor', ICO, px, by + 0.08, pz, 0, k, 0, 0.09, 0.07, 0.09, 0, 0x3f7a32);
      b.add('vcolor', ICO, px, by + 0.12, pz + dz * 0.02, 0, k, 0, 0.055, 0.05, 0.055, 0, k % 2 ? c1 : c2);
    }
    // hiedra que cae de la jardinera
    b.add('vcolor', ICO, x + Math.cos(ry) * w * 0.3 + dx * 0.12, by - 0.1, z - Math.sin(ry) * w * 0.3 + dz * 0.12, 0, 0, 0, 0.06, 0.16, 0.05, 0, 0x4a7a2a);
  }
}

/** Casa de entramado (estilo centroeuropeo medieval). */
function timberHouse(b: MeshBuilder, rng: Rng, w: number, d: number, floors: number, roof: string, opts: { chimney?: boolean; cx?: number; cz?: number } = {}) {
  const cx = opts.cx ?? 0, cz = opts.cz ?? 0;
  const baseH = 0.45;
  b.box('stone', w, baseH, d, cx, baseH / 2, cz);
  let y = baseH;
  const fh = 0.85;
  for (let f = 0; f < floors; f++) {
    const jet = f * 0.08;
    const fw = w - 0.06 + jet, fd = d - 0.06 + jet;
    b.box('plaster', fw, fh, fd, cx, y + fh / 2, cz);
    // Entramado frontal y trasero
    for (const s of [1, -1]) {
      const z = cz + s * (fd / 2 + 0.01);
      b.box('timber', fw + 0.04, 0.07, 0.05, cx, y + 0.035, z);
      b.box('timber', fw + 0.04, 0.07, 0.05, cx, y + fh - 0.035, z);
      const posts = Math.max(2, Math.round(fw / 0.55));
      for (let p = 0; p <= posts; p++) {
        const x = cx - fw / 2 + (fw * p) / posts;
        b.box('timber', 0.07, fh, 0.05, x, y + fh / 2, z);
      }
      // Riostras diagonales en las esquinas
      const br = Math.hypot(fw / posts, fh) * 0.95;
      const a = Math.atan2(fh, fw / posts);
      b.add('timber', BOX, cx - fw / 2 + fw / posts / 2, y + fh / 2, z, 0, 0, a, br, 0.06, 0.04);
      b.add('timber', BOX, cx + fw / 2 - fw / posts / 2, y + fh / 2, z, 0, 0, -a, br, 0.06, 0.04);
    }
    // Laterales: postes de esquina
    for (const sx of [1, -1]) for (const sz of [1, -1]) b.box('timber', 0.08, fh, 0.08, cx + sx * fw / 2, y + fh / 2, cz + sz * fd / 2);
    // Ventanas
    const nWin = Math.max(1, Math.floor(fw / 0.7));
    for (let k = 0; k < nWin; k++) {
      const x = cx - fw / 2 + (fw * (k + 0.5)) / nWin;
      if (f === 0 && k === Math.floor(nWin / 2)) continue;
      windowAt(b, x, y + fh * 0.55, cz + fd / 2 + 0.02, 0);
      if (rng.chance(0.6)) windowAt(b, x, y + fh * 0.55, cz - fd / 2 - 0.02, Math.PI);
    }
    windowAt(b, cx + fw / 2 + 0.02, y + fh * 0.55, cz, Math.PI / 2);
    windowAt(b, cx - fw / 2 - 0.02, y + fh * 0.55, cz, -Math.PI / 2);
    y += fh;
  }
  // Puerta
  b.box('door', 0.38, 0.72, 0.06, cx, baseH + 0.36 - 0.02, cz + d / 2 + 0.02);
  b.box('timber', 0.48, 0.08, 0.08, cx, baseH + 0.74, cz + d / 2 + 0.03);
  b.box('stone', 0.5, 0.08, 0.2, cx, 0.04, cz + d / 2 + 0.12);
  const jetTop = (floors - 1) * 0.08;
  const rh = (d + jetTop) * 0.55;
  gableRoof(b, roof, w + jetTop, d + jetTop, y, rh, 0.16, 'plaster', cx, cz);
  const smoke: THREE.Vector3[] = [];
  if (opts.chimney !== false) {
    const chx = cx + w * 0.28, chz = cz - d * 0.18;
    const top = y + rh * 0.75 + 0.45;
    b.box('stone', 0.28, top - y + 0.1, 0.28, chx, y + (top - y) / 2, chz);
    b.box('stone', 0.34, 0.08, 0.34, chx, top, chz);
    smoke.push(new THREE.Vector3(chx, top + 0.1, chz));
  }
  return { top: y + rh, smoke };
}

function fence(b: MeshBuilder, w: number, d: number, gapFront = true) {
  const posts: [number, number][] = [];
  const step = 0.5;
  for (let x = -w / 2; x <= w / 2 + 0.01; x += step) { posts.push([x, -d / 2]); if (!gapFront || Math.abs(x) > 0.4) posts.push([x, d / 2]); }
  for (let z = -d / 2 + step; z < d / 2 - 0.01; z += step) { posts.push([-w / 2, z]); posts.push([w / 2, z]); }
  for (const [x, z] of posts) b.box('timber', 0.06, 0.4, 0.06, x, 0.2, z);
  b.box('timber', w, 0.04, 0.03, 0, 0.3, -d / 2);
  b.box('timber', 0.03, 0.04, d, -w / 2, 0.3, 0);
  b.box('timber', 0.03, 0.04, d, w / 2, 0.3, 0);
  for (const s of [-1, 1]) b.box('timber', w / 2 - 0.4, 0.04, 0.03, s * (w / 4 + 0.2), 0.3, d / 2);
}

function banner(b: MeshBuilder, x: number, y: number, z: number, cloth: MatKey, h = 0.7) {
  b.box('timber', 0.05, h + 0.4, 0.05, x, y + (h + 0.4) / 2, z);
  b.box('timber', 0.4, 0.04, 0.04, x + 0.18, y + h + 0.35, z);
  b.add(cloth, BOX, x + 0.2, y + h * 0.7 + 0.15, z, 0, 0, 0, 0.32, h * 0.6, 0.01, 0);
  b.add('gold', CONE8, x, y + h + 0.47, z, 0, 0, 0, 0.06, 0.12, 0.06, 0);
}

// ---------------------------------------------------------------------------

export type BuildFn = (level: number, rng: Rng) => BuildResult;

export const builders: Record<string, BuildFn> = {
  cabana(level, rng) {
    const b = new MeshBuilder();
    const roof = rng.pick(ROOFS);
    const { smoke } = timberHouse(b, rng, 1.5 + (level >= 3 ? 0.2 : 0), 1.2, level >= 2 ? 2 : 1, roof);
    if (level >= 3) {
      // Jardinera y banderín
      b.box('planks', 0.5, 0.12, 0.14, -0.4, 1.0, 0.72);
      for (let i = 0; i < 4; i++) b.add('clothRed', ICO, -0.58 + i * 0.12, 1.1, 0.72, 0, 0, 0, 0.09, 0.09, 0.09, 0);
      banner(b, 0.85, 0, 0.75, 'clothBlue', 0.6);
    }
    // Leña apilada al lado
    for (let i = 0; i < 3; i++) b.add('timber', CYL6, -0.95, 0.08 + i * 0.13, -0.2 + (i % 2) * 0.06, Math.PI / 2, 0, 0, 0.12, 0.6, 0.12);
    return finish(b, { smoke });
  },

  huerto(level, rng) {
    const b = new MeshBuilder();
    fence(b, 1.9, 1.9);
    const rows = 2 + level;
    for (let r = 0; r < rows; r++) {
      const z = -0.7 + (1.4 * r) / Math.max(1, rows - 1);
      b.box('planks', 1.5, 0.06, 0.18, 0, 0.03, z, 0, 0.5);
      for (let i = 0; i < 6; i++) {
        const x = -0.65 + i * 0.26;
        const kind = (r + level) % 3;
        if (kind === 0) b.add('vcolor', CONE8, x, 0.14, z, 0, rng.range(0, 3), 0, 0.12, 0.2, 0.12, 0, 0x5f8f3a);
        else if (kind === 1) b.add('vcolor', ICO, x, 0.1, z, 0, 0, 0, 0.13, 0.11, 0.13, 0, 0xd07a2a);
        else b.add('vcolor', ICO, x, 0.12, z, 0, 0, 0, 0.1, 0.16, 0.1, 0, 0x7fae4a);
      }
    }
    if (level >= 2) {
      // Espantapájaros
      b.box('timber', 0.05, 0.8, 0.05, 0.7, 0.4, 0.65);
      b.box('timber', 0.4, 0.04, 0.04, 0.7, 0.62, 0.65);
      b.add('clothYellow', BOX, 0.7, 0.55, 0.65, 0, 0, 0, 0.2, 0.22, 0.1, 0);
      b.add('roofThatch', CONE, 0.7, 0.86, 0.65, 0, 0, 0, 0.28, 0.14, 0.28, 0);
      b.add('vcolor', ICO, 0.7, 0.75, 0.65, 0, 0, 0, 0.13, 0.13, 0.13, 0, 0xe3c48b);
    }
    if (level >= 3) {
      b.box('planks', 0.5, 0.45, 0.4, -0.6, 0.225, -0.65);
      gableRoof(b, 'roofThatch', 0.5, 0.4, 0.45, 0.22, 0.06, 'planks', -0.6, -0.65);
    }
    return finish(b);
  },

  lenador(level, rng) {
    const b = new MeshBuilder();
    // Cobertizo abierto
    const w = 1.4 + level * 0.15;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('timber', 0.09, 0.9, 0.09, sx * w / 2, 0.45, sz * 0.45);
    gableRoof(b, level >= 2 ? 'roofRed' : 'roofThatch', w, 1.0, 0.9, 0.4, 0.1, 'planks');
    b.box('planks', w, 0.6, 0.05, 0, 0.3, -0.5);
    // Troncos
    for (let i = 0; i < 3 + level * 2; i++) {
      const row = Math.floor(i / 3);
      b.add('timber', CYL, -0.35 + (i % 3) * 0.22 + row * 0.1, 0.11 + row * 0.19, 0.0, 0, 0, Math.PI / 2, 0.2, 0.9, 0.2, 0);
    }
    // Tocón de cortar con hacha
    b.add('timber', CYL, 0.5, 0.12, 0.65, 0, 0, 0, 0.3, 0.24, 0.3, 0);
    b.box('timber', 0.03, 0.35, 0.03, 0.52, 0.38, 0.65, 0, 1, 0, 0.4);
    b.box('metal', 0.12, 0.08, 0.02, 0.58, 0.52, 0.65, 0, 0, 0, 0.4);
    if (level >= 3) for (let i = 0; i < 4; i++) b.add('timber', CYL6, -0.8 + i * 0.12, 0.08, 0.7, Math.PI / 2, 0, 0, 0.12, 0.5, 0.12);
    return finish(b);
  },

  cantera(level, rng) {
    const b = new MeshBuilder();
    for (let i = 0; i < 6 + level * 2; i++) {
      const g = jitter(DODECA.clone(), 0.08, i + 3);
      b.add('stone', g, rng.range(-0.7, 0.7), rng.range(0.1, 0.25), rng.range(-0.7, 0.2), rng.next() * 3, rng.next() * 3, 0, rng.range(0.25, 0.55), rng.range(0.2, 0.45), rng.range(0.25, 0.5), 1.5);
    }
    // Bloques cortados
    for (let i = 0; i < 2 + level; i++) b.box('stone', 0.3, 0.2, 0.2, -0.6 + i * 0.32, 0.1, 0.65, 0, 2);
    // Grúa de madera
    b.box('timber', 0.08, 1.4, 0.08, 0.6, 0.7, 0.4);
    b.box('timber', 0.9, 0.07, 0.07, 0.3, 1.38, 0.4, 0, 1, 0, -0.08);
    b.box('metal', 0.015, 0.5, 0.015, -0.05, 1.12, 0.4);
    b.box('stone', 0.2, 0.15, 0.15, -0.05, 0.82, 0.4, 0, 2);
    if (level >= 2) b.add('planks', CYL, 0.6, 0.3, 0.75, Math.PI / 2, 0, 0, 0.5, 0.08, 0.5, 0);
    return finish(b);
  },

  pozo(level) {
    const b = new MeshBuilder();
    const ring = new THREE.CylinderGeometry(0.42, 0.45, 0.45, 16, 1, true);
    b.add('stone', ring, 0, 0.225, 0, 0, 0, 0, 1, 1, 1, 3);
    b.add('stone', new THREE.CylinderGeometry(0.34, 0.34, 0.45, 16, 1, true), 0, 0.225, 0, 0, 0, 0, 1, 1, 1, 3);
    b.add('stone', new THREE.TorusGeometry(0.39, 0.06, 6, 16), 0, 0.45, 0, Math.PI / 2, 0, 0, 1, 1, 1, 3);
    b.add('vcolor', new THREE.CircleGeometry(0.34, 16), 0, 0.2, 0, -Math.PI / 2, 0, 0, 1, 1, 1, 0, 0x2a4f6a);
    for (const s of [-1, 1]) b.box('timber', 0.07, 0.8, 0.07, s * 0.4, 0.75, 0);
    b.add('timber', CYL6, 0, 1.0, 0, 0, 0, Math.PI / 2, 0.06, 0.85, 0.06);
    gableRoof(b, level >= 2 ? 'roofSlate' : 'roofThatch', 0.4, 1.0, 1.12, 0.32, 0.08, 'timber');
    b.add('planks', CYL, 0.0, 0.7, 0, 0, 0, 0, 0.16, 0.16, 0.16, 0);
    if (level >= 3) for (let i = 0; i < 5; i++) b.add('vcolor', ICO, Math.cos(i * 1.3) * 0.55, 0.08, Math.sin(i * 1.3) * 0.55, 0, 0, 0, 0.1, 0.1, 0.1, 0, [0xd65a8a, 0xf2d24b, 0x9b6fd6][i % 3]);
    return finish(b);
  },

  taberna(level, rng) {
    const b = new MeshBuilder();
    const { smoke } = timberHouse(b, rng, 2.4, 1.6, level >= 2 ? 3 : 2, 'roofRed');
    // Cartel colgante
    b.box('metal', 0.4, 0.03, 0.03, 0.9, 1.25, 0.95);
    b.box('planks', 0.3, 0.24, 0.03, 1.0, 1.08, 0.95);
    b.add('gold', CYL, 1.0, 1.08, 0.97, Math.PI / 2, 0, 0, 0.12, 0.02, 0.12, 0);
    // Barriles y mesa fuera
    for (let i = 0; i < 2 + level; i++) b.add('planks', CYL, -1.0 + i * 0.28, 0.17, 1.05, 0, 0, 0, 0.24, 0.34, 0.24, 2);
    b.box('planks', 0.5, 0.04, 0.35, 0.4, 0.32, 1.15);
    b.box('timber', 0.05, 0.3, 0.05, 0.4, 0.15, 1.15);
    const glows = [new THREE.Vector3(-0.45, 1.25, 0.92), new THREE.Vector3(0.45, 1.25, 0.92)];
    for (const g of glows) b.add('glow', BOX, g.x, g.y, g.z, 0, 0, 0, 0.08, 0.12, 0.08, 0);
    if (level >= 3) banner(b, -1.3, 0, 0.9, 'clothRed', 1.0);
    return finish(b, { smoke, glows });
  },

  herreria(level, rng) {
    const b = new MeshBuilder();
    b.box('stone', 1.6, 1.1, 1.2, -0.1, 0.55, -0.2, 0, 1.2);
    gableRoof(b, 'roofSlate', 1.6, 1.2, 1.1, 0.55, 0.12, 'stone', -0.1, -0.2);
    windowAt(b, -0.5, 0.65, 0.42, 0);
    b.box('door', 0.45, 0.8, 0.06, 0.25, 0.4, 0.42);
    // Fragua con chimenea grande
    const chx = 0.55, chz = -0.55;
    b.box('stone', 0.45, 2.2, 0.45, chx, 1.1, chz, 0, 1.2);
    b.box('stone', 0.7, 0.5, 0.6, 0.6, 0.25, 0.6, 0, 1.2);
    b.box('forge', 0.4, 0.06, 0.35, 0.6, 0.52, 0.6, 0, 0);
    // Yunque
    b.box('metal', 0.25, 0.1, 0.12, -0.3, 0.42, 0.75);
    b.box('timber', 0.18, 0.35, 0.18, -0.3, 0.18, 0.75);
    // Tejadillo sobre la fragua
    for (const sx of [-1, 1]) b.box('timber', 0.06, 0.9, 0.06, 0.6 + sx * 0.38, 0.45, 0.95);
    b.add(level >= 2 ? 'roofRed' : 'roofThatch', BOX, 0.6, 0.95, 0.75, 0.35, 0, 0, 0.9, 0.06, 0.6);
    if (level >= 3) banner(b, -0.85, 0, 0.6, 'clothYellow');
    return finish(b, { smoke: [new THREE.Vector3(chx, 2.25, chz)], glows: [new THREE.Vector3(0.6, 0.6, 0.6)] });
  },

  molino(level) {
    const b = new MeshBuilder();
    const h = 2.2 + level * 0.3;
    b.add('stone', new THREE.CylinderGeometry(0.55, 0.75, h, 14), 0, h / 2, 0, 0, 0, 0, 1, 1, 1, 1.4);
    b.add(level >= 2 ? 'roofRed' : 'roofThatch', CONE, 0, h + 0.4, 0, 0, 0, 0, 1.3, 0.8, 1.3, 1.4);
    b.box('door', 0.36, 0.65, 0.06, 0, 0.33, 0.74);
    windowAt(b, 0, h * 0.6, 0.62, 0);
    b.add('timber', CYL6, 0, h * 0.85, 0.7, Math.PI / 2, 0, 0, 0.12, 0.4, 0.12);
    const res = finish(b);
    // Aspas giratorias (objeto separado para animarlo)
    const sb = new MeshBuilder();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      sb.add('timber', BOX, Math.cos(a) * 0.75, Math.sin(a) * 0.75, 0, 0, 0, a, 1.5, 0.06, 0.05);
      sb.add('clothWhite', BOX, Math.cos(a) * 0.85 + Math.cos(a + Math.PI / 2) * 0.13, Math.sin(a) * 0.85 + Math.sin(a + Math.PI / 2) * 0.13, 0.03, 0, 0, a, 1.1, 0.24, 0.01, 0);
    }
    const sails = sb.build(getMaterials());
    sails.castShadow = true;
    sails.position.set(0, h * 0.85, 0.92);
    res.object.add(sails);
    res.spinners.push(sails);
    return res;
  },

  torre(level) {
    const b = new MeshBuilder();
    const h = 2.8 + level * 0.5;
    b.add('stone', new THREE.CylinderGeometry(0.55, 0.65, h, 12), 0, h / 2, 0, 0, 0, 0, 1, 1, 1, 1.4);
    b.add('stone', new THREE.CylinderGeometry(0.72, 0.6, 0.25, 12), 0, h, 0, 0, 0, 0, 1, 1, 1, 1.4);
    b.add('roofArcane', CONE, 0, h + 0.75, 0, 0, 0, 0, 1.4, 1.3, 1.4, 1.4);
    b.box('door', 0.34, 0.65, 0.06, 0, 0.33, 0.63);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1;
      windowAt(b, Math.sin(a) * 0.58, 1.0 + i * 0.7, Math.cos(a) * 0.58, a, 0.2, 0.32);
    }
    const res = finish(b);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), getMaterials().crystal);
    crystal.position.set(0, h + 1.65, 0);
    res.object.add(crystal);
    res.bobbers.push(crystal);
    res.glows.push(new THREE.Vector3(0, h + 1.65, 0));
    return res;
  },

  mercado(level, rng) {
    const b = new MeshBuilder();
    const cloths: MatKey[] = ['clothRed', 'clothBlue', 'clothYellow', 'clothGreen'];
    const stalls = 1 + level;
    for (let i = 0; i < stalls; i++) {
      const x = -0.75 + (i % 2) * 1.5 * (stalls > 1 ? 1 : 0.5);
      const z = i < 2 ? 0.35 : -0.55;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('timber', 0.05, 0.75, 0.05, x + sx * 0.32, 0.375, z + sz * 0.22);
      b.box('planks', 0.7, 0.05, 0.45, x, 0.4, z);
      b.add(cloths[(i + level) % 4], BOX, x, 0.82, z, 0.25, 0, 0, 0.8, 0.03, 0.55, 0);
      for (let k = 0; k < 4; k++) b.add('vcolor', ICO, x - 0.24 + k * 0.16, 0.47, z, 0, 0, 0, 0.1, 0.08, 0.1, 0, rng.pick([0xc0392b, 0xe6a23c, 0x7fae4a, 0x8e5bb5]));
    }
    b.add('planks', CYL, 0.8, 0.17, -0.8, 0, 0, 0, 0.24, 0.34, 0.24, 2);
    return finish(b);
  },

  globo(level) {
    const b = new MeshBuilder();
    // Torre de madera con plataforma de amarre (el globo lo coloca el juego encima)
    const H = 2.0 + level * 0.3;
    for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) b.box('timber', 0.14, H, 0.14, x, H / 2, z);
    for (let y = 0.5; y < H - 0.2; y += 0.7) {
      b.box('timber', 1.3, 0.07, 0.07, 0, y, 0.6, 0, 1, 0, 0.5);
      b.box('timber', 1.3, 0.07, 0.07, 0, y + 0.3, -0.6, 0, 1, 0, -0.5);
      b.box('timber', 0.07, 0.07, 1.3, 0.6, y + 0.15, 0, 0, 1, 0.5);
      b.box('timber', 0.07, 0.07, 1.3, -0.6, y + 0.15, 0, 0, 1, -0.5);
    }
    b.box('planks', 1.6, 0.1, 1.6, 0, H, 0, 0, 0.8);
    for (const s of [-1, 1]) { b.box('timber', 1.6, 0.06, 0.05, 0, H + 0.35, s * 0.78); b.box('timber', 0.05, 0.06, 1.6, s * 0.78, H + 0.35, 0); }
    for (const [x, z] of [[-0.78, -0.78], [0.78, -0.78], [0.78, 0.78], [-0.78, 0.78]]) b.box('timber', 0.06, 0.4, 0.06, x, H + 0.2, z);
    // Escalera
    for (const s of [-1, 1]) b.box('timber', 0.05, H + 0.1, 0.05, 0.25 * s, H / 2, 0.78, 0.08);
    for (let y = 0.25; y < H; y += 0.3) b.box('timber', 0.5, 0.04, 0.04, 0, y, 0.78 + (H / 2 - y) * 0.08 * 0);
    // Cabrestante y cuerda de amarre
    b.add('timber', CYL6, -0.45, H + 0.22, 0.45, 0, 0, Math.PI / 2, 0.16, 0.36, 0.16);
    b.add('clothYellow', CYL6, 0, H + 0.6, 0, 0, 0, 0, 0.02, 1.1, 0.02, 0);
    banner(b, 0.78, H + 0.3, -0.78, 'clothRed', 0.6);
    // Sacos y cajas al pie
    b.box('planks', 0.4, 0.3, 0.4, 0.95, 0.15, 0.7, 0.3);
    b.box('clothYellow', 0.3, 0.25, 0.3, -0.95, 0.13, 0.75, 0.2);
    return finish(b);
  },

  farol() {
    const b = new MeshBuilder();
    b.box('metal', 0.05, 1.0, 0.05, 0, 0.5, 0);
    b.box('metal', 0.25, 0.03, 0.03, 0.1, 1.0, 0);
    b.box('metal', 0.14, 0.03, 0.14, 0.2, 0.98, 0);
    b.add('glow', BOX, 0.2, 0.88, 0, 0, 0, 0, 0.1, 0.16, 0.1, 0);
    b.add('metal', CONE8, 0.2, 1.02, 0, 0, 0, 0, 0.2, 0.08, 0.2, 0);
    b.box('stone', 0.18, 0.08, 0.18, 0, 0.04, 0);
    return finish(b, { glows: [new THREE.Vector3(0.2, 0.88, 0)] });
  },

  salon(level, rng) {
    const b = new MeshBuilder();
    // Gran salón de piedra con torre
    b.box('stone', 2.6, 1.3, 1.8, 0, 0.65, -0.1, 0, 1.2);
    b.box('plaster', 2.6, 0.9, 1.8, 0, 1.75, -0.1);
    for (let p = 0; p <= 6; p++) b.box('timber', 0.08, 0.9, 0.05, -1.3 + (2.6 * p) / 6, 1.75, 0.81);
    b.box('timber', 2.65, 0.08, 0.06, 0, 1.33, 0.81);
    b.box('timber', 2.65, 0.08, 0.06, 0, 2.17, 0.81);
    for (let k = 0; k < 5; k++) windowAt(b, -1.08 + k * 0.54, 1.75, 0.83, 0, 0.2, 0.42);
    gableRoof(b, 'roofSlate', 2.6, 1.8, 2.2, 0.9, 0.18, 'plaster', 0, -0.1);
    // Portón
    b.add('door', new THREE.CylinderGeometry(0.32, 0.32, 0.06, 12, 1, false, -Math.PI / 2, Math.PI), 0, 0.85, 0.82, Math.PI / 2, 0, 0, 1, 1, 1, 1);
    b.box('door', 0.64, 0.85, 0.06, 0, 0.425, 0.82);
    b.box('stone', 1.0, 0.1, 0.4, 0, 0.05, 1.0, 0, 2);
    // Torre
    const th = 3.2 + level * 0.45;
    b.box('stone', 0.8, th, 0.8, -1.25, th / 2, -0.4, 0, 1.2);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      b.box('stone', 0.22, 0.22, 0.22, -1.25 + Math.cos(a) * 0.35, th + 0.11, -0.4 + Math.sin(a) * 0.35, 0, 1.2);
    }
    b.add('roofSlate', CONE, -1.25, th + 0.7, -0.4, 0, Math.PI / 4, 0, 1.0, 1.1, 1.0, 1.2);
    windowAt(b, -1.25, th - 0.5, 0.02, 0, 0.22, 0.4);
    banner(b, -1.25, th + 1.2, -0.4, 'clothRed', 0.6);
    if (level >= 2) { banner(b, 1.4, 0, 0.9, 'clothBlue', 1.1); banner(b, -0.7, 0, 1.0, 'clothBlue', 1.1); }
    if (level >= 3) b.add('gold', new THREE.TorusGeometry(0.25, 0.04, 6, 16), 0, 2.85, 0.65, 0.4, 0, 0, 1, 1, 1, 0);
    const glows = [new THREE.Vector3(-0.45, 1.0, 0.9), new THREE.Vector3(0.45, 1.0, 0.9)];
    for (const g of glows) b.add('glow', BOX, g.x, g.y, g.z, 0, 0, 0, 0.09, 0.14, 0.09, 0);
    const chx = 0.8, chz = -0.6;
    b.box('stone', 0.3, 1.4, 0.3, chx, 2.7, chz);
    return finish(b, { smoke: [new THREE.Vector3(chx, 3.45, chz)], glows });
  },

  // ------------------------------------------------------------ decoración
  fuente() {
    const b = new MeshBuilder();
    b.add('stone', new THREE.CylinderGeometry(0.85, 0.9, 0.32, 24, 1, true), 0, 0.16, 0, 0, 0, 0, 1, 1, 1, 3);
    b.add('stone', new THREE.CylinderGeometry(0.74, 0.74, 0.32, 24, 1, true), 0, 0.16, 0, 0, 0, 0, 1, 1, 1, 3);
    b.add('stone', new THREE.TorusGeometry(0.8, 0.07, 8, 28), 0, 0.32, 0, Math.PI / 2, 0, 0, 1, 1, 1, 3);
    b.add('stone', CYL, 0, 0.55, 0, 0, 0, 0, 0.18, 0.8, 0.18, 2);
    b.add('stone', new THREE.CylinderGeometry(0.38, 0.14, 0.14, 16), 0, 0.92, 0, 0, 0, 0, 1, 1, 1, 2);
    b.add('stone', new THREE.TorusGeometry(0.36, 0.035, 6, 20), 0, 0.99, 0, Math.PI / 2, 0, 0, 1, 1, 1, 2);
    b.add('stone', ICO, 0, 1.08, 0, 0, 0, 0, 0.09, 0.12, 0.09, 0);
    b.add('gold', ICO, 0, 1.2, 0, 0, 0, 0, 0.05, 0.05, 0.05, 0);
    for (let i = 0; i < 6; i++) b.add('vcolor', ICO, Math.cos(i) * 0.95, 0.08, Math.sin(i) * 0.95, 0, i, 0, 0.12, 0.09, 0.12, 0, i % 2 ? 0x3f7a32 : 0xd65a8a);
    const r = finish(b);
    // Agua: lámina brillante y chorro animado
    const water = new THREE.MeshStandardMaterial({ color: 0x4f8fb0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.74, 24), water);
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.27;
    const bowl = new THREE.Mesh(new THREE.CircleGeometry(0.33, 16), water);
    bowl.rotation.x = -Math.PI / 2;
    bowl.position.y = 0.97;
    const jet = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.32, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false }));
    jet.position.y = 1.36;
    jet.rotation.x = Math.PI;
    r.object.add(pool, bowl, jet);
    r.bobbers.push(jet);
    return r;
  },

  estatua() {
    const b = new MeshBuilder();
    b.box('stone', 0.7, 0.3, 0.7, 0, 0.15, 0, 0, 2);
    b.box('stone', 0.56, 0.12, 0.56, 0, 0.36, 0, 0, 2);
    b.box('gold', 0.3, 0.07, 0.01, 0, 0.18, 0.351, 0, 0);
    // Duende de piedra con capa y bastón, mirando lejos
    b.add('stone', new THREE.CylinderGeometry(0.1, 0.17, 0.42, 10), 0, 0.63, 0, 0, 0, 0, 1, 1, 1, 1);
    b.add('stone', new THREE.ConeGeometry(0.24, 0.5, 10, 1, true), 0, 0.66, -0.03, -0.1, 0, 0, 1, 1, 1, 1);
    b.add('stone', new THREE.SphereGeometry(0.13, 14, 10), 0, 0.95, 0.01, 0, 0, 0, 1, 1.05, 1, 1);
    for (const s of [-1, 1]) b.add('stone', CONE8, s * 0.16, 0.98, -0.01, 0, 0, -s * 1.25, 0.05, 0.2, 0.03, 0);
    b.add('stone', CONE8, 0, 0.99, 0.13, Math.PI / 2, 0, 0, 0.035, 0.08, 0.035, 0);
    b.add('stone', new THREE.ConeGeometry(0.15, 0.3, 10), 0, 1.16, -0.02, -0.25, 0, 0, 1, 1, 1, 1);
    b.add('stone', CYL6, 0.18, 0.75, 0.08, 0.15, 0, -0.1, 0.025, 0.85, 0.025, 0);
    b.add('stone', CYL6, 0.1, 0.78, 0.07, 0, 0, 0.9, 0.04, 0.2, 0.04, 0);
    b.add('stone', CYL6, -0.12, 0.82, 0.05, -0.3, 0, -2.2, 0.04, 0.24, 0.04, 0);
    b.add('crystal', ICO, 0.19, 1.2, 0.1, 0, 0, 0, 0.05, 0.07, 0.05, 0);
    return finish(b);
  },

  banco() {
    const b = new MeshBuilder();
    for (let i = 0; i < 3; i++) b.box('planks', 0.78, 0.035, 0.08, 0, 0.3, -0.1 + i * 0.09, 0, 0.6);
    for (let i = 0; i < 2; i++) b.box('planks', 0.78, 0.07, 0.03, 0, 0.45 + i * 0.12, -0.17, 0, 0.6, -0.12);
    for (const s of [-1, 1]) {
      b.box('metal', 0.04, 0.3, 0.04, s * 0.34, 0.15, 0.07);
      b.box('metal', 0.04, 0.58, 0.04, s * 0.34, 0.29, -0.15, 0, 1, -0.12);
      b.box('metal', 0.04, 0.03, 0.28, s * 0.34, 0.4, -0.02);
    }
    b.add('vcolor', ICO, 0.46, 0.12, 0.18, 0, 0, 0, 0.14, 0.12, 0.14, 0, 0x4f7a32);
    b.add('vcolor', ICO, 0.47, 0.2, 0.2, 0, 0, 0, 0.05, 0.05, 0.05, 0, 0xf0d040);
    return finish(b);
  },

  parterre(_l, rng) {
    const b = new MeshBuilder();
    b.box('stone', 0.86, 0.12, 0.86, 0, 0.06, 0, 0, 2);
    b.add('vcolor', BOX, 0, 0.13, 0, 0, 0, 0, 0.74, 0.04, 0.74, 0, 0x4a3424);
    const cols = [0xd8486a, 0xf0a030, 0xb070e0, 0xf4e8f0, 0xe85030, 0xf0d040, 0x6a8ae8];
    for (let i = 0; i < 20; i++) {
      const x = (rng.next() - 0.5) * 0.62, z = (rng.next() - 0.5) * 0.62, h = 0.1 + rng.next() * 0.16;
      b.add('vcolor', CYL6, x, 0.15 + h / 2, z, 0, 0, 0, 0.012, h, 0.012, 0, 0x3f6a2a);
      b.add('vcolor', ICO, x, 0.16 + h, z, 0, rng.next() * 6, 0, 0.05, 0.035, 0.05, 0, cols[i % cols.length]);
      if (i % 3 === 0) b.add('vcolor', ICO, x * 0.8, 0.19, z * 0.8, 0, 0, 0, 0.09, 0.06, 0.09, 0, 0x4f7a32);
    }
    return finish(b);
  },

  estandarte(_l, rng) {
    const b = new MeshBuilder();
    b.box('stone', 0.3, 0.12, 0.3, 0, 0.06, 0);
    b.add('timber', CYL6, 0, 1.0, 0, 0, 0, 0, 0.045, 1.9, 0.045);
    b.add('timber', CYL6, 0.29, 1.82, 0, 0, 0, Math.PI / 2, 0.025, 0.62, 0.025);
    b.add('gold', ICO, 0, 1.98, 0, 0, 0, 0, 0.06, 0.08, 0.06, 0);
    const cloth = (['clothRed', 'clothBlue', 'clothGreen', 'clothYellow'] as MatKey[])[rng.int(0, 3)];
    const r = finish(b);
    // Tela que ondea (se anima como «bobber»)
    const geo = new THREE.PlaneGeometry(0.56, 0.95, 6, 8);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setZ(i, Math.sin(p.getX(i) * 7 + y * 3) * 0.035);
      if (y < -0.4) p.setY(i, y - Math.abs(Math.sin(p.getX(i) * 11)) * 0.12 + 0.06);
    }
    geo.computeVertexNormals();
    const flag = new THREE.Mesh(geo, getMaterials()[cloth]);
    flag.position.set(0, 1.33, 0.02);
    flag.castShadow = true;
    const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), getMaterials().gold);
    emblem.position.set(0.28, 0.06, 0.045);
    flag.add(emblem);
    flag.userData.sway = true;
    // pivote en el mástil
    flag.geometry.translate(0.28, 0, 0);
    flag.position.x = 0;
    r.object.add(flag);
    r.spinners.push(flag);
    return r;
  },

  hoguera() {
    const b = new MeshBuilder();
    for (let i = 0; i < 9; i++) b.add('stone', DODECA, Math.cos(i * 0.7) * 0.32, 0.05, Math.sin(i * 0.7) * 0.32, i, i, 0, 0.1, 0.08, 0.1, 1);
    for (let i = 0; i < 5; i++) b.add('timber', CYL6, Math.cos(i * 1.26) * 0.08, 0.15, Math.sin(i * 1.26) * 0.08, 0.7 * Math.sin(i * 1.26), 0, -0.7 * Math.cos(i * 1.26), 0.035, 0.4, 0.035);
    b.add('forge', ICO, 0, 0.12, 0, 0, 0, 0, 0.13, 0.08, 0.13, 0);
    b.add('glow', CONE8, 0, 0.3, 0, 0, 0, 0, 0.14, 0.32, 0.14, 0);
    b.add('glow', CONE8, 0.06, 0.25, 0.04, 0.2, 0, 0.3, 0.07, 0.2, 0.07, 0);
    for (const s of [-1, 1]) b.add('timber', CYL6, s * 0.42, 0.12, 0.1, 0, 0.3 * s, Math.PI / 2, 0.06, 0.4, 0.06);
    return finish(b, { smoke: [new THREE.Vector3(0, 0.5, 0)], glows: [new THREE.Vector3(0, 0.35, 0)] });
  },

  arco(_l, rng) {
    const b = new MeshBuilder();
    for (const s of [-1, 1]) b.box('timber', 0.07, 1.1, 0.07, s * 0.36, 0.55, 0);
    b.add('timber', new THREE.TorusGeometry(0.36, 0.035, 6, 16, Math.PI), 0, 1.1, 0, 0, 0, 0, 1, 1, 1, 0);
    const cols = [0xd8486a, 0xf4e8f0, 0xf0a030, 0xb070e0];
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      let x: number, y: number;
      if (t < 0.3) { x = -0.36; y = 0.2 + (t / 0.3) * 0.9; } else if (t > 0.7) { x = 0.36; y = 0.2 + ((1 - t) / 0.3) * 0.9; } else { const a = Math.PI * (1 - (t - 0.3) / 0.4); x = Math.cos(a) * 0.36; y = 1.1 + Math.sin(a) * 0.36; }
      b.add('vcolor', ICO, x + (rng.next() - 0.5) * 0.05, y, (rng.next() - 0.5) * 0.08, 0, i, 0, 0.09, 0.08, 0.09, 0, 0x3f7a32);
      if (i % 2) b.add('vcolor', ICO, x + (rng.next() - 0.5) * 0.1, y + 0.03, 0.05, 0, 0, 0, 0.045, 0.045, 0.045, 0, cols[i % cols.length]);
    }
    return finish(b);
  },

  espantapajaros() {
    const b = new MeshBuilder();
    b.add('timber', CYL6, 0, 0.6, 0, 0, 0, 0, 0.035, 1.2, 0.035);
    b.add('timber', CYL6, 0, 0.88, 0, 0, 0, Math.PI / 2, 0.03, 0.8, 0.03);
    b.add('clothBlue', BOX, 0, 0.78, 0, 0, 0, 0, 0.34, 0.36, 0.16, 0.5);
    for (const s of [-1, 1]) b.add('clothBlue', BOX, s * 0.27, 0.88, 0, 0, 0, s * 0.1, 0.22, 0.1, 0.1, 0.5);
    for (const s of [-1, 1]) b.add('roofThatch', CONE8, s * 0.41, 0.86, 0, 0, 0, s * Math.PI / 2, 0.06, 0.12, 0.06, 0);
    b.add('roofThatch', CONE8, 0, 0.55, 0, Math.PI, 0, 0, 0.14, 0.12, 0.1, 0);
    b.add('vcolor', new THREE.SphereGeometry(0.5, 12, 10), 0, 1.1, 0, 0, 0, 0, 0.2, 0.2, 0.18, 0, 0xc8b08a);
    for (const s of [-1, 1]) b.add('vcolor', BOX, s * 0.05, 1.13, 0.09, 0, 0, s * 0.8, 0.04, 0.01, 0.01, 0, 0x2a2018);
    b.add('vcolor', BOX, 0, 1.06, 0.09, 0, 0, 0, 0.08, 0.008, 0.01, 0, 0x2a2018);
    b.add('roofThatch', new THREE.CylinderGeometry(0.22, 0.24, 0.03, 12), 0, 1.2, 0, 0.1, 0, 0, 1, 1, 1, 0);
    b.add('roofThatch', new THREE.ConeGeometry(0.11, 0.22, 10), 0, 1.31, 0, 0.1, 0, 0, 1, 1, 1, 0);
    return finish(b);
  },

  puente() {
    const b = new MeshBuilder();
    const n = 9;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) - 0.5;
      const y = 0.25 - t * t * 0.6;
      b.box('planks', 0.7, 0.05, 0.22, 0, y, t * 2.0, 0, 1, -t * 0.8, 0);
    }
    for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) {
      const t = i / 4 - 0.5;
      b.box('timber', 0.05, 0.6, 0.05, sx * 0.34, 0.2 - t * t * 0.6, t * 2.0);
    }
    return finish(b);
  },
};
