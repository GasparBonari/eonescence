# Eonescence

Browser village simulator (Vite, React 19, strict TypeScript, React Three Fiber, Web Worker engine).

**Main goal:** an AI and machine learning project where you watch villagers learn and act by themselves. Whatever a villager can find out for itself, it finds out.

Read before working:

1. `docs/PROGRESS.md`: what each session did and verified. Update it at the end of every session.
   `docs/ROADMAP.md`: what is built and what is left. Update it when a feature's status changes.
2. `docs/BRIEF.md`: the brief and acceptance criteria. Don't change it silently: record every change, and every tuning value that departs from it, in `docs/DECISIONS.md` with the reason.
3. `docs/ARCHITECTURE.md`: layout, data flow and engine rules.

## Commands

- `npm run check`: typecheck, lint and unit tests. When to run what: see below.
- `npm run test:e2e`: browser smoke tests (`PLAYWRIGHT_CHANNEL=chrome` on this machine).
- `npm run dev`: development server.
- `npm run compare`: headless learning vs random comparison; regenerates `docs/reports/learning-comparison.md`. Report the numbers as they come out.
- `npm run bench`: builds, then measures FPS and ticks per second in Chrome with the GPU; regenerates `docs/reports/performance.md`. Report the numbers as they come out.
- `npm run elders`: whether elders who remember winter help, over two years; regenerates `docs/reports/elders.md`.
- `npm run keep-save -- <what is new>`: keeps a save of today's engine in `src/storage/kept`, which every later version must open. Run it when `upgrade.test.ts` asks for it; never replace or delete a kept save.
- `npm run burials`: what the dead cost the village, and whether burying them helps, over a year; regenerates `docs/reports/burials.md`.
- `npm run company`: whether it helps villagers to learn whose company they like, over a year of 96 worlds (several minutes); regenerates `docs/reports/company.md`.
- `npm run care`: whether villagers help their friends sooner than strangers, and what that does to who lives, over two years of 96 worlds (several minutes); regenerates `docs/reports/care.md`.
- `npm run births`: whether villages live on now that couples have children, and who looks after the babies, over 20 years of 96 worlds (about half an hour); regenerates `docs/reports/births.md`.
- `npm run genes`: whether children take after their parents, and whether a village keeps its variety, over 30 generations of 24 worlds; regenerates `docs/reports/genes.md`.
- `npm run childhood`: how children live, and whether it matters who brings them up, with the same child in three versions of its village, over 48 worlds (some minutes); regenerates `docs/reports/childhood.md`. With `-- grow 8` it tries that many tuning worlds and writes nothing.
- `npm run evolution`: whether people's traits change by more than chance over 100 years, in a mild and a harsh climate, over 24 worlds (about two hours); regenerates `docs/reports/evolution.md`. With `-- grow 3 8` it tries 3 other worlds in each climate for 8 years and writes nothing.
- `npm run loss`: what it does to people when whoever was closest to them dies, with the same village living on with them and without, over 96 worlds (about ten minutes); regenerates `docs/reports/loss.md`. With `-- grow 12` it tries that many tuning worlds and writes nothing.
- `npm run balance` and `npm run balance:winter`: The Long Dry and The Long Winter balance over 20 seeds; regenerate `docs/reports/long-dry-balance.md` and `docs/reports/long-winter-balance.md`.

## When to run the tests and reports

The user's choice (2026-12-29): build first. All tests run once at the end of each phase; the long reports run only once, at the end of phase 10, because they take well over an hour.

- **Every task:** write its goals down in `docs/DECISIONS.md` before any code, and its unit tests with it. Run only `npm run typecheck`, `npm run lint` and the unit tests of the files it touches (`npx vitest run <files>`). Look at it in Chrome if it shows something new. Measure only what a rule can't be chosen without, in about a minute, on worlds the reports don't use. No whole test suite, browser tests, reports or `bench`.
- **At the end of each phase of the roadmap:** `npm run check` and the browser tests, some minutes together. Judge the goals that tests and short measurements can answer. No reports and no `bench`, and no measurement that takes longer than a few minutes unless the user asks for it. The roadmap lists under each phase what is still to be judged.
- **At the end of phase 10:** `npm run bench` and all twelve reports in full (`compare`, `balance`, `balance:winter`, `elders`, `burials`, `company`, `care`, `births`, `genes`, `childhood`, `loss`, `evolution`). Judge every goal that is still open, report misses as misses, and look into what has moved. Until then the reports stay as they are, however many engine versions they are behind.
- Never copy a number from a report as if it were of today's rules: each report names the engine version it was made with.

## Rules

- Villagers learn as much as they can by themselves. Anything new they react to starts unknown to them and is found out by living through it, seeing it happen to a neighbour, or hearing it from someone who learned it. Their choices read learned `Beliefs`, never a rule's constant, and no built-in wish makes them do something. A rule that makes, stops or steers what villagers do ("nobody goes there", "they always take this") is an exception, also when it would save lives: ask the user before building one, and put it with its reason in `docs/DECISIONS.md` and in the brief's list. First try to let them learn it, and measure that. Before finishing a task, look through its diff for such rules and say in the summary whether there are any. The full rule is "The main goal" in `docs/BRIEF.md`; the code pattern is "Finding out" in `docs/ARCHITECTURE.md`.
- `src/sim` stays pure and deterministic: no DOM, React or Three, no `Math.random` or wall-clock time, no `sin`/`cos`/`exp`/`pow`/`log`/`**`. Lint and `tsconfig.sim.json` enforce this. Don't disable them; move the code to the renderer instead.
- All randomness goes through named seeded streams (`deriveRng`). Add a new stream rather than drawing from an existing one when adding a system.
- World state is plain data (structured-clone safe). No classes, functions or Maps in `World`.
- Per-frame data never goes through React state. Read `frames` in `useFrame`.
- Honesty: UI text about villagers' decisions must be generated from real simulation state and events. Report measured results as they are, failed runs included.
- Hide controls that don't work yet.
