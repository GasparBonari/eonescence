import { useLoader } from '@react-three/fiber';
import {
  AnimationMixer,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  LoopRepeat,
  Matrix4,
  MeshDepthMaterial,
  MeshLambertMaterial,
  type MeshStandardMaterial,
  RGBADepthPacking,
  RGBAFormat,
  Vector3,
  type Bone,
  type Object3D,
  type SkinnedMesh,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { goLimp, GRIPS, hold, type Grip } from './carrying';
import { TROUSERS } from './palette';

/**
 * Animated villagers from rigged CC0 characters (Quaternius, see
 * public/models/CREDITS.md). Each animation is sampled once at load into a
 * vertex animation texture: one row block of vertex positions per frame. A
 * shader reads each villager's frames, so everyone shares one instanced draw
 * call per part instead of one skinned mesh each.
 */
export const CHARACTERS = ['villager-man', 'villager-woman'] as const;
export type CharacterName = (typeof CHARACTERS)[number];

/** Parts drawn separately so each villager can have its own colours. */
export type PartName = 'shirt' | 'skin' | 'hair' | 'fixed';
const PART_OF: Record<string, PartName> = {
  Shirt: 'shirt',
  Skin: 'skin',
  Hair: 'hair',
  HairBase: 'hair',
  Pants: 'fixed',
  Socks: 'fixed',
  Shoes: 'fixed',
  Eyes: 'fixed',
};
/** Colours of the parts every villager shares, by material name; others keep the model's own. */
const FIXED_COLOURS: Record<string, string> = { Pants: TROUSERS, Eyes: '#1b1410' };

export type ClipName = 'walk' | 'idle' | 'sit' | 'death' | 'swing' | 'carried';
/** Which animation each pose samples (by name suffix), and how many frames. */
const SAMPLES: Record<ClipName, { suffix: string; frames: number; loop: boolean; at?: number }> = {
  walk: { suffix: 'Walk', frames: 12, loop: true },
  idle: { suffix: 'Idle', frames: 6, loop: true },
  // Sitting on a chair: seated after about a second, then a slow slump. Villagers sit on a log stool.
  sit: { suffix: 'Sitting', frames: 1, loop: false, at: 1.5 },
  death: { suffix: 'Death', frames: 8, loop: false },
  swing: { suffix: 'SwordSlash', frames: 10, loop: true },
  // A body lying across a neighbour's arms: bent from the standing pose (carrying.ts).
  carried: { suffix: 'Idle', frames: 1, loop: false },
};
/** Baked in this order. Walking and standing come once per grip, one after another, so changing grip is an offset. */
const BAKES: { name: ClipName; grip: Grip }[] = [
  ...GRIPS.flatMap((grip) => [{ name: 'walk', grip } as const, { name: 'idle', grip } as const]),
  ...(['sit', 'death', 'swing', 'carried'] as const).map((name) => ({ name, grip: 'none' }) as const),
];
/** Frames from a walking or standing pose to the same pose with the next grip. */
export const GRIP_FRAMES = SAMPLES.walk.frames + SAMPLES.idle.frames;

/** Height of a standing villager in cells (top of the hair). */
export const VILLAGER_HEIGHT = 1.1;
/** Texture width; a frame of a part takes `rowsPerFrame` rows. */
const TEXTURE_WIDTH = 1024;

export interface Clip {
  start: number;
  frames: number;
}

export interface BakedPart {
  name: PartName;
  /** Indexed, corners shared between triangles; positions are the first idle frame (used for bounds only). */
  geometry: BufferGeometry;
  texture: DataTexture;
  rowsPerFrame: number;
}

export interface Character {
  parts: BakedPart[];
  clips: Record<ClipName, Clip>;
}

const url = (name: CharacterName) => `${import.meta.env.BASE_URL}models/${name}.glb`;

interface Source {
  mesh: SkinnedMesh;
  index: number;
}

/** Everything that decides where a corner goes in any pose: its position and the bones it follows. */
function cornerValues(attributes: BufferGeometry['attributes'], v: number): number[] {
  return ['position', 'skinIndex', 'skinWeight'].flatMap((name) => {
    const a = attributes[name];
    return a ? Array.from({ length: a.itemSize }, (_, c) => a.getComponent(v, c)) : [];
  });
}

/** Samples every pose of a loaded character into per-part vertex animation textures. */
export function bakeCharacter(gltf: GLTF): Character {
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  // Each part's corners, and its triangles as indices into them. Corners that always move
  // together (same place, bones and colour) are one, so the GPU works each out once.
  const sources = new Map<PartName, Source[]>();
  const colours = new Map<PartName, number[]>();
  const triangles = new Map<PartName, number[]>();
  const corners = new Map<string, number>();
  root.traverse((node) => {
    const mesh = node as SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const material = mesh.material as MeshStandardMaterial;
    const part = PART_OF[material.name] ?? 'fixed';
    const colour = new Color(FIXED_COLOURS[material.name] ?? material.color);
    const list = sources.get(part) ?? [];
    const rgb = colours.get(part) ?? [];
    const order = triangles.get(part) ?? [];
    const { index, attributes } = mesh.geometry;
    const count = index ? index.count : mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < count; i++) {
      const v = index ? index.getX(i) : i;
      const key = [part, mesh.uuid, colour.getHex(), ...cornerValues(attributes, v)].join();
      let corner = corners.get(key);
      if (corner === undefined) {
        corner = list.length;
        corners.set(key, corner);
        list.push({ mesh, index: v });
        rgb.push(colour.r, colour.g, colour.b);
      }
      order.push(corner);
    }
    sources.set(part, list);
    colours.set(part, rgb);
    triangles.set(part, order);
  });

  const bones: Object3D[] = [];
  root.traverse((node) => {
    if ((node as Bone).isBone) bones.push(node);
  });
  const mixer = new AnimationMixer(root);
  const point = new Vector3();
  /** Poses the model `share` of the way through a clip, or at its fixed time. */
  const poseAt = (name: ClipName, share: number) => {
    const { suffix, at } = SAMPLES[name];
    const clip = gltf.animations.find((a) => a.name.endsWith(suffix));
    mixer.stopAllAction();
    if (clip) {
      const action = mixer.clipAction(clip).reset().setLoop(LoopRepeat, Infinity).play();
      action.time = at ?? Math.min(share * clip.duration, clip.duration - 1e-3);
      mixer.update(0);
    }
    root.updateMatrixWorld(true);
  };
  /** Where every corner is in the current pose. */
  const sample = (fit: Matrix4) => {
    const sampled = new Map<PartName, Float32Array>();
    for (const [part, list] of sources) {
      const out = new Float32Array(list.length * 3);
      list.forEach(({ mesh, index }, i) => {
        point.fromBufferAttribute(mesh.geometry.getAttribute('position'), index);
        mesh.applyBoneTransform(index, point);
        point
          .applyMatrix4(mesh.matrixWorld)
          .applyMatrix4(fit)
          .toArray(out, i * 3);
      });
      sampled.set(part, out);
    }
    return sampled;
  };

  // Stand the first idle frame on y = 0, centred, VILLAGER_HEIGHT tall; every frame moves with it.
  poseAt('idle', 0);
  const box = new Box3();
  for (const positions of sample(new Matrix4()).values())
    for (let i = 0; i < positions.length; i += 3) box.expandByPoint(point.fromArray(positions, i));
  const scale = VILLAGER_HEIGHT / Math.max(box.max.y - box.min.y, 1e-6);
  const fit = new Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
  const toWorld = fit.clone().invert();

  const frames: Map<PartName, Float32Array>[] = [];
  const clips = {} as Record<ClipName, Clip>;
  for (const { name, grip } of BAKES) {
    const { frames: count, loop } = SAMPLES[name];
    if (grip === 'none') clips[name] = { start: frames.length, frames: count };
    for (let f = 0; f < count; f++) {
      // Loops leave out the last frame (it equals the first).
      poseAt(name, loop ? f / count : f / Math.max(count - 1, 1));
      // The mixer only writes bones whose value changed, so bones bent by hand are put back afterwards.
      const animated = bones.map((b) => b.matrix.clone());
      hold(root, grip, toWorld);
      frames.push(sample(name === 'carried' ? goLimp(root, toWorld).multiply(fit) : fit));
      bones.forEach((b, i) => animated[i]?.decompose(b.position, b.quaternion, b.scale));
    }
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  const rest = frames[clips.idle.start];

  const parts: BakedPart[] = [];
  for (const [name, list] of sources) {
    const vertices = list.length;
    const rowsPerFrame = Math.ceil(vertices / TEXTURE_WIDTH);
    const data = new Float32Array(TEXTURE_WIDTH * rowsPerFrame * frames.length * 4);
    frames.forEach((frame, f) => {
      const positions = frame.get(name);
      if (!positions) return;
      const base = f * rowsPerFrame * TEXTURE_WIDTH * 4;
      for (let v = 0; v < vertices; v++) {
        data[base + v * 4] = positions[v * 3] ?? 0;
        data[base + v * 4 + 1] = positions[v * 3 + 1] ?? 0;
        data[base + v * 4 + 2] = positions[v * 3 + 2] ?? 0;
        data[base + v * 4 + 3] = 1;
      }
    });
    const texture = new DataTexture(data, TEXTURE_WIDTH, rowsPerFrame * frames.length, RGBAFormat, FloatType);
    texture.needsUpdate = true;

    const geometry = new BufferGeometry();
    const restPositions = rest?.get(name) ?? new Float32Array(vertices * 3);
    geometry.setAttribute('position', new BufferAttribute(restPositions.slice(), 3));
    if (name === 'fixed')
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours.get(name) ?? []), 3));
    geometry.setIndex(triangles.get(name) ?? []);
    geometry.computeBoundingSphere();
    parts.push({ name, geometry, texture, rowsPerFrame });
  }
  return { parts, clips };
}

const baked = new WeakMap<GLTF, Character>();

/** The baked character. Suspends while it loads. */
export function useCharacter(name: CharacterName): Character {
  const gltf = useLoader(GLTFLoader, url(name)) as GLTF;
  let character = baked.get(gltf);
  if (!character) {
    character = bakeCharacter(gltf);
    baked.set(gltf, character);
  }
  return character;
}

export function preloadCharacters(): void {
  for (const name of CHARACTERS) useLoader.preload(GLTFLoader, url(name));
}

/**
 * Replaces a material's vertex positions with two frames read from the part's
 * texture, mixed by the per-copy `vatFrame` attribute (frame a, frame b, mix).
 */
function animate(part: BakedPart) {
  return (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.vatTexture = { value: part.texture };
    shader.uniforms.vatRows = { value: part.rowsPerFrame };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D vatTexture;
uniform int vatRows;
attribute vec3 vatFrame;
vec3 vatPosition(float frame) {
  int id = gl_VertexID;
  return texelFetch(vatTexture, ivec2(id % ${TEXTURE_WIDTH}, int(frame) * vatRows + id / ${TEXTURE_WIDTH}), 0).xyz;
}`,
      )
      .replace(
        '#include <begin_vertex>',
        'vec3 transformed = mix(vatPosition(vatFrame.x), vatPosition(vatFrame.y), vatFrame.z);',
      );
  };
}

/** The part's surface material and its shadow-pass twin, both animated. */
export function partMaterials(part: BakedPart): { surface: MeshLambertMaterial; depth: MeshDepthMaterial } {
  const surface = new MeshLambertMaterial({
    flatShading: true,
    vertexColors: part.name === 'fixed',
  });
  surface.onBeforeCompile = animate(part);
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  depth.onBeforeCompile = animate(part);
  return { surface, depth };
}
