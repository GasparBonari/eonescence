/**
 * Villages that people found themselves (docs/ROADMAP.md, 3.4): from open land
 * to a camp with its plots marked out. Whoever settles has a home there from
 * then on, and with it belongs to the village (village.ts). They build the rest
 * by the same rules as the first village. Who goes, and why, isn't decided here.
 */
import { isBaby } from './ages';
import { Cell } from './grid';
import { bedsFree, moveTo } from './homes';
import { everyone, lifeOfAncestor } from './people';
import { changeLand, whatFits } from './land';
import { villageName } from './names';
import { record } from './diary';
import { markOut, pitches } from './terrain';
import { Region, type Villager, type World } from './types';
import { createVillage, villageOf } from './village';
import { emptyHands, leaveOldHome } from './villager';

/** Where a village can be founded: one to each part of the land that has none, on the spot the land was made with room for. */
export function openSites({ terrain, villages }: World): number[] {
  return terrain.wilds.map((w) => w.site).filter((site) => !villages.some((v) => v.places.plaza === site));
}

/**
 * These households found a village at an open site, where they already are. Returns its number, or null if it can't be
 * marked out as things stand there now. `coming`: how many more are on their way there.
 */
export function foundVillage(
  world: World,
  households: readonly (readonly Villager[])[],
  site: number,
  coming = 0,
): number | null {
  if (!openSites(world).includes(site)) return null;
  const { terrain, villages, seed, tick } = world;
  const cells = terrain.cells.slice();
  const places = markOut({ size: terrain.size, cells }, site, whatFits(world));
  // Somebody stands where the fire goes.
  if (cells[places.campfire.cell] !== Cell.Building) return null;
  const changes = Array.from(cells, (type, cell) => ({
    cell,
    type,
    ...(type === Cell.Grave ? { region: Region.Graveyard } : {}),
  })).filter(({ cell, type }) => type !== terrain.cells[cell]);

  const number = villages.length;
  const name = villageName(
    `village-${number}/${seed}`,
    villages.map((v) => v.name),
  );
  villages.push(createVillage(name, places, -1, tick));
  if (!changeLand(world, changes)) {
    villages.pop();
    return null;
  }
  const people = households.reduce((n, h) => n + h.length, coming);
  world.chronicle.entries.push({ tick, kind: 'newVillage', name, people });
  for (const household of households) settle(world, household, number, people - 1);
  return number;
}

/** When a village was founded, by whom (ids), and how many more were on their way there. */
export interface Founding {
  tick: number;
  by: number[];
  coming: number;
}

/**
 * How each village began, by its number: with those who came there with the world, or as its founders' diaries tell, or
 * null if none does. Reads the whole life of everyone there has ever been, so not for every tick.
 */
export function foundingsOf(world: World): (Founding | null)[] {
  const settlers = everyone(world).filter((p) => !p.parents && !p.created);
  const diaries = [
    ...world.ancestors.map((a) => ({ id: a.id, diary: lifeOfAncestor(world, a).diary })),
    ...world.villagers,
  ].sort((a, b) => a.id - b.id);
  const begun = diaries.flatMap(({ id, diary }) =>
    diary.flatMap((e) => (e.kind === 'settled' && e.founded ? [{ ...e, id }] : [])),
  );
  const came = new Map(diaries.map(({ id, diary }) => [id, diary.find((e) => e.kind === 'arrived')?.village]));
  return world.villages.map(({ name }, village) => {
    const by = settlers.map((p) => p.id).filter((id) => came.get(id) === (village === 0 ? undefined : name));
    if (village === 0 || by.length > 0) return { tick: 0, by, coming: 0 };
    const founders = begun.filter((e) => e.village === name);
    const [first] = founders;
    if (!first) return null;
    return { tick: first.tick, by: founders.map((e) => e.id), coming: first.others + 1 - founders.length };
  });
}

/**
 * A household makes its home in a village: one with a bed there for each of them, or else a tent they pitch by the
 * campfire. False, and they stay who they are, if there is no room for one. `others`: how many founded it with each of
 * them, or null if they join it.
 */
export function settle(
  world: World,
  household: readonly Villager[],
  village: number,
  others: number | null = null,
): boolean {
  const free = world.homes.findIndex((h, i) => h.village === village && bedsFree(world, i) >= household.length);
  const home = free >= 0 ? free : pitchTent(world, village);
  if (home === null) return false;
  const { name, empty } = world.villages[village]!;
  const from = new Map(household.map((v) => [v, villageOf(world, v).name]));
  // Their work was for the village they leave. A baby stays in the arms it is in.
  for (const v of household)
    if (v.carrying === 'baby') leaveOldHome(world, v);
    else if (!isBaby(v, world.tick)) emptyHands(world, v);
  moveTo(world, household, home);
  for (const v of household)
    record(v, {
      tick: world.tick,
      kind: 'settled',
      village: name,
      founded: others !== null,
      others: others ?? 0,
      from: from.get(v)!,
      again: empty !== null,
    });
  return true;
}

/** A tent more in a village, on a pitch that was left if there is one. Returns its place in World.homes, or null. */
function pitchTent(world: World, village: number): number | null {
  const { homes, terrain } = world;
  const left = homes.findIndex((h) => h.village === village && h.kind === 'tent' && !h.active);
  if (left >= 0) {
    Object.assign(homes[left]!, { active: true, condition: 1 });
    return left;
  }
  const { tents, campfire } = world.villages[village]!.places;
  for (const pitch of pitches(terrain, campfire.cell)) {
    if (!changeLand(world, [{ cell: pitch.cell, type: Cell.Building }])) continue;
    tents.push(pitch);
    return homes.push({ village, kind: 'tent', site: tents.length - 1, condition: 1, active: true }) - 1;
  }
  return null;
}
