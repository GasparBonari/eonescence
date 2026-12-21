import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Fog,
  type DirectionalLight,
  type HemisphereLight,
  type LineSegments,
} from 'three';
import { MAP_HALF_SIZE, type Sky } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { useFrames } from './frameSource';
import { decorRng } from './util';
import { nextFloat } from '../sim/rng';

/** How each sky looks: light (share of the clear-day light), fog and sky colour, and rain. */
const MOODS: Record<Sky, { light: number; fog: string; rain: number }> = {
  clear: { light: 1, fog: '#d9d2b4', rain: 0 },
  clouds: { light: 0.7, fog: '#b9b8ad', rain: 0 },
  storm: { light: 0.45, fog: '#8e949a', rain: 1 },
  cold: { light: 0.8, fog: '#c9d6df', rain: 0 },
};
/** Raindrops drawn in a storm, as short streaks over the map. */
const DROPS = 900;
const RAIN_TOP = 18;
const FALL_PER_SECOND = 22;
/** Seconds to fade from one sky to the next. */
const FADE_SECONDS = 1.5;

/**
 * The sky as the villagers see it: the light dims under clouds and more in a
 * storm, with rain; a cold spell turns the haze pale blue. Reads the sky from
 * per-frame data and eases between moods.
 */
export function Weather({ seed }: { seed: string }) {
  const frames = useFrames();
  const reducedMotion = usePrefersReducedMotion();
  const rain = useRef<LineSegments>(null);
  const state = useRef({ light: 1, rain: 0, base: new Map<object, number>(), fog: new Color(MOODS.clear.fog) });
  const target = useMemo(() => new Color(), []);

  const geometry = useMemo(() => {
    const rng = decorRng(seed, 'rain');
    const positions = new Float32Array(DROPS * 6);
    for (let k = 0; k < DROPS; k++) {
      const x = (nextFloat(rng) * 2 - 1) * MAP_HALF_SIZE;
      const z = (nextFloat(rng) * 2 - 1) * MAP_HALF_SIZE;
      const y = nextFloat(rng) * RAIN_TOP;
      positions.set([x, y, z, x + 0.08, y + 0.6, z], k * 6);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(positions, 3));
    return g;
  }, [seed]);

  useFrame(({ scene }, delta) => {
    const sky = frames.works?.sky ?? 'clear';
    const mood = MOODS[sky];
    const s = state.current;
    const step = Math.min(1, Math.min(delta, 0.1) / FADE_SECONDS);
    s.light += (mood.light - s.light) * step;
    s.rain += (mood.rain - s.rain) * step;
    s.fog.lerp(target.set(mood.fog), step);

    if (scene.fog instanceof Fog) scene.fog.color.copy(s.fog);
    if (scene.background instanceof Color) scene.background.copy(s.fog);
    for (const child of scene.children) {
      const light = child as HemisphereLight | DirectionalLight;
      if (!('isHemisphereLight' in light) && !('isDirectionalLight' in light)) continue;
      if (!s.base.has(light)) s.base.set(light, light.intensity);
      light.intensity = (s.base.get(light) ?? 1) * s.light;
    }

    const lines = rain.current;
    if (!lines) return;
    lines.visible = s.rain > 0.02;
    if (!lines.visible) return;
    (lines.material as { opacity: number }).opacity = 0.45 * s.rain;
    if (reducedMotion || useAppStore.getState().paused) return;
    const positions = geometry.getAttribute('position') as BufferAttribute;
    const array = positions.array as Float32Array;
    const fall = Math.min(delta, 0.1) * FALL_PER_SECOND;
    for (let k = 0; k < DROPS; k++) {
      const o = k * 6;
      let y = (array[o + 1] ?? 0) - fall;
      if (y < 0) y += RAIN_TOP;
      array[o + 1] = y;
      array[o + 4] = y + 0.6;
    }
    positions.needsUpdate = true;
  });

  return (
    <lineSegments ref={rain} geometry={geometry} visible={false} frustumCulled={false}>
      <lineBasicMaterial color="#c8d4e0" transparent opacity={0} depthWrite={false} />
    </lineSegments>
  );
}
