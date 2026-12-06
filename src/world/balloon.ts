import * as THREE from 'three';
import { MeshBuilder, BOX, CYL6 } from '../util/geom';
import { getMaterials } from './materials';
import { BalloonSkin } from '../data/activities';

/**
 * Globo de lona remendada con barquilla de mimbre y quemador.
 * Origen en el fondo de la barquilla; mide ~3.2 de alto.
 */
export function makeBalloon(skin: BalloonSkin): THREE.Group {
  const g = new THREE.Group();
  g.name = 'balloon';
  // Envoltura: lágrima por revolución con gajos de dos colores
  const pts: THREE.Vector2[] = [];
  const bulb = (t: number) => Math.sin(Math.acos(Math.min(1, Math.max(-1, (t - 0.6) / 0.42)))) * 0.95;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const y = t * 2.1;
    const r = t < 0.25 ? 0.18 + (bulb(0.25) - 0.18) * (t / 0.25) : bulb(t);
    pts.push(new THREE.Vector2(Math.max(0.001, r * (t > 0.98 ? 0.2 : 1)), y));
  }
  const env = new THREE.LatheGeometry(pts, 16).toNonIndexed();
  const cA = new THREE.Color(skin.a), cB = new THREE.Color(skin.b);
  const pos = env.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const seg = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 16);
    const c = seg % 2 ? cA : cB;
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  env.setAttribute('color', new THREE.BufferAttribute(col, 3));
  env.computeVertexNormals();
  const envMesh = new THREE.Mesh(env, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
  envMesh.position.y = 0.95;
  envMesh.castShadow = true;
  g.add(envMesh);
  // Cinta en el ecuador y cuerdas
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.96, 0.035, 6, 24), new THREE.MeshStandardMaterial({ color: skin.trim, roughness: 0.8 }));
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.95 + 1.26;
  g.add(trim);
  const b = new MeshBuilder();
  b.box('planks', 0.5, 0.36, 0.5, 0, 0.18, 0, 0, 0.6);
  b.box('timber', 0.56, 0.06, 0.56, 0, 0.37, 0, 0, 0.6);
  for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22], [-0.22, 0.22]]) b.add('timber', CYL6, x * 1.2, 0.75, z * 1.2, z * 0.35, 0, -x * 0.35, 0.025, 0.8, 0.025);
  b.add('metal', BOX, 0, 0.98, 0, 0, 0, 0, 0.16, 0.12, 0.16, 0);
  b.add('glow', BOX, 0, 1.08, 0, 0, 0, 0, 0.08, 0.1, 0.08, 0);
  b.box('clothYellow', 0.2, 0.18, 0.2, 0.32, 0.18, 0.02); // saco colgado
  const basket = b.build(getMaterials());
  basket.castShadow = true;
  g.add(basket);
  return g;
}
