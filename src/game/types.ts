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
}
