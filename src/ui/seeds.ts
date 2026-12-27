import { SEED_WORDS } from '../storage/villages';
import type { WorldMode } from '../worker/protocol';
import { challengeFromMode } from './challenges';

/** A fresh, readable seed for "New world". UI only: the engine never draws its own randomness. */
export function randomSeed(): string {
  const word = SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)] ?? 'river';
  return `${word}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

/** Seed and mode from the URL (?seed=…&mode=challenge, or mode=winter). No seed is null. */
export function worldFromUrl(): { seed: string | null; mode: WorldMode } {
  const params = new URLSearchParams(window.location.search);
  return {
    seed: params.get('seed')?.trim() || null,
    mode: challengeFromMode(params.get('mode')) ?? 'sandbox',
  };
}
