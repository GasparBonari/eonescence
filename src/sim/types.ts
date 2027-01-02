import type { Network } from './network';
import type { RngState } from './rng';

// ── Terrain ─────────────────────────────────────────────────────────────────

/** Named places, so events can say where things happened. Index into REGIONS. */
export const Region = {
  None: 0,
  Village: 1,
  Fields: 2,
  Mill: 3,
  Bridge: 4,
  RiverBank: 5,
  Woods: 6,
  EastMeadow: 7,
  River: 8,
  Graveyard: 9,
  /** Open land in the parts of a wide valley where the village isn't. */
  FarMeadow: 10,
  OldBridge: 11,
} as const;
export type RegionId = (typeof Region)[keyof typeof Region];

/** Name and the phrase used in event text, e.g. "by the bridge". */
export const REGIONS: Record<RegionId, { name: string; phrase: string }> = {
  0: { name: 'Valley', phrase: 'in the valley' },
  1: { name: 'Village', phrase: 'in the village' },
  2: { name: 'Wheat fields', phrase: 'by the fields' },
  3: { name: 'Mill', phrase: 'near the mill' },
  4: { name: 'Bridge', phrase: 'by the bridge' },
  5: { name: 'River bank', phrase: 'on the river bank' },
  6: { name: 'Woods', phrase: 'in the woods' },
  7: { name: 'East meadow', phrase: 'in the east meadow' },
  8: { name: 'River', phrase: 'at the river' },
  9: { name: 'Graveyard', phrase: 'by the graveyard' },
  10: { name: 'Far meadows', phrase: 'in the far meadows' },
  11: { name: 'Old bridge', phrase: 'by an old bridge' },
};

export interface Building {
  /** Top-left cell of a 2×2 footprint. */
  cell: number;
  /** The walkable cell in front of the door. */
  door: number;
}

/** A tent's pitch: one cell, with the walkable cell in front of its flap. */
export interface Pitch {
  cell: number;
  door: number;
}

/** Where one person can be buried: the middle of the grave, and the walkable cell it is dug from. */
export interface GravePlot {
  x: number;
  z: number;
  spot: number;
}

/** The land: generated from the seed, and what stands on it. Only `changeLand` (land.ts) changes its cells afterwards. */
export interface Terrain {
  /** Cells along each side of the map, a square of parts (terrain.ts). */
  size: number;
  /** Cell type per cell (see grid.ts `Cell`). */
  cells: Uint8Array;
  /** Region id per cell. */
  regions: Uint8Array;
  /** Cells of the bridge in the part of the land the first village stands in, west to east. */
  bridge: number[];
  /** The other parts of a wide valley, where nobody lives: the middle of the open ground of each, and its old bridge, west to east. */
  wilds: { site: number; bridge: number[] }[];
  /** Walkable cells next to a tree that people can get to: where wood can be cut. */
  woodcuts: number[];
  /** The same, and those next to a stump or a young tree: where fallen branches lie and herbs grow. */
  undergrowth: number[];
}

/** A tree that was felled, and is a stump or a young tree now (woods.ts): when that was, and when it will be back. */
export interface Felled {
  cell: number;
  tick: number;
  back: number;
}

/** Where everything of a village stands. */
export interface VillagePlaces {
  /** Cell where the village paths meet. */
  plaza: number;
  /** Where tents stand or stood, near the campfire. A founded village gets more as people come. */
  tents: Pitch[];
  /** Cottage plots near the plaza: marked from the start, built by villagers. */
  plots: Building[];
  /** Villages that were there from the start have one: it came with the land. */
  mill: Building | null;
  /** Fenced field rectangles: top-left cell, width and depth in cells; `edges`: walkable cells beside it, where it is harvested. */
  fields: { cell: number; width: number; depth: number; edges: number[] }[];
  /** The granary's plot near the plaza, built by villagers: marked from the start, or once a founded village has its first field (planting.ts). Null until then. */
  granary: Building | null;
  /** The campfire, beside the plaza, and the walkable cells close round it to sit on. */
  campfire: { cell: number; spots: number[] };
  /** The graveyard: its top-left cell, width and depth in cells, and its graves in the order they are used. */
  graveyard: { cell: number; width: number; depth: number; graves: GravePlot[] };
}

// ── Food ────────────────────────────────────────────────────────────────────

export type BerryColour = 'amber' | 'violet';
/** Food that comes back by itself, so that what someone last saw there is only a guess: bushes, and the pool in a part's river where its fish gather (fish.ts). */
export const WILD_FOODS = ['amber', 'violet', 'fish'] as const;
export type WildFood = (typeof WILD_FOODS)[number];
/** Grain is only eaten from the granary. */
export type FoodKind = WildFood | 'drop' | 'grain';
/** What a food site is: a berry bush, a pool with fish, a food drop, or the granary. */
export type PatchKind = WildFood | 'drop' | 'granary';
export const BERRY_COLOURS = ['amber', 'violet'] as const;
/** Hidden from villagers: which colour nourishes and which is hardy but harmful. */
export type BerryRole = 'nourishing' | 'hardy';

export interface FoodPatch {
  /** Stable index into World.patches. */
  readonly id: number;
  readonly kind: PatchKind;
  readonly cell: number;
  portions: number;
  capacity: number;
  /** Fractional regrowth carried between ticks. */
  regrowth: number;
  /** Food drops are removed from play once empty; bushes and pools stay. */
  active: boolean;
  /** Villagers planted it; and until it is as big as a wild bush, how far it is (0–1). */
  planted?: Planted;
  young?: number;
  /** Of a pool: caught there since when, and whether few are left (fish.ts). */
  caught?: { since: number; portions: number; few: boolean };
}

/** What villagers dig ground for (planting.ts). */
export const CROPS = ['field', 'bush'] as const;
export type Crop = (typeof CROPS)[number];

/** Ground being dug, or where that would be: the cell of the bush or the top-left one of the field, the trips' work done and when last, and by whom. */
export interface Digging {
  cell: number;
  work: number;
  tick: number;
  berry: BerryColour | null;
  by: number[];
}

/** A field or bush that villagers made: when, who dug for it, and the portions it has brought since the season began that they count from then. */
export interface Planted {
  tick: number;
  by: number[];
  brought: number;
}

// ── Villagers ───────────────────────────────────────────────────────────────

export type Activity = 'standing' | 'walking' | 'eating' | 'resting' | 'dead' | 'working' | 'inside' | 'held';
export const ACTIVITY_CODES: Record<Activity, number> = {
  standing: 0,
  walking: 1,
  eating: 2,
  resting: 3,
  dead: 4,
  working: 5,
  inside: 6,
  // A baby in someone's arms. In a snapshot, whom it is with is then who holds it.
  held: 7,
};
/** What a villager carries. */
export type Carried = 'wood' | 'grain' | 'herbs' | 'firewood' | 'body' | 'baby';
/** The herbs that grow by the trees. One of them heals, not the same one in every world (World.herbs). */
export const HERBS = ['yarrow', 'tansy', 'mallow', 'borage'] as const;
export type HerbKind = (typeof HERBS)[number];
/** Snapshot activity code = activity + CARRY_CODE_STEP × carry code. Herbs add their index in HERBS to theirs, so the next code is as many further on. */
export const CARRY_CODES: Record<Carried, number> = {
  wood: 1,
  grain: 2,
  firewood: 3,
  body: 4,
  herbs: 5,
  baby: 5 + HERBS.length,
};
export const CARRY_CODE_STEP = 8;
/**
 * What has become of a body; 'madeRoom' once somebody else was buried in its grave, 'gone' if nobody ever buried it. The dead carry nothing, so in a
 * snapshot this takes the place of their carry code.
 */
export type BodyState = 'lying' | 'carried' | 'atGrave' | 'buried' | 'madeRoom' | 'gone';
export const BODY_CODES: Record<BodyState, number> = {
  lying: 0,
  carried: 1,
  atGrave: 2,
  buried: 3,
  madeRoom: 4,
  gone: 5,
};
/** Added to the snapshot activity code while the villager is ill. */
export const SICK_CODE = 128;

export type Task =
  | { kind: 'idle'; untilTick: number }
  | { kind: 'wander'; destination: number }
  /** Scouting: walking somewhere to see what food is there. */
  | { kind: 'scout'; destination: number }
  /** `secondHelping`: still hungry after a portion, so claiming another from the same food. */
  | {
      kind: 'forage';
      patchId: number;
      destination: number;
      secondHelping: boolean;
      /** What it had last seen of that food, and when, as it set out. */
      seen: Pick<Memory, 'portionsSeen' | 'tickSeen'>;
      /** Whose news it goes by. */
      by?: number;
      /** Fishing: when it catches one, or gives up. */
      untilTick?: number;
    }
  /** A search for food that gives up at `giveUpTick`. */
  | { kind: 'explore'; destination: number; giveUpTick: number }
  /** `by`: whose news of this food it went by. */
  | { kind: 'eat'; patchId: number; untilTick: number; by?: number }
  | { kind: 'rest'; destination: number; resting: boolean }
  /** Cutting wood: walking to a spot by a tree, then cutting until `untilTick` (null while walking). */
  | { kind: 'chop'; destination: number; untilTick: number | null }
  /** Gathering fallen branches for the campfire: walking to a spot by a tree, then until `untilTick` (null while walking). */
  | { kind: 'gather'; destination: number; untilTick: number | null }
  /** Harvesting grain: walking to the edge of field `field` (index into the fields of its village), then reaping until `untilTick`. */
  | { kind: 'harvest'; field: number; destination: number; untilTick: number | null }
  /** Digging ground for a field or a bush: walking there, then until `untilTick` (null while walking). */
  | { kind: 'dig'; crop: Crop; cell: number; destination: number; untilTick: number | null }
  /** Carrying wood or grain to the granary, wood to a cottage plot (index into the plots of its village), or firewood to the campfire. */
  | { kind: 'deliver'; destination: number; to: 'granary' | 'campfire' | 'bridge' | number }
  /** A healer picking herbs, these doses: walking to a spot by a tree, then picking until `untilTick` (null while walking). */
  | { kind: 'pickHerbs'; herbs: HerbKind[]; destination: number; untilTick: number | null }
  /** Taking herbs to a sick villager. */
  | { kind: 'treat'; patientId: number; destination: number }
  /** Going to see someone, and staying beside them until `untilTick` (set on arrival). `away`: it goes to another village for them, to stay so many ticks. */
  | {
      kind: 'visit';
      hostId: number;
      destination: number;
      untilTick: number | null;
      away?: { village: string; stay: number };
    }
  /** Walking to a body that lies unburied. */
  | { kind: 'fetchBody'; bodyId: number; destination: number }
  /** Carrying a body to grave `plot` (index into the graves of its village), then digging until `untilTick` (null while walking). */
  | { kind: 'bury'; plot: number; destination: number; untilTick: number | null }
  /** Going home to stay inside, or (`fire`) to sit by the campfire; `inside` once there. */
  | { kind: 'shelter'; destination: number; inside: boolean; since: number; fire: boolean }
  /** Lighting the campfire, or putting more wood on: walking there, then until `untilTick` (null while walking). */
  | { kind: 'lightFire'; destination: number; untilTick: number | null }
  /** Mending its tent: walking home, then mending until `untilTick` (null while walking). */
  | { kind: 'mend'; destination: number; untilTick: number | null }
  /** Going to a hungry baby or child, then feeding it until `untilTick` (null while walking): a baby in its arms. */
  | { kind: 'feed'; babyId: number; destination: number; untilTick: number | null }
  /** Bringing the baby in its arms home, to have its hands free for what it means to do. */
  | { kind: 'bringHome'; destination: number }
  /** On its way to live elsewhere, or first to a baby that comes too (moving.ts). */
  | { kind: 'move'; destination: number }
  /** A child staying with someone, wherever they go. `resting`: they are asleep, and it lies down beside them. */
  | { kind: 'follow'; leaderId: number; destination: number; resting: boolean }
  /** A baby in the arms of `by`. */
  | { kind: 'held'; by: number }
  | { kind: 'dead' };

/** What the villager believes about a food site; may be out of date. */
export interface Memory {
  patchId: number;
  portionsSeen: number;
  tickSeen: number;
  /** It saw this on a scouting trip of its own: news that helps someone is then a result of scouting. */
  scouted?: true;
  /** Who told it that there is food here, until it has seen for itself. */
  by?: number;
}

export type VillagerEvent =
  | {
      tick: number;
      kind: 'ate';
      food: FoodKind;
      region: RegionId;
      hungerRelief: number;
      /** Points of illness it brought on. */
      illness: number;
      /** Taken from the granary rather than a bush. */
      stored?: boolean;
    }
  /** It left the rest of the berries: another portion wasn't worth the illness it expected (Learning.lastPortion). */
  | { tick: number; kind: 'leftBerries'; food: BerryColour; region: RegionId }
  | { tick: number; kind: 'emptyPatch'; food: PatchKind; region: RegionId }
  | { tick: number; kind: 'found'; food: PatchKind; region: RegionId }
  | { tick: number; kind: 'noticedDrop'; region: RegionId }
  | { tick: number; kind: 'unreachable'; food: PatchKind; region: RegionId }
  | { tick: number; kind: 'exploring'; region: RegionId; knewFood: boolean }
  | { tick: number; kind: 'starving' }
  | { tick: number; kind: 'joined'; region: RegionId }
  | { tick: number; kind: 'sawIll'; neighbourId: number; food: BerryColour; region: RegionId }
  /** A neighbour told it that a food site has food, or that one it counted on is empty. */
  | { tick: number; kind: 'told'; neighbourId: number; food: PatchKind; region: RegionId; empty: boolean }
  /** An elder told it that less food grows in the season to come. */
  | { tick: number; kind: 'toldSeason'; neighbourId: number; season: Season }
  /**
   * A neighbour told it something about the world it didn't know, and who had found that out. `herb`: that this one heals
   * (not kept at first). `at`: the village where somebody of another one told it, or null on open land.
   */
  | {
      tick: number;
      kind: 'toldFact';
      neighbourId: number;
      topic: Topic;
      from: number;
      herb?: HerbKind;
      at?: string | null;
    }
  /** A neighbour told it what a berry is worth, in reward points: what the neighbour's own network expects of it. */
  | { tick: number; kind: 'toldBerry'; neighbourId: number; food: WildFood; value: number }
  | { tick: number; kind: 'died'; cause: DeathCause }
  /** Consecutive deliveries of the same thing are counted in one event. */
  | { tick: number; kind: 'delivered'; item: Carried; count: number; to: 'granary' | 'cottage' | 'campfire' | 'bridge' }
  | { tick: number; kind: 'builtGranary' }
  /** It brought the last log to a bridge, with so many others. `cell`: its middle. */
  | { tick: number; kind: 'builtBridge'; cell: number; others: number }
  | { tick: number; kind: 'builtCottage'; region: RegionId }
  | { tick: number; kind: 'movedIn'; region: RegionId; built: boolean }
  /** It moved (families.ts): out of a tent into a cottage, to live with its partner, for more room, or as a child `with` a parent. */
  | {
      tick: number;
      kind: 'movedHome';
      region: RegionId;
      to: Home['kind'];
      why: 'cottage' | 'partner' | 'room' | 'child';
      with: number | null;
    }
  /** It moved from one village (not kept before version 52) to another, which it founded with `others` more, or joined. `again`: nobody lived there any more. */
  | { tick: number; kind: 'settled'; village: string; founded: boolean; others: number; from?: string; again?: boolean }
  /** It made up its mind to live in another village, or on open land (null), with so many other grown-ups who go there or live there; or to stay after all. */
  | { tick: number; kind: 'leaving'; village: string | null; others: number }
  | { tick: number; kind: 'staying'; village: string | null }
  | { tick: number; kind: 'becameCouple'; neighbourId: number }
  /** One of a couple came to be worth nothing to the other any more. */
  | { tick: number; kind: 'parted'; neighbourId: number }
  | { tick: number; kind: 'born'; parents: readonly [number, number] }
  | { tick: number; kind: 'hadChild'; childId: number; neighbourId: number }
  /** It gave a baby some of its own food: this many points of hunger; and, for the baby, who fed it. */
  | { tick: number; kind: 'fedBaby'; babyId: number; points: number }
  | { tick: number; kind: 'wasFed'; neighbourId: number; points: number }
  /** It took in a baby with nobody left to look after it; and, for the baby, who did. */
  | { tick: number; kind: 'tookIn'; babyId: number }
  | { tick: number; kind: 'takenIn'; neighbourId: number }
  /** Warmth fell low enough to cost health, in a cold spell or a storm, and where it was. */
  | { tick: number; kind: 'cold'; storm: boolean; where: 'outside' | 'tent' | 'cottage' }
  | { tick: number; kind: 'mended' }
  /** A field or a bush (`food`) that it dug for, with `others` more, is there. */
  | { tick: number; kind: 'planted'; crop: Crop; food: BerryColour | null; others: number }
  /** The first time it saw what one of them brought in a season. */
  | { tick: number; kind: 'sawYield'; crop: Crop; portions: number }
  /** It went to see someone, and was with them. `village`: theirs, if that is where they were and it lives in another. */
  | { tick: number; kind: 'visited'; neighbourId: number; region: RegionId; village?: string }
  /** Lit the campfire, or (`fed`) put more wood on while it still burned. */
  | { tick: number; kind: 'litFire'; fed: boolean }
  | { tick: number; kind: 'caughtCold' }
  | { tick: number; kind: 'recovered'; days: number }
  /** A dose of a herb given or taken, and the points of illness it took away: 0 if that herb does nothing. */
  | { tick: number; kind: 'gaveHerbs'; patientId: number; herb: HerbKind; points: number }
  | { tick: number; kind: 'tookHerbs'; healerId: number; herb: HerbKind; points: number }
  | { tick: number; kind: 'tentDamaged' }
  /** Fell ill from being near a body left unburied. */
  | { tick: number; kind: 'caughtFromBody'; bodyId: number }
  /** Fell ill from keeping an ill person company. */
  | { tick: number; kind: 'caughtFromPerson'; from: number }
  /** It buried someone; and, for the dead, who buried them. */
  | { tick: number; kind: 'buried'; bodyId: number }
  | { tick: number; kind: 'wasBuried'; neighbourId: number };

/**
 * What a villager's diary keeps of its life (diary.ts): some of the events above, most of them only the first time,
 * and moments only the diary records.
 */
export type DiaryEntry =
  | Extract<
      VillagerEvent,
      {
        kind:
          | 'joined'
          | 'ate'
          | 'leftBerries'
          | 'sawIll'
          | 'toldSeason'
          | 'toldFact'
          | 'toldBerry'
          | 'delivered'
          | 'builtGranary'
          | 'builtBridge'
          | 'builtCottage'
          | 'movedIn'
          | 'movedHome'
          | 'settled'
          | 'leaving'
          | 'staying'
          | 'becameCouple'
          | 'parted'
          | 'born'
          | 'hadChild'
          | 'fedBaby'
          | 'tookIn'
          | 'takenIn'
          | 'mended'
          | 'planted'
          | 'sawYield'
          | 'litFire'
          | 'visited'
          | 'gaveHerbs'
          | 'tookHerbs'
          | 'buried'
          | 'died'
          | 'wasBuried';
      }
    >
  /** It came with the first settlers. `village`: to which, if that wasn't the first. */
  | { tick: number; kind: 'arrived'; village?: string }
  /**
   * The first time it learned one of these from its own life, or (`of`) from what it saw become of a neighbour. `value`:
   * health starving costs a day, ticks of rest after a collapse, health an illness cost, points of illness a body
   * brought on in a day or an ill person's company did, or points of illness a dose of `herb` took away (`of`: who gave it).
   */
  | {
      tick: number;
      kind: 'foundOut';
      topic: 'starving' | 'collapse' | 'illness' | 'bodies' | 'catching' | 'herbs';
      value: number;
      of: number | null;
      herb: HerbKind | null;
    }
  /** The first in the village to give the herb that heals. */
  | { tick: number; kind: 'foundHerb'; herb: HerbKind; patientId: number }
  /**
   * That day changed what it expects (shaping.ts): points of health or illness, or ticks of rest. `before` is null if it
   * knew nothing of it. `of`: whom it saw it happen to, whose body it was, or who gave the herb; null for its own life.
   */
  | {
      tick: number;
      kind: 'shaped';
      topic: ShapedTopic;
      part: ShapedPart;
      before: number | null;
      after: number;
      of: number | null;
    }
  /** Its network came to expect more of this berry than of the other, in reward points, with both at hand (PREFERENCE_PROBE). */
  | { tick: number; kind: 'prefers'; food: BerryColour; expects: Record<BerryColour, number> }
  /** A cold spell or storm is over: where it spent most of it, and the health it cost, the illness it brought on included. */
  | { tick: number; kind: 'weathered'; sky: 'cold' | 'storm'; place: Place; lost: number }
  /** Its health fell below CLOSE_CALL_HEALTH: how low, from what, and when it was out of danger. */
  | { tick: number; kind: 'closeCall'; cause: Harm; lowest: number; over: number | null }
  /** Got over an illness that had become serious. */
  | { tick: number; kind: 'gotWell'; days: number; worst: number; cause: IllnessCause }
  /** Someone who shared its tent or cottage died, and was neither its partner nor one of those closest to it. */
  | { tick: number; kind: 'lostHousemate'; neighbourId: number; cause: DeathCause; home: 'tent' | 'cottage' }
  /**
   * Its partner died, or one of the CLOSEST_KEPT who had done it most good of all who were alive. `company`: the days they
   * had been together and what one of them did for it, if that was good. `asGood`: who alive did it as much good a day.
   */
  | {
      tick: number;
      kind: 'lostClose';
      neighbourId: number;
      cause: DeathCause;
      partner: boolean;
      home: 'tent' | 'cottage' | null;
      company: { days: number; perDay: number } | null;
      asGood: number | null;
    }
  /** Somebody's company came to do it as much good a day as that of those it had `lost`, when nobody's did. */
  | { tick: number; kind: 'asGoodAs'; neighbourId: number; lost: number[]; perDay: number }
  /** The first person whose company it found does it good, by this many points a day. */
  | { tick: number; kind: 'goodCompany'; neighbourId: number; perDay: number }
  /** Half a year old, it left home for the first time. */
  | { tick: number; kind: 'setOut' }
  /** Turned ADULT_YEARS, or as old as its body begins to grow old at (oldFrom, body.ts). */
  | { tick: number; kind: 'grewUp' }
  | { tick: number; kind: 'grewOld' };

/** Somebody who heard of something for the first time, by id, and what its diary says of that. */
export interface Pupil {
  id: number;
  entry: Extract<DiaryEntry, { kind: 'toldFact' | 'toldBerry' | 'toldSeason' }>;
}

export type IllnessCause = 'food' | 'cold' | 'body' | 'person';

/** An illness in progress. */
export interface Illness {
  /** 0–100: how ill it is now. */
  level: number;
  /** The worst it got, and health lost to it, since it fell ill. */
  worst: number;
  healthLost: number;
  since: number;
  /** What it first fell ill from. */
  cause: IllnessCause;
}

export const DEATH_CAUSES = ['starvation', 'sickness', 'cold', 'old age'] as const;
export type DeathCause = (typeof DEATH_CAUSES)[number];
/** What costs health, and so can be survived. */
export type Harm = Exclude<DeathCause, 'old age'>;

/** Someone who died, and what has become of the body. It lies where the dead villager's x and z say. */
export interface Death {
  /** The villager's id. */
  id: number;
  tick: number;
  cause: DeathCause;
  /** Where they died. */
  region: RegionId;
  /** Who is carrying the body, or digging its grave. */
  carrier: number | null;
  /** Its grave (a village's number, and an index into the graves there), who dug it and when; null until buried. */
  grave: { village: number; plot: number; by: number; tick: number } | null;
  /** Where it lay, if nobody ever buried it and nothing is left of it. */
  gone?: { x: number; z: number };
  /** The illness the body has brought on since the last day of it was learned from: points, and who caught it. */
  spread: { points: number; caught: number[] };
}

/**
 * Each trait scales one rule; 1 is the village norm.
 * curiosity: how far a search for food goes. stamina: divides the energy cost of
 * walking and standing. sociability: how far away it notices a neighbour's meal.
 * restfulness: how strongly tiredness pulls it to rest, so how early it stops to rest.
 * strength: divides the time to cut wood and reap grain, and sets how much it carries (loadOf). It is what a
 * villager has when grown up: a child and the old have less (ages.ts).
 * intelligence: multiplies how fast its food network learns, and how much what it
 * sees happen to neighbours counts among the facts it learns. It adds no knowledge.
 * The other four are the body's (body.ts): each does one thing better and another worse, and no choice reads them.
 */
export interface Traits {
  curiosity: number;
  stamina: number;
  sociability: number;
  restfulness: number;
  strength: number;
  intelligence: number;
  coldResistance: number;
  illnessResistance: number;
  metabolism: number;
  longevity: number;
}

/** A created villager's colours: indices into the renderer's clothing and hair palettes. */
export interface Looks {
  clothing: number;
  hair: number;
}

export const BODY_TRAITS = ['coldResistance', 'illnessResistance', 'metabolism', 'longevity'] as const;
export const TRAIT_KEYS: readonly (keyof Traits)[] = [
  'curiosity',
  'stamina',
  'sociability',
  'restfulness',
  'strength',
  'intelligence',
  ...BODY_TRAITS,
];

/** Work a villager gets better at by doing it. building: cutting and carrying wood. farming: reaping and carrying grain. healing: how much its herbs help. */
export const SKILLS = ['building', 'farming', 'healing'] as const;
export type Skill = (typeof SKILLS)[number];
/** level: 0 (no practice) to 1. loads: how many it has delivered (doses of herbs that helped, for healing). */
export type Skills = Record<Skill, { level: number; loads: number }>;
/** The jobs a villager has a talent for. foraging: how far off it spots food on a scouting trip. */
export const JOBS = [...SKILLS, 'foraging'] as const;
export type Job = (typeof JOBS)[number];
/** Genes that do nothing: the measure of what chance alone does to a village (genes.ts). */
export const SILENT_GENES = [
  'silent1',
  'silent2',
  'silent3',
  'silent4',
  'silent5',
  'silent6',
  'silent7',
  'silent8',
  'silent9',
  'silent10',
] as const;
export type GeneKey = keyof Traits | Job | (typeof SILENT_GENES)[number];
/** The two genes someone has of a kind. A child has the first from its first parent and the second from the other. */
export type GenePair = readonly [number, number];
export type Genes = Readonly<Record<GeneKey | 'hair', GenePair>>;
/** Kinds of work. Villagers may do any (skills.ts, canDo); these group it for headless comparison with fixed roles. */
export const ROLES = ['builder', 'farmer', 'forager', 'healer'] as const;
export type VillagerRole = (typeof ROLES)[number];

/** Who someone is: this never changes, and stays known after death. */
export interface Person {
  /** Its number for good (people.ts), and its place in snapshot buffers. */
  readonly id: number;
  readonly name: string;
  /** Index into the renderer's clothing palette. */
  readonly clothing: number;
  readonly hair: number;
  readonly traits: Traits;
  /** Added by the player (Create a villager) rather than generated with the world. */
  readonly created: boolean;
  /** One of the settlers who came old, who has known years like the ones here: remembers how much food grows in each season, and tells neighbours. */
  readonly elder: boolean;
  /** The tick it was born at, before the first one for whoever came grown up. Null if it died before villagers had ages (engine 36). */
  readonly born: number | null;
  /** Its parents, by id. Null for whoever came from elsewhere. */
  readonly parents: readonly [number, number] | null;
}

/** Child, adult or old, by age (ages.ts). Words for the interface and the scene: no choice reads them. */
export type Stage = 'child' | 'adult' | 'old';

export interface Villager extends Person {
  /** Ticks it lives if nothing else kills it. Hidden: neither villagers nor the interface may read it. */
  readonly lifespan: number;
  /**
   * How good it is at each job, as a share of the usual result. Hidden: neither villagers nor the interface may read
   * it. What a villager knows of it is what its own work brought (Beliefs.brings).
   */
  readonly talents: Readonly<Record<Job, number>>;
  /** What it passes on to its children (genes.ts). Hidden: neither villagers nor the interface may read them. */
  readonly genes: Genes;
  /**
   * What it is like to be with, on a circle from 0 to 1, and today's mood, −1 to 1 (company.ts). Hidden like talents:
   * what others know of it is what its company did for them.
   */
  readonly nature: number;
  mood: number;
  /** Index into World.homes: a tent at first, a cottage once it moves into one. */
  home: number;
  /** With whom it is a couple, by id (families.ts), or null. No choice reads it. */
  partner: number | null;
  /** Who took it in when nobody was left to look after it as a baby, by id (babies.ts), or null. No choice reads it. */
  raisedBy: number | null;
  x: number;
  z: number;
  hunger: number;
  energy: number;
  health: number;
  /** 100 is warm. Falls outside in cold spells and storms, and in a tent in a storm; below COLD_HARM_WARMTH it costs health. */
  warmth: number;
  /** 100 is content. Falls while it is alone and awake; with someone it changes by whose company it is (company.ts). */
  company: number;
  /** Whom it is with, by id, or null. */
  companion: number | null;
  /** Of those near it, whoever it would have turned to if they weren't ill. */
  shuns: number | null;
  /** Today, in the company of the ill while it was well: for how many days, and the points of illness it lays on that (catching.ts). */
  withIll: { days: number; points: number };
  /** Null while well. */
  sick: Illness | null;
  alive: boolean;
  task: Task;
  /** Remaining route as cell indices; the villager walks to path[pathIndex] next. */
  path: number[];
  pathIndex: number;
  nextDecisionTick: number;
  memory: Memory[];
  /** The latest RECENT_EVENTS things that happened to it. */
  events: VillagerEvent[];
  /** What it keeps of its whole life, oldest first (diary.ts). Decisions never read it. */
  diary: DiaryEntry[];
  carrying: Carried | null;
  /** How many logs or portions of grain: at most loadOf(). */
  carryCount: number;
  /** The doses of herbs it carries, in the order it gives them; empty unless it carries herbs. */
  herbs: HerbKind[];
  /** What last cost health, used to name the cause of death. */
  lastHarm: Harm | null;
  /** Health lost from sickness and starvation over the villager's life. */
  healthLost: number;
  learning: Learning;
  /** Choosing what to do, and learning it (activity.ts). */
  mind: Mind;
  /** What it has become better at (skills.ts). */
  skills: Skills;
  /** Ticks of its life spent on each activity, walking there included. Decisions never read it. */
  timeSpent: Record<ActivityKind, number>;
  /** Ticks spent on each job on each of the last WORK_LOG_DAYS days, oldest first (mainWork). Decisions never read it. */
  recentWork: Record<Job, number>[];
  /** This villager's own random stream. */
  rng: RngState;
  /** Another, for now and then turning to somebody at random. */
  companyRng: RngState;
}

/** What a villager did lately: over the last `days` days it worked `worked` of them, `share` of that on the job it did most. */
export interface MainWork {
  /** The job more than half of its work was, or null: too little work to tell, or no one job. */
  job: Job | null;
  days: number;
  worked: number;
  share: number;
}

/**
 * What one person can do for another that it feels in its own needs. Company, in points a day of it; a dose of their
 * herbs, in points of illness; and what came of their news of food, in points of hunger: a portion eaten where they
 * said, a walk there for nothing (below 0), or a walk spared by hearing that nothing was left. Of a baby, its company
 * while it is one ('baby'); and of whoever fed it when it was one itself, or a child, the hunger
 * that took away ('nursed').
 */
export const EXPERIENCES = ['company', 'herbs', 'fed', 'misled', 'spared', 'baby', 'nursed'] as const;
export type Experience = (typeof EXPERIENCES)[number];

/** What a villager has found someone to be worth to it (ties.ts): a fact for each kind of experience it had with them. */
export type Tie = { id: number } & Partial<Record<Experience, Fact>>;

/** What is kept of someone's life once it is buried (people.ts): what the panel shows of the dead. */
export interface Life {
  timeSpent: Villager['timeSpent'];
  skills: Skills;
  mainWork: MainWork;
  /** News of food it passed on, and how much of that helped; and times it told someone something about the world. */
  news: { told: number; helped: number };
  factsTold: number;
  /** Who did it most good: the first CLOSEST_KEPT, most first. */
  closest: Tie[];
  mind: { beliefs: Pick<Beliefs, 'brings' | 'others' | 'firewood' | 'herbRelief'>; left: Mind['left'] };
  /** What it had learned about food, with what its network expected of each option when this was written. */
  learning: Pick<Learning, 'tries' | 'seen' | 'seenFailed' | 'heard' | 'lastSeen' | 'eaten'> & {
    now: { values: Record<ForageAction, number> };
  };
  /** The latest KEPT_EVENTS. */
  events: VillagerEvent[];
  diary: DiaryEntry[];
}

/** Someone buried. */
export interface Ancestor extends Person {
  readonly death: Death;
  /** Its Life, written down short (pack.ts, with World.shapes). */
  readonly life: string;
}

// ── Learning (a value for each food choice; one that fails leads on to the next) ─

/** What a villager can choose to do when it looks for food. */
export type ForageAction = WildFood | 'explore' | 'granary' | 'drop';
/** In the order of the network's outputs: a new one goes last. */
export const FORAGE_ACTIONS: readonly ForageAction[] = ['amber', 'violet', 'explore', 'granary', 'drop', 'fish'];
/** The learning state: below or at/above HIGH_HUNGER. */
export type HungerBand = 'low' | 'high';
export const HUNGER_BANDS: readonly HungerBand[] = ['low', 'high'];
/** How villagers choose: from their learned values, or uniformly at random (the comparison baseline). */
export type ChoicePolicy = 'learning' | 'random';
export type ChoiceOutcome = 'ate' | 'failed' | 'died';

export type ValueTable = Record<HungerBand, Record<ForageAction, number>>;

/**
 * What a villager senses when it chooses, each scaled to 0–1: the network's
 * inputs. Which berry is harmful is never one of them.
 */
export const SENSES = [
  'hunger',
  'hungerAboveHalf',
  'health',
  'energy',
  'amberNear',
  'violetNear',
  'amberLikely',
  'violetLikely',
  'dryLand',
  'sitesKnown',
  'granaryNear',
  'granaryHadFood',
  'dropNear',
  'fishNear',
  'fishLikely',
] as const;
export type Sense = (typeof SENSES)[number];
/** A network value split exactly into a part per sense (SENSES order) plus a baseline, in reward points. */
export interface ValueParts {
  baseline: number;
  parts: number[];
}
/** Which learner villagers use. The app always uses one; the other exists only for headless comparison. */
export type Learner = 'table' | 'network';

/** What a villager reckons starving on the way would cost it, for food further away than its network can tell apart. */
export type WalkTolls = Partial<Record<ForageAction, number>>;

/** How a villager weighs taking grain (activity.ts): in points, one portion. */
export interface GrainChoice {
  /** The hunger and the starving it would spare itself now. */
  gain: number;
  /** The starving it may spare somebody later, if it stays in the store. */
  worth: number;
  takes: boolean;
}

/** One foraging choice exactly as it was made. */
export interface ForageDecision {
  tick: number;
  band: HungerBand;
  hunger: number;
  /** Valid actions: explore, and what the villager knew a site for; grain only if it didn't leave it in the store. */
  valid: ForageAction[];
  /** How it weighed the grain it knew of, if it did. */
  grain?: GrainChoice;
  /** The berries it thought it knew food of, and fish. A search doesn't count finding those. */
  expected: WildFood[];
  /** The villager's values for this hunger band at the moment of choosing, less what it reckoned a long walk would cost it. */
  values: Record<ForageAction, number>;
  /** What that took off, if anything. */
  tolls?: WalkTolls;
  /** What the villager sensed (network inputs, in SENSES order). */
  senses: number[];
  /** What the chosen action's value was made of (network learner only). */
  parts: ValueParts | null;
  action: ForageAction;
  /** True for a random try (or every choice under the random policy), false for the highest value. */
  random: boolean;
}

/** A choice whose outcome is not known yet. Saved with the villager, so it survives save and load. */
export interface PendingChoice {
  decision: ForageDecision;
  startHunger: number;
  /** Health lost to starvation since the decision. */
  healthLost: number;
  /** Portions eaten since the decision. */
  portions: number;
  /** What was eaten, if anything: a choice's meal comes from one patch. */
  food: FoodKind | null;
  /** Points of illness from the food itself, which neighbours can see. */
  sickness: number;
  /** How ill it was when it chose. */
  startIllness: number;
}

/** Where a failed trip leaves a villager: still looking for food, with these options, sensing this. */
export interface StillLooking {
  valid: readonly ForageAction[];
  senses: readonly number[];
  band: HungerBand;
}

/** One learning update, kept so the inspector can show the old and new value. */
export interface LearningUpdate {
  tick: number;
  /** 'own': the villager's own trip. 'neighbour': it saw a neighbour's meal, or its failed trip (social learning). */
  source: 'own' | 'neighbour';
  /** The neighbour seen, for 'neighbour' updates. */
  neighbourId: number | null;
  band: HungerBand;
  action: ForageAction;
  outcome: ChoiceOutcome;
  /** Hunger when the choice was made. */
  startHunger: number;
  hungerReduced: number;
  healthLost: number;
  /** Points of illness from the food itself. */
  sickness: number;
  portions: number;
  /** What it measured from its needs, in reward points. */
  reward: number;
  /** After a failed trip: what the learner expects of the best the villager could still do, looking on. Null after any other. The value moved toward reward + ahead. */
  ahead: number | null;
  before: number;
  after: number;
}

export interface Learning {
  values: ValueTable;
  /** How many updates each value has had from the villager's own meals. */
  tries: ValueTable;
  /** How many updates each value has had from seeing neighbours' meals, and for explore their searches that turned up food. */
  seen: ValueTable;
  /** How many times it has learned from seeing a neighbour's trip to food of each kind, or its search, come to nothing. */
  seenFailed: Record<ForageAction, number>;
  pending: PendingChoice | null;
  lastDecision: ForageDecision | null;
  /** Updates from the villager's own trips, most recent last. */
  updates: LearningUpdate[];
  /** The latest update from seeing a neighbour's meal or failed trip (kept apart: they are frequent). */
  lastSeen: LearningUpdate | null;
  /** Foraging choices made so far. */
  decisions: number;
  /** How often neighbours told it what each berry or fish is worth, and who did last. */
  heard: Record<WildFood, { times: number; by: number | null }>;
  /** The last bush it chose to walk to, or null. */
  lastBush: BushChoice | null;
  /** The last time it weighed another portion of a berry, or null. */
  lastPortion: PortionChoice | null;
  /** Portions of each berry eaten, and how many made the villager ill. */
  eaten: Record<BerryColour, { portions: number; ill: number }>;
  /** Random stream for choices only, so the learning and random policies draw alike. */
  rng: RngState;
  network: Network;
}

// ── Activities (what to do now: learned facts and a plan) ──────────────────

/** What a villager can choose to do. How each is done is a built-in skill; when to do it comes from what it has learned. */
export const ACTIVITIES = [
  'eat',
  'rest',
  'shelter',
  'wander',
  'visit',
  'feed',
  'follow',
  'buildCottage',
  'buildGranary',
  'harvest',
  'scout',
  'heal',
  'mend',
  'gatherWood',
  'lightFire',
  'bury',
  'move',
  'clearField',
  'plantBush',
  'travel',
  'buildBridge',
] as const;
export type ActivityKind = (typeof ACTIVITIES)[number];
export const WORK_KINDS = [
  'buildCottage',
  'buildGranary',
  'harvest',
  'scout',
  'heal',
  'mend',
  'gatherWood',
  'lightFire',
  'bury',
  'clearField',
  'plantBush',
  'buildBridge',
] as const satisfies readonly ActivityKind[];
export type WorkKind = (typeof WORK_KINDS)[number];

/**
 * How villagers choose activities. The app always uses 'learning'; 'random'
 * (uniform at each choice) and 'rules' (fixed utility scores) exist only as
 * headless baselines. Instincts apply to all three.
 */
export type ActivityPolicy = 'learning' | 'random' | 'rules';

/** Why an activity was chosen. 'kept': it carried on with what it was doing; 'curious': it had never done it. */
export type ActivityReason = 'learned' | 'curious' | 'random' | 'instinct' | 'kept' | 'rule';

/** Where a villager spends a cold spell or storm. */
export type Place = 'outside' | 'tent' | 'tornTent' | 'cottage';
export const PLACES: readonly Place[] = ['outside', 'tent', 'tornTent', 'cottage'];

/** Something learned: the mean of the latest observations (about FACT_MEMORY of them), and how many there were. */
export interface Fact {
  mean: number;
  /** Observations so far; what was seen happen to neighbours counts SEEN_WEIGHT each, and what was only heard TOLD_WEIGHT. */
  count: number;
  /** Only heard, not yet lived through or seen: who told it, who found it out, and how often that one had observed it. */
  told?: { by: number; from: number; seen: number };
  /** The days that moved it most, oldest first: only for what is learned from few experiences (shaping.ts). */
  days?: LivedDay[];
}

/** A day on which something was learned: what the fact would be today without it, and whom it was seen to happen to, or null for its own life. */
export interface LivedDay {
  day: number;
  mean: number;
  count: number;
  of: number | null;
}

/** What a single day can shape what somebody expects of. */
export type ShapedTopic = Extract<Topic, 'collapse' | 'illness' | 'herbs' | 'bodies' | 'storms' | 'coldSpells'>;
/** Which part of a topic: where the bad weather was spent, the herb, or how bad the illness got (one of ILLNESS_BANDS). */
export type ShapedPart = Place | HerbKind | number | null;

/** What villagers tell each other about (talk.ts): what holds for anyone, not for one's own body, luck or trade. */
export const TOPICS = [
  'berries',
  'starving',
  'collapse',
  'illness',
  'herbs',
  'bodies',
  'catching',
  'storms',
  'coldSpells',
  'campfire',
  'grain',
  'land',
  'planting',
] as const;
export type Topic = (typeof TOPICS)[number];

/**
 * Facts of life villagers used to be told, and now find out (docs/DECISIONS.md, "Finding out"):
 * at what hunger starving begins and what it costs, how filling grain is, which herb heals and how
 * much, how fast the campfire burns wood, how long bad weather lasts, how long a collapse
 * takes, and that the dead deserve a grave (told only: nothing teaches it but the illness bodies bring).
 */
export const FACTS_OF_LIFE = [
  'starving',
  'grain',
  'herbs',
  'firewood',
  'weather',
  'collapse',
  'graves',
  'talents',
  'company',
] as const;
export type FactOfLife = (typeof FACTS_OF_LIFE)[number];

/** What a villager has learned a portion of a berry does. */
export interface PortionFacts {
  /** Hunger it takes away. */
  relief: Fact;
  /** How often it makes ill (0–1), and by how many points when it does. */
  illChance: Fact;
  illness: Fact;
}

/**
 * What a villager has learned of how likely a trip to a bush is to end with food (bushes.ts), 0–1: `start`, plus
 * `berries` times how full it last saw the bush, plus `time` times how long ago that was.
 */
export interface BushSense {
  start: number;
  berries: number;
  time: number;
  /** Trips it has learned from: its own, and those it saw neighbours make. */
  own: number;
  seen: number;
}

/** A bush it set out for, and why that one (bushes.ts). */
export interface BushChoice {
  tick: number;
  food: WildFood;
  patchId: number;
  region: RegionId;
  /** What it had last seen there, and how many ticks before. */
  portionsSeen: number;
  age: number;
  /** The chance (0–1) it expected of eating there. */
  chance: number;
  /** The chance it expected at the nearest bush of that berry it knew, if it went past that one. */
  nearer: number | null;
  /** Whether it ate there; null until the trip is over, or if it broke it off. */
  ate: boolean | null;
}

/** Another portion of a berry, weighed against the one just eaten (learning.ts, weighPortion). */
export interface PortionChoice {
  tick: number;
  food: BerryColour;
  hunger: number;
  /** Points it expected: hunger and starving spared, and what the illness it may bring on would cost. */
  gain: number;
  cost: number;
  /** Whether it had another. */
  ate: boolean;
}

/** What somebody walks on. */
export type Ground = 'road' | 'path' | 'open';

/** What a villager has learned about the world from its own experience and what it saw. */
export interface Beliefs {
  /** Per food trip: hunger relieved (0 when it failed), how long it took, points of illness it brought on. Own and seen. */
  mealRelief: Fact;
  mealTicks: Fact;
  mealSickness: Fact;
  /** Share of its food choices that came to nothing. Own. */
  foodShortage: Fact;
  /**
   * Portions of food that grow a day in each season: seen each day it lives through, told by an elder, or remembered
   * by one. It knows nothing of a season without observations.
   */
  seasonGrowth: Record<Season, Fact>;
  /** Per tick: hunger gained, energy gained resting, energy spent up and about. Own. */
  hungerPerTick: Fact;
  restPerTick: Fact;
  activePerTick: Fact;
  /** Cells it gets on in a tick, on a road, on a path (or a bridge) and on open ground. Own. */
  pace: Record<Ground, Fact>;
  /** Per tick: energy gained resting in a home with too few beds for all who live there. Own. */
  restShared: Fact;
  /** How long one round of each kind of work takes. Own. */
  workTicks: Record<WorkKind, Fact>;
  /**
   * What one of its own trips brought: logs, portions of grain, points of illness a dose that helped took away, or
   * places with food a scouting trip turned up that it didn't know had any. Own.
   */
  brings: Record<Job, Fact>;
  /** Pieces of firewood a trip of its own brought, and one of a neighbour it saw. */
  firewood: { brings: Fact; others: Fact };
  /**
   * The others: what a trip of theirs brings, seen (or, of scouting, heard), and how soon somebody does a job it left,
   * from 1 (at once) to 0 (not within LONG_HORIZON_DAYS). Own.
   */
  others: Record<Job, { brings: Fact; stepIn: Fact }>;
  /** Neighbours saved a trip for nothing by what it saw scouting, per scouting trip. Own. */
  helpedPerScout: Fact;
  /**
   * Health lost to an illness for each point of how bad it got, in ILLNESS_BANDS bands from mildest to worst. Own,
   * and seen when a neighbour gets well or dies of it.
   */
  illnessCost: Fact[];
  /** What a portion of each berry does. Own and seen. */
  portion: Record<BerryColour, PortionFacts>;
  /** How likely a trip to a bush of each berry is to end with food. Own trips and seen. */
  bushes: Record<WildFood, BushSense>;
  /** Points a mild illness falls per tick, resting and up and about. Own. */
  recoverResting: Fact;
  recoverActive: Fact;
  /** The same for a serious illness: 0 or below, since only herbs lower it. Own. */
  seriousResting: Fact;
  seriousActive: Fact;
  /** Health lost per day of cold spell or storm, by where it was spent. Own and seen. */
  harm: Record<'cold' | 'storm', Record<Place, Fact>>;
  /** Health lost per day of cold spell and storm, by whether the campfire burned through most of it. Own and seen. */
  withFire: Record<'cold' | 'storm', Fact>;
  withoutFire: Record<'cold' | 'storm', Fact>;
  /** Points of illness a body left unburied brings on in a day. Own (it fell ill from it) and seen. */
  bodyIllness: Fact;
  /** Points of illness a day in the company of somebody ill brings on. Own (as far as it can tell, catching.ts) and seen. */
  catching: Fact;
  /** The hunger at which it began to lose health, and the health starving costs a day. Own, and seen when a neighbour starves to death. */
  starvingAt: Fact;
  starvingPerDay: Fact;
  /** Hunger a portion of grain takes away. Own and seen. */
  grainRelief: Fact;
  /** Points of illness a dose of each herb takes away: given, taken or seen given. */
  herbRelief: Record<HerbKind, Fact>;
  /** Firewood the campfire burns in a day. Everyone sees the pile. */
  firewoodPerDay: Fact;
  /** How long clouds, a cold spell and a storm last, in ticks. Everyone sees the sky. */
  skyTicks: Record<'clouds' | 'cold' | 'storm', Fact>;
  /** Ticks it had to rest after running out of energy. Own. */
  collapseTicks: Fact;
  /** What company does for it, in points a day of it. Own. */
  company: {
    /** Being alone; how it changes when it isn't visiting anyone; and with whoever it was. */
    alone: Fact;
    usual: Fact;
    anyone: Fact;
  };
  /** Hunger that feeding a baby takes away from it, own and seen, and how much hungrier it makes whoever feeds it, own. */
  feeding: { relief: Fact; cost: Fact };
  /** The same of a child that walks: the bigger it is, the more it takes. */
  childMeal: { relief: Fact; cost: Fact };
  /** Hunger others took away from it on a day it stayed with someone as a child. Own. */
  fedAlong: Fact;
  /** What each of the TIES_KEPT people it keeps in mind has been worth to it. Own. */
  ties: Tie[];
  /** How hungry and how rested it is in the morning, and how content with the company it has. Own. */
  mornings: { hunger: Fact; energy: Fact; company: Fact };
  /** How much better a day of a visit to another village was for it than a usual one at home, in points: hunger, tiredness, health and company. Own. */
  trips: Fact;
  /** Portions a field or a bush brought in a season, of those it dug for. Own, and told. */
  planting: Record<Crop, Fact>;
  /** What it knows of each part of the land (partOf). None where there is only one. Own, and told. */
  lands: LandFacts[];
  /** What it has seen of the sky since it arrived. A cold spell counts as one day when it starts, and as its real length once over. */
  sky: {
    since: number;
    /** When the sky last changed, or null if it hasn't since it arrived. */
    changed: number | null;
    storms: number;
    coldSpells: number;
    coldDays: number;
    clouds: number;
    cloudsThenStorm: number;
  };
}

/** What the plan expects of one activity, in points: from needs over the next day, and from longer-term payoffs. */
export interface PlanValue {
  needs: number;
  later: number;
}

export interface ActivityChoice {
  tick: number;
  /** The plan for each activity that was possible then (rule scores in `needs` under the rules policy; empty under random). */
  values: Partial<Record<ActivityKind, PlanValue>>;
  chosen: ActivityKind;
  reason: ActivityReason;
}

/** What a villager knows of one part of the land, in each season. */
export interface LandFacts {
  /** Portions on the bushes there it had news of that day. */
  berries: Record<Season, Fact>;
  /** What a day of living there came to for the people of its village, in points: what hunger, tiredness and loneliness cost, and the health they lost. */
  days: Record<Season, Fact>;
}

/**
 * The last time a villager weighed living in another part of the land against staying (moving.ts): points, above 0 what
 * speaks for going.
 */
export interface MoveChoice {
  tick: number;
  /** The part of the land. */
  to: number;
  /** What living there does for it over the coming year, by what it knows of both places. */
  land: number;
  /** The home it leaves for a tent. */
  home: number;
  /** The way there: hunger, tiredness, starving and the weather. */
  walk: number;
  /** Company among more or fewer people, the friends it leaves behind, and those it goes to. */
  people: number;
  /** Grown-ups who go there too, or live there. */
  others: number;
  goes: boolean;
}

export interface Round {
  tick: number;
  from: number;
  over: number;
  to: number;
}

export interface Mind {
  /** The activity it is doing, or null before its first choice. */
  current: ActivityKind | null;
  lastChoice: ActivityChoice | null;
  beliefs: Beliefs;
  /**
   * The activity in progress, measured to learn from: when it started, the food
   * eaten and sickness so far, and whether it started with a load in hand (then
   * its length says nothing about a whole trip).
   */
  started: {
    kind: ActivityKind;
    tick: number;
    relief: number;
    sickness: number;
    loaded: boolean;
    /** It is resting because it ran out of energy. */
    collapsed: boolean;
  } | null;
  /** The cold spell or storm being measured: ticks spent in each place, and health lost to cold (and what the illness it brought on is expected to cost). */
  spell: {
    kind: 'cold' | 'storm';
    start: number;
    end: number | null;
    ticks: Record<Place, number>;
    /** Ticks of it the campfire burned, and the wood the fire had burnt before it. */
    fire: number;
    burnt: number;
    lost: number;
  } | null;
  /** Random stream for activity choices only. */
  rng: RngState;
  /** Choices made, and how many were instinct. */
  choices: number;
  instincts: number;
  /** The sky when it last chose: a change in the sky is a moment to choose again. */
  skySeen: Sky;
  /** Something it noticed (a food drop) makes it choose again at its next decision. */
  interrupted: boolean;
  /** Neighbours it saved a trip for nothing (on their way to an empty bush, or knowing of no food): since its last scouting trip ended, with what it saw scouting, and in its whole life. */
  helpedSinceScout: number;
  /** Places with food its scouting trip has turned up so far. */
  foundScouting: number;
  helped: number;
  /** Times it told a neighbour something new about food. */
  newsTold: number;
  /** Times it told a neighbour something about the world the neighbour didn't know. */
  factsTold: number;
  /**
   * Work it could have done and left (others.ts). `open`: what it is waiting to see others do, since when, and which
   * patient (id) or building it is about. Of those before, how many there were, how many others did, and who did the last.
   */
  left: Record<
    Job,
    { open: { tick: number; about: number | null } | null; times: number; done: number; by: number | null }
  >;
  /** Walks that took it over a bridge in the last ROUNDS_DAYS, oldest first: from where to where, and where it came to the bridge. */
  rounds: Round[];
  /** Activities it has done at least once. */
  tried: ActivityKind[];
  /** When it last thought of living elsewhere, or null if it knows nothing of anywhere else. A child's is that of whoever it goes with. */
  move: MoveChoice | null;
  /** When it last moved to another village, or null. */
  settled: number | null;
  /** Since when it is away to see somebody in another village, or null. */
  trip: number | null;
  /** Its healthLost this morning. */
  lostBefore: number;
  /** The day of staying with someone it is on, as a child: how much of it is over, and the hunger others took away. */
  along: { ticks: number; points: number };
}

// ── World ───────────────────────────────────────────────────────────────────

export type Weather = 'normal' | 'drought';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

/** The sky, apart from the drought: clear, a cold spell, clouds gathering before a storm, or the storm. */
export type Sky = 'clear' | 'cold' | 'clouds' | 'storm';

export interface SkyState {
  kind: Sky;
  /** When the current cold spell, clouds or storm ends (clouds turn into the storm). */
  untilTick: number;
  /** When the next cold spell or storm is due, once the sky is clear. */
  nextEventTick: number;
  storms: number;
  coldSpells: number;
}

/** A tent or a cottage. Of a village, tents come first, in the order of its places; cottages are added as they are built. */
export interface Home {
  /** The village it is in (index into World.villages), and with it whoever lives there. */
  readonly village: number;
  kind: 'tent' | 'cottage';
  /** Index into the tents or the plots among the places of its village. */
  site: number;
  /** 1 is whole. Storms tear tents; mending restores them. Cottages stay at 1. */
  condition: number;
  /** A tent is taken down once everyone has moved out, and in an empty village a cottage falls (village.ts). */
  active: boolean;
}

export interface CampfireState {
  /** Pieces of firewood on the pile; a burning fire uses up fractions of one. */
  wood: number;
  burning: boolean;
  /** Someone lit or fed it: it burns until this tick, while there is wood. */
  burnsUntil: number;
  /** Pieces burnt, and brought by villagers, over the world's life. */
  burnt: number;
  brought: number;
}

export interface PlotState {
  wood: number;
  built: boolean;
  /** When it was last finished. With one and not built, it is a ruin. */
  builtTick: number | null;
  /** Logs each villager brought, in order of first delivery. They move in first. */
  builders: { id: number; logs: number }[];
}
export type WorldCommand =
  | { type: 'placeFood'; cell: number }
  | { type: 'setWeather'; weather: Weather }
  /** The Long Dry only: normal regrowth for two days. */
  | { type: 'rainBurst' }
  /** The Long Winter only: two days of spring. */
  | { type: 'thaw' }
  /** Sandbox only: clouds gather now and a storm follows a day later. */
  | { type: 'storm' }
  /** Sandbox only: a villager made by the player joins at the plaza. */
  | { type: 'addVillager'; name: string; traits: Traits; looks?: Looks };

/** The Long Dry, and The Long Winter. */
export type ChallengeKind = 'longDry' | 'winter';

/** Progress through a challenge. */
export interface ChallengeState {
  kind: ChallengeKind;
  dropsLeft: number;
  /** Rain bursts in The Long Dry, thaws in The Long Winter. */
  burstsLeft: number;
  /** While a burst lasts, the tick it ends; otherwise null. */
  burstUntilTick: number | null;
  status: 'playing' | 'won' | 'lost';
  /** The tick the challenge ended at. */
  endTick: number | null;
}

export interface GranaryState {
  /** Index into World.patches of the granary's food site (inactive until built), or -1 without one. Its `portions` is the grain held. */
  patchId: number;
  wood: number;
  built: boolean;
  builtTick: number | null;
  /** Portions of grain stored and eaten over the world's life. */
  stored: number;
  eaten: number;
}

/** Grain ripening in one field. */
export interface FieldState {
  grain: number;
  /** Fractional growth carried between ticks. */
  growth: number;
  /** What is left in its soil of what fresh ground has, 0–1. How much grows on it: bears (food.ts). */
  soil: number;
  /** It has come to bear less than WORN_FIELD, and doesn't bear all it can again yet. */
  worn: boolean;
  /** Portions reaped here since its soil was last full, it was worn out or it had rested. */
  reaped: { since: number; portions: number };
  /** Villagers cleared it. */
  planted?: Planted;
}

/** A bridge that a village would build, or is building. */
export interface Crossing {
  /** From bank to bank, west to east. */
  cells: number[];
  /** The middle of every bridge there was when word last got round. */
  others: number[];
  /** Logs brought so far, and who brought any. */
  wood: number;
  builders: number[];
  /** Ticks that the people of the village would have walked less in the last ROUNDS_DAYS with it. */
  saves: number;
}

/** What the page compares villages by (ways.ts): the foods they eat, and the work they do. 'shared' is the granary and bridges. */
export const MEAL_WAYS = ['amber', 'violet', 'fish', 'grain'] as const;
export const WORK_WAYS = [
  'scouting',
  'healing',
  'cottages',
  'shared',
  'mending',
  'fire',
  'fields',
  'bushes',
  'burying',
] as const;
export const WAYS = [...MEAL_WAYS, ...WORK_WAYS] as const;
export type Way = (typeof WAYS)[number];

/** What people did from a tick on: all their time in ticks, and of it that on each kind of work; and the portions they ate of each food. */
export interface Tally {
  since: number;
  time: number;
  done: Record<Way, number>;
}

/** A village: where its places are, and how they are now. */
export interface Village {
  /** No rule reads it. */
  name: string;
  readonly places: VillagePlaces;
  granary: GranaryState;
  /** In the order of its places, as the cottage plots are. */
  fields: FieldState[];
  plots: PlotState[];
  /** Where its next bridge would go, or null if none would save its people any walking (bridges.ts). */
  crossing: Crossing | null;
  /** Where its next field and bush go, or null if there is no room. */
  digging: Record<Crop, Digging | null>;
  campfire: CampfireState;
  /** The cells where its people gathered something, a list for every day, today's last (gathering.ts). No rule reads it. */
  gathered: number[][];
  /** What its grown-ups did in each of the last seasons, this one last (ways.ts). No rule reads it. */
  ways: Tally[];
  /** The tick the last to live here died or moved away, or null while anybody does. */
  empty: number | null;
}

/** A command and the tick it executed at, for replays and intervention history. */
export interface LoggedCommand {
  tick: number;
  command: WorldCommand;
}

/**
 * What someone was the first in the village to find out, or to do: that a berry makes ill, that grain feeds, or a fish does, to light the
 * campfire, what starving, a collapse or an illness costs, that an unburied body makes people ill or somebody ill does, and the herb that heals.
 */
export type Discovery =
  'berry' | 'grain' | 'fish' | 'campfire' | 'starving' | 'collapse' | 'illness' | 'bodies' | 'catching' | 'herb';

/** The village something happened in: that of whoever it happened to or did it. Not kept at first, nor known of what is told from diaries. */
interface InVillage {
  village?: string;
}

/** One line of the village's chronicle (chronicle.ts). `by` and `id` are people; `over` is null while it lasts. */
export type ChronicleEntry =
  | { tick: number; kind: 'founded'; people: number; elders: number }
  /** Some of them founded another village. */
  | { tick: number; kind: 'newVillage'; name: string; people: number }
  /** Someone made its home in another village. `again`: nobody lived there any more. */
  | { tick: number; kind: 'moved'; id: number; from: string; to: string; again: boolean }
  /** Nobody lives in a village any more: who did last, and where each went or what it died of. */
  | {
      tick: number;
      kind: 'emptied';
      village: string;
      last: ({ id: number } & ({ to: string } | { cause: DeathCause }))[];
    }
  | ({ tick: number; kind: 'discovery'; what: Exclude<Discovery, 'berry' | 'herb'>; by: number } & InVillage)
  | ({ tick: number; kind: 'discovery'; what: 'berry'; by: number; food: BerryColour } & InVillage)
  | ({ tick: number; kind: 'discovery'; what: 'herb'; by: number; herb: HerbKind } & InVillage)
  /** Finished, by whoever brought the last logs. */
  | ({ tick: number; kind: 'built'; what: 'granary'; by: number } & InVillage)
  | ({ tick: number; kind: 'built'; what: 'bridge'; by: number; cell: number } & InVillage)
  | ({ tick: number; kind: 'built'; what: 'cottage'; by: number; plot: number } & InVillage)
  /** A field that people cleared, or the first bush they planted there: who dug for it. */
  | { tick: number; kind: 'planted'; crop: Crop; food: BerryColour | null; by: number[]; village: string }
  /** The field at `cell` is worn out, or bears as much as fresh ground again: what was reaped there since when, and what the village had then. */
  | {
      tick: number;
      kind: 'soil';
      worn: boolean;
      cell: number;
      since: number;
      portions: number;
      people: number;
      fields: number;
      bushes: number;
      village: string;
    }
  /** The pool at `cell` is nearly fished out, or has recovered: what was caught there since when, and how many people lived in the village of that part, if there is one. */
  | {
      tick: number;
      kind: 'pool';
      few: boolean;
      cell: number;
      since: number;
      portions: number;
      people: number;
      village: string | null;
    }
  | ({ tick: number; kind: 'born'; id: number; parents: readonly [number, number] } & InVillage)
  /** A baby with nobody left to look after it, and who took it in. */
  | ({ tick: number; kind: 'takenIn'; id: number; by: number } & InVillage)
  | ({ tick: number; kind: 'died'; id: number; cause: DeathCause } & InVillage)
  | { tick: number; kind: 'weather'; what: 'cold' | 'storm' | 'drought'; over: number | null }
  /** OUTBREAK_SHARE of the living or more were ill at once. `worst`: how many, of how many, on the worst day. */
  | { tick: number; kind: 'outbreak'; over: number | null; worst: { ill: number; of: number } }
  /** The player did something. */
  | { tick: number; kind: 'you'; command: WorldCommand }
  /** A season is over: how the village stands at that tick, and how many fell ill during it, by what from (null if the log began later). */
  | {
      tick: number;
      kind: 'season';
      alive: number;
      /** How many live in each village somebody lives in (not kept before version 52). */
      people?: { village: string; people: number }[];
      cottages: number;
      inCottages: number;
      berries: Record<BerryColour, number>;
      /** Fish in the pools (not kept before version 56). */
      fish?: number;
      grain: number;
      firewood: number;
      fellIll: Record<IllnessCause, number> | null;
      /** How many of the living know anything about each topic; of herbs, about the one that heals. */
      knows: Record<Topic, number>;
    };

/** How the village stands at a moment, as it is written down at the end of a season. */
export type SeasonFigures = Extract<ChronicleEntry, { kind: 'season' }>;

/** What lasts, and is written down as one line with a beginning and an end. */
export type Lasting = Extract<ChronicleEntry, { kind: 'weather' }>['what'] | 'outbreak';

export interface Chronicle {
  /** Everything is written down from this tick on. Before it, only what other records still tell. */
  since: number;
  /** Oldest first. */
  entries: ChronicleEntry[];
  /** What is going on now, and its place in `entries`: null if it began before the log did. */
  going: Partial<Record<Lasting, number | null>>;
  /** Who fell ill since the season began, or null if the log began during it. */
  fellIll: Record<IllnessCause, number> | null;
}

/** The whole simulation state: plain data, safe to structured-clone and save. */
export interface World {
  readonly engineVersion: number;
  readonly seed: string;
  tick: number;
  readonly terrain: Terrain;
  /** The trees that are growing back, in the order they were felled. */
  felled: Felled[];
  /** How worn the ground is by walking, by cell, from 0 to WEAR_MOST (paths.ts). */
  trodden: Uint8Array;
  readonly roles: Record<BerryColour, BerryRole>;
  /** How villagers choose what to forage. The app always uses 'learning'; 'random' is the baseline. */
  readonly policy: ChoicePolicy;
  /** Villagers also learn from seeing neighbours' berry meals. Always on in the app; off only in headless comparisons. */
  socialLearning: boolean;
  readonly learner: Learner;
  /** How villagers choose what to do. The app always uses 'learning'. */
  readonly activityPolicy: ActivityPolicy;
  weather: Weather;
  /** The day of the year (0-based) day 1 falls on: 0 is the first day of spring. */
  readonly firstYearDay: number;
  sky: SkyState;
  /** Visible drought level 0–1, easing toward the current weather. Rendering only. */
  droughtLevel: number;
  patches: FoodPatch[];
  /** The living and the dead who aren't buried yet, in id order. An id isn't a place in this list: see people.ts. */
  villagers: Villager[];
  /** The buried, in the order they were. */
  ancestors: Ancestor[];
  /** The kinds of object in the ancestors' records (pack.ts). */
  shapes: string[];
  /** Of the dead who aren't buried yet, in the order they died. Then it goes with the ancestor: everyDeath (burial.ts) has them all. */
  deaths: Death[];
  commandLog: LoggedCommand[];
  /** The village's history (chronicle.ts). No rule reads it. */
  chronicle: Chronicle;
  /** The Long Dry's progress, or null in the sandbox. */
  challenge: ChallengeState | null;
  /** The villages, in the order they were founded: a village's number is its place here. Who belongs to it: village.ts. */
  villages: Village[];
  /** The homes of all villages. */
  homes: Home[];
  /** There is a campfire. Always on in the app; off only in headless comparisons. */
  readonly fire: boolean;
  /** Villagers cut wood, build and stock the granary. Always on in the app; off only in headless comparisons. */
  readonly building: boolean;
  /** Villagers clear fields and plant bushes. Always on in the app; off only in headless comparisons. */
  readonly planting: boolean;
  /** Practice makes villagers better at work. Always true in the app; false only for headless comparisons. */
  readonly skills: boolean;
  /** Every villager is as good as the next at each job. Always false in the app; true only for headless comparisons. */
  readonly sameTalents: boolean;
  /** Villagers learn what their own trips bring. Always true in the app; false (they expect what their strength lets them carry) only for headless comparisons. */
  readonly results: boolean;
  /** Villagers count what others do of the work they leave (others.ts). Always true in the app; false only for headless comparisons. */
  readonly leaving: boolean;
  /** Only some may do each job, by their traits (roleFor), as until engine 29. Always false in the app; true only for headless comparisons. */
  readonly dividedWork: boolean;
  /** Villagers pass on news about food. Always true in the app; false only for headless comparisons. */
  readonly news: boolean;
  /** Villagers tell each other what they learned about the world. Always true in the app; false only for headless comparisons. */
  readonly talk: boolean;
  /** Villagers weigh each further portion of a berry, and judge illness by what they learned it costs. Always true in the app; false only for headless comparisons. */
  readonly weighing: boolean;
  /** Villagers learn which bushes are likely to have food (bushes.ts). False only in headless comparisons. */
  readonly judging: boolean;
  /** Villagers judge a failed trip by what still lies ahead too, and learn from those they see neighbours make. Always true in the app; false only for headless comparisons. */
  readonly aftermath: boolean;
  /** Villagers pick herbs and treat the sick. Always true in the app; false only for headless comparisons. */
  readonly healing: boolean;
  /** Villagers bury the dead. Always true in the app; false only for headless comparisons. */
  readonly burial: boolean;
  /** Bodies left unburied make people ill. Always true in the app; false only for headless comparisons. */
  readonly bodiesSpread: boolean;
  /** Whether illness passes between people here. The seed decides. No villager is told and none reads it. */
  readonly catching: boolean;
  /** Villagers go by what they have learned of keeping the ill company. Always true in the app; false only for headless comparisons. */
  readonly wary: boolean;
  /** Villagers need company (company.ts). Always true in the app; false only for headless comparisons. */
  readonly company: boolean;
  /** Each goes by what it learned of somebody else than whom it is dealing with. Always false in the app; true only for headless comparisons. */
  readonly shuffledTies: boolean;
  /** Villagers care more for whoever has been worth more to them (ties.ts). Always true in the app; false only for headless comparisons. */
  readonly careByTie: boolean;
  /** Facts of life villagers are told instead of finding them out. Always none in the app; others only in headless comparisons. */
  readonly told: readonly FactOfLife[];
  /**
   * The herb that heals in this world: villagers find out which (activity.ts, herbsToGive). Doses given of each,
   * who first gave the one that heals, and the stream for which unknown herb a healer tries.
   */
  herbs: {
    readonly heals: HerbKind;
    doses: Record<HerbKind, number>;
    found: { by: number; tick: number } | null;
    picks: RngState;
  };
  streams: {
    /** Seeded order for resolving competing claims on food. */
    claims: RngState;
    /** When cold spells and storms come. */
    sky: RngState;
    /** Who falls ill near an unburied body. */
    bodies: RngState;
    /** Who catches an illness from whoever it keeps company. */
    people: RngState;
  };
}
