import { frames as mainFrames, type FrameData } from '../state/simBridge';
import { SNAPSHOT_INTERVAL_MS, SNAPSHOT_STRIDE } from '../worker/protocol';

/** A villager's position between the last two snapshots, for smooth motion. */
export function interpolatedPosition(
  id: number,
  out: { x: number; z: number },
  frames: FrameData = mainFrames,
): { x: number; z: number } {
  const { prev, curr, receivedAt } = frames;
  const o = id * SNAPSHOT_STRIDE;
  const cx = curr?.[o] ?? 0;
  const cz = curr?.[o + 1] ?? 0;
  if (!prev) {
    out.x = cx;
    out.z = cz;
    return out;
  }
  const t = Math.min((performance.now() - receivedAt) / SNAPSHOT_INTERVAL_MS, 1);
  const px = prev[o] ?? cx;
  const pz = prev[o + 1] ?? cz;
  out.x = px + (cx - px) * t;
  out.z = pz + (cz - pz) * t;
  return out;
}
