import {
  ACTIVITIES,
  illnessToll,
  HERBS,
  ILLNESS_BANDS,
  TICKS_PER_DAY,
  type ActivityKind,
  type ActivityReason,
  type DiaryEntry,
  expectations,
  type Expectation,
  momentOf,
  shapingDay,
  type Beliefs,
  type Fact,
  type HerbKind,
  moveWorth,
  type Place,
  SEASONS,
  type Season,
} from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import { useAppStore } from '../state/store';
import { seasonName, seasonThen, yearOf } from './chronicleText';
import { claimSubject, claimText, dayOf, legacyText, listText, partText, PLACE_WORDS, plural } from './describe';

export const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  eat: 'Seek food',
  rest: 'Rest',
  shelter: 'Get out of the weather',
  wander: 'Wander',
  visit: 'Go and see someone',
  feed: 'Feed a child',
  follow: 'Stay with someone',
  buildCottage: 'Build a cottage',
  buildGranary: 'Build the granary',
  harvest: 'Harvest grain',
  scout: 'Scout for food',
  heal: 'Heal the sick',
  mend: 'Mend the tent',
  gatherWood: 'Gather firewood',
  lightFire: 'Light the campfire',
  bury: 'Bury the dead',
  move: 'Move away',
  clearField: 'Clear ground for a field',
  plantBush: 'Plant a berry bush',
  travel: 'See someone in another village',
  buildBridge: 'Build a bridge',
};

function reasonText(reason: ActivityReason, chosen: ActivityKind): string {
  switch (reason) {
    case 'instinct':
      return chosen === 'eat'
        ? 'Instinct: it is starving, so it looks for food whatever its plan says.'
        : 'Instinct: it is exhausted, so it rests whatever its plan says.';
    case 'learned':
      return 'Its plan: this comes out best from what it has learned.';
    case 'curious':
      return 'Curiosity: it had never done this, so it counted it a little higher than its plan did.';
    case 'random':
      return 'A random try, to learn something new.';
    case 'kept':
      return 'It carried on: still its best option.';
    case 'rule':
      return 'A fixed rule.';
  }
}

const signed = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1)}`;
const has = (f: Fact) => f.count > 0;
const days = (f: Fact) => {
  const n = (f.mean / TICKS_PER_DAY).toFixed(1);
  return `${n} ${n === '1.0' ? 'day' : 'days'}`;
};

type FactTopic = 'Food and rest' | 'Illness' | 'Weather and fire' | 'The land';

/** What it knows, in a sentence, and the one day that shaped it most, if one stands out and the diary tells of it. */
interface Known {
  text: string;
  since?: { tick: number; e: Expectation; without: number | null };
}

/** What it has learned, by topic: one sentence per fact it has observed or been told. Nothing it hasn't. */
function learnedFacts(
  b: Beliefs,
  diary: readonly DiaryEntry[],
  tick: number,
  elder: boolean,
  nameOf: (id: number) => string,
  villages: VillagerDetail['lives']['villages'],
): { topic: FactTopic; facts: Known[] }[] {
  const topics: { topic: FactTopic; facts: Known[] }[] = [];
  let known: Known[] = [];
  const begin = (topic: FactTopic) => topics.push({ topic, facts: (known = []) });
  const facts = { push: (text: string) => known.push({ text }) };
  const shaped = expectations(b).flatMap((e) => {
    const most = shapingDay(e);
    const line = most && momentOf(diary, e, most.day);
    return line ? [{ ...most, e, tick: line.tick }] : [];
  });
  /** Adds a sentence, and who told it what it hasn't seen itself of the facts behind it. */
  const add = (sentence: string, ...behind: Fact[]) => {
    const lived = behind.filter(has);
    const told = lived.flatMap((f) => f.told ?? []);
    const names = (ids: number[]) => listText([...new Set(ids)].map(nameOf));
    const [since] = shaped.filter(({ e }) => behind.includes(e.fact)).sort((a, b) => b.points - a.points);
    if (told.length === 0) return known.push({ text: sentence, ...(since && { since }) });
    const finders = told.filter((t) => t.from !== t.by).map((t) => t.from);
    const found = finders.length > 0 ? `; ${names(finders)} found it out` : '';
    const text = `${sentence} (${told.length < lived.length ? 'Partly heard' : 'Heard'} from ${names(told.map((t) => t.by))}${found}.)`;
    return known.push({ text, ...(since && { since }) });
  };
  begin('Food and rest');
  if (has(b.mealRelief)) {
    facts.push(
      `A food trip takes away about ${Math.round(b.mealRelief.mean)} hunger and takes about ${days(b.mealTicks)}` +
        (b.mealSickness.mean >= 0.5
          ? `, and brings on about ${b.mealSickness.mean.toFixed(1)} points of sickness.`
          : '.'),
    );
  }
  if (has(b.foodShortage))
    facts.push(`Food was gone or not found on ${Math.round(b.foodShortage.mean * 100)}% of its food choices.`);
  if (has(b.starvingPerDay))
    add(
      `From a hunger of about ${Math.round(b.starvingAt.mean)}, starving costs about ${Math.round(b.starvingPerDay.mean)} health a day.`,
      b.starvingAt,
      b.starvingPerDay,
    );
  if (has(b.grainRelief))
    add(`A portion of grain takes away about ${Math.round(b.grainRelief.mean)} hunger.`, b.grainRelief);
  for (const [whom, { relief: fed, cost }] of [
    ['baby', b.feeding],
    ['child', b.childMeal],
  ] as const) {
    if (!has(fed)) continue;
    facts.push(
      `Feeding a ${whom} takes away about ${Math.round(fed.mean)} of its hunger` +
        (has(cost) ? `, and makes whoever feeds it about ${Math.round(cost.mean)} points hungrier.` : '.'),
    );
  }
  if (has(b.fedAlong))
    add(
      `On a day it stays with someone, others take away about ${Math.round(b.fedAlong.mean)} of its hunger.`,
      b.fedAlong,
    );
  if (has(b.collapseTicks))
    add(
      `Running out of energy costs about ${days(b.collapseTicks)} of rest, whatever else is needed.`,
      b.collapseTicks,
    );
  // Under one observation, it has only been told.
  const seasons = SEASONS.filter((s) => has(b.seasonGrowth[s]));
  const lived = seasons.filter((s) => b.seasonGrowth[s].count >= 1);
  const growth = (s: Season) => `${Math.round(b.seasonGrowth[s].mean)} in ${s}`;
  if (lived.length > 0)
    facts.push(
      `Portions of food that grow around the village in a day, as it ${elder ? 'remembers or has seen' : 'has seen'}: about ${lived.map(growth).join(', ')}.`,
    );
  for (const s of seasons)
    if (!lived.includes(s))
      facts.push(
        `An elder told it that ${s} grows less. It expects about ${Math.round(b.seasonGrowth[s].mean)} a day.`,
      );
  for (const berry of ['amber', 'violet'] as const) {
    const { relief, illChance, illness } = b.portion[berry];
    if (!has(relief) || !has(illChance)) continue;
    const harm = has(illness)
      ? `makes people ill ${Math.round(illChance.mean * 100)}% of the time, by about ${Math.round(illness.mean)} points`
      : 'has made nobody ill that it knows of';
    add(
      `A portion of ${berry} berries takes away about ${Math.round(relief.mean)} hunger and ${harm}.`,
      relief,
      illChance,
      illness,
    );
  }
  for (const [what, brings] of [
    ['A bush that people planted', b.planting.bush],
    ['A field that people cleared', b.planting.field],
  ] as const)
    if (has(brings))
      add(`${what} brings about ${plural(Math.round(brings.mean), 'portion', 'portions')} in a season.`, brings);
  if (has(b.restShared)) {
    const perDay = (f: Fact) => Math.round(f.mean * TICKS_PER_DAY);
    facts.push(
      `In a home with more people than beds, a day of rest gives back about ${perDay(b.restShared)} energy` +
        (has(b.restPerTick) ? ` instead of ${perDay(b.restPerTick)}.` : '.'),
    );
  }
  begin('Illness');
  const bands = b.illnessCost.flatMap((cost, i) => (has(cost) ? [{ cost, from: (100 / ILLNESS_BANDS) * i }] : []));
  if (bands.length > 0) {
    const width = 100 / ILLNESS_BANDS;
    const parts = bands.map(
      ({ from }) => `${Math.round(illnessToll(b, from + width / 2))} if it gets as bad as ${from}–${from + width}`,
    );
    add(`An illness costs about this much health: ${parts.join(', ')} (of 100).`, ...bands.map((x) => x.cost));
  }
  const [helps, useless] = [true, false].map((good) =>
    HERBS.filter((h) => has(b.herbRelief[h]) && b.herbRelief[h].mean > 0 === good),
  ) as [HerbKind[], HerbKind[]];
  for (const herb of helps)
    add(
      `A dose of ${herb} takes away about ${Math.round(b.herbRelief[herb].mean)} points of sickness.`,
      b.herbRelief[herb],
    );
  if (useless.length > 0) {
    const names = listText(useless);
    add(
      `${names.charAt(0).toUpperCase()}${names.slice(1)} ${useless.length === 1 ? 'does' : 'do'} nothing for the sick.`,
      ...useless.map((h) => b.herbRelief[h]),
    );
  }
  if (has(b.bodyIllness))
    add(
      `Once a body left unburied begins to make people ill, it brings on about ${Math.round(b.bodyIllness.mean)} points of sickness a day around it.`,
      b.bodyIllness,
    );
  if (has(b.catching)) {
    const points = Math.round(b.catching.mean);
    add(
      points > 0
        ? `A day in the company of somebody ill brings on about ${plural(points, 'point', 'points')} of sickness.`
        : 'Being with somebody ill makes nobody else ill.',
      b.catching,
    );
  }
  if (has(b.recoverResting) || has(b.recoverActive)) {
    const perDay = (f: Fact) => Math.round(f.mean * TICKS_PER_DAY);
    const parts = [
      has(b.recoverResting) && `${perDay(b.recoverResting)} a day resting`,
      has(b.recoverActive) && `${perDay(b.recoverActive)} up and about`,
    ].filter(Boolean);
    add(`A mild illness falls by about ${parts.join(' and ')}.`, b.recoverResting, b.recoverActive);
  }
  if (has(b.seriousResting) || has(b.seriousActive)) {
    const parts = [
      has(b.seriousResting) && 'stays as it is while resting',
      has(b.seriousActive) && `rises by about ${Math.round(-b.seriousActive.mean * TICKS_PER_DAY)} a day up and about`,
    ].filter(Boolean);
    add(`A serious illness ${parts.join(' and ')}.`, b.seriousResting, b.seriousActive);
  }
  begin('Weather and fire');
  for (const kind of ['storm', 'cold'] as const) {
    const known = (Object.keys(PLACE_WORDS) as Place[]).filter((p) => has(b.harm[kind][p]));
    if (known.length === 0) continue;
    const parts = known.map(
      (p, i) => `${Math.round(b.harm[kind][p].mean)}${i === 0 ? ' health' : ''} ${PLACE_WORDS[p]}`,
    );
    add(
      `A day of ${kind === 'storm' ? 'storm' : 'cold spell'} costs about ${parts.join(', ')}.`,
      ...known.map((p) => b.harm[kind][p]),
    );
  }
  for (const kind of ['storm', 'cold'] as const) {
    const [lit, out] = [b.withFire[kind], b.withoutFire[kind]];
    if (!has(lit) && !has(out)) continue;
    const parts = [
      has(lit) && `${Math.round(lit.mean)} health with the campfire burning`,
      has(out) && `${Math.round(out.mean)}${has(lit) ? ' without' : ' health without the campfire'}`,
    ].filter(Boolean);
    add(
      `Wherever people were, a day of ${kind === 'storm' ? 'storm' : 'cold spell'} cost about ${parts.join(', ')}.`,
      lit,
      out,
    );
  }
  if (has(b.firewoodPerDay)) {
    const pieces = Math.round(b.firewoodPerDay.mean);
    add(`The campfire burns about ${pieces} ${pieces === 1 ? 'piece' : 'pieces'} of firewood a day.`, b.firewoodPerDay);
  }
  const lasts = (['clouds', 'storm', 'cold'] as const).filter((k) => has(b.skyTicks[k]));
  if (lasts.length > 0) {
    const names = { clouds: 'storm clouds', storm: 'a storm', cold: 'a cold spell' };
    const parts = lasts.map((k) => `${names[k]} about ${days(b.skyTicks[k])}`);
    add(`How long the weather lasts: ${parts.join(', ')}.`, ...lasts.map((k) => b.skyTicks[k]));
  }
  const sky = b.sky;
  if (sky.storms + sky.coldSpells + sky.clouds > 0) {
    const watched = Math.max(1, Math.round((tick - sky.since) / TICKS_PER_DAY));
    const clouds = sky.clouds > 0 ? `; clouds brought a storm ${sky.cloudsThenStorm} of ${sky.clouds} times` : '';
    facts.push(
      `Has seen ${sky.storms} ${sky.storms === 1 ? 'storm' : 'storms'} and ${sky.coldSpells} cold ${sky.coldSpells === 1 ? 'spell' : 'spells'} in ${watched} ${watched === 1 ? 'day' : 'days'}${clouds}.`,
    );
  }
  begin('The land');
  for (const [ground, where] of [
    ['path', 'a path or a bridge'],
    ['road', 'a road'],
  ] as const)
    if (has(b.pace[ground]) && has(b.pace.open))
      facts.push(
        `On ${where} it gets on about ${Math.round((b.pace[ground].mean / b.pace.open.mean - 1) * 100)}% faster than over open ground.`,
      );
  if (has(b.trips)) {
    const points = Math.round(b.trips.mean);
    const worth =
      points === 0
        ? 'as good as a usual day at home'
        : `about ${plural(Math.abs(points), 'point', 'points')} ${points > 0 ? 'better' : 'worse'} than a usual day at home`;
    facts.push(
      `On trips to see people in other villages for ${plural(Math.round(b.trips.count), 'day', 'days')} so far. A day of that was ${worth}.`,
    );
  }
  b.lands.forEach(({ berries, days }, part) => {
    const seen = SEASONS.filter((s) => has(berries[s]));
    if (seen.length > 0)
      add(
        `Portions on a bush ${partText(part, villages)}: about ${seen.map((s) => `${berries[s].mean.toFixed(1)} in ${s}`).join(', ')}.`,
        ...seen.map((s) => berries[s]),
      );
    const lived = SEASONS.filter((s) => has(days[s]));
    if (lived.length > 0)
      add(
        `Points a day that hunger, tiredness, loneliness and lost health cost people ${partText(part, villages)}: about ${lived.map((s) => `${Math.round(-days[s].mean)} in ${s}`).join(', ')}.`,
        ...lived.map((s) => days[s]),
      );
  });
  return topics.filter((t) => t.facts.length > 0);
}

/** Its last choice of what to do and what decided it, in one line. */
export function LastChoice({ detail }: { detail: VillagerDetail }) {
  const choice = detail.mind.lastChoice;
  if (!choice) return <p className="muted">No choice made yet.</p>;
  return (
    <p>
      <strong>{ACTIVITY_LABELS[choice.chosen]}</strong>, chosen on day {dayOf(choice.tick)}.{' '}
      {reasonText(choice.reason, choice.chosen)}
    </p>
  );
}

/**
 * Why a villager is doing what it does: its last choice, and what it expected
 * of each option then, from its learned facts. All from simulation state.
 */
export function ActivityPlan({ name, detail }: { name: string; detail: VillagerDetail }) {
  const choice = detail.mind.lastChoice;
  const options = choice ? ACTIVITIES.filter((k) => choice.values[k]) : [];
  return (
    <section aria-label="Why it is doing this" className="activity-plan">
      <h3>What to do</h3>
      <LastChoice detail={detail} />
      {choice && choice.reason !== 'rule' && options.length > 0 && (
        <table className="plan">
          <caption className="fine-print">
            What {name} expected of each option then, in points: the change to its needs over the next day, and what it
            pays later.
          </caption>
          <thead>
            <tr>
              <th scope="col">Option</th>
              <th scope="col">Next day</th>
              <th scope="col">Later</th>
            </tr>
          </thead>
          <tbody>
            {options.map((k) => {
              const plan = choice.values[k]!;
              return (
                <tr key={k} className={k === choice.chosen ? 'chosen' : undefined}>
                  <th scope="row">{ACTIVITY_LABELS[k]}</th>
                  <td>{signed(plan.needs)}</td>
                  <td>{plan.later > 0.05 ? signed(plan.later) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** The last time it weighed living elsewhere, and what decided it. Null where there is nowhere else to live. */
export function MovePlan({ name, child, detail }: { name: string; child: boolean; detail: VillagerDetail }) {
  const { move } = detail.mind;
  const { part, villages } = detail.lives;
  if (villages.length === 1) return null;
  if (child)
    return move?.goes ? (
      <section aria-label="Living elsewhere" className="activity-plan" data-testid="move-plan">
        <h3>Living elsewhere</h3>
        <p>
          {name} goes with whoever brings it up, to live {partText(move.to, villages)}.
        </p>
      </section>
    ) : null;
  const rows: [string, number][] | null = move && [
    ['The land there, over a year', move.land],
    ['A tent instead of its home', move.home],
    ['The walk there, against the walk home', move.walk],
    ['The people', move.people],
  ];
  return (
    <section aria-label="Living elsewhere" className="activity-plan" data-testid="move-plan">
      <h3>Living elsewhere</h3>
      {!move || !rows ? (
        <p className="muted">It knows nothing of any other part of the land, so it hasn&apos;t thought about it.</p>
      ) : (
        <>
          <p>
            <strong>{move.goes ? 'It goes' : 'It stays'}.</strong> On the morning of day {dayOf(move.tick)}, {name}{' '}
            weighed living {partText(move.to, villages)} against living {partText(part, villages)}.{' '}
            {move.others > 0
              ? `${plural(move.others, 'other grown-up lives there or goes', 'other grown-ups live there or go')} too.`
              : 'Nobody else lives there or goes.'}
          </p>
          <table className="plan">
            <caption className="fine-print">
              What speaks for going (+) and against it (−), in points, by what {name} has found out or been told.
            </caption>
            <tbody>
              {rows.map(([label, points]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{Math.abs(points) > 0.05 ? signed(points) : '–'}</td>
                </tr>
              ))}
              <tr className="chosen">
                <th scope="row">Together</th>
                <td>{signed(moveWorth(move))}</td>
              </tr>
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

/** The day that shaped it most, and what it would expect without that day. */
function Since({
  tick,
  e: { topic, part },
  without,
  firstYearDay,
  onDay,
}: NonNullable<Known['since']> & { firstYearDay: number; onDay: (day: number) => void }) {
  const season = seasonThen(tick, firstYearDay);
  const day = dayOf(tick);
  return (
    <p className="fine-print since">
      Above all since the {seasonName(season).toLowerCase()} of year {yearOf(season)}: without{' '}
      <button type="button" className="name-link" onClick={() => onDay(day)}>
        day {day}
      </button>{' '}
      it would{' '}
      {without === null
        ? `know nothing of ${claimSubject(topic, part)}`
        : `think that ${claimText(topic, part, without)}`}
      .
    </p>
  );
}

/** The facts a villager's plans are made from, as far as it has found them out or been told. */
export function WorldFacts({
  name,
  elder,
  detail,
  tick,
  nameOf,
  onDay,
}: {
  name: string;
  elder: boolean;
  detail: VillagerDetail;
  tick: number;
  nameOf: (id: number) => string;
  /** Shows a day in the diary. */
  onDay: (day: number) => void;
}) {
  const firstYearDay = useAppStore((s) => s.world!.firstYearDay);
  const topics = learnedFacts(detail.mind.beliefs, detail.diary, tick, elder, nameOf, detail.lives.villages);
  const times = detail.factsTold;
  return (
    <section aria-label={`What ${name} knows of the world`} className="world-facts">
      <h3>About the world</h3>
      {topics.length === 0 && (
        <p className="muted">Nothing yet: it starts knowing nothing about food, weather or work.</p>
      )}
      {topics.map(({ topic, facts }) => (
        <div key={topic}>
          <h4>{topic}</h4>
          <ul className="facts">
            {facts.map(({ text, since }) => (
              <li key={text}>
                {text}
                {since && <Since {...since} firstYearDay={firstYearDay} onDay={onDay} />}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {times > 0 && (
        <p className="fine-print" data-testid="telling">
          Told neighbours something new {times} {times === 1 ? 'time' : 'times'}. {legacyText(name, detail.telling)}
        </p>
      )}
    </section>
  );
}
