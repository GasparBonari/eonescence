import { Cell, cellI, cellIndex, cellJ, inBounds, isWalkableType, type Land } from './grid';

const DIAGONAL = 1.4142135623730951;
/** Paths are cheaper to walk, so routes follow them where sensible. */
const PATH_COST = 0.6;

const NEIGHBOURS: readonly (readonly [number, number, number])[] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, DIAGONAL],
  [1, -1, DIAGONAL],
  [-1, 1, DIAGONAL],
  [-1, -1, DIAGONAL],
];

// Working space for findPath, used again for every route: making it anew each time cost more than the search.
// It grows to the largest map it has seen.
let g = new Float64Array(0);
let parent = new Int32Array(0);
let closed = new Uint8Array(0);
let heap: MinHeap | null = null;

/**
 * A* over the cell grid with 8 directions and no corner cutting.
 * Returns the cells after `from` up to and including `to`, [] if already there,
 * or null if `to` can't be reached. Deterministic: ties break by insertion order.
 */
export function findPath(land: Land, from: number, to: number): number[] | null {
  const { cells } = land;
  const count = cells.length;
  if (from === to) return [];
  if (!isWalkableType(cells[to] ?? Cell.Water)) return null;

  if (g.length < count) {
    g = new Float64Array(count);
    parent = new Int32Array(count);
    closed = new Uint8Array(count);
  }
  g.fill(Infinity, 0, count);
  parent.fill(-1, 0, count);
  closed.fill(0, 0, count);
  heap ??= new MinHeap();
  heap.clear();
  const ti = cellI(land, to);
  const tj = cellJ(land, to);
  const heuristic = (c: number): number => {
    const di = Math.abs(cellI(land, c) - ti);
    const dj = Math.abs(cellJ(land, c) - tj);
    // Octile distance scaled by the cheapest step cost, so it never overestimates.
    return PATH_COST * (Math.max(di, dj) + (DIAGONAL - 1) * Math.min(di, dj));
  };

  g[from] = 0;
  heap.push(from, heuristic(from));
  while (heap.size > 0) {
    const current = heap.pop();
    if (current === to) break;
    if (closed[current]) continue;
    closed[current] = 1;
    const ci = cellI(land, current);
    const cj = cellJ(land, current);
    for (let k = 0; k < NEIGHBOURS.length; k++) {
      const [di, dj, length] = NEIGHBOURS[k]!;
      const ni = ci + di;
      const nj = cj + dj;
      if (!inBounds(land, ni, nj)) continue;
      const next = cellIndex(land, ni, nj);
      if (closed[next]) continue;
      const type = cells[next] ?? Cell.Water;
      if (!isWalkableType(type)) continue;
      // No squeezing diagonally between two blocked cells.
      if (di !== 0 && dj !== 0) {
        if (
          !isWalkableType(cells[cellIndex(land, ci + di, cj)] ?? 0) ||
          !isWalkableType(cells[cellIndex(land, ci, cj + dj)] ?? 0)
        )
          continue;
      }
      const cost = (g[current] ?? 0) + length * (type === Cell.Path || type === Cell.Bridge ? PATH_COST : 1);
      if (cost < (g[next] ?? Infinity)) {
        g[next] = cost;
        parent[next] = current;
        heap.push(next, cost + heuristic(next));
      }
    }
  }

  if (parent[to] === -1) return null;
  const path: number[] = [];
  for (let c = to; c !== from; c = parent[c] ?? from) path.push(c);
  return path.reverse();
}

/** Binary min-heap keyed by priority, ties broken by insertion order. */
class MinHeap {
  size = 0;
  private items: number[] = [];
  private priorities: number[] = [];
  private order: number[] = [];
  private counter = 0;

  clear(): void {
    this.size = 0;
    this.counter = 0;
  }

  push(item: number, priority: number): void {
    const { items, priorities, order } = this;
    const added = this.counter++;
    // Move the ones it goes before down a step, then put it in the gap. It came last, so it goes after its equals.
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (priorities[p]! <= priority) break;
      items[i] = items[p]!;
      priorities[i] = priorities[p]!;
      order[i] = order[p]!;
      i = p;
    }
    items[i] = item;
    priorities[i] = priority;
    order[i] = added;
  }

  pop(): number {
    const { items, priorities, order } = this;
    const top = items[0]!;
    const n = --this.size;
    // The last one takes the empty place at the top, and sinks to where it belongs.
    const item = items[n]!;
    const priority = priorities[n]!;
    const added = order[n]!;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= n) break;
      if (child + 1 < n && this.before(child + 1, priorities[child]!, order[child]!)) child += 1;
      if (!this.before(child, priority, added)) break;
      items[i] = items[child]!;
      priorities[i] = priorities[child]!;
      order[i] = order[child]!;
      i = child;
    }
    items[i] = item;
    priorities[i] = priority;
    order[i] = added;
    return top;
  }

  private before(a: number, priority: number, added: number): boolean {
    const p = this.priorities[a]!;
    return p < priority || (p === priority && this.order[a]! < added);
  }
}

/** Cells reachable on foot from `start` (flood fill). */
export function reachableFrom(land: Land, start: number): Uint8Array {
  const { cells } = land;
  const seen = new Uint8Array(cells.length);
  const stack = [start];
  seen[start] = 1;
  while (stack.length > 0) {
    const c = stack.pop() ?? 0;
    const ci = cellI(land, c);
    const cj = cellJ(land, c);
    for (const [di, dj] of NEIGHBOURS) {
      const ni = ci + di;
      const nj = cj + dj;
      if (!inBounds(land, ni, nj)) continue;
      const n = cellIndex(land, ni, nj);
      if (seen[n] || !isWalkableType(cells[n] ?? Cell.Water)) continue;
      if (di !== 0 && dj !== 0) {
        if (
          !isWalkableType(cells[cellIndex(land, ci + di, cj)] ?? 0) ||
          !isWalkableType(cells[cellIndex(land, ci, cj + dj)] ?? 0)
        )
          continue;
      }
      seen[n] = 1;
      stack.push(n);
    }
  }
  return seen;
}
