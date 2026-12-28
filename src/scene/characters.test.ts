import { beforeAll, describe, expect, it } from 'vitest';
import { Matrix4 } from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createBundle } from './bundle';
import { CRADLE, GRIPS, LOG } from './carrying';
import { bakeCharacter, CHARACTERS, GRIP_FRAMES, type Character, type PartName } from './characters';

/** The model files as data URLs. */
const FILES = import.meta.glob<string>('../../public/models/villager-*.glb', {
  query: '?url&inline',
  import: 'default',
});

type Point = [number, number, number];
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Where a part's corners are in a frame, as the shader reads them. */
function corners(character: Character, name: PartName, frame: number): Point[] {
  const part = character.parts.find((p) => p.name === name);
  if (!part) throw new Error(`No part ${name}`);
  const { data, width } = part.texture.image as { data: Float32Array; width: number };
  const start = frame * part.rowsPerFrame * width * 4;
  return Array.from({ length: part.geometry.getAttribute('position').count }, (_, v) => {
    const o = start + v * 4;
    return [data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0];
  });
}

function bounds(points: Point[], axis: 0 | 1 | 2): { min: number; max: number } {
  const values = points.map((p) => p[axis]);
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** Every walking and standing frame with the arms in a grip. */
function heldFrames(grip: (typeof GRIPS)[number]): number[] {
  return Array.from({ length: GRIP_FRAMES }, (_, f) => GRIPS.indexOf(grip) * GRIP_FRAMES + f);
}

describe.each(CHARACTERS)('%s carrying', (name) => {
  let character: Character;
  beforeAll(async () => {
    // The loader names the browser's global.
    (globalThis as { self?: unknown }).self ??= globalThis;
    const file = await FILES[`../../public/models/${name}.glb`]?.();
    const buffer = await (await fetch(file ?? '')).arrayBuffer();
    character = bakeCharacter((await new GLTFLoader().parseAsync(buffer, '')) as GLTF);
  });

  it('starts each grip with the walk, in the same order', () => {
    expect(character.clips.walk.start).toBe(0);
    expect(character.clips.idle.start + character.clips.idle.frames).toBe(GRIP_FRAMES);
    expect(character.clips.sit.start).toBe(GRIPS.length * GRIP_FRAMES);
  });

  it('keeps a hand on the log in every step', () => {
    const middle = LOG.at.y + LOG.thickness / 2;
    for (const frame of heldFrames('log')) {
      const onIt = corners(character, 'skin', frame).filter(
        ([x, y, z]) => z > 0.1 && Math.hypot(x - LOG.at.x, y - middle) < LOG.thickness * 0.8,
      );
      expect(onIt.length, `frame ${frame}`).toBeGreaterThan(3);
    }
  });

  it('keeps both hands under the body in every step', () => {
    const body = (['shirt', 'fixed', 'skin'] as const).flatMap((part) =>
      corners(character, part, character.clips.carried.start),
    );
    for (const frame of heldFrames('body')) {
      const skin = corners(character, 'skin', frame);
      for (const side of [-1, 1]) {
        const hand = skin.filter(([x, y, z]) => x * side > 0.1 && z > 0.22 && y < 0.75);
        const gap = Math.min(
          ...hand.flatMap((h) => body.map((b) => Math.hypot(h[0] - b[0], h[1] - b[1], h[2] - b[2]))),
        );
        expect(gap, `frame ${frame}, side ${side}`).toBeLessThan(0.06);
      }
    }
  });

  it('lays a carried body across the arms, off the ground and in front of the chest', () => {
    const shirt = corners(character, 'shirt', character.clips.carried.start);
    const all = [...shirt, ...corners(character, 'fixed', character.clips.carried.start)];
    expect(bounds(all, 0).max - bounds(all, 0).min).toBeGreaterThan(0.6);
    expect(bounds(all, 1).min).toBeGreaterThan(0.3);
    expect(bounds(shirt, 2).min).toBeGreaterThan(0.05);
  });

  it('holds a baby in both arms in every step, in front of the chest', () => {
    const { cloth, skin } = createBundle();
    const lie = new Matrix4().makeRotationZ(CRADLE.tilt).setPosition(CRADLE.arms);
    const baby = [cloth, skin].flatMap((part) => {
      const at = part.clone().applyMatrix4(lie).getAttribute('position');
      return Array.from({ length: at.count }, (_, i): Point => [at.getX(i), at.getY(i), at.getZ(i)]);
    });
    for (const frame of heldFrames('baby')) {
      const arms = corners(character, 'skin', frame).filter(([, y, z]) => z > 0.12 && y < 0.8);
      for (const side of [-1, 1]) {
        const near = arms.filter(([x]) => x * side > 0.03).flatMap((h) => baby.map((b) => apart(h, b)));
        expect(Math.min(...near), `frame ${frame}, side ${side}`).toBeLessThan(0.06);
      }
      const shirt = corners(character, 'shirt', frame).filter(([x, y]) => Math.abs(x) < 0.08 && y > 0.5 && y < 0.8);
      expect(bounds(baby, 2).max, `frame ${frame}`).toBeGreaterThan(bounds(shirt, 2).max + 0.08);
    }
  });

  it('leaves the other poses as they were: a hold does not stay in the bones', () => {
    // Standing empty-handed, both hands hang by the thighs.
    const skin = corners(character, 'skin', character.clips.idle.start);
    for (const side of [-1, 1]) {
      const low = skin.filter(([x, y]) => x * side > 0.11 && y > 0.4 && y < 0.55);
      expect(low.length).toBeGreaterThan(3);
    }
    // Seated is baked after every hold; no hand is up at the shoulder.
    const seated = corners(character, 'skin', character.clips.sit.start);
    expect(seated.filter(([x, y]) => x < -0.15 && y > 0.8)).toEqual([]);
  });
});
