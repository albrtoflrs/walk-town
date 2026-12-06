import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode,
  VignetteEffect, TiltShiftEffect, HueSaturationEffect, BrightnessContrastEffect, KernelSize,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { quality } from './quality';

/**
 * Postprocesado de la maqueta (no se usa en AR: allí la cámara del teléfono compone la imagen).
 * Oclusión ambiental, resplandor de faroles y ventanas, desenfoque de miniatura (tilt-shift),
 * tono fílmico ACES, un leve gradeo de color, viñeta y antialiasing SMAA. Cada efecto depende
 * del nivel de calidad.
 */
export class Post {
  readonly composer: EffectComposer;
  private ao: N8AOPostPass | null = null;
  private tilt: TiltShiftEffect | null = null;
  private prevToneMapping: THREE.ToneMapping;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const q = quality();
    this.prevToneMapping = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping; // el tono lo aplica el ToneMappingEffect
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
    this.composer.addPass(new RenderPass(scene, camera));
    if (q.ao) {
      const ao = new N8AOPostPass(scene, camera, innerWidth, innerHeight);
      Object.assign(ao.configuration, { aoRadius: 1.4, distanceFalloff: 0.6, intensity: 2.2, halfRes: true, gammaCorrection: false });
      ao.setQualityMode('Medium');
      this.composer.addPass(ao);
      this.ao = ao;
    }
    const effects = [];
    if (q.bloom) effects.push(new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.9, luminanceSmoothing: 0.25, intensity: 0.75, radius: 0.7 }));
    if (q.tiltShift) {
      this.tilt = new TiltShiftEffect({ focusArea: 0.78, feather: 0.22, offset: 0.0, kernelSize: KernelSize.MEDIUM, resolutionScale: 0.5 });
      effects.push(this.tilt);
    }
    effects.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
    effects.push(new HueSaturationEffect({ saturation: 0.1 }));
    effects.push(new BrightnessContrastEffect({ brightness: 0.0, contrast: 0.1 }));
    effects.push(new VignetteEffect({ offset: 0.3, darkness: 0.42 }));
    this.composer.addPass(new EffectPass(camera, ...effects));
    if (q.smaa) this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
  }

  /** El desenfoque de miniatura molesta al seguir a un duende de cerca. */
  setMiniature(on: boolean) {
    if (this.tilt) this.tilt.blendMode.opacity.value = on ? 1 : 0;
  }

  setSize(w: number, h: number) {
    this.composer.setSize(w, h);
  }

  render(dt: number) {
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
    this.renderer.toneMapping = this.prevToneMapping;
  }
}
