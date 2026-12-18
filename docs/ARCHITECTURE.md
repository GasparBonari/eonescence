# Architecture

## Layout

```text
src/
  sim/        Simulation engine. Pure, deterministic TypeScript. No DOM, React or Three.
  worker/     Runs the engine in a Web Worker: scheduling, typed messages, snapshots.
  state/      Main-thread bridge to the worker, and the Zustand store for UI state.
  scene/      React Three Fiber scene: terrain, villagers, lights, camera.
  ui/         HTML overlay: panels, controls, keyboard shortcuts.
  storage/    (milestone 3) IndexedDB saves.
e2e/          Playwright browser tests.
docs/         Brief, architecture, decisions, progress.
```

## Engine modules (`src/sim`)

| Module           | Responsibility                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| `constants.ts`   | Every tuning value, in one place (changes are logged in DECISIONS.md)                              |
| `rng.ts`         | Seeded sfc32 streams with plain-object state                                                       |
| `grid.ts`        | Cell types, indices, world ↔ cell conversion, walkability                                          |
| `terrain.ts`     | Seeded Riverbend layout: river, bridge, fields, mill, cottages, paths, woods, rocks, named regions |
| `pathfinding.ts` | A* (8 directions, no corner cutting, paths cheaper) and reachability flood fill                    |
| `world.ts`       | `createWorld(seed)`: terrain, berry roles, patches, villagers (Mira is id 0)                       |
| `villager.ts`    | Needs, perception and memory, utility scores, rule-based foraging, movement, claims                |
| `food.ts`        | Regrowth (with drought multipliers by role), the effect of eating, food counts                     |
| `commands.ts`    | Tick-stamped world commands (food drops, weather), placement rules, replay                         |
| `step.ts`        | One fixed tick: weather → regrowth → needs → decisions → movement → claims → timers                |
| `stats.ts`       | HUD numbers, read straight from the world                                                          |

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
- **The selected villager** gets a full detail record in every snapshot (needs, task, remaining route, scores, memory, events). Everyone else is just `x, z, activity`.
- **World commands** go through `sendWorldCommand`, which resolves with the worker's result, so rejected placements can show their reason.

## Scene notes

- Everything repeated is instanced: cottages are 5 draw calls, villagers 5, trees and rocks a handful.
- Drought visuals (ground, wheat, canopies, hills, water level) read `frames.droughtLevel`, which eases in the engine. They never use their own timer.
- drei `<Html>` labels create their own React root. Unmounting one mid-render races with React and crashed in production, so labels are **always mounted and hidden** instead of conditionally rendered.
- Decoration (tree placement, colour variation, river flecks) uses its own `decor/*` random streams, so it never shifts the simulation.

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

`src/sim/rng.ts` provides sfc32 streams with plain-object state. Derive independent streams by name with `deriveRng(seed, 'stream-name')`. World generation uses `world-gen`, and each villager has `agent/<id>`. Adding draws to one stream never shifts another, so tuning one system doesn't reshuffle the rest of the world.

## Timing

- Fixed step: `TICKS_PER_SECOND = 10`. A day is 60 ticks (6 s at 1×).
- The worker wakes every 100 ms of wall-clock time and runs `elapsed × 10 × speed` ticks, capped at 250 ms of catch-up. Speed changes throughput, never the step.
- Hidden tabs pause the worker. There is no offline progress.
