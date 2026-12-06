import * as THREE from 'three';
import { Minigame, MgHost, MgResult } from './types';
import { ResKey } from '../game/types';

interface Bird {
  obj: THREE.Group;
  wings: THREE.Object3D[];
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  speed: number;
  state: 'fly' | 'peck' | 'flee' | 'gone';
  peck: number;
  magpie: boolean;
  vel: THREE.Vector3;
}

const black = new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.6 });
const white = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.6 });
const beak = new THREE.MeshStandardMaterial({ color: 0xd8a02a, roughness: 0.5 });
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

function makeBird(magpie: boolean): { obj: THREE.Group; wings: THREE.Object3D[] } {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8).scale(0.8, 0.75, 1.5), magpie ? white : black);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), black);
  head.position.set(0, 0.08, 0.24);
  const bk = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 6).rotateX(Math.PI / 2), beak);
  bk.position.set(0, 0.06, 0.36);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.22), black);
  tail.position.set(0, 0.02, -0.3);
  const wings: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Object3D();
    pivot.position.set(s * 0.1, 0.06, 0);
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.2), black);
    w.position.x = s * 0.18;
    pivot.add(w);
    pivot.userData.side = s;
    wings.push(pivot);
    g.add(pivot);
  }
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), hitMat);
  g.add(body, head, bk, tail, hit);
  g.traverse((o) => (o.castShadow = true));
  return { obj: g, wings };
}

/** Cuervos (y alguna urraca) que vienen a robar. Se espantan tocándolos. */
export class Crows implements Minigame {
  readonly id = 'cuervos' as const;
  readonly title = '¡Cuervos ladrones!';
  readonly hint = 'Toca los cuervos para espantarlos antes de que se posen en la despensa. Las urracas blancas roban oro.';
  readonly controls = [];
  readonly scoreLabel = 'espantados';
  time = 36;
  score = 0;
  private birds: Bird[] = [];
  private group = new THREE.Group();
  private spawnIn = 0.8;
  private total = 9;
  private spawned = 0;
  private stolen: Partial<Record<ResKey, number>> = {};
  private targets: THREE.Vector3[];

  constructor(private host: MgHost) {
    host.world.add(this.group);
    const types = ['huerto', 'taberna', 'mercado', 'molino', 'salon'];
    this.targets = [...host.game.village.buildings.values()].filter((b) => types.includes(b.data.type)).map((b) => b.group.position.clone().setY(b.group.position.y + 1.2));
    if (!this.targets.length) this.targets = [new THREE.Vector3(0, 1, 2)];
  }

  private spawn() {
    const magpie = Math.random() < 0.25;
    const { obj, wings } = makeBird(magpie);
    const a = Math.random() * Math.PI * 2;
    const from = new THREE.Vector3(Math.cos(a) * 16, 9 + Math.random() * 4, -4 + Math.sin(a) * 10);
    const to = this.targets[Math.floor(Math.random() * this.targets.length)].clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2));
    obj.position.copy(from);
    this.group.add(obj);
    this.birds.push({ obj, wings, from, to, t: 0, speed: 0.11 + Math.random() * 0.05 + this.spawned * 0.006, state: 'fly', peck: 2.6, magpie, vel: new THREE.Vector3() });
    this.spawned++;
  }

  tap(r: THREE.Raycaster) {
    const live = this.birds.filter((b) => b.state === 'fly' || b.state === 'peck');
    const hits = r.intersectObjects(live.map((b) => b.obj), true);
    if (!hits.length) return;
    let o: THREE.Object3D | null = hits[0].object;
    while (o && !live.some((b) => b.obj === o)) o = o.parent;
    const b = live.find((x) => x.obj === o);
    if (!b) return;
    b.state = 'flee';
    b.vel.set((Math.random() - 0.5) * 6, 7, (Math.random() - 0.5) * 6 - 3);
    this.score++;
    this.host.fx.burst(b.obj.position, b.magpie ? 0xeeeeee : 0x222228, 12, 2.4, 0.08);
    this.host.fx.text(b.obj.position.clone().setY(b.obj.position.y + 0.6), '¡Fuera!');
  }

  update(dt: number): boolean {
    this.time -= dt;
    this.spawnIn -= dt;
    if (this.spawned < this.total && this.spawnIn <= 0) { this.spawn(); this.spawnIn = 1.6 + Math.random() * 2.2; }
    const t = performance.now() / 1000;
    for (const b of this.birds) {
      const flap = b.state === 'peck' ? 0.1 : Math.sin(t * (b.state === 'flee' ? 30 : 16) + b.from.x) * 0.9;
      for (const w of b.wings) w.rotation.z = flap * w.userData.side;
      if (b.state === 'fly') {
        b.t = Math.min(1, b.t + dt * b.speed);
        const k = b.t;
        const p = new THREE.Vector3().lerpVectors(b.from, b.to, k);
        p.y += Math.sin(k * Math.PI) * 2 + Math.sin(t * 3 + b.from.z) * 0.15;
        const dir = p.clone().sub(b.obj.position);
        if (dir.lengthSq() > 1e-6) b.obj.rotation.y = Math.atan2(dir.x, dir.z);
        b.obj.position.copy(p);
        if (k >= 1) b.state = 'peck';
      } else if (b.state === 'peck') {
        b.peck -= dt;
        b.obj.rotation.x = Math.max(0, Math.sin(t * 14)) * 0.5;
        if (b.peck <= 0) {
          // Se lleva el botín y se va
          const key: ResKey = b.magpie ? 'oro' : 'comida';
          const n = b.magpie ? 3 : 5;
          const have = Math.floor(this.host.game.save.resources[key]);
          const took = Math.min(n, have);
          if (took > 0) {
            this.host.game.pay({ [key]: took });
            this.stolen[key] = (this.stolen[key] ?? 0) + took;
            this.host.fx.text(b.obj.position.clone().setY(b.obj.position.y + 0.5), `-${took} ${key}`, '#f0a090');
          }
          b.state = 'flee';
          b.vel.set((Math.random() - 0.5) * 3, 4, -5);
        }
      } else if (b.state === 'flee') {
        b.obj.rotation.x = -0.4;
        b.obj.position.addScaledVector(b.vel, dt);
        b.vel.y += dt * 2;
        if (b.obj.position.y > 18) { b.state = 'gone'; b.obj.visible = false; }
      }
    }
    const done = this.spawned >= this.total && this.birds.every((b) => b.state === 'gone');
    return !done && this.time > -8;
  }

  result(): MgResult {
    const lost = Object.entries(this.stolen).map(([k, v]) => `${v} de ${k}`).join(' y ');
    const stars = this.score >= this.total ? 2 : this.score >= this.total - 3 ? 1 : 0;
    return {
      stars, score: this.score,
      reward: { oro: this.score },
      stats: { crows: this.score },
      text: `Espantaste ${this.score} de ${this.total}.${lost ? ` Se llevaron ${lost}.` : ' ¡No se llevaron nada!'}`,
    };
  }

  dispose() {
    this.host.world.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
  }
}
