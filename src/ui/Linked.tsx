import { useAppStore } from '../state/store';
import type { Naming } from './chronicleText';

/** Stands on both sides of a name in a line's text. Nobody can type it, and no font has it. */
const MARK = '\u{E000}';
const mark = (kind: string, of: number | string, words = '') => `${MARK}${kind}${of} ${words}${MARK}`;
export const MARKED: Naming = {
  person: (id) => mark('p', id),
  village: (name) => mark('v', '', name),
  spot: (cell, words) => mark('c', cell, words),
};

/**
 * A line's text, in which every name opens that person, and every village, building or spot is where the camera flies.
 * `onPerson`: how someone is opened, if not by following them.
 */
export function Linked({ text, onPerson }: { text: string; onPerson?: (id: number) => void }) {
  const people = useAppStore((s) => s.world!.villagers);
  const go = (to: () => void) => () => {
    useAppStore.getState().setChronicleOpen(false);
    to();
  };
  return text.split(MARK).map((part, k) => {
    if (k % 2 === 0) return part;
    const space = part.indexOf(' ');
    const [kind, of, words] = [part[0], Number(part.slice(1, space)), part.slice(space + 1)];
    const { follow, flyTo, stats } = useAppStore.getState();
    const open =
      kind === 'p'
        ? () => (onPerson ?? follow)(of)
        : () => flyTo(kind === 'c' ? { cell: of } : stats!.villages.findIndex((v) => v.name === words));
    return (
      <button key={k} type="button" className="name-link" onClick={go(open)}>
        {kind === 'p' ? (people[of]?.name ?? 'Someone') : words}
      </button>
    );
  });
}
