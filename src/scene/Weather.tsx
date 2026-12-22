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
  type Points,
} from 'three';
import { MAP_HALF_SIZE, type Sky } from '../sim';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { useFrames } from './frameSource';
import { seasonLook, snowUniform } from './season';
import { decorRng } from './util';
import { nextFloat } from '../sim/rng';

/** How each sky looks: light (share of the clear-day light), fog and sky colour (a clear sky takes the season's), and rain. */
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
const SNOW_FALL_PER_SECOND = 2.6;
/** Snow falls lightly in a winter cold spell, in full in a snowstorm. */
const COLD_SPELL_SNOW = 0.5;
/** Seconds to fade from one sky to the next. */
const FADE_SECONDS = 1.5;

/**
 * The sky as the villagers see it: the light dims under clouds and more in a
 * storm, with rain; a cold spell turns the haze pale blue. The season sets the
 * sunlight, the haze of a clear sky and the snow on the ground, and in winter
 * snow falls instead of rain. Reads the sky from per-frame data and eases
 * between moods.
 */
export function Weather({ seed }: { seed: string }) {
  const frames = useFrames();
  const reducedMotion = usePrefersReducedMotion();
  const rain = useRef<LineSegments>(null);
  const snow = useRef<Points>(null);
  const state = useRef({
    light: 1,
    rain: 0,
    snowfall: 0,
    base: new Map<object, number>(),
    fog: new Color(MOODS.clear.fog),
  });
  const target = useMemo(() => new Color(), []);

  const { geometry, flakes } = useMemo(() => {
    const rng = decorRng(seed, 'rain');
    const positions = new Float32Array(DROPS * 6);
    const flakePositions = new Float32Array(DROPS * 3);
    for (let k = 0; k < DROPS; k++) {
      const x = (nextFloat(rng) * 2 - 1) * MAP_HALF_SIZE;
      const z = (nextFloat(rng) * 2 - 1) * MAP_HALF_SIZE;
      const y = nextFloat(rng) * RAIN_TOP;
      positions.set([x, y, z, x + 0.08, y + 0.6, z], k * 6);
      flakePositions.set([x, y, z], k * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(positions, 3));
    const flakes = new BufferGeometry();
    flakes.setAttribute('position', new BufferAttribute(flakePositions, 3));
    return { geometry: g, flakes };
  }, [seed]);

  useFrame(({ scene }, delta) => {
    const sky = frames.works?.sky ?? 'clear';
    const mood = MOODS[sky];
    const s = state.current;
    const step = Math.min(1, Math.min(delta, 0.1) / FADE_SECONDS);
    const season = seasonLook(frames.works?.yearDay ?? 0, frames.works?.thaw);
    const winter = frames.works?.winter ?? false;
    snowUniform.value = season.snow;
    s.light += (mood.light * season.light - s.light) * step;
    s.rain += ((winter ? 0 : mood.rain) - s.rain) * step;
    s.snowfall += ((winter ? (sky === 'cold' ? COLD_SPELL_SNOW : mood.rain) : 0) - s.snowfall) * step;
    s.fog.lerp(sky === 'clear' ? season.haze : target.set(mood.fog), step);

    if (scene.fog instanceof Fog) scene.fog.color.copy(s.fog);
    if (scene.background instanceof Color) scene.background.copy(s.fog);
    for (const child of scene.children) {
      const light = child as HemisphereLight | DirectionalLight;
      if (!('isHemisphereLight' in light) && !('isDirectionalLight' in light)) continue;
      if (!s.base.has(light)) s.base.set(light, light.intensity);
      light.intensity = (s.base.get(light) ?? 1) * s.light;
      if ('isDirectionalLight' in light) light.color.copy(season.sun);
    }

    const lines = rain.current;
    const points = snow.current;
    if (!lines || !points) return;
    lines.visible = s.rain > 0.02;
    points.visible = s.snowfall > 0.02;
    (lines.material as { opacity: number }).opacity = 0.45 * s.rain;
    (points.material as { opacity: number }).opacity = 0.9 * s.snowfall;
    if (reducedMotion || useAppStore.getState().paused) return;
    const seconds = Math.min(delta, 0.1);
    if (lines.visible) fall(geometry, seconds * FALL_PER_SECOND, 6, 0.6);
    if (points.visible) fall(flakes, seconds * SNOW_FALL_PER_SECOND, 3);
  });

  return (
    <>
      <lineSegments ref={rain} geometry={geometry} visible={false} frustumCulled={false}>
        <lineBasicMaterial color="#c8d4e0" transparent opacity={0} depthWrite={false} />
      </lineSegments>
      <points ref={snow} geometry={flakes} visible={false} frustumCulled={false}>
        <pointsMaterial color="#ffffff" size={0.24} transparent opacity={0} depthWrite={false} />
      </points>
    </>
  );
}

/** Moves every drop down, back to the top once it lands. `tail`: height of the streak's second point, if it has one. */
function fall(geometry: BufferGeometry, distance: number, stride: number, tail?: number): void {
  const positions = geometry.getAttribute('position') as BufferAttribute;
  const array = positions.array as Float32Array;
  for (let o = 0; o < array.length; o += stride) {
    let y = (array[o + 1] ?? 0) - distance;
    if (y < 0) y += RAIN_TOP;
    array[o + 1] = y;
    if (tail !== undefined) array[o + 4] = y + tail;
  }
  positions.needsUpdate = true;
}
