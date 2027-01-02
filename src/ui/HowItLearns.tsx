import { useEffect, useRef, type ReactNode } from 'react';
import { BIRTHS_SUMMARY as F } from '../generated/birthsSummary';
import { CHILDHOOD_SUMMARY as H } from '../generated/childhoodSummary';
import { GENES_SUMMARY as G } from '../generated/genesSummary';
import { LOSS_SUMMARY as L } from '../generated/lossSummary';
import { BURIALS_SUMMARY as B } from '../generated/burialsSummary';
import { CARE_SUMMARY as K } from '../generated/careSummary';
import { COMPANY_SUMMARY as C } from '../generated/companySummary';
import { ELDERS_SUMMARY as E } from '../generated/eldersSummary';
import { LEARNING_SUMMARY as S } from '../generated/learningSummary';
import {
  ADULT_YEARS,
  ALONE_PER_DAY,
  COMPANY_BEST_PER_DAY,
  COMPANY_MOOD_PER_DAY,
  COMPANY_WORST_PER_DAY,
  KNOWING_HALF_DAYS,
  KNOWING_MOST,
  BODY_GONE_TICKS,
  BODY_ILLNESS_RADIUS,
  BODY_SAFE_TICKS,
  HERB_CURE,
  HERB_DOSES,
  HERBS,
  ILLNESS_FELT_COST,
  ILLNESS_PER_PERSON,
  LONG_HORIZON_DAYS,
  LONG_WINTER,
  MAIN_WORK_MIN_DAYS,
  WORK_LOG_DAYS,
  ILLNESS_RECOVERY_PER_DAY,
  ILLNESS_REST_RECOVERY_PER_DAY,
  ACTIVITY_RANDOM_TRY_CHANCE,
  AVERAGE,
  BIRTH_CHANCE_PER_DAY,
  BUILDING_HORIZON_DAYS,
  BUSH_LEARNING_RATE,
  CARE_POINTS,
  CATCHING_PER_DAY,
  COTTAGE_CAPACITY,
  ELDER_COUNT,
  FACT_MEMORY,
  FAILED_TRIP_PENALTY,
  FIRE_RADIUS,
  FISH_CAPACITY,
  FISH_ENOUGH,
  FLOOR_ROOM,
  FIRE_WOOD_PER_DAY,
  FAR_AWAY,
  GENERATED_TRAIT_MAX,
  GENERATED_TRAIT_MIN,
  GRANARY_WOOD,
  lasting,
  LIFE_YEARS_MAX,
  LIFE_YEARS_MIN,
  LISTEN_TO_EXPERIENCE,
  BRIDGE_WOOD,
  BUSH_GROWS_DAYS,
  DIG_TRIPS,
  GROUND_HOLDS_DAYS,
  MUTATION_CHANCE,
  OLD_YEARS,
  PATH_AT,
  PATH_GONE_AT,
  PATH_HOLDS,
  PATH_PACE,
  PLOTS_MOST,
  HIDDEN_UNITS,
  HIGH_HUNGER,
  INSTINCT_ENERGY,
  INSTINCT_HUNGER,
  NETWORK_LEARNING_RATE,
  NETWORK_SOCIAL_LEARNING_RATE,
  SATED_HUNGER,
  SEEN_WEIGHT,
  SKILL_BONUS,
  SKILL_RATE,
  ROAD_GONE_AT,
  ROAD_MENDS,
  ROAD_PACE,
  ROUND_NOTICED,
  ROUNDS_DAYS,
  ROUNDS_TOLD_DAYS,
  STEP_WEARS,
  SENSES,
  REGROWTH_YEARS,
  RUIN_TICKS,
  SEASON_DAYS,
  SILENT_GENES,
  TALENT_MAX,
  TALENT_MIN,
  TALK_INTERVAL_TICKS,
  TENT_CAPACITY,
  SOIL_PORTIONS,
  SOIL_REST_YEARS,
  TICKS_PER_DAY,
  TIES_KEPT,
  TOLD_WEIGHT,
  TOPICS,
  SEASON_RULES,
  SERIOUS_ILLNESS,
  SOCIAL_NOTICE_RADIUS,
  RANDOM_TRY_CHANCE,
  REWARD_PER_HEALTH_LOST,
  REWARD_PER_HUNGER_REDUCED,
  REWARD_PER_URGENT_HUNGER_REDUCED,
  URGENT_HUNGER,
  VILLAGE_SHARE,
  WEAR_MOST,
} from '../sim';
import { FRIEND_POINTS, RIVAL_POINTS } from './tieText';
import { useAppStore } from '../state/store';
import { listText } from './describe';

const W = S.weighing;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const share = (x: number) => `${Math.round(x * 100)}%`;
const one = (x: number) => x.toFixed(1);
/** How old people with this longevity get, on average. */
const yearsFor = (longevity: number) =>
  Math.round(((LIFE_YEARS_MIN + LIFE_YEARS_MAX) / 2) * lasting({ ...AVERAGE, longevity }));
interface Gap {
  mean: number;
  error: number;
}
/** A difference in words, and how far it may be off by chance. */
const gap = ({ mean, error }: Gap, unit: string) =>
  `${Math.abs(mean).toFixed(1)} ± ${error.toFixed(1)}${unit} ${mean < 0 ? 'less' : 'more'}`;
const weight = (x: number) => (x === 1 ? '' : `${x} × `);

/** Whether an average gap over all worlds is more than chance: at least twice its standard error. */
function isClear(gap: number, differenceSd: number): boolean {
  return Math.abs(gap) >= (2 * differenceSd) / Math.sqrt(S.seeds);
}

/** Learning vs random survival in words. */
function survivalPhrase(s: { learning: number; random: number; differenceSd: number }): string {
  const gap = s.learning - s.random;
  if (!isClear(gap, s.differenceSd)) return 'not clearly different from random choosers';
  return gap > 0 ? `${gap.toFixed(1)} more than random choosers` : `${(-gap).toFixed(1)} fewer than random choosers`;
}

/** Network vs the old table in words; "about the same" when the gap could be chance. */
function tablePhrase(s: { network: number; table: number; differenceSd: number }): string {
  const gap = s.network - s.table;
  if (!isClear(gap, s.differenceSd)) return 'about the same';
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

/** With weighing vs without, counted per world: "more in 17 of 20 worlds, fewer in 2". */
function weighingPhrase(s: { better: number; worse: number }): string {
  return `more in ${s.better} of ${S.seeds} worlds, fewer in ${s.worse}`;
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
  const social = S.social;
  const firstWindow = social.windows[0];
  const lastWindow = social.windows[social.windows.length - 1];
  const droughtHelped = dry.learning > dry.random && isClear(dry.learning - dry.random, dry.differenceSd);
  const tableSimilar = S.table.survival.every((t) => !isClear(t.network - t.table, t.differenceSd));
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
            things it senses: its hunger (and how far above 50), health and energy; how near the amber and violet bushes
            it would go to are, and how likely it thinks it is to eat there; how near the granary is, and whether it
            last had grain; how near a food drop is; how many food sites it knows; whether the land is dry; and how near
            a pool with fish is, and how likely it thinks it is to catch one. It passes them through {HIDDEN_UNITS}{' '}
            hidden units and gives a value for seeking amber berries, violet berries, grain from the granary, a food
            drop, or fish, or exploring for something new. Every value starts at 0.
          </p>
          <p>
            One berry is nourishing; the other is hardy (it keeps growing in a drought) but makes villagers ill. Which
            is which changes from world to world, and nobody is told: it is never one of the senses.
          </p>
          <p>
            Villagers also learn from each other. When a villager has eaten, awake villagers within{' '}
            {SOCIAL_NOTICE_RADIUS} cells train their own network on the eater&apos;s situation and reward, at{' '}
            {NETWORK_SOCIAL_LEARNING_RATE} instead of {NETWORK_LEARNING_RATE}. They notice good meals and illness alike.
            They learn the same way from a neighbour who walks to food and finds nothing, and from how its searches end:
            seeing only the trips that end with food would make a berry look easier to get than it is. Both rates are
            multiplied by the villager&apos;s intelligence. And they tell each other: a villager who has learned from at
            least {LISTEN_TO_EXPERIENCE}× as many meals of a berry passes on what its own network expects of it, and the
            listener&apos;s network takes one step toward that, as if it had seen a meal.
          </p>
          <p>
            To the network everything {FAR_AWAY} cells away or further looks equally far. For such a walk a villager
            reckons what starving on the way would cost it, and takes that off the value: at what hunger starving
            begins, what a day of it costs and how fast it gets hungry, all as it has learned them. Someone who knows
            nothing of starving yet sees nothing against going.
          </p>
          <p>
            A food drop is learned about like the rest. When one lands, whoever is near notices and thinks again about
            what to do. Nobody is told what is in it or that they should go.
          </p>
          <p>
            Anyone may eat from the granary, at any hunger, when they last saw or heard of grain in it. Before a
            villager chooses, it weighs a portion: the hunger and the starving it would spare itself now, against the
            starving it may spare somebody later if it stays in the store. That counts for more the leaner the leanest
            season it knows of, the emptier the store and the more it cares for the others. If the store comes out
            ahead, it leaves the grain. What starving costs, how filling grain is and how much grows in each season it
            has all found out or been told. Someone who knows nothing of starving, or of a lean season, sees no reason
            to leave any. Two things about grain are built in: a search for new food never ends at the granary, and
            nobody goes back to an empty one before they see or hear of grain in it.
          </p>
          <p>
            Bad berries, and getting nearly frozen, make a villager ill. An illness lasts: it costs health every day and
            none comes back until the villager is well. A mild one fades by about {ILLNESS_RECOVERY_PER_DAY} of 100
            points a day, or {ILLNESS_REST_RECOVERY_PER_DAY} while resting. From {SERIOUS_ILLNESS} points it is serious
            and does not fade: rest keeps it as it is, being up and about makes it worse, and only one of the herbs
            lowers it, by about {HERB_CURE} points a dose, more or less by how good at it the giver is; which one,
            villagers have to find out. Whoever sets out to heal takes {HERB_DOSES} doses along: a good healer makes
            several people better with them, a poor one hardly one. Whoever heals sees to the seriously ill first.
            Illness also comes from the dead: a body left unburied for {BODY_SAFE_TICKS / TICKS_PER_DAY} days begins to
            make people within {BODY_ILLNESS_RADIUS} cells ill, and goes on doing so until, after{' '}
            {BODY_GONE_TICKS / TICKS_PER_DAY} days, nothing is left of it.
          </p>
        </section>

        <section data-testid="catching-explained">
          <h3>Illness between people</h3>
          <p>
            In half of all worlds illness passes from one person to another, and in the other half it doesn&apos;t. The
            world&apos;s seed decides, and nobody is told: not the villagers, and not you. Where it does, somebody well
            who keeps an ill person company catches it about {CATCHING_PER_DAY} times for every day they spend together,{' '}
            {ILLNESS_PER_PERSON} points each time. Walking past or sleeping in the same tent passes nothing on.
          </p>
          <p>
            Villagers remember how much illness a day with the ill has brought, to themselves and, by less, to those
            they see, and tell each other. When a berry made somebody ill on a day they had also been with an ill
            person, they can&apos;t be sure which of the two it was, and divide it by how likely each has seemed so far.
            So in the first days, when nobody knows the bad berry yet, people suspect each other in every world. Where
            nothing ever comes of it, they stop.
          </p>
          <p>
            Nothing tells them to keep away from the ill. They set what someone&apos;s company does for them against the
            health it may cost, by what they have learned of both. So somebody lonely may sit with an ill friend all the
            same. They may still walk side by side. The villager panel says whom somebody keeps no company for that
            reason, and what they fear. Built in is only what they can suspect: berries and the ill people they were
            with. That cold or a dead body made them ill, they know.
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
            season. The {ELDER_COUNT} settlers who came here old are elders: the game gives them the memory of a year
            like the ones here. When the season to come grows clearly less food than this one, elders tell the
            neighbours near them, who believe it about halfway. Whoever knows a leaner season is coming counts stored
            grain as worth more. Villagers without that warning only find out by living through a winter.
          </p>
        </section>

        <section>
          <h3>Growing up and growing old</h3>
          <p>
            A villager is grown up at {ADULT_YEARS} years, begins to grow old at about {OLD_YEARS}, and dies of old age
            at about {(LIFE_YEARS_MIN + LIFE_YEARS_MAX) / 2} if nothing else comes first. Children and the old are
            weaker, so they carry less and work more slowly. Nobody tells them, and no choice looks at their age: like
            everything about their work, they find it out from what their own trips bring.
          </p>
        </section>

        <section data-testid="bodies">
          <h3>Different bodies</h3>
          <p>
            Four traits change how a body works, and each has its price. Whoever resists the cold loses less warmth in
            bad weather, but gets hungry sooner. Whoever resists illness loses less health to it, but mends more slowly
            once it is well. With a fast metabolism rest gives back more energy and health returns sooner, but hunger
            does too. And whoever ages late grows old later and lives longer (the settlers with the least and the most
            of it to about {yearsFor(GENERATED_TRAIT_MIN)} and {yearsFor(GENERATED_TRAIT_MAX)} years), but has children
            more rarely. Nobody is told what its body is like, and no choice looks at it: each finds out how fast it
            gets hungry, how much rest gives back and what cold and illness cost it.
          </p>
        </section>

        <section>
          <h3>Whose company does one good</h3>
          <p>
            People need company. A day alone makes a villager lonelier by {ALONE_PER_DAY} of 100 points. A day with
            someone depends on whom: everyone has a hidden nature, and two people suit each other the better the closer
            theirs are, from −{-COMPANY_WORST_PER_DAY} points a day to +{COMPANY_BEST_PER_DAY} when they meet. The
            longer they have been together, the more it does, good or bad: up to {KNOWING_MOST} times as much, and half
            of the way there after {KNOWING_HALF_DAYS} days in all. And nobody is good company every day: their mood
            adds or takes up to {COMPANY_MOOD_PER_DAY}. Being lonely doesn&apos;t harm a villager&apos;s health. It
            counts when it plans, like hunger, and more for the sociable.
          </p>
          <p>
            Nobody is told who suits them, and neither are you. A villager only feels itself get more or less lonely,
            and remembers what each person&apos;s company did for it. Of anyone else it expects what people&apos;s
            company has been like so far. Of those beside it, it turns to whoever it expects most of, or keeps to itself
            if it expects more of that, and {share(RANDOM_TRY_CHANCE)} of the time to anyone. When it plans, it may also
            go and see someone who isn&apos;t far, and stay with them for half a day. Seeing somebody in another village
            is a longer matter, explained below.
          </p>
        </section>

        <section data-testid="ties-explained">
          <h3>Friends and rivals</h3>
          <p>
            Nobody is given friends. A villager remembers what came of knowing someone, in points of its own needs: what
            their company did for it, the illness their herbs took away, and what it got from their news of food. That
            is what it ate where they said, less the hunger of walking there for nothing, and the walks they spared it
            by saying that a bush was empty. It keeps up to {TIES_KEPT} people in mind, and when it meets one more, it
            forgets whoever made least difference to it.
          </p>
          <p>
            By that it also cares for them. What its work does for a stranger counts {VILLAGE_SHARE} as much as what it
            does for itself, times its sociability. For whoever has done it {CARE_POINTS} points of good, as much as
            takes a need from its worst to its best, it counts twice as much, and so on up to as much as for itself; for
            whoever has cost it more than they gave, less, down to nothing. So it sooner goes for herbs when a friend is
            ill, and takes them to a friend before a stranger, unless the stranger is much nearer. The seriously ill
            come first, whoever they are. It also counts a tent-mate who is a friend for more when it thinks of mending
            their tent, and the whole village for more once it has friends there.
          </p>
          <p>
            This page calls somebody a friend from {FRIEND_POINTS} points on, and a rival once they have cost it{' '}
            {RIVAL_POINTS}. The words are only for you: no villager&apos;s choice goes by them, but by the points.
            Friendship can be one-sided, as what two people did for each other differs. The villager panel shows every
            tie, what it comes from and how much it makes it care, under Learned.
          </p>
          <p data-testid="loss-explained">
            <strong>There is no rule about grief.</strong> Somebody&apos;s death changes nothing in what the others
            need, feel or believe. But whoever was used to their company has to do without it from then on, and others
            do them less good until they know each other as well. The diary keeps who was lost, what their company had
            done for a villager, and when somebody came to do it as much good. No choice reads it.
          </p>
        </section>

        <section data-testid="families-explained">
          <h3>Couples and children</h3>
          <p>
            Two grown-ups become a couple once each is a friend of the other, whoever they are, unless they are close
            relatives: parents, grandparents, brothers and sisters, aunts and uncles. Cousins may. The closest friends
            come together first. A couple is over when one of them dies, or comes to be worth nothing to the other.
          </p>
          <p>
            A couple moves in together where there is a bed for both. Anyone leaves a tent for a free bed in a cottage,
            once it has found out that tents keep out less of the weather, and a home with no bed left for one with a
            bed to spare. Children move with their parents.
          </p>
          <p>
            On any day a couple may have a child, with a chance of {share(BIRTH_CHANCE_PER_DAY)} (less if they age late,
            more if they age early), if both are fed and well, neither is old, there is room at home and they have no
            baby yet. So hunger and full homes mean fewer children. Nobody decides this or plans for it: like growing
            old, it is a rule of the body.
          </p>
          <p data-testid="room-explained">
            A cottage has {COTTAGE_CAPACITY} beds and a tent {TENT_CAPACITY}, and either takes in up to {FLOOR_ROOM}{' '}
            people more, though a couple&apos;s own family never outgrows the beds. Those who live in such a home take
            turns in the beds, so rest gives all of them less back. Nobody is told. Whoever has rested there knows how
            much less it was, and to them another cottage is worth building for all who live like that, as long as no
            other home has room. Nobody else has that reason. Once every plot of a village has a cottage the next one is
            marked out, up to {PLOTS_MOST}. Whether anybody builds on it is up to them.
          </p>
          <p data-testid="babies-explained">
            A child is born into the arms of a parent. For half a year it can do nothing for itself, but it gets hungry,
            cold and ill like anyone. Whoever feeds it takes it in their arms and gives it some of their own food, so
            they get hungrier themselves. If they live with it they carry it along until they need their hands, and then
            lay it down at home. Nobody is told to do any of this, or that a child is theirs. Everyone hears when a baby
            is hungry, and weighs feeding it against the hunger and the time it costs, by how much they care for it. At
            first that is no more than for a stranger. But having a baby about does anyone good, which they find out,
            and so they come to care. A baby nobody cares for may starve. One whose parents have both died belongs to
            whoever feeds it next.
          </p>
          <p data-testid="children-explained">
            At half a year old a child leaves home for the first time, knowing nothing but who fed it. Until it is{' '}
            {ADULT_YEARS} years old there is one more thing it can do: stay with a grown-up and go wherever they go. It
            isn&apos;t told who its parents are: it goes along with whoever has done it most good, and weighs that by
            how much it was given to eat on other days it did so. Being alone is harder on it than on grown-ups. Any
            grown-up is good company for it, and other children are better still, however well it knows them. Those near
            it see when it is hungry, and may give it some of their food. It learns from what it sees, as everyone does,
            but takes only the word of people who have done it as much good as two meals.
          </p>
          <p data-testid="genes-explained">
            Children take after their parents. Behind every trait and every hidden talent there are two genes, and what
            shows is the middle of the two. A child gets one of each two from either parent, by chance. So brothers and
            sisters differ, and what didn&apos;t show in a parent can show in its child. One gene in{' '}
            {Math.round(1 / MUTATION_CHANCE)} comes out new. Hair has two genes as well, and the darker colour shows.
            Nothing anyone has learned is passed on this way. Everyone also carries {SILENT_GENES.length} genes that do
            nothing. They show how much a small village changes by chance alone: under Traits, the Chronicle shows how
            each trait has changed over the generations beside them, and whether chance could have done as much.
          </p>
          <p data-testid="names-explained">
            Family names, and the tree in the Family tab, are only for you. Whoever comes from elsewhere has a name of
            their own, and all the children of a couple get that of the same parent, by chance. No villager knows family
            names, and nothing any of them decides depends on one.
          </p>
        </section>

        <section data-testid="moving-explained">
          <h3>Moving away</h3>
          <p>
            The valley has room for a village in each of its four parts. A new world begins with two, in opposite
            corners, and nobody knows anyone in the other. Whether the others are ever lived in is up to them. Whoever
            comes by another part, looking for food, remembers how much the bushes there held at that time of year. And
            wherever people live they find out what a day there costs their village in hunger, tiredness, loneliness and
            lost health. They tell each other about both. The first {LONG_HORIZON_DAYS} days after a move don&apos;t
            count, as the walk itself wears people out.
          </p>
          <p>
            Every morning each grown-up who knows anything of another part weighs living there against staying. What
            counts is the land over a whole year, the cottage it would give up, the walk with its hunger and its
            weather, and the people: less company where fewer live, the friends it leaves and those it goes to. Days
            lived in a place count for more than how its bushes looked, and of a season it knows nothing of, it expects
            no difference. Then they talk it over: someone who would go only with a friend goes if the friend does, and
            whoever cares least for it drops out first. Children go with whoever brings them up.
          </p>
          <p>
            Whoever comes first to open land founds a village there, and others can join. On the way they still eat and
            rest when they choose to, and any morning they may turn back. Whoever has left weighs coming back in the
            same way. How the weighing is added up is built in, and so are two guesses people make until they have lived
            there: that everyone who goes shares the bushes, and that fewer people are less company. What they weigh,
            they have found out or been told; only who lives where is known to everyone. In some valleys nobody ever
            leaves. In the smaller valley of the challenges and of old villages there is nowhere else to live.
          </p>
          <p>
            Whoever is left in a village the others have gone from weighs it in the same way: some join another village,
            and some stay by themselves for the rest of their lives. An empty village stays where it is, with its
            graves. After {RUIN_TICKS / TICKS_PER_DAY} days without anybody its buildings fall. Anyone can come and live
            there again, and build with the half of the wood that is still good. The chronicle tells who was the last.
          </p>
        </section>

        <section data-testid="trips-explained">
          <h3>Going to see people in other villages</h3>
          <p>
            Whoever knows somebody in another village can go and see them. It takes days, so before it sets out a
            villager weighs all of it: being alone on the way there and back, and what that person&apos;s company has
            done for it, against how much company it usually has. So those who are lonely at home have most reason to
            go. Everybody knows where others live, but whether they are in, it finds out there. It means to stay for as
            long as the way took, and may leave sooner or later.
          </p>
          <p>
            Whether such a trip is worth it, it finds out. Every morning away it sets how hungry, tired, hurt and lonely
            it is against a usual morning at home. After {FACT_MEMORY} days of that it goes by them alone. While people
            are together they tell each other what they know, as they do at home, and so news gets from one village to
            the next. Nobody sets out to bring any. The Chronicle shows under Ideas who brought one to each village.
          </p>
        </section>

        <section>
          <h3>The campfire</h3>
          <p>
            The fire beside the plaza never lights itself. When the weather turns bad, any villager within {FIRE_RADIUS}{' '}
            cells can go and light it, if there is firewood on its pile. It then burns for a day, uses{' '}
            {FIRE_WOOD_PER_DAY} pieces and keeps everyone within those {FIRE_RADIUS} cells warm, in the open or in a
            tent. Anyone can gather fallen branches for it. Nobody tells them to do either: at first they try it out of
            curiosity, and then they learn what it is worth from what bad weather cost people with the fire burning and
            without it.
          </p>
        </section>

        <section>
          <h3>Woods</h3>
          <p>
            Whoever cuts wood for a building fells a tree, and nobody can cut that one again: a stump is left, then a
            young tree, and after {REGROWTH_YEARS.least} to {REGROWTH_YEARS.most} years a grown one. Branches for the
            fire and herbs can still be found beside the stumps. A village that builds a lot has to go further and
            further for its logs. Nobody tells people that either: they learn how long a trip takes from their own, and
            weigh building by it. Built in is that they see from afar which trees are standing, go to one of the four
            nearest, and leave a tree to whoever is on the way to it first.
          </p>
        </section>

        <section data-testid="paths-explained">
          <h3>Paths and roads</h3>
          <p>
            Nobody draws the paths. Every step wears the grass down by as much as grows back in {STEP_WEARS} days, and
            after {PATH_AT} days&apos; worth there is a path. One that nobody uses any more is gone within{' '}
            {PATH_HOLDS - PATH_GONE_AT} days. Where still more people walk, a path wears down to a road. That gives back{' '}
            {ROAD_MENDS} times as much every day, so it only lasts where somebody passes about once a day or more often.
            Without them it is a path again within {Math.ceil((WEAR_MOST - ROAD_GONE_AT) / ROAD_MENDS)} days.
          </p>
          <p>
            On a path, and on a bridge, people get on {share(PATH_PACE - 1)} faster than over open ground, and on a road{' '}
            {share(ROAD_PACE - 1)}. Nobody is told that. Everyone finds it out from their own steps, and from then on
            takes the way that is quickest by what they know, also when a path goes a little round. So where some have
            walked others follow, and the ways most people need wear in. Built in is that they see from afar where paths
            and roads are, and which way leads where, and that a road is a path to them until they have walked on one.
          </p>
        </section>

        <section data-testid="bridges-explained">
          <h3>Bridges</h3>
          <p>
            Every stretch of river comes with one bridge, so many go a long way round. People can build more. It takes{' '}
            {BRIDGE_WOOD} logs, brought by one person or by several, and then anyone can cross there.
          </p>
          <p>
            Nobody is sent to build. Everyone weighs it by the walks that took them over a bridge in the last{' '}
            {ROUNDS_DAYS} days: how much shorter those would have been with one more, and what walking costs them by
            what they have learned of getting hungry and tired. Against that they count the whole trip with the logs.
            They count the walks of the others in their village too, by how much they care for them. So where nobody
            goes a long way round, nobody builds. Built in is that they notice a way round once it is {ROUND_NOTICED}{' '}
            cells longer, that word of it gets round the village every {ROUNDS_TOLD_DAYS} days, that the next bridge
            goes where it would save the village most, and that they expect to go on walking as they did.
          </p>
        </section>

        <section data-testid="planting-explained">
          <h3>Fields and bushes</h3>
          <p>
            Villagers can clear ground for a field and plant berry bushes. It takes {DIG_TRIPS.bush} trips to plant a
            bush and {DIG_TRIPS.field} to clear a field, by one person or by several, and ground that nobody works on
            for {GROUND_HOLDS_DAYS} days grows over again. A bush is small at first, and bears as much as a wild one
            after about {BUSH_GROWS_DAYS} days in which berries grow. A village that was founded has no field, and no
            place for a granary until it has cleared its first one.
          </p>
          <p>
            Nobody tells them to do it. They weigh it by how often food has run short, and by what the fields and bushes
            they dug for have brought: they see that once a season, and tell others. Whoever is the first to dig for a
            bush plants the berry it thinks more of. Built in is that they hope at first for as much as one person eats,
            that they count what a year will bring, and that a village digs in one place at a time for each, the nearest
            where there is room.
          </p>
          <p data-testid="soil-explained">
            Fields tire. Every portion reaped takes something out of the soil, and it comes back slowly. Fresh ground
            has enough for about a year of hard use. After that a field stands about {SOIL_PORTIONS / SOIL_REST_YEARS}{' '}
            portions a year, and bears less if more is taken, until it has rested. Nobody tells villagers that, and none
            of them knows how the soil is. They notice that less grows, that a trip for grain brings less, and that the
            fields they cleared bring less in a season. The chronicle tells when a field bears less than half, what had
            been reaped there, and when it has rested.
          </p>
        </section>

        <section data-testid="fish-explained">
          <h3>Fish</h3>
          <p>
            The river has one pool with fish near each village, and at most {FISH_CAPACITY} portions live in it. Whoever
            fishes there takes a third of a day over it and catches one or nothing. While the pool is at least{' '}
            {share(FISH_ENOUGH)} full, a catch is sure in spring and summer; below that it gets rarer with every fish
            taken. In the cold they bite less: {share(SEASON_RULES.autumn.berries)} as often in autumn and{' '}
            {share(SEASON_RULES.winter.berries)} in winter. Fish come from fish, so a pool that has nearly been emptied
            takes long to fill up again, and in a drought nothing is added. A fish is as filling as the good berry and
            never makes ill.
          </p>
          <p>
            Nobody is told any of this, nor that there are fish at all. Villagers know a pool once they have seen it or
            heard of it, and learn what fishing brings as they do with a berry: from their own trips, from what
            neighbours catch there and from what they are told. Nothing tells them to spare the pool. They go there less
            when their trips have ended with nothing. Built in is their first guess, the same as for a bush, and that
            someone who has caught a fish fishes on until they have had enough. The chronicle tells when a pool is
            nearly empty and when it has recovered.
          </p>
        </section>

        <section>
          <h3>What to do: learned facts and a plan</h3>
          <p>
            <em>When</em> to eat, rest, get out of the weather, wander, build, harvest, gather firewood, light the
            campfire or mend is learned too, in a different way. A villager starts knowing nothing about food, weather
            or work. It learns facts from what happens to it and to neighbours it sees: what a food trip brings and how
            long it takes, how fast hunger grows and rest restores, how long each job takes, how much health a day of
            storm or cold spell costs outside, in a tent, in a torn tent or in a cottage, how often storms come and how
            long they last, how often food runs short, what an illness costs and how much rest helps. What it sees
            counts {share(SEEN_WEIGHT)} as much as what happens to it, times its intelligence.
          </p>
          <p>
            Whenever it finishes something, the sky changes, or a day has passed, it plans with those facts: for each
            thing it could do, it predicts its hunger, tiredness, health and company a day ahead, and adds what the work
            pays later (a cottage spares its residents what storms cost in tents, and those in full homes the sharing of
            beds, counted over {BUILDING_HORIZON_DAYS} days, and nothing if nobody lives in either; a mended tent, what
            they cost in a torn one; stored grain, hunger when food runs short, shared by the whole village and worth
            less as the granary fills). Work for others counts by its sociability and by what they have been worth to
            it, and work of every kind by what its own trips have brought. It does what comes out best. When it has
            finished something, {share(ACTIVITY_RANDOM_TRY_CHANCE)} of the time it tries something at random, and
            something it has never done counts a little higher; in the middle of a trip it only weighs what is left of
            it, and with a load in hand it delivers first unless the weather or an instinct interrupts. What a building
            is for is known; what it is worth is learned. The villager panel shows the plan behind each choice and the
            facts behind the plan.
          </p>
          <p>
            Practice makes a villager better: each load of wood, firewood or grain, or dose of herbs, closes{' '}
            {share(SKILL_RATE)} of the way left to a full skill, times its intelligence, and a full skill makes it work
            {1 + SKILL_BONUS}× as good at that work. Its plan counts what its own trips bring, so it comes to value its
            work more.
          </p>
          <p>
            Nobody is given a job: anyone may cut wood and build, harvest, pick herbs for the sick or scout for food.
            Everyone who is awake tells neighbours nearby which bushes it knows are empty or full again, or where food
            is if they know of none. Word of who is ill reaches everybody.
          </p>
          <p>
            The line under a villager&apos;s name, such as “Mostly heals the sick”, says what it turned out to do: the
            work that took more than half of its working time in the last {WORK_LOG_DAYS} days, if it worked at least{' '}
            {MAIN_WORK_MIN_DAYS} of them. It is a description, not a job: it changes when the villager does something
            else, no choice reads it, and it doesn&apos;t say that the work suits it best.
          </p>
          <p>
            Anyone may bury the dead: carry a body to the graveyard and dig a grave there, which takes days. Nobody
            tells them to. At first someone tries it out of curiosity; it becomes worth doing once they have fallen ill
            from an unburied body, or have seen one make neighbours ill. The words on a grave come from what is on
            record about whoever lies there.
          </p>
          <p>
            Instincts, labelled as such: a starving villager (hunger {INSTINCT_HUNGER}+) looks for food and an exhausted
            one (energy {INSTINCT_ENERGY} or less) rests, whatever its plan says.
          </p>
        </section>

        <section>
          <h3>Finding out for itself</h3>
          <p>
            The facts of life are found out too. At what hunger starving begins and what it costs, a villager learns by
            starving, or by seeing a neighbour starve to death. How filling grain is, by eating it. Which herb heals and
            how much, by giving it, taking it or seeing it given. How long bad weather lasts and how fast the campfire
            burns wood, by watching. What running out of energy costs, by collapsing once. Before the first try it hopes
            a meal, a portion of grain or a dose of herbs will work; from then on it believes what happened. What it
            does know from the start is how to do each job, how far places are, what a building needs and how long a
            grave takes to dig.
          </p>
        </section>

        <section>
          <h3>Finding out what it is good at</h3>
          <p>
            Every villager is better at some jobs than at others: it may bring as little as {TALENT_MIN} times the usual
            result from handling wood, harvesting, healing or scouting, or as much as {TALENT_MAX} times. Whoever is
            good with wood is so with logs for a building and with firewood alike. The settlers have it from the
            world&apos;s seed, apart from the traits you can see, and children from their parents. Neither the villager
            nor you are told. Of a first trip it expects what it has seen neighbours bring, or else what its strength
            lets it carry; from then on, what its own trips brought. A scouting trip counts by the places with food it
            turned up and the neighbours that helped. The villager panel shows what it has found out, under Work, and
            nothing else.
          </p>
          <p>
            It also learns what others do. It sees what neighbours bring, and what becomes of work it leaves: whether
            somebody treats the ill neighbour, finishes the building, reaps the fields bare or tells it where food is,
            and how soon, within {LONG_HORIZON_DAYS} days. A job then counts for what its own work adds: what its own
            trip brings, less what the others would bring anyway. So it leaves a patient to healers who usually come,
            above all if theirs do more than its own, and steps in where nobody does. (In machine learning this is
            called a difference reward.)
          </p>
        </section>

        <section>
          <h3>Telling each other</h3>
          <p>
            What one villager finds out doesn&apos;t die with it. {TICKS_PER_DAY / TALK_INTERVAL_TICKS} times a day,
            whoever is awake tells the neighbours in earshot ({SOCIAL_NOTICE_RADIUS} cells, times its sociability) one
            thing it has learned: whatever is news to the most of them. They believe it and pass it on, until they live
            through it or see it themselves; what was only heard counts {share(TOLD_WEIGHT)} as much as what happens to
            them, times their intelligence, so experience soon outweighs it. Of two stories they believe the one with
            more experience behind it. The villager panel says who told a villager what, and who found it out. Nobody
            passes on what is only its own: its hunger and tiredness, how long its trips and work take, its luck with
            food, and whose company it likes.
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
            reward = hunger cost before − hunger cost after − {weight(REWARD_PER_HEALTH_LOST)}health lost − what the
            illness caught should cost
            <br />
            hunger cost = {REWARD_PER_HUNGER_REDUCED} a point,{' '}
            {REWARD_PER_HUNGER_REDUCED + REWARD_PER_URGENT_HUNGER_REDUCED} a point above {URGENT_HUNGER}
            <br />
            (−{FAILED_TRIP_PENALTY} more if the food was gone or a search found nothing)
          </p>
          <p>
            A meal is judged by that alone. A trip that ends with nothing leaves the villager still hungry, with
            everything still to do. So it also counts what comes next: the highest value among what it could do then, by
            its own network. That way walks to empty bushes add up, and one empty bush isn&apos;t held against a berry
            that is easily found elsewhere. Neighbours who saw it count what they would expect themselves, because they
            can&apos;t see what it expects.
          </p>
          <p>
            Then one small step of training moves the network&apos;s value for the choice it made, in that situation,
            towards that score (rate {NETWORK_LEARNING_RATE}). The other values can shift a little too, because all four
            share the hidden units.
          </p>
          <p className="muted">
            Hunger costs more above {URGENT_HUNGER} because health stops recovering there: a meal matters more the
            closer a villager is to starving, even if it makes them ill. An illness costs health for days, so a meal is
            judged by what the villager has learned one that bad costs; until it knows, by how bad being ill feels (
            {ILLNESS_FELT_COST} a point).
          </p>
          <p className="muted">
            Technically: Q-learning in which a meal ends the episode and a failed trip leads on to the next choice,
            undiscounted. The values come from a one-hidden-layer ReLU network, trained online by stochastic gradient
            descent on squared error, with ε-greedy exploration. With the hidden units that are active, a value is
            exactly a sum of one part per sense plus a baseline: the villager panel shows those parts for each decision
            and the value it changed.
          </p>
        </section>

        <section>
          <h3>Finding the herb that heals</h3>
          <p>
            {HERBS.length} herbs grow by the trees: {listText(HERBS)}. One of them heals and the others do nothing, and
            it isn&apos;t the same one in every world. Nobody is told. Whoever sets out to heal and knows no herb that
            helps takes along one of each it knows nothing about and tries them on the ill; it doesn&apos;t try again
            what did nothing, and once one works it gives that. The healer, the patient and anyone watching learn what a
            herb did, and tell the others. The world card shows how far the village is, and the panel of anyone who has
            set out to heal what it would give and why.
          </p>
        </section>

        <section>
          <h3>Which bush to walk to</h3>
          <p>
            A villager remembers what it last saw on a bush, but by the time it gets there others may have eaten it, or
            more may have grown. How likely it is to eat there it learns from how trips end: its own, and by less those
            it sees neighbours make. For each berry it keeps three weights: a starting chance, how much a fuller bush
            adds, and what the time since it looked takes away or adds. Its first guess is that a full bush has food, an
            empty one is as likely as not to have grown some, and time makes no difference. After each trip the weights
            move so that the chance is {share(BUSH_LEARNING_RATE)} of the way nearer to how it ended.
          </p>
          <p>
            It then goes where it expects to eat soonest: the walk, plus the time a food trip usually takes it times the
            chance that it has to look elsewhere. So it goes past a near bush for a surer one. Nobody tells it how fast
            berries grow, that a drought slows them, or how many others are after them. The villager panel shows the
            last bush it chose and what it expected. (Technically: linear regression on two features, trained online.)
          </p>
        </section>

        <section>
          <h3>Weighing hunger against illness</h3>
          <p>
            Nobody tells a villager how much of a harmful berry is too much. After each portion, still hungry (
            {SATED_HUNGER}+), it weighs another: the hunger it would take away, and the starving that would spare it
            before its next meal, against the illness it may bring on. All of that is learned, from its own portions and
            illnesses, from neighbours&apos; it sees and from what it is told: how filling a portion of each berry is,
            how often and how badly it makes ill, and what an illness costs by how bad it got, those people died of
            included. Only that a worse illness costs at least what a milder one would is built in. So one villager
            nibbles and leaves the rest, and the same villager eats on when it is about to starve. The villager panel
            shows the last time it weighed a portion.
          </p>
        </section>

        <section>
          <h3>What was measured</h3>
          <p className="muted">
            {S.seeds} seeded worlds, {S.days} days each, learning villagers against villagers who choose at random under
            identical rules. Not everything is measured again whenever the rules change, so some of these numbers come
            from an earlier version.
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
              weather, {survivalPhrase(normal)} ({one(normal.random)}; more in {normal.better} of {S.seeds} worlds,
              fewer in {normal.worse}); {one(dry.learning)} in The Long Dry&apos;s weather, {survivalPhrase(dry)} (
              {one(dry.random)}; more in {dry.better}, fewer in {dry.worse}).
            </li>
            <li>
              <strong>Drought with only the hardy berry left</strong>: villagers ate it in{' '}
              {share(S.drought.hardyShareLow)} of food choices when less hungry and {share(S.drought.hardyShareHigh)}{' '}
              when very hungry. Nobody tells them that nothing grows on the other bushes any more:{' '}
              {share(S.drought.goneFirst)} of their choices in the first {S.drought.windowDays} days were to walk to
              one, and {share(S.drought.goneLast)} in the last {S.drought.windowDays}. The rest of the time they
              searched.
            </li>
            <li data-testid="bushes-result">
              <strong>Which bush to walk to</strong>, against always the nearest one, and an empty one again after a
              day: {one(S.bushes.normal.with)} alive after {S.days} days instead of {one(S.bushes.normal.without)} (
              {S.bushes.normal.better} of {S.seeds} worlds better, {S.bushes.normal.worse} worse),{' '}
              {one(S.bushes.longDry.with)} instead of {one(S.bushes.longDry.without)} in The Long Dry&apos;s weather (
              {S.bushes.longDry.better} better, {S.bushes.longDry.worse} worse), and {one(S.bushes.year.with)} instead
              of {one(S.bushes.year.without)} after a year ({S.bushes.year.better} better, {S.bushes.year.worse} worse).
              These {S.seeds} worlds flatter it: on 96 others, measured when it was added (engine version 33), none of
              the differences was clear (−0.2 ± 0.3, +0.3 ± 0.3 and +0.6 ± 0.6). In The Long Dry&apos;s weather
              villagers expected to eat on {share(S.bushes.expected.longDry)} of their trips and did on{' '}
              {share(S.bushes.ate.longDry)}.
            </li>
            <li data-testid="aftermath-result">
              <strong>What a failed trip costs</strong>, against judging it by itself alone and not learning from the
              ones neighbours make: with only the hardy berry left, {share(S.aftermath.gone.with.last)} of choices in
              the last {S.drought.windowDays} days were for a bush that bears nothing any more, instead of{' '}
              {share(S.aftermath.gone.without.last)}. In a normal month {share(S.aftermath.failed.normal.with)} of trips
              to a bush came to nothing instead of {share(S.aftermath.failed.normal.without)}, and in The Long
              Dry&apos;s weather {share(S.aftermath.failed.longDry.with)} instead of{' '}
              {share(S.aftermath.failed.longDry.without)}. Alive after {S.days} days: {one(S.aftermath.normal.with)}{' '}
              instead of {one(S.aftermath.normal.without)} ({S.aftermath.normal.better} of {S.seeds} worlds better,{' '}
              {S.aftermath.normal.worse} worse), in The Long Dry&apos;s weather {one(S.aftermath.longDry.with)} instead
              of {one(S.aftermath.longDry.without)} ({S.aftermath.longDry.better} better, {S.aftermath.longDry.worse}{' '}
              worse), and after a year {one(S.aftermath.year.with)} instead of {one(S.aftermath.year.without)} (
              {S.aftermath.year.better} better, {S.aftermath.year.worse} worse). On 96 other worlds, measured when it
              was added (engine version 34), only the year was a clear difference: +3.5 ± 0.5, against +0.3 ± 0.2 and
              +0.7 ± 0.4 for the shorter ones. It has a price: with both foods in plenty,{' '}
              {pct(S.aftermath.harmful.with)} of choices on days {c.lateDays} were for the harmful berry instead of{' '}
              {pct(S.aftermath.harmful.without)}.
            </li>
            <li data-testid="work-result">
              <strong>Finding out what it is good at</strong>: after a year {one(S.work.year.played)} of 50 were alive,
              against {one(S.work.year.unlearned)} if villagers never learned what their own work brings (more in{' '}
              {S.work.year.betterThanUnlearned} of {S.seeds} worlds, fewer in {S.work.year.worseThanUnlearned}) and{' '}
              {one(S.work.year.divided)} if their traits decided what work each may do. In the second half of the year{' '}
              {share(S.work.main.people)} had one main kind of work, and {share(S.work.main.best)} of those did what
              they have most talent for: a quarter would be chance, {share(S.work.main.unlearned)} did if they never
              learned, and {share(S.work.main.told)} if they knew their talents from the start. The third with the most
              talent for a job did {share(S.work.jobs.building.best)} of the work with wood,{' '}
              {share(S.work.jobs.farming.best)} of the harvesting, {share(S.work.jobs.healing.best)} of the healing and{' '}
              {share(S.work.jobs.foraging.best)} of the scouting.
            </li>
            <li data-testid="leaving-result">
              <strong>Leaving work to others</strong>: after a year {one(S.work.year.played)} were alive, against{' '}
              {one(S.work.year.alone)} if nobody counted on others (more in {S.work.year.betterThanAlone} of {S.seeds}{' '}
              worlds, fewer in {S.work.year.worseThanAlone}). They gave the sick {S.work.doses.played.toFixed(0)} doses
              of herbs a world instead of {S.work.doses.alone.toFixed(0)}.
            </li>
            <li data-testid="sickness-result">
              <strong>Sickness</strong>: villagers were ill {share(S.sickness.ill)} of the time. {one(S.work.alive)} of
              50 survived with the sick treated, {one(S.sickness.aliveUntreated)} without (more in {S.sickness.better}{' '}
              of {S.seeds} worlds, fewer in {S.sickness.worse}).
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
            <li data-testid="company-result">
              <strong>Whose company does one good</strong>, over {C.seeds} worlds and a year: villagers&apos; wellbeing
              was {one(C.played.wellbeing)} points on average, against {one(C.shuffled.wellbeing)} if what each had
              learned about people was mixed up between them (more in {C.overShuffled.wellbeing.more} worlds, less in{' '}
              {C.overShuffled.wellbeing.less}), and {one(C.told.wellbeing)} if everyone knew from the start whom they
              suit. {one(C.played.alive)} of {C.people} were alive, against {one(C.none.alive)} if nobody needed
              company. What they expected of someone&apos;s company was off by {one(C.off)} points a day; expecting the
              average of everyone would be off by {one(C.guess)}.
            </li>
            <li data-testid="care-result">
              <strong>Caring for friends</strong>, over {K.seeds} worlds and {K.days} days: villagers treated a friend
              who was ill {one(K.played.sooner)}× as often as a stranger, against {one(K.alike.sooner)}× if everyone
              cared for all others alike. {one(K.played.alive[2])} of {K.people} were alive at the end, against{' '}
              {one(K.alike.alive[2])}
              {Math.abs(K.gap[2].gap) < 2 * K.gap[2].error && ', a difference that may be chance'}.
            </li>
            <li data-testid="births-result">
              <strong>Couples and children</strong>, over {F.seeds} worlds and {F.years} years: {F.there} villages still
              had people at the end, and {F.within} had {F.fewest} to {F.most}, {one(F.alive)} on average. Without
              children nobody would have been left after ten years. A couple had {F.fed.toFixed(2)} children a year on
              the quarter of days when their village was best fed, and {F.hungry.toFixed(2)} on the hungriest.
            </li>
            <li data-testid="babies-result">
              <strong>Babies</strong>, in the same villages: {share(F.babiesLived)} lived to be half a year old. Nobody
              is told to feed them or whose they are, and {share(F.byParents)} of their meals came from a parent. Of{' '}
              {F.orphans} who lost both parents, {F.takenIn} were taken in.
            </li>
            <li data-testid="childhood-result">
              <strong>Who brings a child up</strong>: {H.children} children lived on in three versions of their village.
              With parents who knew the harmful berry they had found out which one is better after {one(H.days.know)}{' '}
              days on average, with parents who were kept from knowing after {one(H.days.kept)}, and without parents
              after {one(H.days.orphan)}
              {H.later.kept.mean > 2 * H.later.kept.error &&
                H.later.orphan.mean < 2 * H.later.orphan.error &&
                '. So parents who know are a help, but losing them held no child back longer than having parents who don’t'}
              . {share(H.grewUp)} of children who set out on their own feet lived to grow up.
            </li>
            <li data-testid="loss-result">
              <strong>Losing whoever is closest</strong>, over {L.seeds} worlds, each lived on with somebody and without
              them: {L.soon[0]} to {L.soon[1]} days after the death, those who had been closest to them had{' '}
              {gap(L.company, ' points')} company and spent {gap(L.visiting, '%')} of their time going to see others.
              People who hardly knew the dead had {gap(L.strangers, ' points')}. No rule makes anyone grieve
              {Math.abs(L.wellbeing.mean) < 2 * L.wellbeing.error &&
                `, and whether it changes their wellbeing as a whole isn’t clear (${gap(L.wellbeing, ' points')})`}
              .
            </li>
            <li data-testid="genes-result">
              <strong>Taking after their parents</strong>, over {G.of} villages: if the parents have 1 more of a trait
              or talent in their genes, so do their children by {G.slope.toFixed(2)}.{' '}
              {G.years === null ? (
                `No village lived for ${G.generations} generations, so how much variety is left by then isn’t known.`
              ) : (
                <>
                  {G.generations} generations after the settlers, about {G.years} years, {share(G.working!)} of the
                  variety in the genes of traits and talents was left in the {G.villages} villages that lived that long.
                  Ten genes passed on by chance alone would have kept {share(G.low!)} to {share(G.high!)} in 95 of 100
                  cases, and the ten that do nothing kept {share(G.silent!)}.
                </>
              )}
            </li>
            <li data-testid="facts-result">
              <strong>Finding out for itself</strong>: {one(S.facts.alive[0])} were alive after {SEASON_DAYS} days and{' '}
              {one(S.facts.alive[1])} after a year, against {one(S.facts.told[0])} and {one(S.facts.told[1])} if
              villagers were told all of it, and their talents, from the start (more after a year in {S.facts.better} of{' '}
              {S.seeds} worlds, fewer in {S.facts.worse}).
            </li>
            <li data-testid="herbs-result">
              <strong>Finding the herb that heals</strong>: a village found it on day {one(S.herbs.foundDay)} (median
              {S.herbs.never > 0 && `; in ${S.herbs.never} of ${S.seeds} worlds not within ${S.days} days`}), and gave{' '}
              {one(S.herbs.useless)} doses that did nothing. On day {S.herbs.day}, {share(S.herbs.know[0])} of the
              living knew it, against {share(S.herbs.know[1])} if nobody told anyone. {one(S.herbs.alive[0])} were alive
              after {S.days} days and {one(S.herbs.alive[1])} after a year, against {one(S.herbs.told[0])} and{' '}
              {one(S.herbs.told[1])} if they were told.
            </li>
            <li data-testid="weighing-result">
              <strong>Weighing hunger against illness</strong>: {one(W.year.with)} were alive after a year, against{' '}
              {one(W.year.without)} if villagers ate until they were full and counted every point of illness the same (
              {weighingPhrase(W.year)}). After {S.days} days in The Long Dry&apos;s weather it was {one(W.longDry.with)}{' '}
              against {one(W.longDry.without)} ({weighingPhrase(W.longDry)}), with {one(W.serious.with)} serious
              illnesses instead of {one(W.serious.without)}. A meal of the harmful berry was{' '}
              {W.portions.less.with.toFixed(1)} portions for the less hungry and {W.portions.very.with.toFixed(1)} for
              the very hungry ({HIGH_HUNGER}+), instead of {W.portions.less.without.toFixed(1)} and{' '}
              {W.portions.very.without.toFixed(1)}.
            </li>
            <li data-testid="talk-result">
              <strong>Telling each other</strong>: on day {S.talk.day}, {share(S.talk.know.starving[0])} knew what
              starving costs, against {share(S.talk.know.starving[1])} if nobody told anyone, and{' '}
              {share(S.talk.know.herbs[0])} which herb heals, against {share(S.talk.know.herbs[1])}. On days{' '}
              {S.talk.harmful.days} they chose the harmful berry {pct(S.talk.harmful.talk)} of the time instead of{' '}
              {pct(S.talk.harmful.quiet)}. After a year {one(S.talk.alive[1])} were alive, against{' '}
              {one(S.talk.quiet[1])} without telling (more in {S.talk.better} of {S.seeds} worlds, fewer in{' '}
              {S.talk.worse}).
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
            {!droughtHelped && (
              <li>
                Learning which berry is harmful doesn&apos;t help in The Long Dry&apos;s weather: more learning
                villagers than random choosers were alive in {dry.better} of {S.seeds} worlds, fewer in {dry.worse}.
                They avoid the hardy berry, which in a drought is often the only food left.
              </li>
            )}
            <li>
              Besides news of food and what elders remember of the seasons, villagers can tell each other about{' '}
              {TOPICS.length} things only. Nobody lies, and a story doesn&apos;t change as it is passed on.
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
export function HowItLearnsButton({ className = 'link', icon }: { className?: string; icon?: ReactNode }) {
  const setOpen = useAppStore((s) => s.setHowItLearnsOpen);
  return (
    <button type="button" className={className} onClick={() => setOpen(true)}>
      {icon} How it learns
    </button>
  );
}
