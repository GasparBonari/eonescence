# Roadmap

What is built and what is left. For the reasons behind each feature see [BRIEF.md](BRIEF.md); for the session-by-session log see [PROGRESS.md](PROGRESS.md); for measured results see [reports/](reports/).

✅ done · ⬜ not started · ⏸ waiting on a decision

## Milestones (the MVP)

All four milestones from the brief are done.

| #   | Milestone          | Status | What it delivered                                                                                                                                                 |
| --- | ------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A playable village | ✅     | Riverbend with 50 villagers, two berries, a bridge and hunger. Weather tools, food drops, pause, speed, selection and Follow.                                     |
| 2   | Visible learning   | ✅     | A learning table for each villager, the Inspect panel with decisions and event history, and a learning vs random comparison over 20 seeds.                        |
| 3   | A reason to replay | ✅     | The Long Dry challenge, same-seed retry, autosave in the browser, the side-by-side drought experiment and the balance runner.                                     |
| 4   | Portfolio release  | ✅     | The How it learns panel, lighting and animation polish, accessibility, phone controls, error screens, the benchmark and the deployment guide (nothing published). |

## Expansions (brief section 6)

| Feature                | Status | Notes                                                                                                                                                          |
| ---------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Social learning        | ✅     | Sandbox option, off by default. Villagers learn faster with it but survive The Long Dry's weather worse. See section 4 of the learning comparison report.      |
| Create a villager      | ✅     | Sandbox: name a villager and set curiosity, stamina and sociability, each scaling one real rule. Up to 5 per world. How traits change outcomes isn't measured. |
| Life stories           | ⬜     | Favourites, relationships and family trees built from recorded events.                                                                                         |
| Evolution              | ⬜     | Births, inherited traits and mutation, kept separate from learned experience.                                                                                  |
| Social experiments     | ⬜     | Compare sharing rules, cooperation and trade across repeated seeds.                                                                                            |
| Time travel            | ⬜     | Restore a snapshot, replay commands to a chosen tick and branch into another future.                                                                           |
| Sharing and challenges | ⬜     | Export worlds, more survival scenarios and local achievements. Seed links (`?seed=`) already work.                                                             |

## Release work still open

| Item               | Status | Notes                                                                                                                                |
| ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| CC0 asset kits     | ⏸      | Buildings, trees and characters are still procedural stand-ins. Waiting on how to download the kits; the components can take models. |
| Publish the site   | ⏸      | Your decision. Steps for free static hosting are in [DEPLOYMENT.md](DEPLOYMENT.md).                                                  |
| Test other devices | ⬜     | Only this laptop (Chrome, Iris Xe) has been measured. Phones, other GPUs, Firefox and Safari are untested.                           |

## Known issues

- The production bundle is over 500 kB, almost all Three.js. It loads quickly locally, so it isn't split.
- Chart tick labels are small on phones (about 7.5 px).
- With social learning on, villagers notice only illness, never a good meal, which makes them over-avoid the hardy berry. Noticing good meals too is a possible follow-up.
