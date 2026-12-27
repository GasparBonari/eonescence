import type { Person } from '../sim';

/** Lower case and without accents, so "jose" finds José. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .trim();

const { compare } = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The people whose name has what was typed in it, by name; those whose name begins with it come first. */
export function findVillagers(people: readonly Person[], typed: string): Person[] {
  const text = plain(typed);
  const begins = (p: Person) => Number(plain(p.name).startsWith(text));
  return people
    .filter((p) => plain(p.name).includes(text))
    .sort((a, b) => begins(b) - begins(a) || compare(a.name, b.name));
}
