import { bears, edibleCounts, regrowthMultiplier, type FoodCounts } from './food';
import {
  ADULT_YEARS,
  BRIDGE_WOOD,
  COTTAGE_CAPACITY,
  COTTAGE_WOOD,
  DIG_TRIPS,
  FIRE_WOOD_CAPACITY,
  GRANARY_WOOD,
  TENT_CAPACITY,
} from './constants';
import { stageOf, yearsOld } from './ages';
import { gravesNow } from './burial';
import { landOf } from './gathering';
import { bedsLeft, housedShare } from './homes';
import { headcount, survivors, villagerById } from './people';
import { seasonAt, seasonRules, thawLevel, yearDayAt } from './seasons';
import { FIELD_DEPTH, FIELD_WIDTH, partOf } from './terrain';
import {
  CROPS,
  HERBS,
  type Crop,
  type DeathCause,
  type HerbKind,
  type Home,
  type Sky,
  type Season,
  type Stage,
  type Villager,
  type Weather,
  type World,
} from './types';
import { isRuin } from './village';

/** How one village's places stand. */
export interface VillageStats {
  name: string;
  /** Who lives there, by id, and of them: how many are ill and know the herb that heals, their ages, and what they live in: `noBed` of them share, as their home has too few. */
  people: number[];
  sick: number;
  herbs: { know: number };
  ages: Record<Stage, number>;
  housed: { cottage: number; tent: number; noBed: number };
  /** Edible portions in its part of the land. */
  food: FoodCounts;
  /** The granary, open to everyone. */
  granary: { built: boolean; ruin: boolean; wood: number; woodNeeded: number; grain: number; capacity: number };
  /** The campfire: firewood on its pile, and whether it is burning. */
  campfire: { wood: number; capacity: number; burning: boolean };
  /** Ripe grain in each field (VillagePlaces.fields order). */
  fields: number[];
  /** How much grows on each, of what grows on fresh ground. */
  bears: number[];
  /** Bushes and fields that its people made. */
  planted: Record<Crop, number>;
  /** Ground they have begun to dig: how far they are, and where it is (a rectangle of cells). */
  digging: { crop: Crop; cell: number; width: number; depth: number; work: number; trips: number }[];
  /** The bridge they have brought logs for: how many, and its cells from bank to bank. Null while there are none. */
  bridge: { cells: number[]; wood: number; woodNeeded: number } | null;
  /** The land it lives from (gathering.ts): the places it lies around, and how much that is of all the land, 0–1. */
  land: { places: number[]; share: number };
  /** Tents in VillagePlaces.tents order: standing or taken down, and how whole (0–1). */
  tents: { active: boolean; condition: number; residents: number; capacity: number }[];
  /** Cottage plots in VillagePlaces.plots order. */
  plots: { wood: number; woodNeeded: number; built: boolean; ruin: boolean; residents: number; capacity: number }[];
  /** Graves filled (indices into VillagePlaces.graveyard.graves) and who lies in each (a villager's id). */
  graves: { plot: number; id: number }[];
}

export interface WorldStats {
  alive: number;
  /** Those of the living who weren't born here: what a challenge counts. */
  survivors: number;
  /** Everyone there has ever been. */
  total: number;
  food: FoodCounts;
  weather: Weather;
  /** The season, and the day of the year it is (0-based, with the time of day as a fraction). */
  season: Season;
  yearDay: number;
  /** How fast berries and grain grow now for the time of year, against a normal summer's. */
  seasonGrowth: { berries: number; grain: number };
  /** How far a thaw shows on the land, 0–1 (The Long Winter only). */
  thaw: number;
  /** Current regrowth as a fraction of a normal summer's, per berry colour. */
  regrowth: { amber: number; violet: number };
  /** Deaths so far, by cause, of those who weren't born here: with `survivors` they make up all who came. */
  losses: Record<DeathCause, number>;
  /** Living villagers by age. */
  ages: Record<Stage, number>;
  /** Bodies not buried yet. */
  unburied: number;
  /** Mean hunger of the living, 0–100. */
  meanHunger: number;
  /** Living villagers who are ill now. */
  sick: number;
  /** Which herb heals, once someone has given it, and how many of the living know; and those given that did nothing. */
  herbs: { found: { herb: HerbKind; by: number; tick: number } | null; know: number; useless: HerbKind[] };
  /** In World.villages order. */
  villages: VillageStats[];
  /** Cold spells and storms: the sky now, when it changes, and how many have come. */
  sky: { kind: Sky; untilTick: number; storms: number; coldSpells: number };
  /** Living villagers in a cottage, in a tent, and in either without a bed of their own. */
  housed: { cottage: number; tent: number; noBed: number; share: number };
}

function villageStats(world: World): VillageStats[] {
  const residents = world.homes.map(() => 0);
  for (const v of world.villagers) if (v.alive) residents[v.home] = (residents[v.home] ?? 0) + 1;
  const graves = gravesNow(world);
  return world.villages.map((its, village) => {
    const { name, places, granary, campfire, fields, plots, digging, crossing } = its;
    const land = landOf(world.terrain, its);
    const home = partOf(world.terrain, places.plaza);
    const homes = world.homes.flatMap((h, index) =>
      h.village === village ? [{ ...h, residents: residents[index] ?? 0 }] : [],
    );
    const people = world.villagers.filter((v) => v.alive && world.homes[v.home]?.village === village);
    const living = (kind: Home['kind']) => homes.reduce((n, h) => n + (h.kind === kind ? h.residents : 0), 0);
    const site = world.patches[granary.patchId];
    return {
      name,
      people: people.map((v) => v.id),
      sick: people.filter((v) => v.sick).length,
      herbs: { know: knowHerb(world, people) },
      ages: agesOf(world, people),
      housed: { cottage: living('cottage'), tent: living('tent'), noBed: withoutBed(world, village) },
      food: edibleCounts(world, home),
      granary: {
        built: granary.built,
        ruin: isRuin(granary),
        wood: granary.wood,
        woodNeeded: GRANARY_WOOD,
        grain: site?.portions ?? 0,
        capacity: site?.capacity ?? 0,
      },
      campfire: { wood: campfire.wood, capacity: FIRE_WOOD_CAPACITY, burning: campfire.burning },
      fields: fields.map((f) => f.grain),
      bears: fields.map(bears),
      planted: {
        field: fields.filter((f) => f.planted).length,
        bush: world.patches.filter((p) => p.planted && partOf(world.terrain, p.cell) === home).length,
      },
      digging: CROPS.flatMap((crop) => {
        const { cell, work } = digging[crop] ?? { cell: 0, work: 0 };
        const [width, depth] = crop === 'field' ? [FIELD_WIDTH, FIELD_DEPTH] : [1, 1];
        return work > 0 ? [{ crop, cell, width, depth, work, trips: DIG_TRIPS[crop] }] : [];
      }),
      bridge: crossing?.wood ? { cells: crossing.cells, wood: crossing.wood, woodNeeded: BRIDGE_WOOD } : null,
      land: { places: land.places, share: land.cells / world.terrain.cells.length },
      tents: homes
        .filter((h) => h.kind === 'tent')
        .map(({ active, condition, residents }) => ({ active, condition, residents, capacity: TENT_CAPACITY })),
      plots: plots.map((plot, index) => ({
        wood: plot.wood,
        woodNeeded: COTTAGE_WOOD,
        built: plot.built,
        ruin: isRuin(plot),
        residents: homes.find((h) => h.kind === 'cottage' && h.site === index)?.residents ?? 0,
        capacity: COTTAGE_CAPACITY,
      })),
      graves: [...graves[village]!].map(([plot, { id }]) => ({ plot, id })),
    };
  });
}

/** How many more people live in the homes of a village, or of all, than those have beds for. */
const withoutBed = (world: World, village?: number) =>
  bedsLeft(world).reduce(
    (n, left, i) => n + (village === undefined || world.homes[i]!.village === village ? Math.max(0, -left) : 0),
    0,
  );

function agesOf(world: World, people: readonly Villager[]): Record<Stage, number> {
  const ages: Record<Stage, number> = { child: 0, adult: 0, old: 0 };
  for (const v of people) ages[stageOf(yearsOld(v, world.tick) ?? ADULT_YEARS)] += 1;
  return ages;
}

const knowHerb = ({ herbs }: World, people: readonly Villager[]) =>
  people.filter((v) => v.mind.beliefs.herbRelief[herbs.heals].count > 0).length;

export function worldStats(world: World): WorldStats {
  const living = world.villagers.filter((v) => v.alive);
  const { herbs } = world;
  const losses: Record<DeathCause, number> = { starvation: 0, sickness: 0, cold: 0, 'old age': 0 };
  const inCottages = living.filter((v) => world.homes[v.home]?.kind === 'cottage').length;
  for (const { parents, death } of world.ancestors) if (!parents) losses[death.cause] += 1;
  for (const d of world.deaths) if (!villagerById(world, d.id)!.parents) losses[d.cause] += 1;
  const yearDay = yearDayAt(world.tick, world.firstYearDay);
  return {
    alive: living.length,
    survivors: survivors(world),
    total: headcount(world),
    food: edibleCounts(world),
    weather: world.weather,
    season: seasonAt(yearDay),
    yearDay,
    seasonGrowth: { berries: seasonRules(world).berries, grain: seasonRules(world).grain },
    thaw: thawLevel(world),
    regrowth: { amber: regrowthMultiplier(world, 'amber'), violet: regrowthMultiplier(world, 'violet') },
    losses,
    ages: agesOf(world, living),
    unburied: world.deaths.filter((d) => !d.grave).length,
    meanHunger: living.length ? living.reduce((s, v) => s + v.hunger, 0) / living.length : 0,
    sick: living.filter((v) => v.sick).length,
    herbs: {
      found: herbs.found && { herb: herbs.heals, ...herbs.found },
      know: knowHerb(world, living),
      useless: HERBS.filter((h) => h !== herbs.heals && herbs.doses[h] > 0),
    },
    villages: villageStats(world),
    sky: {
      kind: world.sky.kind,
      untilTick: world.sky.untilTick,
      storms: world.sky.storms,
      coldSpells: world.sky.coldSpells,
    },
    housed: {
      cottage: inCottages,
      tent: living.length - inCottages,
      noBed: withoutBed(world),
      share: housedShare(world),
    },
  };
}
