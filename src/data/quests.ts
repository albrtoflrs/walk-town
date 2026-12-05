import { Resources, SaveData } from '../game/types';

export interface QuestDef {
  id: string;
  title: string;
  intro: string;
  thanks: string;
  goal: string;
  reward: Partial<Resources>;
  requires?: string[];
  progress: (s: SaveData) => [number, number];
}

const count = (s: SaveData, type: string, lvl = 1) => s.buildings.filter((b) => b.type === type && b.level >= lvl).length;
const anyLevel = (s: SaveData, lvl: number) => s.buildings.filter((b) => b.type !== 'salon' && b.level >= lvl).length;
const pop = (s: SaveData) => s.goblins.length;

/** Misiones que los duendes encargan. Se ofrecen en orden según requisitos. */
export const QUESTS: QuestDef[] = [
  { id: 'q_cabana', title: 'Un techo para todos', goal: 'Ten 2 cabañas', intro: 'Dormimos apretados como sardinas. ¿Construimos otra cabaña?', thanks: '¡Por fin puedo estirar las piernas al dormir!', reward: { madera: 20, comida: 15 }, progress: (s) => [count(s, 'cabana'), 2] },
  { id: 'q_huerto', title: 'Barrigas llenas', goal: 'Construye un huerto', intro: 'Sin huerto, comemos piñas. Y las piñas pinchan.', thanks: '¡Calabazas! ¡Mis queridas calabazas!', reward: { madera: 15, oro: 5 }, progress: (s) => [count(s, 'huerto'), 1] },
  { id: 'q_nombre', title: '¿Cómo me llamo?', goal: 'Cambia el nombre de un duende', intro: 'Mi nombre me lo puso un búho. ¿Me pones uno mejor?', thanks: '¡Ahora sí suena a mí!', reward: { oro: 10 }, progress: (s) => [Math.min(s.stats.renamed, 1), 1] },
  { id: 'q_vestir', title: 'Moda del burgo', goal: 'Cambia una prenda de un duende', intro: 'Llevo la misma camisa desde la primavera pasada...', thanks: '¡Parezco un duende de ciudad grande!', reward: { madera: 10, oro: 8 }, progress: (s) => [Math.min(s.stats.dressed, 1), 1] },
  { id: 'q_lenador', title: 'Hacha y paciencia', goal: 'Construye un leñador', intro: 'El bosque nos presta madera. Hay que cortarla con cariño.', thanks: 'Huele a pino recién cortado. Maravilloso.', reward: { piedra: 15 }, progress: (s) => [count(s, 'lenador'), 1] },
  { id: 'q_pozo', title: 'Agua fresca', goal: 'Construye un pozo', intro: 'Bebo del charco y el charco me mira raro. ¿Un pozo?', thanks: '¡Agua limpia! Hasta canto mejor.', reward: { comida: 20, oro: 5 }, requires: ['q_huerto'], progress: (s) => [count(s, 'pozo'), 1] },
  { id: 'q_cantera', title: 'Piedra sobre piedra', goal: 'Construye una cantera', intro: 'Las casas de madera crujen. Necesitamos piedra.', thanks: '¡Piedras! Duras, frías, perfectas.', reward: { madera: 20 }, requires: ['q_lenador'], progress: (s) => [count(s, 'cantera'), 1] },
  { id: 'q_salon2', title: 'Un salón digno', goal: 'Mejora el Salón del Burgo a nivel 2', intro: 'Si el salón crece, el burgo crece. Así funciona esto.', thanks: '¡Ahora sí parece la casa de un burgo de verdad!', reward: { oro: 20, cristal: 2 }, requires: ['q_cantera'], progress: (s) => [Math.min(s.buildings.find((b) => b.type === 'salon')?.level ?? 0, 2) - 1, 1] },
  { id: 'q_pob6', title: 'Más vecinos', goal: 'Llega a 6 duendes', intro: 'Esto está muy tranquilo. ¡Queremos vecinos!', thanks: 'Nuevas caras, nuevos chismes. ¡Me encanta!', reward: { comida: 30, madera: 20 }, requires: ['q_cabana'], progress: (s) => [pop(s), 6] },
  { id: 'q_mejora', title: 'Mejor que ayer', goal: 'Mejora cualquier edificio a nivel 2', intro: 'Un edificio mejorado es un edificio feliz. Lo dice mi abuela.', thanks: '¡Mira qué bonito ha quedado!', reward: { piedra: 20, oro: 10 }, requires: ['q_cabana'], progress: (s) => [Math.min(anyLevel(s, 2), 1), 1] },
  { id: 'q_taberna', title: 'Una jarra al final del día', goal: 'Construye una taberna', intro: 'Trabajamos mucho. Merecemos un sitio para cantar.', thanks: '¡Esta noche invito yo! ...Bueno, invitas tú.', reward: { oro: 25 }, requires: ['q_salon2'], progress: (s) => [count(s, 'taberna'), 1] },
  { id: 'q_faroles', title: 'Luces en la noche', goal: 'Coloca 3 faroles', intro: 'De noche tropiezo con todo. ¿Unos faroles?', thanks: 'Ahora las noches brillan como cuentos.', reward: { madera: 15, piedra: 15 }, requires: ['q_pozo'], progress: (s) => [count(s, 'farol'), 3] },
  { id: 'q_expandir', title: 'Hacia lo profundo', goal: 'Expande el burgo hacia el fondo', intro: 'Detrás de los árboles hay más tierra. ¿Excavamos la pared?', thanks: '¡Qué grande se ve ahora! Huele a tierra nueva.', reward: { oro: 30, cristal: 3 }, requires: ['q_salon2'], progress: (s) => [Math.min(s.expansions, 1), 1] },
  { id: 'q_reparar', title: 'Goteras', goal: 'Repara un edificio', intro: 'Me cayó una gota en la nariz mientras dormía. ¡Reparemos!', thanks: 'Seco y calentito. Gracias.', reward: { comida: 20, oro: 10 }, requires: ['q_mejora'], progress: (s) => [Math.min(s.stats.repaired, 1), 1] },
  { id: 'q_mercado', title: 'Día de mercado', goal: 'Construye un mercado', intro: 'Tengo nabos de sobra y nadie a quien vendérselos.', thanks: '¡Oro, oro, oro! Y nabos.', reward: { madera: 30 }, requires: ['q_taberna'], progress: (s) => [count(s, 'mercado'), 1] },
  { id: 'q_herreria', title: 'Martillo y yunque', goal: 'Construye una herrería', intro: 'Mis herramientas son de madera. Hasta el martillo.', thanks: '¡Clang! ¡Clang! Qué música más bonita.', reward: { oro: 30 }, requires: ['q_mercado'], progress: (s) => [count(s, 'herreria'), 1] },
  { id: 'q_molino', title: 'El viento trabaja', goal: 'Construye un molino', intro: 'El viento pasa gratis. ¡Pongámoslo a trabajar!', thanks: 'Pan para todos, y aspas que giran. Perfecto.', reward: { piedra: 30, oro: 15 }, requires: ['q_herreria'], progress: (s) => [count(s, 'molino'), 1] },
  { id: 'q_pob10', title: 'Un burgo de verdad', goal: 'Llega a 10 duendes', intro: 'Diez duendes ya son un pueblo. ¡Vamos a por ello!', thanks: 'Esto ya es un burgo con todas las letras.', reward: { oro: 40, cristal: 4 }, requires: ['q_pob6'], progress: (s) => [pop(s), 10] },
  { id: 'q_torre', title: 'Secretos arcanos', goal: 'Levanta la Torre del Mago', intro: 'Los cristales cantan bajo tierra. Alguien debe escucharlos.', thanks: 'La torre zumba. Eso es buena señal... creo.', reward: { oro: 50 }, requires: ['q_molino'], progress: (s) => [count(s, 'torre'), 1] },
  { id: 'q_salon', title: 'Corona del burgo', goal: 'Mejora el Salón del Burgo a nivel 4', intro: 'Un salón de nivel máximo merece una corona. Literalmente.', thanks: 'Te has ganado la Corona dorada para quien tú elijas.', reward: { cristal: 10, oro: 50 }, requires: ['q_torre'], progress: (s) => [Math.max(0, (s.buildings.find((b) => b.type === 'salon')?.level ?? 1) - 1), 3] },
];

export const questById = (id: string) => QUESTS.find((q) => q.id === id)!;
