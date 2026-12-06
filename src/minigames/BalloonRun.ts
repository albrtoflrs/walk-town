import * as THREE from 'three';
import { Minigame, MgHost, MgResult, freeSpots } from './types';
import { BalloonSkin } from '../data/activities';
import { makeBalloon } from '../world/balloon';
import { getMaterials } from '../world/materials';

interface Crate { obj: THREE.Mesh; vel: THREE.Vector3 }

/** Entrega en globo: recoge fardos en el aire y suéltalos sobre la diana. */
export class BalloonRun implements Minigame {
  readonly id = 'globo' as const;
  readonly title = 'Entrega en globo';
  readonly hint = 'Gira con las flechas o toca el suelo para poner rumbo. Recoge fardos y suéltalos sobre la diana.';
  readonly controls = [
    { key: 'left', label: '◀', hold: true },
    { key: 'up', label: 'Subir', hold: true },
    { key: 'drop', label: 'Soltar' },
    { key: 'down', label: 'Bajar', hold: true },
    { key: 'right', label: '▶', hold: true },
  ];
  readonly scoreLabel = 'puntos';
  time = 75;
  score = 0;
  private hits = 0;
  private cargo = 0;
  private keys = new Set<string>();
  private heading = Math.PI; // hacia el fondo
  private steerTo: number | null = null;
  private balloon: THREE.Group;
  private group = new THREE.Group();
  private sacks: THREE.Group[] = [];
  private target: THREE.Group;
  private targetPos = new THREE.Vector3();
  private crates: Crate[] = [];
  private pos = new THREE.Vector3();

  constructor(private host: MgHost, skin: BalloonSkin) {
    host.world.add(this.group);
    this.balloon = makeBalloon(skin);
    this.balloon.scale.setScalar(0.8);
    const tower = [...host.game.village.buildings.values()].find((b) => b.data.type === 'globo');
    const tp = tower ? tower.group.position : new THREE.Vector3(0, 0, 4);
    this.pos.set(tp.x, tp.y + 3, tp.z);
    this.group.add(this.balloon);
    // Diana
    this.target = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd760, transparent: true, opacity: 0.85, depthWrite: false }));
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.4, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd8402a, transparent: true, opacity: 0.9, depthWrite: false }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 6, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd760, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.y = 3;
    ring.position.y = inner.position.y = 0.05;
    this.target.add(ring, inner, beam);
    this.group.add(this.target);
    this.moveTarget();
    for (let i = 0; i < 3; i++) this.addSack();
  }

  get scoreText() {
    return `${this.score} puntos · fardos ${this.cargo}/3`;
  }

  private moveTarget() {
    const p = freeSpots(this.host.game, 1, 1, [this.targetPos])[0] ?? new THREE.Vector3(0, 0, 0);
    this.targetPos.copy(p);
    this.target.position.copy(p);
  }

  private addSack() {
    const g = new THREE.Group();
    const m = getMaterials();
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6).scale(1, 1.2, 1), m.clothYellow);
    const kite = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m.clothRed);
    kite.position.y = 0.75;
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.5), m.timber);
    rope.position.y = 0.45;
    g.add(sack, kite, rope);
    const x = (Math.random() - 0.5) * 22, z = -14 + Math.random() * 20;
    g.position.set(x, Math.max(this.host.game.village.heightAt(x, z) + 2.5, 3 + Math.random() * 4), z);
    g.userData.phase = Math.random() * 6;
    this.sacks.push(g);
    this.group.add(g);
  }

  tap(r: THREE.Raycaster) {
    const p = this.host.game.village.groundPoint(r.ray);
    if (p) this.steerTo = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
  }

  input(key: string, down: boolean) {
    if (key === 'drop') { if (down) this.drop(); return; }
    if (down) this.keys.add(key); else this.keys.delete(key);
    if (down && (key === 'left' || key === 'right')) this.steerTo = null;
  }

  private drop() {
    if (this.cargo <= 0) { this.host.fx.text(this.pos.clone().setY(this.pos.y + 0.5), 'Sin fardos', '#e8d8c0'); return; }
    this.cargo--;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), getMaterials().planks);
    crate.castShadow = true;
    crate.position.copy(this.pos);
    const fwd = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(1.8);
    this.crates.push({ obj: crate, vel: fwd });
    this.group.add(crate);
  }

  update(dt: number): boolean {
    this.time -= dt;
    const v = this.host.game.village;
    // Rumbo
    if (this.keys.has('left')) this.heading += dt * 1.6;
    if (this.keys.has('right')) this.heading -= dt * 1.6;
    if (this.steerTo !== null) {
      let d = this.steerTo - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += Math.sign(d) * Math.min(Math.abs(d), dt * 1.8);
      if (Math.abs(d) < 0.02) this.steerTo = null;
    }
    // Vuelve si se aleja demasiado
    if (Math.abs(this.pos.x) > 15 || this.pos.z < -20 || this.pos.z > 13) {
      const back = Math.atan2(-this.pos.x, -4 - this.pos.z);
      let d = back - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += Math.sign(d) * Math.min(Math.abs(d), dt * 2.2);
    }
    const speed = 2.1;
    this.pos.x += Math.sin(this.heading) * speed * dt;
    this.pos.z += Math.cos(this.heading) * speed * dt;
    if (this.keys.has('up')) this.pos.y += dt * 2.2;
    if (this.keys.has('down')) this.pos.y -= dt * 2.2;
    const floor = v.heightAt(this.pos.x, this.pos.z) + 1.0;
    this.pos.y = THREE.MathUtils.clamp(this.pos.y, floor, 13);
    const t = performance.now() / 1000;
    this.balloon.position.set(this.pos.x, this.pos.y - 0.2 + Math.sin(t * 1.4) * 0.06, this.pos.z);
    this.balloon.rotation.y = this.heading;
    // Fardos
    for (let i = this.sacks.length - 1; i >= 0; i--) {
      const s = this.sacks[i];
      s.position.y += Math.sin(t * 1.5 + s.userData.phase) * 0.003;
      s.rotation.y += dt * 0.6;
      if (this.cargo < 3 && s.position.distanceTo(this.pos.clone().setY(this.pos.y + 0.3)) < 1.4) {
        this.cargo++;
        this.host.fx.burst(s.position, 0xe8c050, 10, 1.6);
        this.host.fx.text(s.position.clone().setY(s.position.y + 0.6), '+1 fardo');
        this.group.remove(s);
        this.sacks.splice(i, 1);
        this.addSack();
      }
    }
    // Cajas que caen
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.vel.y -= 7 * dt;
      c.obj.position.addScaledVector(c.vel, dt);
      c.obj.rotation.x += dt * 3;
      const ground = v.heightAt(c.obj.position.x, c.obj.position.z);
      if (c.obj.position.y <= ground + 0.16) {
        const d = Math.hypot(c.obj.position.x - this.targetPos.x, c.obj.position.z - this.targetPos.z);
        const pts = d < 0.5 ? 3 : d < 1.2 ? 2 : d < 2.4 ? 1 : 0;
        const at = c.obj.position.clone().setY(ground + 0.6);
        this.host.fx.burst(at, 0xc9a27a, 12, 2.2);
        this.host.fx.text(at, pts === 3 ? '¡En el centro! +3' : pts ? `+${pts}` : 'Fuera', pts ? '#ffe9a8' : '#e8d8c0');
        this.score += pts;
        if (pts) { this.hits++; this.moveTarget(); }
        this.group.remove(c.obj);
        c.obj.geometry.dispose();
        this.crates.splice(i, 1);
      }
    }
    this.target.rotation.y += dt;
    return this.time > 0 || this.crates.length > 0;
  }

  result(): MgResult {
    const stars = this.score >= 12 ? 2 : this.score >= 6 ? 1 : 0;
    return {
      stars, score: this.score,
      reward: { oro: this.score * 2, comida: this.hits * 2 },
      stats: { drops: this.hits },
      text: this.hits ? `${this.hits} entregas acertadas, ${this.score} puntos.` : 'Ningún fardo llegó a la diana. ¡Suéltalos un poco antes!',
    };
  }

  dispose() {
    this.host.world.remove(this.group);
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.type !== 'LatheGeometry') m.geometry.dispose(); });
  }
}
