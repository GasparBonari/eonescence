import { COPIES, COPY_DAYS, MEAL_WAYS, WAYS, type Reason, type VillageWays, type Way } from '../sim';
import { listText } from './describe';

export const WAY_WORDS: Record<Way, string> = {
  amber: 'Amber berries',
  violet: 'Violet berries',
  fish: 'Fish',
  grain: 'Grain',
  scouting: 'Scouting for food',
  healing: 'Healing the sick',
  cottages: 'Building cottages',
  shared: 'Building the granary and bridges',
  mending: 'Mending tents',
  fire: 'Firewood and the campfire',
  fields: 'Clearing and harvesting fields',
  bushes: 'Planting bushes',
  burying: 'Burying the dead',
};

export const WHY_WORDS = { custom: 'Custom', place: 'The place', passing: 'Doesn’t last', chance: 'May be chance' };

/** Why two villages differ in what the page shows of them. 'passing': in the copies it went the other way. */
export interface Told {
  why: keyof typeof WHY_WORDS;
  more: 0 | 1;
}

/** What share of its portions or of its time that is. Null if it ate nothing yet. */
function shareOf({ done, time }: VillageWays, way: Way): number | null {
  const meals = (MEAL_WAYS as readonly Way[]).includes(way);
  const all = meals ? MEAL_WAYS.reduce((n, food) => n + done[food], 0) : time;
  return all > 0 ? done[way] / all : null;
}

export function shareText(ways: VillageWays, way: Way): string {
  const share = shareOf(ways, way);
  if (share === null) return '–';
  const percent = 100 * share;
  return `${percent >= 9.95 || percent === 0 ? Math.round(percent) : percent.toFixed(1)}%`;
}

/** The test looks at the days to come, the page shows the last year: a reason only tells of a difference that is in both. */
export function tellWhy(reasons: Record<Way, Reason | null>, one: VillageWays, other: VillageWays): Record<Way, Told> {
  const told = WAYS.map((way): [Way, Told] => {
    const more = (shareOf(one, way) ?? 0) > (shareOf(other, way) ?? 0) ? 0 : 1;
    const reason = reasons[way];
    return [way, { why: !reason ? 'chance' : reason.more === more ? reason.why : 'passing', more }];
  });
  return Object.fromEntries(told) as Record<Way, Told>;
}

export const askText = `A difference may come with the place, or be chance. To find out, ${COPIES} copies of this world live on for ${COPY_DAYS} days while it goes on by itself. In half of them every grown-up has what one of the other village has learned. What goes along with them is a custom.`;

/** What the test found, a line for each village with a custom and one for the place. */
export function foundText(told: Record<Way, Told>, names: readonly [string, string]): string[] {
  const of = (why: Told['why'], village: 0 | 1) =>
    WAYS.filter((way) => told[way].why === why && told[way].more === village).map((way) =>
      WAY_WORDS[way].toLowerCase(),
    );
  const customs = ([0, 1] as const).flatMap((k) => {
    const ways = of('custom', k);
    return ways.length > 0
      ? [`A custom of ${names[k]}: ${listText(ways)}. Whoever has learned there does more of it, in either village.`]
      : [];
  });
  const places = ([0, 1] as const).flatMap((k) => {
    const ways = of('place', k);
    return ways.length > 0 ? [`${listText(ways)} (more in ${names[k]})`] : [];
  });
  return [
    ...(customs.length > 0 ? customs : ['None of these differences is clearly a custom.']),
    places.length > 0
      ? `This comes with the place, whatever its people have learned: ${places.join(', ')}.`
      : 'Nor does any clearly come with the place.',
  ];
}
