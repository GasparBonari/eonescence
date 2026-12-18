import { useEffect } from 'react';
import { Scene } from './scene/Scene';
import { startSimulation } from './state/simBridge';
import { OpeningPrompt, Toast } from './ui/Overlays';
import { ToolBar } from './ui/ToolBar';
import { TopBar } from './ui/TopBar';
import { VillagerPanel } from './ui/VillagerPanel';
import { WorldCard } from './ui/WorldCard';
import { useKeyboardShortcuts } from './ui/useKeyboardShortcuts';

const DEFAULT_SEED = 'riverbend';

/** A seed in the URL (?seed=…) recreates the same initial world. */
function seedFromUrl(): string {
  return new URLSearchParams(window.location.search).get('seed')?.trim() || DEFAULT_SEED;
}

export function App() {
  useEffect(() => startSimulation(seedFromUrl()), []);
  useKeyboardShortcuts();

  return (
    <div className="app">
      <Scene />
      <div className="overlay">
        <TopBar />
        <WorldCard />
        <OpeningPrompt />
        <VillagerPanel />
        <Toast />
        <ToolBar />
      </div>
    </div>
  );
}
