import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Matrix4, type Group, type InstancedMesh } from 'three';
import { cellX, cellZ, GRANARY_CAPACITY, GRANARY_WOOD, type Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { useFrames } from './frameSource';
import { SOIL, STONE, THATCH, TIMBER, WHEAT, WOOD } from './palette';
import { placement } from './util';

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
/** Sacks drawn in front of the door when the granary is full. */
const SACKS = 8;
/** Share of the logs delivered at which each stage of the building appears. */
const STAGES = { stilts: 0.3, floor: 0.6, frame: 0.85 } as const;

/**
 * The granary on its plot near the plaza: a marked plot and a woodpile while
 * villagers bring logs, then stilts, floor and frame as the pile grows, and the
 * finished building with sacks of grain by the door. A procedural stand-in,
 * like the cottages. Reads the logs, whether it stands and the grain held from
 * per-frame data, so it changes without React renders.
 */
export function Granary({ terrain }: { terrain: Terrain }) {
  const frames = useFrames();
  const patchId = useAppStore((s) => s.patches.find((p) => p.kind === 'granary')?.id ?? -1);
  const logs = useRef<InstancedMesh>(null);
  const sacks = useRef<InstancedMesh>(null);
  const stilts = useRef<Group>(null);
  const floor = useRef<Group>(null);
  const frame = useRef<Group>(null);
  const body = useRef<Group>(null);
  const shown = useRef({ wood: -1, built: false, sacks: -1 });

  const cx = cellX(terrain.granary.cell) + 0.5;
  const cz = cellZ(terrain.granary.cell) + 0.5;

  // The woodpile sits beside the plot, four logs to a row; sacks stand in front of the door.
  const { logMatrices, sackMatrices } = useMemo(() => {
    const logMatrices: Matrix4[] = [];
    for (let k = 0; k < GRANARY_WOOD; k++) {
      const layer = Math.floor(k / 4);
      const row = k % 4;
      logMatrices.push(placement(cx - 1.45, 0.07 + layer * 0.12, cz - 0.6 + row * 0.13 + (layer % 2) * 0.06, 0, 1, 1, 1));
    }
    const sackMatrices: Matrix4[] = [];
    for (let k = 0; k < SACKS; k++)
      sackMatrices.push(placement(cx - 0.75 + (k % 4) * 0.5, 0.17 + Math.floor(k / 4) * 0.25, cz + 1.35, k, 1));
    return { logMatrices, sackMatrices };
  }, [cx, cz]);

  useFrame(() => {
    const works = frames.works;
    if (!works) return;
    const s = shown.current;
    const grain = patchId >= 0 ? Math.max(0, frames.portions?.[patchId] ?? 0) : 0;
    const sackCount = works.built ? Math.min(SACKS, Math.ceil((grain / GRANARY_CAPACITY) * SACKS)) : 0;
    if (works.wood === s.wood && works.built === s.built && sackCount === s.sacks) return;
    s.wood = works.wood;
    s.built = works.built;
    s.sacks = sackCount;
    const share = works.wood / GRANARY_WOOD;
    if (stilts.current) stilts.current.visible = works.built || share >= STAGES.stilts;
    if (floor.current) floor.current.visible = works.built || share >= STAGES.floor;
    if (frame.current) frame.current.visible = !works.built && share >= STAGES.frame;
    if (body.current) body.current.visible = works.built;
    if (logs.current) {
      logMatrices.forEach((m, k) => logs.current?.setMatrixAt(k, !works.built && k < works.wood ? m : HIDDEN));
      logs.current.instanceMatrix.needsUpdate = true;
    }
    if (sacks.current) {
      sackMatrices.forEach((m, k) => sacks.current?.setMatrixAt(k, k < sackCount ? m : HIDDEN));
      sacks.current.instanceMatrix.needsUpdate = true;
    }
  });

  const corners = [
    [-0.85, -0.85],
    [0.85, -0.85],
    [-0.85, 0.85],
    [0.85, 0.85],
  ] as const;

  return (
    <group>
      <group position={[cx, 0, cz]}>
        {/* The plot, marked from the start. */}
        <mesh position-y={0.02} receiveShadow>
          <boxGeometry args={[1.9, 0.03, 1.9]} />
          <meshStandardMaterial color={SOIL} roughness={1} />
        </mesh>
        <group ref={stilts} visible={false}>
          {corners.map(([x, z]) => (
            <group key={`${x},${z}`}>
              <mesh position={[x, 0.08, z]} castShadow>
                <cylinderGeometry args={[0.16, 0.2, 0.16, 6]} />
                <meshStandardMaterial color={STONE} flatShading />
              </mesh>
              <mesh position={[x, 0.35, z]} castShadow>
                <boxGeometry args={[0.12, 0.5, 0.12]} />
                <meshStandardMaterial color={TIMBER} flatShading />
              </mesh>
            </group>
          ))}
        </group>
        <group ref={floor} visible={false}>
          <mesh position-y={0.63} castShadow receiveShadow>
            <boxGeometry args={[1.85, 0.08, 1.85]} />
            <meshStandardMaterial color={WOOD} flatShading />
          </mesh>
        </group>
        <group ref={frame} visible={false}>
          {corners.map(([x, z]) => (
            <mesh key={`${x},${z}`} position={[x * 0.95, 1.15, z * 0.95]} castShadow>
              <boxGeometry args={[0.1, 1.0, 0.1]} />
              <meshStandardMaterial color={TIMBER} flatShading />
            </mesh>
          ))}
        </group>
        <group ref={body} visible={false}>
          <mesh position-y={1.15} castShadow receiveShadow>
            <boxGeometry args={[1.7, 1.0, 1.7]} />
            <meshStandardMaterial color={WOOD} flatShading roughness={0.9} />
          </mesh>
          {[-0.5, 0, 0.5].map((y) => (
            <mesh key={y} position={[0, 1.15 + y * 0.8, 0.86]}>
              <boxGeometry args={[1.72, 0.05, 0.04]} />
              <meshStandardMaterial color={TIMBER} />
            </mesh>
          ))}
          <mesh position={[0, 1.05, 0.87]}>
            <boxGeometry args={[0.42, 0.7, 0.05]} />
            <meshStandardMaterial color={TIMBER} />
          </mesh>
          <mesh position={[0, 0.35, 1.25]} rotation-x={0.55} castShadow>
            <boxGeometry args={[0.45, 0.06, 0.9]} />
            <meshStandardMaterial color={TIMBER} flatShading />
          </mesh>
          <mesh position-y={2.05} rotation-y={Math.PI / 4} castShadow>
            <coneGeometry args={[1.45, 0.95, 4]} />
            <meshStandardMaterial color={THATCH} flatShading roughness={1} />
          </mesh>
        </group>
      </group>
      <instancedMesh ref={logs} args={[undefined, undefined, GRANARY_WOOD]} castShadow frustumCulled={false}>
        <boxGeometry args={[0.7, 0.11, 0.11]} />
        <meshStandardMaterial color={WOOD} flatShading />
      </instancedMesh>
      <instancedMesh ref={sacks} args={[undefined, undefined, SACKS]} castShadow frustumCulled={false}>
        <icosahedronGeometry args={[0.2, 0]} />
        <meshStandardMaterial color={WHEAT} flatShading roughness={1} />
      </instancedMesh>
    </group>
  );
}
