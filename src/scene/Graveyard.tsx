import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { ExtrudeGeometry, IcosahedronGeometry, Matrix4, Shape, type InstancedMesh } from 'three';
import { Cell, cellX, cellZ, GRID_SIZE, nextFloat, type Terrain } from '../sim';
import { useFrames } from './frameSource';
import { useKit } from './kit';
import { KitInstances, setInstances } from './KitInstances';
import { SOIL, STONE, TIMBER } from './palette';
import { snowy } from './season';
import { decorRng, placement } from './util';

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** A headstone with a rounded top, 0.3 wide and 0.46 tall, facing +z (south), toward the camera's starting side. */
function stoneGeometry(): ExtrudeGeometry {
  const shape = new Shape();
  shape.moveTo(-0.15, 0);
  shape.lineTo(0.15, 0);
  shape.lineTo(0.15, 0.3);
  shape.absarc(0, 0.31, 0.15, 0, Math.PI, false);
  shape.lineTo(-0.15, 0);
  return new ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: false, curveSegments: 5 });
}

/**
 * The village graveyard: a fenced plot with two paths, and a stone and a mound
 * for everyone buried there. Clicking a grave selects who lies in it: their hit
 * box is in Villagers.tsx. Reads the graves from per-frame data, so a new one
 * appears without React renders.
 */
export function Graveyard({ terrain, seed }: { terrain: Terrain; seed: string }) {
  const frames = useFrames();
  const fenceKit = useKit('fence');
  const stones = useRef<InstancedMesh>(null);
  const mounds = useRef<InstancedMesh>(null);
  const shown = useRef<string | null>(null);
  const { graves } = terrain.graveyard;
  const [stone, mound] = useMemo(() => [stoneGeometry(), new IcosahedronGeometry(1, 1)], []);

  const { fences, stoneAt, moundAt } = useMemo(() => {
    const { cell, width, depth } = terrain.graveyard;
    const fx = 1 / fenceKit.size.x;
    const fy = 0.5 / fenceKit.size.y;
    const [x0, z0] = [cellX(cell) - 0.5, cellZ(cell) - 0.5];
    const fences: Matrix4[] = [];
    for (let i = 0; i < width; i++)
      for (const z of [z0, z0 + depth]) fences.push(placement(x0 + i + 0.5, 0, z, 0, fx, fy, 0.5));
    for (let j = 0; j < depth; j++) {
      const z = z0 + j + 0.5;
      fences.push(placement(x0 + width, 0, z, Math.PI / 2, fx, fy, 0.5));
      // The paths come in from the west.
      if (terrain.cells[cell + j * GRID_SIZE] !== Cell.Path) fences.push(placement(x0, 0, z, Math.PI / 2, fx, fy, 0.5));
    }
    const rng = decorRng(seed, 'graves');
    const stoneAt: Matrix4[] = [];
    const moundAt: Matrix4[] = [];
    for (const { x, z } of graves) {
      const size = 0.9 + nextFloat(rng) * 0.25;
      // Set by hand: none stands quite straight.
      const lean = new Matrix4().makeRotationZ((nextFloat(rng) - 0.5) * 0.14);
      stoneAt.push(placement(x, 0, z - 0.42, (nextFloat(rng) - 0.5) * 0.16, size).multiply(lean));
      moundAt.push(placement(x, 0, z + 0.06, 0, 0.19, 0.06, 0.38));
    }
    return { fences, stoneAt, moundAt };
  }, [terrain, graves, seed, fenceKit]);

  // None until the first frame says which are filled.
  useLayoutEffect(() => {
    shown.current = null;
  }, [stoneAt]);

  useFrame(() => {
    if (!stones.current || !mounds.current) return;
    const key = frames.works?.graves.join() ?? '';
    if (key === shown.current) return;
    shown.current = key;
    const filled = new Set(frames.works?.graves);
    setInstances([stones.current], graves.length, (k) => (filled.has(k) ? stoneAt[k] : HIDDEN) as Matrix4);
    setInstances([mounds.current], graves.length, (k) => (filled.has(k) ? moundAt[k] : HIDDEN) as Matrix4);
  });

  return (
    <group>
      <KitInstances model="fence" matrices={fences} recolour={{ Brown: TIMBER }} />
      <instancedMesh
        ref={stones}
        args={[stone, undefined, graves.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
      >
        <meshLambertMaterial color={STONE} flatShading onBeforeCompile={snowy} />
      </instancedMesh>
      <instancedMesh ref={mounds} args={[mound, undefined, graves.length]} receiveShadow frustumCulled={false}>
        <meshLambertMaterial color={SOIL} flatShading onBeforeCompile={snowy} />
      </instancedMesh>
    </group>
  );
}
