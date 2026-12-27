import { describe, expect, it } from 'vitest';
import {
  FORAGE_ACTIONS,
  TICKS_PER_DAY,
  YEAR_DAYS,
  type DeathCause,
  type MainWork,
  type Person,
  type Terrain,
} from '../sim';
import type { AncestorDetail, VillagerDetail } from '../worker/protocol';
import {
  agesText,
  ageText,
  closestText,
  companionText,
  dayCompanyText,
  epitaph,
  mainWorkReason,
  mainWorkText,
  preferenceSummary,
  taskText,
  vigourText,
} from './describe';

const say = (mainWork: MainWork, alive = true) => {
  const detail = { alive, mainWork } as VillagerDetail;
  return [mainWorkText(detail), mainWorkReason(detail)];
};

describe('what a villager mostly works at, in words', () => {
  it('names the work and what the name goes by', () => {
    expect(say({ job: 'healing', days: 30, worked: 9.44, share: 0.64 })).toEqual([
      'Mostly heals the sick',
      'In the last 30 days it worked 9.4 days, 64% of that healing the sick.',
    ]);
    expect(say({ job: 'building', days: 12, worked: 4, share: 1 }, false)).toEqual([
      'Mostly brought wood',
      'In its last 12 days it worked 4.0 days, 100% of that bringing wood.',
    ]);
  });

  it('says why there is no main work', () => {
    expect(say({ job: null, days: 1, worked: 0.5, share: 1 })).toEqual([
      'No main work',
      'Today it worked 0.5 days: too little to say what it mostly does.',
    ]);
    expect(say({ job: null, days: 30, worked: 9, share: 0.45 })[1]).toBe(
      'In the last 30 days it worked 9.0 days, no more than half of that on any one thing.',
    );
  });
});

describe('what has become of the dead, in words', () => {
  it('says who buried someone, and who lies in the grave now', () => {
    const names = ['Mira', 'Nico', 'Halle'];
    const say = (state: 'buried' | 'madeRoom', inGrave: number) => {
      const grave = { plot: 0, by: 1, tick: 17 * TICKS_PER_DAY };
      const death = { id: 0, grave, state, inGrave } as AncestorDetail['death'];
      return taskText({ buried: true, death } as AncestorDetail, [], {} as Terrain, (id) => names[id]!);
    };
    expect(say('buried', 0)).toBe('Buried by Nico on day 18');
    expect(say('madeRoom', 2)).toBe('Buried by Nico on day 18, in the grave where Halle lies now');
  });
});

describe('ages, in words', () => {
  const YEAR = YEAR_DAYS * TICKS_PER_DAY;
  const person = (born: number | null) => ({ name: 'Mira', elder: false, born }) as Person;
  const living = { alive: true, death: null } as VillagerDetail;
  const died = (cause: DeathCause) =>
    ({
      alive: false,
      death: { tick: 5 * YEAR, cause, region: 0, grave: null, carrier: null },
      deeds: { cottages: 0, burials: 0, herb: null },
    }) as unknown as AncestorDetail;

  it('gives the age of the living now, and of the dead when they died', () => {
    expect(ageText(person(0), living, 0.25 * YEAR)).toBe('Child, 30 days');
    expect(ageText(person(0), living, 1.9 * YEAR)).toBe('Child, 1 year');
    expect(ageText(person(-3 * YEAR), living, 1.9 * YEAR)).toBe('Grown up, 4 years');
    expect(ageText(person(-7 * YEAR), living, 2.5 * YEAR)).toBe('Old, 9 years');
    expect(ageText(person(-4 * YEAR), died('cold'), 30 * YEAR)).toBe('Lived 9 years');
    // Died in a village saved before there were ages.
    expect(ageText(person(null), died('cold'), 30 * YEAR)).toBeNull();
  });

  it('says on the grave how old someone was, if that is known', () => {
    expect(epitaph(person(-4.9 * YEAR), died('old age'))!.died).toMatch(
      /^Mira\. Died of old age .+ on day 601, aged 9 years\.$/,
    );
    expect(epitaph(person(null), died('cold'))!.died).toMatch(/^Mira\. Died of cold .+ on day 601\.$/);
  });

  it('says what age does to strength, of the young and the old only', () => {
    expect(vigourText(1)).toBe('It is still growing, and has 60% of the strength it will have at 2 years.');
    expect(vigourText(5)).toBeNull();
    expect(vigourText(9.5)).toBe('It is old, and 75% of its strength is left.');
    expect(agesText({ child: 1, adult: 40, old: 9 })).toBe('1 child, 40 grown up, 9 old');
  });
});

describe('company, in words', () => {
  const nameOf = (id: number) => ['Mira', 'Nico', 'Halle'][id]!;
  const fact = (mean: number, count = 2) => ({ mean, count });
  const beside = (id: number | null, people: { id: number; mean: number; count: number }[] = []) =>
    companionText({ companion: id, mind: { beliefs: { company: { people } } } } as unknown as VillagerDetail, nameOf);

  it('says whom someone is with, and only what it has found of their company', () => {
    expect(beside(null)).toBeNull();
    expect(beside(1)).toBe('With Nico, whom it doesn’t know well yet.');
    expect(beside(1, [{ id: 1, ...fact(30, 0.5) }])).toBe('With Nico, whom it doesn’t know well yet.');
    expect(beside(1, [{ id: 1, ...fact(21.6) }])).toBe('With Nico, whose company does it good: about 22 points a day.');
    expect(beside(2, [{ id: 2, ...fact(-8.2) }])).toBe(
      'With Halle, whose company does it no good: it costs about 8 points a day.',
    );
    expect(beside(2, [{ id: 2, ...fact(0.2) }])).toBe('With Halle, whose company does it no good.');
  });

  it('says whose company did it most good, if it can tell', () => {
    const [a, b, c] = [31.2, 20, 5].map((perDay, id) => ({ id, perDay, days: 3 }));
    expect(closestText('Tobin', [], true, nameOf)).toBe('Tobin can’t say yet whose company does it good.');
    expect(closestText('Tobin', [], false, nameOf)).toBe('Tobin never found out whose company does it good.');
    expect(closestText('Tobin', [a!], true, nameOf)).toBe(
      'Mira’s company does Tobin most good, about 31 points a day.',
    );
    expect(closestText('Tobin', [a!, b!, c!], false, nameOf)).toBe(
      'Mira’s company did Tobin most good, about 31 points a day; then Nico’s (20) and Halle’s (5).',
    );
  });

  it('says what being alone and being with people does to it', () => {
    const none = fact(0, 0);
    const say = (alone: typeof none, anyone: typeof none) => dayCompanyText({ alone, anyone, usual: none, people: [] });
    expect(say(none, none)).toBe('It hasn’t felt yet what being alone or with someone does to it.');
    expect(say(fact(-15), none)).toBe('A day alone costs it about 15 points.');
    expect(say(fact(-15), fact(9.4))).toBe(
      'A day alone costs it about 15 points. A day with someone gives it about 9 points on average.',
    );
  });

  it('says where someone is going to see whom, and with whom it stays', () => {
    const visit = (untilTick: number | null) =>
      taskText(
        { task: { kind: 'visit', hostId: 1, destination: 0, untilTick } } as VillagerDetail,
        [],
        { regions: [0] } as unknown as Terrain,
        nameOf,
      );
    expect(visit(null)).toBe('Going to see Nico');
    expect(visit(30)).toMatch(/^Keeping Nico company /);
  });
});

describe('what a villager expects of food, in words', () => {
  const none = { amber: 0, violet: 0, explore: 0, granary: 0 };
  const learned = (values: Partial<typeof none>, tries = { ...none, amber: 2, violet: 1 }) => ({
    tries: { low: tries, high: none },
    seen: { low: none, high: none },
    seenFailed: { amber: 0, violet: 0, explore: 0 },
    heard: { amber: { times: 0, by: null }, violet: { times: 0, by: null } },
    now: { values: { ...none, ...values } },
  });

  it('speaks of the dead as past', () => {
    const say = (l: ReturnType<typeof learned>, alive: boolean) => preferenceSummary('Mira', l, FORAGE_ACTIONS, alive);
    const good = learned({ amber: 3, violet: -4 });
    expect(say(good, true)).toBe('Right now Mira expects the most from amber berries and avoids violet berries.');
    expect(say(good, false)).toBe('In the end Mira expected the most from amber berries and avoided violet berries.');
    expect(say(learned({ amber: -1, violet: -4 }), false)).toBe(
      'In the end nothing looked good to Mira: amber berries looked least bad.',
    );
    expect(say(learned({}, none), false)).toBe('Mira never learned anything.');
  });
});
