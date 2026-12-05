/** Formas de cuerpo. Los 20 estilos combinan estas especies con piel, ropa y personalidad. */

export type HeadShape = 'round' | 'tall' | 'block' | 'big' | 'pear';
export type Ears = 'pointy' | 'long' | 'droopy' | 'round' | 'leaf' | 'none';
export type Nose = 'long' | 'button' | 'bulb' | 'hook' | 'none';
export type Extra = 'beard' | 'moss' | 'bark' | 'petals' | 'cap' | 'horns' | 'whiskers' | 'crystals' | 'antlers' | 'none';

export interface Species {
  id: string;
  name: string;
  desc: string;
  head: HeadShape;
  ears: Ears;
  nose: Nose;
  extra: Extra;
  headR: number;
  torsoH: number;
  torsoW: number;
  legLen: number;
  skins: number[];
}

export const SPECIES: Species[] = [
  { id: 'duende', name: 'Duende de bosque', desc: 'El clásico: orejas en punta y nariz curiosa.', head: 'round', ears: 'pointy', nose: 'long', extra: 'none', headR: 0.16, torsoH: 0.24, torsoW: 0.22, legLen: 0.2, skins: [0x8fbf6a, 0x7aa85a, 0xa8c87a, 0x6f9a5a] },
  { id: 'trasgo', name: 'Trasgo', desc: 'Orejotas enormes y risa contagiosa.', head: 'pear', ears: 'long', nose: 'hook', extra: 'none', headR: 0.17, torsoH: 0.22, torsoW: 0.25, legLen: 0.17, skins: [0x6a9a7a, 0x8a9a5a, 0x5a8a8a, 0x9aa06a] },
  { id: 'gnomo', name: 'Gnomo barbudo', desc: 'Bajito, barba larga, opiniones aún más largas.', head: 'round', ears: 'round', nose: 'bulb', extra: 'beard', headR: 0.15, torsoH: 0.25, torsoW: 0.26, legLen: 0.15, skins: [0xf0c8a0, 0xe0b08a, 0xc89070, 0xa87050] },
  { id: 'seta', name: 'Duende seta', desc: 'Nació bajo un roble una noche de lluvia.', head: 'round', ears: 'none', nose: 'button', extra: 'cap', headR: 0.15, torsoH: 0.22, torsoW: 0.2, legLen: 0.18, skins: [0xf2e8d8, 0xe8d8c0, 0xf0e0e8] },
  { id: 'musgo', name: 'Duende de musgo', desc: 'Suave, verde y siempre un poco húmedo.', head: 'big', ears: 'leaf', nose: 'button', extra: 'moss', headR: 0.18, torsoH: 0.22, torsoW: 0.24, legLen: 0.16, skins: [0x5a8a4a, 0x4a7a5a, 0x6a9a3a] },
  { id: 'corteza', name: 'Duende de corteza', desc: 'Alto y delgado como una rama joven.', head: 'tall', ears: 'pointy', nose: 'long', extra: 'bark', headR: 0.14, torsoH: 0.3, torsoW: 0.18, legLen: 0.26, skins: [0x8a6a4a, 0x7a5a40, 0x9a7a5a] },
  { id: 'flor', name: 'Duende flor', desc: 'Huele a primavera y se ofende con facilidad.', head: 'round', ears: 'leaf', nose: 'button', extra: 'petals', headR: 0.15, torsoH: 0.22, torsoW: 0.2, legLen: 0.2, skins: [0xf0d0d8, 0xe8e0b0, 0xd8f0d0, 0xe0d0f0] },
  { id: 'piedra', name: 'Duende de piedra', desc: 'Cuadrado, tozudo y muy leal.', head: 'block', ears: 'round', nose: 'bulb', extra: 'crystals', headR: 0.17, torsoH: 0.26, torsoW: 0.28, legLen: 0.15, skins: [0x9a9a9a, 0x8a8278, 0xa8a090, 0x7a8088] },
  { id: 'cuerno', name: 'Duende cornudo', desc: 'Cuernitos de cabra y mal genio de mañana.', head: 'round', ears: 'droopy', nose: 'button', extra: 'horns', headR: 0.16, torsoH: 0.24, torsoW: 0.23, legLen: 0.2, skins: [0xc89a7a, 0xb07a6a, 0xd8b090, 0x9a6a5a] },
  { id: 'raton', name: 'Duende ratonero', desc: 'Bigotes finos; oye todo lo que se dice en la taberna.', head: 'pear', ears: 'round', nose: 'button', extra: 'whiskers', headR: 0.15, torsoH: 0.22, torsoW: 0.2, legLen: 0.19, skins: [0xb8a898, 0xd8c8b8, 0x8a7a6a] },
  { id: 'ciervo', name: 'Duende astado', desc: 'Pequeñas astas de ciervo; guardián del bosque.', head: 'tall', ears: 'droopy', nose: 'button', extra: 'antlers', headR: 0.15, torsoH: 0.26, torsoW: 0.21, legLen: 0.23, skins: [0xb88a5a, 0xa07a50, 0xc8a070] },
];

export const speciesById = (id: string) => SPECIES.find((s) => s.id === id) ?? SPECIES[0];
