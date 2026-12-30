import { useEffect, useMemo, useRef, useState } from 'react';
import { sendCommand } from '../state/simBridge';
import { selectDay, useAppStore } from '../state/store';
import { Graphs } from './Graphs';
import { chronicleYears, namedText, sinceText, type ChronicleLine, type Naming, type Subject } from './chronicleText';

type Filter = Subject | 'named' | null;
const FILTERS: readonly [Filter, string][] = [
  [null, 'Everything'],
  ['named', 'Named events'],
  ['people', 'People'],
  ['buildings', 'Buildings'],
  ['disasters', 'Disasters'],
  ['knowledge', 'Knowledge'],
  ['you', 'You'],
];

/** Stands on both sides of a name in a line's text. Nobody can type it, and no font has it. */
const MARK = '\u{E000}';
const mark = (kind: string, of: number | string, words = '') => `${MARK}${kind}${of} ${words}${MARK}`;
const MARKED: Naming = {
  person: (id) => mark('p', id),
  village: (name) => mark('v', '', name),
  spot: (cell, words) => mark('c', cell, words),
};

/** A line's text, in which every name opens that person, and every village, building or spot is where the camera flies. */
function Linked({ text }: { text: string }) {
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
        ? () => follow(of)
        : () => flyTo(kind === 'c' ? { cell: of } : stats!.villages.findIndex((v) => v.name === words));
    return (
      <button key={k} type="button" className="name-link" onClick={go(open)}>
        {kind === 'p' ? (people[of]?.name ?? 'Someone') : words}
      </button>
    );
  });
}

function Lines({ lines }: { lines: readonly ChronicleLine[] }) {
  if (lines.length === 0) return null;
  return (
    <ul>
      {lines.map((line, k) => (
        // Something new comes first, so counted from the end the others keep their place.
        <li key={lines.length - k}>
          <span className={`diary-topic ${line.tone}`}>{line.label}</span> <Linked text={line.text} />.
        </li>
      ))}
    </ul>
  );
}

/** What the player has chosen to see. Stays while the chronicle is closed, so that a link can be followed and left again. */
interface Shown {
  /** The graphs, instead of the years. */
  graphs: boolean;
  filter: Filter;
  /** The years that are open. Null for the latest alone. */
  years: ReadonlySet<number> | null;
}

interface Showing {
  shown: Shown;
  onShow: (shown: Shown) => void;
}

/** Asks for the chronicle on opening, and again each day while it is open. */
function Told(showing: Showing) {
  const firstYearDay = useAppStore((s) => s.world?.firstYearDay);
  const chronicle = useAppStore((s) => s.chronicle);
  const day = useAppStore(selectDay);
  useEffect(() => sendCommand({ type: 'chronicle' }), [day]);
  if (firstYearDay === undefined || !chronicle) return <p className="muted">Fetching the chronicle…</p>;
  return showing.shown.graphs ? <Graphs {...chronicle} firstYearDay={firstYearDay} /> : <Years {...showing} />;
}

function Years({ shown, onShow }: Showing) {
  const world = useAppStore((s) => s.world);
  const ground = useAppStore((s) => s.ground);
  const foundings = useAppStore((s) => s.foundings);
  const chronicle = useAppStore((s) => s.chronicle);
  const watching = useAppStore((s) => s.watching !== null);
  const years = useMemo(() => {
    const { stats } = useAppStore.getState();
    if (!world || !ground || !chronicle || !stats) return null;
    const villages = ground.villages.flatMap((places, k) => {
      const name = stats.villages[k]?.name;
      return name === undefined ? [] : [{ name, places }];
    });
    const told = { ...world, tick: chronicle.now.tick, villages, people: world.villagers, foundings };
    return chronicleYears(chronicle.log, told, MARKED, watching ? 'The player' : 'You').reverse();
  }, [world, ground, foundings, chronicle, watching]);
  if (!years || !chronicle) return null;

  const { filter } = shown;
  const open = shown.years ?? new Set([years[0]!.year]);
  const toggle = (year: number) => {
    const next = new Set(open);
    if (!next.delete(year)) next.add(year);
    onShow({ ...shown, years: next });
  };
  const sift = (lines: readonly ChronicleLine[]) =>
    lines.filter((l) => filter === null || (filter === 'named' ? l.named : l.subject === filter));
  const told = years
    .map((y) => ({ ...y, big: sift(y.big), seasons: y.seasons.map((s) => ({ ...s, lines: sift(s.lines) })) }))
    .filter((y) => filter === null || y.seasons.some((s) => s.lines.length > 0));
  const since = sinceText(chronicle.log);
  return (
    <>
      {since && <p className="muted">{since}</p>}
      {filter === 'named' && <p className="muted">{namedText()}</p>}
      {told.length === 0 && <p className="muted">Nothing of this kind is written down yet.</p>}
      <ol className="timeline years">
        {told.map((y) => (
          <li key={y.year}>
            <h3>
              <button type="button" className="year" aria-expanded={open.has(y.year)} onClick={() => toggle(y.year)}>
                {y.until > y.year ? `Years ${y.year}–${y.until}` : `Year ${y.year}`}
              </button>
            </h3>
            {(filter === null || filter === 'people') && <p className="timeline-day">{y.about}</p>}
            {open.has(y.year) ? (
              y.seasons
                .filter((s) => filter === null || s.lines.length > 0)
                .reverse()
                .map((s) => (
                  <section key={s.index}>
                    <h4>{s.title}</h4>
                    <p className="timeline-day">{s.about}</p>
                    <Lines lines={s.lines} />
                  </section>
                ))
            ) : (
              <Lines lines={y.big} />
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function ChronicleDialog() {
  const open = useAppStore((s) => s.chronicleOpen);
  const setOpen = useAppStore((s) => s.setChronicleOpen);
  const ref = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState<Shown>({ graphs: false, filter: null, years: null });
  const scrolled = useRef(0);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.scrollTop = scrolled.current;
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="how-it-learns"
      aria-labelledby="chronicle-title"
      onClose={() => setOpen(false)}
      onScroll={(event) => {
        if (open) scrolled.current = event.currentTarget.scrollTop;
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      {open && (
        <div className="how-content chronicle">
          <div className="chronicle-head">
            <header className="how-head">
              <h2 id="chronicle-title">Chronicle</h2>
              <div className="subjects" role="group" aria-label="How to show it">
                {[false, true].map((graphs) => (
                  <button
                    key={String(graphs)}
                    type="button"
                    aria-pressed={shown.graphs === graphs}
                    onClick={() => {
                      setShown({ ...shown, graphs });
                      ref.current!.scrollTop = 0;
                    }}
                  >
                    {graphs ? 'Graphs' : 'Years'}
                  </button>
                ))}
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
                ✕
              </button>
            </header>
            {!shown.graphs && (
              <div className="subjects" role="group" aria-label="What to show">
                {FILTERS.map(([filter, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={shown.filter === filter}
                    onClick={() => setShown({ ...shown, filter })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Told shown={shown} onShow={setShown} />
        </div>
      )}
    </dialog>
  );
}

/** What happened in the world, year by year, the latest first. Of another world nothing stays open. */
export function Chronicle() {
  const world = useAppStore((s) => s.village?.id ?? s.world?.seed);
  return <ChronicleDialog key={world} />;
}
