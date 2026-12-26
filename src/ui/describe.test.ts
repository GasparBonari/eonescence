import { describe, expect, it } from 'vitest';
import type { MainWork } from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import { mainWorkReason, mainWorkText } from './describe';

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
