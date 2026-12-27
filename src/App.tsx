import { useEffect, useState } from 'react';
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
import { sharedRunFrom } from './ui/runs';
import { loadBests } from './storage/results';
import { useKeyboardShortcuts } from './ui/useKeyboardShortcuts';
import { Chronicle } from './ui/Chronicle';
import { CreateVillager } from './ui/CreateVillager';
import { SavedVillages } from './ui/SavedVillages';
import { HowItLearns } from './ui/HowItLearns';
import { ErrorBoundary, FatalScreen, Loading, NoWebGL, webglAvailable } from './ui/AppStatus';

const DEFAULT_SEED = 'riverbend';

export function App() {
  const [webgl] = useState(webglAvailable);
  if (!webgl) {
    return (
      <div className="app">
        <NoWebGL />
      </div>
    );
  }
  return (
    <ErrorBoundary>
      <Village />
    </ErrorBoundary>
  );
}

function Village() {
  const view = useAppStore((s) => s.view);
  const fatal = useAppStore((s) => s.fatal);
  useEffect(() => {
    void loadBests().then((bests) => useAppStore.setState({ bests }));
    // A share link opens its run to watch. Any other address opens the last village played of the seed it names, or of
    // any seed if it names none, and starts one if there is none.
    const shared = sharedRunFrom(window.location.search);
    if (shared) {
      useAppStore.setState({ watching: { seed: shared.seed, version: shared.version }, promptDismissed: true });
      return startSimulation({ kind: 'watch', seed: shared.seed, mode: shared.challenge, replay: shared.log });
    }
    const { seed, mode } = worldFromUrl();
    return startSimulation({ kind: 'latest', mode, seed, fresh: seed ?? DEFAULT_SEED });
  }, []);
  useKeyboardShortcuts();

  if (fatal !== null) {
    return (
      <div className="app">
        <Scene />
        <FatalScreen message={fatal} />
      </div>
    );
  }
  return (
    <div className="app">
      <Scene />
      <Loading />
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
            <EndScreen />
          </>
        )}
        <Toast />
      </div>
      <HowItLearns />
      <CreateVillager />
      <SavedVillages />
      <Chronicle />
    </div>
  );
}
