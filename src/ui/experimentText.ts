/** Words for Compare worlds: what each scenario changes, and a summary built from the recorded samples. */
import type { BranchSample, ExperimentScenario, Weather } from '../sim';

interface ScenarioText {
  /** Short name for the picker. */
  option: string;
  title: string;
  a: string;
  b: string;
  /** Exactly what differs between the branches. */
  differs: string;
}

export const SCENARIO_TEXT: Record<ExperimentScenario, ScenarioText> = {
  drought: {
    option: 'No rain',
    title: 'What if it never rained?',
    a: 'Normal rainfall',
    b: 'Drought',
    differs: 'Only the weather differs: A has normal rainfall, B drought for the whole run.',
  },
  noLearning: {
    option: 'No learning',
    title: 'What if villagers stopped learning?',
    a: 'Learning',
    b: 'Random choices',
    differs:
      'Only how villagers choose food differs: in A they keep using what they learned, in B they pick at random from now on.',
  },
  noNeighbours: {
    option: 'No neighbours',
    title: 'What if villagers ignored their neighbours?',
    a: 'With neighbours',
    b: 'Own meals only',
    differs:
      'Only one way of learning differs: in A villagers still learn from the meals they see neighbours eat and tell each other what they have learned, in B they do neither.',
  },
};

/** For scenarios that keep the weather: which weather both branches share. */
export function sharedWeatherText(scenario: ExperimentScenario, weather: Weather): string {
  if (scenario === 'drought') return '';
  return weather === 'drought' ? ' Both are in drought, as this world was.' : ' Both have normal rainfall.';
}

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/**
 * A plain-language summary of an experiment so far, from its daily samples
 * (index = days since the fork): who is ahead on population, since when, and
 * how food on the map compares.
 */
export function experimentSummary(history: readonly { a: BranchSample; b: BranchSample }[], done: boolean): string {
  const day = history.length - 1;
  const now = history[day];
  if (!now || day === 0) return `Both worlds start the same${now ? `, with ${people(now.a.alive)}` : ''}.`;
  const when = done ? `After ${day} days` : `By day ${day}`;
  const gap = now.b.alive - now.a.alive;
  const population =
    gap === 0
      ? `${when}, both worlds have ${people(now.a.alive)}.`
      : `${when}, B has ${Math.abs(gap)} ${gap < 0 ? 'fewer' : 'more'} ${Math.abs(gap) === 1 ? 'person' : 'people'} than A (${now.b.alive} against ${now.a.alive}).`;
  const split = history.findIndex((s) => s.a.alive !== s.b.alive);
  const since = split > 0 ? ` The populations first differed on day ${split}.` : '';
  const food = ` Food on the map: A ${Math.round(now.a.food)}, B ${Math.round(now.b.food)}.`;
  return population + since + food;
}
