# MineClone project overview

## What this project is

MineClone is a browser-based voxel sandbox built with TypeScript and Vite. Its entry page mounts a canvas and UI root; the game uses WebGL2 rendering, a fixed-step simulation, procedural worlds, and IndexedDB saves.

## Repository map

| Path | Responsibility |
| --- | --- |
| `index.html` | Browser document, game canvas, UI mount point, and entry script. |
| `src/main.ts` | Validates the root DOM elements and starts `Game`. |
| `src/Game.ts` | Top-level orchestration: input and frame/tick loops, player/world lifecycle, UI callbacks, rendering, and save/load flows. |
| `src/engine/` | Core simulation: `World` manages chunks/entities/ticks, `Player` handles movement and status, `Raycast` targets blocks, and `BlockMechanics` implements interactions such as fluids, redstone, and portals. |
| `src/world/` | Chunk representation and serialization (`Chunk.ts`), terrain generation (`WorldGen.ts`), and lighting (`Lighting.ts`). |
| `src/registry/` | Data-driven block, item, biome, and crafting/smelting definitions and helpers. |
| `src/entities/` | Entity base classes and mob/entity behavior. |
| `src/render/` | WebGL renderer, shaders, chunk meshing, entity/particle rendering, and sky/weather. |
| `src/worker/` | Worker pool and worker entry point for asynchronous chunk generation. |
| `src/storage/` | IndexedDB world metadata, player state, and modified chunk persistence. |
| `src/ui/` | DOM-driven screens/HUD and item icon rendering. |
| `src/textures/`, `src/audio/`, `src/math/`, `src/styles/` | Texture atlas and IDs, sound playback, math/noise utilities, and application styles. |
| `tests/` | Vitest unit tests for math/noise, recipes/items, player/block mechanics, chunks/world generation/lighting, and raycasting; includes targeted worldgen fidelity tests and a deterministic render-distance-3 performance benchmark. |
| `vite.config.ts`, `vitest.config.ts`, `tsconfig.json` | Build/dev-server, test-runner, and TypeScript configuration. |
| `dist/` | Generated production build output. |
| `audit_findings.txt` | Historical AIR audit transcript with subagent reports and tool outputs; treat findings as leads until independently verified or fixed. |

## Collaboration and Git workflow

- Save completed work in focused Git commits. This repository may be edited by multiple agents in a shared working tree, so inspect `git status --short` before editing or committing and preserve unrelated or concurrent changes.
- Stage only the specific paths or hunks changed for the current task, review `git diff --cached`, and commit only work that has been reviewed. Do not use blanket staging or include another agent's unreviewed changes; reconcile shared-file edits instead of overwriting them.
- Keep this overview current alongside relevant project changes: update the repository map, runtime flows, features, known issues, roadmap, performance data, and verification instructions when they change. Base status and verification claims on current code or checks, and keep unverified audit findings identified as such.

## Important runtime flows

1. `src/main.ts` creates the `Game`; `Game` wires together the renderer, UI, sound, storage, player, and active `World`.
2. `World` obtains chunks from the synchronous generator or `WorkerPool`, simulates game systems, and marks chunk meshes dirty. `Game` asks the renderer to rebuild/upload dirty meshes.
3. World data is stored in IndexedDB by `WorldStorage`; `Game` serializes player state and modified chunks when saving and restores them on load.

## World generation

`src/world/WorldGen.ts` uses deterministic continentalness, erosion, ridged, and detail noise to shape broad Overworld landmasses, ocean shelves, hills, and mountains. Intersecting 3D noise fields carve tunnels and chambers; underground aquifer samples can fill some caves, and the existing biome surface rules add beaches, snow, and other top layers.

The Nether spans Y=0–127 with a lava basin, rough floor and ceiling, and five climate-selected biomes. Biome choice compares seeded temperature and humidity fields with Java Edition's Nether climate points: Wastes (0, 0, 0), Crimson Forest (0.4, 0, 0), Warped Forest (0, 0.5, 0.375), Soul Sand Valley (0, -0.5, 0), and Basalt Deltas (-0.5, 0, 0.175). Nylium, fungi, sprouts, basalt, blackstone, gravel, and glowstone vary by biome.

Deterministic candidate regions place villages and biome-specific landmarks (desert/jungle temples, igloos, swamp huts) in the Overworld, plus fortresses or bastions in the Nether. Candidate spacing is 32 chunks for Overworld landmarks and 27 chunks for Nether structures; placements are stable across chunk boundaries. Structure layouts and the terrain noise are simplified approximations, not Mojang's exact density splines, random-spread salts, or template data.

References: Minecraft Wiki [World generation](https://minecraft.wiki/w/World_generation), [Biome](https://minecraft.wiki/w/Biome), and [Structure set](https://minecraft.wiki/w/Structure_set).

## Current bugs found

These are source-confirmed failure paths; the existing automated suite does not exercise browser worker or IndexedDB failures.

| Priority | Finding | Evidence and impact |
| --- | --- | --- |
| High | Worker failures can leave chunk-generation promises pending forever. | `src/worker/WorkerPool.ts:43-45` only logs `error` events; it does not reject the pending jobs assigned to that worker. `src/engine/World.ts:477-492` clears a loading key only after the promise settles. A failed worker can therefore leave its chunks unloaded indefinitely, and the world-level catch cannot run until rejection. |
| High | IndexedDB failures can be reported as successful persistence or as missing worlds. | `src/storage/WorldStorage.ts:57-59, 71-73, 85-87` converts list/load failures into empty results and save failures into a warning while resolving normally. `src/Game.ts:312-314, 347-350` consequently cannot distinguish a failed load from an absent save, and save-and-quit can continue after a failed save. Delete failures are also only logged (`WorldStorage.ts:90-102`). |

The focused gameplay tests cover combat, survival, recipe allocation, and swimming/movement corrections below. Browser behavior remains outside the unit-test coverage.

## Recent gameplay and UI updates

- Melee weapons and tools use Minecraft-style attack damage and attack speeds to determine hit cadence; critical hits retain fractional damage.
- Natural health regeneration applies the Minecraft exhaustion cost, so healing consumes saturation/hunger as expected.
- Inventory/container screens use a clearer responsive panel layout with a close control, persistent keyboard hints, and visible keyboard focus while preserving the pixel-art palette.
- Inventory slots and creative item entries are keyboard-focusable; `1`–`9` swaps a focused inventory item with that hotbar slot, and recipe search/filter controls and entries are keyboard-operable.
- The recipe book reports craftability, supports search and a craftable-only filter, `Shift+Enter`/`Shift+R` batch crafting, and `R` to repeat the last selected recipe.
- HUD hotbar key labels and weapon combat stats remain visible, with small-screen layout adjustments.
- The survival inventory includes a pixel-art player preview with equipped armor; `F5` cycles first-person, rear third-person, and front third-person views, with the camera shortened to avoid nearby blocks.
- Ground movement distinguishes walking, sprinting, and sprint-jumping; `Control` or a seven-tick double-tap of `W` sprints. Underwater sprinting switches to a low swimming hitbox, follows look pitch, and uses `Space` to rise or `Shift` to descend.
- Block thumbnails tint foliage sides and use clearer isometric outlines; cobblestone and mossy cobblestone use a cleaner staggered pixel pattern.

Movement and swimming controls follow Mojang's published [Minecraft Controls](https://www.minecraft.net/en-us/article/minecraft-controls) and [Java snapshot 18w07a](https://www.minecraft.net/en-us/article/minecraft-snapshot-18w07a), which introduced sprinting underwater. Recipe-book and inventory controls follow those published controls and the keyboard navigation described in the official [Java Edition 26.4 Snapshot 9 notes](https://feedback.minecraft.net/hc/en-us/articles/50451805456525-Minecraft-Java-Edition-26-4-Snapshot-9).

## Roadmap

- Keep gameplay systems aligned with current Java Edition survival rules, including movement, tool combat cadence, and hunger/exhaustion values.
- Continue polishing the pixel-art HUD and menus for small screens and keyboard accessibility without changing the existing graphics style.
- Continue expanding deterministic, biome-appropriate world features while improving terrain and structure fidelity against Java Edition references.

## Performance

- `src/render/ChunkMesher.ts` uses direct chunk-local block/metadata/biome reads, caches neighborhood light and ambient-occlusion lookups, reuses AO scratch data, and reserves packed vertex capacity once per quad. Cross-chunk and out-of-height reads still use the world view.
- `src/engine/World.ts` builds dirty subchunk meshes one vertical layer per section at a time, retains partial buffers, and restarts a partial build when that section's revision changes. `src/world/Chunk.ts` tracks uploaded geometry so empty sections avoid no-op uploads while still clearing previously rendered meshes.
- `tests/performance.test.ts` benchmarks a 49-chunk render-distance-3 area with the runtime 5.5 ms flush budget, pins deterministic world/mesh fingerprints, compares incremental output with the one-shot mesher, and exercises mid-build edits and mesh clearing. Recent runs measured 2.3–3.2 seconds for generation, 4.5–6.8 seconds for incremental CPU meshing across 17–700+ flush calls, and 12–20 ms for the first flush; candidate collection and a single layer are indivisible and can exceed the target budget. Timings are hardware-dependent, and the benchmark does not measure WebGL frame rate.

## Testing and build

The project already uses **Vitest** (`vitest.config.ts`, `package.json`), which integrates with Vite and is not Jest. Replacing it with Jest is not justified as a speed improvement here; no benchmark indicates Jest would be faster, and Jest would add a separate transform/configuration path. Keep the existing runner unless a measured comparison shows a meaningful benefit.

- `npm test` — Vitest unit tests and the render-distance-3 benchmark.
- `npm run typecheck` — TypeScript check.
- `npm run build` — Vite production build.
- Latest verification: all 37 tests across 7 files passed; typecheck and production build passed.
