# Progress

Short log for continuing between sessions. Newest first.

## 2026-12-19 · Session 3: Milestone 2, visible learning ✅

**Done**

- **Learning engine** (`src/sim/learning.ts`): every villager has its own table of learned values (hunger band × amber / violet / explore), all starting at 0. ε-greedy choice (10% random tries) with ties broken by a new `choices/<id>` stream. Pending choices are saved on the villager and resolve once: end of the meal, food gone (failed, −1), search found nothing in a day (failed), or death. Reward `0.2 × hunger reduced − health lost` since the choice; update `Q += 0.2 × (reward − Q)`. A `random` world policy is the comparison baseline. Engine version 3.
- **Rules around it** (`villager.ts`): the colours a villager knows a site for are the action mask; explore is a search that lasts until it finds new food or gives up after a day; a known food drop is always taken (rule, not learned); "where" is still the nearest known site of the chosen colour. Reasons and measurements in DECISIONS.md.
- **Inspector**: a Learned preferences section in the villager panel. It shows the value table (band × action, untried shown as –, current hunger band outlined, update counts on hover), how often each berry made the villager ill, and the last food decision in sentences built from the values it was made with: random tries and ties shown explicitly, forced searches marked as not learned from, and "Afterwards: old → new" with what was measured. The world card notice now says what is learned and what is rule-based.
- **Headless comparison** (`npm run compare` → `docs/reports/learning-comparison.md`, deterministic, every seed listed): controlled equal-access test, survival in the village (normal and Long Dry weather), drought test with nourishing food removed. Runs through Vite's module runner (`scripts/run-ts.mjs`), so no new dependency.

**Measured** (20 seeds, see the report)

- Harmful-choice rate with equal access: learning 28.9% → 6.0% (days 1–10 → 21–30, about 2,200 choices per window); random 33.3% → 34.5%. Learning lower on 20 of 20 seeds.
- Survival, no interventions: normal 47.9 (learning) vs 47.3 (random); Long Dry weather 35.5 vs 35.8. **Learning does not improve survival.** Preferring one colour makes trips longer, and time is deadlier than sickness in this world.
- Drought test: hardy chosen 36% below hunger 60, 56% at 60+. Hardy values −1.49 (low) vs −1.20 (high); explore slightly higher than hardy in both bands. Values are noisy.
- The first design (explore resolving per walk) made learning villagers survive _worse_ than random. Diagnosed and changed (DECISIONS.md, with the rejected variants).

**Verified**

- `npm run check`: typecheck, lint, **39 unit tests** (11 new: reward formula, action masks, masked actions never chosen, ε rate, random policy ignores values, one update per meal, food gone → failed, unreachable site forgotten → failed, death resolves the choice and stops learning, search gives up and forced searches aren't learned from, save/load mid-choice continues identically, learning beats random in a 2-seed controlled run).
- `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`: **7 browser tests** pass (new: Mira's panel shows a real decision and the value it changed).
- `npm run compare` twice: identical reports.
- Screenshots (desktop 1440×900, phone 390×844): the Learned preferences table, decision and update text fit both layouts.

**Known issues / notes**

- The high hunger band is rarely reached in normal weather, so most villagers show – there until food gets short.
- On phones, the Mira label draws over the bottom sheet, the opening prompt is cut off at both edges, and after Follow the visible part of the scene above the sheet renders dark in headless Chrome. Not changed this session (no scene code touched); milestone 4, with the follow offset.
- The browser test for learning waits up to 45 s for Mira to finish a trip at 4×.
- Assets: still procedural; the user hasn't chosen how to get the CC0 kits yet.

## Next: milestone 3 · A reason to replay

1. **The Long Dry**: 50 villagers, drought days 6–24, 3 food drops of 12 and 2 rain bursts (normal regrowth for two days each), sandbox tools hidden. Win: at least 40 alive at day 30; end early below 40. End screen: survivors, supplies spent, causes of loss, Retry (same seed).
2. **Intervention history**: from `commandLog`, shown in the challenge and kept with saves.
3. **IndexedDB saves**: save/load the whole world (learned values and pending choices included); reload resumes. Engine version check.
4. **Experiment, "What if it never rained?"**: fork one state into A (rain) and B (drought), 60 days, side by side with one renderer and scissored viewports, chart strip (population, food, hunger), progress bar, A/B fallback on phones or under 30 FPS.
5. **Headless balance runner** for The Long Dry: ≥ 20 seeds × (no interventions, random timing and placement, documented sensible plan). Doing nothing must lose on most seeds and the plan win on most. Current no-intervention survival with learning is about 35 (below 40), a starting point. Remember that the old nearest-food rule survived better (DECISIONS.md, milestone 2).
6. Tests: charge limits, end states, save/load continuity, experiment isolation, replay.

## 2026-12-18 · Session 2: Milestone 1, a playable village ✅

**Done**

- **Engine:** seeded Riverbend terrain (winding river, one bridge, fenced fields, mill, 10 cottages, paths, woods, rocks, 8 named regions). A* pathfinding, hunger, energy, health, starvation and death. Two berry types with roles randomised per seed. Drought regrowth 20% / 80% by role. Rule-based foraging (nearest remembered site worth visiting, otherwise explore), perception and memory, eating to satiety, claims in seeded order. Tick-stamped commands with a replayable log (food drops of 12 portions noticed within 10 cells; weather).
- **Scene (procedural for now):** faceted terrain with sloped banks and one water plane, flowing river flecks, cottages, windmill with turning sails, bridge, fenced wheat, broadleaf and pine trees, rocks, hills and woods beyond the edge, berry bushes showing actual portions, crates for drops, 50 animated figures (walk, eat, rest, dead poses). Drought fades ground, wheat, canopies and hills, and the river drains to a dry bed.
- **Interface per the references:** top bar (logo, day, pause, speed dropdown), Riverbend card (real people, food by type, weather with actual regrowth %), tool bar (Select, Add food with radius preview and reasons for invalid terrain, Drought, Rain), opening prompt with Find Mira, villager panel (task in words, needs, utility scores labelled as scores, recent events with place names, Follow), Mira always labelled, dotted route line, toast, phone bottom sheet. Behaviour labelled as rule-based.
- Tuning changes recorded in DECISIONS.md (hunger, regrowth, eat to satiety, rest in place, recheck, initial knowledge).

**Verified**

- `npm run check`: typecheck, lint, **28 unit tests**. Covers A* (bridge-only crossing, corner cutting, unreachable), terrain invariants on 6 seeds, determinism, save/restore and replay identity, drought regrowth measured at 20% / 80%, each portion eaten once with simultaneous arrivals, only the hardy berry harms, drop noticed and eaten, starvation death stops the villager, needs clamped.
- `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`: **6 browser tests**, passed twice in a row. Load without errors, pause/resume, seed URL, drought/rain HUD, Find Mira panel and follow, food rejected in the river and accepted on land.
- Manual screenshots (headless Chrome, 1440×900 and 390×844): scene, drought, placement preview (valid and invalid), Mira panel, phone bottom sheet.
- Headless balance check (4 seeds, 30 days): normal 47–50 survive; constant drought 32–40.

**Known issues / notes**

- **Assets:** the plan is a mix (CC0 kits for buildings, trees and characters; procedural terrain and effects). Kit downloads are not done: auto mode blocked an agent brief that would have got around kenney.nl's bot block. Everything is procedural behind component boundaries (`Cottages`, `Mill`, `Vegetation`, `Villagers`), so kit models can replace them. The user needs to download the kits or approve another route.
- On phones, Follow centres the villager in the full screen, so the bottom sheet covers them. Offset the follow target when the sheet is open (milestone 4).
- Nobody may take a food drop if no one nearby is hungry. That's correct behaviour, and the panel shows why.
- Bundle about 330 KB gzipped (Three.js). `THREE.Clock` deprecation warning comes from React Three Fiber.
- E2E placement test uses fixed screen points for seed `riverbend` and the default camera (see `RIVER_POINT`).

## 2026-12-18 · Session 1: brief revision and project skeleton

**Done**

- Brief revised to revision 2 (`docs/BRIEF.md`). Reasons in `docs/DECISIONS.md`: hardy harmful berry linked to drought, bandit learner with discount 0, reward computed from needs, noisy harm, explore action, balance runner, determinism rule, Mira in every seed, charts-first experiment.
- Vite + React 19 + strict TypeScript 6 skeleton with the architecture from the brief: engine in `src/sim`, Web Worker loop, typed protocol, snapshot interpolation outside React, Zustand UI store.
- Walking skeleton: 50 seeded villagers (Mira always id 0, near the centre) wander on a placeholder ground plane. Pause, 1×/2×/4×, Space and Escape, click to select with a mint ring, no selection after a drag, `?seed=` in the URL, tab-hidden pause, reduced-motion support.
- Guardrails: the engine typechecks without the DOM library, and ESLint bans unseeded randomness, wall-clock time and engine-dependent maths inside `src/sim`.

**Verified**

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 9 tests. Covers RNG determinism and save/resume, same seed → identical 60 s run, different seeds differ, save/restore mid-run continues identically, villagers move and stay on the map.
- `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`: 3 tests, passed 3 runs in a row (no console errors, canvas fills the viewport, clock advances, Space freezes and resumes the tick, seed from the URL).
- Manually, in headless Chrome: clicking a villager opens its panel, Escape clears it, a drag starting on a villager doesn't select it.
- Lint rules checked against a deliberately bad file (React import, `Math.random`, `Math.sin`, `**`, `Date.now`, `document`): all rejected.

- Art references added (`docs/art/`, `docs/ART_DIRECTION.md`), brief moved to revision 3, interface colours changed to the sampled values.

**Known issues / notes**

- Bundle is about 1.16 MB (316 KB gzipped), mostly Three.js. Vite warns about chunk size. Address in milestone 4 (code-split or lazy-load drei helpers).
- `THREE.Clock` deprecation warning in the console comes from React Three Fiber internals, not our code.
- Playwright 1.66 wants Chromium build 1260. This machine has 1255 cached, so tests run with `PLAYWRIGHT_CHANNEL=chrome`.
- After pressing pause, one snapshot already in flight can still arrive (≤ 1 tick).
- Mira is not yet visually distinct from other villagers.
- Nothing is committed yet.
