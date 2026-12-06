import * as THREE from 'three';
import { PlaceMode } from './types';
import { SaveData, Resources, ResKey, RES_KEYS, GoblinData, BuildingData } from './types';
import { writeSave, uid, goblinFromStyle } from './Save';
import { Village, PlacedBuilding } from '../world/Village';
import { Goblin, GoblinCtx } from '../goblins/Goblin';
import { Nav } from '../goblins/Nav';
import { Physics, PropKind } from '../physics/Physics';
import { BUILDINGS, buildingDef, costFor, EXPANSION_COST } from '../data/buildings';
import { QUESTS, questById } from '../data/quests';
import { STYLES } from '../data/styles';
import { Slot, garment } from '../data/wardrobe';
import { GREETINGS, MOODS, ABOUT_OTHERS, WARDROBE_LINES, RENAME_LINES, fill } from '../data/dialogues';
import { NEIGHBORS } from '../data/neighbors';
import { MAX_EXPANSIONS, worldToCell } from '../world/layout';
import { Rng } from '../util/random';

export interface Choice { label: string; action?: () => void; primary?: boolean }
export interface Dialogue { goblinId: string; name: string; text: string; choices: Choice[] }
export type Selection = { kind: 'goblin'; id: string } | { kind: 'building'; id: string } | null;

type Handler = (payload?: any) => void;

const LEVEL_MULT = [0, 1, 1.8, 2.6, 3.4];

/** Lógica del juego: economía, población, misiones, interacción. Independiente de la vista (AR o maqueta). */
export class Game {
  readonly village: Village;
  readonly nav: Nav;
  readonly goblins: Goblin[] = [];
  readonly physics: Physics;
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
    return Object.entries(cost).every(([k, v]) => this.save.resources[k as ResKey] >= (v ?? 0));
  }
  pay(cost: Partial<Resources>) {
    for (const [k, v] of Object.entries(cost)) this.save.resources[k as ResKey] -= v ?? 0;
    this.emit('resources');
  }
  give(r: Partial<Resources>) {
    for (const [k, v] of Object.entries(r)) this.save.resources[k as ResKey] += v ?? 0;
    this.emit('resources');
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
    if (def.requires && this.salonLevel < def.requires) { this.toast(`Necesitas el Salón del Burgo a nivel ${def.requires}.`, 'warn'); return false; }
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
    this.village.removeBuilding(uidB);
    this.nav.rebuild();
    this.assignRoles();
    this.select(null);
    this.emit('buildings');
  }

  expansionCost() {
    return EXPANSION_COST(this.save.expansions);
  }

  expand() {
    if (this.save.expansions >= MAX_EXPANSIONS) return this.toast('El burgo ya llegó al fondo de la pared.', 'info');
    if (this.salonLevel < this.save.expansions + 2) return this.toast(`Mejora el Salón del Burgo a nivel ${this.save.expansions + 2} para expandir.`, 'warn');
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
      const q = this.save.quests.find((x) => x.giver === g.id && x.status !== 'done');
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
    const free = this.goblins.filter((g) => !busy.has(g.id) && !g.data.away);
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
    const giver = this.goblin(q.giver);
    if (giver) { giver.data.friendship = Math.min(1, giver.data.friendship + 0.2); giver.react('happy'); giver.say('heart', 3); }
    this.toast(`¡Misión cumplida! ${def.title}`, 'good');
    this.refreshQuestMarkers();
    this.emit('quests');
  }

  // -------------------------------------------------------------- charla
  talk(id: string): Dialogue {
    const g = this.goblin(id)!;
    const d = g.data;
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
  sendTrip(id: string) {
    const g = this.goblin(id);
    if (!g || g.data.away) return;
    const n = NEIGHBORS[Math.floor(Math.random() * NEIGHBORS.length)];
    const secs = 90 + Math.floor(Math.random() * 90);
    g.sendAway(secs, n.id);
    g.say('star', 2);
    this.save.stats.visits++;
    this.toast(`${g.data.name.split(' ')[0]} parte de viaje a ${n.name} (en ${n.ruler}). Volverá en ~${Math.round(secs / 60)} min.`, 'info');
    this.select(null);
    this.emit('goblins');
  }

  private returnFromTrip(g: Goblin) {
    const n = NEIGHBORS.find((x) => x.id === g.data.away?.city) ?? NEIGHBORS[0];
    g.data.away = undefined;
    const gift: Partial<Resources> = { oro: 8 + Math.floor(Math.random() * 15), comida: Math.floor(Math.random() * 15) };
    if (Math.random() < 0.3) gift.cristal = 1 + Math.floor(Math.random() * 2);
    this.give(gift);
    g.data.mood = Math.min(1, g.data.mood + 0.2);
    this.toast(`${g.data.name.split(' ')[0]} volvió de ${n.name}: «${n.stories[Math.floor(Math.random() * n.stories.length)]}» Trae regalos.`, 'good');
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
    for (const g of this.goblins) {
      g.update(dt, this.elapsed, this.ctx);
      this.physics.syncGoblin(g.id, g.pos, g.model.root.visible);
    }
    this.physics.step(dt);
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
    const p = this.productionPerMin();
    for (const k of RES_KEYS) this.save.resources[k] += p[k] / 60;
    // Desgaste de edificios
    for (const b of this.save.buildings) {
      const before = b.condition;
      b.condition = Math.max(0, b.condition - (b.type === 'farol' ? 1 / 3600 : 1 / 1500));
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
      d.mood += (target - d.mood) * 0.02;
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

  persist() {
    this.save.time = this.village.time;
    writeSave(this.save);
  }

  static allBuildable() {
    return BUILDINGS.filter((b) => b.id !== 'salon');
  }
}
