/**
 * Brings a saved village up to today's rules, so that one that was ever kept
 * can be opened again. Whoever raises ENGINE_VERSION adds the step that leads
 * to it here, and keeps a save of it (`npm run keep-save`): upgrade.test.ts
 * fails until both are there.
 */
import {
  BODY_TRAITS,
  Cell,
  chronicleFromRecords,
  createAge,
  createTally,
  createCompanySense,
  createLands,
  createNature,
  createPools,
  deriveRng,
  ELDER_YEARS,
  ENGINE_VERSION,
  genesBehind,
  isBaby,
  isCatching,
  isChild,
  layBabyDown,
  layToRest,
  OLD_YEARS,
  pack,
  PART_SIZE,
  rememberBabyhood,
  SETTLER_YEARS,
  TICKS_PER_DAY,
  unpack,
  villageName,
  PATH_HOLDS,
  villageOf,
  YEAR_DAYS,
  type Ancestor,
  type Fact,
  type Home,
  type Life,
  type Village,
  type VillagePlaces,
  type Villager,
  type World,
} from '../sim';

/** Saves from before this version can't be opened: there are no steps from them. */
export const OLDEST_VERSION = 35;

/** From one engine version to the next. */
export interface Step {
  /** What is different for the village from now on, in a sentence for the player: "Villagers grow old." */
  what: string;
  /** Adds what the next version keeps, and changes what it keeps differently. The world is still as the version before left it. */
  run: (world: World) => void;
}

/** STEPS[35] makes a 35 into a 36, and so on up to ENGINE_VERSION. */
export const STEPS: Readonly<Record<number, Step>> = {
  35: { what: 'Everyone has an age now: people weaken when they are old, and die at about ten years.', run: giveAges },
  36: { what: 'People need company now, and find out whose does them good.', run: needCompany },
  37: {
    what: 'People remember who gave them herbs and whose news fed them, besides whose company does them good.',
    run: keepTies,
  },
  38: {
    what: 'People care more for whoever has done them good, and take their herbs to friends before strangers.',
    run: (world) => void Object.assign(world, { careByTie: true }),
  },
  39: { what: 'Friends become couples, move in together and have children.', run: startFamilies },
  40: { what: 'Children take after their parents.', run: giveGenes },
  41: {
    what: 'Babies are carried and have to be fed, and one that loses its parents may be taken in.',
    run: feedBabies,
  },
  42: { what: 'Children stay with whoever looks after them, and are fed by them.', run: bringUpChildren },
  // The days people have spent together are in their ties already, so old friends know each other at once.
  43: {
    what: 'The better people know each other, the more their company does, so someone who dies can be missed.',
    run: () => {},
  },
  // Who took whom in is kept already, and couples stay as they are.
  44: {
    what: 'People can become a couple with a neighbour who fed them as a child, but not with whoever took them in.',
    run: () => {},
  },
  45: {
    what: 'A long cold spell of winter no longer goes on into spring, where it would be much colder.',
    run: () => {},
  },
  46: { what: 'New villages stand in a valley four times as wide. This one keeps the valley it has.', run: () => {} },
  47: { what: 'Hungry people no longer set out for food so far away that they may starve on the way.', run: () => {} },
  48: {
    what: 'How far to walk for food is up to each villager again: it weighs a long walk by what it has learned of starving.',
    run: () => {},
  },
  49: {
    what: 'When to eat from the granary, and whether to go to a food drop, is up to each villager now.',
    run: chooseFood,
  },
  50: {
    what: 'People may go and live elsewhere if they want to, where the valley has room for another village.',
    run: thinkOfElsewhere,
  },
  51: {
    what: 'A village that everyone has left falls into ruin after a year, and a body that nobody buries is gone after one.',
    run: noteWhoIsLeft,
  },
  52: { what: 'A felled tree is gone, and grows back within some years.', run: letTreesFall },
  53: { what: 'People can clear fields and plant berry bushes, and find out what they bring.', run: letThemPlant },
  54: { what: 'Fields that are reaped a lot tire and bear less, until they have rested.', run: letSoilTire },
  55: { what: 'There are fish in the river. People can find out whether going fishing is worth it.', run: bringFish },
  56: {
    what: 'In some valleys illness passes from one person to another. Whether it does here, people have to find out.',
    run: letIllnessPass,
  },
  57: {
    what: 'A village can have up to 24 cottages. Homes take in more people than they have beds, and people find out what that costs.',
    run: ({ villagers }) => {
      for (const { mind } of villagers) mind.beliefs.restShared = { mean: 0, count: 0 };
    },
  },
  58: {
    what: 'Where many walk a path forms, and walking is faster there. Paths that nobody uses grow over, the old streets too.',
    run: (world) => {
      const { cells } = world.terrain;
      world.trodden = cells.map((type) => (type === Cell.Path ? PATH_HOLDS : 0));
      for (const { mind } of world.villagers)
        Object.assign(mind.beliefs, { pace: { path: { mean: 0, count: 0 }, open: { mean: 0, count: 0 } } });
    },
  },
  59: {
    what: 'People may go to see those they know in other villages, and find out whether that is worth it.',
    run: ({ villagers }) => {
      for (const { mind, timeSpent } of villagers) {
        mind.trip = null;
        mind.beliefs.trips = { mean: 0, count: 0 };
        timeSpent.travel = 0;
      }
    },
  },
  60: { what: 'New worlds begin with two villages. This one keeps those it has.', run: () => {} },
  61: {
    what: 'Where many walk a road forms, and people can build bridges where they often go a long way round the river.',
    run: ({ villages, villagers }) => {
      for (const village of villages) village.crossing = null;
      for (const { mind, timeSpent } of villagers) {
        mind.rounds = [];
        mind.beliefs.pace.road = { mean: 0, count: 0 };
        mind.beliefs.workTicks.buildBridge = { mean: 0, count: 0 };
        timeSpent.buildBridge = 0;
      }
    },
  },
  62: {
    what: 'Children can be born who bear cold or illness better than others, recover faster or live longer. Each has its price.',
    run: giveBodies,
  },
};

/**
 * Everyone alive gets an age: an elder that of an elder, others grown up and no younger than the time they have been
 * here, but nobody so old that they would die the moment the village opens. The dead keep none: nobody aged then.
 */
function giveAges(world: World): void {
  const { seed, tick } = world;
  for (const a of world.ancestors) (a as { born: Ancestor['born'] }).born = null;
  for (const v of world.villagers) {
    const here = (tick - (v.diary[0]?.tick ?? 0)) / (YEAR_DAYS * TICKS_PER_DAY);
    const youngest = Math.min(OLD_YEARS, SETTLER_YEARS[0] + Math.max(1, here));
    const age = createAge(seed, v.id, tick, v.elder ? ELDER_YEARS : [youngest, OLD_YEARS]);
    Object.assign(v, v.alive ? age : { ...age, born: null });
  }
}

/** Everyone gets the nature their village always had in store for them, needs company from now on, and knows nobody's yet. */
function needCompany(world: World): void {
  const { seed } = world;
  Object.assign(world, { company: true, shuffledTies: false });
  for (const v of world.villagers) {
    Object.assign(v, { nature: createNature(seed, v.id), mood: 0, company: 100, companion: null });
    v.companyRng = deriveRng(seed, `company/${v.id}`);
    v.mind.beliefs.company = createCompanySense();
    v.timeSpent.visit = 0;
  }
}

/** What anybody knew of people's company is the beginning of a tie. Of help and news they had before now, nothing was kept. */
function keepTies(world: World): void {
  for (const v of world.villagers) {
    const sense = v.mind.beliefs.company as { people?: (Fact & { id: number })[] };
    v.mind.beliefs.ties = (sense.people ?? []).map(({ id, ...company }) => ({ id, company }));
    delete sense.people;
  }
  for (const a of world.ancestors) {
    const life = unpack(a.life, world.shapes) as { closest?: { id: number; perDay: number; days: number }[] };
    const closest = (life.closest ?? []).map((c) => ({ id: c.id, company: { mean: c.perDay, count: c.days } }));
    (a as { life: string }).life = pack({ ...life, closest }, world.shapes);
  }
}

/** Nobody is a couple yet, and nobody's parents are known. */
function startFamilies(world: World): void {
  for (const v of world.villagers) Object.assign(v, { parents: null, partner: null });
  for (const a of world.ancestors) Object.assign(a, { parents: null });
}

/** Everyone gets genes that fit what they are like. Children born until now took after nobody, and keep their traits. */
function giveGenes(world: World): void {
  for (const v of world.villagers) Object.assign(v, { genes: genesBehind(world.seed, v.id, v) });
}

/** Everyone there is, or was, has the body everyone had until now. Only their children differ: of the two genes one is above that and one below. */
function giveBodies(world: World): void {
  const usual = { coldResistance: 1, illnessResistance: 1, metabolism: 1, longevity: 1 };
  for (const p of [...world.villagers, ...world.ancestors]) Object.assign(p, { traits: { ...p.traits, ...usual } });
  for (const v of world.villagers) {
    const fitting = genesBehind(world.seed, v.id, v);
    const genes = { ...v.genes, ...Object.fromEntries(BODY_TRAITS.map((key) => [key, fitting[key]])) };
    Object.assign(v, { genes });
  }
}

/** Nobody has fed a baby yet, or taken one in. The babies there are wake up at home, no hungrier than they were born. */
function feedBabies(world: World): void {
  for (const v of world.villagers) {
    Object.assign(v, { raisedBy: null });
    v.timeSpent.feed = 0;
    v.mind.beliefs.feeding = { relief: { mean: 0, count: 0 }, cost: { mean: 0, count: 0 } };
  }
}

/** Nobody has stayed with anyone yet. What a child was fed as a baby it still knows, and no child looks after a baby any more. */
function bringUpChildren(world: World): void {
  for (const v of world.villagers) {
    v.timeSpent.follow = 0;
    v.mind.along = { ticks: 0, points: 0 };
    v.mind.beliefs.fedAlong = { mean: 0, count: 0 };
    v.mind.beliefs.childMeal = { relief: { mean: 0, count: 0 }, cost: { mean: 0, count: 0 } };
    if (!v.alive || !isChild(world, v)) continue;
    if (!isBaby(v, world.tick)) rememberBabyhood(v);
    if (v.carrying === 'baby') layBabyDown(world, v);
    if (v.task.kind === 'feed') v.task = { kind: 'idle', untilTick: world.tick };
  }
}

type FoodLessons = Pick<Villager['learning'], 'tries' | 'seen' | 'seenFailed' | 'heard'>;

/** One more thing to go for, which nobody has learned anything about: every network gets an output for it, and so many more senses. */
function addOption(world: World, option: 'drop' | 'fish', senses: number, also: (lessons: FoodLessons) => void): void {
  const add = (lessons: FoodLessons) => {
    const { tries, seen, seenFailed } = lessons;
    for (const table of [tries.low, tries.high, seen.low, seen.high, seenFailed]) table[option] = 0;
    also(lessons);
  };
  const none = (count: number) => new Array<number>(count).fill(0);
  for (const { learning } of world.villagers) {
    add(learning);
    learning.values.low[option] = learning.values.high[option] = 0;
    const net = learning.network;
    const w1: number[] = [];
    for (let h = 0; h < net.hidden; h++)
      w1.push(...net.w1.slice(h * net.inputs, (h + 1) * net.inputs), ...none(senses));
    Object.assign(net, {
      inputs: net.inputs + senses,
      outputs: net.outputs + 1,
      w1,
      w2: [...net.w2, ...none(net.hidden)],
      b2: [...net.b2, 0],
    });
  }
  for (const a of world.ancestors) {
    const life = unpack(a.life, world.shapes) as Life;
    add(life.learning);
    life.learning.now.values[option] = 0;
    (a as { life: string }).life = pack(life, world.shapes);
  }
}

/** A food drop is a choice of its own, and trips to the granary can be seen to fail. */
function chooseFood(world: World): void {
  addOption(world, 'drop', 1, ({ seenFailed }) => (seenFailed.granary = 0));
}

/** Every river has pools full of fish today, and nobody has been fishing yet. */
function bringFish(world: World): void {
  addOption(world, 'fish', 2, ({ heard }) => (heard.fish = { times: 0, by: null }));
  for (const { mind } of world.villagers)
    mind.beliefs.bushes.fish = { start: 0.5, berries: 0.5, time: 0, own: 0, seen: 0 };
  const { terrain, villages, patches, seed, tick } = world;
  patches.push(...createPools(terrain, villages[0]!.places.plaza, patches, seed, tick));
}

/** Nobody has thought of living elsewhere yet, or knows what any part of the land is like: they begin to find out. */
function thinkOfElsewhere(world: World): void {
  const fact = (): Fact => ({ mean: 0, count: 0 });
  for (const v of world.villagers) {
    Object.assign(v.mind, { move: null, settled: null, lostBefore: v.healthLost });
    v.mind.beliefs.mornings = { hunger: fact(), energy: fact(), company: fact() };
    v.mind.beliefs.lands = createLands(world.terrain);
    v.timeSpent.move = 0;
  }
}

/** Which villages stand empty is kept from now on: of one that does already, nobody knows since when. */
function noteWhoIsLeft(world: World): void {
  const livedIn = new Set(world.villagers.filter((v) => v.alive).map((v) => villageOf(world, v)));
  for (const village of world.villages) village.empty = livedIn.has(village) ? null : world.tick - 1;
}

/** No tree has been felled yet. */
function letTreesFall(world: World): void {
  world.felled = [];
  world.terrain.undergrowth = [...world.terrain.woodcuts];
}

/** Nobody has dug for a field or a bush yet. Where they could, the village finds out the next morning (planting.ts). */
function letThemPlant(world: World): void {
  const fact = (): Fact => ({ mean: 0, count: 0 });
  Object.assign(world, { planting: true });
  for (const village of world.villages) village.digging = { field: null, bush: null };
  for (const { mind, timeSpent } of world.villagers) {
    mind.beliefs.planting = { field: fact(), bush: fact() };
    Object.assign(mind.beliefs.workTicks, { clearField: fact(), plantBush: fact() });
    Object.assign(timeSpent, { clearField: 0, plantBush: 0 });
  }
}

/** Every field starts on fresh ground today. */
function letSoilTire({ villages, tick }: World): void {
  for (const { fields } of villages)
    for (const f of fields) Object.assign(f, { soil: 1, worn: false, reaped: { since: tick, portions: 0 } });
}

/** Whether illness passes between people here the seed decides, as in a new world. Nobody expects anything of the ill yet. */
function letIllnessPass(world: World): void {
  Object.assign(world, { catching: isCatching(world.seed), wary: true });
  world.streams.people = deriveRng(world.seed, 'people');
  for (const v of world.villagers) {
    Object.assign(v, { shuns: null, withIll: { days: 0, points: 0 } });
    v.mind.beliefs.catching = { mean: 0, count: 0 };
  }
  const { chronicle } = world;
  for (const e of [chronicle, ...chronicle.entries]) if ('fellIll' in e && e.fellIll) e.fellIll.person = 0;
}

/**
 * What version 35 came to keep without a new version, as no rule changed: a
 * record of recent work, the buried apart from the others, and the chronicle.
 */
function complete35(world: World): void {
  for (const v of world.villagers) {
    (v as Partial<Villager>).recentWork ??= [];
    // The lives of the buried are written down below as they are today, ties included: they had none.
    v.mind.beliefs.ties = [];
  }
  (world as Partial<World>).ancestors ??= [];
  (world as Partial<World>).shapes ??= [];
  layToRest(world);
  // They come in the order they died, and are kept in the order they were buried.
  world.ancestors.sort((a, b) => (a.death.grave?.tick ?? 0) - (b.death.grave?.tick ?? 0));
  (world as Partial<World>).chronicle ??= chronicleFromRecords(world);
}

/**
 * Up to the first saves of version 47 a world was one village: its places were the land's, and how they stood was the
 * world's. Homes and graves didn't say whose they were. No rule changed.
 */
function gatherVillage(world: World): void {
  const old = world as World & Partial<Omit<Village, 'name' | 'places'>>;
  const { size, cells, regions, bridge, wilds, woodcuts, ...places } = world.terrain as World['terrain'] &
    VillagePlaces;
  const { granary, fields, plots, campfire } = old as Village & World;
  Object.assign(world, {
    terrain: { size, cells, regions, bridge, wilds, woodcuts },
    villages: [{ name: villageName(world.seed), places, granary, fields, plots, campfire }],
    homes: world.homes.map((h): Home => ({ ...h, village: 0 })),
  });
  for (const key of ['granary', 'fields', 'plots', 'campfire'] as const) delete old[key];
  for (const { grave } of [...world.deaths, ...((world as Partial<World>).ancestors ?? []).map((a) => a.death)])
    if (grave) grave.village = 0;
}

/** Makes an older world one of today's, in place. Says what changed for the village: nothing if it already was one. */
export function bringUpToDate(world: World, steps = STEPS, today = ENGINE_VERSION): string[] {
  // First of all, because the steps use today's engine: it asks for a world's villages, and a map for its size. Up to version 46 all had the same.
  if (!(world as Partial<World>).villages) gatherVillage(world);
  if (world.engineVersion < Math.min(47, today)) Object.assign(world.terrain, { size: PART_SIZE, wilds: [] });
  if (world.engineVersion === 35) complete35(world);
  const changes: string[] = [];
  for (let version = world.engineVersion; version < today; version++) {
    const step = steps[version];
    if (!step) throw new Error(`No step from engine version ${version} to ${version + 1}`);
    step.run(world);
    (world as { engineVersion: number }).engineVersion = version + 1;
    changes.push(step.what);
  }
  // What version 62 came to keep without a new version, as no rule changed: where people gather, and what they do. Nobody knows what they did before.
  if (world.engineVersion >= 62)
    for (const village of world.villages as Partial<Village>[]) {
      village.gathered ??= [[]];
      village.ways ??= [createTally(world.tick)];
    }
  return changes;
}
