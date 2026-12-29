import type { Person, VillageStats } from '../sim';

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

/** Who lives where, as the list of people is divided: the living by village, the one with the number `first` first, and then the dead. */
export function groupVillagers(
  people: readonly Person[],
  villages: readonly Pick<VillageStats, 'name' | 'people'>[],
  first: number,
): { label: string; people: Person[] }[] {
  const several = villages.length > 1;
  const groups = villages.map(({ name, people }) => ({
    label: several ? `In ${name}` : 'Living',
    ids: new Set(people),
  }));
  const living = new Set(villages.flatMap((v) => v.people));
  return [
    ...[...groups.splice(first, 1), ...groups].map(({ label, ids }) => ({
      label,
      people: people.filter((v) => ids.has(v.id)),
    })),
    { label: 'Dead', people: people.filter((v) => !living.has(v.id)) },
  ].filter((group) => group.people.length > 0);
}
