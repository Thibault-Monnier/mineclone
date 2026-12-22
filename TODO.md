# TODO

## Performance: reach 4× chunk generation speedup (`< 296 ms` for 49 chunks)

Baseline: `1185.5 ms` (`24.2 ms/chunk`). Current: `490.0 ms` (`10.0 ms/chunk`, **2.42×** faster in `tests/performance.test.ts`).

Remaining high-leverage optimizations:
- [ ] Replace `initChunkLighting`'s full-column scan (~`175 ms`) with an inline `heightMap` + a top-down pass that skips/fills empty subchunks above `maxH` in bulk.
- [ ] Use precomputed `Uint8Array(BlockId)` lookup tables for `lightOpacity` and `lightEmission` instead of calling `getBlockDef(id)` inside tight lighting loops.
- [ ] Consider evaluating `skyLight` and `blockLight` lazily for unviewed underground sections.
