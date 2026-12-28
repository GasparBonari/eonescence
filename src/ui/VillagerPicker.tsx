import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { isAlive, useAppStore } from '../state/store';
import { familiesOf } from './family';
import { findVillagers } from './findVillagers';
import { ChevronIcon } from './icons';

const LIST_ID = 'villager-list';
const NOBODY: readonly string[] = [];
const optionId = (id: number) => `villager-option-${id}`;

/** Everyone there has ever been: type part of a name, or go through the list. */
function VillagerList({ onClose }: { onClose: () => void }) {
  const villagers = useAppStore((s) => s.world?.villagers);
  const seed = useAppStore((s) => s.world?.seed) ?? '';
  const selectedId = useAppStore((s) => s.selectedId);
  const select = useAppStore((s) => s.select);
  const [typed, setTyped] = useState('');
  const [reached, setReached] = useState<number | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // As they were when the list opened, so nobody moves while you look for them.
  const [dead] = useState(() => new Set(villagers?.filter((v) => !isAlive(v.id)).map((v) => v.id)));

  const familyNames = villagers ? familiesOf(villagers, seed).names : NOBODY;
  const groups = useMemo(() => {
    const found = findVillagers(villagers ?? [], typed, familyNames);
    return [
      { label: 'Living', people: found.filter((v) => !dead.has(v.id)) },
      { label: 'Dead', people: found.filter((v) => dead.has(v.id)) },
    ].filter((group) => group.people.length > 0);
  }, [villagers, typed, dead, familyNames]);
  const shown = groups.flatMap((group) => group.people);
  // Where the arrow keys are: at first on whoever is in the panel, and after typing on the best match.
  const active = reached ?? (typed ? shown[0]?.id : selectedId) ?? null;

  useEffect(() => {
    // On a touch screen the keyboard would cover the list, so it waits for a tap on the search field.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    (touch ? list : search).current?.focus();
  }, []);
  useEffect(() => {
    if (active !== null) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (id: number) => {
    select(id);
    onClose();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const at = shown.findIndex((v) => v.id === active);
    const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? shown.length - 1 : at - 1 }[event.key];
    if (to !== undefined) setReached(shown[Math.min(Math.max(to, 0), shown.length - 1)]?.id ?? null);
    else if (event.key === 'Enter' && at >= 0) choose(shown[at]!.id);
    else if (event.key === 'Escape') onClose();
    else return;
    event.preventDefault();
    // Escape also closes the panel, and the arrow keys move a food drop.
    event.stopPropagation();
  };

  const activeOption = active === null ? undefined : optionId(active);
  return (
    <div className="villager-list" onKeyDown={onKeyDown}>
      <input
        ref={search}
        type="text"
        role="combobox"
        aria-label="Find a villager"
        aria-expanded="true"
        aria-controls={LIST_ID}
        aria-autocomplete="list"
        aria-activedescendant={activeOption}
        placeholder="Find a villager"
        autoComplete="off"
        spellCheck={false}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setReached(null);
        }}
      />
      <div
        ref={list}
        id={LIST_ID}
        role="listbox"
        aria-label="Villagers"
        aria-activedescendant={activeOption}
        tabIndex={-1}
      >
        {groups.map(({ label, people }) => (
          <div key={label} role="group" aria-label={label}>
            <p aria-hidden="true">
              {label} <span>{people.length}</span>
            </p>
            {people.map((v) => (
              <div
                key={v.id}
                id={optionId(v.id)}
                role="option"
                aria-selected={v.id === active}
                className={v.id === selectedId ? 'current' : undefined}
                // Keeps the focus where it is: losing it closes the list.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(v.id)}
              >
                <span>{v.name}</span> <span className="muted">{familyNames[v.id]}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="muted" role="status">
        {shown.length === 0 && `Nobody called “${typed.trim()}” has lived here.`}
      </p>
    </div>
  );
}

/**
 * The name at the top of the panel, which opens the list of villagers: the
 * keyboard and screen reader route to every one of them. The panel is drawn
 * again with every snapshot; this only when the name changes.
 */
export const VillagerPicker = memo(function VillagerPicker({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="villager-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <h2>
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          title="Show another villager"
          onClick={() => setOpen(!open)}
        >
          <span>{name}</span>
          <ChevronIcon />
        </button>
      </h2>
      {open && (
        <VillagerList
          onClose={() => {
            button.current?.focus();
            setOpen(false);
          }}
        />
      )}
    </div>
  );
});
