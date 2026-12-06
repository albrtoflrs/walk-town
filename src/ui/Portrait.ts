import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GoblinModel, Appearance } from '../goblins/GoblinModel';
import { builders } from '../world/buildings';
import { Rng } from '../util/random';

/**
 * Estudio fotográfico para la interfaz: un solo contexto WebGL pequeño que pinta
 * retratos de duendes (miniaturas cacheadas) y vistas 3D vivas que se pueden girar.
 */
class Studio {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(26, 1, 0.01, 20);
  holder = new THREE.Group();

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    pm.dispose();
    const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
    key.position.set(1.2, 2, 2);
    const rim = new THREE.DirectionalLight(0xbcd4ff, 1.6);
    rim.position.set(-1.5, 1.2, -1.8);
    const fill = new THREE.HemisphereLight(0xfff4e0, 0x5a4a3a, 0.5);
    this.scene.add(key, rim, fill, this.holder);
  }

  /** Coloca el modelo y encuadra cuerpo entero o sólo cabeza. */
  frame(model: GoblinModel, framing: 'full' | 'head', w: number, h: number, yaw: number) {
    this.holder.clear();
    this.holder.add(model.root);
    model.root.rotation.y = yaw;
    const H = model.height;
    this.camera.aspect = w / h;
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    if (framing === 'head') {
      const cy = model.faceY - model.headR * 0.35;
      const dist = (model.headR * 2.3) / Math.tan(fov / 2);
      this.camera.position.set(0, cy + model.headR * 0.3, dist);
      this.camera.lookAt(0, cy, 0);
    } else {
      const cy = H * 0.5;
      const dist = (H * 0.56) / Math.tan(fov / 2);
      this.camera.position.set(0, cy + H * 0.08, dist);
      this.camera.lookAt(0, cy, 0);
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }
}

let studio: Studio | null = null;
const getStudio = () => (studio ??= new Studio());
const cache = new Map<string, string>();

/** Miniatura (dataURL) de un duende con un aspecto dado. Se cachea por aspecto. */
export function portrait(app: Appearance, framing: 'full' | 'head' = 'head', size = 160): string {
  const key = JSON.stringify([app, framing, size]);
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const s = getStudio();
    const m = new GoblinModel({ ...app, scale: 1 });
    m.animate('idle', 0, 0.8);
    m.head.rotation.set(0, 0.25, 0);
    s.frame(m, framing, size, framing === 'full' ? Math.round(size * 1.3) : size, -0.35);
    const url = s.render().toDataURL('image/png');
    m.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    if (cache.size > 120) cache.delete(cache.keys().next().value!);
    cache.set(key, url);
    return url;
  } catch {
    return '';
  }
}

/** Miniatura (dataURL) de un edificio a un nivel dado, en vista de tres cuartos. */
export function buildingThumb(type: string, level = 1, size = 150): string {
  const key = `b:${type}:${level}:${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const fn = builders[type];
  if (!fn) return '';
  try {
    const s = getStudio();
    const res = fn(level, new Rng(7));
    const obj = res.object;
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() * 0.5;
    const holder = s.holder;
    holder.clear();
    holder.add(obj);
    s.camera.aspect = 1;
    const fov = THREE.MathUtils.degToRad(s.camera.fov);
    const dist = r / Math.sin(fov / 2) * 0.92;
    const dir = new THREE.Vector3(0.62, 0.5, 1).normalize();
    s.camera.position.copy(c).addScaledVector(dir, dist);
    s.camera.lookAt(c.x, c.y - r * 0.05, c.z);
    s.camera.updateProjectionMatrix();
    s.renderer.setSize(size, size, false);
    const url = s.render().toDataURL('image/png');
    holder.clear();
    obj.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    cache.set(key, url);
    return url;
  } catch {
    return '';
  }
}

/** Vista 3D viva dentro de un elemento: el duende respira, parpadea y se gira arrastrando. */
export class LivePreview {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private model: GoblinModel;
  private yaw = -0.4;
  private vel = 0.35;
  private drag: number | null = null;
  private raf = 0;
  private t0 = performance.now();
  private action = 'idle';
  private actionUntil = 0;
  private key = '';
  alive = true;

  constructor(private host: HTMLElement, app: Appearance) {
    this.model = new GoblinModel({ ...app, scale: 1 });
    this.key = JSON.stringify(app);
    this.canvas.className = 'live-preview';
    host.append(this.canvas);
    this.canvas.addEventListener('pointerdown', (e) => { this.drag = e.clientX; this.vel = 0; this.canvas.setPointerCapture(e.pointerId); e.stopPropagation(); });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.drag === null) return;
      const d = (e.clientX - this.drag) * 0.012;
      this.yaw += d;
      this.vel = d * 30;
      this.drag = e.clientX;
    });
    const up = () => { this.drag = null; };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.canvas.addEventListener('dblclick', () => this.play('dance', 2.5));
    this.loop();
  }

  /** Cambia el aspecto con un pequeño salto de alegría. */
  set(app: Appearance) {
    const k = JSON.stringify(app);
    if (k === this.key) return;
    this.key = k;
    this.model.rebuild({ ...app, scale: 1 });
    this.play('happy', 0.9);
  }

  /** Pasa la vista a otro contenedor (cuando la hoja se vuelve a pintar). */
  attach(host: HTMLElement) {
    this.host = host;
    host.append(this.canvas);
  }

  play(action: string, secs: number) {
    this.action = action;
    this.actionUntil = performance.now() + secs * 1000;
  }

  private loop = () => {
    if (!this.canvas.isConnected) { this.dispose(); return; }
    this.raf = requestAnimationFrame(this.loop);
    if (!this.canvas.closest('.open')) return; // hoja cerrada: no pintar
    const r = this.host.getBoundingClientRect();
    const w = Math.max(64, Math.round(r.width)), h = Math.max(64, Math.round(r.height));
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) { this.canvas.width = w * dpr; this.canvas.height = h * dpr; }
    const now = performance.now();
    const t = (now - this.t0) / 1000;
    if (this.drag === null) { this.yaw += this.vel * 0.016; this.vel += (0.35 - this.vel) * 0.03; }
    if (now > this.actionUntil) this.action = 'idle';
    this.model.animate(this.action, t * 0.6, t);
    const s = getStudio();
    s.frame(this.model, 'full', w * dpr, h * dpr, this.yaw);
    const img = s.render();
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.drawImage(img, 0, 0);
  };

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.model.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
