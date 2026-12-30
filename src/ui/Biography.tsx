import { useMemo, useState } from 'react';
import type { Person } from '../sim';
import { useAppStore } from '../state/store';
import type { LifeDetail } from '../worker/protocol';
import { biography, sourceText } from './biographyText';
import { Linked, MARKED } from './Linked';

/** A village would close the panel its name is in. */
const PEOPLE = { ...MARKED, village: (name: string) => name };

/** Somebody's life in a few sentences and, if asked for, the records each of them comes from. */
export function Biography({
  info,
  name,
  detail,
  tick,
  onPerson,
}: {
  info: Person;
  name: string;
  detail: LifeDetail;
  tick: number;
  /** Opens somebody whose name is pressed. */
  onPerson: (id: number) => void;
}) {
  const firstYearDay = useAppStore((s) => s.world!.firstYearDay);
  const [withSources, setWithSources] = useState(false);
  const chapters = useMemo(
    () => biography(info, name, detail, PEOPLE, { tick, firstYearDay }),
    [info, name, detail, tick, firstYearDay],
  );
  return (
    <section aria-label="Biography" className="biography">
      {chapters.map(({ title, sentences }) => (
        <div key={title}>
          <h4>{title}</h4>
          {withSources ? (
            sentences.map(({ text, from }, n) => (
              <div key={n}>
                <p>
                  <Linked text={text} onPerson={onPerson} />
                </p>
                <ul className="fine-print">
                  {from.map((source, k) => (
                    <li key={k}>
                      <Linked text={sourceText(source, detail, PEOPLE)} onPerson={onPerson} />
                    </li>
                  ))}
                </ul>
              </div>
            ))
          ) : (
            <p>
              <Linked text={sentences.map(({ text }) => text).join(' ')} onPerson={onPerson} />
            </p>
          )}
        </div>
      ))}
      <button
        type="button"
        className="link small"
        aria-pressed={withSources}
        onClick={() => setWithSources(!withSources)}
      >
        {withSources ? 'Hide where this comes from' : 'Show where each sentence comes from'}
      </button>
    </section>
  );
}
