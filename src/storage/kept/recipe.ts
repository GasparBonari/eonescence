/** The village that every kept save is of. */
import { settle } from '../../sim/founding';
import { foundByHand } from '../../sim/twoVillages';
import {
  applyCommand,
  createWorld,
  step,
  TICKS_PER_DAY,
  villageNumber,
  type World,
  type WorldCommand,
} from '../../sim';

const AVERAGE = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };
/** Into the first winter: by then people have fallen ill, been treated, died and been buried. */
const DAYS = 110;
/** The day some of the first village's people are put on open land to found a third: whether any go by themselves is up to them. */
const THIRD_VILLAGE = 40;
/** And the day some found a fourth, which they leave empty again a day later. */
const CAMP = 60;
const COMMANDS: Record<number, WorldCommand> = {
  5: { type: 'addVillager', name: 'Keeper', traits: AVERAGE, looks: { clothing: 1, hair: 1 } },
  20: { type: 'setWeather', weather: 'drought' },
  26: { type: 'setWeather', weather: 'normal' },
  30: { type: 'storm' },
};

/** A village with a bit of everything in it: played with, through a drought and a storm, with two villages, a third founded and a fourth left empty, and into its first winter. */
export function keptVillage(): World {
  const world = createWorld('riverbend', { villages: 2 });
  let camp = -1;
  for (let day = 0; day < DAYS; day++) {
    const command = COMMANDS[day];
    if (command) applyCommand(world, command);
    if (day === THIRD_VILLAGE) foundByHand(world, 9);
    if (day === CAMP) camp = foundByHand(world, 2);
    if (day === CAMP + 1)
      for (const v of world.villagers) if (v.alive && villageNumber(world, v) === camp) settle(world, [v], 0);
    for (let i = 0; i < TICKS_PER_DAY; i++) step(world);
  }
  return world;
}
