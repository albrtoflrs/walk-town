import * as THREE from 'three';

/**
 * Perspectiva aérea para el paisaje lejano: en lugar de la niebla de la escena (pensada para el
 * burgo, que está cerca), los objetos lejanos se funden poco a poco con el color del horizonte.
 * La distancia se mide en unidades de aldea (uHazeScale deshace la escala de la RA).
 */
export const hazeUniforms = {
  uHazeColor: { value: new THREE.Color(0xcfe3e8) },
  uHazeDensity: { value: 0.01 },
  uHazeScale: { value: 1 },
};

export function applyHaze<T extends THREE.Material>(mat: T): T {
  (mat as unknown as { fog: boolean }).fog = false;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, hazeUniforms);
    sh.fragmentShader = 'uniform vec3 uHazeColor;\nuniform float uHazeDensity, uHazeScale;\n' + sh.fragmentShader.replace(
      '#include <fog_fragment>',
      `#include <fog_fragment>
      {
        float hd = max(length(vViewPosition) * uHazeScale - 16.0, 0.0);
        float hf = 1.0 - exp(-hd * uHazeDensity);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, hf);
      }`,
    );
  };
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + 'haze';
  return mat;
}
