import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { addCopy, copiesOf, perCopy, showCopies, START_ROOM } from './copies';

const at = (x: number) => new Matrix4().makeTranslation(x, 0, 0);

function twoParts() {
  const meshes = [0, 1].map(() => new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), START_ROOM));
  meshes[0]!.instanceColor = perCopy(3);
  const frames = perCopy(3);
  for (const mesh of meshes) mesh.geometry.setAttribute('vatFrame', frames);
  return copiesOf<string>(meshes);
}

describe('copies with room to spare', () => {
  it('draws only the copies laid out, by all parts from one buffer', () => {
    const copies = twoParts();
    expect(copies.meshes.map((m) => m.count)).toEqual([0, 0]);
    expect([addCopy(copies, at(3)), addCopy(copies, at(4))]).toEqual([0, 1]);
    showCopies(copies);
    expect(copies.meshes.map((m) => m.count)).toEqual([2, 2]);
    const found = new Matrix4();
    copies.meshes[1]!.getMatrixAt(1, found);
    expect(found).toEqual(at(4));
  });

  it('makes room when it runs out, keeping its meshes, places, colours and frames', () => {
    const copies = twoParts();
    const meshes = [...copies.meshes];
    for (let k = 0; k < START_ROOM; k++) addCopy(copies, at(k));
    const [first, second] = copies.meshes as [InstancedMesh, InstancedMesh];
    first.setColorAt(5, new Color('red'));
    first.geometry.getAttribute('vatFrame').setXYZ(7, 1, 2, 3);

    expect(addCopy(copies, at(100))).toBe(START_ROOM);
    showCopies(copies);
    expect(copies.meshes).toEqual(meshes);
    expect(second.count).toBe(START_ROOM + 1);
    const found = new Matrix4();
    for (const [place, x] of [
      [0, 0],
      [63, 63],
      [64, 100],
    ] as const) {
      second.getMatrixAt(place, found);
      expect(found, `place ${place}`).toEqual(at(x));
    }
    const colour = new Color();
    first.getColorAt(5, colour);
    expect(colour).toEqual(new Color('red'));
    // Still one buffer for both parts, with room for all of them.
    expect(first.geometry.getAttribute('vatFrame')).toBe(second.geometry.getAttribute('vatFrame'));
    expect(first.geometry.getAttribute('vatFrame').count).toBe(START_ROOM * 2);
    expect(first.geometry.getAttribute('vatFrame').getZ(7)).toBe(3);
    expect(first.instanceMatrix).toBe(second.instanceMatrix);
  });
});
