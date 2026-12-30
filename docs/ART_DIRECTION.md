# Art direction

Three reference images define the look and layout. They are **concept targets, not screenshots**. If any appear in the README or portfolio, caption them as concept art, along with how they were made, so they aren't mistaken for the running app.

| Reference                                            | Screen                                               |
| ---------------------------------------------------- | ---------------------------------------------------- |
| [art/world-sandbox.jpg](art/world-sandbox.jpg)       | World (sandbox) view, tool bar and HUD               |
| [art/inspect-mira.jpg](art/inspect-mira.jpg)         | Inspect view with Mira selected                      |
| [art/experiment-split.jpg](art/experiment-split.jpg) | Experiment: normal rainfall vs drought, side by side |

## What to take from them

**Scene**

- Elevated three-quarter view (about 35–45° down), with the village filling the frame and a gentle fade into the distance. No visible map edge: frame the playable area with hills, cliffs and tree lines.
- Warm, low, golden-hour key light from one side, cool soft fill and visible but soft shadows. Saturated but not neon.
- Faceted, chunky shapes: round low-poly broadleaf trees, cone pines, big faceted grey boulders, thatched cottages with cream plaster and dark timber (villagers start in a camp of canvas tents and build the cottages on marked plots during a run), fenced wheat fields, a windmill, a wooden bridge, worn dirt paths, reeds and small flowers along the river.
- Villagers are small but readable: a distinct clothing colour and a hair colour each. No villager is singled out: a name tag appears on hover and stays on the selected or followed villager.
- Selection: mint ring at the feet, name tag above the head, and a mint dotted line along the route to the destination with a small marker at the end.

**Interface**

- Top bar: logo and wordmark on the left, **World · Inspect · Experiments** tabs centred with a mint underline on the active tab, then Day, a pause icon button and a speed dropdown on the right.
- Upper left: compact place card (“Riverbend”, people, food), with building progress and an alert for storms, cold and drought.
- Bottom centre: tool bar with icon and text label for Select, Add food, Drought and Rain. The active tool has a mint outline.
- Bottom right: “Compare worlds” opens Experiments.
- Right panel (Inspect): name, figure, what it mostly works at (with an icon), task and a mint **Follow** button that stay in place, then tabs with an icon above each label: Overview, Life, Family, Work, Why, Learned (brief revisions 35, 53 and 67).

**Interface colours** (sampled from the references)

| Token            | Value     | Use                                        |
| ---------------- | --------- | ------------------------------------------ |
| `--surface`      | `#1c2124` | Top bar, tool bar, cards (cool charcoal)   |
| `--surface-deep` | `#171b1a` | Side panel                                 |
| `--mint`         | `#80f6b2` | Primary buttons, active outlines, progress |
| `--mint-muted`   | `#63c39b` | Tab underline, selection ring              |
| `--text`         | `#f4efe6` | Warm white text                            |

**Landscape palette**: eyeballed starting values. Tune them against the references with side-by-side screenshots.

| Element          | Normal                              | Drought                    |
| ---------------- | ----------------------------------- | -------------------------- |
| Grass            | `#7fae45`                           | `#c99a5e` (ochre)          |
| Wheat            | `#e8b23a`                           | `#9c7a45` (brown, sparse)  |
| Thatch           | `#d9a441`                           | unchanged                  |
| River            | `#6fcfca` at the banks to `#2f8fb0` | cracked bed `#a07a55`      |
| Broadleaf canopy | `#8db53e`                           | `#a08a3a`, some trees bare |
| Path             | `#c9a77a`                           | unchanged                  |
| Stone            | `#9a9b97`                           | unchanged                  |
| Plaster / timber | `#efe3c8` / `#6b4a2e`               | unchanged                  |

## Drought must look like the experiment reference

These are renderer effects driven by the simulation's real weather and food state, never by a timer of their own:

- Grass and canopies shift from green to ochre as drought intensity rises.
- The river narrows, then gives way to a cracked dry bed. The bridge stays.
- Wheat fields turn brown and sparse. Berry bushes visibly show their remaining portions.
- Some trees lose their leaves after a sustained drought.
- Rain reverses all of it over about a day.

## Where the references would mislead, and what to do instead

The brief requires that the scene never shows mechanics that don't exist and never invents reasoning. The references show several things the simulation doesn't do yet.

| In the reference                                                    | Problem                                                                                                 | Do instead                                                                                                                                             |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Market stalls, chickens, waterfall, banner                          | Fine as scenery                                                                                         | Keep as static or decorative props                                                                                                                     |
| Villagers carrying crates and sacks, harvesting with scythes        | Implies hauling, trade and farming                                                                      | Animate only real activities: walk, forage (reach into a bush), eat, rest (sit), sick, dead. Add others when their mechanics exist.                    |
| Inspect “Next action: Gather berries 72%, Rest 19%, Fetch water 9%” | Reads as probabilities. Choices are scored and the best is taken, not sampled. Water doesn't exist yet. | Show utility scores as unitless bars with the chosen action marked. Hide Fetch water until thirst exists.                                              |
| Inspect panel has no learning                                       | The release priority is that visitors see what a villager **learned**                                   | Add a **Learned preferences** section: amber, violet and explore values per hunger band, the last update (old → new) and exploration when it happened. |
| “Age 24”                                                            | Nothing ages                                                                                            | Omit until a rule uses age                                                                                                                             |
| Painted portrait                                                    | Can't be generated for 50 seeded villagers, and wouldn't match the 3D figure                            | Live render of the villager's own 3D figure (head and shoulders)                                                                                       |
| “Recent memory: Found berries by the bridge”                        | Good, if generated from events                                                                          | Name map regions in the simulation (bridge, mill, fields, river bank, woods) so event text can say where                                               |
| Experiment timeline, Day 1 to Day 60, with a handle                 | A handle implies scrubbing (time travel is post-MVP)                                                    | A progress bar of days run, with no drag handle, until time travel exists                                                                              |
| Experiment counters only                                            | Totals hide _when_ things diverged                                                                      | Add a compact chart strip (population, food, hunger over time) under the split view                                                                    |

## How close can real-time 3D get?

The references have painterly lighting, ambient occlusion and detailed characters with faces. In the browser at 30 FPS on an Iris Xe laptop, a realistic target is:

- **Achievable:** the composition, palette, faceted shapes, warm key light with soft shadows, fog and depth fade, ACES tone mapping, vertex-colour ambient occlusion on props, drought colour transitions, chunky readable characters.
- **Costly; measure first:** screen-space ambient occlusion, bloom, depth of field and tilt-shift, more than one shadow-casting light.
- **Not realistic:** painted faces and fine clothing detail at this camera distance, per-blade grass and wheat. Use instanced clumps instead.

## Assets

Two routes, both allowed by the brief:

1. **Procedural meshes** written in code: zero licensing questions, small bundle, but more work for each building type and a simpler look.
2. **Free low-poly kits** (CC0 or similar) for cottages, mill, trees, rocks and rigged characters with walk animations: much closer to the references, faster. Every asset's source and licence goes in the README credits before it is committed.

A mix is likely: kits for buildings, trees and characters; procedural terrain, river, fields and drought effects.
