import { useFrame } from '@react-three/fiber';
import { useCallback, useMemo, useRef } from 'react';
import { Color, Matrix4, type InstancedMesh, type MeshLambertMaterial } from 'three';
import { cellX, cellZ, FIELD_CAPACITY, nextFloat } from '../sim';
import { useFrames } from './frameSource';
import { useKit } from './kit';
import { KitInstances, setInstances } from './KitInstances';
import { TIMBER, WHEAT, WHEAT_DRY } from './palette';
import { decorRng, placement, type VillageProps } from './util';

const NOTHING = new Matrix4().makeScale(0, 0, 0);
/** Which of ten places in a field go bare first: spread over it, so that it thins out evenly. */
const BARE_ORDER = [3, 8, 0, 6, 2, 9, 5, 1, 7, 4];

/**
 * Fenced wheat fields. Ripe wheat stands in proportion to the grain left in
 * each field; harvested ground shows stubble. On tired soil less of it grows,
 * and bare earth shows. The wheat fades in a drought.
 */
export function Fields({ terrain, places, village, seed }: VillageProps & { seed: string }) {
  const frames = useFrames();
  const wheatMaterial = useRef<MeshLambertMaterial>(null);
  const wheatMeshes = useRef<InstancedMesh[]>([]);
  const shownGrain = useRef('');
  const wheatKit = useKit('wheat');
  const fenceKit = useKit('fence');
  const { tufts, stubble, fieldOf, fences } = useMemo(() => {
    // A tuft about 0.32 cells wide and 0.56 tall; a fence segment one cell long and 0.5 tall.
    const wide = 0.32 / Math.max(wheatKit.size.x, wheatKit.size.z);
    const tall = 0.56 / wheatKit.size.y;
    const fx = 1 / fenceKit.size.x;
    const fy = 0.5 / fenceKit.size.y;
    const rng = decorRng(seed, 'fields');
    const tufts: Matrix4[] = [];
    const stubble: Matrix4[] = [];
    const fieldOf: { field: number; index: number; count: number }[] = [];
    const fences: Matrix4[] = [];
    places.fields.forEach((f, field) => {
      const x0 = cellX(terrain, f.cell) - 0.5;
      const z0 = cellZ(terrain, f.cell) - 0.5;
      const first = tufts.length;
      for (let z = z0 + 0.25; z < z0 + f.depth; z += 0.5) {
        for (let x = x0 + 0.25; x < x0 + f.width; x += 0.5) {
          const s = 0.85 + nextFloat(rng) * 0.3;
          const tx = x + (nextFloat(rng) - 0.5) * 0.2;
          const tz = z + (nextFloat(rng) - 0.5) * 0.2;
          const ry = nextFloat(rng) * 3;
          tufts.push(placement(tx, 0, tz, ry, wide * s, tall * s, wide * s));
          stubble.push(placement(tx, 0, tz, ry, wide * s, 0.22 * tall * s, wide * s));
        }
      }
      for (let k = first; k < tufts.length; k++) fieldOf.push({ field, index: k - first, count: tufts.length - first });
      const x1 = x0 + f.width;
      const z1 = z0 + f.depth;
      for (let x = x0 + 0.5; x < x1; x += 1) for (const z of [z0, z1]) fences.push(placement(x, 0, z, 0, fx, fy, 0.5));
      for (let z = z0 + 0.5; z < z1; z += 1)
        for (const x of [x0, x1]) fences.push(placement(x, 0, z, Math.PI / 2, fx, fy, 0.5));
    });
    return { tufts, stubble, fieldOf, fences };
  }, [terrain, places, seed, wheatKit, fenceKit]);

  const applied = useRef(-1);
  // Ripe everywhere until the next frame says otherwise.
  const onWheatMesh = useCallback((index: number, mesh: InstancedMesh) => {
    wheatMeshes.current[index] = mesh;
    shownGrain.current = '';
  }, []);

  useFrame(() => {
    const { fields: grain, bears } = frames.works?.villages[village] ?? {};
    // In tenths, so that it isn't drawn again with every change.
    const grows = bears?.map((b) => Math.ceil(b * 10));
    const now = `${grain?.join()} ${grows?.join()}`;
    if (grain && grows && now !== shownGrain.current) {
      shownGrain.current = now;
      setInstances(wheatMeshes.current, fieldOf.length, (k) => {
        const { field, index, count } = fieldOf[k] ?? { field: 0, index: 0, count: 1 };
        if (BARE_ORDER[(index + Math.floor(index / 10)) % 10]! >= (grows[field] ?? 10)) return NOTHING;
        const ripe = index < Math.round((count * (grain[field] ?? 0)) / FIELD_CAPACITY);
        return (ripe ? tufts[k] : stubble[k]) as Matrix4;
      });
    }
    const level = frames.droughtLevel;
    if (!wheatMaterial.current || Math.abs(level - applied.current) < 0.01) return;
    applied.current = level;
    wheatMaterial.current.color.set(WHEAT).lerp(new Color(WHEAT_DRY), level);
  });

  return (
    <group>
      <KitInstances
        model="wheat"
        matrices={tufts}
        recolour={{ Yellow: WHEAT }}
        materialRef={(_, m) => {
          wheatMaterial.current = m;
          applied.current = -1;
        }}
        onMesh={onWheatMesh}
      />
      <KitInstances model="fence" matrices={fences} recolour={{ Brown: TIMBER }} />
    </group>
  );
}
