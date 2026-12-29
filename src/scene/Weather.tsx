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
import type { MapControls } from 'three-stdlib';
import type { Sky } from '../sim';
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
/** Raindrops drawn in a storm, as short streaks round where the camera looks. */
const DROPS = 900;
const RAIN_TOP = 18;
/** They fall this many cells each way from there, and over more land from further off: this share of the camera's distance. */
const RAIN_REACH = 24;
const RAIN_REACH_SHARE = 0.6;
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

  const { geometry, flakes, places } = useMemo(() => {
    const rng = decorRng(seed, 'rain');
    const positions = new Float32Array(DROPS * 6);
    const flakePositions = new Float32Array(DROPS * 3);
    const places = new Float32Array(DROPS * 2);
    for (let k = 0; k < DROPS; k++) {
      places.set([nextFloat(rng), nextFloat(rng)], k * 2);
      const y = nextFloat(rng) * RAIN_TOP;
      positions[k * 6 + 1] = y;
      flakePositions[k * 3 + 1] = y;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(positions, 3));
    const flakes = new BufferGeometry();
    flakes.setAttribute('position', new BufferAttribute(flakePositions, 3));
    return { geometry: g, flakes, places };
  }, [seed]);

  useFrame(({ scene, camera, controls }, delta) => {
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
    const looksAt = (controls as MapControls | null)?.target ?? scene.position;
    const reach = Math.max(RAIN_REACH, camera.position.distanceTo(looksAt) * RAIN_REACH_SHARE);
    const seconds = reducedMotion || useAppStore.getState().paused ? 0 : Math.min(delta, 0.1);
    if (lines.visible) fall(geometry, places, looksAt, reach, seconds * FALL_PER_SECOND, true);
    if (points.visible) fall(flakes, places, looksAt, reach, seconds * SNOW_FALL_PER_SECOND, false);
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

/**
 * Moves every drop down, back to the top once it lands. `places`: where each
 * falls, as shares of a square of twice `reach`, which covers the land again
 * and again: each drop is drawn where that square lies round `centre`, so drops
 * stay where they are over the land while the camera moves. A streak has a
 * second point, a little higher and to the side.
 */
function fall(
  geometry: BufferGeometry,
  places: Float32Array,
  centre: { x: number; z: number },
  reach: number,
  distance: number,
  streaks: boolean,
): void {
  const positions = geometry.getAttribute('position') as BufferAttribute;
  const array = positions.array as Float32Array;
  const stride = streaks ? 6 : 3;
  const width = 2 * reach;
  const near = (share: number, middle: number) => {
    const from = share * width - middle + reach;
    return middle - reach + from - Math.floor(from / width) * width;
  };
  for (let k = 0; k * stride < array.length; k++) {
    const o = k * stride;
    const x = near(places[k * 2] ?? 0, centre.x);
    const z = near(places[k * 2 + 1] ?? 0, centre.z);
    let y = (array[o + 1] ?? 0) - distance;
    if (y < 0) y += RAIN_TOP;
    array[o] = x;
    array[o + 1] = y;
    array[o + 2] = z;
    if (!streaks) continue;
    array[o + 3] = x + 0.08;
    array[o + 4] = y + 0.6;
    array[o + 5] = z;
  }
  positions.needsUpdate = true;
}
