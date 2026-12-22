import { Color, type WebGLProgramParametersWithUniforms } from 'three';
import { SEASON_DAYS, SEASONS, seasonAt, type Season } from '../sim';

/** How a season looks. Tints are linear multipliers (they may pass 1); snow is the share of white on faces that look up. */
interface Look {
  leaf: [number, number, number];
  grass: [number, number, number];
  haze: string;
  sun: string;
  light: number;
  snow: number;
}
/** Summer is the scene's own palette; the other seasons depart from it. */
const LOOKS: Record<Season, Look> = {
  spring: { leaf: [1, 1.15, 1.1], grass: [0.95, 1.06, 0.95], haze: '#d9d6bc', sun: '#ffd6a3', light: 1, snow: 0 },
  summer: { leaf: [1, 1, 1], grass: [1, 1, 1], haze: '#d9d2b4', sun: '#ffcf94', light: 1, snow: 0 },
  autumn: { leaf: [2.6, 0.62, 0.4], grass: [1.3, 0.9, 0.7], haze: '#dcc6a0', sun: '#ffc07a', light: 0.92, snow: 0 },
  winter: { leaf: [0.9, 0.42, 2.4], grass: [1, 0.85, 1.1], haze: '#d3dce4', sun: '#fff1e2', light: 0.92, snow: 0.9 },
};
/** The last days of a season already turn toward the next. */
const TURN_DAYS = 3;
/** Steps of a turn: scenery is repainted once a step. */
const TURN_STEPS = 24;
/** A thaw goes this far towards spring, in this many steps: some snow stays. */
const THAW_SHARE = 0.75;
const THAW_STEPS = 8;

export interface SeasonLook {
  /** Changes whenever the look does, so scenery repaints only then. */
  key: string;
  leaf: Color;
  grass: Color;
  haze: Color;
  sun: Color;
  light: number;
  snow: number;
  /** Flowers are out: spring and summer. */
  blooming: boolean;
}

function lookOf(season: Season): Omit<SeasonLook, 'key' | 'blooming'> {
  const l = LOOKS[season];
  return {
    leaf: new Color().setRGB(...l.leaf),
    grass: new Color().setRGB(...l.grass),
    haze: new Color(l.haze),
    sun: new Color(l.sun),
    light: l.light,
    snow: l.snow,
  };
}

let last: SeasonLook | null = null;

/**
 * The look of a day of the year, turned towards spring by a thaw (0–1).
 * Repeated calls for the same look return the same object.
 */
export function seasonLook(yearDay: number, thaw = 0): SeasonLook {
  const season = seasonAt(yearDay);
  const next = SEASONS[(SEASONS.indexOf(season) + 1) % SEASONS.length] ?? 'spring';
  const turned = Math.max(0, ((yearDay % SEASON_DAYS) - (SEASON_DAYS - TURN_DAYS)) / TURN_DAYS);
  const t = Math.round(turned * TURN_STEPS) / TURN_STEPS;
  const w = Math.round(thaw * THAW_STEPS) / THAW_STEPS;
  const key = `${season}:${t}:${w}`;
  if (last?.key === key) return last;
  const a = lookOf(season);
  const b = lookOf(next);
  last = {
    key,
    leaf: a.leaf.lerp(b.leaf, t),
    grass: a.grass.lerp(b.grass, t),
    haze: a.haze.lerp(b.haze, t),
    sun: a.sun.lerp(b.sun, t),
    light: a.light + (b.light - a.light) * t,
    snow: a.snow + (b.snow - a.snow) * t,
    blooming: season === 'spring' || season === 'summer',
  };
  if (w > 0) {
    const spring = lookOf('spring');
    for (const k of ['leaf', 'grass', 'haze', 'sun'] as const) last[k].lerp(spring[k], w * THAW_SHARE);
    last.light += (spring.light - last.light) * w * THAW_SHARE;
    last.snow *= 1 - w * THAW_SHARE;
  }
  return last;
}

/** Shared by every snowy material. Both branches of an experiment are on the same day, so one value serves both scenes. */
export const snowUniform = { value: 0 };

export const SNOW = new Color().setRGB(0.86, 0.93, 1);

/** `onBeforeCompile` for scenery that snow settles on: whitens the faces that look up. */
export function snowy(shader: WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uSnow = snowUniform;
  shader.uniforms.uSnowColour = { value: SNOW };
  shader.fragmentShader = `uniform float uSnow;\nuniform vec3 uSnowColour;\n${shader.fragmentShader}`.replace(
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
    if (uSnow > 0.0) {
      float facingUp = dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColour, uSnow * smoothstep(0.15, 0.6, facingUp));
    }`,
  );
}
