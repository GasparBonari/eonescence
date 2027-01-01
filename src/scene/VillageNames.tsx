import { Html } from '@react-three/drei';
import type { SyntheticEvent } from 'react';
import { Vector3, type Camera, type Object3D } from 'three';
import { cellX, cellZ, WIDE_ACROSS } from '../sim';
import { useAppStore } from '../state/store';
import { useHtmlPortal } from './htmlPortal';
import { LAND_COLOURS } from './palette';

/** One for every village there can be. They stay mounted and are hidden instead of removed (see NameTag in Selection.tsx). */
const SLOTS = Array.from({ length: WIDE_ACROSS * WIDE_ACROSS }, (_, k) => k);

/** A press on a name is not one on the map under it. */
const keep = (event: SyntheticEvent) => event.stopPropagation();

/** Half the width of the longest name (styles.css) with some room beside it, in pixels. */
const HALF_A_NAME = 97;

const point = new Vector3();

/** Over its village, but never cut off by the side of the screen: that of a village beyond it stays at its edge. */
function onScreen(at: Object3D, camera: Camera, { width, height }: { width: number; height: number }) {
  point.setFromMatrixPosition(at.matrixWorld).project(camera);
  const x = ((point.x + 1) / 2) * width;
  return [Math.min(Math.max(x, HALF_A_NAME), width - HALF_A_NAME), ((1 - point.y) / 2) * height];
}

function VillageName({ village }: { village: number }) {
  const portal = useHtmlPortal();
  const terrain = useAppStore((s) => s.world?.terrain);
  const plaza = useAppStore((s) => s.ground?.villages[village]?.plaza);
  const name = useAppStore((s) => s.stats?.villages[village]?.name);
  const people = useAppStore((s) => s.stats?.villages[village]?.people.length ?? 0);
  const shown = useAppStore((s) => s.zoomedOut && s.view === 'world') && name !== undefined && plaza !== undefined;
  const flyTo = useAppStore((s) => s.flyTo);
  const landShown = useAppStore((s) => s.landShown);
  return (
    <Html
      position={terrain && plaza !== undefined ? [cellX(terrain, plaza), 1, cellZ(terrain, plaza)] : [0, 0, 0]}
      center
      calculatePosition={onScreen}
      portal={portal}
      zIndexRange={[10, 0]}
    >
      <button
        type="button"
        className="village-tag"
        style={{ display: shown ? undefined : 'none' }}
        title={`Go to ${name}`}
        onPointerDown={keep}
        onPointerUp={keep}
        onClick={(event) => {
          keep(event);
          flyTo(village);
        }}
      >
        {landShown && <i className="land-dot" style={{ background: LAND_COLOURS[village] }} aria-hidden="true" />}
        <span>{name}</span> <strong>{people || 'empty'}</strong>
      </button>
    </Html>
  );
}

/** Seen from far off, every village is its name and how many live there. A click goes there. */
export function VillageNames() {
  return SLOTS.map((k) => <VillageName key={k} village={k} />);
}
