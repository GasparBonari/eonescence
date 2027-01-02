import { useEffect, useMemo, useRef, useState } from 'react';
import { sendCommand } from '../state/simBridge';
import { selectDay, useAppStore } from '../state/store';
import { Evolution } from './Evolution';
import { Graphs } from './Graphs';
import { Ideas, type IdeaShown } from './Ideas';
import { Linked, MARKED } from './Linked';
import { endingOf } from './endingText';
import { Villages } from './Villages';
import { chronicleYears, namedText, sinceText, type ChronicleLine, type Subject } from './chronicleText';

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

const VIEWS = ['Years', 'Graphs', 'Ideas', 'Villages', 'Traits'] as const;

/** What the player has chosen to see. Stays while the chronicle is closed, so that a link can be followed and left again. */
interface Shown {
  view: (typeof VIEWS)[number];
  ideas: IdeaShown;
  /** The villages compared. None for the two that most grown-ups live in. */
  villages: number[];
  filter: Filter;
  /** The years that are open. Null for the latest alone, or none once nobody is left. */
  years: ReadonlySet<number> | null;
}

interface Showing {
  shown: Shown;
  onShow: (shown: Shown) => void;
}

/** Asks for the chronicle on opening, and while it is open again each day and when the last one dies. */
function Told(showing: Showing) {
  const firstYearDay = useAppStore((s) => s.world?.firstYearDay);
  const chronicle = useAppStore((s) => s.chronicle);
  const day = useAppStore(selectDay);
  const nobodyLeft = useAppStore((s) => s.stats?.alive === 0);
  useEffect(() => sendCommand({ type: 'chronicle' }), [day, nobodyLeft]);
  if (firstYearDay === undefined || !chronicle) return <p className="muted">Fetching the chronicle…</p>;
  const { shown, onShow } = showing;
  if (shown.view === 'Villages')
    return <Villages shown={shown.villages} onShow={(villages) => onShow({ ...shown, villages })} />;
  if (shown.view === 'Ideas') return <Ideas shown={shown.ideas} onShow={(ideas) => onShow({ ...shown, ideas })} />;
  if (shown.view === 'Traits') return <Evolution />;
  return shown.view === 'Graphs' ? <Graphs {...chronicle} firstYearDay={firstYearDay} /> : <Years {...showing} />;
}

function Years({ shown, onShow }: Showing) {
  const world = useAppStore((s) => s.world);
  const ground = useAppStore((s) => s.ground);
  const foundings = useAppStore((s) => s.foundings);
  const chronicle = useAppStore((s) => s.chronicle);
  const watching = useAppStore((s) => s.watching !== null);
  const story = useMemo(() => {
    const { stats } = useAppStore.getState();
    if (!world || !ground || !chronicle || !stats) return null;
    const villages = ground.villages.flatMap((places, k) => {
      const name = stats.villages[k]?.name;
      return name === undefined ? [] : [{ name, places }];
    });
    const told = { ...world, tick: chronicle.now.tick, villages, people: world.villagers, foundings };
    const player = watching ? 'The player' : 'You';
    const years = chronicleYears(chronicle.log, told, MARKED, player);
    return { ending: endingOf(chronicle.log, told, years, MARKED, player), years: years.reverse() };
  }, [world, ground, foundings, chronicle, watching]);
  if (!story || !chronicle) return null;
  const { ending, years } = story;

  const { filter } = shown;
  const open = shown.years ?? new Set(ending ? [] : [years[0]!.year]);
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
      {ending && (filter === null || filter === 'people') && (
        <section className="timeline years ending" aria-labelledby="ending-title" data-testid="ending">
          <h3 id="ending-title">{ending.title}</h3>
          <p className="timeline-day">{ending.about}</p>
          <Lines lines={ending.lines} />
        </section>
      )}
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
  const [shown, setShown] = useState<Shown>({
    view: 'Years',
    filter: null,
    years: null,
    ideas: { idea: 'herbs', to: null },
    villages: [],
  });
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
                {VIEWS.map((view) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={shown.view === view}
                    onClick={() => {
                      setShown({ ...shown, view });
                      ref.current!.scrollTop = 0;
                    }}
                  >
                    {view}
                  </button>
                ))}
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
                ✕
              </button>
            </header>
            {shown.view === 'Years' && (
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

/** What happened in the world, year by year, the latest first. Of another world nothing stays open, nor when the ending is asked for. */
export function Chronicle() {
  const world = useAppStore((s) => s.village?.id ?? s.world?.seed);
  const endingsRead = useAppStore((s) => s.endingsRead);
  return <ChronicleDialog key={`${world} ${endingsRead}`} />;
}
