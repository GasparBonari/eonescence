import { useAppStore } from '../state/store';

export function VillagerPanel() {
  const villager = useAppStore((s) => (s.selectedId === null ? null : s.villagers[s.selectedId]));
  const select = useAppStore((s) => s.select);
  if (!villager) return null;

  return (
    <aside className="villager-panel panel" aria-label={`Selected villager: ${villager.name}`}>
      <div className="panel-heading">
        <h2>{villager.name}</h2>
        <button type="button" onClick={() => select(null)} aria-label="Close (Escape)">
          ×
        </button>
      </div>
      <p className="muted">Wandering. Needs, routes and learned preferences arrive in milestones 1 and 2.</p>
    </aside>
  );
}
