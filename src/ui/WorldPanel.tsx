import { useAppStore } from '../state/store';

/** Upper left: place name, real counts and an honest label for the current behaviour. */
export function WorldPanel() {
  const population = useAppStore((s) => s.villagers.length);
  const seed = useAppStore((s) => s.seed);

  return (
    <section className="world-panel panel" aria-label="World">
      <h2>Riverbend</h2>
      <p>{population} villagers</p>
      {seed && <p className="muted">Seed “{seed}”</p>}
      <p className="notice">Prototype: villagers wander at random. Foraging arrives in milestone 1.</p>
    </section>
  );
}
