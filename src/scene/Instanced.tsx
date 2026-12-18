import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Color, type InstancedMesh, type Matrix4 } from 'three';

interface Props {
  matrices: Matrix4[];
  colours?: (string | Color)[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  children: ReactNode;
}

/** Static instanced mesh: one draw call for many copies of the same part. */
export function Instanced({ matrices, colours, castShadow = true, receiveShadow = false, children }: Props) {
  const ref = useRef<InstancedMesh>(null);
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
