import * as THREE from 'three';
import { Particle } from '../data/biomes';
import { TERRAIN_W, TERRAIN_D, TERRAIN_CZ } from './layout';

export const particleViewport = { value: 800 };

const COMMON_VERT = /* glsl */ `
  uniform float uViewport;
  float worldScale(){ return length(modelMatrix[0].xyz); }
  float pointSize(float s, vec4 mv){ return s * worldScale() * uViewport * 0.5 * projectionMatrix[1][1] / max(-mv.z, 0.001); }
  float h1(float n){ return fract(sin(n)*43758.5453); }
`;

/** Partículas ambientales por bioma, calculadas por completo en la GPU. */
export function ambientParticles(kind: Particle, count = 220): THREE.Points {
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) seeds[i] = i + Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const cfg: Record<Particle, { color: number; size: number; additive: boolean; mode: number }> = {
    fireflies: { color: 0xd8ff7a, size: 0.12, additive: true, mode: 0 },
    leaves: { color: 0xd8702a, size: 0.16, additive: false, mode: 1 },
    snow: { color: 0xffffff, size: 0.09, additive: false, mode: 2 },
    spores: { color: 0xb8f07a, size: 0.1, additive: true, mode: 3 },
    sparkles: { color: 0xc8a8ff, size: 0.1, additive: true, mode: 0 },
    dust: { color: 0xf0d8a8, size: 0.06, additive: false, mode: 4 },
    mist: { color: 0xffffff, size: 2.8, additive: false, mode: 5 },
  };
  const c = cfg[kind];
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: c.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: { value: 0 }, uViewport: particleViewport, uColor: { value: new THREE.Color(c.color) }, uSize: { value: c.size }, uMode: { value: c.mode }, uNight: { value: 0 }, uBox: { value: new THREE.Vector3(TERRAIN_W, 6, TERRAIN_D * 0.8) } },
    vertexShader: COMMON_VERT + /* glsl */ `
      uniform float uTime, uSize, uMode; uniform vec3 uBox;
      attribute float seed; varying float vA; varying float vSeed;
      void main(){
        float t = uTime; vSeed = seed;
        vec3 p = vec3(h1(seed*1.1)-0.5, h1(seed*2.3), h1(seed*3.7)-0.5) * uBox;
        float a = 1.0;
        if (uMode < 0.5) { // luciérnagas / destellos: vagan y parpadean
          p.y = 0.3 + h1(seed*5.1) * 2.5;
          p += vec3(sin(t*0.5+seed)*0.8, sin(t*0.9+seed*2.0)*0.3, cos(t*0.4+seed*1.7)*0.8);
          a = smoothstep(0.2, 1.0, sin(t*2.0 + seed*7.0)*0.5+0.5);
        } else if (uMode < 1.5) { // hojas que caen
          p.y = uBox.y - mod(t*0.35 + h1(seed)*uBox.y, uBox.y);
          p.x += sin(t*1.5 + seed)*0.4; p.z += cos(t*1.1 + seed)*0.3;
        } else if (uMode < 2.5) { // nieve
          p.y = uBox.y - mod(t*0.5 + h1(seed)*uBox.y, uBox.y);
          p.x += sin(t*0.8 + seed)*0.25;
        } else if (uMode < 3.5) { // esporas que suben
          p.y = mod(t*0.15 + h1(seed)*3.0, 3.0);
          p.x += sin(t*0.6+seed)*0.3; a = 0.7;
        } else if (uMode < 4.5) { // polvo
          p.x = mod(p.x + t*0.6 + uBox.x*0.5, uBox.x) - uBox.x*0.5; p.y = h1(seed*4.0)*1.5;
          a = 0.5;
        } else { // niebla baja
          p.y = 0.1 + h1(seed*6.0)*0.6; p.x += sin(t*0.05+seed)*1.5; a = 0.12;
        }
        vA = a;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = pointSize(uSize * (0.7 + h1(seed*9.0)*0.6), mv);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uMode, uNight; varying float vA; varying float vSeed;
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        float alpha;
        vec3 col = uColor;
        if (uMode > 0.5 && uMode < 1.5) { // hoja: elipse con variación de color
          alpha = 1.0 - smoothstep(0.3, 0.5, length(d*vec2(1.0, 1.8)));
          col = mix(uColor, vec3(0.75, 0.25, 0.1), fract(vSeed*0.37));
        } else alpha = pow(1.0 - smoothstep(0.0, 0.5, r), 2.0);
        float vis = (uMode < 0.5 || (uMode > 2.5 && uMode < 3.5)) ? mix(0.25, 1.0, uNight) : 1.0;
        gl_FragColor = vec4(col, alpha * vA * vis);
        if (gl_FragColor.a < 0.01) discard;
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  pts.name = 'ambient';
  pts.position.z = TERRAIN_CZ + TERRAIN_D * 0.1; // la mitad delantera del terreno, donde está el burgo
  return pts;
}

/** Humo de chimeneas: cada partícula se asigna a un emisor y recorre su vida en bucle. */
export function smokeParticles(emitters: THREE.Vector3[], perEmitter = 10): THREE.Points {
  const n = Math.max(1, emitters.length) * perEmitter;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const e = emitters[Math.floor(i / perEmitter)] ?? new THREE.Vector3(0, -99, 0);
    pos.set([e.x, e.y, e.z], i * 3);
    seed[i] = (i % perEmitter) / perEmitter + Math.random() * 0.05;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uViewport: particleViewport, uNight: { value: 0 } },
    vertexShader: COMMON_VERT + /* glsl */ `
      uniform float uTime; attribute float seed; varying float vLife;
      void main(){
        float life = fract(uTime*0.12 + seed);
        vLife = life;
        vec3 p = position + vec3(sin(life*5.0+seed*20.0)*0.15 + life*0.6, life*2.2, cos(life*4.0+seed*10.0)*0.1);
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_PointSize = pointSize(0.25 + life*0.9, mv);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight; varying float vLife;
      void main(){
        float r = length(gl_PointCoord-0.5);
        float a = (1.0-smoothstep(0.15,0.5,r)) * (1.0-vLife) * smoothstep(0.0,0.08,vLife) * 0.45;
        vec3 c = mix(vec3(0.82,0.8,0.78), vec3(0.3,0.32,0.4), uNight);
        gl_FragColor = vec4(c, a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  pts.name = 'smoke';
  return pts;
}

/** Halos de faroles y ventanas: baratos (sin luces reales) y se encienden de noche. */
export function glowParticles(points: THREE.Vector3[], color = 0xffb35a, size = 0.9): THREE.Points {
  const n = Math.max(1, points.length);
  const pos = new Float32Array(n * 3);
  points.forEach((p, i) => pos.set([p.x, p.y, p.z], i * 3));
  if (!points.length) pos.set([0, -99, 0]);
  const seed = new Float32Array(n).map((_, i) => i * 1.7);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uViewport: particleViewport, uNight: { value: 0 }, uColor: { value: new THREE.Color(color) }, uSize: { value: size } },
    vertexShader: COMMON_VERT + /* glsl */ `
      uniform float uTime, uSize; attribute float seed; varying float vF;
      void main(){
        vF = 0.85 + 0.15*sin(uTime*7.0 + seed) * sin(uTime*3.1 + seed*2.0);
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = pointSize(uSize * vF, mv);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uNight; varying float vF;
      void main(){
        float r = length(gl_PointCoord-0.5)*2.0;
        float a = pow(max(1.0-r,0.0), 2.2) * mix(0.08, 0.9, uNight) * vF;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 7;
  pts.name = 'glows';
  return pts;
}
