import { useAppStore } from '../state/store';
import { FoodIcon, PointerIcon, RainIcon, SunIcon } from './icons';

export function ToolBar() {
  const tool = useAppStore((s) => s.tool);
  const weather = useAppStore((s) => s.stats?.weather ?? 'normal');
  const setTool = useAppStore((s) => s.setTool);
  const setWeather = useAppStore((s) => s.setWeather);

  return (
    <nav className="tool-bar panel" aria-label="Tools">
      <button type="button" aria-pressed={tool === 'select'} onClick={() => setTool('select')}>
        <PointerIcon />
        <span>Select</span>
      </button>
      <button
        type="button"
        aria-pressed={tool === 'addFood'}
        onClick={() => setTool(tool === 'addFood' ? 'select' : 'addFood')}
        title="Drop 12 portions of food (Escape to cancel)"
      >
        <FoodIcon />
        <span>Add food</span>
      </button>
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
    </nav>
  );
}
