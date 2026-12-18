import { MAP_HALF_SIZE } from '../sim/constants';
import { GRASS } from './palette';

/** Placeholder ground. Milestone 1 replaces it with Riverbend's terrain, river and bridge. */
export function Ground() {
  const size = MAP_HALF_SIZE * 2;
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[size, size]} />
      <meshStandardMaterial color={GRASS} roughness={1} />
    </mesh>
  );
}
