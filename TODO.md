# TODO

The following work was explicitly recorded as deferred in session notes dated 2026-12-22 and has now been reviewed against the current codebase.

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

- [x] Guard the `R`-key container action in `UIManager`.
- [x] Fix furnace and crafting shift-click `quickTargets`.
- [x] Validate furnace input items.
- [x] Clamp tooltips and prevent stale tooltip content after rebuilds.
- [x] Complete creative-inventory scrolling, right-click behavior, 1–9 number-key selection, and the survival tab.
- [x] Add an SFX slider and persist options in `localStorage`.
- [x] Reduce per-frame DOM updates.
- [x] Improve `ItemIconRenderer` for non-cube shapes and distinct meat/dust silhouettes.

## Deferred systems

- Offhand support.
- Drag-splitting inventory stacks.
- Advancements and statistics.
- A keybind menu.
- Baby mobs, Nether mobs, and XP orbs.

## Performance: reach 4× chunk generation speedup (`< 296 ms` for 49 chunks)

Baseline: `1185.5 ms` (`24.2 ms/chunk`). Current: `490.0 ms` (`10.0 ms/chunk`, **2.42×** faster in `tests/performance.test.ts`).

Remaining high-leverage optimizations:
- [ ] Replace `initChunkLighting`'s full-column scan (~`175 ms`) with an inline `heightMap` + a top-down pass that skips/fills empty subchunks above `maxH` in bulk.
- [ ] Use precomputed `Uint8Array(BlockId)` lookup tables for `lightOpacity` and `lightEmission` instead of calling `getBlockDef(id)` inside tight lighting loops.
- [ ] Consider evaluating `skyLight` and `blockLight` lazily for unviewed underground sections.

## Java Edition fidelity audit (2026-12-23)

These are code-review findings, not fixes. Resolve version-sensitive items against an explicit Java Edition target version.

### Gameplay mismatches

- [ ] Preserve the eight-day moon cycle across world-time rollover. `World.tick` wraps `timeOfDayTicks` after 2,400,000 ticks (100 days), but `SkyRenderer` derives the moon phase from the day count; because 100 is not divisible by 8, the phase jumps at rollover.
- [ ] Match or expose Java's random tick speed. `World.tick` samples 2 positions per non-empty 16³ subchunk per tick, versus Java's default of 3; this changes crop, grass, sapling, and leaf update rates.
- [ ] Match Java fluid update timing. `tickFluidAt` schedules water after 4 ticks, Overworld lava after 16, and Nether lava after 6; Java's corresponding rates are 5, 30, and 10 ticks per block.
- [ ] Match Java's weather timers/state model. `World.tick` uses one weather state/timer: clear intervals are 12,000–29,999 ticks and rain/thunder intervals 3,600–9,599 ticks, unlike Java's 12,000–180,000 clear, 12,000–24,000 rain, and separate 3,600–15,600 thunder timers.
- [ ] Align natural mob spawning with Java's spawn cycle and category caps. The current loop makes one candidate attempt every 40 ticks and caps hostiles at 28 globally; Java performs spawning attempts each game tick and uses a monster cap of 70 scaled to eligible chunks.

### Version and compatibility decisions

- [ ] Choose a Java Edition target and align vertical limits and hostile spawn lighting. Blocks are restricted to Y=0–255 (`CHUNK_H = 256`); modern Java Overworld is Y=-64–319. Hostile spawning allows light up to 7, matching pre-1.18 behavior rather than the 1.18+ block-light-zero rule.
- [ ] Decide whether same-seed Java world parity is a requirement. `WorldGen` uses custom Simplex-style noise, `hashSeed`/`SeededRNG`, and hand-built terrain; structure candidates also use custom hashing/RNG, so Java spacing constants do not make terrain or placements seed-compatible. Add known Java seed/coordinate fixtures if parity is required.
- [ ] Add the End dimension and its portal/end-game progression, or explicitly scope it out; the world model currently supports only the Overworld and Nether.

Reference behavior: [Moon cycle](https://minecraft.wiki/w/Moon_cycle), [Tick](https://minecraft.wiki/w/Tick), [Fluid](https://minecraft.wiki/w/Fluid), [Weather](https://minecraft.wiki/w/Weather), [Mob spawning](https://minecraft.wiki/w/Mob_spawning), [World boundary](https://minecraft.wiki/w/World_boundary).
