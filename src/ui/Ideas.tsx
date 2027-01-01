import { useEffect, useMemo, useRef } from 'react';
import { IDEAS, type Idea } from '../sim';
import { sendCommand } from '../state/simBridge';
import { selectDay, useAppStore } from '../state/store';
import { plural } from './describe';
import { familiesOf, fullName } from './family';
import {
  belowText,
  branchesOf,
  comingText,
  IDEA_TITLES,
  ideaText,
  learnedText,
  todayText,
  wayTo,
  type Branch,
} from './ideaText';
import { Linked, MARKED } from './Linked';

export interface IdeaShown {
  idea: Idea;
  /** To whom the way is shown. Null for whoever alive learned it last of those who have it from the first finder. */
  to: number | null;
}

/**
 * The family tree of an idea, one way through it at a time: from whoever found it out to somebody, and at each step
 * everyone else who had it from the same person.
 */
export function Ideas({ shown, onShow }: { shown: IdeaShown; onShow: (shown: IdeaShown) => void }) {
  const day = useAppStore(selectDay);
  useEffect(() => sendCommand({ type: 'ideas' }), [day]);
  const world = useAppStore((s) => s.world);
  const herb = useAppStore((s) => s.stats?.herbs.found?.herb ?? null);
  const tree = useAppStore((s) => s.ideas?.[shown.idea]);
  const branches = useMemo(() => branchesOf(tree?.knowers ?? []), [tree]);
  const last = useRef<HTMLLIElement>(null);
  const turned = useRef(false);
  useEffect(() => {
    // Whoever was pressed is the last on the way now, and has the focus.
    if (turned.current) last.current?.focus();
    turned.current = false;
  }, [shown.to]);
  if (!world || !tree) return <p className="muted">Asking who had it from whom…</p>;

  const { idea } = shown;
  const people = world.villagers;
  const several = tree.villages.length > 1;
  const village = (n: number) => useAppStore.getState().stats?.villages[n]?.name ?? 'another village';
  const families = familiesOf(people, world.seed);
  const all = [...branches.values()];
  const living = all.filter(({ knower }) => knower.now !== 'dead');
  const first = all[0]?.knower.id;
  const fromFirst = living.filter(({ knower }) => wayTo(branches, knower.id)[0] === first);
  const to =
    shown.to !== null && branches.has(shown.to)
      ? shown.to
      : (fromFirst.at(-1) ?? living.at(-1) ?? all.at(-1))?.knower.id;
  const way = to === undefined ? [] : wayTo(branches, to);
  const turn = (id: number) => {
    turned.current = id !== shown.to;
    onShow({ idea, to: id });
  };
  const plain = (id: number) => people[id]?.name ?? 'Someone';
  const options = (those: readonly Branch[]) =>
    those
      .map(({ knower: { id } }) => ({ id, name: people[id] ? fullName(people[id], families) : 'Someone' }))
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ));
  /** Those who had it from the same person, or from nobody. */
  const list = (ids: readonly number[], title: string, open: boolean, next?: number) =>
    ids.length > (next === undefined ? 0 : 1) && (
      <details open={open}>
        <summary>{title}</summary>
        <div className="people">
          {ids.map((id) => {
            const branch = branches.get(id)!;
            const dead = branch.knower.now === 'dead';
            return (
              <button
                key={id}
                type="button"
                className={`person${dead ? ' dead' : ''}`}
                aria-current={id === next || undefined}
                onClick={() => turn(id)}
              >
                <span className="person-name">
                  {dead && '† '}
                  {plain(id)}
                </span>
                <span className="person-family">{belowText(branch)}</span>
              </button>
            );
          })}
        </div>
      </details>
    );
  const roots = all.filter(({ parent }) => parent === null).map(({ knower }) => knower.id);

  return (
    <section aria-label="Ideas" className="ideas">
      <div className="subjects" role="group" aria-label="Which idea">
        {IDEAS.map((of) => (
          <button key={of} type="button" aria-pressed={of === idea} onClick={() => onShow({ ...shown, idea: of })}>
            {IDEA_TITLES[of]}
          </button>
        ))}
      </div>
      {ideaText(idea, tree, herb, MARKED.person).map((text) => (
        <p key={text}>
          <Linked text={text} />
        </p>
      ))}
      {several && all.length > 0 && (
        <dl className="comings" data-testid="comings">
          {tree.villages.map((coming, n) => (
            <div key={n}>
              <dt>
                {coming ? (
                  <button type="button" className="name-link" onClick={() => turn(coming.id)}>
                    {village(n)}
                  </button>
                ) : (
                  village(n)
                )}
              </dt>
              <dd>
                <Linked text={comingText(coming, branches, idea, herb, world.firstYearDay, MARKED.person, village)} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {way.length > 0 && (
        <>
          <label>
            How it came to{' '}
            <select value={to} onChange={(e) => onShow({ idea, to: Number(e.target.value) })}>
              {living.length > 0 && <optgroup label="Alive today">{options(living)}</optgroup>}
              {living.length < all.length && (
                <optgroup label="No longer alive">
                  {options(all.filter(({ knower }) => knower.now === 'dead'))}
                </optgroup>
              )}
            </select>
          </label>
          {list(roots, `${plural(roots.length, 'person', 'people')} had it from nobody who knew it`, false, way[0])}
          <ol className="timeline">
            {way.map((id, k) => {
              const { knower, parent, pupils } = branches.get(id)!;
              const next = way[k + 1];
              // The one before is a link already.
              const from = parent === null ? MARKED.person : plain;
              const had = plural(pupils.length, 'person', 'people');
              return (
                <li key={id} ref={next === undefined ? last : undefined} tabIndex={-1}>
                  <strong>
                    <Linked text={MARKED.person(id)} />
                  </strong>
                  <p>
                    <Linked text={`${learnedText(knower, idea, herb, world.firstYearDay, from, village)}.`} />
                  </p>
                  <p className="timeline-day">
                    {several && `Lived in ${village(knower.village)} then. `}
                    {todayText(knower)}
                  </p>
                  {list(pupils, `${had} first had it from ${plain(id)}`, next === undefined, next)}
                </li>
              );
            })}
          </ol>
          <p className="fine-print">
            Everyone stands after the person they first had it from, whatever they lived through or heard later. † has
            died. Babies aren’t counted: they forget everything when they first leave home.
          </p>
        </>
      )}
    </section>
  );
}
