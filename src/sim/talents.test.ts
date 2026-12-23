import { describe, expect, it } from 'vitest';
import { createWorld, HERB_CURE, HERB_DOSES, JOBS, PERCEPTION_RADIUS, TALENT_MAX, TALENT_MIN, type Villager } from '.';
import { expectedLoad, herbsToGive, loadOf, planFor } from './activity';
import { applyCommand } from './commands';
import { cellX, cellZ } from './grid';
import { catchIllness, giveHerbs, holdHerbs } from './illness';
import { herbCure } from './skills';
import { perceive, startWork } from './villager';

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
    // One of each has nothing to say about the others, or about the traits a player can see.
    const spread = createWorld('riverbend').villagers.map((v) => Math.max(...JOBS.map((j) => v.talents[j])));
    expect(Math.min(...spread)).toBeGreaterThan(0.8);
  });

  it('change nothing else about a world', () => {
    const plain = createWorld('riverbend', { sameTalents: true });
    const world = createWorld('riverbend');
    const without = (vs: Villager[]) => vs.map((v) => ({ ...v, talents: null }));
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

describe('finding out what it is good at', () => {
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
    world.granary.built = true;
    const site = world.patches[world.granary.patchId]!;
    site.active = true;
    const v = world.villagers[3]!;
    v.traits.strength = 1;
    v.mind.beliefs.foodShortage = { mean: 0.5, count: 4 };
    v.mind.beliefs.grainRelief = { mean: 30, count: 1 };
    const hoped = planFor(world, v, 'harvest').later;
    const door = world.terrain.granary.door;
    v.x = cellX(door);
    v.z = cellZ(door);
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
    expect(herbRelief[heals]).toEqual({ mean: 10, count: 1 });
    dose(90);
    const learned = { mean: brings.healing.mean, count: brings.healing.count };
    expect(learned.mean).toBeGreaterThan(20);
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
    v.x = cellX(patch.cell) - Math.sign(cellX(patch.cell)) * (PERCEPTION_RADIUS + 2);
    v.z = cellZ(patch.cell);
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
