import { describe, expect, it } from 'vitest';
import { createWorld, TICKS_PER_DAY, type Chronicle, type ChronicleEntry, type World } from '../sim';
import { keptVillage } from '../storage/kept/recipe';
import { chronicleSeasons, sinceText } from './chronicleText';

const NAMES = ['Ada', 'Bo', 'Cy', 'Di', 'Ed'];
const nameOf = (id: number) => NAMES[id]!;
const { terrain, villages } = createWorld('riverbend');
/** The first tick of a day, counted from 1. */
const day = (n: number) => (n - 1) * TICKS_PER_DAY;
const log = (entries: ChronicleEntry[], since = 0): Chronicle => ({ since, entries, going: {}, fellIll: null });
const founded = { tick: 0, kind: 'founded', people: 5, elders: 1 } as const;
const seasonsOf = (entries: ChronicleEntry[], lastDay: number, player?: 'The player') =>
  chronicleSeasons(log(entries), { tick: day(lastDay), firstYearDay: 0, terrain }, nameOf, player);
const texts = (entries: ChronicleEntry[], lastDay: number) =>
  seasonsOf(entries, lastDay).map((s) => s.lines.map((l) => `${l.label}: ${l.text}`));

const figures = (lastDay: number, alive: number): ChronicleEntry => ({
  tick: day(lastDay + 1),
  kind: 'season',
  alive,
  cottages: 1,
  inCottages: 2,
  berries: { amber: 40, violet: 30 },
  grain: 12,
  firewood: 3,
  fellIll: { food: 2, cold: 0, body: 1 },
  knows: {
    berries: 5,
    starving: 0,
    collapse: 0,
    illness: 0,
    herbs: 3,
    bodies: 0,
    storms: 0,
    coldSpells: 0,
    campfire: 0,
    grain: 0,
    land: 0,
  },
});

describe('the chronicle in words', () => {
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
    ];
    const [spring, summer] = seasonsOf(entries, 35);
    expect(spring).toMatchObject({
      title: 'Spring, year 1',
      about: 'Days 1–30 · 5 people at its start, 4 at its end',
      hard: null,
    });
    expect(summer).toMatchObject({ title: 'Summer, year 1', about: 'Since day 31 · 4 people at its start, 4 now' });
    expect(texts(entries, 35)).toEqual([
      [
        'At its end: 2 of 4 lived in cottages. Food left: 40 amber and 30 violet berries, and 12 grain in the granary. 3 of 4 knew which herb heals',
        'Ill: 3 times: 2 from food and 1 from an unburied body',
        'Died: of cold: Ed (day 20)',
        'Built: the granary on day 9: Bo brought the last logs',
        'First: to fall ill from amber berries: Ada, on day 3',
        'Founded: by 5 people, 1 elder among them',
      ],
      ['Built: cottage 1 on day 31: Cy brought the last logs'],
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

  it('tells of another village that was founded', () => {
    const entries: ChronicleEntry[] = [founded, { tick: day(9), kind: 'newVillage', name: 'Oakford', people: 3 }];
    expect(texts(entries, 10)[0]).toEqual([
      'Founded: Oakford, by 3 people on day 9',
      'Founded: by 5 people, 1 elder among them',
    ]);
  });

  it('names a baby that was taken in, and by whom', () => {
    const entries: ChronicleEntry[] = [founded, { tick: day(6), kind: 'takenIn', id: 3, by: 2 }];
    expect(texts(entries, 10)[0]![0]).toBe('Taken in: Di, whose parents had died, by Cy (day 6)');
  });

  it('calls a season hard when it killed at least three and a tenth of the village', () => {
    const deaths = (n: number) =>
      Array.from({ length: n }, (_, id): ChronicleEntry => ({ tick: day(4), kind: 'died', id, cause: 'starvation' }));
    expect(seasonsOf([founded, ...deaths(2)], 5)[0]!.hard).toBeNull();
    expect(seasonsOf([founded, ...deaths(3)], 5)[0]!.hard).toBe('A hard season: 3 of 5 died before their time');
    // Dying of old age makes no season hard.
    const old: ChronicleEntry = { tick: day(4), kind: 'died', id: 4, cause: 'old age' };
    expect(seasonsOf([founded, ...deaths(2), old], 5)[0]).toMatchObject({ hard: null });
    expect(texts([founded, old], 5)[0]).toContain('Died: of old age: Ed (day 4)');
    expect(seasonsOf([{ ...founded, people: 31 }, ...deaths(3)], 5)[0]!.hard).toBeNull();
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
    const cell = villages[0]!.places.plaza;
    const drops = [3, 5, 5].map((n) => you(n, { type: 'placeFood', cell }));
    const entries = [founded, ...drops, you(8, { type: 'setWeather', weather: 'drought' })];
    expect(texts(entries, 9)[0]!.slice(0, 2)).toEqual([
      'You: brought on a drought on day 8',
      'You: dropped food 3 times on days 3 and 5',
    ]);
    const [shared] = seasonsOf([founded, drops[0]!], 9, 'The player')[0]!.lines;
    expect(shared).toMatchObject({ label: 'The player', text: expect.stringMatching(/^dropped food .+ on day 3$/) });
  });

  it('says from when on everything is written down, for a village from before there was a chronicle', () => {
    expect(sinceText(log([founded]))).toBeNull();
    expect(sinceText(log([founded], day(812)))).toMatch(/^Everything is written down from day 812 on\./);
  });
});

describe('the chronicle of a real village in words', () => {
  const world: World = keptVillage();
  const people = [...world.ancestors, ...world.villagers];
  const name = (id: number) => people.find((p) => p.id === id)!.name;
  const seasons = chronicleSeasons(world.chronicle, world, name);

  it('counts the same people as the village did, from who came and who died alone', () => {
    const counted = world.chronicle.entries.flatMap((e) => (e.kind === 'season' ? [e.alive] : []));
    expect(counted).toHaveLength(3);
    const uncounted = { ...world.chronicle, entries: world.chronicle.entries.filter((e) => e.kind !== 'season') };
    for (const told of [seasons, chronicleSeasons(uncounted, world, name)]) {
      expect(told.map((s) => Number(/(\d+) (?:at its end|now)$/.exec(s.about)![1]))).toEqual([
        ...counted,
        world.villagers.filter((v) => v.alive).length,
      ]);
    }
  });

  it('names everyone who died, once', () => {
    const died = seasons.flatMap((s) => s.lines.filter((l) => l.label === 'Died').map((l) => l.text)).join(' ');
    const dead = world.chronicle.entries.flatMap((e) => (e.kind === 'died' ? [e.id] : []));
    expect(dead.length).toBeGreaterThan(0);
    for (const id of dead) expect(died.split(`${name(id)} (day`)).toHaveLength(2);
    expect(died.match(/\(day \d+\)/g)).toHaveLength(dead.length);
  });
});
