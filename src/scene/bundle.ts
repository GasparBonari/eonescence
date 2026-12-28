import { IcosahedronGeometry, LatheGeometry, SphereGeometry, Vector2, type BufferGeometry } from 'three';

/**
 * A baby, wrapped in cloth: there is no model of one. It lies along x, its head
 * at +x and its face up, and is about 0.4 long (in the villager models' units).
 */
export interface Bundle {
  cloth: BufferGeometry;
  skin: BufferGeometry;
  hair: BufferGeometry;
}

/** Half the outline of the cloth from the feet to the neck: how far along, and how thick there. */
const OUTLINE: [along: number, thick: number][] = [
  [-0.2, 0],
  [-0.18, 0.035],
  [-0.07, 0.068],
  [0.04, 0.075],
  [0.105, 0.052],
  [0.125, 0],
];
const SIDES = 7;
const HEAD = { at: 0.155, radius: 0.063 };

export function createBundle(): Bundle {
  // Turned round the y axis, then laid down along x.
  const cloth = new LatheGeometry(
    OUTLINE.map(([along, thick]) => new Vector2(thick, along)),
    SIDES,
  ).rotateZ(-Math.PI / 2);
  const skin = new IcosahedronGeometry(HEAD.radius, 1).translate(HEAD.at, 0.015, 0);
  // A cap over the crown, a little further back than the face.
  const hair = new SphereGeometry(HEAD.radius * 1.08, SIDES, 3, 0, Math.PI * 2, 0, 1.25)
    .rotateZ(-Math.PI / 2 - 0.35)
    .translate(HEAD.at, 0.015, 0);
  return { cloth, skin, hair };
}
