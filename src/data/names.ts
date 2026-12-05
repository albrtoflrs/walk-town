import { Rng } from '../util/random';

const A = ['Bram', 'Tol', 'Pir', 'Zar', 'Mim', 'Gru', 'Pel', 'Fron', 'Nab', 'Rus', 'Ort', 'Cach', 'Lum', 'Tri', 'Bel', 'Quin', 'Mor', 'Saú', 'Gal', 'Chis', 'Rem', 'Pim', 'Tor', 'Lin', 'Bod'];
const B = ['ín', 'illo', 'ota', 'ucho', 'eta', 'ón', 'uela', 'iño', 'ete', 'abel', 'ino', 'osa', 'ufo', 'ilda', 'orio'];
const S = ['Musgoverde', 'Pieligero', 'Hongotieso', 'Ramaseca', 'Barbaplata', 'Panduro', 'Charcohondo', 'Orejafina', 'Cascabel', 'Piedrafría', 'Raízdulce', 'Nuezvieja', 'Tejadorroto', 'Lunallena', 'Sopacaliente'];

export function goblinName(rng: Rng = new Rng((Math.random() * 1e9) | 0)): string {
  return `${rng.pick(A)}${rng.pick(B)} ${rng.pick(S)}`;
}

const CA = ['Villa', 'Burgo', 'Puebla', 'Aldea', 'Castro', 'Fuente', 'Valle', 'Roca'];
const CB = ['musgosa', 'del Roble', 'de las Setas', 'Chimenea', 'Encantada', 'de la Pared', 'Linterna', 'Dormida', 'del Duende', 'Tejavana'];

export function cityName(rng: Rng = new Rng((Math.random() * 1e9) | 0)): string {
  return `${rng.pick(CA)} ${rng.pick(CB)}`;
}
