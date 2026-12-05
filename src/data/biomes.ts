/** Las 8 ubicaciones posibles para fundar una aldea. */

export type TreeKind = 'oak' | 'pine' | 'birch' | 'willow' | 'autumn' | 'palm' | 'cactus' | 'dead' | 'crystal' | 'shroom';
export type WaterKind = 'pond' | 'lake' | 'river' | 'sea' | 'swamp' | 'oasis' | 'falls';
export type Particle = 'fireflies' | 'leaves' | 'snow' | 'spores' | 'sparkles' | 'dust' | 'mist';

export interface Biome {
  id: string;
  name: string;
  lore: string;
  seed: number;
  grass: number;
  grassDry: number;
  dirt: number;
  rock: number;
  peak: number; // color de cumbres (nieve, arena...)
  water: number;
  waterDeep: number;
  waterKind: WaterKind;
  trees: { kind: TreeKind; weight: number }[];
  treeDensity: number;
  hill: number; // altura de colinas en el borde
  skyTop: number;
  skyHorizon: number;
  fog: number;
  fogDensity: number;
  sun: number;
  particle: Particle;
  roofBias?: string;
  grassTufts: number; // densidad de matas de hierba
  flowers: number[];
}

export const BIOMES: Biome[] = [
  {
    id: 'claro', name: 'Claro del Bosque Viejo', seed: 101,
    lore: 'Entre robles centenarios, un claro donde la luz cae como miel. Los duendes dicen que los árboles escuchan.',
    grass: 0x5f8a3c, grassDry: 0x8a9a4a, dirt: 0x7a5a3a, rock: 0x8a8378, peak: 0x6f7f4c,
    water: 0x3f7f8f, waterDeep: 0x1d3f4f, waterKind: 'pond',
    trees: [{ kind: 'oak', weight: 5 }, { kind: 'pine', weight: 2 }, { kind: 'birch', weight: 2 }, { kind: 'shroom', weight: 0.3 }],
    treeDensity: 1, hill: 2.2, skyTop: 0x5b8fc9, skyHorizon: 0xcfe3e8, fog: 0xb8cfc4, fogDensity: 0.012, sun: 0xfff0d0,
    particle: 'fireflies', grassTufts: 1, flowers: [0xf2d24b, 0xffffff, 0xd65a8a],
  },
  {
    id: 'lago', name: 'Orilla del Lago Espejo', seed: 202,
    lore: 'Un lago tan quieto que refleja las estrellas de día. Los pescadores duendes juran haber visto un castillo bajo el agua.',
    grass: 0x6a9a48, grassDry: 0x9aa85a, dirt: 0x8a6a48, rock: 0x9a958a, peak: 0x7a8a5a,
    water: 0x4a9aaa, waterDeep: 0x1a4a6a, waterKind: 'lake',
    trees: [{ kind: 'willow', weight: 3 }, { kind: 'birch', weight: 3 }, { kind: 'oak', weight: 2 }],
    treeDensity: 0.8, hill: 1.6, skyTop: 0x6aa0d8, skyHorizon: 0xe0eef0, fog: 0xc8dde0, fogDensity: 0.01, sun: 0xfff4e0,
    particle: 'mist', grassTufts: 1, flowers: [0x9b6fd6, 0xffffff, 0x6fa8dc],
  },
  {
    id: 'nevado', name: 'Paso Nevado de Cuernoalto', seed: 303,
    lore: 'Muy arriba, donde el viento muerde. Las chimeneas nunca se apagan y el pan sabe a pino.',
    grass: 0x7a8a6a, grassDry: 0xa8aa98, dirt: 0x6a5a4a, rock: 0x7a7a80, peak: 0xf2f4f8,
    water: 0x7ab0c8, waterDeep: 0x2a5a7a, waterKind: 'river',
    trees: [{ kind: 'pine', weight: 6 }, { kind: 'dead', weight: 0.5 }],
    treeDensity: 1.1, hill: 4.2, skyTop: 0x7a9ac0, skyHorizon: 0xe8eef5, fog: 0xdfe6ee, fogDensity: 0.02, sun: 0xf0f4ff,
    particle: 'snow', roofBias: 'roofSlate', grassTufts: 0.3, flowers: [0xffffff],
  },
  {
    id: 'pantano', name: 'Pantano de las Mil Ranas', seed: 404,
    lore: 'Niebla, juncos y luces que bailan. Nadie construye aquí... excepto los duendes más valientes.',
    grass: 0x4f6a38, grassDry: 0x6a7a40, dirt: 0x4a3f2a, rock: 0x5a5a4a, peak: 0x4f5f3a,
    water: 0x4a6a3a, waterDeep: 0x1f2f1a, waterKind: 'swamp',
    trees: [{ kind: 'willow', weight: 3 }, { kind: 'dead', weight: 2 }, { kind: 'shroom', weight: 2 }],
    treeDensity: 1, hill: 1.0, skyTop: 0x6a7a7a, skyHorizon: 0xb0b8a8, fog: 0x9aa890, fogDensity: 0.04, sun: 0xe8f0c8,
    particle: 'spores', roofBias: 'roofMoss', grassTufts: 1.3, flowers: [0xa8d65a, 0xe0e070],
  },
  {
    id: 'costa', name: 'Acantilado de las Gaviotas', seed: 505,
    lore: 'El mar golpea las rocas y la sal se pega a los tejados. Los barcos traen noticias de tierras lejanas.',
    grass: 0x7a9a50, grassDry: 0xb0aa6a, dirt: 0x9a8060, rock: 0xa8a090, peak: 0xd8cca8,
    water: 0x2f8aa8, waterDeep: 0x0f3a5a, waterKind: 'sea',
    trees: [{ kind: 'pine', weight: 2 }, { kind: 'oak', weight: 1 }],
    treeDensity: 0.5, hill: 2.6, skyTop: 0x4a90d0, skyHorizon: 0xdaf0f8, fog: 0xc8e0ea, fogDensity: 0.01, sun: 0xfff8e8,
    particle: 'mist', roofBias: 'roofRed', grassTufts: 0.8, flowers: [0xffffff, 0xf2d24b],
  },
  {
    id: 'otono', name: 'Valle del Otoño Eterno', seed: 606,
    lore: 'Aquí siempre es octubre. Las hojas caen pero los árboles nunca se quedan desnudos.',
    grass: 0x8a8a3a, grassDry: 0xb08a3a, dirt: 0x7a4f2a, rock: 0x8a7a6a, peak: 0xa8603a,
    water: 0x4a8a9a, waterDeep: 0x1f3f4a, waterKind: 'river',
    trees: [{ kind: 'autumn', weight: 6 }, { kind: 'birch', weight: 1 }],
    treeDensity: 1, hill: 2.0, skyTop: 0x7aa0c8, skyHorizon: 0xf0dcc0, fog: 0xe0c8a8, fogDensity: 0.014, sun: 0xffd8a0,
    particle: 'leaves', roofBias: 'roofThatch', grassTufts: 0.9, flowers: [0xd0602a, 0xf2b24b],
  },
  {
    id: 'canon', name: 'Cañón de Arenisca Roja', seed: 707,
    lore: 'Un oasis escondido entre paredes rojas. El agua vale más que el oro... casi.',
    grass: 0x9aa050, grassDry: 0xc8a86a, dirt: 0xc08050, rock: 0xb0603a, peak: 0xd89060,
    water: 0x3aa8a8, waterDeep: 0x1a5a6a, waterKind: 'oasis',
    trees: [{ kind: 'palm', weight: 3 }, { kind: 'cactus', weight: 3 }, { kind: 'dead', weight: 0.5 }],
    treeDensity: 0.5, hill: 4.6, skyTop: 0x5a9ae0, skyHorizon: 0xf8e4c8, fog: 0xf0d8b0, fogDensity: 0.008, sun: 0xfff0c8,
    particle: 'dust', roofBias: 'roofRed', grassTufts: 0.3, flowers: [0xe05a3a],
  },
  {
    id: 'arcana', name: 'Isla Flotante Arcana', seed: 808,
    lore: 'Un trozo de tierra que se cansó del suelo y subió a las nubes. Los cristales cantan al anochecer.',
    grass: 0x5a9a6a, grassDry: 0x7ab08a, dirt: 0x6a4a6a, rock: 0x7a6a9a, peak: 0xb8a8e8,
    water: 0x6ac8e8, waterDeep: 0x3a4a9a, waterKind: 'falls',
    trees: [{ kind: 'crystal', weight: 2 }, { kind: 'shroom', weight: 3 }, { kind: 'birch', weight: 2 }],
    treeDensity: 0.8, hill: 2.4, skyTop: 0x3a3a8a, skyHorizon: 0xd8b8e8, fog: 0xc8b8e8, fogDensity: 0.016, sun: 0xffe8ff,
    particle: 'sparkles', roofBias: 'roofArcane', grassTufts: 1, flowers: [0xb88aff, 0x7ae8ff, 0xffffff],
  },
];

export const biomeById = (id: string) => BIOMES.find((b) => b.id === id) ?? BIOMES[0];
