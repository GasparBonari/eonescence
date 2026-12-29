import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type Material,
  type Mesh,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Terrain } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { useFrames } from './frameSource';
import { FOAM, ICE, WATER, WATER_SHALLOW } from './palette';
import { BED_DEPTH, OUTER, riversOf, shoreAt, SURFACE_Y, type River } from './river';
import { snowUniform } from './season';

/** Where the ribbon's columns lie, as shares of the way from the middle to its edge. */
const COLUMNS = [-1, -0.82, -0.55, -0.25, 0, 0.25, 0.55, 0.82, 1];
/** The ribbon reaches this far under the bank, so the bank cuts the shoreline. */
const UNDER_BANK = 0.35;
/** A drought sinks the water by this much, just below the bed. */
const DROUGHT_DROP = BED_DEPTH + 0.02;

/** A ribbon of water along each river of a map `size` cells wide. `river` per vertex: distance from the bank (negative in the water), cells along it, cells across. */
function ribbons(courses: River[], size: number): BufferGeometry {
  const rows: number[] = [];
  const end = size / 2 + OUTER;
  for (let z = -end; z < end; z += Math.abs(z) < size / 2 + 20 ? 0.5 : 4) rows.push(z);
  rows.push(end);
  const positions: number[] = [];
  const along: number[] = [];
  const index: number[] = [];
  courses.forEach((river, n) => {
    const first = n * rows.length * COLUMNS.length;
    let length = 0;
    rows.forEach((z, r) => {
      const x = river.centre(z);
      const before = rows[r - 1];
      if (before !== undefined) length += Math.hypot(x - river.centre(before), z - before);
      const width = river.halfWidth(z) + UNDER_BANK;
      COLUMNS.forEach((share, c) => {
        const across = share * width;
        positions.push(x + across, 0, z);
        along.push(river.distance(x + across, z), length, across);
        if (r === 0 || c === 0) return;
        const v = first + r * COLUMNS.length + c;
        const up = v - COLUMNS.length;
        // Alternate the diagonal, so the facets don't all lean one way.
        if ((r + c) % 2) index.push(up - 1, v - 1, up, up, v - 1, v);
        else index.push(up - 1, v - 1, v, up - 1, v, up);
      });
    });
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('river', new BufferAttribute(new Float32Array(along), 3));
  geometry.setIndex(index);
  return geometry;
}

interface WaterUniforms {
  uTime: { value: number };
  /** Cells between the bank and the water's edge: 0, more as a drought sinks the water. */
  uShore: { value: number };
}

/**
 * `onBeforeCompile` for the water: shallow to deep, foam where it meets the bank, lines of current, and ice at the
 * edges in winter. The values that change every frame are kept in the material's `userData.water`.
 */
function paintWater(this: Material, shader: WebGLProgramParametersWithUniforms): void {
  const uniforms: WaterUniforms = (this.userData.water ??= { uTime: { value: 0 }, uShore: { value: 0 } });
  Object.assign(shader.uniforms, uniforms, {
    uSnow: snowUniform,
    uShallow: { value: new Color(WATER_SHALLOW) },
    uFoam: { value: new Color(FOAM) },
    uIce: { value: new Color(ICE) },
  });
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
attribute vec3 river;
varying vec3 vRiver;
uniform float uTime;`,
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vRiver = river;
// Every point bobs in its own time, still at the banks: flat shading turns that into glinting facets.
float own = fract(sin(dot(river.yz, vec2(12.99, 78.23))) * 43758.5453) * 6.28;
transformed.y += smoothstep(0.0, 0.7, -river.x) * 0.045 * (sin(uTime * 1.4 + own) + 0.5 * sin(river.y * 1.3 - uTime * 1.6));`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vRiver;
uniform float uTime;
uniform float uShore;
uniform float uSnow;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uIce;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{
  // Cells from the water's edge; the current drifts along the river.
  float inside = -vRiver.x - uShore;
  float flow = vRiver.y - uTime;
  float sway = noise(vec2(vRiver.z * 0.9, flow * 0.35));
  float deep = smoothstep(0.05, 1.05, inside + (sway - 0.5) * 0.35);
  diffuseColor.rgb = mix(uShallow, diffuseColor.rgb, deep);
  // Current: short soft streaks in lanes along the river, each lane at its own pace.
  float lane = vRiver.z * 3.6 + sin(vRiver.y * 0.7) * 0.35 + 50.0;
  float pace = hash(vec2(floor(lane), 1.0));
  float run = (vRiver.y - uTime * (0.8 + 0.6 * pace)) * 0.4 + pace * 17.0;
  float pick = hash(vec2(floor(lane), floor(run)));
  vec2 streak = vec2((fract(lane) - 0.5) / 0.13, (fract(run) - 0.5) / (0.14 + 0.3 * fract(pick * 7.0)));
  float line = step(0.6, pick) * (1.0 - smoothstep(0.5, 1.0, length(streak))) * smoothstep(0.2, 0.45, inside);
  // Foam: a wavering edge on the bank, and a broken line a little further out.
  float lap = noise(vec2(vRiver.y * 1.7 + sign(vRiver.z) * 20.0, uTime * 0.35));
  float reach = 0.01 + 0.13 * lap * lap;
  float edge = 1.0 - smoothstep(reach, reach + 0.025, inside);
  float second = 1.0 - smoothstep(0.012, 0.03, abs(inside - 0.14 - lap * 0.16));
  second *= smoothstep(0.42, 0.6, noise(vec2(flow * 0.9 + sign(vRiver.z) * 9.0, 2.0)));
  float foam = max(max(edge * 0.9, second * 0.6), line * 0.45);
  // Winter: ice grows in from the banks.
  float ice = uSnow * (1.0 - smoothstep(0.0, 0.06, inside - 0.22 - 0.4 * noise(vec2(vRiver.y * 1.3 + sign(vRiver.z) * 30.0, 5.0))));
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, uFoam, foam), uIce, ice);
  diffuseColor.a *= max(max(mix(0.62, 0.94, deep), foam), ice);
}`,
    );
}

/** The rivers' water. In a drought it sinks, so they narrow until only their beds are left. */
export function Water({ terrain, seed }: { terrain: Terrain; seed: string }) {
  const frames = useFrames();
  const surface = useRef<Mesh>(null);
  const reducedMotion = usePrefersReducedMotion();
  const geometry = useMemo(() => ribbons(riversOf(terrain, seed).courses, terrain.size), [terrain, seed]);

  useFrame((_, delta) => {
    const drop = frames.droughtLevel * DROUGHT_DROP;
    if (!surface.current) return;
    const uniforms = (surface.current.material as Material).userData.water as WaterUniforms | undefined;
    if (uniforms) {
      uniforms.uShore.value = shoreAt(drop);
      if (!reducedMotion && !useAppStore.getState().paused) uniforms.uTime.value += Math.min(delta, 0.1);
    }
    surface.current.position.y = SURFACE_Y - drop;
    surface.current.visible = frames.droughtLevel < 0.98;
  });

  return (
    <mesh ref={surface} geometry={geometry} position-y={SURFACE_Y} receiveShadow frustumCulled={false}>
      <meshStandardMaterial color={WATER} transparent flatShading roughness={0.35} onBeforeCompile={paintWater} />
    </mesh>
  );
}
