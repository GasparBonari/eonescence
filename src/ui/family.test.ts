import { describe, expect, it } from 'vitest';
import type { DiaryEntry, Person } from '../sim';
import { VILLAGER_NAMES } from '../sim/names';
import {
  ancestorsOf,
  descentText,
  familiesOf,
  FAMILY_NAMES,
  familyNameText,
  fullName,
  partnersOf,
  siblingsOf,
} from './family';

type Parents = readonly [number, number] | null;

/** People in the order they came, by their parents. */
const village = (parents: readonly Parents[]) =>
  parents.map((p, id) => ({ id, name: `P${id}`, parents: p, created: false }) as unknown as Person);

/**
 * 0 to 3 and 9 came from elsewhere. 0 and 1 have 4, 5 and 6; 2 and 3 have 7; 4 and 7 have 8; 1 and 9 have 10;
 * 8 and 10 have 11, so 1 is an ancestor of 11 twice over.
 */
const people = village([null, null, null, null, [0, 1], [0, 1], [0, 1], [2, 3], [4, 7], null, [1, 9], [8, 10]]);

describe('family names', () => {
  it('has enough of them, each once, and none that is also a first name', () => {
    expect(new Set(FAMILY_NAMES).size).toBe(FAMILY_NAMES.length);
    const first = new Set(VILLAGER_NAMES);
    expect(first.size).toBeGreaterThan(100);
    expect(FAMILY_NAMES.filter((name) => first.has(name))).toEqual([]);
  });

  it('gives everyone one: settlers one of their own, children that of a parent, full siblings the same', () => {
    const passedOn = [0, 0];
    for (let i = 0; i < 50; i++) {
      const { names } = familiesOf([...people], `seed-${i}`);
      const settlers = people.filter((p) => !p.parents).map((p) => names[p.id]);
      expect(new Set(settlers).size).toBe(settlers.length);
      for (const p of people) {
        expect(names[p.id]).toBeTruthy();
        if (p.parents) expect(p.parents.map((id) => names[id])).toContain(names[p.id]);
      }
      expect(names[5]).toBe(names[4]);
      expect(names[6]).toBe(names[4]);
      passedOn[names[4] === names[0] ? 0 : 1]!++;
    }
    // Neither parent's name is always the one passed on.
    expect(Math.min(...passedOn)).toBeGreaterThan(10);
  });

  it('gives the same ones again, whoever comes later', () => {
    const { names } = familiesOf(people, 'riverbend');
    const later = [...people, ...village([null, [0, 1]]).map((p, i) => ({ ...p, id: people.length + i }))];
    expect(familiesOf(later, 'riverbend').names.slice(0, people.length)).toEqual(names);
    expect(familiesOf([...people], 'elsewhere').names).not.toEqual(names);
  });

  it('starts over when there are more settlers than names', () => {
    const many = village(Array.from({ length: FAMILY_NAMES.length + 1 }, () => null));
    expect(familiesOf(many, 'riverbend').names.every(Boolean)).toBe(true);
  });

  it('keeps the one the player gave', () => {
    const [mother, father, child] = village([null, null, [0, 1]]);
    const made = [
      { ...mother!, name: 'Anna Smith', created: true },
      { ...father!, name: 'Bo Smith', created: true },
    ];
    const family = familiesOf([...made, child!], 'riverbend');
    expect(family.names).toEqual(['Smith', 'Smith', 'Smith']);
    expect(fullName(made[0]!, family)).toBe('Anna Smith');
    expect(fullName(child!, family)).toBe('P2 Smith');
  });

  it('says how a name has fared', () => {
    const family = { names: ['Ashdown', 'Birchall', 'Ashdown', 'Ashdown'], children: [[], [], [], []], origins: [] };
    const of = village([null, null, [0, 1], [0, 1]]);
    const text = (id: number, ...alive: number[]) => familyNameText(of[id]!, of, family, (x) => alive.includes(x));
    expect(text(2, 2, 3)).toBe('The first Ashdown was P0. 3 people have had the name, and 2 of them are alive.');
    expect(text(0, 3)).toBe('P0 was the first Ashdown. 3 people have had the name, and one of them is alive.');
    expect(text(0)).toBe('P0 was the first Ashdown. 3 people have had the name, and none of them is alive.');
    expect(text(1)).toBe('Nobody else has been called Birchall.');
  });
});

describe('families', () => {
  const families = familiesOf(people, 'riverbend');

  it('has everyone under both parents, in the order they were born', () => {
    expect(families.children[0]).toEqual([4, 5, 6]);
    expect(families.children[1]).toEqual([4, 5, 6, 10]);
    expect(families.children[11]).toEqual([]);
  });

  it('goes back to everyone someone descends from, each once', () => {
    expect(ancestorsOf(people, 0)).toEqual([]);
    expect(ancestorsOf(people, 8)).toEqual([0, 1, 2, 3, 4, 7]);
    expect(ancestorsOf(people, 11)).toEqual([0, 1, 2, 3, 4, 7, 8, 9, 10]);
  });

  it('tells brothers and sisters with one parent in common from those with both', () => {
    expect(siblingsOf(people, families, 0)).toEqual([]);
    expect(siblingsOf(people, families, 5)).toEqual([
      { id: 4, both: true },
      { id: 6, both: true },
      { id: 10, both: false },
    ]);
  });

  it('knows partners from the diary, and whether they parted for good', () => {
    const entry = (kind: string, neighbourId: number) => ({ kind, neighbourId }) as unknown as DiaryEntry;
    expect(
      partnersOf([
        entry('becameCouple', 3),
        entry('madeFriend', 4),
        entry('parted', 3),
        entry('becameCouple', 5),
        entry('parted', 5),
        entry('becameCouple', 5),
      ]),
    ).toEqual([
      { id: 3, parted: true },
      { id: 5, parted: false },
    ]);
  });
});

describe('from whom people come', () => {
  // As the tree above, but 9 is a newcomer: so 10 comes from both, and 11 from everyone.
  const mixed = people.map((p) => ({ ...p, created: p.id === 9 }));
  const families = familiesOf(mixed, 'riverbend');
  const text = (...ids: number[]) => descentText(ids, mixed, families);

  it('is what their family trees say', () => {
    for (const { id, parents } of mixed) {
      const firstOfAll = parents ? ancestorsOf(mixed, id).filter((a) => !mixed[a]!.parents) : [id];
      expect(families.origins[id], `P${id}`).toEqual({
        settlers: firstOfAll.some((a) => !mixed[a]!.created),
        newcomers: firstOfAll.some((a) => mixed[a]!.created),
      });
    }
  });

  it('is said of nobody, of settlers themselves, and of those who come from them, from newcomers or from both', () => {
    expect(text()).toBe('Nobody is left');
    expect(text(0, 3)).toBe('2 of the first 4 settlers');
    expect(text(0, 4, 8)).toBe('3 from the first 4 settlers');
    expect(text(4)).toBe('1 from the first 4 settlers');
    expect(text(9)).toBe('1 from newcomers');
    expect(text(4, 5, 9)).toBe('2 from the first 4 settlers and 1 from newcomers');
    expect(text(4, 5, 9, 10, 11)).toBe('4 from the first 4 settlers and 3 from newcomers, 2 of them from both');
  });
});
