import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  cellX,
  cellZ,
  createWorld,
  factsOn,
  legacyOf,
  networkValues,
  sense,
  step,
  TICKS_PER_DAY,
  TOPICS,
  type Villager,
  type World,
} from '.';
import { observe } from './activity';
import { SEEN_WEIGHT, TALK_INTERVAL_TICKS, TOLD_WEIGHT } from './constants';
import { knowsBerryBetter } from './learning';
import { talk } from './talk';

/** The first `awake` villagers side by side on the plaza; everyone else there too, asleep. */
function gathering(awake: number, talking = true): { world: World; people: Villager[] } {
  const world = createWorld('riverbend', { talk: talking });
  const spot = world.villages[0]!.places.plaza;
  for (const v of world.villagers) {
    v.x = cellX(world.terrain, spot);
    v.z = cellZ(world.terrain, spot);
    v.task = v.id < awake ? { kind: 'idle', untilTick: 1e9 } : { kind: 'rest', destination: spot, resting: true };
  }
  return { world, people: world.villagers.slice(0, awake) };
}

/** `v` finds something to tell now. */
function speak(world: World, v: Villager): void {
  while ((world.tick + v.id) % TALK_INTERVAL_TICKS !== 0) world.tick += 1;
  talk(world, v);
  world.tick += 1;
}

const herbs = (v: Villager) => v.mind.beliefs.herbRelief.yarrow;

describe('villagers tell each other what they learned', () => {
  it('whoever is awake in earshot believes a neighbour about something new, and remembers who told it', () => {
    const { world, people } = gathering(2);
    const [teller, listener] = people as [Villager, Villager];
    observe(herbs(teller), 25);
    speak(world, teller);
    expect(herbs(listener)).toEqual({
      mean: 25,
      count: TOLD_WEIGHT * listener.traits.intelligence,
      told: { by: teller.id, from: teller.id, seen: 1 },
    });
    expect(listener.events.at(-1)).toMatchObject({ kind: 'toldFact', topic: 'herbs', neighbourId: teller.id });
    expect(teller.mind.factsTold).toBe(1);
    expect(herbs(world.villagers[2]!).count).toBe(0);
  });

  it('goes by what a villager believes now, however long ago its facts were first listed', () => {
    const world = createWorld('riverbend');
    for (let t = 0; t < 40 * TICKS_PER_DAY; t++) step(world);
    for (const v of world.villagers) {
      const afresh = structuredClone(v.mind.beliefs);
      for (const topic of TOPICS) expect(factsOn(v.mind.beliefs, topic)).toEqual(factsOn(afresh, topic));
    }
  });

  it('nobody hears anything out of earshot, or when telling is off', () => {
    const far = gathering(2);
    observe(herbs(far.people[0]!), 25);
    far.people[1]!.x += 20;
    speak(far.world, far.people[0]!);
    expect(herbs(far.people[1]!).count).toBe(0);
    const off = gathering(2, false);
    observe(herbs(off.people[0]!), 25);
    speak(off.world, off.people[0]!);
    expect(herbs(off.people[1]!).count).toBe(0);
  });

  it('what was found out outlives whoever found it', () => {
    const { world, people } = gathering(3);
    const [finder, second, third] = people as [Villager, Villager, Villager];
    observe(herbs(finder), 25);
    third.task = { kind: 'rest', destination: world.villages[0]!.places.plaza, resting: true };
    speak(world, finder);
    finder.alive = false;
    third.task = { kind: 'idle', untilTick: 1e9 };
    speak(world, second);
    expect(herbs(third)).toMatchObject({ mean: 25, told: { by: second.id, from: finder.id, seen: 1 } });
    expect(legacyOf(world, finder.id)).toEqual({ people: 2, topics: ['herbs'] });
  });

  it('living through it once outweighs what was heard', () => {
    const { world, people } = gathering(2);
    const [teller, listener] = people as [Villager, Villager];
    observe(herbs(teller), 80);
    speak(world, teller);
    observe(herbs(listener), 20);
    expect(herbs(listener).mean).toBeLessThan(40);
    expect(herbs(listener).told).toBeUndefined();
    // From now on it goes by its own experience, however much others have seen.
    for (let i = 0; i < 10; i++) observe(herbs(teller), 80);
    const { mean } = herbs(listener);
    speak(world, teller);
    expect(herbs(listener).mean).toBe(mean);
  });

  it('of two stories it believes the one with clearly more experience behind it', () => {
    const { world, people } = gathering(3);
    const [unlucky, wise, listener] = people as [Villager, Villager, Villager];
    observe(unlucky.mind.beliefs.bodyIllness, 0);
    for (let i = 0; i < 5; i++) observe(wise.mind.beliefs.bodyIllness, 12);
    speak(world, unlucky);
    expect(listener.mind.beliefs.bodyIllness.mean).toBe(0);
    speak(world, wise);
    expect(listener.mind.beliefs.bodyIllness).toMatchObject({ mean: 12, told: { by: wise.id, seen: 5 } });
    speak(world, unlucky);
    expect(listener.mind.beliefs.bodyIllness.mean).toBe(12);
  });

  it('about a berry, the listener’s own network moves toward what the teller’s expects', () => {
    const { world, people } = gathering(2);
    const [teller, listener] = people as [Villager, Villager];
    for (let day = 0; day < 6; day++) for (let t = 0; t < TICKS_PER_DAY; t++) step(world);
    const senses = sense(world, listener);
    const value = (v: Villager) => networkValues(v.learning, senses).violet;
    teller.learning.tries.low.violet = 20;
    for (const band of ['low', 'high'] as const) {
      listener.learning.tries[band].violet = 0;
      listener.learning.seen[band].violet = 0;
    }
    listener.learning.heard.violet = { times: 0, by: null };
    // The teller is sure violet is bad.
    teller.learning.network.b2[1]! -= 5;
    expect(knowsBerryBetter(teller, listener, 'violet')).toBe(true);
    expect(knowsBerryBetter(listener, teller, 'violet')).toBe(false);
    for (const v of [teller, listener]) {
      v.x = cellX(world.terrain, world.villages[0]!.places.plaza);
      v.z = cellZ(world.terrain, world.villages[0]!.places.plaza);
      v.task = { kind: 'idle', untilTick: 1e9 };
    }
    const now = sense(world, listener);
    const before = networkValues(listener.learning, now).violet;
    expect(value(teller)).toBeLessThan(before);
    speak(world, teller);
    expect(networkValues(listener.learning, now).violet).toBeLessThan(before);
    expect(listener.learning.heard.violet).toEqual({ times: 1, by: teller.id });
    expect(listener.events.at(-1)).toMatchObject({ kind: 'toldBerry', food: 'violet', neighbourId: teller.id });
  });

  it('a newcomer picks up in days what took the village weeks to find out, without hearing it all over again', () => {
    // What a bush that people planted brings, nobody can know so early.
    const topics = TOPICS.filter((t) => t !== 'berries' && t !== 'planting');
    const joined = (talking: boolean) => {
      const world = createWorld('meadow-3', { talk: talking });
      while (world.tick < 40 * TICKS_PER_DAY) step(world);
      const traits = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };
      applyCommand(world, { type: 'addVillager', name: 'Nova', traits });
      const nova = world.villagers.at(-1)!;
      expect(nova.name).toBe('Nova');
      while (world.tick < 50 * TICKS_PER_DAY) step(world);
      expect(nova.learning.heard.violet.times).toBeLessThan(25);
      return topics.filter((t) => factsOn(nova.mind.beliefs, t).some((f) => f.count > 0)).length;
    };
    const heard = joined(true);
    // All of them, or all but one: people tell what is news to the most, so now and then a topic has to wait.
    expect(heard).toBeGreaterThanOrEqual(topics.length - 1);
    expect(joined(false)).toBeLessThan(heard - 2);
  });

  it('counts what is heard for less than what is seen', () => {
    expect(TOLD_WEIGHT).toBeLessThan(SEEN_WEIGHT);
  });
});
