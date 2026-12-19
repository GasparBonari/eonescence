import { FOOD_DROP_NOTICE_RADIUS, FOOD_DROP_PORTIONS } from './constants';
import { startRainBurst } from './challenge';
import { Cell, cellDistance } from './grid';
import { reachableFrom } from './pathfinding';
import type { LoggedCommand, World, WorldCommand } from './types';
import { currentCell, record, regionAt, remember } from './villager';

export type PlacementProblem =
  'outOfBounds' | 'water' | 'bridge' | 'building' | 'tree' | 'rock' | 'field' | 'occupied' | 'unreachable';

/** Why a command was refused. */
export type CommandProblem =
  | PlacementProblem
  | 'noDropsLeft'
  | 'noRainLeft'
  | 'notInDrought'
  | 'challengeOnly'
  | 'notInChallenge'
  | 'sandboxOnly'
  | 'challengeOver';

export const COMMAND_MESSAGES: Record<CommandProblem, string> = {
  outOfBounds: 'That is outside Riverbend.',
  water: 'Food would wash away in the river.',
  bridge: 'Keep the bridge clear.',
  building: 'There is a building there.',
  tree: 'Trees are in the way.',
  rock: 'There is a rock there.',
  field: 'The fields are fenced off.',
  occupied: 'There is already food right there.',
  unreachable: 'Nobody could reach that spot.',
  noDropsLeft: 'No food drops left.',
  noRainLeft: 'No rain bursts left.',
  notInDrought: 'It is raining already.',
  challengeOnly: 'Rain bursts belong to The Long Dry.',
  notInChallenge: 'The weather follows the challenge schedule.',
  sandboxOnly: 'The Long Dry keeps the rules it was balanced with.',
  challengeOver: 'The challenge is over.',
};

/**
 * Why food can't be dropped on a cell, or null if it can. Pure, so the UI can
 * preview placement with the same rule the simulation enforces.
 */
export function placementProblem(
  cells: Uint8Array,
  activeFoodCells: readonly number[],
  reachable: Uint8Array,
  cell: number,
): PlacementProblem | null {
  if (cell < 0 || cell >= cells.length) return 'outOfBounds';
  switch (cells[cell]) {
    case Cell.Water:
      return 'water';
    case Cell.Bridge:
      return 'bridge';
    case Cell.Building:
      return 'building';
    case Cell.Tree:
      return 'tree';
    case Cell.Rock:
      return 'rock';
    case Cell.Field:
      return 'field';
  }
  if (activeFoodCells.some((c) => cellDistance(c, cell) < 1.5)) return 'occupied';
  if (!reachable[cell]) return 'unreachable';
  return null;
}

export function checkFoodPlacement(world: World, cell: number): PlacementProblem | null {
  const food = world.patches.filter((p) => p.active).map((p) => p.cell);
  return placementProblem(world.terrain.cells, food, reachableFrom(world.terrain.cells, world.terrain.plaza), cell);
}

export type CommandResult = { ok: true } | { ok: false; problem: CommandProblem };

/** Why the challenge rules refuse a command, if they do. */
function challengeProblem(world: World, command: WorldCommand): CommandProblem | null {
  const c = world.challenge;
  if (!c) return command.type === 'rainBurst' ? 'challengeOnly' : null;
  if (c.status !== 'playing') return 'challengeOver';
  switch (command.type) {
    case 'placeFood':
      return c.dropsLeft > 0 ? null : 'noDropsLeft';
    case 'setWeather':
      return 'notInChallenge';
    case 'setSocialLearning':
      return 'sandboxOnly';
    case 'rainBurst':
      if (c.rainBurstsLeft <= 0) return 'noRainLeft';
      return world.weather === 'drought' ? null : 'notInDrought';
  }
}

/**
 * Applies a command now, between ticks, and logs it with the current tick so
 * the run can be replayed exactly. Rejected commands aren't logged. In The
 * Long Dry, drops and rain bursts use up charges and the weather follows the
 * schedule.
 */
export function applyCommand(world: World, command: WorldCommand): CommandResult {
  const refused = challengeProblem(world, command);
  if (refused) return { ok: false, problem: refused };
  switch (command.type) {
    case 'placeFood': {
      const problem = checkFoodPlacement(world, command.cell);
      if (problem) return { ok: false, problem };
      const patch = {
        id: world.patches.length,
        kind: 'drop' as const,
        cell: command.cell,
        portions: FOOD_DROP_PORTIONS,
        capacity: FOOD_DROP_PORTIONS,
        regrowth: 0,
        active: true,
      };
      world.patches.push(patch);
      if (world.challenge) world.challenge.dropsLeft -= 1;
      // Villagers nearby notice it at once and reconsider this tick.
      for (const v of world.villagers) {
        if (!v.alive || cellDistance(currentCell(v), command.cell) > FOOD_DROP_NOTICE_RADIUS) continue;
        remember(world, v, patch);
        record(v, { tick: world.tick, kind: 'noticedDrop', region: regionAt(world, command.cell) });
        v.nextDecisionTick = world.tick;
      }
      break;
    }
    case 'setWeather':
      world.weather = command.weather;
      break;
    case 'rainBurst':
      startRainBurst(world);
      break;
    case 'setSocialLearning':
      world.socialLearning = command.on;
      break;
  }
  world.commandLog.push({ tick: world.tick, command });
  return { ok: true };
}

/** Re-applies logged commands at their ticks while advancing to `tick`. */
export function replayTo(world: World, log: readonly LoggedCommand[], tick: number, stepFn: (w: World) => void): void {
  let next = log.findIndex((entry) => entry.tick >= world.tick);
  if (next === -1) next = log.length;
  while (world.tick < tick) {
    while (next < log.length && log[next]?.tick === world.tick)
      applyCommand(world, (log[next++] as LoggedCommand).command);
    stepFn(world);
  }
}
