import { describe, expect, it } from 'vitest';
import { createWorld, HERB_CURE, HERB_DOSES, HERBS, step, TICKS_PER_DAY, type HerbKind, type Villager } from '.';
import { dosesToGive, herbsToGive } from './activity';
import { catchIllness, giveHerbs, holdHerbs } from './illness';
import { startWork } from './villager';

/** Someone about to heal beside someone gravely ill, everyone else dead. As good at it as the next, so doses take away HERB_CURE. */
function pair(told: 'herbs'[] = []) {
  const world = createWorld('riverbend', { told, sameTalents: true });
  world.sky.nextEventTick = 1e9;
  const healer = world.villagers[9]!;
  const patient = world.villagers[0]!;
  for (const v of world.villagers) if (v !== healer && v !== patient) v.alive = false;
  patient.x = healer.x;
  patient.z = healer.z;
  catchIllness(world, patient, 100, 'food');
  const { heals } = world.herbs;
  return { world, healer, patient, heals, useless: HERBS.filter((h) => h !== heals) };
}

const relief = (v: Villager) => v.mind.beliefs.herbRelief;

describe('several herbs, one of which heals', () => {
  it('is another one from world to world, and the same one for a seed', () => {
    const healing = (seed: string) => createWorld(seed).herbs.heals;
    const seeds = Array.from({ length: 40 }, (_, i) => `herbs-${i}`);
    expect(new Set(seeds.map(healing)).size).toBe(HERBS.length);
    expect(seeds.map(healing)).toEqual(seeds.map(healing));
  });

  it('only that one does anything, and the rest are used up all the same', () => {
    const { world, healer, patient, heals, useless } = pair();
    holdHerbs(healer, [useless[0]!, heals]);
    giveHerbs(world, healer, patient);
    expect(patient.sick!.level).toBe(100);
    expect(healer.skills.healing).toEqual({ level: 0, loads: 0 });
    expect(patient.events.at(-1)).toMatchObject({ kind: 'tookHerbs', herb: useless[0], points: 0 });
    expect(world.herbs.found).toBeNull();
    giveHerbs(world, healer, patient);
    expect(patient.sick!.level).toBeCloseTo(100 - HERB_CURE);
    expect(healer.events.at(-1)).toMatchObject({ kind: 'gaveHerbs', herb: heals, points: HERB_CURE });
    expect(world.herbs.found).toEqual({ by: healer.id, tick: world.tick });
    expect(world.herbs.doses).toMatchObject({ [heals]: 1, [useless[0]!]: 1 });
    expect(healer.carrying).toBeNull();
  });
});

describe('finding out which herb heals', () => {
  it('a healer who knows nothing takes one of each along to try', () => {
    const { world, healer } = pair();
    healer.mind.current = 'heal';
    startWork(world, healer, 'heal');
    if (healer.task.kind !== 'pickHerbs') throw new Error('not picking herbs');
    expect(new Set(healer.task.herbs).size).toBe(HERBS.length);
    expect(healer.task.herbs.length).toBe(HERB_DOSES);
  });

  it('never tries again what did nothing, and hopes the others cure', () => {
    const { world, healer, patient, useless } = pair();
    holdHerbs(healer, [useless[0]!, useless[0]!, useless[1]!]);
    giveHerbs(world, healer, patient);
    expect(healer.herbs).toEqual([useless[1]]);
    expect(herbsToGive(world, healer)).toEqual({ herbs: HERBS.filter((h) => h !== useless[0]), cure: 100 });
  });

  it('once it knows one that helps, it gives that and leaves the unknown ones', () => {
    const { world, healer, patient, heals, useless } = pair();
    holdHerbs(healer, [heals, useless[0]!, heals]);
    giveHerbs(world, healer, patient);
    expect(healer.herbs).toEqual([heals]);
    expect(relief(healer)[useless[0]!].count).toBe(0);
    expect(herbsToGive(world, healer).herbs).toEqual([heals]);
    expect(herbsToGive(world, healer).cure).toBeCloseTo(HERB_CURE);
  });

  it('listens: hearing which one heals changes what it carries and picks', () => {
    const { world, healer, heals, useless } = pair();
    holdHerbs(healer, [...useless]);
    expect(dosesToGive(world, healer)).toEqual(useless);
    relief(healer)[heals] = { mean: HERB_CURE, count: 0.25, told: { by: 3, from: 3, seen: 1 } };
    expect(dosesToGive(world, healer)).toEqual([]);
    startWork(world, healer, 'heal');
    expect(healer.carrying).toBeNull();
    expect(healer.task).toMatchObject({ kind: 'pickHerbs', herbs: new Array<HerbKind>(HERB_DOSES).fill(heals) });
  });

  it('told from the start, for headless comparisons, it only ever gives the one that heals', () => {
    const { world, healer, heals } = pair(['herbs']);
    expect(herbsToGive(world, healer)).toEqual({ herbs: [heals], cure: HERB_CURE });
  });

  it('a village finds it out in its first weeks, and nearly everyone comes to know', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < 20 * TICKS_PER_DAY; t++) step(world);
    expect(world.herbs.found).not.toBeNull();
    const living = world.villagers.filter((v) => v.alive);
    const know = living.filter((v) => relief(v)[world.herbs.heals].count > 0);
    expect(know.length).toBeGreaterThan(living.length * 0.9);
  });
});
