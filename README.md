# Eonescence

**Can you keep 50 villagers alive through a drought without telling any of them what to do?**

A browser civilisation simulator. Visitors change the environment of Riverbend, a small low-poly village, follow individual villagers and watch how each one's own experience changes its decisions. Everything runs locally in the browser: no backend, no accounts, no paid APIs.

> **Status:** milestone 4, portfolio release, done. 50 villagers each learn which food to seek, each with its own small neural network. Anyone may cut wood and build cottages and a granary, fill it with grain, scout for food or bring herbs to the sick; each is better at some of it than at the rest, and finds out at what by trying. They also learn whether others do the work they leave, and leave it where they aren't needed. Seasons of 30 days change the land, the food and the cold, and winter is the hard one. The oldest settlers remember it and warn the others, and everyone feeds a campfire that keeps the camp warm. Villagers grow up, grow old and die at about ten years. Friends become couples and have children while they eat well and have room, so a village lives on after its settlers. A baby has to be fed and carried for half a year. Nobody is told to do it: people come to care for a baby because it does them good to have it about. A child stays with whoever was good to it, learns from what it sees and believes those who fed it. Children take after their parents, with one gene of each two from either, but are born knowing nothing. They need company, and each finds out whose company does it good, whose herbs make it better and whose news of food is right: that is all a friend is. They care more for their friends, and take herbs to them before others. Villagers find out for themselves what they are good at, what storms, hunger and illness do and which of four herbs heals, and tell each other, so what one learns outlives them. After each portion of berries they weigh another by what they have learned: the hunger it spares against the illness it may bring. The dead are carried to the village graveyard, where each grave tells who lies there. Every villager keeps a diary of what it learned, did and came through. The village keeps a chronicle of what happened in it, season by season. Play the sandbox, the challenge **The Long Dry** (keep 45 of 50 alive through a drought with 3 food drops and 2 rain bursts), the challenge **The Long Winter** (keep 30 of 50 alive from autumn to spring with 3 food drops and 2 thaws), or **Compare worlds** to run the same village side by side with one thing changed: no rain, no learning, or no learning from neighbours. Play the **world of the day**, the same Long Dry for everyone on a date, keep personal bests, and share a link that replays your run exactly. Progress is saved in the browser. A How it learns panel shows what the learning was measured to change, and the app runs at 60 FPS (median) on the target laptop when plugged in. Nothing is published yet; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). See [docs/ROADMAP.md](docs/ROADMAP.md) for what is built and what is left.

## Run it

Requires Node 22 or later.

```bash
npm install
npm run dev          # http://localhost:5173 (?seed=anything for another world, &mode=challenge for The Long Dry, &mode=winter for The Long Winter)
```

| Script                   | What it does                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`            | Development server with hot reload                                                                                                                     |
| `npm run typecheck`      | Strict TypeScript: engine (no DOM), app, then config files                                                                                             |
| `npm run lint`           | ESLint, including the engine's determinism rules                                                                                                       |
| `npm test`               | Vitest unit and headless simulation tests                                                                                                              |
| `npm run test:e2e`       | Playwright smoke tests against the production build                                                                                                    |
| `npm run compare`        | Learning vs random choice, network vs the old table, and what the granary adds, over 20 seeds; writes `docs/reports/learning-comparison.md`            |
| `npm run balance`        | The Long Dry with three scripted strategies over 20 seeds; writes `docs/reports/long-dry-balance.md`                                                   |
| `npm run balance:winter` | The same for The Long Winter; writes `docs/reports/long-winter-balance.md`                                                                             |
| `npm run company`        | Whether it helps to learn whose company one likes, over a year of 96 worlds; writes `docs/reports/company.md`                                          |
| `npm run care`           | Whether people help their friends sooner than strangers, over two years of 96 worlds; writes `docs/reports/care.md`                                    |
| `npm run genes`          | Whether children take after their parents, and a village keeps its variety, over 30 generations (half an hour); writes `docs/reports/genes.md`         |
| `npm run births`         | Whether a village lives on and who looks after babies, 20 years of 96 worlds (half an hour); writes `docs/reports/births.md`                           |
| `npm run childhood`      | How children live, and whether it matters who brings them up, in 48 worlds (some minutes); writes `docs/reports/childhood.md`                          |
| `npm run loss`           | What it does to people when whoever was closest to them dies, in 96 worlds (about ten minutes); writes `docs/reports/loss.md`                          |
| `npm run evolution`      | Whether people's traits change by more than chance over 100 years, in a mild and a harsh climate (about two hours); writes `docs/reports/evolution.md` |
| `npm run keep-save`      | Keeps a save of today's engine for the tests to open in every later version (`-- <what is new>`)                                                       |
| `npm run bench`          | Builds, then measures frame rate and simulation speed in Chrome; writes `docs/reports/performance.md`                                                  |
| `npm run check`          | Typecheck, lint and unit tests together                                                                                                                |
| `npm run build`          | Typecheck, then static production build into `dist/`                                                                                                   |
| `npm run preview`        | Serve `dist/` locally                                                                                                                                  |

Browser tests use Playwright's bundled Chromium (`npx playwright install chromium`). To use an installed Google Chrome instead:

```bash
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

## Controls

Drag to pan, scroll or pinch to zoom, right-drag to rotate. The map button shows the whole valley, where every village is a name to click. Click a villager to select it, then **Follow** to keep the camera on them. **Add food** shows who would notice before you place it. **Space** pauses, **Escape** cancels a tool, then clears the selection.

Without a mouse: Tab through the controls; with **Add food** armed, the arrow keys move the drop (Shift for bigger steps) and **Enter** drops it. The **Villagers** tab opens a random villager's panel, where the name opens a list of every villager and the arrow keys move between the panel's tabs. **How it learns** explains the learning and what it was measured to change. In the sandbox, **Create a villager** adds your own named villager with chosen colours, curiosity, stamina, sociability, restfulness, strength and intelligence; the world card lists yours to find them again, and they are kept in the browser to bring into other worlds. Every villager has its own mix of these traits. Villagers learn from their own meals and from the meals they see neighbours eat, and tell each other what they have learned.

## How it is built

| Layer      | Stack                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------- |
| App        | Vite, React 19, strict TypeScript, Zustand                                                  |
| Rendering  | Three.js with React Three Fiber and Drei                                                    |
| Simulation | Pure TypeScript in a Web Worker, fixed 10 ticks per simulated second, seeded random streams |
| Tests      | Vitest (logic, determinism), Playwright (browser flows)                                     |

The simulation is deterministic: the same seed and the same commands give the same world. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Documents

- [docs/BRIEF.md](docs/BRIEF.md): the product and design brief, with milestones and acceptance criteria
- [docs/ART_DIRECTION.md](docs/ART_DIRECTION.md): visual references, colours, and what the references must not imply
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code is organised and the rules it follows
- [docs/DECISIONS.md](docs/DECISIONS.md): changes to the brief and tuning values, with reasons
- [docs/ROADMAP.md](docs/ROADMAP.md): the plan, what is built and what is still to do
- [docs/EXPANSION_REVIEW.md](docs/EXPANSION_REVIEW.md): what the expansion would take, idea by idea, with measurements
- [docs/PROGRESS.md](docs/PROGRESS.md): session log of what was done and verified
- [docs/reports/learning-comparison.md](docs/reports/learning-comparison.md): measured learning vs random choice (generated)
- [docs/reports/long-dry-balance.md](docs/reports/long-dry-balance.md): The Long Dry win rates by strategy, every seed listed (generated)
- [docs/reports/long-winter-balance.md](docs/reports/long-winter-balance.md): the same for The Long Winter (generated)
- [docs/reports/performance.md](docs/reports/performance.md): frame rate and simulation speed on the test laptop (generated)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): how to host the static build for free (nothing is published)

## Asset credits

- **3D models**: the villagers, buildings, trees, rocks, bushes, wheat, fences, crates, logs and sacks are low-poly models by [Quaternius](https://quaternius.com), released under CC0 1.0 (public domain), downloaded from [Poly Pizza](https://poly.pizza). Every file, its source page and how it was prepared: [public/models/CREDITS.md](public/models/CREDITS.md).
- Everything else (terrain, river, bridge, food portions) is procedural meshes written for this project, as is the SVG favicon.

Any third-party asset added later must be listed here with its licence.
