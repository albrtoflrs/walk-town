import { MatKey } from '../world/materials';
import { PlayStats, ResKey } from '../game/types';

// ------------------------------------------------------------------ minijuegos
export type MgId = 'pesca' | 'riego' | 'cuervos' | 'globo' | 'carrera';

export interface MinigameDef {
  id: MgId;
  name: string;
  desc: string;
  icon: string;
  /** Edificio necesario para jugarlo. */
  needs?: string;
}

export const MINIGAMES: MinigameDef[] = [
  { id: 'pesca', name: 'Pesca en la orilla', desc: 'Lanza el sedal y tira justo cuando el corcho se hunda. Si tiras antes, el pez se asusta.', icon: 'fish' },
  { id: 'riego', name: 'Riego de brotes', desc: 'Bajo la tierra hay semillas dormidas. Riega donde veas montoncitos: con tres riegos, brotan.', icon: 'can' },
  { id: 'cuervos', name: 'Cuervos ladrones', desc: 'Una bandada viene a por la despensa. Tócalos para espantarlos antes de que se posen.', icon: 'crow' },
  { id: 'globo', name: 'Entrega en globo', desc: 'Pilota el globo, recoge los fardos que flotan y suéltalos sobre la diana.', icon: 'balloon', needs: 'globo' },
  { id: 'carrera', name: 'Carrera de tablones', desc: 'Una carretilla por una vía de madera sobre el burgo: cambia de carril, esquiva barriles y coge monedas.', icon: 'cart' },
];
export const mgDef = (id: MgId) => MINIGAMES.find((m) => m.id === id)!;
/** Segundos de descanso entre partidas del mismo minijuego (los cuervos vienen cuando quieren). */
export const MG_COOLDOWN = 45;

// ------------------------------------------------------------------ peticiones
export interface RequestDef {
  kind: string;
  stat: keyof PlayStats;
  /** Cantidad a conseguir (se elige entre los dos valores). */
  amount: [number, number];
  ask: string; // {n} = cantidad
  goal: string;
  thanks: string;
  /** Minijuego que la cumple (botón «Jugar»). */
  play?: MgId;
  /** Entrega directa de recursos desde el almacén. */
  give?: ResKey;
}

export const REQUESTS: Record<string, RequestDef> = {
  riego: { kind: 'riego', stat: 'sprouts', amount: [3, 5], play: 'riego', ask: 'La tierra del huerto está seca como una galleta. ¿Me ayudas a regar? Necesito que broten {n} semillas.', goal: 'Haz brotar {n} semillas', thanks: '¡Mira qué brotes! Este año habrá cosecha.' },
  tala: { kind: 'tala', stat: 'wood', amount: [2, 3], ask: 'Hay troncos caídos por ahí. Si recoges {n}, me ahorras media jornada de hacha.', goal: 'Recoge {n} montones de troncos', thanks: 'Madera seca y bien apilada. Así da gusto.' },
  pico: { kind: 'pico', stat: 'stone', amount: [2, 3], ask: 'Han asomado vetas de piedra por el burgo. ¿Picas {n} por mí?', goal: 'Pica {n} vetas de piedra', thanks: '¡Piedra de la buena! Huele a lluvia.' },
  setas: { kind: 'setas', stat: 'shrooms', amount: [2, 3], ask: 'Han salido setas gordas junto a los caminos. Tráeme {n}, que hago guiso.', goal: 'Recoge {n} grupos de setas', thanks: 'Guiso de setas para todos esta noche.' },
  pesca: { kind: 'pesca', stat: 'fish', amount: [3, 5], play: 'pesca', ask: 'En la taberna no queda ni una espina. ¿Pescas {n} peces?', goal: 'Pesca {n} peces', thanks: '¡Pescado fresco! Hoy invito yo.' },
  cuervos: { kind: 'cuervos', stat: 'crows', amount: [4, 6], play: 'cuervos', ask: 'Los cuervos no me dejan en paz. Espanta a {n} y te debo una.', goal: 'Espanta {n} cuervos', thanks: 'Ni una pluma a la vista. ¡Gracias!' },
  globo: { kind: 'globo', stat: 'drops', amount: [2, 3], play: 'globo', ask: 'El mercado espera {n} fardos por aire. ¿Pilotas el globo?', goal: 'Acierta {n} entregas en globo', thanks: 'Ni una caja rota. ¡Eres un as del aire!' },
  carrera: { kind: 'carrera', stat: 'races', amount: [1, 1], play: 'carrera', ask: '¿Te atreves con la vía de tablones? Termina una carrera y te doy mi bufanda de la suerte... bueno, unas estrellas.', goal: 'Termina una carrera', thanks: '¡Qué manera de tomar las curvas!' },
  comida: { kind: 'comida', stat: 'gifts', amount: [1, 1], give: 'comida', ask: 'Hoy cocino para todo el burgo y me falta comida. ¿Me das {n}?', goal: 'Entrega {n} de comida', thanks: 'Con esto llenamos la olla grande.' },
  madera: { kind: 'madera', stat: 'gifts', amount: [1, 1], give: 'madera', ask: 'Quiero arreglar mi puerta. ¿Me prestas {n} de madera?', goal: 'Entrega {n} de madera', thanks: '¡Ya no chirría!' },
};

/** Qué pide cada oficio. Los duendes sin trabajo piden cosas variadas. */
export const JOB_REQUESTS: Record<string, string[]> = {
  huerto: ['riego', 'setas'],
  molino: ['riego'],
  lenador: ['tala', 'madera'],
  cantera: ['pico'],
  herreria: ['pico'],
  taberna: ['pesca', 'comida'],
  mercado: ['globo', 'comida'],
  torre: ['cuervos'],
  '': ['cuervos', 'carrera', 'setas', 'pesca', 'tala'],
};
/** Cantidad para las entregas directas (se multiplica por `amount`). */
export const GIVE_AMOUNT = 15;

// ------------------------------------------------------------------ fachadas
export interface SkinDef {
  id: string;
  name: string;
  desc: string;
  stars: number;
  map: Partial<Record<MatKey, MatKey>>;
}

export const SKINS: SkinDef[] = [
  { id: 'clasico', name: 'Clásica', desc: 'Como la levantaron los duendes.', stars: 0, map: {} },
  { id: 'teja', name: 'Teja roja', desc: 'Tejados de barro cocido.', stars: 2, map: { roofSlate: 'roofRed', roofThatch: 'roofRed', roofMoss: 'roofRed' } },
  { id: 'paja', name: 'Paja dorada', desc: 'Tejados de paja recién cortada.', stars: 2, map: { roofSlate: 'roofThatch', roofRed: 'roofThatch', roofMoss: 'roofThatch' } },
  { id: 'musgo', name: 'Musgo viejo', desc: 'Tejados cubiertos de musgo y helechos.', stars: 3, map: { roofRed: 'roofMoss', roofSlate: 'roofMoss', roofThatch: 'roofMoss' } },
  { id: 'piedra', name: 'Piedra noble', desc: 'Muros de sillería y tejado de pizarra.', stars: 4, map: { plaster: 'stone', planks: 'stone', roofRed: 'roofSlate', roofThatch: 'roofSlate', roofMoss: 'roofSlate' } },
  { id: 'real', name: 'Real', desc: 'Pizarra, pendones azules y remates de oro.', stars: 5, map: { roofRed: 'roofSlate', roofThatch: 'roofSlate', clothRed: 'clothBlue', clothGreen: 'clothBlue', metal: 'gold' } },
  { id: 'arcano', name: 'Arcana', desc: 'Tejas violetas que brillan con la luna.', stars: 6, map: { roofRed: 'roofArcane', roofSlate: 'roofArcane', roofThatch: 'roofArcane', roofMoss: 'roofArcane' } },
];
export const skinDef = (id?: string) => SKINS.find((s) => s.id === id) ?? SKINS[0];

// ------------------------------------------------------------------ globos
export interface BalloonSkin { id: string; name: string; stars: number; a: number; b: number; trim: number }
export const BALLOONS: BalloonSkin[] = [
  { id: 'remiendos', name: 'Remiendos', stars: 0, a: 0xc8462a, b: 0xe8d8b0, trim: 0x6a4a2a },
  { id: 'cielo', name: 'Cielo y nube', stars: 2, a: 0x3a6ab0, b: 0xf0f0f0, trim: 0x2a3a6a },
  { id: 'bosque', name: 'Bosque', stars: 2, a: 0x3f6b3a, b: 0xd9a63e, trim: 0x3a2a1a },
  { id: 'calabaza', name: 'Calabaza', stars: 3, a: 0xd8842a, b: 0x5a2a1a, trim: 0x2a1a0a },
  { id: 'arcano', name: 'Arcano', stars: 4, a: 0x5a2a7a, b: 0xc8a8ff, trim: 0xd9a63e },
];
export const balloonSkin = (id?: string) => BALLOONS.find((b) => b.id === id) ?? BALLOONS[0];

// ------------------------------------------------------------------ expediciones
export interface ExpeditionDef { tier: number; name: string; food: number; seconds: number; desc: string }
export const EXPEDITIONS: ExpeditionDef[] = [
  { tier: 1, name: 'Paseo de reconocimiento', food: 20, seconds: 90, desc: 'Por los alrededores. Suele encontrar una veta o un buen montón de troncos.' },
  { tier: 2, name: 'Expedición al bosque hondo', food: 45, seconds: 240, desc: 'Dos días de camino con el escarabajo cargado. Vetas ricas y, a veces, planos antiguos.' },
  { tier: 3, name: 'Gran expedición a las grietas', food: 90, seconds: 480, desc: 'Hasta las grietas de cuarzo. Geodas de cristal, estrellas y planos olvidados.' },
];
export const EXPEDITION_PLACES = ['las Cuevas del Eco', 'el Bosque Hondo', 'la Grieta de Cuarzo', 'las Colinas Calvas', 'el Barranco de los Grillos', 'la Charca de las Mil Piedras'];
