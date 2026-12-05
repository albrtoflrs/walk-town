/** Burgos vecinos a los que tus duendes pueden viajar (multijugador asíncrono, fase 1: vecinos simulados). */
export interface Neighbor {
  id: string;
  name: string;
  biome: string;
  ruler: string;
  stories: string[];
}

export const NEIGHBORS: Neighbor[] = [
  { id: 'n1', name: 'Villa Cascabel', biome: 'otono', ruler: 'la Pared del Comedor', stories: ['Allí las hojas suenan como campanas.', 'Me invitaron a sopa de castañas. ¡Tres veces!'] },
  { id: 'n2', name: 'Castro Neblina', biome: 'pantano', ruler: 'el Piso del Sótano', stories: ['Vi una rana con corona. No me habló.', 'La niebla era tan espesa que me perdí en la plaza.'] },
  { id: 'n3', name: 'Roca Gaviota', biome: 'costa', ruler: 'la Pared de la Escalera', stories: ['Pescamos un pez que contaba chistes malos.', 'El mar es como nuestro estanque, pero enfadado.'] },
  { id: 'n4', name: 'Puebla Cristalina', biome: 'arcana', ruler: 'el Librero del Estudio', stories: ['Los cristales cantaban mi nombre. Mal, pero lo cantaban.', 'Allí la gente flota cuando se ríe.'] },
  { id: 'n5', name: 'Fuente Arenisca', biome: 'canon', ruler: 'la Pared de la Cocina', stories: ['Hace tanto calor que el pan se hornea solo.', 'Me regalaron un cactus. Lo llamé Pinchito.'] },
  { id: 'n6', name: 'Aldea Escarcha', biome: 'nevado', ruler: 'el Piso del Desván', stories: ['Hice un muñeco de nieve con forma de ti.', 'Bebí leche de cabra montesa. Me salieron cuernos. Mentira.'] },
];
