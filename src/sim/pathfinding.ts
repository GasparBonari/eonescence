import { GRID_SIZE } from './constants';
import { Cell, cellI, cellIndex, cellJ, inBounds, isWalkableType } from './grid';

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

/**
 * A* over the cell grid with 8 directions and no corner cutting.
 * Returns the cells after `from` up to and including `to`, [] if already there,
 * or null if `to` can't be reached. Deterministic: ties break by insertion order.
 */
export function findPath(cells: Uint8Array, from: number, to: number): number[] | null {
  if (from === to) return [];
  if (!isWalkableType(cells[to] ?? Cell.Water)) return null;

  const size = GRID_SIZE * GRID_SIZE;
  const g = new Float64Array(size).fill(Infinity);
  const parent = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const heap = new MinHeap();
  const ti = cellI(to);
  const tj = cellJ(to);
  const heuristic = (c: number): number => {
    const di = Math.abs(cellI(c) - ti);
    const dj = Math.abs(cellJ(c) - tj);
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
    const ci = cellI(current);
    const cj = cellJ(current);
    for (const [di, dj, length] of NEIGHBOURS) {
      const ni = ci + di;
      const nj = cj + dj;
      if (!inBounds(ni, nj)) continue;
      const next = cellIndex(ni, nj);
      const type = cells[next] ?? Cell.Water;
      if (closed[next] || !isWalkableType(type)) continue;
      // No squeezing diagonally between two blocked cells.
      if (di !== 0 && dj !== 0) {
        if (!isWalkableType(cells[cellIndex(ci + di, cj)] ?? 0) || !isWalkableType(cells[cellIndex(ci, cj + dj)] ?? 0))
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
  private items: number[] = [];
  private priorities: number[] = [];
  private order: number[] = [];
  private counter = 0;

  get size(): number {
    return this.items.length;
  }

  push(item: number, priority: number): void {
    this.items.push(item);
    this.priorities.push(priority);
    this.order.push(this.counter++);
    this.up(this.items.length - 1);
  }

  pop(): number {
    const top = this.items[0] ?? -1;
    const last = this.items.length - 1;
    this.swap(0, last);
    this.items.pop();
    this.priorities.pop();
    this.order.pop();
    this.down(0);
    return top;
  }

  private less(a: number, b: number): boolean {
    const pa = this.priorities[a] ?? 0;
    const pb = this.priorities[b] ?? 0;
    return pa < pb || (pa === pb && (this.order[a] ?? 0) < (this.order[b] ?? 0));
  }

  private swap(a: number, b: number): void {
    for (const list of [this.items, this.priorities, this.order]) {
      const t = list[a] ?? 0;
      list[a] = list[b] ?? 0;
      list[b] = t;
    }
  }

  private up(index: number): void {
    let i = index;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }

  private down(index: number): void {
    let i = index;
    const n = this.items.length;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let smallest = i;
      if (l < n && this.less(l, smallest)) smallest = l;
      if (r < n && this.less(r, smallest)) smallest = r;
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }
}

/** Cells reachable on foot from `start` (flood fill). */
export function reachableFrom(cells: Uint8Array, start: number): Uint8Array {
  const seen = new Uint8Array(cells.length);
  const stack = [start];
  seen[start] = 1;
  while (stack.length > 0) {
    const c = stack.pop() ?? 0;
    const ci = cellI(c);
    const cj = cellJ(c);
    for (const [di, dj] of NEIGHBOURS) {
      const ni = ci + di;
      const nj = cj + dj;
      if (!inBounds(ni, nj)) continue;
      const n = cellIndex(ni, nj);
      if (seen[n] || !isWalkableType(cells[n] ?? Cell.Water)) continue;
      if (di !== 0 && dj !== 0) {
        if (!isWalkableType(cells[cellIndex(ci + di, cj)] ?? 0) || !isWalkableType(cells[cellIndex(ci, cj + dj)] ?? 0))
          continue;
      }
      seen[n] = 1;
      stack.push(n);
    }
  }
  return seen;
}
