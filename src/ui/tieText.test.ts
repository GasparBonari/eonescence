import { describe, expect, it } from 'vitest';
import { EXPERIENCES, type Beliefs, type DiaryEntry, type Tie } from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import {
  asFriend,
  careText,
  companionText,
  shunsText,
  dayCompanyText,
  experiencesOf,
  lossText,
  tieName,
  tiesText,
} from './tieText';

const NAMES = ['Mira', 'Nico', 'Halle', 'Zeke'];
const nameOf = (id: number) => NAMES[id]!;
const fact = (mean: number, count = 2) => ({ mean, count });

describe('ties, in words', () => {
  const friend: Tie = { id: 0, company: fact(30, 4), misled: fact(-10, 1) };
  const healer: Tie = { id: 1, company: fact(-5, 2), herbs: fact(38, 3) };
  const passing: Tie = { id: 2, spared: fact(6, 2) };
  const rival: Tie = { id: 3, company: fact(-18, 2), fed: fact(10, 1) };

  it('names a tie by all that came of it', () => {
    expect([friend, healer, passing, rival].map(tieName)).toEqual(['friend', 'friend', null, 'rival']);
    expect(tieName({ id: 0, company: fact(-1) })).toBeNull();
  });

  it('says who its friends and rivals are, and what made them that', () => {
    expect(tiesText('Tobin', [passing, healer, rival, friend], true, nameOf)).toBe(
      'Friends: Mira, for their company; Nico, for the herbs they gave it. Rival: Zeke, for their company.',
    );
    expect(tiesText('Tobin', [friend], false, nameOf)).toBe('Friend: Mira, for their company.');
    expect(tiesText('Tobin', [friend, { ...friend, id: 2 }, healer], true, nameOf)).toBe(
      'Friends: Mira and Halle, for their company; Nico, for the herbs they gave it.',
    );
  });

  it('says who comes nearest to a friend while it has none, or that it can’t say', () => {
    expect(tiesText('Tobin', [passing], true, nameOf)).toBe(
      'Tobin has no friend yet. Halle did it most good so far, for the walks they spared it.',
    );
    expect(tiesText('Tobin', [passing], false, nameOf)).toBe(
      'Tobin had no friend. Halle did it most good, for the walks they spared it.',
    );
    expect(tiesText('Tobin', [], true, nameOf)).toBe('Tobin can’t say yet who does it good.');
    expect(tiesText('Tobin', [{ id: 0, company: fact(-1) }], false, nameOf)).toBe(
      'Tobin never found out who does it good.',
    );
    expect(tiesText('Tobin', [rival], true, nameOf)).toBe(
      'Tobin can’t say yet who does it good. Rival: Zeke, for their company.',
    );
  });

  it('says whom nobody has made up for, until somebody does', () => {
    const lost = {
      tick: 1,
      kind: 'lostClose',
      cause: 'old age',
      partner: false,
      home: null,
      company: { days: 6, perDay: 40 },
      asGood: null,
    } as const;
    const diary: DiaryEntry[] = [
      { ...lost, neighbourId: 0 },
      { ...lost, neighbourId: 1 },
      { ...lost, neighbourId: 2, asGood: 3 },
    ];
    expect(lossText(diary, true, nameOf)).toBe(
      'Since Mira and Nico died, nobody’s company has done it as much good yet.',
    );
    diary.push({ tick: 2, kind: 'asGoodAs', neighbourId: 3, lost: [0], perDay: 41 });
    expect(lossText(diary, false, nameOf)).toBe('Since Nico died, nobody’s company did it as much good.');
    diary.push({ tick: 3, kind: 'asGoodAs', neighbourId: 3, lost: [1], perDay: 42 });
    expect(lossText(diary, true, nameOf)).toBeNull();
  });

  it('says how much it cares for someone, as its plans do', () => {
    expect(careText({ id: 0, company: fact(65, 2) }, 1)).toBe('So it cares for them 2.3× as much as for a stranger');
    expect(careText(rival, 1.5)).toBe('So it cares for them 0.7× as much as for a stranger');
    expect(careText({ id: 0, herbs: fact(1, 1) }, 0.5)).toBe('So it cares for them as for a stranger');
    expect(careText({ id: 0, misled: fact(-50, 3) }, 1)).toBe('So it doesn’t care what happens to them');
    // Never more than for itself, which is 1 / 0.3 as much as for a stranger here.
    expect(careText({ id: 0, herbs: fact(50, 20) }, 1.5)).toBe('So it cares for them 3.3× as much as for a stranger');
  });

  it('says whom it is helping, if they are anything to it', () => {
    const knows = (partner: number | null) =>
      ({ partner, mind: { beliefs: { ties: [friend, healer, passing, rival] } } }) as unknown as VillagerDetail;
    expect([0, 1, 2, 3, 7].map((id) => asFriend(knows(null), id))).toEqual([
      ', a friend',
      ', a friend',
      '',
      ', a rival',
      '',
    ]);
  });

  it('says every experience a tie comes from, whatever the kind', () => {
    const tie: Tie = {
      id: 0,
      company: fact(14.4, 3.2),
      herbs: fact(15.5, 2),
      fed: fact(35, 1),
      misled: fact(-4.5, 2),
      spared: fact(6, 1),
    };
    expect(experiencesOf(tie)).toEqual([
      '3.2 days together: +14 points of company a day',
      'Gave it 2 doses of herbs: about 31 points less ill',
      'Told it where to eat, 1 portion: about 35 points less hungry',
      'Sent it on 2 walks to food that was gone: about 9 points hungrier',
      'Spared it 1 walk to food that was gone: about 6 points less hungry',
    ]);
    expect(experiencesOf({ id: 0, company: fact(-8, 0.3) })).toEqual([
      'Less than a day together: −8 points of company a day',
    ]);
    expect(experiencesOf({ id: 0, herbs: fact(0, 1), misled: fact(-1, 1), spared: fact(0.2, 1) })).toEqual([
      'Gave it 1 dose of herbs: did nothing',
      'Sent it on 1 walk to food that was gone: about 1 point hungrier',
      'Spared it 1 walk to food that was gone: less than a point less hungry',
    ]);
    expect(experiencesOf({ id: 0, baby: fact(35.2, 3), nursed: fact(30, 1) })).toEqual([
      '3.0 days together while they were a baby: +35 points a day',
      'Fed it as a child, 1 time: about 30 points less hungry',
    ]);
    for (const kind of EXPERIENCES) expect(experiencesOf({ id: 0, [kind]: fact(3) })).toHaveLength(1);
  });
});

describe('company, in words', () => {
  const beside = (id: number | null, ties: Tie[] = []) =>
    companionText({ companion: id, mind: { beliefs: { ties } } } as unknown as VillagerDetail, nameOf);

  it('says whom someone is with, and only what it has found of their company', () => {
    expect(beside(null)).toBeNull();
    expect(beside(1)).toBe('With Nico, whose company it doesn’t know well yet.');
    expect(beside(1, [{ id: 1, company: fact(30, 0.5) }])).toBe('With Nico, whose company it doesn’t know well yet.');
    expect(beside(1, [{ id: 1, herbs: fact(30) }])).toBe('With Nico, whose company it doesn’t know well yet.');
    expect(beside(1, [{ id: 1, company: fact(21.6) }])).toBe(
      'With Nico, whose company does it good: about 22 points a day.',
    );
    expect(beside(2, [{ id: 2, company: fact(-8.2) }])).toBe(
      'With Halle, whose company does it no good: it costs about 8 points a day.',
    );
    expect(beside(2, [{ id: 2, company: fact(0.2) }])).toBe('With Halle, whose company does it no good.');
    // Of a baby, what it has been like as a baby.
    const ties = [{ id: 2, company: fact(-8.2), baby: fact(35) }];
    const withBaby = { companion: 2, mind: { beliefs: { ties } } } as unknown as VillagerDetail;
    expect(companionText(withBaby, nameOf, () => true)).toBe(
      'With Halle, whose company does it good: about 35 points a day.',
    );
  });

  it('says whom someone keeps no company because they are ill, and what it fears', () => {
    const keeps = (shuns: number | null, points: number) =>
      shunsText({ shuns, mind: { beliefs: { catching: fact(points) } } } as unknown as VillagerDetail, nameOf);
    expect(keeps(null, 40)).toBeNull();
    expect(keeps(1, 40.2)).toBe(
      'Would keep Nico company, but they are ill: it thinks a day together would bring on about 40 points of sickness.',
    );
    expect(keeps(1, 0.3)).toContain('about 1 point of sickness');
  });

  it('says what being alone and being with people does to it', () => {
    const none = fact(0, 0);
    const say = (alone: typeof none, anyone: typeof none) =>
      dayCompanyText({ alone, anyone, usual: none } satisfies Beliefs['company']);
    expect(say(none, none)).toBe('It hasn’t felt yet what being alone or with someone does to it.');
    expect(say(fact(-15), none)).toBe('A day alone costs it about 15 points.');
    expect(say(fact(-15), fact(9.4))).toBe(
      'A day alone costs it about 15 points. A day with someone gives it about 9 points on average.',
    );
  });
});
