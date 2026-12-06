import { Village } from '../world/Village';
import { GRID_W, GRID_X0, GRID_Z_FRONT, WATER_LEVEL, isCut, tierOfRow, stairAt } from '../world/layout';

/** Rejilla de navegación + A* (8 direcciones). Se recalcula al construir/expandir. */
export class Nav {
  readonly i0 = -3;
  readonly j0 = -3;
  w = GRID_W + 6;
  h = 0;
  private walk: Uint8Array = new Uint8Array(0);

  constructor(private village: Village) {
    this.rebuild();
  }

  rebuild() {
    this.h = this.village.rows - this.j0 + 1;
    this.walk = new Uint8Array(this.w * this.h);
    for (let a = 0; a < this.w; a++) for (let b = 0; b < this.h; b++) {
      const i = a + this.i0, j = b + this.j0;
      const [x, z] = this.cellToWorld(i, j);
      let ok = this.village.heightAt(x, z) > WATER_LEVEL + 0.08 && this.village.terrain.slope(x, z) < 0.55;
      if (ok && this.village.occupant(i, j)) ok = false;
      if (z > 10.6 || isCut(x, z, 0.35)) ok = false;
      if (stairAt(i, j, this.village.rows)) ok = true; // la rampa de la escalera siempre se puede pisar
      this.walk[a * this.h + b] = ok ? 1 : 0;
    }
  }

  /** Entre terrazas sólo se pasa por la escalera (en línea recta). */
  private canStep(ci: number, cj: number, ni: number, nj: number): boolean {
    const ta = tierOfRow(Math.max(cj, 0)), tb = tierOfRow(Math.max(nj, 0));
    if (ta === tb) return true;
    const rows = this.village.rows;
    const sa = stairAt(ci, cj, rows), sb = stairAt(ni, nj, rows);
    return !!sa && sa === sb && ci === ni;
  }

  cellToWorld(i: number, j: number): [number, number] {
    return [GRID_X0 + i + 0.5, GRID_Z_FRONT - j - 0.5];
  }

  worldToCell(x: number, z: number): [number, number] {
    return [Math.floor(x - GRID_X0), Math.floor(GRID_Z_FRONT - z)];
  }

  walkable(i: number, j: number): boolean {
    const a = i - this.i0, b = j - this.j0;
    if (a < 0 || b < 0 || a >= this.w || b >= this.h) return false;
    return this.walk[a * this.h + b] === 1;
  }

  randomWalkable(rng: () => number): [number, number] | null {
    for (let k = 0; k < 40; k++) {
      const i = Math.floor(rng() * GRID_W);
      const j = Math.floor(rng() * (this.village.rows + 2)) - 2;
      if (this.walkable(i, j)) return [i, j];
    }
    return null;
  }

  /** Camino de celdas desde (x,z) hasta la celda destino. Devuelve puntos de mundo. */
  path(x: number, z: number, ti: number, tj: number): [number, number][] | null {
    let [si, sj] = this.worldToCell(x, z);
    if (!this.walkable(si, sj)) {
      // Si quedó atrapado (p.ej. se construyó encima), busca la celda libre más cercana
      let best: [number, number] | null = null, bd = 1e9;
      for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) if (this.walkable(si + di, sj + dj) && di * di + dj * dj < bd) { bd = di * di + dj * dj; best = [si + di, sj + dj]; }
      if (!best) return null;
      [si, sj] = best;
    }
    if (!this.walkable(ti, tj)) return null;
    const key = (i: number, j: number) => (i - this.i0) * this.h + (j - this.j0);
    const N = this.w * this.h;
    const g = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const open: number[] = [];
    const f = new Float32Array(N).fill(Infinity);
    const sk = key(si, sj), tk = key(ti, tj);
    g[sk] = 0;
    f[sk] = Math.hypot(ti - si, tj - sj);
    open.push(sk);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    while (open.length) {
      let bi = 0;
      for (let k = 1; k < open.length; k++) if (f[open[k]] < f[open[bi]]) bi = k;
      const cur = open.splice(bi, 1)[0];
      if (cur === tk) break;
      closed[cur] = 1;
      const ci = Math.floor(cur / this.h) + this.i0, cj = (cur % this.h) + this.j0;
      for (const [di, dj] of dirs) {
        const ni = ci + di, nj = cj + dj;
        if (!this.walkable(ni, nj)) continue;
        if (!this.canStep(ci, cj, ni, nj)) continue;
        if (di && dj && (!this.walkable(ci + di, cj) || !this.walkable(ci, cj + dj))) continue;
        const nk = key(ni, nj);
        if (closed[nk]) continue;
        const ng = g[cur] + (di && dj ? 1.414 : 1);
        if (ng < g[nk]) {
          g[nk] = ng;
          came[nk] = cur;
          f[nk] = ng + Math.hypot(ti - ni, tj - nj);
          if (!open.includes(nk)) open.push(nk);
        }
      }
    }
    if (came[tk] === -1 && tk !== sk) return null;
    const out: [number, number][] = [];
    let k = tk;
    while (k !== -1 && k !== sk) {
      const i = Math.floor(k / this.h) + this.i0, j = (k % this.h) + this.j0;
      out.push(this.cellToWorld(i, j));
      k = came[k];
    }
    out.reverse();
    return out;
  }
}
