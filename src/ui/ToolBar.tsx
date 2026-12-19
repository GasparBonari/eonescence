import { useAppStore } from '../state/store';
import { FoodIcon, PointerIcon, RainIcon, SunIcon } from './icons';

function Uses({ left }: { left: number }) {
  return <span className="uses">{left} left</span>;
}

export function ToolBar() {
  const tool = useAppStore((s) => s.tool);
  const weather = useAppStore((s) => s.stats?.weather ?? 'normal');
  const challenge = useAppStore((s) => s.challenge);
  const setTool = useAppStore((s) => s.setTool);
  const setWeather = useAppStore((s) => s.setWeather);
  const rainBurst = useAppStore((s) => s.rainBurst);
  const over = challenge !== null && challenge.status !== 'playing';
  const dropsLeft = challenge?.dropsLeft ?? Infinity;

  return (
    <nav className="tool-bar panel" aria-label="Tools">
      <button type="button" aria-pressed={tool === 'select'} onClick={() => setTool('select')}>
        <PointerIcon />
        <span>Select</span>
      </button>
      <button
        type="button"
        aria-pressed={tool === 'addFood'}
        disabled={over || dropsLeft <= 0}
        onClick={() => setTool(tool === 'addFood' ? 'select' : 'addFood')}
        title="Drop 12 portions of food (Escape to cancel)"
      >
        <FoodIcon />
        <span>Add food</span>
        {challenge && <Uses left={challenge.dropsLeft} />}
      </button>
      {challenge ? (
        <button
          type="button"
          disabled={over || challenge.rainBurstsLeft <= 0 || weather !== 'drought'}
          onClick={rainBurst}
          title={weather === 'drought' ? 'Two days of normal regrowth' : 'Rain bursts work during the drought'}
        >
          <RainIcon />
          <span>Rain burst</span>
          <Uses left={challenge.rainBurstsLeft} />
        </button>
      ) : (
        <>
          <button
            type="button"
            aria-pressed={weather === 'drought'}
            disabled={weather === 'drought'}
            onClick={() => setWeather('drought')}
            title="Start a drought"
          >
            <SunIcon />
            <span>Drought</span>
          </button>
          <button
            type="button"
            disabled={weather === 'normal'}
            onClick={() => setWeather('normal')}
            title="Bring back normal rainfall"
          >
            <RainIcon />
            <span>Rain</span>
          </button>
        </>
      )}
    </nav>
  );
}
