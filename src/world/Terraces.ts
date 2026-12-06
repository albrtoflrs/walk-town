import * as THREE from 'three';
import { MeshBuilder } from '../util/geom';
import { Rng } from '../util/random';
import { getMaterials } from './materials';
import { GRID_X0, GRID_W, GRID_Z_FRONT, STAIRS, RAMP, tierOfRow, tierHeight } from './layout';

/** Rows where a new terrace begins (the retaining wall sits on its front edge). */
const BOUNDARIES = STAIRS.map((s) => s.j);

/**
 * Muros de contención de piedra entre terrazas, con un tramo de escalera en cada uno.
 * Se reconstruye al excavar (cada excavación añade una terraza).
 */
export function buildTerraces(rows: number): THREE.Mesh | null {
  const b = new MeshBuilder();
  const rng = new Rng(77);
  let any = false;
  for (const jb of BOUNDARIES) {
    if (jb >= rows) continue;
    any = true;
    const zb = GRID_Z_FRONT - jb;
    const lo = tierHeight(tierOfRow(jb - 1));
    const hi = tierHeight(tierOfRow(jb));
    const stair = STAIRS.find((s) => s.j === jb);
    const xs = stair ? GRID_X0 + stair.i : Infinity;
    const xa = GRID_X0 - 0.7, xb = GRID_X0 + GRID_W + 0.7;
    const bottom = lo - 0.35;
    const top = hi + 0.16;
    // Muro en tramos irregulares (dos segmentos: antes y después de la escalera)
    const segs: [number, number][] = stair ? [[xa, xs], [xs + 1, xb]] : [[xa, xb]];
    for (const [s0, s1] of segs) {
      let x = s0;
      while (x < s1 - 0.01) {
        const len = Math.min(rng.range(0.9, 1.7), s1 - x);
        const dz = rng.range(-0.04, 0.04);
        b.box('stone', len + 0.02, top - bottom, 0.46, x + len / 2, (top + bottom) / 2, zb + 0.06 + dz, rng.range(-0.015, 0.015), 0.9);
        // Albardilla (piedras planas encima)
        b.box('cobble', len + 0.06, 0.1, 0.58, x + len / 2, top + 0.05, zb + 0.06 + dz, rng.range(-0.02, 0.02), 0.8);
        x += len;
      }
    }
    if (!stair) continue;
    // Escalones de madera y piedra siguiendo la rampa del terreno
    const n = 5;
    for (let k = 0; k < n; k++) {
      const zc = zb + RAMP - ((k + 0.5) * 2 * RAMP) / n;
      const stepTop = lo + ((k + 1) * (hi - lo)) / n;
      const depth = (2 * RAMP) / n + 0.02;
      b.box('stone', 0.86, stepTop - bottom, depth, xs + 0.5, (stepTop + bottom) / 2, zc, 0, 0.7);
      b.box('planks', 0.9, 0.05, depth * 0.9, xs + 0.5, stepTop + 0.02, zc, 0, 0.7);
    }
    // Pretiles a los lados de la escalera
    for (const side of [0.03, 0.97]) {
      for (let k = 0; k < n; k++) {
        const zc = zb + RAMP - ((k + 0.5) * 2 * RAMP) / n;
        const stepTop = lo + ((k + 1) * (hi - lo)) / n;
        b.box('stone', 0.08, stepTop + 0.22 - bottom, (2 * RAMP) / n + 0.02, xs + side, (stepTop + 0.22 + bottom) / 2, zc, 0, 0.7);
      }
    }
  }
  if (!any) return null;
  const mesh = b.build(getMaterials());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'terraces';
  return mesh;
}
