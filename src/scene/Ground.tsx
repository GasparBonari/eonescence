import { GRASS } from './palette';

/** Placeholder ground. Milestone 1 replaces it with Riverbend's terrain, river and bridge. */
export function Ground({ size }: { size: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[size, size]} />
      <meshLambertMaterial color={GRASS} />
    </mesh>
  );
}
