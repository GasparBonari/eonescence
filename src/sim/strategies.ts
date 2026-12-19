/**
 * Scripted players for The Long Dry, used by the balance runner
 * (scripts/balance-long-dry.ts) and tests. Headless only. Each strategy is
 * called before every tick and may issue commands, exactly like a player.
 */
import { DROUGHT_END_TICK, DROUGHT_START_TICK, isOver } from './challenge';
import { applyCommand, placementProblem } from './commands';
import { FOOD_DROP_NOTICE_RADIUS, TICKS_PER_DAY } from './constants';
import { cellDistance } from './grid';
import { reachableFrom } from './pathfinding';
import { deriveRng, nextInt } from './rng';
import { step } from './step';
import type { LoggedCommand, World } from './types';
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
  const reachable = reachableFrom(world.terrain.cells, world.terrain.plaza);
  const food = world.patches.filter((p) => p.active).map((p) => p.cell);
  const cells: number[] = [];
  for (let c = 0; c < world.terrain.cells.length; c++) {
    if (placementProblem(world.terrain.cells, food, reachable, c) === null) cells.push(c);
  }
  return cells;
}

/** The valid cell that the most hungry villagers (hunger ≥ `hunger`) would notice. Ties: lowest cell index. */
export function busiestHungryCell(world: World, hunger = 50): number | null {
  const hungry = world.villagers.filter((v) => v.alive && v.hunger >= hunger).map(currentCell);
  let best: number | null = null;
  let bestCount = 0;
  for (const c of validDropCells(world)) {
    let count = 0;
    for (const h of hungry) if (cellDistance(c, h) <= FOOD_DROP_NOTICE_RADIUS) count += 1;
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
  description: 'Never drops food or calls rain.',
  create: () => () => {},
};

/**
 * Uses every charge at a random tick during the drought, on a random valid
 * cell anywhere on the map. Seeded by the world seed.
 */
export const randomPlay: StrategyInfo = {
  name: 'Random play',
  description:
    'Each of the 3 drops and 2 rain bursts happens at a random tick during the drought (days 6–24); drops land on a random valid cell.',
  create: (seed) => {
    const rng = deriveRng(seed, 'strategy/random');
    const span = DROUGHT_END_TICK - DROUGHT_START_TICK;
    const drops = [0, 1, 2].map(() => DROUGHT_START_TICK + nextInt(rng, span)).sort((a, b) => a - b);
    const rains = [0, 1].map(() => DROUGHT_START_TICK + nextInt(rng, span)).sort((a, b) => a - b);
    return (world) => {
      while (drops.length && (drops[0] ?? Infinity) <= world.tick) {
        const cells = validDropCells(world);
        const cell = cells[nextInt(rng, cells.length)];
        if (cell !== undefined) applyCommand(world, { type: 'placeFood', cell });
        drops.shift();
      }
      // A burst already in progress refuses the next one: try again each tick until it lands.
      if (rains.length && (rains[0] ?? Infinity) <= world.tick) {
        if (applyCommand(world, { type: 'rainBurst' }).ok) rains.shift();
      }
    };
  },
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
  create: () => {
    const rains = SENSIBLE_PLAN.rainDays.map(day);
    const drops = SENSIBLE_PLAN.dropDays.map(day);
    return (world) => {
      if (rains.includes(world.tick)) applyCommand(world, { type: 'rainBurst' });
      if (drops.includes(world.tick)) {
        const cell = busiestHungryCell(world);
        if (cell !== null) applyCommand(world, { type: 'placeFood', cell });
      }
    };
  },
};

export const STRATEGIES: StrategyInfo[] = [noInterventions, randomPlay, sensiblePlan];

export interface ChallengeRun {
  seed: string;
  status: 'won' | 'lost';
  survivors: number;
  endDay: number;
  interventions: LoggedCommand[];
}

/** Plays The Long Dry for a seed with a strategy until it ends. */
export function playChallenge(seed: string, strategy: StrategyInfo): ChallengeRun {
  const world = createWorld(seed, { challenge: true });
  const act = strategy.create(seed);
  while (!isOver(world)) {
    act(world);
    step(world);
  }
  const c = world.challenge!;
  return {
    seed,
    status: c.status === 'won' ? 'won' : 'lost',
    survivors: world.villagers.filter((v) => v.alive).length,
    endDay: Math.ceil((c.endTick ?? world.tick) / TICKS_PER_DAY),
    interventions: world.commandLog,
  };
}
