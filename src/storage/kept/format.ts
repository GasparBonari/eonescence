/**
 * A world as text, for the kept saves next to this file (`npm run keep-save`,
 * upgrade.test.ts). The browser needs none of this: IndexedDB stores a world
 * as it is. JSON has everything a world holds except its byte arrays.
 */
import type { World } from '../../sim';

export const worldToText = (world: World): string =>
  JSON.stringify(world, (_, value: unknown) => (value instanceof Uint8Array ? { bytes: [...value] } : value));

export const worldFromText = (text: string): World =>
  JSON.parse(text, (_, value: unknown) =>
    typeof value === 'object' && value !== null && 'bytes' in value ? Uint8Array.from(value.bytes as number[]) : value,
  ) as World;
