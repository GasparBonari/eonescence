# 3D models

Low-poly models by **Quaternius** (quaternius.com), released under **CC0 1.0** (public domain, https://creativecommons.org/publicdomain/zero/1.0/). Credit is not required; it is given gladly.

Downloaded on 2026-12-20 from Poly Pizza, where Quaternius publishes them with the CC0 1.0 licence shown on each model's page. Prepared with gltf-transform for this project: normals, texture coordinates, textures and animations removed (the scene uses flat shading and its own colours), then pruned, deduplicated, welded and quantized. The trees and the wheat were also simplified with meshoptimizer to about a third of their triangles. Recolouring happens in the scene.

| File                 | Model on Poly Pizza                                                                         | Licence |
| -------------------- | ------------------------------------------------------------------------------------------- | ------- |
| `cottage-a.glb`      | [House](https://poly.pizza/m/oJJIRwv6Bo) by Quaternius                                      | CC0 1.0 |
| `cottage-b.glb`      | [House](https://poly.pizza/m/nihGGju7DW) by Quaternius                                      | CC0 1.0 |
| `cottage-c.glb`      | [House](https://poly.pizza/m/RSwoYSLblu) by Quaternius                                      | CC0 1.0 |
| `cottage-d.glb`      | [House](https://poly.pizza/m/vZ1CLbWmSx) by Quaternius                                      | CC0 1.0 |
| `mill.glb`           | [Mill](https://poly.pizza/m/89dsFYAoX1) by Quaternius                                       | CC0 1.0 |
| `granary.glb`        | [Hut](https://poly.pizza/m/4MJWbyd6vw) by Quaternius                                        | CC0 1.0 |
| `tree-a.glb`         | [Tree](https://poly.pizza/m/9nvGuZlbpE) by Quaternius                                       | CC0 1.0 |
| `tree-b.glb`         | [Tree](https://poly.pizza/m/8qABc2Nslz) by Quaternius                                       | CC0 1.0 |
| `pine.glb`           | [Pine Tree](https://poly.pizza/m/gX8WmgkeEm) by Quaternius                                  | CC0 1.0 |
| `birch.glb`          | [Birch Tree](https://poly.pizza/m/k6cozoNfLH) by Quaternius                                 | CC0 1.0 |
| `rock-a.glb`         | [Rock](https://poly.pizza/m/RtLRqYjfMs) by Quaternius                                       | CC0 1.0 |
| `rock-b.glb`         | [Rock](https://poly.pizza/m/JmFMh7ztL9) by Quaternius                                       | CC0 1.0 |
| `rock-c.glb`         | [Rocks](https://poly.pizza/m/Gl3pcrdnpW) by Quaternius                                      | CC0 1.0 |
| `bush.glb`           | [Bush](https://poly.pizza/m/92EytlU1El) by Quaternius                                       | CC0 1.0 |
| `wheat.glb`          | [Wheat](https://poly.pizza/m/lPspzfC8Pu) by Quaternius                                      | CC0 1.0 |
| `fence.glb`          | [Fence](https://poly.pizza/m/r0n40F7FKx) by Quaternius                                      | CC0 1.0 |
| `crate.glb`          | [Crate](https://poly.pizza/m/NlXe0ZJGUd) by Quaternius                                      | CC0 1.0 |
| `log.glb`            | [Wood Log](https://poly.pizza/m/L4E32Wee6C) by Quaternius                                   | CC0 1.0 |
| `sack.glb`           | [Bag](https://poly.pizza/m/VRfAODZ0Xk) by Quaternius                                        | CC0 1.0 |
| `villager-man.glb`   | [Man](https://poly.pizza/m/HMnuH5geEG) by Quaternius (Animated Men and Women pack)          | CC0 1.0 |
| `villager-woman.glb` | [Woman Casual](https://poly.pizza/m/jpKRgGDxhk) by Quaternius (Animated Men and Women pack) | CC0 1.0 |

The two villager models keep their skeleton and five of their animations (Walk, Idle, Sitting, Death, SwordSlash); the other animations, normals and texture coordinates were removed, the animations resampled, and the meshes simplified to about 0.9k and 1.1k triangles. The scene samples the animations into vertex animation textures when it loads (src/scene/characters.ts), and bends the arms and the carried body into our own carrying poses (src/scene/carrying.ts).
