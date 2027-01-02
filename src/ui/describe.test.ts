import { describe, expect, it } from 'vitest';
import {
  AVERAGE,
  SENSES,
  type ForageDecision,
  FORAGE_ACTIONS,
  TICKS_PER_DAY,
  YEAR_DAYS,
  type DeathCause,
  type MainWork,
  type Person,
  type Terrain,
  type Traits,
  type VillagerEvent,
} from '../sim';
import type { AncestorDetail, VillagerDetail } from '../worker/protocol';
import {
  choiceText,
  leftGrainText,
  mealRecord,
  partsText,
  agesText,
  ageText,
  babyText,
  bornSinceText,
  bushSenseText,
  epitaph,
  eventText,
  familyText,
  mainWorkReason,
  mainWorkText,
  fieldsText,
  landText,
  plantingText,
  preferenceSummary,
  resemblanceText,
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

  it('says so of someone nobody ever buried', () => {
    const death = { id: 0, grave: null, carrier: null, state: 'gone', inGrave: null } as AncestorDetail['death'];
    expect(taskText({ buried: true, death } as AncestorDetail, [], {} as Terrain, String)).toMatch(/^Never buried/);
  });
});

describe('a visit to another village, in words', () => {
  it('says to whom, and where', () => {
    const task = { kind: 'visit', hostId: 1, destination: 0, untilTick: null, away: { village: 'Oakford', stay: 9 } };
    const doing = taskText({ task, alive: true } as VillagerDetail, [], {} as Terrain, () => 'Nico');
    expect(doing).toBe('Going to Oakford to see Nico');
    const visited = { tick: 1, kind: 'visited', neighbourId: 1, region: 0, village: 'Oakford' } as const;
    expect(eventText(visited, () => 'Nico')).toBe('Went to see Nico in Oakford');
  });
});

describe('babies, in words', () => {
  const names = ['Mira', 'Nico', 'Halle'];
  const nameOf = (id: number) => names[id]!;
  const doing = (task: Partial<VillagerDetail['task']>) =>
    taskText({ task, alive: true } as VillagerDetail, [], {} as Terrain, nameOf);

  it('says who holds one, or where it lies', () => {
    const lies = (task: Partial<VillagerDetail['task']>, place: string) =>
      babyText({ task, place } as VillagerDetail, nameOf);
    expect(lies({ kind: 'held', by: 1 }, 'outside')).toBe("In Nico's arms");
    expect(lies({ kind: 'rest' }, 'tent')).toBe('Asleep at home');
    expect(lies({ kind: 'rest' }, 'outside')).toBe('Lying outside, with nobody to hold it');
  });

  it('says what others do for one', () => {
    const feed = { kind: 'feed', babyId: 2, destination: 0 } as const;
    expect(doing({ ...feed, untilTick: null })).toBe('Going to feed Halle');
    expect(doing({ ...feed, untilTick: 9 })).toBe('Feeding Halle');
    const stay = { kind: 'follow', leaderId: 2, destination: 0 } as const;
    expect([false, true].map((resting) => doing({ ...stay, resting }))).toEqual([
      'Staying with Halle',
      'Asleep beside Halle',
    ]);
    expect(doing({ kind: 'bringHome', destination: 0 })).toBe('Going home to lay the baby down');
    const events: VillagerEvent[] = [
      { tick: 1, kind: 'fedBaby', babyId: 2, points: 29.6 },
      { tick: 1, kind: 'wasFed', neighbourId: 1, points: 29.6 },
      { tick: 1, kind: 'tookIn', babyId: 2 },
      { tick: 1, kind: 'takenIn', neighbourId: 1 },
    ];
    expect(events.map((e) => eventText(e, nameOf))).toEqual([
      'Fed Halle (its hunger −30)',
      'Was fed by Nico (hunger −30)',
      'Took in Halle, whose parents had died',
      'Was taken in by Nico',
    ]);
  });
});

describe('bridges that people build, in words', () => {
  it('says who carried logs there, and who finished it', () => {
    const task = { kind: 'deliver' as const, to: 'bridge' as const, destination: 0 };
    const v = { alive: true, sick: false, carrying: 'wood', carryCount: 2, task } as unknown as AncestorDetail;
    expect(taskText(v, [], {} as Terrain)).toBe('Carrying 2 logs to a new bridge');
    const events: VillagerEvent[] = [
      { tick: 1, kind: 'delivered', item: 'wood', count: 3, to: 'bridge' },
      { tick: 1, kind: 'builtBridge', cell: 500, others: 4 },
      { tick: 1, kind: 'builtBridge', cell: 500, others: 0 },
    ];
    expect(events.map((e) => eventText(e))).toEqual([
      'Brought 3 logs to a new bridge',
      'Brought the last log: a new bridge is finished, built with 4 others',
      'Brought the last log: a new bridge is finished',
    ]);
  });
});

describe('fields and bushes that people make, in words', () => {
  it('counts them, and says how far the digging is', () => {
    const digging = [{ crop: 'field' as const, cell: 0, width: 6, depth: 4, work: 3, trips: 16 }];
    expect(plantingText([{ planted: { bush: 0, field: 0 }, digging: [] }])).toBeNull();
    expect(plantingText([{ planted: { bush: 0, field: 0 }, digging }])).toBe('3 of 16 trips dug for a field');
    const other = { planted: { bush: 2, field: 1 }, digging: [] };
    expect(plantingText([{ planted: { bush: 5, field: 0 }, digging }, other])).toBe(
      '7 bushes and 1 field · 3 of 16 trips dug for a field',
    );
  });
});

describe('the land on the card', () => {
  it('says how much of the valley a village lives from', () => {
    const say = (share: number, people = [1]) => landText({ land: { places: [], share }, people });
    expect(say(0.073)).toBe('Lives from 7% of the valley');
    expect(say(0.003)).toBe('Lives from less than 1% of the valley');
    expect(say(0)).toBe('Has no land it lives from yet');
    expect(say(0, [])).toBe('Nobody lives from its land any more');
  });
});

describe('the fields on the card', () => {
  it('says what stands ripe, and what tired soil bears', () => {
    expect(fieldsText([{ fields: [], bears: [] }])).toBe('0 grain ripe');
    expect(fieldsText([{ fields: [12, 3], bears: [1, 1] }])).toBe('15 grain ripe');
    const tired = { fields: [2, 0], bears: [0.5, 0.6] };
    expect(fieldsText([tired])).toBe('2 grain ripe · tired soil bears 55%');
    expect(fieldsText([tired, { fields: [12], bears: [1] }])).toBe('14 grain ripe · tired soil bears 70%');
  });
});

describe('ages, in words', () => {
  const YEAR = YEAR_DAYS * TICKS_PER_DAY;
  const person = (born: number | null) => ({ name: 'Mira', elder: false, born, traits: AVERAGE }) as Person;
  const living = { alive: true, death: null } as VillagerDetail;
  const died = (cause: DeathCause) =>
    ({
      alive: false,
      death: { tick: 5 * YEAR, cause, region: 0, grave: null, carrier: null },
      deeds: { cottages: 0, burials: 0, herb: null },
    }) as unknown as AncestorDetail;

  it('gives the age of the living now, and of the dead when they died', () => {
    expect(ageText(person(0), living, 0.25 * YEAR)).toBe('Baby, 30 days');
    expect(ageText(person(0), living, 0.75 * YEAR)).toBe('Child, 90 days');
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
    expect(vigourText(1, 8)).toBe('It is still growing, and has 60% of the strength it will have at 2 years.');
    expect(vigourText(5, 8)).toBeNull();
    expect(vigourText(9.5, 8)).toBe('It is old, and 75% of its strength is left.');
    // Whoever ages late is still at full strength then.
    expect(vigourText(9.5, 9.6)).toBeNull();
    expect(agesText({ child: 1, adult: 40, old: 9 })).toBe('1 child, 40 grown up, 9 old');
  });
});

describe('a family, in words', () => {
  const nameOf = (id: number) => ['Mira', 'Nico', 'Halle'][id]!;
  const person = (parents: Person['parents']) => ({ parents }) as Person;

  it('says whose child someone is, with whom it is a couple and what children it has', () => {
    expect(familyText(person([1, 2]), { alive: true, partner: 0 }, ['Ada', 'Bo'], nameOf)).toBe(
      'Child of Nico and Halle. A couple with Mira. Has 2 children: Ada and Bo.',
    );
    expect(familyText(person(null), { alive: true, partner: null }, ['Ada'], nameOf)).toBe('Has 1 child: Ada.');
    expect(familyText(person(null), { alive: true, partner: null }, [], nameOf)).toBeNull();
    expect(familyText(person([1, 2]), { alive: true, partner: null, raisedBy: 0 }, [], nameOf)).toBe(
      'Child of Nico and Halle. Taken in by Mira.',
    );
  });

  it('speaks of the dead as past', () => {
    expect(familyText(person([1, 2]), { alive: false, partner: 0 }, ['Ada'], nameOf)).toBe(
      'Was the child of Nico and Halle. Had 1 child: Ada.',
    );
  });
});

describe('what a child has in common with its parents, in words', () => {
  const parent = (name: string, traits: Partial<Traits>) => ({ name, traits: { ...AVERAGE, ...traits } });

  it('names what stands out in both, by parent', () => {
    const child = { ...AVERAGE, stamina: 1.3, strength: 0.7, intelligence: 1.2, curiosity: 1.4 };
    const [niamh, walter] = [
      parent('Niamh', { stamina: 1.2, strength: 0.8, intelligence: 0.7 }),
      parent('Walter', { strength: 0.6, intelligence: 1.3 }),
    ];
    expect(resemblanceText(child, [niamh, walter])).toBe(
      'Like both its parents, it carries light loads. Like Niamh, it tires slowly. Like Walter, it learns quickly.',
    );
  });

  it('says nothing if nothing does, or without known parents', () => {
    expect(
      resemblanceText({ ...AVERAGE, stamina: 1.3 }, [parent('Niamh', { stamina: 0.7 }), parent('Walter', {})]),
    ).toBeNull();
    expect(resemblanceText({ ...AVERAGE, stamina: 1.3 }, [])).toBeNull();
  });
});

describe('fishing, in words', () => {
  it('says what came of it', () => {
    const where = { tick: 0, region: 0 } as const;
    expect(eventText({ ...where, kind: 'ate', food: 'fish', hungerRelief: 35, illness: 0 })).toMatch(
      /^Ate fish .*\(hunger −35\)$/,
    );
    expect(eventText({ ...where, kind: 'emptyPatch', food: 'fish' })).toMatch(/^Caught no fish /);
    expect(eventText({ tick: 0, kind: 'toldBerry', neighbourId: 1, food: 'fish', value: 2 })).toBe(
      'Heard from a neighbour that fish are worth eating (+2.0 points)',
    );
  });

  it('says how likely someone thinks a catch is, by how full the pool looked', () => {
    const sense = { start: 0, berries: 1, time: 0, own: 3, seen: 1 };
    expect(bushSenseText('fish', sense)).toBe(
      'Fish: at a full pool it expects to eat 100%, or 100% two days later; with 15 fish left, 25%, or 25% two days later. Learned from 3 trips of its own and 1 it saw.',
    );
  });
});

describe('what a villager expects of food, in words', () => {
  const none = { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 };
  const learned = (values: Partial<typeof none>, tries = { ...none, amber: 2, violet: 1 }) => ({
    tries: { low: tries, high: none },
    seen: { low: none, high: none },
    seenFailed: { amber: 0, violet: 0, explore: 0, granary: 0, drop: 0, fish: 0 },
    heard: { amber: { times: 0, by: null }, violet: { times: 0, by: null }, fish: { times: 0, by: null } },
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

describe('a long walk for food, in words', () => {
  const values = { amber: -31.5, violet: 0, explore: 1.2, granary: 0, drop: 0, fish: 0 };
  const choice = { hunger: 65, valid: ['amber', 'explore'], values, action: 'explore', random: false } as const;

  it('says what starving on the way was reckoned to cost, behind the value it was taken off', () => {
    const decision = { ...choice, parts: null, tolls: { amber: 40.2 } } as unknown as ForageDecision;
    expect(choiceText('Ada', decision)).toEqual({
      main: 'Chose to search for new food, the highest value.',
      context:
        'Hunger 65, knew of amber bushes only. Values then: amber −31.5 (−40.2 for starving on the way there), explore +1.2.',
    });
    const near = { ...decision, tolls: {} };
    expect(choiceText('Ada', near).context).not.toContain('starving');
  });

  it('counts it among what a value is made of', () => {
    const parts = { baseline: 1, parts: SENSES.map((s) => (s === 'hunger' ? 3 : 0)) };
    expect(partsText(parts, 40)).toBe(
      'starving on the way there −40.0, hunger +3.0 and +1.0 from its baseline and other senses',
    );
  });
});

describe('grain and food drops, in words', () => {
  const values = { amber: 1, violet: 0, explore: -1, granary: 0, drop: 0, fish: 0 };
  const choice = {
    hunger: 42,
    valid: ['amber', 'explore', 'drop'],
    values,
    action: 'amber',
    random: false,
    parts: null,
  };

  it('says why it left the grain, and nothing when it had no reason to', () => {
    const left = { ...choice, grain: { gain: 6.4, worth: 14.7, takes: false } } as unknown as ForageDecision;
    expect(choiceText('Ada', left).context).toBe(
      'Hunger 42, knew of amber bushes only; there was a food drop. Ada left the grain in the store: a portion may spare someone 15 points of starving there, and was worth 6 to it. Values then: amber +1.0, explore −1.0, food drop +0.0.',
    );
    expect(leftGrainText('Ada', { gain: 20, worth: 14.7, takes: true })).toBeNull();
    expect(leftGrainText('Ada', null)).toBeNull();
  });

  it('says what it knows of either: its own meals, or else those it saw', () => {
    expect(mealRecord(0, 0, 0)).toBe('Not tried yet');
    expect(mealRecord(0, 3, 1)).toBe(
      'Not tried yet; learned from 3 neighbours’ meals and saw 1 trip fail'.replace('’', "'"),
    );
    expect(mealRecord(1, 3, 1)).toBe('Went there once');
  });
});

describe('children born during a challenge', () => {
  it('says how many there are and that they don’t count, and nothing without any', () => {
    const text = (total: number, alive: number, survivors: number) => bornSinceText({ total, alive, survivors });
    expect(text(50, 40, 40)).toBeNull();
    expect(text(51, 36, 35)).toBe('1, alive. Only those it began with count.');
    expect(text(51, 35, 35)).toBe('1, dead. Only those it began with count.');
    expect(text(53, 36, 35)).toBe('3, 1 of them alive. Only those it began with count.');
    expect(text(52, 37, 35)).toBe('2, all alive. Only those it began with count.');
    expect(text(52, 35, 35)).toBe('2, none of them alive. Only those it began with count.');
  });
});
