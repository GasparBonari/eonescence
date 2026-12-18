# Progress

Short log for continuing between sessions. Newest first.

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

## Next: milestone 2 · Visible learning

1. Per-villager learning table: state (hunger band × which berry colours are reachable or remembered) → values for seek amber / seek violet / explore. Mask unavailable berries; explore always valid.
2. ε-greedy choice (0.1) with ties broken by the agent's stream. Record each decision (state, action, starting hunger and health, explored or not) as a pending choice.
3. Reward on resolution: `0.2 × hunger reduced − 1 × health lost` between decision and resolution, −1 for a failed trip; update `Q += 0.2 × (reward − Q)`. Resolve on death with the health lost so far.
4. Keep milestone 1's rule (nearest site) for _where_, within the chosen colour.
5. Inspector: Learned preferences table per hunger band, the last update (old → new), exploration shown explicitly, decision sentence built from real values.
6. Headless comparison runner: learning vs random-choice agents, ≥ 20 seeds, controlled equal access to both foods; early vs late harmful-choice rates with sample counts and variability; survival in the village; drought test reporting values per hunger band. Keep failed runs in the report.
7. Tests: reward computation, action masks, depletion, death mid-trip, unreachable targets.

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
