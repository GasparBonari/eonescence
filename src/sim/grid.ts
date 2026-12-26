import { GRID_SIZE, MAP_HALF_SIZE } from './constants';

/** What occupies a cell. Stored as numbers in a Uint8Array. */
export const Cell = {
  Grass: 0,
  Path: 1,
  Water: 2,
  Bridge: 3,
  Field: 4,
  Building: 5,
  Tree: 6,
  Rock: 7,
  /** Where graves are dug. Nobody walks over them. */
  Grave: 8,
} as const;
export type CellType = (typeof Cell)[keyof typeof Cell];

export const CELL_NAMES: Record<CellType, string> = {
  0: 'grass',
  1: 'path',
  2: 'water',
  3: 'bridge',
  4: 'field',
  5: 'building',
  6: 'tree',
  7: 'rock',
  8: 'grave',
};

export function isWalkableType(type: number): boolean {
  return type === Cell.Grass || type === Cell.Path || type === Cell.Bridge;
}

export function cellIndex(i: number, j: number): number {
  return j * GRID_SIZE + i;
}
export function cellI(index: number): number {
  return index % GRID_SIZE;
}
export function cellJ(index: number): number {
  return Math.floor(index / GRID_SIZE);
}
export function inBounds(i: number, j: number): boolean {
  return i >= 0 && j >= 0 && i < GRID_SIZE && j < GRID_SIZE;
}

/** World-space centre of a cell. */
export function cellX(index: number): number {
  return cellI(index) - MAP_HALF_SIZE + 0.5;
}
export function cellZ(index: number): number {
  return cellJ(index) - MAP_HALF_SIZE + 0.5;
}

/** The cell containing a world position, or -1 outside the map. */
export function cellAt(x: number, z: number): number {
  const i = Math.floor(x + MAP_HALF_SIZE);
  const j = Math.floor(z + MAP_HALF_SIZE);
  return inBounds(i, j) ? cellIndex(i, j) : -1;
}

/** The distance between the cells two things are in: cellDistance(cellAt(…), cellAt(…)) without going through the cells. */
export function cellsApart(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const di = Math.floor(a.x + MAP_HALF_SIZE) - Math.floor(b.x + MAP_HALF_SIZE);
  const dj = Math.floor(a.z + MAP_HALF_SIZE) - Math.floor(b.z + MAP_HALF_SIZE);
  return Math.sqrt(di * di + dj * dj);
}

export function cellDistance(a: number, b: number): number {
  const di = cellI(a) - cellI(b);
  const dj = cellJ(a) - cellJ(b);
  return Math.sqrt(di * di + dj * dj);
}
