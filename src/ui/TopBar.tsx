import { selectDay, useAppStore } from '../state/store';
import { SPEEDS } from '../worker/protocol';

export function TopBar() {
  const paused = useAppStore((s) => s.paused);
  const speed = useAppStore((s) => s.speed);
  const togglePaused = useAppStore((s) => s.togglePaused);
  const setSpeed = useAppStore((s) => s.setSpeed);

  return (
    <header className="top-bar panel">
      <h1 className="wordmark">Eonescence</h1>
      <DayCounter />
      <div className="controls" role="group" aria-label="Time controls">
        <button type="button" onClick={togglePaused} aria-pressed={paused} title="Pause (Space)">
          {paused ? 'Resume' : 'Pause'}
        </button>
        {SPEEDS.map((s) => (
          <button key={s} type="button" onClick={() => setSpeed(s)} aria-pressed={speed === s}>
            {s}×
          </button>
        ))}
      </div>
    </header>
  );
}

/** Its own component, so the 10 Hz tick updates re-render only this span. */
function DayCounter() {
  const day = useAppStore(selectDay);
  const tick = useAppStore((s) => s.tick);
  return (
    <span className="day" data-testid="day" data-tick={tick}>
      Day {day}
    </span>
  );
}
