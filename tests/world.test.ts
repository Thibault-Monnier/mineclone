import { describe, expect, it } from 'vitest';
import { BlockId, getBlockSelectionBoxes } from '../src/registry/blocks';
import { Chunk, SerializedChunk, SubChunk, deserializeChunk, serializeChunk } from '../src/world/Chunk';
import { WorldGenerator } from '../src/world/WorldGen';
import { World } from '../src/engine/World';
import { Player } from '../src/engine/Player';
import { raycastBlocks } from '../src/engine/Raycast';
import { initChunkLighting, updateLightForBlockChange } from '../src/world/Lighting';
import { buildSubChunkMesh } from '../src/render/ChunkMesher';

describe('Chunk, WorldGen & Lighting', () => {
  it('adopts transferred chunk buffers without copying their contents', () => {
    const biomes = new Uint8Array(256);
    biomes[0] = 7;
    const heightMap = new Uint16Array(256);
    heightMap[0] = 91;
    const chunk = new Chunk(0, 0, biomes, heightMap);
    expect(chunk.biomes).toBe(biomes);
    expect(chunk.heightMap).toBe(heightMap);
    expect(chunk.getBiome(0, 0)).toBe(7);
    expect(chunk.getHeight(0, 0)).toBe(91);

    const blocks = new Uint16Array(4096);
    const meta = new Uint8Array(4096);
    const light = new Uint8Array(4096);
    blocks[0] = BlockId.Stone;
    const section = new SubChunk(0, blocks, meta, light);
    expect(section.blocks).toBe(blocks);
    expect(section.meta).toBe(meta);
    expect(section.light).toBe(light);
    expect(section.getBlock(0, 0, 0)).toBe(BlockId.Stone);
  });

  it('caches collision boxes and respects button attachment metadata for selection', () => {
    const floorBoxes = getBlockSelectionBoxes(BlockId.StoneButton, 0);
    expect(getBlockSelectionBoxes(BlockId.StoneButton, 0)).toBe(floorBoxes);
    expect(floorBoxes[0].maxY).toBe(0.125);
    expect(getBlockSelectionBoxes(BlockId.StoneButton, 4)[0].maxY).toBe(0.0625);
    expect(getBlockSelectionBoxes(BlockId.StoneButton, 1)[0].minZ).toBe(0.875);
    expect(getBlockSelectionBoxes(BlockId.RedstoneTorch, 0)[0]).not.toEqual(
      getBlockSelectionBoxes(BlockId.RedstoneTorch, 1)[0]
    );
  });

  it('culls hidden partial-block faces and applies ambient occlusion', () => {
    const world = new World('partial-mesh-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(8, 70, 8, BlockId.OakSlab);
    const chunk = world.getChunk(0, 0)!;
    const slabOnly = buildSubChunkMesh(world, chunk, 4).opaque;

    world.setBlock(9, 70, 8, BlockId.Stone);
    const adjacent = buildSubChunkMesh(world, chunk, 4).opaque;

    expect(adjacent.length).toBeLessThan(slabOnly.length + 6 * 12);
    expect(adjacent.length).toBeGreaterThan(0);
    world.dispose();
  });

  it('uses partial opacity for height maps and computes skylight top-down', () => {
    const chunk = new Chunk(0, 0);
    chunk.setBlock(0, 10, 0, BlockId.Stone);
    chunk.setBlock(0, 11, 0, BlockId.OakLeaves);
    chunk.setBlock(1, 10, 0, BlockId.Stone);
    chunk.setBlock(1, 200, 0, BlockId.OakLeaves);

    initChunkLighting(chunk, 'overworld');

    expect(chunk.getHeight(0, 0)).toBe(12);
    expect(chunk.getSkyLight(0, 12, 0)).toBe(15);
    expect(chunk.getSkyLight(0, 11, 0)).toBe(14);
    expect(chunk.getSkyLight(0, 10, 0)).toBe(0);
    expect(chunk.getHeight(1, 0)).toBe(201);
    expect(chunk.getSkyLight(1, 180, 0)).toBe(14);
  });

  it('initializes skylight above an empty chunk without allocating sections', () => {
    const chunk = new Chunk(0, 0);

    initChunkLighting(chunk, 'overworld');

    expect(chunk.getHeight(8, 8)).toBe(0);
    expect(chunk.getSkyLight(8, 255, 8)).toBe(15);
    expect(chunk.subChunks.every((section) => section === null)).toBe(true);
  });

  it('updates block light when redstone ore metadata activates or deactivates it', () => {
    const world = new World('redstone-ore-light-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(8, 70, 8, BlockId.RedstoneOre, 0);
    expect(world.getBlockLight(8, 70, 8)).toBe(0);

    world.setMeta(8, 70, 8, 4);
    updateLightForBlockChange(world, 8, 70, 8, BlockId.RedstoneOre, BlockId.RedstoneOre, 'overworld', 0, 4);
    expect(world.getBlockLight(8, 70, 8)).toBe(9);
    expect(world.getBlockLight(9, 70, 8)).toBeGreaterThan(0);

    world.setMeta(8, 70, 8, 0);
    updateLightForBlockChange(world, 8, 70, 8, BlockId.RedstoneOre, BlockId.RedstoneOre, 'overworld', 4, 0);
    expect(world.getBlockLight(8, 70, 8)).toBe(0);
    expect(world.getBlockLight(9, 70, 8)).toBe(0);
    world.dispose();
  });

  it('round-trips chunk RLE serialization including block entities and dimension', () => {
    const chunk = new Chunk(3, -2);
    chunk.setBlock(1, 64, 2, BlockId.Stone, 0);
    chunk.setBlock(5, 70, 6, BlockId.Chest, 2);
    chunk.blockEntities.set('53,70,-26', {
      type: 'chest',
      state: { slots: [{ id: BlockId.DiamondBlock, count: 4 }, ...new Array(26).fill(null)] },
    });
    chunk.recomputeHeightMap();

    const ser = serializeChunk(chunk, 'nether');
    const restored = deserializeChunk(ser);

    expect(restored.cx).toBe(3);
    expect(restored.cz).toBe(-2);
    expect(restored.getBlock(1, 64, 2)).toBe(BlockId.Stone);
    expect(restored.getBlock(5, 70, 6)).toBe(BlockId.Chest);
    expect(restored.getHeight(1, 2)).toBe(65);
    expect(restored.blockEntities.get('53,70,-26')?.type).toBe('chest');
    expect(restored.dimension).toBe('nether');
    expect(restored.getSkyLight(1, 100, 2)).toBe(0);
    expect(restored.lit).toBe(true);
  });

  it('saves modified chunks before streaming them out and restores them in the same dimension', () => {
    const world = new World('stream-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(8, 70, 8, BlockId.DiamondBlock);
    const savedChunks = new Map<string, SerializedChunk>();

    world.streamChunksAround(100, 100, 0, savedChunks, 0);

    expect(world.getChunk(0, 0)).toBeUndefined();
    expect(savedChunks.get('overworld:0,0')?.dimension).toBe('overworld');

    const restoredWorld = new World('stream-test', 'superflat', false);
    restoredWorld.ensureAreaLoadedSync(0, 0, 0, savedChunks);
    expect(restoredWorld.getBlock(8, 70, 8)).toBe(BlockId.DiamondBlock);
    restoredWorld.dispose();
    world.dispose();
  });

  it('round-trips dimensioned entities and simulation state', () => {
    const world = new World('state-test', 'superflat', false);
    world.dimension = 'nether';
    world.tickCount = 83;
    world.weatherTimer = 427;
    world.scheduleBlockTick(2, 60, 2, 8, 'fluid');
    world.activeFurnaces.add('nether:3,61,3');
    world.spawnDroppedItem(2.5, 61, 2.5, { id: BlockId.DiamondBlock, count: 2 });
    const mob = world.spawnMob('sheep', 3.5, 61, 3.5);
    mob.health = 7;
    mob.sheared = true;

    const restoredWorld = new World('state-test', 'superflat', false);
    restoredWorld.dimension = 'nether';
    restoredWorld.importState(world.exportState());

    expect(restoredWorld.tickCount).toBe(83);
    expect(restoredWorld.weatherTimer).toBe(427);
    expect(restoredWorld.scheduledTicks[0]).toMatchObject({ dimension: 'nether', kind: 'fluid' });
    expect(restoredWorld.activeFurnaces.has('nether:3,61,3')).toBe(true);
    expect(restoredWorld.entities).toHaveLength(2);
    expect(restoredWorld.entities[0].dimension).toBe('nether');
    expect(restoredWorld.entities[1]).toMatchObject({ kind: 'sheep', health: 7, sheared: true });

    const loadedSheep = restoredWorld.entities[1];
    restoredWorld.dimension = 'overworld';
    restoredWorld.tick(new Player());
    expect(loadedSheep.ageTicks).toBe(0);
    expect(restoredWorld.entities).toHaveLength(2);

    restoredWorld.dispose();
    world.dispose();
  });

  it('applies redstone and support reactions through World.setBlock', () => {
    const world = new World('block-reactions-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(0, 64, 0, BlockId.RedstoneLamp);
    world.setBlock(1, 64, 0, BlockId.RedstoneBlock);
    expect(world.getBlock(0, 64, 0)).toBe(BlockId.RedstoneLampOn);

    world.setBlock(1, 64, 0, BlockId.Air);
    expect(world.getBlock(0, 64, 0)).toBe(BlockId.RedstoneLamp);

    world.setBlock(5, 64, 5, BlockId.Stone);
    world.setBlock(5, 65, 5, BlockId.RedstoneDust);
    world.setBlock(5, 64, 5, BlockId.Air);
    expect(world.getBlock(5, 65, 5)).toBe(BlockId.Air);
    expect(world.entities).toHaveLength(1);

    world.dispose();
  });

  it('generates deterministic Overworld, Superflat, and Nether chunks', () => {
    const g1 = new WorldGenerator('seed-123', 'default');
    const g2 = new WorldGenerator('seed-123', 'default');
    const c1 = g1.generateChunk(0, 0, 'overworld');
    const c2 = g2.generateChunk(0, 0, 'overworld');
    expect(c1.getBlock(8, 0, 8)).toBe(BlockId.Bedrock);
    expect(c1.getHeight(8, 8)).toBe(c2.getHeight(8, 8));
    expect(c1.getBlock(8, 60, 8)).toBe(c2.getBlock(8, 60, 8));

    const flat = new WorldGenerator('flat', 'superflat').generateChunk(0, 0, 'overworld');
    expect(flat.getBlock(0, 0, 0)).toBe(BlockId.Bedrock);
    expect(flat.getBlock(0, 63, 0)).toBe(BlockId.GrassBlock);
    expect(flat.getBlock(0, 64, 0)).toBe(BlockId.Air);

    const nether = g1.generateChunk(0, 0, 'nether');
    expect(nether.getBlock(4, 0, 4)).toBe(BlockId.Bedrock);
    expect(nether.getBlock(4, 127, 4)).toBe(BlockId.Bedrock);
  });

  it('propagates and removes block light incrementally', () => {
    const world = new World('light-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 1);

    // Build dark enclosed room at y=65..67
    for (let x = 2; x <= 6; x++) {
      for (let z = 2; z <= 6; z++) {
        world.setBlock(x, 68, z, BlockId.Stone);
      }
    }
    world.setBlock(4, 65, 4, BlockId.Torch, 0);
    expect(world.getBlockLight(4, 65, 4)).toBe(14);
    expect(world.getBlockLight(5, 65, 4)).toBe(13);

    world.setBlock(4, 65, 4, BlockId.Air, 0);
    expect(world.getBlockLight(4, 65, 4)).toBe(0);
    expect(world.getBlockLight(5, 65, 4)).toBe(0);
    world.dispose();
  });

  it('raycasts blocks and slabs accurately', () => {
    const world = new World('ray-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(8, 65, 5, BlockId.Cobblestone, 0);

    const hit = raycastBlocks(world, 8.5, 65.5, 8.5, 0, 0, 5.0);
    expect(hit).not.toBeNull();
    expect(hit!.wx).toBe(8);
    expect(hit!.wy).toBe(65);
    expect(hit!.wz).toBe(5);
    expect(hit!.normal).toEqual([0, 0, 1]);
    world.dispose();
  });
});
