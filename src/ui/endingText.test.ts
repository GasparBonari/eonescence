import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY, type ChronicleEntry, type DeathCause } from '../sim';
import { chronicleYears, inWords, type Naming } from './chronicleText';
import { endingOf } from './endingText';

/** The first tick of a day, counted from 1. */
const day = (n: number) => (n - 1) * TICKS_PER_DAY;
const name = inWords((id) => `P${id}`);
const founded = (people: number): ChronicleEntry => ({ tick: 0, kind: 'founded', people, elders: 0 });
const died = (id: number, on: number, cause: DeathCause = 'old age'): ChronicleEntry => {
  return { tick: day(on), kind: 'died', id, cause };
};
const born = (id: number, on: number): ChronicleEntry => ({ tick: day(on), kind: 'born', id, parents: [0, 1] });
const sent = (on: number): ChronicleEntry => ({
  tick: day(on),
  kind: 'you',
  command: { type: 'addVillager', name: 'Ed', traits: {}, looks: {} } as never,
});

/** Nothing here needs to know where anything stands. */
const endingAt = (entries: ChronicleEntry[], naming: Naming = name, names = ['Riverbend']) => {
  const log = { since: 0, entries, going: {}, fellIll: null };
  const villages = names.map((n) => ({ name: n, places: {} as never }));
  const world = { tick: day(2000), firstYearDay: 0, terrain: {} as never, villages, people: [], foundings: [] };
  return endingOf(log, world, chronicleYears(log, world, naming), naming);
};
const told = (...of: Parameters<typeof endingAt>) => endingAt(...of)?.lines.map((l) => `${l.label} ${l.text}`);

/** Eight settle, half of them starve in a drought, two children are born, and the rest grow old. */
const whole: ChronicleEntry[] = [
  founded(8),
  { tick: day(31), kind: 'weather', what: 'drought', over: day(60) },
  died(0, 40, 'starvation'),
  died(1, 41, 'starvation'),
  died(2, 41, 'starvation'),
  died(3, 50, 'cold'),
  born(8, 200),
  died(4, 300),
  died(5, 301, 'sickness'),
  died(6, 310),
  born(9, 320),
  died(7, 480),
  died(8, 700, 'cold'),
  died(9, 1000),
];

describe('the end of a village', () => {
  it('tells how long it lasted, its people, and step by step what they died of', () => {
    expect(endingAt(whole)).toMatchObject({
      title: 'The end of Riverbend',
      about: 'After 8 years and 1 season, on day 1000, in the summer of year 9',
    });
    expect(told(whole)).toEqual([
      'Here lived 10 people: 8 came from elsewhere and 2 were born here. The most at once were 8, for the last time in year 1',
      'From 8 people to 4 in years 1–3: 5 died: 3 of starvation, 1 of cold and 1 of old age, 4 of them in the summer of year 1 and 3 in the drought of year 1. 1 child was born',
      'From 4 people to 2 in years 3–4: 3 died: 2 of old age and 1 of sickness. 1 child was born',
      'From 2 people to nobody in years 6–9: 2 died: 1 of cold and 1 of old age. Nobody was born',
      'The last child was P9, born on day 320, when 3 people lived here. In the 5 years after that nobody was born',
      'The last to die were P7 of old age (day 480), P8 of cold (day 700) and P9 of old age (day 1000)',
    ]);
  });

  it('is there with the last death, and gone when somebody lives here again', () => {
    expect(endingAt(whole.slice(0, -1))).toBeNull();
    expect(endingAt([...whole, sent(1500)])).toBeNull();
    const again = told([...whole, sent(1500), died(10, 1600, 'cold')])!;
    expect(again[0]).toContain('11 people: 8 came from elsewhere, 2 were born here and you sent 1');
    expect(again).toContainEqual('Nobody lived here from day 1000 to day 1500');
    expect(again).toContainEqual(
      'From 2 people to nobody in years 6–14: 3 died: 2 of cold and 1 of old age. Nobody was born, and you sent 1',
    );
  });

  it('tells of a few days, of one death, and of everyone dying at once', () => {
    const [few, one, atOnce] = [[founded(2), died(0, 5), died(1, 9)], [founded(1), died(0, 5)], [founded(2), died(0, 5), died(1, 5)]]; // prettier-ignore
    expect(endingAt(few!)!.about).toBe('After 9 days, on day 9, in the spring of year 1');
    expect(told(few!)!.slice(1)).toEqual([
      'From 2 people to 1 on day 5, in year 1: 1 died of old age. Nobody was born',
      'From 1 person to nobody on day 9, in year 1: 1 died of old age. Nobody was born',
      'The last to die were P0 of old age (day 5) and P1 of old age (day 9)',
    ]);
    expect(told(one!)!.at(-1)).toBe('The last to die was P0 of old age (day 5)');
    expect(told(atOnce!)![1]).toBe('From 2 people to nobody on day 5, in year 1: 2 died of old age. Nobody was born');
  });

  it('counts the settlers of both villages where there were two from the start', () => {
    const other: ChronicleEntry = { tick: 0, kind: 'newVillage', name: 'Oakford', people: 1 };
    expect(endingAt([founded(1), other, died(0, 5)])).toBeNull();
    expect(told([founded(1), other, died(0, 5), died(1, 9)])![0]).toContain('Here lived 2 people');
  });

  it('says of several villages when each was left for good, and leads to them and their people', () => {
    const emptied = (village: string, on: number): ChronicleEntry => {
      return { tick: day(on), kind: 'emptied', village, last: [] };
    };
    const entries = [founded(1), emptied('Oakford', 3), emptied('Riverbend', 4), emptied('Oakford', 5), died(0, 5)];
    const link: Naming = { person: (id) => `<${id}>`, village: (v) => `<${v}>`, spot: (_, words) => words };
    expect(endingAt(entries, link, ['Riverbend', 'Oakford'])!.title).toBe('The end of both villages');
    expect(told(entries, link, ['Riverbend', 'Oakford'])!.slice(-2)).toEqual([
      'Left empty for good: <Riverbend> on day 4 and <Oakford> on day 5',
      'The last to die was <0> of old age (day 5)',
    ]);
  });
});
