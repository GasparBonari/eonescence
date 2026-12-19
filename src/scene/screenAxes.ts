/**
 * Grid directions (di, dj) that currently point up and right on screen, snapped
 * to the nearest axis. CameraRig updates them every frame; the keyboard
 * placement reads them so the arrow keys match the view after rotating.
 */
export const screenAxes: { up: [number, number]; right: [number, number] } = { up: [0, -1], right: [1, 0] };

/** Updates screenAxes from the camera's viewing direction on the ground (x, z). */
export function setScreenAxes(forwardX: number, forwardZ: number): void {
  const up: [number, number] =
    Math.abs(forwardX) > Math.abs(forwardZ) ? [Math.sign(forwardX), 0] : [0, Math.sign(forwardZ) || -1];
  screenAxes.up = up;
  // Screen-right is the forward direction turned a quarter clockwise seen from above.
  screenAxes.right = [0 - up[1], up[0]];
}
