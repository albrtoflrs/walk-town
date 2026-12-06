import * as THREE from 'three';
import { Biome } from '../data/biomes';
import { fbm, smoothstep, clamp, lerp } from '../util/random';
import { applyWeather } from './Weather';
import { TERRAIN_W, TERRAIN_D, TERRAIN_CZ, GRID_X0, GRID_W, GRID_Z_FRONT, WATER_LEVEL, FRONT_Z, STAIRS, RAMP, tierOfRow, tierHeight, LEDGE_GLSL, WALL_Z } from './layout';
import { getTextures } from './textures';

const SEG_X = 96;
const SEG_Z = 136;
/** Codificación de la altura en la textura (8 bits): h = v * HEIGHT_RANGE + HEIGHT_MIN. */
export const HEIGHT_MIN = -3;
export const HEIGHT_RANGE = 18;
const SKIRT_BOTTOM = -2.6;

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function distToPolyline(px: number, pz: number, pts: number[][]) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, distToSegment(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return d;
}

// El río baja de las montañas del fondo, rodea el burgo por la derecha y sale hacia el observador.
export const RIVER = [[-2.5, -23.5], [-3.6, -20.5], [-1.2, -17.4], [4.5, -16.6], [9.3, -13.2], [9.9, -6], [9.9, 0], [10.2, 6], [10.6, 11.5]];
export const FALLS = [[-9.8, -23.5], [-9.3, -17], [-9.6, -11.5], [-9.2, -5], [-9.8, 2], [-9.4, 11.5]];

/** Máscara de agua 0..1 por tipo de agua del bioma. */
export function waterMask(b: Biome, x: number, z: number): number {
  const n = fbm(x * 0.3, z * 0.3, 3, b.seed + 5) - 0.5;
  switch (b.waterKind) {
    case 'pond': return 1 - smoothstep(1.6, 2.6, Math.hypot(x + 9.6, z - 2.5) + n * 1.2);
    case 'lake': return 1 - smoothstep(3.5, 4.8, Math.hypot((x - 12.5) * 0.8, z - 1) + n * 1.5);
    case 'river': return 1 - smoothstep(0.7, 1.3, distToPolyline(x, z, RIVER) + n * 0.6);
    case 'falls': return 1 - smoothstep(0.5, 1.0, distToPolyline(x, z, FALLS) + n * 0.4);
    case 'sea': return smoothstep(-8.6, -10.2, x + n * 1.5);
    case 'oasis': return 1 - smoothstep(1.8, 2.8, Math.hypot(x + 9.8, z + 3) + n);
    case 'swamp': {
      const p = fbm(x * 0.35, z * 0.35, 3, b.seed + 9);
      return smoothstep(0.52, 0.6, p);
    }
  }
}

/** Uniformes compartidos del recorte de pared (terreno, corte de tierra, agua). */
export const cutUniforms = { uCut: { value: 0 } };

/** Descarta los fragmentos delante de la pared que no son parte de la repisa (sólo modo pared). */
export function applyWallCut(mat: THREE.Material, key = 'cut') {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    prev?.call(mat, shader, r);
    shader.uniforms.uCut = cutUniforms.uCut;
    shader.vertexShader = 'varying vec3 vCutPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vCutPos = (instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vCutPos = transformed; // la malla no tiene transformación propia: = coordenadas de aldea
      #endif`,
    );
    shader.fragmentShader = 'uniform float uCut;\nvarying vec3 vCutPos;\n' + LEDGE_GLSL + '\n' + shader.fragmentShader.replace(
      'void main() {',
      `void main() {
        if (uCut > 0.5 && vCutPos.z > ${(WALL_Z - 0.06).toFixed(3)} && vCutPos.z > ledgeFront(vCutPos.x)) discard; // también la franja pegada al muro (evita parpadeo con la pared)`,
    );
  };
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + key;
}

/**
 * Material del terreno: tres capas fotográficas en gris (hierba, tierra, roca) teñidas por el
 * color del bioma (vértices), con roca triplanar en los taludes, antirrepetición y orillas mojadas.
 */
export function terrainMaterial(): THREE.MeshStandardMaterial {
  const t = getTextures();
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const arm = (s: { arm?: THREE.Texture }) => s.arm ?? white;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, normalMap: t.grass.normalMap, normalScale: new THREE.Vector2(1, 1) });
  const u = {
    tGrass: { value: t.grass.map }, tGrassN: { value: t.grass.normalMap }, tGrassA: { value: arm(t.grass) },
    tDirt: { value: t.dirt.map }, tDirtN: { value: t.dirt.normalMap }, tDirtA: { value: arm(t.dirt) },
    tRock: { value: t.rock.map }, tRockN: { value: t.rock.normalMap }, tRockA: { value: arm(t.rock) },
    uWater: { value: WATER_LEVEL },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec3 vTPos;\nvarying vec3 vTNor;\n' + sh.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vSplat = splat; vTPos = transformed; vTNor = objectNormal;`,
    );
    sh.fragmentShader = `uniform sampler2D tGrass, tGrassN, tGrassA, tDirt, tDirtN, tDirtA, tRock, tRockN, tRockA;
      uniform float uWater;
      varying vec3 vSplat; varying vec3 vTPos; varying vec3 vTNor;
      const float SG = 0.42, SD = 0.33, SR = 0.22;
      vec3 tri(vec3 an) { an = pow(an, vec3(4.0)); return an / (an.x + an.y + an.z); }
      ` + sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 wS = vSplat / max(vSplat.x + vSplat.y + vSplat.z, 1e-3);
        vec2 p = vec2(vTPos.x, -vTPos.z); // = vNormalMapUv
        // Hierba a dos escalas (rompe la repetición) y tierra
        float g = mix(texture2D(tGrass, p * SG).r, texture2D(tGrass, p * SG * 0.27 + 0.37).r, 0.4);
        float d = texture2D(tDirt, p * SD).r;
        vec3 an = tri(abs(normalize(vTNor)));
        float r = texture2D(tRock, vTPos.zy * SR).r * an.x + texture2D(tRock, p * SR).r * an.y + texture2D(tRock, vTPos.xy * SR).r * an.z;
        float detail = g * wS.x + d * wS.y + r * wS.z;
        // Variación de tono a gran escala (manchas de luz y sombra en el prado)
        float macro = texture2D(tGrass, p * 0.031).r;
        diffuseColor.rgb *= detail * 2.0 * (0.86 + macro * 0.28);
        float wet = smoothstep(uWater + 0.4, uWater + 0.03, vTPos.y);
        diffuseColor.rgb *= 1.0 - wet * 0.38;`)
      .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
        vec3 mapN = (texture2D(tGrassN, vNormalMapUv * SG).xyz * wS.x + texture2D(tDirtN, vNormalMapUv * SD).xyz * wS.y + texture2D(tRockN, vNormalMapUv * SR).xyz * wS.z) * 2.0 - 1.0;`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness * (texture2D(tGrassA, vNormalMapUv * SG).g * wS.x + texture2D(tDirtA, vNormalMapUv * SD).g * wS.y + texture2D(tRockA, vNormalMapUv * SR).g * wS.z);
        roughnessFactor = mix(roughnessFactor, 0.25, wet * 0.8);`);
  };
  mat.customProgramCacheKey = () => 'terrain-splat';
  return applyWeather(mat);
}

export class Terrain {
  readonly mesh: THREE.Mesh;
  readonly skirt: THREE.Mesh;
  private heights = new Float32Array((SEG_X + 1) * (SEG_Z + 1));
  readonly material: THREE.MeshStandardMaterial;
  heightTexture!: THREE.DataTexture;

  constructor(private biome: Biome, private rows: number) {
    const t = getTextures();
    this.material = terrainMaterial();
    applyWallCut(this.material);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terrain';
    this.skirt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: t.soil.map, normalMap: t.soil.normalMap, aoMap: t.soil.arm ?? null, roughnessMap: t.soil.arm ?? null, vertexColors: true, roughness: 1 }));
    this.skirt.receiveShadow = true;
    applyWallCut(this.skirt.material as THREE.Material);
    this.rebuild(rows);
  }

  /** Altura de la terraza (escalonada) en (x, z), con rampas en las escaleras. */
  private tierBase(x: number, z: number): number {
    const rows = this.rows;
    const jr = clamp(Math.floor(GRID_Z_FRONT - z), 0, rows - 1);
    let h = tierHeight(tierOfRow(jr));
    for (const st of STAIRS) {
      if (st.j >= rows) continue;
      const xs = GRID_X0 + st.i;
      if (x <= xs + 0.01 || x >= xs + 0.99) continue;
      const dz = z - (GRID_Z_FRONT - st.j);
      if (Math.abs(dz) < RAMP) {
        const lo = tierHeight(tierOfRow(st.j - 1)), hi = tierHeight(tierOfRow(st.j));
        h = lerp(hi, lo, (dz + RAMP) / (2 * RAMP));
      }
    }
    return h;
  }

  /** Versión suave de las terrazas para las colinas de alrededor. */
  private tierSmooth(z: number): number {
    const jc = clamp(GRID_Z_FRONT - z - 0.5, 0, this.rows - 1);
    const j0 = Math.floor(jc);
    const j1 = Math.min(j0 + 1, this.rows - 1);
    return lerp(tierHeight(tierOfRow(j0)), tierHeight(tierOfRow(j1)), jc - j0);
  }

  /** Altura "ideal" antes de muestrear (usada para generar la malla). */
  private rawHeight(x: number, z: number): number {
    const b = this.biome;
    const zBack = GRID_Z_FRONT - this.rows;
    const x0 = GRID_X0 - 0.3, x1 = GRID_X0 + GRID_W + 0.3;
    const dx = Math.max(x0 - x, 0, x - x1);
    const dz = Math.max(zBack - 0.3 - z, 0);
    const d = Math.hypot(dx, dz);
    const n = fbm(x * 0.11, z * 0.11, 4, b.seed);
    const detail = fbm(x * 0.5, z * 0.5, 2, b.seed + 1) - 0.5;
    const inside = (n - 0.5) * 0.12;
    let hill = b.hill * smoothstep(0.2, 5.5, d) * (0.45 + n * 1.1) + detail * 0.25 * smoothstep(0, 2, d);
    if (b.waterKind === 'sea') hill *= smoothstep(-10.5, -6, x) * 0.6 + 0.4; // los acantilados bajan al mar
    // Detrás del burgo las colinas se abren hacia el valle (se ve el paisaje lejano); a los lados siguen altas.
    hill *= 1 - 0.55 * smoothstep(3, 12, dz) * (1 - smoothstep(5, 11, Math.abs(x)));
    const base = lerp(this.tierBase(x, z), this.tierSmooth(z), smoothstep(0.3, 2.5, d));
    let h = base + lerp(inside, hill, smoothstep(0, 1.2, d));
    const w = waterMask(b, x, z) * smoothstep(0.4, 1.6, d);
    if (w > 0) h = lerp(h, WATER_LEVEL - 0.9 - detail * 0.3, w);
    return h;
  }

  rebuild(rows: number) {
    this.rows = rows;
    const b = this.biome;
    const geo = new THREE.PlaneGeometry(TERRAIN_W, TERRAIN_D, SEG_X, SEG_Z);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, TERRAIN_CZ);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const h = this.rawHeight(pos.getX(i), pos.getZ(i));
      pos.setY(i, h);
      this.heights[i] = h;
    }
    geo.computeVertexNormals();
    // Colores por pendiente/altura
    const nor = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const splat = new Float32Array(pos.count * 3);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const cG = new THREE.Color(b.grass), cGD = new THREE.Color(b.grassDry), cD = new THREE.Color(b.dirt), cR = new THREE.Color(b.rock), cP = new THREE.Color(b.peak);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const slope = 1 - nor.getY(i);
      const n = fbm(x * 0.25, z * 0.25, 3, b.seed + 3);
      c.copy(cG).lerp(cGD, smoothstep(0.35, 0.75, n));
      c.lerp(cD, smoothstep(0.25, 0.05, y - WATER_LEVEL) * 0.9);
      c.lerp(cR, smoothstep(0.12, 0.35, slope));
      c.lerp(cP, smoothstep(b.hill * 0.55, b.hill * 0.95, y) * 0.9);
      colors.set([c.r, c.g, c.b], i * 3);
      // Capas de textura: roca en pendientes, tierra en orillas y claros, hierba en el resto
      const patches = fbm(x * 0.42 + 7, z * 0.42 - 3, 3, b.seed + 11);
      const rock = smoothstep(0.1, 0.32, slope);
      const dirt = Math.max(smoothstep(0.3, 0.06, y - WATER_LEVEL), smoothstep(0.6, 0.72, patches) * 0.8) * (1 - rock);
      splat.set([Math.max(0, 1 - rock - dirt), dirt, rock], i * 3);
      // UV = coordenadas de aldea (el shader escala cada capa por separado)
      uv.setXY(i, x, -z); // v hacia el fondo, como las UV estándar (orientación del normal map)
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('splat', new THREE.BufferAttribute(splat, 3));
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    this.buildSkirt();
    this.buildHeightTexture();
  }

  /** Corte lateral del diorama (estratos de tierra) visible en el piso y a través del hueco de la pared. */
  private buildSkirt() {
    const pts: [number, number][] = [];
    const hw = TERRAIN_W / 2, zf = TERRAIN_CZ + TERRAIN_D / 2, zb = TERRAIN_CZ - TERRAIN_D / 2;
    for (let i = 0; i <= SEG_X; i++) pts.push([-hw + (TERRAIN_W * i) / SEG_X, zf]);
    for (let i = 1; i <= SEG_Z; i++) pts.push([hw, zf - (TERRAIN_D * i) / SEG_Z]);
    for (let i = 1; i <= SEG_X; i++) pts.push([hw - (TERRAIN_W * i) / SEG_X, zb]);
    for (let i = 1; i <= SEG_Z; i++) pts.push([-hw, zb + (TERRAIN_D * i) / SEG_Z]);
    const positions: number[] = [];
    const uvs: number[] = [];
    const cols: number[] = [];
    const water = new THREE.Color(this.biome.water).multiplyScalar(0.9);
    let dist = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const ha = this.getHeight(ax, az), hb = this.getHeight(bx, bz);
      const ta = Math.max(ha, WATER_LEVEL), tb = Math.max(hb, WATER_LEVEL);
      const len = Math.hypot(bx - ax, bz - az);
      // Quad de tierra (de la base al terreno) y, si hace falta, de "agua" encima.
      const quad = (y0a: number, y1a: number, y0b: number, y1b: number, col: THREE.Color | null) => {
        positions.push(ax, y0a, az, bx, y0b, bz, bx, y1b, bz, ax, y0a, az, bx, y1b, bz, ax, y1a, az);
        const u0 = dist / 4, u1 = (dist + len) / 4;
        uvs.push(u0, y0a / 4, u1, y0b / 4, u1, y1b / 4, u0, y0a / 4, u1, y1b / 4, u0, y1a / 4);
        const cc = col ?? new THREE.Color(1, 1, 1);
        for (let k = 0; k < 6; k++) cols.push(cc.r, cc.g, cc.b);
      };
      quad(SKIRT_BOTTOM, ha, SKIRT_BOTTOM, hb, null);
      if (ta > ha + 0.001 || tb > hb + 0.001) quad(ha, ta, hb, tb, water);
      dist += len;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    this.skirt.geometry.dispose();
    this.skirt.geometry = g;
    // Las normales de un contorno recorrido en sentido horario apuntan hacia fuera con DoubleSide para seguridad
    (this.skirt.material as THREE.Material).side = THREE.DoubleSide;
  }

  private buildHeightTexture() {
    const w = SEG_X + 1, h = SEG_Z + 1;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = clamp((this.heights[i] - HEIGHT_MIN) / HEIGHT_RANGE, 0, 1) * 255;
      data[i * 4] = v;
      data[i * 4 + 3] = 255;
    }
    if (this.heightTexture) this.heightTexture.dispose();
    this.heightTexture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    this.heightTexture.magFilter = THREE.LinearFilter;
    this.heightTexture.minFilter = THREE.LinearFilter;
    this.heightTexture.needsUpdate = true;
  }

  /** Altura del terreno (bilineal) en coordenadas de aldea. */
  getHeight(x: number, z: number): number {
    const fx = clamp(((x + TERRAIN_W / 2) / TERRAIN_W) * SEG_X, 0, SEG_X);
    const fz = clamp(((z - TERRAIN_CZ + TERRAIN_D / 2) / TERRAIN_D) * SEG_Z, 0, SEG_Z);
    const x0 = Math.min(Math.floor(fx), SEG_X - 1), z0 = Math.min(Math.floor(fz), SEG_Z - 1);
    const tx = fx - x0, tz = fz - z0;
    const W = SEG_X + 1;
    const h00 = this.heights[z0 * W + x0], h10 = this.heights[z0 * W + x0 + 1];
    const h01 = this.heights[(z0 + 1) * W + x0], h11 = this.heights[(z0 + 1) * W + x0 + 1];
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  slope(x: number, z: number): number {
    const e = 0.3;
    return Math.hypot(this.getHeight(x + e, z) - this.getHeight(x - e, z), this.getHeight(x, z + e) - this.getHeight(x, z - e)) / (2 * e);
  }

  isWater(x: number, z: number) {
    return this.getHeight(x, z) < WATER_LEVEL + 0.04;
  }

  static readonly FRONT = FRONT_Z;
  static readonly BOTTOM = SKIRT_BOTTOM;
}
