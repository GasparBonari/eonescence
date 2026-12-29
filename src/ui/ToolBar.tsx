import { COMMAND_MESSAGES } from '../sim';
import { placementProblemAt, useAppStore } from '../state/store';
import { CHALLENGE_TEXT } from './challenges';
import { placePhrase } from './describe';
import { FoodIcon, PointerIcon, RainIcon, StormIcon, SunIcon } from './icons';

function Uses({ left }: { left: number }) {
  return <span className="uses">{left} left</span>;
}

export function ToolBar() {
  const tool = useAppStore((s) => s.tool);
  const weather = useAppStore((s) => s.stats?.weather ?? 'normal');
  const challenge = useAppStore((s) => s.challenge);
  const setTool = useAppStore((s) => s.setTool);
  const setWeather = useAppStore((s) => s.setWeather);
  const burst = useAppStore((s) => s.burst);
  const storm = useAppStore((s) => s.storm);
  const sky = useAppStore((s) => s.stats?.sky.kind ?? 'clear');
  const winter = useAppStore((s) => s.stats?.season === 'winter');
  // Rain ends a drought, and a thaw a winter; not while the last one still lasts.
  const burstReady = challenge?.kind === 'winter' ? winter && challenge.burstUntilTick === null : weather === 'drought';
  const over = challenge !== null && challenge.status !== 'playing';
  const dropsLeft = challenge?.dropsLeft ?? Infinity;
  const world = useAppStore((s) => s.world);
  const keyboardCell = useAppStore((s) => s.placementCell);
  const problem = keyboardCell !== null ? placementProblemAt(keyboardCell) : null;
  const announcement =
    world && keyboardCell !== null
      ? `Drop ${placePhrase(world.terrain, keyboardCell)}: ${problem ? COMMAND_MESSAGES[problem] : 'press Enter to drop'}`
      : '';
  // Watching a shared run: its interventions replay by themselves, so there is nothing to use.
  const watching = useAppStore((s) => s.watching !== null);
  if (watching) return null;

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
        title="Drop 12 portions of food: click the map, or use the arrow keys and Enter (Escape cancels)"
        aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Enter"
        data-add-food
      >
        <FoodIcon />
        <span>Add food</span>
        {challenge && <Uses left={challenge.dropsLeft} />}
      </button>
      {challenge ? (
        <button
          type="button"
          disabled={over || challenge.burstsLeft <= 0 || !burstReady}
          onClick={burst}
          title={burstReady ? CHALLENGE_TEXT[challenge.kind].burst.ready : CHALLENGE_TEXT[challenge.kind].burst.notYet}
        >
          {challenge.kind === 'winter' ? <SunIcon /> : <RainIcon />}
          <span>{CHALLENGE_TEXT[challenge.kind].burst.label}</span>
          <Uses left={challenge.burstsLeft} />
        </button>
      ) : (
        <>
          <button
            type="button"
            aria-pressed={weather === 'drought'}
            disabled={!world || weather === 'drought'}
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
          <button
            type="button"
            disabled={!world || weather === 'drought' || sky === 'clouds' || sky === 'storm'}
            onClick={storm}
            title={
              weather === 'drought'
                ? 'No storm comes in a drought'
                : sky === 'clouds' || sky === 'storm'
                  ? 'A storm is already on its way'
                  : 'Clouds gather now; the storm breaks a day later'
            }
          >
            <StormIcon />
            <span>Storm</span>
          </button>
        </>
      )}
      {tool === 'addFood' && (
        <p className="tool-hint panel">Click the map, or move with the arrow keys and press Enter.</p>
      )}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </nav>
  );
}
