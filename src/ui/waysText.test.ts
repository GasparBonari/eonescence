import { describe, expect, it } from 'vitest';
import { createTally, TOPICS, WAYS, type Reason, type Tally, type VillageWays, type Way } from '../sim';
import { foundText, shareText, tellWhy } from './waysText';

const none = Object.fromEntries(WAYS.map((way) => [way, null])) as Record<Way, Reason | null>;
const names = ['Fernbank', 'Oakhollow'] as const;
const village = (done: Partial<Tally['done']>): VillageWays => {
  const tally = createTally(0);
  const knows = Object.fromEntries(TOPICS.map((t) => [t, 0])) as VillageWays['knows'];
  return { ...tally, done: { ...tally.done, ...done }, time: 1000, grown: 9, knows };
};

describe('how villages live, in words', () => {
  it('gives shares of what they ate, and of their time', () => {
    expect(['amber', 'mending'].map((way) => shareText(village({}), way as Way))).toEqual(['–', '0%']);
    const ways = village({ amber: 30, violet: 9, fish: 1, mending: 4 });
    expect(['amber', 'fish', 'mending'].map((way) => shareText(ways, way as Way))).toEqual(['75%', '2.5%', '0.4%']);
  });

  it('says why they differ only where the page shows the difference that was tested', () => {
    const [one, other] = [
      village({ cottages: 90, scouting: 50, mending: 10, fields: 30, amber: 3, fish: 1 }),
      village({ cottages: 20, scouting: 20, mending: 40, fields: 10, amber: 1, fish: 3 }),
    ];
    const nothing = foundText(tellWhy(none, one, other), names);
    expect(nothing).toEqual([
      'None of these differences is clearly a custom.',
      'Nor does any clearly come with the place.',
    ]);

    const told = tellWhy(
      {
        ...none,
        cottages: { why: 'custom', more: 0 },
        scouting: { why: 'place', more: 0 },
        mending: { why: 'place', more: 1 },
        fish: { why: 'place', more: 1 },
        amber: { why: 'custom', more: 1 },
      },
      one,
      other,
    );
    expect(told.amber).toEqual({ why: 'passing', more: 0 });
    expect(told.fields).toEqual({ why: 'chance', more: 0 });
    expect(foundText(told, names)).toEqual([
      'A custom of Fernbank: building cottages. Whoever has learned there does more of it, in either village.',
      'This comes with the place, whatever its people have learned: scouting for food (more in Fernbank), fish and mending tents (more in Oakhollow).',
    ]);
  });
});
