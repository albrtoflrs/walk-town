import * as THREE from 'three';
import { Biome } from '../data/biomes';
import { TERRAIN_W, TERRAIN_D, TERRAIN_CZ, WATER_LEVEL, isCut } from './layout';
import { Terrain, HEIGHT_MIN, HEIGHT_RANGE } from './Terrain';

/**
 * Agua estilizada pero creíble: olas en el vértice, normales animadas por ruido,
 * fresnel, brillo del sol/luna, espuma en la orilla según la profundidad real del terreno.
 */
export class Water {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(biome: Biome, terrain: Terrain) {
    const flow = biome.waterKind === 'river' || biome.waterKind === 'falls' ? new THREE.Vector2(0, 0.35) : biome.waterKind === 'sea' ? new THREE.Vector2(0.12, 0.05) : new THREE.Vector2(0.02, 0.01);
    this.uniforms = {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(biome.water) },
      uDeep: { value: new THREE.Color(biome.waterDeep) },
      uSky: { value: new THREE.Color(biome.skyHorizon) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
      uSunColor: { value: new THREE.Color(biome.sun) },
      uHeight: { value: terrain.heightTexture },
      uFlow: { value: flow },
      uNight: { value: 0 },
      uWaveAmp: { value: biome.waterKind === 'sea' ? 0.07 : 0.025 },
      uSize: { value: new THREE.Vector2(TERRAIN_W, TERRAIN_D) },
      uCenter: { value: new THREE.Vector2(0, TERRAIN_CZ) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uWaveAmp;
        varying vec3 vWorld; varying vec2 vLocal; varying vec3 vViewDirW;
        void main(){
          vec3 p = position;
          float w = sin(p.x*1.7 + uTime*1.4) * 0.5 + sin(p.z*2.3 - uTime*1.1) * 0.35 + sin((p.x+p.z)*3.1 + uTime*2.0)*0.15;
          p.y += w * uWaveAmp;
          vLocal = p.xz;
          vec4 wp = modelMatrix * vec4(p,1.0);
          vWorld = wp.xyz;
          vViewDirW = cameraPosition - wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uSky;
        uniform vec3 uSunDir; uniform vec3 uSunColor; uniform sampler2D uHeight; uniform vec2 uFlow;
        uniform float uNight; uniform vec2 uSize; uniform vec2 uCenter; uniform mat4 modelMatrix;
        varying vec3 vWorld; varying vec2 vLocal; varying vec3 vViewDirW;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=noise(p)*a; p*=2.1; a*=0.5;} return s; }
        void main(){
          vec2 uv = (vLocal - uCenter + uSize*0.5) / uSize;
          float ground = texture2D(uHeight, uv).r * ${HEIGHT_RANGE.toFixed(1)} + ${HEIGHT_MIN.toFixed(1)};
          float depth = max(${WATER_LEVEL.toFixed(2)} - ground, 0.0);
          vec2 q = vLocal * 2.2;
          vec2 f = uFlow * uTime;
          float e = 0.08;
          float h0 = fbm(q + f) + fbm(q*1.7 - f*1.3 + 3.1)*0.5;
          float hx = fbm(q + vec2(e,0.0) + f) + fbm((q+vec2(e,0.0))*1.7 - f*1.3 + 3.1)*0.5;
          float hz = fbm(q + vec2(0.0,e) + f) + fbm((q+vec2(0.0,e))*1.7 - f*1.3 + 3.1)*0.5;
          vec3 n = normalize(vec3((h0-hx)*1.6, 1.0, (h0-hz)*1.6));
          // Normal en espacio de mundo (la aldea puede estar rotada/escalada en AR)
          vec3 nW = normalize(mat3(modelMatrix) * n);
          vec3 V = normalize(vViewDirW);
          float fres = pow(1.0 - clamp(dot(nW, V), 0.0, 1.0), 4.0);
          vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 0.9, depth));
          vec3 sky = mix(uSky, vec3(0.05,0.07,0.15), uNight);
          col = mix(col, sky, fres * 0.65);
          vec3 L = normalize(mat3(modelMatrix) * uSunDir);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(nW, H), 0.0), 180.0) * (1.0 - uNight*0.6);
          col += uSunColor * spec * 1.6;
          // Espuma en la orilla
          float foamN = fbm(vLocal*6.0 + uFlow*uTime*2.0 + vec2(uTime*0.15));
          float foam = (1.0 - smoothstep(0.0, 0.16, depth)) * smoothstep(0.35, 0.65, foamN + 0.25);
          col = mix(col, vec3(0.95), foam * 0.8);
          col *= mix(1.0, 0.35, uNight);
          float alpha = mix(0.45, 0.93, smoothstep(0.0, 0.5, depth));
          alpha = max(alpha, foam*0.9) * smoothstep(0.0, 0.02, depth + 0.005);
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }`,
    });
    // Solo se generan triángulos donde hay agua: menos píxeles que pintar.
    const plane = new THREE.PlaneGeometry(TERRAIN_W, TERRAIN_D, 64, 90).rotateX(-Math.PI / 2).translate(0, 0, TERRAIN_CZ).toNonIndexed();
    const pos = plane.attributes.position;
    const keep: number[] = [];
    for (let t = 0; t < pos.count; t += 3) {
      let any = false;
      for (let k = 0; k < 3; k++) if (terrain.getHeight(pos.getX(t + k), pos.getZ(t + k)) < WATER_LEVEL + 0.12) any = true;
      if (any && [0, 1, 2].every((k) => isCut(pos.getX(t + k), pos.getZ(t + k)))) any = false;
      if (any) for (let k = 0; k < 3; k++) keep.push(pos.getX(t + k), 0, pos.getZ(t + k));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3));
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = WATER_LEVEL;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'water';
    this.mesh.visible = keep.length > 0;
  }

  update(t: number, night: number, sunDir: THREE.Vector3) {
    this.uniforms.uTime.value = t;
    this.uniforms.uNight.value = night;
    (this.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
  }
}
