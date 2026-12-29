import type { Ref } from 'react';
import { BoxGeometry, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry, type Group } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MOSS, STONE, WEATHERED } from './palette';
import { snowy } from './season';

/** Size, middle and turn of each piece, in cells and radians. */
type Piece = [size: [number, number, number], at: [number, number, number], turn?: [number, number, number]];

/** What is left of the walls: broken off at different heights, with the doorway open to the south. */
const WALLS: Piece[] = [
  [
    [0.16, 0.62, 0.7],
    [-0.82, 0.31, -0.5],
  ],
  [
    [0.16, 0.3, 0.8],
    [-0.82, 0.15, 0.3],
  ],
  [
    [0.9, 0.46, 0.16],
    [-0.35, 0.23, -0.82],
  ],
  [
    [0.55, 0.2, 0.16],
    [0.5, 0.1, -0.82],
  ],
  [
    [0.16, 0.36, 0.95],
    [0.82, 0.18, 0.2],
  ],
  [
    [0.5, 0.24, 0.16],
    [-0.6, 0.12, 0.82],
  ],
];
/** Beams of the roof, fallen in: some lean on a wall. */
const BEAMS: Piece[] = [
  [
    [1.5, 0.1, 0.12],
    [-0.05, 0.3, -0.35],
    [0, 0.35, 0.32],
  ],
  [
    [1.3, 0.1, 0.12],
    [0.1, 0.09, 0.15],
    [0, -0.6, 0],
  ],
  [
    [1.1, 0.1, 0.1],
    [0.3, 0.22, 0.05],
    [0.1, 1.2, -0.28],
  ],
  [
    [0.12, 0.85, 0.12],
    [0.78, 0.42, -0.78],
    [0.1, 0, 0.12],
  ],
];
const GREEN: Piece[] = [
  [
    [0.5, 0.12, 0.4],
    [-0.5, 0.05, 0.45],
    [0, 0.4, 0],
  ],
  [
    [0.35, 0.16, 0.3],
    [0.55, 0.06, -0.5],
    [0, 0.9, 0],
  ],
  [
    [0.3, 0.05, 0.18],
    [-0.35, 0.47, -0.82],
  ],
  [
    [0.18, 0.05, 0.4],
    [0.82, 0.37, 0.3],
  ],
];

function merged(pieces: Piece[]): BufferGeometry {
  return mergeGeometries(
    pieces.map(([size, at, turn = [0, 0, 0]]) =>
      new BoxGeometry(...size).applyMatrix4(
        new Matrix4().compose(
          new Vector3(...at),
          new Quaternion().setFromEuler(new Euler(...turn)),
          new Vector3(1, 1, 1),
        ),
      ),
    ),
  );
}

/** Every ruin is drawn from the same three. */
const PARTS = [
  { colour: STONE, geometry: merged(WALLS) },
  { colour: WEATHERED, geometry: merged(BEAMS) },
  { colour: MOSS, geometry: merged(GREEN) },
];

/** What is left of a building on a 2×2 plot, around its middle. Hidden until its owner shows it. */
export function Ruin({ ref }: { ref: Ref<Group> }) {
  return (
    <group ref={ref} visible={false}>
      {PARTS.map(({ colour, geometry }) => (
        <mesh key={colour} geometry={geometry} castShadow receiveShadow>
          <meshLambertMaterial color={colour} flatShading onBeforeCompile={snowy} />
        </mesh>
      ))}
    </group>
  );
}
