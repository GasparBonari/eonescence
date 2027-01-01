import { useEffect, useLayoutEffect, useMemo } from 'react';
import { CanvasTexture } from 'three';
import { useShallow } from 'zustand/react/shallow';
import { cellI, cellJ, GATHERED_REACH, type GridMap } from '../sim';
import { useAppStore } from '../state/store';
import { LAND_COLOURS } from './palette';

/** Pixels for a cell of land, how many cells wide the border is, and how much of the ground the colour inside it covers. */
const PIXELS = 16;
const BORDER = 0.28;
const INSIDE = '#383838';
/** Above the bumps of the ground, and drawn after the water. */
const HEIGHT = 0.08;
const AFTER_WATER = 2;

/** Draws how much of the ground is covered, in shades of grey: everywhere within reach of these places. */
function drawLand(texture: CanvasTexture<HTMLCanvasElement>, map: GridMap, places: number[]): void {
  const canvas = texture.image;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [reach, shade] of [
    [GATHERED_REACH, '#fff'],
    [GATHERED_REACH - BORDER, INSIDE],
  ] as const) {
    ctx.beginPath();
    for (const cell of places) {
      const [x, y, r] = [(cellI(map, cell) + 0.5) * PIXELS, (cellJ(map, cell) + 0.5) * PIXELS, reach * PIXELS];
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 2 * Math.PI);
    }
    ctx.fillStyle = shade;
    ctx.fill();
  }
  texture.needsUpdate = true;
}

function VillageLand({ places, colour, size }: { places: number[]; colour: string; size: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size * PIXELS;
    return Object.assign(new CanvasTexture(canvas), { anisotropy: 8 });
  }, [size]);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    drawLand(texture, { size }, places);
  }, [texture, size, places]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={HEIGHT} renderOrder={AFTER_WATER}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial color={colour} alphaMap={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** That of one village, if it lives from any. */
function LandOf({ village, size }: { village: number; size: number }) {
  // The same list until the next morning, so it is drawn once a day.
  const places = useAppStore(useShallow((s) => s.stats?.villages[village]?.land.places ?? []));
  return places.length > 0 && <VillageLand places={places} colour={LAND_COLOURS[village]!} size={size} />;
}

/** The land every village lives from, if the player wants to see it. */
export function VillageLands() {
  const size = useAppStore((s) => (s.landShown && s.view === 'world' ? s.world?.terrain.size : undefined));
  const villages = useAppStore((s) => s.stats?.villages.length ?? 0);
  if (size === undefined) return null;
  return Array.from({ length: villages }, (_, k) => <LandOf key={k} village={k} size={size} />);
}
