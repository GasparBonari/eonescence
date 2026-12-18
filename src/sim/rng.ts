/**
 * Seeded random streams. Every stream is plain data so it can be saved,
 * restored and compared. Uses only integer ops, so results are identical
 * in every JavaScript engine.
 */
export interface RngState {
  a: number;
  b: number;
  c: number;
  d: number;
}

/** FNV-1a: turns a text seed (e.g. from the URL) into 32 bits. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Expands a 32-bit seed into a full stream state with splitmix32. */
export function createRng(seed: number): RngState {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x9e3779b9) | 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  return { a: next(), b: next(), c: next(), d: next() };
}

/** An independent named stream derived from a world seed, e.g. ('riverbend', 'agents'). */
export function deriveRng(worldSeed: string, stream: string): RngState {
  return createRng(hashSeed(`${worldSeed}/${stream}`));
}

/** sfc32. Advances the state in place and returns an unsigned 32-bit integer. */
export function nextUint32(r: RngState): number {
  const t = (((r.a + r.b) | 0) + r.d) | 0;
  r.d = (r.d + 1) | 0;
  r.a = r.b ^ (r.b >>> 9);
  r.b = (r.c + (r.c << 3)) | 0;
  r.c = (r.c << 21) | (r.c >>> 11);
  r.c = (r.c + t) | 0;
  return t >>> 0;
}

/** Uniform in [0, 1). */
export function nextFloat(r: RngState): number {
  return nextUint32(r) / 4294967296;
}

/** Uniform in [min, max). */
export function nextRange(r: RngState, min: number, max: number): number {
  return min + nextFloat(r) * (max - min);
}

/** Integer in [0, maxExclusive). */
export function nextInt(r: RngState, maxExclusive: number): number {
  return Math.floor(nextFloat(r) * maxExclusive);
}
