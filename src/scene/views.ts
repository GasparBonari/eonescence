import { cellX, cellZ, partOf, type Terrain, type VillagePlaces } from '../sim';
import { homeCentre } from './util';

type Point = [x: number, y: number, z: number];
/** Where the camera stands, and what it looks at. */
export interface View {
  camera: Point;
  target: Point;
}

/** How a village is seen when it opens, from the middle of its part of the land. */
export const OPENING_VIEW: View = { camera: [0, 34, 34], target: [-4, 0, -1] };

/** Up and down, in degrees. */
export const FIELD_OF_VIEW = 34;

/** From further off than this, villages are names. Only land with more than one part can be seen from there. */
export const NAMES_FROM = 75;

/** On no screen, however narrow, does the camera go much further off than this. */
const FURTHEST = 500;

/** Fog begins and ends this far from the camera, and further once it is further off than NAMES_FROM. */
export const FOG_FROM = 60;
export const FOG_TO = 130;

/** Below this width the villager panel is a bottom sheet, and the card goes across the screen (styles.css). */
export const SHEET_MAX_WIDTH = 720;

/** What the card, the top bar and the tool bar cover, from the sides of the screen, in pixels (styles.css). */
const covered = (width: number) =>
  width < SHEET_MAX_WIDTH ? { left: 0, top: 250, bottom: 90 } : { left: 396, top: 56, bottom: 90 };

/** A village is seen at least this far from the edge of the screen, in pixels. */
const MARGIN = 50;

export function villageView(terrain: Terrain, places: VillagePlaces): View {
  const { x, z } = homeCentre(terrain, places);
  const from = ([dx, y, dz]: Point): Point => [x + dx, y, z + dz];
  return { camera: from(OPENING_VIEW.camera), target: from(OPENING_VIEW.target) };
}

/** One spot from half as far as a village is seen when it opens, so many pixels below the middle of a screen that is so high. */
export function spotView(terrain: Terrain, cell: number, down: number, height: number): View {
  const away = 17 * Math.SQRT2;
  const [x, z] = [cellX(terrain, cell), cellZ(terrain, cell)];
  const pixel = Math.tan((FIELD_OF_VIEW * Math.PI) / 360) / (height / 2);
  // Seen from 45 degrees above, what is nearer is larger too.
  const north = z - (down * pixel * away * Math.SQRT2) / (1 + down * pixel);
  return { camera: [x, 17, north + 17], target: [x, 0, north] };
}

/**
 * The whole land from the south, 45 degrees above it, in the middle of what is
 * free of a screen of so many pixels. On a narrow one from further off, so that
 * every village is on it, and every place where one can be founded.
 */
export function valleyView(terrain: Terrain, villages: readonly VillagePlaces[], width: number, height: number): View {
  const { left, top, bottom } = covered(width);
  // From the middle of the screen to the middle of what is free.
  const [right, down] = [left / 2, (top - bottom) / 2];
  const sites = [...villages.map((v) => v.plaza), ...terrain.wilds.map((w) => w.site)];
  // Cells across a pixel, for each cell it is away.
  const pixel = Math.tan((FIELD_OF_VIEW * Math.PI) / 360) / (height / 2);
  const free = (width - left) / 2 - MARGIN;
  const inView = (away: number) =>
    sites.every((cell) => {
      const depth = away - cellZ(terrain, cell) * Math.SQRT1_2 - down * pixel * away;
      const x = (cellX(terrain, cell) + right * pixel * away) / (depth * pixel);
      return Math.abs(x - right) < free;
    });
  let away = 1.5 * terrain.size;
  while (!inView(away) && away < FURTHEST) away *= 1.02;
  const target: Point = [-right * pixel * away, 0, -down * pixel * away * Math.SQRT2];
  return { camera: [target[0], away * Math.SQRT1_2, target[2] + away * Math.SQRT1_2], target };
}

/** How far from what it looks at the camera may go. */
export const furthest = (...[terrain, villages, width, height]: Parameters<typeof valleyView>): number =>
  terrain.wilds.length > 0 ? valleyView(terrain, villages, width, height).camera[1] * Math.SQRT2 : NAMES_FROM;

/** The village in the part of the land a point is in, by its number, or null if none stands there. */
export function villageAt(terrain: Terrain, villages: readonly VillagePlaces[], x: number, z: number): number | null {
  const { size } = terrain;
  const cell = (at: number) => Math.min(size - 1, Math.max(0, Math.floor(at + size / 2)));
  const part = partOf(terrain, cell(z) * size + cell(x));
  const village = villages.findIndex((v) => partOf(terrain, v.plaza) === part);
  return village < 0 ? null : village;
}
