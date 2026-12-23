import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color } from 'three';
import {
  Cell,
  GRID_SIZE,
  MAP_HALF_SIZE,
  cellIndex,
  nextFloat,
  type RngState,
  type Terrain as TerrainData,
} from '../sim';
import { useFrames } from './frameSource';
import {
  GRASS,
  GRASS_DARK,
  GRASS_DRY,
  PATH,
  PATH_DRY,
  RIVERBED_DRY,
  RIVERBED_WET,
  SAND,
  SAND_DRY,
  SOIL,
} from './palette';
import { bankHeight, BED_DEPTH, OUTER, riverOf, SURFACE_Y, type River } from './river';
import { seasonLook, SNOW } from './season';
import { decorRng } from './util';

/** The ground is drawn after everything solid on it, so the GPU skips the ground that is hidden. */
const DRAW_LAST = 1;
const H = MAP_HALF_SIZE;
/** Height of the land beyond the map. */
const OUTER_Y = -0.02;
/** Cells this close to the river are split into this many parts each way, so the banks can curve. */
const BANK_REACH = 1.5;
const BANK_SPLIT = 3;
/** Beyond the map, the land follows the river in columns this far from its middle (and out to the horizon). */
const COLUMNS = [0.7, 1.4, 1.7, 2, 2.4, 3.2];

/** Grid corners under the house plots, the granary's plot, the campfire and the graveyard: level, or bumps would cover their soil. */
function levelCorners({ plots, granary, campfire, graveyard }: TerrainData): Set<number> {
  const level = new Set<number>();
  const add = (cell: number, width: number, depth = width) => {
    const i = cell % GRID_SIZE;
    const j = Math.floor(cell / GRID_SIZE);
    for (let dj = 0; dj <= depth; dj++)
      for (let di = 0; di <= width; di++) level.add((j + dj) * (GRID_SIZE + 1) + i + di);
  };
  for (const plot of [...plots, granary]) add(plot.cell, 2);
  add(campfire.cell, 1);
  add(graveyard.cell, graveyard.width, graveyard.depth);
  return level;
}

/** Height of the ground at each grid corner before the river cuts into it: gently faceted, level under buildings and where the map ends. */
function cornerHeights(terrain: TerrainData, seed: string): Float32Array {
  const levelled = levelCorners(terrain);
  const rng = decorRng(seed, 'ground');
  return Float32Array.from({ length: (GRID_SIZE + 1) ** 2 }, (_, corner) => {
    const bump = (nextFloat(rng) - 0.5) * 0.12;
    const i = corner % (GRID_SIZE + 1);
    const j = Math.floor(corner / (GRID_SIZE + 1));
    if (i === 0 || j === 0 || i === GRID_SIZE || j === GRID_SIZE) return OUTER_Y;
    return levelled.has(corner) ? 0 : bump;
  });
}

/** Colour of a kind of ground, wet and in a drought. The river's own cells count as grass: the river paints its banks. */
function groundColours(type: number): [string, string] {
  switch (type) {
    case Cell.Path:
      return [PATH, PATH_DRY];
    case Cell.Field:
      return [SOIL, SOIL];
    case Cell.Tree:
      return [GRASS_DARK, GRASS_DRY];
    default:
      return [GRASS, GRASS_DRY];
  }
}

/** Share of the season's snow that settles on a cell: less where people tread. */
function snowShare(type: number): number {
  if (type === Cell.Path) return 0.5;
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
  private readonly river: River;
  private readonly rng: RngState;
  private readonly wetColour = new Color();
  private readonly dryColour = new Color();
  private readonly other = new Color();

  constructor(river: River, seed: string) {
    this.river = river;
    this.rng = decorRng(seed, 'sand');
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
        const d = this.river.distance(x, z);
        this.positions.push(x, bankHeight(d, ground), z);
        distance += d / 3;
        along += z / 3;
      }
      this.paint(distance, along, type, shade);
    }
  }

  /** Plain ground under everything: pinholes where small triangles meet a large one show it instead of the sky. */
  underlay(): void {
    const e = H + OUTER;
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
    const distance = this.river.distance((a[0] + b[0]) / 2, a[2]);
    if (distance > BANK_REACH) return;
    const top = (p: [number, number, number]) => bankHeight(this.river.distance(p[0], p[2]), p[1]);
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
    const most = 0.13 * ramp(0.95, 0.6, Math.abs(this.river.distance(x, z)));
    // Not on the map's edge, where the land around it joins.
    if (most === 0 || Math.abs(Math.abs(z) - H) < 0.01) return [x, z];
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
    const tint = type === Cell.Path || type === Cell.Field ? 0 : 1 - sand;
    const snow = snowShare(type) * ramp(0.02, 0.3, distance);
    for (let corner = 0; corner < 3; corner++) {
      this.wet.push(w.r, w.g, w.b);
      this.dry.push(d.r, d.g, d.b);
      this.tint.push(tint);
      this.snow.push(snow);
    }
  }
}

/** The map's cells, two triangles each; those by the river are split so its banks can curve. */
function addMap(ground: GroundBuilder, terrain: TerrainData, river: River, seed: string): void {
  const heights = cornerHeights(terrain, seed);
  const rng = decorRng(seed, 'ground-colour');
  const n = GRID_SIZE + 1;
  for (let j = 0; j < GRID_SIZE; j++) {
    for (let i = 0; i < GRID_SIZE; i++) {
      const type = terrain.cells[cellIndex(i, j)] ?? Cell.Grass;
      const shade = 0.97 + nextFloat(rng) * 0.05;
      const height = (ci: number, cj: number) => heights[(j + cj) * n + i + ci] ?? 0;
      const corner = (u: number, v: number): [number, number, number] => [
        i - H + u,
        (height(0, 0) * (1 - u) + height(1, 0) * u) * (1 - v) + (height(0, 1) * (1 - u) + height(1, 1) * u) * v,
        j - H + v,
      ];
      const split = river.distance(i - H + 0.5, j - H + 0.5) < BANK_REACH ? BANK_SPLIT : 1;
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
        [GRID_SIZE - 1, 1],
      ] as const)
        if (j === row)
          for (let a = 0; a < split; a++) ground.hem(corner(a * s, v), corner((a + 1) * s, v), type, shade);
    }
  }
}

/** The land around the map, dark as under trees, with the river winding on through it north and south. */
function addSurroundings(ground: GroundBuilder, river: River): void {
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
  flat(-H - OUTER, -H, -H, H);
  flat(H, -H, H + OUTER, H);
  const xs = (z: number) => [
    -H - OUTER,
    ...COLUMNS.map((c) => river.centre(z) - c).reverse(),
    river.centre(z),
    ...COLUMNS.map((c) => river.centre(z) + c),
    H + OUTER,
  ];
  // Short rows near the map, longer ones towards the horizon.
  const rows = [H];
  for (let z = H; z < H + OUTER;) rows.push((z = Math.min(H + OUTER, z + (z < H + 40 ? 0.5 : 5))));
  for (const side of [-1, 1]) {
    const edge = xs(side * H);
    for (let k = 0; k + 1 < edge.length; k++)
      ground.hem([edge[k] ?? 0, OUTER_Y, side * H], [edge[k + 1] ?? 0, OUTER_Y, side * H], Cell.Tree, 1);
    for (let r = 0; r + 1 < rows.length; r++) {
      const z0 = side * (rows[side < 0 ? r + 1 : r] ?? H);
      const z1 = side * (rows[side < 0 ? r : r + 1] ?? H);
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

/**
 * Faceted ground: two triangles per cell, flat-shaded, coloured by cell type,
 * with the river cut into it (river.ts) and land around the map. Drought
 * blends every vertex colour toward its dry variant; the season tints the
 * grass, and snow settles on the ground.
 */
export function Terrain({ terrain, seed }: { terrain: TerrainData; seed: string }) {
  const frames = useFrames();
  const applied = useRef(-1);
  const appliedSeason = useRef('');

  const { geometry, ground } = useMemo(() => {
    const river = riverOf(terrain, seed);
    const ground = new GroundBuilder(river, seed);
    addMap(ground, terrain, river, seed);
    addSurroundings(ground, river);
    ground.underlay();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(ground.positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(ground.wet), 3));
    return { geometry, ground };
  }, [terrain, seed]);

  useFrame(() => {
    const level = frames.droughtLevel;
    const season = seasonLook(frames.works?.yearDay ?? 0, frames.works?.thaw);
    if (Math.abs(level - applied.current) < 0.01 && season.key === appliedSeason.current) return;
    applied.current = level;
    appliedSeason.current = season.key;
    const colour = geometry.getAttribute('color') as BufferAttribute;
    const out = colour.array as Float32Array;
    const tint = season.grass.toArray();
    const snow = SNOW.toArray();
    const { wet, dry } = ground;
    for (let v = 0; v < ground.tint.length; v++) {
      const grass = ground.tint[v] ?? 0;
      const white = season.snow * (ground.snow[v] ?? 0);
      for (let c = 0; c < 3; c++) {
        const k = v * 3 + c;
        const bare = ((wet[k] ?? 0) + ((dry[k] ?? 0) - (wet[k] ?? 0)) * level) * (1 + ((tint[c] ?? 1) - 1) * grass);
        out[k] = bare + ((snow[c] ?? 1) - bare) * white;
      }
    }
    colour.needsUpdate = true;
  });

  return (
    <mesh geometry={geometry} renderOrder={DRAW_LAST} receiveShadow>
      <meshLambertMaterial vertexColors flatShading />
    </mesh>
  );
}
