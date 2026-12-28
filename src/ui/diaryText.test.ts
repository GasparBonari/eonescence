import { describe, expect, it } from 'vitest';
import { createWorld, everyone, lifeOfAncestor, step, TICKS_PER_DAY, type DiaryEntry } from '../sim';
import { diaryDays, latestLines } from './diaryText';

const NAMES = ['Mira', 'Nico', 'Halle'];
const nameOf = (id: number) => NAMES[id] ?? 'someone';
const day = (n: number) => (n - 1) * TICKS_PER_DAY;
const read = (diary: DiaryEntry[], now = { tick: day(40), yearDay: 39 }) => diaryDays(diary, nameOf, 0, now);
const lines = (diary: DiaryEntry[]) => read(diary).flatMap((d) => d.lines.map((l) => l.text));

describe('the diary in words', () => {
  it('groups by day under the season it was then', () => {
    const days = read([
      { tick: 0, kind: 'arrived' },
      { tick: day(31), kind: 'buried', bodyId: 1 },
      { tick: day(31) + 5, kind: 'mended' },
    ]);
    expect(days.map((d) => [d.day, d.season, d.lines.length])).toEqual([
      [1, 'spring', 1],
      [31, 'summer', 2],
    ]);
    expect(latestLines(days, 1)).toEqual([
      { ...days[1], lines: [{ topic: 'did', text: 'Mended its tent for the first time' }] },
    ]);
    expect(latestLines(days, 9)).toEqual(days);
    // The Long Winter begins in autumn.
    expect(read([{ tick: 0, kind: 'arrived' }], { tick: day(11), yearDay: 70 })[0]!.season).toBe('autumn');
  });

  it('says what was the first of its sort and what came later', () => {
    const meal = { kind: 'ate', food: 'violet', region: 0, hungerRelief: 25 } as const;
    expect(
      lines([
        { ...meal, tick: 1, illness: 0 },
        { ...meal, tick: 2, illness: 20 },
        { tick: 3, kind: 'prefers', food: 'violet', expects: { amber: 0, violet: 2.5 } },
        { tick: 4, kind: 'prefers', food: 'amber', expects: { amber: 4, violet: -1.7 } },
        { tick: 5, kind: 'weathered', sky: 'storm', place: 'tent', lost: 0 },
        { tick: 6, kind: 'weathered', sky: 'storm', place: 'outside', lost: 26.2 },
      ]),
    ).toEqual([
      'Ate violet berries for the first time (hunger −25)',
      'Fell ill from violet berries for the first time',
      'Came to expect more from violet berries (+2.5 points) than from amber ones (+0.0)',
      'Changed its mind: now expects more from amber berries (+4.0 points) than from violet ones (−1.7)',
      'Came through its first storm, in its tent, unharmed',
      'Came through the worst storm yet, outside: it cost about 26 health',
    ]);
  });

  it('says whether it lived something or saw it, and how a close call ended', () => {
    const found = { kind: 'foundOut', herb: null } as const;
    expect(
      lines([
        { ...found, tick: 1, topic: 'starving', value: 25, of: null },
        { ...found, tick: 2, topic: 'illness', value: 14.2, of: 1 },
        { ...found, tick: 3, topic: 'herbs', value: 16, of: 2, herb: 'mallow' },
        { tick: 4, kind: 'closeCall', cause: 'starvation', lowest: 8.4, over: day(3) },
        { tick: 5, kind: 'closeCall', cause: 'cold', lowest: 0.2, over: null },
        { tick: 6, kind: 'goodCompany', neighbourId: 1, perDay: 18.4 },
      ]),
    ).toEqual([
      'Starved for the first time: it costs about 25 health a day',
      'Saw what an illness cost Nico: 14 health',
      'Saw Halle give mallow: it took away 16 points of illness',
      'Came close to dying of starvation: health down to 8, out of danger by day 3',
      'In danger of dying of cold: health below 25',
      'Came to find that Nico’s company does it good: about 18 points a day',
    ]);
  });

  it('tells of a family from birth on', () => {
    const moved = { kind: 'movedHome', region: 0, to: 'cottage' } as const;
    expect(
      lines([
        { tick: 1, kind: 'born', parents: [1, 2] },
        { ...moved, tick: 2, why: 'child', with: 1 },
        { tick: 3, kind: 'setOut' },
        { ...moved, tick: 4, why: 'cottage', with: null },
        { tick: 5, kind: 'becameCouple', neighbourId: 0 },
        { ...moved, tick: 6, why: 'partner', with: 0 },
        { tick: 7, kind: 'hadChild', childId: 2, neighbourId: 0 },
        { ...moved, tick: 8, why: 'room', with: null },
        { tick: 9, kind: 'parted', neighbourId: 0 },
        { tick: 10, kind: 'fedBaby', babyId: 2, points: 30 },
        { tick: 11, kind: 'tookIn', babyId: 2 },
      ]).map((line) => line.replace(/ (in|by|on|at) the .*$/, '')),
    ).toEqual([
      'Was born to Nico and Halle',
      'Moved to a cottage',
      'Left home for the first time, half a year old',
      'Moved from a tent into a cottage',
      'Became a couple with Mira',
      'Moved in with Mira, in a cottage',
      'Had a child with Mira: Halle',
      'Moved to a cottage',
      'Parted from Mira',
      'Fed a baby for the first time: Halle',
      'Took in Halle, a baby whose parents had died',
    ]);
  });

  it('has words for every entry of a whole village, with no loose decimals', () => {
    const world = createWorld('riverbend');
    for (let i = 0; i < 40 * TICKS_PER_DAY; i++) step(world);
    const people = everyone(world);
    const buried = world.ancestors.map((a) => ({ id: a.id, diary: lifeOfAncestor(world, a).diary }));
    expect(buried.length).toBeGreaterThan(0);
    for (const v of [...world.villagers, ...buried])
      for (const d of diaryDays(v.diary, (id) => people[id]!.name, v.id, { tick: world.tick, yearDay: 40 }))
        for (const { text } of d.lines) {
          expect(text).toMatch(/^[A-Z]/);
          expect(text).not.toMatch(/undefined|null|NaN|\d\.\d\d/);
        }
  });
});
