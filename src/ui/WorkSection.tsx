import { ACTIVITIES, JOBS, LONG_HORIZON_DAYS, SKILL_BONUS, SKILLS, type Fact, type Job, type Skill } from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import { herbChoiceText, listText } from './describe';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** What became of the work it left to others: how many there were, how many others did, and who did the last. */
const LEFT_WORDS: Record<Job, (left: number, done: number, by: string) => string> = {
  building: (n, d, by) => `${d} of ${n} buildings were finished${d > 0 ? `, the last by ${by}` : ''}`,
  farming: (n, d) => `the harvest was all brought in ${d} of ${n} times`,
  healing: (n, d, by) => `${d} of ${n} ill neighbours were treated${d > 0 ? `, the last by ${by}` : ''}`,
  foraging: (n, d, by) => `a neighbour told it of new food ${d} of ${n} times${d > 0 ? `, last ${by}` : ''}`,
};
const SKILL_WORDS: Record<Skill, string> = { building: 'handling wood', farming: 'harvesting', healing: 'healing' };

/**
 * The work a villager has done so far, and how good it has found itself and
 * the others to be at it: only what trips brought, never the hidden talents.
 */
export function WorkSection({ detail, nameOf }: { detail: VillagerDetail; nameOf: (id: number) => string }) {
  const { skills, timeSpent, news } = detail;
  const { brings, others, firewood } = detail.mind.beliefs;
  const { left } = detail.mind;
  const lived = ACTIVITIES.reduce((sum, a) => sum + timeSpent[a], 0);
  const share = (ticks: number) => `${lived > 0 ? Math.round((ticks / lived) * 100) : 0}%`;
  const worked =
    timeSpent.buildCottage +
    timeSpent.buildGranary +
    timeSpent.gatherWood +
    timeSpent.lightFire +
    timeSpent.harvest +
    timeSpent.heal +
    timeSpent.scout;
  const about = (x: number, one: string, many: string) => {
    const n = x.toFixed(1).replace(/\.0$/, '');
    return `about ${n} ${n === '1' ? one : many}`;
  };
  // What it has seen others bring, beside its own.
  const theirs = (seen: Fact, text: (x: number) => string) =>
    seen.count > 0 ? `; the others it has seen, ${text(seen.mean)}` : '';
  const results = [
    brings.building.count > 0 &&
      `Brought wood to build with ${times(brings.building.count)}: ${about(brings.building.mean, 'log', 'logs')} a trip${theirs(others.building.brings, (x) => about(x, 'log', 'logs'))}.`,
    firewood.brings.count > 0 &&
      `Brought firewood ${times(firewood.brings.count)}: ${about(firewood.brings.mean, 'piece', 'pieces')} a trip${theirs(firewood.others, (x) => about(x, 'piece', 'pieces'))}.`,
    skills.farming.loads > 0 &&
      `Brought grain ${times(skills.farming.loads)}: ${about(brings.farming.mean, 'portion', 'portions')} a trip${theirs(others.farming.brings, (x) => about(x, 'portion', 'portions'))}.`,
    skills.healing.loads > 0 &&
      `Made the sick better ${times(skills.healing.loads)}` +
        (brings.healing.count > 0
          ? `: a dose it gives takes away about ${Math.round(brings.healing.mean)} points of sickness${theirs(others.healing.brings, (x) => `about ${Math.round(x)}`)}.`
          : ', but nobody ill enough to tell how much its doses do.'),
    brings.foraging.count > 0 &&
      `Scouted for food ${times(brings.foraging.count)}: a trip turns up ${about(brings.foraging.mean, 'place', 'places')} it didn’t know had any.`,
  ].filter((x) => x !== false);
  const leftToOthers = JOBS.filter((job) => left[job].times > 0).map((job) => {
    const { times: n, done, by } = left[job];
    return LEFT_WORDS[job](n, done, by === null ? 'a neighbour' : nameOf(by));
  });
  const practised = SKILLS.filter((s) => skills[s].level > 0).map(
    (s) => `${(1 + SKILL_BONUS * skills[s].level).toFixed(1)}× as good at ${SKILL_WORDS[s]}`,
  );
  return (
    <section aria-label="Work" className="work" data-testid="work">
      {results.length === 0 && (
        <p className="muted">
          It hasn’t brought any wood or grain, healed anyone or finished scouting yet, so it doesn’t know what it is
          good at.
        </p>
      )}
      <ul className="facts">
        {results.map((text) => (
          <li key={text}>{text}</li>
        ))}
        {timeSpent.heal > 0 && <li data-testid="healer-herb">{herbChoiceText(detail.mind.beliefs)}</li>}
        {practised.length > 0 && <li>Practice makes it {listText(practised)}.</li>}
        {leftToOthers.length > 0 && (
          <li data-testid="left-to-others">
            Of the work it left to others, within {LONG_HORIZON_DAYS} days: {leftToOthers.join('; ')}.
          </li>
        )}
        {news.told > 0 && (
          <li>
            Passed on news about food {times(news.told)}
            {news.helped > 0 &&
              `; ${news.helped} of them reached a neighbour heading for an empty bush or knowing of no food`}
            .
          </li>
        )}
        <li>
          Time so far: {share(worked)} on such work, {share(timeSpent.eat)} seeking food,{' '}
          {share(timeSpent.rest + timeSpent.shelter)} resting or sheltering.
        </li>
      </ul>
    </section>
  );
}
