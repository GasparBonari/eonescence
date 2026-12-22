import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { Color, type InstancedMesh, type Matrix4 } from 'three';

interface Props {
  matrices: Matrix4[];
  colours?: (string | Color)[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** For a parent that shows and hides the whole mesh. */
  meshRef?: Ref<InstancedMesh | null>;
  children: ReactNode;
}

/** Static instanced mesh: one draw call for many copies of the same part. */
export function Instanced({ matrices, colours, castShadow = true, receiveShadow = false, meshRef, children }: Props) {
  const ref = useRef<InstancedMesh>(null);
  useImperativeHandle<InstancedMesh | null, InstancedMesh | null>(meshRef, () => ref.current);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    if (colours) {
      const c = new Color();
      colours.forEach((colour, i) => mesh.setColorAt(i, c.set(colour)));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
  }, [matrices, colours]);

  if (matrices.length === 0) return null;
  return (
    <instancedMesh
      key={matrices.length}
      ref={ref}
      args={[undefined, undefined, matrices.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    >
      {children}
    </instancedMesh>
  );
}
