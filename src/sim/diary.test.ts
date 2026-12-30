import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  createWorld,
  CLOSE_CALL_HEALTH,
  RECENT_EVENTS,
  SAFE_HEALTH,
  everyDeath,
  lifeOfAncestor,
  step,
  TICKS_PER_DAY,
  type DiaryEntry,
  type Villager,
  type VillagerEvent,
  type World,
} from '.';
import { learnFromStarved } from './activity';
import { note, noteDanger, noteFoundOut, noteSafe, noteWeather, record } from './diary';
import { notePreference } from './learning';
import { die } from './villager';

const kinds = (v: Villager) => v.diary.map((e) => e.kind);
const only = <K extends DiaryEntry['kind']>(v: Villager, kind: K) =>
  v.diary.filter((e): e is Extract<DiaryEntry, { kind: K }> => e.kind === kind);

/** A villager with nothing in its diary yet but its arrival. */
function someone(): { world: World; v: Villager } {
  const world = createWorld('riverbend');
  return { world, v: world.villagers[0]! };
}
const ate = (tick: number, illness: number, food: 'amber' | 'violet' = 'amber'): VillagerEvent => ({
  tick,
  kind: 'ate',
  food,
  region: 0,
  hungerRelief: 25,
  illness,
});

describe('what the diary keeps', () => {
  it('begins with arriving, for settlers and for whoever joins later', () => {
    const { world, v } = someone();
    expect(v.diary).toEqual([{ tick: 0, kind: 'arrived' }]);
    const traits = { ...v.traits };
    applyCommand(world, { type: 'addVillager', name: 'Ottilie', traits });
    const added = world.villagers.at(-1)!;
    expect(kinds(added)).toEqual(['joined']);
    expect(added.events.map((e) => e.kind)).toEqual(['joined']);
  });

  it('stays empty in a village saved before there were diaries, where nobody knows what was a first', () => {
    const { v } = someone();
    v.diary = [];
    record(v, ate(1, 20));
    noteWeather(v, 2, 'storm', 'outside', 30);
    expect(v.diary).toEqual([]);
    expect(v.events).toHaveLength(1);
  });

  it('keeps the first meal of each berry and the first that made it ill, long after the latest events have moved on', () => {
    const { v } = someone();
    record(v, ate(1, 0));
    record(v, ate(2, 0));
    record(v, ate(3, 20));
    record(v, ate(4, 20));
    record(v, ate(5, 20, 'violet'));
    for (let t = 6; t < 40; t++) record(v, ate(t, 0));
    expect(v.events).toHaveLength(RECENT_EVENTS);
    expect(only(v, 'ate').map((e) => e.tick)).toEqual([1, 3, 5]);
  });

  it('keeps a delivery as it was, though later ones are counted in the same event', () => {
    const { v } = someone();
    const event: VillagerEvent = { tick: 1, kind: 'delivered', item: 'wood', count: 2, to: 'granary' };
    record(v, event);
    event.count += 3;
    expect(only(v, 'delivered')[0]!.count).toBe(2);
  });

  it('writes hearsay only while it is news', () => {
    const { v } = someone();
    const told = (tick: number, topic: 'starving' | 'illness' | 'campfire') =>
      record(v, { tick, kind: 'toldFact', neighbourId: 2, topic, from: 3 });
    told(1, 'starving');
    told(2, 'starving');
    noteFoundOut(v, 3, 'illness', 12, null);
    told(4, 'illness');
    told(5, 'campfire');
    expect(only(v, 'toldFact').map((e) => e.tick)).toEqual([1]);
    // Hearing about it doesn't keep it from finding out for itself, once.
    noteFoundOut(v, 6, 'starving', 25, null);
    noteFoundOut(v, 7, 'starving', 25, 4);
    expect(only(v, 'foundOut').map((e) => [e.topic, e.tick])).toEqual([
      ['illness', 3],
      ['starving', 6],
    ]);
  });

  it('writes that it heard which herb heals, though it had heard of others before, and only once', () => {
    const { v } = someone();
    const told = (tick: number, herb?: 'tansy') =>
      record(v, { tick, kind: 'toldFact', neighbourId: 2, topic: 'herbs', from: 3, ...(herb && { herb }) });
    told(1);
    told(2);
    told(3, 'tansy');
    told(4, 'tansy');
    told(5);
    expect(only(v, 'toldFact').map((e) => e.tick)).toEqual([1, 3]);
  });

  it('writes the first herb that helped it again once it has set out: as a baby it kept nothing', () => {
    const { v } = someone();
    const took = (tick: number) => record(v, { tick, kind: 'tookHerbs', herb: 'tansy', points: 9, healerId: 2 });
    took(1);
    took(2);
    note(v, { tick: 3, kind: 'setOut' });
    noteFoundOut(v, 4, 'herbs', 9, 2, 'tansy');
    took(5);
    took(6);
    noteFoundOut(v, 7, 'herbs', 9, 2, 'tansy');
    expect(only(v, 'tookHerbs').map((e) => e.tick)).toEqual([1, 5]);
    expect(only(v, 'foundOut').map((e) => e.tick)).toEqual([4]);
  });

  it('keeps the first storm and then only worse ones, apart from cold spells', () => {
    const { v } = someone();
    noteWeather(v, 1, 'storm', 'tent', 0);
    noteWeather(v, 2, 'storm', 'outside', 5);
    noteWeather(v, 3, 'storm', 'outside', 30);
    noteWeather(v, 4, 'storm', 'outside', 31);
    noteWeather(v, 5, 'cold', 'outside', 2);
    expect(only(v, 'weathered').map((e) => e.tick)).toEqual([1, 3, 5]);
  });

  it('writes one close call, with how low it fell and when it was over', () => {
    const { v } = someone();
    v.lastHarm = 'cold';
    for (const health of [CLOSE_CALL_HEALTH - 1, 4, 9, SAFE_HEALTH - 1]) {
      v.health = health;
      noteDanger(v, 10);
      noteSafe(v, 11);
    }
    expect(only(v, 'closeCall')).toEqual([{ tick: 10, kind: 'closeCall', cause: 'cold', lowest: 4, over: null }]);
    v.health = SAFE_HEALTH;
    noteSafe(v, 300);
    v.health = 20;
    noteDanger(v, 400);
    expect(only(v, 'closeCall').map((e) => e.over)).toEqual([300, null]);
  });

  it('writes a new favourite berry only when it changes', () => {
    const { world, v } = someone();
    notePreference(world, v);
    expect(only(v, 'prefers')).toEqual([]);
    const { network } = v.learning;
    const lean = (amber: number, violet: number) => {
      network.b2[0] = amber;
      network.b2[1] = violet;
      notePreference(world, v);
    };
    lean(0.5, 0);
    lean(0.8, 0);
    lean(0, 0.05); // ahead, but by too little to say
    lean(0, 0.6);
    expect(only(v, 'prefers').map((e) => e.food)).toEqual(['amber', 'violet']);
  });

  it('tells those who lived with it, and those who saw, when someone starves to death', () => {
    const { world, v } = someone();
    const [mate, watcher] = [world.villagers.find((n) => n.id !== v.id && n.home === v.home)!, world.villagers.at(-1)!];
    for (const n of world.villagers) n.x = n === v || n === watcher ? 0 : 30;
    for (const n of [v, watcher]) n.z = 0;
    v.mind.beliefs.starvingPerDay = { mean: 25, count: 1 };
    learnFromStarved(world, v);
    expect(only(watcher, 'foundOut')).toMatchObject([{ topic: 'starving', value: 25, of: v.id }]);
    v.lastHarm = 'starvation';
    die(world, v);
    expect(only(mate, 'lostHousemate')).toMatchObject([{ neighbourId: v.id, cause: 'starvation', home: 'tent' }]);
    expect(only(watcher, 'lostHousemate')).toEqual([]);
    expect(kinds(v).at(-1)).toBe('died');
  });
});

describe('a life with a diary', () => {
  const live = (world: World, days: number) => {
    for (let i = 0; i < days * TICKS_PER_DAY; i++) step(world);
    return world;
  };

  it('is the same life as without: nothing decides by it', () => {
    const [kept, wiped] = [createWorld('riverbend'), createWorld('riverbend')];
    // Until somebody has been buried, and a few days on.
    for (let day = 0; day < 25 || (kept.ancestors.length === 0 && day < 60); day++) {
      live(kept, 1);
      live(wiped, 1);
      for (const v of wiped.villagers) v.diary = [];
    }
    const without = (w: World) => ({
      ...w,
      villagers: w.villagers.map((v) => ({ ...v, diary: null })),
      ancestors: w.ancestors.map((a) => ({ ...a, life: { ...lifeOfAncestor(w, a), diary: null } })),
      shapes: null,
      // Told from the diaries, and nothing decides by it either (chronicle.test.ts).
      chronicle: null,
    });
    expect(kept.ancestors.length).toBeGreaterThan(0);
    expect(without(wiped)).toEqual(without(kept));
  });

  it('is written in order, says when everyone who died did, and stays short', () => {
    const world = createWorld('riverbend');
    const everyoneThen = [...world.villagers];
    live(world, 40);
    expect(everyDeath(world).length).toBeGreaterThan(0);
    for (const v of everyoneThen) {
      const ticks = v.diary.map((e) => e.tick);
      expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
      expect(only(v, 'died')).toHaveLength(v.alive ? 0 : 1);
      expect(v.diary.length).toBeLessThan(60);
    }
  });
});
