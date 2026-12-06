import { Slot } from '../data/wardrobe';
import { Personality } from '../data/styles';

export type ResKey = 'madera' | 'piedra' | 'comida' | 'oro' | 'cristal';
export type Resources = Record<ResKey, number>;
export const RES_KEYS: ResKey[] = ['madera', 'piedra', 'comida', 'oro', 'cristal'];
export const RES_NAMES: Record<ResKey, string> = { madera: 'Madera', piedra: 'Piedra', comida: 'Comida', oro: 'Oro', cristal: 'Cristal' };

export type PlaceMode = 'wall' | 'floor' | 'maqueta';

export interface BuildingData {
  uid: string;
  type: string;
  i: number;
  j: number;
  level: number;
  condition: number; // 0..1
}

export interface GoblinData {
  id: string;
  name: string;
  styleId: string;
  species: string;
  skin: number;
  outfit: Record<Slot, string>;
  colors: Record<Slot, number>;
  personality: Personality;
  scale: number;
  hunger: number; // 1 = lleno
  energy: number;
  mood: number;
  friendship: number;
  homeId?: string;
  jobId?: string;
  away?: TripState;
}

/** Viaje en curso. `visitId` existe si el destino es el burgo real de otro jugador. */
export interface TripState {
  city: string;
  until: number;
  cityName?: string;
  ruler?: string;
  visitId?: string;
  cargo?: Partial<Resources>;
  result?: { outcome?: string; payment?: number; cargo?: Partial<Resources>; burgo?: string; ruler?: string };
}

export interface QuestState {
  id: string;
  giver: string; // id del duende
  status: 'offered' | 'active' | 'done';
  progressBase?: number;
}

/** Petición rápida de un duende (según su oficio). Se cumple sumando `target` sobre `base` en la estadística. */
export interface RequestState {
  id: string;
  giver: string;
  kind: string;
  target: number;
  base: number;
}

/** Recurso que se recoge a mano (tocándolo varias veces). Los «ricos» salen de las expediciones. */
export interface NodeState {
  id: string;
  kind: 'tronco' | 'veta' | 'seta' | 'geoda' | 'cofre';
  x: number;
  z: number;
  taps: number;
  rich?: boolean;
}

/** Contadores de actividades (para peticiones y logros). */
export interface PlayStats {
  fish: number; wood: number; stone: number; shrooms: number; crystals: number; crows: number;
  sprouts: number; drops: number; races: number; gifts: number; expeditions: number;
}

export interface SaveData {
  version: number;
  cityName: string;
  biomeId: string;
  mode: PlaceMode;
  expansions: number;
  resources: Resources;
  buildings: BuildingData[];
  goblins: GoblinData[];
  quests: QuestState[];
  questsDone: string[];
  time: number; // hora del día 0..1
  stats: { renamed: number; dressed: number; repaired: number; upgrades: number; talks: number; visits: number };
  createdAt: number;
  lastSeen: number;
  // --- Actividades (opcionales: las partidas antiguas se completan al cargar)
  stars?: number;
  unlocks?: string[];
  skins?: Record<string, string>;
  balloonSkin?: string;
  requests?: RequestState[];
  nodes?: NodeState[];
  play?: PlayStats;
  best?: Record<string, number>;
  /** Aldeas vecinas ancladas junto al burgo. */
  hamlets?: HamletState[];
  /** Clima actual. */
  weather?: string;
  /** Partida del modo libre: todo gratis y desbloqueado (se guarda aparte). */
  sandbox?: boolean;
}

export interface HamletState {
  slot: string;
  kind: string;
  name: string;
  level: number;
}

/** Partida con los campos de actividades garantizados. */
export type FullSave = SaveData & { stars: number; unlocks: string[]; skins: Record<string, string>; balloonSkin: string; requests: RequestState[]; nodes: NodeState[]; play: PlayStats; best: Record<string, number>; hamlets: HamletState[] };

export function completeSave(s: SaveData): FullSave {
  s.stars ??= 0;
  s.unlocks ??= [];
  s.skins ??= {};
  s.balloonSkin ??= 'remiendos';
  s.requests ??= [];
  s.nodes ??= [];
  s.best ??= {};
  s.hamlets ??= [];
  s.play = { fish: 0, wood: 0, stone: 0, shrooms: 0, crystals: 0, crows: 0, sprouts: 0, drops: 0, races: 0, gifts: 0, expeditions: 0, ...(s.play ?? {}) };
  return s as FullSave;
}
