import {
  BERRY_PATCH_COUNT,
  BUSH_APART,
  BUSH_FROM_PLAZA,
  CHALLENGES,
  GRANARY_CAPACITY,
  DECISION_INTERVAL_TICKS,
  ELDER_COUNT,
  ELDER_YEARS,
  ENGINE_VERSION,
  GENERATED_TRAIT_MAX,
  GENERATED_TRAIT_MIN,
  HAIR_DARKEST_FIRST,
  HOME_KNOWLEDGE_RADIUS,
  SCOUTED_SITES,
  MEMORY_SIZE,
  NEWCOMER_YEARS,
  PART_SIZE,
  PATCH_CAPACITY,
  PERCEPTION_RADIUS,
  SETTLER_YEARS,
  VILLAGER_COUNT,
  WIDE_ACROSS,
} from './constants';
import { Cell, cellDistance, cellI, cellIndex, cellJ, cellX, cellZ, inBounds, isWalkableType } from './grid';
import { freshName, VILLAGER_NAMES, villageName } from './names';
import { isCatching } from './catching';
import { createPools } from './fish';
import { reachableFrom } from './pathfinding';
import { deriveRng, nextFloat, nextInt, nextRange, type RngState } from './rng';
import { generateTerrain, leaveUntrodden, partOf } from './terrain';
import { createAge } from './ages';
import { lasting } from './body';
import { letGo } from './babies';
import { rememberBabyhood } from './childhood';
import { createChallenge } from './challenge';
import { createChronicle } from './chronicle';
import { createNature } from './company';
import { record } from './diary';
import { yearGrowth } from './food';
import { genesBehind, inherit, shownBy } from './genes';
import { createLearning } from './learning';
import { createLands, createMind } from './activity';
import { doorOf, homeDoor, homeForNewcomer, pitchedTents } from './homes';
import { createSkills, createTalents, createTimeSpent } from './skills';
import { headcount } from './people';
import { firstDayOf } from './seasons';
import { createVillage } from './village';
import { createSky } from './weather';
import {
  HERBS,
  Region,
  type BerryColour,
  type ActivityPolicy,
  type ChallengeKind,
  type ChoicePolicy,
  type FactOfLife,
  type Learner,
  type FoodPatch,
  type Genes,
  type Memory,
  type RegionId,
  type Season,
  type BODY_TRAITS,
  type Terrain,
  type Looks,
  type Traits,
  type VillagePlaces,
  type Villager,
  type World,
} from './types';

export const CLOTHING_COLOURS = 8;
export const HAIR_COLOURS = HAIR_DARKEST_FIRST.length;

export interface WorldOptions {
  /** 'random' makes every villager choose uniformly at random: the comparison baseline. */
  policy?: ChoicePolicy;
  /** Villagers also learn from seeing neighbours fall ill. Always on in the app; false only for headless comparisons. */
  socialLearning?: boolean;
  /** The network is the game's learner; 'table' is the old value table, kept for headless comparison only. */
  learner?: Learner;
  /** Villagers cut wood, build and stock the granary. Always on in the app; false only for headless comparisons. */
  building?: boolean;
  /** Villagers clear fields and plant bushes. Always on in the app; false only for headless comparisons. */
  planting?: boolean;
  /** There is a campfire. Always on in the app; false only for headless comparisons. */
  fire?: boolean;
  /** Practice makes villagers better at work. Always on in the app; false only for headless comparisons. */
  skills?: boolean;
  /** Everyone is as good as the next at each job. Never in the app; true only for headless comparisons. */
  sameTalents?: boolean;
  /** Villagers learn what their own trips bring. Always on in the app; false only for headless comparisons. */
  results?: boolean;
  /** Whether villagers count what others do of the work they leave. On in the app; off only for headless comparisons. */
  leaving?: boolean;
  /** Only some may do each job, by their traits, as until engine 29. Never in the app; true only for headless comparisons. */
  dividedWork?: boolean;
  /** Villagers tell neighbours what they know about food. Always on in the app; false only for headless comparisons. */
  news?: boolean;
  /** Villagers tell each other what they learned about the world. Always on in the app; false only for headless comparisons. */
  talk?: boolean;
  /** Villagers weigh hunger against illness, portion by portion. Always on in the app; false (they eat until sated, and count every point of illness the same) only for headless comparisons. */
  weighing?: boolean;
  /** Villagers learn which bushes are likely to have food. Always on in the app; false (the nearest bush, and an empty one again after a day) only for headless comparisons. */
  judging?: boolean;
  /** A failed trip is judged by what still lies ahead too, and by the neighbours who see it. Always on in the app; false (by itself alone, by nobody else) only for headless comparisons. */
  aftermath?: boolean;
  /** Villagers treat the sick. Always on in the app; false only for headless comparisons. */
  healing?: boolean;
  /** Villagers bury the dead. Always on in the app; false only for headless comparisons. */
  burial?: boolean;
  /** Illness passes between people. The seed decides in the app; set only in headless comparisons. */
  catching?: boolean;
  /** Villagers go by what they have learned of keeping the ill company. Always on in the app; false only for headless comparisons. */
  wary?: boolean;
  /** Bodies left unburied make people ill. Always on in the app; false only for headless comparisons. */
  bodiesSpread?: boolean;
  /** Villagers need company. Always on in the app; false only for headless comparisons. */
  company?: boolean;
  /** What each learned about people's company is mixed up between them. Never in the app; true only for headless comparisons. */
  shuffledTies?: boolean;
  /** Villagers care more for whoever has been worth more to them. Always on in the app; false only for headless comparisons. */
  careByTie?: boolean;
  /** Facts of life villagers are told instead of finding them out. None in the app; others only for headless comparisons. */
  told?: readonly FactOfLife[];
  /** How villagers choose what to do. The app always uses 'learning'; 'random' and 'rules' are headless baselines. */
  activityPolicy?: ActivityPolicy;
  /** How many settlers are elders. ELDER_COUNT in the app; other numbers only for headless comparisons. */
  elders?: number;
  /** Start a challenge instead of the sandbox. */
  challenge?: ChallengeKind;
  /** The season day 1 begins. Spring in the sandbox, the challenge's own in a challenge; headless comparisons of The Long Dry's weather start in summer. */
  startSeason?: Season;
  /** How wide the land is: 'wide' in the sandbox, four parts of which one has the village, and 'part', that one alone, in challenges. */
  land?: 'part' | 'wide';
  /** How many villages the settlers come to, on a wide land: two in the app's sandbox, where nobody knows anyone in the other, and one in headless comparisons. */
  villages?: 1 | 2;
  /** Which part of a wide land has the first village, counted along the rows. The seed decides in the app; set only in headless comparisons. */
  home?: number;
}

/** Which herb heals in this world. Its own stream, so it changes nothing else about a seed. */
function createHerbs(seed: string): World['herbs'] {
  const picks = deriveRng(seed, 'herbs');
  return {
    heals: HERBS[nextInt(picks, HERBS.length)]!,
    doses: { yarrow: 0, tansy: 0, mallow: 0, borage: 0 },
    found: null,
    picks,
  };
}

/** Creates the initial world for a seed. The same seed always gives the same world. */
export function createWorld(seed: string, options: WorldOptions = {}): World {
  const gen = deriveRng(seed, 'world-gen');
  const sky = deriveRng(seed, 'sky');
  const wide = (options.land ?? (options.challenge ? 'part' : 'wide')) === 'wide';
  // Its own stream, so that which part it is changes nothing else about a seed.
  const home = wide ? (options.home ?? nextInt(deriveRng(seed, 'home'), WIDE_ACROSS * WIDE_ACROSS)) : 0;
  // The second in the opposite corner: villages closer together soon become one (docs/DECISIONS.md, brief revision 79).
  const homes = wide && options.villages === 2 ? [home, WIDE_ACROSS * WIDE_ACROSS - 1 - home] : [home];
  const { terrain, places } = generateTerrain(gen, { across: wide ? WIDE_ACROSS : 1, homes });
  const amberNourishes = nextFloat(gen) < 0.5;
  const roles = {
    amber: amberNourishes ? 'nourishing' : 'hardy',
    violet: amberNourishes ? 'hardy' : 'nourishing',
  } as const;
  const patches = placePatches(terrain, places, gen);
  const sameTalents = options.sameTalents ?? false;
  const names = [villageName(seed)];
  if (places.length > 1) names.push(villageName(`village-1/${seed}`, names));
  const elders = options.elders ?? ELDER_COUNT;
  const villagers = createVillagers(seed, terrain, places, names, patches, gen, elders, sameTalents);
  // The granary's food site comes after the berry bushes; inactive until built.
  const villages = places.map((its, n) => {
    const store = { kind: 'granary', portions: 0, capacity: GRANARY_CAPACITY, regrowth: 0, active: false } as const;
    return createVillage(names[n]!, its, patches.push({ id: patches.length, ...store, cell: its.granary!.door }) - 1);
  });
  const peopleOf = (n: number) => villagers.filter((v) => v.id % names.length === n);
  // Last of all, so that they change nothing else about a seed.
  patches.push(...createPools(terrain, places[0]!.plaza, patches, seed));
  // The plan's streets have kept trees and bushes off. Nobody has walked there yet.
  leaveUntrodden(terrain.cells);

  return {
    engineVersion: ENGINE_VERSION,
    seed,
    tick: 0,
    terrain,
    felled: [],
    trodden: new Uint8Array(terrain.cells.length),
    roles,
    policy: options.policy ?? 'learning',
    socialLearning: options.socialLearning ?? true,
    learner: options.learner ?? 'network',
    activityPolicy: options.activityPolicy ?? 'learning',
    weather: 'normal',
    firstYearDay: firstDayOf(
      options.startSeason ?? (options.challenge ? CHALLENGES[options.challenge].startSeason : 'spring'),
    ),
    sky: createSky(sky),
    droughtLevel: 0,
    patches,
    villagers,
    ancestors: [],
    shapes: [],
    deaths: [],
    commandLog: [],
    chronicle: createChronicle(
      peopleOf(0),
      names.slice(1).map((name, k) => ({ name, people: peopleOf(k + 1).length })),
    ),
    challenge: options.challenge ? createChallenge(options.challenge) : null,
    villages,
    homes: places.flatMap((its, n) => pitchedTents(n, its)),
    fire: options.fire ?? true,
    building: options.building ?? true,
    planting: options.planting ?? true,
    skills: options.skills ?? true,
    sameTalents,
    results: options.results ?? true,
    leaving: options.leaving ?? true,
    dividedWork: options.dividedWork ?? false,
    news: options.news ?? true,
    talk: options.talk ?? true,
    weighing: options.weighing ?? true,
    judging: options.judging ?? true,
    aftermath: options.aftermath ?? true,
    healing: options.healing ?? true,
    burial: options.burial ?? true,
    bodiesSpread: options.bodiesSpread ?? true,
    catching: options.catching ?? isCatching(seed),
    wary: options.wary ?? true,
    company: options.company ?? true,
    shuffledTies: options.shuffledTies ?? false,
    careByTie: options.careByTie ?? true,
    told: options.told ?? [],
    herbs: createHerbs(seed),
    streams: {
      claims: deriveRng(seed, 'claims'),
      sky,
      bodies: deriveRng(seed, 'bodies'),
      people: deriveRng(seed, 'people'),
    },
  };
}

/** Whether a cell lies west of its part's river. */
function isWestOfRiver(terrain: Terrain, cell: number): boolean {
  const start = cell - (cellI(terrain, cell) % PART_SIZE);
  for (let c = start; c < cell; c++)
    if (terrain.cells[c] === Cell.Water || terrain.cells[c] === Cell.Bridge) return false;
  return true;
}

/** Berry patches in every part, the first village's first: on both banks, more of them across the bridge, colours alternating. */
function placePatches(terrain: Terrain, places: readonly VillagePlaces[], rng: RngState): FoodPatch[] {
  const { plaza } = places[0]!;
  const reachable = reachableFrom(terrain, plaza);
  const eastCount = Math.ceil(BERRY_PATCH_COUNT * 0.55);
  const targets = [
    { onWest: false, count: eastCount },
    { onWest: true, count: BERRY_PATCH_COUNT - eastCount },
  ];
  const cells: { cell: number; colour: BerryColour }[] = [];
  const doors = new Set(
    places.flatMap(({ mill, granary, plots, tents }) => [mill!, granary!, ...plots, ...tents].map((b) => b.door)),
  );

  for (const site of [plaza, ...terrain.wilds.map((w) => w.site)]) {
    const corner = site - (cellI(terrain, site) % PART_SIZE) - (cellJ(terrain, site) % PART_SIZE) * terrain.size;
    for (const { onWest, count } of targets) {
      let colour: BerryColour = nextFloat(rng) < 0.5 ? 'amber' : 'violet';
      let placed = 0;
      for (let attempt = 0; attempt < 4000 && placed < count; attempt++) {
        const k = nextInt(rng, PART_SIZE * PART_SIZE);
        const c = corner + Math.floor(k / PART_SIZE) * terrain.size + (k % PART_SIZE);
        if (terrain.cells[c] !== Cell.Grass || !reachable[c] || isWestOfRiver(terrain, c) !== onWest || doors.has(c))
          continue;
        if (cellDistance(terrain, c, site) < BUSH_FROM_PLAZA) continue;
        if (cells.some((p) => cellDistance(terrain, p.cell, c) < BUSH_APART)) continue;
        cells.push({ cell: c, colour });
        colour = colour === 'amber' ? 'violet' : 'amber';
        placed++;
      }
    }
  }

  return cells.map(({ cell, colour }, id) => ({
    id,
    kind: colour,
    cell,
    portions: PATCH_CAPACITY - nextInt(rng, 3),
    capacity: PATCH_CAPACITY,
    regrowth: 0,
    active: true,
  }));
}

function randomWalkableNear(terrain: Terrain, centre: number, radius: number, rng: RngState): number {
  for (let attempt = 0; attempt < 50; attempt++) {
    const i = cellI(terrain, centre) + nextInt(rng, radius * 2 + 1) - radius;
    const j = cellJ(terrain, centre) + nextInt(rng, radius * 2 + 1) - radius;
    if (inBounds(terrain, i, j) && isWalkableType(terrain.cells[cellIndex(terrain, i, j)] ?? Cell.Water))
      return cellIndex(terrain, i, j);
  }
  return centre;
}

function createVillagers(
  seed: string,
  terrain: Terrain,
  villages: readonly VillagePlaces[],
  names: readonly string[],
  allPatches: FoodPatch[],
  gen: RngState,
  elders: number,
  sameTalents: boolean,
): Villager[] {
  const villagers: Villager[] = [];
  // They came in through the part of the land their village is in, and know nothing of the others.
  const bushesOf = villages.map(({ plaza }) =>
    allPatches.filter((p) => partOf(terrain, p.cell) === partOf(terrain, plaza)),
  );
  // Stamina, sociability and restfulness have their own stream, so adding them left the world's layout as it was.
  const traits = deriveRng(seed, 'traits');
  // So do strength and intelligence, added later.
  const abilities = deriveRng(seed, 'abilities');
  // Sites each settler scouted on the way in: their own stream, so the rest of the world is drawn as before.
  const scouting = deriveRng(seed, 'scouting');
  // Who is an elder: their own stream too. They remember years like the ones here.
  const remembered = villages.map(({ fields }, n) => yearGrowth(bushesOf[n]!.length, fields.length));
  const oldestFirst = shuffledIds(deriveRng(seed, 'elders'));
  const elderIds = new Set(oldestFirst.slice(0, elders));
  // As many are old however many remember, so that comparing villages with and without elders compares memory alone.
  const oldIds = new Set(oldestFirst.slice(0, ELDER_COUNT));
  for (let id = 0; id < VILLAGER_COUNT; id++) {
    // They take turns between the villages, and fill the tents of each in turn.
    const n = id % villages.length;
    const places = villages[n]!;
    const patches = bushesOf[n]!;
    const tent = Math.floor(id / villages.length) % places.tents.length;
    const home = (n === 0 ? 0 : villages[0]!.tents.length) + tent;
    const door = places.tents[tent]?.door ?? places.plaza;
    const start = randomWalkableNear(terrain, door, 3, gen);
    // Settlers know the sites near the camp, one further afield, and SCOUTED_SITES more seen on the way in.
    const known = patches.filter(
      (p) =>
        cellDistance(terrain, p.cell, door) <= HOME_KNOWLEDGE_RADIUS ||
        cellDistance(terrain, p.cell, start) <= PERCEPTION_RADIUS,
    );
    const extra = patches[nextInt(gen, patches.length)];
    if (extra && !known.includes(extra)) known.push(extra);
    for (let k = 0; k < SCOUTED_SITES; k++) {
      const scouted = patches[nextInt(scouting, patches.length)];
      if (scouted && !known.includes(scouted)) known.push(scouted);
    }
    const memory: Memory[] = known
      .slice(0, MEMORY_SIZE)
      .map((p) => ({ patchId: p.id, portionsSeen: p.portions, tickSeen: 0 }));
    const clothing = nextInt(gen, CLOTHING_COLOURS);
    const hair = nextInt(gen, HAIR_COLOURS);
    const own: Traits = {
      curiosity: nextRange(gen, GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX),
      stamina: nextRange(traits, GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX),
      sociability: nextRange(traits, GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX),
      restfulness: nextRange(traits, GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX),
      strength: nextRange(abilities, GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX),
      intelligence: nextRange(abilities, GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX),
      ...createBody(seed, id),
    };
    villagers.push(
      newVillager(seed, sameTalents, {
        id,
        name: VILLAGER_NAMES[id] ?? `Villager ${id + 1}`,
        clothing,
        hair,
        traits: own,
        created: false,
        elder: elderIds.has(id),
        // The elders have begun to grow old, and nobody else has.
        ...createAge(
          seed,
          id,
          0,
          oldIds.has(id)
            ? [ELDER_YEARS[0] * lasting(own), ELDER_YEARS[1] * lasting(own)]
            : [SETTLER_YEARS[0], SETTLER_YEARS[1] * lasting(own)],
        ),
        parents: null,
        home,
        x: cellX(terrain, start),
        z: cellZ(terrain, start),
        hunger: nextRange(gen, 5, 45),
        energy: nextRange(gen, 60, 100),
        task: { kind: 'idle', untilTick: nextInt(gen, 20) },
        nextDecisionTick: id % DECISION_INTERVAL_TICKS,
        memory,
        diary: [{ tick: 0, kind: 'arrived', ...(n > 0 && { village: names[n]! }) }],
        mind: createMind(seed, id, 0, createLands(terrain), elderIds.has(id) ? remembered[n] : undefined),
      }),
    );
  }
  return villagers;
}

/** A settler's body traits. Their own stream, so they change nothing else about a seed. */
function createBody(seed: string, id: number): Pick<Traits, (typeof BODY_TRAITS)[number]> {
  const rng = deriveRng(seed, `body/${id}`);
  const any = () => nextRange(rng, GENERATED_TRAIT_MIN, GENERATED_TRAIT_MAX);
  return { coldResistance: any(), illnessResistance: any(), metabolism: any(), longevity: any() };
}

/** What sets someone apart from the next as they come into the world. */
type Arrival = Pick<
  Villager,
  | 'id'
  | 'name'
  | 'clothing'
  | 'hair'
  | 'traits'
  | 'created'
  | 'elder'
  | 'born'
  | 'lifespan'
  | 'parents'
  | 'home'
  | 'x'
  | 'z'
  | 'hunger'
  | 'energy'
  | 'task'
  | 'nextDecisionTick'
  | 'memory'
  | 'diary'
  | 'mind'
> & {
  /** From its parents. Whoever comes from elsewhere has some that fit what shows. */
  genes?: Genes;
};

/**
 * Someone new, well and with nothing behind them. Everyone is made here, field
 * by field: JavaScript engines read objects faster when all have their fields
 * in the same order (a fifth faster with 200 people).
 */
function newVillager(seed: string, sameTalents: boolean, who: Arrival): Villager {
  const { id, traits, hair } = who;
  const talents = who.genes && !sameTalents ? shownBy(who.genes).talents : createTalents(seed, id, sameTalents);
  return {
    id,
    name: who.name,
    clothing: who.clothing,
    hair,
    traits,
    talents,
    genes: who.genes ?? genesBehind(seed, id, { traits, talents, hair }),
    nature: createNature(seed, id),
    mood: 0,
    created: who.created,
    elder: who.elder,
    born: who.born,
    lifespan: Math.round(who.lifespan * lasting(traits)),
    parents: who.parents,
    home: who.home,
    partner: null,
    raisedBy: null,
    x: who.x,
    z: who.z,
    hunger: who.hunger,
    energy: who.energy,
    health: 100,
    warmth: 100,
    company: 100,
    companion: null,
    shuns: null,
    withIll: { days: 0, points: 0 },
    sick: null,
    alive: true,
    task: who.task,
    path: [],
    pathIndex: 0,
    nextDecisionTick: who.nextDecisionTick,
    memory: who.memory,
    events: [],
    diary: who.diary,
    carrying: null,
    herbs: [],
    carryCount: 0,
    lastHarm: null,
    healthLost: 0,
    learning: createLearning(seed, id),
    mind: who.mind,
    skills: createSkills(),
    timeSpent: createTimeSpent(),
    recentWork: [],
    rng: deriveRng(seed, `agent/${id}`),
    companyRng: deriveRng(seed, `company/${id}`),
  };
}

/** The settlers in a random order: the elders are the first of them. */
function shuffledIds(rng: RngState): number[] {
  const ids = Array.from({ length: VILLAGER_COUNT }, (_, id) => id);
  return ids.map(() => ids.splice(nextInt(rng, ids.length), 1)[0]!);
}

/** Sites a resident knows on arrival: near its home door, or within sight of where it starts. */
function knownSites({ terrain, patches }: World, door: number, start: number): FoodPatch[] {
  return patches.filter(
    (p) =>
      (p.kind === 'amber' || p.kind === 'violet') &&
      (cellDistance(terrain, p.cell, door) <= HOME_KNOWLEDGE_RADIUS ||
        cellDistance(terrain, p.cell, start) <= PERCEPTION_RADIUS),
  );
}

/** Adds someone to a running world, this many years old: well, with average needs, and nothing learned. Its streams are new, named by its id. */
function addVillager(
  world: World,
  who: Omit<
    Arrival,
    'id' | 'elder' | 'born' | 'lifespan' | 'hunger' | 'energy' | 'nextDecisionTick' | 'diary' | 'mind'
  >,
  years: readonly [number, number],
): Villager {
  const { seed, tick } = world;
  const id = headcount(world);
  const villager = newVillager(seed, world.sameTalents, {
    ...who,
    id,
    elder: false,
    ...createAge(seed, id, tick, years),
    hunger: 30,
    energy: 80,
    nextDecisionTick: tick,
    diary: [],
    mind: createMind(seed, id, tick, createLands(world.terrain)),
  });
  world.villagers.push(villager);
  return villager;
}

/**
 * Adds a villager made by the player (Create a villager). It moves into the
 * home with the most room, starts at that village's plaza, and knows the berry sites near
 * that home like everyone else, minus the one random extra site, so no random
 * draws are taken from existing streams. Validation is in commands.ts.
 */
export function addCreatedVillager(world: World, name: string, traits: Traits, looks?: Looks): Villager {
  const { terrain } = world;
  const id = headcount(world);
  const home = homeForNewcomer(world);
  const start = world.villages[world.homes[home]!.village]!.places.plaza;
  const villager = addVillager(
    world,
    {
      name,
      // Without chosen looks (saves from before looks could be chosen), colours follow the id.
      clothing: looks?.clothing ?? id % CLOTHING_COLOURS,
      hair: looks?.hair ?? id % HAIR_COLOURS,
      traits: { ...traits },
      created: true,
      parents: null,
      home,
      x: cellX(world.terrain, start),
      z: cellZ(world.terrain, start),
      memory: knownSites(world, doorOf(world, world.homes[home]), start)
        .slice(0, MEMORY_SIZE)
        .map((p) => ({ patchId: p.id, portionsSeen: p.portions, tickSeen: world.tick })),
      task: { kind: 'idle', untilTick: world.tick },
    },
    NEWCOMER_YEARS,
  );
  const region = (terrain.regions[start] ?? Region.None) as RegionId;
  record(villager, { tick: world.tick, kind: 'joined', region });
  return villager;
}

/**
 * A child is born, and stays in its parents' home (families.ts). It knows
 * nothing, food included. Its name is new to the village. Its traits, talents
 * and hair come from its parents (genes.ts), its clothes and its nature don't.
 */
export function addNewborn(world: World, parents: readonly [Villager, Villager]): Villager {
  const id = headcount(world);
  const gen = deriveRng(world.seed, `born/${id}`);
  const door = homeDoor(world, parents[0]);
  const names = [...world.villagers, ...world.ancestors].map((p) => p.name);
  const genes = inherit(world.seed, id, parents[0].genes, parents[1].genes);
  const { traits, hair } = shownBy(genes);
  return addVillager(
    world,
    {
      name: freshName(names, gen),
      clothing: nextInt(gen, CLOTHING_COLOURS),
      hair,
      traits,
      genes,
      created: false,
      parents: [parents[0].id, parents[1].id],
      home: parents[0].home,
      x: cellX(world.terrain, door),
      z: cellZ(world.terrain, door),
      memory: [],
      task: { kind: 'rest', destination: door, resting: true },
    },
    [0, 0],
  );
}

/** Half a year old, it stands on its own feet. Its experience of the world begins here: all it keeps from before is who fed it. */
export function setOut(world: World, v: Villager): void {
  const { ties } = v.mind.beliefs;
  letGo(world, v);
  v.mind = createMind(world.seed, v.id, world.tick, createLands(world.terrain));
  v.mind.beliefs.ties = ties;
  rememberBabyhood(v);
  v.task = { kind: 'idle', untilTick: world.tick };
  v.nextDecisionTick = world.tick;
}
