import { Slot } from './wardrobe';

export type Personality = 'alegre' | 'grunon' | 'sonador' | 'valiente' | 'timido' | 'sabio' | 'travieso' | 'gloton';

export const PERSONALITY_NAMES: Record<Personality, string> = {
  alegre: 'Alegre', grunon: 'Gruñón', sonador: 'Soñador', valiente: 'Valiente',
  timido: 'Tímido', sabio: 'Sabio', travieso: 'Travieso', gloton: 'Glotón',
};

export interface Style {
  id: string;
  name: string;
  species: string;
  skin: number;
  outfit: Record<Slot, string>;
  colors: Record<Slot, number>;
  personality: Personality;
  scale: number;
}

/** 20 estilos de duendecillo de partida. */
export const STYLES: Style[] = [
  { id: 's01', name: 'Leñadora del roble', species: 'duende', skin: 0x8fbf6a, outfit: { hat: 'puntiagudo', shirt: 'chaleco', pants: 'cuero', shoes: 'botas' }, colors: { hat: 0x8e2b2b, shirt: 0x3f6b3a, pants: 0x6a4a2a, shoes: 0x4a3020 }, personality: 'valiente', scale: 1 },
  { id: 's02', name: 'Aprendiz de mago', species: 'duende', skin: 0xa8c87a, outfit: { hat: 'mago', shirt: 'toga', pants: 'calzas', shoes: 'puntiagudos' }, colors: { hat: 0x2f3b76, shirt: 0x5a2a7a, pants: 0x2a2626, shoes: 0x5a2a7a }, personality: 'sonador', scale: 0.95 },
  { id: 's03', name: 'Trasgo tabernero', species: 'trasgo', skin: 0x6a9a7a, outfit: { hat: 'none', shirt: 'delantal', pants: 'bombachos', shoes: 'zuecos' }, colors: { hat: 0xffffff, shirt: 0xe8dcc0, pants: 0x8e2b2b, shoes: 0xb08a5a }, personality: 'alegre', scale: 1.05 },
  { id: 's04', name: 'Gnomo herrero', species: 'gnomo', skin: 0xe0b08a, outfit: { hat: 'puntiagudo', shirt: 'delantal', pants: 'cuero', shoes: 'hierro' }, colors: { hat: 0x2f3b76, shirt: 0x6a4a2a, pants: 0x2a2626, shoes: 0x6a6a6a }, personality: 'grunon', scale: 1 },
  { id: 's05', name: 'Seta recolectora', species: 'seta', skin: 0xf2e8d8, outfit: { hat: 'none', shirt: 'tunica', pants: 'cortos', shoes: 'sandalias' }, colors: { hat: 0xc03a2a, shirt: 0xc9a13a, pants: 0x6a4a2a, shoes: 0x8a6a40 }, personality: 'timido', scale: 0.9 },
  { id: 's06', name: 'Guardián de musgo', species: 'musgo', skin: 0x5a8a4a, outfit: { hat: 'hojas', shirt: 'capa', pants: 'kilt', shoes: 'descalzo' }, colors: { hat: 0x4f6b2f, shirt: 0x2f5a3a, pants: 0x4f6b2f, shoes: 0x6a5040 }, personality: 'sabio', scale: 1 },
  { id: 's07', name: 'Pastora de corteza', species: 'corteza', skin: 0x8a6a4a, outfit: { hat: 'capucha', shirt: 'chaleco', pants: 'calzas', shoes: 'botas' }, colors: { hat: 0x6a6a6a, shirt: 0xe8dcc0, pants: 0x2f5a3a, shoes: 0x4a3020 }, personality: 'timido', scale: 1.05 },
  { id: 's08', name: 'Bardo florido', species: 'flor', skin: 0xf0d0d8, outfit: { hat: 'boina', shirt: 'jubon', pants: 'rayas', shoes: 'cascabel' }, colors: { hat: 0x5a2a7a, shirt: 0xb05a7a, pants: 0xc9a13a, shoes: 0x2a7a7a }, personality: 'alegre', scale: 0.95 },
  { id: 's09', name: 'Cantero tozudo', species: 'piedra', skin: 0x9a9a9a, outfit: { hat: 'none', shirt: 'tunica', pants: 'remendado', shoes: 'hierro' }, colors: { hat: 0xffffff, shirt: 0x6a6a6a, pants: 0x2f3b76, shoes: 0x6a6a6a }, personality: 'grunon', scale: 1.1 },
  { id: 's10', name: 'Caballero de juguete', species: 'duende', skin: 0x7aa85a, outfit: { hat: 'casco', shirt: 'malla', pants: 'calzas', shoes: 'hierro' }, colors: { hat: 0xc8462a, shirt: 0x2f3b76, pants: 0x2a2626, shoes: 0x6a6a6a }, personality: 'valiente', scale: 1 },
  { id: 's11', name: 'Cabrero cornudo', species: 'cuerno', skin: 0xc89a7a, outfit: { hat: 'none', shirt: 'chaleco', pants: 'bombachos', shoes: 'botas' }, colors: { hat: 0xffffff, shirt: 0x6a4a2a, pants: 0x2a7a7a, shoes: 0x4a3020 }, personality: 'grunon', scale: 1 },
  { id: 's12', name: 'Ratonera chismosa', species: 'raton', skin: 0xb8a898, outfit: { hat: 'capucha', shirt: 'camisa', pants: 'kilt', shoes: 'puntiagudos' }, colors: { hat: 0xb05a7a, shirt: 0xe8dcc0, pants: 0x5a2a7a, shoes: 0x2a2626 }, personality: 'travieso', scale: 0.9 },
  { id: 's13', name: 'Druida astado', species: 'ciervo', skin: 0xb88a5a, outfit: { hat: 'hojas', shirt: 'toga', pants: 'calzas', shoes: 'sandalias' }, colors: { hat: 0x2f5a3a, shirt: 0x4f6b2f, pants: 0x6a4a2a, shoes: 0x8a6a40 }, personality: 'sabio', scale: 1.05 },
  { id: 's14', name: 'Trasgo pescador', species: 'trasgo', skin: 0x5a8a8a, outfit: { hat: 'setero', shirt: 'camisa', pants: 'cortos', shoes: 'descalzo' }, colors: { hat: 0xd8842a, shirt: 0x2a7a7a, pants: 0x6a4a2a, shoes: 0x6a5040 }, personality: 'sonador', scale: 1 },
  { id: 's15', name: 'Abuelo dormilón', species: 'gnomo', skin: 0xc89070, outfit: { hat: 'dormir', shirt: 'camisa', pants: 'rayas', shoes: 'zuecos' }, colors: { hat: 0x2f3b76, shirt: 0xe8dcc0, pants: 0x2f3b76, shoes: 0xb08a5a }, personality: 'gloton', scale: 0.95 },
  { id: 's16', name: 'Hada de setas', species: 'seta', skin: 0xf0e0e8, outfit: { hat: 'none', shirt: 'capa', pants: 'calzas', shoes: 'cascabel' }, colors: { hat: 0x5a2a7a, shirt: 0x5a2a7a, pants: 0xe8dcc0, shoes: 0xb05a7a }, personality: 'travieso', scale: 0.88 },
  { id: 's17', name: 'Mercader de piedra', species: 'piedra', skin: 0xa8a090, outfit: { hat: 'boina', shirt: 'jubon', pants: 'bombachos', shoes: 'botas' }, colors: { hat: 0x2a2626, shirt: 0x8e2b2b, pants: 0xc9a13a, shoes: 0x2a2626 }, personality: 'gloton', scale: 1.05 },
  { id: 's18', name: 'Exploradora de corteza', species: 'corteza', skin: 0x9a7a5a, outfit: { hat: 'puntiagudo', shirt: 'capa', pants: 'cuero', shoes: 'botas' }, colors: { hat: 0x4f6b2f, shirt: 0xd8842a, pants: 0x6a4a2a, shoes: 0x4a3020 }, personality: 'valiente', scale: 1.05 },
  { id: 's19', name: 'Florista tímida', species: 'flor', skin: 0xe0d0f0, outfit: { hat: 'hojas', shirt: 'tunica', pants: 'kilt', shoes: 'sandalias' }, colors: { hat: 0xb05a7a, shirt: 0xe8dcc0, pants: 0xb05a7a, shoes: 0x8a6a40 }, personality: 'timido', scale: 0.92 },
  { id: 's20', name: 'Bufón de musgo', species: 'musgo', skin: 0x6a9a3a, outfit: { hat: 'dormir', shirt: 'jubon', pants: 'rayas', shoes: 'puntiagudos' }, colors: { hat: 0x8e2b2b, shirt: 0xc9a13a, pants: 0x8e2b2b, shoes: 0x5a2a7a }, personality: 'travieso', scale: 0.95 },
];

export const styleById = (id: string) => STYLES.find((s) => s.id === id) ?? STYLES[0];
