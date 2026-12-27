# Eonescence
## A browser civilisation simulator · Build brief for Claude Code

*Revision 47 · 2026-12-27. Changes and their reasons are in [DECISIONS.md](DECISIONS.md). Visual references are in [ART_DIRECTION.md](ART_DIRECTION.md).*

**Can you keep 50 villagers alive through a drought without telling any of them what to do?**

Build a standalone, playable portfolio project. Visitors change the environment, follow an individual and discover how experience changes its decisions. The central interaction is to make one change, see who reacts and compare what would have happened otherwise.

### The main goal: villagers learn by themselves

Eonescence is first of all an AI and machine learning project. The point is to see how villagers learn and act by themselves, so **whatever a villager can find out for itself, it finds out**, the way it learns which berry makes people ill. This holds for everything built from now on:

1. **Nobody tells them.** A villager's choices never read a number or a fact straight from the rules. It starts with nothing or a plain guess, and experience corrects it.
2. **Every new thing can be found out**: by living through it, by seeing it happen to a neighbour, or from someone who learned it. A feature that villagers can't learn about isn't finished.
3. **No built-in wishes.** If villagers don't do something we would like to see, let them feel or see what it is worth. Don't add a preference or a fixed rule that makes them do it.
4. **Exceptions need a reason**, such as a measurement showing that learning it fails or takes longer than a life. Record each one in DECISIONS.md and say in How it learns that it is built in. Today's exceptions are how to do each job and what it is for, how much needs matter, two instincts, the year the elders remember when they arrive, that a worse illness costs at least what a milder one would, and practical facts such as distances, what a building needs and how long a grave takes to dig.
5. **Learning has no off switch** in the app. Measure what it costs or brings in the headless comparisons, against villagers who are told. If it costs lives, report that and improve how they learn; telling them the answer is not the fix.
6. **Show it.** The villager panel says what each one has learned, from its real state.

### Start here, Claude

The repository is already scaffolded. Read [CLAUDE.md](../CLAUDE.md), [PROGRESS.md](PROGRESS.md) and [ARCHITECTURE.md](ARCHITECTURE.md) first. Preserve unrelated work and existing conventions. Keep Eonescence isolated from any other portfolio site and its deployment.

**Each session** — continue from the next unfinished milestone in PROGRESS.md. Give a short plan, then write and run the code. Finish with a playable browser scene, tests, exact run commands, what you verified and the next step. Update PROGRESS.md. When asked to build the full MVP, continue through milestones 1–4 in order. Keep the app runnable after each milestone.

The numbers below are starting values for playtesting. Record changes and their reasons in DECISIONS.md. Use original assets or free assets with documented licences. No company code, services, data, accounts, paid APIs or runtime backend. Target €0 recurring cost within static hosting allowances.

## 1 · What the visitor experiences

Open straight into **Riverbend**, a busy low-poly settlers' camp of tents that its villagers may turn into a village. No account, character setup or long tutorial. A small prompt says “Try a drought. Can the village still find food?” The scene is already moving.

| Moment | Visitor action | Visible response |
|---|---|---|
| First 5 seconds | Pan and zoom | Villagers walk to distinct destinations, a mill turns and the river moves. |
| First 15 seconds | Meet a villager | Highlight their route, destination, current need and last relevant experience. |
| First 30 seconds | Start a drought | Riverbanks recede and fields fade. The nourishing berry's regrowth falls to 20% while the hardy, harmful berry keeps growing. Show the actual change immediately. |
| Next minute | Add food across the bridge | Nearby villagers reassess as they detect it. Follow one who changes destination and one who stays put. |
| Next 2–3 minutes | Try the survival challenge | Spend limited rain and food supplies. Finish with an outcome and a same-seed retry. |

Keep the response honest. If nobody changes course, show why using the simulation state. Never force a dramatic outcome or invent a villager's reasoning.

**No villager is the protagonist.** The opening prompt is about the village, and its main button does what it suggests: **Start a drought**. **Meet a villager** selects and follows a random living villager, a different one each time, so it works for any seed. Names appear on hover and stay on the selected or followed villager (and on villagers the visitor created). If the selected villager dies, say so plainly and offer to meet another.

### Play modes

- **Sandbox** is the default. Select, add food, start drought, restore rain, pause, change speed, reset the seed or generate another world. Show the effect radius before placement. Give instant feedback on invalid terrain.
- **Challenge · The Long Dry** starts with 50 villagers. Keep at least 40 alive through day 30. Drought runs from the start of day 6 through day 24. Give the player three food drops of 12 portions each and two rain bursts that restore normal regrowth for two days each. Disable free sandbox tools. At 1× a day lasts six seconds. End early if fewer than 40 remain, since there are no births yet. Show survivors, supplies spent, cause of losses and Retry. Tune with the headless balance runner (milestone 3) so timing and placement matter.
- **Challenge · The Long Winter** (revision 23) starts with 50 settlers on the first day of autumn. Keep at least 30 alive to the end of winter, day 60. Its winter is harder than the sandbox's: berries grow at 25% of summer's rate. The player has three food drops and two **thaws**, two days of spring each, usable only in winter. The same rules as The Long Dry for ending early, retrying, personal bests and share links. The world of the day stays The Long Dry.
- **Experiment · What if it never rained?** Fork one saved state into two independent copies. Apply normal rainfall to A and drought to B. Run the same number of ticks (60 days by default) and show both worlds side by side with synchronised cameras, each labelled with its people and food counts, plus a compact chart strip of population, available food and hunger over time. Render both halves with one WebGL renderer and scissored viewports, not two canvases. Show a progress bar of days run, with no drag handle until time travel exists. Fall back to a single view with an A/B switch on phones, or when the measured frame rate stays below 30 FPS. Restart both together. Label this as one simulated scenario. Results describe these rules, not real societies. The visitor can also choose what B changes instead of the weather: villagers choosing food at random from the fork on, or not learning from neighbours. Say exactly what differs, and summarise the result in plain words from the recorded samples.

## 2 · Art direction and controls

Match the three reference images in [ART_DIRECTION.md](ART_DIRECTION.md), within the corrections listed there. Use a warm, stylised low-poly landscape with an elevated three-quarter camera. Aim for an inviting miniature village distinct from the existing voxel portfolio. Frame a winding river, bridge, paths, wheat fields, a settlers' camp of tents that grows into clustered thatched cottages as villagers build, and a windmill. Weather shows in the light: clouds dim it, storms bring rain, cold spells a blue haze. Use faceted trees, warm directional light, soft ground shadows and coloured clothing. Make individuals recognisable at normal zoom. Start with procedural meshes and simple walking animations. Prioritise good composition and legible motion over expensive effects.

| Area | Interface |
|---|---|
| Top bar | Logo and Eonescence, centred World / Villagers / Compare worlds tabs, day, pause, speed dropdown (1× / 2× / 4×) |
| Upper left | The village's name (revision 42), season, people, ill and edible portions as numbers, how far the granary, campfire and cottages are, and the active challenge goal. A coloured alert while a storm, cold spell or drought matters; everything else under More (revision 35). From here the village's chronicle opens: what happened, season by season, as it was written down when it happened (revision 43) |
| Bottom centre | Select, Add food, Drought, Rain, with remaining uses during challenges |
| Right panel | Selected villager's live 3D figure, name, age (revision 44), what it mostly works at (revision 37), current task and Follow, always in view. The name opens a list of everyone who ever lived there, with a search field (revision 41). Below, five tabs (revision 35): Overview (needs, company among them (revision 45), illness, last choice, latest diary entries, who it is), Diary (recent events with place names, whole diary), Work, Why (options with utility scores, not percentages, and food choices), Learned (learned preferences, its ties: what each person has been worth to it, with the experiences behind it (revision 46; in revision 45 their company only), and what it knows of the world). Once buried, someone has no Why: what it last weighed isn't kept (revision 39) |
| End screen | Outcome, key changes, retry with same seed, new world |

Use cool charcoal surfaces, warm white text and mint highlights (colour tokens in ART_DIRECTION.md). Animate villagers only in activities the simulation actually has. Name map regions (bridge, mill, fields, river bank, woods) so event text can say where things happened. Drag to pan, scroll or pinch to zoom, click or tap to select, Space to pause and Escape to cancel a tool. Avoid placement after dragging. Include keyboard-accessible controls, text labels and reduced motion. On phones use a bottom sheet. Hide unfinished controls.

## 3 · How the villagers work

Each browser owns an independent world. Start with 50 named villagers. Store a stable ID, appearance, position, path, hunger, energy, health, current task, remembered resource sites, recent events, individual learning table and random generator state for each. Seeded variation in initial position, needs and traits (curiosity, stamina, sociability, restfulness, strength and intelligence) gives people different experiences.

**Start with food as the scarce resource.** At each fixed step, advance weather, regrow food, update needs, process decisions, move, resolve interactions and record outcomes. Hunger rises over time, walking costs energy, resting restores it, eating reduces hunger and prolonged starvation reduces health. Clamp needs to 0–100. Dead agents stop acting. Buildings are scenery until their mechanics exist (the granary is the first that works; see below). Introduce thirst and drinking only after the food loop works.

Use a small walkable grid with water blocked except at bridges. Find paths with A*. Cache routes and replan when the destination becomes invalid. Search nearby cells and remembered sites instead of giving every agent complete knowledge. Set finite resource capacities and regrowth rates. Resolve competing claims in a seeded order. A portion can be eaten only once.

### Two berries, one dilemma

Start with two visually distinct berry types, **amber** and **violet**. One is nourishing. The other is hardy but harmful. Randomise which colour is which per seed and keep it consistent within a world. Keep the hidden outcome out of the agent's inputs.

| Property | Nourishing berry | Hardy berry |
|---|---|---|
| Hunger reduced per portion | 35 | 25 |
| Health effect | None | Makes the villager ill on 70% of portions (20 points of sickness; revision 18, before that −8 health at once) |
| Regrowth during drought | 20% of normal | 80% of normal |

The hardy berry sickens most of the time, not every time, so preferences form over several meals rather than one bite. During a drought nourishing food becomes scarce while the hardy berry stays plentiful. A villager who learned to avoid it must then weigh sickness against hunger. This is what connects the drought, the visitor's food drops and the learning: well-placed drops decide whether villagers must eat what they learned to avoid.

### Wood, grain and the granary

The first material, the first crop and the first working building. The player never orders work; villagers decide for themselves.

| Part | Rule |
|---|---|
| Granary site | Each world has one plot near the plaza, marked from the start. The granary needs 20 logs. |
| Work | A fourth goal next to food, rest and wander, scored by a fixed utility (40, above wandering's 35) whenever there is work a villager can do. Fed, rested villagers work instead of strolling, and keep at it like any other goal. |
| Which work | Fixed order: deliver what it carries; cut wood while the granary is unbuilt; once built, harvest ripe grain while the granary has room (120 grain; 40 until revision 20). |
| Cutting wood | Walk to a free spot next to a tree, cut for half a day, carry one log to the plot. Trees are not used up. |
| Grain | The wheat fields start ripe (12 grain each) and ripen 2 more a day each, up to 12; nothing ripens in a drought. Grain is not eaten in the field: a villager harvests up to 4 at a time and carries them to the granary. |
| Eating from the granary | A new learned option next to amber, violet and explore. Anyone may eat from it (revision 17; contributors only from revision 14 to 16). It is valid when a villager is hungry (60+) and last saw, or heard of, grain in the granary, so the store is kept for need. Grain is nourishing and relieves 30 hunger, between the hardy berry (25) and the nourishing one (35). An empty granary is not rechecked until the villager sees grain in it again. Two new senses: how near the granary is and whether it had grain when last seen. |
| Learning | Unchanged: the granary option is learned like the berries, from the reward of each meal. Neighbours do not watch grain being eaten. When to work and what work comes from rules, not learning: a contextual bandit can't credit work whose payoff comes days later. Say so in the interface. |

The question to measure: does a village that stores grain before a drought keep more people alive through it, and does it cost lives in normal weather? Report survival with and without building in the headless comparison, the day the granary was finished, and grain stored and eaten. Rebalance The Long Dry if the granary changes it, and record the change.

### Free, local machine learning

Separate three responsibilities so the visitor can tell what is learned.

1. **Rules** define abilities and consequences. A villager can walk, rest, explore, eat, cut wood, build the granary and harvest grain into it. The simulator resolves the food's effects.
2. **A plan from learned facts** determines what to do and when: eat, rest, get out of the weather, wander, build, harvest or mend (section below, learning to survive). A* handles the route.
3. **Individual preference learning** determines what to pursue when foraging. Each person changes their own preferences from experience. No LLM calls, downloaded model or training server.

The learner is **Q-learning** whose values come from a **small neural network per villager**. A meal ends the search for food, so it is judged by itself: the next foraging decision does not depend on which berry was just eaten, and bootstrapping from it would only inflate the values without adding meaning. A trip that ends with nothing doesn't end it. The villager is still hungry and has to choose again, so such a trip is also judged by what lies ahead (revision 34; until then every choice was judged by itself, a contextual bandit with a discount of zero, and a walk for nothing looked cheap however many followed each other). Call it “learned preferences” in the interface, and describe the network plainly in the How it learns panel. (Until revision 10 the values came from a table keyed by hunger band; the table is kept only as a headless comparison.)

| Component | Design |
|---|---|
| Senses (network inputs, each 0–1) | Hunger, hunger above 50, health, energy; how near the amber and violet bushes it would go to are and how likely it thinks it is to eat there (revision 33; until then the closest one, and whether it had food when last seen); how near the granary is and whether it last had grain; how many food sites it knows; whether the land is dry. Which berry is harmful is never an input. |
| Which bush (revision 33) | Where it expects to eat soonest: the walk, plus the time a food trip usually takes it times the chance that it has to look elsewhere. How likely a trip is to end with food it learns, for each berry, from how full it last saw the bush and how long ago, by its own trips and, at half weight times its intelligence, those it sees neighbours make: three weights, trained online. The first guess is that a full bush has food, an empty one is as likely as not to have grown some, and time makes no difference. Until then it always walked to the nearest one, and to one seen empty again after a day. |
| Network | One hidden layer of 8 ReLU units, one output per action: the value of that action, in reward points. Hidden weights start small and random from the villager's own seeded stream; output weights start at zero, so every value starts at exactly 0. Plain arrays in the world state; only +, × and max, so it stays deterministic. |
| Actions | Seek amber, seek violet or explore. Mask berry choices that are neither reachable nor remembered, and a bush it sees empty right now. Explore is always valid. Built so further actions (gathering, building) can be added as outputs. |
| Choice | With probability 0.1 explore among valid choices, otherwise choose the highest value. Break ties with the agent's seeded random stream. |
| Reward | Measured from the villager's needs between decision and resolution: hunger cost removed − 1 × health lost to starvation − what the sickness caught should cost (revision 18: sickness costs its health over days, so it is judged when caught; revision 28: at what the villager has learned an illness that bad costs, and at 0.4 health a point until it knows). Hunger costs 0.2 a point, and 1 a point above 50, where health stops recovering. A failed trip adds −1, and since revision 34 the value of what lies ahead: the highest the villager's own network gives to what it can do next, from what it senses then, undiscounted. Apply once, on resolution. |
| Update | One step of stochastic gradient descent on (value − reward)², for the action taken, from the senses at the moment of choosing: rate 0.1 for its own meals, 0.05 for a neighbour's meal, failed trip to a bush, or search seen to its end (trained on the neighbour's senses and reward, and after a failed trip on what the watcher's own network expects of what lies ahead; failed trips and searches since revision 34) and for being told about a berry (trained on the listener's own senses, toward what the teller's network expects of it). |

Explain every value from real numbers: with the hidden units that are active, a value is exactly a baseline plus one part per sense, and the inspector shows the largest parts.

Values are each villager's running estimate of the reward a choice brings in that situation, in reward points. They are not percentages or probabilities. With the starting values, below 50 hunger a nourishing meal is worth about +7 and a sickening hardy meal about −3; above 50 both are worth more, so a very hungry villager can come out ahead eating the hardy berry. Because starvation costs health during a fruitless search, exploring while starving can score worse than eating the hardy berry. Check in headless runs whether villagers' values for the hardy berry actually differ between hunger levels (below 60 and 60+), and report what you find. Measure the network against the table it replaced, and report the result as it comes out. Do not tune toward a desired story.

Persist each unresolved choice with its state, action, starting hunger and starting health, so a trip interrupted by a save resolves correctly after loading. On death, resolve the pending choice with the health lost so far and stop learning. Never award points repeatedly for standing beside a bush.

### Learning to survive (direction agreed in revision 12; first slice built in revision 13)

Until revision 13 villagers learned one thing, where to go for food, and fixed rules decided everything else, which is why fed villagers worked whenever a job existed, needed or not. The direction is that villagers learn **what to do and when** from the consequences for their own needs, so they can face new challenges as the world grows: gather materials, build shelter against the weather, store food and whatever comes later. It is built in slices.

| Decision | Agreed design |
|---|---|
| What is learned | Learned: which **activity** to do now (eat, rest, gather wood, harvest, build, store food, take shelter, explore, wander, and later ones). Built in: how to do each, as skills (pathfinding, cutting, carrying, placing). Two levels: a plan from learned facts chooses the activity; the existing food network keeps choosing which food to seek. |
| How it is learned | **Learned facts, then a plan** (revision 13). Each villager learns facts from what happens to it and to neighbours it sees: what a food trip brings and how long it takes, how fast hunger grows and rest restores, how long each job takes, how much health a day of storm or cold spell costs outside, in a tent, in a torn tent or in a cottage, how often storms come and how often food runs short. Since revision 25 also what starving costs and at what hunger it begins, how filling grain is, which herb heals and how much, how long bad weather lasts, how fast the campfire burns wood and what running out of energy costs: until then villagers were told these. None of these facts is known at the start (how to do each job, distances, what a building needs and how long a grave takes to dig are); an untried meal, portion of grain or dose of herbs is hoped to work, and experience corrects the hope. At each choice it predicts, from those facts, its needs a day ahead for every option and adds the longer-term payoff the facts imply (a cottage spares its residents what storms cost in tents; a mended tent, what they cost in a torn one; stored grain, hunger when food runs short). What a building is for is known; what it is worth is learned. (Revision 12 agreed a temporal-difference activity network; built and measured, it did worse than random choice, so it was replaced: DECISIONS.md, 2026-12-21.) |
| Reward | Only needs: hunger, energy, warmth, health, company (revision 45) and staying alive. Never a reward for an action (no points for "built a wall"); a building earns its value through what it does to needs. |
| Self and village | A villager counts what its work does for others at a share of what it does for itself. The share comes from a personality trait (sociability), so some villagers are more communal and some free-ride. Since revision 47 it is larger for whoever has done it good, and smaller for whoever has cost it more than they gave. Report whether cooperation emerges. |
| How long they learn | Their own experience, what they see happen to neighbours, and what neighbours tell them (revision 27): twice a day an awake villager tells whoever is in earshot the topic that is news to the most of them. What was heard counts a quarter of what was lived, is passed on, and gives way to experience; of two stories the one with more experience behind it wins. So what someone found out outlives them, and a newcomer learns in days what took the village weeks. **Generations** later: children are born knowing nothing and learn by living with their parents (revision 38), so a village builds up culture over a long run. No pre-training in hidden runs: the app must not claim villagers learned in front of you what they learned elsewhere. |
| Instincts | A small set of hard instincts stays as a safety net while learning, for example starving → eat and collapsing → sleep. The interface labels them as instinct, never as learned. Everything else is learned. |
| A plan that grows | The plan scores one option at a time ("how good would doing X be now?") from the facts that bear on it, so a new activity needs the facts it depends on and what it does to needs, not a new learner. |
| Materials and buildings | A shared village stockpile, not personal inventories. The world offers building plots (shelter, granary, fire pit); villagers learn whether contributing pays. A store is shared by the whole village: anyone hungry may eat from the granary, whoever built or filled it (revision 17). Choosing where to build may come later. |
| Work and roles | **Anyone may do any job** (revision 30; from revision 17 to 29 a villager's traits set its role for life, and only that role could do its work): cut wood and build, harvest, pick herbs and treat the sick, or scout for food. **A name for what it turned out to do** (revision 37), such as “Mostly heals the sick”: the work that took more than half of its working time in the last 30 days, if it worked at least 3 of them. It describes; no choice reads it, and it doesn't claim that the work suits it. Everyone tells awake neighbours which bushes it knows are empty or full again, or where food is if they know of none. **Hidden talents:** each villager gets between 0.2 and 1.8 times the usual result from each of these jobs (revision 32; before, 0.4 to 1.6). Wood is one job, whether it is for a building or for the campfire. The seed decides, apart from the traits, and neither the villager nor the player is told. **The world has to make talent count** (revision 32): work that is worth doing all year, and results that differ with who does it. A villager finds out from what its own trips bring, and values the work by that. **Leaving work to others** (revision 31): it also sees what neighbours bring, and learns whether, and how soon, others do the work it leaves. A job counts for what its own work adds to that, so it leaves an ill neighbour to better healers who usually come, and steps in where nobody does. When to do what stays its own plan. Practice makes it better at a job (revision 16). The panel shows what it has done, what it has found out about itself and the others, and what became of the work it left. |
| New challenges | Each one adds a **need**, a **threat** to it and a **remedy** villagers can learn. Threats must really hurt and remedies really help, or there is nothing to learn. |
| Honesty | Every learned behaviour is measured in the headless comparison against random choice and against a simple rule, and reported as it comes out, failures included. If villagers don't learn something, tune the world so the lesson is learnable and report that; never fake it. The panel explains each choice from real numbers ("chose to gather wood; in the last storm she lost 18 health in the open"). |

**First slice — warmth, weather and shelter (built in revision 13).** Activities chosen by a plan from learned facts; one new need, **warmth**; one new threat, **cold spells and storms**, as part of the weather (drought and rain stay; a storm due in a drought comes as a cold spell); shelter as a ladder of two steps. It replaces the fixed work score, so working depends on what pays off. (Cold spells instead of cold nights: a day lasts six seconds, too short for a night.)

| Part | Agreed design |
|---|---|
| Start | The villagers arrive as settlers: everyone starts in one of 13 **tents** (4 each) in a camp around the plaza. The 10 cottages are gone from the start; the river, bridge, fields, granary plot and mill stay (the mill as a landmark, possibly something to build later). Each settler knows the food sites near the camp and a few further afield, scouted on the way in. A campfire came in revision 21. |
| Weather | A cold spell or storm every 3–6 clear days (other gaps in autumn and winter, revision 19), the first on day 2 or 3. Storm clouds give a day's warning. The sandbox has a **Storm** tool (not in The Long Dry). |
| Tents | Keep out all of a cold spell but only part of a storm, and storms tear them, so they need mending. Tuned so a tent is clearly worse in a storm: if tents are good enough, villagers would rightly never build, and there would be nothing to learn. |
| Cottages | Ten empty plots near the plaza, marked from the start like the granary plot, become cottages from 8 logs each. A cottage protects fully from cold and storms and houses 5 villagers, its builders first, who move out of their tents; an empty tent is taken down. |
| What you watch | The camp turns into a village during a run, as villagers decide to build. A village that never builds is a result to report, not to hide. |
| Homes | A villager's home is its tent until it moves into a cottage; resting near home and knowing the food near it work as today. |
| Models | Our own low-poly tent (no external asset); cottages use the existing cottage models. |

Proved headless in section 8 of the learning comparison report: learning villagers against random and rule-based ones, with cottages built, deaths by cause and time outside during storms. The Long Dry was rebalanced (goal back to 40). Results and tuning are in DECISIONS.md, 2026-12-21.

**Second slice — sickness (built in revision 18).** A **threat** to health that lasts, with two **remedies**. Bad berries and nearly freezing make a villager ill, on a scale of 0 to 100. While ill it loses health in proportion and regains none. The level falls slowly, faster with rest, and at once with herbs. It does not spread between the living (the dead: revision 24, below). What an illness costs and how much rest helps are learned. Measured with and without treating the sick in section 10 of the learning comparison report. **Second step (revision 22):** from 40 points an illness is serious. It no longer fades by itself: rest keeps it as it is, being up and about makes it worse, and only herbs lower it. Whoever heals goes to the seriously ill first. **Third step (revision 28), weighing hunger against illness:** a villager no longer eats a berry until it is full. After each portion, still hungry, it weighs another by what it has learned: the hunger and starving that would spare it, against how often and how badly that berry makes ill and what an illness that bad costs, people who died of one included. So it nibbles when it can afford to and eats on when it would starve. Measured in section 15 of the learning comparison report. **Fourth step (revision 29), several herbs:** four herbs grow by the trees and one of them heals, a different one from world to world; the others do nothing. Nobody is told which. Whoever sets out to heal and knows none that helps takes different ones along and tries them on the ill, never again what did nothing; healer, patient and onlookers learn what each herb did and tell the others, so the village finds out together. The world card, the panel of whoever heals and the grave of whoever found it say so. Measured in section 16 of the learning comparison report. **Fifth step (revision 32), good and poor healers:** a dose takes away about 18 points instead of 40 and a healer carries five instead of three, so a good one makes several people well with a trip and a poor one hardly one. Left for later: contagion, herbs that run out, and herbs that harm.

**Ages (built in revision 44).** A life lasts about 10 years: a child until 2, grown up until 8, then old. Strength follows age. A newborn has a fifth of what it will have grown up, and the old lose a sixth of it each year. Everyone dies of old age between 9 and 11 at the latest, most near 10, and nobody is told when. No choice reads an age: whoever weakens finds out from what its own trips bring. Settlers come between 1 and 8 years old and the elders just past 8; whoever the player adds comes between 2 and 5. Children are smaller, and the old are grey and stoop. Until children are cared for (2.8 in the [roadmap](ROADMAP.md)), the settlers' children look after themselves. Until births come back (2.5), every village ends within about ten years unless the player adds people.

**Company (built in revision 45).** One more **need**, from 0 to 100 (content). Awake and alone, a villager grows lonelier by 15 points a day. With someone within two cells it depends on whom: everyone has a hidden nature, two people suit each other the better the closer theirs are (from −20 to +40 points a day, the same for both), and everyone's mood of the day adds or takes up to 15. Asleep, nobody is lonely or good company. Being lonely costs wellbeing in the plan, more the lonelier and the more sociable someone is; it doesn't harm health. **Nobody is told who suits them, and neither is the player.** Each villager learns from what it feels: what being alone does to it, what people's company does, and what that of each person does, for up to 16 of them. Of those beside it, it turns to whoever it expects most of, or to nobody. The **remedy** is a new activity, going to see someone: it walks to whoever is worth it most, stays with them for half a day and goes along where they go. The panel shows the need, whom someone is with and what it has found out about people. Measured in [the company report](reports/company.md).

**Ties (built in revision 46).** Whom a villager holds dear isn't given to it. A tie is what came of knowing someone, each experience in points of the villager's own needs: what a day of their **company** does for it, the illness their **herbs** took away, and what came of their **news of food**: portions eaten where they said, walks there for nothing, which count against them, and walks they spared it by saying that a bush was empty. Each villager keeps 16 people in mind. When it meets one more, it forgets whoever made least difference to it. The panel calls someone who has done it 100 points of good a friend, and someone who has cost it 20 a rival, and lists under every tie the experiences it comes from. **Those words exist on the page only:** the engine doesn't know them, so no choice can go by them. What a villager knows of people's company decides whom it turns to; what all of it comes to decides how much it cares for them (below).

**Caring (built in revision 47).** How much a villager counts what its work does for somebody follows the tie. For a stranger that is a share of what it counts for itself, by its sociability, as it was for everyone before. For whoever has done it 100 points of good it is twice that, for 200 three times, and never more than for itself; for whoever has cost it more than they gave it is less, down to nothing. The plan goes by it wherever work is for others, and so does the choice of whom to take herbs to: a friend before a stranger, unless the stranger is much nearer. **The seriously ill still come first, whoever they are,** as they don't get well without herbs. No rule says to look after friends. Whether people help them sooner, and what that does to the village, is measured in [the care report](reports/care.md).

**The dead (built in revision 24).** Someone who dies lies where they fell until a neighbour carries the body to the village **graveyard** and digs a grave. Anyone may do it, and it costs days of walking and digging. A body left unburied for three days is a **threat**: it makes people near it ill. The **remedy** is to bury it in time. Once every grave is taken, the oldest makes room for the next (revision 40); whoever lay there keeps their record. What a body does to people near it is learned, and nothing else makes burying worth it (revision 25; in revision 24 a small wish to bury a neighbour was built in). A grave shows who lies there, how, where and when they died, and what they did for others, only from recorded events. Not chosen, though offered: mourning, and flowers on the graves. Measured in [the burials report](reports/burials.md).

**Third slice — seasons (first step built in revision 19).** Spring, summer, autumn and winter last 30 days each, starting in spring. Each sets how fast berries and grain grow, how often storms come and how long a cold spell lasts; winter is the **threat**: half the berries, no grain, cold for days. It should be hard but survivable. Villagers see how much food grows in each season and remember it. **Second step (revision 20):** a few settlers are elders who remember a year lived before and warn their neighbours when a leaner season is coming; the others learn it by living through one. Who knows a lean season is coming values stored grain more. The granary holds 120 portions. The Long Dry is played entirely in summer. Measured over a year in section 11 of the learning comparison report. Elders are measured against none, and against everyone remembering, in reports/elders.md. **Third step (revision 21):** a campfire beside the plaza, the **remedy** for cold for those without a cottage. It never lights itself (revision 36; until then it burned in cold spells and storms and while anyone near it was chilled). When the weather turns bad, anyone within 8 cells may light it. While there is firewood it then burns for a day and keeps everyone within 8 cells warm, in the open or in a tent. Anyone may gather fallen branches for it. Villagers learn what both are worth from bad weather with the fire and without. It is measured against the same worlds without it in section 12 of the learning comparison report. **Fourth step (revision 22):** winter is cold on clear days too. Anyone outside slowly cools to a warmth of 50, and gets fully warm only at home, fastest in a cottage, or by the fire, which now also burns for whoever is chilled beside it. Winter cold spells take less warmth a day in return. Births are set aside for now (the user's choice).

**Inspect example** — “Mira's hunger is high. No nourishing berries are within reach or memory. Violet made her ill in 3 of her last 4 meals, but her network values violet at +0.8 against −2.1 for exploring, mostly from her hunger (+1.9). She chose violet. Afterwards: violet, +0.8 → +1.3.” Generate this from real events and scores. Show exploration explicitly when it occurs. Let visitors see the old and new value after an update. This first version learns food preferences. Trade, friendships and settlement building require further mechanics.

## 4 · Technical design

| Layer | Choice and responsibility |
|---|---|
| App | Vite, React, strict TypeScript. Zustand for selection, tools and UI preferences. |
| Rendering | Three.js, React Three Fiber and Drei. Interpolate motion between snapshots. Keep per-frame positions outside React state. |
| Simulation | Pure TypeScript in a dedicated Web Worker. No React, DOM or rendering dependencies inside the engine. |
| Storage | IndexedDB for local saves, any number of named villages. A seed URL recreates initial conditions, or opens the last village of that seed in this browser. A saved snapshot restores progress (revision 42). |
| Verification | Vitest for logic and repeatable simulation runs. Playwright for browser flows where available. |
| Delivery | Static production build for Netlify. Include a README and asset credits. |

Boundaries are `src/sim` for state, rules, learning and navigation, `src/worker` for scheduling and messages, `src/scene` for graphics, `src/ui` for controls and `src/storage` for saves. Start in TypeScript. Consider Rust or WebAssembly only if profiling identifies a real bottleneck.

- Advance 10 fixed ticks per simulated second. Reconsider goals about twice per second, staggered across villagers. Keep a chosen task until completion or invalidation. Speed controls change tick throughput, never the step size.
- Send typed commands such as pause, set speed, select, place food and set weather. Stamp world changes with the tick at which they execute. Send compact position and activity snapshots around 10 times per wall-clock second, plus detailed records only for the selected villager.
- Use separate seeded random streams for world generation, agents and decorative effects. Rendering must never change the simulation. Compare runs by seed, engine version and tick-stamped commands. Avoid wall-clock time and unseeded randomness inside the simulation.
- **Determinism across engines.** Inside the simulation use only `+ − × ÷`, `Math.sqrt`, `Math.imul`, rounding, min/max and comparisons, which IEEE 754 makes identical everywhere. Avoid `Math.sin`, `cos`, `exp`, `pow`, `log` and similar, whose results may differ between browser engines. Decorative motion such as the river and the mill lives in the renderer. Test identical runs for a seed within one engine, and aim for identity across engines.
- Save the version, seed, tick, world, timers, resources, agent states, pending choices, paths, random streams, learning tables and challenge progress. Autosave periodically and on pause. Pause hidden tabs. Resume from the last save, without claiming offline progress. Offer a recovery path if storage is unavailable or a save is incompatible. A village saved with engine version 35 or later opens in every later one and says that its rules changed; a challenge doesn't, as its result would be of another game (revision 42).

## 5 · Build order and acceptance criteria

### Milestone 1 — A playable village

Build one attractive, compact Riverbend scene with 50 mobile villagers, both berry types, a bridge, hunger, simple foraging rules, pause, speed, selection and weather tools. Placeholder low-poly figures are fine. Include one automated headless simulation test.

**Pass when** a visitor can select any villager, follow a valid route, trigger drought and add food. Weather changes actual regrowth for each berry type. The HUD reflects real counts. Pause freezes the world. Clearly label the initial behaviour as rule-based until milestone 2.

### Milestone 2 — Visible learning

Implement the individual learning tables, event history, Inspect panel and a headless comparison runner. Test reward calculation, valid action masks, food depletion, death and unreachable targets.

**Pass when** the inspector shows a real decision and value change. Run paired learning and random-choice agents over at least 20 seeds with identical needs rules and equal access to both foods in a controlled test. Compare early and late harmful-choice rates, report sample counts and variability, and separately measure survival in the village. In a controlled drought test with nourishing food removed, report how values for the hardy berry differ between hunger bands. Keep failed runs in the report. Investigate if harmful choices do not fall relative to the baseline. Never fabricate improvement.

### Milestone 3 — A reason to replay

Add The Long Dry, same-seed retry, IndexedDB saves and the paired drought experiment. Record an intervention history. Test charge limits, challenge end states, save/load continuity, experiment isolation and replay.

Add a **headless balance runner** for The Long Dry over at least 20 seeds with three scripted strategies: no interventions, random timing and placement, and a documented sensible plan. Report the win rate of each strategy, including seeds that break the pattern.

**Pass when** reloading preserves learned values and progress. Identical branches produce identical results before an intervention. Applying drought to one branch leaves the other untouched. A challenge can be won and lost through play. Doing nothing loses on most seeds, the sensible plan wins on most seeds and random play falls between. Document example seeds and actions.

### Milestone 4 — Portfolio release

Polish animation, lighting, accessibility, mobile controls, error handling and loading. Include a brief “How it learns” panel with the measured comparison and its limitations. Add scripts for development, type checking, tests, benchmarks and production build. Verify the built app locally and document deployment without publishing it.

**Performance target** — aim for a stable 30 FPS at 1080p on an Intel Iris Xe laptop with all 50 villagers active. Treat 60 FPS as a stretch goal. Measure a 60-second run after warm-up at 1× and 4×, then test the side-by-side experiment view. Report hardware, browser, resolution, median FPS, 95th-percentile frame time and achieved simulation ticks per second. Mark unavailable devices as untested. Instance repeated scenery, limit shadows and lower pixel ratio before reducing simulation fidelity.

## 6 · Expansion after the MVP

| Next feature | What it adds |
|---|---|
| Create a villager | Introduce a named character with adjustable curiosity, stamina, sociability, restfulness, strength and intelligence. Make each trait affect an implemented rule. |
| Life stories | Follow favourites, relationships and family trees built from recorded events. |
| Evolution | Introduce births, inherited traits and mutation. Track inherited traits separately from learned experience. A life lasts about 10 years. Children are born knowing nothing and learn by living with their parents, watching and being told (section 3, learning to survive), so culture builds up over generations (revision 38). |
| Newcomers | In the sandbox, small groups arrive from outside while homes stand empty, or when invited. They bring their own traits and know nothing about the valley (revision 38). |
| New villages | On a wider map with food of its own in every part, groups leave and found villages close to the first. Whether leaving is worth it, they learn. Villages can trade, help, quarrel, join or disappear, and zooming out shows them all (revision 38). |
| Social learning | Let villagers notice when a neighbour falls ill after eating, and compare learning speed with and without it. |
| Social experiments | Compare sharing rules, cooperation and trade across repeated seeds. |
| Time travel | Restore a snapshot, replay commands to a chosen tick and branch into an alternative future. |
| Sharing and challenges | Export versioned worlds, share seed links and add survival scenarios and local achievements. Built first: a world of the day (a seed from the local date, the same for everyone), personal bests per world kept in the browser, and share links that replay a run of The Long Dry exactly (seed, interventions and engine version in the URL; watch-only, never saved over the player's game). |

**Release priority** — a visitor should be able to explain what changed, which villager reacted and what that villager learned within one short session.
