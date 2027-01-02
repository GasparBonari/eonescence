/** Runs the copies that tell why two villages differ, so that the village itself goes on meanwhile. */
import { COPIES, deriveRng, liveOn, reasonsFor, type Lived, type World } from '../sim';
import type { Why } from './protocol';

self.onmessage = ({ data: { world, villages } }: MessageEvent<{ world: World; villages: [number, number] }>) => {
  const { tick, seed } = world;
  const copies: Lived[][] = [];
  while (copies.length < COPIES) {
    copies.push(liveOn(world, villages, copies.length));
    const reasons = copies.length < COPIES ? null : reasonsFor(copies, deriveRng(seed, `customs/${tick}/deals`));
    self.postMessage({ villages, tick, copies: copies.length, reasons } satisfies Why);
  }
};
