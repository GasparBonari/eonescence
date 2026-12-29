import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sendCommand } from '../state/simBridge';
import { useAppStore } from '../state/store';
import { VILLAGE_NAME_MAX_LENGTH, type SavedVillage } from '../storage/villages';
import { randomSeed } from './seeds';
import { openProblemText, villageFacts, villageTitle } from './villageText';

/** One saved village: open it, name it, or delete it after asking. */
function VillageRow({ village, open, now }: { village: SavedVillage; open: boolean; now: number }) {
  const startWorld = useAppStore((s) => s.startWorld);
  // The one being played goes on meanwhile.
  const tick = useAppStore((s) => (open ? s.tick : village.tick));
  const alive = useAppStore((s) => (open && s.stats ? s.stats.alive : village.alive));
  const [doing, setDoing] = useState<'rename' | 'delete' | null>(null);
  /** What was being done, whose button gets the focus back. */
  const [did, setDid] = useState<typeof doing>(null);
  const title = villageTitle(village);
  const problem = openProblemText(village);
  const stop = () => {
    setDid(doing);
    setDoing(null);
  };
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (name && name !== village.name) sendCommand({ type: 'renameVillage', id: village.id, name });
    stop();
  };

  if (doing === 'rename')
    return (
      <li>
        <form className="rename" onSubmit={rename}>
          <input
            name="name"
            type="text"
            aria-label={`New name for ${title}`}
            defaultValue={village.name}
            maxLength={VILLAGE_NAME_MAX_LENGTH}
            autoComplete="off"
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.preventDefault(); // Only this, not the whole dialog.
              stop();
            }}
          />
          <button type="submit" className="primary small">
            Save
          </button>
          <button type="button" className="link" onClick={stop}>
            Cancel
          </button>
        </form>
      </li>
    );
  if (doing === 'delete')
    return (
      <li>
        <p className="saved-name">
          Delete <strong>{title}</strong> for good? It can&apos;t be brought back.
        </p>
        <button
          type="button"
          className="danger small"
          onClick={() => sendCommand({ type: 'deleteVillage', id: village.id })}
        >
          Delete for good
        </button>
        <button type="button" className="link" autoFocus onClick={stop}>
          Keep it
        </button>
      </li>
    );
  return (
    <li>
      <p className="saved-name">
        <strong>{title}</strong>
        <span className="muted">{villageFacts({ ...village, tick, alive }, now, open)}</span>
        {problem && <span className="muted">{problem}</span>}
      </p>
      {!open && !problem && (
        <button
          type="button"
          className="primary small"
          aria-label={`Open ${title}`}
          onClick={() => startWorld({ kind: 'saved', id: village.id })}
        >
          Open
        </button>
      )}
      {village.mode === 'sandbox' && (
        <button
          type="button"
          className="link"
          aria-label={`Rename ${title}`}
          autoFocus={did === 'rename'}
          onClick={() => setDoing('rename')}
        >
          Rename
        </button>
      )}
      {!open && (
        <button
          type="button"
          className="link"
          aria-label={`Delete ${title}`}
          autoFocus={did === 'delete'}
          onClick={() => setDoing('delete')}
        >
          Delete
        </button>
      )}
    </li>
  );
}

/** Every village kept in this browser. */
export function SavedVillages() {
  const open = useAppStore((s) => s.savedVillagesOpen);
  const setOpen = useAppStore((s) => s.setSavedVillagesOpen);
  const villages = useAppStore((s) => s.villages);
  const openVillage = useAppStore((s) => s.openVillage);
  const startWorld = useAppStore((s) => s.startWorld);
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const now = useAppStore((s) => s.villagesListedAt);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  useEffect(() => {
    // Deleting takes the button that was pressed with it.
    if (ref.current?.open && !ref.current.contains(document.activeElement)) close.current?.focus();
  }, [villages]);

  return (
    <dialog
      ref={ref}
      className="how-it-learns create-villager"
      aria-labelledby="saved-villages-title"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      {open && (
        <div className="how-content">
          <header className="how-head">
            <h2 id="saved-villages-title">Saved villages</h2>
            <button ref={close} type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
              ✕
            </button>
          </header>
          {villages === null ? (
            <p>Saving isn&apos;t available in this browser, so no village can be kept.</p>
          ) : (
            <>
              <p className="muted">
                Kept in this browser as you play. Time stands still in a village while it isn&apos;t open.
              </p>
              <ul className="saved-villages">
                {villages.map((v) => (
                  <VillageRow key={v.id} village={v} open={v.id === openVillage} now={now} />
                ))}
              </ul>
            </>
          )}
          <div className="world-actions">
            <button
              type="button"
              className="primary small"
              onClick={() => startWorld({ kind: 'new', seed: randomSeed(), mode: 'sandbox' })}
            >
              Start a new village
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
