import { useLoader } from '@react-three/fiber';
import { Box3, BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Low-poly models from public/models (Quaternius, CC0; see public/models/CREDITS.md).
 * Each model is baked into one part per material, so a model drawn many times
 * costs one instanced draw call per part, and parts can be recoloured by name.
 */
export const MODELS = [
  'cottage-a',
  'cottage-b',
  'cottage-c',
  'cottage-d',
  'mill',
  'granary',
  'tree-a',
  'tree-b',
  'pine',
  'birch',
  'rock-a',
  'rock-b',
  'rock-c',
  'bush',
  'wheat',
  'fence',
  'crate',
  'log',
  'sack',
] as const;
export type ModelName = (typeof MODELS)[number];

export interface KitPart {
  /** The model's material name, e.g. "Walls" or "Green". */
  material: string;
  geometry: BufferGeometry;
  /** The model's own colour for this part. */
  colour: Color;
}

/** A model baked into parts, centred on x and z with its base at y = 0. */
export interface Kit {
  parts: KitPart[];
  /** Size of the whole model in its own units. */
  size: { x: number; y: number; z: number };
  /** What was subtracted from the model's own coordinates to centre it. */
  offset: { x: number; y: number; z: number };
}

const url = (name: ModelName) => `${import.meta.env.BASE_URL}models/${name}.glb`;

/** Copies positions (possibly quantized) into plain floats, with the node's transform applied. */
function bakedPositions(mesh: Mesh): BufferGeometry {
  const source = mesh.geometry;
  const position = source.getAttribute('position');
  const floats = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    floats[i * 3] = position.getX(i);
    floats[i * 3 + 1] = position.getY(i);
    floats[i * 3 + 2] = position.getZ(i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(floats, 3));
  if (source.index) geometry.setIndex(source.index.clone());
  geometry.applyMatrix4(mesh.matrixWorld);
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

const baked = new WeakMap<Object3D, Kit>();

/** Corners closer than this (in model units) are one corner. */
const SAME_CORNER = 1e-5;

/**
 * Bakes a loaded model: positions only (the scene uses flat shading), merged
 * per material, with corners shared between triangles so the GPU works each out
 * once (flat shading takes its normals from the triangle, so sharing changes
 * nothing on screen), moved so the model stands on y = 0 centred on the origin.
 * `only` keeps just the nodes whose name starts with it (e.g. the mill's sails).
 */
export function bake(
  root: Object3D,
  only?: (node: Object3D) => boolean,
  offset?: { x: number; y: number; z: number },
): Kit {
  root.updateMatrixWorld(true);
  const groups = new Map<string, { geometries: BufferGeometry[]; colour: Color }>();
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    let keep = true;
    if (only) {
      keep = false;
      for (let n: Object3D | null = mesh; n; n = n.parent) if (only(n)) keep = true;
    }
    if (!keep) return;
    const material = mesh.material as MeshStandardMaterial;
    const key = material.name || 'default';
    const group = groups.get(key) ?? { geometries: [], colour: material.color.clone() };
    group.geometries.push(bakedPositions(mesh));
    groups.set(key, group);
  });
  const parts: KitPart[] = [];
  for (const [material, { geometries, colour }] of groups) {
    const geometry = mergeGeometries(geometries);
    if (geometry) parts.push({ material, geometry: mergeVertices(geometry, SAME_CORNER), colour });
  }
  const box = new Box3();
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    if (p.geometry.boundingBox) box.union(p.geometry.boundingBox);
  }
  const shift = offset ?? { x: (box.min.x + box.max.x) / 2, y: box.min.y, z: (box.min.z + box.max.z) / 2 };
  for (const p of parts) {
    p.geometry.translate(-shift.x, -shift.y, -shift.z);
    p.geometry.computeBoundingSphere();
  }
  return {
    parts,
    size: { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z },
    offset: shift,
  };
}

/** The baked model. Suspends while it loads. */
export function useKit(name: ModelName): Kit {
  const gltf = useLoader(GLTFLoader, url(name)) as GLTF;
  let kit = baked.get(gltf.scene);
  if (!kit) {
    kit = bake(gltf.scene);
    baked.set(gltf.scene, kit);
  }
  return kit;
}

/** The loaded model as a scene graph, for models with moving parts. */
export function useModel(name: ModelName): GLTF {
  return useLoader(GLTFLoader, url(name)) as GLTF;
}

/** Starts loading every model as soon as the app starts. */
export function preloadModels(): void {
  for (const name of MODELS) useLoader.preload(GLTFLoader, url(name));
}
