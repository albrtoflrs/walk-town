import * as THREE from 'three';
import { Biome, biomeById } from '../data/biomes';
import { buildingDef, BuildingDef } from '../data/buildings';
import { BuildingData, PlaceMode, SaveData } from '../game/types';
import { Rng, smoothstep, hashString } from '../util/random';
import { MeshBuilder } from '../util/geom';
import { builders, BuildResult } from './buildings';
import { getMaterials, setNightFactor, applySkin, MatKey } from './materials';
import { Terrain } from './Terrain';
import { Water } from './Water';
import { Vegetation, windUniform } from './Vegetation';
import { Sky } from './Sky';
import { Backdrop } from './Backdrop';
import { Hamlets } from './Hamlets';
import { Weather } from './Weather';
import type { HamletState } from '../game/types';
import { skinDef } from '../data/activities';
import { hazeUniforms } from '../gfx/haze';
import { WallPortal, signPost } from './Portal';
import { ambientParticles, smokeParticles, glowParticles } from './Particles';
import { GRID_W, GRID_X0, GRID_Z_FRONT, rowsFor, MAX_EXPANSIONS, FRONT_Z, TERRAIN_W, tierOfRow, stairAt, wallCut, isCut } from './layout';
import { buildTerraces } from './Terraces';
import { Ledge } from './Ledge';
import { cutUniforms } from './Terrain';
import { quality } from '../gfx/quality';

export interface PlacedBuilding {
  data: BuildingData;
  def: BuildingDef;
  group: THREE.Group;
  res: BuildResult;
}

const DAY_SECONDS = 540;

const HAZE_TMP = new THREE.Color();

export class Village {
  readonly root = new THREE.Group();
  readonly world = new THREE.Group();
  readonly biome: Biome;
  readonly terrain: Terrain;
  water: Water;
  readonly vegetation: Vegetation;
  readonly sky: Sky;
  /** Valle lejano (sólo en modo pared; se construye la primera vez que hace falta). */
  readonly backdrop: Backdrop;
  readonly portal: WallPortal;
  /** Aldeas vecinas ancladas junto al burgo. */
  readonly hamlets: Hamlets;
  /** Clima: lluvia, tormenta, nieve, niebla. */
  readonly weather = new Weather();
  private hamletList: HamletState[];
  private post: ReturnType<typeof signPost>;
  readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  readonly hemi = new THREE.HemisphereLight(0xbcd4ff, 0x3a3020, 1);
  private ambient: THREE.Points;
  private smoke: THREE.Points | null = null;
  private glows: THREE.Points | null = null;
  readonly buildings = new Map<string, PlacedBuilding>();
  private occ: (string | null)[][] = [];
  rows: number;
  mode: PlaceMode = 'maqueta';
  scale = 1;
  time: number;
  night = 0;
  readonly sunDir = new THREE.Vector3();
  timeSpeed = 1;
  private frontier = new THREE.Group();
  private gridLines: THREE.LineSegments | null = null;
  private ghost: THREE.Group | null = null;
  private ghostMat = new THREE.MeshBasicMaterial({ color: 0x9fe07a, transparent: true, opacity: 0.45, depthWrite: false });
  private pops: { obj: THREE.Object3D; t: number }[] = [];
  private elapsed = 0;
  private terraces: THREE.Mesh | null = null;
  readonly ledge: Ledge;
  /** Hay luz de entorno HDRI: la hemisférica baja para no duplicar la luz ambiente. */
  iblOn = false;
  /** Fachada elegida para cada edificio (la pone el juego). */
  skinOf: (uid: string) => Partial<Record<MatKey, MatKey>>;
  envIntensity = 0.6;

  constructor(save: SaveData) {
    wallCut.on = false;
    cutUniforms.uCut.value = 0;
    this.biome = biomeById(save.biomeId);
    this.rows = rowsFor(save.expansions);
    this.time = save.time;
    this.skinOf = (uid) => skinDef(save.skins?.[uid]).map;
    this.root.add(this.world);
    this.root.name = 'villageRoot';

    this.terrain = new Terrain(this.biome, this.rows);
    this.water = new Water(this.biome, this.terrain);
    this.vegetation = new Vegetation(this.biome);
    this.vegetation.rebuild(this.terrain, this.rows);
    this.sky = new Sky(this.biome.skyTop, this.biome.skyHorizon, 330);
    this.backdrop = new Backdrop(this.biome);
    this.backdrop.group.visible = false;
    this.hamlets = new Hamlets(this.biome);
    this.hamletList = save.hamlets ?? [];
    this.ledge = new Ledge(this.biome);
    this.ledge.rebuild(this.terrain);
    this.ledge.group.visible = false;
    this.portal = new WallPortal(save.cityName);
    this.post = signPost(save.cityName);
    this.post.group.position.set(-3.2, this.terrain.getHeight(-3.2, 9.6), 9.6);
    this.ambient = ambientParticles(this.biome.particle, this.biome.particle === 'mist' ? 40 : 240);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality().shadowMap);
    this.sun.shadow.radius = quality().shadowRadius;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.world.add(this.sun, this.sun.target, this.hemi);
    this.world.add(this.terrain.mesh, this.terrain.skirt, this.water.mesh, this.vegetation.group, this.sky.mesh, this.portal.group, this.post.group, this.ambient, this.frontier);
    this.world.add(this.ledge.group, this.backdrop.group, this.hamlets.group, this.weather.group);
    this.rebuildTerraces();
    this.resetOccupancy();
    this.placeSaved(save);
    this.buildFrontier();
    this.refreshEmitters();
    this.setScale(1);
  }

  // ------------------------------------------------------------------ modos
  setMode(mode: PlaceMode, ar: boolean) {
    this.mode = mode;
    const wall = mode === 'wall';
    this.portal.group.visible = wall;
    this.portal.setWallVisible(!ar);
    this.sky.mesh.visible = wall;
    if (wall && !this.backdrop.ready) this.backdrop.rebuild(this.terrain);
    this.backdrop.group.visible = wall;
    this.post.group.visible = !wall;
    this.ledge.group.visible = wall;
    this.hamlets.rebuild(this.hamletList, mode, this.terrain, this.backdrop);
    this.weather.setWall(wall);
    if (wallCut.on !== wall) {
      wallCut.on = wall;
      cutUniforms.uCut.value = wall ? 1 : 0;
      this.rebuildWater();
      this.vegetation.rebuild(this.terrain, this.rows);
      this.refreshEmitters();
    }
  }

  private rebuildWater() {
    this.world.remove(this.water.mesh);
    this.water.mesh.geometry.dispose();
    this.water = new Water(this.biome, this.terrain);
    this.world.add(this.water.mesh);
  }

  private rebuildTerraces() {
    if (this.terraces) { this.world.remove(this.terraces); this.terraces.geometry.dispose(); }
    this.terraces = buildTerraces(this.rows);
    if (this.terraces) this.world.add(this.terraces);
  }

  /**
   * Coloca los edificios guardados. Si alguno quedó a caballo entre dos terrazas o sobre una
   * escalera (partidas anteriores a las terrazas), se mueve al hueco válido más cercano.
   */
  private placeSaved(save: SaveData) {
    const bad: BuildingData[] = [];
    for (const b of save.buildings) {
      if (this.canPlace(b.type, b.i, b.j)) this.addBuilding(b, false);
      else bad.push(b);
    }
    for (const b of bad) {
      let best: [number, number] | null = null, bd = Infinity;
      for (let i = 0; i < GRID_W; i++) for (let j = 0; j < this.rows; j++) {
        if (!this.canPlace(b.type, i, j)) continue;
        const d = (i - b.i) ** 2 + (j - b.j) ** 2 * 1.5;
        if (d < bd) { bd = d; best = [i, j]; }
      }
      if (best) [b.i, b.j] = best;
      this.addBuilding(b, false);
    }
  }

  setScale(s: number) {
    this.scale = s;
    this.root.scale.setScalar(s);
    const cam = this.sun.shadow.camera;
    const r = 23 * s; // el borde del mapa de sombras debe quedar fuera de la vista (si no, deja líneas en la pared)
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
    cam.near = 0.5 * s;
    cam.far = 90 * s;
    cam.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.02 * s;
    hazeUniforms.uHazeScale.value = 1 / s;
  }

  setCityName(n: string) {
    this.portal.setName(n);
    this.post.setName(n);
  }

  // ------------------------------------------------------------- cuadrícula
  private resetOccupancy() {
    this.occ = Array.from({ length: GRID_W }, () => Array(rowsFor(MAX_EXPANSIONS)).fill(null));
  }

  footprint(type: string): [number, number] {
    return buildingDef(type).size;
  }

  inBounds(i: number, j: number) {
    return i >= 0 && i < GRID_W && j >= 0 && j < this.rows;
  }

  occupant(i: number, j: number): string | null {
    return this.inBounds(i, j) ? this.occ[i][j] : null;
  }

  canPlace(type: string, i: number, j: number, ignoreUid?: string): boolean {
    const [w, d] = this.footprint(type);
    if (tierOfRow(j) !== tierOfRow(j + d - 1)) return false; // no puede quedar a caballo entre terrazas
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) {
      const ii = i + a, jj = j + b;
      if (!this.inBounds(ii, jj)) return false;
      if (stairAt(ii, jj, this.rows)) return false;
      const o = this.occ[ii][jj];
      if (o && o !== ignoreUid) return false;
    }
    return true;
  }

  centerOf(type: string, i: number, j: number): [number, number] {
    const [w, d] = this.footprint(type);
    return [GRID_X0 + i + w / 2, GRID_Z_FRONT - j - d / 2];
  }

  /** Casilla delante de la puerta (hacia el observador). */
  doorOf(b: BuildingData): [number, number] {
    const [w, d] = this.footprint(b.type);
    const t = tierOfRow(b.j);
    const mid = b.i + Math.floor(w / 2);
    // Delante si es la misma terraza; si no, a un lado o detrás (la puerta no puede dar a un muro)
    const options: [number, number][] = [[mid, b.j - 1], [b.i - 1, b.j], [b.i + w, b.j], [b.i - 1, b.j + d - 1], [b.i + w, b.j + d - 1], [mid, b.j + d]];
    for (const [i, j] of options) {
      if (j >= 0 && tierOfRow(j) !== t) continue;
      if (j < 0 && t !== 0) continue;
      if (this.occupant(i, j) || stairAt(i, j, this.rows)) continue;
      if (i < -2 || i > GRID_W + 1) continue;
      return [i, j];
    }
    return [mid, b.j - 1];
  }

  // ------------------------------------------------------------- edificios
  addBuilding(data: BuildingData, animate = true): PlacedBuilding {
    const def = buildingDef(data.type);
    const res = builders[data.type](data.level, new Rng(hashString(data.uid)));
    applySkin(res.object, this.skinOf(data.uid));
    const group = new THREE.Group();
    group.add(res.object);
    const [cx, cz] = this.centerOf(data.type, data.i, data.j);
    group.position.set(cx, this.terrain.getHeight(cx, cz), cz);
    group.userData.uid = data.uid;
    group.name = 'building';
    // Zócalo empedrado
    const [w, d] = def.size;
    if (data.type !== 'huerto' && data.type !== 'farol' && (!def.deco || data.type === 'fuente')) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.08, d - 0.1), getMaterials().cobble);
      const uv = pad.geometry.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w * 0.6, uv.getY(k) * d * 0.6);
      pad.position.y = 0.0;
      pad.receiveShadow = true;
      group.add(pad);
    }
    this.world.add(group);
    const pb: PlacedBuilding = { data, def, group, res };
    this.buildings.set(data.uid, pb);
    for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) if (this.inBounds(data.i + a, data.j + b)) this.occ[data.i + a][data.j + b] = data.uid;
    if (animate) {
      group.scale.setScalar(0.01);
      this.pops.push({ obj: group, t: 0 });
      this.refreshEmitters();
    }
    return pb;
  }

  removeBuilding(uid: string) {
    const pb = this.buildings.get(uid);
    if (!pb) return;
    this.world.remove(pb.group);
    pb.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    this.buildings.delete(uid);
    for (const col of this.occ) for (let j = 0; j < col.length; j++) if (col[j] === uid) col[j] = null;
    this.refreshEmitters();
  }

  rebuildBuilding(uid: string) {
    const pb = this.buildings.get(uid);
    if (!pb) return;
    this.removeBuilding(uid);
    this.addBuilding(pb.data, true);
  }

  private refreshEmitters() {
    const smoke: THREE.Vector3[] = [];
    const glow: THREE.Vector3[] = [];
    for (const pb of this.buildings.values()) {
      pb.group.updateMatrix();
      for (const p of pb.res.smoke) smoke.push(p.clone().applyMatrix4(pb.group.matrix));
      for (const p of pb.res.glows) glow.push(p.clone().applyMatrix4(pb.group.matrix));
    }
    if (this.mode === 'wall') glow.push(...this.ledge.glows);
    for (const old of [this.smoke, this.glows]) if (old) { this.world.remove(old); old.geometry.dispose(); (old.material as THREE.Material).dispose(); }
    this.smoke = smokeParticles(smoke);
    this.glows = glowParticles(glow);
    this.world.add(this.smoke, this.glows);
  }

  /** Vuelve a levantar las aldeas vecinas (al fundar o mejorar una). */
  setHamlets(list: HamletState[]) {
    this.hamletList = list;
    this.hamlets.rebuild(list, this.mode, this.terrain, this.backdrop);
  }

  // ---------------------------------------------------------- expansiones
  expand(expansions: number) {
    this.rows = rowsFor(expansions);
    this.terrain.rebuild(this.rows);
    this.rebuildWater();
    this.vegetation.rebuild(this.terrain, this.rows);
    this.ledge.rebuild(this.terrain);
    if (this.backdrop.ready) this.backdrop.rebuild(this.terrain); // el borde del valle sigue al terreno
    this.hamlets.rebuild(this.hamletList, this.mode, this.terrain, this.backdrop);
    this.rebuildTerraces();
    this.refreshEmitters();
    for (const pb of this.buildings.values()) pb.group.position.y = this.terrain.getHeight(pb.group.position.x, pb.group.position.z);
    this.buildFrontier();
    if (this.gridLines) this.showGrid(true);
  }

  /** Estacas y cuerda que marcan hasta dónde se puede construir. */
  private buildFrontier() {
    for (const c of [...this.frontier.children]) { this.frontier.remove(c); (c as THREE.Mesh).geometry?.dispose(); }
    const b = new MeshBuilder();
    const z = GRID_Z_FRONT - this.rows - 0.1;
    if (this.rows >= rowsFor(MAX_EXPANSIONS)) return;
    for (let x = GRID_X0; x <= GRID_X0 + GRID_W + 0.01; x += 1) {
      const h = this.terrain.getHeight(x, z);
      b.box('timber', 0.08, 0.5, 0.08, x, h + 0.2, z, 0, 1, 0.1 * Math.sin(x * 3));
      if (x < GRID_X0 + GRID_W) b.box('clothYellow', 1.0, 0.025, 0.025, x + 0.5, h + 0.38, z, 0, 0);
    }
    const m = b.build(getMaterials());
    m.castShadow = true;
    this.frontier.add(m);
  }

  showGrid(show: boolean) {
    if (this.gridLines) { this.world.remove(this.gridLines); this.gridLines.geometry.dispose(); this.gridLines = null; }
    if (!show) return;
    const pts: number[] = [];
    const y = (x: number, z: number) => this.terrain.getHeight(x, z) + 0.04;
    const zF = GRID_Z_FRONT, zB = GRID_Z_FRONT - this.rows;
    for (let i = 0; i <= GRID_W; i++) {
      const x = GRID_X0 + i;
      for (let j = 0; j < this.rows; j++) pts.push(x, y(x, zF - j), zF - j, x, y(x, zF - j - 1), zF - j - 1);
    }
    for (let j = 0; j <= this.rows; j++) {
      const z = zF - j;
      for (let i = 0; i < GRID_W; i++) pts.push(GRID_X0 + i, y(GRID_X0 + i, z), z, GRID_X0 + i + 1, y(GRID_X0 + i + 1, z), z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.gridLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xfff0c8, transparent: true, opacity: 0.35 }));
    this.world.add(this.gridLines);
  }

  // --------------------------------------------------------------- fantasma
  setGhost(type: string | null) {
    if (this.ghost) { this.world.remove(this.ghost); this.ghost = null; }
    if (!type) return;
    const res = builders[type](1, new Rng(1));
    res.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.material = this.ghostMat; m.castShadow = false; }
    });
    const [w, d] = this.footprint(type);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), this.ghostMat);
    base.position.y = 0.05;
    this.ghost = new THREE.Group();
    this.ghost.add(res.object, base);
    this.world.add(this.ghost);
  }

  moveGhost(type: string, i: number, j: number): boolean {
    if (!this.ghost) return false;
    const [cx, cz] = this.centerOf(type, i, j);
    this.ghost.position.set(cx, this.terrain.getHeight(cx, cz), cz);
    const ok = this.canPlace(type, i, j);
    this.ghostMat.color.set(ok ? 0x9fe07a : 0xe0574a);
    return ok;
  }

  // ------------------------------------------------------------- consultas
  /** Punto del suelo (coordenadas de aldea) que toca un rayo en coordenadas de mundo. */
  groundPoint(ray: THREE.Ray): THREE.Vector3 | null {
    this.world.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(this.world.matrixWorld).invert();
    const r = ray.clone().applyMatrix4(inv);
    const p = new THREE.Vector3();
    return r.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null;
  }

  pickBuilding(raycaster: THREE.Raycaster): string | null {
    const groups = [...this.buildings.values()].map((b) => b.group);
    const hit = raycaster.intersectObjects(groups, true)[0];
    if (!hit) return null;
    let o: THREE.Object3D | null = hit.object;
    while (o && !o.userData.uid) o = o.parent;
    return o?.userData.uid ?? null;
  }

  /** ¿El punto queda recortado (delante del muro, fuera de la repisa)? */
  isCut(x: number, z: number) {
    return isCut(x, z, 0.3);
  }

  heightAt(x: number, z: number) {
    return this.terrain.getHeight(x, z);
  }

  // -------------------------------------------------------------- update
  update(dt: number) {
    this.elapsed += dt;
    this.hamlets.update(dt);
    const t = this.elapsed;
    this.time = (this.time + (dt * this.timeSpeed) / DAY_SECONDS) % 1;
    const a = (this.time - 0.25) * Math.PI * 2;
    const elev = Math.sin(a);
    this.sunDir.set(Math.cos(a) * 0.75, elev, 0.55).normalize();
    this.night = smoothstep(0.1, -0.15, elev);
    const n = this.night;
    // Sol o luna
    const moon = n > 0.5;
    const ld = moon ? this.sunDir.clone().multiplyScalar(-1) : this.sunDir.clone();
    ld.y = Math.max(ld.y, 0.25);
    ld.normalize();
    this.sun.target.position.set(0, 0, -4); // centro del burgo más el fondo excavado
    this.sun.position.copy(ld).multiplyScalar(34).add(this.sun.target.position);
    const sunCol = new THREE.Color(this.biome.sun).lerp(new THREE.Color(0xffa060), 1 - smoothstep(0.05, 0.4, elev));
    this.sun.color.copy(moon ? new THREE.Color(0x9fb4ff) : sunCol);
    this.sun.intensity = moon ? 1.0 * n : 2.4 * smoothstep(-0.1, 0.3, elev) + 0.1;
    this.hemi.color.set(this.biome.skyTop).lerp(new THREE.Color(0x4a5a9a), n);
    this.hemi.groundColor.set(this.biome.grass).multiplyScalar(0.5).lerp(new THREE.Color(0x1a1a2a), n);
    this.hemi.intensity = (1.1 - n * 0.35) * (this.iblOn ? 0.45 : 1);
    this.envIntensity = 0.62 * (1 - n * 0.78) * (0.55 + 0.45 * smoothstep(-0.1, 0.35, elev));
    // Clima: nubes que tapan el sol, relámpagos que lo iluminan todo
    const wx = this.weather;
    const flash = wx.update(dt, t);
    this.sun.intensity *= 1 - wx.cloud * 0.72;
    this.hemi.intensity = this.hemi.intensity * (1 - wx.cloud * 0.12) + flash * 3.5;
    this.envIntensity *= 1 - wx.cloud * 0.25;
    this.sky.uniforms.uCloud.value = wx.cloud;
    this.sky.uniforms.uFlash.value = flash;
    setNightFactor(n);
    windUniform.value = t;
    // Agua, cielo y partículas
    this.water.update(t, n, this.sunDir);
    this.sky.uniforms.uNight.value = n;
    this.sky.uniforms.uSunDir.value.copy(this.sunDir);
    this.sky.uniforms.uTime.value = t;
    if (this.backdrop.group.visible) {
      this.backdrop.update(n);
      hazeUniforms.uHazeColor.value.set(this.biome.skyHorizon).lerp(HAZE_TMP.set(this.biome.fog), 0.35).lerp(HAZE_TMP.set(0x121a30), n);
      hazeUniforms.uHazeDensity.value = (Math.min(this.biome.fogDensity, 0.022) * 0.8 + 0.002) * (1 + this.weather.fog * 2.5 + this.weather.rain);
      hazeUniforms.uHazeColor.value.lerp(HAZE_TMP.set(0x8a929a), this.weather.cloud * 0.5 * (1 - n));
    }
    for (const p of [this.ambient, this.smoke, this.glows]) {
      if (!p) continue;
      const u = (p.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = t;
      if (u.uNight) u.uNight.value = n;
    }
    // Partes animadas
    for (const pb of this.buildings.values()) {
      for (const s of pb.res.spinners) { if (s.userData.sway) { s.rotation.y = Math.sin(t * 1.7 + s.id) * 0.28; s.scale.x = 1 - Math.abs(Math.sin(t * 1.7 + s.id)) * 0.12; } else s.rotation.z -= dt * 0.9; }
      for (const b of pb.res.bobbers) { b.position.y += Math.sin(t * 2) * 0.002; b.rotation.y += dt; }
    }
    // Aparición elástica de edificios nuevos
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.t += dt / 0.7;
      const k = Math.min(p.t, 1);
      const s = 1 + Math.sin(k * Math.PI * 2.5) * (1 - k) * 0.35;
      p.obj.scale.set(s * Math.min(1, k * 3), Math.min(1, k * 3) * (2 - s), s * Math.min(1, k * 3));
      if (k >= 1) { p.obj.scale.setScalar(1); this.pops.splice(i, 1); }
    }
  }

  /** Niebla del burgo: en la pared la cámara queda lejos (al otro lado del hueco), así que se suaviza; el valle usa su propia neblina. */
  get fogDensity() {
    const w = this.weather;
    return this.biome.fogDensity * (this.mode === 'wall' ? 0.5 : 1) * (1 + w.fog * 2.8 + w.rain * 0.7 + w.snow * 0.6);
  }

  get fogColor() {
    return new THREE.Color(this.biome.fog).lerp(new THREE.Color(0x9aa3ab), this.weather.cloud * 0.45).lerp(new THREE.Color(0x101a30), this.night);
  }

  static get WIDTH() {
    return TERRAIN_W;
  }
  static get FRONT() {
    return FRONT_Z;
  }
}
