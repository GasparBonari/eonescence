import { ACTIVITIES, SKILL_BONUS } from '../sim';
import type { VillagerDetail, VillagerInfo } from '../worker/protocol';
import { herbChoiceText, ROLE_JOBS, ROLE_NAMES, ROLE_TRAITS } from './describe';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a villager's role lets it do, why it has that role, and what it has done with it so far. */
export function RoleSection({ info, detail }: { info: VillagerInfo; detail: VillagerDetail }) {
  const { skills, timeSpent, news } = detail;
  const { role } = info;
  const lived = ACTIVITIES.reduce((sum, a) => sum + timeSpent[a], 0);
  const share = (ticks: number) => `${lived > 0 ? Math.round((ticks / lived) * 100) : 0}%`;
  const work =
    role === 'builder'
      ? { time: timeSpent.buildCottage + timeSpent.buildGranary, level: skills.building.level }
      : role === 'farmer'
        ? { time: timeSpent.harvest, level: skills.farming.level }
        : role === 'healer'
          ? { time: timeSpent.heal, level: skills.healing.level }
          : { time: timeSpent.scout, level: 0 };
  return (
    <section aria-label="Role" className="role">
      <h3>Role</h3>
      <p data-testid="role">
        <strong>{ROLE_NAMES[role]}</strong>, because {ROLE_TRAITS[role]} suit it best. Only a {role} can{' '}
        {ROLE_JOBS[role]}.
      </p>
      <ul className="facts">
        <li>
          {role === 'builder' && `Delivered ${count(skills.building.loads, 'load', 'loads')} of wood.`}
          {role === 'farmer' && `Delivered ${count(skills.farming.loads, 'load', 'loads')} of grain.`}
          {role === 'healer' && `Made the sick better with herbs ${count(skills.healing.loads, 'time', 'times')}.`}
          {role === 'forager' &&
            `Passed on news about food ${count(news.told, 'time', 'times')}; ${news.helped} of them reached a neighbour heading for an empty bush or knowing of no food.`}
        </li>
        <li>
          Time so far: {share(work.time)} on its work, {share(timeSpent.eat)} seeking food,{' '}
          {share(timeSpent.rest + timeSpent.shelter)} resting or sheltering.
        </li>
        {role === 'healer' && <li data-testid="healer-herb">{herbChoiceText(detail.mind.beliefs)}</li>}
        {work.level > 0 && (
          <li>
            {role === 'healer'
              ? `Practice makes its herbs work ${(1 + SKILL_BONUS * work.level).toFixed(1)}× as well.`
              : `Practice makes it work as if ${(1 + SKILL_BONUS * work.level).toFixed(1)}× as strong.`}
          </li>
        )}
      </ul>
    </section>
  );
}
