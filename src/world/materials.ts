import * as THREE from 'three';
import { getTextures, TexSet } from './textures';
import { applyWeather } from './Weather';

export type MatKey =
  | 'stone' | 'plaster' | 'timber' | 'planks' | 'door' | 'cobble'
  | 'roofRed' | 'roofSlate' | 'roofThatch' | 'roofMoss' | 'roofArcane'
  | 'window' | 'metal' | 'gold' | 'glow' | 'forge' | 'crystal'
  | 'clothRed' | 'clothBlue' | 'clothGreen' | 'clothYellow' | 'clothWhite'
  | 'vcolor' | 'default';

let mats: Record<MatKey, THREE.Material> | null = null;

function std(set: TexSet | null, color: THREE.ColorRepresentation, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: rough,
    map: set?.map ?? null,
    normalMap: set?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.9, 0.9),
    // ARM de Poly Haven: la oclusión (R) asienta las juntas y la rugosidad (G) da brillos realistas
    aoMap: set?.arm ?? null,
    aoMapIntensity: 0.85,
    roughnessMap: set?.arm ?? null,
    ...extra,
  });
}

/** Materiales compartidos por todos los edificios (reutilizar = menos memoria y cambios de estado). */
export function getMaterials(): Record<MatKey, THREE.Material> {
  if (mats) return mats;
  const t = getTextures();
  mats = {
    stone: std(t.stone, 0xd8d0c4, 0.92),
    plaster: std(t.plaster, 0xf2e6cc, 0.95),
    timber: std(t.timber, 0x8a6446, 0.8),
    planks: std(t.planks, 0xc9a27a, 0.82),
    door: std(t.planks, 0x7a5236, 0.8),
    cobble: std(t.cobble, 0xbdb5a6, 0.95),
    roofRed: std(t.roof, 0xb4593c, 0.78),
    roofSlate: std(t.slate, 0x6a7484, 0.75),
    roofThatch: std(t.thatch, 0xd8b878, 0.95),
    roofMoss: std(t.roof, 0x6f7f4c, 0.9),
    roofArcane: std(t.roof, 0x4b3f8c, 0.55),
    window: new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.3, emissive: new THREE.Color(0xffa94d), emissiveIntensity: 0 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.45, metalness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd9a63e, roughness: 0.35, metalness: 1 }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffd08a }),
    forge: new THREE.MeshStandardMaterial({ color: 0x331a0a, emissive: new THREE.Color(0xff6a1a), emissiveIntensity: 1.6 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: new THREE.Color(0x5f8cff), emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9 }),
    clothRed: std(null, 0x8e2b2b, 0.9, { side: THREE.DoubleSide }),
    clothBlue: std(null, 0x2f4b86, 0.9, { side: THREE.DoubleSide }),
    clothGreen: std(null, 0x3f6b3a, 0.9, { side: THREE.DoubleSide }),
    clothYellow: std(null, 0xc9a13a, 0.9, { side: THREE.DoubleSide }),
    clothWhite: std(null, 0xe8dcc0, 0.9, { side: THREE.DoubleSide }),
    vcolor: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    default: new THREE.MeshStandardMaterial({ color: 0xcccccc }),
  };
  // Nieve en tejados y charcos en el empedrado según el clima
  for (const k of ['stone', 'plaster', 'timber', 'planks', 'door', 'cobble', 'roofRed', 'roofSlate', 'roofThatch', 'roofMoss', 'roofArcane', 'metal', 'clothRed', 'clothBlue', 'clothGreen', 'clothYellow', 'clothWhite', 'vcolor'] as MatKey[]) applyWeather(mats[k]);
  return mats;
}

/** 0 = día, 1 = noche cerrada. Enciende ventanas y brillos. */
export function setNightFactor(n: number) {
  const m = getMaterials();
  (m.window as THREE.MeshStandardMaterial).emissiveIntensity = 0.15 + n * 2.2;
  (m.crystal as THREE.MeshStandardMaterial).emissiveIntensity = 0.6 + n * 1.2;
}

/** Cambia los materiales compartidos de un objeto según una fachada (p. ej. tejado rojo → pizarra). */
export function applySkin(obj: THREE.Object3D, map: Partial<Record<MatKey, MatKey>>) {
  if (!Object.keys(map).length) return;
  const m = getMaterials();
  const keyOf = new Map<THREE.Material, MatKey>();
  for (const k of Object.keys(m) as MatKey[]) keyOf.set(m[k], k);
  const swap = (mat: THREE.Material) => {
    const k = keyOf.get(mat);
    const to = k ? map[k] : undefined;
    return to ? m[to] : mat;
  };
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}
