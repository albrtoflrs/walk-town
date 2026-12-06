import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

/**
 * Luz de entorno (IBL) a partir de un HDRI CC0 de Poly Haven: da reflejos creíbles al agua,
 * los cristales y el metal, y una luz ambiente con color del cielo en vez de un gris plano.
 */
let env: THREE.Texture | null = null;

export async function loadEnvironment(renderer: THREE.WebGLRenderer): Promise<void> {
  try {
    const hdr = await new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}env/sky_1k.hdr`);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    env = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pmrem.dispose();
  } catch (e) {
    console.warn('Entorno HDRI no disponible', e);
  }
}

export function getEnvironment(): THREE.Texture | null {
  return env;
}
