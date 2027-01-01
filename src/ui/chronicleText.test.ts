import { describe, expect, it } from 'vitest';
import {
  createWorld,
  everyDeath,
  everyone,
  foundingsOf,
  TICKS_PER_DAY,
  type Chronicle,
  type ChronicleEntry,
  type World,
} from '../sim';
import { keptVillage } from '../storage/kept/recipe';
import {
  chronicleYears,
  inWords,
  namedText,
  sinceText,
  type ChronicleLine,
  type Naming,
  type ToldOf,
} from './chronicleText';

const NAMES = ['Ada', 'Bo', 'Cy', 'Di', 'Ed'];
const nameOf = (id: number) => NAMES[id]!;
const { terrain, villages } = createWorld('riverbend');
/** The first tick of a day, counted from 1. */
const day = (n: number) => (n - 1) * TICKS_PER_DAY;
const log = (entries: ChronicleEntry[], since = 0): Chronicle => ({ since, entries, going: {}, fellIll: null });
const founded = { tick: 0, kind: 'founded', people: 5, elders: 1 } as const;
const [home] = villages;
const people = NAMES.map((name, id) => ({ id, name, created: name === 'Ed' }));
/** Two villages have been founded since, both of which look like the first. */
const three = ['Riverbend', 'Oakford', 'Elmstead'].map((name) => ({ name, places: home!.places }));
const told = (lastDay: number, more: Partial<ToldOf> = {}): ToldOf => ({
  tick: day(lastDay),
  firstYearDay: 0,
  terrain,
  villages: three.slice(0, 1),
  people,
  foundings: [],
  ...more,
});
const yearsOf = (entries: ChronicleEntry[], lastDay: number, more?: Partial<ToldOf>, name = inWords(nameOf)) =>
  chronicleYears(log(entries), told(lastDay, more), name);
const seasonsOf = (entries: ChronicleEntry[], lastDay: number, more?: Partial<ToldOf>) =>
  yearsOf(entries, lastDay, more).flatMap((y) => y.seasons);
const inText = (lines: ChronicleLine[]) => lines.map((l) => `${l.label}: ${l.text}`);
const texts = (entries: ChronicleEntry[], lastDay: number, more?: Partial<ToldOf>) =>
  seasonsOf(entries, lastDay, more).map((s) => inText(s.lines));

const figures = (lastDay: number, alive: number): ChronicleEntry => ({
  tick: day(lastDay + 1),
  kind: 'season',
  alive,
  cottages: 1,
  inCottages: 2,
  berries: { amber: 40, violet: 30 },
  grain: 12,
  firewood: 3,
  fellIll: { food: 2, cold: 0, body: 1, person: 1 },
  knows: {
    berries: 5,
    starving: 0,
    collapse: 0,
    illness: 0,
    herbs: 3,
    bodies: 0,
    catching: 0,
    storms: 0,
    coldSpells: 0,
    campfire: 0,
    grain: 0,
    land: 0,
    planting: 0,
  },
});

describe('the chronicle in words', () => {
  it('tells which fields were cleared and who dug, and in the year how many', () => {
    const field = { kind: 'planted', crop: 'field', food: null, village: 'Riverbend' } as const;
    const entries: ChronicleEntry[] = [
      { tick: day(3), kind: 'planted', crop: 'bush', food: 'amber', by: [1], village: 'Riverbend' },
      { ...field, tick: day(5), by: [0, 1] },
      { ...field, tick: day(9), by: [0, 1, 2, 0, 1, 2] },
    ];
    const [lines] = texts(entries, 20);
    expect(lines!.filter((l) => /^(Cleared|Planted)/.test(l))).toEqual([
      expect.stringMatching(/^Cleared: a field.* on day 9: .+, .+, .+ and 3 others dug for it$/),
      expect.stringMatching(/^Cleared: a field.* on day 5: .+ and .+ dug for it$/),
      expect.stringMatching(/^Planted: the first bush, of amber berries,.* on day 3: .+ dug for it$/),
    ]);
    expect(inText(yearsOf(entries, 20)[0]!.big)).toContain('Cleared: 2 fields');
  });

  it('tells which fields wore out and rested, and what was reaped there', () => {
    const field = { kind: 'soil', cell: 0, village: 'Riverbend', people: 41, fields: 2 } as const;
    const entries: ChronicleEntry[] = [
      { ...field, tick: day(9), worn: true, since: day(2), portions: 190, bushes: 0 },
      { ...field, tick: day(19), worn: false, since: day(9), portions: 1, bushes: 3 },
    ];
    const [lines] = texts(entries, 20);
    expect(lines!.filter((l) => /^(Wore out|Rested)/.test(l))).toEqual([
      expect.stringMatching(
        /^Rested: a field.* on day 19: only 1 portion was reaped there since day 9, and it bears as much as fresh ground again$/,
      ),
      expect.stringMatching(
        /^Wore out: a field.* on day 9: 190 portions had been reaped there since day 2, and it bears half as much as fresh ground\. 41 people lived there with 2 fields, and had planted no bushes$/,
      ),
    ]);
    const big = inText(yearsOf(entries, 20)[0]!.big);
    expect(big).toContain('Wore out: 1 field');
    expect(big).toContain('Rested: 1 field');
  });

  it('tells which pools were fished out and recovered, and what was caught there', () => {
    const pool = { kind: 'pool', cell: 0, village: 'Riverbend', people: 41 } as const;
    const entries: ChronicleEntry[] = [
      { tick: day(3), kind: 'discovery', what: 'fish', by: 1, village: 'Riverbend' },
      { ...pool, tick: day(9), few: true, since: day(1), portions: 71 },
      { ...pool, tick: day(19), few: false, since: day(9), portions: 1 },
      { ...pool, tick: day(19), few: true, since: day(1), portions: 50, village: null, people: 0 },
    ];
    const [lines] = texts(entries, 20);
    expect(lines).toContainEqual(expect.stringMatching(/^First: to catch a fish: .+ on day 3$/));
    expect(lines!.filter((l) => /^(Fished out|Recovered)/.test(l)).sort()).toEqual([
      'Fished out: the pool by Riverbend on day 9: 71 fish had been caught there since day 1, and a quarter of what it holds was left. 41 people lived in the village',
      'Fished out: the pool where nobody lives on day 19: 50 fish had been caught there since day 1, and a quarter of what it holds was left',
      'Recovered: the pool by Riverbend on day 19: only 1 fish was caught there since day 9, and it is three quarters full again',
    ]);
    const big = inText(yearsOf(entries, 20)[0]!.big);
    expect(big).toContain('Fished out: 2 pools in the river');
    expect(big).toContain('Recovered: 1 pool in the river');
  });

  it('tells who moved, who was the last to live in a village, and who came back to it', () => {
    const moved = { kind: 'moved', from: 'Riverbend', to: 'Oakford', again: false } as const;
    expect(
      texts(
        [
          founded,
          { ...moved, tick: day(5), id: 0 },
          { ...moved, tick: day(5), id: 1 },
          { ...moved, tick: day(8), id: 2 },
          {
            tick: day(8),
            kind: 'emptied',
            village: 'Riverbend',
            last: [
              { id: 2, to: 'Oakford' },
              { id: 3, cause: 'cold' },
            ],
          },
          { ...moved, tick: day(9), id: 0, from: 'Oakford', to: 'Riverbend', again: true },
          { ...moved, tick: day(9), id: 1, from: 'Oakford', to: 'Riverbend', again: true },
          { tick: day(10), kind: 'emptied', village: 'Oakford', last: [] },
          {
            ...(figures(30, 4) as object),
            people: [
              { village: 'Riverbend', people: 3 },
              { village: 'Oakford', people: 1 },
            ],
          } as ChronicleEntry,
        ],
        30,
        { villages: three },
      )[0]!.filter((l) => !/^(Founded|At its end|Ill)/.test(l)),
    ).toEqual([
      'Lived: 3 in Riverbend and 1 in Oakford',
      'Moved: from Riverbend to Oakford: Ada (day 5), Bo (day 5) and Cy (day 8)',
      'Left empty: Oakford, on day 10',
      'Lived in again: Riverbend, by Ada and Bo from Oakford, on day 9',
      'Left empty: Riverbend, on day 8: Cy moved to Oakford and Di died of cold, the last to live there',
    ]);
  });

  it('goes season by season, each with its people, its figures first and then the latest', () => {
    const entries: ChronicleEntry[] = [
      founded,
      { tick: day(3), kind: 'discovery', what: 'berry', by: 0, food: 'amber' },
      { tick: day(9), kind: 'built', what: 'granary', by: 1 },
      { tick: day(20), kind: 'died', id: 4, cause: 'cold' },
      figures(30, 4),
      { tick: day(31), kind: 'built', what: 'cottage', by: 2, plot: 7 },
      { tick: day(33), kind: 'built', what: 'bridge', by: 1, cell: 500 },
    ];
    const [spring, summer] = seasonsOf(entries, 35);
    expect(spring).toMatchObject({
      title: 'Spring, year 1',
      about: 'Days 1–30 · 5 people at its start, 4 at its end',
    });
    expect(summer).toMatchObject({ title: 'Summer, year 1', about: 'Since day 31 · 4 people at its start, 4 now' });
    expect(texts(entries, 35)).toEqual([
      [
        'At its end: 2 of 4 lived in cottages. Food left: 40 amber and 30 violet berries, and 12 grain in the granary. 3 of 4 knew which herb heals',
        'Ill: 4 times: 2 from food, 1 from an unburied body and 1 from each other',
        'Died: of cold: Ed (day 20)',
        'Built: the granary on day 9: Bo brought the last logs',
        'First: to fall ill from amber berries: Ada, on day 3',
        'Founded: Riverbend, by 5 people, 1 elder among them',
      ],
      ['Built: a bridge on day 33: Bo brought the last logs', 'Built: a cottage on day 31: Cy brought the last logs'],
    ]);
  });

  it('names who was born, and to whom, and counts them', () => {
    const born = (n: number, id: number, parents: [number, number]): ChronicleEntry => ({
      tick: day(n),
      kind: 'born',
      id,
      parents,
    });
    const entries = [{ ...founded, people: 3 }, born(4, 3, [0, 1]), born(9, 4, [1, 2])];
    expect(texts(entries, 10)[0]![0]).toBe('Born: Di (day 4) to Ada and Bo; Ed (day 9) to Bo and Cy');
    expect(seasonsOf(entries, 10)[0]!.about).toBe('Since day 1 · 3 people at its start, 5 now');
  });

  it('tells of another village that was founded, and by whom if their diaries tell', () => {
    const entries: ChronicleEntry[] = [founded, { tick: day(9), kind: 'newVillage', name: 'Oakford', people: 3 }];
    const by = (ids: number[]) => ({ villages: three, foundings: [null, { tick: day(9), by: ids, coming: 0 }] });
    expect(texts(entries, 10, by([]))[0]).toEqual([
      'Founded: Oakford, by 3 people on day 9',
      'Founded: Riverbend, by 5 people, 1 elder among them',
    ]);
    expect(texts(entries, 10, by([0, 2, 3]))[0]![0]).toBe('Founded: Oakford, by Ada, Cy and Di on day 9');
    expect(texts(entries, 10, by([0]))[0]![0]).toBe(
      'Founded: Oakford, by Ada, with 2 more on their way there, on day 9',
    );
  });

  it('says in which village something happened once there are several, and not where nobody wrote it down', () => {
    const entries: ChronicleEntry[] = [
      founded,
      { tick: day(3), kind: 'discovery', what: 'grain', by: 0 },
      { tick: day(9), kind: 'newVillage', name: 'Oakford', people: 1 },
      { tick: day(10), kind: 'born', id: 3, parents: [0, 1], village: 'Riverbend' },
      { tick: day(11), kind: 'born', id: 4, parents: [1, 2], village: 'Oakford' },
      { tick: day(12), kind: 'built', what: 'cottage', by: 2, plot: 0, village: 'Oakford' },
      { tick: day(13), kind: 'takenIn', id: 3, by: 2, village: 'Oakford' },
      { tick: day(14), kind: 'died', id: 0, cause: 'cold', village: 'Riverbend' },
      { tick: day(15), kind: 'died', id: 1, cause: 'cold' },
    ];
    expect(texts(entries, 20, { villages: three })[0]).toEqual([
      'Born: in Riverbend: Di (day 10) to Ada and Bo',
      'Born: in Oakford: Ed (day 11) to Bo and Cy',
      'Taken in: Di, whose parents had died, by Cy in Oakford (day 13)',
      'Died: of cold in Riverbend: Ada (day 14)',
      'Died: of cold: Bo (day 15)',
      'Built: a cottage in Oakford on day 12: Cy brought the last logs',
      'Founded: Oakford, by 1 person on day 9',
      // Before the second village there was only one it could have been in.
      'First: to eat grain: Ada in Riverbend, on day 3',
      'Founded: Riverbend, by 5 people, 1 elder among them',
    ]);
  });

  it('names a baby that was taken in, and by whom', () => {
    const entries: ChronicleEntry[] = [founded, { tick: day(6), kind: 'takenIn', id: 3, by: 2 }];
    expect(texts(entries, 10)[0]![0]).toBe('Taken in: Di, whose parents had died, by Cy (day 6)');
  });

  describe('names', () => {
    const at = (n: number, count: number, cause: 'starvation' | 'cold' | 'old age'): ChronicleEntry[] =>
      Array.from({ length: count }, (_, k) => ({ tick: day(n), kind: 'died', id: k % 5, cause }));
    const births = (count: number): ChronicleEntry[] =>
      Array.from({ length: count }, (_, k) => ({ tick: day(6), kind: 'born', id: k % 5, parents: [0, 1] }));
    const drought = (from: number, to: number | null): ChronicleEntry => ({
      tick: day(from),
      kind: 'weather',
      what: 'drought',
      over: to === null ? null : day(to + 1),
    });
    /** The names in every season of a village that began with so many people. */
    const names = (of: number, entries: ChronicleEntry[], lastDay = 40) =>
      seasonsOf([{ ...founded, people: of }, ...entries], lastDay).map((s) =>
        s.lines.filter((l) => l.named).map((l) => `${l.label} ${l.text}`),
      );

    it('a season in which at least three died before their time, and one for every ten there', () => {
      const three = ['The spring of year 1, when 3 died of cold'];
      expect(names(5, at(4, 2, 'cold'))[0]).toEqual([]);
      expect(names(5, at(4, 3, 'cold'))[0]).toEqual(three);
      expect(names(30, at(4, 3, 'cold'))[0]).toEqual(three);
      expect(names(31, at(4, 3, 'cold'))[0]).toEqual([]);
      // Exactly a tenth, which 70 * 0.1 is not.
      expect(names(70, at(4, 7, 'cold'))[0]).toEqual(['The spring of year 1, when 7 died of cold']);
      expect(names(5, [...at(4, 2, 'cold'), ...at(5, 1, 'old age')])[0]).toEqual([]);
    });

    it('it with every cause, the one that killed most first, and says when it is not over', () => {
      const deaths = [...at(4, 1, 'starvation'), ...at(5, 3, 'cold')];
      const text = 'when 4 died before their time: 3 of cold and 1 of starvation';
      expect(names(20, deaths)[0]).toEqual([`The spring of year 1, ${text}`]);
      expect(names(20, deaths, 10)[0]).toEqual([`The spring of year 1, ${text.replace(':', ' so far:')}`]);
    });

    it('a season in which at least five were born, and one for every ten there', () => {
      const five = ['The spring of year 1, when 5 children were born'];
      expect(names(20, births(4))[0]).toEqual([]);
      expect(names(50, births(5))[0]).toEqual(five);
      expect(names(51, births(5))[0]).toEqual([]);
    });

    it('a drought while which at least three starved, and one for every ten there, once', () => {
      // One of them in the season after the one it began in.
      const starved = [...at(28, 2, 'starvation'), ...at(33, 1, 'starvation')];
      const entries = [drought(25, 34), ...starved];
      const name = 'The drought of year 1, when 3 died of starvation, on days 25–34';
      expect(names(30, entries)).toEqual([[name], []]);
      expect(names(31, entries)).toEqual([[], []]);
      expect(names(30, [drought(25, 32), ...starved])).toEqual([[], []]);
      expect(names(30, [drought(25, 34), ...at(28, 3, 'cold')])[0]).toEqual([
        'The spring of year 1, when 3 died of cold',
      ]);
      expect(names(30, [drought(25, null), ...starved])[0]).toEqual([
        'The drought of year 1, when 3 died of starvation so far, since day 25',
      ]);
      const [year] = yearsOf([{ ...founded, people: 30 }, ...entries], 40);
      expect(year!.big.map((l) => `${l.label} ${l.text}`)).toEqual([expect.stringMatching(/^Founded/), name]);
    });

    it('are given by rules that the page tells', () => {
      expect(namedText()).toContain('(at least 3 people, and one for every 10 who lived there at its start)');
      expect(namedText()).toContain('(at least 5 children, and one for every 10 who lived there at its start)');
    });
  });

  it('sums up the weather, and tells of a drought in every season it lasted into', () => {
    const weather = (what: 'cold' | 'storm' | 'drought', from: number, to: number | null): ChronicleEntry => ({
      tick: day(from),
      kind: 'weather',
      what,
      over: to === null ? null : day(to + 1),
    });
    const entries = [founded, weather('cold', 2, 3), weather('cold', 9, 9), weather('storm', 12, 12)];
    expect(texts([...entries, weather('drought', 25, 34)], 70)).toEqual([
      expect.arrayContaining(['Weather: 2 cold spells, 1 storm and a drought on days 25–34']),
      ['Weather: a drought on days 25–34'],
      [],
    ]);
    expect(texts([founded, weather('drought', 25, null)], 40)[1]).toEqual(['Weather: a drought since day 25']);
  });

  it('counts an outbreak among the days that were over when the ill were counted', () => {
    // Counted at the end of days 29 to 32: many ill on the first three.
    const outbreak = (over: number | null): ChronicleEntry => ({
      tick: day(30),
      kind: 'outbreak',
      over,
      worst: { ill: 4, of: 5 },
    });
    const [spring] = texts([founded, outbreak(day(33))], 40);
    expect(spring![0]).toBe('Ill: 4 of 5 at once on the worst of days 29–31');
    expect(texts([founded, outbreak(day(31))], 30)[0]![0]).toBe('Ill: 4 of 5 at once on day 29');
    expect(texts([founded, outbreak(null)], 30)[0]![0]).toBe('Ill: 4 of 5 at once on the worst day since day 29');
  });

  it('puts the same things the player did together, and says "The player" of a shared run', () => {
    const you = (n: number, command: Extract<ChronicleEntry, { kind: 'you' }>['command']): ChronicleEntry => ({
      tick: day(n),
      kind: 'you',
      command,
    });
    const cell = home!.places.plaza;
    const drops = [3, 5, 5].map((n) => you(n, { type: 'placeFood', cell }));
    const rain = [8, 9].map((n) => you(n, { type: 'storm' }));
    expect(texts([founded, ...drops, ...rain], 9)[0]!.slice(0, 2)).toEqual([
      'You: called up a storm 2 times on days 8 and 9',
      expect.stringMatching(/^You: dropped food (.+) \(day 3\), \1 \(day 5\) and \1 \(day 5\)$/),
    ]);
    const [shared] = chronicleYears(log([founded, drops[0]!]), told(9), inWords(nameOf), 'The player')[0]!.seasons;
    expect(shared!.lines[0]).toMatchObject({
      label: 'The player',
      text: expect.stringMatching(/^dropped food .+ \(day 3\)$/),
    });
  });

  it('says from when on everything is written down, for a village from before there was a chronicle', () => {
    expect(sinceText(log([founded]))).toBeNull();
    expect(sinceText(log([founded], day(812)))).toMatch(/^Everything is written down from day 812 on\./);
  });
});

describe('the years', () => {
  const YEAR = 120;
  const died = (n: number, id: number, cause: 'cold' | 'old age'): ChronicleEntry => ({
    tick: day(n),
    kind: 'died',
    id,
    cause,
  });

  it('sum up what happened, a line for each kind of big event', () => {
    const entries: ChronicleEntry[] = [
      founded,
      { tick: day(2), kind: 'discovery', what: 'grain', by: 0 },
      { tick: day(3), kind: 'discovery', what: 'campfire', by: 1 },
      { tick: day(9), kind: 'built', what: 'granary', by: 1 },
      { tick: day(10), kind: 'built', what: 'cottage', by: 1, plot: 0 },
      { tick: day(11), kind: 'built', what: 'cottage', by: 1, plot: 1 },
      { tick: day(12), kind: 'built', what: 'bridge', by: 2, cell: 500 },
      { tick: day(20), kind: 'weather', what: 'cold', over: day(22) },
      { tick: day(25), kind: 'you', command: { type: 'setWeather', weather: 'drought' } },
      // Into the next season, and still told once.
      { tick: day(25), kind: 'weather', what: 'drought', over: day(41) },
      { tick: day(26), kind: 'you', command: { type: 'storm' } },
      { tick: day(27), kind: 'you', command: { type: 'storm' } },
      { tick: day(28), kind: 'outbreak', over: day(30), worst: { ill: 4, of: 5 } },
      ...[0, 1, 2].map((id) => died(95, id, 'cold')),
    ];
    const [first, second] = yearsOf(entries, YEAR + 5);
    expect(first).toMatchObject({
      year: 1,
      until: 1,
      about: 'Days 1–120 · 5 people at its start, 2 at its end · 0 born, 3 died',
    });
    expect(inText(first!.big)).toEqual([
      'Founded: Riverbend, by 5 people, 1 elder among them',
      'The winter of year 1,: when 3 died of cold',
      'Drought: on days 25–40',
      'Built: the granary, 2 cottages and 1 bridge',
      'First: to eat grain and light the campfire',
      'You: brought on a drought and called up a storm 2 times',
    ]);
    expect(first!.seasons).toHaveLength(4);
    expect(second).toMatchObject({ year: 2, about: 'Since day 121 · 2 people at its start, 2 now · 0 born, 0 died' });
    expect(second!.big).toEqual([]);
  });

  it('in which nobody lived there any more are one, until something happens again', () => {
    const last = [0, 1, 2, 3, 4].map((id) => died(5, id, 'old age'));
    const storm: ChronicleEntry = { tick: day(5 * YEAR + 3), kind: 'weather', what: 'storm', over: day(5 * YEAR + 4) };
    const drop: ChronicleEntry = {
      tick: day(8 * YEAR + 3),
      kind: 'you',
      command: { type: 'placeFood', cell: home!.places.plaza },
    };
    const rows = yearsOf([founded, ...last, storm, drop], 10 * YEAR + 1);
    expect(rows.map(({ year, until, about }) => `${year}–${until}: ${about}`)).toEqual([
      '1–1: Days 1–120 · 5 people at its start, 0 at its end · 0 born, 5 died',
      '2–8: Days 121–960 · Nobody lived here any more',
      '9–9: Days 961–1080 · 0 people at its start, 0 at its end · 0 born, 0 died',
      '10–11: Since day 1081 · Nobody lived here any more',
    ]);
    // Nothing that is written down gets lost.
    expect(rows[1]!.seasons).toHaveLength(28);
    expect(rows[1]!.seasons.flatMap((s) => inText(s.lines))).toEqual(['Weather: 1 storm']);
  });
});

describe('the chronicle of a real village in words', () => {
  const world: World = keptVillage();
  const people = everyone(world);
  const name = (id: number) => people[id]!.name;
  const about: ToldOf = { ...world, people, foundings: foundingsOf(world) };
  const { entries } = world.chronicle;
  const counted = entries.flatMap((e) => (e.kind === 'season' ? [e.alive] : []));
  const [year] = chronicleYears(world.chronicle, about, inWords(name));
  const { seasons } = year!;

  it('counts the same people as the village did, from who came and who died alone', () => {
    expect(counted).toHaveLength(3);
    const uncounted = { ...world.chronicle, entries: entries.filter((e) => e.kind !== 'season') };
    for (const told of [seasons, chronicleYears(uncounted, about, inWords(name))[0]!.seasons]) {
      expect(told.map((s) => Number(/(\d+) (?:at its end|now)$/.exec(s.about)![1]))).toEqual([
        ...counted,
        world.villagers.filter((v) => v.alive).length,
      ]);
    }
  });

  it('counts the births, the deaths and the people of a year as the world does', () => {
    const settlers = people.filter((p) => !p.parents && !p.created).length;
    const alive = world.villagers.filter((v) => v.alive).length;
    const born = people.filter((p) => p.parents).length;
    expect(born).toBeGreaterThan(0);
    expect(year!.about).toBe(
      `Since day 1 · ${settlers} people at its start, ${alive} now · ${born} born, ${everyDeath(world).length} died`,
    );
  });

  it('names everyone who died, once', () => {
    const died = seasons.flatMap((s) => s.lines.filter((l) => l.label === 'Died').map((l) => l.text)).join(' ');
    const dead = entries.flatMap((e) => (e.kind === 'died' ? [e.id] : []));
    expect(dead.length).toBeGreaterThan(0);
    for (const id of dead) expect(died.split(`${name(id)} (day`)).toHaveLength(2);
    expect(died.match(/\(day \d+\)/g)).toHaveLength(dead.length);
  });

  it('leads from every entry to its people, and to its place', () => {
    const link: Naming = { person: (id) => `<p${id}>`, village: (v) => `<${v}>`, spot: (cell) => `<c${cell}>` };
    /** The people and places an entry is about, as links. */
    const partsOf = (e: ChronicleEntry): string[] => {
      const { village } = e as { village?: string };
      const at = village ? [link.village(village)] : [];
      const places = () => world.villages.find((v) => v.name === village)!.places;
      switch (e.kind) {
        case 'founded':
          return [link.village(world.villages[0]!.name)];
        case 'newVillage':
          return [
            link.village(e.name),
            // Of the villages there from the start, only how many came.
            ...(e.tick === 0
              ? []
              : foundingsOf(world)
                  .find((f) => f?.tick === e.tick)!
                  .by.map(link.person)),
          ];
        case 'moved':
          return [link.person(e.id), link.village(e.from), link.village(e.to)];
        case 'emptied':
          return [link.village(e.village), ...e.last.map((l) => link.person(l.id))];
        case 'born':
          return [link.person(e.id), ...e.parents.map(link.person), ...at];
        case 'takenIn':
          return [link.person(e.id), link.person(e.by), ...at];
        case 'died':
          return [link.person(e.id), ...at];
        case 'discovery':
          return [link.person(e.by), ...at];
        case 'pool':
          return [link.spot(e.cell, ''), ...at];
        case 'built': {
          const building = e.what === 'cottage' ? places().plots[e.plot]! : places().granary!;
          return [link.person(e.by), ...at, link.spot(e.what === 'bridge' ? e.cell : building.cell, '')];
        }
        case 'you':
          if (e.command.type === 'placeFood') return [link.spot(e.command.cell, '')];
          if (e.command.type !== 'addVillager') return [];
          return [link.person(people.find((p) => p.name === 'Keeper')!.id)];
        default:
          return [];
      }
    };
    let placed = 0;
    for (const e of entries) {
      if (['born', 'takenIn', 'died', 'discovery', 'built'].includes(e.kind)) {
        expect(e).toHaveProperty('village');
        placed += 1;
      }
      // Told alone but for the second village, before which nobody needs to say where.
      const second = entries.find((x) => x.kind === 'newVillage')!;
      const alone = { ...world.chronicle, entries: e === second ? [e] : [e, second] };
      const lines = chronicleYears(alone, about, link).flatMap((y) => y.seasons.flatMap((s) => s.lines));
      for (const one of partsOf(e)) expect(lines.map((l) => l.text).join('\n')).toContain(one);
    }
    expect(placed).toBeGreaterThan(20);
  });

  it('can be sifted: every line but the figures of a season is of one kind', () => {
    const lines = seasons.flatMap((s) => s.lines);
    for (const l of lines) expect(l.subject === null).toBe(l.label === 'At its end');
    expect(new Set(lines.map((l) => l.subject))).toEqual(
      new Set([null, 'people', 'buildings', 'disasters', 'knowledge', 'you']),
    );
  });
});
