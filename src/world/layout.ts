/** Medidas del diorama en "unidades de aldea" (1 unidad = 1 casilla de construcción). */
export const TERRAIN_W = 24;
/** El terreno llega mucho más al fondo que la cuadrícula: colinas y campos detrás del burgo. */
export const TERRAIN_D = 34;
/** Centro (z) del terreno: su borde frontal sigue en z = 11 y el del fondo en z = -23. */
export const TERRAIN_CZ = -6;
export const GRID_W = 14;
export const GRID_X0 = -7; // borde izquierdo de la cuadrícula
export const GRID_Z_FRONT = 8; // borde frontal de la cuadrícula (hacia la pared/observador)
export const BASE_ROWS = 6;
export const ROWS_PER_EXPANSION = 2;
export const MAX_EXPANSIONS = 8;
export const WATER_LEVEL = -0.35;
export const FRONT_Z = TERRAIN_CZ + TERRAIN_D / 2; // plano de la pared en modo pared

export const rowsFor = (expansions: number) => BASE_ROWS + ROWS_PER_EXPANSION * expansions;

export function cellCenter(i: number, j: number): [number, number] {
  return [GRID_X0 + i + 0.5, GRID_Z_FRONT - j - 0.5];
}

export function worldToCell(x: number, z: number): [number, number] {
  return [Math.floor(x - GRID_X0), Math.floor(GRID_Z_FRONT - z)];
}

// ---------------------------------------------------------------- terrazas
/**
 * El burgo sube en terrazas: filas 0-2 (la repisa que sale de la pared), 3-5, luego
 * terrazas de 2 filas hasta la 13 y, más al fondo, terrazas anchas de 3 filas que suben
 * menos. Así, mirando de frente al hueco, las filas del fondo se ven por encima de las de delante.
 */
export const TIER_H = 0.9;
export function tierOfRow(j: number): number {
  if (j < 3) return 0;
  if (j < 6) return 1;
  if (j < 14) return 2 + Math.floor((j - 6) / 2);
  return 6 + Math.floor((j - 14) / 3);
}
export const tierHeight = (t: number) => (t <= 5 ? t * TIER_H : 5 * TIER_H + (t - 5) * 0.7);

/** Escaleras entre terrazas: fila inicial de la terraza superior y columna del tramo. */
export const STAIRS: { j: number; i: number }[] = [
  { j: 3, i: 4 },
  { j: 6, i: 9 },
  { j: 8, i: 4 },
  { j: 10, i: 9 },
  { j: 12, i: 4 },
  { j: 14, i: 9 },
  { j: 17, i: 4 },
  { j: 20, i: 9 },
];
export const RAMP = 0.9; // medio largo de la rampa (en z) a cada lado del escalón

/** ¿La casilla es parte de un tramo de escalera (no se puede construir encima)? */
export function stairAt(i: number, j: number, rows: number) {
  return STAIRS.find((s) => s.j < rows && s.i === i && (j === s.j || j === s.j - 1));
}

// ------------------------------------------------------- pared y repisa
/** Plano de la pared real en modo pared: lo que queda delante sale del muro. */
export const WALL_Z = 5.5;
export const LEDGE_HALF_W = 9.2;
export const LEDGE_DEPTH = 4.3;

/** Borde frontal (z) de la repisa en la posición x. Debe coincidir con el GLSL de LEDGE_GLSL. */
export function ledgeFront(x: number): number {
  const u = Math.abs(x) / LEDGE_HALF_W;
  if (u >= 1) return WALL_Z - 1;
  const base = Math.sqrt(1 - u ** 4);
  const wob = (0.22 * Math.sin(x * 1.7 + 1.0) + 0.14 * Math.sin(x * 3.3 + 2.0)) * base;
  return WALL_Z + LEDGE_DEPTH * base + wob;
}

export const LEDGE_GLSL = /* glsl */ `
  float ledgeFront(float x) {
    float u = abs(x) / ${LEDGE_HALF_W.toFixed(3)};
    if (u >= 1.0) return ${(WALL_Z - 1).toFixed(3)};
    float base = sqrt(1.0 - u*u*u*u);
    float wob = (0.22 * sin(x * 1.7 + 1.0) + 0.14 * sin(x * 3.3 + 2.0)) * base;
    return ${WALL_Z.toFixed(3)} + ${LEDGE_DEPTH.toFixed(3)} * base + wob;
  }`;

/** Estado global del recorte: en modo pared, todo lo que está delante del muro y fuera de la repisa desaparece. */
export const wallCut = { on: false };
export function isCut(x: number, z: number, margin = 0): boolean {
  return wallCut.on && z > WALL_Z - margin && z > ledgeFront(x) - margin;
}
