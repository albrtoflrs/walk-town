import * as THREE from 'three';
import type { Game } from './Game';
import { completeSave, FullSave, NodeState, RequestState, Resources, PlayStats } from './types';
import { uid } from './Save';
import { Fx } from './fx';
import { Goblin } from '../goblins/Goblin';
import { buildingDef } from '../data/buildings';
import { garment, Slot } from '../data/wardrobe';
import {
  MgId, MINIGAMES, mgDef, MG_COOLDOWN, REQUESTS, JOB_REQUESTS, GIVE_AMOUNT, RequestDef,
  SKINS, skinDef, BALLOONS, balloonSkin, EXPEDITIONS, EXPEDITION_PLACES,
} from '../data/activities';
import { MeshBuilder, CYL6, ICO, DODECA, CONE8, jitter } from '../util/geom';
import { getMaterials } from '../world/materials';
import { makeBalloon } from '../world/balloon';
import { Minigame, MgHost, findWater, freeSpots } from '../minigames/types';
import { Fishing } from '../minigames/Fishing';
import { Watering } from '../minigames/Watering';
import { Crows } from '../minigames/Crows';
import { BalloonRun } from '../minigames/BalloonRun';
import { Race } from '../minigames/Race';

type NodeKind = NodeState['kind'];
const NODE_INFO: Record<NodeKind, { res: keyof Resources; stat: keyof PlayStats; yield: [number, number]; rich: [number, number]; color: number; name: string }> = {
  tronco: { res: 'madera', stat: 'wood', yield: [5, 8], rich: [30, 40], color: 0xa0703a, name: 'troncos' },
  veta: { res: 'piedra', stat: 'stone', yield: [4, 7], rich: [25, 35], color: 0xb8b0a4, name: 'piedra' },
  seta: { res: 'comida', stat: 'shrooms', yield: [4, 6], rich: [20, 28], color: 0xd04a3a, name: 'setas' },
  geoda: { res: 'cristal', stat: 'crystals', yield: [1, 2], rich: [5, 8], color: 0x9fd8ff, name: 'cristal' },
  cofre: { res: 'oro', stat: 'gifts', yield: [10, 18], rich: [30, 45], color: 0xffd760, name: 'oro' },
};
const MAX_NODES = 4;
const rint = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));

/** Escarabajo de carga (acompaña a los exploradores). */
function makeBeetle(): THREE.Group {
  const b = new MeshBuilder();
  b.add('vcolor', new THREE.SphereGeometry(0.5, 10, 8), 0, 0.22, 0, 0, 0, 0, 0.5, 0.32, 0.7, 0, 0x2f4a3a);
  b.add('vcolor', new THREE.SphereGeometry(0.5, 8, 6), 0, 0.2, 0.36, 0, 0, 0, 0.26, 0.2, 0.22, 0, 0x1f2a24);
  for (const s of [-1, 1]) for (const z of [-0.15, 0.05, 0.22]) b.add('vcolor', CYL6, s * 0.27, 0.08, z, 0, 0, s * 0.9, 0.03, 0.22, 0.03, 0, 0x1a1a1a);
  b.box('planks', 0.34, 0.16, 0.3, 0, 0.42, -0.05, 0, 0.5);
  b.box('clothYellow', 0.22, 0.14, 0.2, 0.05, 0.56, -0.02, 0.4);
  b.add('clothRed', ICO, -0.1, 0.55, -0.12, 0, 0, 0, 0.14, 0.12, 0.14, 0);
  const m = b.build(getMaterials());
  m.castShadow = true;
  const g = new THREE.Group();
  g.add(m);
  g.name = 'beetle';
  return g;
}

function makeNode(kind: NodeKind, rich: boolean): THREE.Group {
  const b = new MeshBuilder();
  const r = Math.random;
  if (kind === 'tronco') {
    for (let i = 0; i < 3; i++) b.add('timber', CYL6, (i - 1) * 0.2, 0.1 + (i === 1 ? 0.16 : 0), 0, Math.PI / 2, r() * 0.3, 0, 0.17, 0.75, 0.17);
    b.add('vcolor', ICO, 0.3, 0.12, 0.25, 0, 0, 0, 0.25, 0.15, 0.25, 0, 0x4f7a32);
  } else if (kind === 'veta') {
    b.add('stone', jitter(new THREE.DodecahedronGeometry(0.35, 1), 0.06, rint(1, 99)), 0, 0.22, 0, r(), r(), r(), 1.2, 0.85, 1, 1.5);
    for (let i = 0; i < 4; i++) b.add('gold', ICO, Math.cos(i * 1.7) * 0.3, 0.2 + i * 0.06, Math.sin(i * 1.7) * 0.3, 0, 0, 0, 0.09, 0.07, 0.09, 0);
  } else if (kind === 'seta') {
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.22, z = (i % 2) * 0.15, h = 0.2 + i * 0.07;
      b.add('vcolor', CYL6, x, h / 2, z, 0, 0, 0, 0.07, h, 0.07, 0, 0xf0e6d0);
      b.add('vcolor', new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), x, h, z, 0, 0, 0, 0.32, 0.2, 0.32, 0, i === 1 ? 0xb8862a : 0xc8402a);
    }
  } else if (kind === 'cofre') {
    // Cofre de madera con herrajes y monedas asomando
    b.box('planks', 0.62, 0.34, 0.42, 0, 0.17, 0);
    b.add('planks', new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false, 0, Math.PI), 0, 0.34, 0, 0, 0, Math.PI / 2, 0.21, 0.62, 0.21);
    for (const x of [-0.24, 0.24]) b.box('metal', 0.05, 0.36, 0.44, x, 0.18, 0);
    for (const x of [-0.24, 0.24]) b.add('metal', new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false, 0, Math.PI), x, 0.34, 0, 0, 0, Math.PI / 2, 0.225, 0.055, 0.225);
    b.box('gold', 0.09, 0.11, 0.03, 0, 0.3, 0.22);
    for (let i = 0; i < 6; i++) b.add('gold', CYL6, Math.cos(i * 2.1) * 0.35, 0.02, 0.3 + Math.sin(i * 2.1) * 0.08, 0.2, 0, 0.1, 0.07, 0.02, 0.07);
  } else {
    b.add('stone', jitter(new THREE.DodecahedronGeometry(0.3, 0), 0.05, rint(1, 99)), 0, 0.15, 0, r(), r(), r(), 1.2, 0.8, 1, 1.5);
    for (let i = 0; i < 4; i++) b.add('crystal', CONE8, Math.cos(i * 1.6) * 0.15, 0.35, Math.sin(i * 1.6) * 0.15, Math.cos(i) * 0.4, 0, Math.sin(i) * 0.4, 0.12, 0.45, 0.12, 0);
  }
  const g = new THREE.Group();
  const m = b.build(getMaterials());
  m.castShadow = true;
  g.add(m);
  // Destello encima: indica que se puede recoger
  const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshBasicMaterial({ color: rich ? 0xffe27a : 0xfff3c8 }));
  spark.position.y = 0.8;
  spark.name = 'spark';
  g.add(spark);
  if (rich) {
    g.scale.setScalar(1.45);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 4, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.y = 2;
    g.add(beam);
  }
  // Zona de toque generosa (invisible)
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.3;
  hit.name = 'hit';
  g.add(hit);
  g.name = 'node';
  return g;
}

/**
 * Todo lo que se juega con las manos: estrellas, peticiones de los duendes, recursos que se
 * recogen tocándolos, expediciones, minijuegos y cosméticos.
 */
export class Activities implements MgHost {
  readonly group = new THREE.Group();
  readonly fx = new Fx();
  readonly save: FullSave;
  active: Minigame | null = null;
  private nodes = new Map<string, { s: NodeState; obj: THREE.Group; shake: number }>();
  private nodeTimer = 6;
  private reqTimer = 25;
  private raidTimer = 480 + Math.random() * 300;
  private cooldown: Partial<Record<MgId, number>> = {};
  private elapsed = 0;
  private balloon: THREE.Group | null = null;
  private balloonId = '';
  private companions: { goblinId: string; obj: THREE.Group; until: number; pos: THREE.Vector3 }[] = [];

  constructor(readonly game: Game) {
    this.save = completeSave(game.save);
    this.group.name = 'activities';
    this.group.add(this.fx.group);
    game.village.world.add(this.group);
    for (const n of this.save.nodes) this.addNodeObject(n);
  }

  get world() {
    return this.game.village.world;
  }

  localRay(r: THREE.Raycaster): THREE.Ray {
    this.world.updateMatrixWorld();
    return r.ray.clone().applyMatrix4(new THREE.Matrix4().copy(this.world.matrixWorld).invert());
  }

  // ------------------------------------------------------------- estrellas
  addStars(n: number) {
    if (n <= 0) return;
    this.save.stars += n;
    this.game.emit('stars');
  }

  owns(id: string) {
    return this.game.sandbox || this.save.unlocks.includes(id);
  }

  /** Compra con estrellas (o comprueba que ya se tiene). */
  buy(id: string, cost: number, name: string): boolean {
    if (cost <= 0 || this.owns(id)) return true;
    if (this.save.stars < cost) { this.game.toast(`Necesitas ${cost} estrellas para ${name}. Consíguelas con misiones, peticiones y juegos.`, 'warn'); return false; }
    this.save.stars -= cost;
    this.save.unlocks.push(id);
    this.game.toast(`¡Desbloqueado: ${name}!`, 'good');
    this.game.emit('stars');
    this.game.persist();
    return true;
  }

  setSkin(buildingUid: string, skinId: string) {
    const s = skinDef(skinId);
    if (!this.buy('skin:' + s.id, s.stars, `la fachada ${s.name}`)) return;
    if ((this.save.skins[buildingUid] ?? 'clasico') === s.id) return;
    if (s.id === 'clasico') delete this.save.skins[buildingUid];
    else this.save.skins[buildingUid] = s.id;
    this.game.village.rebuildBuilding(buildingUid);
    this.game.nav.rebuild();
    this.game.emit('buildings');
    this.game.persist();
  }

  setBalloon(id: string) {
    const b = balloonSkin(id);
    if (!this.buy('balloon:' + b.id, b.stars, `el globo ${b.name}`)) return;
    this.save.balloonSkin = b.id;
    this.refreshBalloon(true);
    this.game.emit('stars');
    this.game.persist();
  }

  /** Prenda que se compra con estrellas: true si se puede poner. */
  garmentOk(slot: Slot, id: string): boolean {
    const g = garment(slot, id);
    if (!g.stars) return true;
    return this.buy(`garment:${slot}:${id}`, g.stars, g.name);
  }

  // ------------------------------------------------------------- recursos a mano
  private addNodeObject(s: NodeState) {
    const obj = makeNode(s.kind, !!s.rich);
    obj.position.set(s.x, this.game.village.heightAt(s.x, s.z), s.z);
    obj.rotation.y = Math.random() * 6.28;
    obj.userData.nodeId = s.id;
    this.group.add(obj);
    this.nodes.set(s.id, { s, obj, shake: 0 });
  }

  spawnNode(kind?: NodeKind, rich = false): NodeState | null {
    const avoid = [...this.nodes.values()].map((n) => n.obj.position);
    const spot = freeSpots(this.game, 1, 1.6, avoid)[0];
    if (!spot) return null;
    const k = kind ?? (Math.random() < 0.07 ? 'geoda' : (['tronco', 'veta', 'seta'] as NodeKind[])[rint(0, 2)]);
    const s: NodeState = { id: uid('n'), kind: k, x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), taps: 0, rich };
    this.save.nodes.push(s);
    this.addNodeObject(s);
    if (rich) this.fx.burst(spot.clone().setY(spot.y + 0.5), 0xffe27a, 16, 2.5);
    return s;
  }

  private tapNode(r: THREE.Raycaster): boolean {
    const objs = [...this.nodes.values()].map((n) => n.obj);
    const hit = r.intersectObjects(objs, true)[0];
    if (!hit) return false;
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.nodeId) o = o.parent;
    const n = o ? this.nodes.get(o.userData.nodeId) : undefined;
    if (!n) return false;
    const info = NODE_INFO[n.s.kind];
    const need = n.s.rich ? 6 : 3;
    n.s.taps++;
    n.shake = 0.35;
    const p = n.obj.position.clone();
    p.y += 0.35;
    this.fx.burst(p, info.color, 7, 2);
    if (n.s.taps < need) return true;
    // Recogido
    const [a, b] = n.s.rich ? info.rich : info.yield;
    const amount = rint(a, b);
    this.game.give({ [info.res]: amount });
    this.save.play[info.stat]++;
    this.fx.text(p.clone().setY(p.y + 0.5), `+${amount} ${info.name}`);
    this.fx.burst(p, 0xffe9a8, 14, 3);
    if (n.s.rich) { this.addStars(1); this.fx.text(p.clone().setY(p.y + 1.1), '+1 estrella', '#ffd760'); }
    this.group.remove(n.obj);
    n.obj.traverse((c) => (c as THREE.Mesh).geometry?.dispose());
    this.nodes.delete(n.s.id);
    this.save.nodes = this.save.nodes.filter((x) => x.id !== n.s.id);
    for (const g of this.game.goblins) if (!g.guest && g.pos.distanceTo(n.obj.position) < 3.5) { g.react('happy'); break; }
    this.game.emit('quests');
    return true;
  }

  // ------------------------------------------------------------- peticiones
  requestOf(goblinId: string) {
    return this.save.requests.find((r) => r.giver === goblinId);
  }

  reqDef(r: RequestState): RequestDef {
    return REQUESTS[r.kind];
  }

  reqProgress(r: RequestState): [number, number] {
    const d = this.reqDef(r);
    if (d.give) return [Math.min(Math.floor(this.save.resources[d.give]), r.target), r.target];
    return [Math.min(this.save.play[d.stat] - r.base, r.target), r.target];
  }

  reqText(r: RequestState, field: 'ask' | 'goal') {
    return this.reqDef(r)[field].replace('{n}', String(r.target));
  }

  private offerRequest() {
    if (this.save.requests.length >= 3) return;
    const busy = new Set([...this.save.requests.map((r) => r.giver), ...this.save.quests.filter((q) => q.status !== 'done').map((q) => q.giver)]);
    const free = this.game.goblins.filter((g) => !g.guest && !g.data.away && !busy.has(g.id));
    if (!free.length) return;
    const g = free[rint(0, free.length - 1)];
    const job = g.data.jobId ? this.game.save.buildings.find((b) => b.uid === g.data.jobId)?.type ?? '' : '';
    const pool = (JOB_REQUESTS[job] ?? JOB_REQUESTS['']).filter((k) => this.canRequest(k));
    if (!pool.length) return;
    const kind = pool[rint(0, pool.length - 1)];
    const d = REQUESTS[kind];
    const n = rint(d.amount[0], d.amount[1]);
    this.save.requests.push({ id: uid('r'), giver: g.id, kind, target: d.give ? n * GIVE_AMOUNT : n, base: this.save.play[d.stat] });
    // Las peticiones de recoger a mano traen sus propios montones al burgo
    const gather: Partial<Record<string, NodeKind>> = { wood: 'tronco', stone: 'veta', shrooms: 'seta' };
    const nk = gather[d.stat];
    if (nk) {
      const have = [...this.nodes.values()].filter((x) => x.s.kind === nk).length;
      for (let k = have; k < n; k++) this.spawnNode(nk);
    }
    g.say('quest', 3);
    this.game.emit('quests');
  }

  private canRequest(kind: string) {
    const d = REQUESTS[kind];
    if (!d) return false;
    if (d.play && this.unavailable(d.play)) return false;
    return true;
  }

  completeRequest(id: string) {
    const r = this.save.requests.find((x) => x.id === id);
    if (!r) return;
    const [p, t] = this.reqProgress(r);
    if (p < t) return;
    const d = this.reqDef(r);
    if (d.give) { this.game.pay({ [d.give]: r.target }); this.save.play.gifts++; }
    const stars = r.target >= 4 && !d.give ? 2 : 1;
    this.addStars(stars);
    this.game.give({ oro: 4 + rint(0, 4) });
    this.save.requests = this.save.requests.filter((x) => x.id !== id);
    const g = this.game.goblin(r.giver);
    if (g) { g.data.friendship = Math.min(1, g.data.friendship + 0.15); g.data.mood = Math.min(1, g.data.mood + 0.1); g.react('happy'); g.say('heart', 3); }
    this.game.toast(`${g?.data.name.split(' ')[0] ?? 'El duende'}: «${d.thanks}» (+${stars} ${stars === 1 ? 'estrella' : 'estrellas'})`, 'good');
    this.game.emit('quests');
    this.game.persist();
  }

  dropRequest(id: string) {
    this.save.requests = this.save.requests.filter((x) => x.id !== id);
    this.game.emit('quests');
  }

  // ------------------------------------------------------------- expediciones
  sendExpedition(goblinId: string, tier: number): boolean {
    const g = this.game.goblin(goblinId);
    const e = EXPEDITIONS.find((x) => x.tier === tier);
    if (!g || !e || g.data.away || g.guest) return false;
    if (this.save.resources.comida < e.food) { this.game.toast(`El escarabajo de carga necesita ${e.food} de comida para el viaje.`, 'warn'); return false; }
    this.game.pay({ comida: e.food });
    const place = EXPEDITION_PLACES[rint(0, EXPEDITION_PLACES.length - 1)];
    g.sendAway(e.seconds, `expedicion:${tier}`);
    Object.assign(g.data.away!, { cityName: place });
    this.follow(g, 9999);
    g.say('star', 2);
    this.game.toast(`${g.data.name.split(' ')[0]} parte con el escarabajo de carga hacia ${place}. Volverá en ~${Math.max(1, Math.round(e.seconds / 60))} min.`, 'info');
    this.game.select(null);
    this.game.emit('goblins');
    this.game.persist();
    return true;
  }

  /** El explorador vuelve: descubre algo según el tipo de expedición. */
  expeditionReturn(g: Goblin) {
    const a = g.data.away!;
    const tier = Number(a.city.split(':')[1]) || 1;
    const first = g.data.name.split(' ')[0];
    const where = a.cityName ?? 'tierras lejanas';
    this.save.play.expeditions++;
    const found: string[] = [];
    const kinds: NodeKind[] = tier >= 3 ? ['geoda', 'veta'] : tier === 2 ? ['veta', 'tronco', 'seta'] : ['tronco', 'veta', 'seta'];
    const n = this.spawnNode(kinds[rint(0, kinds.length - 1)], tier >= 2);
    if (n) found.push(n.rich ? `una ${n.kind === 'geoda' ? 'geoda enorme' : `veta rica de ${NODE_INFO[n.kind].name}`} en el burgo` : `un buen montón de ${NODE_INFO[n.kind].name}`);
    const stars = tier === 3 ? 2 : tier === 2 ? (Math.random() < 0.5 ? 1 : 0) : (Math.random() < 0.2 ? 1 : 0);
    if (stars) { this.addStars(stars); found.push(`${stars} ${stars === 1 ? 'estrella' : 'estrellas'}`); }
    const planChance = tier === 3 ? 0.6 : tier === 2 ? 0.3 : 0.05;
    const locked = SKINS.filter((s) => s.stars > 0 && !this.owns('skin:' + s.id));
    if (locked.length && Math.random() < planChance) {
      const s = locked[rint(0, locked.length - 1)];
      this.save.unlocks.push('skin:' + s.id);
      found.push(`los planos de la fachada «${s.name}»`);
    }
    if (tier >= 2) this.game.give({ oro: 5 * tier });
    this.follow(g, 25);
    this.game.toast(`${first} vuelve de ${where} con el escarabajo: trae ${found.join(', ') || 'muchas historias'}.`, 'good');
    this.game.emit('stars');
  }

  private follow(g: Goblin, seconds: number) {
    this.companions = this.companions.filter((c) => { if (c.goblinId === g.id) { this.group.remove(c.obj); return false; } return true; });
    const obj = makeBeetle();
    obj.position.copy(g.pos);
    this.group.add(obj);
    this.companions.push({ goblinId: g.id, obj, until: this.elapsed + seconds, pos: g.pos.clone() });
  }

  // ------------------------------------------------------------- globo
  private refreshBalloon(force = false) {
    const tower = [...this.game.village.buildings.values()].find((b) => b.data.type === 'globo');
    const want = tower ? this.save.balloonSkin : '';
    if (!force && want === this.balloonId) return;
    if (this.balloon) { this.group.remove(this.balloon); this.balloon = null; }
    this.balloonId = want;
    if (!tower) return;
    this.balloon = makeBalloon(balloonSkin(want));
    this.balloon.scale.setScalar(0.8);
    this.group.add(this.balloon);
  }

  /** El globo de la torre da paseos por encima del burgo (y en RA, por la habitación). */
  private updateBalloon(t: number) {
    this.refreshBalloon();
    const b = this.balloon;
    if (!b) return;
    b.visible = !(this.active?.id === 'globo');
    const tower = [...this.game.village.buildings.values()].find((x) => x.data.type === 'globo');
    if (!tower) return;
    const tp = tower.group.position;
    const H = 2.0 + tower.data.level * 0.3;
    const cycle = (t % 140) / 140; // amarrado un rato, luego de paseo
    if (cycle < 0.3) {
      b.position.set(tp.x, tp.y + H + 0.15 + Math.sin(t * 1.3) * 0.05, tp.z);
      b.rotation.y = Math.sin(t * 0.2) * 0.3;
    } else {
      const k = (cycle - 0.3) / 0.7;
      const ease = Math.sin(k * Math.PI);
      const a = k * Math.PI * 2;
      const x = tp.x + Math.sin(a) * 12 * ease;
      const z = tp.z + (Math.cos(a) - 1) * 0.5 * 10 * ease + ease * 4;
      const y = tp.y + H + 0.15 + ease * 7 + Math.sin(t * 0.9) * 0.3;
      b.rotation.y = Math.atan2(x - b.position.x, z - b.position.z) || b.rotation.y;
      b.position.set(x, y, z);
    }
  }

  // ------------------------------------------------------------- minijuegos
  /** Motivo por el que no se puede jugar ahora (o null). */
  unavailable(id: MgId): string | null {
    const d = mgDef(id);
    if (d.needs && !this.game.save.buildings.some((b) => b.type === d.needs)) return `Necesitas construir: ${buildingDef(d.needs).name}.`;
    if (id === 'pesca' && !findWater(this.game)) return 'No hay agua lo bastante honda cerca del burgo.';
    return null;
  }

  cooldownLeft(id: MgId) {
    return Math.max(0, Math.ceil((this.cooldown[id] ?? 0) - this.elapsed));
  }

  start(id: MgId): boolean {
    if (this.active) return false;
    const why = this.unavailable(id);
    if (why) { this.game.toast(why, 'warn'); return false; }
    const cd = this.cooldownLeft(id);
    if (cd > 0 && id !== 'cuervos') { this.game.toast(`Los duendes descansan: podrás volver a jugar en ${cd} s.`, 'info'); return false; }
    this.game.select(null);
    this.game.startBuild(null);
    const m = id === 'pesca' ? new Fishing(this) : id === 'riego' ? new Watering(this) : id === 'cuervos' ? new Crows(this) : id === 'globo' ? new BalloonRun(this, balloonSkin(this.save.balloonSkin)) : new Race(this);
    this.active = m;
    this.game.emit('minigame', m);
    return true;
  }

  input(key: string, down: boolean) {
    this.active?.input?.(key, down);
  }

  /** Termina la partida (quit = abandonar: sin premio salvo lo ya conseguido en cuervos). */
  finish(quit = false) {
    const m = this.active;
    if (!m) return;
    const r = m.result();
    m.dispose();
    this.active = null;
    this.cooldown[m.id] = this.elapsed + MG_COOLDOWN;
    if (!quit || m.id === 'cuervos') {
      for (const [k, v] of Object.entries(r.stats ?? {})) this.save.play[k as keyof PlayStats] += v ?? 0;
      this.game.give(r.reward);
      this.addStars(r.stars);
      if (r.score > (this.save.best[m.id] ?? 0)) this.save.best[m.id] = r.score;
    }
    this.game.emit('minigame', null);
    this.game.emit('minigame-result', { id: m.id, title: m.title, quit, ...r });
    this.game.emit('quests');
    this.game.persist();
  }

  /** Toques del jugador: true si los consume una actividad. */
  tap(r: THREE.Raycaster): boolean {
    if (this.active) { this.active.tap(r); return true; }
    return this.tapNode(r);
  }

  update(dt: number) {
    this.elapsed += dt;
    const t = this.elapsed;
    this.fx.update(dt);
    if (this.active && !this.active.update(dt)) this.finish();
    // Destellos y sacudidas de los recursos
    for (const n of this.nodes.values()) {
      const spark = n.obj.getObjectByName('spark');
      if (spark) { spark.rotation.y = t * 2.4; spark.position.y = 0.8 + Math.sin(t * 3 + n.obj.position.x) * 0.06; }
      if (n.shake > 0) { n.shake -= dt; n.obj.rotation.z = Math.sin(n.shake * 60) * n.shake * 0.4; } else n.obj.rotation.z = 0;
    }
    // Escarabajos que acompañan a los exploradores
    for (let i = this.companions.length - 1; i >= 0; i--) {
      const c = this.companions[i];
      const g = this.game.goblin(c.goblinId);
      if (!g || t > c.until || (g.data.away && !g.model.root.visible)) {
        this.group.remove(c.obj);
        this.companions.splice(i, 1);
        continue;
      }
      const back = new THREE.Vector3(Math.sin(g.model.root.rotation.y), 0, Math.cos(g.model.root.rotation.y)).multiplyScalar(-0.7);
      const want = g.pos.clone().add(back);
      c.pos.lerp(want, Math.min(1, dt * 3));
      const dx = want.x - c.obj.position.x, dz = want.z - c.obj.position.z;
      if (Math.hypot(dx, dz) > 0.02) c.obj.rotation.y = Math.atan2(dx, dz);
      c.obj.position.set(c.pos.x, this.game.village.heightAt(c.pos.x, c.pos.z) + Math.abs(Math.sin(t * 9)) * 0.02, c.pos.z);
      c.obj.visible = g.model.root.visible;
    }
    this.updateBalloon(t);
    if (this.active) return;
    // Recursos nuevos, peticiones y alguna bandada de cuervos
    this.nodeTimer -= dt;
    if (this.nodeTimer <= 0) {
      this.nodeTimer = (35 + Math.random() * 20) * (this.game.village.weather.kind === 'niebla' ? 0.45 : 1);
      if ([...this.nodes.values()].filter((n) => !n.s.rich).length < MAX_NODES) this.spawnNode();
    }
    this.reqTimer -= dt;
    if (this.reqTimer <= 0) { this.reqTimer = 50 + Math.random() * 30; this.offerRequest(); }
    this.raidTimer -= dt;
    if (this.raidTimer <= 0) {
      this.raidTimer = 600 + Math.random() * 420;
      if (this.game.save.buildings.some((b) => ['huerto', 'taberna', 'mercado', 'molino'].includes(b.type))) {
        this.game.toast('¡Cuervos a la vista! Vienen a por la despensa: tócalos para espantarlos.', 'warn');
        this.start('cuervos');
      }
    }
  }

  static list() {
    return MINIGAMES;
  }

  static skins() {
    return SKINS;
  }

  static balloons() {
    return BALLOONS;
  }
}
