import { useEffect, useRef, useState } from 'react';
import { sendCommand } from '../state/simBridge';
import { selectDay, useAppStore } from '../state/store';
import { chronicleSeasons, sinceText } from './chronicleText';

/** Seasons shown at first, and added each time: a year. */
const A_YEAR = 4;

/** Asks for the chronicle on opening, and again each day while it is open. */
function Seasons() {
  const world = useAppStore((s) => s.world);
  const chronicle = useAppStore((s) => s.chronicle);
  const watching = useAppStore((s) => s.watching);
  const day = useAppStore(selectDay);
  const [shown, setShown] = useState(A_YEAR);
  useEffect(() => sendCommand({ type: 'chronicle' }), [day]);
  if (!world || !chronicle) return <p className="muted">Fetching the chronicle…</p>;

  const { log, tick } = chronicle;
  const nameOf = (id: number) => world.villagers[id]?.name ?? 'Someone';
  const seasons = chronicleSeasons(log, { ...world, tick }, nameOf, watching ? 'The player' : 'You').reverse();
  const since = sinceText(log);
  return (
    <>
      <p className="muted">What happened in the village, written down as it happened. The latest comes first.</p>
      {since && <p className="muted">{since}</p>}
      <ol className="timeline">
        {seasons.slice(0, shown).map((s) => (
          <li key={s.index}>
            <h3>{s.title}</h3>
            <p className="timeline-day">{s.about}</p>
            {s.hard && <p className="hard-season">{s.hard}</p>}
            <ul>
              {s.lines.map((line, i) => (
                <li key={s.lines.length - i}>
                  <span className={`diary-topic ${line.tone}`}>{line.label}</span> {line.text}.
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {seasons.length > shown && (
        <button type="button" className="link" onClick={() => setShown(shown + A_YEAR)}>
          Show the year before
        </button>
      )}
    </>
  );
}

/** The village's story, season by season. */
export function Chronicle() {
  const open = useAppStore((s) => s.chronicleOpen);
  const setOpen = useAppStore((s) => s.setChronicleOpen);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="how-it-learns"
      aria-labelledby="chronicle-title"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      {open && (
        <div className="how-content chronicle">
          <header className="how-head">
            <h2 id="chronicle-title">Chronicle</h2>
            <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
              ✕
            </button>
          </header>
          <Seasons />
        </div>
      )}
    </dialog>
  );
}
