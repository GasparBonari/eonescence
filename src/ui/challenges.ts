/** What each challenge is called, and how its parts are named on screen and in the address. */
import type { ChallengeKind, WorldCommand } from '../sim';

export const CHALLENGE_KINDS: readonly ChallengeKind[] = ['longDry', 'winter'];

export const CHALLENGE_TEXT: Record<
  ChallengeKind,
  {
    name: string;
    /** `mode` in the address. The Long Dry keeps `challenge`, from when it was the only one, so old links work. */
    mode: string;
    /** The opening prompt. */
    prompt: string;
    burst: { command: WorldCommand; label: string; plural: string; ready: string; notYet: string };
  }
> = {
  longDry: {
    name: 'The Long Dry',
    mode: 'challenge',
    prompt: 'The drought comes on day 6.',
    burst: {
      command: { type: 'rainBurst' },
      label: 'Rain burst',
      plural: 'rain bursts',
      ready: 'Two days of normal regrowth',
      notYet: 'Rain bursts work during the drought',
    },
  },
  winter: {
    name: 'The Long Winter',
    mode: 'winter',
    prompt: 'A hard winter comes on day 31.',
    burst: {
      command: { type: 'thaw' },
      label: 'Thaw',
      plural: 'thaws',
      ready: 'Two days of spring: berries grow, and no cold or storm comes',
      notYet: 'Thaws work in winter, one at a time',
    },
  },
};

/** The challenge a `mode` in the address names, or null. */
export function challengeFromMode(mode: string | null): ChallengeKind | null {
  return CHALLENGE_KINDS.find((k) => CHALLENGE_TEXT[k].mode === mode) ?? null;
}
