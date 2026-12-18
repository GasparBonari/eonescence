import { selectDay, useAppStore } from '../state/store';
import { SPEEDS, type Speed } from '../worker/protocol';
import { LogoIcon, PauseIcon, PlayIcon } from './icons';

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
      <div className="time-controls">
        <DayCounter />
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
