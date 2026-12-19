import { useEffect } from 'react';
import { Scene } from './scene/Scene';
import { startSimulation } from './state/simBridge';
import { OpeningPrompt, Toast } from './ui/Overlays';
import { ToolBar } from './ui/ToolBar';
import { TopBar } from './ui/TopBar';
import { VillagerPanel } from './ui/VillagerPanel';
import { WorldCard } from './ui/WorldCard';
import { useAppStore } from './state/store';
import { EndScreen } from './ui/EndScreen';
import { ExperimentView } from './ui/ExperimentView';
import { worldFromUrl } from './ui/seeds';
import { useKeyboardShortcuts } from './ui/useKeyboardShortcuts';

const DEFAULT_SEED = 'riverbend';

function CompareButton() {
  const startExperiment = useAppStore((s) => s.startExperiment);
  return (
    <button type="button" className="compare-button" onClick={startExperiment}>
      Compare worlds
    </button>
  );
}

export function App() {
  const view = useAppStore((s) => s.view);
  useEffect(() => {
    // A seed in the URL (?seed=…) recreates the same initial world.
    const { seed, mode } = worldFromUrl(DEFAULT_SEED);
    return startSimulation(seed, mode);
  }, []);
  useKeyboardShortcuts();

  return (
    <div className="app">
      <Scene />
      <div className="overlay">
        <TopBar />
        {view === 'experiment' ? (
          <ExperimentView />
        ) : (
          <>
            <WorldCard />
            <OpeningPrompt />
            <VillagerPanel />
            <ToolBar />
            <CompareButton />
            <EndScreen />
          </>
        )}
        <Toast />
      </div>
    </div>
  );
}
