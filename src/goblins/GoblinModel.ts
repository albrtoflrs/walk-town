import * as THREE from 'three';
import { MeshBuilder, BOX, CYL, CYL6, CONE, CONE8, SPHERE, ICO } from '../util/geom';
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

let sharedMat: THREE.MeshStandardMaterial | null = null;
export const goblinMaterial = () => (sharedMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }));

const WHITE = 0xf4f0e8, DARK = 0x1e1a18, GOLD = 0xd9a63e, METAL = 0x8a8a92, LINEN = 0xe2d6bc;
const OCTA = new THREE.OctahedronGeometry(0.5, 0);
const HALF_SPHERE = new THREE.SphereGeometry(0.5, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);

function darker(c: number, k = 0.7) {
  return new THREE.Color(c).multiplyScalar(k);
}

type Add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation) => void;
const adder = (b: MeshBuilder): Add => (geo, x, y, z, rx, ry, rz, sx, sy, sz, color) => b.add('v', geo, x, y, z, rx, ry, rz, sx, sy, sz, 0, color);

/** Personaje construido por piezas: cabeza, torso, 2 brazos, 2 piernas (6 llamadas de dibujo). */
export class GoblinModel {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  head!: THREE.Group;
  torso!: THREE.Mesh;
  armL!: THREE.Group;
  armR!: THREE.Group;
  legL!: THREE.Group;
  legR!: THREE.Group;
  private dims = { L: 0.2, T: 0.24, W: 0.22, R: 0.16 };
  height = 0.8;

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

  private mesh(geo: THREE.BufferGeometry, shadow = false) {
    const m = new THREE.Mesh(geo, goblinMaterial());
    m.castShadow = shadow;
    return m;
  }

  private build() {
    const sp = speciesById(this.app.species);
    const { headR: R, torsoH: T, torsoW: W, legLen: L } = sp;
    this.dims = { L, T, W, R };
    const skin = this.app.skin;
    const o = this.app.outfit, c = this.app.colors;

    // ---- Torso (incluye faldones, capa, delantal) ----
    const tb = new MeshBuilder();
    const ta = adder(tb);
    this.buildShirtTorso(ta, o.shirt, c.shirt, W, T, L);
    this.buildPantsHip(ta, o.pants, c.pants, W, L, skin);
    this.torso = this.mesh(tb.buildGeometry(), true);
    this.torso.position.y = L;

    // ---- Cabeza ----
    const hb = new MeshBuilder();
    const topY = this.buildHead(adder(hb), sp, skin);
    this.buildHat(adder(hb), o.hat, c.hat, R, topY, sp);
    this.head = new THREE.Group();
    this.head.add(this.mesh(hb.buildGeometry(), true));
    this.head.position.y = L + T;

    // ---- Brazos ----
    const arm = (side: number) => {
      const ab = new MeshBuilder();
      this.buildSleeve(adder(ab), o.shirt, c.shirt, T, skin, side);
      const g = new THREE.Group();
      g.add(this.mesh(ab.buildGeometry()));
      g.position.set(side * (W * 0.5 + 0.03), L + T * 0.88, 0);
      return g;
    };
    this.armL = arm(1);
    this.armR = arm(-1);

    // ---- Piernas ----
    const leg = (side: number) => {
      const lb = new MeshBuilder();
      const la = adder(lb);
      this.buildLeg(la, o.pants, c.pants, L, skin, side);
      this.buildShoe(la, o.shoes, c.shoes, L, skin);
      const g = new THREE.Group();
      g.add(this.mesh(lb.buildGeometry()));
      g.position.set(side * W * 0.24, L, 0);
      return g;
    };
    this.legL = leg(1);
    this.legR = leg(-1);

    this.body.add(this.torso, this.head, this.armL, this.armR, this.legL, this.legR);
    this.root.scale.setScalar(this.app.scale);
    this.height = (L + T + topY + 0.1) * this.app.scale;
  }

  private buildHead(a: Add, sp: Species, skin: number): number {
    const R = sp.headR;
    const cy = R * 0.95;
    let top = cy + R;
    switch (sp.head) {
      case 'round': a(SPHERE, 0, cy, 0, 0, 0, 0, R * 2, R * 1.95, R * 2, skin); break;
      case 'big': a(SPHERE, 0, cy, 0, 0, 0, 0, R * 2.1, R * 2, R * 2, skin); break;
      case 'tall': a(SPHERE, 0, cy * 1.1, 0, 0, 0, 0, R * 1.75, R * 2.5, R * 1.85, skin); top = cy * 1.1 + R * 1.25; break;
      case 'block': a(BOX, 0, cy, 0, 0.0, 0, 0, R * 1.9, R * 1.8, R * 1.8, skin); a(SPHERE, 0, cy, 0, 0, 0, 0, R * 2.05, R * 1.7, R * 1.95, skin); top = cy + R * 0.9; break;
      case 'pear':
        a(SPHERE, 0, cy * 0.85, 0, 0, 0, 0, R * 2.2, R * 1.7, R * 2.0, skin);
        a(SPHERE, 0, cy * 1.2, 0, 0, 0, 0, R * 1.7, R * 1.7, R * 1.7, skin);
        top = cy * 1.2 + R * 0.85; break;
    }
    // Cuello
    a(CYL, 0, 0.0, 0, 0, 0, 0, R * 0.7, R * 0.5, R * 0.7, skin);
    // Ojos (blancos grandes, pupila oscura con brillo)
    const ez = R * 0.86, ey = cy + R * 0.12;
    for (const s of [-1, 1]) {
      a(SPHERE, s * R * 0.38, ey, ez - 0.01, 0, 0, 0, R * 0.46, R * 0.52, R * 0.3, WHITE);
      a(SPHERE, s * R * 0.36, ey - R * 0.02, ez + R * 0.08, 0, 0, 0, R * 0.26, R * 0.3, R * 0.14, DARK);
      a(SPHERE, s * R * 0.32, ey + R * 0.06, ez + R * 0.14, 0, 0, 0, R * 0.08, R * 0.08, R * 0.04, 0xffffff);
      // Cejas: la personalidad se ve en la cara
      const p = this.app.personality;
      const tilt = p === 'grunon' ? 0.45 : p === 'timido' || p === 'sonador' ? -0.35 : p === 'travieso' ? (s > 0 ? 0.3 : -0.1) : 0.05;
      a(BOX, s * R * 0.4, ey + R * 0.36, ez, 0, 0, s * tilt, R * 0.42, R * 0.09, R * 0.1, darker(skin, 0.45));
    }
    // Boca
    const p = this.app.personality;
    if (p === 'alegre' || p === 'travieso' || p === 'gloton') a(new THREE.TorusGeometry(0.5, 0.12, 4, 10, Math.PI), 0, cy - R * 0.4, ez - R * 0.06, Math.PI, 0, 0, R * 0.42, R * 0.3, R * 0.3, darker(skin, 0.35));
    else a(BOX, 0, cy - R * 0.42, ez - R * 0.02, 0, 0, p === 'grunon' ? 0.15 : 0, R * 0.4, R * 0.07, R * 0.08, darker(skin, 0.35));
    // Nariz
    const nz = R * 0.95;
    switch (sp.nose) {
      case 'long': a(CONE8, 0, cy - R * 0.05, nz + R * 0.3, Math.PI / 2 + 0.25, 0, 0, R * 0.32, R * 0.8, R * 0.32, darker(skin, 0.92)); break;
      case 'hook': a(CONE8, 0, cy - R * 0.12, nz + R * 0.25, Math.PI / 2 + 0.7, 0, 0, R * 0.38, R * 0.7, R * 0.38, darker(skin, 0.92)); break;
      case 'bulb': a(SPHERE, 0, cy - R * 0.1, nz + R * 0.05, 0, 0, 0, R * 0.55, R * 0.5, R * 0.5, new THREE.Color(skin).lerp(new THREE.Color(0xd06060), 0.35)); break;
      case 'button': a(SPHERE, 0, cy - R * 0.08, nz, 0, 0, 0, R * 0.25, R * 0.22, R * 0.22, darker(skin, 0.9)); break;
      case 'none': break;
    }
    // Orejas
    for (const s of [-1, 1]) {
      const ex = s * R * 0.95;
      switch (sp.ears) {
        case 'pointy': a(CONE8, ex + s * R * 0.25, cy + R * 0.25, -R * 0.05, 0, 0, -s * 1.15, R * 0.42, R * 1.05, R * 0.18, skin); break;
        case 'long': a(CONE8, ex + s * R * 0.55, cy + R * 0.1, -R * 0.1, 0, 0, -s * 1.4, R * 0.55, R * 1.9, R * 0.16, skin); break;
        case 'droopy': a(CONE8, ex + s * R * 0.3, cy - R * 0.05, 0, 0, 0, -s * 2.2, R * 0.45, R * 0.95, R * 0.16, skin); break;
        case 'round': a(SPHERE, ex, cy + R * 0.15, 0, 0, 0, 0, R * 0.2, R * 0.6, R * 0.55, darker(skin, 0.92)); break;
        case 'leaf': a(SPHERE, ex + s * R * 0.3, cy + R * 0.2, 0, 0, 0, -s * 0.9, R * 0.35, R * 0.95, R * 0.12, 0x6a9a3a); break;
        case 'none': break;
      }
    }
    // Rasgos de especie
    switch (sp.extra) {
      case 'beard':
        a(CONE, 0, cy - R * 1.0, R * 0.55, Math.PI + 0.25, 0, 0, R * 1.5, R * 1.7, R * 0.9, 0xe8e2d8);
        a(SPHERE, 0, cy - R * 0.35, R * 0.7, 0, 0, 0, R * 1.3, R * 0.6, R * 0.6, 0xe8e2d8);
        break;
      case 'moss':
        for (let i = 0; i < 6; i++) a(ICO, Math.cos(i * 1.3) * R * 0.7, cy + R * 0.75, Math.sin(i * 1.3) * R * 0.6, 0, 0, 0, R * 0.45, R * 0.3, R * 0.45, 0x4a7a2a);
        break;
      case 'bark':
        a(CYL6, R * 0.2, top + R * 0.25, 0, 0, 0, -0.3, R * 0.12, R * 0.6, R * 0.12, 0x5a4030);
        a(SPHERE, R * 0.38, top + R * 0.5, 0, 0, 0, 0.6, R * 0.35, R * 0.15, R * 0.22, 0x6a9a3a);
        break;
      case 'petals':
        for (let i = 0; i < 7; i++) {
          const ang = (i / 7) * Math.PI * 2;
          a(SPHERE, Math.cos(ang) * R * 1.05, cy + Math.sin(ang) * R * 1.05, -R * 0.35, 0, 0, ang + Math.PI / 2, R * 0.5, R * 0.9, R * 0.15, i % 2 ? 0xf2a8c0 : 0xf8d870);
        }
        break;
      case 'cap':
        a(HALF_SPHERE, 0, top - R * 0.45, 0, 0, 0, 0, R * 3.0, R * 1.9, R * 3.0, 0xc03a2a);
        for (let i = 0; i < 6; i++) a(SPHERE, Math.cos(i * 1.05) * R * 1.0, top - R * 0.45 + R * 0.65, Math.sin(i * 1.05) * R * 1.0, 0, 0, 0, R * 0.3, R * 0.18, R * 0.3, 0xffffff);
        top += R * 0.5;
        break;
      case 'horns':
        for (const s of [-1, 1]) a(CONE8, s * R * 0.5, top - R * 0.1, R * 0.1, -0.3, 0, -s * 0.5, R * 0.3, R * 0.8, R * 0.3, 0xe8dcc0);
        break;
      case 'whiskers':
        for (const s of [-1, 1]) for (let k = -1; k <= 1; k++) a(BOX, s * R * 0.6, cy - R * 0.15 + k * R * 0.08, nz - R * 0.1, 0, 0, s * k * 0.15, R * 0.8, R * 0.025, R * 0.025, DARK);
        break;
      case 'crystals':
        a(OCTA, R * 0.5, top - R * 0.05, 0, 0.3, 0, -0.4, R * 0.4, R * 0.9, R * 0.4, 0x7ad8ff);
        a(OCTA, -R * 0.3, top, -R * 0.2, -0.2, 0, 0.3, R * 0.3, R * 0.65, R * 0.3, 0x9a7aff);
        break;
      case 'antlers':
        for (const s of [-1, 1]) {
          a(CYL6, s * R * 0.5, top + R * 0.3, 0, 0, 0, -s * 0.4, R * 0.12, R * 1.0, R * 0.12, 0xd8c8a8);
          a(CYL6, s * R * 0.85, top + R * 0.65, 0, 0, 0, -s * 1.1, R * 0.1, R * 0.55, R * 0.1, 0xd8c8a8);
          a(CYL6, s * R * 0.55, top + R * 0.85, R * 0.1, 0, 0, s * 0.3, R * 0.1, R * 0.5, R * 0.1, 0xd8c8a8);
        }
        break;
    }
    return top;
  }

  private buildHat(a: Add, id: string, col: number, R: number, top: number, sp: Species) {
    const y = top - R * 0.3;
    const dk = darker(col, 0.7);
    switch (id) {
      case 'puntiagudo':
        a(CYL, 0, y, 0, 0, 0, 0, R * 2.1, R * 0.3, R * 2.1, dk);
        a(CONE, 0, y + R * 1.2, 0, -0.15, 0, 0, R * 2.0, R * 2.3, R * 2.0, col);
        a(CONE8, 0, y + R * 2.45, -R * 0.55, -1.2, 0, 0, R * 0.65, R * 1.0, R * 0.65, col);
        break;
      case 'mago':
        a(CYL, 0, y, 0, 0, 0, 0, R * 3.8, R * 0.12, R * 3.8, col);
        a(CYL, 0, y + R * 0.25, 0, 0, 0, 0, R * 1.95, R * 0.35, R * 1.95, GOLD);
        a(CONE, 0, y + R * 1.75, 0, -0.12, 0, 0.08, R * 1.9, R * 3.1, R * 1.9, col);
        a(OCTA, R * 0.55, y + R * 1.2, R * 0.75, 0, 0.4, 0, R * 0.35, R * 0.35, R * 0.1, GOLD);
        a(OCTA, -R * 0.4, y + R * 2.0, R * 0.5, 0, -0.4, 0, R * 0.25, R * 0.25, R * 0.08, GOLD);
        break;
      case 'capucha':
        a(SPHERE, 0, top - R * 0.95, -R * 0.15, 0, 0, 0, R * 2.3, R * 2.25, R * 2.25, col);
        a(CONE8, 0, top - R * 0.6, -R * 1.25, -1.0, 0, 0, R * 0.9, R * 1.4, R * 0.9, col);
        a(new THREE.TorusGeometry(0.5, 0.1, 6, 16), 0, top - R * 1.0, R * 0.75, 0.25, 0, 0, R * 2.05, R * 2.05, R * 1.5, dk);
        break;
      case 'hojas':
        for (let i = 0; i < 9; i++) {
          const ang = (i / 9) * Math.PI * 2;
          a(SPHERE, Math.cos(ang) * R * 0.95, y + R * 0.15, Math.sin(ang) * R * 0.95, 0.5, -ang, 0.9, R * 0.3, R * 0.75, R * 0.12, i % 3 === 0 ? 0xd8842a : col);
        }
        break;
      case 'casco':
        a(CYL, 0, y - R * 0.05, 0, 0, 0, 0, R * 2.2, R * 1.0, R * 2.2, METAL);
        a(HALF_SPHERE, 0, y + R * 0.45, 0, 0, 0, 0, R * 2.2, R * 1.6, R * 2.2, METAL);
        a(BOX, 0, y - R * 0.05, R * 1.08, 0, 0, 0, R * 1.3, R * 0.12, R * 0.05, DARK);
        a(SPHERE, 0, y + R * 1.55, -R * 0.2, 0.4, 0, 0, R * 0.55, R * 1.4, R * 1.3, col);
        break;
      case 'boina':
        a(CYL, R * 0.15, y + R * 0.2, 0, 0, 0, -0.2, R * 2.5, R * 0.5, R * 2.4, col);
        a(SPHERE, R * 0.15, y + R * 0.5, 0, 0, 0, -0.2, R * 0.3, R * 0.3, R * 0.3, dk);
        a(CONE8, -R * 0.9, y + R * 1.0, -R * 0.3, 0.2, 0, 0.6, R * 0.25, R * 2.0, R * 0.08, 0xd8c8a0);
        break;
      case 'setero':
        a(HALF_SPHERE, 0, y + R * 0.05, 0, 0, 0, 0, R * 2.9, R * 1.8, R * 2.9, col);
        for (let i = 0; i < 7; i++) a(SPHERE, Math.cos(i * 0.9) * R * 0.85, y + R * 0.75, Math.sin(i * 0.9) * R * 0.85, 0, 0, 0, R * 0.3, R * 0.2, R * 0.3, 0xffffff);
        break;
      case 'corona':
        a(new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true), 0, y + R * 0.25, 0, 0, 0, 0, R * 1.8, R * 0.5, R * 1.8, GOLD);
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          a(CONE8, Math.cos(ang) * R * 0.88, y + R * 0.7, Math.sin(ang) * R * 0.88, 0, 0, 0, R * 0.3, R * 0.5, R * 0.3, GOLD);
          a(SPHERE, Math.cos(ang) * R * 0.92, y + R * 0.25, Math.sin(ang) * R * 0.92, 0, 0, 0, R * 0.18, R * 0.18, R * 0.18, i % 2 ? 0xc0392b : 0x2f6bd0);
        }
        break;
      case 'dormir': {
        a(CYL, 0, y, 0, 0, 0, 0, R * 2.05, R * 0.35, R * 2.05, 0xf4f0e8);
        let px = 0, py = y + R * 0.6, s = 1.9;
        for (let i = 0; i < 4; i++) {
          a(CONE8, px, py, -i * R * 0.25, -0.3 - i * 0.35, 0, 0, R * s, R * 1.2, R * s, i % 2 ? dk : col);
          py += R * 0.75 - i * R * 0.15; s *= 0.7;
        }
        a(SPHERE, 0, py - R * 0.2, -R * 1.1, 0, 0, 0, R * 0.45, R * 0.45, R * 0.45, 0xffffff);
        break;
      }
      case 'none':
      default:
        // Un poco de pelo para los que no llevan sombrero (salvo especies con rasgo en la cabeza)
        if (sp.extra === 'none' || sp.extra === 'horns' || sp.extra === 'whiskers')
          for (let i = 0; i < 5; i++) a(CONE8, (i - 2) * R * 0.25, top - R * 0.05, -R * 0.2 + Math.abs(i - 2) * 0.01, -0.4, 0, (i - 2) * 0.3, R * 0.3, R * 0.55, R * 0.3, darker(this.app.skin, 0.55));
    }
  }

  private buildShirtTorso(a: Add, id: string, col: number, W: number, T: number, L: number) {
    const body = (color: THREE.ColorRepresentation, flare = 1) => {
      a(new THREE.CylinderGeometry(0.45, 0.5 * flare, 1, 12), 0, T / 2, 0, 0, 0, 0, W, T, W * 0.85, color);
      a(SPHERE, 0, T * 0.92, 0, 0, 0, 0, W * 0.95, T * 0.35, W * 0.8, color);
    };
    const belt = (color: THREE.ColorRepresentation = 0x3a2618) => {
      a(CYL, 0, T * 0.12, 0, 0, 0, 0, W * 1.04, T * 0.12, W * 0.9, color);
      a(BOX, 0, T * 0.12, W * 0.44, 0, 0, 0, W * 0.2, T * 0.14, 0.02, GOLD);
    };
    switch (id) {
      case 'tunica':
        body(col);
        a(new THREE.CylinderGeometry(0.5, 0.62, 1, 12, 1, true), 0, -L * 0.2, 0, 0, 0, 0, W * 1.02, L * 0.45, W * 0.9, col);
        belt();
        break;
      case 'chaleco':
        body(LINEN);
        for (const s of [-1, 1]) a(BOX, s * W * 0.25, T * 0.5, W * 0.33, 0, 0, 0, W * 0.38, T * 0.95, 0.05, col);
        a(BOX, 0, T * 0.5, -W * 0.36, 0, 0, 0, W * 0.9, T * 0.95, 0.05, col);
        for (let k = 0; k < 3; k++) a(SPHERE, W * 0.08, T * (0.3 + k * 0.22), W * 0.37, 0, 0, 0, 0.025, 0.025, 0.025, 0x2a2018);
        break;
      case 'malla':
        body(METAL);
        a(BOX, 0, T * 0.35, W * 0.4, 0, 0, 0, W * 0.6, T * 1.1, 0.03, col);
        a(BOX, 0, T * 0.35, -W * 0.4, 0, 0, 0, W * 0.6, T * 1.1, 0.03, col);
        a(OCTA, 0, T * 0.6, W * 0.43, 0, 0, 0, W * 0.2, W * 0.25, 0.02, GOLD);
        belt();
        break;
      case 'delantal':
        body(LINEN);
        a(BOX, 0, T * 0.2, W * 0.43, 0.05, 0, 0, W * 0.75, T * 1.1 + L * 0.5, 0.03, col);
        a(BOX, 0, T * 0.85, W * 0.42, 0, 0, 0, W * 0.5, 0.02, 0.03, darker(col, 0.6));
        break;
      case 'toga':
        body(col);
        a(new THREE.CylinderGeometry(0.5, 0.75, 1, 14, 1, true), 0, -L * 0.35, 0, 0, 0, 0, W * 1.05, L * 0.75, W * 0.95, col);
        a(BOX, 0, T * 0.4, W * 0.42, 0, 0, 0, W * 0.16, T * 1.0 + L * 0.6, 0.02, GOLD);
        belt(darker(col, 0.5));
        break;
      case 'capa':
        body(0xb09070);
        belt();
        a(BOX, 0, T * 0.35, -W * 0.5, -0.15, 0, 0, W * 1.25, T * 1.3 + L * 0.8, 0.025, col);
        a(CYL, 0, T * 0.98, -W * 0.1, 0, 0, 0, W * 1.1, T * 0.12, W * 1.0, col);
        a(SPHERE, 0, T * 0.95, W * 0.42, 0, 0, 0, 0.04, 0.04, 0.03, GOLD);
        break;
      case 'jubon':
        body(col);
        for (const s of [-1, 1]) a(SPHERE, s * W * 0.52, T * 0.88, 0, 0, 0, 0, W * 0.5, W * 0.42, W * 0.5, darker(col, 0.8));
        for (let k = 0; k < 4; k++) a(SPHERE, 0, T * (0.2 + k * 0.2), W * 0.43, 0, 0, 0, 0.028, 0.028, 0.02, GOLD);
        belt();
        break;
      case 'camisa':
      default:
        body(col);
        for (let k = 0; k < 3; k++) {
          a(BOX, 0, T * (0.55 + k * 0.12), W * 0.43, 0, 0, 0.6, W * 0.25, 0.012, 0.01, 0x3a2618);
          a(BOX, 0, T * (0.55 + k * 0.12), W * 0.43, 0, 0, -0.6, W * 0.25, 0.012, 0.01, 0x3a2618);
        }
        belt(0x5a3a28);
        break;
    }
  }

  private buildPantsHip(a: Add, id: string, col: number, W: number, L: number, skin: number) {
    if (id === 'kilt') {
      a(new THREE.CylinderGeometry(0.5, 0.62, 1, 12, 1, true), 0, -L * 0.25, 0, 0, 0, 0, W * 1.02, L * 0.5, W * 0.92, col);
      for (let k = 0; k < 4; k++) a(BOX, 0, -L * (0.05 + k * 0.12), W * 0.47 + k * 0.006, 0, 0, 0, W * 0.95 + k * 0.02, 0.012, 0.01, darker(col, 0.55));
      return;
    }
    a(new THREE.CylinderGeometry(0.5, 0.52, 1, 10), 0, -0.02, 0, 0, 0, 0, W * 0.98, 0.08, W * 0.85, col);
  }

  private buildSleeve(a: Add, shirt: string, col: number, T: number, skin: number, side: number) {
    const len = T * 0.72;
    let c: THREE.ColorRepresentation = col;
    if (shirt === 'chaleco' || shirt === 'delantal') c = LINEN;
    if (shirt === 'malla') c = METAL;
    if (shirt === 'capa') c = 0xb09070;
    const short = shirt === 'delantal';
    const wide = shirt === 'toga' || shirt === 'camisa';
    if (wide) a(new THREE.CylinderGeometry(0.5, 0.9, 1, 10, 1, true), 0, -len * 0.5, 0, 0, 0, 0, 0.07, len, 0.07, c);
    else a(CYL, 0, -len * (short ? 0.25 : 0.5), 0, 0, 0, 0, 0.07, len * (short ? 0.5 : 1), 0.07, c);
    if (short) a(CYL, 0, -len * 0.72, 0, 0, 0, 0, 0.055, len * 0.5, 0.055, skin);
    a(SPHERE, 0, -len - 0.025, 0.005, 0, 0, 0, 0.075, 0.075, 0.075, skin);
    a(SPHERE, 0, 0, 0, 0, 0, 0, 0.08, 0.08, 0.08, c);
  }

  private buildLeg(a: Add, id: string, col: number, L: number, skin: number, side: number) {
    const full = (color: THREE.ColorRepresentation, r = 0.075) => a(CYL, 0, -L * 0.45, 0, 0, 0, 0, r, L * 0.9, r, color);
    switch (id) {
      case 'calzas': full(col, 0.07); break;
      case 'bombachos':
        a(SPHERE, 0, -L * 0.25, 0, 0, 0, 0, 0.13, L * 0.6, 0.13, col);
        a(CYL, 0, -L * 0.7, 0, 0, 0, 0, 0.06, L * 0.55, 0.06, 0xe8e0d0);
        break;
      case 'cuero':
        full(col, 0.08);
        a(SPHERE, 0, -L * 0.5, 0.035, 0, 0, 0, 0.06, 0.06, 0.03, darker(col, 0.6));
        break;
      case 'kilt':
        a(CYL, 0, -L * 0.45, 0, 0, 0, 0, 0.06, L * 0.6, 0.06, skin);
        a(CYL, 0, -L * 0.75, 0, 0, 0, 0, 0.068, L * 0.35, 0.068, 0xe8e0d0);
        break;
      case 'remendado':
        full(col, 0.078);
        a(BOX, side * 0.01, -L * (side > 0 ? 0.3 : 0.6), 0.038, 0, 0, 0.3, 0.05, 0.05, 0.01, side > 0 ? 0xc9a13a : 0x8e2b2b);
        break;
      case 'rayas':
        for (let k = 0; k < 6; k++) a(CYL, 0, -L * (0.075 + k * 0.15), 0, 0, 0, 0, 0.072, L * 0.15, 0.072, k % 2 ? 0xf0e8d8 : col);
        break;
      case 'cortos':
      default:
        a(CYL, 0, -L * 0.2, 0, 0, 0, 0, 0.085, L * 0.4, 0.085, col);
        a(CYL, 0, -L * 0.62, 0, 0, 0, 0, 0.058, L * 0.5, 0.058, skin);
        break;
    }
  }

  private buildShoe(a: Add, id: string, col: number, L: number, skin: number) {
    const y = -L + 0.03;
    switch (id) {
      case 'botas':
        a(CYL, 0, y + 0.05, 0, 0, 0, 0, 0.085, 0.11, 0.085, col);
        a(BOX, 0, y - 0.005, 0.03, 0, 0, 0, 0.08, 0.05, 0.13, col);
        break;
      case 'puntiagudos':
        a(BOX, 0, y, 0.01, 0, 0, 0, 0.075, 0.05, 0.1, col);
        a(CONE8, 0, y, 0.1, Math.PI / 2, 0, 0, 0.06, 0.12, 0.05, col);
        a(SPHERE, 0, y + 0.035, 0.155, 0, 0, 0, 0.03, 0.03, 0.03, darker(col, 0.8));
        break;
      case 'zuecos':
        a(BOX, 0, y, 0.025, 0, 0, 0, 0.09, 0.07, 0.15, col);
        a(SPHERE, 0, y + 0.01, 0.09, 0, 0, 0, 0.09, 0.07, 0.06, col);
        break;
      case 'sandalias':
        a(BOX, 0, y - 0.015, 0.025, 0, 0, 0, 0.08, 0.02, 0.13, col);
        a(BOX, 0, y + 0.01, 0.025, 0, 0, 0, 0.07, 0.035, 0.12, skin);
        a(BOX, 0, y + 0.02, 0.04, 0, 0, 0, 0.075, 0.015, 0.02, col);
        a(BOX, 0, y + 0.04, 0, 0, 0, 0, 0.065, 0.015, 0.065, col);
        break;
      case 'hierro':
        a(CYL, 0, y + 0.05, 0, 0, 0, 0, 0.09, 0.11, 0.09, METAL);
        a(BOX, 0, y, 0.035, 0, 0, 0, 0.085, 0.055, 0.14, METAL);
        a(BOX, 0, y + 0.025, 0.07, 0.3, 0, 0, 0.087, 0.01, 0.06, col);
        break;
      case 'descalzo':
        a(BOX, 0, y - 0.005, 0.03, 0, 0, 0, 0.075, 0.045, 0.13, skin);
        for (let k = -1; k <= 1; k++) a(SPHERE, k * 0.022, y + 0.02, 0.05, 0, 0, 0, 0.03, 0.025, 0.04, col);
        break;
      case 'cascabel':
      default:
        a(CYL, 0, y + 0.06, 0, 0, 0, 0, 0.1, 0.06, 0.1, darker(col, 0.8));
        a(CYL, 0, y + 0.02, 0, 0, 0, 0, 0.08, 0.06, 0.08, col);
        a(BOX, 0, y - 0.005, 0.03, 0, 0, 0, 0.075, 0.045, 0.12, col);
        a(SPHERE, 0.04, y + 0.07, 0.04, 0, 0, 0, 0.035, 0.035, 0.035, GOLD);
        break;
    }
  }

  /** Animación procedural: caminar, trabajar, saludar, bailar, charlar. */
  animate(action: string, phase: number, t: number) {
    const sw = Math.sin(phase);
    const { legL, legR, armL, armR, head, body } = this;
    body.position.y = 0;
    body.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    armL.rotation.set(0, 0, 0.12);
    armR.rotation.set(0, 0, -0.12);
    legL.rotation.set(0, 0, 0);
    legR.rotation.set(0, 0, 0);
    switch (action) {
      case 'walk':
        legL.rotation.x = sw * 0.65;
        legR.rotation.x = -sw * 0.65;
        armL.rotation.x = -sw * 0.55;
        armR.rotation.x = sw * 0.55;
        body.position.y = Math.abs(Math.cos(phase)) * 0.025;
        body.rotation.z = sw * 0.04;
        head.rotation.y = Math.sin(phase * 0.5) * 0.08;
        break;
      case 'work': {
        const k = Math.sin(t * 7);
        armR.rotation.x = -1.6 + k * 0.9;
        armL.rotation.x = -0.9 + k * 0.3;
        body.rotation.x = 0.15 + k * 0.05;
        head.rotation.x = 0.25;
        break;
      }
      case 'wave':
        armR.rotation.z = -2.6 + Math.sin(t * 10) * 0.35;
        head.rotation.z = 0.15;
        body.position.y = Math.max(0, Math.sin(t * 5)) * 0.03;
        break;
      case 'dance':
        body.position.y = Math.abs(Math.sin(t * 6)) * 0.08;
        body.rotation.y = Math.sin(t * 3) * 0.6;
        armL.rotation.z = 2.2 + Math.sin(t * 6) * 0.4;
        armR.rotation.z = -2.2 - Math.sin(t * 6) * 0.4;
        legL.rotation.x = Math.sin(t * 6) * 0.4;
        legR.rotation.x = -Math.sin(t * 6) * 0.4;
        break;
      case 'talk':
        head.rotation.x = Math.sin(t * 6) * 0.08;
        armR.rotation.x = -0.6 + Math.sin(t * 3) * 0.35;
        armR.rotation.z = -0.4;
        break;
      case 'happy':
        body.position.y = Math.max(0, Math.sin(t * 9)) * 0.12;
        armL.rotation.z = 2.4;
        armR.rotation.z = -2.4;
        break;
      case 'sad':
        head.rotation.x = 0.4;
        armL.rotation.z = 0.05;
        armR.rotation.z = -0.05;
        break;
      default: // idle: respira y mira alrededor
        body.position.y = Math.sin(t * 2) * 0.006;
        head.rotation.y = Math.sin(t * 0.7 + phase) * 0.35;
        head.rotation.x = Math.sin(t * 0.5) * 0.05;
    }
  }
}
