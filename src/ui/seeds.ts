const WORDS = ['river', 'meadow', 'willow', 'ember', 'harvest', 'thistle', 'barley', 'heron', 'clover', 'hollow'];

/** A fresh, readable seed for "New world". UI only: the engine never draws its own randomness. */
export function randomSeed(): string {
  const word = WORDS[Math.floor(Math.random() * WORDS.length)] ?? 'river';
  return `${word}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

import type { WorldMode } from '../worker/protocol';
import { challengeFromMode } from './challenges';

export type { WorldMode };

/** Seed and mode from the URL (?seed=…&mode=challenge, or mode=winter). */
export function worldFromUrl(defaultSeed: string): { seed: string; mode: WorldMode } {
  const params = new URLSearchParams(window.location.search);
  return {
    seed: params.get('seed')?.trim() || defaultSeed,
    mode: challengeFromMode(params.get('mode')) ?? 'sandbox',
  };
}
