import * as THREE from 'three';
import { Minigame, MgHost, MgResult, findWater } from './types';
import { Goblin } from '../goblins/Goblin';

const FISH = [
  { name: 'Trucha', w: 40, food: [2, 4], color: 0x8a9a7a },
  { name: 'Carpa', w: 30, food: [3, 5], color: 0xb08a4a },
  { name: 'Lucio', w: 12, food: [6, 9], color: 0x5a7a4a },
  { name: 'Bota vieja', w: 10, food: [0, 0], color: 0x4a3020 },
  { name: 'Pez dorado', w: 8, food: [0, 0], color: 0xe0b448, oro: 6 },
];

type Phase = 'cast' | 'wait' | 'bite' | 'reel';

/** Pesca: espera a que el corcho se hunda y toca justo entonces. */
export class Fishing implements Minigame {
  readonly id = 'pesca' as const;
  readonly title = 'Pesca en la orilla';
  readonly hint = 'Toca cuando el corcho se hunda. Si tocas antes, el pez se asusta.';
  readonly controls = [{ key: 'pull', label: '¡Tirar!' }];
  readonly scoreLabel = 'peces';
  time = 50;
  score = 0;
  private casts = 0;
  private phase: Phase = 'cast';
  private timer = 1.2;
  private nibble = 0;
  private food = 0;
  private oro = 0;
  private group = new THREE.Group();
  private bobber: THREE.Mesh;
  private line: THREE.Line;
  private water: THREE.Vector3;
  private shore: THREE.Vector3;
  private fisher: Goblin | null;
  private fish: THREE.Mesh | null = null;
  private fishT = 0;
  private catches: string[] = [];

  constructor(private host: MgHost) {
    const spot = findWater(host.game)!;
    this.water = spot.water;
    this.shore = spot.shore;
    this.bobber = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd8402a, roughness: 0.5 }));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.091, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2ead8 }));
    this.bobber.add(cap);
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xf2ead8 }));
    this.group.add(this.bobber, this.line);
    host.world.add(this.group);
    // El pescador: un duende libre se acerca a la orilla
    const g = host.game.goblins.filter((x) => !x.guest && !x.data.away && x.model.root.visible);
    this.fisher = g.sort((a, b) => a.pos.distanceTo(this.shore) - b.pos.distanceTo(this.shore))[0] ?? null;
    if (this.fisher) {
      this.fisher.paused = true;
      this.fisher.pos.set(this.shore.x, this.shore.y, this.shore.z);
      this.fisher.model.root.rotation.y = Math.atan2(this.water.x - this.shore.x, this.water.z - this.shore.z);
    }
    this.bobber.position.copy(this.shore).setY(this.shore.y + 1);
  }

  private rodTip() {
    const dir = new THREE.Vector3(this.water.x - this.shore.x, 0, this.water.z - this.shore.z).normalize();
    return this.shore.clone().addScaledVector(dir, 0.6).setY(this.shore.y + 1.1);
  }

  update(dt: number): boolean {
    this.time -= dt;
    this.timer -= dt;
    const t = performance.now() / 1000;
    const rest = this.water.clone().setY(-0.33);
    if (this.fisher) { this.fisher.paused = true; this.fisher.pos.set(this.shore.x, this.shore.y, this.shore.z); }
    switch (this.phase) {
      case 'cast': {
        // Vuelo del corcho en arco hasta el agua
        const k = 1 - Math.max(0, this.timer) / 1.2;
        const from = this.rodTip();
        this.bobber.position.lerpVectors(from, rest, k);
        this.bobber.position.y += Math.sin(k * Math.PI) * 1.2;
        if (this.timer <= 0) {
          this.phase = 'wait';
          this.timer = 1.8 + Math.random() * 3.2;
          this.nibble = 0.6 + Math.random();
          this.host.fx.ring(rest, 0xd8f0ff, 0.5);
          this.casts++;
        }
        break;
      }
      case 'wait':
        this.bobber.position.copy(rest).setY(-0.33 + Math.sin(t * 2.2) * 0.015);
        this.nibble -= dt;
        if (this.nibble <= 0) { this.nibble = 0.7 + Math.random() * 1.2; this.bobber.position.y -= 0.03; this.host.fx.ring(rest, 0xd8f0ff, 0.15); }
        if (this.timer <= 0) {
          this.phase = 'bite';
          this.timer = 0.85;
          this.host.fx.ring(rest, 0xffffff, 0.9);
          this.host.fx.burst(rest.clone().setY(-0.25), 0xd8f0ff, 8, 1.2, 0.05);
        }
        break;
      case 'bite':
        this.bobber.position.copy(rest).setY(-0.46 + Math.sin(t * 30) * 0.02);
        if (this.timer <= 0) {
          this.host.fx.text(rest.clone().setY(0.6), 'Se escapó...', '#e8d8c0');
          this.recast();
        }
        break;
      case 'reel':
        this.bobber.position.lerp(this.rodTip(), Math.min(1, dt * 5));
        if (this.fish) {
          this.fishT += dt;
          const k = Math.min(1, this.fishT / 0.8);
          this.fish.position.lerpVectors(rest, this.shore.clone().setY(this.shore.y + 0.4), k);
          this.fish.position.y += Math.sin(k * Math.PI) * 1.4;
          this.fish.rotation.z = Math.sin(t * 20) * 0.5;
        }
        if (this.timer <= 0) {
          if (this.fish) { this.group.remove(this.fish); this.fish.geometry.dispose(); this.fish = null; }
          this.recast();
        }
        break;
    }
    const pts = [this.rodTip(), this.bobber.position.clone()];
    (this.line.geometry as THREE.BufferGeometry).setFromPoints(pts);
    if (this.fisher) this.fisher.model.root.rotation.y = Math.atan2(this.water.x - this.shore.x, this.water.z - this.shore.z);
    return this.time > 0 || this.phase === 'reel';
  }

  private recast() {
    this.phase = 'cast';
    this.timer = 1.0;
  }

  tap() {
    this.input('pull', true);
  }

  input(key: string, down: boolean) {
    if (key !== 'pull' || !down) return;
    const rest = this.water.clone().setY(-0.3);
    if (this.phase === 'wait') {
      this.host.fx.text(rest.clone().setY(0.6), '¡Muy pronto!', '#f0b0a0');
      this.host.fx.ring(rest, 0xd8f0ff, 0.6);
      this.recast();
      return;
    }
    if (this.phase !== 'bite') return;
    // ¡Captura!
    const total = FISH.reduce((s, f) => s + f.w, 0);
    let r = Math.random() * total;
    const f = FISH.find((x) => (r -= x.w) <= 0) ?? FISH[0];
    const food = f.food[0] + Math.floor(Math.random() * (f.food[1] - f.food[0] + 1));
    this.food += food;
    this.oro += f.oro ?? 0;
    if (food > 0 || f.oro) this.score++;
    this.catches.push(f.name);
    this.host.fx.text(rest.clone().setY(0.9), f.oro ? `${f.name}: +${f.oro} oro` : food ? `${f.name} +${food}` : f.name, f.oro ? '#ffd760' : '#ffe9a8');
    this.host.fx.burst(rest.clone().setY(-0.2), 0xd8f0ff, 14, 2.4, 0.06);
    this.fish = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6).scale(1, 0.55, 2.2), new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.4, metalness: f.oro ? 0.8 : 0.1 }));
    this.fishT = 0;
    this.group.add(this.fish);
    this.phase = 'reel';
    this.timer = 0.9;
    this.fisher?.say(food > 0 || f.oro ? 'star' : 'sad', 1.5);
  }

  result(): MgResult {
    const stars = this.score >= 6 ? 2 : this.score >= 3 ? 1 : 0;
    return {
      stars, score: this.score,
      reward: { comida: this.food, oro: this.oro },
      stats: { fish: this.score },
      text: this.score ? `Pescaste ${this.score} ${this.score === 1 ? 'pez' : 'peces'} (${this.food} de comida${this.oro ? `, ${this.oro} de oro` : ''}).` : 'Hoy no picaban. ¡Otra vez será!',
    };
  }

  dispose() {
    this.host.world.remove(this.group);
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    if (this.fisher) { this.fisher.paused = false; this.fisher.say('heart', 2); }
  }
}
