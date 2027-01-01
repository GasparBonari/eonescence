import { Color } from 'three';
import { Cell, isTrodden, nextFloat, type RngState, type Terrain } from '../sim';
import {
  GRASS,
  GRASS_DARK,
  GRASS_DRY,
  PATH,
  PATH_DRY,
  RIVERBED_DRY,
  RIVERBED_WET,
  ROAD,
  ROAD_DRY,
  SAND,
  SAND_DRY,
  SOIL,
} from './palette';
import { bankHeight, BED_DEPTH, OUTER, riversOf, SURFACE_Y, type Rivers } from './river';
import { decorRng } from './util';

/** Height of the land beyond the map. */
const OUTER_Y = -0.02;
/** Cells this close to the river are split into this many parts each way, so the banks can curve. */
const BANK_REACH = 1.5;
const BANK_SPLIT = 3;
/** Beyond the map, the land follows each river in columns this far from its middle (and out to the horizon). */
const COLUMNS = [0.7, 1.4, 1.7, 2, 2.4, 3.2];

/** Height of the ground at each grid corner before the river cuts into it: gently faceted, level where something is built (bumps would cover its soil) and where the map ends. */
function cornerHeights({ size }: Terrain, cells: Uint8Array, seed: string): Float32Array {
  const rng = decorRng(seed, 'ground');
  const built = (i: number, j: number) => {
    const type = cells[j * size + i];
    return type === Cell.Building || type === Cell.Grave;
  };
  return Float32Array.from({ length: (size + 1) ** 2 }, (_, corner) => {
    const bump = (nextFloat(rng) - 0.5) * 0.12;
    const i = corner % (size + 1);
    const j = Math.floor(corner / (size + 1));
    if (i === 0 || j === 0 || i === size || j === size) return OUTER_Y;
    return built(i - 1, j - 1) || built(i, j - 1) || built(i - 1, j) || built(i, j) ? 0 : bump;
  });
}

/** Colour of a kind of ground, wet and in a drought. The river's own cells count as grass: the river paints its banks. */
function groundColours(type: number): [string, string] {
  switch (type) {
    case Cell.Path:
      return [PATH, PATH_DRY];
    case Cell.Road:
      return [ROAD, ROAD_DRY];
    case Cell.Field:
      return [SOIL, SOIL];
    case Cell.Tree:
    case Cell.Stump:
    case Cell.Sapling:
      return [GRASS_DARK, GRASS_DRY];
    default:
      return [GRASS, GRASS_DRY];
  }
}

/** Share of the season's snow that settles on a cell: less where people tread. */
function snowShare(type: number): number {
  if (isTrodden(type)) return 0.5;
  return type === Cell.Field ? 0.7 : 1;
}

const ramp = (from: number, to: number, x: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** Collects the ground's triangles, coloured by cell type and by how close the river is. */
class GroundBuilder {
  readonly positions: number[] = [];
  readonly wet: number[] = [];
  readonly dry: number[] = [];
  /** Per vertex: how much of the season's grass tint and of its snow it takes. */
  readonly tint: number[] = [];
  readonly snow: number[] = [];
  private readonly rivers: Rivers;
  /** From the middle of the map to its edge. */
  private readonly half: number;
  private readonly rng: RngState;
  private readonly wetColour = new Color();
  private readonly dryColour = new Color();
  private readonly other = new Color();

  constructor(rivers: Rivers, half: number, rng: RngState) {
    this.rivers = rivers;
    this.half = half;
    this.rng = rng;
  }

  /** Adds another's triangles, or puts them in the place of as many from vertex `at` on. */
  lay(other: GroundBuilder, at = this.tint.length): void {
    const lists = (g: GroundBuilder) => [g.positions, g.wet, g.dry, g.tint, g.snow];
    const own = lists(this);
    lists(other).forEach((values, which) => {
      const from = (at * values.length) / other.tint.length;
      values.forEach((value, k) => ((own[which] ?? [])[from + k] = value));
    });
  }

  /** A quad from its corners (near left, far left, near right, far right), whose heights are the ground before the river. */
  quad(corners: [number, number, number][], type: number, shade: number): void {
    for (const triangle of [
      [0, 1, 2],
      [2, 1, 3],
    ]) {
      let distance = 0;
      let along = 0;
      for (const k of triangle) {
        const [cx, ground, cz] = corners[k] ?? [0, 0, 0];
        const [x, z] = this.loosen(cx, cz);
        const d = this.rivers.distance(x, z);
        this.positions.push(x, bankHeight(d, ground), z);
        distance += d / 3;
        along += z / 3;
      }
      this.paint(distance, along, type, shade);
    }
  }

  /** Plain ground under everything: pinholes where small triangles meet a large one show it instead of the sky. */
  underlay(): void {
    const e = this.half + OUTER;
    const y = SURFACE_Y - BED_DEPTH - 0.2;
    this.positions.push(-e, y, -e, -e, y, e, e, y, -e, e, y, -e, -e, y, e, e, y, e);
    for (let triangle = 0; triangle < 2; triangle++) this.paint(e, 0, Cell.Tree, 1);
  }

  /**
   * A strip hanging under an edge in the riverbed, seen from both sides. The
   * bed of the map and of the land beyond bend at different points along their
   * shared edge; without this the sky shows through the hairline gaps.
   */
  hem(a: [number, number, number], b: [number, number, number], type: number, shade: number): void {
    const distance = this.rivers.distance((a[0] + b[0]) / 2, a[2]);
    if (distance > BANK_REACH) return;
    const top = (p: [number, number, number]) => bankHeight(this.rivers.distance(p[0], p[2]), p[1]);
    const [ya, yb] = [top(a), top(b)];
    const strip = [
      [a[0], ya, a[2]],
      [b[0], yb, b[2]],
      [a[0], ya - 0.3, a[2]],
      [b[0], yb - 0.3, b[2]],
    ];
    for (const k of [0, 1, 2, 2, 1, 3, 0, 2, 1, 1, 2, 3]) this.positions.push(...(strip[k] ?? []));
    for (let triangle = 0; triangle < 4; triangle++) this.paint(distance, a[2], type, shade);
  }

  /** Shifts a point near the water a little, the same way for every triangle that shares it, so the banks look worn. */
  private loosen(x: number, z: number): [number, number] {
    const most = 0.13 * ramp(0.95, 0.6, Math.abs(this.rivers.distance(x, z)));
    // Not on the map's edge, where the land around it joins.
    if (most === 0 || Math.abs(Math.abs(z) - this.half) < 0.01) return [x, z];
    const share = (a: number, b: number) => {
      const n = Math.sin(x * a + z * b) * 43758.5453;
      return (n - Math.floor(n)) * 2 - 1;
    };
    return [x + most * share(12.9898, 78.233), z + most * share(39.346, 11.135)];
  }

  /** One colour for the whole triangle, by its distance from the bank. The sand is wider and narrower along the way. */
  private paint(distance: number, along: number, type: number, shade: number): void {
    const [wetHex, dryHex] = groundColours(type);
    const width = 0.3 + 0.16 * Math.sin(along * 0.8) * Math.sin(along * 0.31 + 2) + (nextFloat(this.rng) - 0.5) * 0.3;
    const sand = 1 - ramp(width, width + 0.25, distance);
    const bed = ramp(0, 0.55, -distance + (nextFloat(this.rng) - 0.5) * 0.2);
    // The bare bed is patchy, like dried mud.
    const patch = 1 + (nextFloat(this.rng) - 0.5) * 0.24 * bed;
    const w = this.wetColour.set(wetHex).lerp(this.other.set(SAND), sand);
    w.lerp(this.other.set(RIVERBED_WET), bed).multiplyScalar(shade);
    const d = this.dryColour.set(dryHex).lerp(this.other.set(SAND_DRY), sand);
    d.lerp(this.other.set(RIVERBED_DRY), bed).multiplyScalar(shade * patch);
    const tint = isTrodden(type) || type === Cell.Field ? 0 : 1 - sand;
    const snow = snowShare(type) * ramp(0.02, 0.3, distance);
    for (let corner = 0; corner < 3; corner++) {
      this.wet.push(w.r, w.g, w.b);
      this.dry.push(d.r, d.g, d.b);
      this.tint.push(tint);
      this.snow.push(snow);
    }
  }
}

/** One cell of the map: two triangles, or more by the river, so that its banks can curve. What is on it changes their colour, never their number. */
function cellGround({ terrain, rivers, seed, cells, heights }: Land, cell: number): GroundBuilder {
  const { size } = terrain;
  const half = size / 2;
  const i = cell % size;
  const j = Math.floor(cell / size);
  // From a stream of its own, so that a cell laid again differs only in what has changed.
  const rng = decorRng(seed, `ground/${cell}`);
  const ground = new GroundBuilder(rivers, half, rng);
  const type = cells[cell] ?? Cell.Grass;
  const shade = 0.97 + nextFloat(rng) * 0.05;
  const height = (ci: number, cj: number) => heights[(j + cj) * (size + 1) + i + ci] ?? 0;
  const corner = (u: number, v: number): [number, number, number] => [
    i - half + u,
    (height(0, 0) * (1 - u) + height(1, 0) * u) * (1 - v) + (height(0, 1) * (1 - u) + height(1, 1) * u) * v,
    j - half + v,
  ];
  const split = rivers.distance(i - half + 0.5, j - half + 0.5) < BANK_REACH ? BANK_SPLIT : 1;
  const s = 1 / split;
  for (let b = 0; b < split; b++)
    for (let a = 0; a < split; a++)
      ground.quad(
        [
          corner(a * s, b * s),
          corner(a * s, (b + 1) * s),
          corner((a + 1) * s, b * s),
          corner((a + 1) * s, (b + 1) * s),
        ],
        type,
        shade,
      );
  for (const [row, v] of [
    [0, 0],
    [size - 1, 1],
  ] as const)
    if (j === row) for (let a = 0; a < split; a++) ground.hem(corner(a * s, v), corner((a + 1) * s, v), type, shade);
  return ground;
}

/** The land around the map, dark as under trees, with the rivers winding on through it north and south. */
function addSurroundings(ground: GroundBuilder, { courses }: Rivers, half: number): void {
  const outer = half + OUTER;
  const flat = (x0: number, z0: number, x1: number, z1: number) =>
    ground.quad(
      [
        [x0, OUTER_Y, z0],
        [x0, OUTER_Y, z1],
        [x1, OUTER_Y, z0],
        [x1, OUTER_Y, z1],
      ],
      Cell.Tree,
      1,
    );
  flat(-outer, -half, -half, half);
  flat(half, -half, outer, half);
  const xs = (z: number) => [
    -outer,
    ...courses.flatMap((river) => {
      const middle = river.centre(z);
      return [...COLUMNS.map((c) => middle - c).reverse(), middle, ...COLUMNS.map((c) => middle + c)];
    }),
    outer,
  ];
  // Short rows near the map, longer ones towards the horizon.
  const rows = [half];
  for (let z = half; z < outer;) rows.push((z = Math.min(outer, z + (z < half + 40 ? 0.5 : 5))));
  for (const side of [-1, 1]) {
    const edge = xs(side * half);
    for (let k = 0; k + 1 < edge.length; k++)
      ground.hem([edge[k] ?? 0, OUTER_Y, side * half], [edge[k + 1] ?? 0, OUTER_Y, side * half], Cell.Tree, 1);
    for (let r = 0; r + 1 < rows.length; r++) {
      const z0 = side * (rows[side < 0 ? r + 1 : r] ?? half);
      const z1 = side * (rows[side < 0 ? r : r + 1] ?? half);
      const near = xs(z0);
      const far = xs(z1);
      for (let k = 0; k + 1 < near.length; k++)
        ground.quad(
          [
            [near[k] ?? 0, OUTER_Y, z0],
            [far[k] ?? 0, OUTER_Y, z1],
            [near[k + 1] ?? 0, OUTER_Y, z0],
            [far[k + 1] ?? 0, OUTER_Y, z1],
          ],
          Cell.Tree,
          1,
        );
    }
  }
}

/** A world's ground as it is drawn. */
export interface Land {
  readonly terrain: Terrain;
  readonly rivers: Rivers;
  readonly seed: string;
  readonly ground: GroundBuilder;
  /** The first vertex of each cell. */
  readonly starts: number[];
  /** The cells it was drawn from, and the heights of their corners. */
  cells: Uint8Array;
  heights: Float32Array;
}

/** Draws the ground of a world whose cells are now these: the map, what lies around it and what is under both. */
export function layLand(terrain: Terrain, cells: Uint8Array, seed: string): Land {
  const rivers = riversOf(terrain, seed);
  const half = terrain.size / 2;
  const ground = new GroundBuilder(rivers, half, decorRng(seed, 'sand'));
  const heights = cornerHeights(terrain, cells, seed);
  const land: Land = { terrain, rivers, seed, ground, starts: [], cells: cells.slice(), heights };
  for (let cell = 0; cell < cells.length; cell++) {
    land.starts.push(ground.tint.length);
    ground.lay(cellGround(land, cell));
  }
  addSurroundings(ground, rivers, half);
  ground.underlay();
  return land;
}

/** Draws those cells again that have changed since, or that slope differently beside one that has. Returns how many. */
export function relayLand(land: Land, cells: Uint8Array): number {
  const { terrain, seed, ground, starts, cells: before, heights: sloped } = land;
  const heights = cornerHeights(terrain, cells, seed);
  const row = terrain.size + 1;
  land.cells = cells.slice();
  land.heights = heights;
  let laid = 0;
  starts.forEach((start, cell) => {
    const corner = cell + Math.floor(cell / terrain.size);
    const level = [0, 1, row, row + 1].every((k) => heights[corner + k] === sloped[corner + k]);
    if (level && cells[cell] === before[cell]) return;
    ground.lay(cellGround(land, cell), start);
    laid++;
  });
  return laid;
}
