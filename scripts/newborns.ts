/**
 * Follows the babies of a world tick by tick: who feeds them, what that costs,
 * and what becomes of them. For the births report.
 */
import {
  CARE_POINTS,
  DEATH_CAUSES,
  isBaby,
  raises,
  TICKS_PER_DAY,
  worthSoFar,
  type DeathCause,
  type Villager,
  type World,
} from '../src/sim';

/** Days lived by a group of people, portions they ate, and ticks spent on babies (feeding one or bringing one home) and with one in their arms. */
export interface Days {
  days: number;
  portions: number;
  care: number;
  arms: number;
  hunger: number;
}

export interface Newborns {
  born: number;
  /** Lived to be half a year old, died before that (by cause), or still a baby at the end. */
  grew: number;
  died: Record<DeathCause, number>;
  /** Times a baby was fed, by a parent and by others, and how hungry it was. */
  feedings: { parent: number; raiser: number; housemate: number; others: number; hunger: number };
  /** Ticks babies lived, and spent in a parent's arms and in others'. */
  life: { ticks: number; inParents: number; inOthers: number };
  /** People who have a baby, and others in a couple who have none. */
  withBaby: Days;
  without: Days;
  /** Babies who lost both parents, and what became of them; and to whom those went who were taken in. */
  orphans: { all: number; takenIn: number; died: number; setOut: number; toHousemate: number; toFriend: number };
}

const none = (): Days => ({ days: 0, portions: 0, care: 0, arms: 0, hunger: 0 });

export function followNewborns(world: World): { look: () => void; result: Newborns } {
  const result: Newborns = {
    born: 0,
    grew: 0,
    died: Object.fromEntries(DEATH_CAUSES.map((c) => [c, 0])) as Newborns['died'],
    feedings: { parent: 0, raiser: 0, housemate: 0, others: 0, hunger: 0 },
    life: { ticks: 0, inParents: 0, inOthers: 0 },
    withBaby: none(),
    without: none(),
    orphans: { all: 0, takenIn: 0, died: 0, setOut: 0, toHousemate: 0, toFriend: 0 },
  };
  let babies: { baby: Villager; home: number; orphan: boolean }[] = [];
  let groups = new Map<number, Days>();
  /** Call once after every tick. */
  const look = () => {
    const now = world.tick - 1;
    if (now % TICKS_PER_DAY === 0) {
      groups = new Map();
      const all = world.villagers.filter((v) => v.alive && isBaby(v, now));
      for (const v of world.villagers) {
        if (!v.alive || isBaby(v, now)) continue;
        const group = all.some((b) => raises(v, b)) ? result.withBaby : v.partner !== null ? result.without : null;
        if (!group) continue;
        groups.set(v.id, group);
        group.days += 1;
        group.hunger += v.hunger;
      }
    }
    for (const v of world.villagers) {
      if (v.born === now) {
        babies.push({ baby: v, home: v.home, orphan: false });
        result.born += 1;
      }
      const group = groups.get(v.id);
      if (group && v.alive) {
        if (v.task.kind === 'feed' || v.task.kind === 'bringHome') group.care += 1;
        if (v.carrying === 'baby') group.arms += 1;
      }
      for (let i = v.events.length - 1; i >= 0 && v.events[i]!.tick === now; i--) {
        const e = v.events[i]!;
        if (e.kind === 'ate' && group) group.portions += 1;
        if (e.kind !== 'fedBaby') continue;
        const entry = babies.find((b) => b.baby.id === e.babyId);
        if (!entry) continue;
        const { baby, home } = entry;
        const by = baby.parents?.includes(v.id)
          ? 'parent'
          : raises(v, baby)
            ? 'raiser'
            : home === v.home
              ? 'housemate'
              : 'others';
        result.feedings[by] += 1;
        result.feedings.hunger += baby.hunger + e.points;
      }
    }
    babies = babies.filter((entry) => {
      const { baby } = entry;
      const { orphans, life } = result;
      if (!baby.alive) {
        const death = baby.events.find((e) => e.kind === 'died');
        if (death?.kind === 'died') result.died[death.cause] += 1;
        if (entry.orphan) orphans.died += 1;
        return false;
      }
      if (!isBaby(baby, now)) {
        result.grew += 1;
        if (entry.orphan) orphans.setOut += 1;
        return false;
      }
      life.ticks += 1;
      if (baby.task.kind === 'held') {
        if (baby.parents?.includes(baby.task.by)) life.inParents += 1;
        else life.inOthers += 1;
      }
      const left = world.villagers.some((p) => p.alive && raises(p, baby));
      if (!left && !entry.orphan) {
        entry.orphan = true;
        orphans.all += 1;
      } else if (left && entry.orphan) {
        entry.orphan = false;
        orphans.takenIn += 1;
        const taker = world.villagers.find((p) => p.id === baby.raisedBy)!;
        const friend = taker.mind.beliefs.ties.some(
          (t) => baby.parents!.includes(t.id) && worthSoFar(t) >= CARE_POINTS,
        );
        if (entry.home === taker.home) orphans.toHousemate += 1;
        else if (friend) orphans.toFriend += 1;
      }
      entry.home = baby.home;
      return true;
    });
  };
  return { look, result };
}

/** The same numbers for several worlds together. */
export function addUp(all: readonly Newborns[]): Newborns {
  const sum = (xs: readonly unknown[]): unknown => {
    const [first] = xs;
    if (typeof first === 'number') return (xs as number[]).reduce((a, b) => a + b, 0);
    return Object.fromEntries(
      Object.keys(first as object).map((k) => [k, sum(xs.map((x) => (x as Record<string, unknown>)[k]))]),
    );
  };
  return sum(all) as Newborns;
}
