declare module 'n8ao' {
  import type { Pass } from 'postprocessing';
  import type { Scene, Camera } from 'three';
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, width?: number, height?: number);
    configuration: Record<string, unknown> & { aoRadius: number; distanceFalloff: number; intensity: number; halfRes: boolean; aoSamples: number; denoiseSamples: number; denoiseRadius: number; gammaCorrection: boolean };
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
    setSize(w: number, h: number): void;
  }
}
