import { describe, expect, it } from 'vitest';
import { FORAGE_ACTIONS, TICKS_PER_DAY, type MainWork, type Terrain } from '../sim';
import type { AncestorDetail, VillagerDetail } from '../worker/protocol';
import { mainWorkReason, mainWorkText, preferenceSummary, taskText } from './describe';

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
