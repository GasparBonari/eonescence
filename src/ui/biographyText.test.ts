import { beforeAll, describe, expect, it } from 'vitest';
import {
  bodyState,
  createWorld,
  deathOf,
  everyDeath,
  everyone,
  gravesNow,
  legacyOf,
  lifeOf,
  lifeOfAncestor,
  pupilsOf,
  TICKS_PER_DAY,
  villagerById,
  type DiaryEntry,
  type Person,
  type World,
} from '../sim';
import { keptVillage } from '../storage/kept/recipe';
import type { LifeDetail } from '../worker/protocol';
import { biography, sourceText, type Source } from './biographyText';
import type { Naming } from './chronicleText';

const YEAR = 120 * TICKS_PER_DAY;
/** A tick in the spring of that year. */
const spring = (year: number) => (year - 1) * YEAR;
const NAMING: Naming = { person: (id) => `<${id}>`, village: (name) => name, spot: (_, words) => words };

const world = createWorld('riverbend');
/** The life of the first settler, with what is given instead of what it has. */
function told(diary: DiaryEntry[], more: Partial<LifeDetail> = {}, who: Partial<Person> = {}, year = 5) {
  const v = world.villagers[0]!;
  const detail: LifeDetail = {
    ...lifeOf(world, v),
    id: 0,
    alive: true,
    death: null,
    deeds: { cottages: 0, burials: 0, herb: null },
    telling: { people: 0, topics: [] },
    taught: [],
    firsts: [],
    ...more,
    diary,
  };
  const info = { ...everyone(world)[0]!, name: 'Ada', born: null, elder: false, ...who };
  const chapters = biography(info, 'Ada', detail, NAMING, { tick: spring(year), firstYearDay: 0 });
  return Object.fromEntries(chapters.map((c) => [c.title, c.sentences.map((s) => s.text)]));
}

describe('a life in a few sentences', () => {
  it('says how it began, also with nothing in the diary', () => {
    expect(told([])).toEqual({ 'Its life': ['Ada came with the first settlers.'], Today: ['It is alive.'] });
    expect(told([], {}, { elder: true })['Its life']).toEqual([
      'Ada came with the first settlers and one of the elders.',
    ]);
    expect(told([{ tick: spring(2), kind: 'joined', region: 0 }], {}, { created: true })['Its life']).toEqual([
      'Ada joined the village in the spring of year 2, made by the player.',
    ]);
    expect(
      told(
        [
          { tick: spring(1), kind: 'born', parents: [3, 4] },
          { tick: spring(1) + 5, kind: 'takenIn', neighbourId: 7 },
          { tick: spring(1) + 60 * TICKS_PER_DAY, kind: 'setOut' },
          { tick: spring(3), kind: 'grewUp' },
          { tick: spring(3), kind: 'movedIn', region: 0, built: true },
          { tick: spring(4), kind: 'settled', village: 'Oakford', founded: true, others: 2 },
          { tick: spring(5), kind: 'settled', village: 'Ashby', founded: false, others: 0 },
        ],
        {},
        { parents: [3, 4], born: spring(1) },
      ),
    ).toEqual({
      'Its life': [
        'Ada was born in the spring of year 1 to <3> and <4>.',
        '<7> took it in in the spring of year 1, when its parents had died.',
        'It left home for the first time in the autumn of year 1, and grew up in the spring of year 3.',
        'It moved from a tent into a cottage it had helped build in the spring of year 3.',
        'It founded Oakford (year 4) and made its home in Ashby (year 5).',
      ],
      Today: ['It is alive, and 4 years old.'],
    });
  });

  it('tells which other villages it has been to, and whom it went to see', () => {
    const visited = (year: number, neighbourId: number, village: string): DiaryEntry => ({
      tick: spring(year),
      kind: 'visited',
      neighbourId,
      region: 0,
      village,
    });
    expect(told([visited(2, 3, 'Oakford'), visited(4, 5, 'Ashby')])['Its life']).toContain(
      'It went to Oakford to see <3> (year 2) and Ashby to see <5> (year 4).',
    );
  });

  it('tells how each time as a couple ended, and whose children it had', () => {
    const couple = (year: number, neighbourId: number): DiaryEntry => ({
      tick: spring(year),
      kind: 'becameCouple',
      neighbourId,
    });
    const child = (year: number, childId: number, neighbourId: number): DiaryEntry => ({
      tick: spring(year) + 1,
      kind: 'hadChild',
      childId,
      neighbourId,
    });
    expect(
      told([
        couple(1, 5),
        child(1, 20, 5),
        { tick: spring(2), kind: 'parted', neighbourId: 5 },
        couple(2, 6),
        child(2, 21, 6),
        {
          tick: spring(3),
          kind: 'lostClose',
          neighbourId: 6,
          cause: 'cold',
          partner: true,
          home: null,
          company: null,
          asGood: null,
        },
        couple(4, 5),
        child(4, 22, 5),
        { tick: spring(4), kind: 'tookIn', babyId: 30 },
      ]).Family,
    ).toEqual([
      'It became a couple with <5> in the spring of year 1; they parted in the spring of year 2.',
      'It became a couple with <6> in the spring of year 2, until <6> died of cold in the spring of year 3.',
      'It became a couple with <5> in the spring of year 4.',
      'It had 2 children with <5>: <20> (year 1) and <22> (year 4).',
      'It had a child with <6>: <21> (year 2).',
      'It took in <30> (year 4), whose parents had died.',
    ]);
  });

  it('keeps what it lived through, saw and was told apart', () => {
    const dose = { herb: 'mallow', points: 9 } as const;
    expect(
      told([
        { tick: 1, kind: 'toldFact', neighbourId: 5, topic: 'storms', from: 6 },
        { tick: 2, kind: 'toldSeason', neighbourId: 5, season: 'winter' },
        { tick: 3, kind: 'ate', food: 'amber', region: 0, hungerRelief: 25, illness: 0 },
        { tick: 4, kind: 'ate', food: 'violet', region: 0, hungerRelief: 25, illness: 20 },
        { ...dose, tick: 5, kind: 'tookHerbs', healerId: 5, points: 0 },
        { ...dose, tick: 6, kind: 'tookHerbs', healerId: 5 },
        { ...dose, tick: 7, kind: 'gaveHerbs', patientId: 5 },
        { tick: spring(2), kind: 'weathered', sky: 'storm', place: 'tent', lost: 0 },
        { tick: spring(2) + 1, kind: 'weathered', sky: 'storm', place: 'tent', lost: 9 },
        { tick: spring(3), kind: 'sawIll', neighbourId: 8, food: 'amber', region: 0 },
      ])['What it found out'],
    ).toEqual([
      'By living through it, it learned in year 1 that violet berries can make it ill and that mallow heals; in year 2 what a storm is like.',
      'By seeing what became of others, it learned in year 3 that amber berries can make people ill (<8>).',
      'Others told it in year 1 about storms (<5>) and how little grows in winter (<5>).',
    ]);
  });

  it('says what single days shaped, by subject', () => {
    const shaped = { kind: 'shaped', part: null, before: 9, after: 20, of: null } as const;
    expect(
      told([
        { ...shaped, tick: spring(1), topic: 'storms', part: 'tent' },
        { ...shaped, tick: spring(2), topic: 'bodies', of: 5 },
        { ...shaped, tick: spring(3), topic: 'storms', part: 'outside' },
        { ...shaped, tick: spring(3) + 1, topic: 'storms', part: 'tent' },
      ])['What it found out'],
    ).toEqual(['Single days shaped what it expected of storms (years 1 and 3) and unburied bodies (year 2).']);
  });

  it('says whom it taught by person or by subject, whichever is shorter', () => {
    const heard = (id: number, topic: 'storms' | 'herbs' | 'starving') =>
      ({ id, entry: { tick: id, kind: 'toldFact', neighbourId: 0, topic, from: 0 } }) as const;
    const taught = (...all: LifeDetail['taught']) => told([], { taught: all })['Whom it taught'];
    expect(taught(heard(5, 'storms'), heard(5, 'herbs'))).toEqual([
      '1 person first heard of something from it: <5> about storms and herbs.',
    ]);
    expect(taught(...[1, 2, 3, 4, 5, 6, 7].map((id) => heard(id, 'storms')), heard(1, 'herbs'))).toEqual([
      '7 people first heard of something from it: <1>, <2>, <3>, <4>, <5> and 2 more about storms; <1> about herbs.',
    ]);
  });

  it('says what became of the body', () => {
    const end = (death: Partial<NonNullable<LifeDetail['death']>>) =>
      told([], {
        alive: false,
        death: { ...everyDeathLike, ...death },
      })['Its end'];
    const everyDeathLike = {
      id: 0,
      tick: spring(2),
      cause: 'cold',
      grave: null,
      state: 'lying',
      inGrave: null,
    } as unknown as NonNullable<LifeDetail['death']>;
    expect(end({})).toEqual(['It died of cold in the spring of year 2. It isn’t buried yet.']);
    expect(end({ state: 'gone' })).toEqual(['It died of cold in the spring of year 2. Nobody ever buried it.']);
    expect(end({ grave: { by: 9 } as never })).toEqual(['It died of cold in the spring of year 2. <9> buried it.']);
  });
});

describe('the lives of a real village', () => {
  let village: World;
  let people: readonly Person[];
  let lives: Map<number, { diary: readonly DiaryEntry[]; text: string; from: Source[] }>;
  beforeAll(() => {
    village = keptVillage();
    people = everyone(village);
    const graves = gravesNow(village);
    lives = new Map(
      people.map((info) => {
        const { id } = info;
        const v = villagerById(village, id);
        const life = v
          ? lifeOf(village, v)
          : lifeOfAncestor(
              village,
              village.ancestors.find((a) => a.id === id)!,
            );
        const death = deathOf(village, id);
        const chapters = biography(
          info,
          `<${id}>`,
          {
            ...life,
            id,
            alive: v?.alive ?? false,
            death: death ? { ...death, state: bodyState(village, death, graves), inGrave: null } : null,
            deeds: { cottages: 0, burials: 0, herb: null },
            telling: legacyOf(village, id),
            taught: pupilsOf(village, id),
            firsts: village.chronicle.entries.filter((e) => e.kind === 'discovery').filter((e) => e.by === id),
          },
          NAMING,
          village,
        );
        const sentences = chapters.flatMap((c) => c.sentences);
        for (const s of sentences) expect(s.from.length, s.text).toBeGreaterThan(0);
        return [
          id,
          { diary: life.diary, text: sentences.map((s) => s.text).join(' '), from: sentences.flatMap((s) => s.from) },
        ];
      }),
    );
  }, 60_000);

  it('have a record in the world behind every sentence', () => {
    let entries = 0;
    for (const [id, life] of lives)
      for (const source of life.from) {
        expect(sourceText(source, { id, diary: life.diary }, NAMING)).not.toMatch(/undefined|NaN/);
        if ('record' in source) continue;
        entries++;
        expect(lives.get(source.whose)!.diary).toContainEqual(source.entry);
      }
    expect(entries).toBeGreaterThan(people.length);
  });

  it('leave out no parent, partner, child, grave or pupil', () => {
    const counted = { parents: 0, partners: 0, graves: 0, pupils: 0 };
    for (const info of people)
      for (const parent of info.parents ?? []) {
        counted.parents++;
        expect(lives.get(info.id)!.text).toContain(`<${parent}>`);
        expect(lives.get(parent)!.text).toContain(`<${info.id}>`);
      }
    for (const { id, grave } of everyDeath(village)) {
      if (!grave) continue;
      counted.graves++;
      expect(lives.get(id)!.text).toContain(`<${grave.by}> buried it.`);
      expect(lives.get(grave.by)!.from).toContainEqual({
        whose: grave.by,
        entry: expect.objectContaining({ kind: 'buried', bodyId: id }) as DiaryEntry,
      });
    }
    for (const [id, { diary }] of lives)
      for (const entry of diary) {
        if (entry.kind === 'becameCouple') {
          counted.partners++;
          expect(lives.get(id)!.text).toContain(`a couple with <${entry.neighbourId}>`);
          expect(lives.get(entry.neighbourId)!.text).toContain(`a couple with <${id}>`);
        }
        if (entry.kind === 'toldFact' || entry.kind === 'toldBerry' || entry.kind === 'toldSeason') {
          counted.pupils++;
          expect(lives.get(entry.neighbourId)!.from).toContainEqual({ whose: id, entry });
        }
      }
    for (const [what, count] of Object.entries(counted)) expect(count, what).toBeGreaterThan(0);
  });
});
