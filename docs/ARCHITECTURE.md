# Architecture

## Layout

```text
src/
  sim/        Simulation engine. Pure, deterministic TypeScript. No DOM, React or Three.
  worker/     Runs the engine in a Web Worker: scheduling, typed messages, snapshots.
  state/      Main-thread bridge to the worker, and the Zustand store for UI state.
  scene/      React Three Fiber scene: terrain, villagers, lights, camera.
  ui/         HTML overlay: panels, controls, keyboard shortcuts, loading and error screens.
  generated/  Written by scripts (do not edit): the How it learns numbers from `compare`, `elders` and `burials`.
  storage/    IndexedDB autosave (one slot), Your villagers and personal bests.
scripts/      Node tools: `compare`, `elders`, `burials` and `balance` (headless, through Vite's module runner) and
              `bench` (drives the production build in Chrome with Playwright).
e2e/          Playwright browser tests.
docs/         Brief, architecture, decisions, progress, deployment. `docs/reports/` holds generated reports.
```

## Engine modules (`src/sim`)

| Module           | Responsibility                                                                                                                                                                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `constants.ts`   | Every tuning value, in one place (changes are logged in DECISIONS.md)                                                                                                                                                                                                                       |
| `rng.ts`         | Seeded sfc32 streams with plain-object state                                                                                                                                                                                                                                                |
| `grid.ts`        | Cell types, indices, world ↔ cell conversion, walkability                                                                                                                                                                                                                                   |
| `terrain.ts`     | Seeded Riverbend layout: river, bridge, fields, mill, tents and cottage plots, paths, woods, rocks, named regions                                                                                                                                                                           |
| `pathfinding.ts` | A* (8 directions, no corner cutting, paths cheaper) and reachability flood fill                                                                                                                                                                                                             |
| `world.ts`       | `createWorld(seed, { policy, socialLearning, challenge })`: terrain, berry roles, patches, villagers (none special); `addCreatedVillager`                                                                                                                                                   |
| `villager.ts`    | Needs (with warmth), perception and memory, carrying out the chosen activity, foraging (drop rule, learned choice, nearest site), searches, movement, claims                                                                                                                                |
| `activity.ts`    | Which activity to do: learned facts (running means from own and seen experience), `planFor` (needs a day ahead plus longer payoffs), instincts, decision points; random and rules baselines                                                                                                 |
| `weather.ts`     | Cold spells and storms (`advanceWeather`, `advanceSky`, the Storm command), warmth by place; outside on a clear winter day it settles at `SEASON_RULES.winter.clearWarmth`                                                                                                                  |
| `seasons.ts`     | The calendar: `yearDayAt`, `seasonAt`, `seasonOf` from the tick and the world's `firstYearDay`; what a season does is `SEASON_RULES` in `constants.ts`, read by `food.ts` and `weather.ts`                                                                                                  |
| `elders`         | Not a module: `pickElders` (`world.ts`, stream `elders`) chooses `ELDER_COUNT` settlers, whose mind starts with a year of `seasonGrowth` facts; `tellOfSeason` (`villager.ts`) warns neighbours; `comingLack` (`activity.ts`) makes grain worth more to who knows a leaner season is coming |
| `fire.ts`        | The campfire: when it burns, what it uses up, who it warms (`byTheFire`, read by `weather.ts`). `firewoodWorth` and `firewoodComing` (`activity.ts`) value a trip for wood; `terrain.campfire` has its cell and the seats round it                                                          |
| `homes.ts`       | Tents and cottage plots: who lives where, tearing and mending, building, moving in, taking down empty tents                                                                                                                                                                                 |
| `skills.ts`      | Roles: `roleFor` (from traits), `ROLE_WORK` and `canDo` (which work a role allows). Practice: `practise` on each delivery, `abilityFor` (strength times skill)                                                                                                                              |
| `illness.ts`     | Sickness: catching it (`catchIllness`), its cost and recovery each tick (`updateIllness`), herbs (`giveHerbs`)                                                                                                                                                                              |
| `burial.ts`      | The dead: carrying a body to the graveyard, digging, laying it down when broken off, and the illness an unburied one brings (see The dead below)                                                                                                                                            |
| `talk.ts`        | Villagers tell each other what they learned: topics, who believes whom, and whose findings live on (see Telling each other below)                                                                                                                                                           |
| `learning.ts`    | Per-villager learned values: choice (ε-greedy or random policy), pending choices, reward, update                                                                                                                                                                                            |
| `experiments.ts` | Headless only: equal-access and drought test setups, `runDays` with a choice recorder                                                                                                                                                                                                       |
| `food.ts`        | Regrowth (with drought multipliers by role), the effect of eating, food counts                                                                                                                                                                                                              |
| `commands.ts`    | Tick-stamped world commands (food drops, weather, rain bursts, social learning, added villagers), placement, name and challenge rules, replay                                                                                                                                               |
| `challenge.ts`   | The challenges, The Long Dry and The Long Winter: drought schedule, charges, rain bursts and thaws, win and loss checks                                                                                                                                                                     |
| `strategies.ts`  | Headless only: scripted challenge strategies (none, random, sensible plan) and `playChallenge`                                                                                                                                                                                              |
| `branches.ts`    | Experiment branches: `clonePlain`, `forkBranch` (a sandbox copy with its own weather), `forkScenario` (A and B for a scenario), daily samples                                                                                                                                               |
| `step.ts`        | One fixed tick: challenge weather → drought and rain → sky (learns from sky changes) → campfire → what grew today (`learnFromDay`) → regrowth → needs and warmth (learns rates and weather harm) → decisions → movement → claims (learns meals) → timers → challenge end check              |
| `stats.ts`       | HUD numbers, read straight from the world                                                                                                                                                                                                                                                   |

## Data flow

```text
 UI / scene ──Command──▶ simBridge ──postMessage──▶ sim.worker ──▶ step(world) × N
     ▲                       │                          │
     │   Zustand (low rate)  │◀──── WorkerMessage ──────┘
     └───────────────────────┤      (snapshot ~10 Hz, Float32Array, transferred)
                             ▼
                    frames.prev / frames.curr  ◀── read every frame by the renderer
```

- **Commands** (`src/worker/protocol.ts`) are a discriminated union. Add a variant there first, and the compiler shows everything that must handle it. From milestone 1, commands that change the world carry the tick at which they execute, so runs can be replayed.
- **Snapshots** pack each villager's `x, z, moving` into a `Float32Array` indexed by villager id and transfer it without copying. The renderer interpolates between the last two snapshots.
- **React state** holds only slow-changing UI data (static world, patches, stats, selected villager's detail, pause, speed, tool). Per-frame positions, portions and drought level never go through React.
- **The selected villager** gets a full detail record in every snapshot (needs, warmth, home and place, task, remaining route, memory, events, learned values, last decision and recent updates, and its mind: current activity, last choice with its plan, learned facts, instinct counts). Everyone else is just `x, z, activity`; the activity code also carries what a villager holds (`activity + CARRY_CODE_STEP × carry code`: wood 1, grain 2), so the scene can show logs and sacks.
- **`frames.works`** holds the granary's wood, whether it is built, the ripe grain per field, each tent's condition and whether it stands, each plot's wood and whether it is built, the graves filled, the sky and the day of the year, from each snapshot's stats. Villagers inside a home have activity `inside` and are hidden. The granary's grain is its food site's portions (`frames.portions[granary.patchId]`).
- **Saves**: the worker writes the whole world to IndexedDB (`src/storage/saves.ts`) every 10 s, on pause and when a challenge ends. On start it resumes the save if the seed and mode match the URL. Only a save from this engine version loads (`savedWorld`). Problems come back as a `notice` message, shown on the world card.
- **Shared runs**: `src/ui/runs.ts` encodes a challenge's intervention log into a share link (`?seed=…&mode=challenge&run=…&v=<engine version>`, or `mode=winter`; a drop is `f<tick>.<cell>`, a rain burst `r<tick>`, a thaw `t<tick>`, base 36). Opening one sends `init` with `replay`: the worker starts the challenge fresh, applies the logged commands at their ticks with `applyScheduled` (the same rule as `replayTo`), refuses the player's commands (`watchingRun`) and never autosaves. The engine is deterministic, so the replay ends exactly as the original did, if the engine version matches.
- **World of the day and personal bests**: the daily seed is `day-YYYY-MM-DD` from the browser's local date. When a challenge played here ends (not watched, not a save that was already over), `simBridge` records the result; `src/storage/results.ts` keeps the best per world (a win beats a loss, then survivors, then the day it lasted to) under a third key in the same IndexedDB store.
- **Your villagers**: the main thread keeps the name, traits and looks of every created villager (up to 10) under a second key in the same IndexedDB store (`src/storage/characters.ts`), so Create a villager can bring them into another world. Never their learning: berry roles differ between worlds. `addVillager` takes optional `looks`; without them, colours follow the id, so older saves replay unchanged.
- **Experiments**: the worker clones the world into branches A and B for the chosen scenario (`forkScenario`: no rain, random choices or no social learning in B) and steps both instead of the main world, which waits unchanged. It sends `experimentSnapshot` messages with both branches' positions and one sample per simulated day for the chart strip. Experiments aren't saved.
- **World commands** go through `sendWorldCommand`, which resolves with the worker's result, so rejected placements can show their reason.

## Scene notes

- Everything repeated is instanced: a model is one draw call per material, however many copies; the villagers are 8 (two models, four colour parts each).
- Villagers (`Villagers.tsx`, `characters.ts`) are two rigged CC0 characters. At load, each animation is sampled into a vertex animation texture (vertex positions per frame, one texture per colour part). Each villager has a per-instance `vatFrame` (frame a, frame b, mix); the vertex shader reads both frames with `texelFetch(gl_VertexID)` and mixes them, in the surface and the shadow material alike. Walking interpolates stride frames; starting and stopping mix the walk with the activity's pose; a death plays the fall as `dead` eases in. Clicks and hover hit an invisible box per villager, whose instance id is the villager id. Its `boundingSphere` is cleared every frame: three computes an instanced mesh's bounds at the first raycast and keeps them, so a pointer over the view while the villagers appeared made every villager unclickable. Shirt, hair and skin colours are instance colours; trousers, socks, shoes and eyes are vertex colours.
- Models live in `public/models` (CC0, see its CREDITS.md). `kit.ts` loads them with three's GLTFLoader and bakes each into one geometry per material: positions only (the scene uses flat shading), node transforms applied, centred on x and z with the base at y = 0, and corners shared between triangles so the GPU works each out once. `KitInstances` draws a model many times and recolours parts by material name. Copies that change every frame (crates, wheat, logs, sacks) get their instanced meshes through `onMesh` and update them with `setInstances`. The mill bakes its body and sails separately so the sails can turn.
- The river is drawn as a smooth curve (`river.ts`), not cell by cell: `riverOf` smooths the river cells' middle within a third of a cell, so the water never covers ground villagers can walk on (`river.test.ts`), and winds on beyond the map. `Terrain.tsx` cuts the banks and the bed from it (cells by the river are split 3×3), `Water.tsx` lays a ribbon of water along it whose shader paints depth, foam, current and winter ice, and `RiverBanks.tsx` adds boulders, reeds and flowers. The simulation only knows the cells.
- What a frame costs the GPU: the scene uses Lambert materials (water keeps a standard one for its shine), the ground draws after everything solid on it (`renderOrder` in `Terrain.tsx`), and `Lights` redraws shadows every second frame, the two halves of an experiment on alternate frames.
- `WorldContent` is wrapped in `Suspense`: the world appears once the models have loaded (`preloadModels()` starts them at startup). Material colours are passed as strings so a re-render never resets a drought tint.
- `Homes.tsx`: tents are our own extruded meshes (a flap, sagging and fading with wear, hidden when taken down); plots show a soil marker, a log pile, corner posts at half the wood and the cottage model once built. `Weather.tsx` eases fog, background and light intensity toward the sky's mood and draws rain as line segments, still when paused or with reduced motion.
- `Graveyard.tsx`: a fence, and a stone and mound per filled grave (`frames.works.graves`). Whoever is buried is not drawn, but keeps a hit box over the grave (`Villagers.tsx`), so clicking a stone selects them.
- **Carrying** (`carrying.ts`): the models have no carrying animation, so the bake bends the arms itself. Every walking and standing frame is baked once per grip (nothing, a log on the shoulder, a body), one block after another, so taking up a load adds `GRIP_FRAMES` × grip to the frame. The hands go to fixed places in the model's space, where the load is drawn; the chest moves less than 0.01 in a stride, so nothing slides. The dead have one limp frame, baked already lying across the bearer's arms: a carried body uses the same place and heading as its bearer. Clicking the body selects the dead, clicking the bearer the living (`CARRIED_BOX`).
- `season.ts`: `seasonLook(yearDay)` gives a day's tints, light, haze and snow, a pure function of the date (the last 3 days of a season turn into the next), with a `key` so scenery repaints only when it changes. Materials with `onBeforeCompile={snowy}` whiten on faces that look up, through one shared uniform set by `Weather.tsx`; the ground takes its snow in `Terrain.tsx`'s vertex colours, less on paths.
- Drought visuals (ground, wheat, canopies, hills, water level, reeds) read `frames.droughtLevel`, which eases in the engine. They never use their own timer.
- drei `<Html>` labels create their own React root. Unmounting one mid-render races with React and crashed in production, so labels are **always mounted and hidden** instead of conditionally rendered. They also get a fixed container from `useHtmlPortal()`: when `<Html>`'s default container changed after mount it remounted into the same element, and the late unmount emptied the label.
- The HTML overlay (`.overlay`, z-index 20) sits above the labels (`zIndexRange` up to 10), so panels cover them.
- Villager motion (facing, stride, pose blends) is display state in `Villagers.tsx`, per scene, never sent back to the engine. Strides advance by distance travelled, so a paused world stands still.
- `screenAxes.ts` holds the grid directions pointing up and right on screen, updated by `CameraRig` each frame, so keyboard placement follows a rotated camera.
- On phones, following a villager shifts the projection with `camera.setViewOffset` so the villager sits above the bottom sheet (`CameraRig.tsx`).
- Decoration (tree placement, colour variation, river banks) uses its own `decor/*` random streams, so it never shifts the simulation.

### Experiment rendering

- Branch B is a second `THREE.Scene` filled through R3F's `createPortal` (`ExperimentBranch.tsx`). A `useFrame` at priority 1 takes over rendering: A on the left half, B on the right, one renderer, one camera, `setViewport` + `setScissor`.
- Scene components read positions through `useFrames()` (`frameSource.ts`). A `FramesContext` provider decides whether a subtree shows the main world, branch A or branch B, so the same components draw all three.
- Below 720 px width, or after three consecutive 2-second windows under 30 FPS, it draws one branch with an A/B switch.

## Engine rules (enforced)

| Rule                                                         | Enforced by                                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| No DOM or browser APIs in `src/sim`                          | `tsconfig.sim.json` compiles it with only the `ES2022` library                  |
| No React, Three or imports from outside `src/sim`            | ESLint `no-restricted-imports`                                                  |
| No `Math.random`, `Date.now`, `performance.now`              | ESLint `no-restricted-properties`                                               |
| No `sin`, `cos`, `exp`, `pow`, `log`, `atan2`, `hypot`, `**` | ESLint: these can differ between browser engines. Use `+ − × ÷` and `Math.sqrt` |
| World state is plain data                                    | Tests `structuredClone` the world mid-run and check it continues identically    |

The renderer may use any maths it likes. Decorative motion (bobbing, the river, the mill) belongs there, never in the engine.

## Randomness

`src/sim/rng.ts` provides sfc32 streams with plain-object state. Derive independent streams by name with `deriveRng(seed, 'stream-name')`. World generation uses `world-gen`, each villager has `agent/<id>` for movement and sickness, and `choices/<id>` for foraging choices (so the learning and random policies draw from the same stream structure). Adding draws to one stream never shifts another, so tuning one system doesn't reshuffle the rest of the world.

## Learning

Three layers, so the inspector can say which part is learned:

1. **Rules** (`villager.ts`, `food.ts`): what villagers can do and what food does. A known food drop is always taken.
2. **Utility scores** (`scoreGoals`): _when_ to seek food, rest, work or wander. Work scores `WORK_UTILITY` whenever `nextJob` finds a job; which job comes from fixed rules, not learning.
3. **Learned values** (`learning.ts`, `network.ts`): _what_ to seek: amber, violet, the granary or explore. Then the nearest known site of that kind is the destination.

A choice opens a `PendingChoice` on the villager (saved with the world). It resolves once: when the meal ends (all portions eaten to satiety count as one), when the food turns out to be gone (failed), when a search gives up (failed), or on death. The reward is measured from needs since the choice: hunger cost removed − health lost, −1 if failed (`choiceReward`). The colours a villager knows a site for form the action mask.

**The network** (`network.ts`): each villager's `learning.network` is plain arrays (`w1`, `b1`, `w2`, `b2`): `SENSES.length` inputs, `HIDDEN_UNITS` ReLU units, one output per `FORAGE_ACTIONS` entry, scaled by `NETWORK_VALUE_SCALE` to reward points. `sense(world, v)` (`villager.ts`) builds the inputs; each `ForageDecision` keeps them, so the update and social learning train on the senses at the moment of choosing. `train` takes one gradient step for one output; `contributions` splits an output exactly into a baseline and one part per input, which the panel shows (`valueParts`, `ForageDecision.parts`). Weights start from the `network/<id>` stream; output weights start at zero. Only +, × and max, so it is deterministic. A new action is a new output and a new `FORAGE_ACTIONS` entry. `world.learner` is always `'network'` in the app; `'table'` (the value table keyed by hunger band, used up to engine version 11) exists only for the headless comparison. `learning.tries` and `learning.seen` still count lessons by the hunger band at the time, for reporting.

**Social learning** (always on; `world.socialLearning` is false only in headless comparisons): when a choice resolves with a berry meal (`outcome` 'ate' or 'died'), `witnessMeal` trains every awake villager within `SOCIAL_NOTICE_RADIUS × sociability` on the eater's senses, for that berry, towards the eater's reward, at `NETWORK_SOCIAL_LEARNING_RATE` × the witness's intelligence. Good meals and illness alike. Each witness's `learning.seen` count goes up and `learning.lastSeen` holds the latest such update, kept apart from `learning.updates` (own meals) because they are frequent. Only illness (`sickness` > 0, not starvation) adds a `sawIll` event. No randomness is drawn. It never applies to random choosers.

`npm run compare` (seeds side by side in several processes, `per-seed.ts`) runs learning against random-choice villagers, learning alone against learning with neighbours, the network against the old table, and the game with and without building, over 20 seeds and writes `docs/reports/learning-comparison.md`.

## Wood, grain and the granary

- **Terrain** (`terrain.ts`): the village follows a fixed plan, written as constants in cells from the plaza: the main street to the bridge, the lane, the back street and the farm road, the square round the campfire, the granary's plot beside the lane, two fields either side of it, the mill between them and the river, and 11 cottage sites of which a world uses 10. The seed varies the river, the bridge, the plaza (`choosePlaza` keeps the plan clear of the river), which site stays empty and where along its street a cottage stands. The **graveyard** (`layGraveyard`) is laid out last, behind the back street, with no random draws: 56 graves beside two paths, more than the 55 people a village can have. Graves are cells of their own kind (`Cell.Grave`) that nobody walks on. Every door opens onto a street. `terrain.woodcuts` are reachable walkable cells beside trees; each field has `edges`, walkable cells beside it.
- **State**: `world.granary` (`wood`, `built`, `builtTick`, `stored`, `eaten`, `patchId`). Its food site is a `FoodPatch` of kind `'granary'`, appended after the berry patches, inactive until built; its `portions` are the grain held. `world.fields[i]` holds `grain` and `growth`; `growFields` (`food.ts`) ripens them after `regrowPatches` and does nothing in a drought. `world.building` is false only in headless comparisons.
- **Work** (`villager.ts`, `activity.ts`): which work is chosen by the activity plan (fixed order only for the rules baseline). `startWork` delivers what it carries if the activity uses it, otherwise cuts wood or reaps grain. Jobs are `chop`, `harvest` and `deliver` tasks; a spot is one of the four nearest, picked with the villager's own stream. A work activity lasts until its load is delivered (`usesLoad`), with no daily re-check while loaded. `freeGrain` leaves out grain others are on the way to reap. `deliver` adds wood (and builds at `GRANARY_WOOD`) or grain up to capacity.
- **Eating grain**: the `'granary'` action is valid for anyone from hunger `GRANARY_OPEN_HUNGER` who last saw, or heard of, grain there. An empty granary is not rechecked, and a search never counts it as a new find. A grain meal is learned from like a berry meal, but is not witnessed and does not count in `learning.seen`.

## Traits and created villagers

Every villager has `traits` (curiosity, stamina, sociability, restfulness, strength, intelligence; 1 is the norm), each scaling one rule: the search distance (`startExplore`), the energy cost of walking and standing (`updateNeeds`), the social-learning notice distance (`witnessMeal`), how much tiredness weighs in the plan (`wellbeing`), work speed and load (`workTicks`, `loadOf`, both from `abilityFor`), and the food learning rate and the weight of what it sees (`learn`, `seenWeight`). Generated villagers draw each trait between 0.6 and 1.4: curiosity from `world-gen`, strength and intelligence from `abilities`, the others from `traits`. The `addVillager` command appends a villager with `created: true` and a new id; the worker then sends `villagerAdded` before the command's result, so the store can select it. The scene keeps `MAX_CREATED_VILLAGERS` label slots mounted, and grows its animation state without resetting anyone's pose.

## Roles

`Villager.role` is set once by `roleFor(traits)` when a villager is made, with no randomness drawn. `validActivities` drops work `canDo` refuses, so the plan never weighs it. `scout` (`startScout`) is the foragers' work; `tellNeighbours` passes a forager's memory of food sites to awake neighbours in range, adds a `told` event when it changes what they know, and counts who it helped, which is how the forager learns what scouting is worth (`helpedPerScout`). `world.dividedWork`, `world.news`, `world.healing` and `world.skills` are false only in headless comparisons.

## Sickness

`Villager.sick` is null while well, otherwise `{ level, worst, healthLost, since, cause }`. `eat` and `updateWarmth` call `catchIllness`; `updateNeeds` calls `updateIllness` before starvation and cold, so those are named as the cause of death when they apply too. When the level reaches 0, or the villager dies of it, `learnFromIllness` teaches it and awake neighbours in sight the health it cost for each point of how bad it got (`worst`). `illnessCost` keeps that apart for `ILLNESS_BANDS` bands, from mild to worst, and `illnessToll(beliefs, level)` is what a villager expects an illness that bad to cost: the band it is in, or else the nearest one it knows, and never less than a milder illness would. `recoverResting` and `recoverActive` are learned tick by tick. `planFor` counts what is left of an illness a day ahead at that toll, so resting while ill gains value once its worth is known. From `SERIOUS_ILLNESS` (`isSerious`) the level doesn't fall without herbs; that is learned apart, as `seriousResting` and `seriousActive`, and `nextPatient` picks from the seriously ill first.

The harm of an illness comes after the meal that caused it is scored, so `resolveChoice` counts what the points caught should cost (`sicknessCost`): the toll of how ill it is now, less that of how ill it was when it chose. Until a villager knows any toll, a point counts `ILLNESS_FELT_COST`. `learnFromWeather` judges the illness of a cold spell the same way. Health lost to an illness is not counted again.

**Weighing another portion** (`weighPortion` in `learning.ts`): when a portion of a berry is finished and there is more, `wantsMore` (`villager.ts`) asks whether a villager still at `SATED_HUNGER` or above has another. It does if the hunger and the starving (`starvingToll`) another would spare it are worth more than the illness it may bring on (`sicknessCost`), all from `beliefs.portion` (how filling a portion of each berry is, how often it makes ill and by how much; `learnFromPortion`, own and seen) and `illnessCost`. The last weighing is `learning.lastPortion`, which the panel shows; leaving food behind is the event `leftBerries`. `world.weighing` is false only in headless comparisons: villagers then eat until sated and count every point of illness at `ILLNESS_FELT_COST`. Villagers who choose food at random don't weigh either.

**Finding out** (`activity.ts`): the facts of life villagers used to read from the constants are `Beliefs` like any other: `starvingAt` and `starvingPerDay` (`learnFromStarving`, and `learnFromStarved` for whoever sees a neighbour starve to death), `grainRelief` (`noteMealEaten`), `herbRelief` (`learnFromHerbs`), `firewoodPerDay` and `skyTicks` (`learnFromSky`), `collapseTicks` (`finishActivity`). A planner that needs one asks `known(fact, guess)`; read a rule's constant there only behind `world.told`, which lists the facts a headless comparison tells villagers (`FACTS_OF_LIFE`; none in the app).

**Telling each other** (`talk.ts`): in `step`, before decisions, `talk` runs for each villager every `TALK_INTERVAL_TICKS` (staggered by id). It picks the one of `TOPICS` that is news to the most awake neighbours in earshot, with no randomness, and tells them. A topic is a list of facts (`factsOn`): a fact told gets the teller's mean, a count of `TOLD_WEIGHT` × intelligence, and `told: { by, from, seen }` (who told it, who found it out, how much that one had observed). `observe` clears `told`: from then on it is the villager's own. `believes` lets a story replace another only with `LISTEN_TO_EXPERIENCE` × the experience behind it. The `berries` topic is more than its facts (`beliefs.portion`), because what a trip for a berry is worth is in the network: `hearOfBerry` (`learning.ts`) trains it one step toward the teller's value. `legacyOf` says who still goes by what someone found out. A new fact of life needs a place in `factsOn`, or a reason there why it is only its own. `world.talk` is false only in headless comparisons and in branch B of the "No neighbours" experiment.

**The dead** (`burial.ts`): `world.deaths` has a `Death` for everyone who died: cause, region, who carries the body, its grave, and the illness it has brought on since that was last learned from. The body lies at the dead villager's own `x, z`, so the scene, the selection ring and clicks follow it to its grave. The `bury` activity is `fetchBody` (walk there, `pickUp`), then `bury` (walk to `freePlot`, dig for `DIG_GRAVE_TICKS`, `finishBurial`). Breaking off, or dying, lays the body down (`layDown`). `spreadFromBodies` runs each tick after needs, on the `bodies` stream; `learnFromBodies` teaches `bodyIllness` once a day. Only that makes burying worth anything (`BURIAL_CARE` counts only in headless comparisons that tell villagers so). `planFor` spreads a burial's worth over the days `burialTicks` says it takes, because its needs look only a day ahead. `world.burial` and `world.bodiesSpread` are false only in headless comparisons. In a snapshot the carry code of the dead says what has become of the body (`BODY_CODES`).

Healers' work is the `heal` activity: `pickHerbs` beside a tree, then `treat`, which follows a patient that moves (`followPatient`). `patientsFor` lists everyone ill enough whom no other healer is going to. `world.healing` is false only in headless comparisons. The snapshot's activity code gains `SICK_CODE` for the ill, which the scene draws pale.

## The challenges

`CHALLENGES` in `constants.ts` has each challenge's season, days, survivors needed, drops and bursts. `world.challenge` holds its `kind`, the charges left, any burst in progress and the status. `updateChallengeWeather` ends a burst at the start of each tick and, in The Long Dry, applies the fixed drought schedule (days 6–24); `checkChallengeEnd` runs after it and ends the run when too few are alive or the last day is over. Once over, `step` does nothing. Commands check `challengeProblem` first, so refused drops and bursts return a reason.

The Long Winter's burst is a thaw. While it lasts `seasonRules` returns spring's rules, and `holdSkyClear` ends bad weather and puts off the next. Otherwise its winter is `SEASON_RULES.winter` with `LONG_WINTER` on top. `stats.thaw` (0–1) is how far a thaw shows in the scene.

Names, texts and the `mode` in the address are in `src/ui/challenges.ts`. `npm run balance` and `npm run balance:winter` play three strategies (`strategies.ts`) on 20 seeds each.

## Failures

- The worker wraps its message handler, tick loop and start-up; an exception stops the engine and posts `fatal` with the message. The bridge also listens for the worker's `error` events. Either sets `fatal` in the store, and the app shows a restart screen (Reload, or discard the autosave and reload).
- An error boundary around the app catches render errors the same way. Without WebGL the app explains that instead of mounting the canvas.

## Timing

- Fixed step: `TICKS_PER_SECOND = 10`. A day is 60 ticks (6 s at 1×).
- The worker wakes every 100 ms of wall-clock time and runs `elapsed × 10 × speed` ticks, capped at 250 ms of catch-up. Speed changes throughput, never the step.
- Hidden tabs pause the worker. There is no offline progress.
