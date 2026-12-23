/**
 * Sickness (docs/BRIEF.md §3, learning to survive). The hardy berry and
 * dangerous cold make a villager ill. An illness has a level (0–100) and
 * lasts: while ill it loses health in proportion to the level and recovers
 * none. A mild illness falls slowly while it is up and about, faster while it
 * rests, and at once when a healer gives it herbs. A serious one
 * (SERIOUS_ILLNESS) doesn't fall without herbs: rest only keeps it from
 * getting worse. The living don't pass it on; a body left unburied makes people
 * near it ill (burial.ts).
 *
 * What an illness costs and how much rest helps are facts villagers learn,
 * from their own illnesses and from neighbours they see get over theirs or die
 * of them.
 */
import { learnFromHerbs, learnFromIllness, observe } from './activity';
import {
  ILLNESS_HEALTH_PER_DAY,
  ILLNESS_RECOVERY_PER_DAY,
  ILLNESS_REST_RECOVERY_PER_DAY,
  RECENT_EVENTS,
  SERIOUS_ILLNESS,
  SERIOUS_ILLNESS_WORSENS_PER_DAY,
  TICKS_PER_DAY,
} from './constants';
import { herbCure, practise } from './skills';
import type { IllnessCause, Villager, VillagerEvent, World } from './types';

function record(v: Villager, event: VillagerEvent): void {
  v.events.push(event);
  if (v.events.length > RECENT_EVENTS) v.events.shift();
}

/** Makes a villager ill, or more ill, by `points`. Returns the points added (the level stops at 100). */
export function catchIllness(world: World, v: Villager, points: number, cause: IllnessCause): number {
  const added = Math.min(points, 100 - (v.sick?.level ?? 0));
  if (added <= 0) return 0;
  if (v.sick) {
    v.sick.level += added;
    v.sick.worst = Math.max(v.sick.worst, v.sick.level);
    return added;
  }
  v.sick = { level: added, worst: added, healthLost: 0, since: world.tick, cause };
  // Falling ill from food is part of the meal's own event; from a body, burial.ts tells whose it was.
  if (cause === 'cold') record(v, { tick: world.tick, kind: 'caughtCold' });
  return added;
}

/** So ill that it won't get better without a healer's herbs. */
export function isSerious(v: Pick<Villager, 'sick'>): boolean {
  return (v.sick?.level ?? 0) >= SERIOUS_ILLNESS;
}

/** One tick of being ill: health lost, and the level falling. */
export function updateIllness(world: World, v: Villager, resting: boolean): void {
  const sick = v.sick;
  if (!sick) return;
  const lost = Math.min(v.health, ((sick.level / 100) * ILLNESS_HEALTH_PER_DAY) / TICKS_PER_DAY);
  v.health -= lost;
  v.healthLost += lost;
  sick.healthLost += lost;
  v.lastHarm = 'sickness';
  const b = v.mind.beliefs;
  if (isSerious(v)) {
    const worse = resting ? 0 : Math.min(100 - sick.level, SERIOUS_ILLNESS_WORSENS_PER_DAY / TICKS_PER_DAY);
    observe(resting ? b.seriousResting : b.seriousActive, -worse);
    sick.level += worse;
    sick.worst = Math.max(sick.worst, sick.level);
    return;
  }
  const recovery = (resting ? ILLNESS_REST_RECOVERY_PER_DAY : ILLNESS_RECOVERY_PER_DAY) / TICKS_PER_DAY;
  observe(resting ? b.recoverResting : b.recoverActive, recovery);
  lower(world, v, recovery);
}

function lower(world: World, v: Villager, points: number): void {
  if (!v.sick) return;
  v.sick.level -= points;
  if (v.sick.level > 1e-9) return;
  learnFromIllness(world, v);
  record(v, { tick: world.tick, kind: 'recovered', days: (world.tick - v.sick.since) / TICKS_PER_DAY });
  v.sick = null;
}

/** A healer gives one dose of its herbs to a sick villager, or takes it itself. */
export function giveHerbs(world: World, healer: Villager, patient: Villager): void {
  if (healer.carrying !== 'herbs' || !patient.sick) return;
  healer.carryCount -= 1;
  if (healer.carryCount <= 0) {
    healer.carrying = null;
    healer.carryCount = 0;
  }
  const points = Math.min(patient.sick.level, herbCure(healer));
  practise(world, healer, 'healing');
  world.illness.doses += 1;
  if (patient.id !== healer.id) record(healer, { tick: world.tick, kind: 'gaveHerbs', patientId: patient.id });
  record(patient, { tick: world.tick, kind: 'tookHerbs', healerId: healer.id });
  learnFromHerbs(world, healer, patient, points);
  lower(world, patient, points);
}
