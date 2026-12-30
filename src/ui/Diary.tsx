import type { LifeDetail } from '../worker/protocol';
import { diaryDays, latestLines, type DiaryTopic } from './diaryText';

const TOPIC_LABELS: Record<DiaryTopic, string> = { learned: 'Learned', did: 'Did', survived: 'Survived', life: 'Life' };
/** A day of the whole diary, to go to. */
export const dayId = (day: number) => `diary-day-${day}`;
/** Lines shown where only the latest are. */
const LATEST = 3;

/**
 * What a villager learned, did and came through in its life, from what the
 * engine wrote down as it happened. Newest first. With `onReadAll`, only the
 * latest lines and a button to the rest.
 */
export function Diary({
  detail,
  nameOf,
  now,
  onReadAll,
}: {
  detail: LifeDetail;
  nameOf: (id: number) => string;
  now: { tick: number; yearDay: number };
  onReadAll?: () => void;
}) {
  const { diary } = detail;
  const days = diaryDays(diary, nameOf, detail.id, now);
  const shown = onReadAll ? latestLines(days, LATEST) : days;
  return (
    <section aria-label="Diary" className="diary">
      <div className="section-head">
        <h3>Diary</h3>
        {onReadAll && diary.length > LATEST && (
          <button type="button" className="link small" onClick={onReadAll}>
            Read all {diary.length} entries
          </button>
        )}
      </div>
      {days.length === 0 ? (
        <p className="muted">None: this village was saved before there were diaries. New worlds have them.</p>
      ) : (
        <ol className="timeline">
          {[...shown].reverse().map((d) => (
            <li key={d.day} {...(onReadAll ? {} : { id: dayId(d.day), tabIndex: -1 })}>
              <p className="timeline-day">
                Day {d.day} · {d.season}
              </p>
              <ul>
                {[...d.lines].reverse().map((line, i) => (
                  <li key={d.lines.length - i}>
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
