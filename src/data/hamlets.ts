import type { Resources } from '../game/types';

/**
 * Aldeas vecinas que se anclan junto al burgo. En la mesa son islas de tierra unidas
 * por puentes de madera; a través de la pared, aldeas del valle con caminos y puentes de piedra.
 */
export interface HamletSlot {
  id: string;
  label: string;
  /** Centro en modo mesa (isla) y punto del borde del burgo donde apoya el puente. */
  floor: [number, number];
  floorAnchor: [number, number];
  /** Centro en el valle (modo pared), inicio del camino en el borde del burgo y un punto intermedio. */
  wall: [number, number];
  wallStart: [number, number];
  wallVia: [number, number];
}

export const HAMLET_SLOTS: HamletSlot[] = [
  { id: 'oeste', label: 'Al oeste', floor: [-27, -3], floorAnchor: [-12, -3], wall: [-30, -34], wallStart: [-12, -12], wallVia: [-21, -20] },
  { id: 'este', label: 'Al este', floor: [27, -6], floorAnchor: [12, -6], wall: [30, -38], wallStart: [12, -14], wallVia: [22, -24] },
  { id: 'noroeste', label: 'Al noroeste', floor: [-14, -40], floorAnchor: [-8, -23], wall: [-42, -50], wallStart: [-6, -23], wallVia: [-20, -40] },
  { id: 'noreste', label: 'Al noreste', floor: [15, -41], floorAnchor: [8, -23], wall: [20, -60], wallStart: [6, -23], wallVia: [12, -42] },
];

export interface HamletKind {
  id: string;
  name: string;
  desc: string;
  icon: string;
  /** Producción por minuto en nivel 1 (se multiplica por el nivel). */
  produce: Partial<Resources>;
  /** Edificios que la forman (se repiten al crecer). */
  buildings: string[];
}

export const HAMLET_KINDS: HamletKind[] = [
  { id: 'lenadores', name: 'Aldea leñadora', desc: 'Cabañas entre árboles y troncos apilados.', icon: 'madera', produce: { madera: 4 }, buildings: ['lenador', 'cabana', 'cabana', 'lenador', 'pozo', 'cabana', 'farol'] },
  { id: 'canteros', name: 'Pueblo cantero', desc: 'Casas de piedra junto a una cantera.', icon: 'piedra', produce: { piedra: 3 }, buildings: ['cantera', 'cabana', 'herreria', 'cabana', 'cantera', 'farol', 'cabana'] },
  { id: 'granjeros', name: 'Granja del valle', desc: 'Huertos, un molino y mucha sopa.', icon: 'comida', produce: { comida: 5 }, buildings: ['molino', 'huerto', 'cabana', 'huerto', 'taberna', 'cabana', 'huerto'] },
  { id: 'mercaderes', name: 'Villa mercader', desc: 'Mercado, taberna y oro que va y viene.', icon: 'oro', produce: { oro: 1.6, cristal: 0.2 }, buildings: ['mercado', 'taberna', 'cabana', 'torre', 'cabana', 'farol', 'pozo'] },
];

export const hamletKind = (id: string) => HAMLET_KINDS.find((k) => k.id === id) ?? HAMLET_KINDS[0];
export const hamletSlot = (id: string) => HAMLET_SLOTS.find((s) => s.id === id) ?? HAMLET_SLOTS[0];
export const HAMLET_MAX_LEVEL = 3;
/** Fundar la n-ésima aldea (0, 1, 2…) o mejorar una a `level`. */
export const HAMLET_COST = (n: number, level = 1): Partial<Resources> => ({
  madera: 50 + n * 40 + (level - 1) * 60,
  piedra: 35 + n * 35 + (level - 1) * 50,
  oro: 12 + n * 18 + (level - 1) * 25,
  ...(level >= 3 ? { cristal: 6 } : {}),
});
/** Nivel del Salón que pide cada aldea nueva. */
export const HAMLET_SALON = (n: number) => [1, 2, 3, 4][Math.min(n, 3)];
/** Cuántos edificios tiene la aldea en cada nivel. */
export const hamletSize = (level: number) => [0, 4, 6, 7][level] ?? 7;

const A = ['Villa', 'Aldea', 'Puebla', 'Castro', 'Quinta', 'Granja', 'Vado', 'Molinar'];
const B = ['del Roble', 'Musgosa', 'del Puente', 'Bellota', 'de las Ranas', 'Alegre', 'del Cerro', 'Dorada', 'de la Niebla', 'Chica'];
export function hamletName(seed: number) {
  return `${A[seed % A.length]} ${B[Math.floor(seed / 7) % B.length]}`;
}
