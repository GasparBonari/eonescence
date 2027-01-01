/** A map of size × size cells of one world unit, centred on the origin. A cell's number says where it is only on its own map. */
export interface GridMap {
  readonly size: number;
}

/** A map with what is on it, by cell (`Cell`). */
export interface Land extends GridMap {
  cells: Uint8Array;
}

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
  /** What is left of a felled tree, and what grows from it. People walk past both. */
  Stump: 9,
  Sapling: 10,
  /** A path that so many walk on that the ground has become hard (paths.ts). */
  Road: 11,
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
  9: 'stump',
  10: 'sapling',
  11: 'road',
};

export function isWalkableType(type: number): boolean {
  return type === Cell.Grass || isTrodden(type) || type === Cell.Bridge || type === Cell.Stump || type === Cell.Sapling;
}

/** A path, or the road it has become. */
export function isTrodden(type: number | undefined): boolean {
  return type === Cell.Path || type === Cell.Road;
}

/** A tree, or what is left of one. */
export function isWoodType(type: number | undefined): boolean {
  return type === Cell.Tree || type === Cell.Stump || type === Cell.Sapling;
}

export function cellIndex({ size }: GridMap, i: number, j: number): number {
  return j * size + i;
}
export function cellI({ size }: GridMap, index: number): number {
  return index % size;
}
export function cellJ({ size }: GridMap, index: number): number {
  return Math.floor(index / size);
}
export function inBounds({ size }: GridMap, i: number, j: number): boolean {
  return i >= 0 && j >= 0 && i < size && j < size;
}

/** World-space centre of a cell. */
export function cellX({ size }: GridMap, index: number): number {
  return (index % size) - size / 2 + 0.5;
}
export function cellZ({ size }: GridMap, index: number): number {
  return Math.floor(index / size) - size / 2 + 0.5;
}

/** The cell containing a world position, or -1 outside the map. */
export function cellAt(map: GridMap, x: number, z: number): number {
  const i = Math.floor(x + map.size / 2);
  const j = Math.floor(z + map.size / 2);
  return inBounds(map, i, j) ? cellIndex(map, i, j) : -1;
}

/** The distance between the cells two things are in: cellDistance(map, cellAt(…), cellAt(…)) without going through the cells. */
export function cellsApart({ size }: GridMap, a: { x: number; z: number }, b: { x: number; z: number }): number {
  const half = size / 2;
  const di = Math.floor(a.x + half) - Math.floor(b.x + half);
  const dj = Math.floor(a.z + half) - Math.floor(b.z + half);
  return Math.sqrt(di * di + dj * dj);
}

export function cellDistance(map: GridMap, a: number, b: number): number {
  const di = cellI(map, a) - cellI(map, b);
  const dj = cellJ(map, a) - cellJ(map, b);
  return Math.sqrt(di * di + dj * dj);
}
