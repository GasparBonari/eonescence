import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import { cellI, cellJ, PART_SIZE, type Terrain } from '../sim';
import { deriveRng, type RngState } from '../sim/rng';

/** Seeded stream for decoration, separate from the simulation's streams. */
export function decorRng(seed: string, name: string): RngState {
  return deriveRng(seed, `decor/${name}`);
}

const position = new Vector3();
const quaternion = new Quaternion();
const scale = new Vector3();
const axisY = new Vector3(0, 1, 0);

/** Matrix for a translation, rotation about Y and scale. */
export function placement(x: number, y: number, z: number, rotationY = 0, sx = 1, sy = sx, sz = sx): Matrix4 {
  position.set(x, y, z);
  quaternion.setFromAxisAngle(axisY, rotationY);
  scale.set(sx, sy, sz);
  return new Matrix4().compose(position, quaternion, scale);
}

export function lerpColour(a: string, b: string, t: number, out = new Color()): Color {
  return out.set(a).lerp(new Color(b), t);
}

/** Woods go on this far beyond the map, to hide its edge. */
export const BELT = 14;

/** The bridge of every part of the land, the village's first. */
export function bridgesOf(terrain: Terrain): number[][] {
  return [terrain.bridge, ...terrain.wilds.map((w) => w.bridge)];
}

/** The middle of the part of the land the village stands in. */
export function homeCentre({ size, plaza }: Terrain): { x: number; z: number } {
  const middle = (at: number) => (Math.floor(at / PART_SIZE) + 0.5) * PART_SIZE - size / 2;
  return { x: middle(cellI({ size }, plaza)), z: middle(cellJ({ size }, plaza)) };
}
