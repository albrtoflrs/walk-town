import { SaveData, GoblinData, PlaceMode, Resources } from './types';
import { STYLES, Style } from '../data/styles';
import { goblinName } from '../data/names';
import { Rng } from '../util/random';

const KEY = 'walktown.save.v1';
/** El modo libre se guarda aparte: nunca pisa el burgo de verdad. */
const SANDBOX_KEY = 'walktown.sandbox.v1';

export function loadSave(sandbox = false): SaveData | null {
  try {
    const raw = localStorage.getItem(sandbox ? SANDBOX_KEY : KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveData;
    if (s.version !== 1) return null;
    return s;
  } catch {
    return null;
  }
}

export function writeSave(s: SaveData) {
  s.lastSeen = Date.now();
  try {
    localStorage.setItem(s.sandbox ? SANDBOX_KEY : KEY, JSON.stringify(s));
  } catch {
    /* almacenamiento lleno o privado: se ignora */
  }
}

export function deleteSave(sandbox = false) {
  localStorage.removeItem(sandbox ? SANDBOX_KEY : KEY);
}

let uidCounter = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(uidCounter++).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

export function goblinFromStyle(style: Style, rng: Rng = new Rng((Math.random() * 1e9) | 0)): GoblinData {
  return {
    id: uid('g'),
    name: goblinName(rng),
    styleId: style.id,
    species: style.species,
    skin: style.skin,
    outfit: { ...style.outfit },
    colors: { ...style.colors },
    personality: style.personality,
    scale: style.scale * rng.range(0.94, 1.06),
    hunger: rng.range(0.6, 1),
    energy: 1,
    mood: 0.7,
    friendship: 0,
  };
}

export function newGame(cityName: string, biomeId: string, mode: PlaceMode): SaveData {
  const rng = new Rng((Math.random() * 1e9) | 0);
  const pool = [...STYLES];
  const goblins: GoblinData[] = [];
  for (let k = 0; k < 4; k++) goblins.push(goblinFromStyle(pool.splice(rng.int(0, pool.length - 1), 1)[0], rng));
  const resources: Resources = { madera: 70, piedra: 35, comida: 45, oro: 15, cristal: 0 };
  return {
    version: 1,
    cityName,
    biomeId,
    mode,
    expansions: 0,
    resources,
    buildings: [
      { uid: uid('b'), type: 'salon', i: 5, j: 3, level: 1, condition: 1 },
      { uid: uid('b'), type: 'cabana', i: 2, j: 1, level: 1, condition: 1 },
      { uid: uid('b'), type: 'cabana', i: 9, j: 3, level: 1, condition: 0.8 },
      { uid: uid('b'), type: 'huerto', i: 11, j: 1, level: 1, condition: 1 },
      { uid: uid('b'), type: 'farol', i: 4, j: 1, level: 1, condition: 1 },
    ],
    goblins,
    quests: [],
    questsDone: [],
    time: 0.32,
    stats: { renamed: 0, dressed: 0, repaired: 0, upgrades: 0, talks: 0, visits: 0 },
    createdAt: Date.now(),
    lastSeen: Date.now(),
  };
}
