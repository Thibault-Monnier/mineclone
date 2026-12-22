import { describe, expect, it } from 'vitest';
import { BiomeId } from '../src/registry/biomes';
import { BlockId, getBlockDef } from '../src/registry/blocks';
import { NoiseSampler, SeededRNG, hashCoord2D } from '../src/math/noise';
import { TextureAtlas } from '../src/textures/TextureAtlas';
import { TexId } from '../src/textures/TexIds';
import { JAVA_STRUCTURE_PLACEMENT, SEA_LEVEL, WorldGenerator, getStructureCandidateChunk } from '../src/world/WorldGen';
import { Chunk } from '../src/world/Chunk';

function containsBlock(chunk: ReturnType<WorldGenerator['generateChunk']>, ids: number[]): boolean {
  return chunk.subChunks.some((section) => section !== null && section.blocks.some((id) => ids.includes(id)));
}

describe('Minecraft-style world generation', () => {
  it('uses Java random-spread spacing for retained structures', () => {
    expect(JAVA_STRUCTURE_PLACEMENT).toMatchObject({
      village: { spacing: 34, separation: 8, salt: 10387312 },
      desertTemple: { spacing: 32, separation: 8, salt: 14357617 },
      jungleTemple: { spacing: 32, separation: 8, salt: 14357619 },
      igloo: { spacing: 32, separation: 8, salt: 14357618 },
      swampHut: { spacing: 32, separation: 8, salt: 14357620 },
      ruinedPortal: { spacing: 40, separation: 15, salt: 34222645 },
      netherFortress: { spacing: 27, separation: 4, salt: 30084232 },
      bastion: { spacing: 27, separation: 4, salt: 30084232 },
    });

    const seed = 193847;
    const placement = JAVA_STRUCTURE_PLACEMENT.village;
    const left = getStructureCandidateChunk(seed, -2, 1, placement);
    const leftAgain = getStructureCandidateChunk(seed, -2, 1, placement);
    const right = getStructureCandidateChunk(seed, -1, 1, placement);
    expect(left).toEqual(leftAgain);
    expect(left.x).toBeGreaterThanOrEqual(-2 * placement.spacing);
    expect(left.x).toBeLessThan(-2 * placement.spacing + placement.spacing - placement.separation);
    expect(right.x - left.x).toBeGreaterThanOrEqual(placement.separation);
  });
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
    const candidate = getStructureCandidateChunk(generator.seed, 0, 0, JAVA_STRUCTURE_PLACEMENT.netherFortress);
    const chunk = generator.generateChunk(candidate.x, candidate.z, 'nether');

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
    const candidates = [
      { placement: JAVA_STRUCTURE_PLACEMENT.village, biomes: new Set([BiomeId.Plains, BiomeId.Desert, BiomeId.Savanna, BiomeId.Taiga, BiomeId.SnowyPlains]) },
      { placement: JAVA_STRUCTURE_PLACEMENT.desertTemple, biomes: new Set([BiomeId.Desert]) },
      { placement: JAVA_STRUCTURE_PLACEMENT.jungleTemple, biomes: new Set([BiomeId.Jungle]) },
      { placement: JAVA_STRUCTURE_PLACEMENT.igloo, biomes: new Set([BiomeId.SnowyPlains]) },
      { placement: JAVA_STRUCTURE_PLACEMENT.swampHut, biomes: new Set([BiomeId.Swamp]) },
      { placement: JAVA_STRUCTURE_PLACEMENT.ruinedPortal, biomes: new Set<BiomeId>() },
    ];
    let found = false;

    for (let regionZ = -4; regionZ <= 4 && !found; regionZ++) {
      for (let regionX = -4; regionX <= 4 && !found; regionX++) {
        for (const structure of candidates) {
          const placement = structure.placement;
          const candidate = getStructureCandidateChunk(generator.seed, regionX, regionZ, placement);
          const placementRng = new SeededRNG(hashCoord2D(generator.seed + placement.salt, regionX, regionZ));
          placementRng.nextInt(placement.spacing - placement.separation);
          placementRng.nextInt(placement.spacing - placement.separation);
          const wx = candidate.x * 16 + placementRng.nextInt(16);
          const wz = candidate.z * 16 + placementRng.nextInt(16);
          const column = generator.sampleOverworldColumn(wx, wz);
          const isPortal = placement === JAVA_STRUCTURE_PLACEMENT.ruinedPortal;
          if (isPortal ? column.height < 12 : column.height < SEA_LEVEL + 1 || !structure.biomes.has(column.biome)) continue;

          const chunk = generator.generateChunk(candidate.x, candidate.z);
          found = containsBlock(chunk, [BlockId.OakDoor, BlockId.Chest, BlockId.CraftingTable, BlockId.Obsidian]);
          if (found) break;
        }
      }
    }

    expect(found).toBe(true);
  });

  it('builds a desert pyramid with the four-chest TNT trap', () => {
    const generator = new WorldGenerator('desert-pyramid-build-test');
    const chunk = new Chunk(0, 0);
    const placeDesertTemple = (generator as unknown as {
      placeDesertTemple: (target: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG) => void;
    }).placeDesertTemple.bind(generator);

    placeDesertTemple(chunk, 8, 64, 8, new SeededRNG(7));

    expect(containsBlock(chunk, [BlockId.Tnt])).toBe(true);
    expect(containsBlock(chunk, [BlockId.StonePressurePlate])).toBe(true);
    expect(chunk.getBlock(8, 70, 8)).toBe(BlockId.Air);
    expect(chunk.getBlock(8, 62, 8)).toBe(BlockId.StonePressurePlate);
    expect([...chunk.blockEntities.values()].filter((entity) => entity.type === 'chest')).toHaveLength(4);
  });

  it('generates villages in superflat at the Java candidate chunks', () => {
    const generator = new WorldGenerator('superflat-village-test', 'superflat');
    const candidate = getStructureCandidateChunk(generator.seed, 0, 0, JAVA_STRUCTURE_PLACEMENT.village);
    const chunk = generator.generateChunk(candidate.x, candidate.z);

    expect(containsBlock(chunk, [BlockId.OakDoor])).toBe(true);
  });

  it('generates igloo basements at roughly the Java half-chance', () => {
    const generator = new WorldGenerator('igloo-basement-test');
    const placeIgloo = (generator as unknown as {
      placeIgloo: (target: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG) => void;
    }).placeIgloo.bind(generator);
    let basements = 0;

    for (let seed = 0; seed < 64; seed++) {
      const chunk = new Chunk(0, 0);
      placeIgloo(chunk, 8, 64, 8, new SeededRNG(seed));
      const hasLadder = containsBlock(chunk, [BlockId.Ladder]);
      if (hasLadder) basements++;
      expect(chunk.getBlock(8, 64, 8) === BlockId.OakTrapdoor).toBe(hasLadder);
    }

    expect(basements).toBeGreaterThan(20);
    expect(basements).toBeLessThan(44);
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