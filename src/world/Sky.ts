import * as THREE from 'three';
import { FRONT_Z } from './layout';

/** Bóveda celeste detrás de la pared (medio domo): degradado, sol, luna y estrellas. */
export class Sky {
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uNightTop: { value: new THREE.Color(0x070b1f) },
    uNightHorizon: { value: new THREE.Color(0x1d2547) },
    uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(0xfff0d0) },
    uTime: { value: 0 },
  };

  constructor(top: number, horizon: number, radius = 34) {
    this.uniforms.uTop.value.set(top);
    this.uniforms.uHorizon.value.set(horizon);
    const geo = new THREE.SphereGeometry(radius, 32, 20, Math.PI, Math.PI);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uNightTop, uNightHorizon, uSunDir, uSunColor; uniform float uNight, uTime;
        varying vec3 vDir;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
        void main(){
          float h = clamp(vDir.y, -0.2, 1.0);
          vec3 day = mix(uHorizon, uTop, smoothstep(0.0, 0.7, h));
          vec3 night = mix(uNightHorizon, uNightTop, smoothstep(0.0, 0.6, h));
          vec3 col = mix(day, night, uNight);
          // Atardecer: tinte cálido en el horizonte cuando el sol está bajo
          float low = 1.0 - smoothstep(0.0, 0.35, abs(uSunDir.y));
          col = mix(col, vec3(1.0,0.55,0.3), low * (1.0 - smoothstep(0.0,0.4,h)) * 0.55 * (1.0-uNight*0.7));
          float sd = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunColor * (pow(sd, 900.0) * 3.0 + pow(sd, 12.0) * 0.25) * (1.0 - uNight);
          // Luna
          float md = max(dot(normalize(vDir), normalize(-uSunDir)), 0.0);
          col += vec3(0.85,0.9,1.0) * (smoothstep(0.9993, 0.9996, md) * 1.2 + pow(md, 60.0)*0.15) * uNight;
          // Estrellas
          vec3 g = floor(vDir * 180.0);
          float s = step(0.9965, hash(g)) * (0.6 + 0.4*sin(uTime*2.0 + hash(g+1.0)*30.0));
          col += vec3(s) * uNight * smoothstep(0.05, 0.3, h);
          if (h < 0.0) col *= 1.0 + h * 2.0;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(0, -1, FRONT_Z - 0.05);
    this.mesh.renderOrder = -50;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'sky';
  }
}
