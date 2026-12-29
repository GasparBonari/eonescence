import { selectDay, useAppStore } from '../state/store';
import { SPEEDS, type Speed } from '../worker/protocol';
import { SEASON_NAMES } from './describe';
import { LogoIcon, PauseIcon, PlayIcon, ValleyIcon } from './icons';

export function TopBar() {
  const paused = useAppStore((s) => s.paused);
  const speed = useAppStore((s) => s.speed);
  const togglePaused = useAppStore((s) => s.togglePaused);
  const setSpeed = useAppStore((s) => s.setSpeed);

  return (
    <header className="top-bar">
      <div className="brand">
        <LogoIcon />
        <h1>Eonescence</h1>
      </div>
      <Tabs />
      <div className="time-controls">
        <DayCounter />
        <ValleyButton />
        <button
          type="button"
          className="icon-button"
          onClick={togglePaused}
          aria-pressed={paused}
          aria-label={paused ? 'Resume (Space)' : 'Pause (Space)'}
          title={paused ? 'Resume (Space)' : 'Pause (Space)'}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </button>
        <label className="speed">
          <span className="visually-hidden">Simulation speed</span>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value) as Speed)}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
      </div>
    </header>
  );
}

type Tab = 'world' | 'inspect' | 'experiments';

/** World · Villagers · Compare worlds. Villagers opens the villager panel (a random living villager if nobody is selected). */
function Tabs() {
  const ready = useAppStore((s) => s.world !== null);
  const view = useAppStore((s) => s.view);
  const selectedId = useAppStore((s) => s.selectedId);
  const active: Tab = view === 'experiment' ? 'experiments' : selectedId !== null ? 'inspect' : 'world';
  const go = (tab: Tab) => {
    const state = useAppStore.getState();
    if (tab === 'experiments') {
      if (state.view !== 'experiment') state.startExperiment();
      return;
    }
    if (state.view === 'experiment') state.leaveExperiment();
    if (tab === 'world') state.select(null);
    else if (state.selectedId === null) state.meetVillager();
  };
  return (
    <nav className="tabs" aria-label="Views">
      {(
        [
          ['world', 'World'],
          ['inspect', 'Villagers'],
          ['experiments', 'Compare worlds'],
        ] as const
      ).map(([tab, label]) => (
        <button
          key={tab}
          type="button"
          className="tab"
          aria-current={active === tab ? 'page' : undefined}
          disabled={!ready}
          onClick={() => go(tab)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}

/** Up to where every village is a name to click, and back. In the bar, because on phones an open panel covers the rest. */
function ValleyButton() {
  const several = useAppStore((s) => (s.world?.terrain.wilds.length ?? 0) > 0 && s.view === 'world');
  const zoomedOut = useAppStore((s) => s.zoomedOut);
  if (!several) return null;
  const show = () => {
    const { flyTo, shownVillage } = useAppStore.getState();
    flyTo(zoomedOut ? shownVillage : 'valley');
  };
  return (
    <button
      type="button"
      className="icon-button"
      onClick={show}
      aria-pressed={zoomedOut}
      aria-label="The whole valley"
      title="The whole valley"
    >
      <ValleyIcon />
    </button>
  );
}

/** Its own component, so the 10 Hz tick updates re-render only this span. */
function DayCounter() {
  const day = useAppStore(selectDay);
  const tick = useAppStore((s) => s.tick);
  const season = useAppStore((s) => s.stats?.season);
  // The experiment panel shows the experiment's own day; the main world's would only confuse.
  const experiment = useAppStore((s) => s.view === 'experiment');
  if (experiment) return null;
  return (
    <span className="day" data-testid="day" data-tick={tick}>
      Day {day}
      {season && <span className="season"> · {SEASON_NAMES[season]}</span>}
    </span>
  );
}
