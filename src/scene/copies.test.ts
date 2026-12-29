import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshBasicMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { addCopy, copiesOf, perCopy, setCopies, showCopies, START_ROOM } from './copies';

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

describe('copies that stay where they are', () => {
  it('are drawn by the same mesh however many they are, with new buffers only when there is no room', () => {
    const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 0);
    const look = (k: number) => {
      const [matrix, colour] = [new Matrix4(), new Color()];
      mesh.getMatrixAt(k, matrix);
      mesh.getColorAt(k, colour);
      return { matrix, colour };
    };
    setCopies(mesh, [at(1), at(2), at(3)], ['red', 'red', 'red']);
    const room = mesh.instanceMatrix;
    setCopies(mesh, [at(5), at(6)], ['blue', 'lime']);
    expect([mesh.count, mesh.instanceMatrix]).toEqual([2, room]);
    expect(look(1)).toEqual({ matrix: at(6), colour: new Color('lime') });
    // Whatever was cut away no longer counts, or it would be pointed at and drawn from afar.
    expect(mesh.boundingSphere?.center.x).toBeCloseTo(5.5);

    setCopies(mesh, [at(1), at(2), at(3), at(4)], ['red', 'red', 'red', 'blue']);
    expect(mesh.count).toBe(4);
    expect(mesh.instanceMatrix).not.toBe(room);
    expect(look(3)).toEqual({ matrix: at(4), colour: new Color('blue') });
  });
});
