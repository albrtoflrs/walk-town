import * as THREE from 'three';
import { MeshBuilder, BOX, DODECA, jitter } from '../util/geom';
import { getMaterials } from './materials';
import { getTextures } from './textures';
import { FRONT_Z, TERRAIN_W } from './layout';
import { Rng } from '../util/random';

export const OPENING = { x0: -TERRAIN_W / 2 - 0.05, x1: TERRAIN_W / 2 + 0.05, y0: -1.0, y1: 9.5 };

/** Copia de los materiales que no depende de la noche del burgo (el marco es parte de tu habitación). */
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
 * Hueco en la pared. En AR, una "máscara" invisible escribe profundidad alrededor del
 * hueco: así la aldea sólo se ve a través de él y parece estar DENTRO de la pared.
 * En maqueta se pinta como una pared de yeso real.
 */
export class WallPortal {
  readonly group = new THREE.Group();
  readonly occluder: THREE.Mesh;
  readonly frame: THREE.Mesh;
  readonly sign: THREE.Mesh;
  private maskMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private wallMat: THREE.MeshStandardMaterial;

  constructor(name: string) {
    const outer = new THREE.Shape();
    outer.moveTo(-120, -60);
    outer.lineTo(120, -60);
    outer.lineTo(120, 90);
    outer.lineTo(-120, 90);
    outer.closePath();
    const hole = new THREE.Path();
    hole.moveTo(OPENING.x0, OPENING.y0);
    hole.lineTo(OPENING.x0, OPENING.y1);
    hole.lineTo(OPENING.x1, OPENING.y1);
    hole.lineTo(OPENING.x1, OPENING.y0);
    hole.closePath();
    outer.holes.push(hole);
    const geo = new THREE.ShapeGeometry(outer);
    // UV en unidades de mundo para la textura de yeso
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getY(i) / 6);
    const t = getTextures();
    const wmap = t.plaster.map.clone();
    wmap.needsUpdate = true;
    // La pared es de tu habitación: no le afectan la niebla ni la noche del burgo
    this.wallMat = new THREE.MeshStandardMaterial({ map: wmap, normalMap: t.plaster.normalMap, color: 0xd8ccb8, roughness: 1, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: wmap, emissiveIntensity: 0.45 });
    this.wallMat.fog = false;
    this.occluder = new THREE.Mesh(geo, this.maskMat);
    this.occluder.position.z = FRONT_Z + 0.03; // un poco delante del corte de tierra para evitar parpadeos
    this.occluder.renderOrder = -100;
    this.occluder.name = 'occluder';

    // Marco: vigas de madera, alféizar de piedra y piedras sueltas alrededor
    const b = new MeshBuilder();
    const { x0, x1, y0, y1 } = OPENING;
    const z = FRONT_Z;
    const bw = 0.55;
    b.box('timber', bw, y1 - y0 + bw * 2, 0.7, x0 - bw / 2, (y0 + y1) / 2, z, 0, 0.8);
    b.box('timber', bw, y1 - y0 + bw * 2, 0.7, x1 + bw / 2, (y0 + y1) / 2, z, 0, 0.8);
    b.box('timber', x1 - x0 + bw * 2.6, bw * 1.1, 0.8, 0, y1 + bw * 0.55, z, 0, 0.8);
    b.box('stone', x1 - x0 + bw * 2.2, bw, 0.9, 0, y0 - bw / 2, z + 0.05, 0, 0.8);
    // Ménsulas
    for (const s of [-1, 1]) b.box('timber', 0.4, 0.9, 0.5, s * (x1 + 0.2), y1 - 0.3, z + 0.3, 0, 1, 0, s * 0.6);
    const rng = new Rng(9);
    for (let i = 0; i < 18; i++) {
      const side = rng.int(0, 3);
      let x = 0, y = 0;
      if (side === 0) { x = rng.range(x0 - 1.8, x0 - 0.7); y = rng.range(y0 - 1, y1 + 1); }
      else if (side === 1) { x = rng.range(x1 + 0.7, x1 + 1.8); y = rng.range(y0 - 1, y1 + 1); }
      else if (side === 2) { x = rng.range(x0 - 1, x1 + 1); y = rng.range(y1 + 0.7, y1 + 1.6); }
      else { x = rng.range(x0 - 1, x1 + 1); y = rng.range(y0 - 1.4, y0 - 0.8); }
      b.add('stone', jitter(DODECA.clone(), 0.06, i), x, y, z + 0.02, 0, 0, rng.next(), rng.range(0.7, 1.3), rng.range(0.45, 0.8), 0.14, 1.2);
    }
    const room = roomMaterials();
    this.frame = b.build(room);
    this.frame.castShadow = true;
    this.frame.receiveShadow = true;

    // Letrero
    const signTex = signTexture(name);
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.9, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.3, fog: false }));
    this.sign.position.set(0, y1 + 1.55, z + 0.46);
    const chains = new MeshBuilder();
    for (const s of [-1, 1]) chains.box('metal', 0.05, 0.7, 0.05, s * 3.0, y1 + 2.65, z + 0.46);
    const chainMesh = chains.build(room);

    this.group.add(this.occluder, this.frame, this.sign, chainMesh);
  }

  setName(name: string) {
    const m = this.sign.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.map = m.emissiveMap = signTexture(name);
    m.needsUpdate = true;
  }

  /** visibleWall = maqueta (pared pintada); false = AR (máscara invisible). */
  setWallVisible(visible: boolean) {
    this.occluder.material = visible ? this.wallMat : this.maskMat;
    this.occluder.receiveShadow = visible;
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
