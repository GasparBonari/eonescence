import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector3, type Group, type Matrix4 } from 'three';
import { cellX, cellZ, type Building, type Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { Instanced } from './Instanced';
import { bake, useModel, type KitPart } from './kit';
import { PLASTER, THATCH, TIMBER } from './palette';
import { snowy } from './season';
import { bridgesOf, placement, type VillageProps } from './util';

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
export function Mill({ terrain, places }: VillageProps) {
  const sails = useRef<Group>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [cx, cz] = footprintCentre(terrain, places.mill);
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

/** The bridge of every part of the land. */
export function Bridges({ terrain }: { terrain: Terrain }) {
  return bridgesOf(terrain).map((cells) => <Bridge key={cells[0]} terrain={terrain} cells={cells} />);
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
