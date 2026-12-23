import { useEffect, useRef } from 'react';
import { BURIALS_SUMMARY as B } from '../generated/burialsSummary';
import { ELDERS_SUMMARY as E } from '../generated/eldersSummary';
import { LEARNING_SUMMARY as S } from '../generated/learningSummary';
import {
  BODY_ILLNESS_RADIUS,
  BODY_SAFE_TICKS,
  HERB_CURE,
  ILLNESS_FELT_COST,
  LONG_WINTER,
  ILLNESS_RECOVERY_PER_DAY,
  ILLNESS_REST_RECOVERY_PER_DAY,
  ACTIVITY_RANDOM_TRY_CHANCE,
  BUILDING_HORIZON_DAYS,
  ELDER_COUNT,
  FAILED_TRIP_PENALTY,
  FIRE_RADIUS,
  FIRE_WOOD_PER_DAY,
  GRANARY_OPEN_HUNGER,
  GRANARY_WOOD,
  HIDDEN_UNITS,
  INSTINCT_ENERGY,
  INSTINCT_HUNGER,
  NETWORK_LEARNING_RATE,
  NETWORK_SOCIAL_LEARNING_RATE,
  SEEN_WEIGHT,
  SKILL_BONUS,
  SKILL_RATE,
  SENSES,
  SEASON_DAYS,
  TICKS_PER_DAY,
  SEASON_RULES,
  SERIOUS_ILLNESS,
  SOCIAL_NOTICE_RADIUS,
  RANDOM_TRY_CHANCE,
  REWARD_PER_HEALTH_LOST,
  REWARD_PER_HUNGER_REDUCED,
  REWARD_PER_URGENT_HUNGER_REDUCED,
  URGENT_HUNGER,
} from '../sim';
import { useAppStore } from '../state/store';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const share = (x: number) => `${Math.round(x * 100)}%`;
const one = (x: number) => x.toFixed(1);
const weight = (x: number) => (x === 1 ? '' : `${x} × `);

/** Learning vs random survival in words; "about the same" when the gap is inside the spread between seeds. */
function survivalPhrase(s: { learning: number; random: number; differenceSd: number }): string {
  const gap = s.learning - s.random;
  if (Math.abs(gap) < s.differenceSd) return 'about the same as random choosers';
  return gap > 0 ? `${gap.toFixed(1)} more than random choosers` : `${(-gap).toFixed(1)} fewer than random choosers`;
}

/** Network vs the old table in words; "about the same" when the gap is inside the spread between seeds. */
function tablePhrase(s: { network: number; table: number; differenceSd: number }): string {
  const gap = s.network - s.table;
  if (Math.abs(gap) < s.differenceSd) return 'about the same';
  return gap > 0 ? `${gap.toFixed(1)} more` : `${(-gap).toFixed(1)} fewer`;
}

/** With neighbours vs alone, counted per world: "fewer on 18 of 20 worlds, more on 2". */
function socialSurvivalPhrase(s: { better: number; same: number; worse: number }, seeds: number): string {
  const parts = [
    s.worse && `fewer on ${s.worse} of ${seeds} worlds`,
    s.better && `more on ${s.better}`,
    s.same && `the same on ${s.same}`,
  ].filter(Boolean);
  return parts.join(', ');
}

/** With the granary vs without, counted per world: "more on 17 of 20 worlds, fewer on 2". */
function granaryPhrase(s: { better: number; same: number; worse: number }, seeds: number): string {
  const parts = [
    s.better && `more on ${s.better} of ${seeds} worlds`,
    s.worse && `fewer on ${s.worse}`,
    s.same && `the same on ${s.same}`,
  ].filter(Boolean);
  return parts.join(', ');
}

/**
 * What villagers learn, how, and what that was measured to change. Numbers come
 * from src/generated/learningSummary.ts, written by `npm run compare`.
 */
export function HowItLearns() {
  const open = useAppStore((s) => s.howItLearnsOpen);
  const setOpen = useAppStore((s) => s.setHowItLearnsOpen);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const c = S.controlled;
  const normal = S.survival.normal;
  const dry = S.survival.longDry;
  const survivalSimilar = [normal, dry].every((s) => Math.abs(s.learning - s.random) < s.differenceSd);
  const social = S.social;
  const firstWindow = social.windows[0];
  const lastWindow = social.windows[social.windows.length - 1];
  const droughtWorse = dry.random - dry.learning >= dry.differenceSd;
  const tableSimilar = S.table.survival.every((t) => Math.abs(t.network - t.table) < t.differenceSd);
  const builtDay = S.granary.find((g) => g.weather === 'normal')?.builtDay ?? null;
  const socialWary =
    social.drought.hardyShareHigh < social.drought.hardyShareHighWithout &&
    social.drought.hardyShareLow < social.drought.hardyShareLowWithout;

  return (
    <dialog
      ref={ref}
      className="how-it-learns"
      aria-labelledby="how-title"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        // A click on the backdrop (the dialog element itself, outside its content) closes it.
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="how-content">
        <header className="how-head">
          <h2 id="how-title">How it learns</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
            ✕
          </button>
        </header>

        <section>
          <h3>What each villager learns</h3>
          <p>
            Every villager has its own small neural network. When it goes for food, the network takes {SENSES.length}{' '}
            things it senses: its hunger (and how far above 50), health and energy; how near the closest amber and
            violet sites and the granary are, and whether they had food when it last saw them; how many food sites it
            knows; and whether the land is dry. It passes them through {HIDDEN_UNITS} hidden units and gives a value for
            seeking amber berries, violet berries, grain from the granary, or exploring for something new. Every value
            starts at 0.
          </p>
          <p>
            One berry is nourishing; the other is hardy (it keeps growing in a drought) but makes villagers ill. Which
            is which changes from world to world, and nobody is told: it is never one of the senses.
          </p>
          <p>
            Villagers also learn from each other. When a villager eats berries, awake villagers within{' '}
            {SOCIAL_NOTICE_RADIUS} cells train their own network on the eater&apos;s situation and reward, at{' '}
            {NETWORK_SOCIAL_LEARNING_RATE} instead of {NETWORK_LEARNING_RATE}. They notice good meals and illness alike.
            Both rates are multiplied by the villager&apos;s intelligence.
          </p>
          <p>
            A food drop a villager knows about is always taken. Anyone may eat from the granary, once hungry (
            {GRANARY_OPEN_HUNGER}+) and when they last saw or heard of grain in it; grain is learned from like any meal,
            but neighbours do not watch it being eaten.
          </p>
          <p>
            Bad berries, and getting nearly frozen, make a villager ill. An illness lasts: it costs health every day and
            none comes back until the villager is well. A mild one fades by about {ILLNESS_RECOVERY_PER_DAY} of 100
            points a day, or {ILLNESS_REST_RECOVERY_PER_DAY} while resting. From {SERIOUS_ILLNESS} points it is serious
            and does not fade: rest keeps it as it is, being up and about makes it worse, and only a healer&apos;s herbs
            lower it, by {HERB_CURE} points or more a dose. Healers see to the seriously ill first. Illness does not
            spread from one villager to another, but it does from the dead: a body left unburied for{' '}
            {BODY_SAFE_TICKS / TICKS_PER_DAY} days begins to make people within {BODY_ILLNESS_RADIUS} cells ill.
          </p>
        </section>

        <section>
          <h3>Seasons</h3>
          <p>
            A season lasts {SEASON_DAYS} days, and the village starts in spring. Compared with summer, berries grow at{' '}
            {share(SEASON_RULES.spring.berries)} in spring, {share(SEASON_RULES.autumn.berries)} in autumn and{' '}
            {share(SEASON_RULES.winter.berries)} in winter. Grain grows best in autumn and not at all in winter, when
            cold spells last {SEASON_RULES.winter.coldDays[0]} to {SEASON_RULES.winter.coldDays[1]} days instead of one.
            Even on a clear winter day, anyone outside slowly cools to a warmth of {SEASON_RULES.winter.clearWarmth} of
            100, and gets warm again only at home, fastest in a cottage, or by the campfire. The Long Dry is played
            entirely in summer. The Long Winter runs from the first day of autumn to the end of a harder winter, when
            berries grow at {share(LONG_WINTER.berries)}.
          </p>
          <p>
            Villagers are not told what a season does. Each day they see how much food is growing, and remember it by
            season. {ELDER_COUNT} of the settlers are elders, with grey hair: the game gives them the memory of a year
            lived before. When the season to come grows clearly less food than this one, elders tell the neighbours near
            them, who believe it about halfway. Whoever knows a leaner season is coming counts stored grain as worth
            more. Villagers without that warning only find out by living through a winter.
          </p>
        </section>

        <section>
          <h3>The campfire</h3>
          <p>
            One fire burns beside the plaza in cold spells and storms, and whenever someone near it is chilled, as long
            as there is firewood on its pile. It keeps everyone within {FIRE_RADIUS} cells warm, in the open or in a
            tent, and uses {FIRE_WOOD_PER_DAY} pieces a day. Anyone can gather fallen branches for it, whatever their
            role. Nobody tells them to: at first they try it out of curiosity, and then they learn what a piece is worth
            from what bad weather cost people with the fire burning and without it.
          </p>
        </section>

        <section>
          <h3>What to do: learned facts and a plan</h3>
          <p>
            <em>When</em> to eat, rest, get out of the weather, wander, build, harvest, gather firewood or mend is
            learned too, in a different way. A villager starts knowing nothing about food, weather or work. It learns
            facts from what happens to it and to neighbours it sees: what a food trip brings and how long it takes, how
            fast hunger grows and rest restores, how long each job takes, how much health a day of storm or cold spell
            costs outside, in a tent, in a torn tent or in a cottage, how often storms come, how often food runs short,
            what an illness costs and how much rest helps. What it sees counts {share(SEEN_WEIGHT)} as much as what
            happens to it, times its intelligence.
          </p>
          <p>
            Whenever it finishes something, the sky changes, or a day has passed, it plans with those facts: for each
            thing it could do, it predicts its hunger, tiredness and health a day ahead, and adds what the work pays
            later (a cottage spares its residents what storms cost in tents, counted over {BUILDING_HORIZON_DAYS} days;
            a mended tent, what they cost in a torn one; stored grain, hunger when food runs short, shared by the whole
            village and worth less as the granary fills). Work for others counts by its sociability, and its strength
            sets how much it brings a trip. It does what comes out best. When it has finished something,{' '}
            {share(ACTIVITY_RANDOM_TRY_CHANCE)} of the time it tries something at random, and something it has never
            done counts a little higher; in the middle of a trip it only weighs what is left of it, and with a load in
            hand it delivers first unless the weather or an instinct interrupts. What a building is for is known; what
            it is worth is learned. The villager panel shows the plan behind each choice and the facts behind the plan.
          </p>
          <p>
            Practice makes a villager better: each load of wood or grain, or dose of herbs, it delivers closes{' '}
            {share(SKILL_RATE)} of the way left to a full skill, times its intelligence, and a full skill makes it work
            as if {1 + SKILL_BONUS}× as strong (or its herbs work that much better). Its plan counts its own loads, so
            it comes to value its work more.
          </p>
          <p>
            Each villager has a role for life, set by its traits, not learned: builders (strength and stamina) cut wood
            and build, farmers (sociability and little need for rest) harvest, foragers (curiosity and intelligence)
            scout for food and tell awake neighbours which bushes they know are empty or full again, or where food is if
            they know of none, and healers (sociability and intelligence) pick herbs beside the trees and take them to
            the sick. Word of who is ill reaches every healer. Nobody can do another role&apos;s work. <em>When</em> to
            do its own is still its choice, from its plan. Everyone finds its own food, rests, shelters and mends its
            own tent.
          </p>
          <p>
            Anyone may bury the dead: carry a body to the graveyard and dig a grave there, which takes days. Laying a
            neighbour to rest is worth something to a villager from the start, more the more sociable it is. That is
            built in, not learned. How much illness a body brings on is learned, and adds to it. The words on a grave
            come from what is on record about whoever lies there.
          </p>
          <p>
            Instincts, labelled as such: a starving villager (hunger {INSTINCT_HUNGER}+) looks for food and an exhausted
            one (energy {INSTINCT_ENERGY} or less) rests, whatever its plan says.
          </p>
        </section>

        <section>
          <h3>Choosing and updating</h3>
          <p>
            When it goes to find food, a villager picks the option with the highest value among the foods it knows a
            place for; {share(RANDOM_TRY_CHANCE)} of the time it tries one at random instead. When the trip ends it
            scores the outcome from its own needs:
          </p>
          <p className="formula">
            reward = hunger cost before − hunger cost after − {weight(REWARD_PER_HEALTH_LOST)}health lost −{' '}
            {ILLNESS_FELT_COST} × sickness caught
            <br />
            hunger cost = {REWARD_PER_HUNGER_REDUCED} a point,{' '}
            {REWARD_PER_HUNGER_REDUCED + REWARD_PER_URGENT_HUNGER_REDUCED} a point above {URGENT_HUNGER}
            <br />
            (−{FAILED_TRIP_PENALTY} more if the food was gone or a search found nothing)
          </p>
          <p>
            Then one small step of training moves the network&apos;s value for the choice it made, in that situation,
            towards the reward (rate {NETWORK_LEARNING_RATE}). The other values can shift a little too, because all four
            share the hidden units.
          </p>
          <p className="muted">
            Hunger costs more above {URGENT_HUNGER} because health stops recovering there: a meal matters more the
            closer a villager is to starving, even if it makes them ill.
          </p>
          <p className="muted">
            Technically: a contextual bandit whose values come from a one-hidden-layer ReLU network, trained online by
            stochastic gradient descent on squared error, with ε-greedy exploration. With the hidden units that are
            active, a value is exactly a sum of one part per sense plus a baseline: the villager panel shows those parts
            for each decision and the value it changed.
          </p>
        </section>

        <section>
          <h3>What was measured</h3>
          <p className="muted">
            {S.seeds} seeded worlds, {S.days} days each, learning villagers against villagers who choose at random under
            identical rules.
          </p>
          <ul>
            <li>
              <strong>Harmful choices</strong>, with both foods equally available: learning villagers chose the hardy
              berry in {pct(c.learning.early)} of choices on days {c.earlyDays} and {pct(c.learning.late)} on days{' '}
              {c.lateDays}. Random choosers: {pct(c.random.early)} and {pct(c.random.late)}. Learning was lower on{' '}
              {c.seedsLearningLower} of {S.seeds} worlds ({(c.learning.choices + c.random.choices).toLocaleString('en')}{' '}
              choices counted).
            </li>
            <li>
              <strong>Survival</strong> after {S.days} days without help: {one(normal.learning)} of 50 in normal
              weather, {survivalPhrase(normal)} ({one(normal.random)}); {one(dry.learning)} in The Long Dry&apos;s
              weather, {survivalPhrase(dry)} ({one(dry.random)}).
            </li>
            <li>
              <strong>Drought with only the hardy berry left</strong>: villagers ate it in{' '}
              {share(S.drought.hardyShareLow)} of food choices when less hungry and {share(S.drought.hardyShareHigh)}{' '}
              when very hungry; the rest of the time they kept looking.
            </li>
            <li data-testid="roles-result">
              <strong>Roles</strong>: {one(S.roles.alive)} of 50 survived with work divided by role,{' '}
              {one(S.roles.aliveEveryone)} when everyone could do everything, and {one(S.roles.aliveSilent)} when
              foragers told nobody what they knew. Of builders {share(S.roles.survived.builder)} survived, of farmers{' '}
              {share(S.roles.survived.farmer)}, of foragers {share(S.roles.survived.forager)} and of healers{' '}
              {share(S.roles.survived.healer)}.
            </li>
            <li data-testid="sickness-result">
              <strong>Sickness</strong>: villagers were ill {share(S.sickness.ill)} of the time. {one(S.roles.alive)} of
              50 survived with healers at work, {one(S.sickness.aliveUntreated)} without (more in {S.sickness.better} of{' '}
              {S.seeds} worlds, fewer in {S.sickness.worse}).
            </li>
            <li data-testid="seasons-result">
              <strong>Seasons</strong>: of 50 villagers, {one(S.year.alive[0])} were alive at the end of spring,{' '}
              {one(S.year.alive[1])} after summer, {one(S.year.alive[2])} after autumn and {one(S.year.alive[3])} after
              winter. In the same worlds kept in summer all year, {one(S.year.alwaysSummer)} were.
            </li>
            <li data-testid="campfire-result">
              <strong>Campfire</strong>: after a year {one(S.campfire.alive)} of 50 were alive with it and{' '}
              {one(S.campfire.aliveWithout)} without (more in {S.campfire.better} of {S.seeds} worlds, fewer in{' '}
              {S.campfire.worse}). With a warm camp villagers built fewer cottages: {one(S.campfire.cottages)} instead
              of {one(S.campfire.cottagesWithout)}.
            </li>
            <li data-testid="elders-result">
              <strong>Elders</strong>: after the first winter {one(E.five.alive[0])} were alive with {ELDER_COUNT}{' '}
              elders, {one(E.none.alive[0])} with none and {one(E.all.alive[0])} if everyone remembered; after the
              second, {one(E.five.alive[1])}, {one(E.none.alive[1])} and {one(E.all.alive[1])}. The granary held{' '}
              {Math.round(E.five.grain[0])} portions of grain when the first winter began, against{' '}
              {Math.round(E.none.grain[0])} without elders.
            </li>
            <li data-testid="burials-result">
              <strong>Burials</strong>: after a year {one(B.alive.played)} were alive, against {one(B.alive.unburied)}{' '}
              if nobody was ever buried and {one(B.alive.harmless)} if nobody was and bodies did no harm.{' '}
              {share(B.buriedShare)} of the dead were buried within the year, half of them within {one(B.medianWait)}{' '}
              days.
            </li>
            <li data-testid="activity-result">
              <strong>What to do</strong>, with storms and cold spells: villagers planning from learned facts kept{' '}
              {one(S.activities.learning.alive)} of 50 alive after {S.days} days and built{' '}
              {one(S.activities.learning.cottages)} cottages; picking activities at random kept{' '}
              {one(S.activities.random.alive)}; fixed utility rules kept {one(S.activities.rules.alive)}. Learning did
              better than random in {S.activities.betterThanRandom} of {S.seeds} worlds, and better than the rules in{' '}
              {S.activities.betterThanRules} (worse in {S.activities.worseThanRules}).
            </li>
          </ul>
        </section>

        <section data-testid="network-result">
          <h3>Against the simpler table it replaced</h3>
          <p className="muted">
            Until engine version 11 each villager learned six numbers: one per option, for hunger below and above 60.
            Same {S.seeds} worlds and rules, only the learner changed:
          </p>
          <ul>
            <li>
              <strong>Harmful choices</strong> on days {c.lateDays}, with both foods available: {pct(c.learning.late)}{' '}
              with the network, {pct(S.table.controlledLate)} with the table.
            </li>
            {S.table.survival.map((t) => (
              <li key={t.weather}>
                <strong>Survival, {t.weather === 'normal' ? 'normal weather' : 'The Long Dry’s weather'}</strong>:{' '}
                {one(t.network)} with the network, {one(t.table)} with the table: {tablePhrase(t)} (better on {t.better}{' '}
                of {S.seeds} worlds, worse on {t.worse}).
              </li>
            ))}
          </ul>
          {tableSimilar && (
            <p>
              The network does not measurably beat the table yet. It weighs more of what a villager senses, explains
              each value, and can take on new choices as the world grows.
            </p>
          )}
        </section>

        <section data-testid="social-learning-result">
          <h3>What learning from neighbours adds</h3>
          <p className="muted">
            Same {S.seeds} worlds, with learning from neighbours switched off for comparison only:
          </p>
          <ul>
            {firstWindow && lastWindow && (
              <li>
                <strong>Harmful choices</strong>: {pct(firstWindow.social)} on days {firstWindow.days} with neighbours (
                {pct(firstWindow.alone)} without), {pct(lastWindow.social)} on days {lastWindow.days} (
                {pct(lastWindow.alone)} without). Lower in the first days on {social.seedsFasterFirstWindow} of{' '}
                {S.seeds} worlds.
              </li>
            )}
            {social.survival.map((s) => (
              <li key={s.weather}>
                <strong>Survival, {s.weather === 'normal' ? 'normal weather' : 'The Long Dry’s weather'}</strong>:{' '}
                {one(s.social)} with neighbours, {one(s.alone)} without; {socialSurvivalPhrase(s, S.seeds)}.
              </li>
            ))}
            <li>
              <strong>Drought with only the hardy berry left</strong>: villagers ate it in{' '}
              {share(social.drought.hardyShareLow)} of food choices when less hungry and{' '}
              {share(social.drought.hardyShareHigh)} when very hungry ({share(social.drought.hardyShareLowWithout)} and{' '}
              {share(social.drought.hardyShareHighWithout)} without).
            </li>
          </ul>
          {socialWary && (
            <p>
              Learning from neighbours makes villagers warier of the hardy berry, including when it is the only food
              left.
            </p>
          )}
        </section>

        <section data-testid="granary-result">
          <h3>What the granary adds</h3>
          <p className="muted">
            Villagers cut {GRANARY_WOOD} logs to build it, then carry ripe grain from the fields into it. The fields
            stop ripening in a drought.
            {builtDay !== null && ` In normal weather it was finished on day ${one(builtDay)} on average.`} Same{' '}
            {S.seeds} worlds, with building switched off for comparison only:
          </p>
          <ul>
            {S.granary.map((g) => (
              <li key={g.weather}>
                <strong>
                  Survival,{' '}
                  {g.weather === 'normal'
                    ? 'normal weather'
                    : g.weather === 'longDry'
                      ? 'The Long Dry’s weather'
                      : 'a drought from day 16'}
                </strong>
                : {one(g.with)} with the granary, {one(g.without)} without; {granaryPhrase(g, S.seeds)}.
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3>Limits</h3>
          <ul>
            {survivalSimilar && (
              <li>
                Learning makes villagers avoid the harmful berry, but it barely changes how many survive. Preferring one
                berry means longer walks, and time spent walking costs lives too.
              </li>
            )}
            {droughtWorse && (
              <li>
                In The Long Dry&apos;s weather, learning villagers survive worse than random choosers. They learn to
                avoid the hardy berry, which in a drought is often the only food left.
              </li>
            )}
            <li>
              Villagers learn from what happens to them and to neighbours they see. The only thing they tell each other
              is foragers&apos; news of food.
            </li>
            <li>
              Each network learns from a few dozen trips and the meals it sees in a lifetime, so its values are noisy.
            </li>
            <li>
              This is one simulated world with hand-set rules. The results describe these rules, not real animals or
              people.
            </li>
          </ul>
          <p className="muted">
            Engine version {S.engineVersion}. Full report with every world: docs/reports/learning-comparison.md in the
            source, regenerated by <code>npm run compare</code>.
          </p>
        </section>
      </div>
    </dialog>
  );
}

/** Opens the How it learns panel. */
export function HowItLearnsButton({ className = 'link' }: { className?: string }) {
  const setOpen = useAppStore((s) => s.setHowItLearnsOpen);
  return (
    <button type="button" className={className} onClick={() => setOpen(true)}>
      How it learns
    </button>
  );
}
