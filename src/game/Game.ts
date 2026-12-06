import * as THREE from 'three';
import { PlaceMode } from './types';
import { SaveData, Resources, ResKey, RES_KEYS, GoblinData, BuildingData } from './types';
import { writeSave, uid, goblinFromStyle } from './Save';
import { Village, PlacedBuilding } from '../world/Village';
import { Goblin, GoblinCtx } from '../goblins/Goblin';
import { Nav } from '../goblins/Nav';
import { Physics, PropKind } from '../physics/Physics';
import { BUILDINGS, buildingDef, costFor, EXPANSION_COST, EXPANSION_SALON } from '../data/buildings';
import { Events } from './Events';
import type { Style } from '../data/styles';
import { HAMLET_COST, HAMLET_SALON, HAMLET_MAX_LEVEL, hamletKind, hamletName, hamletSlot } from '../data/hamlets';
import { QUESTS, questById } from '../data/quests';
import { STYLES } from '../data/styles';
import { Slot, garment } from '../data/wardrobe';
import { GREETINGS, MOODS, ABOUT_OTHERS, WARDROBE_LINES, RENAME_LINES, fill } from '../data/dialogues';
import { NEIGHBORS } from '../data/neighbors';
import { SPECIES } from '../data/species';
import { Personality, PERSONALITY_NAMES } from '../data/styles';
import { WARDROBE } from '../data/wardrobe';
import { cloud, cloudError, CloudVisitor, de } from '../net/cloud';
import { MAX_EXPANSIONS, worldToCell } from '../world/layout';
import { Rng } from '../util/random';
import { Activities } from './Activities';

export interface Choice { label: string; action?: () => void; primary?: boolean }
export interface Dialogue { goblinId: string; name: string; text: string; choices: Choice[] }
/** Destino de un viaje: el burgo real de otro jugador o uno de los burgos de cuento. */
export interface TripDest { kind: 'cloud' | 'tale'; id: string; name: string; ruler: string; hasMarket?: boolean }

const SEEN_KEY = 'walktown.seenVisits';
const cargoText = (c?: Partial<Resources>) => Object.entries(c ?? {}).filter(([, n]) => n).map(([k, n]) => `${n} de ${k}`).join(', ');

export type Selection = { kind: 'goblin'; id: string } | { kind: 'building'; id: string } | null;

type Handler = (payload?: any) => void;

const LEVEL_MULT = [0, 1, 1.8, 2.6, 3.4];

/** Lógica del juego: economía, población, misiones, interacción. Independiente de la vista (AR o maqueta). */
export class Game {
  readonly village: Village;
  readonly nav: Nav;
  readonly goblins: Goblin[] = [];
  readonly physics: Physics;
  readonly activities: Activities;
  selection: Selection = null;
  buildType: string | null = null;
  private handlers = new Map<string, Handler[]>();
  private tick = 0;
  private saveTimer = 0;
  private arrivalTimer = 30;
  private questTimer = 4;
  private ring: THREE.Mesh;
  private ctx: GoblinCtx;
  private elapsed = 0;
  /** Reloj real (no tiempo de juego): la red no debe depender de los fps. */
  netAt = performance.now() + 5000;
  private collecting = new Set<string>();
  private warnedOffline = false;
  readonly events: Events;
  readonly rng = new Rng((Math.random() * 1e9) | 0);
  cameraLocal = new THREE.Vector3(0, 6, 20);

  constructor(public save: SaveData) {
    this.village = new Village(save);
    this.nav = new Nav(this.village);
    this.physics = new Physics();
    this.physics.setTerrain(this.village.terrain);
    this.village.world.add(this.physics.group);
    for (const g of save.goblins) this.spawnGoblin(g);
    for (const b of this.village.buildings.values()) this.spawnProps(b);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, depthWrite: false }));
    this.ring.visible = false;
    this.ring.renderOrder = 4;
    this.village.world.add(this.ring);
    this.ctx = {
      village: this.village,
      nav: this.nav,
      others: this.goblins,
      findNearest: (types, from) => this.findNearest(types, from),
      tryEat: (g) => this.tryEat(g),
      returnFromTrip: (g) => this.returnFromTrip(g),
    };
    this.activities = new Activities(this);
    this.events = new Events(this);
    if (this.sandbox) this.fillSandbox();
    this.applyOfflineProgress();
    this.assignRoles();
    this.refreshQuestMarkers();
  }

  // ------------------------------------------------------------- eventos
  /** Cambia pared/piso: el recorte de la repisa cambia por dónde pueden caminar los duendes. */
  setPlaceMode(mode: PlaceMode, ar: boolean) {
    this.village.setMode(mode, ar);
    this.nav.rebuild();
  }

  on(evt: string, fn: Handler) {
    if (!this.handlers.has(evt)) this.handlers.set(evt, []);
    this.handlers.get(evt)!.push(fn);
  }
  emit(evt: string, payload?: any) {
    for (const fn of this.handlers.get(evt) ?? []) fn(payload);
  }
  toast(text: string, kind: 'info' | 'good' | 'warn' = 'info') {
    this.emit('toast', { text, kind });
  }

  // ------------------------------------------------------------ recursos
  canAfford(cost: Partial<Resources>) {
    if (this.sandbox) return true;
    return Object.entries(cost).every(([k, v]) => this.save.resources[k as ResKey] >= (v ?? 0));
  }
  pay(cost: Partial<Resources>) {
    if (this.sandbox) return;
    for (const [k, v] of Object.entries(cost)) this.save.resources[k as ResKey] -= v ?? 0;
    this.emit('resources');
  }
  give(r: Partial<Resources>) {
    for (const [k, v] of Object.entries(r)) this.save.resources[k as ResKey] += v ?? 0;
    this.emit('resources');
  }

  /** Modo libre: recursos infinitos y todo desbloqueado. */
  /** Acciones en lote (modo libre): sin mover la cámara. */
  quiet = false;

  get sandbox() {
    return !!this.save.sandbox;
  }

  fillSandbox() {
    for (const k of RES_KEYS) this.save.resources[k] = 99999;
    this.save.stars = 9999;
  }

  /** Un duende de paso se queda a vivir. */
  adopt(style: Style, x: number, z: number) {
    const d = goblinFromStyle(style);
    this.save.goblins.push(d);
    const g = this.spawnGoblin(d, x, z);
    g.say('heart', 3);
    g.react('happy');
    this.assignRoles();
    this.activities.fx.burst(g.pos.clone().setY(g.pos.y + 0.6), 0xffd0e0, 18, 2.5);
    this.toast(`¡${d.name} se queda a vivir en el burgo!`, 'good');
    this.emit('goblins');
    this.persist();
    return g;
  }

  get salonLevel() {
    return this.save.buildings.find((b) => b.type === 'salon')?.level ?? 1;
  }
  housing() {
    return this.save.buildings.filter((b) => b.type === 'cabana').reduce((s, b) => s + 1 + b.level, 0);
  }
  population() {
    return this.save.goblins.length;
  }
  avgMood() {
    const g = this.save.goblins;
    return g.length ? g.reduce((s, x) => s + x.mood, 0) / g.length : 0;
  }

  productionPerMin(): Resources {
    const out: Resources = { madera: 0, piedra: 0, comida: 0, oro: 0, cristal: 0 };
    const tools = 1 + 0.1 * this.save.buildings.filter((b) => b.type === 'herreria').reduce((s, b) => s + b.level, 0);
    const mood = 0.6 + this.avgMood() * 0.6;
    for (const b of this.save.buildings) {
      const def = buildingDef(b.type);
      if (!def.produce) continue;
      const worker = def.workers ? (this.save.goblins.some((g) => g.jobId === b.uid && !g.away) ? 1 : 0.35) : 1;
      const cond = b.condition < 0.25 ? 0.25 : b.condition < 0.5 ? 0.6 : 1;
      for (const [k, v] of Object.entries(def.produce)) out[k as ResKey] += (v as number) * LEVEL_MULT[b.level] * worker * cond * mood * tools;
    }
    for (const h of this.save.hamlets ?? []) for (const [k, v] of Object.entries(hamletKind(h.kind).produce)) out[k as ResKey] += (v as number) * LEVEL_MULT[h.level] * mood;
    // El clima también cuenta
    const wx = this.village.weather.kind;
    if (wx === 'lluvia' || wx === 'tormenta') {
      for (const b of this.save.buildings) if (b.type === 'huerto' || b.type === 'molino') for (const [k, v] of Object.entries(buildingDef(b.type).produce ?? {})) out[k as ResKey] += (v as number) * LEVEL_MULT[b.level] * 0.4 * mood;
    }
    if (wx === 'nieve') { out.comida *= 0.85; out.cristal *= 1.3; }
    return out;
  }

  private applyOfflineProgress() {
    const away = Math.min((Date.now() - this.save.lastSeen) / 60000, 120);
    if (away < 2) return;
    const p = this.productionPerMin();
    const gained: Partial<Resources> = {};
    for (const k of RES_KEYS) gained[k] = Math.floor(p[k] * away * 0.5);
    this.give(gained);
    setTimeout(() => this.toast(`Mientras no estabas, el burgo produjo: ${RES_KEYS.filter((k) => gained[k]).map((k) => `${gained[k]} de ${k}`).join(', ') || 'poca cosa'}.`, 'good'), 1500);
  }

  // ------------------------------------------------------------- duendes
  spawnGoblin(d: GoblinData, x?: number, z?: number) {
    const start = x !== undefined ? [x, z!] : (() => {
      const c = this.nav.randomWalkable(Math.random) ?? [6, 0];
      return this.nav.cellToWorld(c[0], c[1]);
    })();
    const g = new Goblin(d, start[0], start[1]);
    this.goblins.push(g);
    this.village.world.add(g.model.root);
    return g;
  }

  goblin(id: string) {
    return this.goblins.find((g) => g.id === id);
  }

  private assignRoles() {
    const gs = this.save.goblins;
    const exists = (uid?: string) => !!uid && this.village.buildings.has(uid);
    // Casas
    const cap = new Map<string, number>();
    for (const b of this.save.buildings) if (b.type === 'cabana') cap.set(b.uid, 1 + b.level);
    for (const g of gs) if (exists(g.homeId) && cap.get(g.homeId!)! > 0) cap.set(g.homeId!, cap.get(g.homeId!)! - 1); else g.homeId = undefined;
    for (const g of gs) if (!g.homeId) for (const [u, c] of cap) if (c > 0) { g.homeId = u; cap.set(u, c - 1); break; }
    // Trabajos
    const jobs = this.save.buildings.filter((b) => buildingDef(b.type).workers);
    for (const g of gs) if (g.jobId && !exists(g.jobId)) g.jobId = undefined;
    for (const j of jobs) if (!gs.some((g) => g.jobId === j.uid)) {
      const free = gs.find((g) => !g.jobId);
      if (free) free.jobId = j.uid;
    }
  }

  private findNearest(types: string[], from: THREE.Vector3): PlacedBuilding | null {
    let best: PlacedBuilding | null = null, bd = Infinity;
    for (const b of this.village.buildings.values()) {
      if (!types.includes(b.data.type)) continue;
      const d = b.group.position.distanceToSquared(from);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  private tryEat(g: Goblin) {
    if (g.guest) { g.data.hunger = 1; return true; } // los visitantes traen su merienda
    if (this.save.resources.comida >= 3) {
      this.save.resources.comida -= 3;
      g.data.hunger = 1;
      this.emit('resources');
      return true;
    }
    g.data.mood = Math.max(0, g.data.mood - 0.1);
    return false;
  }

  // ---------------------------------------------------------- edificios
  startBuild(type: string | null) {
    this.buildType = type;
    this.village.setGhost(type);
    this.village.showGrid(!!type);
    this.emit('buildmode', type);
  }

  /** Intenta construir el tipo seleccionado en la celda (i,j). */
  build(type: string, i: number, j: number): boolean {
    const def = buildingDef(type);
    if (def.requires && this.salonLevel < def.requires && !this.sandbox) { this.toast(`Necesitas el Salón del Burgo a nivel ${def.requires}.`, 'warn'); return false; }
    if (type === 'salon') { this.toast('Solo puede haber un Salón del Burgo.', 'warn'); return false; }
    if (!this.village.canPlace(type, i, j)) { this.toast('No cabe ahí. Busca un sitio libre dentro de la cuerda.', 'warn'); return false; }
    const cost = costFor(def, 1);
    if (!this.canAfford(cost)) { this.toast('Faltan recursos para construir eso.', 'warn'); return false; }
    this.pay(cost);
    const data: BuildingData = { uid: uid('b'), type, i, j, level: 1, condition: 1 };
    this.save.buildings.push(data);
    const pb = this.village.addBuilding(data, true);
    this.nav.rebuild();
    this.spawnProps(pb);
    this.assignRoles();
    this.toast(`¡${def.name} construida!`, 'good');
    this.cheer(pb.group.position);
    this.emit('buildings');
    return true;
  }

  upgrade(uidB: string) {
    const b = this.save.buildings.find((x) => x.uid === uidB);
    if (!b) return;
    const def = buildingDef(b.type);
    if (b.level >= def.maxLevel) return this.toast('Ya está al máximo.', 'info');
    if (b.type !== 'salon' && b.level >= this.salonLevel + 1) return this.toast('Mejora primero el Salón del Burgo.', 'warn');
    const cost = costFor(def, b.level + 1);
    if (!this.canAfford(cost)) return this.toast('Faltan recursos para mejorar.', 'warn');
    this.pay(cost);
    b.level++;
    b.condition = 1;
    this.save.stats.upgrades++;
    this.village.rebuildBuilding(uidB);
    this.assignRoles();
    this.toast(`${def.name} mejorada a nivel ${b.level}.`, 'good');
    this.cheer(this.village.buildings.get(uidB)!.group.position);
    this.emit('buildings');
  }

  repairCost(b: BuildingData): Partial<Resources> {
    const c = costFor(buildingDef(b.type), b.level);
    const k = (1 - b.condition) * 0.4;
    const out: Partial<Resources> = {};
    for (const [r, v] of Object.entries(c)) if (r === 'madera' || r === 'piedra') out[r as ResKey] = Math.max(1, Math.ceil((v as number) * k));
    return out;
  }

  repair(uidB: string) {
    const b = this.save.buildings.find((x) => x.uid === uidB);
    if (!b || b.condition > 0.98) return;
    const cost = this.repairCost(b);
    if (!this.canAfford(cost)) return this.toast('Faltan madera o piedra para reparar.', 'warn');
    this.pay(cost);
    b.condition = 1;
    this.save.stats.repaired++;
    this.toast('Reparado como nuevo.', 'good');
    this.emit('buildings');
  }

  demolish(uidB: string) {
    const idx = this.save.buildings.findIndex((x) => x.uid === uidB);
    if (idx < 0) return;
    const b = this.save.buildings[idx];
    if (b.type === 'salon') return this.toast('El Salón del Burgo no se puede derribar.', 'warn');
    const refund: Partial<Resources> = {};
    for (const [r, v] of Object.entries(costFor(buildingDef(b.type), 1))) refund[r as ResKey] = Math.floor((v as number) * 0.5);
    this.give(refund);
    this.save.buildings.splice(idx, 1);
    delete this.activities.save.skins[uidB];
    this.village.removeBuilding(uidB);
    this.nav.rebuild();
    this.assignRoles();
    this.select(null);
    this.emit('buildings');
  }

  // ---------------------------------------------------------- aldeas vecinas
  foundHamlet(slot: string, kind: string) {
    const list = (this.save.hamlets ??= []);
    if (list.some((h) => h.slot === slot)) return;
    const need = HAMLET_SALON(list.length);
    if (this.salonLevel < need && !this.sandbox) return this.toast(`Mejora el Salón del Burgo a nivel ${need} para anclar otra aldea.`, 'warn');
    const cost = HAMLET_COST(list.length, 1);
    if (!this.canAfford(cost)) return this.toast('Faltan recursos para fundar la aldea.', 'warn');
    this.pay(cost);
    const taken = new Set(list.map((h) => h.name));
    let seed = Math.floor(Math.random() * 1000), name = hamletName(seed);
    while (taken.has(name) || name === this.save.cityName) name = hamletName(++seed);
    list.push({ slot, kind, name, level: 1 });
    this.village.setHamlets(list);
    this.toast(`¡${name} se ancla ${hamletSlot(slot).label.toLowerCase()} del burgo! Ya hay puente.`, 'good');
    for (const g of this.goblins) g.react('happy');
    this.emit('hamlets', slot);
    this.persist();
  }

  upgradeHamlet(slot: string) {
    const h = (this.save.hamlets ?? []).find((x) => x.slot === slot);
    if (!h || h.level >= HAMLET_MAX_LEVEL) return;
    const cost = HAMLET_COST(this.save.hamlets!.indexOf(h), h.level + 1);
    if (!this.canAfford(cost)) return this.toast('Faltan recursos para hacer crecer la aldea.', 'warn');
    this.pay(cost);
    h.level++;
    this.village.setHamlets(this.save.hamlets!);
    this.toast(`${h.name} crece: nivel ${h.level}.`, 'good');
    this.emit('hamlets', slot);
    this.persist();
  }

  expansionCost() {
    return EXPANSION_COST(this.save.expansions);
  }

  expand() {
    if (this.save.expansions >= MAX_EXPANSIONS) return this.toast('El burgo ya llegó al fondo de la pared.', 'info');
    const need = EXPANSION_SALON(this.save.expansions);
    if (this.salonLevel < need && !this.sandbox) return this.toast(`Mejora el Salón del Burgo a nivel ${need} para expandir.`, 'warn');
    const cost = this.expansionCost();
    if (!this.canAfford(cost)) return this.toast('Faltan recursos para excavar más profundo.', 'warn');
    this.pay(cost);
    this.save.expansions++;
    this.village.expand(this.save.expansions);
    this.physics.setTerrain(this.village.terrain);
    this.nav.rebuild();
    this.toast('¡El burgo se adentra más en la pared!', 'good');
    for (const g of this.goblins) g.react('happy');
    this.emit('buildings');
  }

  private spawnProps(pb: PlacedBuilding) {
    const kinds: Record<string, PropKind[]> = {
      taberna: ['barrel', 'barrel', 'crate'], huerto: ['pumpkin', 'pumpkin', 'hay'], lenador: ['log', 'log'],
      mercado: ['crate', 'crate', 'pumpkin'], cabana: ['crate'], herreria: ['barrel'], molino: ['hay', 'hay'], cantera: ['crate'],
    };
    const list = kinds[pb.data.type];
    if (!list) return;
    const [w, d] = pb.def.size;
    list.forEach((k, n) => {
      const x = pb.group.position.x + (n % 2 ? 1 : -1) * (w / 2 + 0.25) + this.rng.range(-0.15, 0.15);
      const z = pb.group.position.z + d / 2 - 0.2 - n * 0.3;
      this.physics.spawn(k, x, this.village.heightAt(x, z) + 0.5 + n * 0.3, z);
    });
  }

  private cheer(at: THREE.Vector3) {
    for (const g of this.goblins) if (g.pos.distanceTo(at) < 5) { g.react('happy'); if (Math.random() < 0.5) g.say('star', 2); }
  }

  // -------------------------------------------------------------- misiones
  private refreshQuestMarkers() {
    for (const g of this.goblins) {
      if (g.guest) continue;
      const q = this.save.quests.find((x) => x.giver === g.id && x.status !== 'done');
      const r = this.activities.requestOf(g.id);
      if (!q && r) { const [p, t] = this.activities.reqProgress(r); g.setQuestMarker(p >= t ? 'questDone' : 'quest'); continue; }
      if (!q) g.setQuestMarker('none');
      else if (q.status === 'offered') g.setQuestMarker('quest');
      else g.setQuestMarker(questById(q.id).progress(this.save)[0] >= questById(q.id).progress(this.save)[1] ? 'questDone' : 'none');
    }
  }

  private offerQuests() {
    const open = this.save.quests.filter((q) => q.status !== 'done');
    if (open.length >= 3) return;
    const next = QUESTS.find((q) => !this.save.questsDone.includes(q.id) && !open.some((o) => o.id === q.id) && (q.requires ?? []).every((r) => this.save.questsDone.includes(r)));
    if (!next) return;
    const busy = new Set(open.map((o) => o.giver));
    const free = this.goblins.filter((g) => !busy.has(g.id) && !g.data.away && !g.guest);
    if (!free.length) return;
    const giver = free[Math.floor(Math.random() * free.length)];
    this.save.quests.push({ id: next.id, giver: giver.id, status: 'offered' });
    this.refreshQuestMarkers();
    this.emit('quests');
  }

  acceptQuest(id: string) {
    const q = this.save.quests.find((x) => x.id === id);
    if (!q) return;
    q.status = 'active';
    this.toast(`Misión aceptada: ${questById(id).title}`, 'info');
    this.refreshQuestMarkers();
    this.emit('quests');
  }

  claimQuest(id: string) {
    const q = this.save.quests.find((x) => x.id === id);
    if (!q) return;
    const def = questById(id);
    const [p, t] = def.progress(this.save);
    if (p < t) return;
    q.status = 'done';
    this.save.questsDone.push(id);
    this.save.quests = this.save.quests.filter((x) => x.status !== 'done');
    this.give(def.reward);
    this.activities.addStars(1);
    const giver = this.goblin(q.giver);
    if (giver) { giver.data.friendship = Math.min(1, giver.data.friendship + 0.2); giver.react('happy'); giver.say('heart', 3); }
    this.toast(`¡Misión cumplida! ${def.title} (+1 estrella)`, 'good');
    this.refreshQuestMarkers();
    this.emit('quests');
  }

  // -------------------------------------------------------------- charla
  talk(id: string): Dialogue {
    const g = this.goblin(id)!;
    const d = g.data;
    if (g.guest) return this.guestTalk(g);
    this.save.stats.talks++;
    d.friendship = Math.min(1, d.friendship + 0.02);
    d.mood = Math.min(1, d.mood + 0.03);
    g.react('talk', this.cameraLocal);
    const others = this.save.goblins.filter((o) => o.id !== id);
    const vars = { city: this.save.cityName, name: d.name.split(' ')[0], other: others.length ? others[Math.floor(Math.random() * others.length)].name.split(' ')[0] : 'nadie' };
    const close: Choice = { label: 'Hasta luego', action: () => g.release() };
    const q = this.save.quests.find((x) => x.giver === id && x.status !== 'done');
    if (q) {
      const def = questById(q.id);
      const [p, t] = def.progress(this.save);
      if (q.status === 'offered') return { goblinId: id, name: d.name, text: def.intro, choices: [{ label: `Aceptar: ${def.goal}`, primary: true, action: () => { this.acceptQuest(q.id); g.say('heart'); g.release(); } }, { label: 'Ahora no', action: () => g.release() }] };
      if (p >= t) return { goblinId: id, name: d.name, text: def.thanks, choices: [{ label: 'Recibir recompensa', primary: true, action: () => { this.claimQuest(q.id); g.release(); } }] };
      return { goblinId: id, name: d.name, text: `¿Cómo va lo nuestro? ${def.goal}: llevamos ${Math.min(p, t)} de ${t}.`, choices: [close] };
    }
    const r = this.activities.requestOf(id);
    if (r) {
      const a = this.activities;
      const def = a.reqDef(r);
      const [p, t] = a.reqProgress(r);
      if (p >= t) return { goblinId: id, name: d.name, text: def.give ? `${a.reqText(r, 'ask')}` : def.thanks, choices: [{ label: def.give ? `Dar ${t} de ${def.give}` : 'Recibir estrellas', primary: true, action: () => { a.completeRequest(r.id); g.release(); } }, close] };
      const choices: Choice[] = [];
      if (def.play) choices.push({ label: 'Ayudar ahora', primary: true, action: () => { g.release(); a.start(def.play!); } });
      choices.push({ label: 'Ahora no', action: () => g.release() }, { label: 'No puedo ayudarte', action: () => { a.dropRequest(r.id); g.release(); } });
      return { goblinId: id, name: d.name, text: p > 0 ? `${a.reqText(r, 'goal')}: llevamos ${p} de ${t}.` : a.reqText(r, 'ask'), choices };
    }
    let pool: string[];
    if (d.hunger < 0.3) pool = MOODS.hungry;
    else if (!d.homeId) pool = MOODS.homeless;
    else if (d.energy < 0.25) pool = MOODS.tired;
    else if (this.save.buildings.some((b) => b.condition < 0.45) && Math.random() < 0.5) pool = MOODS.repair;
    else if (this.village.night > 0.6 && Math.random() < 0.5) pool = MOODS.night;
    else if (Math.random() < 0.25 && others.length) pool = ABOUT_OTHERS;
    else if (d.mood > 0.8 && Math.random() < 0.3) pool = MOODS.happy;
    else pool = GREETINGS[d.personality];
    const text = fill(pool[Math.floor(Math.random() * pool.length)], vars);
    return {
      goblinId: id, name: d.name, text,
      choices: [
        { label: 'Saludar', action: () => { g.react('wave', this.cameraLocal); g.say('heart', 2); d.friendship = Math.min(1, d.friendship + 0.03); } },
        { label: '¡A bailar!', action: () => { g.react('dance'); g.say('note', 3); d.mood = Math.min(1, d.mood + 0.05); } },
        close,
      ],
    };
  }

  rename(id: string, name: string) {
    const g = this.goblin(id);
    const clean = name.trim().slice(0, 28);
    if (!g || !clean || clean === g.data.name) return;
    g.data.name = clean;
    this.save.stats.renamed++;
    g.say('heart', 2.5);
    g.react('happy');
    this.toast(fill(RENAME_LINES[Math.floor(Math.random() * RENAME_LINES.length)], { name: clean }), 'good');
    this.emit('goblins');
  }

  renameCity(name: string) {
    const clean = name.trim().slice(0, 32);
    if (!clean) return;
    this.save.cityName = clean;
    this.village.setCityName(clean);
    this.emit('city');
  }

  setGarment(id: string, slot: Slot, item: string) {
    const g = this.goblin(id);
    if (!g) return;
    const gar = garment(slot, item);
    if (gar.unlock && !this.save.questsDone.includes(gar.unlock)) return this.toast('Esa prenda se desbloquea con una misión.', 'info');
    if (!this.activities.garmentOk(slot, item)) return;
    g.data.outfit[slot] = item;
    this.save.stats.dressed++;
    g.rebuildModel();
    g.react('happy');
    if (Math.random() < 0.6) this.toast(`${g.data.name.split(' ')[0]}: «${WARDROBE_LINES[Math.floor(Math.random() * WARDROBE_LINES.length)]}»`);
    this.emit('goblins');
  }

  setDye(id: string, slot: Slot, color: number) {
    const g = this.goblin(id);
    if (!g) return;
    g.data.colors[slot] = color;
    this.save.stats.dressed++;
    g.rebuildModel();
    this.emit('goblins');
  }

  // -------------------------------------------------------------- viajes
  /** Envía a un duende de viaje. A burgos reales lleva carga para vender en su mercado. */
  async sendTrip(id: string, dest?: TripDest, cargo: Partial<Resources> = {}, note = ''): Promise<boolean> {
    const g = this.goblin(id);
    if (!g || g.data.away || g.guest) return false;
    const first = g.data.name.split(' ')[0];
    if (dest?.kind === 'cloud') {
      for (const k of Object.keys(cargo) as ResKey[]) if (!cargo[k]) delete cargo[k];
      if (!this.canAfford(cargo)) { this.toast('No tienes tanto en el almacén.', 'warn'); return false; }
      const oneWay = 60 + Math.floor(Math.random() * 40);
      try {
        await cloud.flush();
        const v = await cloud.sendVisit(dest.id, g.data, cargo, note, oneWay);
        if (g.data.away || !this.goblins.includes(g)) return false;
        this.pay(cargo);
        g.sendAway(0, dest.id);
        Object.assign(g.data.away!, { until: v.arrivesAt + oneWay * 1000, cityName: dest.name, ruler: dest.ruler, visitId: v.id, cargo });
        const mins = Math.max(1, Math.round((v.arrivesAt + oneWay * 1000 - Date.now()) / 60000));
        this.toast(`${first} parte hacia ${dest.name}, el burgo ${de(dest.ruler)}${cargoText(cargo) ? `, con ${cargoText(cargo)}` : ''}. Volverá en ~${mins} min.`, 'info');
      } catch (e) {
        this.toast(cloudError(e), 'warn');
        return false;
      }
    } else {
      const n = NEIGHBORS.find((x) => x.id === dest?.id) ?? NEIGHBORS[Math.floor(Math.random() * NEIGHBORS.length)];
      const secs = 90 + Math.floor(Math.random() * 90);
      g.sendAway(secs, n.id);
      Object.assign(g.data.away!, { cityName: n.name, ruler: n.ruler });
      this.toast(`${first} parte de viaje a ${n.name} (en ${n.ruler}). Volverá en ~${Math.round(secs / 60)} min.`, 'info');
    }
    g.say('star', 2);
    this.save.stats.visits++;
    this.select(null);
    this.emit('goblins');
    this.persist();
    return true;
  }

  /** Nombre legible del destino de un viaje en curso. */
  tripName(d: GoblinData) {
    if (d.away?.city.startsWith('expedicion')) return `expedición a ${d.away.cityName ?? 'tierras lejanas'}`;
    return d.away?.cityName ?? NEIGHBORS.find((n) => n.id === d.away?.city)?.name ?? 'tierras lejanas';
  }

  private returnFromTrip(g: Goblin): boolean {
    const a = g.data.away;
    if (!a) return true;
    const first = g.data.name.split(' ')[0];
    if (a.city.startsWith('expedicion')) {
      this.activities.expeditionReturn(g);
    } else if (a.visitId) {
      if (!a.result) {
        if (!this.collecting.has(a.visitId)) void this.collectTrip(g, a.visitId);
        return false;
      }
      const r = a.result;
      const where = `${r.burgo ?? a.cityName ?? 'el burgo vecino'}${r.ruler ? `, el burgo ${de(r.ruler)}` : ''}`;
      if (r.outcome === 'sold') {
        this.give({ oro: r.payment ?? 0 });
        this.toast(`${first} vendió ${cargoText(r.cargo)} en el mercado de ${where} y trae ${r.payment} de oro.`, 'good');
      } else {
        const back = r.cargo ?? {};
        this.give({ ...back, oro: r.payment ?? 0 });
        this.toast(cargoText(back)
          ? `En ${where} no había mercado: ${first} trae la carga de vuelta y ${r.payment} de oro de propina.`
          : `${first} volvió de ${where} encantado. Le regalaron ${r.payment} de oro.`, 'good');
      }
    } else {
      const n = NEIGHBORS.find((x) => x.id === a.city) ?? NEIGHBORS[0];
      const gift: Partial<Resources> = { oro: 8 + Math.floor(Math.random() * 15), comida: Math.floor(Math.random() * 15) };
      if (Math.random() < 0.3) gift.cristal = 1 + Math.floor(Math.random() * 2);
      this.give(gift);
      this.toast(`${first} volvió de ${n.name}: «${n.stories[Math.floor(Math.random() * n.stories.length)]}» Trae regalos.`, 'good');
    }
    g.data.away = undefined;
    g.data.mood = Math.min(1, g.data.mood + 0.2);
    this.emit('goblins');
    return true;
  }

  /** Pregunta al servidor cómo le fue al viajero. Si no hay conexión o sesión, espera en el camino. */
  private async collectTrip(g: Goblin, visitId: string) {
    this.collecting.add(visitId);
    const a = g.data.away!;
    try {
      if (!cloud.signedIn) throw new Error('offline');
      const r = await cloud.collectVisit(visitId);
      if (r.status === 'travelling') a.until = Math.max(Date.parse(r.arrives_at!), Date.now()) + 5000;
      else a.result = { outcome: r.outcome, payment: r.payment, cargo: r.cargo, burgo: r.burgo, ruler: r.ruler };
    } catch (e) {
      if (String((e as any)?.message ?? e).includes('not_found')) {
        a.result = { outcome: 'returned', payment: 3, cargo: a.cargo ?? {}, burgo: a.cityName };
      } else {
        a.until = Date.now() + 45000;
        if (!this.warnedOffline) {
          this.warnedOffline = true;
          this.toast(`${g.data.name.split(' ')[0]} espera en el camino de vuelta: ${cloud.signedIn ? 'no hay conexión.' : 'entra con tu cuenta (Burgo › Cuenta) para que regrese.'}`, 'info');
        }
      }
    } finally {
      this.collecting.delete(visitId);
    }
  }

  // ----------------------------------------------------------- visitantes
  get guestCount() { return this.goblins.filter((g) => g.guest).length; }

  /** Cada medio minuto: cobra comisiones del mercado y recibe a los viajeros de otros jugadores. */
  private async netTick() {
    if (!cloud.signedIn || !cloud.burgoId) return;
    try {
      const fees = await cloud.claimFees();
      if (fees.oro > 0) {
        this.give({ oro: fees.oro });
        this.toast(`Tu mercado cobró ${fees.oro} de oro en comisiones (${fees.visits} ${fees.visits === 1 ? 'venta' : 'ventas'} de viajeros).`, 'good');
      }
      const list = await cloud.recentVisitors(1);
      const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'));
      const now = Date.now();
      for (const v of list.reverse()) {
        const t = Date.parse(v.arrives_at);
        if (seen.has(v.id) || t > now) continue;
        seen.add(v.id);
        if (t > now - 20 * 60000 && this.guestCount < 4) this.spawnGuest(v);
      }
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-120)));
    } catch (e) {
      console.warn('Vecinos no disponibles', e);
    }
  }

  private spawnGuest(v: CloudVisitor) {
    const src = v.goblin ?? {};
    const style = STYLES.find((s) => s.id === src.styleId) ?? STYLES[0];
    const outfit = { ...style.outfit };
    const colors = { ...style.colors };
    for (const slot of Object.keys(WARDROBE) as Slot[]) {
      const id = (src.outfit as any)?.[slot];
      if (typeof id === 'string' && WARDROBE[slot].some((x) => x.id === id)) outfit[slot] = id;
      const c = (src.colors as any)?.[slot];
      if (Number.isInteger(c) && c >= 0 && c <= 0xffffff) colors[slot] = c;
    }
    const d: GoblinData = {
      id: 'guest-' + v.id,
      name: String(src.name ?? 'Forastero').slice(0, 28),
      styleId: style.id,
      species: SPECIES.some((x) => x.id === src.species) ? src.species! : style.species,
      skin: Number.isInteger(src.skin) && src.skin! >= 0 && src.skin! <= 0xffffff ? src.skin! : style.skin,
      outfit, colors,
      personality: (src.personality && src.personality in PERSONALITY_NAMES ? src.personality : style.personality) as Personality,
      scale: Math.min(1.25, Math.max(0.75, Number(src.scale) || style.scale)),
      hunger: 1, energy: 1, mood: 0.9, friendship: 0,
    };
    const g = this.spawnGoblin(d, Math.random() * 4 - 2, 10.2);
    g.guest = { from: v.from_name, ruler: v.from_ruler, note: v.guest_note, cargo: (v.cargo ?? {}) as Record<string, number>, outcome: v.outcome, leaveAt: this.elapsed + 110 };
    const market = this.findNearest(['mercado'], g.pos);
    if (market) { const [i, j] = this.village.doorOf(market.data); g.walkTo(i, j); }
    g.say(market ? 'gift' : 'star', 4);
    const first = d.name.split(' ')[0];
    this.toast(`${first} llega de ${v.from_name}, el burgo ${de(v.from_ruler)}${v.guest_note ? `: «${v.guest_note}»` : ''}${market && cargoText(v.cargo) ? ` Viene a vender ${cargoText(v.cargo)}.` : '.'}`, 'good');
    this.emit('goblins');
  }

  private guestTalk(g: Goblin): Dialogue {
    const gu = g.guest!;
    g.react('talk', this.cameraLocal);
    const first = g.data.name.split(' ')[0];
    const hasMarket = this.save.buildings.some((b) => b.type === 'mercado');
    const lines = [
      gu.note ? `Traigo un mensaje ${de(gu.ruler)}: «${gu.note}»` : `Vengo de ${gu.from}. ${gu.ruler.charAt(0).toUpperCase() + gu.ruler.slice(1)} os manda saludos.`,
      hasMarket && cargoText(gu.cargo) ? `He vendido ${cargoText(gu.cargo)} en vuestro mercado. ¡Buen trato!` : `Qué burgo tan bonito. En ${gu.from} no tenemos un${this.save.buildings.some((b) => b.type === 'fuente') ? 'a fuente' : ' cielo'} así.`,
    ];
    return {
      goblinId: g.id, name: `${g.data.name} · de ${gu.from}`, text: lines[Math.floor(Math.random() * lines.length)],
      choices: [
        { label: 'Bienvenido', primary: true, action: () => { g.react('wave', this.cameraLocal); g.say('heart', 2); } },
        { label: '¡A bailar!', action: () => { g.react('dance'); g.say('note', 3); } },
        { label: `Buen viaje, ${first}`, action: () => g.release() },
      ],
    };
  }

  private removeGoblin(g: Goblin) {
    this.village.world.remove(g.model.root);
    this.physics.removeGoblin(g.id);
    this.goblins.splice(this.goblins.indexOf(g), 1);
    if (this.selection?.kind === 'goblin' && this.selection.id === g.id) this.select(null);
    this.emit('goblins');
  }

  // -------------------------------------------------------- interacción
  select(sel: Selection) {
    this.selection = sel;
    for (const g of this.goblins) g.paused = sel?.kind === 'goblin' && sel.id === g.id;
    this.emit('select', sel);
  }

  /** Toque del jugador con un rayo en coordenadas de mundo. */
  tap(raycaster: THREE.Raycaster) {
    if (this.buildType) {
      const p = this.village.groundPoint(raycaster.ray);
      if (p) {
        const [w, d] = this.village.footprint(this.buildType);
        const [ci, cj] = worldToCell(p.x - w / 2 + 0.5, p.z + d / 2 - 0.5);
        if (this.build(this.buildType, ci, cj)) this.startBuild(null);
      }
      return;
    }
    if (this.activities.active) { this.activities.tap(raycaster); return; }
    // Duendes (prioridad: son pequeños)
    raycaster.params.Points = { threshold: 0 };
    const roots = this.goblins.filter((g) => g.model.root.visible).map((g) => g.model.body);
    const gh = raycaster.intersectObjects(roots, true)[0];
    if (gh) {
      const id = gh.object.userData.goblinId as string;
      const g = this.goblin(id);
      if (g) {
        g.react('wave', this.cameraLocal);
        g.say('heart', 1.5);
        this.select({ kind: 'goblin', id });
        return;
      }
    }
    if (this.activities.tap(raycaster)) return;
    if (this.events.tapVisitor(raycaster)) return;
    const props = raycaster.intersectObjects(this.physics.meshes, false)[0];
    if (props) {
      const dir = raycaster.ray.direction.clone();
      const inv = new THREE.Matrix4().copy(this.village.world.matrixWorld).invert();
      dir.transformDirection(inv).setY(0).normalize();
      this.physics.poke(props.object, dir);
      return;
    }
    const b = this.village.pickBuilding(raycaster);
    if (b) return this.select({ kind: 'building', id: b });
    if (this.events.tapGround(raycaster)) return;
    this.select(null);
  }

  /** Mueve el edificio fantasma según el rayo (centro de pantalla en AR o el puntero en maqueta). */
  hover(ray: THREE.Ray): boolean {
    if (!this.buildType) return false;
    const p = this.village.groundPoint(ray);
    if (!p) return false;
    const [w, d] = this.village.footprint(this.buildType);
    const [ci, cj] = worldToCell(p.x - w / 2 + 0.5, p.z + d / 2 - 0.5);
    this.hoverCell = [ci, cj];
    return this.village.moveGhost(this.buildType, ci, cj);
  }
  hoverCell: [number, number] = [0, 0];

  confirmBuildAtHover() {
    if (this.buildType && this.build(this.buildType, this.hoverCell[0], this.hoverCell[1])) this.startBuild(null);
  }

  // ---------------------------------------------------------------- bucle
  update(dt: number) {
    this.elapsed += dt;
    this.village.update(dt);
    for (const g of [...this.goblins]) {
      g.update(dt, this.elapsed, this.ctx);
      this.physics.syncGoblin(g.id, g.pos, g.model.root.visible);
      if (g.guest) {
        if (g.state === 'away') this.removeGoblin(g);
        else if (this.elapsed > g.guest.leaveAt && !g.data.away && !g.paused) { g.sendAway(3600, 'casa'); g.say('heart', 2); }
      }
    }
    if (performance.now() > this.netAt) { this.netAt = performance.now() + 30000; void this.netTick(); }
    this.physics.step(dt);
    this.activities.update(dt);
    this.events.update(dt);
    // Anillo de selección
    const sel = this.selection;
    if (sel?.kind === 'goblin') {
      const g = this.goblin(sel.id);
      this.ring.visible = !!g && g.model.root.visible;
      if (g) this.ring.position.set(g.pos.x, g.pos.y + 0.03, g.pos.z), this.ring.scale.setScalar(1);
    } else if (sel?.kind === 'building') {
      const b = this.village.buildings.get(sel.id);
      this.ring.visible = !!b;
      if (b) this.ring.position.set(b.group.position.x, b.group.position.y + 0.06, b.group.position.z), this.ring.scale.setScalar(Math.max(...b.def.size) * 1.6);
    } else this.ring.visible = false;
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(this.elapsed * 5) * 0.25;

    this.tick += dt;
    if (this.tick >= 1) {
      this.tick -= 1;
      this.economyTick();
    }
    this.saveTimer += dt;
    if (this.saveTimer > 10) { this.saveTimer = 0; this.persist(); }
  }

  private economyTick() {
    if (this.sandbox) this.fillSandbox();
    const p = this.productionPerMin();
    for (const k of RES_KEYS) this.save.resources[k] += p[k] / 60;
    // Desgaste de edificios
    for (const b of this.save.buildings) {
      const before = b.condition;
      b.condition = Math.max(0, b.condition - (b.type === 'farol' || buildingDef(b.type).deco ? 1 / 3600 : 1 / 1500));
      if (before >= 0.4 && b.condition < 0.4) {
        this.toast(`${buildingDef(b.type).name} necesita reparación.`, 'warn');
        this.emit('buildings');
      }
    }
    // Ánimo
    const happy = Math.min(0.35, this.save.buildings.reduce((s, b) => s + (buildingDef(b.type).happiness ?? 0) * b.level, 0));
    const broken = this.save.buildings.filter((b) => b.condition < 0.3).length * 0.05;
    for (const d of this.save.goblins) {
      const target = Math.max(0, Math.min(1, 0.45 + happy + (d.homeId ? 0.1 : -0.25) + (d.hunger > 0.3 ? 0.08 : -0.25) + d.friendship * 0.1 - broken));
      d.mood += (target + (this.village.weather.kind === 'sol' ? 0.08 : 0) - d.mood) * 0.02;
    }
    // Llegada de nuevos vecinos
    this.arrivalTimer -= 1;
    if (this.arrivalTimer <= 0) {
      this.arrivalTimer = 45;
      if (this.housing() > this.population() && this.save.resources.comida >= 10 && this.avgMood() > 0.45 && this.population() < 30) {
        const used = new Set(this.save.goblins.map((g) => g.styleId));
        const pool = STYLES.filter((s) => !used.has(s.id));
        const style = (pool.length ? pool : STYLES)[Math.floor(Math.random() * (pool.length || STYLES.length))];
        const d = goblinFromStyle(style);
        this.save.goblins.push(d);
        const g = this.spawnGoblin(d, Math.random() * 4 - 2, 10.2);
        g.say('star', 3);
        this.assignRoles();
        this.toast(`¡${d.name} ha llegado al burgo! Es ${style.name.toLowerCase()}.`, 'good');
        this.emit('goblins');
      }
    }
    // Misiones
    this.questTimer -= 1;
    if (this.questTimer <= 0) { this.questTimer = 8; this.offerQuests(); }
    this.refreshQuestMarkers();
    this.save.time = this.village.time;
    this.emit('resources');
  }

  /** Se pone a true al cambiar a otro burgo (de la nube): este ya no debe guardarse. */
  discarded = false;

  persist(now = false) {
    if (this.discarded) return;
    this.save.time = this.village.time;
    writeSave(this.save);
    if (this.sandbox) return; // el modo libre no sube a la nube
    if (now) cloud.flushNow(this.save);
    else cloud.queueSave(this.save);
  }

  static allBuildable() {
    return BUILDINGS.filter((b) => b.id !== 'salon');
  }
}
