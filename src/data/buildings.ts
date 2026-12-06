import { Resources } from '../game/types';

export interface BuildingDef {
  id: string;
  name: string;
  desc: string;
  size: [number, number];
  maxLevel: number;
  baseCost: Partial<Resources>;
  produce?: Partial<Resources>; // por minuto a nivel 1
  housing?: number; // camas por nivel
  happiness?: number; // ánimo que aporta al burgo
  requires?: number; // nivel del Salón del Burgo necesario
  workers?: number;
  icon: string;
  /** Decoración: barata, sin trabajadores y casi sin desgaste. */
  deco?: boolean;
}

export const BUILDINGS: BuildingDef[] = [
  { id: 'cabana', name: 'Cabaña', desc: 'Hogar para dos duendes (más al mejorarla).', size: [2, 2], maxLevel: 3, baseCost: { madera: 20, piedra: 5 }, housing: 2, icon: 'house' },
  { id: 'huerto', name: 'Huerto', desc: 'Coles, calabazas y nabos. Produce comida.', size: [2, 2], maxLevel: 3, baseCost: { madera: 10 }, produce: { comida: 14 }, workers: 1, icon: 'bread' },
  { id: 'lenador', name: 'Leñador', desc: 'Corta y apila madera del bosque.', size: [2, 2], maxLevel: 3, baseCost: { madera: 8 }, produce: { madera: 12 }, workers: 1, icon: 'log' },
  { id: 'cantera', name: 'Cantera', desc: 'Pica piedra para muros y torres.', size: [2, 2], maxLevel: 3, baseCost: { madera: 15 }, produce: { piedra: 9 }, workers: 1, icon: 'stone' },
  { id: 'pozo', name: 'Pozo', desc: 'Agua fresca: todos están más contentos.', size: [1, 1], maxLevel: 3, baseCost: { piedra: 15, madera: 5 }, happiness: 0.08, icon: 'well' },
  { id: 'farol', name: 'Farol', desc: 'Ilumina las noches. Un poco de ánimo extra.', size: [1, 1], maxLevel: 1, baseCost: { madera: 2, piedra: 3 }, happiness: 0.02, icon: 'lamp' },
  { id: 'taberna', name: 'Taberna', desc: 'Canciones, sopa caliente y chismes. Mucho ánimo.', size: [3, 2], maxLevel: 3, baseCost: { madera: 40, piedra: 20, oro: 10 }, happiness: 0.15, produce: { oro: 3 }, requires: 2, icon: 'mug' },
  { id: 'mercado', name: 'Mercado', desc: 'Los puestos venden y el burgo gana oro.', size: [2, 2], maxLevel: 3, baseCost: { madera: 30, piedra: 10 }, produce: { oro: 7 }, workers: 1, requires: 2, icon: 'coin' },
  { id: 'herreria', name: 'Herrería', desc: 'Herramientas: más producción en todo el burgo.', size: [2, 2], maxLevel: 3, baseCost: { madera: 30, piedra: 35 }, produce: { oro: 2 }, workers: 1, requires: 2, icon: 'anvil' },
  { id: 'molino', name: 'Molino', desc: 'Muele grano: mucha más comida.', size: [2, 2], maxLevel: 3, baseCost: { madera: 45, piedra: 20 }, produce: { comida: 22 }, workers: 1, requires: 3, icon: 'mill' },
  { id: 'torre', name: 'Torre del Mago', desc: 'Destila cristales arcanos. Desbloquea maravillas.', size: [2, 2], maxLevel: 3, baseCost: { piedra: 60, oro: 30 }, produce: { cristal: 3 }, workers: 1, requires: 4, icon: 'crystal' },
  { id: 'globo', name: 'Torre del Globo', desc: 'Amarre de globos: entregas aéreas y paseos en globo sobre el burgo (en RA, por tu habitación).', size: [2, 2], maxLevel: 2, baseCost: { madera: 45, piedra: 15, oro: 20 }, happiness: 0.05, requires: 2, icon: 'balloon' },
  // Decoración
  { id: 'fuente', name: 'Fuente', desc: 'Agua que canta en la plaza. Mucho ánimo.', size: [2, 2], maxLevel: 1, baseCost: { piedra: 30, oro: 8 }, happiness: 0.06, icon: 'well', deco: true },
  { id: 'estatua', name: 'Estatua del fundador', desc: 'Un duende de piedra que mira lejos.', size: [1, 1], maxLevel: 1, baseCost: { piedra: 20, oro: 5 }, happiness: 0.03, icon: 'star', deco: true },
  { id: 'banco', name: 'Banco', desc: 'Para charlar y ver pasar las nubes.', size: [1, 1], maxLevel: 1, baseCost: { madera: 6 }, happiness: 0.015, icon: 'log', deco: true },
  { id: 'parterre', name: 'Parterre de flores', desc: 'Flores de colores y un seto bajo.', size: [1, 1], maxLevel: 1, baseCost: { madera: 3, comida: 4 }, happiness: 0.015, icon: 'bread', deco: true },
  { id: 'estandarte', name: 'Estandarte', desc: 'Los colores del burgo ondeando al viento.', size: [1, 1], maxLevel: 1, baseCost: { madera: 5, oro: 2 }, happiness: 0.015, icon: 'castle', deco: true },
  { id: 'hoguera', name: 'Hoguera', desc: 'Fuego para cuentos y canciones nocturnas.', size: [1, 1], maxLevel: 1, baseCost: { madera: 8, piedra: 4 }, happiness: 0.025, icon: 'lamp', deco: true },
  { id: 'arco', name: 'Arco florido', desc: 'Un arco de madera cubierto de flores.', size: [1, 1], maxLevel: 1, baseCost: { madera: 10, comida: 4 }, happiness: 0.02, icon: 'expand', deco: true },
  { id: 'espantapajaros', name: 'Espantapájaros', desc: 'Asusta a los cuervos… a veces.', size: [1, 1], maxLevel: 1, baseCost: { madera: 4, comida: 2 }, happiness: 0.01, icon: 'people', deco: true },
  { id: 'salon', name: 'Salón del Burgo', desc: 'Corazón de la aldea. Mejorarlo desbloquea edificios y expansiones.', size: [3, 2], maxLevel: 4, baseCost: { madera: 40, piedra: 40, oro: 15 }, icon: 'castle' },
];

export const buildingDef = (id: string) => BUILDINGS.find((b) => b.id === id)!;

export function costFor(def: BuildingDef, level: number): Partial<Resources> {
  // level = nivel que se va a alcanzar (1 = construir)
  const k = level === 1 ? 1 : 1 + 0.75 * (level - 1);
  const out: Partial<Resources> = {};
  for (const [r, v] of Object.entries(def.baseCost)) out[r as keyof Resources] = Math.round((v as number) * k);
  if (level >= 3 && !out.oro) out.oro = 10 * level;
  return out;
}

export const EXPANSION_COST = (n: number): Partial<Resources> => ({ madera: 40 + n * 40, piedra: 30 + n * 40 + (n >= 4 ? (n - 3) * 30 : 0), oro: 10 + n * 25 });
/** Nivel del Salón del Burgo que pide la excavación número n+1 (el salón llega a nivel 4). */
export const EXPANSION_SALON = (n: number) => Math.min(4, 2 + Math.floor(n / 2));
