import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group, Matrix4 } from 'three';
import { cellX, cellZ, type Building, type Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { Instanced } from './Instanced';
import { PLASTER, STONE, THATCH, TIMBER } from './palette';
import { placement } from './util';

/** Centre of a 2×2 footprint whose top-left cell is `cell`. */
function footprintCentre(b: Building): [number, number] {
  return [cellX(b.cell) + 0.5, cellZ(b.cell) + 0.5];
}

interface Part {
  x: number;
  y: number;
  z: number;
  ry?: number;
  sx: number;
  sy: number;
  sz: number;
}

/** Cottage parts relative to the footprint centre; doors face +z (south). */
const WALLS: Part = { x: 0, y: 0.55, z: 0, sx: 1.7, sy: 1.1, sz: 1.5 };
const ROOF: Part = { x: 0, y: 1.6, z: 0, ry: Math.PI / 4, sx: 1, sy: 1, sz: 1 };
const DOOR: Part = { x: 0, y: 0.32, z: 0.76, sx: 0.36, sy: 0.64, sz: 0.06 };
const WINDOWS: Part[] = [
  { x: -0.52, y: 0.62, z: 0.76, sx: 0.3, sy: 0.28, sz: 0.06 },
  { x: 0.52, y: 0.62, z: 0.76, sx: 0.3, sy: 0.28, sz: 0.06 },
];
const BEAMS: Part[] = [
  { x: -0.83, y: 0.55, z: 0.73, sx: 0.09, sy: 1.1, sz: 0.09 },
  { x: 0.83, y: 0.55, z: 0.73, sx: 0.09, sy: 1.1, sz: 0.09 },
  { x: -0.83, y: 0.55, z: -0.73, sx: 0.09, sy: 1.1, sz: 0.09 },
  { x: 0.83, y: 0.55, z: -0.73, sx: 0.09, sy: 1.1, sz: 0.09 },
  { x: 0, y: 1.08, z: 0.76, sx: 1.72, sy: 0.08, sz: 0.06 },
];
const CHIMNEY: Part = { x: 0.45, y: 1.85, z: -0.3, sx: 0.24, sy: 0.7, sz: 0.24 };

function partsFor(cottages: Building[], parts: Part[]): Matrix4[] {
  return cottages.flatMap((b) => {
    const [cx, cz] = footprintCentre(b);
    return parts.map((p) => placement(cx + p.x, p.y, cz + p.z, p.ry ?? 0, p.sx, p.sy, p.sz));
  });
}

export function Cottages({ terrain }: { terrain: Terrain }) {
  const matrices = useMemo(() => {
    const c = terrain.cottages;
    return {
      walls: partsFor(c, [WALLS]),
      roofs: partsFor(c, [ROOF]),
      dark: partsFor(c, [DOOR, ...BEAMS]),
      windows: partsFor(c, WINDOWS),
      chimneys: partsFor(c, [CHIMNEY]),
    };
  }, [terrain]);

  return (
    <group>
      <Instanced matrices={matrices.walls} receiveShadow>
        <boxGeometry />
        <meshStandardMaterial color={PLASTER} flatShading roughness={0.9} />
      </Instanced>
      <Instanced matrices={matrices.roofs}>
        <coneGeometry args={[1.42, 1.05, 4]} />
        <meshStandardMaterial color={THATCH} flatShading roughness={1} />
      </Instanced>
      <Instanced matrices={matrices.dark} castShadow={false}>
        <boxGeometry />
        <meshStandardMaterial color={TIMBER} flatShading />
      </Instanced>
      <Instanced matrices={matrices.windows} castShadow={false}>
        <boxGeometry />
        <meshStandardMaterial color="#f6d58a" emissive="#5a3a10" flatShading />
      </Instanced>
      <Instanced matrices={matrices.chimneys}>
        <boxGeometry />
        <meshStandardMaterial color={STONE} flatShading />
      </Instanced>
    </group>
  );
}

/** Stone windmill; its sails turn as scenery (no milling mechanic yet). */
export function Mill({ terrain }: { terrain: Terrain }) {
  const sails = useRef<Group>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [cx, cz] = footprintCentre(terrain.mill);

  useFrame((_, delta) => {
    if (!sails.current || reducedMotion || useAppStore.getState().paused) return;
    sails.current.rotation.z -= Math.min(delta, 0.1) * 0.8;
  });

  return (
    <group position={[cx, 0, cz]}>
      <mesh position-y={1.2} castShadow receiveShadow>
        <cylinderGeometry args={[0.72, 0.95, 2.4, 8]} />
        <meshStandardMaterial color={PLASTER} flatShading roughness={0.9} />
      </mesh>
      <mesh position-y={0.2} castShadow>
        <cylinderGeometry args={[1.0, 1.05, 0.4, 8]} />
        <meshStandardMaterial color={STONE} flatShading />
      </mesh>
      <mesh position-y={2.8} castShadow>
        <coneGeometry args={[0.95, 1.0, 8]} />
        <meshStandardMaterial color={TIMBER} flatShading />
      </mesh>
      <mesh position={[0, 0.4, 0.93]}>
        <boxGeometry args={[0.4, 0.7, 0.06]} />
        <meshStandardMaterial color={TIMBER} />
      </mesh>
      <group ref={sails} position={[0, 2.35, 0.85]}>
        <mesh>
          <cylinderGeometry args={[0.12, 0.12, 0.25, 6]} />
          <meshStandardMaterial color={TIMBER} />
        </mesh>
        {[0, 1, 2, 3].map((k) => (
          <group key={k} rotation-z={(k * Math.PI) / 2}>
            <mesh position-y={0.95} castShadow>
              <boxGeometry args={[0.08, 1.9, 0.05]} />
              <meshStandardMaterial color={TIMBER} />
            </mesh>
            <mesh position={[0.2, 1.05, 0.01]} castShadow>
              <boxGeometry args={[0.36, 1.5, 0.02]} />
              <meshStandardMaterial color="#efe6cf" flatShading />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

export function Bridge({ terrain }: { terrain: Terrain }) {
  const first = terrain.bridge[0] ?? 0;
  const last = terrain.bridge[terrain.bridge.length - 1] ?? 0;
  const x0 = cellX(first) - 0.5;
  const x1 = cellX(last) + 0.5;
  const z = cellZ(first);
  const length = x1 - x0;
  const posts = useMemo(() => {
    const m: Matrix4[] = [];
    for (let x = x0 + 0.2; x <= x1 - 0.1; x += 0.8)
      for (const side of [-0.55, 0.55]) m.push(placement(x, 0.32, z + side, 0, 0.1, 0.5, 0.1));
    return m;
  }, [x0, x1, z]);

  return (
    <group>
      <mesh position={[(x0 + x1) / 2, 0.08, z]} castShadow receiveShadow>
        <boxGeometry args={[length, 0.14, 1.2]} />
        <meshStandardMaterial color="#9a6e44" flatShading />
      </mesh>
      {[-0.55, 0.55].map((side) => (
        <mesh key={side} position={[(x0 + x1) / 2, 0.52, z + side]} castShadow>
          <boxGeometry args={[length, 0.07, 0.08]} />
          <meshStandardMaterial color={TIMBER} />
        </mesh>
      ))}
      <Instanced matrices={posts}>
        <boxGeometry />
        <meshStandardMaterial color={TIMBER} />
      </Instanced>
    </group>
  );
}
