# TODO

The following work was explicitly recorded as deferred in session notes dated 2026-12-22. It has not been revalidated against the current codebase.

## Rendering and camera

- Polish moon phase math in `src/render/Shaders.ts`.
- Review `Camera.ts` eye-height and near-plane clipping.

## Gameplay and world interactions

- Add a synchronous save path for `beforeunload`.
- Support continuous right-click placement.
- Use ray–AABB hit detection for melee attacks.
- Add line-of-sight checks for shearing and breeding.
- Reuse `tempAtlas` rather than rebuilding it unnecessarily.
- Implement the currently no-op `handleResize` behavior.
- Keep `tpsCounter` behavior correct while paused.
- Make `/clear` clear armor and accept the `minecraft:` prefix for `/give`.
- Check replaceability before placing doors and beds.

## UI, inventory, and audio

- Guard the `R`-key container action in `UIManager`.
- Fix furnace and crafting shift-click `quickTargets`.
- Validate furnace input items.
- Clamp tooltips and prevent stale tooltip content after rebuilds.
- Complete creative-inventory scrolling, right-click behavior, 1–9 number-key selection, and the survival tab.
- Add an SFX slider and persist options in `localStorage`.
- Reduce per-frame DOM updates.
- Improve `ItemIconRenderer` for non-cube shapes and distinct meat/dust silhouettes.

## Deferred systems

- Offhand support.
- Drag-splitting inventory stacks.
- Advancements and statistics.
- A keybind menu.
- Baby mobs, Nether mobs, and XP orbs.

## Recently completed

- Restore pointer-lock recovery after Escape resumes gameplay, including a movement-key retry when the browser denies the initial request.

## Verification

- Investigate the recorded mesh fingerprint mismatch in `tests/performance.test.ts:117` before updating its golden: expected `2545929097`, received `10101641`; the recorded world fingerprint matched `4279323727`. Update the golden only if the output change is intentional and reviewed.
- Rerun the full test suite after resolving the benchmark mismatch.

## Performance: reach 4× chunk generation speedup (`< 296 ms` for 49 chunks)

Baseline: `1185.5 ms` (`24.2 ms/chunk`). Current: `490.0 ms` (`10.0 ms/chunk`, **2.42×** faster in `tests/performance.test.ts`).

Remaining high-leverage optimizations:
- [ ] Replace `initChunkLighting`'s full-column scan (~`175 ms`) with an inline `heightMap` + a top-down pass that skips/fills empty subchunks above `maxH` in bulk.
- [ ] Use precomputed `Uint8Array(BlockId)` lookup tables for `lightOpacity` and `lightEmission` instead of calling `getBlockDef(id)` inside tight lighting loops.
- [ ] Consider evaluating `skyLight` and `blockLight` lazily for unviewed underground sections.
