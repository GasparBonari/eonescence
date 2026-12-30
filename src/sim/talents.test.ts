import { describe, expect, it } from 'vitest';
import {
  createWorld,
  FIRE_WOOD_CAPACITY,
  HERB_CURE,
  HERB_DOSES,
  ILLNESS_PER_PORTION,
  JOBS,
  PERCEPTION_RADIUS,
  TALENT_MAX,
  TALENT_MIN,
  type Villager,
} from '.';
import { expectedLoad, freeGrain, herbsToGive, loadOf, planFor } from './activity';
import { applyCommand } from './commands';
import { cellX, cellZ } from './grid';
import { catchIllness, giveHerbs, holdHerbs } from './illness';
import { abilityFor, herbCure } from './skills';
import { finishTimedTasks, perceive, startWork } from './villager';

const talents = (v: Villager, set: Partial<Villager['talents']>) => Object.assign(v.talents, set);

describe('hidden talents', () => {
  it('differ between villagers and jobs, and come out the same for a seed', () => {
    const all = (seed: string) => createWorld(seed).villagers.map((v) => JOBS.map((j) => v.talents[j]));
    const drawn = all('riverbend').flat();
    expect(all('riverbend').flat()).toEqual(drawn);
    expect(all('hollow').flat()).not.toEqual(drawn);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(Math.min(...drawn)).toBeGreaterThanOrEqual(TALENT_MIN);
    expect(Math.max(...drawn)).toBeLessThanOrEqual(TALENT_MAX);
    const spread = createWorld('riverbend').villagers.map((v) => Math.max(...JOBS.map((j) => v.talents[j])));
    expect(Math.min(...spread)).toBeGreaterThan(0.5);
  });

  it('change nothing else about a world', () => {
    const plain = createWorld('riverbend', { sameTalents: true });
    const world = createWorld('riverbend');
    const without = (vs: Villager[]) => vs.map((v) => ({ ...v, talents: null, genes: null }));
    expect(without(world.villagers)).toEqual(without(plain.villagers));
    expect(plain.villagers.every((v) => JOBS.every((j) => v.talents[j] === 1))).toBe(true);
  });

  it('are given to villagers the player makes, too', () => {
    const world = createWorld('riverbend');
    const { traits } = world.villagers[0]!;
    applyCommand(world, { type: 'addVillager', name: 'Ottilie', traits });
    const made = world.villagers.at(-1)!;
    expect(made.name).toBe('Ottilie');
    expect(JOBS.map((j) => made.talents[j])).not.toEqual(JOBS.map((j) => world.villagers[0]!.talents[j]));
  });
});

describe('what talent changes', () => {
  /** What someone with this talent for wood brings, and how long it takes beside the trees. */
  const fetches = (kind: 'gatherWood' | 'buildCottage', talent: number) => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    talents(v, { building: talent });
    const trees = world.terrain.woodcuts[0]!;
    v.x = cellX(world.terrain, trees);
    v.z = cellZ(world.terrain, trees);
    startWork(world, v, kind);
    if (v.task.kind !== 'gather' && v.task.kind !== 'chop') throw new Error('not at the trees');
    v.path = [];
    v.task.untilTick ??= world.tick;
    const ticks = v.task.untilTick - world.tick;
    world.tick = v.task.untilTick;
    finishTimedTasks(world, v);
    return { ticks, load: v.carryCount };
  };

  it('how much wood a trip brings, for a building and for the fire alike', () => {
    for (const kind of ['gatherWood', 'buildCottage'] as const) {
      const [poor, usual, good] = [TALENT_MIN, 1, TALENT_MAX].map((t) => fetches(kind, t).load) as [
        number,
        number,
        number,
      ];
      expect(poor).toBe(1);
      expect(usual).toBeLessThan(good);
      expect(good).toBeGreaterThanOrEqual(3 * poor);
    }
  });

  it('how many of its patients a healer makes well with what it carries', () => {
    const v = createWorld('riverbend').villagers[3]!;
    talents(v, { healing: TALENT_MIN });
    expect(HERB_DOSES * herbCure(v)).toBeLessThan(ILLNESS_PER_PORTION);
    talents(v, { healing: TALENT_MAX });
    expect(herbCure(v)).toBeGreaterThan(ILLNESS_PER_PORTION);
  });

  it('nothing a neighbour could know before it has seen it', () => {
    const world = createWorld('riverbend');
    const [v, reaper] = [world.villagers[3]!, world.villagers[4]!];
    reaper.task = { kind: 'harvest', field: 0, destination: 0, untilTick: null };
    const left = [TALENT_MIN, TALENT_MAX].map((farming) => {
      talents(reaper, { farming });
      return freeGrain(world, 0, v);
    });
    expect(left[0]).toBe(left[1]);
    expect(left[0]).toBe(world.villages[0]!.fields[0]!.grain - expectedLoad(world, reaper, 'grain'));
  });
});

describe('finding out what it is good at', () => {
  it('finds out what its armfuls of firewood hold, also from one that no longer fits on the pile', () => {
    const world = createWorld('riverbend');
    const [v, watcher, far] = [world.villagers[3]!, world.villagers[4]!, world.villagers[5]!];
    const beside = world.villages[0]!.places.campfire.spots[0]!;
    for (const x of [v, watcher, far]) x.traits.strength = 1;
    for (const x of [v, watcher]) {
      x.x = cellX(world.terrain, beside);
      x.z = cellZ(world.terrain, beside);
    }
    far.x = cellX(world.terrain, 0);
    far.z = cellZ(world.terrain, 0);
    expect(expectedLoad(world, v, 'firewood')).toBe(loadOf(1, 'firewood'));
    world.villages[0]!.campfire.wood = FIRE_WOOD_CAPACITY - 2;
    v.carrying = 'firewood';
    v.carryCount = 7;
    startWork(world, v, 'gatherWood');
    expect(world.villages[0]!.campfire.wood).toBe(FIRE_WOOD_CAPACITY);
    expect(v.mind.beliefs.firewood.brings).toEqual({ mean: 7, count: 1 });
    expect(expectedLoad(world, v, 'firewood')).toBe(7);
    // Whoever saw it expects as much of itself, until it has tried.
    expect(expectedLoad(world, watcher, 'firewood')).toBeCloseTo(7);
    expect(expectedLoad(world, far, 'firewood')).toBe(loadOf(1, 'firewood'));
    expect(abilityFor(v, 'building', world.tick)).toBeGreaterThan(v.talents.building);
  });

  it('expects of a first trip what its strength lets it carry, whatever its talent', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    for (const talent of [TALENT_MIN, TALENT_MAX]) {
      talents(v, { building: talent, farming: talent });
      expect(expectedLoad(world, v, 'grain')).toBe(loadOf(1, 'grain'));
      expect(expectedLoad(world, v, 'wood')).toBe(loadOf(1, 'wood'));
    }
  });

  it('expects what its own trips brought from then on, and values the work by that', () => {
    const world = createWorld('riverbend');
    world.villages[0]!.granary.built = true;
    const site = world.patches[world.villages[0]!.granary.patchId]!;
    site.active = true;
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    v.mind.beliefs.foodShortage = { mean: 0.5, count: 4 };
    v.mind.beliefs.grainRelief = { mean: 30, count: 1 };
    const hoped = planFor(world, v, 'harvest').later;
    const door = world.villages[0]!.places.granary!.door;
    v.x = cellX(world.terrain, door);
    v.z = cellZ(world.terrain, door);
    v.carrying = 'grain';
    v.carryCount = 1;
    startWork(world, v, 'harvest');
    expect(v.mind.beliefs.brings.farming).toEqual({ mean: 1, count: 1 });
    expect(v.mind.beliefs.brings.building.count).toBe(0);
    site.portions = 0;
    expect(planFor(world, v, 'harvest').later).toBeCloseTo(hoped / loadOf(1, 'grain'));
  });

  it('judges its herbs by its own doses rather than by what it saw others do', () => {
    const world = createWorld('riverbend');
    const [healer, patient] = [world.villagers[9]!, world.villagers[0]!];
    const { heals } = world.herbs;
    healer.mind.beliefs.herbRelief[heals] = { mean: 60, count: 5 };
    expect(herbsToGive(world, healer)).toEqual({ herbs: [heals], cure: 60 });
    talents(healer, { healing: 0.5 });
    catchIllness(world, patient, 100, 'food');
    holdHerbs(healer, new Array(HERB_DOSES).fill(heals));
    giveHerbs(world, healer, patient);
    expect(healer.mind.beliefs.brings.healing).toEqual({ mean: HERB_CURE / 2, count: 1 });
    expect(herbsToGive(world, healer).cure).toBe(HERB_CURE / 2);
    // The patient learns what that herb does, not what it could do with it itself.
    expect(patient.mind.beliefs.brings.healing.count).toBe(0);
  });

  it('takes a dose that made someone well as at least that good, not as only that good', () => {
    const world = createWorld('riverbend', { sameTalents: true });
    const [healer, patient] = [world.villagers[9]!, world.villagers[0]!];
    const { heals } = world.herbs;
    const { herbRelief, brings } = healer.mind.beliefs;
    const dose = (level: number) => {
      patient.sick = null;
      catchIllness(world, patient, level, 'food');
      holdHerbs(healer, [heals]);
      giveHerbs(world, healer, patient);
    };
    // The first shows that it helps; a mild case after a serious one says nothing new.
    dose(10);
    expect(herbRelief[heals]).toMatchObject({ mean: 10, count: 1 });
    dose(90);
    const learned = { mean: brings.healing.mean, count: brings.healing.count };
    expect(learned.mean).toBeGreaterThan(10);
    dose(10);
    expect(brings.healing).toEqual(learned);
    expect(healer.skills.healing.loads).toBe(3);
  });

  it('learns nothing of itself from a mild first case, if it has seen others do more', () => {
    const world = createWorld('riverbend');
    const [healer, patient] = [world.villagers[9]!, world.villagers[0]!];
    const { heals } = world.herbs;
    const { herbRelief, brings } = healer.mind.beliefs;
    herbRelief[heals] = { mean: 40, count: 3 };
    catchIllness(world, patient, 10, 'food');
    holdHerbs(healer, [heals]);
    giveHerbs(world, healer, patient);
    expect(patient.sick).toBeNull();
    expect(brings.healing.count).toBe(0);
    expect(herbsToGive(world, healer).cure).toBe(40);
  });

  it('a good scout sees further on a scouting trip, and only there', () => {
    const world = createWorld('riverbend');
    const v = world.villagers[3]!;
    const patch = world.patches.find((p) => p.kind === 'amber' && p.portions > 0)!;
    for (const p of world.patches) p.active = p === patch;
    v.memory = [];
    // Two cells beyond normal sight, toward the middle of the map.
    v.x = cellX(world.terrain, patch.cell) - Math.sign(cellX(world.terrain, patch.cell)) * (PERCEPTION_RADIUS + 2);
    v.z = cellZ(world.terrain, patch.cell);
    talents(v, { foraging: 1.6 });
    perceive(world, v);
    expect(v.memory).toEqual([]);
    v.task = { kind: 'scout', destination: 0 };
    perceive(world, v);
    expect(v.memory).toMatchObject([{ patchId: patch.id, scouted: true }]);
    expect(v.mind.foundScouting).toBe(1);
    // Seeing the same bush again is no find.
    perceive(world, v);
    expect(v.mind.foundScouting).toBe(1);
  });

  it('knows its talents from the start only in a headless comparison', () => {
    const world = createWorld('riverbend', { told: ['talents'] });
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    talents(v, { farming: 0.5, healing: 1.5 });
    expect(expectedLoad(world, v, 'grain')).toBe(loadOf(0.5, 'grain'));
    v.mind.beliefs.herbRelief[world.herbs.heals] = { mean: HERB_CURE, count: 1 };
    expect(herbsToGive(world, v).cure).toBe(herbCure(v));
  });
});
