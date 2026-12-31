import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  createWorld,
  everyDeath,
  everyone,
  HERBS,
  OUTBREAK_OVER_SHARE,
  OUTBREAK_SHARE,
  SEASON_DAYS,
  step,
  TICKS_PER_DAY,
  worldStats,
  type ChronicleEntry,
  type Discovery,
  type Fact,
  type Villager,
  villageOf,
  type World,
  type WorldCommand,
} from '.';
import { chronicleFromRecords, createChronicle, standing } from './chronicle';

const AVERAGE = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };
const DAYS = 190;
/** What the player does, by day. */
const COMMANDS: Record<number, WorldCommand> = {
  5: { type: 'addVillager', name: 'Keeper', traits: AVERAGE, looks: { clothing: 1, hair: 1 } },
  20: { type: 'setWeather', weather: 'drought' },
  26: { type: 'setWeather', weather: 'normal' },
  30: { type: 'storm' },
};

function live(world: World, days: number, eachTick?: (world: World) => void): World {
  for (let i = 0; i < days * TICKS_PER_DAY; i++) {
    const command = world.tick % TICKS_PER_DAY === 0 ? COMMANDS[world.tick / TICKS_PER_DAY] : undefined;
    if (command) expect(applyCommand(world, command)).toEqual({ ok: true });
    step(world);
    eachTick?.(world);
  }
  return world;
}

const only = <K extends ChronicleEntry['kind']>(world: World, kind: K) =>
  world.chronicle.entries.filter((e): e is Extract<ChronicleEntry, { kind: K }> => e.kind === kind);

/** Found out by itself or by looking on, not told. */
const lived = (f: Fact) => f.count > 0 && !f.told;

/** Whether anybody has come upon it, as the villagers themselves and the world show, without the diaries. */
const FOUND: Record<Discovery, (world: World, v: Villager) => boolean> = {
  berry: (_, v) => v.learning.eaten.amber.ill + v.learning.eaten.violet.ill > 0,
  grain: (world) => world.villages[0]!.granary.eaten > 0,
  fish: (world) => world.patches.some((p) => p.caught && p.caught.portions > 0),
  // Lit in this tick; it shows as burning from the next.
  campfire: (world) => world.villages[0]!.campfire.burnsUntil > 0,
  starving: (_, { mind }) => lived(mind.beliefs.starvingPerDay),
  collapse: (_, { mind }) => lived(mind.beliefs.collapseTicks),
  illness: (_, { mind }) => mind.beliefs.illnessCost.some(lived),
  bodies: (_, { mind }) => lived(mind.beliefs.bodyIllness) && mind.beliefs.bodyIllness.mean > 0,
  catching: (_, v) => v.sick?.cause === 'person',
  herb: (world) => world.herbs.doses[world.herbs.heals] > 0,
};

/** A village watched from outside, tick by tick, to hold its chronicle against. */
function watched(seed: string) {
  const seen = {
    found: {} as Partial<Record<Discovery, { tick: number; who: number[] }>>,
    weather: [] as { what: string; tick: number; over: number | null }[],
    ill: [] as { tick: number; ill: number; of: number }[],
    seasons: [] as ReturnType<typeof worldStats>[],
    fellIll: [] as number[],
    /** The village everyone who died or was born lived in, at that tick. */
    lived: new Map<string, string>(),
  };
  let known = new Set<number>();
  const now: Partial<Record<string, (typeof seen.weather)[number]>> = {};
  let before = new Map<number, number | null>();
  let ill = 0;
  const world = live(createWorld(seed), DAYS, (w) => {
    const tick = w.tick - 1;
    for (const what of Object.keys(FOUND) as Discovery[]) {
      if (seen.found[what]) continue;
      const who = w.villagers.filter((v) => FOUND[what](w, v)).map((v) => v.id);
      if (who.length > 0) seen.found[what] = { tick, who };
    }
    for (const what of ['cold', 'storm', 'drought']) {
      const on = what === 'drought' ? w.weather === 'drought' : w.sky.kind === what;
      if (on && !now[what]) seen.weather.push((now[what] = { what, tick, over: null }));
      if (!on && now[what]) {
        now[what].over = tick;
        delete now[what];
      }
    }
    for (const v of w.villagers) {
      if (known.has(v.id) !== v.alive) seen.lived.set(`${v.alive ? 'born' : 'died'} ${v.id}`, villageOf(w, v).name);
    }
    known = new Set(w.villagers.filter((v) => v.alive).map((v) => v.id));
    for (const v of w.villagers) if (v.sick && before.get(v.id) !== v.sick.since) ill += 1;
    before = new Map(w.villagers.map((v) => [v.id, v.sick?.since ?? null]));
    if (w.tick % TICKS_PER_DAY === 0) {
      const living = w.villagers.filter((v) => v.alive);
      seen.ill.push({ tick: w.tick, ill: living.filter((v) => v.sick).length, of: living.length });
    }
    if (w.tick % (SEASON_DAYS * TICKS_PER_DAY) === 0) {
      seen.seasons.push(worldStats(w));
      seen.fellIll.push(ill);
      ill = 0;
    }
  });
  return { world, seen };
}

describe('the chronicle against the world it tells of', () => {
  const { world, seen } = watched('riverbend');

  it('begins with the founding', () => {
    const settlers = everyone(world).filter((p) => !p.created && !p.parents);
    expect(world.chronicle.entries[0]).toEqual({
      tick: 0,
      kind: 'founded',
      people: settlers.length,
      elders: settlers.filter((p) => p.elder).length,
    });
    expect(world.chronicle.since).toBe(0);
  });

  it('has everyone who died, when, of what and in which village', () => {
    const deaths = everyDeath(world).map(({ id, tick, cause }) => {
      return { tick, kind: 'died', id, cause, village: seen.lived.get(`died ${id}`) };
    });
    expect(deaths.length).toBeGreaterThan(5);
    expect(only(world, 'died')).toHaveLength(deaths.length);
    expect(only(world, 'died')).toEqual(expect.arrayContaining(deaths));
  });

  it('has everyone who was born here, when, to whom and in which village', () => {
    const births = everyone(world)
      .filter((p) => p.parents)
      .map(({ id, born, parents }) => ({
        tick: born,
        kind: 'born',
        id,
        parents,
        village: seen.lived.get(`born ${id}`),
      }));
    expect(births.length).toBeGreaterThan(0);
    expect(only(world, 'born')).toEqual(births);
  });

  it('has every building, when it was finished and by someone who brought logs', () => {
    // Some of its people have left by then, and built in a village of their own.
    const cottages = world.villages.flatMap(({ plots, name }) =>
      plots.flatMap(({ builtTick, builders }, plot) =>
        builtTick === null ? [] : [{ tick: builtTick, plot, village: name, builders: builders.map((b) => b.id) }],
      ),
    );
    const built = only(world, 'built');
    expect(built.filter((e) => e.what === 'granary').map((e) => e.tick)).toEqual([
      world.villages[0]!.granary.builtTick,
    ]);
    expect(cottages.length).toBeGreaterThan(0);
    expect(built.filter((e) => e.what === 'cottage')).toHaveLength(cottages.length);
    for (const { tick, plot, village, builders } of cottages) {
      const line = built.find((e) => e.what === 'cottage' && e.plot === plot && e.tick === tick);
      expect(builders).toContain(line?.by);
      expect(line).toHaveProperty('village', village);
    }
  });

  it('has each discovery once, at the tick somebody first came upon it', () => {
    const found = only(world, 'discovery');
    expect(new Set(found.map((e) => e.what)).size).toBe(found.length);
    expect(found.map((e) => e.what).sort()).toEqual(Object.keys(seen.found).sort());
    for (const e of found) {
      expect({ what: e.what, tick: e.tick }).toEqual({ what: e.what, tick: seen.found[e.what]!.tick });
      // The granary, the campfire and the herb say that it happened, not whose doing it was.
      if (!['grain', 'campfire', 'herb'].includes(e.what)) expect(seen.found[e.what]!.who).toContain(e.by);
    }
    const herb = found.find((e) => e.what === 'herb');
    expect(HERBS).toContain(world.herbs.heals);
    expect(herb).toMatchObject({ ...world.herbs.found, herb: world.herbs.heals });
    const berry = found.find((e) => e.what === 'berry');
    expect(world.roles[(berry as { food: 'amber' | 'violet' }).food]).toBe('hardy');
  });

  it('has every cold spell, storm and drought from beginning to end', () => {
    const lines = only(world, 'weather').map(({ what, tick, over }) => ({ what, tick, over }));
    expect(lines).toEqual(seen.weather);
    expect(new Set(lines.map((l) => l.what))).toEqual(new Set(['cold', 'storm', 'drought']));
    expect(lines.filter((l) => l.what === 'storm')).toHaveLength(world.sky.storms);
    expect(lines.filter((l) => l.what === 'cold')).toHaveLength(world.sky.coldSpells);
  });

  it('has the outbreaks: half of the living ill at once, until a quarter are', () => {
    const outbreaks: { tick: number; over: number | null; worst: number }[] = [];
    let on: (typeof outbreaks)[number] | null = null;
    for (const { tick, ill, of } of seen.ill) {
      if (!on && ill / of >= OUTBREAK_SHARE) outbreaks.push((on = { tick, over: null, worst: ill / of }));
      else if (on && ill / of <= OUTBREAK_OVER_SHARE) {
        on.over = tick;
        on = null;
      } else if (on) on.worst = Math.max(on.worst, ill / of);
    }
    expect(outbreaks.length).toBeGreaterThan(1);
    expect(
      only(world, 'outbreak').map(({ tick, over, worst }) => ({ tick, over, worst: worst.ill / worst.of })),
    ).toEqual(outbreaks);
  });

  it('has what the player did', () => {
    expect(only(world, 'you').map(({ tick, command }) => ({ tick, command }))).toEqual(world.commandLog);
    expect(world.commandLog).toHaveLength(Object.keys(COMMANDS).length);
  });

  it('says at the end of each season how the village stands', () => {
    const seasons = only(world, 'season');
    expect(seasons.map((s) => s.tick / TICKS_PER_DAY)).toEqual([30, 60, 90, 120, 150, 180]);
    seasons.forEach((s, i) => {
      const then = seen.seasons[i]!;
      const all = (of: (v: (typeof then.villages)[number]) => number) => then.villages.reduce((n, v) => n + of(v), 0);
      expect(s).toMatchObject({
        alive: then.alive,
        inCottages: then.housed.cottage,
        cottages: all((v) => v.plots.filter((p) => p.built).length),
        berries: { amber: then.food.amber, violet: then.food.violet },
        grain: all((v) => v.granary.grain),
        firewood: all((v) => v.campfire.wood),
      });
      expect(s.knows.herbs).toBe(then.herbs.know);
      expect(s.fellIll!.food + s.fellIll!.cold + s.fellIll!.body + s.fellIll!.person).toBe(seen.fellIll[i]);
    });
  });

  it('can say it at any other moment too', () => {
    const then = live(structuredClone(world), 7);
    const { alive, housed, food, herbs } = worldStats(then);
    expect(standing(then)).toMatchObject({
      tick: then.tick,
      alive,
      inCottages: housed.cottage,
      berries: { amber: food.amber, violet: food.violet },
      knows: { herbs: herbs.know },
    });
    expect(only(then, 'season')).toHaveLength(6);
  });

  it('is in order, and can be told again from the records as far as they go', () => {
    const { entries } = world.chronicle;
    expect(entries.map((e) => e.tick)).toEqual(entries.map((e) => e.tick).sort((a, b) => a - b));
    const again = chronicleFromRecords(world);
    const recorded = ['founded', 'discovery', 'built', 'born', 'died', 'moved', 'you'];
    // But for the village, which no diary says of the moment.
    const unplaced = entries
      .filter((e) => recorded.includes(e.kind))
      .map((e) => Object.fromEntries(Object.entries(e).filter(([key]) => key !== 'village')));
    expect(again.entries).toEqual(unplaced);
    expect(again).toMatchObject({ since: world.tick, fellIll: null });
  });
});

describe('a village and its chronicle', () => {
  it('live apart: with it wiped every day the same people do the same things', () => {
    const [kept, wiped] = [createWorld('meadow-3'), createWorld('meadow-3')];
    live(kept, 130);
    live(wiped, 130, (w) => {
      if (w.tick % TICKS_PER_DAY === 0) w.chronicle = createChronicle([]);
    });
    expect(kept.chronicle.entries.length).toBeGreaterThan(wiped.chronicle.entries.length + 20);
    expect({ ...wiped, chronicle: null }).toEqual({ ...kept, chronicle: null });
  });

  it('says nothing of when something began that was already going on when the log did', () => {
    const world = createWorld('riverbend');
    applyCommand(world, { type: 'setWeather', weather: 'drought' });
    live(world, 1);
    world.chronicle = chronicleFromRecords(world);
    expect(world.chronicle.going).toEqual({ drought: null });
    applyCommand(world, { type: 'setWeather', weather: 'normal' });
    step(world);
    expect(world.chronicle.going).toEqual({});
    expect(only(world, 'weather')).toEqual([]);
    // What was done before the log began is in the command log, and is told once.
    expect(only(world, 'you').map((e) => e.tick)).toEqual([0, TICKS_PER_DAY]);
  });

  it('tells of the drought that The Long Dry brings by itself, and of the rain bursts in between', () => {
    const world = createWorld('riverbend', { challenge: 'longDry' });
    for (let i = 0; i < 10 * TICKS_PER_DAY; i++) step(world);
    expect(applyCommand(world, { type: 'rainBurst' })).toEqual({ ok: true });
    for (let i = 0; i < 3 * TICKS_PER_DAY; i++) step(world);
    expect(only(world, 'weather').filter((e) => e.what === 'drought')).toMatchObject([
      { tick: 5 * TICKS_PER_DAY, over: 10 * TICKS_PER_DAY },
      { tick: 12 * TICKS_PER_DAY, over: null },
    ]);
  });
});
