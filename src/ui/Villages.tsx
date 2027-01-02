import { useEffect, type ReactNode } from 'react';
import { COPIES, GROWN_NEEDED, MEAL_WAYS, TICKS_PER_DAY, TOPICS, WORK_WAYS, type Way } from '../sim';
import { sendCommand } from '../state/simBridge';
import { selectDay, useAppStore } from '../state/store';
import { dayOf, TOPIC_WORDS } from './describe';
import { askText, foundText, shareText, tellWhy, WAY_WORDS, WHY_WORDS } from './waysText';

/** Two villages side by side: how their people live, and on request why they live differently. */
export function Villages({ shown, onShow }: { shown: number[]; onShow: (villages: number[]) => void }) {
  const day = useAppStore(selectDay);
  useEffect(() => sendCommand({ type: 'ways' }), [day]);
  const ways = useAppStore((s) => s.ways);
  const places = useAppStore((s) => s.stats?.villages);
  const tick = useAppStore((s) => s.tick);
  const why = useAppStore((s) => s.why);
  if (!ways || !places) return <p className="muted">Looking at how they live…</p>;

  const lived = ways.flatMap(({ grown }, n) => (grown > 0 && places[n] ? [n] : []));
  const chosen = shown.filter((n) => lived.includes(n));
  const most = [...lived].sort((a, b) => ways[b]!.grown - ways[a]!.grown);
  const pair = [...new Set([...chosen, ...most])].slice(0, 2).sort((a, b) => a - b);
  if (pair.length === 0) return <p className="muted">Nobody lives here any more.</p>;
  const names = pair.map((n) => places[n]!.name);
  const asked = why && why.villages.every((n, k) => n === pair[k]) ? why : null;
  const told = asked?.reasons && tellWhy(asked.reasons, ways[pair[0]!]!, ways[pair[1]!]!);

  const row = (title: string, of: (n: number) => ReactNode, way?: Way) => {
    const why = way && told?.[way].why;
    return (
      <tr key={title}>
        <th scope="row">{title}</th>
        {pair.map((n) => (
          <td key={n}>{of(n)}</td>
        ))}
        {told && <td className={`why ${why ?? ''}`}>{why && WHY_WORDS[why]}</td>}
      </tr>
    );
  };
  const part = (title: string, rows: ReactNode) => (
    <tbody>
      <tr>
        <th scope="rowgroup" colSpan={pair.length + (told ? 2 : 1)}>
          {title}
        </th>
      </tr>
      {rows}
    </tbody>
  );
  const shares = (those: readonly Way[]) =>
    those.map((way) => row(WAY_WORDS[way], (n) => shareText(ways[n]!, way), way));

  return (
    <section aria-label="Villages" className="ways">
      {pair.length < 2 ? (
        <p className="muted">There is no other village to compare it with.</p>
      ) : pair.some((n) => ways[n]!.grown < GROWN_NEEDED) ? (
        <p className="muted">
          Whether a difference is a custom, the place or chance can only be told with {GROWN_NEEDED} grown-ups or more
          in both villages.
        </p>
      ) : (
        <>
          <div role="status">
            {(told ? foundText(told, [names[0]!, names[1]!]) : [askText]).map((text) => (
              <p key={text}>{text}</p>
            ))}
            {told && <p className="muted">Asked on day {dayOf(asked.tick)}.</p>}
          </div>
          {asked && !told ? (
            <progress max={COPIES} value={asked.copies} aria-label="Copies that have lived on" />
          ) : (
            <button type="button" onClick={() => sendCommand({ type: 'askWhy', villages: [pair[0]!, pair[1]!] })}>
              {told ? 'Ask again' : 'Find out why they differ'}
            </button>
          )}
        </>
      )}
      <table>
        <thead>
          <tr>
            <td />
            {pair.map((n, k) => (
              <th scope="col" key={k}>
                {lived.length > 2 ? (
                  <select
                    aria-label={k === 0 ? 'One village' : 'The other village'}
                    value={n}
                    onChange={(e) => onShow([Number(e.target.value), ...pair.filter((other) => other !== n)])}
                  >
                    {lived
                      .filter((other) => other === n || !pair.includes(other))
                      .map((other) => (
                        <option key={other} value={other}>
                          {places[other]!.name}
                        </option>
                      ))}
                  </select>
                ) : (
                  names[k]
                )}
              </th>
            ))}
            {told && <th scope="col">Why</th>}
          </tr>
        </thead>
        <tbody>
          {row('Grown-ups', (n) => ways[n]!.grown)}
          {row('Days counted', (n) => Math.ceil((tick - ways[n]!.since) / TICKS_PER_DAY))}
        </tbody>
        {part('What they eat', shares(MEAL_WAYS))}
        {part('What they spend their time on', shares(WORK_WAYS))}
        {part('What they have built', [
          row('Cottages', (n) => places[n]!.plots.filter((p) => p.built && !p.ruin).length),
          row('Granary', (n) => (places[n]!.granary.built && !places[n]!.granary.ruin ? 'Yes' : 'No')),
          row('Fields they cleared', (n) => places[n]!.planted.field),
          row('Bushes they planted', (n) => places[n]!.planted.bush),
        ])}
        {part(
          'How many know something of',
          TOPICS.map((topic) => row(TOPIC_WORDS[topic], (n) => `${ways[n]!.knows[topic]} of ${ways[n]!.grown}`)),
        )}
      </table>
      <p className="fine-print">
        What grown-ups did over the last year, as far as it was counted, in shares of all they ate and of all their
        time. A custom goes along with what people have learned, and is more than two groups of the same people would
        show by chance. The place is what stays when they know something else: the land, what is built, and who lives
        there. What doesn’t last went the other way in the copies.
      </p>
    </section>
  );
}
