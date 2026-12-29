import { describe, expect, it } from 'vitest';
import {
  bushChance,
  cellDistance,
  cellX,
  cellZ,
  createWorld,
  currentCell,
  networkValues,
  PATCH_CAPACITY,
  PERCEPTION_RADIUS,
  TICKS_PER_DAY,
  type BerryColour,
  type FoodPatch,
  type Villager,
  type World,
  type WorldOptions,
} from '.';
import { bushOptions, createBushSense, expectsBerries, learnFromTrip } from './bushes';
import { followTrips, hardyColour, removeNourishing, runDays } from './experiments';
import { beginChoice, chooseAction } from './learning';
import { learnFromStarved, learnFromStarving, observe } from './activity';
import { FAR_AWAY, TALK_INTERVAL_TICKS } from './constants';
import { talk } from './talk';
import { decide, knownColours, sense, startForaging, validActions, walkTolls } from './villager';

const DAY = TICKS_PER_DAY;

/** One villager awake by the plaza, everyone else dead, remembering nothing. */
function alone(options: WorldOptions = {}): { world: World; v: Villager } {
  const world = createWorld('riverbend', options);
  world.sky.nextEventTick = 1e9;
  world.tick = 10 * DAY;
  const v = world.villagers[0]!;
  for (const o of world.villagers) if (o !== v) o.alive = false;
  v.memory = [];
  v.x = cellX(world.terrain, world.villages[0]!.places.plaza);
  v.z = cellZ(world.terrain, world.villages[0]!.places.plaza);
  return { world, v };
}

/** Bushes of one colour out of its sight, nearest first. */
function bushesOf(world: World, v: Villager, colour: BerryColour): FoodPatch[] {
  const far = (p: FoodPatch) => cellDistance(world.terrain, p.cell, currentCell(world, v));
  return world.patches.filter((p) => p.kind === colour && far(p) > PERCEPTION_RADIUS).sort((a, b) => far(a) - far(b));
}

function trip(world: World, v: Villager, bush: FoodPatch, portionsSeen: number, age: number, ate: boolean): void {
  v.task = {
    kind: 'forage',
    patchId: bush.id,
    destination: bush.cell,
    secondHelping: false,
    seen: { portionsSeen, tickSeen: world.tick - age },
  };
  learnFromTrip(world, v, ate);
}

describe('learning which bush to walk to', () => {
  it('starts with a plain guess in which time makes no difference', () => {
    const { amber } = createBushSense();
    expect(bushChance(amber, PATCH_CAPACITY, 0)).toBe(1);
    expect(bushChance(amber, PATCH_CAPACITY, 5 * DAY)).toBe(1);
    expect(bushChance(amber, 0, 0)).toBe(0.5);
  });

  it('learns from its trips that berries seen long ago are gone, without giving up on fresh ones', () => {
    const { world, v } = alone();
    const bush = bushesOf(world, v, 'amber')[0]!;
    for (let k = 0; k < 15; k++) {
      trip(world, v, bush, 6, 0.1 * DAY, true);
      trip(world, v, bush, 6, 4 * DAY, false);
    }
    const s = v.mind.beliefs.bushes.amber;
    expect(bushChance(s, 6, 0.1 * DAY)).toBeGreaterThan(0.7);
    expect(bushChance(s, 6, 4 * DAY)).toBeLessThan(0.25);
    expect(s).toMatchObject({ own: 30, seen: 0 });
    // What it learned of one berry says nothing about the other.
    expect(v.mind.beliefs.bushes.violet).toEqual(createBushSense().violet);
  });

  it('learns from a trip it sees a neighbour make, but less than from its own', () => {
    const { world, v } = alone();
    const n = world.villagers[1]!;
    Object.assign(n, { alive: true, x: v.x, z: v.z, task: { kind: 'idle', untilTick: 1e9 } });
    trip(world, v, bushesOf(world, v, 'amber')[0]!, 4, 2 * DAY, false);
    const [own, seen] = [v, n].map((x) => bushChance(x.mind.beliefs.bushes.amber, 4, 2 * DAY)) as [number, number];
    expect(own).toBeLessThan(seen);
    expect(seen).toBeLessThan(0.75);
    expect(n.mind.beliefs.bushes.amber).toMatchObject({ own: 0, seen: 1 });
  });

  it('does not learn from neighbours without social learning, or from a second helping', () => {
    const { world, v } = alone({ socialLearning: false });
    const n = world.villagers[1]!;
    Object.assign(n, { alive: true, x: v.x, z: v.z, task: { kind: 'idle', untilTick: 1e9 } });
    const bush = bushesOf(world, v, 'amber')[0]!;
    trip(world, v, bush, 4, DAY, false);
    expect(n.mind.beliefs.bushes.amber.seen).toBe(0);
    const seen = { portionsSeen: 4, tickSeen: world.tick };
    v.task = { kind: 'forage', patchId: bush.id, destination: bush.cell, secondHelping: true, seen };
    learnFromTrip(world, v, true);
    expect(v.mind.beliefs.bushes.amber.own).toBe(1);
  });

  it('goes past a nearer bush for one where it expects to eat sooner, and keeps why', () => {
    const { world, v } = alone();
    const [near, far] = bushesOf(world, v, 'amber') as [FoodPatch, FoodPatch];
    v.memory = [
      { patchId: near.id, portionsSeen: 0, tickSeen: world.tick - DAY },
      { patchId: far.id, portionsSeen: PATCH_CAPACITY, tickSeen: world.tick - DAY },
    ];
    v.mind.beliefs.mealTicks = { mean: 6 * DAY, count: 5 };
    expect(bushOptions(world, v, 'amber').map((o) => o.memory.patchId)).toEqual([far.id, near.id]);
    // Every other choice ruled out: it knows of no violet bush, and values amber.
    v.learning.network.b2 = [5, 0, 0, 0];
    while (v.learning.lastDecision?.action !== 'amber') startForaging(world, v);
    expect(v.task).toMatchObject({ kind: 'forage', patchId: far.id });
    expect(v.learning.lastBush).toMatchObject({ patchId: far.id, chance: 1, nearer: 0.5, ate: null });
  });

  it('takes the near one when both look equally sure', () => {
    const { world, v } = alone();
    const [near, far] = bushesOf(world, v, 'amber') as [FoodPatch, FoodPatch];
    v.memory = [far, near].map((p) => ({ patchId: p.id, portionsSeen: 5, tickSeen: world.tick - DAY }));
    expect(bushOptions(world, v, 'amber')[0]!.memory.patchId).toBe(near.id);
  });

  describe('and a walk too long for its network to tell how long', () => {
    /** It is hungry, and remembers the amber bush furthest from it and a granary with grain close by. */
    function farFromFood() {
      const { world, v } = alone();
      observe(v.mind.beliefs.hungerPerTick, 8 / DAY);
      v.hunger = 65;
      const far = (p: FoodPatch) => cellDistance(world.terrain, p.cell, currentCell(world, v));
      const bush = world.patches.filter((p) => p.kind === 'amber').sort((a, b) => far(b) - far(a))[0]!;
      const granary = world.patches.find((p) => p.kind === 'granary')!;
      Object.assign(granary, { active: true, portions: 50 });
      v.memory = [bush, granary].map((p) => ({ patchId: p.id, portionsSeen: 5, tickSeen: world.tick }));
      expect(far(bush)).toBeGreaterThan(FAR_AWAY);
      const tolls = () => walkTolls(world, v, sense(world, v));
      return { world, v, bush, tolls };
    }

    it('is its own to choose: every food it knows is an option, however far', () => {
      const { world, v } = farFromFood();
      expect(validActions(world, v)).toEqual(['amber', 'explore', 'granary']);
    });

    it('has nothing against it until it has lived, seen or heard what starving does', () => {
      const starve = (world: World, v: Villager) => {
        v.hunger = 90;
        learnFromStarving(world, v, 25 / DAY, true);
        v.hunger = 65;
      };
      const ways: Record<string, (world: World, v: Villager, n: Villager) => void> = {
        lived: starve,
        seen: (world, _, n) => {
          starve(world, n);
          learnFromStarved(world, n);
        },
        heard: (world, _, n) => {
          starve(world, n);
          while ((world.tick + n.id) % TALK_INTERVAL_TICKS !== 0) world.tick += 1;
          talk(world, n);
        },
      };
      for (const [way, find] of Object.entries(ways)) {
        const { world, v, tolls } = farFromFood();
        const n = world.villagers[1]!;
        Object.assign(n, { alive: true, x: v.x, z: v.z, task: { kind: 'idle', untilTick: 1e9 } });
        expect(tolls(), way).toEqual({});
        find(world, v, n);
        // Only for the far bush. What a nearer one costs its network learns from its own trips.
        expect(Object.keys(tolls()), way).toEqual(['amber']);
        expect(tolls().amber, way).toBeGreaterThan(0);
      }
    });

    it('goes or doesn’t by what it has learned, and keeps what the walk took off', () => {
      const { world, v, bush, tolls } = farFromFood();
      v.memory = v.memory.slice(0, 1);
      // Its network thinks well of amber.
      v.learning.network.b2 = [2, 0, 0, 0];
      const choose = () => {
        do startForaging(world, v);
        while (v.learning.lastDecision!.random);
        return v.learning.lastDecision!;
      };
      expect(choose()).toMatchObject({ action: 'amber' });
      expect(v.task).toMatchObject({ kind: 'forage', patchId: bush.id });
      expect(v.learning.lastDecision).not.toHaveProperty('tolls');

      observe(v.mind.beliefs.starvingAt, 90);
      observe(v.mind.beliefs.starvingPerDay, 25);
      const { action, values, tolls: kept } = choose();
      expect(action).toBe('explore');
      expect(kept).toEqual(tolls());
      expect(values.amber).toBeCloseTo(networkValues(v.learning, sense(world, v)).amber - kept!.amber!);
      // The less hungry it is, the less of the walk it would be starving.
      v.hunger = 30;
      expect(tolls().amber ?? 0).toBeLessThan(kept!.amber!);
    });
  });

  it('may set out for a bush last seen empty, but not for one it sees empty right now', () => {
    const { world, v } = alone();
    const bush = bushesOf(world, v, 'amber')[0]!;
    v.memory = [{ patchId: bush.id, portionsSeen: 0, tickSeen: world.tick }];
    expect(knownColours(world, v)).toEqual([]);
    v.memory[0]!.tickSeen = world.tick - DAY / 4;
    expect(knownColours(world, v)).toEqual(['amber']);
    expect(expectsBerries(world, v, 'amber')).toBe(true);
    v.mind.beliefs.bushes.amber.start = 0.2;
    expect(knownColours(world, v)).toEqual(['amber']);
    expect(expectsBerries(world, v, 'amber')).toBe(false);
  });

  it('searching, takes berries it comes across unless it has learned to think less of them than of searching on', () => {
    for (const worth of [1, -5]) {
      const { world, v } = alone();
      const bush = bushesOf(world, v, 'amber')[0]!;
      bush.portions = 5;
      v.hunger = 60;
      v.mind.current = 'eat';
      v.mind.skySeen = world.sky.kind;
      v.mind.lastChoice = { tick: world.tick, values: {}, chosen: 'eat', reason: 'learned' };
      beginChoice(v, { ...chooseAction(world, v, ['explore'], sense(world, v), []), action: 'explore' });
      v.task = { kind: 'explore', destination: 0, giveUpTick: world.tick + DAY };
      v.learning.network.b2 = [worth, 0, 0, 0];
      v.x = cellX(world.terrain, bush.cell);
      v.z = cellZ(world.terrain, bush.cell);
      decide(world, v);
      expect(v.task.kind).toBe(worth > 0 ? 'forage' : 'explore');
    }
  });

  it('counts every trip in the comparison, failed ones too', () => {
    const world = createWorld('riverbend');
    const ended = { ate: 0, failed: 0 };
    followTrips(world, 15 * DAY, (b) => (ended[b.ate ? 'ate' : 'failed'] += 1));
    const own = world.villagers.reduce(
      (n, v) => n + v.mind.beliefs.bushes.amber.own + v.mind.beliefs.bushes.violet.own,
      0,
    );
    // Villagers also learn from trips to a bush a search turned up, which they didn't choose among others.
    expect(ended.ate + ended.failed).toBeGreaterThan(own * 0.9);
    expect(ended.ate + ended.failed).toBeLessThanOrEqual(own);
    expect(ended.failed).toBeGreaterThan(ended.ate * 0.2);
  });

  it('can see that a bush of the good berry is bare in the test that leaves only the harmful one', () => {
    const { world, v } = alone();
    const good = hardyColour(world) === 'amber' ? 'violet' : 'amber';
    const bush = bushesOf(world, v, good)[0]!;
    v.memory = [{ patchId: bush.id, portionsSeen: PATCH_CAPACITY, tickSeen: world.tick }];
    removeNourishing(world);
    v.x = cellX(world.terrain, bush.cell);
    v.z = cellZ(world.terrain, bush.cell);
    runDays(world, 1);
    expect(v.memory.find((m) => m.patchId === bush.id)?.portionsSeen).toBe(0);
    expect(world.patches.filter((p) => p.kind === good && p.portions > 0)).toEqual([]);
  });

  it('without it, goes to the nearest bush and learns nothing of them', () => {
    const world = createWorld('riverbend', { judging: false });
    runDays(world, 5);
    for (const v of world.villagers) expect(v.mind.beliefs.bushes).toEqual(createBushSense());
  });

  it('villagers come to expect less of a bush seen days ago than of a fresh one', () => {
    const world = createWorld('riverbend');
    runDays(world, 15);
    const learned = world.villagers.filter((v) => v.alive).map((v) => v.mind.beliefs.bushes);
    const mean = (f: (b: (typeof learned)[number]) => number) => learned.reduce((n, b) => n + f(b), 0) / learned.length;
    // The good berry: in 15 days few go for the other often enough to find out.
    const good = hardyColour(world) === 'amber' ? 'violet' : 'amber';
    expect(mean((b) => bushChance(b[good], 4, 3 * DAY))).toBeLessThan(mean((b) => bushChance(b[good], 4, 0)));
  });
});
