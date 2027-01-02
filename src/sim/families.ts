/**
 * Families (docs/BRIEF.md §3, couples and births). Two grown-ups who have found
 * each other to be friends (ties.ts) become a couple, unless they are close
 * relatives, and look for a home with beds for both. While both eat well and
 * there is room at home, they may have a child.
 *
 * Whom that brings together follows from what the two have lived through.
 * Having children is a rule of the body, as growing old is: nobody decides it,
 * hopes for it or plans with it. No plan reads who is a couple or whose child
 * someone is.
 *
 * A child is born into the arms of one of its parents, and for its first half
 * year others look after it (babies.ts). Then it sets out, knows nothing of the
 * world but who fed it, and lives as everyone does.
 */
import { spared } from './activity';
import { isBaby, isUp, stageOf, yearsOld } from './ages';
import { birthChance, oldFrom } from './body';
import { BABY_DAYS, CARE_POINTS, FLOOR_ROOM, RECOVERY_MAX_HUNGER, TICKS_PER_DAY } from './constants';
import { needsHands, takeUp } from './babies';
import { note, record } from './diary';
import { bedsFree, bedsIn, bedsLeft, homeDoor, homeOf, householdOf, livesWithParents, moveTo, raises } from './homes';
import { personById, villagerById } from './people';
import { deriveRng, nextFloat } from './rng';
import { worthSoFar } from './ties';
import type { Home, Person, Villager, World } from './types';
import { sameVillage } from './village';
import { emptyHands, leaveOldHome, regionAt } from './villager';
import { addNewborn, setOut } from './world';

/** Once a day, before anyone gets up: who leaves home for the first time, who is a couple, who moves house, and who gets a child. */
export function liveTogether(world: World): void {
  if (world.tick % TICKS_PER_DAY !== 0) return;
  for (const v of world.villagers)
    if (v.alive && v.born !== null && world.tick - v.born === BABY_DAYS * TICKS_PER_DAY) {
      setOut(world, v);
      note(v, { tick: world.tick, kind: 'setOut' });
    }
  partCouples(world);
  joinCouples(world);
  // Nobody moves house in bad weather.
  if (world.sky.kind === 'clear') {
    const free = bedsLeft(world);
    for (const v of world.villagers) if (isUp(v, world.tick)) chooseHome(world, v, free);
  }
  for (const v of [...world.villagers]) haveChild(world, v);
}

// ── Homes ───────────────────────────────────────────────────────────────────

/**
 * Moves a villager to a better home, with its partner and their children, if
 * there is one with beds for all. A couple moves to live together. Anyone
 * leaves a tent for a cottage, once it has learned that tents keep out less of
 * the weather, and a home without a bed left for one that has a bed to spare.
 * They take the home with most room in their village. `free` has the beds free in each home, and
 * is kept up to date.
 */
function chooseHome(world: World, v: Villager, free: number[]): void {
  const partner = v.partner === null ? undefined : villagerById(world, v.partner);
  // Going to live in another village is nobody's side effect: homes there don't count, and a partner there stays there.
  const near = partner && sameVillage(world, partner, v) ? partner : undefined;
  const apart = near !== undefined && near.home !== v.home;
  const crowded = free[v.home]! < 1;
  const here = homeOf(world, v)!;
  if (!(apart || crowded || here.kind === 'tent') || livesWithParents(world, v)) return;
  const tentsAreWorse = spared(world, v, 'tent', 'cottage') > 0;
  const drier = (home: Home) => tentsAreWorse && home.kind === 'cottage';
  const movers = [...new Set([v, near].flatMap((p) => (p ? householdOf(world, p) : [])))];
  /** Beds left there once they all live there. */
  const room = (index: number) => free[index]! - movers.filter((m) => m.home !== index).length;

  let best = apart && room(v.home) >= 0 ? v.home : null;
  for (const [index, home] of world.homes.entries()) {
    if (index === v.home || home.village !== here.village || room(index) < 0) continue;
    if (drier(here) && !drier(home)) continue;
    if (!apart && !(drier(home) && !drier(here)) && !(crowded && room(index) >= 1)) continue;
    const than = best === null ? null : world.homes[best]!;
    if (than && drier(than) !== drier(home) ? drier(than) : best !== null && room(index) <= room(best)) continue;
    best = index;
  }
  if (best === null) return;
  const going = movers.filter((m) => m.home !== best);
  const why = apart ? 'partner' : drier(world.homes[best]!) && !drier(here) ? 'cottage' : 'room';
  const changed = new Set([best, ...going.map((m) => m.home)]);
  moveTo(world, going, best);
  for (const index of changed) free[index] = bedsFree(world, index);
  const { kind: to } = world.homes[best]!;
  const region = regionAt(world, homeDoor(world, v));
  for (const m of going) {
    const parent = m !== v && m !== near ? movers.find((p) => m.parents?.includes(p.id)) : undefined;
    const companion = parent ? parent.id : apart ? m.partner : null;
    record(m, { tick: world.tick, kind: 'movedHome', region, to, why: parent ? 'child' : why, with: companion });
    leaveOldHome(world, m);
  }
}

// ── Couples ─────────────────────────────────────────────────────────────────

/** What someone has been worth to a villager so far, in points: 0 if it doesn't keep them in mind. */
function worthOfTie(v: Villager, id: number): number {
  const tie = v.mind.beliefs.ties.find((t) => t.id === id);
  return tie ? worthSoFar(tie) : 0;
}

/** A villager, its parents and theirs, by id. */
function family(world: World, person: Person): number[] {
  const parents = (id: number) => personById(world, id)?.parents ?? [];
  const own = parents(person.id);
  return [person.id, ...own, ...own.flatMap(parents)];
}

/**
 * Close relatives: one is a parent or grandparent of the other, or its aunt or
 * uncle, or they have a parent in common. Cousins aren't: nobody comes from
 * outside, so after a few years most people of an age are cousins.
 */
export function areRelated(world: World, a: Person, b: Person): boolean {
  const near = (x: Person, y: Person) => [x.id, ...(x.parents ?? [])].some((id) => family(world, y).includes(id));
  return near(a, b) || near(b, a);
}

/** A couple is over when one of them is worth nothing to the other any more, or dies (`die` in villager.ts). */
function partCouples(world: World): void {
  for (const v of world.villagers) {
    const partner = v.partner === null ? undefined : villagerById(world, v.partner);
    if (!partner || (worthOfTie(v, partner.id) > 0 && worthOfTie(partner, v.id) > 0)) continue;
    v.partner = null;
    partner.partner = null;
    record(v, { tick: world.tick, kind: 'parted', neighbourId: partner.id });
    record(partner, { tick: world.tick, kind: 'parted', neighbourId: v.id });
  }
}

/**
 * Grown-ups who are friends to each other become couples, the closest first, unless they are closely related or one
 * took the other in as a child. Having fed someone now and then is no hindrance: neighbours do that too.
 */
function joinCouples(world: World): void {
  const single = world.villagers.filter(
    (v) => isUp(v, world.tick) && v.partner === null && stageOf(yearsOld(v, world.tick) ?? 0) !== 'child',
  );
  const byId = new Map(single.map((v) => [v.id, v]));
  const pairs = single.flatMap((a) =>
    a.mind.beliefs.ties.flatMap((tie) => {
      const b = tie.id > a.id ? byId.get(tie.id) : undefined;
      if (!b) return [];
      const worth = Math.min(worthSoFar(tie), worthOfTie(b, a.id));
      return worth >= CARE_POINTS && !areRelated(world, a, b) && !raises(a, b) && !raises(b, a)
        ? [{ a, b, worth }]
        : [];
    }),
  );
  // Whoever came first goes first when two pairs are equally close, so that the order doesn't hang on anybody's memory.
  for (const { a, b } of pairs.sort((x, y) => y.worth - x.worth || x.a.id - y.a.id || x.b.id - y.b.id)) {
    if (a.partner !== null || b.partner !== null) continue;
    a.partner = b.id;
    b.partner = a.id;
    record(a, { tick: world.tick, kind: 'becameCouple', neighbourId: b.id });
    record(b, { tick: world.tick, kind: 'becameCouple', neighbourId: a.id });
  }
}

// ── Births ──────────────────────────────────────────────────────────────────

/** Fed so well that the body mends itself, and not ill. */
const eatsWell = (v: Villager) => v.hunger < RECOVERY_MAX_HUNGER && !v.sick;

/**
 * Whether this couple could have a child today: not while either has a baby, its own or one it took in, nor in a home
 * that takes nobody more, or has too few beds for their own family.
 */
export function mayHaveChild(world: World, a: Villager, b: Villager): boolean {
  const { tick } = world;
  return (
    [a, b].every((v) => v.alive && stageOf(yearsOld(v, tick) ?? 0, oldFrom(v.traits)) === 'adult' && eatsWell(v)) &&
    a.home === b.home &&
    bedsFree(world, a.home) > -FLOOR_ROOM &&
    householdOf(world, a).length < bedsIn(homeOf(world, a)!) &&
    !world.villagers.some((c) => c.alive && isBaby(c, tick) && (raises(a, c) || raises(b, c)))
  );
}

function haveChild(world: World, v: Villager): void {
  // Once for each couple.
  if (v.partner === null || v.partner < v.id) return;
  const partner = villagerById(world, v.partner);
  if (!partner || !mayHaveChild(world, v, partner)) return;
  const { seed, tick } = world;
  // A stream for each couple and day, so nothing has to be kept.
  if (
    nextFloat(deriveRng(seed, `births/${v.id}/${partner.id}/${tick / TICKS_PER_DAY}`)) >=
    birthChance(v.traits, partner.traits)
  )
    return;
  const child = addNewborn(world, [v, partner]);
  record(child, { tick, kind: 'born', parents: [v.id, partner.id] });
  record(v, { tick, kind: 'hadChild', childId: child.id, neighbourId: partner.id });
  record(partner, { tick, kind: 'hadChild', childId: child.id, neighbourId: v.id });
  // Into the arms of a parent: rather one whose hands are free, or else it leaves its work. With other babies in both their arms it lies at home.
  const busy = ({ carrying, mind }: Villager) =>
    carrying !== null || (mind.current !== null && needsHands(mind.current));
  const parents = [v, partner];
  const parent = parents.find((p) => !busy(p)) ?? parents.find((p) => p.carrying !== 'baby');
  if (!parent) return;
  if (busy(parent)) emptyHands(world, parent);
  takeUp(world, parent, child);
}
