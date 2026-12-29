import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, type Matrix4 } from 'three';

/** Room to start with: the first village, and a few newcomers. */
export const START_ROOM = 64;

/**
 * Copies of one thing whose number changes while the world runs, drawn by one
 * instanced mesh per part. They are laid out afresh every frame, in the first
 * places of buffers with room to spare. So one more is only one more place to
 * fill: new meshes would stop the picture while their shaders compile.
 */
export interface Copies<Shown = never> {
  meshes: InstancedMesh[];
  /** How many are laid out so far this frame. */
  count: number;
  /** Who or what each place shows now. */
  shown: Shown[];
}

/** An empty per-copy buffer with START_ROOM places. */
export const perCopy = (size: number) =>
  new InstancedBufferAttribute(new Float32Array(START_ROOM * size), size).setUsage(DynamicDrawUsage);

/** Turns the meshes of a thing's parts, each made with START_ROOM places, into copies of it. */
export function copiesOf<Shown = never>(meshes: InstancedMesh[]): Copies<Shown> {
  const matrices = perCopy(16);
  for (const mesh of meshes) {
    mesh.instanceMatrix = matrices;
    mesh.count = 0;
    mesh.frustumCulled = false;
  }
  return { meshes, count: 0, shown: [] };
}

/** Doubles the room, keeping what is there. Only the buffers are new, so no shader compiles again. */
function makeRoom({ meshes }: Copies<unknown>): void {
  // Parts share buffers, and go on sharing them.
  const grown = new Map<InstancedBufferAttribute, InstancedBufferAttribute>();
  const bigger = (old: InstancedBufferAttribute) => {
    let next = grown.get(old);
    if (!next) {
      const array = new Float32Array(old.array.length * 2);
      array.set(old.array);
      next = new InstancedBufferAttribute(array, old.itemSize).setUsage(old.usage);
      grown.set(old, next);
    }
    return next;
  };
  for (const mesh of meshes) {
    mesh.instanceMatrix = bigger(mesh.instanceMatrix);
    if (mesh.instanceColor) mesh.instanceColor = bigger(mesh.instanceColor);
    for (const [name, values] of Object.entries(mesh.geometry.attributes))
      if (values instanceof InstancedBufferAttribute) mesh.geometry.setAttribute(name, bigger(values));
  }
}

/**
 * Draws one copy per matrix, for copies that stay where they are until the land changes. The mesh stays
 * the same for any number of them: when there is no room, only its buffers are new.
 */
export function setCopies(mesh: InstancedMesh, matrices: Matrix4[], colours?: (string | Color)[]): void {
  if (matrices.length > mesh.instanceMatrix.count) {
    mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(matrices.length * 16), 16);
    // The first colour set makes one of the same length.
    mesh.instanceColor = null;
  }
  mesh.count = matrices.length;
  matrices.forEach((m, k) => mesh.setMatrixAt(k, m));
  mesh.instanceMatrix.needsUpdate = true;
  if (colours) {
    const c = new Color();
    colours.forEach((colour, k) => mesh.setColorAt(k, c.set(colour)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  mesh.computeBoundingSphere();
}

/** Lays out one more copy, of `what` if given, and returns its place. */
export function addCopy<Shown>(copies: Copies<Shown>, matrix: Matrix4, what?: Shown): number {
  const [mesh] = copies.meshes;
  const place = copies.count++;
  if (mesh && place >= mesh.instanceMatrix.count) makeRoom(copies);
  if (mesh) matrix.toArray(mesh.instanceMatrix.array, place * 16);
  if (what !== undefined) copies.shown[place] = what;
  return place;
}

/** Draws the copies laid out this frame. */
export function showCopies({ meshes, count }: Copies<unknown>): void {
  for (const mesh of meshes) {
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * For copies that can be pointed at, every frame. three works out an instanced mesh's bounds at its first raycast
 * and keeps them, so whoever walked out of them (or wasn't placed yet) could never be hovered or clicked. Dropped,
 * they are worked out again from where everyone is.
 */
export function dropBounds({ meshes }: Copies<unknown>): void {
  for (const mesh of meshes) mesh.boundingSphere = null;
}

/** Frees what the copies keep on the GPU. Geometry is left alone, as models share it. */
export function disposeCopies({ meshes }: Copies<unknown>): void {
  for (const mesh of meshes) {
    mesh.dispose();
    for (const material of [mesh.material, mesh.customDepthMaterial].flat()) material?.dispose();
  }
}
