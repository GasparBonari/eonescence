import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';

/**
 * How villagers carry things. The models have no carrying animation, so when a
 * character is baked (characters.ts) its arms are bent to hold the load in every
 * walking and standing frame, and the dead get one limp pose, lying across a
 * neighbour's arms.
 *
 * Places are in the baked model's space: feet at y = 0, 1.1 tall, facing +z,
 * the left side at +x. The chest hardly moves in a stride (under 0.01), so a
 * load stays put while its bearer walks and the hands stay on it.
 */

/** What the arms hold: nothing, a log on the shoulder, a body, or a baby. */
export const GRIPS = ['none', 'log', 'body', 'baby'] as const;
export type Grip = (typeof GRIPS)[number];

/** A log lies along the right shoulder: the middle of its underside, its length and thickness, and how far its front dips. */
export const LOG = { at: new Vector3(-0.14, 0.885, 0.04), length: 0.85, thickness: 0.12, dip: 0.08 };

interface Hand {
  side: 'L' | 'R';
  at: Vector3;
  /** Which ways the elbow and the fingers point. */
  elbow: Vector3;
  fingers: Vector3;
}

const HANDS: Record<Grip, Hand[]> = {
  none: [],
  // Round the outside of the log, in front of the shoulder.
  log: [
    {
      side: 'R',
      at: new Vector3(-0.2, 0.84, 0.19),
      elbow: new Vector3(-0.4, -1, 0.2),
      fingers: new Vector3(0.1, 1, 0.3),
    },
  ],
  // One arm under the shoulders, one under the knees.
  body: [
    {
      side: 'L',
      at: new Vector3(0.2, 0.6, 0.25),
      elbow: new Vector3(0.6, -1, -0.3),
      fingers: new Vector3(0, 0.7, 1),
    },
    {
      side: 'R',
      at: new Vector3(-0.22, 0.64, 0.25),
      elbow: new Vector3(-0.6, -1, -0.3),
      fingers: new Vector3(0, 0.7, 1),
    },
  ],
  // The left forearm runs under it from its head to its feet, the right hand holds it from the front.
  baby: [
    {
      side: 'L',
      at: new Vector3(-0.02, 0.57, 0.25),
      elbow: new Vector3(1, -0.7, 0.1),
      fingers: new Vector3(-1, 0, 0.1),
    },
    {
      side: 'R',
      at: new Vector3(-0.13, 0.6, 0.27),
      elbow: new Vector3(-0.9, -0.8, 0),
      fingers: new Vector3(1, 0.3, 0.3),
    },
  ],
};

/** Where the middle of a baby is: in the crook of the left arm, or in the lap of someone sitting. */
export const CRADLE = { arms: new Vector3(0.03, 0.66, 0.21), lap: new Vector3(0.03, 0.47, 0.2), tilt: 0.3 };

/** Where the hips of a carried body are. */
export const CARRIED_HIPS = new Vector3(-0.08, 0.7, 0.24);
/** Lying face up across the arms: the head to the bearer's left (+x), the face up. */
const LYING = new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0));

const from = new Vector3();
const here = new Vector3();
const swing = new Quaternion();
const turned = new Quaternion();
const matrix = new Matrix4();

function bone(root: Object3D, name: string): Object3D {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`The villager model has no bone ${name}`);
  return found;
}

const placeOf = (o: Object3D) => new Vector3().setFromMatrixPosition(o.matrixWorld);

/** Turns a bone by a rotation given in the world. */
function turnBone(b: Object3D, by: Quaternion): void {
  b.getWorldQuaternion(turned).premultiply(by);
  b.parent?.getWorldQuaternion(swing);
  b.quaternion.copy(swing.invert().multiply(turned));
  b.updateMatrixWorld(true);
}

/** Turns a bone so that `tip`, a point that moves with it, lies in direction `to` from it. */
function aim(b: Object3D, tip: Vector3, to: Vector3): void {
  from.copy(tip).sub(here.setFromMatrixPosition(b.matrixWorld)).normalize();
  turnBone(b, new Quaternion().setFromUnitVectors(from, to.clone().normalize()));
}

/** Bends an arm at the elbow so the wrist is at `target` (in the world), or as near as it reaches. */
function reach(root: Object3D, side: 'L' | 'R', target: Vector3, elbow: Vector3, fingers: Vector3): void {
  const upper = bone(root, `UpperArm${side}`);
  const lower = bone(root, `LowerArm${side}`);
  const palm = bone(root, `Palm${side}`);
  const shoulder = placeOf(upper);
  const a = shoulder.distanceTo(placeOf(lower));
  const b = placeOf(lower).distanceTo(placeOf(palm));
  const to = target.clone().sub(shoulder);
  const d = Math.min(Math.max(to.length(), Math.abs(a - b) * 1.01), (a + b) * 0.999);
  to.normalize();
  const cos = Math.min(Math.max((a * a + d * d - b * b) / (2 * a * d), -1), 1);
  const out = elbow.clone().addScaledVector(to, -elbow.dot(to)).normalize();
  aim(
    upper,
    placeOf(lower),
    to
      .clone()
      .multiplyScalar(cos)
      .addScaledVector(out, Math.sqrt(1 - cos * cos)),
  );
  aim(lower, placeOf(palm), target.clone().sub(placeOf(lower)));
  aim(palm, placeOf(bone(root, `MiddleHand${side}`)), fingers);
}

/** Puts the hands where they hold the load. `toWorld` takes the baked model's space to the loaded model's. */
export function hold(root: Object3D, grip: Grip, toWorld: Matrix4): void {
  for (const { side, at, elbow, fingers } of HANDS[grip])
    reach(root, side, at.clone().applyMatrix4(toWorld), elbow, fingers);
}

/**
 * Bends a standing villager into the limp pose of a carried body, and returns
 * the matrix that lays it across its bearer's arms, in the baked model's space.
 * Directions here are the standing model's: what faces forward ends up on top.
 */
export function goLimp(root: Object3D, toWorld: Matrix4): Matrix4 {
  const hips = bone(root, 'Hips');
  // The hips sag between the two arms, so the back and the thighs rise from them.
  aim(hips, placeOf(bone(root, 'Neck')), new Vector3(0, 1, 0.2));
  turnBone(bone(root, 'Neck'), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.6));
  for (const [side, x] of [
    ['L', 0.06],
    ['R', -0.06],
  ] as const) {
    const thigh = bone(root, `UpperLeg${side}`);
    const shin = bone(root, `LowerLeg${side}`);
    const foot = bone(root, `Foot${side}`);
    // The feet are not joined to the legs in these models: keep each at the end of its shin.
    const joined = shin.matrixWorld.clone().invert().multiply(foot.matrixWorld);
    aim(thigh, placeOf(shin), new Vector3(x, -1, 0.45));
    aim(shin, new Vector3().setFromMatrixPosition(joined).applyMatrix4(shin.matrixWorld), new Vector3(x, -0.45, -1));
    matrix.multiplyMatrices(shin.matrixWorld, joined);
    if (foot.parent) matrix.premultiply(foot.parent.matrixWorld.clone().invert());
    matrix.decompose(foot.position, foot.quaternion, foot.scale);
    foot.updateMatrixWorld(true);
  }
  const middle = placeOf(hips).applyMatrix4(toWorld.clone().invert());
  // One hand on the belly, the other arm hanging.
  reach(
    root,
    'R',
    middle
      .clone()
      .add(new Vector3(-0.03, 0.14, 0.1))
      .applyMatrix4(toWorld),
    new Vector3(-1, -0.2, -0.3),
    new Vector3(0.8, -0.5, -0.1),
  );
  aim(bone(root, 'UpperArmL'), placeOf(bone(root, 'LowerArmL')), new Vector3(0.35, -0.2, -1));
  aim(bone(root, 'LowerArmL'), placeOf(bone(root, 'PalmL')), new Vector3(0.05, 0.1, -1));

  return new Matrix4()
    .makeTranslation(CARRIED_HIPS)
    .multiply(LYING)
    .multiply(new Matrix4().makeTranslation(middle.negate()));
}
