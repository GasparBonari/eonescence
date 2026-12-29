import {
  FOOD_DROP_NOTICE_RADIUS,
  FOOD_DROP_PORTIONS,
  MAX_CREATED_VILLAGERS,
  TRAIT_MAX,
  TRAIT_MIN,
  VILLAGER_NAME_MAX_LENGTH,
} from './constants';
import { isUp } from './ages';
import { startBurst } from './challenge';
import { record } from './diary';
import { seasonOf } from './seasons';
import { startStorm } from './weather';
import { Cell, cellDistance } from './grid';
import type { Land } from './grid';
import { reachableFrom } from './pathfinding';
import { everyone } from './people';
import { TRAIT_KEYS } from './types';
import type { LoggedCommand, Looks, Traits, World, WorldCommand } from './types';
import { CLOTHING_COLOURS, HAIR_COLOURS, addCreatedVillager } from './world';
import { currentCell, regionAt, remember } from './villager';

export type PlacementProblem =
  'outOfBounds' | 'water' | 'bridge' | 'building' | 'tree' | 'rock' | 'field' | 'grave' | 'occupied' | 'unreachable';

/** Why a command was refused. */
export type CommandProblem =
  | PlacementProblem
  | 'noDropsLeft'
  | 'noRainLeft'
  | 'notInDrought'
  | 'noThawsLeft'
  | 'notInWinter'
  | 'thawing'
  | 'challengeOnly'
  | 'notInChallenge'
  | 'sandboxOnly'
  | 'challengeOver'
  | 'watchingRun'
  | 'nameMissing'
  | 'nameTooLong'
  | 'nameTaken'
  | 'traitOutOfRange'
  | 'looksOutOfRange'
  | 'villagerLimit'
  | 'stormInDrought'
  | 'stormComing';

export const COMMAND_MESSAGES: Record<CommandProblem, string> = {
  outOfBounds: 'That is outside the valley.',
  water: 'Food would wash away in the river.',
  bridge: 'Keep the bridge clear.',
  building: 'There is a building there.',
  tree: 'Trees are in the way.',
  rock: 'There is a rock there.',
  field: 'The fields are fenced off.',
  grave: 'That is for the dead.',
  occupied: 'There is already food right there.',
  unreachable: 'Nobody could reach that spot.',
  noDropsLeft: 'No food drops left.',
  noRainLeft: 'No rain bursts left.',
  notInDrought: 'It is raining already.',
  noThawsLeft: 'No thaws left.',
  notInWinter: 'There is nothing to thaw before winter.',
  thawing: 'It is thawing already.',
  challengeOnly: 'That belongs to a challenge.',
  notInChallenge: 'The weather follows the challenge schedule.',
  sandboxOnly: 'A challenge keeps the rules it was balanced with.',
  challengeOver: 'The challenge is over.',
  watchingRun: 'This is a shared run: play the world yourself to make changes.',
  nameMissing: 'Give your villager a name.',
  nameTooLong: `Names can be up to ${VILLAGER_NAME_MAX_LENGTH} characters.`,
  nameTaken: 'Someone here already has that name.',
  traitOutOfRange: `Traits go from ${TRAIT_MIN} to ${TRAIT_MAX}.`,
  looksOutOfRange: 'Pick one of the colours shown.',
  villagerLimit: `Up to ${MAX_CREATED_VILLAGERS} villagers can be added to one world.`,
  stormInDrought: 'No storm comes in a drought.',
  stormComing: 'A storm is already on its way.',
};

const validIndex = (x: number, count: number) => Number.isInteger(x) && x >= 0 && x < count;

/** Why a new villager can't be added, or null if it can. The UI checks names with the same rule. */
export function newVillagerProblem(
  existingNames: readonly string[],
  createdCount: number,
  name: string,
  traits: Traits,
  looks?: Looks,
): CommandProblem | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return 'nameMissing';
  if (trimmed.length > VILLAGER_NAME_MAX_LENGTH) return 'nameTooLong';
  const lower = trimmed.toLowerCase();
  if (existingNames.some((n) => n.toLowerCase() === lower)) return 'nameTaken';
  for (const value of TRAIT_KEYS.map((key) => traits[key])) {
    if (!(value >= TRAIT_MIN && value <= TRAIT_MAX)) return 'traitOutOfRange';
  }
  if (looks && !(validIndex(looks.clothing, CLOTHING_COLOURS) && validIndex(looks.hair, HAIR_COLOURS)))
    return 'looksOutOfRange';
  if (createdCount >= MAX_CREATED_VILLAGERS) return 'villagerLimit';
  return null;
}

/**
 * Why food can't be dropped on a cell, or null if it can. Pure, so the UI can
 * preview placement with the same rule the simulation enforces.
 */
export function placementProblem(
  land: Land,
  activeFoodCells: readonly number[],
  reachable: Uint8Array,
  cell: number,
): PlacementProblem | null {
  if (cell < 0 || cell >= land.cells.length) return 'outOfBounds';
  switch (land.cells[cell]) {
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
    case Cell.Grave:
      return 'grave';
  }
  if (activeFoodCells.some((c) => cellDistance(land, c, cell) < 1.5)) return 'occupied';
  if (!reachable[cell]) return 'unreachable';
  return null;
}

export function checkFoodPlacement(world: World, cell: number): PlacementProblem | null {
  const food = world.patches.filter((p) => p.active).map((p) => p.cell);
  const reachable = reachableFrom(world.terrain, world.villages[0]!.places.plaza);
  return placementProblem(world.terrain, food, reachable, cell);
}

export type CommandResult = { ok: true } | { ok: false; problem: CommandProblem };

/** Why the challenge rules refuse a command, if they do. */
function challengeProblem(world: World, command: WorldCommand): CommandProblem | null {
  const c = world.challenge;
  if (!c) {
    if (command.type === 'rainBurst' || command.type === 'thaw') return 'challengeOnly';
    if (command.type === 'storm') {
      if (world.weather === 'drought') return 'stormInDrought';
      if (world.sky.kind === 'clouds' || world.sky.kind === 'storm') return 'stormComing';
    }
    return null;
  }
  if (c.status !== 'playing') return 'challengeOver';
  switch (command.type) {
    case 'placeFood':
      return c.dropsLeft > 0 ? null : 'noDropsLeft';
    case 'setWeather':
      return 'notInChallenge';
    case 'addVillager':
    case 'storm':
      return 'sandboxOnly';
    case 'thaw':
      if (c.kind !== 'winter') return 'challengeOnly';
      if (c.burstsLeft <= 0) return 'noThawsLeft';
      if (seasonOf(world) !== 'winter') return 'notInWinter';
      return c.burstUntilTick === null ? null : 'thawing';
    case 'rainBurst':
      if (c.kind !== 'longDry') return 'challengeOnly';
      if (c.burstsLeft <= 0) return 'noRainLeft';
      return world.weather === 'drought' ? null : 'notInDrought';
  }
}

/**
 * Applies a command now, between ticks, and logs it with the current tick so
 * the run can be replayed exactly. Rejected commands aren't logged. In a
 * challenge, drops, rain bursts and thaws use up charges, and the weather is
 * the challenge's own.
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
        if (
          !isUp(v, world.tick) ||
          cellDistance(world.terrain, currentCell(world, v), command.cell) > FOOD_DROP_NOTICE_RADIUS
        )
          continue;
        remember(world, v, patch);
        record(v, { tick: world.tick, kind: 'noticedDrop', region: regionAt(world, command.cell) });
        v.mind.interrupted = true;
        v.nextDecisionTick = world.tick;
      }
      break;
    }
    case 'setWeather':
      world.weather = command.weather;
      break;
    case 'rainBurst':
    case 'thaw':
      startBurst(world);
      break;
    case 'storm':
      startStorm(world);
      break;
    case 'addVillager': {
      const problem = newVillagerProblem(
        everyone(world).map((v) => v.name),
        everyone(world).filter((v) => v.created).length,
        command.name,
        command.traits,
        command.looks,
      );
      if (problem) return { ok: false, problem };
      addCreatedVillager(world, command.name.trim(), command.traits, command.looks);
      break;
    }
  }
  world.commandLog.push({ tick: world.tick, command });
  return { ok: true };
}

/** Re-applies logged commands at their ticks while advancing to `tick`. */
export function replayTo(world: World, log: readonly LoggedCommand[], tick: number, stepFn: (w: World) => void): void {
  let next = log.findIndex((entry) => entry.tick >= world.tick);
  if (next === -1) next = log.length;
  while (world.tick < tick) {
    next = applyScheduled(world, log, next);
    stepFn(world);
  }
}

/**
 * Applies the commands in `log` (sorted by tick) that are due at the world's
 * current tick, starting from index `next`, exactly as they were applied when
 * recorded: between ticks. Returns the index of the next command still to come.
 * Commands that are refused (as they were then, if the run is honest) are skipped.
 */
export function applyScheduled(world: World, log: readonly LoggedCommand[], next: number): number {
  let i = next;
  while (i < log.length && (log[i] as LoggedCommand).tick < world.tick) i++;
  while (i < log.length && (log[i] as LoggedCommand).tick === world.tick)
    applyCommand(world, (log[i++] as LoggedCommand).command);
  return i;
}
