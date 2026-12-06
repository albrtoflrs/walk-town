import * as THREE from 'three';
import { Minigame, MgHost, MgResult } from './types';
import { getMaterials } from '../world/materials';
import { GRID_Z_FRONT } from '../world/layout';

interface Thing { s: number; lane: number; obj: THREE.Object3D; kind: 'barrel' | 'coin'; taken: boolean }

const LANES = [-0.42, 0, 0.42];
const LAPS = 3;

/** Carrera de tablones: una vía de madera elevada da la vuelta al burgo. */
export class Race implements Minigame {
  readonly id = 'carrera' as const;
  readonly title = 'Carrera de tablones';
  readonly hint = 'Cambia de carril con las flechas: esquiva barriles y coge monedas. Tres golpes y la carretilla vuelca.';
  readonly controls = [{ key: 'left', label: '◀ Carril' }, { key: 'right', label: 'Carril ▶' }];
  readonly scoreLabel = 'monedas';
  time = -1;
  score = 0;
  private hits = 0;
  private s = 0; // vueltas recorridas (0..LAPS)
  private lane = 1;
  private laneX = 0;
  private speed = 0;
  private slow = 0;
  private group = new THREE.Group();
  private cart = new THREE.Group();
  private things: Thing[] = [];
  private cz: number;
  private rx = 10.6;
  private rz: number;
  private y: number;
  private length: number;
  private finished = false;
  private crashed = false;
  private wobble = 0;

  constructor(private host: MgHost) {
    const v = host.game.village;
    const zFront = GRID_Z_FRONT + 1.4, zBack = GRID_Z_FRONT - v.rows - 1.2;
    this.cz = (zFront + zBack) / 2;
    this.rz = (zFront - zBack) / 2;
    let top = 0;
    for (let k = 0; k < 64; k++) { const p = this.point(k / 64, 0, 0); top = Math.max(top, v.heightAt(p.x, p.z)); }
    this.y = top + 1.4;
    this.length = Math.PI * (3 * (this.rx + this.rz) - Math.sqrt((3 * this.rx + this.rz) * (this.rx + 3 * this.rz)));
    this.buildTrack();
    this.buildCart();
    for (let lap = 0; lap < LAPS; lap++) for (let k = 0; k < 9; k++) {
      const s = lap + (k + 0.6 + Math.random() * 0.4) / 9.5;
      if (s < 0.12) continue;
      this.addThing('barrel', s, Math.floor(Math.random() * 3));
      const cl = Math.floor(Math.random() * 3);
      for (let c = 0; c < 3; c++) this.addThing('coin', s + 0.025 + c * 0.012, cl);
    }
    host.world.add(this.group);
  }

  get scoreText() {
    return `${this.score} monedas · vuelta ${Math.min(LAPS, Math.floor(this.s) + 1)}/${LAPS} · golpes ${this.hits}/3`;
  }

  /** Punto de la vía (s en vueltas) con desplazamiento lateral. */
  private point(s: number, lateral: number, up = this.y): THREE.Vector3 {
    const a = s * Math.PI * 2;
    const x = Math.sin(a) * this.rx, z = this.cz + Math.cos(a) * this.rz;
    const tx = Math.cos(a) * this.rx, tz = -Math.sin(a) * this.rz;
    const len = Math.hypot(tx, tz);
    return new THREE.Vector3(x + (tz / len) * lateral, up, z - (tx / len) * lateral);
  }

  private tangentAngle(s: number) {
    const a = s * Math.PI * 2;
    return Math.atan2(Math.cos(a) * this.rx, -Math.sin(a) * this.rz);
  }

  private buildTrack() {
    const m = getMaterials();
    const n = Math.ceil(this.length / 0.32);
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.07, 0.22), m.planks, n);
    const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.12, 0.34), m.timber, n * 2);
    const posts: THREE.Matrix4[] = [];
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
    const v = this.host.game.village;
    for (let i = 0; i < n; i++) {
      const s = i / n;
      const p = this.point(s, 0);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.tangentAngle(s));
      sleepers.setMatrixAt(i, mat.compose(p.clone().setY(this.y - 0.04), q, sc));
      for (const [k, lat] of [[0, -0.78], [1, 0.78]] as const) rails.setMatrixAt(i * 2 + k, mat.compose(this.point(s, lat, this.y + 0.08), q, sc));
      if (i % 7 === 0) for (const lat of [-0.6, 0.6]) {
        const b = this.point(s, lat, 0);
        const g = v.heightAt(b.x, b.z);
        const h = this.y - g;
        posts.push(new THREE.Matrix4().compose(new THREE.Vector3(b.x, g + h / 2 - 0.1, b.z), q, new THREE.Vector3(1, h, 1)));
      }
    }
    const postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1, 0.1), m.timber, posts.length);
    posts.forEach((pm, i) => postMesh.setMatrixAt(i, pm));
    for (const im of [sleepers, rails, postMesh]) { im.castShadow = true; im.receiveShadow = true; this.group.add(im); }
    // Arco de salida
    const p0 = this.point(0, 0);
    const arch = new THREE.Group();
    for (const lat of [-0.95, 0.95]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.1), m.timber);
      post.position.copy(this.point(0, lat, this.y + 0.8));
      arch.add(post);
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.3, 0.06), m.clothRed);
    sign.position.copy(p0).setY(this.y + 1.55);
    sign.rotation.y = this.tangentAngle(0) + Math.PI / 2;
    arch.add(sign);
    this.group.add(arch);
  }

  private buildCart() {
    const m = getMaterials();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.7), m.planks);
    body.position.y = 0.2;
    this.cart.add(body);
    for (const [x, z] of [[-0.27, -0.22], [0.27, -0.22], [-0.27, 0.22], [0.27, 0.22]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 10).rotateZ(Math.PI / 2), m.timber);
      w.position.set(x, 0.09, z);
      this.cart.add(w);
    }
    // Copia del aspecto de un duende del burgo como piloto
    const g = this.host.game.goblins.find((x) => !x.guest && x.model.root.visible);
    if (g) {
      const rider = g.model.root.clone();
      rider.position.set(0, 0.22, -0.05);
      rider.rotation.set(0, 0, 0);
      rider.scale.multiplyScalar(0.85);
      this.cart.add(rider);
    }
    this.cart.traverse((o) => (o.castShadow = true));
    this.group.add(this.cart);
  }

  private addThing(kind: Thing['kind'], s: number, lane: number) {
    const m = getMaterials();
    let obj: THREE.Object3D;
    if (kind === 'barrel') {
      obj = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 10), m.planks);
      obj.position.y = 0.2;
    } else {
      obj = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 14).rotateX(Math.PI / 2), m.gold);
      obj.position.y = 0.3;
    }
    const holder = new THREE.Group();
    holder.add(obj);
    holder.position.copy(this.point(s % 1, LANES[lane]));
    holder.rotation.y = this.tangentAngle(s % 1);
    holder.traverse((o) => (o.castShadow = true));
    this.group.add(holder);
    this.things.push({ s, lane, obj: holder, kind, taken: false });
  }

  tap() {}

  input(key: string, down: boolean) {
    if (!down || this.finished) return;
    if (key === 'left') this.lane = Math.max(0, this.lane - 1);
    if (key === 'right') this.lane = Math.min(2, this.lane + 1);
  }

  update(dt: number): boolean {
    if (this.finished) { this.time -= dt; return this.time > -1.5; }
    const target = 5.2 + this.s * 0.6;
    this.slow = Math.max(0, this.slow - dt);
    this.speed += ((this.slow > 0 ? target * 0.35 : target) - this.speed) * Math.min(1, dt * 1.5);
    this.s += (this.speed * dt) / this.length;
    // A la izquierda del sentido de la marcha = lateral positivo (la vía gira en sentido antihorario visto desde arriba)
    this.laneX += (LANES[2 - this.lane] - this.laneX) * Math.min(1, dt * 10);
    const p = this.point(this.s % 1, this.laneX);
    this.wobble = Math.max(0, this.wobble - dt);
    this.cart.position.set(p.x, this.y + Math.abs(Math.sin(this.s * 300)) * 0.015, p.z);
    this.cart.rotation.set(0, this.tangentAngle(this.s % 1), Math.sin(this.wobble * 30) * this.wobble * 0.6);
    const t = performance.now() / 1000;
    for (const th of this.things) {
      if (th.taken) continue;
      if (th.kind === 'coin') th.obj.rotation.y = t * 4;
      const ds = (th.s - this.s) * this.length;
      if (Math.abs(ds) < 0.42 && th.lane === 2 - this.lane) {
        th.taken = true;
        const at = th.obj.position.clone().setY(this.y + 0.6);
        if (th.kind === 'coin') {
          this.score++;
          this.host.fx.burst(at, 0xe0b448, 6, 1.4, 0.05);
          th.obj.visible = false;
        } else {
          this.hits++;
          this.slow = 1.2;
          this.wobble = 0.8;
          this.host.fx.burst(at, 0x8a6a40, 14, 2.6);
          this.host.fx.text(at, '¡Pum!', '#f0b0a0');
          th.obj.visible = false;
          if (this.hits >= 3) { this.crashed = true; this.end(); }
        }
      }
    }
    if (this.s >= LAPS) this.end();
    return true;
  }

  private end() {
    if (this.finished) return;
    this.finished = true;
    this.time = 0;
    this.host.fx.text(this.cart.position.clone().setY(this.y + 1), this.crashed ? '¡Volcó!' : '¡Meta!', this.crashed ? '#f0b0a0' : '#ffd760');
    this.host.fx.burst(this.cart.position.clone().setY(this.y + 0.6), this.crashed ? 0x8a6a40 : 0xffd760, 20, 3);
  }

  result(): MgResult {
    const done = !this.crashed && this.s >= LAPS;
    const stars = done ? (this.score >= 40 ? 2 : 1) : 0;
    return {
      stars, score: this.score,
      reward: { oro: this.score },
      stats: { races: done ? 1 : 0 },
      text: done ? `¡Carrera terminada! ${this.score} monedas y ${this.hits} golpes.` : `La carretilla volcó en la vuelta ${Math.floor(this.s) + 1}. Llevabas ${this.score} monedas.`,
    };
  }

  dispose() {
    this.host.world.remove(this.group);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(o.userData.goblinId)) m.geometry.dispose();
    });
  }
}
