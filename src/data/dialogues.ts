import { Personality } from './styles';

/** Frases por personalidad. {city}, {name}, {other} se sustituyen al hablar. */
export const GREETINGS: Record<Personality, string[]> = {
  alegre: ['¡Hola, hola! ¿Has visto qué día más bonito hace en {city}?', '¡Mira quién vino! Justo pensaba en ti.', 'Hoy me levanté con ganas de cantar. ¿Quieres oír? ...No, mejor otro día.'],
  grunon: ['¿Qué quieres ahora? Estoy ocupado... mirando la pared.', 'Hmpf. Hola. Supongo.', 'Si vienes a pedirme algo, que sea rápido.'],
  sonador: ['¿Sabías que las nubes son ovejas que aprendieron a volar?', 'Anoche soñé que {city} llegaba hasta la luna.', 'Shh... estoy escuchando a los árboles.'],
  valiente: ['¡A tus órdenes! Ningún lobo pasará mientras yo vigile.', '¿Hay algún dragón que espantar? Pregunto por si acaso.', '¡Por {city}! ...Perdón, me emociono.'],
  timido: ['Ah... hola. Perdona, no te había visto.', 'Eh... ¿hablas conmigo? Qué ilusión.', 'Me... me gusta tu sombrero. O tu cara. Lo que sea.'],
  sabio: ['El musgo crece del lado de la paciencia, ¿sabes?', 'Una aldea no se mide por sus muros, sino por sus risas.', 'He visto muchas lunas. Esta pared es la más bonita.'],
  travieso: ['¡Jeje! No he sido yo. Sea lo que sea.', '¿Quieres saber un secreto de {other}? ...Mejor no.', 'Le cambié la sal por azúcar a la taberna. ¡Shhh!'],
  gloton: ['¿Traes algo de comer? Una migaja, aunque sea.', 'Huelo pan recién hecho... ¿o es mi imaginación?', 'Pienso mejor con la barriga llena. Ahora no pienso nada.'],
};

export const MOODS = {
  hungry: ['Mi barriga ruge como un oso... ¿queda comida en el burgo?', 'Si no comemos pronto, me como el tejado.'],
  tired: ['Bostezo... necesito una cama de verdad.', 'Me duermo de pie. Literalmente.'],
  happy: ['¡Qué gusto vivir aquí! Gracias por cuidar de todos.', 'Este es el mejor burgo de todas las paredes del mundo.'],
  homeless: ['No tengo dónde dormir... ¿podrías construir otra cabaña?', 'Duermo bajo un hongo. Es bonito, pero húmedo.'],
  night: ['Las luciérnagas salen a esta hora. ¡Mira!', 'De noche {city} parece un cofre de joyas.'],
  repair: ['Algún tejado gotea... deberíamos repararlo.', 'Oigo crujir la madera. ¿Revisamos los edificios?'],
};

export const ABOUT_OTHERS = [
  '{other} dice que vio un pez con bigote en el agua.',
  '¿Sabías que {other} ronca más fuerte que el molino?',
  '{other} me debe tres nueces. No lo olvido.',
  'Ayer {other} se puso dos sombreros a la vez. Valiente.',
  '{other} quiere visitar otros burgos algún día.',
];

export const WARDROBE_LINES = ['¡Qué elegancia! Me siento nuevo.', '¿Me queda bien? Di que sí.', 'Con esto me van a envidiar en tres paredes a la redonda.'];
export const RENAME_LINES = ['¿{name}? ¡Me encanta mi nuevo nombre!', '{name}... suena a duende importante.'];
export const WAVE_LINES = ['¡Hola!', '¡Eh!', '¡Buenas!', '¡Ja!'];

export function fill(s: string, vars: Record<string, string>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}
