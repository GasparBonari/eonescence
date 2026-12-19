import { createContext, useContext } from 'react';
import { frames, type FrameData } from '../state/simBridge';

/**
 * Which world's per-frame data the scene components below should read: the
 * main world by default, or one experiment branch.
 */
export const FramesContext = createContext<FrameData>(frames);

export function useFrames(): FrameData {
  return useContext(FramesContext);
}
