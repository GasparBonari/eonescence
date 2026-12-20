import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector3, type Group, type Matrix4 } from 'three';
import { cellX, cellZ, type Building, type Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { Instanced } from './Instanced';
import { bake, useModel, type KitPart } from './kit';
import { KitInstances } from './KitInstances';
import { PLASTER, THATCH, TIMBER } from './palette';
import { placement } from './util';

/** Centre of a 2×2 footprint whose top-left cell is `cell`. */
function footprintCentre(b: Building): [number, number] {
  return [cellX(b.cell) + 0.5, cellZ(b.cell) + 0.5];
}

/** Cottage models, all from one pack and drawn at one scale. Doors face +z (south). */
const COTTAGE_MODELS = ['cottage-a', 'cottage-b', 'cottage-c', 'cottage-d'] as const;
/** Model units to cells: the smallest cottage comes out about 1.7 cells wide. */
const COTTAGE_SCALE = 1.9;
/** Thatched roofs and plaster walls, as in the art references. */
const COTTAGE_COLOURS = { Main: THATCH, Walls: PLASTER };

export function Cottages({ terrain }: { terrain: Terrain }) {
  const byModel = useMemo(() => {
    const groups: Record<string, Matrix4[]> = {};
    terrain.cottages.forEach((b, i) => {
      const model = COTTAGE_MODELS[(b.cell * 7 + i) % COTTAGE_MODELS.length] ?? 'cottage-a';
      const [cx, cz] = footprintCentre(b);
      (groups[model] ??= []).push(placement(cx, 0, cz, 0, COTTAGE_SCALE));
    });
    return groups;
  }, [terrain]);

  return (
    <group>
      {COTTAGE_MODELS.map((model) => (
        <KitInstances
          key={model}
          model={model}
          matrices={byModel[model] ?? []}
          recolour={COTTAGE_COLOURS}
          receiveShadow
        />
      ))}
    </group>
  );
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
      <meshStandardMaterial color={MILL_COLOURS[p.material] ?? p.colour} flatShading roughness={0.9} />
    </mesh>
  ));
}

/** The windmill; its sails turn as scenery (no milling mechanic yet). */
export function Mill({ terrain }: { terrain: Terrain }) {
  const sails = useRef<Group>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [cx, cz] = footprintCentre(terrain.mill);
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
