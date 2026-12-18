import { useEffect } from 'react';
import { Scene } from './scene/Scene';
import { startSimulation } from './state/simBridge';
import { TopBar } from './ui/TopBar';
import { VillagerPanel } from './ui/VillagerPanel';
import { WorldPanel } from './ui/WorldPanel';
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
        <WorldPanel />
        <VillagerPanel />
        <p className="hint panel">Drag to pan · scroll to zoom · click a villager to select · Space to pause</p>
      </div>
    </div>
  );
}
