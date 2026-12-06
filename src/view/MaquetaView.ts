import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Game } from '../game/Game';
import { particleViewport } from '../world/Particles';
import { el } from '../ui/UI';
import { icon } from '../ui/icons';
import { Post } from '../gfx/Post';
import { getEnvironment } from '../gfx/env';

/**
 * Vista sin cámara: el burgo como maqueta sobre la mesa o incrustado en una pared pintada.
 * Funciona en cualquier dispositivo (iPhone, escritorio, Android sin AR).
 */
export class MaquetaView {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private down: { x: number; y: number; t: number } | null = null;
  private follow: string | null = null;
  private followBtn: HTMLElement;
  private shadowCatcher: THREE.Mesh;
  private savedCam = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  private focus: { kind: 'goblin' | 'building'; id: string } | null = null;
  private focusT = 0;
  /** Punto al que volar (p. ej. una aldea vecina). */
  private focusPoint: { p: THREE.Vector3; near: number } | null = null;
  private post: Post;

  constructor(private renderer: THREE.WebGLRenderer, private game: Game, private uiRoot: HTMLElement) {
    const v = game.village;
    game.setPlaceMode(game.save.mode === 'wall' ? 'wall' : 'floor', false);
    v.setScale(1);
    this.scene.add(v.root);
    this.scene.fog = new THREE.FogExp2(v.fogColor, v.fogDensity);
    this.scene.environment = getEnvironment();
    this.scene.background = backdropTexture();
    v.iblOn = !!this.scene.environment;
    this.camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 800);
    const wall = game.save.mode === 'wall';
    // Encuadre según la orientación de la pantalla: en pared se ve el marco completo
    const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(21)) * (innerWidth / innerHeight));
    if (wall) {
      const d = THREE.MathUtils.clamp(15.5 / Math.tan(hfov / 2), 18, 44);
      this.camera.position.set(0, 4 + d * 0.22, 11 + d);
    } else {
      const dist = THREE.MathUtils.clamp(17 / (2 * Math.tan(hfov / 2)), 22, 70);
      this.camera.position.set(0, dist * 0.55, 1 + dist * 0.8);
    }
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.target.set(0, wall ? 2.6 : 1.2, wall ? 4 : 1);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 90;
    this.controls.maxPolarAngle = wall ? Math.PI * 0.53 : Math.PI * 0.47;
    this.controls.minPolarAngle = 0.15;
    if (wall) { this.controls.minAzimuthAngle = -1.1; this.controls.maxAzimuthAngle = 1.1; }
    this.controls.zoomToCursor = true;
    this.controls.update();

    // Sombra sobre la "mesa" para que la maqueta se asiente
    this.shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
    this.shadowCatcher.position.y = -2.62;
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.visible = !wall;
    v.world.add(this.shadowCatcher);

    this.post = new Post(renderer, this.scene, this.camera);
    document.body.classList.add('maqueta');
    const c = renderer.domElement;
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointermove', this.onMove);
    addEventListener('resize', this.onResize);
    this.onResize();

    // Al seleccionar algo, la cámara se acerca suavemente
    const lookHamlet = (slot: string) => {
      const c = v.hamlets.centers.get(slot);
      if (!c || this.follow || v.mode === 'wall' || game.quiet) return;
      this.focus = null;
      this.focusPoint = { p: c.clone(), near: game.save.mode === 'wall' ? 26 : 20 };
      this.focusT = 0;
    };
    game.on('hamlets', lookHamlet);
    game.on('look-hamlet', lookHamlet);
    game.on('select', (sel) => {
      this.focusPoint = null;
      if (!sel || this.follow) { this.focus = null; return; }
      this.focus = sel;
      this.focusT = 0;
    });

    this.followBtn = el(`<button class="btn wax hidden" style="position:fixed;left:12px;top:calc(110px + var(--safe-top))">${icon('back')} Salir</button>`);
    this.followBtn.style.pointerEvents = 'auto';
    this.followBtn.addEventListener('click', () => this.enter(null));
    uiRoot.append(this.followBtn);
  }

  private onResize = () => {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.post?.setSize(innerWidth, innerHeight);
    particleViewport.value = innerHeight * this.renderer.getPixelRatio();
  };

  private rayFrom(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster;
  }

  private onDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  private onUp = (e: PointerEvent) => {
    if (!this.down) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    if (moved < 8 && performance.now() - this.down.t < 450) this.game.tap(this.rayFrom(e));
    this.down = null;
  };
  private onMove = (e: PointerEvent) => {
    if (this.game.buildType) this.game.hover(this.rayFrom(e).ray);
  };

  /** "Entrar" al burgo: la cámara baja a la altura de un duende y lo sigue. */
  enter(goblinId: string | null) {
    if (goblinId && !this.follow) {
      this.savedCam.pos.copy(this.camera.position);
      this.savedCam.target.copy(this.controls.target);
    }
    this.follow = goblinId;
    this.controls.enabled = !goblinId;
    this.followBtn.classList.toggle('hidden', !goblinId);
    if (!goblinId) {
      this.camera.position.copy(this.savedCam.pos);
      this.controls.target.copy(this.savedCam.target);
      this.controls.update();
    }
    this.camera.fov = goblinId ? 60 : 42;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number) {
    const v = this.game.village;
    (this.scene.fog as THREE.FogExp2).color.copy(v.fogColor);
    // Al alejarse para ver las aldeas vecinas, la bruma se aclara (si no, todo queda lechoso)
    const camD = this.camera.position.distanceTo(this.controls.target);
    (this.scene.fog as THREE.FogExp2).density = v.mode === 'wall' ? v.fogDensity : v.fogDensity * THREE.MathUtils.clamp(28 / camD, 0.15, 1);
    if (this.follow) {
      const g = this.game.goblin(this.follow);
      if (g && g.model.root.visible) {
        const back = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.model.root.rotation.y);
        const want = g.pos.clone().addScaledVector(back, 2.2).add(new THREE.Vector3(0, 1.3, 0));
        this.camera.position.lerp(want, Math.min(1, dt * 3));
        this.camera.lookAt(g.pos.x, g.pos.y + 0.6, g.pos.z);
      }
    } else {
      if ((this.focus || this.focusPoint) && this.focusT < (this.focusPoint ? 1.8 : 1.2)) {
        this.focusT += dt;
        let p: THREE.Vector3 | null = this.focusPoint?.p ?? null;
        let near = this.focusPoint?.near ?? 9;
        if (!this.focus) { /* punto fijo */ }
        else if (this.focus.kind === 'goblin') { const g = this.game.goblin(this.focus.id); if (g) p = g.pos.clone().add(new THREE.Vector3(0, 0.5, 0)); }
        else { const b = this.game.village.buildings.get(this.focus.id); if (b) { p = b.group.position.clone().add(new THREE.Vector3(0, 0.8, 0)); near = 13; } }
        if (p) {
          const k = Math.min(1, dt * 3);
          const off = this.camera.position.clone().sub(this.controls.target);
          const len = THREE.MathUtils.lerp(off.length(), near, k);
          this.controls.target.lerp(p, k);
          // En pantallas verticales la hoja tapa la mitad inferior: elevamos el encuadre
          this.camera.position.copy(this.controls.target).add(off.setLength(len));
        }
      }
      this.controls.update();
    }
    this.game.cameraLocal.copy(v.world.worldToLocal(this.camera.position.clone()));
    this.game.update(dt);
    this.scene.environmentIntensity = v.envIntensity;
    this.post.setMiniature(!this.follow);
    this.post.render(dt);
  }

  dispose() {
    const c = this.renderer.domElement;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointermove', this.onMove);
    removeEventListener('resize', this.onResize);
    this.controls.dispose();
    this.post.dispose();
    (this.scene.background as THREE.Texture | null)?.dispose();
    this.followBtn.remove();
    document.body.classList.remove('maqueta');
  }
}

/** Fondo de la maqueta: el mismo degradado cálido de la página (el postprocesado no deja ver el CSS detrás). */
function backdropTexture(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 256;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#3a2a1c');
  g.addColorStop(0.55, '#1a110b');
  g.addColorStop(1, '#0d0805');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
