# Review of the expansion proposal

Written 2026-12-26, before any code. The proposal asks for a civilisation simulator that runs for hundreds of years. This page says what already exists, what is in the way, what each idea would cost, and which ideas I would change or leave out. The plan that follows from it is in [ROADMAP.md](ROADMAP.md).

Everything measured here comes from throwaway scripts run on engine version 35, bundled as the app bundles it, on the target laptop. No application code was changed.

## In short

1. **The base is sound and doesn't need a rewrite.** The engine is deterministic, runs in a worker, keeps its state as plain data and already explains its decisions. Rewinding, alternative timelines and "every entry is true" all build on that.
2. **Births are the missing piece.** Without them a village only shrinks: in six worlds run for ten years, 17 to 30 of 50 people were left.
3. **The map feeds about 45 people.** Villages that started with 80 people had 15 to 36 left after a year, fewer than villages that started with 50. Births alone therefore can't make a village grow. Food has to be able to grow too: with bushes that never ran empty, all 80 lived through the year in eight worlds, while taking away the cold changed nothing ([figures](ROADMAP.md#new-villagers-and-new-villages)).
4. **A hundred years is reachable for one village, not yet for a civilisation.** It takes about 3 minutes of computing with 50 people and well over an hour with 400. The app itself runs no faster than 4×, which makes it 5 hours of watching.
5. **Evolution can easily be faked by accident.** In a village of 30 to 50, a gene that does nothing drifts almost as far in 100 years as one under selection would. The dashboard needs genes that do nothing as a control.
6. **The strongest theme is still learning.** Where an idea can be built as something villagers find out, build it that way. Where it can only be a script (a technology tree, a religion, a war), it weakens the project.

## How the project works today

| Part            | How it works                                                                                                                                     | What it means for the proposal                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| **Engine**      | Pure TypeScript in `src/sim`. One `step(world)` per tick, in a fixed order. 60 ticks a day, 120 days a year.                                     | Any new system is a new phase or a call within one. Fixed steps and determinism are done.   |
| **What to do**  | A plan for each of 13 activities, from facts the villager has learned (`activity.ts`): its needs a day ahead plus longer payoffs. Two instincts. | New activities plug in here. Each needs facts that can be learned, or it stays a rule.      |
| **What to eat** | A small neural network per villager (`network.ts`), trained online on its own meals and those it sees.                                           | Keep it for food. A network for activities was tried and lost to random choice (DECISIONS). |
| **Knowledge**   | `Beliefs`: running means that know whether they were lived, seen or heard, and from whom. Ten topics are told to neighbours.                     | Knowledge that spreads, and dies with people, exists. It is the base for discoveries.       |
| **History**     | A diary per villager, the last 10 events, a list of deaths, and the log of the player's commands.                                                | No history of the village itself yet.                                                       |
| **Worker**      | Runs the ticks, sends positions 10 times a second and full detail only for the selected villager.                                                | Scales well. "As fast as possible" is missing.                                              |
| **Drawing**     | Everything repeated is instanced. Villagers are two models with baked animation, 8 draw calls for all of them.                                   | Drawing more people is cheap. Adding one rebuilds every villager mesh.                      |
| **Saves**       | One autosave of the whole world. A save from another engine version is refused.                                                                  | Fine for a 30-day challenge, not for a village somebody has kept for 200 years.             |
| **Proof**       | Each feature can be switched off in headless runs, and is measured over 20 to 96 worlds.                                                         | This is the project's best asset. The proposal needs it more than any single feature.       |

## Limits found

### Speed

| People | Ticks a second | One year | 100 years |
| ------ | -------------- | -------- | --------- |
| 50     | 4,300          | 1.7 s    | 3 min     |
| 100    | 1,400          | 5 s      | 9 min     |
| 200    | 470            | 15 s     | 26 min    |
| 400    | 120            | 60 s     | 1 h 40    |

Villagers were kept fed for the rows from 100 up, so nobody died during the measurement.

- **More than half of the time goes into telling neighbours things**: 49% with 50 people and 57% with 200, in `tellNeighbours` (where food is) and `talk` (what they learned). Both look at every pair of people in earshot, and `tellNeighbours` does so 12 times a day.
- **A spatial grid, the usual answer, would help little.** People crowd round the camp: with 200 people, each has 57 others within earshot. Finding the neighbours isn't the cost. Going through the same news with all of them again is.
- **Tidier code alone isn't enough.** A trial with cached lists and reused buffers gave exactly the same worlds, and only 7 to 23% more speed from 100 people up. With both kinds of telling switched off, speed goes from 440 to 1,820 ticks a second with 200 people, and from 121 to 827 with 400. So the way forward is to tell less often and only what is new. That changes the rules a little and has to be measured. _Since then (session 53): it wasn't needed. Going through each neighbour's memory once instead of four times, and not asking again about what someone has lived through, made it about twice as fast with the same worlds._

### Things that break once people are born

| Limit                                                                  | What happens                                                                                                                                                                      |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The graveyard has 56 graves                                            | After that nobody can be buried, and the bodies go on making people ill for good. Confirmed in a test: with the graves full, all 8 who died were still lying there after 60 days. |
| The dead stay in the list of villagers, with their network and beliefs | 11 KB each in every save. A thousand of them also slow the engine by about a quarter. A record with the diary, traits and name takes 1 KB.                                        |
| Adding a villager rebuilds all villager meshes                         | Fine for the five a player may add. At high speed there would be a birth every few seconds.                                                                                       |
| 50 names, and no name may be used twice                                | They run out with the first birth or newcomer. More first names, and family names, solve it.                                                                                      |
| The villager list is one dropdown                                      | Unusable with hundreds of names, most of them dead.                                                                                                                               |
| Homes for about 50                                                     | 10 cottage plots for 5 each, and tents are taken down once empty.                                                                                                                 |

### Things that break with more than one village

- **There is one of everything**: one granary, campfire, plaza, graveyard and list of plots. About 55 lines in 9 engine files refer to them directly. That is a contained job, but it touches most rules, so it comes at the start of phase 3, checked by worlds that must stay exactly the same.
- **The land never changes.** `Terrain` is made once and sent to the page once. Felled trees, new fields, roads and fires need land that can change.
- **The map is 48 × 48 cells**, fixed at compile time. Two villages need about twice that in each direction. Finding a route then costs about four times as much memory, which is easy to reuse.

### Conflicts with decisions already made

| Decision                                                             | Conflict                                                                                                                                                                                |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Births were set aside, your choice.                                  | The proposal brings them back, and you confirmed it on 2026-12-26.                                                                                                                      |
| "Time travel" was taken off the roadmap.                             | The same.                                                                                                                                                                               |
| €0 running costs, no server, no accounts.                            | Rules out persistent online worlds and rankings (below).                                                                                                                                |
| No built-in wishes: villagers do what they have learned is worth it. | Romance, religion, war and leadership are usually scripted as exactly such wishes. The plan has a way round it for each one it keeps.                                                   |
| The brief says children start from their parents' learned habits.    | The proposal wants genes and knowledge kept apart. I agree with the proposal: children should be born knowing nothing and learn by living with their parents. You agreed on 2026-12-26. |

## Every idea, one by one

Size compares with work already done here. **S**: like the name for what a villager mostly does (revision 37). **M**: like villagers lighting the campfire (36). **L**: like open work and talents (30 to 32). **XL**: more than that.

✅ exists · 🟡 partly · ⬜ missing

### 1 and 2 · Families and genetics

| Idea                               | Today | Size | Advice                                                                                                                                                                                                       |
| ---------------------------------- | ----- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Friendship, rivalry, trust         | ⬜    | L    | **Do.** Learned from what others' company, help and news turned out to be worth, never assigned.                                                                                                             |
| Couples, births, childhood, ageing | ⬜    | L    | **Do first.** The biggest visible change there is.                                                                                                                                                           |
| Death of old age                   | ⬜    | S    | **Do**, together with births.                                                                                                                                                                                |
| Family names and family tree       | ⬜    | M    | **Do.**                                                                                                                                                                                                      |
| Parents teach children             | 🟡    | S    | Telling and watching exist. A child that stays near its parents gets this almost for free.                                                                                                                   |
| Grief                              | 🟡    | S    | The diary records losing a housemate. Real grief follows from a need for company: the person who met it is gone.                                                                                             |
| Inherited traits, mutation         | ⬜    | M    | **Do together with births, not later.** A child needs traits from somewhere, and adding real inheritance afterwards would mean doing it twice.                                                               |
| 14 inheritable traits              | 🟡    | M    | **Fewer.** Six exist and each scales a real rule. Add four that would too: cold resistance, disease resistance, metabolism and longevity. Empathy, aggression and risk tolerance only once a rule uses them. |
| Natural selection you can see      | ⬜    | L    | **Do, with a control.** See "Evolution or chance" below.                                                                                                                                                     |

### 3 · Discovery

| Idea                                                         | Today | Size | Advice                                                                                                                              |
| ------------------------------------------------------------ | ----- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Finding out something nobody knows, passing it on, losing it | 🟡    | –    | Exists for the healing herb: a different one works in each world, healers find it by trying, tell others, and it can die with them. |
| Storage, tools, clothing, irrigation, medicine, fishing      | ⬜    | L    | **Do**, by generalising the herb: a technique nobody knows to work, a cost for trying it, and a result everyone can see.            |
| "Droughts encourage irrigation"                              | ⬜    | –    | **Never as a rule.** It has to come from irrigation paying off where it is dry. Then it can be measured, and it might not happen.   |
| Metallurgy, machinery, energy production                     | ⬜    | XL   | **Leave out.** Each needs a whole economy, they suit neither the look nor the scale, and a fixed ladder of eras is a script.        |

### 4 · Settlements

| Idea                               | Today | Size | Advice                                                                                                                                                                                                                                                                           |
| ---------------------------------- | ----- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leaving, founding a second village | ⬜    | XL   | **Do early, as phase 3.** I first put this late. Two measurements changed that: groups of 8 to 20 do better on their own than a full village, and four villages of 50 should cost less than half the computing of one crowd of 200. It still needs births and a wider map first. |
| Trade, exchange of knowledge       | ⬜    | L    | **Do, as phase 6.** Two villages that know different things and meet is the most interesting result of the whole proposal.                                                                                                                                                       |
| Roads worn by traffic, bridges     | ⬜    | M    | **Do**: count footsteps, show paths, make them faster to walk. Bridges where many go a long way round.                                                                                                                                                                           |
| Alliances, territories, treaties   | ⬜    | L    | **Do, as descriptions** of what villages did to each other and of the land they live from.                                                                                                                                                                                       |
| Conflicts and wars                 | ⬜    | L    | **Disputes over food, yes; armies, no.** Taking food from others, being noticed, and being avoided or driven off for it. If raids then prove worth it to them, that is a finding.                                                                                                |

### 5 · Nature

| Idea                                            | Today | Size | Advice                                                                                       |
| ----------------------------------------------- | ----- | ---- | -------------------------------------------------------------------------------------------- |
| Trees that are used up and grow back            | ⬜    | M    | **Do early.** Trees never run out today, so wood costs only time.                            |
| Soil that tires, fields and bushes people plant | ⬜    | L    | **Do early.** This is what lets a population grow, and lets it ruin its own land.            |
| Fish                                            | ⬜    | M    | **Do**, the simplest stock that can be overused.                                             |
| Deer and wolves                                 | ⬜    | L    | **Later.** Two species, not a zoo.                                                           |
| Catching illness from each other                | 🟡    | M    | **Do.** Bodies already do it. Among the living it gives keeping apart a worth to be learned. |
| Wildfire, floods                                | ⬜    | M    | **Later**, with changeable land.                                                             |

### 6 · Politics and culture

| Idea                                 | Today | Size | Advice                                                                                                                                                                                                                                |
| ------------------------------------ | ----- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leaders                              | ⬜    | M    | **Do, as something that emerges**: people follow whoever's advice has paid off. "Leader" is a name for that, as "mostly heals the sick" is today.                                                                                     |
| Beliefs about the player             | ⬜    | M    | **Do. It is the best idea in the proposal.** Villagers already learn what goes with what, so let them also learn things that aren't so: "it rained after we lit the fire". Your interventions would become part of what they believe. |
| Customs handed down                  | 🟡    | M    | **Do**, measured as differences between villages that the land doesn't explain.                                                                                                                                                       |
| Ownership, taking, being caught      | ⬜    | L    | **Later**, with trust.                                                                                                                                                                                                                |
| Laws, classes, rebellions, elections | ⬜    | XL   | **Leave out** until trust and taking show something. With 50 people who all know each other, most of it would be decoration.                                                                                                          |

### 7 · God mode

| Idea                                         | Today | Size | Advice                                                                                                                                                        |
| -------------------------------------------- | ----- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rain, drought, storm, food, new villagers    | ✅    | –    | –                                                                                                                                                             |
| Cold spell, heal, make ill, plant            | ⬜    | S    | **Do**, each when its system exists.                                                                                                                          |
| **Change a rule** (not in the proposal)      | ⬜    | S    | **Do early.** For example, swap which berry is harmful and watch the village unlearn. No other village game can show that.                                    |
| Lightning and wildfire, floods               | ⬜    | M    | With nature.                                                                                                                                                  |
| Volcanoes, meteorites, islands, raising land | ⬜    | L    | **Leave out.** WorldBox does it better, and there is nothing in it for villagers to learn.                                                                    |
| Immortality, resurrection                    | ⬜    | S    | **Leave out.** They take the weight from death, family trees and evolution. Rewinding gives you the person back honestly.                                     |
| Observer, God and Challenge mode             | 🟡    | S    | **Simpler:** the sandbox and the challenges exist. Observing is leaving the tools alone, so the chronicle can say "nobody ever interfered with this village". |

### 8 and 12 · History and explanations

| Idea                                                                   | Today | Size | Advice                                                                                                                                                               |
| ---------------------------------------------------------------------- | ----- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| World chronicle, timeline, graphs, named events                        | ⬜    | L    | **Do first**, next to births.                                                                                                                                        |
| Cemetery with biographies                                              | 🟡    | M    | Graves and diaries exist.                                                                                                                                            |
| Objectives, options, scores, expected results, own and heard knowledge | ✅    | –    | The Why and Learned tabs show all of these.                                                                                                                          |
| Scores such as "Gather food 87"                                        | 🟡    | –    | **Keep today's points.** They are what the plan really computes. A 0 to 100 scale would look nicer and mean less.                                                    |
| "Last winter I almost died of starvation"                              | 🟡    | M    | **Do, honestly.** Plans use averages, not memories, so that sentence would be invented today. If each fact kept the experience that moved it most, it would be true. |
| View of the "brain"                                                    | 🟡    | M    | The network's parts are shown as numbers. A drawing of the network over time is a good addition.                                                                     |

### 9 · Time travel and comparisons

| Idea                                     | Today | Size | Advice                                                                                                                                                                                                                                       |
| ---------------------------------------- | ----- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same seed, same world                    | ✅    | –    | –                                                                                                                                                                                                                                            |
| Two worlds side by side                  | 🟡    | –    | Exists for 60 days, three scenarios and three measures.                                                                                                                                                                                      |
| Rewind and branch                        | ⬜    | M    | **Do. It is cheaper than it looks**: keep a snapshot a year, and replay from the nearest one. A year takes 2 seconds with 50 people. One limit: years lived under an older engine version can't be replayed, only opened at their snapshots. |
| Many worlds at once, long-term questions | 🟡    | M    | Exists as scripts for developers. **Do** a small lab in the app, with the same honesty about chance.                                                                                                                                         |

### 10 and 11 · Look and overlays

| Idea                                                              | Today | Size | Advice                                                                                                                                          |
| ----------------------------------------------------------------- | ----- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Seasons, snow, drought, rain, campfire, carrying, building stages | ✅    | –    | –                                                                                                                                               |
| Lit windows, chimney smoke, falling leaves, birds, worn paths     | ⬜    | S    | **Do.** Cheap, and each can show something true: smoke when someone is home and it is cold.                                                     |
| Children and old people who look it                               | ⬜    | S    | **Do**, with births.                                                                                                                            |
| Day and night                                                     | ⬜    | M    | **With care.** A day lasts 6 seconds, and 1.5 at 4×: full nights would flicker. Soft morning and evening light at 1×, steady light when faster. |
| Sound, cinematic camera                                           | ⬜    | S    | **Do**, with sound off until asked for.                                                                                                         |
| Boats                                                             | ⬜    | M    | Only with a reason to cross water.                                                                                                              |
| Map layers                                                        | ⬜    | M    | **Do four, not fourteen**: who knows what, who is close to whom, where people walk, and where the food is.                                      |

### 13 · Community

| Idea                                      | Today | Size | Advice                                                                                                                                                                    |
| ----------------------------------------- | ----- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seed links, shared runs, world of the day | ✅    | –    | –                                                                                                                                                                         |
| Export and import a world                 | ⬜    | S    | **Do.** A file of about 200 KB.                                                                                                                                           |
| Share a biography or a history            | ⬜    | S    | **Do**, as a picture or text made in the browser.                                                                                                                         |
| Public gallery, rankings                  | ⬜    | XL   | **Leave out.** They need a server, accounts, moderation and somebody to pay. A page of chosen worlds in the repository costs nothing.                                     |
| One shared persistent world               | ⬜    | XL   | **Leave out**, for the same reasons. The same feeling without a server: send a friend a villager as a link, let it live in their world, and get its story back as a link. |

## Evolution or chance

In a small village the average of any gene wanders by itself. I simulated a gene that does nothing at all for 22 generations. That is about 100 years with lives of 10 years, if parents are between 4 and 5 on average:

| Adults in the village | How far its average typically moved |
| --------------------- | ----------------------------------- |
| 30                    | 0.9 standard deviation              |
| 50                    | 0.7                                 |
| 150                   | 0.4                                 |

A dashboard that showed this as "the village evolved to be more curious" would be wrong, and it would look convincing. Two more reasons for caution:

- **Traits hardly decide who lives today.** After 30 days of normal weather, the strongest third survive less often than the weakest (−4.0 points), and no trait makes a difference clearly beyond chance ([learning comparison](reports/learning-comparison.md), section 5).
- **Learning hides genes.** A villager that knows to stay by the fire needs no resistance to cold.

So every villager should also carry genes that do nothing. A trait counts as selected only if it moves further than those do, in many worlds. If none does, the dashboard should say so. A child should get each gene whole from one parent or the other: if traits were averaged, the differences between people would halve every generation and there would soon be nothing left to select.

## How to show that behaviour is genuine

The project already compares every feature with villages that don't have it. The proposal needs seven tests, and each phase names the ones it must pass.

| Test                    | Question                                   | How                                                                                                                             |
| ----------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **Without it**          | Does it change anything?                   | The same worlds with the feature switched off, headless only. Exists.                                                           |
| **Swap**                | Did they learn it, or is it in the code?   | Change the hidden rule (another berry harms, another technique works). Behaviour has to follow. If it doesn't, it was scripted. |
| **Shuffle**             | Is it about these people, or about anyone? | Exchange friendships or parents at random. If nothing gets worse, the relationships meant nothing.                              |
| **Neutral control**     | Selection, or chance?                      | Genes and customs that do nothing, measured alongside.                                                                          |
| **Fresh worlds**        | Did we tune until it looked right?         | Write down what counts as success first. Build on some seeds, judge on 96 others, and report failures. Exists.                  |
| **Written, never read** | Does the story drive the village?          | Wipe the chronicle every day: the village has to live exactly the same life. Exists for diaries.                                |
| **True sentences**      | Did it happen?                             | A test that checks every kind of chronicle entry against the state it came from.                                                |

Two more for the long run: a **century test** (100 years on several seeds, checking that needs stay within limits, saves stay small and villages neither explode nor always die out), and a **variety measure** (how much villages from different seeds differ after 20 years, so that "every world is different" is a number).

## What I would add

1. **Change a rule** as a player tool: swap the berries, or which herb heals, and watch what people know become wrong.
2. **Family tree of an idea**: who found out that mallow heals, who told whom, and who still goes by it. The engine already records who found out and who told.
3. **"What happened"**: skip a year or ten, then read a short account of what you missed. Without it, high speed only means missing things.
4. **Newcomers who know nothing**, joining a village that does. They need no births, so they can come first. In a trial of six worlds over ten years they kept villages at about 38 people instead of 24, but didn't make them grow. Knowing nothing cost them less than I expected: 8% died in their first year, no more than of those already there. The figures are in the [roadmap](ROADMAP.md#new-villagers-and-new-villages).
5. **Favourites**: mark a person or a family and be told when something happens to them. This is what makes people come back.
6. **Genes that do nothing**, shown openly as the measure of chance.

## Suggested architecture

Keep what is there: a plain-data world, a fixed order of steps, named random streams, beliefs that are learned, and one place that records events. Add eight things, each in the phase that needs it.

| Addition                 | What it is                                                                                                                                                                            | Phase |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **People and ancestors** | `world.villagers` keeps the living and the unburied. The buried become records of about 1 KB in `world.ancestors`. Numbers are never reused, and one function finds anyone by number. | 1     |
| **Chronicle**            | `world.chronicle`: typed entries, written where things happen, the way the diary is. The page turns them into words. A line of figures each season goes beside it for graphs.         | 1     |
| **Saves that last**      | A small step from each engine version to the next, so old villages open and go on by the new rules. Several named villages instead of one slot.                                       | 1     |
| **Skipping ahead**       | A worker command that runs at full speed in short bursts to a given day, so the page stays responsive and it can be cancelled.                                                        | 1     |
| **Ties**                 | Per villager, up to about 16 people it knows best, plus family: what their company, help and word have been worth. Never a table of everyone with everyone.                           | 2     |
| **Genome**               | Two values per gene, one from each parent. Traits and talents are read from it. Knowledge is stored elsewhere and never copied at birth.                                              | 2     |
| **Land that changes**    | A list of changed cells on top of the generated terrain, sent to the page as they change.                                                                                             | 3     |
| **Villages**             | A village is a record with the name, granary, fire, homes, plots and graveyard that the world has one of today, and map size belongs to the world.                                    | 3     |
| **Techniques**           | A hidden effect, a way to try it, a fact to learn and a topic to tell: the herb, generalised.                                                                                         | 10    |

**What I would not do**, though the proposal lists it:

- **Event bus between systems.** Order matters for determinism, and today it can be read in one short function.
- **Spatial grid now.** It isn't where the time goes (above).
- **Simplified simulation of people out of view.** The same seed would give another history depending on where you looked.
- **Rust, WebAssembly or an entity-component framework.** Nothing measured asks for them yet. Look again if several villages turn out too slow.
- **Incremental snapshots.** A village compresses to 190 KB. Keeping fewer old ones is simpler.
- **New libraries.** None of the plan needs one.
