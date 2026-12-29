import { useFrame } from '@react-three/fiber';
import { useCallback, useMemo, useRef } from 'react';
import {
  Color,
  ExtrudeGeometry,
  Matrix4,
  Shape,
  type Group,
  type InstancedMesh,
  type Mesh,
  type MeshLambertMaterial,
} from 'three';
import { cellX, cellZ, COTTAGE_WOOD, RUIN_WOOD, TORN_TENT, type Building, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { useKit } from './kit';
import { KitInstances, setInstances } from './KitInstances';
import { PLASTER, SOIL, THATCH, TIMBER, WOOD } from './palette';
import { Ruin } from './Ruin';
import { snowy } from './season';
import { placement, type VillageProps } from './util';

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const CANVAS = '#dccca4';
const CANVAS_TORN = '#9d8d6c';
const FLAP = '#5b4a35';

/** A ridge tent about 0.9 cells wide, 0.75 tall and 1 deep, its flap facing +z (south), toward its door cell. */
function useTentGeometry() {
  return useMemo(() => {
    const shape = new Shape();
    shape.moveTo(-0.45, 0);
    shape.lineTo(0.45, 0);
    shape.lineTo(0, 0.75);
    shape.closePath();
    const geometry = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    geometry.translate(0, 0, -0.5);
    return geometry;
  }, []);
}

/**
 * The settlers' tents around the plaza. A tent sags and fades as storms tear
 * it, and is gone once nobody lives in it. Reads tent state from per-frame
 * data, so it changes without React renders.
 */
export function Tents({ terrain, places, village }: VillageProps) {
  const frames = useFrames();
  const geometry = useTentGeometry();
  const tents = useRef<(Mesh | null)[]>([]);
  const shown = useRef<string[]>([]);
  const colour = useMemo(() => new Color(), []);

  useFrame(() => {
    const state = frames.works?.villages[village]?.tents;
    if (!state) return;
    state.forEach((t, k) => {
      const mesh = tents.current[k];
      if (!mesh) return;
      // Redraw only when what shows changes: whether it stands, and its wear in tenths.
      const key = `${t.active}:${Math.round(t.condition * 10)}`;
      if (shown.current[k] === key) return;
      shown.current[k] = key;
      mesh.visible = t.active;
      const wear = 1 - t.condition;
      mesh.scale.set(1, 1 - wear * 0.35, 1);
      const material = mesh.material as MeshLambertMaterial;
      material.color.copy(
        colour.set(t.condition < TORN_TENT ? CANVAS_TORN : CANVAS).lerp(new Color(CANVAS_TORN), wear),
      );
    });
  });

  return (
    <group>
      {places.tents.map((pitch, k) => (
        <group key={pitch.cell} position={[cellX(terrain, pitch.cell), 0, cellZ(terrain, pitch.cell)]}>
          <mesh
            ref={(m) => {
              tents.current[k] = m;
              shown.current[k] = '';
            }}
            geometry={geometry}
            castShadow
            receiveShadow
          >
            <meshLambertMaterial color={CANVAS} flatShading onBeforeCompile={snowy} />
            {/* The flap: a dark opening on the south face. Part of the tent, so it sags and goes with it. */}
            <mesh position={[0, 0.2, 0.505]}>
              <planeGeometry args={[0.24, 0.4]} />
              <meshLambertMaterial color={FLAP} />
            </mesh>
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Centre of a 2×2 footprint whose top-left cell is `cell`. */
function footprintCentre(terrain: Terrain, b: Building): [number, number] {
  return [cellX(terrain, b.cell) + 0.5, cellZ(terrain, b.cell) + 0.5];
}

/** Cottage models, all from one pack and drawn at one scale. Doors face +z (south). */
const COTTAGE_MODELS = ['cottage-a', 'cottage-b', 'cottage-c', 'cottage-d'] as const;
/** Model units to cells: the smallest cottage comes out about 1.7 cells wide. */
const COTTAGE_SCALE = 1.9;
/** Thatched roofs and plaster walls, as in the art references. */
const COTTAGE_COLOURS = { Main: THATCH, Walls: PLASTER };
/** Share of the logs delivered at which the corner posts go up. */
const FRAME_STAGE = 0.5;

/**
 * The cottage plots: a marked plot, then a woodpile as villagers bring logs,
 * corner posts from halfway, and the cottage once the last log is in. Of one
 * that fell, what is left stands there until it is built again. Reads
 * each plot's logs from per-frame data.
 */
export function Plots({ terrain, places, village }: VillageProps) {
  const frames = useFrames();
  const log = useKit('log');
  const logs = useRef<InstancedMesh[]>([]);
  const cottages = useRef<Record<string, InstancedMesh[]>>({});
  const posts = useRef<(Group | null)[]>([]);
  const ruins = useRef<(Group | null)[]>([]);
  const shown = useRef('');

  const layout = useMemo(() => {
    const logMatrices: Matrix4[] = [];
    const byModel: Record<string, { plot: number; matrix: Matrix4 }[]> = {};
    places.plots.forEach((b, i) => {
      const [cx, cz] = footprintCentre(terrain, b);
      // The woodpile beside the plot, four logs to a layer; logs 0.7 cells long and 0.12 thick.
      for (let k = 0; k < COTTAGE_WOOD; k++) {
        const layer = Math.floor(k / 4);
        const row = k % 4;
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
      const model = COTTAGE_MODELS[(b.cell * 7 + i) % COTTAGE_MODELS.length] ?? 'cottage-a';
      (byModel[model] ??= []).push({ plot: i, matrix: placement(cx, 0, cz, 0, COTTAGE_SCALE) });
    });
    return { logMatrices, byModel, hiddenLogs: logMatrices.map(() => HIDDEN) };
  }, [terrain, places.plots, log]);

  const onLogMesh = useCallback((index: number, mesh: InstancedMesh) => {
    logs.current[index] = mesh;
    shown.current = '';
  }, []);
  const cottageMesh = useMemo(() => {
    const handler = (model: string) => (index: number, mesh: InstancedMesh) => {
      (cottages.current[model] ??= [])[index] = mesh;
      shown.current = '';
    };
    return Object.fromEntries(COTTAGE_MODELS.map((m) => [m, handler(m)])) as Record<
      (typeof COTTAGE_MODELS)[number],
      (index: number, mesh: InstancedMesh) => void
    >;
  }, []);

  useFrame(() => {
    const plots = frames.works?.villages[village]?.plots;
    if (!plots) return;
    const key = plots.map((p) => (p.built ? 'b' : `${p.ruin}${p.wood}`)).join(',');
    if (key === shown.current) return;
    shown.current = key;
    setInstances(logs.current, layout.logMatrices.length, (k) => {
      const plot = plots[Math.floor(k / COTTAGE_WOOD)];
      if (!plot || plot.built) return HIDDEN;
      // What fell lies in the ruin: the pile is what was brought since.
      const pile = plot.ruin ? plot.wood - COTTAGE_WOOD * RUIN_WOOD : plot.wood;
      return k % COTTAGE_WOOD < pile ? (layout.logMatrices[k] ?? HIDDEN) : HIDDEN;
    });
    for (const model of COTTAGE_MODELS) {
      const entries = layout.byModel[model] ?? [];
      setInstances(cottages.current[model] ?? [], entries.length, (k) => {
        const entry = entries[k];
        return entry && plots[entry.plot]?.built ? entry.matrix : HIDDEN;
      });
    }
    plots.forEach((p, i) => {
      const group = posts.current[i];
      if (group) group.visible = !p.built && !p.ruin && p.wood >= COTTAGE_WOOD * FRAME_STAGE;
      const ruin = ruins.current[i];
      if (ruin) ruin.visible = p.ruin;
    });
  });

  const corners = [
    [-0.85, -0.85],
    [0.85, -0.85],
    [-0.85, 0.85],
    [0.85, 0.85],
  ] as const;

  return (
    <group>
      {places.plots.map((b, i) => {
        const [cx, cz] = footprintCentre(terrain, b);
        return (
          <group key={b.cell} position={[cx, 0, cz]}>
            <mesh position-y={0.015} receiveShadow>
              <boxGeometry args={[1.9, 0.02, 1.9]} />
              <meshLambertMaterial color={SOIL} onBeforeCompile={snowy} />
            </mesh>
            <Ruin
              ref={(g) => {
                ruins.current[i] = g;
              }}
            />
            <group
              ref={(g) => {
                posts.current[i] = g;
              }}
              visible={false}
            >
              {corners.map(([x, z]) => (
                <mesh key={`${x},${z}`} position={[x, 0.5, z]} castShadow>
                  <boxGeometry args={[0.12, 1, 0.12]} />
                  <meshLambertMaterial color={TIMBER} flatShading />
                </mesh>
              ))}
            </group>
          </group>
        );
      })}
      <KitInstances model="log" matrices={layout.hiddenLogs} recolour={{ Wood: WOOD }} onMesh={onLogMesh} />
      {COTTAGE_MODELS.map((model) => (
        <KitInstances
          key={model}
          model={model}
          matrices={(layout.byModel[model] ?? []).map(() => HIDDEN)}
          recolour={COTTAGE_COLOURS}
          receiveShadow
          onMesh={cottageMesh[model]}
        />
      ))}
    </group>
  );
}
