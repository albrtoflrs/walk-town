/** Guardarropa mágico-medieval. Cada prenda se puede teñir con cualquier tinte. */

export type Slot = 'hat' | 'shirt' | 'pants' | 'shoes';

export interface Garment {
  id: string;
  slot: Slot;
  name: string;
  desc: string;
  color: number; // tinte por defecto
  unlock?: string; // id de misión que lo desbloquea (opcional)
  stars?: number; // o se compra con estrellas en la tienda
}

export const HATS: Garment[] = [
  { id: 'none', slot: 'hat', name: 'Sin sombrero', desc: 'Que se vean bien esas orejas.', color: 0xffffff },
  { id: 'puntiagudo', slot: 'hat', name: 'Gorro puntiagudo', desc: 'De fieltro, doblado por el viento.', color: 0x8e2b2b },
  { id: 'mago', slot: 'hat', name: 'Sombrero de mago', desc: 'Ala ancha y estrellas bordadas.', color: 0x3a3a8a, stars: 3 },
  { id: 'capucha', slot: 'hat', name: 'Capucha de viajero', desc: 'Para caminos largos y lluvias cortas.', color: 0x5a6a3a },
  { id: 'hojas', slot: 'hat', name: 'Corona de hojas', desc: 'Tejida con hojas del roble más viejo.', color: 0x5a8a3a },
  { id: 'casco', slot: 'hat', name: 'Yelmo con penacho', desc: 'Un poco grande, pero muy digno.', color: 0xb03a2a, stars: 4 },
  { id: 'boina', slot: 'hat', name: 'Boina de bardo', desc: 'Con pluma de faisán incluida.', color: 0x6a2a6a },
  { id: 'setero', slot: 'hat', name: 'Sombrero de seta', desc: 'Rojo con motas. No comestible.', color: 0xc03a2a },
  { id: 'corona', slot: 'hat', name: 'Corona dorada', desc: 'Solo para duendes muy importantes.', color: 0xd9a63e, unlock: 'q_salon' },
  { id: 'dormir', slot: 'hat', name: 'Gorro de dormir', desc: 'Larguísimo, con pompón.', color: 0x3a5a8a },
];

export const SHIRTS: Garment[] = [
  { id: 'tunica', slot: 'shirt', name: 'Túnica de lino', desc: 'Sencilla, con cinturón de cuero.', color: 0x8a6a3a },
  { id: 'chaleco', slot: 'shirt', name: 'Chaleco de pastor', desc: 'Lana sobre camisa blanca.', color: 0x3f6b3a },
  { id: 'malla', slot: 'shirt', name: 'Cota de malla', desc: 'Con tabardo del color del burgo.', color: 0x2f4b86 },
  { id: 'delantal', slot: 'shirt', name: 'Delantal de herrero', desc: 'Cuero chamuscado y orgullo.', color: 0x6a4a2a },
  { id: 'toga', slot: 'shirt', name: 'Toga arcana', desc: 'Larga hasta las rodillas, huele a incienso.', color: 0x4a2a7a, stars: 3 },
  { id: 'capa', slot: 'shirt', name: 'Capa de explorador', desc: 'Túnica y capa al viento.', color: 0x8e2b2b },
  { id: 'jubon', slot: 'shirt', name: 'Jubón acolchado', desc: 'Hombreras abullonadas, muy de corte.', color: 0xc9a13a, stars: 2 },
  { id: 'camisa', slot: 'shirt', name: 'Camisa con cordones', desc: 'Mangas anchas, cuello abierto.', color: 0xe8dcc0 },
];

export const PANTS: Garment[] = [
  { id: 'calzas', slot: 'pants', name: 'Calzas', desc: 'Ajustadas y cómodas.', color: 0x5a4a3a },
  { id: 'bombachos', slot: 'pants', name: 'Bombachos', desc: 'Inflados como pan de feria.', color: 0x8e2b2b },
  { id: 'cuero', slot: 'pants', name: 'Pantalón de cuero', desc: 'Con rodilleras cosidas.', color: 0x6a4a2a },
  { id: 'kilt', slot: 'pants', name: 'Falda de clan', desc: 'Lana a cuadros de las tierras altas.', color: 0x2f5a3a },
  { id: 'remendado', slot: 'pants', name: 'Pantalón remendado', desc: 'Cada parche, una aventura.', color: 0x4a5a7a },
  { id: 'rayas', slot: 'pants', name: 'Mallas a rayas', desc: 'Ideales para bufones y valientes.', color: 0xc9a13a },
  { id: 'cortos', slot: 'pants', name: 'Calzones cortos', desc: 'Para el verano y para vadear ríos.', color: 0x7a6a4a },
];

export const SHOES: Garment[] = [
  { id: 'botas', slot: 'shoes', name: 'Botas de cuero', desc: 'Resistentes al barro del camino.', color: 0x4a3020 },
  { id: 'puntiagudos', slot: 'shoes', name: 'Zapatos rizados', desc: 'La punta se enrosca con elegancia.', color: 0x7a2a5a },
  { id: 'zuecos', slot: 'shoes', name: 'Zuecos de madera', desc: 'Clac, clac, clac.', color: 0xb08a5a },
  { id: 'sandalias', slot: 'shoes', name: 'Sandalias', desc: 'Frescas, con tiras cruzadas.', color: 0x8a6a40 },
  { id: 'hierro', slot: 'shoes', name: 'Escarpes de hierro', desc: 'Pesados, pero nada los atraviesa.', color: 0x8a8a92, stars: 2 },
  { id: 'descalzo', slot: 'shoes', name: 'Pies descalzos', desc: 'Peludos y felices.', color: 0x6a5040 },
  { id: 'cascabel', slot: 'shoes', name: 'Botines de cascabel', desc: 'Se oyen llegar desde lejos.', color: 0x3a7a6a, stars: 2 },
];

export const WARDROBE: Record<Slot, Garment[]> = { hat: HATS, shirt: SHIRTS, pants: PANTS, shoes: SHOES };

export const SLOT_NAMES: Record<Slot, string> = { hat: 'Sombrero', shirt: 'Camisa', pants: 'Pantalón', shoes: 'Zapatos' };

/** Tintes medievales para teñir cualquier prenda. */
export const DYES: { name: string; color: number }[] = [
  { name: 'Granate', color: 0x8e2b2b },
  { name: 'Bermellón', color: 0xc8462a },
  { name: 'Calabaza', color: 0xd8842a },
  { name: 'Ocre', color: 0xc9a13a },
  { name: 'Musgo', color: 0x4f6b2f },
  { name: 'Pino', color: 0x2f5a3a },
  { name: 'Turquesa', color: 0x2a7a7a },
  { name: 'Índigo', color: 0x2f3b76 },
  { name: 'Púrpura real', color: 0x5a2a7a },
  { name: 'Brezo', color: 0xb05a7a },
  { name: 'Cuero', color: 0x6a4a2a },
  { name: 'Ceniza', color: 0x6a6a6a },
  { name: 'Lino', color: 0xe8dcc0 },
  { name: 'Carbón', color: 0x2a2626 },
];

export const garment = (slot: Slot, id: string) => WARDROBE[slot].find((g) => g.id === id) ?? WARDROBE[slot][0];
