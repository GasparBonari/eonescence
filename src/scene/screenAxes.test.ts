import { describe, expect, it } from 'vitest';
import { screenAxes, setScreenAxes } from './screenAxes';

describe('screenAxes', () => {
  it('maps the default view (looking towards −z) to up = −j, right = +i', () => {
    setScreenAxes(-4, -35);
    expect(screenAxes.up).toEqual([0, -1]);
    expect(screenAxes.right).toEqual([1, 0]);
  });

  it('follows the camera after a quarter turn (looking towards +x)', () => {
    setScreenAxes(30, 2);
    expect(screenAxes.up).toEqual([1, 0]);
    expect(screenAxes.right).toEqual([0, 1]);
  });

  it('flips when looking back towards +z', () => {
    setScreenAxes(1, 20);
    expect(screenAxes.up).toEqual([0, 1]);
    expect(screenAxes.right).toEqual([-1, 0]);
  });
});
