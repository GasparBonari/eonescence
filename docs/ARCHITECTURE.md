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
- **React state** holds only slow-changing UI data (roster, selection, pause, speed, tick). Per-frame positions never go through React.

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
