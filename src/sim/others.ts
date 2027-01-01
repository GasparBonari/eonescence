/**
 * Leaving work to others (docs/BRIEF.md §3, work and roles). A job is worth
 * what a villager's own work adds to what would happen without it: where
 * somebody else would soon do it, and better, it adds nothing. (In machine
 * learning this is called a difference reward.)
 *
 * Nobody is told how good the others are or whether they step in. A villager
 * learns what their trips bring from those it sees, and how soon others do the
 * work it left from what becomes of it. That is done only once nothing of it is
 * left: the ill neighbour has been treated, the building is finished, the
 * fields are bare, or a neighbour has told it where food is. One more basket of
 * grain while the fields stand full replaces nobody's.
 */
import { forWatchers, known, nextPatient, observe, seenWeight } from './activity';
import { LONG_HORIZON_DAYS, TICKS_PER_DAY } from './constants';
import { nextPlot } from './homes';
import { villagerById } from './people';
import { JOBS, type ActivityKind, type Beliefs, type Job, type Mind, type Villager, type World } from './types';
import { sameVillage, villageOf } from './village';

/** As far ahead as a plan counts what work pays. */
const WAIT_TICKS = LONG_HORIZON_DAYS * TICKS_PER_DAY;

const JOB_OF: Partial<Record<ActivityKind, Job>> = {
  buildCottage: 'building',
  buildGranary: 'building',
  buildBridge: 'building',
  harvest: 'farming',
  heal: 'healing',
  scout: 'foraging',
};

/** The granary and the village's next bridge, among the buildings and people a job is about. */
export const GRANARY = -1;
export const BRIDGE = -2;

const perJob = <T>(make: () => T): Record<Job, T> => ({
  building: make(),
  farming: make(),
  healing: make(),
  foraging: make(),
});

export function createOthers(): Beliefs['others'] {
  return perJob(() => ({ brings: { mean: 0, count: 0 }, stepIn: { mean: 0, count: 0 } }));
}

export function createLeft(): Mind['left'] {
  return perJob(() => ({ open: null, times: 0, done: 0, by: null }));
}

/**
 * What doing a job itself adds: what its own trip is worth, less what somebody
 * else's would be, by how soon somebody usually steps in. While it knows
 * nothing of the others it counts only on itself.
 */
export function added(world: World, v: Villager, job: Job, mine: number, worth: (brought: number) => number): number {
  const { brings, stepIn } = v.mind.beliefs.others[job];
  if (!world.leaving) return worth(mine);
  return Math.max(0, worth(mine) - known(stepIn) * worth(known(brings)));
}

/** It chose something else: the jobs it could have done are left for others, and it will see what becomes of them. */
export function noteLeft(world: World, v: Villager, valid: readonly ActivityKind[], chosen: ActivityKind): void {
  const { left } = v.mind;
  const doing = JOB_OF[chosen];
  for (const job of JOBS) {
    const { open } = left[job];
    if (job === doing) left[job].open = null;
    else if (open && world.tick - open.tick >= WAIT_TICKS) close(world, v, job, null);
  }
  for (const kind of valid) {
    const job = JOB_OF[kind];
    if (!job || job === doing || left[job].open) continue;
    let about: number | null = null;
    if (job === 'healing') about = nextPatient(world, v)?.id ?? null;
    // The village needs the granary first.
    if (job === 'building')
      about = valid.includes('buildGranary') ? GRANARY : (nextPlot(villageOf(world, v)) ?? BRIDGE);
    left[job].open = { tick: world.tick, about };
  }
}

/** What became of the work it left: others did it, the sooner the better, or it is still there. */
function close(world: World, v: Villager, job: Job, doer: Villager | null): void {
  const left = v.mind.left[job];
  const { open } = left;
  if (!open) return;
  left.open = null;
  // Someone it left ill who got well alone needed nobody.
  const patient = job === 'healing' && open.about !== null ? villagerById(world, open.about) : undefined;
  if (!doer && patient?.alive && !patient.sick) return;
  left.times += 1;
  if (doer) {
    left.done += 1;
    left.by = doer.id;
  }
  observe(v.mind.beliefs.others[job].stepIn, doer ? 1 - (world.tick - open.tick) / WAIT_TICKS : 0);
}

/** Somebody has done what this villager may have left. */
export function seeDone(world: World, v: Villager, doer: Villager, job: Job, about: number | null = null): void {
  const { open } = v.mind.left[job];
  if (open && open.about === about && world.tick - open.tick < WAIT_TICKS) close(world, v, job, doer);
}

/** Somebody has done the last of a job. Word of it gets round the village, as it does of who is ill and what is being built. */
export function wordOfWork(world: World, doer: Villager, job: Job, about: number | null = null): void {
  for (const v of world.villagers)
    if (v.alive && v.id !== doer.id && sameVillage(world, v, doer)) seeDone(world, v, doer, job, about);
}

/** A load brought in: its carrier learns what its own trips bring, and whoever sees it what others' do. */
export function learnFromDelivery(
  world: World,
  doer: Villager,
  item: 'wood' | 'grain' | 'firewood',
  load: number,
): void {
  const job = item === 'wood' ? 'building' : 'farming';
  const own = (b: Beliefs) => (item === 'firewood' ? b.firewood.brings : b.brings[job]);
  const theirs = (b: Beliefs) => (item === 'firewood' ? b.firewood.others : b.others[job].brings);
  observe(own(doer.mind.beliefs), load);
  forWatchers(world, doer, (n) => observe(theirs(n.mind.beliefs), load, seenWeight(n)));
}
