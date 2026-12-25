import { useState } from 'react';
import type { VillagerDetail } from '../worker/protocol';
import { diaryDays, latestLines, type DiaryTopic } from './diaryText';

const TOPIC_LABELS: Record<DiaryTopic, string> = { learned: 'Learned', did: 'Did', survived: 'Survived', life: 'Life' };
/** Lines shown until the reader asks for all of it. */
const LATEST = 3;

/** What a villager learned, did and came through in its life, day by day, from what the engine wrote down as it happened. */
export function Diary({
  detail,
  nameOf,
  now,
}: {
  detail: VillagerDetail;
  nameOf: (id: number) => string;
  now: { tick: number; yearDay: number };
}) {
  const [whole, setWhole] = useState(false);
  const { diary } = detail;
  const days = diaryDays(diary, nameOf, detail.id, now);
  return (
    <section aria-label="Diary" className="diary">
      <div className="diary-heading">
        <h3>Diary</h3>
        {diary.length > LATEST && (
          <button type="button" className="small" aria-expanded={whole} onClick={() => setWhole(!whole)}>
            {whole ? 'Show less' : `Read all ${diary.length} entries`}
          </button>
        )}
      </div>
      {days.length === 0 ? (
        <p className="muted">None: this village was saved before there were diaries. New worlds have them.</p>
      ) : (
        <ol className="diary-days">
          {(whole ? days : latestLines(days, LATEST)).map((d) => (
            <li key={d.day}>
              <p className="diary-day">
                Day {d.day} · {d.season}
              </p>
              <ul>
                {d.lines.map((line, i) => (
                  <li key={i}>
                    <span className={`diary-topic ${line.topic}`}>{TOPIC_LABELS[line.topic]}</span> {line.text}.
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
