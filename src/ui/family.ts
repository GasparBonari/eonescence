/**
 * Who is whose family, from what every person's record says: its two parents.
 * Nothing here is known to the engine or to any villager: names and trees are
 * for whoever watches.
 */
import { deriveRng, nextFloat, nextInt, type DiaryEntry, type Person } from '../sim';
import { listText } from './describe';

/** Enough for all the settlers and those the player adds. None of them is also a first name (src/sim/names.ts). */
export const FAMILY_NAMES: readonly string[] = [
  'Alderton',
  'Appleyard',
  'Ashdown',
  'Barley',
  'Barrowby',
  'Beckwith',
  'Birchall',
  'Blackwood',
  'Bracken',
  'Bramley',
  'Bridger',
  'Brookes',
  'Burrows',
  'Cartwright',
  'Chandler',
  'Clayborne',
  'Cobbler',
  'Coldwell',
  'Coppice',
  'Cotterill',
  'Crabtree',
  'Croft',
  'Dale',
  'Dunmore',
  'Eastbrook',
  'Elderfield',
  'Fairbanks',
  'Fairweather',
  'Farrow',
  'Featherstone',
  'Fennimore',
  'Fernsby',
  'Fielding',
  'Foxglove',
  'Furrow',
  'Garland',
  'Gatwood',
  'Goldsworth',
  'Granger',
  'Greenhalgh',
  'Hawthorne',
  'Haywood',
  'Hearthstone',
  'Heathcote',
  'Hedgerow',
  'Hillcrest',
  'Hollowell',
  'Honeywell',
  'Hopkirk',
  'Ironside',
  'Kettlewell',
  'Kingsley',
  'Lambourne',
  'Langley',
  'Larkham',
  'Lockwood',
  'Longacre',
  'Maplewood',
  'Marshall',
  'Meadows',
  'Merryweather',
  'Millbrook',
  'Millward',
  'Moorcroft',
  'Mossley',
  'Nettlefold',
  'Northcott',
  'Oakenshaw',
  'Oatley',
  'Orchard',
  'Overton',
  'Partridge',
  'Penrose',
  'Pickering',
  'Plowman',
  'Pondsworth',
  'Quarry',
  'Ravenscroft',
  'Redfern',
  'Reedham',
  'Ridgeway',
  'Rivers',
  'Rookwood',
  'Rowntree',
  'Rushford',
  'Ryecroft',
  'Saddler',
  'Sedgewick',
  'Shepherd',
  'Silverton',
  'Skylark',
  'Southwell',
  'Springer',
  'Standish',
  'Stonebridge',
  'Stubbs',
  'Summerfield',
  'Swift',
  'Tanner',
  'Thackeray',
  'Thatcher',
  'Thistlewood',
  'Thornbury',
  'Tillman',
  'Turner',
  'Underhill',
  'Wainwright',
  'Wakefield',
  'Waterford',
  'Weatherby',
  'Weaver',
  'Westbrook',
  'Wheatley',
  'Whitlock',
  'Wickham',
  'Willoughby',
  'Winterbourne',
  'Woodruff',
  'Wycliffe',
  'Yardley',
];

type People = readonly Person[];

export interface Families {
  /** By id: everyone's family name, and their children in the order they were born. */
  names: readonly string[];
  children: readonly (readonly number[])[];
  /** By id: whether they are or descend from one of the first settlers, and a newcomer. */
  origins: readonly Origin[];
}

export interface Origin {
  settlers: boolean;
  newcomers: boolean;
}

const known = new WeakMap<People, Families>();

/**
 * The families of a village. Whoever came here brings a name of their own, one that nobody has yet. The children of a
 * couple all get that of the same parent, whichever chance gives them. It follows from the seed and from who anyone's
 * parents are, so it isn't saved, and a village from before there were names has them too. `people` are in id order, so
 * parents come before their children.
 */
export function familiesOf(people: People, seed: string): Families {
  const before = known.get(people);
  if (before) return before;
  const free = [...FAMILY_NAMES];
  const rng = deriveRng(seed, 'family-names');
  const names: string[] = [];
  const children: number[][] = people.map(() => []);
  const origins: Origin[] = [];
  for (const p of people) {
    const [a, b] = p.parents?.map((id) => origins[id]!) ?? [];
    origins.push({
      settlers: a && b ? a.settlers || b.settlers : !p.created,
      newcomers: a && b ? a.newcomers || b.newcomers : p.created,
    });
    if (p.parents) {
      const [a, b] = p.parents;
      names.push(names[nextFloat(deriveRng(seed, `family-name/${a}/${b}`)) < 0.5 ? a : b]!);
      for (const id of p.parents) children[id]!.push(p.id);
    } else {
      if (free.length === 0) free.push(...FAMILY_NAMES);
      names.push(ownFamilyName(p) ?? free.splice(nextInt(rng, free.length), 1)[0]!);
    }
  }
  const families = { names, children, origins };
  known.set(people, families);
  return families;
}

/** The player may have given someone a first and a family name already: "Anna Smith". */
const ownFamilyName = ({ created, name }: Person) => (created && name.includes(' ') ? name.split(' ').at(-1)! : null);

export const fullName = (p: Person, { names }: Families): string =>
  ownFamilyName(p) ? p.name : `${p.name} ${names[p.id]}`;

/** Those who share a parent with someone: `both` of them, or one. In the order they were born. */
export function siblingsOf(people: People, { children }: Families, id: number): { id: number; both: boolean }[] {
  const parents = people[id]?.parents;
  if (!parents) return [];
  const [ofOne, ofOther] = parents.map((p) => new Set(children[p])) as [Set<number>, Set<number>];
  return [...new Set([...ofOne, ...ofOther])]
    .filter((s) => s !== id)
    .sort((a, b) => a - b)
    .map((s) => ({ id: s, both: ofOne.has(s) && ofOther.has(s) }));
}

/** Everyone someone descends from, however far back, each once, by id: the first to come here first. */
export function ancestorsOf(people: People, id: number): number[] {
  const found = new Set<number>();
  const add = (of: number) => {
    for (const p of people[of]?.parents ?? []) {
      if (found.has(p)) continue;
      found.add(p);
      add(p);
    }
  };
  add(id);
  return [...found].sort((a, b) => a - b);
}

/** With whom it became a couple, from its diary, first to last, and whether they parted. */
export function partnersOf(diary: readonly DiaryEntry[]): { id: number; parted: boolean }[] {
  const partners = new Map<number, boolean>();
  for (const e of diary)
    if (e.kind === 'becameCouple' || e.kind === 'parted') partners.set(e.neighbourId, e.kind === 'parted');
  return [...partners].map(([id, parted]) => ({ id, parted }));
}

/** From whom these people (ids) come, e.g. "44 from the first 50 settlers and 5 from newcomers, 2 of them from both". */
export function descentText(ids: readonly number[], people: People, { origins }: Families): string {
  const from = (kind: keyof Origin) => ids.filter((id) => origins[id]?.[kind]).length;
  const [settlers, newcomers] = [from('settlers'), from('newcomers')];
  const both = settlers + newcomers - ids.length;
  const first = `the first ${people.filter((p) => !p.parents && !p.created).length} settlers`;
  if (ids.length === 0) return 'Nobody is left';
  if (ids.every((id) => !people[id]!.parents) && newcomers === 0) return `${ids.length} of ${first}`;
  const parts = [settlers > 0 && `${settlers} from ${first}`, newcomers > 0 && `${newcomers} from newcomers`];
  return `${listText(parts.filter((part) => part !== false))}${both > 0 ? `, ${both} of them from both` : ''}`;
}

/** How a family name has fared, e.g. "The first Ashdown was Mira. 23 people have had the name, and 7 of them are alive." */
export function familyNameText(
  p: Person,
  people: People,
  { names }: Families,
  isAlive: (id: number) => boolean,
): string {
  const name = names[p.id]!;
  const all = people.filter((x) => names[x.id] === name);
  if (all.length === 1) return `Nobody else has been called ${name}.`;
  const alive = all.filter((x) => isAlive(x.id)).length;
  const first = all[0]!;
  const now =
    alive === 0 ? 'none of them is alive' : alive === 1 ? 'one of them is alive' : `${alive} of them are alive`;
  return `${first.id === p.id ? `${p.name} was the first ${name}` : `The first ${name} was ${first.name}`}. ${all.length} people have had the name, and ${now}.`;
}
