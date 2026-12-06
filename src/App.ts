import * as THREE from 'three';
import { LoadingScreen } from './loading/LoadingScreen';
import { getTextures, loadPhotoTextures } from './world/textures';
import { loadFoliageTextures } from './world/foliage';
import { getMaterials } from './world/materials';
import { initPhysics } from './physics/Physics';
import { arSupported, ARView } from './xr/ARView';
import { MaquetaView } from './view/MaquetaView';
import { showMenu } from './ui/Menu';
import { loadSave, writeSave } from './game/Save';
import { cloud } from './net/cloud';
import { Game } from './game/Game';
import { UI } from './ui/UI';
import { quality, applyRendererQuality } from './gfx/quality';
import { loadEnvironment } from './gfx/env';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class App {
  private renderer: THREE.WebGLRenderer;
  private uiRoot: HTMLElement;
  private loading: LoadingScreen | null = null;
  private view: MaquetaView | ARView | null = null;
  private game: Game | null = null;
  private ui: UI | null = null;
  private timer = new THREE.Timer();
  private arOk = false;

  constructor() {
    const canvas = document.getElementById('scene') as HTMLCanvasElement;
    this.uiRoot = document.getElementById('ui')!;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    // Densidad de píxeles y sombras según el nivel de calidad del dispositivo
    applyRendererQuality(this.renderer);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.xr.enabled = true;
    this.renderer.setAnimationLoop(this.loop);
    document.addEventListener('visibilitychange', () => document.hidden && this.game?.persist(true));
    addEventListener('pagehide', () => this.game?.persist(true));
  }

  private loop = (_t: number, frame?: XRFrame) => {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    if (this.view instanceof ARView) this.view.update(dt, frame);
    else if (this.view) this.view.update(dt);
    else if (this.loading) this.loading.update(dt);
  };

  async start() {
    this.loading = new LoadingScreen(this.renderer, this.uiRoot);
    const t0 = performance.now();
    const L = this.loading;
    L.setProgress(0.05);
    await Promise.race([Promise.all([document.fonts.load('40px "IM Fell English SC"'), document.fonts.load('18px "EB Garamond"')]), wait(2500)]);
    L.setProgress(0.15);
    await Promise.race([loadPhotoTextures(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()), quality().hdTextures, (f) => L.setProgress(0.15 + f * 0.2)), wait(15000)]);
    await Promise.race([loadFoliageTextures(Math.min(4, this.renderer.capabilities.getMaxAnisotropy())), wait(8000)]);
    await Promise.race([loadEnvironment(this.renderer), wait(8000)]);
    await nextFrame();
    getTextures();
    getMaterials();
    L.setProgress(0.4);
    await nextFrame();
    L.build();
    L.setProgress(0.55);
    await nextFrame();
    const phys = initPhysics().catch((e) => console.warn('Física no disponible', e));
    this.arOk = await arSupported();
    L.setProgress(0.7);
    await phys;
    L.setProgress(0.9);
    // Que se pueda disfrutar el viaje por el bosque aunque cargue rápido
    const minTime = 6500;
    while (performance.now() - t0 < minTime) {
      await wait(250);
      L.setProgress(0.9 + 0.1 * Math.min(1, (performance.now() - t0) / minTime));
    }
    L.setProgress(1);
    await L.waitEnter();
    await this.menu();
  }

  private async menu() {
    const res = await showMenu(this.uiRoot, await this.syncedSave(), this.arOk);
    // Deja pintar el aviso «Preparando…» antes del trabajo pesado
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    if (this.loading) { this.loading.dispose(); this.loading = null; }
    try {
      await this.startGame(res.save, res.view);
    } catch (e) {
      console.error(e);
      this.stopGame();
      throw e;
    }
  }

  /** Guardado local, o el de la nube si es más reciente (jugar en varios dispositivos). */
  private async syncedSave() {
    const local = loadSave();
    try {
      await Promise.race([cloud.whenReady(), wait(2500)]);
      if (!cloud.signedIn) return local;
      const use = await Promise.race([cloud.reconcile(local), wait(4000).then(() => local)]);
      if (use && use !== local) writeSave(use);
      return use;
    } catch (e) {
      console.warn('Nube no disponible', e);
      return local;
    }
  }

  /** Sustituye el burgo en juego por otro (p. ej. el guardado en la cuenta). */
  private loadOther(save: Game['save'], ar: boolean) {
    if (this.game) this.game.discarded = true;
    writeSave(save);
    if (ar && this.view instanceof ARView) this.view.end();
    else { this.stopGame(); void this.startGame(save, 'maqueta'); }
  }

  private async startGame(save: Game['save'], viewKind: 'ar' | 'maqueta'): Promise<void> {
    this.stopGame();
    const game = new Game(save);
    this.game = game;
    game.persist();
    if (viewKind === 'ar' && this.arOk) {
      const ar = new ARView(this.renderer, game, this.uiRoot);
      this.view = ar;
      this.ui = new UI(this.uiRoot, game, { ar: true, onMenu: () => ar.end(), onReplace: () => ar.replace(), onLoadSave: (s) => this.loadOther(s, true) });
      this.ui.setHudVisible(false);
      ar.onPlaced = () => this.ui?.setHudVisible(true);
      ar.onEnd = () => { game.persist(); this.stopGame(); this.menu(); };
      try {
        await ar.start();
      } catch (e) {
        console.warn(e);
        this.ui.toast('No se pudo iniciar la cámara AR. Abrimos la maqueta.', 'warn');
        this.stopGame();
        return this.startGame(save, 'maqueta');
      }
    } else {
      const mv = new MaquetaView(this.renderer, game, this.uiRoot);
      this.view = mv;
      this.ui = new UI(this.uiRoot, game, { ar: false, onMenu: () => { game.persist(true); this.stopGame(); this.menu(); }, onEnter: (id) => mv.enter(id), onLoadSave: (s) => this.loadOther(s, false) });
    }
  }

  private stopGame() {
    this.view?.dispose();
    this.ui?.dispose();
    this.view = null;
    this.ui = null;
    this.game = null;
  }
}
