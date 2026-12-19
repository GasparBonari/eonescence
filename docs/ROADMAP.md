# Roadmap

What is built and what is left. For the reasons behind each feature see [BRIEF.md](BRIEF.md); for the session-by-session log see [PROGRESS.md](PROGRESS.md); for measured results see [reports/](reports/).

✅ done · 🟡 partly done · ⬜ not started · ⏸ waiting on a decision

## Milestones (the MVP)

All four milestones from the brief are done.

| #   | Milestone          | Status | What it delivered                                                                                                                                                 |
| --- | ------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A playable village | ✅     | Riverbend with 50 villagers, two berries, a bridge and hunger. Weather tools, food drops, pause, speed, selection and Follow.                                     |
| 2   | Visible learning   | ✅     | A learning table for each villager, the Inspect panel with decisions and event history, and a learning vs random comparison over 20 seeds.                        |
| 3   | A reason to replay | ✅     | The Long Dry challenge, same-seed retry, autosave in the browser, the side-by-side drought experiment and the balance runner.                                     |
| 4   | Portfolio release  | ✅     | The How it learns panel, lighting and animation polish, accessibility, phone controls, error screens, the benchmark and the deployment guide (nothing published). |

## Expansions (brief section 6)

| Feature                | Status | Notes                                                                                                                                                                                                                                                  |
| ---------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Social learning        | ✅     | Part of how villagers learn, in the sandbox and The Long Dry (no setting). Villagers learn from neighbours' good meals and illness alike. They learn faster, and survive about as well as without it. See section 4 of the learning comparison report. |
| Create a villager      | ✅     | Sandbox: name a villager and set curiosity, stamina and sociability, each scaling one real rule. Up to 5 per world. How traits change outcomes isn't measured.                                                                                         |
| Life stories           | ⬜     | Favourites, relationships and family trees built from recorded events.                                                                                                                                                                                 |
| Evolution              | ⬜     | Births, inherited traits and mutation, kept separate from learned experience.                                                                                                                                                                          |
| Social experiments     | ⬜     | Compare sharing rules, cooperation and trade across repeated seeds.                                                                                                                                                                                    |
| Time travel            | ⬜     | Restore a snapshot, replay commands to a chosen tick and branch into another future.                                                                                                                                                                   |
| Sharing and challenges | ⬜     | Export worlds, more survival scenarios and local achievements. Seed links (`?seed=`) already work.                                                                                                                                                     |

## Product direction

Goals for where the project goes next. Each one says what exists today and what the next step would be. Anything new a villager does must still come from real rules, never scripted show.

| Goal                              | Status | Where it stands                                                                                                                          | Next step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Follow any villager               | ✅     | No protagonist. Names show on hover and stay on the selected or followed villager. Meet a villager picks a random living one each time.  | –                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Your own character                | 🟡     | Create a villager adds a named villager with chosen traits, then selects and follows it. Up to 5 per world.                              | Choose how it looks, a button to jump back to it, and keep your character between worlds (saved in the browser).                                                                                                                                                                                                                                                                                                                                                                                    |
| Different personalities           | 🟡     | Every villager has curiosity, stamina and sociability, but generated villagers only differ in curiosity.                                 | Give every generated villager varied traits, and add traits for habits such as resting a lot or wandering, each changing a real rule (for example, the energy level at which it chooses to rest). This changes the balance, so rerun `compare` and `balance`.                                                                                                                                                                                                                                       |
| Smarter learning (neural network) | ⬜     | Each villager learns from a table of 6 numbers (hunger band × amber, violet, explore). It only sees how hungry it is.                    | A small neural network per villager, written in plain TypeScript in the engine, learning from more inputs: distance to food, weather, health, what neighbours did. It must stay deterministic (seeded starting weights; activations such as ReLU, since the engine forbids `exp`), free and fast for 50 villagers. Keep the table learner, measure both with `compare`, and switch only if villagers become visibly more interesting. The panel must still explain each decision from real numbers. |
| Materials and building            | ⬜     | Nothing yet. Villagers only gather berries.                                                                                              | Design first, as a brief revision: which materials (wood, stone), what can be built (food stores that last through a drought, shelters, a second bridge), whether building is learned or rule-based, and how it ties into the drought dilemma.                                                                                                                                                                                                                                                      |
| Better 3D models                  | ⏸      | Buildings, trees and villagers are procedural stand-ins. The components can take models.                                                 | CC0 kits for buildings, trees and characters (waiting on how to download them), then animations for new activities such as carrying and building.                                                                                                                                                                                                                                                                                                                                                   |
| Clean, clear interface            | 🟡     | The villager panel was redesigned to read as a story, with learning shown as a sentence and bars. The rest has grown feature by feature. | A usability pass with fresh eyes: the first visit, fewer controls on screen at once, consistent wording. For Compare worlds: choose what to compare, make clear what differs between A and B, and add a plain-language summary built from the real numbers (for example "B had 9 fewer people by day 60").                                                                                                                                                                                          |
| Reasons to come back              | ⬜     | The Long Dry, same-seed retry and autosave.                                                                                              | Pick from the ideas below and build the strongest one or two.                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Ideas for reasons to come back** (none decided yet). The site has no backend and costs nothing to run, so no accounts or online leaderboards:

- **World of the day:** a seed computed from today's date in the browser, the same for everyone, with a Long Dry run on it.
- **Personal bests and achievements**, saved in the browser.
- **More scenarios** besides The Long Dry, such as a flood, a cold winter or newcomers arriving.
- **A village that grows** over many sessions (building, evolution), so there is progress to come back to. No progress while the page is closed.
- **Your villager's diary:** what your character did, learned and survived, from its recorded events.
- **Share a link** to a world with your villagers and interventions, so a friend can watch the same run.

## Release work still open

| Item               | Status | Notes                                                                                                      |
| ------------------ | ------ | ---------------------------------------------------------------------------------------------------------- |
| Publish the site   | ⏸      | Your decision. Steps for free static hosting are in [DEPLOYMENT.md](DEPLOYMENT.md).                        |
| Test other devices | ⬜     | Only this laptop (Chrome, Iris Xe) has been measured. Phones, other GPUs, Firefox and Safari are untested. |

## Known issues

- The production bundle is over 500 kB, almost all Three.js. It loads quickly locally, so it isn't split.
- Chart tick labels are small on phones (about 7.5 px).
- In The Long Dry's weather, learning villagers now survive about as well as random choosers (32.7 against 33.0), not better. Drought deaths are mostly a shortage of food: even if every villager ate the hardy berry whenever it could, about 34 of 50 survive. Learning can't beat that; food drops, rain and future building can.
