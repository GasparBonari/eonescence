import { describe, expect, it } from 'vitest';
import { GATHERED_DAYS, TICKS_PER_DAY } from './constants';
import { forgetGathered, landOf } from './gathering';
import { cellAt, cellDistance, cellIndex } from './grid';
import { step } from './step';
import { WILD_FOODS, type World } from './types';
import { villageNumber } from './village';
import { createWorld } from './world';

const live = (days: number, tick: () => void) => {
  for (let i = 0; i < days * TICKS_PER_DAY; i++) tick();
};

/** One step, and where anybody took something from the land in it, by village: told by what they eat and carry. */
function watchedStep(world: World, seen: number[][]): void {
  const before = new Map(world.villagers.map((v) => [v.id, { carrying: v.carrying, task: v.task }]));
  step(world);
  for (const v of world.villagers) {
    const { carrying, task } = before.get(v.id) ?? {};
    const food = v.task.kind === 'eat' && world.patches[v.task.patchId]!.kind;
    // Whoever stands by a bush already begins to eat in the step it chooses to.
    const goesOn = task?.kind === 'eat' || (task?.kind === 'forage' && task.secondHelping);
    const ate = !goesOn && WILD_FOODS.some((f) => f === food);
    const took = !carrying && ['wood', 'firewood', 'grain', 'herbs'].includes(v.carrying ?? '');
    if (ate || took) seen[villageNumber(world, v)]!.push(cellAt(world.terrain, v.x, v.z));
  }
}

describe('the land a village lives from', () => {
  it('is kept trip by trip, as anyone could count them who watched', () => {
    const world = createWorld('gathering', { villages: 2 });
    const seen: number[][] = [[], []];
    live(25, () => watchedStep(world, seen));
    const sorted = (cells: number[]) => [...cells].sort((a, b) => a - b);
    expect(seen.every((cells) => cells.length > 50)).toBe(true);
    expect(world.villages.map((v) => sorted(v.gathered.flat()))).toEqual(seen.map(sorted));
  });

  it('lies around where they gathered at least twice, and is forgotten after some weeks', () => {
    const world = createWorld('gathering');
    const { terrain } = world;
    const village = world.villages[0]!;
    const at = (i: number, j: number) => cellIndex(terrain, i, j);
    const morning = () => {
      world.tick += TICKS_PER_DAY;
      forgetGathered(world);
    };
    village.gathered.at(-1)!.push(at(10, 10), at(12, 10), at(30, 30));
    // Today isn't over yet.
    expect(landOf(terrain, village)).toEqual({ places: [], cells: 0 });
    morning();
    const { places, cells } = landOf(terrain, village);
    expect(places).toEqual([at(10, 10), at(12, 10)]);
    const near = terrain.cells.filter((_, c) => places.some((p) => cellDistance(terrain, p, c) <= 3));
    expect(cells).toBe(near.length);
    for (let day = 1; day < GATHERED_DAYS; day++) morning();
    expect(landOf(terrain, village).places).toEqual(places);
    morning();
    expect(landOf(terrain, village).places).toEqual([]);
    expect(village.gathered).toHaveLength(GATHERED_DAYS + 1);
  });

  it('is only measured: a world lives on the same whatever stands in the lists', () => {
    const world = createWorld('gathering', { villages: 2 });
    live(10, () => step(world));
    const other = structuredClone(world);
    for (const village of other.villages) village.gathered = [[1, 2, 3], [4]];
    for (const w of [world, other]) live(20, () => step(w));
    const rest = (w: World) => ({ ...w, villages: w.villages.map((v) => ({ ...v, gathered: null })) });
    expect(other.villages[0]!.gathered).not.toEqual(world.villages[0]!.gathered);
    expect(rest(other)).toEqual(rest(world));
  });
});
