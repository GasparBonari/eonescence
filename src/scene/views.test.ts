import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cellX, cellZ, createWorld, type Terrain } from '../sim';
import { twoVillages } from '../sim/twoVillages';
import {
  FIELD_OF_VIEW,
  furthest,
  NAMES_FROM,
  SHEET_MAX_WIDTH,
  spotView,
  valleyView,
  villageAt,
  villageView,
  type View,
} from './views';

const { terrain, villages } = twoVillages('riverbend');
const places = villages.map((v) => v.places);

/** Where on a screen a place on the ground is seen, in pixels. */
function onScreen(terrain: Terrain, { camera: from, target }: View, [width, height]: [number, number], cell: number) {
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, width / height, 0.5, 1000);
  camera.position.fromArray(from);
  camera.lookAt(new Vector3().fromArray(target));
  camera.updateMatrixWorld();
  const at = new Vector3(cellX(terrain, cell), 0, cellZ(terrain, cell)).project(camera);
  return { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height };
}

describe('the views of the valley', () => {
  it.each([
    [1280, 720],
    [1920, 1080],
    [900, 700],
    [390, 844],
    [360, 640],
  ])('have a village in every part on them, clear of the card and the tool bar, on %i × %i pixels', (width, height) => {
    const narrow = width < SHEET_MAX_WIDTH;
    for (const world of [twoVillages('riverbend'), createWorld('willow'), createWorld('ember')]) {
      const { terrain, villages } = world;
      const places = villages.map((v) => v.places);
      const sites = [...places.map((v) => v.plaza), ...terrain.wilds.map((w) => w.site)];
      for (const cell of sites) {
        const { x, y } = onScreen(terrain, valleyView(terrain, places, width, height), [width, height], cell);
        expect(x).toBeGreaterThan(narrow ? 49 : 396 + 49);
        expect(x).toBeLessThan(width - 49);
        expect(y).toBeGreaterThan(narrow ? 250 + 20 : 56 + 20);
        expect(y).toBeLessThan(height - 90 - 20);
      }
    }
  });

  it('go no further off than before where there is one part of land', () => {
    expect(furthest(createWorld('riverbend', { challenge: 'longDry' }).terrain, [], 390, 844)).toBe(NAMES_FROM);
    expect(furthest(terrain, places, 1280, 720)).toBeGreaterThan(NAMES_FROM);
  });

  it('show the village they look at', () => {
    for (const [k, village] of places.entries()) {
      const [x, , z] = villageView(terrain, village).target;
      expect(villageAt(terrain, places, x, z)).toBe(k);
    }
    // Nobody lives in the other two parts, and beyond the edge the nearest part counts.
    expect(villageAt(terrain, places, 24, -24)).toBeNull();
    expect(villageAt(terrain, places, -200, -200)).toBe(0);
  });

  it('have a spot in the middle, or so many pixels below it', () => {
    const [width, height] = [390, 844];
    for (const cell of [places[0]!.plaza, places[1]!.plots[3]!.cell])
      for (const down of [0, 120, 250]) {
        const { x, y } = onScreen(terrain, spotView(terrain, cell, down, height), [width, height], cell);
        expect(x).toBeCloseTo(width / 2);
        expect(y).toBeCloseTo(height / 2 + down);
      }
  });
});
