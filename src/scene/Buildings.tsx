import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector3, type Group, type InstancedMesh, type Matrix4 } from 'three';
import { BRIDGE_WOOD, bridgesOf, cellX, cellZ, type Building, type Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { useFrames } from './frameSource';
import { Instanced } from './Instanced';
import { bake, useModel, type KitPart } from './kit';
import { PLASTER, THATCH, TIMBER, WOOD } from './palette';
import { snowy } from './season';
import { placement } from './util';

/** Centre of a 2×2 footprint whose top-left cell is `cell`. */
function footprintCentre(terrain: Terrain, b: Building): [number, number] {
  return [cellX(terrain, b.cell) + 0.5, cellZ(terrain, b.cell) + 0.5];
}

/** Model units to cells for the mill: about 3 cells across with its sails, 4.3 tall. */
const MILL_SCALE = 0.9;
const MILL_COLOURS: Record<string, string> = { RoofTiles: THATCH, Plaster: PLASTER };

/** The mill split into its body and its sails, which turn about their hub. */
function useMillParts() {
  const gltf = useModel('mill');
  return useMemo(() => {
    const body = bake(gltf.scene, (n) => n.name === 'Mill');
    const sails = bake(gltf.scene, (n) => n.name === 'Mill_Blades', body.offset);
    const hub = new Vector3();
    gltf.scene.getObjectByName('Mill_Blades')?.getWorldPosition(hub);
    hub.sub(new Vector3(body.offset.x, body.offset.y, body.offset.z));
    for (const p of sails.parts) p.geometry.translate(-hub.x, -hub.y, -hub.z);
    return { body: body.parts, sails: sails.parts, hub };
  }, [gltf]);
}

function Parts({ parts }: { parts: KitPart[] }) {
  return parts.map((p) => (
    <mesh key={p.material} geometry={p.geometry} castShadow receiveShadow>
      <meshLambertMaterial color={MILL_COLOURS[p.material] ?? p.colour} flatShading onBeforeCompile={snowy} />
    </mesh>
  ));
}

/** The windmill; its sails turn as scenery (no milling mechanic yet). */
export function Mill({ terrain, mill }: { terrain: Terrain; mill: Building }) {
  const sails = useRef<Group>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [cx, cz] = footprintCentre(terrain, mill);
  const parts = useMillParts();

  useFrame((_, delta) => {
    if (!sails.current || reducedMotion || useAppStore.getState().paused) return;
    sails.current.rotation.z -= Math.min(delta, 0.1) * 0.8;
  });

  return (
    <group position={[cx, 0, cz]} scale={MILL_SCALE}>
      <Parts parts={parts.body} />
      <group ref={sails} position={parts.hub}>
        <Parts parts={parts.sails} />
      </group>
    </group>
  );
}

/** Every bridge, those that came with the land and those that people built. */
export function Bridges({ terrain, cells }: { terrain: Terrain; cells: Uint8Array }) {
  return bridgesOf({ size: terrain.size, cells }).map((cells) => (
    <Bridge key={cells[0]} terrain={terrain} cells={cells} />
  ));
}

/** Logs that people of a village have brought for a bridge, half of them on either bank, four to a layer. Per-frame data, as they get more with every trip. */
export function BridgeLogs({ terrain, village }: { terrain: Terrain; village: number }) {
  const frames = useFrames();
  const mesh = useRef<InstancedMesh>(null);
  const shown = useRef('');

  useFrame(() => {
    const works = frames.works?.villages[village];
    if (!works || !mesh.current) return;
    const { cells, wood } = works.bridge ?? { cells: [0], wood: 0 };
    const now = `${cells[0]} ${wood}`;
    if (now === shown.current) return;
    shown.current = now;
    for (let n = 0; n < wood; n++) {
      const bank = cells.at(n % 2 ? -1 : 0)!;
      const k = n >> 1;
      const layer = k >> 2;
      const z = cellZ(terrain, bank) + 0.65 + (k % 4) * 0.13 + (layer % 2) * 0.06;
      const away = n % 2 ? 0.3 : -0.3;
      mesh.current.setMatrixAt(n, placement(cellX(terrain, bank) + away, 0.07 + layer * 0.12, z, 0, 0.7, 0.12, 0.12));
    }
    mesh.current.count = wood;
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, BRIDGE_WOOD]} count={0} castShadow frustumCulled={false}>
      <boxGeometry />
      <meshLambertMaterial color={WOOD} flatShading onBeforeCompile={snowy} />
    </instancedMesh>
  );
}

function Bridge({ terrain, cells }: { terrain: Terrain; cells: number[] }) {
  const first = cells[0] ?? 0;
  const last = cells[cells.length - 1] ?? 0;
  const x0 = cellX(terrain, first) - 0.5;
  const x1 = cellX(terrain, last) + 0.5;
  const z = cellZ(terrain, first);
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
        <meshLambertMaterial color="#9a6e44" flatShading onBeforeCompile={snowy} />
      </mesh>
      {[-0.55, 0.55].map((side) => (
        <mesh key={side} position={[(x0 + x1) / 2, 0.52, z + side]} castShadow>
          <boxGeometry args={[length, 0.07, 0.08]} />
          <meshLambertMaterial color={TIMBER} />
        </mesh>
      ))}
      <Instanced matrices={posts}>
        <boxGeometry />
        <meshLambertMaterial color={TIMBER} />
      </Instanced>
    </group>
  );
}
