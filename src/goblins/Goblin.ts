import * as THREE from 'three';
import { GoblinData } from '../game/types';
import { GoblinModel } from './GoblinModel';
import { bubbleMaterial, BubbleKind } from './Bubbles';
import { Nav } from './Nav';
import { Village, PlacedBuilding } from '../world/Village';

export interface GoblinCtx {
  village: Village;
  nav: Nav;
  others: Goblin[];
  findNearest(types: string[], from: THREE.Vector3): PlacedBuilding | null;
  tryEat(g: Goblin): boolean;
  /** Devuelve false si el regreso aún no se puede resolver (p. ej. esperando al servidor). */
  returnFromTrip(g: Goblin): boolean;
}

type State = 'idle' | 'walk' | 'work' | 'inside' | 'chat' | 'wave' | 'dance' | 'happy' | 'sad' | 'away' | 'leaving';
type Intent = 'wander' | 'eat' | 'sleep' | 'work' | 'leave' | 'chat' | 'dance' | 'none';

/** Un duendecillo vivo: necesidades, decisiones, caminos, animación y burbujas. */
export class Goblin {
  readonly model: GoblinModel;
  readonly pos = new THREE.Vector3();
  private heading = 0;
  private path: [number, number][] = [];
  state: State = 'idle';
  private intent: Intent = 'none';
  private timer = 1 + Math.random() * 2;
  private phase = Math.random() * 10;
  private targetUid: string | null = null;
  private bubble: THREE.Sprite;
  private bubbleTime = 0;
  private marker: THREE.Sprite;
  private chatPartner: Goblin | null = null;
  private faceTarget: THREE.Vector3 | null = null;
  questMarker: 'none' | 'quest' | 'questDone' = 'none';
  speed = 0.85 + Math.random() * 0.25;
  paused = false;
  /** Visitante de otro jugador: no vive aquí, no come de la despensa y se va solo. */
  guest: { from: string; ruler: string; note: string | null; cargo: Record<string, number>; outcome: string | null; leaveAt: number } | null = null;

  constructor(public data: GoblinData, x: number, z: number) {
    this.model = new GoblinModel({ species: data.species, skin: data.skin, outfit: data.outfit, colors: data.colors, scale: data.scale, personality: data.personality });
    this.pos.set(x, 0, z);
    this.model.root.userData.goblinId = data.id;
    this.model.root.traverse((o) => (o.userData.goblinId = data.id));
    this.bubble = new THREE.Sprite(bubbleMaterial('talk'));
    this.bubble.scale.setScalar(0.38);
    this.bubble.visible = false;
    this.marker = new THREE.Sprite(bubbleMaterial('quest'));
    this.marker.scale.setScalar(0.34);
    this.marker.visible = false;
    this.model.root.add(this.bubble, this.marker);
    this.placeOverlays();
    if (data.away) { this.state = 'away'; this.model.root.visible = false; }
  }

  get id() { return this.data.id; }

  rebuildModel() {
    this.model.rebuild({ species: this.data.species, skin: this.data.skin, outfit: this.data.outfit, colors: this.data.colors, scale: this.data.scale, personality: this.data.personality });
    this.model.root.traverse((o) => (o.userData.goblinId = this.data.id));
    this.placeOverlays();
  }

  private placeOverlays() {
    const h = this.model.height / this.data.scale;
    this.bubble.position.set(0.22, h + 0.2, 0);
    this.marker.position.set(0, h + 0.28, 0);
  }

  say(kind: BubbleKind, seconds = 2.5) {
    this.bubble.material = bubbleMaterial(kind);
    this.bubble.visible = true;
    this.bubbleTime = seconds;
  }

  setQuestMarker(m: 'none' | 'quest' | 'questDone') {
    this.questMarker = m;
    this.marker.visible = m !== 'none';
    if (m !== 'none') this.marker.material = bubbleMaterial(m);
  }

  /** Interrupción del jugador: se gira hacia la cámara y reacciona. */
  react(kind: 'wave' | 'happy' | 'dance' | 'talk', towards?: THREE.Vector3) {
    if (this.state === 'inside' || this.state === 'away' || this.state === 'leaving') return;
    this.path = [];
    this.state = kind === 'talk' ? 'chat' : kind;
    this.timer = kind === 'talk' ? 999 : kind === 'dance' ? 4 : 2.2;
    this.faceTarget = towards ? towards.clone() : null;
  }

  release() {
    if (this.state === 'chat' && !this.chatPartner) { this.state = 'idle'; this.timer = 1; }
  }

  sendAway(seconds: number, city: string) {
    this.data.away = { city, until: Date.now() + seconds * 1000 };
    this.intent = 'leave';
    this.goTo(Math.round(Math.random() * 13), -3);
  }

  /** Camina hasta una celda (se resuelve el camino en el siguiente fotograma). */
  walkTo(i: number, j: number) {
    this.pendingTarget = [i, j];
  }

  private goTo(i: number, j: number, ctx?: GoblinCtx, nav?: Nav): boolean {
    const n = nav ?? ctx?.nav;
    if (!n) { this.pendingTarget = [i, j]; return true; }
    const p = n.path(this.pos.x, this.pos.z, i, j);
    if (!p || !p.length) return false;
    this.path = p.map(([x, z]) => [x + (Math.random() - 0.5) * 0.35, z + (Math.random() - 0.5) * 0.35]);
    this.state = 'walk';
    return true;
  }
  private pendingTarget: [number, number] | null = null;

  private decide(ctx: GoblinCtx) {
    const d = this.data;
    const v = ctx.village;
    this.targetUid = null;
    // Noche: a dormir
    if (v.night > 0.65 && d.homeId && v.buildings.has(d.homeId)) {
      const home = v.buildings.get(d.homeId)!;
      const [di, dj] = v.doorOf(home.data);
      if (this.goTo(di, dj, ctx)) { this.intent = 'sleep'; this.targetUid = d.homeId; return; }
    }
    if (v.night > 0.65 && !d.homeId && Math.random() < 0.3) { this.say('sad'); }
    // Hambre
    if (d.hunger < 0.35) {
      const food = ctx.findNearest(['taberna', 'huerto', 'molino', 'mercado'], this.pos);
      if (food) {
        const [di, dj] = v.doorOf(food.data);
        if (this.goTo(di, dj, ctx)) { this.intent = 'eat'; this.targetUid = food.data.uid; return; }
      }
    }
    // Trabajo de día
    if (d.jobId && v.buildings.has(d.jobId) && v.night < 0.4 && Math.random() < 0.55) {
      const job = v.buildings.get(d.jobId)!;
      const [di, dj] = v.doorOf(job.data);
      if (this.goTo(di, dj, ctx)) { this.intent = 'work'; this.targetUid = d.jobId; return; }
    }
    // Charlar con alguien cercano
    if (Math.random() < 0.25) {
      const near = ctx.others.find((o) => o !== this && o.state === 'idle' && o.pos.distanceTo(this.pos) < 2.5);
      if (near) {
        this.chatPartner = near;
        near.chatPartner = this;
        this.state = near.state = 'chat';
        this.timer = near.timer = 3 + Math.random() * 3;
        this.faceTarget = near.pos.clone();
        near.faceTarget = this.pos.clone();
        this.say(Math.random() < 0.5 ? 'talk' : 'note', 2);
        return;
      }
    }
    // Baile en la taberna al atardecer
    if (v.night > 0.3 && v.night < 0.7 && Math.random() < 0.3) {
      const tav = ctx.findNearest(['taberna'], this.pos);
      if (tav) {
        const [di, dj] = v.doorOf(tav.data);
        if (this.goTo(di, dj + 0, ctx)) { this.intent = 'dance'; return; }
      }
    }
    // Pasear
    const r = ctx.nav.randomWalkable(Math.random);
    if (r && this.goTo(r[0], r[1], ctx)) { this.intent = 'wander'; return; }
    this.state = 'idle';
    this.timer = 2 + Math.random() * 3;
  }

  private arrive(ctx: GoblinCtx) {
    const v = ctx.village;
    const face = (uid: string | null) => {
      const b = uid ? v.buildings.get(uid) : null;
      if (b) this.faceTarget = b.group.position.clone();
    };
    switch (this.intent) {
      case 'sleep':
        this.state = 'inside';
        this.model.root.visible = false;
        this.timer = 6;
        break;
      case 'eat':
        face(this.targetUid);
        if (ctx.tryEat(this)) { this.say('food'); this.state = 'happy'; this.timer = 1.5; }
        else { this.say('sad'); this.state = 'sad'; this.timer = 2.5; }
        break;
      case 'work':
        face(this.targetUid);
        this.state = 'work';
        this.timer = 6 + Math.random() * 8;
        if (Math.random() < 0.3) this.say('hammer', 2);
        break;
      case 'dance':
        this.state = 'dance';
        this.timer = 4 + Math.random() * 4;
        if (Math.random() < 0.5) this.say('note', 2);
        break;
      case 'leave':
        this.state = 'away';
        this.model.root.visible = false;
        break;
      default:
        this.state = 'idle';
        this.timer = 1.5 + Math.random() * 4;
    }
    this.intent = 'none';
  }

  update(dt: number, t: number, ctx: GoblinCtx) {
    const d = this.data;
    const v = ctx.village;
    // Necesidades
    d.hunger = Math.max(0, d.hunger - dt / 240);
    if (this.state === 'inside' && v.night > 0.3) d.energy = Math.min(1, d.energy + dt / 30);
    else d.energy = Math.max(0, d.energy - dt / 400);
    if (this.pendingTarget) { const [i, j] = this.pendingTarget; this.pendingTarget = null; this.goTo(i, j, ctx); }

    if (this.bubbleTime > 0) { this.bubbleTime -= dt; if (this.bubbleTime <= 0) this.bubble.visible = false; }
    if (this.marker.visible) this.marker.position.y += Math.sin(t * 3 + this.phase) * 0.003;

    if (this.paused) { this.model.animate('idle', this.phase, t); this.syncTransform(dt, v); return; }

    switch (this.state) {
      case 'away':
        if (d.away && Date.now() > d.away.until) {
          if (this.guest || !ctx.returnFromTrip(this)) return;
          this.model.root.visible = true;
          this.pos.set(Math.random() * 6 - 3, 0, 10.3);
          this.state = 'idle';
          this.timer = 0.5;
          this.say('gift', 4);
        }
        return;
      case 'inside':
        this.timer -= dt;
        if ((v.night < 0.3 || this.intent !== 'none') && this.timer <= 0) {
          this.model.root.visible = true;
          this.state = 'idle';
          this.timer = 0.5;
          if (Math.random() < 0.5) this.say('star', 1.5);
        }
        return;
      case 'walk': {
        const target = this.path[0];
        if (!target) { this.arrive(ctx); break; }
        const dx = target[0] - this.pos.x, dz = target[1] - this.pos.z;
        const dist = Math.hypot(dx, dz);
        const step = this.speed * dt;
        if (dist <= step) {
          this.pos.x = target[0];
          this.pos.z = target[1];
          this.path.shift();
        } else {
          this.pos.x += (dx / dist) * step;
          this.pos.z += (dz / dist) * step;
        }
        this.turnTowards(Math.atan2(dx, dz), dt);
        this.phase += dt * this.speed * 9;
        break;
      }
      default:
        this.timer -= dt;
        if (this.faceTarget) this.turnTowards(Math.atan2(this.faceTarget.x - this.pos.x, this.faceTarget.z - this.pos.z), dt);
        if (this.timer <= 0) {
          if (this.chatPartner) { this.chatPartner.chatPartner = null; this.chatPartner = null; }
          this.faceTarget = null;
          this.state = 'idle';
          this.decide(ctx);
        }
    }

    const anim = this.state === 'chat' ? 'talk' : this.state === 'walk' ? 'walk' : this.state;
    this.model.animate(anim, this.phase, t + this.phase);
    this.syncTransform(dt, v);
  }

  private turnTowards(target: number, dt: number) {
    let diff = target - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.heading += diff * Math.min(1, dt * 8);
  }

  private syncTransform(dt: number, v: Village) {
    this.pos.y = v.heightAt(this.pos.x, this.pos.z);
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.heading;
  }
}
