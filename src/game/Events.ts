import * as THREE from 'three';
import type { Game } from './Game';
import type { Resources } from './types';
import { GoblinModel } from '../goblins/GoblinModel';
import { STYLES, Style } from '../data/styles';
import { MeshBuilder, BOX, CYL } from '../util/geom';
import { getMaterials } from '../world/materials';
import { WeatherKind, weatherDef, WEATHERS } from '../world/Weather';
import { freeSpots } from '../minigames/types';
import { particleViewport } from '../world/Particles';
import { buildingDef } from '../data/buildings';

export type EventId = 'cofre' | 'caravana' | 'fiesta' | 'viajero';
export const EVENT_DEFS: { id: EventId; name: string; icon: string; desc: string }[] = [
  { id: 'cofre', name: 'Cofre del tesoro', icon: 'chest', desc: 'Aparece un cofre: tócalo hasta abrirlo.' },
  { id: 'caravana', name: 'Caravana mercader', icon: 'cart', desc: 'Un mercader llega con trueques por unos minutos.' },
  { id: 'fiesta', name: 'Fiesta del burgo', icon: 'party', desc: 'Todos bailan; toca el suelo para lanzar fuegos artificiales.' },
  { id: 'viajero', name: 'Duende viajero', icon: 'travel', desc: 'Un duende de paso pide quedarse a vivir.' },
];

export interface Offer { give: Partial<Resources>; get: Partial<Resources>; stars?: number; done?: boolean }

interface Visitor { kind: 'caravana' | 'viajero'; obj: THREE.Group; model: GoblinModel; from: THREE.Vector3; to: THREE.Vector3; t: number; leaving: boolean; until: number; style?: Style; spark: THREE.Object3D }

interface Spark { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color; rocket?: boolean }

const BIOME_WEATHER: Record<string, Partial<Record<WeatherKind, number>>> = {
  nevado: { sol: 2, nubes: 2, nieve: 5, niebla: 1 },
  canon: { sol: 6, nubes: 2, tormenta: 1 },
  pantano: { nubes: 2, lluvia: 3, niebla: 4, tormenta: 1, sol: 1 },
  costa: { sol: 4, nubes: 2, lluvia: 2, tormenta: 1, niebla: 1 },
  arcana: { sol: 3, nubes: 2, niebla: 2, nieve: 1, lluvia: 1 },
};

/**
 * Lo que pasa sin que nadie lo pida: el clima cambia y llegan sucesos (cofres, caravanas,
 * fiestas, viajeros). En el modo libre todo se puede lanzar a mano.
 */
export class Events {
  readonly group = new THREE.Group();
  private weatherIn = 160;
  private eventIn = 75;
  private visitors: Visitor[] = [];
  /** Segundos de fiesta que quedan. */
  fiesta = 0;
  private danceTick = 0;
  private fireworkTick = 0;
  offers: Offer[] = [];
  /** Cambio automático del clima (el modo libre lo puede fijar). */
  autoWeather = true;
  // Fuegos artificiales
  private sparks: Spark[] = [];
  private points: THREE.Points;
  private t = 0;

  constructor(private game: Game) {
    this.group.name = 'events';
    const MAX = 2400;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
    g.setDrawRange(0, 0);
    // Chispas con tamaño relativo al burgo (igual en maqueta y en RA) y halo suave
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      uniforms: { uViewport: particleViewport, uSize: { value: 0.42 } },
      vertexShader: /* glsl */ `
        uniform float uViewport, uSize; varying vec3 vC;
        void main(){
          vC = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float b = max(max(color.r, color.g), color.b);
          gl_PointSize = max(1.5, uSize * (0.45 + 0.55 * b) * length(modelMatrix[0].xyz) * uViewport * 0.5 * projectionMatrix[1][1] / max(-mv.z, 0.001));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vC * (a * a * 1.6 + smoothstep(0.18, 0.0, d)), 1.0);
        }`,
    }));
    this.points.frustumCulled = false;
    this.group.add(this.points);
    game.village.world.add(this.group);
    const w = (game.save.weather as WeatherKind) || 'sol';
    game.village.weather.set(w);
    game.village.weather.onStrike = () => this.strike();
  }

  get weather(): WeatherKind {
    return this.game.village.weather.kind;
  }

  setWeather(kind: WeatherKind, announce = true) {
    this.game.village.weather.set(kind);
    this.game.save.weather = kind;
    this.weatherIn = 150 + Math.random() * 170;
    if (announce) this.game.toast(`${weatherDef(kind).name}. ${weatherDef(kind).effect}`, 'info');
    this.game.emit('weather', kind);
  }

  private pickWeather(): WeatherKind {
    const w = BIOME_WEATHER[this.game.village.biome.id] ?? { sol: 4, nubes: 3, lluvia: 2, tormenta: 1, niebla: 1 };
    const cur = this.weather;
    const entries = (Object.entries(w) as [WeatherKind, number][]).filter(([k]) => k !== cur);
    let r = Math.random() * entries.reduce((s, [, v]) => s + v, 0);
    for (const [k, v] of entries) { r -= v; if (r <= 0) return k; }
    return 'sol';
  }

  /** Un rayo: a veces daña un edificio (se repara como siempre). */
  private strike() {
    const g = this.game;
    if (g.sandbox || Math.random() > 0.35) return;
    const list = g.save.buildings.filter((b) => b.type !== 'salon' && b.type !== 'farol' && !buildingDef(b.type).deco);
    const b = list[Math.floor(Math.random() * list.length)];
    if (!b) return;
    b.condition = Math.max(0.1, b.condition - 0.14);
    const pb = g.village.buildings.get(b.uid);
    if (pb) g.activities.fx.burst(pb.group.position.clone().setY(pb.group.position.y + 1.5), 0xfff4b0, 18, 3.5);
    g.toast(`¡Un rayo cayó sobre ${buildingDef(b.type).name.toLowerCase()}!`, 'warn');
    g.emit('buildings');
  }

  // ------------------------------------------------------------------ sucesos
  trigger(id: EventId): boolean {
    const g = this.game;
    switch (id) {
      case 'cofre': {
        const n = g.activities.spawnNode('cofre', Math.random() < 0.3);
        if (!n) return false;
        g.toast('¡Ha aparecido un cofre del tesoro! Tócalo varias veces para abrirlo.', 'good');
        return true;
      }
      case 'caravana':
        if (this.visitors.some((v) => v.kind === 'caravana')) return false;
        this.offers = this.makeOffers();
        this.spawnVisitor('caravana');
        g.toast('Llega una caravana mercader. Tócala para hacer trueques.', 'good');
        return true;
      case 'viajero':
        if (this.visitors.some((v) => v.kind === 'viajero')) return false;
        this.spawnVisitor('viajero');
        g.toast('Un duende viajero se acerca al burgo… tócalo.', 'info');
        return true;
      case 'fiesta':
        this.fiesta = 35;
        this.danceTick = 0;
        g.toast('¡Fiesta en el burgo! Toca el suelo para lanzar fuegos artificiales.', 'good');
        g.emit('fiesta', true);
        return true;
    }
  }

  private makeOffers(): Offer[] {
    const r = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
    const pool: Offer[] = [
      { give: { madera: r(25, 40) }, get: { oro: r(8, 14) } },
      { give: { piedra: r(20, 30) }, get: { oro: r(9, 15) } },
      { give: { comida: r(25, 40) }, get: { madera: r(30, 45) } },
      { give: { oro: r(20, 30) }, get: { cristal: r(4, 7) } },
      { give: { oro: r(12, 18) }, get: { piedra: r(30, 45) } },
      { give: { madera: r(15, 25), piedra: r(10, 15) }, get: {}, stars: 2 },
      { give: { cristal: r(3, 5) }, get: { oro: r(25, 35) } },
      { give: { oro: r(6, 10) }, get: { comida: r(30, 45) } },
    ];
    pool.sort(() => Math.random() - 0.5);
    return pool.slice(0, 3);
  }

  trade(i: number): boolean {
    const g = this.game;
    const o = this.offers[i];
    if (!o || o.done) return false;
    if (!g.canAfford(o.give)) { g.toast('No te alcanza para ese trueque.', 'warn'); return false; }
    g.pay(o.give);
    g.give(o.get);
    if (o.stars) g.activities.addStars(o.stars);
    o.done = true;
    const v = this.visitors.find((x) => x.kind === 'caravana');
    if (v) { v.model.animate('happy', 0, this.t); g.activities.fx.burst(v.obj.position.clone().setY(v.obj.position.y + 1), 0xffd760, 16, 2.4); }
    g.toast('¡Trato hecho!', 'good');
    g.emit('resources');
    return true;
  }

  /** El viajero se queda (si hay cama) o sigue su camino. */
  welcome(accept: boolean): boolean {
    const g = this.game;
    const v = this.visitors.find((x) => x.kind === 'viajero');
    if (!v) return false;
    if (accept) {
      if (!g.sandbox && g.housing() <= g.population()) { g.toast('No hay cama libre: construye o mejora una cabaña.', 'warn'); return false; }
      g.adopt(v.style!, v.obj.position.x, v.obj.position.z);
      this.removeVisitor(v);
    } else {
      v.leaving = true;
      v.t = 0;
      [v.from, v.to] = [v.obj.position.clone(), v.from];
    }
    return true;
  }

  get caravanHere() {
    return this.visitors.some((v) => v.kind === 'caravana' && !v.leaving && v.t >= 1);
  }

  travelerStyle(): Style | null {
    return this.visitors.find((v) => v.kind === 'viajero')?.style ?? null;
  }

  visitorStyle(kind: 'caravana' | 'viajero'): Style | null {
    return this.visitors.find((v) => v.kind === kind && !v.leaving)?.style ?? null;
  }

  private spawnVisitor(kind: 'caravana' | 'viajero') {
    const g = this.game;
    const to = freeSpots(g, 1, 2)[0] ?? new THREE.Vector3(0, g.village.heightAt(0, 4), 4);
    const from = new THREE.Vector3(to.x < 0 ? -11 : 11, 0, Math.min(8, to.z + 3));
    const used = new Set(g.save.goblins.map((d) => d.styleId));
    const pool = STYLES.filter((s) => !used.has(s.id));
    const style = (pool.length ? pool : STYLES)[Math.floor(Math.random() * (pool.length || STYLES.length))];
    const model = new GoblinModel({ species: style.species, skin: style.skin, outfit: { ...style.outfit }, colors: { ...style.colors }, scale: style.scale * 0.42, personality: style.personality });
    const obj = new THREE.Group();
    obj.add(model.root);
    if (kind === 'caravana') {
      const cart = this.cart();
      cart.position.set(0, 0, -0.75);
      obj.add(cart);
    } else {
      const b = new MeshBuilder();
      b.add('clothYellow', new THREE.SphereGeometry(0.5, 10, 8), 0, 0.42, -0.12, 0, 0, 0, 0.2, 0.24, 0.16);
      b.add('timber', CYL, 0.12, 0.35, 0.02, 0.3, 0, 0, 0.03, 0.75, 0.03);
      obj.add(b.build(getMaterials() as Record<string, THREE.Material>));
    }
    const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshBasicMaterial({ color: 0xffd760 }));
    spark.position.y = kind === 'caravana' ? 1.5 : 0.9;
    obj.add(spark);
    obj.traverse((o) => { o.userData.eventKind = kind; if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    obj.position.copy(from);
    this.group.add(obj);
    this.visitors.push({ kind, obj, model, from, to, t: 0, leaving: false, until: this.t + (kind === 'caravana' ? 170 : 120), style, spark });
  }

  private cart(): THREE.Group {
    const b = new MeshBuilder();
    b.box('planks', 0.7, 0.32, 1.0, 0, 0.42, 0, 0, 0.6);
    for (const s of [-1, 1]) for (const z of [-0.32, 0.32]) b.add('timber', CYL, s * 0.4, 0.2, z, 0, 0, Math.PI / 2, 0.4, 0.06, 0.4);
    b.add('clothWhite', new THREE.CylinderGeometry(0.5, 0.5, 1, 14, 1, true, -Math.PI / 2, Math.PI), 0, 0.6, 0, Math.PI / 2, 0, 0, 0.78, 0.95, 0.7);
    b.box('clothRed', 0.2, 0.18, 0.2, 0.1, 0.66, 0.3, 0.3);
    b.box('clothYellow', 0.22, 0.16, 0.2, -0.12, 0.65, 0.25, -0.2);
    b.box('timber', 0.05, 0.05, 0.8, 0.2, 0.32, 0.8);
    b.box('timber', 0.05, 0.05, 0.8, -0.2, 0.32, 0.8);
    const g = new THREE.Group();
    g.add(b.build(getMaterials() as Record<string, THREE.Material>));
    return g;
  }

  private removeVisitor(v: Visitor) {
    this.group.remove(v.obj);
    v.obj.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.visitors.splice(this.visitors.indexOf(v), 1);
    this.game.emit('visitors');
  }

  /** Toque sobre una caravana o un viajero. */
  tapVisitor(r: THREE.Raycaster): boolean {
    const hit = r.intersectObjects(this.visitors.map((v) => v.obj), true)[0];
    if (hit) {
      const kind = hit.object.userData.eventKind as 'caravana' | 'viajero';
      const v = this.visitors.find((x) => x.kind === kind);
      if (v && !v.leaving) { v.model.animate('wave', 0, this.t); this.game.emit(kind === 'caravana' ? 'open-caravan' : 'open-traveler'); return true; }
    }
    return false;
  }

  /** En fiesta, un toque en el suelo lanza un cohete. */
  tapGround(r: THREE.Raycaster): boolean {
    if (this.fiesta <= 0) return false;
    const p = this.game.village.groundPoint(r.ray);
    if (!p) return false;
    p.y = this.game.village.heightAt(p.x, p.z);
    this.rocket(p);
    return true;
  }

  // ------------------------------------------------------------------ fuegos artificiales
  rocket(from: THREE.Vector3) {
    const c = new THREE.Color().setHSL(Math.random(), 0.9, 0.6);
    this.sparks.push({ p: from.clone().setY(from.y + 0.2), v: new THREE.Vector3((Math.random() - 0.5) * 0.6, 5.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.6), life: 0, max: 0.6 + Math.random() * 0.25, c, rocket: true });
  }

  private explode(at: THREE.Vector3, c: THREE.Color) {
    const n = 130;
    const c2 = c.clone().offsetHSL(0.15, 0, 0.1);
    for (let i = 0; i < n && this.sparks.length < 2300; i++) {
      const d = new THREE.Vector3().randomDirection().multiplyScalar(1.6 + Math.random() * 1.2);
      this.sparks.push({ p: at.clone(), v: d, life: 0, max: 1.1 + Math.random() * 0.8, c: Math.random() < 0.3 ? c2 : c });
    }
    this.game.village.weather.flash = Math.max(this.game.village.weather.flash, 0.12);
  }

  // ------------------------------------------------------------------ bucle
  update(dt: number) {
    this.t += dt;
    const g = this.game;
    // Clima automático
    if (this.autoWeather) {
      this.weatherIn -= dt;
      if (this.weatherIn <= 0) this.setWeather(this.pickWeather());
    }
    // Sucesos al azar (no en mitad de un minijuego)
    if (!g.sandbox && !g.activities.active) {
      this.eventIn -= dt;
      if (this.eventIn <= 0) {
        this.eventIn = 110 + Math.random() * 120;
        const can: EventId[] = ['cofre', 'cofre', 'caravana', 'viajero'];
        if (g.avgMood() > 0.6 && g.save.buildings.some((b) => b.type === 'taberna')) can.push('fiesta');
        this.trigger(can[Math.floor(Math.random() * can.length)]);
      }
    }
    // Visitantes que llegan, esperan y se van
    for (const v of [...this.visitors]) {
      const dur = 7;
      if (v.t < 1) {
        v.t = Math.min(1, v.t + dt / dur);
        const p = v.from.clone().lerp(v.to, v.t);
        p.y = g.village.heightAt(p.x, p.z);
        const dx = v.to.x - v.from.x, dz = v.to.z - v.from.z;
        v.obj.rotation.y = Math.atan2(dx, dz);
        v.obj.position.copy(p);
        v.model.animate('walk', this.t * 7, this.t);
        if (v.t >= 1 && v.leaving) { this.removeVisitor(v); continue; }
      } else {
        v.model.animate(v.kind === 'caravana' ? 'talk' : 'idle', 0, this.t);
        if (this.t > v.until) {
          v.leaving = true;
          v.t = 0;
          [v.from, v.to] = [v.obj.position.clone(), v.from];
          if (v.kind === 'viajero') g.toast('El duende viajero siguió su camino.', 'info');
        }
      }
      v.spark.rotation.y = this.t * 2.5;
      v.spark.visible = !v.leaving;
    }
    // Fiesta
    if (this.fiesta > 0) {
      this.fiesta -= dt;
      this.danceTick -= dt;
      if (this.danceTick <= 0) {
        this.danceTick = 3.6;
        for (const gb of g.goblins) if (!gb.guest) gb.react(Math.random() < 0.8 ? 'dance' : 'happy');
      }
      this.fireworkTick -= dt;
      if (this.fireworkTick <= 0) {
        this.fireworkTick = 0.5 + Math.random() * 0.7;
        const spot = freeSpots(g, 1, 0)[0];
        if (spot) this.rocket(spot);
      }
      if (this.fiesta <= 0) {
        for (const d of g.save.goblins) d.mood = Math.min(1, d.mood + 0.15);
        g.activities.addStars(1);
        g.toast('¡Qué fiesta! Todos están de mejor ánimo (+1 estrella).', 'good');
        g.emit('fiesta', false);
      }
    }
    // Chispas
    const grav = -4.5;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.rocket) {
        s.p.addScaledVector(s.v, dt);
        s.v.y += grav * 0.4 * dt;
        if (s.life >= s.max) { this.explode(s.p, s.c); this.sparks.splice(i, 1); }
        else if (this.sparks.length < 2300) this.sparks.push({ p: s.p.clone(), v: new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.5, (Math.random() - 0.5) * 0.3), life: 0, max: 0.35, c: new THREE.Color(1, 0.8, 0.5) });
        continue;
      }
      s.v.y += grav * 0.25 * dt;
      s.v.multiplyScalar(1 - dt * 1.4);
      s.p.addScaledVector(s.v, dt);
      if (s.life >= s.max) this.sparks.splice(i, 1);
    }
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const col = this.points.geometry.attributes.color as THREE.BufferAttribute;
    const n = Math.min(this.sparks.length, pos.count);
    for (let i = 0; i < n; i++) {
      const s = this.sparks[i];
      const k = 1 - s.life / s.max;
      const tw = s.rocket ? 1 : k * (0.6 + 0.4 * Math.sin(s.life * 40 + i));
      pos.setXYZ(i, s.p.x, s.p.y, s.p.z);
      col.setXYZ(i, s.c.r * tw, s.c.g * tw, s.c.b * tw);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.points.geometry.setDrawRange(0, n);
  }

  /** Para la interfaz: qué hay ahora mismo. */
  status(): { weather: string; icon: string; effect: string; fiesta: number; caravan: boolean; traveler: boolean } {
    const d = weatherDef(this.weather);
    return { weather: d.name, icon: d.icon, effect: d.effect, fiesta: Math.max(0, this.fiesta), caravan: this.caravanHere, traveler: this.visitors.some((v) => v.kind === 'viajero' && !v.leaving) };
  }

  static readonly WEATHERS = WEATHERS;
}
