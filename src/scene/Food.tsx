import { useFrame } from '@react-three/fiber';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { Color, Matrix4, type InstancedMesh } from 'three';
import { cellX, cellZ, PATCH_CAPACITY, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import type { PatchInfo } from '../worker/protocol';
import { useKit } from './kit';
import { fitScale, KitInstances, setInstances } from './KitInstances';
import { BERRY, BREAD, BUSH, CRATE } from './palette';
import { placement } from './util';

const MAX_SLOTS = 2400;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

interface Slot {
  patch: number;
  index: number;
  matrix: Matrix4;
  colour: string;
}

/** How big a bush is for how much it can bear: one that was planted grows. */
const sizeOf = (p: PatchInfo) => 0.35 + 0.65 * Math.min(1, p.capacity / PATCH_CAPACITY);

/** Where each portion sits: berries spiral over the bush; bread is stacked on the crate. */
function slotsFor(terrain: Terrain, patches: PatchInfo[]): Slot[] {
  const slots: Slot[] = [];
  for (const p of patches) {
    // The granary's grain is drawn with the granary (Granary.tsx), and fish in the river (Fish.tsx).
    if (p.kind === 'granary' || p.kind === 'fish') continue;
    const x = cellX(terrain, p.cell);
    const z = cellZ(terrain, p.cell);
    for (let k = 0; k < p.capacity; k++) {
      if (p.kind === 'drop') {
        const row = Math.floor(k / 4);
        const col = k % 4;
        slots.push({
          patch: p.id,
          index: k,
          matrix: placement(
            x - 0.2 + (col % 2) * 0.4,
            0.42 + row * 0.08,
            z - 0.15 + Math.floor(col / 2) * 0.3,
            row * 0.6,
            0.14,
            0.09,
            0.1,
          ),
          colour: BREAD,
        });
      } else {
        const size = sizeOf(p);
        const t = (k + 0.5) / p.capacity;
        const y = 0.25 + t * 0.55;
        const r = 0.46 * Math.sqrt(1 - ((y - 0.38) / 0.6) ** 2);
        const angle = k * GOLDEN_ANGLE + p.id;
        slots.push({
          patch: p.id,
          index: k,
          matrix: placement(x + Math.cos(angle) * r * size, y * size, z + Math.sin(angle) * r * size, 0, 0.09),
          colour: BERRY[p.kind],
        });
      }
    }
  }
  return slots.slice(0, MAX_SLOTS);
}

export function Food({ terrain, patches }: { terrain: Terrain; patches: PatchInfo[] }) {
  const frames = useFrames();
  const portionsMesh = useRef<InstancedMesh>(null);
  const crateMeshes = useRef<InstancedMesh[]>([]);
  const bush = useKit('bush');
  const crate = useKit('crate');
  const lastPortions = useRef<Float32Array | null>(null);

  const slots = useMemo(() => slotsFor(terrain, patches), [terrain, patches]);
  const bushes = useMemo(
    () =>
      patches
        .filter((p) => p.kind === 'amber' || p.kind === 'violet')
        .map((p) =>
          placement(cellX(terrain, p.cell), 0, cellZ(terrain, p.cell), p.id, fitScale(bush.size, 1.05 * sizeOf(p))),
        ),
    [terrain, patches, bush],
  );
  const drops = useMemo(() => patches.filter((p) => p.kind === 'drop'), [patches]);
  // A crate 0.7 × 0.36 × 0.55 cells, hidden until its drop is active.
  const crates = useMemo(
    () =>
      drops.map((p) =>
        placement(
          cellX(terrain, p.cell),
          0,
          cellZ(terrain, p.cell),
          0.3,
          0.7 / crate.size.x,
          0.36 / crate.size.y,
          0.55 / crate.size.z,
        ),
      ),
    [terrain, drops, crate],
  );
  const hiddenCrates = useMemo(() => crates.map(() => HIDDEN), [crates]);
  const onCrateMesh = useCallback((index: number, mesh: InstancedMesh) => {
    crateMeshes.current[index] = mesh;
    lastPortions.current = null;
  }, []);

  useLayoutEffect(() => {
    const mesh = portionsMesh.current;
    if (!mesh) return;
    const c = new Color();
    slots.forEach((s, i) => mesh.setColorAt(i, c.set(s.colour)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.count = slots.length;
    lastPortions.current = null;
  }, [slots]);

  useFrame(() => {
    const portions = frames.portions;
    if (!portions || portions === lastPortions.current) return;
    lastPortions.current = portions;
    const mesh = portionsMesh.current;
    if (mesh) {
      slots.forEach((s, i) => mesh.setMatrixAt(i, s.index < (portions[s.patch] ?? 0) ? s.matrix : HIDDEN));
      mesh.instanceMatrix.needsUpdate = true;
    }
    setInstances(crateMeshes.current, drops.length, (i) =>
      (portions[drops[i]?.id ?? -1] ?? -1) >= 0 ? (crates[i] ?? HIDDEN) : HIDDEN,
    );
  });

  return (
    <group>
      <KitInstances model="bush" matrices={bushes} recolour={{ Green: BUSH }} receiveShadow />
      <instancedMesh ref={portionsMesh} args={[undefined, undefined, MAX_SLOTS]} castShadow frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshLambertMaterial flatShading />
      </instancedMesh>
      <KitInstances model="crate" matrices={hiddenCrates} recolour={{ Wood: CRATE }} onMesh={onCrateMesh} />
    </group>
  );
}
