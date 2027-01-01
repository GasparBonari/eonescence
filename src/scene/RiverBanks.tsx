import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  OctahedronGeometry,
  RingGeometry,
  type BufferGeometry,
  type InstancedMesh,
  type Matrix4,
  type MeshLambertMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bridgesOf, Cell, PART_SIZE, cellAt, cellX, cellZ, nextFloat, nextInt, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { Instanced } from './Instanced';
import { useKit } from './kit';
import { fitScale, KitInstances } from './KitInstances';
import { FLOWERS, FOAM, REED, REED_DRY, REED_HEAD, STONE } from './palette';
import { bankHeight, riversOf, SURFACE_Y, type River } from './river';
import { seasonLook, snowy } from './season';
import { BELT, decorRng, placement } from './util';

const ROCKS = ['rock-a', 'rock-b', 'rock-c'] as const;
/** Rocks and reeds keep this far from the middle of a bridge. */
const BRIDGE_CLEAR = 1.6;

/** One colour for every vertex of a part, so parts can be merged into one draw call. */
function coloured(geometry: BufferGeometry, hex: string): BufferGeometry {
  const c = new Color(hex);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) colours.set([c.r, c.g, c.b], v * 3);
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  return geometry;
}

/** A clump of blades leaning outwards, 1 unit tall; `heads` of them carry a brown cattail. */
function clumpGeometry(blades: number, heads: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let k = 0; k < blades; k++) {
    const angle = (k / blades) * 6.28 + (k % 2) * 0.4;
    const height = 0.62 + ((k * 7) % 5) * 0.095;
    const lean = 0.1 + ((k * 3) % 4) * 0.07;
    const place = (g: BufferGeometry, y: number) =>
      g
        .translate(0, y, 0)
        .rotateZ(-lean)
        .rotateY(angle)
        .translate(Math.cos(angle) * 0.07, 0, -Math.sin(angle) * 0.07);
    parts.push(place(coloured(new ConeGeometry(0.035, height, 3, 1, true), REED), height / 2));
    if (k < heads) parts.push(place(coloured(new CylinderGeometry(0.035, 0.035, 0.16, 5), REED_HEAD), height));
  }
  return mergeGeometries(parts);
}

/** Three small blossoms at different heights. */
function blossomGeometry(): BufferGeometry {
  return mergeGeometries([
    new OctahedronGeometry(0.06).translate(0.05, 0.3, 0.02),
    new OctahedronGeometry(0.05).translate(-0.07, 0.23, 0.05),
    new OctahedronGeometry(0.045).translate(0.01, 0.18, -0.08),
  ]);
}

/** Cells on which no grass or flowers grow. */
const BARE: (number | undefined)[] = [Cell.Path, Cell.Road, Cell.Field, Cell.Building, Cell.Grave];

/** Where the banks' rocks, reeds and flowers stand. Rocks lie in the water's own cells, so nobody walks through them. */
function dressBanks(
  terrain: Terrain,
  cells: Uint8Array,
  seed: string,
  rockScale: (model: string, size: number) => number,
) {
  const rng = decorRng(seed, 'river-banks');
  // As far beyond the map as the trees go.
  const reach = terrain.size / 2 + BELT;
  const rocks: Record<string, Matrix4[]> = {};
  const rings: Matrix4[] = [];
  const reeds: Matrix4[] = [];
  const grass: Matrix4[] = [];
  const blossoms: Matrix4[] = [];
  const blossomColours: string[] = [];
  /** The point at a distance from the bank (negative: in the water) on one side. */
  const point = (river: River, z: number, side: number, distance: number) => ({
    x: river.centre(z) + side * (river.halfWidth(z) + distance),
    z,
  });
  const turn = () => nextFloat(rng) * 6.28;

  const banks = riversOf(terrain, seed).courses.flatMap((river) => {
    const bridges = bridgesOf({ size: terrain.size, cells }).filter(
      ([c = 0]) => Math.abs(river.centre(cellZ(terrain, c)) - cellX(terrain, c)) < PART_SIZE / 2,
    );
    return [-1, 1].map((side) => ({ river, side, crossings: bridges.map(([c = 0]) => cellZ(terrain, c)) }));
  });
  for (const { river, side, crossings } of banks) {
    for (let z = -reach; z < reach; z += 0.9 + nextFloat(rng) * 1.7) {
      const kind = nextFloat(rng);
      const clear = crossings.every((c) => Math.abs(z - c) > BRIDGE_CLEAR);
      // Drawn by chance either way, so that the rest stays as it is when people build a bridge.
      if (kind < 0.36) {
        // A boulder at the water's edge, often with smaller ones beside it.
        const stones = 1 + nextInt(rng, 3);
        for (let k = 0; k < stones; k++) {
          const size = (k === 0 ? 0.5 : 0.24) + nextFloat(rng) * (k === 0 ? 0.45 : 0.2);
          const at = point(river, z + (k === 0 ? 0 : (nextFloat(rng) - 0.5) * 1.3), side, -0.12 - nextFloat(rng) * 0.3);
          const model = ROCKS[nextInt(rng, ROCKS.length)] ?? 'rock-a';
          const rock = placement(at.x, SURFACE_Y - 0.08, at.z, turn(), rockScale(model, size));
          const ring = placement(at.x, SURFACE_Y + 0.012, at.z, turn(), size * 0.6);
          if (!clear) continue;
          (rocks[model] ??= []).push(rock);
          rings.push(ring);
        }
      } else if (kind < 0.72) {
        const clumps = 2 + nextInt(rng, 3);
        for (let k = 0; k < clumps; k++) {
          const distance = -0.22 + nextFloat(rng) * 0.36;
          const at = point(river, z + (nextFloat(rng) - 0.5) * 1.1, side, distance);
          const tall = 0.55 + nextFloat(rng) * 0.4;
          const reed = placement(at.x, bankHeight(distance, 0) - 0.02, at.z, turn(), 0.9, tall, 0.9);
          if (clear) reeds.push(reed);
        }
      }
      // Flowers and grass a little way up the bank.
      if (nextFloat(rng) < 0.6) {
        const colour = FLOWERS[nextInt(rng, FLOWERS.length)] ?? '#ffffff';
        const patch = 2 + nextInt(rng, 4);
        for (let k = 0; k < patch; k++) {
          const distance = 0.45 + nextFloat(rng) * 0.9;
          const at = point(river, z + (nextFloat(rng) - 0.5) * 1.4, side, distance);
          const y = bankHeight(distance, 0) - 0.02;
          const s = 0.75 + nextFloat(rng) * 0.4;
          const tuft = placement(at.x, y, at.z, turn(), 0.8 * s, 0.3 * s, 0.8 * s);
          const blossom = nextFloat(rng) <= 0.75 && placement(at.x, y, at.z, turn(), s);
          // Only now, so that the others stay as they are when this cell changes.
          if (BARE.includes(cells[cellAt(terrain, at.x, at.z)])) continue;
          grass.push(tuft);
          if (!blossom) continue;
          blossoms.push(blossom);
          blossomColours.push(colour);
        }
      }
    }
  }
  return { rocks, rings, reeds, grass, blossoms, blossomColours };
}

/** What grows and lies along the river: boulders with foam around them, reeds, grass and flowers. */
export function RiverBanks({ terrain, cells, seed }: { terrain: Terrain; cells: Uint8Array; seed: string }) {
  const frames = useFrames();
  const rockA = useKit('rock-a');
  const rockB = useKit('rock-b');
  const rockC = useKit('rock-c');
  const reedMaterial = useRef<MeshLambertMaterial>(null);
  const grassMaterial = useRef<MeshLambertMaterial>(null);
  const flowers = useRef<InstancedMesh>(null);
  const rings = useRef<InstancedMesh>(null);
  const applied = useRef('');

  const banks = useMemo(() => {
    const sizes: Record<string, { x: number; z: number }> = {
      'rock-a': rockA.size,
      'rock-b': rockB.size,
      'rock-c': rockC.size,
    };
    return dressBanks(terrain, cells, seed, (model, size) => fitScale(sizes[model] ?? rockA.size, size));
  }, [terrain, cells, seed, rockA, rockB, rockC]);
  const shapes = useMemo(
    () => ({
      reed: clumpGeometry(9, 3),
      grass: clumpGeometry(6, 0),
      blossom: blossomGeometry(),
      ring: new RingGeometry(0.9, 1, 9).rotateX(-Math.PI / 2),
    }),
    [],
  );

  useFrame(() => {
    const level = frames.droughtLevel;
    const season = seasonLook(frames.works?.yearDay ?? 0, frames.works?.thaw);
    const key = `${season.key}:${Math.round(level * 50)}`;
    if (key === applied.current) return;
    applied.current = key;
    for (const material of [reedMaterial.current, grassMaterial.current])
      material?.color.set('#ffffff').lerp(new Color(REED_DRY), level).multiply(season.grass);
    // Flowers are out in spring and summer, and gone in snow, autumn and drought.
    if (flowers.current) flowers.current.visible = level < 0.4 && season.blooming;
    // The foam sits at the usual water level: gone once the water sinks or freezes at the edge.
    if (rings.current) rings.current.visible = level < 0.1 && season.snow < 0.3;
  });

  return (
    <group>
      {ROCKS.map((model) => (
        <KitInstances
          key={model}
          model={model}
          matrices={banks.rocks[model] ?? []}
          recolour={{ Stone: STONE }}
          receiveShadow
        />
      ))}
      <Instanced matrices={banks.rings} meshRef={rings} castShadow={false}>
        <primitive object={shapes.ring} attach="geometry" />
        <meshLambertMaterial color={FOAM} transparent opacity={0.7} depthWrite={false} />
      </Instanced>
      <Instanced matrices={banks.reeds}>
        <primitive object={shapes.reed} attach="geometry" />
        <meshLambertMaterial ref={reedMaterial} vertexColors flatShading onBeforeCompile={snowy} />
      </Instanced>
      <Instanced matrices={banks.grass} castShadow={false}>
        <primitive object={shapes.grass} attach="geometry" />
        <meshLambertMaterial ref={grassMaterial} vertexColors flatShading onBeforeCompile={snowy} />
      </Instanced>
      <Instanced matrices={banks.blossoms} colours={banks.blossomColours} meshRef={flowers} castShadow={false}>
        <primitive object={shapes.blossom} attach="geometry" />
        <meshLambertMaterial flatShading />
      </Instanced>
    </group>
  );
}
