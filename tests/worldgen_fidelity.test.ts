import { describe, expect, it } from 'vitest';
import { BiomeId } from '../src/registry/biomes';
import { BlockId, getBlockDef } from '../src/registry/blocks';
import { NoiseSampler, SeededRNG, hashCoord2D } from '../src/math/noise';
import { TextureAtlas } from '../src/textures/TextureAtlas';
import { TexId } from '../src/textures/TexIds';
import { SEA_LEVEL, WorldGenerator } from '../src/world/WorldGen';
import { Chunk } from '../src/world/Chunk';

function containsBlock(chunk: ReturnType<WorldGenerator['generateChunk']>, ids: number[]): boolean {
  return chunk.subChunks.some((section) => section !== null && section.blocks.some((id) => ids.includes(id)));
}

describe('Minecraft-style world generation', () => {
  it('uses climate sampling to produce all five Nether biomes', () => {
    const generator = new WorldGenerator('nether-climate-test');
    const found = new Set<BiomeId>();

    for (let x = -1024; x <= 1024; x += 32) {
      for (let z = -1024; z <= 1024; z += 32) {
        found.add(generator.sampleNetherBiome(x, z));
      }
    }

    expect([...found].sort()).toEqual([
      BiomeId.NetherWastes,
      BiomeId.SoulSandValley,
      BiomeId.CrimsonForest,
      BiomeId.WarpedForest,
      BiomeId.BasaltDeltas,
    ].sort());
  });

  it('creates deep oceans and elevated mountain terrain from broad continental noise', () => {
    const generator = new WorldGenerator('continental-test');
    let minHeight = Infinity;
    let maxHeight = -Infinity;

    for (let x = -2048; x <= 2048; x += 64) {
      for (let z = -2048; z <= 2048; z += 64) {
        const height = generator.sampleOverworldColumn(x, z).height;
        minHeight = Math.min(minHeight, height);
        maxHeight = Math.max(maxHeight, height);
      }
    }

    expect(minHeight).toBeLessThan(50);
    expect(maxHeight).toBeGreaterThan(105);
  });

  it('creates clustered ore veins and keeps cave water below deterministic aquifer levels', () => {
    const seed = 'vein-aquifer-test';
    const generator = new WorldGenerator(seed);
    const riverNoise = new NoiseSampler(generator.seed + 606);
    const oreIds = new Set([
      BlockId.CoalOre,
      BlockId.IronOre,
      BlockId.CopperOre,
      BlockId.GoldOre,
      BlockId.RedstoneOre,
      BlockId.LapisOre,
      BlockId.DiamondOre,
    ]);
    const orePositions = new Map<number, Set<string>>();
    for (const id of oreIds) orePositions.set(id, new Set());

    for (let cx = -2; cx <= 2; cx++) {
      for (let cz = -2; cz <= 2; cz++) {
        const chunk = generator.generateChunk(cx, cz);
        for (let lz = 0; lz < 16; lz++) {
          for (let lx = 0; lx < 16; lx++) {
            const wx = cx * 16 + lx;
            const wz = cz * 16 + lz;
            const aquiferLevel = SEA_LEVEL - 6 + Math.round(riverNoise.noise2D(wx * 0.006, wz * 0.006) * 6);
            for (let y = 5; y < SEA_LEVEL - 6; y++) {
              const blockId = chunk.getBlock(lx, y, lz);
              if (blockId === BlockId.Water) expect(y).toBeLessThanOrEqual(aquiferLevel);
              if (oreIds.has(blockId)) orePositions.get(blockId)!.add(`${wx},${y},${wz}`);
            }
          }
        }
      }
    }

    for (const id of oreIds) {
      const positions = orePositions.get(id)!;
      expect(positions.size, `ore ${id} should generate`).toBeGreaterThan(0);
      expect([...positions].some((position) => {
        const [x, y, z] = position.split(',').map(Number);
        return [
          `${x + 1},${y},${z}`, `${x - 1},${y},${z}`,
          `${x},${y + 1},${z}`, `${x},${y - 1},${z}`,
          `${x},${y},${z + 1}`, `${x},${y},${z - 1}`,
        ].some((neighbor) => positions.has(neighbor));
      }), `ore ${id} should form a vein`).toBe(true);
    }
  });

  it('rejects tree placement over water and obstructed canopy space', () => {
    const generator = new WorldGenerator('tree-safety-test');
    let site: { x: number; z: number; height: number; biome: BiomeId } | undefined;
    for (let x = 0; x < 16 && !site; x++) {
      for (let z = 0; z < 16 && !site; z++) {
        const sample = generator.sampleOverworldColumn(x, z);
        if (
          sample.height > SEA_LEVEL &&
          [BiomeId.Plains, BiomeId.Forest, BiomeId.BirchForest, BiomeId.Taiga, BiomeId.Savanna, BiomeId.Jungle, BiomeId.Swamp].includes(sample.biome)
        ) {
          site = { x, z, height: sample.height, biome: sample.biome };
        }
      }
    }
    expect(site).toBeDefined();
    const placeTree = (generator as unknown as {
      placeTreeInChunk: (chunk: Chunk, wx: number, wy: number, wz: number, biome: BiomeId, rng: SeededRNG) => void;
    }).placeTreeInChunk.bind(generator);
    const containsTreeLog = (chunk: Chunk): boolean => {
      for (let y = site!.height + 1; y < Math.min(256, site!.height + 20); y++) {
        for (let z = 0; z < 16; z++) {
          for (let x = 0; x < 16; x++) {
            const id = chunk.getBlock(x, y, z);
            if ([BlockId.OakLog, BlockId.BirchLog, BlockId.SpruceLog, BlockId.JungleLog, BlockId.AcaciaLog].includes(id)) {
              return true;
            }
          }
        }
      }
      return false;
    };
    const blockedChunk = new Chunk(0, 0);
    blockedChunk.setBlock(site!.x, site!.height, site!.z, BlockId.GrassBlock);
    blockedChunk.setBlock(site!.x, site!.height + 1, site!.z, BlockId.Water);
    placeTree(blockedChunk, site!.x, site!.height + 1, site!.z, site!.biome, new SeededRNG(7));
    expect(containsTreeLog(blockedChunk)).toBe(false);

    const clearChunk = new Chunk(0, 0);
    clearChunk.setBlock(site!.x, site!.height, site!.z, BlockId.GrassBlock);
    placeTree(clearChunk, site!.x, site!.height + 1, site!.z, site!.biome, new SeededRNG(7));
    expect(containsTreeLog(clearChunk)).toBe(true);
  });

  it('places a fortress or bastion inside its deterministic Nether region', () => {
    const generator = new WorldGenerator('nether-structure-test');
    const placement = new SeededRNG(hashCoord2D(generator.seed + 19191, 0, 0));
    const cx = 4 + placement.nextInt(19);
    const cz = 4 + placement.nextInt(19);
    const chunk = generator.generateChunk(cx, cz, 'nether');

    expect(containsBlock(chunk, [BlockId.NetherBricks, BlockId.Blackstone])).toBe(true);
  });

  it('generates Nether gold and ancient debris as clustered ores with cave surfaces', () => {
    const generator = new WorldGenerator('nether-vein-test');
    const oreIds = new Set([BlockId.NetherQuartzOre, BlockId.NetherGoldOre, BlockId.AncientDebris]);
    const ores = new Map<number, Set<string>>();
    for (const id of oreIds) ores.set(id, new Set());
    let glowstoneCount = 0;
    let magmaCount = 0;
    let caveAirCount = 0;
    let ceilingAirCount = 0;

    for (let cx = -2; cx <= 2; cx++) {
      for (let cz = -2; cz <= 2; cz++) {
        const chunk = generator.generateChunk(cx, cz, 'nether');
        for (let y = 5; y < 123; y++) {
          for (let z = 0; z < 16; z++) {
            for (let x = 0; x < 16; x++) {
              const blockId = chunk.getBlock(x, y, z);
              const position = `${cx * 16 + x},${y},${cz * 16 + z}`;
              if (oreIds.has(blockId)) ores.get(blockId)!.add(position);
              if (blockId === BlockId.Glowstone) glowstoneCount++;
              if (blockId === BlockId.MagmaBlock) magmaCount++;
              if (y > 32 && y < 123 && blockId === BlockId.Air) {
                caveAirCount++;
                if (getBlockDef(chunk.getBlock(x, y + 1, z)).isSolid) ceilingAirCount++;
              }
            }
          }
        }
      }
    }

    for (const id of oreIds) {
      const positions = ores.get(id)!;
      expect(positions.size, `Nether ore ${id} should generate`).toBeGreaterThan(0);
      expect([...positions].some((position) => {
        const [x, y, z] = position.split(',').map(Number);
        return [
          `${x + 1},${y},${z}`, `${x - 1},${y},${z}`,
          `${x},${y + 1},${z}`, `${x},${y - 1},${z}`,
          `${x},${y},${z + 1}`, `${x},${y},${z - 1}`,
        ].some((neighbor) => positions.has(neighbor));
      }), `Nether ore ${id} should form a vein`).toBe(true);
    }
    expect(caveAirCount).toBeGreaterThan(0);
    expect(glowstoneCount, `cave air: ${caveAirCount}, ceiling air: ${ceilingAirCount}`).toBeGreaterThan(0);
    expect(magmaCount).toBeGreaterThan(0);
  });

  it('places an Overworld landmark at an eligible biome region candidate', () => {
    const generator = new WorldGenerator('overworld-structure-test');
    const eligibleBiomes = new Set([
      BiomeId.Plains,
      BiomeId.Forest,
      BiomeId.BirchForest,
      BiomeId.Taiga,
      BiomeId.SnowyPlains,
      BiomeId.Desert,
      BiomeId.Savanna,
      BiomeId.Jungle,
      BiomeId.Swamp,
    ]);
    let found = false;

    for (let regionZ = -4; regionZ <= 4 && !found; regionZ++) {
      for (let regionX = -4; regionX <= 4 && !found; regionX++) {
        const placement = new SeededRNG(hashCoord2D(generator.seed + 12121, regionX, regionZ));
        const cx = regionX * 32 + 5 + placement.nextInt(22);
        const cz = regionZ * 32 + 5 + placement.nextInt(22);
        const wx = cx * 16 + 6 + placement.nextInt(5);
        const wz = cz * 16 + 6 + placement.nextInt(5);
        const candidate = generator.sampleOverworldColumn(wx, wz);
        if (candidate.height < SEA_LEVEL + 1 || !eligibleBiomes.has(candidate.biome)) continue;

        const chunk = generator.generateChunk(cx, cz);
        found = containsBlock(chunk, [BlockId.OakDoor, BlockId.Chest, BlockId.CraftingTable]);
      }
    }

    expect(found).toBe(true);
  });

  it('registers textures and block definitions for the new Nether materials', () => {
    const atlas = new TextureAtlas();
    const blocks = [
      [BlockId.Basalt, TexId.Basalt],
      [BlockId.Basalt, TexId.BasaltTop],
      [BlockId.Blackstone, TexId.Blackstone],
      [BlockId.MagmaBlock, TexId.MagmaBlock],
      [BlockId.MagmaBlock, TexId.MagmaTop],
      [BlockId.MagmaBlock, TexId.MagmaBottom],
      [BlockId.NetherGoldOre, TexId.NetherGoldOre],
      [BlockId.AncientDebris, TexId.AncientDebris],
      [BlockId.CrimsonNylium, TexId.CrimsonNylium],
      [BlockId.CrimsonNylium, TexId.CrimsonNyliumSide],
      [BlockId.WarpedNylium, TexId.WarpedNylium],
      [BlockId.WarpedNylium, TexId.WarpedNyliumSide],
      [BlockId.CrimsonStem, TexId.CrimsonStemTop],
      [BlockId.WarpedStem, TexId.WarpedStemTop],
      [BlockId.CrimsonPlanks, TexId.CrimsonPlanks],
      [BlockId.WarpedPlanks, TexId.WarpedPlanks],
      [BlockId.CrimsonFungus, TexId.CrimsonFungus],
      [BlockId.WarpedFungus, TexId.WarpedFungus],
    ] as const;

    for (const [blockId, textureId] of blocks) {
      expect(getBlockDef(blockId).key).not.toBe('air');
      expect(atlas.getLayer(textureId).some((channel) => channel !== 0)).toBe(true);
    }
    expect(atlas.getLayer(TexId.GlowstoneDust).some((channel) => channel !== 0)).toBe(true);
  });
});