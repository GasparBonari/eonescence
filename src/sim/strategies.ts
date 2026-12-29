/**
 * Scripted players for the challenges, used by the balance runner
 * (scripts/balance.ts) and tests. Headless only. Each strategy is
 * called before every tick and may issue commands, exactly like a player.
 */
import { DROUGHT_END_TICK, DROUGHT_START_TICK, isOver } from './challenge';
import { applyCommand, placementProblem } from './commands';
import { CHALLENGES, FOOD_DROP_NOTICE_RADIUS, SEASON_DAYS, TICKS_PER_DAY } from './constants';
import { cellDistance } from './grid';
import { reachableFrom } from './pathfinding';
import { survivors } from './people';
import { deriveRng, nextInt } from './rng';
import { step } from './step';
import type { ChallengeKind, LoggedCommand, World, WorldCommand } from './types';
import { currentCell } from './villager';
import { createWorld } from './world';

export type Strategy = (world: World) => void;

export interface StrategyInfo {
  name: string;
  description: string;
  create: (seed: string) => Strategy;
}

/** Cells where food may be dropped right now. */
function validDropCells(world: World): number[] {
  const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
  const food = world.patches.filter((p) => p.active).map((p) => p.cell);
  const cells: number[] = [];
  for (let c = 0; c < world.terrain.cells.length; c++) {
    if (placementProblem(world.terrain, food, reachable, c) === null) cells.push(c);
  }
  return cells;
}

/** The valid cell that the most hungry villagers (hunger ≥ `hunger`) would notice. Ties: lowest cell index. */
export function busiestHungryCell(world: World, hunger = 50): number | null {
  const hungry = world.villagers.filter((v) => v.alive && v.hunger >= hunger).map((v) => currentCell(world, v));
  let best: number | null = null;
  let bestCount = 0;
  for (const c of validDropCells(world)) {
    let count = 0;
    for (const h of hungry) if (cellDistance(world.terrain, c, h) <= FOOD_DROP_NOTICE_RADIUS) count += 1;
    if (count > bestCount) {
      best = c;
      bestCount = count;
    }
  }
  return best;
}

const day = (d: number) => (d - 1) * TICKS_PER_DAY;

/** Does nothing. */
export const noInterventions: StrategyInfo = {
  name: 'No interventions',
  description: 'Never drops food or changes the weather.',
  create: () => () => {},
};

/** Uses every charge at a random tick of a span, on a random valid cell anywhere on the map. Seeded by the world seed. */
const randomly =
  (kind: ChallengeKind, burst: WorldCommand, dropSpan: [number, number], burstSpan: [number, number]) =>
  (seed: string): Strategy => {
    const rng = deriveRng(seed, 'strategy/random');
    const ticks = (count: number, [from, to]: [number, number]) =>
      Array.from({ length: count }, () => from + nextInt(rng, to - from)).sort((a, b) => a - b);
    const drops = ticks(CHALLENGES[kind].drops, dropSpan);
    const bursts = ticks(CHALLENGES[kind].bursts, burstSpan);
    return (world) => {
      while (drops.length && (drops[0] ?? Infinity) <= world.tick) {
        const cells = validDropCells(world);
        const cell = cells[nextInt(rng, cells.length)];
        if (cell !== undefined) applyCommand(world, { type: 'placeFood', cell });
        drops.shift();
      }
      // A burst already in progress refuses the next one: try again each tick until it lands.
      if (bursts.length && (bursts[0] ?? Infinity) <= world.tick) {
        if (applyCommand(world, burst).ok) bursts.shift();
      }
    };
  };

export const randomPlay: StrategyInfo = {
  name: 'Random play',
  description:
    'Each of the 3 drops and 2 rain bursts happens at a random tick during the drought (days 6–24); drops land on a random valid cell.',
  create: randomly(
    'longDry',
    { type: 'rainBurst' },
    [DROUGHT_START_TICK, DROUGHT_END_TICK],
    [DROUGHT_START_TICK, DROUGHT_END_TICK],
  ),
};

/**
 * The documented plan: rain in the first half of the drought, while berry
 * patches still have room to regrow; food drops late, when hunger peaks, where
 * the most hungry villagers will see them. Timing chosen on development seeds
 * (`dev-1` … `dev-32`), not on the reported balance seeds.
 */
export const SENSIBLE_PLAN = {
  rainDays: [9, 15],
  dropDays: [17, 20, 23],
};

export const sensiblePlan: StrategyInfo = {
  name: 'Sensible plan',
  description: `Rain bursts at the start of days ${SENSIBLE_PLAN.rainDays.join(' and ')}. Food drops at the start of days ${SENSIBLE_PLAN.dropDays.join(', ')}, each on the valid cell that the most villagers with hunger 50 or more would notice.`,
  create: () => planned({ type: 'rainBurst' }, SENSIBLE_PLAN.rainDays, SENSIBLE_PLAN.dropDays),
};

/** Bursts at the start of some days, and food at the start of others where the most hungry villagers will see it. */
export function planned(burst: WorldCommand, burstDays: readonly number[], dropDays: readonly number[]): Strategy {
  const bursts = burstDays.map(day);
  const drops = dropDays.map(day);
  return (world) => {
    if (bursts.includes(world.tick)) applyCommand(world, burst);
    if (drops.includes(world.tick)) {
      const cell = busiestHungryCell(world);
      if (cell !== null) applyCommand(world, { type: 'placeFood', cell });
    }
  };
}

const WINTER_START_TICK = SEASON_DAYS * TICKS_PER_DAY;
const WINTER_END_TICK = CHALLENGES.winter.days * TICKS_PER_DAY;

export const winterRandomPlay: StrategyInfo = {
  name: 'Random play',
  description:
    'Each of the 3 drops happens at a random tick of the 60 days, on a random valid cell, and each of the 2 thaws at a random tick of winter.',
  create: randomly('winter', { type: 'thaw' }, [0, WINTER_END_TICK], [WINTER_START_TICK, WINTER_END_TICK]),
};

/** Timing chosen on development seeds (`hw-1` …), not on the reported ones. */
export const WINTER_PLAN = {
  thawDays: [33, 45],
  dropDays: [20, 38, 52],
};

export const winterPlan: StrategyInfo = {
  name: 'Sensible plan',
  description: `Thaws at the start of days ${WINTER_PLAN.thawDays.join(' and ')}. Food drops at the start of days ${WINTER_PLAN.dropDays.join(', ')}, each on the valid cell that the most villagers with hunger 50 or more would notice.`,
  create: () => planned({ type: 'thaw' }, WINTER_PLAN.thawDays, WINTER_PLAN.dropDays),
};

export const STRATEGIES: Record<ChallengeKind, StrategyInfo[]> = {
  longDry: [noInterventions, randomPlay, sensiblePlan],
  winter: [noInterventions, winterRandomPlay, winterPlan],
};

export interface ChallengeRun {
  seed: string;
  status: 'won' | 'lost';
  survivors: number;
  endDay: number;
  interventions: LoggedCommand[];
}

/** Plays a challenge for a seed with a strategy until it ends. */
export function playChallenge(kind: ChallengeKind, seed: string, strategy: StrategyInfo): ChallengeRun {
  const world = createWorld(seed, { challenge: kind });
  const act = strategy.create(seed);
  while (!isOver(world)) {
    act(world);
    step(world);
  }
  const c = world.challenge!;
  return {
    seed,
    status: c.status === 'won' ? 'won' : 'lost',
    survivors: survivors(world),
    endDay: Math.ceil((c.endTick ?? world.tick) / TICKS_PER_DAY),
    interventions: world.commandLog,
  };
}
