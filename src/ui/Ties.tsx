import { worthSoFar, type Tie } from '../sim';
import { isAlive } from '../state/store';
import type { AncestorDetail, VillagerDetail } from '../worker/protocol';
import { signed } from './describe';
import { careText, dayCompanyText, experiencesOf, lossText, tieName, tiesText } from './tieText';

/** So many people are shown at either end of the list at first. */
const SHOWN = 3;
/** Bars never get shorter than this scale, so small values don't fill the bar. */
const MIN_SCALE = 50;

/** What someone knows of a villager's ties: all the people it keeps in mind, or of the buried those who did it most good. */
export function tiesOf(detail: VillagerDetail | AncestorDetail): readonly Tie[] {
  return detail.buried ? detail.closest : detail.mind.beliefs.ties;
}

/** For a list in which the living and the dead stand together. */
export const orDead = (nameOf: (id: number) => string) => (id: number) =>
  isAlive(id) ? nameOf(id) : `${nameOf(id)} (dead)`;

/** What people have been worth to a villager, and what each tie comes from: only what it lived through, never the hidden nature behind it. */
export function TiesSection({
  name,
  sociability,
  detail,
  nameOf,
}: {
  name: string;
  /** Null once it is dead: it cares for nobody any more. */
  sociability: number | null;
  detail: VillagerDetail | AncestorDetail;
  nameOf: (id: number) => string;
}) {
  const ties = [...tiesOf(detail)].sort((a, b) => worthSoFar(b) - worthSoFar(a));
  if (detail.buried && ties.length === 0) return null;
  const living = !detail.buried && detail.alive;
  return (
    <section aria-label={`What ${name} has learned about people`} data-testid="ties" className="ties-learned">
      <h3>About people</h3>
      <p className="learned-summary">
        {tiesText(name, ties, living, living ? orDead(nameOf) : nameOf)} {lossText(detail.diary, living, nameOf)}
      </p>
      {ties.length > 0 && (
        <People ties={ties} partner={detail.buried ? null : detail.partner} sociability={sociability} nameOf={nameOf} />
      )}
      <p className="fine-print">
        Points of its needs: + is what someone gave it, − what they cost it.
        {!detail.buried && ` ${dayCompanyText(detail.mind.beliefs.company)}`}
      </p>
    </section>
  );
}

function People({
  ties,
  partner,
  sociability,
  nameOf,
}: {
  ties: readonly Tie[];
  partner: number | null;
  sociability: number | null;
  nameOf: (id: number) => string;
}) {
  const scale = Math.max(MIN_SCALE, ...ties.map((t) => Math.abs(worthSoFar(t))));
  const rows = (some: readonly Tie[]) => (
    <ul className="prefs">
      {some.map((tie) => {
        const worth = worthSoFar(tie);
        const width = `${(Math.abs(worth) / scale) * 50}%`;
        const as = tieName(tie);
        return (
          <li key={tie.id} className="pref tie">
            <span className="pref-name">{nameOf(tie.id)}</span>
            <span className="pref-bar" aria-hidden="true">
              <span
                className={worth >= 0 ? 'pos' : 'neg'}
                style={worth >= 0 ? { left: '50%', width } : { right: '50%', width }}
              />
            </span>
            <span className="pref-value">{signed(worth, 0)}</span>
            <span className="pref-note tie-name">
              {[
                tie.id === partner ? 'Partner' : as && (as === 'friend' ? 'Friend' : 'Rival'),
                !isAlive(tie.id) && 'Dead',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <ul className="pref-note tie-experiences">
              {experiencesOf(tie).map((line) => (
                <li key={line}>{line}</li>
              ))}
              {sociability !== null && isAlive(tie.id) && <li className="tie-care">{careText(tie, sociability)}</li>}
            </ul>
          </li>
        );
      })}
    </ul>
  );
  if (ties.length <= 2 * SHOWN) return rows(ties);
  return (
    <>
      {rows(ties.slice(0, SHOWN))}
      <details>
        <summary>The {ties.length - 2 * SHOWN} in between</summary>
        {rows(ties.slice(SHOWN, -SHOWN))}
      </details>
      <h4>Least worth to it</h4>
      {rows(ties.slice(-SHOWN))}
    </>
  );
}
