import * as THREE from 'three';
import { Minigame, MgHost, MgResult, freeSpots } from './types';
import { MeshBuilder, CYL6, ICO } from '../util/geom';
import { getMaterials } from '../world/materials';

interface Seed { pos: THREE.Vector3; water: number; mound: THREE.Mesh; plant: THREE.Group | null; grow: number; kind: 'seta' | 'flor' | 'trufa'; wiggle: number }

function plant(kind: Seed['kind']): THREE.Group {
  const b = new MeshBuilder();
  if (kind === 'seta') {
    b.add('vcolor', CYL6, 0, 0.12, 0, 0, 0, 0, 0.08, 0.24, 0.08, 0, 0xf0e6d0);
    b.add('vcolor', new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.23, 0, 0, 0, 0, 0.36, 0.22, 0.36, 0, 0xc8402a);
    for (let i = 0; i < 4; i++) b.add('vcolor', ICO, Math.cos(i * 1.6) * 0.09, 0.3, Math.sin(i * 1.6) * 0.09, 0, 0, 0, 0.04, 0.02, 0.04, 0, 0xffffff);
  } else if (kind === 'flor') {
    b.add('vcolor', CYL6, 0, 0.18, 0, 0, 0, 0, 0.025, 0.36, 0.025, 0, 0x4a7a2a);
    for (let i = 0; i < 6; i++) b.add('vcolor', ICO, Math.cos(i * 1.05) * 0.08, 0.38, Math.sin(i * 1.05) * 0.08, 0, 0, 0, 0.08, 0.03, 0.08, 0, 0xf2d24b);
    b.add('vcolor', ICO, 0, 0.39, 0, 0, 0, 0, 0.06, 0.05, 0.06, 0, 0x8a4a1a);
  } else {
    b.add('gold', ICO, 0, 0.1, 0, 0, 0, 0, 0.22, 0.18, 0.22, 0);
  }
  const g = new THREE.Group();
  g.add(b.build(getMaterials()));
  return g;
}

/** Riego: semillas escondidas bajo montoncitos de tierra; tres riegos y brotan. */
export class Watering implements Minigame {
  readonly id = 'riego' as const;
  readonly title = 'Riego de brotes';
  readonly hint = 'Toca la tierra para regar. Los montoncitos que tiemblan esconden semillas: riégalas tres veces.';
  readonly controls = [];
  readonly scoreLabel = 'brotes';
  time = 40;
  score = 0;
  private water = 26;
  private seeds: Seed[] = [];
  private group = new THREE.Group();
  private moundMat = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 1 });
  private leafMat = new THREE.MeshStandardMaterial({ color: 0x7ab04a, roughness: 0.7 });
  private wetMat = new THREE.MeshStandardMaterial({ color: 0x3a2818, roughness: 0.45 });
  private food = 0;
  private oro = 0;
  private stars = 0;

  constructor(private host: MgHost) {
    host.world.add(this.group);
    const spots = freeSpots(host.game, 8, 1.8);
    for (const p of spots) {
      const mound = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), this.moundMat);
      for (const s of [-1, 1]) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4).scale(1.6, 0.4, 0.8), this.leafMat);
        leaf.position.set(s * 0.06, 0.2, 0);
        leaf.rotation.z = s * 0.5;
        mound.add(leaf);
      }
      mound.castShadow = true;
      mound.position.copy(p);
      mound.receiveShadow = true;
      this.group.add(mound);
      const r = Math.random();
      this.seeds.push({ pos: p, water: 0, mound, plant: null, grow: 0, kind: r < 0.12 ? 'trufa' : r < 0.45 ? 'flor' : 'seta', wiggle: 0 });
    }
  }

  get scoreText() {
    return `${this.score} brotes · agua ${this.water}`;
  }

  tap(r: THREE.Raycaster) {
    if (this.water <= 0) return;
    const p = this.host.game.village.groundPoint(r.ray);
    if (!p) return;
    this.water--;
    this.host.fx.burst(p.clone().setY(p.y + 0.6), 0x8ac8f0, 12, 1.3, 0.05, 0.2);
    this.host.fx.ring(p, 0x8ac8f0, 0.35);
    for (const s of this.seeds) {
      const d = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
      if (d < 2.6 && !s.plant) s.wiggle = 0.6;
      if (d > 1.15 || s.plant) continue;
      s.water++;
      s.mound.material = this.wetMat;
      if (s.water >= 3) this.sprout(s);
    }
    if (this.water <= 0) this.time = Math.min(this.time, 1.5);
  }

  private sprout(s: Seed) {
    s.plant = plant(s.kind);
    s.plant.position.copy(s.pos);
    s.plant.scale.setScalar(0.01);
    this.group.add(s.plant);
    this.score++;
    const at = s.pos.clone().setY(s.pos.y + 0.8);
    if (s.kind === 'seta') { this.food += 4; this.host.fx.text(at, '+4 comida'); }
    else if (s.kind === 'flor') { this.oro += 2; this.host.fx.text(at, '+2 oro'); }
    else { this.oro += 6; this.stars++; this.host.fx.text(at, '¡Trufa dorada!', '#ffd760'); }
    this.host.fx.burst(at, 0xb8f07a, 14, 1.8);
  }

  update(dt: number): boolean {
    this.time -= dt;
    for (const s of this.seeds) {
      if (!s.plant && s.wiggle <= 0 && Math.random() < dt * 0.25) s.wiggle = 0.5;
      if (s.wiggle > 0) { s.wiggle -= dt; s.mound.scale.set(1 + Math.sin(s.wiggle * 40) * 0.12, 1, 1 - Math.sin(s.wiggle * 40) * 0.12); }
      else if (!s.plant) s.mound.scale.set(1, 1, 1);
      if (s.plant && s.grow < 1) { s.grow = Math.min(1, s.grow + dt * 2); const k = s.grow; s.plant.scale.setScalar(k * (1 + Math.sin(k * Math.PI) * 0.4)); }
    }
    return this.time > 0 && this.score < this.seeds.length;
  }

  result(): MgResult {
    const stars = this.stars + (this.score >= this.seeds.length ? 2 : this.score >= 5 ? 1 : 0);
    return {
      stars, score: this.score,
      reward: { comida: this.food, oro: this.oro },
      stats: { sprouts: this.score },
      text: this.score ? `Brotaron ${this.score} de ${this.seeds.length} semillas.` : 'La tierra sigue dormida. Busca los montoncitos que tiemblan.',
    };
  }

  dispose() {
    // Las plantas se quedan un momento y luego se van con el resto
    this.host.world.remove(this.group);
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
