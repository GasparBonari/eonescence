import { useFrame } from '@react-three/fiber';
import { useCallback, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  CanvasTexture,
  Matrix4,
  type Group,
  type InstancedMesh,
  type MeshBasicMaterial,
} from 'three';
import { cellX, cellZ, FIRE_WOOD_CAPACITY } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { useFrames } from './frameSource';
import { useKit } from './kit';
import { KitInstances, setInstances } from './KitInstances';
import { EMBER, FLAME, SOIL, STONE, WOOD } from './palette';
import { snowy } from './season';
import { placement, type VillageProps } from './util';

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
/** Branches drawn on the pile when it is full. */
const PILE = 10;
/** How far the glow on the ground reaches, in cells. It is only for looks: the warmth reaches FIRE_RADIUS. */
const GLOW = 3.2;
/**
 * Seconds the flames take to grow and to die down, and the embers to go cold.
 * Only for looks: the fire is often lit for a moment, when someone chilled
 * comes by, and flames that appear and vanish at once look like a lamp.
 */
const FLAMES_UP = 0.8;
const FLAMES_DOWN = 2.5;
const EMBERS_DOWN = 9;
const STONES = Array.from({ length: 8 }, (_, k) => (k / 8) * 2 * Math.PI);

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** A soft round glow, bright in the middle. */
function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255, 176, 74, 0.75)');
    g.addColorStop(0.45, 'rgba(255, 140, 50, 0.25)');
    g.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(canvas);
}

/**
 * The campfire beside the plaza: a ring of stones, a pile of branches that
 * grows and shrinks with the firewood really there, and flames with a glow on
 * the ground while it burns, which leave embers behind. No light source: each
 * one makes every surface dearer to draw.
 */
export function Campfire({ terrain, places, village }: VillageProps) {
  const frames = useFrames();
  const reducedMotion = usePrefersReducedMotion();
  const branch = useKit('log');
  const flames = useRef<Group>(null);
  const outer = useRef<Group>(null);
  const inner = useRef<Group>(null);
  const embers = useRef<MeshBasicMaterial>(null);
  const ground = useRef<MeshBasicMaterial>(null);
  /** How far the flames and the embers are up, 0–1. Null until the first frame, which shows the fire as it is. */
  const up = useRef<{ flames: number; embers: number } | null>(null);
  const pile = useRef<InstancedMesh[]>([]);
  const shown = useRef(-1);
  const glow = useMemo(() => glowTexture(), []);
  const x = cellX(terrain, places.campfire.cell);
  const z = cellZ(terrain, places.campfire.cell);

  const { branches, hidden, hearth } = useMemo(() => {
    const at = (px: number, py: number, pz: number, turn: number, length: number) =>
      placement(px, py, pz, turn, length / branch.size.x, 0.08 / branch.size.y, 0.08 / branch.size.z);
    // Beside the ring, four to a layer.
    const branches = Array.from({ length: PILE }, (_, k) =>
      at(x + 0.85, 0.01 + Math.floor(k / 4) * 0.08, z - 0.18 + (k % 4) * 0.11, k * 0.13, 0.5),
    );
    return {
      branches,
      hidden: branches.map(() => HIDDEN),
      hearth: [0, 1, 2].map((k) => at(x, 0.04 + k * 0.03, z, (k * Math.PI) / 3, 0.5)),
    };
  }, [x, z, branch]);
  const onPileMesh = useCallback((index: number, mesh: InstancedMesh) => {
    pile.current[index] = mesh;
    shown.current = -1;
  }, []);

  useFrame(({ clock }, delta) => {
    const fire = frames.works?.villages[village]?.campfire;
    if (!fire) return;
    const count = Math.min(PILE, Math.ceil((fire.wood / FIRE_WOOD_CAPACITY) * PILE));
    if (count !== shown.current) {
      shown.current = count;
      setInstances(pile.current, PILE, (k) => (k < count ? (branches[k] ?? HIDDEN) : HIDDEN));
    }
    // Paused, it stays as it was drawn last.
    if (up.current && useAppStore.getState().paused) return;
    const lit = fire.burning ? 1 : 0;
    const level = (up.current ??= { flames: lit, embers: lit });
    level.flames = clamp(level.flames + (lit ? delta / FLAMES_UP : -delta / FLAMES_DOWN));
    level.embers = clamp(level.embers + (lit ? delta / FLAMES_UP : -delta / EMBERS_DOWN));
    if (flames.current) flames.current.visible = level.embers > 0;
    if (level.embers === 0) return;
    // Slow at both ends, like something that catches and dies down.
    const size = level.flames * level.flames * (3 - 2 * level.flames);
    const t = reducedMotion ? 0 : clock.elapsedTime;
    const width = 0.45 + 0.55 * size;
    outer.current?.scale.set(width, size * (1 + Math.sin(t * 9) * 0.12 + Math.sin(t * 23) * 0.06), width);
    inner.current?.scale.set(width, size * (1 + Math.sin(t * 13 + 1) * 0.18), width);
    if (embers.current) embers.current.opacity = level.embers;
    if (ground.current) ground.current.opacity = 0.25 * level.embers + 0.75 * size;
  });

  return (
    <group>
      <group position={[x, 0, z]}>
        <mesh position-y={0.02} receiveShadow>
          <cylinderGeometry args={[0.42, 0.46, 0.03, 10]} />
          <meshLambertMaterial color={SOIL} />
        </mesh>
        {STONES.map((a) => (
          <mesh key={a} position={[Math.cos(a) * 0.44, 0.06, Math.sin(a) * 0.44]} rotation-y={a * 2} castShadow>
            <icosahedronGeometry args={[0.11, 0]} />
            <meshLambertMaterial color={STONE} flatShading onBeforeCompile={snowy} />
          </mesh>
        ))}
        <group ref={flames} visible={false}>
          <mesh position-y={0.07}>
            <cylinderGeometry args={[0.14, 0.24, 0.07, 7]} />
            <meshBasicMaterial ref={embers} color={EMBER} transparent />
          </mesh>
          {/* Each flame stands on its group's origin, so it flickers upwards from the ground. */}
          <group ref={outer} position-y={0.1}>
            <mesh position-y={0.375}>
              <coneGeometry args={[0.24, 0.75, 6]} />
              <meshBasicMaterial color={EMBER} transparent opacity={0.85} />
            </mesh>
          </group>
          <group ref={inner} position-y={0.1}>
            <mesh position-y={0.25}>
              <coneGeometry args={[0.15, 0.5, 5]} />
              <meshBasicMaterial color={FLAME} />
            </mesh>
          </group>
          <mesh rotation-x={-Math.PI / 2} position-y={0.06}>
            <planeGeometry args={[GLOW * 2, GLOW * 2]} />
            <meshBasicMaterial ref={ground} map={glow} transparent depthWrite={false} blending={AdditiveBlending} />
          </mesh>
        </group>
      </group>
      <KitInstances model="log" matrices={hearth} recolour={{ Wood: WOOD }} />
      <KitInstances model="log" matrices={hidden} recolour={{ Wood: WOOD }} onMesh={onPileMesh} />
    </group>
  );
}
