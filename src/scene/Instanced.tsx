import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import type { Color, InstancedMesh, Matrix4 } from 'three';
import { setCopies } from './copies';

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
    if (mesh) setCopies(mesh, matrices, colours);
  }, [matrices, colours]);

  if (matrices.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 0]} castShadow={castShadow} receiveShadow={receiveShadow}>
      {children}
    </instancedMesh>
  );
}
