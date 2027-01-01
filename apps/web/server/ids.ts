import { randomBytes, randomUUID } from 'node:crypto';

export const newId = () => randomUUID();

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O, 1/I
/** Short reference a traveller can read out on the phone, e.g. RB-7K2Q9M (older bookings keep FV-). */
export function newRef(prefix = 'RB'): string {
  const b = randomBytes(6);
  return `${prefix}-${[...b].map((x) => ALPHABET[x % 32]).join('')}`;
}
