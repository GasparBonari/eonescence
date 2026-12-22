import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, type InstancedMesh, type Matrix4, type MeshStandardMaterial } from 'three';
import { useKit, type KitPart, type ModelName } from './kit';
import { snowy } from './season';

export interface KitInstancesProps {
  model: ModelName;
  /** One matrix per copy, in units of the baked model (see `fitScale`). */
  matrices: Matrix4[];
  /** Colours by material name, replacing the model's own. */
  recolour?: Record<string, string>;
  /** Per-copy colours by material name, multiplied into the part's colour. */
  instanceColours?: Record<string, string[]>;
  /** Called with each part's material, e.g. to tint leaves in a drought. */
  materialRef?: (material: string, value: MeshStandardMaterial | null) => void;
  /** Material names to leave out. */
  skip?: string[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  /**
   * For copies moved every frame: called with each part's instanced mesh
   * whenever `matrices` are (re)applied to it, so the caller can redraw.
   * `matrices` then only set the starting state. Pass a stable function.
   */
  onMesh?: (index: number, mesh: InstancedMesh) => void;
}

function PartInstances({
  part,
  index,
  matrices,
  colour,
  instanceColours,
  materialRef,
  castShadow,
  receiveShadow,
  onMesh,
}: {
  part: KitPart;
  index: number;
  matrices: Matrix4[];
  colour: string;
  instanceColours: string[] | undefined;
  materialRef: ((material: string, value: MeshStandardMaterial | null) => void) | undefined;
  castShadow: boolean;
  receiveShadow: boolean;
  onMesh: ((index: number, mesh: InstancedMesh) => void) | undefined;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    if (instanceColours) {
      const c = new Color();
      instanceColours.forEach((value, i) => mesh.setColorAt(i, c.set(value)));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
    onMesh?.(index, mesh);
  }, [matrices, instanceColours, onMesh, index]);

  return (
    <instancedMesh
      key={matrices.length}
      ref={ref}
      args={[part.geometry, undefined, matrices.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={!onMesh}
    >
      <meshStandardMaterial
        ref={(m: MeshStandardMaterial | null) => materialRef?.(part.material, m)}
        color={colour}
        flatShading
        roughness={0.9}
        onBeforeCompile={snowy}
      />
    </instancedMesh>
  );
}

/** Draws a model many times: one instanced draw call per part of the model. */
export function KitInstances({
  model,
  matrices,
  recolour,
  instanceColours,
  materialRef,
  skip,
  castShadow = true,
  receiveShadow = false,
  onMesh,
}: KitInstancesProps) {
  const kit = useKit(model);
  const parts = useMemo(() => kit.parts.filter((p) => !skip?.includes(p.material)), [kit, skip]);
  if (matrices.length === 0) return null;
  return (
    <group>
      {parts.map((part, index) => {
        const tinted = instanceColours?.[part.material];
        // Per-copy colours multiply the material colour, so the material goes white.
        // A string, so a re-render leaves a colour changed since (e.g. a drought tint) alone.
        const colour = tinted ? '#ffffff' : (recolour?.[part.material] ?? `#${part.colour.getHexString()}`);
        return (
          <PartInstances
            key={part.material}
            part={part}
            index={index}
            matrices={matrices}
            colour={colour}
            instanceColours={tinted}
            materialRef={materialRef}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
            onMesh={onMesh}
          />
        );
      })}
    </group>
  );
}

/** Scale that makes a baked model `target` units across its widest horizontal side. */
export function fitScale(size: { x: number; z: number }, target: number): number {
  return target / Math.max(size.x, size.z, 1e-6);
}

/** Sets copy `k` of every part to `matrixAt(k)`, for models moved through `onMesh`. */
export function setInstances(meshes: readonly InstancedMesh[], count: number, matrixAt: (k: number) => Matrix4): void {
  for (const mesh of meshes) {
    for (let k = 0; k < count; k++) mesh.setMatrixAt(k, matrixAt(k));
    mesh.instanceMatrix.needsUpdate = true;
  }
}
