import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry } from 'three';
import type { Terrain as Land } from '../sim';
import { useFrames } from './frameSource';
import { layLand, relayLand } from './land';
import { seasonLook, SNOW } from './season';

/** The ground is drawn after everything solid on it, so the GPU skips the ground that is hidden. */
const DRAW_LAST = 1;

/**
 * Faceted ground: two triangles per cell, flat-shaded, coloured by cell type,
 * with the rivers cut into it (river.ts) and land around the map (land.ts).
 * `cells` are the land as it is now. Drought blends every vertex colour toward
 * its dry variant; the season tints the grass, and snow settles on the ground.
 */
export function Terrain({ terrain, cells, seed }: { terrain: Land; cells: Uint8Array; seed: string }) {
  const frames = useFrames();
  const applied = useRef(-1);
  const appliedSeason = useRef('');

  const { geometry, land } = useMemo(() => {
    const land = layLand(terrain, terrain.cells, seed);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(land.ground.positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(land.ground.wet), 3));
    return { geometry, land };
  }, [terrain, seed]);

  // Into the same buffers: a new geometry of the whole land would take some ten frames.
  useLayoutEffect(() => {
    if (relayLand(land, cells) === 0) return;
    const position = geometry.getAttribute('position') as BufferAttribute;
    position.copyArray(land.ground.positions).needsUpdate = true;
    applied.current = -1;
  }, [geometry, land, cells]);

  useFrame(() => {
    const level = frames.droughtLevel;
    const season = seasonLook(frames.works?.yearDay ?? 0, frames.works?.thaw);
    if (Math.abs(level - applied.current) < 0.01 && season.key === appliedSeason.current) return;
    applied.current = level;
    appliedSeason.current = season.key;
    const colour = geometry.getAttribute('color') as BufferAttribute;
    const out = colour.array as Float32Array;
    const tint = season.grass.toArray();
    const snow = SNOW.toArray();
    const { ground } = land;
    const { wet, dry } = ground;
    for (let v = 0; v < ground.tint.length; v++) {
      const grass = ground.tint[v] ?? 0;
      const white = season.snow * (ground.snow[v] ?? 0);
      for (let c = 0; c < 3; c++) {
        const k = v * 3 + c;
        const bare = ((wet[k] ?? 0) + ((dry[k] ?? 0) - (wet[k] ?? 0)) * level) * (1 + ((tint[c] ?? 1) - 1) * grass);
        out[k] = bare + ((snow[c] ?? 1) - bare) * white;
      }
    }
    colour.needsUpdate = true;
  });

  return (
    <mesh geometry={geometry} renderOrder={DRAW_LAST} receiveShadow>
      <meshLambertMaterial vertexColors flatShading />
    </mesh>
  );
}
