import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { HAIR } from '../scene/palette';
import { isAlive, useAppStore } from '../state/store';
import type { AncestorDetail, VillagerDetail } from '../worker/protocol';
import { dayOf } from './describe';
import { ancestorsOf, familiesOf, familyNameText, fullName, partnersOf, siblingsOf, type Families } from './family';
import type { Person } from '../sim';

/**
 * So many generations are drawn above and below someone. Opening whoever is at the edge shows the ones after that.
 * With three above, someone's own parents would be too far apart for the panel.
 */
const UP = 2;
const DOWN = 2;

interface Shown {
  people: readonly Person[];
  families: Families;
  /** Shows someone else in the panel. */
  open: (id: number) => void;
}

/** Someone, as a button that opens them. */
function PersonButton({
  id,
  shown,
  note,
  more,
  own = false,
  tabIndex = 0,
}: {
  id: number;
  shown: Shown;
  note?: string | undefined;
  /** Its family goes on beyond what is drawn. */
  more?: string | undefined;
  /** Whoever the tree is of. */
  own?: boolean;
  tabIndex?: number;
}) {
  const p = shown.people[id]!;
  const dead = !isAlive(id);
  const about = [
    fullName(p, shown.families),
    p.parents ? p.born !== null && `born on day ${dayOf(p.born)}` : p.created ? 'made by you' : 'a settler',
    dead && 'dead',
    note,
    more,
  ].filter(Boolean);
  return (
    <button
      type="button"
      className={`person${dead ? ' dead' : ''}`}
      aria-label={about.join(', ')}
      aria-current={own || undefined}
      title={about.join(', ')}
      tabIndex={tabIndex}
      onClick={() => shown.open(id)}
    >
      <span className="person-name">
        <span className="hair" style={{ background: HAIR[p.hair] }} />
        {p.name}
      </span>
      <span className="person-family">
        {dead && '† '}
        {shown.families.names[id]}
      </span>
      {more && (
        <span className="more" aria-hidden="true">
          ⋯
        </span>
      )}
    </button>
  );
}

function Parents({ of, left, shown }: { of: number; left: number; shown: Shown }) {
  const parents = shown.people[of]?.parents;
  if (!parents || left === 0) return null;
  return (
    <ul className="up">
      {parents.map((id) => (
        <li key={id}>
          <PersonButton
            id={id}
            shown={shown}
            tabIndex={-1}
            more={left === 1 && shown.people[id]!.parents ? 'open to see its parents' : undefined}
          />
          <Parents of={id} left={left - 1} shown={shown} />
        </li>
      ))}
    </ul>
  );
}

function Children({ of, left, shown }: { of: number; left: number; shown: Shown }) {
  const children = shown.families.children[of]!;
  if (children.length === 0 || left === 0) return null;
  return (
    <ul className="down">
      {children.map((id) => (
        <li key={id}>
          <PersonButton
            id={id}
            shown={shown}
            tabIndex={-1}
            more={left === 1 && shown.families.children[id]!.length > 0 ? 'open to see its children' : undefined}
          />
          <Children of={id} left={left - 1} shown={shown} />
        </li>
      ))}
    </ul>
  );
}

/** The arrow keys go to whoever is drawn nearest in that direction: the row above are parents, the one below children. */
function moveInTree(event: KeyboardEvent<HTMLDivElement>): void {
  const way = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
  if (!way) return;
  event.preventDefault();
  // The arrow keys also move a food drop.
  event.stopPropagation();
  const middle = (b: Element) => {
    const { left, top, width, height } = b.getBoundingClientRect();
    return [left + width / 2, top + height / 2] as const;
  };
  const from = middle(event.target as Element);
  let next: HTMLButtonElement | null = null;
  let least = Infinity;
  for (const button of event.currentTarget.querySelectorAll('button')) {
    const [dx, dy] = middle(button).map((at, i) => at - from[i]!) as [number, number];
    const along = way[0] ? dx * way[0] : dy * way[1]!;
    const aside = Math.abs(way[0] ? dy : dx);
    // Sideways only along the row; up and down first to the nearest row, there to whoever is closest.
    if (along < 1 || (way[0] && aside > 1)) continue;
    const far = way[0] ? along : along * 1000 + aside;
    if (far >= least) continue;
    least = far;
    next = button;
  }
  next?.focus();
}

function FamilyTree({ info, shown }: { info: Person; shown: Omit<Shown, 'open'> }) {
  const select = useAppStore((s) => s.select);
  const own = useRef<HTMLDivElement>(null);
  const openedHere = useRef(false);
  useEffect(() => {
    // Whoever was opened is in the middle now, and so is the focus, if it was here.
    if (openedHere.current) own.current?.querySelector('button')?.focus();
    openedHere.current = false;
    own.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [info.id]);
  const open = (id: number) => {
    if (id === info.id) return;
    openedHere.current = true;
    select(id);
  };
  const all = { ...shown, open };
  return (
    <div
      className="family-tree"
      role="group"
      aria-label={`Family tree of ${info.name}. The arrow keys move through it, Enter opens someone.`}
      onKeyDown={moveInTree}
    >
      <div>
        <Parents of={info.id} left={UP} shown={all} />
        <div ref={own}>
          <PersonButton id={info.id} shown={all} own />
        </div>
        <Children of={info.id} left={DOWN} shown={all} />
      </div>
    </div>
  );
}

function People({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h4>{title}</h4>
      <div className="people">{children}</div>
    </section>
  );
}

/** Its family: a tree of those it comes from and those who come from it, and whoever else belongs to it. */
export function FamilySection({ info, detail }: { info: Person; detail: VillagerDetail | AncestorDetail | null }) {
  const people = useAppStore((s) => s.world!.villagers);
  const seed = useAppStore((s) => s.world!.seed);
  const select = useAppStore((s) => s.select);
  const families = familiesOf(people, seed);
  const shown = { people, families, open: select };
  const siblings = siblingsOf(people, families, info.id);
  const partners = partnersOf(detail?.diary ?? []);
  const tookIn = (detail?.diary ?? []).flatMap((e) => (e.kind === 'tookIn' ? [e.babyId] : []));
  const takenInBy = (detail?.diary ?? []).flatMap((e) => (e.kind === 'takenIn' ? [e.neighbourId] : []));
  const first = ancestorsOf(people, info.id).filter((id) => !people[id]!.parents);
  const list = (ids: readonly number[]) => ids.map((id) => <PersonButton key={id} id={id} shown={shown} />);
  return (
    <>
      <section aria-label="Family" data-testid="family-tab">
        <h3>{fullName(info, families)}</h3>
        <p>{familyNameText(info, people, families, isAlive)}</p>
        <FamilyTree info={info} shown={{ people, families }} />
        <p className="fine-print">
          {info.parents
            ? 'Parents are above, children below. Open anyone to see their family.'
            : `${info.name} came from elsewhere, and nobody knows its parents. Children are below.`}{' '}
          † has died. ⋯ means the family goes on. The dot is the colour of their hair.
        </p>
      </section>
      {partners.length > 0 && (
        <People title={partners.length === 1 ? 'Partner' : 'Partners, first to last'}>
          {partners.map(({ id, parted }) => (
            <PersonButton key={id} id={id} shown={shown} note={parted ? 'parted' : undefined} />
          ))}
        </People>
      )}
      {siblings.length > 0 && (
        <People title="Brothers and sisters">
          {siblings.map(({ id, both }) => (
            <PersonButton key={id} id={id} shown={shown} note={both ? undefined : 'one parent in common'} />
          ))}
        </People>
      )}
      {tookIn.length > 0 && <People title="Took in">{list(tookIn)}</People>}
      {takenInBy.length > 0 && <People title="Taken in by">{list(takenInBy)}</People>}
      {first.length > 2 && (
        <details>
          <summary>The {first.length} it goes back to, who came from elsewhere</summary>
          <div className="people">{list(first)}</div>
        </details>
      )}
    </>
  );
}
