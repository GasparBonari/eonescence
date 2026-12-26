# Design: villagers find their own role

Proposal of 2026-12-23. The user agreed that the fixed roles may go and that talents are hidden. **Step 1 is built** (brief revision 30, engine version 30): open work, hidden talents, and learning what one's own work brings. **So is step 2** (revision 31, engine version 31): learning what others bring and whether they step in, and leaving work to them. It costs no lives we can measure, but it doesn't make specialists ([below](#what-step-2-showed)). The user then chose to **make talent matter first** (2026-12-24, revision 32, engine version 32): more villagers now end up in work that suits them, though not as many as this design asked for ([below](#what-making-talent-matter-showed)). **Step 3 is built in the villager panel** (2026-12-26, revision 37): the user chose names for what villagers do. The counts on the village card and the day someone found their work aren't built.

## In short

Anyone may do any job. Every villager is better at some jobs than at others, and nobody knows it, neither the villager nor the player. They find out by trying, see who does it better, and settle on what suits them. "Builder", "farmer", "forager" or "healer" becomes a name for what someone turned out to do, and it can change.

## Why roles couldn't be found out before

It made almost no difference who did which job. Alive of 50, against roles by trait as played:

| Who does what                         | A month (96 worlds) | A month of The Long Dry's weather (96) | A year (48 worlds) |
| ------------------------------------- | ------------------- | -------------------------------------- | ------------------ |
| Roles handed out at random            | 0.0 ± 0.3           | −0.2 ± 0.4                             | +2.0 ± 0.7         |
| Everyone in the role that suits least | −0.6 ± 0.3          | −0.9 ± 0.4                             | not run            |
| Everyone may do everything            | −0.1 ± 0.3          | +0.8 ± 0.5                             | +1.5 ± 0.9         |

± is the standard error. So opening all work costs nothing we can measure, but a villager who tried every job would learn that they are all about the same for it. There has to be something to find.

## The design

1. **All work is open to everyone.** The engine can already do this; it is how the last row was measured.
2. **Hidden talents.** The seed gives each villager a talent for each job, from 0.2 to 1.8 times the usual result (0.4 to 1.6 until engine 32). A builder's talent sets how fast they cut and how many logs they bring, a farmer's the same for grain, a healer's how much a dose takes away, and a forager's how far off they notice food. Talents don't follow the traits: otherwise the panel would give away what the villager has yet to learn. Traits keep their own effects.
3. **They learn what they are good at** from what their own trips bring. The plan used to read a villager's load from the rules. Before the first try they expect what their strength lets them carry (what neighbours bring comes with point 4), and the curiosity they already have makes them try.
4. **They learn who does it better.** They see and hear what neighbours bring, and learn how often somebody else does a job they left. A job is worth less to someone who would only be in the way of a better one, and more when nobody else does it.
5. **Practice stays as it is** (up to 1.5 times as good), so doing a job makes it suit them more.
6. **The role is a name, not a rule.** Whoever spent at least 5 days on such work lately, and at least half of it on one kind, gets that name. Everyone else is "still finding their work". No decision ever reads the name.

## What you would see

- **World card:** how many builders, farmers, foragers and healers there are, and how many are still finding their work.
- **Villager panel:** the story of the role, for example: "Healer since day 41. Tried building twice and farming once. Their herbs take away about 52 points; the others' about 40. Leaves building to Bram."
- **Events and graves:** the day someone found their work, and what they were known for.
- **Create a villager:** still the six traits. It no longer shows a role, because nobody knows it yet.

## What step 1 showed

Measured on 96 fresh worlds after it was finished (details in [DECISIONS.md](DECISIONS.md)):

- **Nobody is worse off than with the fixed roles**, and over a year 36.5 are alive instead of 34.0 (+2.5 ± 0.7). In a month of normal weather there is no difference.
- **Learning one's own talent isn't what does it**: +0.2 ± 0.6 over a year against villagers who never learn it. The rough test below promised +2.5 ± 1.1 on 24 worlds, and that didn't hold up. The gain comes from the open work and from valuing scouting by what it finds.
- **There are no specialists yet**, as the rough test said. After a year the third with the most talent does 41 to 47% of the building, harvesting and scouting and 32% of the healing (20 worlds); a third would be chance.

So step 2 was to be judged by whether roles appear without costing lives. There was no sign that it would save any.

## What step 2 showed

Measured on 96 fresh worlds after it was finished (details in [DECISIONS.md](DECISIONS.md)), against what this design asked for:

| Good enough if                                                         | Result                                                                                                                                                                         | Met      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| No fewer alive after a month, a year and in both challenges            | No clear difference: −0.1 ± 0.2 after a month, −0.2 ± 0.5 after a year. The sensible plan wins The Long Dry in 78 worlds instead of 82 and The Long Winter in 63 instead of 59 | Yes      |
| The best third does at least half of each kind of work after a year    | 45% of the building, 46% of the harvesting, 35% of the healing, 47% of the scouting; a third would be chance                                                                   | **No**   |
| Most of the living have a role, and no role has more than half of them | Going by the time they spent in the second half of the year: 23% healers, 17% farmers, 13% foragers, 6% builders. 16% do a bit of everything and 25% hardly any of this work   | Yes, 59% |
| The granary, the herb and the graves still get done                    | The granary stands on day 7 and the herb is found on day 4 (medians), in every world. 85% of the dead are buried (20 worlds)                                                   | Yes      |

- **Villagers do leave work to others.** A quarter fewer doses of herbs are given over a year (109 a world instead of 147), and on these worlds no more people die for it.
- **But not to the more talented.** Those shares were 44, 44, 34 and 47% before. The rough test below got 56% for grain and 52% for herbs, because there everyone knew how good the others were, and how often they step in was a fixed number.
- **Knowing more wouldn't reach half either.** Where everyone knew every talent exactly, the best third still did only 39% of the building and 38% of the healing (16 development worlds). In this world talent matters too little: hardly any building is worth starting after the first month, most illnesses are mild enough for a weak dose, there is more grain than hands at harvest, and in a year half the villagers never deliver a log and nearly half never a basket of grain, so they can't find out how good they are at it.

So names for roles would be true as "what this villager spends its time on", but not as "what it is best at". There were three ways to go on, and the user chose the second:

1. **Names for what they do** (step 3 as planned), saying plainly that it is about time spent.
2. **Make talent matter first**: shorter trips for wood, buildings that keep paying, more illnesses that need a good healer. This changes the balance of the whole game and has to be measured again.
3. **No role names.** The Work section already shows what each villager does and has found out.

## What making talent matter showed

The world changed, not how villagers think: weaker doses but five a trip, finer loads of wood, one talent for all wood including firewood, and talents from 0.2 to 1.8. Measured on 96 worlds after it was finished (details in [DECISIONS.md](DECISIONS.md)):

| Good enough if                                                         | Result                                                                                                                                                                         | Met             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| No fewer alive after a month, a year and in both challenges            | No clear difference: +0.4 ± 0.3 after a month, +0.7 ± 0.6 after a year. The sensible plan wins The Long Dry in 81 worlds instead of 78 and The Long Winter in 70 instead of 63 | Yes             |
| The best third does at least half of each kind of work after a year    | 51% of the logs, 50% of the scouting, 46% of the harvesting, 43% of the firewood, 37% of the healing; a third would be chance                                                  | **Two of five** |
| Most of the living have a role, and no role has more than half of them | In the second half of the year: 22% healers, 14% builders (with firewood), 14% foragers, 13% farmers. 28% do a bit of everything and 9% hardly any of this work                | Yes, 62%        |

- **More of them do what suits them.** Of those with a main kind of work, 39% do the one they have most talent for, instead of 34% before. A quarter would be chance. If they never learned what their work brings it would be 31%, and if they knew every talent from the start 46%. So learning gets them about half of the way from not knowing to knowing.
- **Half of them are in the most talented third** for their main work (50%, before 44%).
- **What is still in the way** is mostly the world: at harvest there is more grain than hands, so everybody helps, and many trips are given up on the way. In engine 31 it was two thirds of those for grain and half of those for a cottage, before anything was cut.

So a name for a role would be right more often than chance about what suits a villager, but wrong for most. The ways to go on (the user chose the first, 2026-12-26):

1. **Names for what they do** (step 3 as planned), with the reason from the villager's own results beside it. "Healer: a dose it gives takes away about 26 points; the others' about 18" is true either way, and shows when someone does work that doesn't suit them.
2. **No role names.** The Work section already shows all of it.

## What the rough test showed

Done before step 1 was built: talents for building, farming and healing only, in a scratch copy. "By the best third" is the share of the work done by the third with the most talent for it; 33% is chance.

| A year, 24 worlds                                      | Alive | Grain by the best third | Herbs by the best third |
| ------------------------------------------------------ | ----- | ----------------------- | ----------------------- |
| Roles by trait, no talents (then)                      | 30.2  | –                       | –                       |
| Open work, talents, nobody learns theirs               | 31.0  | 41%                     | 32%                     |
| Open work, they learn their own (points 1 to 3)        | 33.5  | 46%                     | 34%                     |
| The same, and they leave work to better ones (point 4) | 32.3  | 56%                     | 52%                     |
| Assigned by talent (the best that could be hoped for)  | 32.7  | 72%                     | 72%                     |

- Learning your own talent seemed to save lives: +2.5 ± 1.1 over never learning it, better in 15 of 24 worlds and worse in 6. **Step 1 didn't confirm it** (above).
- **But it doesn't make roles.** Everyone still jumps in wherever there is work. Point 4 is what makes roles appear. It didn't save more lives (−1.2 ± 0.9, which could be chance).
- In this test the others' usual results were known to all, and how often others do a job was a fixed number. In the game both have to be learned, so expect weaker results.

## Risks

- **It takes long.** With open work, 39% of those alive after a month have finished one of these jobs at most. About half would have a name by then, many of them for work they started and never finished. In a 30-day challenge most roles would only be forming.
- **Too many foragers.** Scouting is always possible, so with open work it fills spare time: after a year 47% would be called forager and only 3% builder, since there is little left to build. Scouting has to be worth less once others do it (point 4), and that has to be measured.
- **A job nobody takes up.** If every healer dies, others must step in. Point 4 is meant to do that; a test must show it.
- **More to explain.** The panel has to say "it is good at this" only from what the villager has seen, never from the hidden talent.

## Steps

1. ✅ Open work, talents, and learning one's own results. Measure.
2. ✅ Learning what others bring, and leaving work to them. Measure. Then ✅ a world where talent matters more (added 2026-12-24). Measure.
3. Waiting on a decision: names, panel, world card, graves, Create a villager and How it learns.
4. All reports again, and the brief, decisions and roadmap.

**It is good enough if**, on 96 fresh worlds, no fewer are alive than today after a month, after a year and in both challenges; after a year the best third does at least half of each kind of work; most of the living have a role, and no role has more than half of them; and the granary, the herb and the graves still get done. If step 2 fails that, the choice is to keep step 1 without role names, or to keep today's roles.

## Decided by the user (2026-12-23)

1. **The fixed roles may go.** They were chosen on 2026-12-22 so that not everyone does everything. With this design everyone may. After step 2, 59% of the living spend at least half of their working time on one kind.
2. **Talents are hidden and not tied to the traits.** Without them there is nothing to find out. Tied to the traits, a player could read the answer from the panel on day 1.
