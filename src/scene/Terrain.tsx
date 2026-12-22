import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color, type Mesh, type MeshLambertMaterial } from 'three';
import { Cell, GRID_SIZE, MAP_HALF_SIZE, cellIndex, inBounds, nextFloat, type Terrain as TerrainData } from '../sim';
import { useFrames } from './frameSource';
import { GRASS, GRASS_DARK, GRASS_DRY, PATH, PATH_DRY, RIVERBED_DRY, RIVERBED_WET, SOIL } from './palette';
import { seasonLook, SNOW, snowy } from './season';
import { decorRng } from './util';

const BED_DEPTH = -0.45;
const OUTER = 200;
/** The ground is drawn after everything solid on it, so the GPU skips the ground that is hidden. */
const DRAW_LAST = 1;
const H = MAP_HALF_SIZE;
/** Centre x, centre z, width and depth of the four strips around the map. */
const SKIRT: [number, number, number, number][] = [
  [0, -H - OUTER / 2, 2 * (H + OUTER), OUTER],
  [0, H + OUTER / 2, 2 * (H + OUTER), OUTER],
  [-H - OUTER / 2, 0, OUTER, 2 * H],
  [H + OUTER / 2, 0, OUTER, 2 * H],
];
const BANK_DEPTH = -0.18;

/** Grid corners under the house plots, the granary's plot and the campfire: level, or bumps would cover their soil. */
function levelCorners({ plots, granary, campfire }: TerrainData): Set<number> {
  const level = new Set<number>();
  const add = (cell: number, size: number) => {
    const i = cell % GRID_SIZE;
    const j = Math.floor(cell / GRID_SIZE);
    for (let dj = 0; dj <= size; dj++)
      for (let di = 0; di <= size; di++) level.add((j + dj) * (GRID_SIZE + 1) + i + di);
  };
  for (const plot of [...plots, granary]) add(plot.cell, 2);
  add(campfire.cell, 1);
  return level;
}

/** Height of a grid corner: sunk where it touches water, level under buildings, otherwise gently faceted. */
function cornerHeights(terrain: TerrainData, seed: string): Float32Array {
  const { cells } = terrain;
  const levelled = levelCorners(terrain);
  const rng = decorRng(seed, 'ground');
  const n = GRID_SIZE + 1;
  const heights = new Float32Array(n * n);
  for (let vj = 0; vj < n; vj++) {
    for (let vi = 0; vi < n; vi++) {
      let water = 0;
      let around = 0;
      for (const [di, dj] of [
        [-1, -1],
        [0, -1],
        [-1, 0],
        [0, 0],
      ] as const) {
        const i = vi + di;
        const j = vj + dj;
        if (!inBounds(i, j)) continue;
        around++;
        const type = cells[cellIndex(i, j)];
        if (type === Cell.Water || type === Cell.Bridge) water++;
      }
      const bump = (nextFloat(rng) - 0.5) * 0.12;
      const jitter = levelled.has(vj * n + vi) ? 0 : bump;
      heights[vj * n + vi] = water === around && around > 0 ? BED_DEPTH : water > 0 ? BANK_DEPTH : jitter;
    }
  }
  return heights;
}

function cellColours(type: number, wetBed: boolean): [string, string] {
  switch (type) {
    case Cell.Path:
      return [PATH, PATH_DRY];
    case Cell.Field:
      return [SOIL, SOIL];
    case Cell.Water:
      return [RIVERBED_WET, RIVERBED_DRY];
    case Cell.Bridge:
      return wetBed ? [RIVERBED_WET, RIVERBED_DRY] : [GRASS, GRASS_DRY];
    case Cell.Tree:
      return [GRASS_DARK, GRASS_DRY];
    default:
      return [GRASS, GRASS_DRY];
  }
}

/** Share of the season's snow that settles on a cell: less where people tread, none in the river. */
function snowShare(type: number): number {
  if (type === Cell.Water || type === Cell.Bridge) return 0;
  if (type === Cell.Path) return 0.5;
  return type === Cell.Field ? 0.7 : 1;
}

/**
 * Faceted ground: two triangles per cell, flat-shaded, coloured by cell type.
 * Drought blends every vertex colour toward its dry variant; the season tints
 * the grass, and snow settles on the ground.
 */
export function Terrain({ terrain, seed }: { terrain: TerrainData; seed: string }) {
  const frames = useFrames();
  const meshRef = useRef<Mesh>(null);
  const skirtMaterials = useRef<Record<string, MeshLambertMaterial | null>>({});
  const applied = useRef(-1);
  const appliedSeason = useRef('');

  const { geometry, wet, dry, types } = useMemo(() => {
    const { cells } = terrain;
    const heights = cornerHeights(terrain, seed);
    const rng = decorRng(seed, 'ground-colour');
    const n = GRID_SIZE + 1;
    const vertexCount = GRID_SIZE * GRID_SIZE * 6;
    const positions = new Float32Array(vertexCount * 3);
    const wetColours = new Float32Array(vertexCount * 3);
    const dryColours = new Float32Array(vertexCount * 3);
    const types = new Uint8Array(vertexCount);
    const a = new Color();
    const b = new Color();
    let v = 0;
    for (let j = 0; j < GRID_SIZE; j++) {
      for (let i = 0; i < GRID_SIZE; i++) {
        const type = cells[cellIndex(i, j)] ?? Cell.Grass;
        const bedBelow = (heights[j * n + i] ?? 0) < BANK_DEPTH + 0.01;
        const [wetHex, dryHex] = cellColours(type, bedBelow);
        const shade = 0.97 + nextFloat(rng) * 0.05;
        a.set(wetHex).multiplyScalar(shade);
        b.set(dryHex).multiplyScalar(shade);
        const x0 = i - MAP_HALF_SIZE;
        const z0 = j - MAP_HALF_SIZE;
        const corner = (ci: number, cj: number): [number, number, number] => [
          x0 + ci,
          heights[(j + cj) * n + (i + ci)] ?? 0,
          z0 + cj,
        ];
        const quad = [corner(0, 0), corner(0, 1), corner(1, 0), corner(1, 0), corner(0, 1), corner(1, 1)];
        for (const [x, y, z] of quad) {
          positions.set([x, y, z], v * 3);
          wetColours.set([a.r, a.g, a.b], v * 3);
          dryColours.set([b.r, b.g, b.b], v * 3);
          types[v] = type;
          v++;
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(wetColours.slice(), 3));
    geometry.computeVertexNormals();
    return { geometry, wet: wetColours, dry: dryColours, types };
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
    for (let v = 0; v < types.length; v++) {
      const type = types[v] ?? Cell.Grass;
      const grass = type !== Cell.Path && type !== Cell.Field && type !== Cell.Water;
      const white = season.snow * snowShare(type);
      for (let c = 0; c < 3; c++) {
        const k = v * 3 + c;
        const bare = ((wet[k] ?? 0) + ((dry[k] ?? 0) - (wet[k] ?? 0)) * level) * (grass ? (tint[c] ?? 1) : 1);
        out[k] = bare + ((snow[c] ?? 1) - bare) * white;
      }
    }
    colour.needsUpdate = true;
    for (const m of Object.values(skirtMaterials.current))
      m?.color.set(GRASS_DARK).lerp(new Color(GRASS_DRY), level).multiply(season.grass);
  });

  return (
    <group>
      <mesh ref={meshRef} geometry={geometry} renderOrder={DRAW_LAST} receiveShadow>
        <meshLambertMaterial vertexColors flatShading />
      </mesh>
      {/* Land beyond the map, framing it on four sides so the river stays visible. */}
      {SKIRT.map(([x, z, w, d]) => (
        <mesh
          key={`${x},${z}`}
          rotation-x={-Math.PI / 2}
          position={[x, -0.02, z]}
          renderOrder={DRAW_LAST}
          receiveShadow
        >
          <planeGeometry args={[w, d]} />
          <meshLambertMaterial
            ref={(m) => {
              skirtMaterials.current[`${x},${z}`] = m;
            }}
            color={GRASS_DARK}
            onBeforeCompile={snowy}
          />
        </mesh>
      ))}
    </group>
  );
}
