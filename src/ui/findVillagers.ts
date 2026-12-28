import type { Person } from '../sim';

/** Lower case and without accents, so "jose" finds José. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .trim();

const { compare } = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * The people whose name has what was typed in it, by name; those whose name begins with it come first. A family name
 * counts from its beginning, alone or after the first name.
 */
export function findVillagers(people: readonly Person[], typed: string, familyNames: readonly string[] = []): Person[] {
  const text = plain(typed);
  const begins = (p: Person) => Number(plain(p.name).startsWith(text));
  return people
    .filter((p) => {
      const family = familyNames[p.id] ?? '';
      return plain(p.name).includes(text) || [family, `${p.name} ${family}`].some((n) => plain(n).startsWith(text));
    })
    .sort((a, b) => begins(b) - begins(a) || compare(a.name, b.name));
}
