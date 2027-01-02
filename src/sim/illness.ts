/**
 * Sickness (docs/BRIEF.md §3, learning to survive). The hardy berry and
 * dangerous cold make a villager ill. An illness has a level (0–100) and
 * lasts: while ill it loses health in proportion to the level and recovers
 * none. A mild illness falls slowly while it is up and about, faster while it
 * rests, and at once when a healer gives it the herb that heals, which
 * villagers have to find out (herbsToGive). A serious one
 * (SERIOUS_ILLNESS) doesn't fall without herbs: rest only keeps it from
 * getting worse. A body left unburied makes people near it ill (burial.ts),
 * and in some worlds whoever keeps an ill person company catches it (catching.ts).
 *
 * What an illness costs and how much rest helps are facts villagers learn,
 * from their own illnesses and from neighbours they see get over theirs or die
 * of them.
 */
import { dosesToGive, learnFromHerbs, learnFromIllness, observe } from './activity';
import {
  ILLNESS_RECOVERY_PER_DAY,
  ILLNESS_REST_RECOVERY_PER_DAY,
  SERIOUS_ILLNESS,
  SERIOUS_ILLNESS_WORSENS_PER_DAY,
  TICKS_PER_DAY,
} from './constants';
import { illnessPerDay } from './body';
import { note, record } from './diary';
import { wordOfWork } from './others';
import { herbCure, practise } from './skills';
import { experience } from './ties';
import type { HerbKind, IllnessCause, Villager, World } from './types';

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
  const lost = Math.min(v.health, ((sick.level / 100) * illnessPerDay(v.traits)) / TICKS_PER_DAY);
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
  const { cause, worst, since } = v.sick;
  const days = (world.tick - since) / TICKS_PER_DAY;
  record(v, { tick: world.tick, kind: 'recovered', days });
  if (worst >= SERIOUS_ILLNESS) note(v, { tick: world.tick, kind: 'gotWell', days, worst, cause });
  v.sick = null;
}

/** What a healer carries now: these doses of herbs, or nothing. */
export function holdHerbs(healer: Villager, herbs: HerbKind[]): void {
  healer.herbs = herbs;
  healer.carrying = herbs.length > 0 ? 'herbs' : null;
  healer.carryCount = herbs.length;
}

/** A healer gives one dose of its herbs to a sick villager, or takes it itself. Only one kind of herb does anything. */
export function giveHerbs(world: World, healer: Villager, patient: Villager): void {
  const [herb, ...rest] = dosesToGive(world, healer);
  if (!herb || !patient.sick) return;
  const heals = herb === world.herbs.heals;
  const points = heals ? Math.min(patient.sick.level, herbCure(healer)) : 0;
  world.herbs.doses[herb] += 1;
  if (heals) {
    // Giving what does nothing teaches it no skill.
    practise(world, healer, 'healing');
    if (!world.herbs.found) {
      world.herbs.found = { by: healer.id, tick: world.tick };
      note(healer, { tick: world.tick, kind: 'foundHerb', herb, patientId: patient.id });
    }
  }
  const dose = { tick: world.tick, herb, points };
  if (patient.id !== healer.id) {
    record(healer, { ...dose, kind: 'gaveHerbs', patientId: patient.id });
    experience(patient, healer.id, 'herbs', points);
  }
  record(patient, { ...dose, kind: 'tookHerbs', healerId: healer.id });
  const cured = points >= patient.sick.level;
  learnFromHerbs(world, healer, patient, herb, points, cured);
  if (points > 0) wordOfWork(world, healer, 'healing', patient.id);
  // It throws away what it now knows to be no use, or less use than another.
  holdHerbs(healer, rest);
  holdHerbs(healer, dosesToGive(world, healer));
  if (points > 0) lower(world, patient, points);
}
