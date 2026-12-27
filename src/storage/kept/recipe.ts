/** The village that every kept save is of. */
import { applyCommand, createWorld, step, TICKS_PER_DAY, type World, type WorldCommand } from '../../sim';

const AVERAGE = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1, strength: 1, intelligence: 1 };
/** Into the first winter: by then people have fallen ill, been treated, died and been buried. */
const DAYS = 110;
const COMMANDS: Record<number, WorldCommand> = {
  5: { type: 'addVillager', name: 'Keeper', traits: AVERAGE, looks: { clothing: 1, hair: 1 } },
  20: { type: 'setWeather', weather: 'drought' },
  26: { type: 'setWeather', weather: 'normal' },
  30: { type: 'storm' },
};

/** A village with a bit of everything in it: played with, through a drought and a storm, and into its first winter. */
export function keptVillage(): World {
  const world = createWorld('riverbend');
  for (let day = 0; day < DAYS; day++) {
    const command = COMMANDS[day];
    if (command) applyCommand(world, command);
    for (let i = 0; i < TICKS_PER_DAY; i++) step(world);
  }
  return world;
}
