# Progress

Short log for continuing between sessions. Newest first.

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

## Next: milestone 1 · A playable village

Visual target: `docs/ART_DIRECTION.md` (world-sandbox reference). Asset route still to be decided: procedural meshes, CC0 kits or a mix.

1. Terrain grid for Riverbend: river, bridge, paths, fields, cottage and windmill placement (seeded), walkability, **named regions** (bridge, mill, fields, river bank, woods), hills and tree lines framing the map edge.
2. A* pathfinding with cached routes and replanning, plus tests.
3. Needs: hunger, energy, health (0–100), starvation, death.
4. Berry patches: amber and violet, finite capacity, regrowth, nourishing/hardy roles randomised per seed, drought multipliers (20% / 80%).
5. Rule-based foraging (nearest known food), local perception and remembered sites, seeded claim resolution.
6. Commands stamped with the tick they execute at: place food, set weather (drought / rain).
7. Scene: low-poly terrain, river, bridge, cottages, windmill, trees, rocks, berry bushes showing portions; warm key light, ACES tone mapping; drought colour shift (grass, canopy, wheat, river), driven by sim state.
8. Interface per the references: top bar with logo, World/Inspect/Experiments tabs (only World enabled), day, pause icon, speed dropdown. Riverbend card (people, food, weather). Icon tool bar: Select, Add food (radius preview, invalid-terrain feedback), Drought, Rain. Selected villager: mint ring, name tag, dotted route line. Villager panel: needs bars, task, destination. Label behaviour as rule-based. Mira visually distinct.
9. Headless test: drought reduces actual regrowth, and food portions are eaten only once.
