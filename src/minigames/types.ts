import * as THREE from 'three';
import { MgId } from '../data/activities';
import { PlayStats, Resources } from '../game/types';
import type { Game } from '../game/Game';
import type { Fx } from '../game/fx';

export interface MgControl {
  key: string;
  label: string;
  /** Mantener pulsado (true) o toque simple. */
  hold?: boolean;
}

export interface MgResult {
  stars: number;
  reward: Partial<Resources>;
  text: string;
  stats?: Partial<PlayStats>;
  score: number;
}

/** Contexto que reciben los minijuegos. Todo en coordenadas de aldea (dentro de `world`). */
export interface MgHost {
  game: Game;
  world: THREE.Group;
  fx: Fx;
  /** Rayo del toque en coordenadas de aldea. */
  localRay(r: THREE.Raycaster): THREE.Ray;
}

export interface Minigame {
  readonly id: MgId;
  readonly title: string;
  readonly hint: string;
  readonly controls: MgControl[];
  /** Segundos que quedan (o -1 si no hay reloj). */
  time: number;
  score: number;
  readonly scoreLabel: string;
  /** Texto de marcador propio (si no, «score scoreLabel»). */
  readonly scoreText?: string;
  /** Devuelve false cuando termina. */
  update(dt: number): boolean;
  tap(r: THREE.Raycaster): void;
  input?(key: string, down: boolean): void;
  result(): MgResult;
  dispose(): void;
}

/** Busca un punto de agua cercano al burgo (para pescar). */
export function findWater(game: Game): { water: THREE.Vector3; shore: THREE.Vector3 } | null {
  const t = game.village.terrain;
  let best: THREE.Vector3 | null = null, bd = Infinity;
  for (let x = -11.5; x <= 11.5; x += 0.5) for (let z = -20; z <= 10.5; z += 0.5) {
    if (t.getHeight(x, z) > -0.62) continue; // bastante hondo
    if (game.village.isCut(x, z)) continue;
    const d = Math.hypot(x, z - 3);
    if (d < bd) { bd = d; best = new THREE.Vector3(x, 0, z); }
  }
  if (!best) return null;
  // La orilla: hacia el centro del burgo hasta salir del agua
  const dir = new THREE.Vector3(-best.x, 0, 3 - best.z).normalize();
  const shore = best.clone();
  for (let k = 0; k < 40 && t.isWater(shore.x, shore.z); k++) shore.addScaledVector(dir, 0.25);
  shore.addScaledVector(dir, 0.3);
  shore.y = t.getHeight(shore.x, shore.z);
  best.y = -0.35;
  // Lanza un poco más lejos de la orilla
  const water = shore.clone().addScaledVector(dir, -2.2);
  if (!t.isWater(water.x, water.z)) water.copy(best);
  water.y = -0.35;
  return { water, shore };
}

/** Celdas libres y transitables (para semillas, recursos y dianas). */
export function freeSpots(game: Game, n: number, minGap = 1.4, avoid: THREE.Vector3[] = []): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const v = game.village;
  for (let k = 0; k < n * 40 && out.length < n; k++) {
    const i = Math.floor(Math.random() * 18) - 2;
    const j = Math.floor(Math.random() * (v.rows + 2)) - 2;
    if (!game.nav.walkable(i, j) || v.occupant(i, j)) continue;
    const [x, z] = game.nav.cellToWorld(i, j);
    const p = new THREE.Vector3(x + (Math.random() - 0.5) * 0.5, 0, z + (Math.random() - 0.5) * 0.5);
    if (v.isCut(p.x, p.z) || p.z > 10) continue;
    if ([...out, ...avoid].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < minGap)) continue;
    p.y = v.heightAt(p.x, p.z);
    out.push(p);
  }
  return out;
}
