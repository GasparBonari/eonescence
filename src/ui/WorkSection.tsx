import { ACTIVITIES, SKILL_BONUS, SKILLS, type Skill } from '../sim';
import type { VillagerDetail } from '../worker/protocol';
import { herbChoiceText, listText } from './describe';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const SKILL_WORDS: Record<Skill, string> = { building: 'building', farming: 'harvesting', healing: 'healing' };

/**
 * The work a villager has done so far, and how good it has found itself to be at
 * it: only what its own trips brought, never its hidden talents.
 */
export function WorkSection({ detail }: { detail: VillagerDetail }) {
  const { skills, timeSpent, news } = detail;
  const { brings } = detail.mind.beliefs;
  const lived = ACTIVITIES.reduce((sum, a) => sum + timeSpent[a], 0);
  const share = (ticks: number) => `${lived > 0 ? Math.round((ticks / lived) * 100) : 0}%`;
  const worked = timeSpent.buildCottage + timeSpent.buildGranary + timeSpent.harvest + timeSpent.heal + timeSpent.scout;
  const about = (x: number, one: string, many: string) => {
    const n = x.toFixed(1).replace(/\.0$/, '');
    return `about ${n} ${n === '1' ? one : many}`;
  };
  const results = [
    skills.building.loads > 0 &&
      `Brought wood ${times(skills.building.loads)}: ${about(brings.building.mean, 'log', 'logs')} a trip.`,
    skills.farming.loads > 0 &&
      `Brought grain ${times(skills.farming.loads)}: ${about(brings.farming.mean, 'portion', 'portions')} a trip.`,
    skills.healing.loads > 0 &&
      `Made the sick better ${times(skills.healing.loads)}` +
        (brings.healing.count > 0
          ? `: a dose it gives takes away about ${Math.round(brings.healing.mean)} points of sickness.`
          : ', but nobody ill enough to tell how much its doses do.'),
    brings.foraging.count > 0 &&
      `Scouted for food ${times(brings.foraging.count)}: a trip turns up ${about(brings.foraging.mean, 'place', 'places')} it didn’t know had any.`,
  ].filter((x) => x !== false);
  const practised = SKILLS.filter((s) => skills[s].level > 0).map(
    (s) => `${(1 + SKILL_BONUS * skills[s].level).toFixed(1)}× as good at ${SKILL_WORDS[s]}`,
  );
  return (
    <section aria-label="Work" className="work" data-testid="work">
      <h3>Work</h3>
      {results.length === 0 && (
        <p className="muted">
          It hasn’t finished any building, harvesting, healing or scouting yet, so it doesn’t know what it is good at.
        </p>
      )}
      <ul className="facts">
        {results.map((text) => (
          <li key={text}>{text}</li>
        ))}
        {timeSpent.heal > 0 && <li data-testid="healer-herb">{herbChoiceText(detail.mind.beliefs)}</li>}
        {practised.length > 0 && <li>Practice makes it {listText(practised)}.</li>}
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
