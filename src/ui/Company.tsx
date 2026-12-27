import type { Fact } from '../sim';
import type { AncestorDetail, VillagerDetail } from '../worker/protocol';
import { closestText, dayCompanyText, signed } from './describe';

/** So many people are shown at either end of the list at first. */
const SHOWN = 3;
/** Bars never get shorter than this scale (points a day), so small values don't fill the bar. */
const MIN_SCALE = 20;

type Known = Fact & { id: number };

const togetherText = (days: number) => `${days < 0.95 ? 'Less than a day' : `${days.toFixed(1)} days`} together`;

/** What a villager has found out about people's company: only what it did for its own need, never the hidden nature behind it. */
export function CompanySection({
  name,
  detail,
  nameOf,
}: {
  name: string;
  detail: VillagerDetail | AncestorDetail;
  nameOf: (id: number) => string;
}) {
  const inLife = !detail.buried && detail.alive;
  // Of the buried only those whose company did them most good are kept.
  if (detail.buried && detail.closest.length === 0) return null;
  return (
    <section aria-label={`What ${name} has learned about people`} data-testid="company" className="company-learned">
      <h3>About people</h3>
      <p className="learned-summary">{closestText(name, detail.closest, inLife, nameOf)}</p>
      {!detail.buried && <People sense={detail.mind.beliefs.company} nameOf={nameOf} />}
    </section>
  );
}

function People({
  sense,
  nameOf,
}: {
  sense: VillagerDetail['mind']['beliefs']['company'];
  nameOf: (id: number) => string;
}) {
  const people = [...sense.people].sort((a, b) => b.mean - a.mean);
  const scale = Math.max(MIN_SCALE, ...people.map((p) => Math.abs(p.mean)));
  const all = people.length <= 2 * SHOWN;
  const rows = (some: readonly Known[]) => (
    <ul className="prefs">
      {some.map((p) => {
        const width = `${(Math.abs(p.mean) / scale) * 50}%`;
        return (
          <li key={p.id} className="pref">
            <span className="pref-name">{nameOf(p.id)}</span>
            <span className="pref-bar" aria-hidden="true">
              <span
                className={p.mean >= 0 ? 'pos' : 'neg'}
                style={p.mean >= 0 ? { left: '50%', width } : { right: '50%', width }}
              />
            </span>
            <span className="pref-value">{signed(p.mean, 0)}</span>
            <span className="pref-note">{togetherText(p.count)}</span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <>
      {people.length > 0 && (
        <>
          {rows(all ? people : people.slice(0, SHOWN))}
          {!all && (
            <>
              <h4>Least good</h4>
              {rows(people.slice(-SHOWN))}
              <details>
                <summary>The {people.length - 2 * SHOWN} in between</summary>
                {rows(people.slice(SHOWN, -SHOWN))}
              </details>
            </>
          )}
        </>
      )}
      <p className="fine-print">{dayCompanyText(sense)}</p>
    </>
  );
}
