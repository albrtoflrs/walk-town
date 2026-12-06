import * as THREE from 'three';
import { getEnvironment } from '../gfx/env';
import { Game } from '../game/Game';
import { particleViewport } from '../world/Particles';
import { OPENING } from '../world/Portal';
import { WALL_Z, TERRAIN_W, TERRAIN_D } from '../world/layout';
import { el } from '../ui/UI';
import { icon } from '../ui/icons';

type Surface = 'wall' | 'floor';

export async function arSupported(): Promise<boolean> {
  try {
    return !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar'));
  } catch {
    return false;
  }
}

/**
 * Realidad aumentada con WebXR: detecta paredes/suelo (hit-test), crea un ancla
 * en el mundo real y mantiene el burgo fijo mientras caminas a su alrededor.
 */
export class ARView {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 50);
  private session: XRSession | null = null;
  private refSpace: XRReferenceSpace | null = null;
  private hitSource: XRHitTestSource | null = null;
  private reticle: THREE.Group;
  private wallReticle: THREE.LineLoop;
  private floorReticle: THREE.Mesh;
  private lastHit: XRHitTestResult | null = null;
  private lastHitPose = new THREE.Matrix4();
  private hitValid = false;
  private anchor: XRAnchor | null = null;
  private anchorPose = new THREE.Matrix4();
  private placed = false;
  private surface: Surface;
  private width: number; // ancho real del burgo en metros
  private yaw = 0;
  private raycaster = new THREE.Raycaster();
  private bar: HTMLElement;
  private shadowCatcher: THREE.Mesh;
  private desiredRot = new THREE.Quaternion();
  onEnd: (() => void) | null = null;
  onPlaced: (() => void) | null = null;

  constructor(private renderer: THREE.WebGLRenderer, private game: Game, private uiRoot: HTMLElement) {
    this.surface = game.save.mode === 'floor' ? 'floor' : 'wall';
    this.width = this.surface === 'wall' ? 1.0 : 0.8;
    const v = game.village;
    game.setPlaceMode(this.surface, true);
    v.root.matrixAutoUpdate = false;
    v.root.visible = false;
    this.scene.add(v.root);
    this.scene.fog = new THREE.FogExp2(v.fogColor, v.fogDensity);
    this.scene.environment = getEnvironment();
    v.iblOn = !!this.scene.environment;

    // Retículas: marco del hueco (pared) o elipse (suelo)
    this.reticle = new THREE.Group();
    this.reticle.matrixAutoUpdate = false;
    const rect = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, -0.5, 0), new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(-0.5, 0.5, 0)]);
    this.wallReticle = new THREE.LineLoop(rect, new THREE.LineBasicMaterial({ color: 0xffd27a }));
    this.floorReticle = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.5, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9 }));
    this.reticle.add(this.wallReticle, this.floorReticle);
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    this.shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(TERRAIN_W * 2, TERRAIN_D * 2).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.4 }));
    this.shadowCatcher.position.y = -2.62;
    this.shadowCatcher.receiveShadow = true;
    v.world.add(this.shadowCatcher);

    this.bar = el(`<div id="arbar">
      <div class="hint parchment"><b class="h-title">Buscando superficie…</b><span class="h-text">Mueve el teléfono despacio apuntando a una pared con buena luz.</span></div>
      <div class="sizer wood nail"><span class="carved">Tamaño</span><input type="range" min="0.25" max="6" step="0.05" value="${this.width}"><span class="carved sz">${this.width.toFixed(2)} m</span></div>
      <div class="row" style="justify-content:center">
        <button class="btn wood carved" data-a="surface">${icon(this.surface === 'wall' ? 'floor' : 'wall')} ${this.surface === 'wall' ? 'Usar piso' : 'Usar pared'}</button>
        <button class="btn wood carved hidden" data-a="rotate">${icon('rotate')} Girar</button>
        <button class="btn wax hidden" data-a="place">Fundar aquí</button>
        <button class="btn wax hidden" data-a="done">Listo</button>
      </div>
    </div>`);
    uiRoot.append(this.bar);
    const range = this.bar.querySelector('input') as HTMLInputElement;
    range.addEventListener('input', () => {
      this.width = Number(range.value);
      this.bar.querySelector('.sz')!.textContent = `${this.width.toFixed(2)} m`;
      this.applyTransform();
    });
    this.bar.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest('[data-a]')?.getAttribute('data-a');
      if (a === 'surface') this.setSurface(this.surface === 'wall' ? 'floor' : 'wall');
      if (a === 'rotate') { this.yaw += Math.PI / 4; this.applyTransform(); }
      if (a === 'place') this.place();
      if (a === 'done') this.showBar(false);
    });
  }

  private get scale() {
    return this.width / TERRAIN_W;
  }

  async start(): Promise<void> {
    const session = await navigator.xr!.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['anchors', 'dom-overlay', 'local-floor', 'plane-detection'],
      domOverlay: { root: this.uiRoot },
    } as XRSessionInit);
    this.session = session;
    document.body.classList.add('in-ar');
    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);
    this.refSpace = this.renderer.xr.getReferenceSpace();
    const viewer = await session.requestReferenceSpace('viewer');
    this.hitSource = (await session.requestHitTestSource?.({ space: viewer })) ?? null;
    session.addEventListener('select', this.onSelect as EventListener);
    session.addEventListener('end', this.onSessionEnd);
    particleViewport.value = innerHeight * devicePixelRatio;
  }

  end() {
    this.session?.end();
  }

  private onSessionEnd = () => {
    this.hitSource?.cancel();
    this.hitSource = null;
    this.session = null;
    document.body.classList.remove('in-ar');
    this.onEnd?.();
  };

  private setSurface(s: Surface) {
    this.surface = s;
    this.game.save.mode = s;
    this.game.setPlaceMode(s, true);
    const btn = this.bar.querySelector('[data-a="surface"]')!;
    btn.innerHTML = `${icon(s === 'wall' ? 'floor' : 'wall')} ${s === 'wall' ? 'Usar piso' : 'Usar pared'}`;
    this.bar.querySelector('[data-a="rotate"]')!.classList.toggle('hidden', s === 'wall' || !this.placed);
    this.placed = false;
    this.anchor?.delete?.();
    this.anchor = null;
    this.game.village.root.visible = false;
    this.showBar(true);
  }

  /** Vuelve al modo de colocación (botón "Mover"). */
  replace() {
    this.placed = false;
    this.anchor?.delete?.();
    this.anchor = null;
    this.game.village.root.visible = false;
    this.showBar(true);
  }

  private showBar(v: boolean) {
    this.bar.classList.toggle('hidden', !v);
    this.bar.querySelector('[data-a="place"]')!.classList.toggle('hidden', this.placed);
    this.bar.querySelector('[data-a="done"]')!.classList.toggle('hidden', !this.placed);
    this.bar.querySelector('[data-a="rotate"]')!.classList.toggle('hidden', this.surface === 'wall' || !this.placed);
    this.bar.querySelector('.hint')!.classList.toggle('hidden', this.placed);
  }

  private onSelect = (ev: XRInputSourceEvent) => {
    if (!this.placed) { this.place(); return; }
    // Toque en el mundo: rayo desde el dedo
    const pose = ev.frame.getPose(ev.inputSource.targetRaySpace, this.refSpace!);
    if (!pose) return;
    const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
    const origin = new THREE.Vector3().setFromMatrixPosition(m);
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(m);
    this.raycaster.set(origin, dir);
    this.raycaster.camera = this.renderer.xr.getCamera();
    this.game.tap(this.raycaster);
  };

  private async place() {
    if (!this.hitValid || !this.lastHit) return;
    this.anchorPose.copy(this.lastHitPose);
    this.computeDesiredRotation();
    this.placed = true;
    this.game.village.root.visible = true;
    this.reticle.visible = false;
    this.applyTransform();
    this.showBar(true);
    this.onPlaced?.();
    try {
      const a = await this.lastHit.createAnchor?.();
      if (a) this.anchor = a;
    } catch {
      /* sin anclas: el espacio 'local' ya es fijo al mundo, sólo perdemos la corrección fina */
    }
  }

  /** Orientación del burgo: en pared mira hacia fuera de ella; en el suelo, hacia ti. */
  private computeDesiredRotation() {
    const hitRot = new THREE.Quaternion().setFromRotationMatrix(this.anchorPose);
    const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(hitRot);
    const up = new THREE.Vector3(0, 1, 0);
    let z: THREE.Vector3;
    if (this.surface === 'wall') {
      z = normal.clone().setY(0).normalize();
      if (z.lengthSq() < 0.5) z.set(0, 0, 1);
    } else {
      const hitPos = new THREE.Vector3().setFromMatrixPosition(this.anchorPose);
      const cam = new THREE.Vector3().setFromMatrixPosition(this.renderer.xr.getCamera().matrixWorld);
      z = cam.sub(hitPos).setY(0).normalize();
    }
    const x = new THREE.Vector3().crossVectors(up, z).normalize();
    const basis = new THREE.Matrix4().makeBasis(x, up, z);
    const world = new THREE.Quaternion().setFromRotationMatrix(basis);
    // Rotación relativa al ancla (constante aunque el ancla se corrija)
    this.desiredRot.copy(hitRot).invert().multiply(world);
  }

  private applyTransform() {
    const v = this.game.village;
    const s = this.scale;
    v.setScale(s);
    if (!this.placed) return;
    const off = this.surface === 'wall' ? new THREE.Vector3(0, -(OPENING.y0 + OPENING.y1) / 2, -WALL_Z) : new THREE.Vector3(0, 2.62, 0);
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.surface === 'floor' ? this.yaw : 0);
    const rot = this.desiredRot.clone().multiply(yawQ);
    const local = new THREE.Matrix4().compose(off.clone().multiplyScalar(s).applyQuaternion(rot), rot, new THREE.Vector3(s, s, s));
    v.root.matrix.multiplyMatrices(this.anchorPose, local);
    v.root.matrixWorldNeedsUpdate = true;
    this.shadowCatcher.visible = this.surface === 'floor';
    (this.scene.fog as THREE.FogExp2).density = this.game.village.fogDensity / s * (this.surface === 'floor' ? 0.4 : 1);
  }

  update(dt: number, frame?: XRFrame) {
    const v = this.game.village;
    if (frame && this.refSpace) {
      if (!this.placed && this.hitSource) {
        const hits = frame.getHitTestResults(this.hitSource);
        this.hitValid = false;
        if (hits.length) {
          const pose = hits[0].getPose(this.refSpace);
          if (pose) {
            this.lastHit = hits[0];
            this.lastHitPose.fromArray(pose.transform.matrix);
            const n = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(this.lastHitPose));
            const isWall = Math.abs(n.y) < 0.35;
            const isFloor = n.y > 0.75;
            this.hitValid = this.surface === 'wall' ? isWall : isFloor;
            this.updateReticle();
          }
        } else this.reticle.visible = false;
        this.setHint();
      }
      if (this.placed && this.anchor) {
        const p = frame.getPose(this.anchor.anchorSpace, this.refSpace);
        if (p) { this.anchorPose.fromArray(p.transform.matrix); this.applyTransform(); }
      }
    }
    // Rayo del centro de la pantalla para el edificio fantasma
    const cam = this.renderer.xr.getCamera();
    if (this.game.buildType && this.placed) {
      const o = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
      const d = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld);
      this.game.hover(new THREE.Ray(o, d));
    }
    this.game.cameraLocal.copy(v.world.worldToLocal(new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)));
    (this.scene.fog as THREE.FogExp2).color.copy(v.fogColor);
    if (this.placed) this.game.update(dt);
    this.scene.environmentIntensity = this.game.village.envIntensity;
    this.renderer.render(this.scene, this.camera);
  }

  private updateReticle() {
    const s = this.scale;
    const r = this.reticle;
    const hitPos = new THREE.Vector3().setFromMatrixPosition(this.lastHitPose);
    const hitRot = new THREE.Quaternion().setFromRotationMatrix(this.lastHitPose);
    const n = new THREE.Vector3(0, 1, 0).applyQuaternion(hitRot);
    let q: THREE.Quaternion;
    if (this.surface === 'wall' && Math.abs(n.y) < 0.35) {
      const z = n.clone().setY(0).normalize();
      const x = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), z);
      q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3(0, 1, 0), z));
      r.matrix.compose(hitPos, q, new THREE.Vector3((OPENING.x1 - OPENING.x0) * s, (OPENING.y1 - OPENING.y0) * s, 1));
    } else {
      q = hitRot;
      r.matrix.compose(hitPos, q, new THREE.Vector3(TERRAIN_W * s, 1, TERRAIN_D * s));
    }
    this.wallReticle.visible = this.surface === 'wall';
    this.floorReticle.visible = this.surface === 'floor';
    const col = this.hitValid ? 0xffd27a : 0xd0574a;
    (this.wallReticle.material as THREE.LineBasicMaterial).color.set(col);
    (this.floorReticle.material as THREE.MeshBasicMaterial).color.set(col);
    r.visible = true;
  }

  private setHint() {
    const t = this.bar.querySelector('.h-title')!, x = this.bar.querySelector('.h-text')!;
    const btn = this.bar.querySelector('[data-a="place"]')!;
    btn.toggleAttribute('disabled', !this.hitValid);
    if (!this.lastHit) {
      t.textContent = 'Buscando superficie…';
      x.textContent = this.surface === 'wall' ? 'Apunta a una pared lisa con buena luz y mueve el teléfono despacio.' : 'Apunta al piso y mueve el teléfono en círculos suaves.';
    } else if (!this.hitValid) {
      t.textContent = this.surface === 'wall' ? 'Eso no parece una pared' : 'Eso no parece el piso';
      x.textContent = 'Si tu pared no se detecta, prueba con una que tenga cuadros, enchufes o textura.';
    } else {
      t.textContent = `Toca para fundar ${this.game.save.cityName}`;
      x.textContent = 'Ajusta el tamaño antes o después de colocarlo.';
    }
  }

  dispose() {
    this.session?.removeEventListener('select', this.onSelect as EventListener);
    this.bar.remove();
    this.game.village.root.matrixAutoUpdate = true;
  }
}
