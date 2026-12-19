import { useEffect, useRef } from 'react';
import { LEARNING_SUMMARY as S } from '../generated/learningSummary';
import {
  FAILED_TRIP_PENALTY,
  SOCIAL_LEARNING_RATE,
  SOCIAL_NOTICE_RADIUS,
  HIGH_HUNGER,
  LEARNING_RATE,
  RANDOM_TRY_CHANCE,
  REWARD_PER_HEALTH_LOST,
  REWARD_PER_HUNGER_REDUCED,
  REWARD_PER_URGENT_HUNGER_REDUCED,
  URGENT_HUNGER,
} from '../sim';
import { useAppStore } from '../state/store';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const share = (x: number) => `${Math.round(x * 100)}%`;
const weight = (x: number) => (x === 1 ? '' : `${x} × `);

/** Learning vs random survival in words; "about the same" when the gap is inside the spread between seeds. */
function survivalPhrase(s: { learning: number; random: number; differenceSd: number }): string {
  const gap = s.learning - s.random;
  if (Math.abs(gap) < s.differenceSd) return 'about the same as random choosers';
  return gap > 0 ? `${gap.toFixed(1)} more than random choosers` : `${(-gap).toFixed(1)} fewer than random choosers`;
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
            Every villager keeps its own small table: for being less hungry (below {HIGH_HUNGER}) and very hungry (
            {HIGH_HUNGER}+), a value for seeking amber berries, violet berries, or exploring for something new. All
            values start at 0. One berry is nourishing; the other is hardy (it keeps growing in a drought) but makes
            villagers ill. Which is which changes from world to world, and nobody is told.
          </p>
          <p>
            Villagers also learn from each other. When a villager eats berries, awake villagers within{' '}
            {SOCIAL_NOTICE_RADIUS} cells move their own value for that berry towards the eater&apos;s reward, at{' '}
            {SOCIAL_LEARNING_RATE} instead of {LEARNING_RATE}. They notice good meals and illness alike.
          </p>
          <p>
            Only the choice of <em>what</em> to seek is learned. <em>When</em> to eat, rest or wander comes from fixed
            utility scores, and a food drop a villager knows about is always taken.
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
            reward = hunger cost before − hunger cost after − {weight(REWARD_PER_HEALTH_LOST)}health lost
            <br />
            hunger cost = {REWARD_PER_HUNGER_REDUCED} a point,{' '}
            {REWARD_PER_HUNGER_REDUCED + REWARD_PER_URGENT_HUNGER_REDUCED} a point above {URGENT_HUNGER}
            <br />
            (−{FAILED_TRIP_PENALTY} more if the food was gone or a search found nothing)
            <br />
            value ← value + {LEARNING_RATE} × (reward − value)
          </p>
          <p className="muted">
            Hunger costs more above {URGENT_HUNGER} because health stops recovering there: a meal matters more the
            closer a villager is to starving, even if it makes them ill.
          </p>
          <p className="muted">
            Technically: tabular Q-learning in bandit form (no discounting), with ε-greedy exploration. The villager
            panel shows each decision and the value it changed.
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
              <strong>Survival</strong> after {S.days} days without help: {normal.learning} of 50 in normal weather,{' '}
              {survivalPhrase(normal)} ({normal.random}); {dry.learning} in The Long Dry&apos;s weather,{' '}
              {survivalPhrase(dry)} ({dry.random}).
            </li>
            <li>
              <strong>Drought with only the hardy berry left</strong>: villagers ate it in{' '}
              {share(S.drought.hardyShareLow)} of food choices when less hungry and {share(S.drought.hardyShareHigh)}{' '}
              when very hungry; the rest of the time they kept looking.
            </li>
          </ul>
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
                {s.social} with neighbours, {s.alone} without; {socialSurvivalPhrase(s, S.seeds)}.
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

        <section>
          <h3>Limits</h3>
          <ul>
            {survivalSimilar && (
              <li>
                Learning makes villagers avoid the harmful berry, but it barely changes how many survive. Preferring one
                berry means longer walks, and in this world time costs more lives than sickness does.
              </li>
            )}
            {droughtWorse && (
              <li>
                In The Long Dry&apos;s weather, learning villagers survive worse than random choosers. They learn to
                avoid the hardy berry, which in a drought is often the only food left.
              </li>
            )}
            <li>
              Villagers learn from what they eat and from the meals they see neighbours eat. They never tell each other
              anything.
            </li>
            <li>Values are noisy, and the very-hungry row is rarely used until food runs short.</li>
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
