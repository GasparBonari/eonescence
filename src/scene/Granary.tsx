import { useFrame } from '@react-three/fiber';
import { useCallback, useMemo, useRef } from 'react';
import { Matrix4, type Group, type InstancedMesh } from 'three';
import { cellX, cellZ, GRANARY_CAPACITY, GRANARY_WOOD, RUIN_WOOD, type Building, type Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { useFrames } from './frameSource';
import { useKit } from './kit';
import { fitScale, KitInstances, setInstances } from './KitInstances';
import { SOIL, STONE, TIMBER, WHEAT, WOOD } from './palette';
import { Ruin } from './Ruin';
import { snowy } from './season';
import { placement } from './util';

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
/** Sacks drawn in front of the door when the granary is full. */
const SACKS = 12;
/** Share of the logs delivered at which each stage of the building appears. */
const STAGES = { stilts: 0.3, floor: 0.6, frame: 0.85 } as const;

/**
 * The granary on its plot near the plaza: a marked plot and a woodpile while
 * villagers bring logs, then stilts, floor and frame as the pile grows, and the
 * finished building (a model) with sacks of grain by the door; or what is left of one that fell. Reads the logs, whether it stands and the grain held from
 * per-frame data, so it changes without React renders.
 */
export function Granary({ terrain, plot, village }: { terrain: Terrain; plot: Building; village: number }) {
  const frames = useFrames();
  const patchId = useAppStore((s) => s.patches.find((p) => p.kind === 'granary' && p.cell === plot.door)?.id ?? -1);
  const logs = useRef<InstancedMesh[]>([]);
  const sacks = useRef<InstancedMesh[]>([]);
  const hut = useKit('granary');
  const log = useKit('log');
  const sack = useKit('sack');
  const stilts = useRef<Group>(null);
  const floor = useRef<Group>(null);
  const frame = useRef<Group>(null);
  const body = useRef<Group>(null);
  const ruin = useRef<Group>(null);
  const shown = useRef({ wood: -1, built: false, sacks: -1 });

  const cx = cellX(terrain, plot.cell) + 0.5;
  const cz = cellZ(terrain, plot.cell) + 0.5;

  // The woodpile sits beside the plot, four logs to a row; sacks stand in front of the door.
  const { logMatrices, sackMatrices, hidden } = useMemo(() => {
    const logMatrices: Matrix4[] = [];
    for (let k = 0; k < GRANARY_WOOD; k++) {
      const layer = Math.floor(k / 4);
      const row = k % 4;
      // Logs 0.7 cells long and 0.12 thick.
      logMatrices.push(
        placement(
          cx - 1.45,
          0.01 + layer * 0.12,
          cz - 0.6 + row * 0.13 + (layer % 2) * 0.06,
          0,
          0.7 / log.size.x,
          0.12 / log.size.y,
          0.12 / log.size.z,
        ),
      );
    }
    // Sacks about 0.4 cells across and 0.32 tall (the model is a flat pouch), rows of four.
    const k = fitScale(sack.size, 0.4);
    const ky = 0.32 / sack.size.y;
    const sackMatrices: Matrix4[] = [];
    for (let i = 0; i < SACKS; i++)
      sackMatrices.push(placement(cx - 0.75 + (i % 4) * 0.5, Math.floor(i / 4) * 0.26, cz + 1.35, i, k, ky, k));
    return {
      logMatrices,
      sackMatrices,
      hidden: { logs: logMatrices.map(() => HIDDEN), sacks: sackMatrices.map(() => HIDDEN) },
    };
  }, [cx, cz, log, sack]);
  const onLogMesh = useCallback((index: number, mesh: InstancedMesh) => {
    logs.current[index] = mesh;
    shown.current.wood = -1;
  }, []);
  const onSackMesh = useCallback((index: number, mesh: InstancedMesh) => {
    sacks.current[index] = mesh;
    shown.current.sacks = -1;
  }, []);
  const hutMatrix = useMemo(() => [placement(0, 0.67, 0, 0, fitScale(hut.size, 1.8))], [hut]);

  useFrame(() => {
    const works = frames.works?.villages[village]?.granary;
    if (!works) return;
    const s = shown.current;
    const grain = patchId >= 0 ? Math.max(0, frames.portions?.[patchId] ?? 0) : 0;
    const sackCount = works.built ? Math.min(SACKS, Math.ceil((grain / GRANARY_CAPACITY) * SACKS)) : 0;
    if (works.wood === s.wood && works.built === s.built && sackCount === s.sacks) return;
    s.wood = works.wood;
    s.built = works.built;
    s.sacks = sackCount;
    // What fell lies in the ruin: the pile is what was brought since.
    const pile = works.built ? 0 : works.ruin ? works.wood - GRANARY_WOOD * RUIN_WOOD : works.wood;
    const share = works.ruin ? 0 : works.wood / GRANARY_WOOD;
    if (ruin.current) ruin.current.visible = works.ruin;
    if (stilts.current) stilts.current.visible = works.built || share >= STAGES.stilts;
    if (floor.current) floor.current.visible = works.built || share >= STAGES.floor;
    if (frame.current) frame.current.visible = !works.built && share >= STAGES.frame;
    if (body.current) body.current.visible = works.built;
    setInstances(logs.current, logMatrices.length, (k) => (k < pile ? (logMatrices[k] ?? HIDDEN) : HIDDEN));
    setInstances(sacks.current, sackMatrices.length, (k) => (k < sackCount ? (sackMatrices[k] ?? HIDDEN) : HIDDEN));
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
          <meshLambertMaterial color={SOIL} onBeforeCompile={snowy} />
        </mesh>
        <Ruin ref={ruin} />
        <group ref={stilts} visible={false}>
          {corners.map(([x, z]) => (
            <group key={`${x},${z}`}>
              <mesh position={[x, 0.08, z]} castShadow>
                <cylinderGeometry args={[0.16, 0.2, 0.16, 6]} />
                <meshLambertMaterial color={STONE} flatShading />
              </mesh>
              <mesh position={[x, 0.35, z]} castShadow>
                <boxGeometry args={[0.12, 0.5, 0.12]} />
                <meshLambertMaterial color={TIMBER} flatShading />
              </mesh>
            </group>
          ))}
        </group>
        <group ref={floor} visible={false}>
          <mesh position-y={0.63} castShadow receiveShadow>
            <boxGeometry args={[1.85, 0.08, 1.85]} />
            <meshLambertMaterial color={WOOD} flatShading />
          </mesh>
        </group>
        <group ref={frame} visible={false}>
          {corners.map(([x, z]) => (
            <mesh key={`${x},${z}`} position={[x * 0.95, 1.15, z * 0.95]} castShadow>
              <boxGeometry args={[0.1, 1.0, 0.1]} />
              <meshLambertMaterial color={TIMBER} flatShading />
            </mesh>
          ))}
        </group>
        <group ref={body} visible={false}>
          <KitInstances model="granary" matrices={hutMatrix} recolour={{ Wood: WOOD }} receiveShadow />
        </group>
      </group>
      <KitInstances model="log" matrices={hidden.logs} recolour={{ Wood: WOOD }} onMesh={onLogMesh} />
      <KitInstances model="sack" matrices={hidden.sacks} recolour={{ Bag: WHEAT }} onMesh={onSackMesh} />
    </group>
  );
}
