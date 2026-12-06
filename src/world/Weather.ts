import * as THREE from 'three';
import { TERRAIN_W, TERRAIN_D, TERRAIN_CZ, WALL_Z } from './layout';
import { particleViewport } from './Particles';

export type WeatherKind = 'sol' | 'nubes' | 'lluvia' | 'tormenta' | 'nieve' | 'niebla';

export interface WeatherDef {
  id: WeatherKind;
  name: string;
  icon: string;
  effect: string;
  /** Niveles objetivo: nubes, lluvia, nieve, niebla. */
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
}

export const WEATHERS: WeatherDef[] = [
  { id: 'sol', name: 'Soleado', icon: 'sun', effect: 'Los duendes se animan poco a poco.', cloud: 0.1, rain: 0, snow: 0, fog: 0 },
  { id: 'nubes', name: 'Nublado', icon: 'cloud', effect: 'Un día tranquilo.', cloud: 0.6, rain: 0, snow: 0, fog: 0.1 },
  { id: 'lluvia', name: 'Lluvia', icon: 'rain', effect: 'Huertos y molinos +40 %.', cloud: 0.85, rain: 0.7, snow: 0, fog: 0.25 },
  { id: 'tormenta', name: 'Tormenta', icon: 'storm', effect: 'Huertos +40 %, pero los rayos dañan edificios.', cloud: 1, rain: 1, snow: 0, fog: 0.35 },
  { id: 'nieve', name: 'Nevada', icon: 'snow', effect: 'Todo se cubre de blanco. Comida −15 %, cristal +30 %.', cloud: 0.75, rain: 0, snow: 1, fog: 0.3 },
  { id: 'niebla', name: 'Niebla', icon: 'fog', effect: 'Más setas y geodas por el burgo.', cloud: 0.5, rain: 0, snow: 0, fog: 1 },
];
export const weatherDef = (id: string) => WEATHERS.find((w) => w.id === id) ?? WEATHERS[0];

/** Compartido con los materiales: suelo mojado y capa de nieve. */
export const weatherUniforms = { uWet: { value: 0 }, uSnowCover: { value: 0 } };

/**
 * Nieve sobre lo que mira hacia arriba y charcos brillantes con la lluvia, para cualquier
 * material PBR (edificios, terreno, follaje). Se encadena con otros onBeforeCompile.
 */
export function applyWeather<T extends THREE.Material>(mat: T, strength = 1): T {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, weatherUniforms);
    sh.fragmentShader = 'uniform float uWet, uSnowCover;\n' + sh.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      {
        float upk = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
        float sk = uSnowCover * ${strength.toFixed(2)} * smoothstep(0.25, 0.7, upk);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 1.0), sk);
        float wk = uWet * (0.55 + 0.45 * smoothstep(0.2, 0.8, upk)) * (1.0 - sk);
        diffuseColor.rgb *= 1.0 - wk * 0.3;
        #ifdef STANDARD
          roughnessFactor = mix(roughnessFactor, 0.16, wk * 0.8 * smoothstep(0.3, 0.9, upk));
          roughnessFactor = mix(roughnessFactor, 0.85, sk);
        #endif
      }`,
    );
  };
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + 'wx';
  return mat;
}

const VERT_HEAD = /* glsl */ `
  uniform float uTime, uViewport; uniform vec3 uBox, uCenter; uniform float uZMax;
  attribute float seed;
  float h1(float n){ return fract(sin(n)*43758.5453); }
`;

/** Lluvia (trazos), nieve (copos) y relámpagos sobre el burgo. Todo animado en la GPU. */
export class Weather {
  readonly group = new THREE.Group();
  kind: WeatherKind = 'sol';
  cloud = 0.1;
  rain = 0;
  snow = 0;
  fog = 0;
  flash = 0;
  private lightningIn = 6;
  private rainMesh: THREE.LineSegments;
  private snowMesh: THREE.Points;
  private uniforms = {
    uTime: { value: 0 }, uViewport: particleViewport, uBox: { value: new THREE.Vector3(TERRAIN_W + 4, 9, TERRAIN_D) },
    uCenter: { value: new THREE.Vector3(0, -0.5, TERRAIN_CZ) }, uZMax: { value: 99 }, uAmount: { value: 0 }, uSnowAmt: { value: 0 }, uFlash: { value: 0 },
  };
  /** Llamado en cada rayo (el juego puede dañar un edificio). */
  onStrike: (() => void) | null = null;

  constructor() {
    this.group.name = 'weather';
    // Lluvia
    const N = 2600;
    const seeds = new Float32Array(N * 2), ends = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const s = i + Math.random(); seeds[i * 2] = seeds[i * 2 + 1] = s; ends[i * 2] = 0; ends[i * 2 + 1] = 1; }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    rg.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
    rg.setAttribute('endp', new THREE.BufferAttribute(ends, 1));
    this.rainMesh = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: VERT_HEAD + /* glsl */ `
        attribute float endp; uniform float uAmount; varying float vA;
        void main(){
          vec3 p = vec3(h1(seed*1.3)-0.5, 0.0, h1(seed*2.9)-0.5) * uBox;
          float fall = mod(uTime * (8.0 + h1(seed*4.1)*3.0) + h1(seed*7.7) * uBox.y, uBox.y);
          p.y = uBox.y - fall - endp * 0.32;
          p.x += endp * 0.05 + sin(uTime*0.7)*0.1;
          p += uCenter;
          vA = step(h1(seed*9.3), uAmount) * step(p.z, uZMax) * (0.25 + 0.3*endp);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uFlash; varying float vA;
        void main(){ if (vA < 0.01) discard; gl_FragColor = vec4(mix(vec3(0.75,0.8,0.9), vec3(1.0), uFlash), vA); }`,
    }));
    this.rainMesh.frustumCulled = false;
    // Nieve
    const M = 1800;
    const ss = new Float32Array(M);
    for (let i = 0; i < M; i++) ss[i] = i + Math.random();
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * 3), 3));
    sg.setAttribute('seed', new THREE.BufferAttribute(ss, 1));
    this.snowMesh = new THREE.Points(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: VERT_HEAD + /* glsl */ `
        uniform float uSnowAmt; varying float vA;
        void main(){
          vec3 p = vec3(h1(seed*1.1)-0.5, 0.0, h1(seed*3.3)-0.5) * uBox;
          p.y = uBox.y - mod(uTime * (0.6 + h1(seed*5.0)*0.5) + h1(seed*6.1)*uBox.y, uBox.y);
          p.x += sin(uTime*0.9 + seed) * 0.35; p.z += cos(uTime*0.7 + seed*1.3) * 0.25;
          p += uCenter;
          vA = step(h1(seed*8.8), uSnowAmt) * step(p.z, uZMax);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = 0.08 * length(modelMatrix[0].xyz) * uViewport * 0.5 * projectionMatrix[1][1] / max(-mv.z, 0.001);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main(){ if (vA < 0.01) discard; float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(0.5, 0.15, d) * 0.9); }`,
    }));
    this.snowMesh.frustumCulled = false;
    this.group.add(this.rainMesh, this.snowMesh);
  }

  /** En modo pared la lluvia no cae delante del muro. */
  setWall(wall: boolean) {
    // detrás del plano del muro: así la pared tapa lo que caiga fuera del hueco
    this.uniforms.uZMax.value = wall ? WALL_Z - 0.05 : 99;
  }

  set(kind: WeatherKind) {
    this.kind = kind;
    this.lightningIn = 2 + Math.random() * 4;
  }

  update(dt: number, t: number) {
    const d = weatherDef(this.kind);
    const k = Math.min(1, dt * 0.35);
    this.cloud += (d.cloud - this.cloud) * k;
    this.rain += (d.rain - this.rain) * k;
    this.snow += (d.snow - this.snow) * k;
    this.fog += (d.fog - this.fog) * k;
    // Suelo mojado y nieve acumulada: tardan más en llegar y en irse
    const wu = weatherUniforms;
    wu.uWet.value += ((this.rain > 0.2 ? 1 : 0) - wu.uWet.value) * Math.min(1, dt * (this.rain > 0.2 ? 0.12 : 0.03));
    wu.uSnowCover.value += ((this.snow > 0.3 ? 0.95 : 0) - wu.uSnowCover.value) * Math.min(1, dt * (this.snow > 0.3 ? 0.1 : 0.05));
    // Relámpagos
    if (this.kind === 'tormenta') {
      this.lightningIn -= dt;
      if (this.lightningIn <= 0) {
        this.lightningIn = 5 + Math.random() * 9;
        this.flash = 1;
        this.onStrike?.();
      }
    }
    this.flash = Math.max(0, this.flash - dt * (this.flash > 0.5 ? 2.5 : 5)) ;
    const flicker = this.flash > 0 ? (Math.sin(t * 60) > 0.2 ? 1 : 0.4) * this.flash : 0;
    const u = this.uniforms;
    u.uTime.value = t;
    u.uAmount.value = this.rain;
    u.uSnowAmt.value = this.snow;
    u.uFlash.value = flicker;
    this.rainMesh.visible = this.rain > 0.01;
    this.snowMesh.visible = this.snow > 0.01;
    return flicker;
  }
}
