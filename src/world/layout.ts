/** Medidas del diorama en "unidades de aldea" (1 unidad = 1 casilla de construcción). */
export const TERRAIN_W = 24;
export const TERRAIN_D = 22;
export const GRID_W = 14;
export const GRID_X0 = -7; // borde izquierdo de la cuadrícula
export const GRID_Z_FRONT = 8; // borde frontal de la cuadrícula (hacia la pared/observador)
export const BASE_ROWS = 6;
export const ROWS_PER_EXPANSION = 2;
export const MAX_EXPANSIONS = 4;
export const WATER_LEVEL = -0.35;
export const FRONT_Z = TERRAIN_D / 2; // plano de la pared en modo pared

export const rowsFor = (expansions: number) => BASE_ROWS + ROWS_PER_EXPANSION * expansions;

export function cellCenter(i: number, j: number): [number, number] {
  return [GRID_X0 + i + 0.5, GRID_Z_FRONT - j - 0.5];
}

export function worldToCell(x: number, z: number): [number, number] {
  return [Math.floor(x - GRID_X0), Math.floor(GRID_Z_FRONT - z)];
}
