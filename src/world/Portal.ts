import * as THREE from 'three';
import { MeshBuilder, ICO, jitter } from '../util/geom';
import { getMaterials } from './materials';
import { getTextures } from './textures';
import { WALL_Z, ledgeFront } from './layout';
import { Rng } from '../util/random';

// ------------------------------------------------------------- forma del hueco
const HOLE_CY = 4.0;
const HOLE_RX = 10.6;
const HOLE_RY = 5.0;

function smoothNormals(pts: THREE.Vector2[]): THREE.Vector2[] {
  const n = pts.length;
  return pts.map((_, i) => {
    const a = pts[(i - 3 + n) % n], b = pts[(i + 3) % n];
    const t = b.clone().sub(a).normalize();
    return new THREE.Vector2(t.y, -t.x); // polígono antihorario: normal hacia fuera
  });
}

/** Borde del hueco (irregular, como pared rota) y borde exterior del yeso desprendido. */
function makeHole() {
  const rng = new Rng(2024);
  const N = 200;
  const inner: THREE.Vector2[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const e = 2 / 3.4; // superelipse: rectángulo de esquinas redondeadas
    let x = HOLE_RX * Math.sign(c) * Math.abs(c) ** e;
    let y = HOLE_RY * Math.sign(s) * Math.abs(s) ** e;
    const f = 1 + 0.035 * Math.sin(3 * a + 1) + 0.025 * Math.sin(7 * a + 2) + 0.012 * Math.sin(17 * a) + rng.range(-0.008, 0.008);
    x *= f;
    y *= f;
    inner.push(new THREE.Vector2(x, HOLE_CY + y));
  }
  const nrm = smoothNormals(inner);
  const outer = inner.map((p, i) => {
    const a = (i / N) * Math.PI * 2;
    const w = 0.3 + 0.45 * (0.5 + 0.5 * Math.sin(2 * a + 0.7)) + 0.7 * Math.max(0, Math.sin(5 * a + 2)) ** 2 + 0.06 * Math.sin(23 * a) + rng.range(0, 0.05);
    return p.clone().addScaledVector(nrm[i], w);
  });
  return { inner, outer };
}

const HOLE = makeHole();

function bounds(pts: THREE.Vector2[]) {
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const p of pts) {
    b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x);
    b.y0 = Math.min(b.y0, p.y); b.y1 = Math.max(b.y1, p.y);
  }
  return b;
}

/** Caja que encierra el hueco roto (en coordenadas de aldea, sobre el plano de la pared). */
export const OPENING = bounds(HOLE.outer);

/** Copia de los materiales que no depende de la noche del burgo (la pared es parte de tu habitación). */
function roomMaterial(set: { map: THREE.Texture; normalMap: THREE.Texture }, color: THREE.ColorRepresentation, repeat = 1, extra: THREE.MeshStandardMaterialParameters = {}) {
  const map = set.map.clone();
  map.repeat.setScalar(repeat);
  map.needsUpdate = true;
  const nmap = set.normalMap.clone();
  nmap.repeat.setScalar(repeat);
  nmap.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: nmap, color, roughness: 0.95, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3, ...extra });
  m.fog = false;
  return m;
}

function roomMaterials(): Record<string, THREE.Material> {
  const out: Record<string, THREE.Material> = {};
  for (const [k, m] of Object.entries(getMaterials())) {
    const c = m.clone() as THREE.MeshStandardMaterial;
    if (c.isMeshStandardMaterial) {
      c.emissive = new THREE.Color(0xffffff);
      c.emissiveMap = c.map;
      c.emissiveIntensity = c.map ? 0.3 : 0;
    }
    c.fog = false;
    out[k] = c;
  }
  return out;
}

function shapeFrom(pts: THREE.Vector2[]): THREE.Shape {
  return new THREE.Shape(pts.map((p) => p.clone()));
}

function pathFrom(pts: THREE.Vector2[]): THREE.Path {
  return new THREE.Path(pts.map((p) => p.clone()));
}

function worldUV(geo: THREE.BufferGeometry, scale: number, ox = 0, oy = 0) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - ox) / scale, (pos.getY(i) - oy) / scale);
  return geo;
}

/** Tira vertical a lo largo de un contorno (canto del yeso o túnel del hueco). */
function stripAlong(pts: THREE.Vector2[], z0: number, z1: number, uvScale: number, c0: THREE.Color, c1: THREE.Color): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [];
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = a.distanceTo(b);
    const u0 = acc / uvScale, u1 = (acc + len) / uvScale;
    const v0 = z0 / uvScale, v1 = z1 / uvScale;
    const quad: [THREE.Vector2, number, number, number, THREE.Color][] = [
      [a, z0, u0, v0, c0], [a, z1, u0, v1, c1], [b, z1, u1, v1, c1],
      [a, z0, u0, v0, c0], [b, z1, u1, v1, c1], [b, z0, u1, v0, c0],
    ];
    for (const [p, z, u, v, c] of quad) {
      pos.push(p.x, p.y, z);
      uv.push(u, v);
      col.push(c.r, c.g, c.b);
    }
    acc += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Manchas de humedad, musgo y grietas pintadas alrededor del hueco (encima de tu pared). */
const STAIN = { x0: -17, x1: 17, y0: -7, y1: 14 };
function stainTexture(): THREE.CanvasTexture {
  const W = 1024, H = Math.round((W * (STAIN.y1 - STAIN.y0)) / (STAIN.x1 - STAIN.x0));
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const toC = (x: number, y: number): [number, number] => [((x - STAIN.x0) / (STAIN.x1 - STAIN.x0)) * W, (1 - (y - STAIN.y0) / (STAIN.y1 - STAIN.y0)) * H];
  const rng = new Rng(77);
  const pxPerUnit = W / (STAIN.x1 - STAIN.x0);
  const blob = (x: number, y: number, r: number, color: string, alpha: number) => {
    const [cx, cy] = toC(x, y);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r * pxPerUnit);
    gr.addColorStop(0, color.replace('A', String(alpha)));
    gr.addColorStop(1, color.replace('A', '0'));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, r * pxPerUnit, 0, Math.PI * 2);
    g.fill();
  };
  const outer = HOLE.outer;
  // Humedad: manchas pardas suaves, más abajo (el agua escurre)
  for (let i = 0; i < 70; i++) {
    const p = outer[rng.int(0, outer.length - 1)];
    blob(p.x + rng.range(-1.5, 1.5), p.y - rng.range(0, 2.5), rng.range(0.8, 2.6), 'rgba(92,74,52,A)', rng.range(0.08, 0.2));
  }
  // Musgo: verde en manchas, sobre todo en la parte baja y los lados
  for (let i = 0; i < 120; i++) {
    const p = outer[rng.int(0, outer.length - 1)];
    if (p.y > HOLE_CY + 3 && rng.chance(0.7)) continue;
    const c = rng.pick(['rgba(74,98,44,A)', 'rgba(96,120,52,A)', 'rgba(58,80,38,A)']);
    blob(p.x + rng.range(-0.5, 0.5), p.y + rng.range(-0.8, 0.4), rng.range(0.2, 0.8), c, rng.range(0.3, 0.6));
  }
  // Grietas que salen del borde
  g.lineCap = 'round';
  const crack = (x: number, y: number, ang: number, len: number, width: number, depth: number) => {
    let [cx, cy] = toC(x, y);
    g.strokeStyle = `rgba(60,48,36,${0.22 + width * 0.08})`;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(cx, cy);
    const steps = Math.ceil(len / 0.12);
    for (let k = 0; k < steps; k++) {
      ang += rng.range(-0.6, 0.6);
      cx += Math.cos(ang) * 0.12 * pxPerUnit;
      cy -= Math.sin(ang) * 0.12 * pxPerUnit;
      g.lineTo(cx, cy);
      if (depth > 0 && rng.chance(0.12)) {
        g.stroke();
        const wx = STAIN.x0 + (cx / W) * (STAIN.x1 - STAIN.x0), wy = STAIN.y0 + (1 - cy / H) * (STAIN.y1 - STAIN.y0);
        crack(wx, wy, ang + rng.range(-1, 1), len * 0.4, width * 0.6, depth - 1);
        g.strokeStyle = `rgba(60,48,36,${0.22 + width * 0.08})`;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(cx, cy);
      }
    }
    g.stroke();
  };
  for (let i = 0; i < 16; i++) {
    const k = rng.int(0, outer.length - 1);
    const p = outer[k];
    const ang = Math.atan2(p.y - HOLE_CY, p.x * (HOLE_RY / HOLE_RX)) + rng.range(-0.4, 0.4);
    crack(p.x, p.y, ang, rng.range(0.6, 1.8), rng.range(0.8, 1.6), 1);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Dibuja un letrero de madera con el nombre del burgo. */
export function signTexture(name: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 256;
  const g = cv.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#7a5434');
  grd.addColorStop(0.5, '#8d6440');
  grd.addColorStop(1, '#5e3e24');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 256);
  // vetas
  g.globalAlpha = 0.18;
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = i % 2 ? '#3a2414' : '#a8805a';
    g.lineWidth = 1 + Math.random() * 2;
    g.beginPath();
    const y = Math.random() * 256;
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 6);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.strokeStyle = '#2e1c0e';
  g.lineWidth = 14;
  g.strokeRect(7, 7, 1010, 242);
  // clavos
  g.fillStyle = '#2a2a2e';
  for (const [x, y] of [[36, 36], [988, 36], [36, 220], [988, 220]]) { g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); }
  // texto tallado: sombra clara debajo + tinta oscura
  let size = 120;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  do { g.font = `${size}px "IM Fell English SC", Georgia, serif`; size -= 6; } while (g.measureText(name).width > 900 && size > 40);
  g.fillStyle = 'rgba(255,220,170,0.35)';
  g.fillText(name, 514, 134);
  g.fillStyle = '#24150a';
  g.fillText(name, 512, 130);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Hueco roto en la pared. El burgo sale de él sobre una repisa y se adentra en el muro.
 * En AR, una "máscara" invisible escribe profundidad alrededor del hueco: lo que está
 * detrás del plano de la pared sólo se ve a través del hueco; lo que sale (la repisa)
 * se dibuja delante y proyecta sombra sobre tu pared real.
 * En maqueta la máscara se pinta como una pared de yeso.
 */
export class WallPortal {
  readonly group = new THREE.Group();
  readonly occluder: THREE.Mesh;
  readonly sign: THREE.Mesh;
  private maskMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private wallMat: THREE.MeshStandardMaterial;
  private shadowCatcher: THREE.Mesh;

  constructor(name: string) {
    const t = getTextures();
    // Pared (o máscara) con el hueco del yeso desprendido
    const wall = new THREE.Shape([new THREE.Vector2(-120, -60), new THREE.Vector2(120, -60), new THREE.Vector2(120, 90), new THREE.Vector2(-120, 90)]);
    wall.holes.push(pathFrom(HOLE.outer));
    const wallGeo = worldUV(new THREE.ShapeGeometry(wall), 7);
    this.wallMat = roomMaterial(t.wall, 0xe6ddd0, 1, { side: THREE.DoubleSide, emissiveIntensity: 0.42, roughness: 1 });
    this.occluder = new THREE.Mesh(wallGeo, this.maskMat);
    this.occluder.renderOrder = -100;
    this.occluder.name = 'occluder';

    // Sombra de la repisa sobre tu pared real (sólo en AR)
    this.shadowCatcher = new THREE.Mesh(wallGeo, new THREE.ShadowMaterial({ opacity: 0.32 }));
    this.shadowCatcher.position.z = 0.012;
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.visible = false;

    // Manchas de humedad, musgo y grietas
    const stainShape = new THREE.Shape([new THREE.Vector2(STAIN.x0, STAIN.y0), new THREE.Vector2(STAIN.x1, STAIN.y0), new THREE.Vector2(STAIN.x1, STAIN.y1), new THREE.Vector2(STAIN.x0, STAIN.y1)]);
    stainShape.holes.push(pathFrom(HOLE.outer));
    const stainGeo = new THREE.ShapeGeometry(stainShape);
    const suv = stainGeo.attributes.uv as THREE.BufferAttribute;
    const sp = stainGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) suv.setXY(i, (sp.getX(i) - STAIN.x0) / (STAIN.x1 - STAIN.x0), (sp.getY(i) - STAIN.y0) / (STAIN.y1 - STAIN.y0));
    const stainTex = stainTexture();
    const stain = new THREE.Mesh(stainGeo, new THREE.MeshStandardMaterial({ map: stainTex, transparent: true, depthWrite: false, roughness: 1, emissive: 0xffffff, emissiveMap: stainTex, emissiveIntensity: 0.3, fog: false }));
    stain.position.z = 0.006;
    stain.renderOrder = 1;

    // Ladrillo viejo que asoma donde se cayó el yeso
    const ring = shapeFrom(HOLE.outer);
    ring.holes.push(pathFrom(HOLE.inner));
    const brickMat = roomMaterial(t.brick, 0xffffff, 1);
    const bricks = new THREE.Mesh(worldUV(new THREE.ShapeGeometry(ring), 2.2), brickMat);
    bricks.position.z = -0.08;
    bricks.receiveShadow = true;

    // Canto del yeso roto y túnel (grosor del muro)
    const lip = new THREE.Mesh(stripAlong(HOLE.outer, 0, -0.08, 2, new THREE.Color(0xf0e8dc), new THREE.Color(0xc8beb0)), roomMaterial(t.wall, 0xe6ddd0, 1, { vertexColors: true, side: THREE.DoubleSide }));
    const tunnel = new THREE.Mesh(
      stripAlong(HOLE.inner, -0.08, -0.95, 2.2, new THREE.Color(0xd8c8b8), new THREE.Color(0x3a2e26)),
      roomMaterial(t.brick, 0xffffff, 1, { vertexColors: true, side: THREE.DoubleSide, emissiveIntensity: 0.12 }),
    );
    tunnel.receiveShadow = true;

    // Enredaderas que cuelgan del borde superior
    const vines = this.vines();

    // Letrero colgado de una barra de hierro sobre el hueco
    // Letrero colgado con cadenas bajo el borde de la repisa, a la vista desde delante
    const signTex = signTexture(name);
    const sz = ledgeFront(0) - WALL_Z + 0.05;
    const sy = -1.55;
    this.sign = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.15, 0.08), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.9, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.3, fog: false }));
    this.sign.position.set(0, sy, sz);
    const iron = new MeshBuilder();
    for (const s of [-1, 1]) iron.box('metal', 0.035, 0.75, 0.035, s * 1.9, sy + 0.92, sz);
    const ironMesh = iron.build(roomMaterials());
    ironMesh.castShadow = true;

    this.group.position.z = WALL_Z;
    this.group.add(this.occluder, this.shadowCatcher, stain, bricks, lip, tunnel, vines, this.sign, ironMesh);
  }

  private vines(): THREE.Mesh {
    const b = new MeshBuilder();
    const rng = new Rng(808);
    const greens = [0x3f6a2a, 0x4f7a32, 0x5f8a3a, 0x355a26, 0x6a9a44];
    const leaf = jitter(ICO.clone(), 0.08, 5);
    const pts = HOLE.outer;
    for (let v = 0; v < 30; v++) {
      const p = pts[rng.int(0, pts.length - 1)];
      if (p.y < HOLE_CY + 1 && rng.chance(0.8)) continue; // sobre todo arriba
      const len = rng.range(0.6, p.y > HOLE_CY + 3 ? 3.4 : 1.6);
      const steps = Math.round(len / 0.11);
      const sway = rng.range(-0.3, 0.3);
      for (let k = 0; k < steps; k++) {
        const tt = k / steps;
        const s = 0.17 * (1 - tt * 0.5) * rng.range(0.8, 1.2);
        b.add('v', leaf, p.x + sway * tt * tt + rng.range(-0.06, 0.06), p.y + 0.1 - tt * len, 0.07 + rng.range(0, 0.06) + tt * 0.08, rng.next() * 3, rng.next() * 3, 0, s, s * 0.45, s, 0, new THREE.Color(rng.pick(greens)));
      }
      // mata de hojas en el arranque
      for (let k = 0; k < 6; k++) b.add('v', leaf, p.x + rng.range(-0.35, 0.35), p.y + rng.range(-0.1, 0.25), 0.06, rng.next() * 3, rng.next() * 3, 0, 0.2, 0.09, 0.2, 0, new THREE.Color(rng.pick(greens)));
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x1a2a10, emissiveIntensity: 0.6 });
    mat.fog = false;
    const m = new THREE.Mesh(b.buildGeometry(), mat);
    m.castShadow = true;
    return m;
  }

  setName(name: string) {
    const m = this.sign.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.map = m.emissiveMap = signTexture(name);
    m.needsUpdate = true;
  }

  /** visibleWall = maqueta (pared pintada); false = AR (máscara invisible + sombras sobre tu pared). */
  setWallVisible(visible: boolean) {
    this.occluder.material = visible ? this.wallMat : this.maskMat;
    this.occluder.receiveShadow = visible;
    this.shadowCatcher.visible = !visible;
  }
}

/** Letrero en poste para el modo piso. */
export function signPost(name: string): { group: THREE.Group; setName: (n: string) => void } {
  const group = new THREE.Group();
  const b = new MeshBuilder();
  for (const s of [-1, 1]) b.box('timber', 0.12, 1.6, 0.12, s * 1.1, 0.8, 0);
  const posts = b.build(getMaterials());
  posts.castShadow = true;
  const mat = new THREE.MeshStandardMaterial({ map: signTexture(name), roughness: 0.9 });
  const plank = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 0.08), [
    getMaterials().timber, getMaterials().timber, getMaterials().timber, getMaterials().timber, mat, mat,
  ]);
  plank.position.y = 1.35;
  plank.castShadow = true;
  group.add(posts, plank);
  return {
    group,
    setName: (n) => {
      mat.map?.dispose();
      mat.map = signTexture(n);
      mat.needsUpdate = true;
    },
  };
}
