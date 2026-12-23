import { BiomeId, getBiomeDef } from '../registry/biomes';
import { BlockId, getBlockDef, isFluidBlock } from '../registry/blocks';
import { ItemId } from '../registry/items';
import { NoiseSampler, SeededRNG, hashCoord2D, hashCoord3D, hashSeed } from '../math/noise';
import { clamp, lerp, smoothstep } from '../math/math';
import { CHUNK_H, Chunk, DimensionId } from './Chunk';
import { initChunkLighting } from './Lighting';

export type WorldType = 'default' | 'superflat' | 'amplified';

export const SEA_LEVEL = 62;

export const JAVA_STRUCTURE_PLACEMENT = {
  village: { spacing: 34, separation: 8, salt: 10387312 },
  desertTemple: { spacing: 32, separation: 8, salt: 14357617 },
  igloo: { spacing: 32, separation: 8, salt: 14357618 },
  jungleTemple: { spacing: 32, separation: 8, salt: 14357619 },
  swampHut: { spacing: 32, separation: 8, salt: 14357620 },
  ruinedPortal: { spacing: 40, separation: 15, salt: 34222645 },
  netherFortress: { spacing: 27, separation: 4, salt: 30084232 },
  bastion: { spacing: 27, separation: 4, salt: 30084232 },
} as const;

type StructurePlacement = { spacing: number; separation: number; salt: number };

export function getStructureCandidateChunk(
  seed: number,
  regionX: number,
  regionZ: number,
  placement: StructurePlacement
): { x: number; z: number } {
  const rng = new SeededRNG(hashCoord2D(seed + placement.salt, regionX, regionZ));
  const spread = placement.spacing - placement.separation;
  return {
    x: regionX * placement.spacing + rng.nextInt(spread),
    z: regionZ * placement.spacing + rng.nextInt(spread),
  };
}

export class WorldGenerator {
  readonly seed: number;
  readonly worldType: WorldType;
  private readonly nCont: NoiseSampler;
  private readonly nErosion: NoiseSampler;
  private readonly nPeaks: NoiseSampler;
  private readonly nTemp: NoiseSampler;
  private readonly nHum: NoiseSampler;
  private readonly nRiver: NoiseSampler;
  private readonly nDetail: NoiseSampler;
  private readonly nCaveA: NoiseSampler;
  private readonly nCaveB: NoiseSampler;
  private readonly nCaveRoom: NoiseSampler;
  private readonly nRock: NoiseSampler;
  private readonly nGravel: NoiseSampler;
  private readonly nNetherTemp: NoiseSampler;
  private readonly nNetherHumidity: NoiseSampler;
  private readonly nNetherCaves: NoiseSampler;
  private readonly nNetherDetail: NoiseSampler;
  private readonly nNetherPillars: NoiseSampler;
  private readonly nNetherFloor: NoiseSampler;
  private readonly nNetherCeiling: NoiseSampler;
  private readonly nNetherOre: NoiseSampler;
  // Reusable 4x4x4 coarse lattice buffers (5x5x65 = 1625 floats each) for Overworld caves & rock
  private readonly caveAGrid = new Float32Array(5 * 5 * 65);
  private readonly caveBGrid = new Float32Array(5 * 5 * 65);
  private readonly caveRoomGrid = new Float32Array(5 * 5 * 16);
  private readonly rockGrid = new Float32Array(5 * 5 * 65);
  private readonly caveAColumn = new Float64Array(65);
  private readonly caveBColumn = new Float64Array(65);
  private readonly caveRoomColumn = new Float64Array(16);
  private readonly rockColumn = new Float64Array(65);
  private readonly colHeights = new Uint16Array(256);
  private readonly colBiomes = new Uint8Array(256);
  private readonly colAquifers = new Int16Array(256);

  constructor(seedInput: string | number, worldType: WorldType = 'default') {
    this.seed = hashSeed(seedInput);
    this.worldType = worldType;
    this.nCont = new NoiseSampler(this.seed + 101);
    this.nErosion = new NoiseSampler(this.seed + 202);
    this.nPeaks = new NoiseSampler(this.seed + 303);
    this.nTemp = new NoiseSampler(this.seed + 404);
    this.nHum = new NoiseSampler(this.seed + 505);
    this.nRiver = new NoiseSampler(this.seed + 606);
    this.nDetail = new NoiseSampler(this.seed + 707);
    this.nCaveA = new NoiseSampler(this.seed + 808);
    this.nCaveB = new NoiseSampler(this.seed + 909);
    this.nCaveRoom = new NoiseSampler(this.seed + 1010);
    this.nRock = new NoiseSampler(this.seed + 1111);
    this.nGravel = new NoiseSampler(this.seed + 1112);
    this.nNetherTemp = new NoiseSampler(this.seed + 1212);
    this.nNetherHumidity = new NoiseSampler(this.seed + 1313);
    this.nNetherCaves = new NoiseSampler(this.seed + 1414);
    this.nNetherDetail = new NoiseSampler(this.seed + 1515);
    this.nNetherPillars = new NoiseSampler(this.seed + 1616);
    this.nNetherFloor = new NoiseSampler(this.seed + 1717);
    this.nNetherCeiling = new NoiseSampler(this.seed + 1818);
    this.nNetherOre = new NoiseSampler(this.seed + 1919);
  }

  sampleOverworldColumn(wx: number, wz: number): { biome: BiomeId; height: number } {
    if (this.worldType === 'superflat') {
      return { biome: BiomeId.Plains, height: 63 };
    }

    const cont = this.nCont.fbm2D(wx * 0.0009, wz * 0.0009, 5);
    const erosion = this.nErosion.fbm2D(wx * 0.0018, wz * 0.0018, 4);
    const temp = this.nTemp.fbm2D(wx * 0.0012, wz * 0.0012, 3);
    const hum = this.nHum.fbm2D(wx * 0.0012, wz * 0.0012, 3);
    const riverNoise = Math.abs(this.nRiver.fbm2D(wx * 0.0016, wz * 0.0016, 3));
    const detail = this.nDetail.fbm2D(wx * 0.009, wz * 0.009, 3);
    const ridged = this.nPeaks.ridged2D(wx * 0.0035, wz * 0.0035, 4);

    const ampMult = this.worldType === 'amplified' ? 1.85 : 1.0;

    // Broad continental shelves feed into inland hills and sharper mountain ridges.
    let baseH = 66;
    if (cont < -0.24) {
      const oceanT = smoothstep(-0.24, -0.58, cont);
      baseH = lerp(61, 30, oceanT);
    } else if (cont < -0.16) {
      const shoreT = smoothstep(-0.24, -0.16, cont);
      baseH = lerp(61, 64, shoreT);
    } else {
      const inlandT = smoothstep(-0.16, 0.45, cont);
      const hilliness = smoothstep(0.15, -0.45, erosion);
      baseH = 64 + inlandT * 14 + hilliness * (ridged * 68 * ampMult);
    }

    // Swamp flattening
    let biome: BiomeId;
    if (cont < -0.26) {
      biome = BiomeId.Ocean;
    } else if (cont < -0.17) {
      biome = BiomeId.Beach;
    } else if (riverNoise < 0.042 && temp > -0.35) {
      biome = BiomeId.River;
      const rFactor = smoothstep(0.042, 0.01, riverNoise);
      baseH = lerp(baseH, 56, rFactor);
    } else if (erosion < -0.25 && cont > 0.05) {
      biome = BiomeId.Mountains;
    } else if (temp < -0.28) {
      biome = hum > 0.12 ? BiomeId.Taiga : BiomeId.SnowyPlains;
    } else if (temp < 0.25) {
      if (hum > 0.28) biome = BiomeId.Swamp;
      else if (hum > 0.05) biome = BiomeId.Forest;
      else if (hum > -0.12) biome = BiomeId.BirchForest;
      else biome = BiomeId.Plains;
    } else {
      if (hum < -0.15) biome = BiomeId.Desert;
      else if (hum < 0.14) biome = BiomeId.Savanna;
      else biome = BiomeId.Jungle;
    }

    if (biome === BiomeId.Swamp && baseH > 62) {
      baseH = lerp(baseH, 61.5 + detail * 2.2, 0.78);
    } else {
      baseH += detail * (biome === BiomeId.Mountains ? 10 : 4) * ampMult;
    }

    return {
      biome,
      height: clamp(Math.round(baseH), 20, CHUNK_H - 40),
    };
  }

  sampleNetherBiome(wx: number, wz: number): BiomeId {
    const temperature = this.nNetherTemp.fbm2D(wx * 0.0024, wz * 0.0024, 3);
    const humidity = this.nNetherHumidity.fbm2D(wx * 0.0024, wz * 0.0024, 3);
    const climateTargets: Array<[BiomeId, number, number, number]> = [
      [BiomeId.NetherWastes, 0, 0, 0],
      [BiomeId.CrimsonForest, 0.4, 0, 0],
      [BiomeId.WarpedForest, 0, 0.5, 0.375],
      [BiomeId.SoulSandValley, 0, -0.5, 0],
      [BiomeId.BasaltDeltas, -0.5, 0, 0.175],
    ];

    let closest = climateTargets[0][0];
    let closestDistance = Infinity;
    for (const [biome, targetTemperature, targetHumidity, offset] of climateTargets) {
      const dt = temperature - targetTemperature;
      const dh = humidity - targetHumidity;
      const distance = dt * dt + dh * dh + offset * offset;
      if (distance < closestDistance) {
        closest = biome;
        closestDistance = distance;
      }
    }
    return closest;
  }

  generateChunk(cx: number, cz: number, dimension: DimensionId = 'overworld'): Chunk {
    const chunk = new Chunk(cx, cz, undefined, undefined, dimension);
    if (dimension === 'nether') {
      this.generateNether(chunk);
    } else if (this.worldType === 'superflat') {
      this.generateSuperflat(chunk);
    } else {
      this.generateOverworld(chunk);
    }
    initChunkLighting(chunk, dimension);
    chunk.populated = true;
    chunk.markAllDirty();
    return chunk;
  }

  private generateSuperflat(chunk: Chunk): void {
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        chunk.setBiome(lx, lz, BiomeId.Plains);
        chunk.setBlock(lx, 0, lz, BlockId.Bedrock);
        for (let y = 1; y <= 59; y++) chunk.setBlock(lx, y, lz, BlockId.Stone);
        for (let y = 60; y <= 62; y++) chunk.setBlock(lx, y, lz, BlockId.Dirt);
        chunk.setBlock(lx, 63, lz, BlockId.GrassBlock);
      }
    }
    for (let ncx = chunk.cx - 1; ncx <= chunk.cx + 1; ncx++) {
      for (let ncz = chunk.cz - 1; ncz <= chunk.cz + 1; ncz++) {
        this.populateOverworldStructures(chunk, ncx, ncz, true);
      }
    }
  }

  private fillGridColumn(grid: Float32Array, lx: number, lz: number, gyCount: number, samples: Float64Array): void {
    const gx = lx >> 2;
    const gz = lz >> 2;
    const tx = (lx & 3) * 0.25;
    const tz = (lz & 3) * 0.25;
    const stride = 5 * gyCount;
    const column = gx * stride + gz * gyCount;
    for (let gy = 0; gy < gyCount; gy++) {
      const i000 = column + gy;
      const i100 = i000 + stride;
      const i010 = i000 + gyCount;
      const i110 = i100 + gyCount;
      const c00 = grid[i000] + (grid[i100] - grid[i000]) * tx;
      const c10 = grid[i010] + (grid[i110] - grid[i010]) * tx;
      samples[gy] = c00 + (c10 - c00) * tz;
    }
  }

  private sampleGridColumn(samples: Float64Array, y: number): number {
    const gy = y >> 2;
    const ty = (y & 3) * 0.25;
    return samples[gy] + (samples[gy + 1] - samples[gy]) * ty;
  }

  private generateOverworld(chunk: Chunk): void {
    const baseX = chunk.cx * 16;
    const baseZ = chunk.cz * 16;
    const heights = this.colHeights;
    const biomes = this.colBiomes;
    const aquifers = this.colAquifers;

    let maxH = SEA_LEVEL;
    for (let lz = 0; lz < 16; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < 16; lx++) {
        const wx = baseX + lx;
        const idx = (lz << 4) | lx;
        const { biome, height } = this.sampleOverworldColumn(wx, wz);
        heights[idx] = height;
        biomes[idx] = biome;
        aquifers[idx] = SEA_LEVEL - 6 + Math.round(this.nRiver.noise2D(wx * 0.006, wz * 0.006) * 6);
        chunk.setBiome(lx, lz, biome);
        if (height > maxH) maxH = height;
      }
    }

    // Fill coarse 4x4x4 world-aligned noise lattices for deterministic, fast cave & rock sampling
    const gyCount = Math.min(65, (maxH >> 2) + 2);
    const roomGyCount = Math.min(16, gyCount);
    const caveAGrid = this.caveAGrid;
    const caveBGrid = this.caveBGrid;
    const caveRoomGrid = this.caveRoomGrid;
    const rockGrid = this.rockGrid;

    for (let gx = 0; gx < 5; gx++) {
      const wx = baseX + (gx << 2);
      const sx = gx * 5 * gyCount;
      const rsx = gx * 5 * roomGyCount;
      for (let gz = 0; gz < 5; gz++) {
        const wz = baseZ + (gz << 2);
        const sz = sx + gz * gyCount;
        const rsz = rsx + gz * roomGyCount;
        for (let gy = 0; gy < gyCount; gy++) {
          const y = gy << 2;
          const idx = sz + gy;
          caveAGrid[idx] = this.nCaveA.noise3D(wx * 0.032, y * 0.045, wz * 0.032);
          caveBGrid[idx] = this.nCaveB.noise3D(wx * 0.032 + 100, y * 0.045, wz * 0.032 - 100);
          rockGrid[idx] = this.nRock.noise3D(wx * 0.06, y * 0.06, wz * 0.06);
          if (gy < roomGyCount) {
            caveRoomGrid[rsz + gy] = this.nCaveRoom.noise3D(wx * 0.017, y * 0.023, wz * 0.017);
          }
        }
      }
    }

    // Pre-allocate needed subchunks once so the inner loop writes directly into Uint16Array
    const maxSy = Math.max(SEA_LEVEL, maxH) >> 4;
    const subChunks = chunk.subChunks;
    for (let sy = 0; sy <= maxSy; sy++) {
      if (!subChunks[sy]) chunk.getOrCreateSubChunk(sy, 15);
    }

    // 1. Base Terrain, Biomes, Caves, Ores
    for (let lz = 0; lz < 16; lz++) {
      const wz = baseZ + lz;
      const lzShift = lz << 4;
      for (let lx = 0; lx < 16; lx++) {
        const wx = baseX + lx;
        const idx = lzShift | lx;
        const biome = biomes[idx] as BiomeId;
        const height = heights[idx];
        const aquiferLevel = aquifers[idx];
        this.fillGridColumn(caveAGrid, lx, lz, gyCount, this.caveAColumn);
        this.fillGridColumn(caveBGrid, lx, lz, gyCount, this.caveBColumn);
        this.fillGridColumn(caveRoomGrid, lx, lz, roomGyCount, this.caveRoomColumn);
        this.fillGridColumn(rockGrid, lx, lz, gyCount, this.rockColumn);
        const sc0 = subChunks[0]!;

        // Bedrock 0..4 (always in subchunk 0)
        sc0.blocks[idx] = BlockId.Bedrock;
        sc0.nonAirCount++;
        for (let y = 1; y <= 4; y++) {
          const bId = (hashCoord3D(this.seed, wx, y, wz) % (y + 1)) === 0 ? BlockId.Bedrock : BlockId.Stone;
          sc0.blocks[(y << 8) | idx] = bId;
          sc0.nonAirCount++;
        }

        const topLimit = Math.max(height, SEA_LEVEL);
        for (let y = 5; y <= topLimit; y++) {
          let blockId = 0;
          // Carve caves below height
          if (y <= height && y > 4) {
            const cA = this.sampleGridColumn(this.caveAColumn, y);
            const isTunnel = cA > -0.075 && cA < 0.075 && Math.abs(this.sampleGridColumn(this.caveBColumn, y)) < 0.075;
            const isChamber = !isTunnel && y < 58 && this.sampleGridColumn(this.caveRoomColumn, y) > 0.57;
            if (isTunnel || isChamber) {
              // Avoid draining ocean directly through roof
              if (!(y >= height - 3 && height < SEA_LEVEL)) {
                if (y <= 10) {
                  blockId = BlockId.Lava;
                } else if (y <= aquiferLevel && y < SEA_LEVEL - 6) {
                  blockId = BlockId.Water;
                } else {
                  continue;
                }
              }
            }
          }

          if (blockId === 0) {
            if (y > height) {
              // Water fill up to sea level
              blockId = y === SEA_LEVEL && biome === BiomeId.SnowyPlains ? BlockId.Ice : BlockId.Water;
            } else {
              // Surface & Subsurface layering
              const depthFromSurface = height - y;
              if (depthFromSurface === 0) {
                if (height < SEA_LEVEL - 1) {
                  const bedHash = hashCoord2D(this.seed + 99, wx, wz) & 15;
                  blockId = bedHash < 3 ? BlockId.Clay : bedHash < 7 ? BlockId.Gravel : BlockId.Sand;
                } else if (biome === BiomeId.Desert || biome === BiomeId.Beach) {
                  blockId = BlockId.Sand;
                } else if (biome === BiomeId.Mountains && height >= 112) {
                  blockId = height >= 122 ? BlockId.SnowBlock : BlockId.Stone;
                } else if (biome === BiomeId.Taiga && (hashCoord2D(this.seed + 31, wx, wz) & 7) === 0) {
                  blockId = BlockId.Podzol;
                } else {
                  blockId = BlockId.GrassBlock;
                }
              } else if (depthFromSurface <= 3) {
                if (biome === BiomeId.Desert || biome === BiomeId.Beach) {
                  blockId = depthFromSurface <= 2 ? BlockId.Sand : BlockId.Sandstone;
                } else if (biome === BiomeId.Mountains && height >= 112) {
                  blockId = BlockId.Stone;
                } else if (height < SEA_LEVEL - 1) {
                  blockId = BlockId.Sand;
                } else {
                  blockId = BlockId.Dirt;
                }
              } else {
                const rock = this.sampleGridColumn(this.rockColumn, y);
                if (rock > 0.64) blockId = BlockId.Granite;
                else if (rock < -0.64) blockId = BlockId.Diorite;
                else if (Math.abs(rock) < 0.05) blockId = BlockId.Andesite;
                else if (y > 20 && (hashCoord3D(this.seed + 2222, wx, y, wz) & 7) === 4 && Math.abs(this.nGravel.noise3D(wx * 0.16, y * 0.16, wz * 0.16)) < 0.03) {
                  blockId = BlockId.Gravel;
                } else {
                  blockId = BlockId.Stone;
                }
              }
            }
          }

          const sc = subChunks[y >> 4]!;
          sc.blocks[((y & 15) << 8) | idx] = blockId;
          sc.nonAirCount++;
        }

        // Surface snow layer in cold biomes
        if (height >= SEA_LEVEL && (biome === BiomeId.SnowyPlains || (biome === BiomeId.Mountains && height >= 118))) {
          if (chunk.getBlock(lx, height, lz) !== BlockId.Air) {
            chunk.setBlock(lx, height + 1, lz, BlockId.SnowLayer, 0);
          }
        }
      }
    }
    for (let sy = 0; sy <= maxSy; sy++) chunk.markSubChunkDirty(sy);

    this.placeOreVeins(chunk);
    this.populateCaveMushrooms(chunk);

    // 2. Deterministic Cross-Chunk Features (Trees, landmarks, and structures)
    for (let ncz = chunk.cz - 1; ncz <= chunk.cz + 1; ncz++) {
      for (let ncx = chunk.cx - 1; ncx <= chunk.cx + 1; ncx++) {
        this.populateNeighborFeatures(chunk, ncx, ncz);
      }
    }

    // 3. Local Surface Flora (grass, flowers, reeds, cacti, lilypads)
    for (let lz = 0; lz < 16; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < 16; lx++) {
        const wx = baseX + lx;
        const h = heights[(lz << 4) | lx];
        const biome = chunk.getBiome(lx, lz);
        const topBlock = chunk.getBlock(lx, h, lz);
        const above = chunk.getBlock(lx, h + 1, lz);
        const r = (hashCoord2D(this.seed + 4444, wx, wz) & 1023) / 1024;
        const r2 = (hashCoord2D(this.seed + 5555, wx, wz) & 1023) / 1024;

        if (biome === BiomeId.Swamp && h < SEA_LEVEL && chunk.getBlock(lx, SEA_LEVEL, lz) === BlockId.Water) {
          if (chunk.getBlock(lx, SEA_LEVEL + 1, lz) === BlockId.Air && r < 0.03) {
            chunk.setBlock(lx, SEA_LEVEL + 1, lz, BlockId.LilyPad);
          }
        }

        if (above !== BlockId.Air) continue;

        if (topBlock === BlockId.Sand && biome === BiomeId.Desert) {
          if (r < 0.0045 && lx > 0 && lx < 15 && lz > 0 && lz < 15) {
            const ch = 1 + (hashCoord2D(this.seed + 77, wx, wz) % 3);
            for (let cy = 1; cy <= ch; cy++) chunk.setBlock(lx, h + cy, lz, BlockId.Cactus);
          } else if (r > 0.992) {
            chunk.setBlock(lx, h + 1, lz, BlockId.DeadBush);
          }
        }

        if (topBlock === BlockId.GrassBlock && h >= SEA_LEVEL) {
          // Sugar cane near water
          if (h === SEA_LEVEL && r < 0.03 && this.hasAdjacentWater(wx, h, wz)) {
            const sh = 2 + (hashCoord2D(this.seed + 88, wx, wz) % 2);
            for (let sy = 1; sy <= sh; sy++) chunk.setBlock(lx, h + sy, lz, BlockId.SugarCane);
            continue;
          }
          const bDef = getBiomeDef(biome);
          if (r < bDef.flowerDensity) {
            const flower =
              biome === BiomeId.Swamp
                ? BlockId.BlueOrchid
                : r2 < 0.45
                ? BlockId.Dandelion
                : r2 < 0.85
                ? BlockId.Poppy
                : BlockId.OxeyeDaisy;
            chunk.setBlock(lx, h + 1, lz, flower);
          } else if (r < bDef.flowerDensity + bDef.grassDensity) {
            chunk.setBlock(
              lx,
              h + 1,
              lz,
              biome === BiomeId.Taiga || biome === BiomeId.Jungle ? BlockId.Fern : BlockId.TallGrass
            );
          } else if (r > 0.9982) {
            chunk.setBlock(lx, h + 1, lz, biome === BiomeId.Jungle ? BlockId.MelonBlock : BlockId.Pumpkin);
          }
        }
      }
    }

    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        if (chunk.getBiome(lx, lz) !== BiomeId.Swamp) continue;
        const wx = chunk.cx * 16 + lx;
        const wz = chunk.cz * 16 + lz;
        const surfaceY = heights[(lz << 4) | lx];
        const floor = chunk.getBlock(lx, surfaceY, lz);
        if (
          (floor === BlockId.GrassBlock || floor === BlockId.Dirt) &&
          chunk.getBlock(lx, surfaceY + 1, lz) === BlockId.Air &&
          (hashCoord2D(this.seed + 2928, wx, wz) & 127) === 0
        ) {
          chunk.setBlock(lx, surfaceY + 1, lz, (hashCoord2D(this.seed + 2927, wx, wz) & 1) === 0 ? BlockId.MushroomBrown : BlockId.MushroomRed);
        }
      }
    }
  }

  private hasAdjacentWater(wx: number, wy: number, wz: number): boolean {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const col = this.sampleOverworldColumn(wx + dx, wz + dz);
      if (col.height < wy) return true;
    }
    return false;
  }

  private placeOreVeins(chunk: Chunk, hostBlock = BlockId.Stone): void {
    const placeVeins = (
      oreId: BlockId,
      salt: number,
      count: number,
      minY: number,
      maxY: number,
      minLength: number,
      maxLength: number
    ): void => {
      const rng = new SeededRNG(hashCoord2D(this.seed + salt, chunk.cx, chunk.cz));
      for (let vein = 0; vein < count; vein++) {
        const centerX = rng.nextInt(16);
        const centerY = minY + rng.nextInt(Math.max(1, maxY - minY + 1));
        const centerZ = rng.nextInt(16);
        const length = minLength + rng.nextInt(maxLength - minLength + 1);
        const angle = rng.next() * Math.PI * 2;
        for (let step = 0; step < length; step++) {
          const x = Math.round(centerX + Math.cos(angle) * step * 0.45);
          const y = Math.round(centerY + Math.sin(angle * 2 + step * 0.25) * 0.8);
          const z = Math.round(centerZ + Math.sin(angle) * step * 0.45);
          const radius = 1.1 + rng.next() * 0.45;
          for (let dz = -2; dz <= 2; dz++) {
            for (let dy = -2; dy <= 2; dy++) {
              for (let dx = -2; dx <= 2; dx++) {
                if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
                const oreY = y + dy;
                if (oreY < minY || oreY > maxY || oreY < 5 || oreY >= CHUNK_H) continue;
                if (chunk.getBlock(x + dx, oreY, z + dz) === hostBlock) {
                  chunk.setBlock(x + dx, oreY, z + dz, oreId);
                }
              }
            }
          }
        }
      }
    };

    if (hostBlock === BlockId.Stone) {
      placeVeins(BlockId.CoalOre, 2201, 12, 5, 128, 4, 8);
      placeVeins(BlockId.IronOre, 2202, 8, 5, 64, 3, 7);
      placeVeins(BlockId.CopperOre, 2203, 8, 5, 96, 4, 8);
      placeVeins(BlockId.GoldOre, 2204, 4, 5, 32, 2, 5);
      placeVeins(BlockId.RedstoneOre, 2205, 4, 5, 16, 2, 5);
      placeVeins(BlockId.LapisOre, 2206, 3, 5, 32, 2, 5);
      placeVeins(BlockId.DiamondOre, 2207, 2, 5, 16, 1, 4);
      if (chunk.biomes.some((biome) => biome === BiomeId.Mountains)) {
        placeVeins(BlockId.EmeraldOre, 2208, 2, 5, 32, 1, 3);
      }
    } else if (hostBlock === BlockId.Netherrack) {
      placeVeins(BlockId.NetherQuartzOre, 3200, 12, 10, 117, 3, 7);
      placeVeins(BlockId.NetherGoldOre, 3201, 18, 5, 117, 3, 7);
      placeVeins(BlockId.AncientDebris, 3202, 2, 8, 22, 1, 3);
    }
  }

  private populateCaveMushrooms(chunk: Chunk): void {
    const baseX = chunk.cx * 16;
    const baseZ = chunk.cz * 16;
    const salt = this.seed + 2929;
    const subChunks = chunk.subChunks;

    for (let lz = 0; lz < 16; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < 16; lx++) {
        const wx = baseX + lx;
        let hasOpaqueRoof = false;
        let biome = -1;
        for (let sy = 15; sy >= 0; sy--) {
          const sc = subChunks[sy];
          if (!sc) continue;
          const yBase = sy << 4;
          for (let ly = 15; ly >= 0; ly--) {
            const y = yBase + ly;
            const id = sc.getBlock(lx, ly, lz);
            if (id !== BlockId.Air) {
              if (!hasOpaqueRoof && getBlockDef(id).lightOpacity >= 15) hasOpaqueRoof = true;
              continue;
            }
            if (!hasOpaqueRoof || y < 6 || y >= 120) continue;
            const hash = hashCoord3D(salt, wx, y, wz);
            if ((hash & 4095) !== 0) continue;
            const below = chunk.getBlock(lx, y - 1, lz);
            if (below === BlockId.Air || !getBlockDef(below).isSolid) continue;
            if (biome === -1) biome = chunk.getBiome(lx, lz);
            const mushroom = biome === BiomeId.Swamp || (hash & 1) === 0
              ? BlockId.MushroomBrown
              : BlockId.MushroomRed;
            sc.setBlock(lx, ly, lz, mushroom, 0);
            chunk.markSubChunkDirty(sy);
          }
        }
      }
    }
  }

  private populateNeighborFeatures(targetChunk: Chunk, ncx: number, ncz: number): void {
    const rng = new SeededRNG(hashCoord2D(this.seed + 7777, ncx, ncz));
    const nBaseX = ncx * 16;
    const nBaseZ = ncz * 16;

    // 1. Trees (up to 16 attempts per chunk, spaced nicely)
    const placedTrees: Array<[number, number]> = [];
    for (let i = 0; i < 16; i++) {
      const wx = nBaseX + rng.nextInt(16);
      const wz = nBaseZ + rng.nextInt(16);
      const { biome, height } = this.sampleOverworldColumn(wx, wz);
      if (height < SEA_LEVEL) continue;
      const bDef = getBiomeDef(biome);
      if (bDef.treeDensity <= 0) continue;
      if (!rng.chance(bDef.treeDensity * 16)) continue;

      let tooClose = false;
      for (const [tx, tz] of placedTrees) {
        if (Math.abs(tx - wx) <= 3 && Math.abs(tz - wz) <= 3) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      placedTrees.push([wx, wz]);

      this.placeTreeInChunk(targetChunk, wx, height + 1, wz, biome, rng);
    }

    if (targetChunk.cx === ncx && targetChunk.cz === ncz) {
      const wellRng = new SeededRNG(hashCoord2D(this.seed + 8686, ncx, ncz));
      if (wellRng.chance(0.001)) {
        const wx = nBaseX + 2 + wellRng.nextInt(12);
        const wz = nBaseZ + 2 + wellRng.nextInt(12);
        const col = this.sampleOverworldColumn(wx, wz);
        if (col.biome === BiomeId.Desert && this.canPlaceDesertWell(targetChunk, wx, col.height, wz)) {
          this.placeDesertWell(targetChunk, wx, col.height, wz);
        }
      }
      this.populateDungeons(targetChunk, ncx, ncz);
    }

    this.populateOverworldStructures(targetChunk, ncx, ncz);
  }

  private populateOverworldStructures(
    targetChunk: Chunk,
    structureChunkX: number,
    structureChunkZ: number,
    villagesOnly = false
  ): void {
    const tryPlace = (placement: StructurePlacement, type: 'village' | 'desertTemple' | 'jungleTemple' | 'igloo' | 'swampHut' | 'ruinedPortal'): void => {
      const regionX = Math.floor(structureChunkX / placement.spacing);
      const regionZ = Math.floor(structureChunkZ / placement.spacing);
      const candidate = getStructureCandidateChunk(this.seed, regionX, regionZ, placement);
      if (candidate.x !== structureChunkX || candidate.z !== structureChunkZ) return;

      const rng = new SeededRNG(hashCoord2D(this.seed + placement.salt, regionX, regionZ));
      rng.nextInt(placement.spacing - placement.separation);
      rng.nextInt(placement.spacing - placement.separation);
      const wx = candidate.x * 16 + rng.nextInt(16);
      const wz = candidate.z * 16 + rng.nextInt(16);
      const { biome, height } = this.sampleOverworldColumn(wx, wz);
      if (type === 'ruinedPortal') {
        if (height >= 12) this.placeRuinedPortal(targetChunk, wx, height, wz, rng);
        return;
      }
      if (height < SEA_LEVEL + 1) return;

      if (type === 'village') {
        const villageBiomes = [BiomeId.Plains, BiomeId.Desert, BiomeId.Savanna, BiomeId.Taiga, BiomeId.SnowyPlains];
        if (villageBiomes.includes(biome) && this.canPlaceSurfaceStructure(targetChunk, wx, height, wz, 12, 12, 8)) {
          this.placeVillage(targetChunk, wx, height, wz, biome, rng);
        }
      } else if (type === 'desertTemple' && biome === BiomeId.Desert) {
        if (this.canPlaceSurfaceStructure(targetChunk, wx, height, wz, 10, 10, 10)) {
          this.placeDesertTemple(targetChunk, wx, height, wz, rng);
        }
      } else if (type === 'jungleTemple' && biome === BiomeId.Jungle) {
        if (this.canPlaceSurfaceStructure(targetChunk, wx, height, wz, 5, 5, 8)) {
          this.placeJungleTemple(targetChunk, wx, height, wz, rng);
        }
      } else if (type === 'igloo' && biome === BiomeId.SnowyPlains) {
        if (this.canPlaceSurfaceStructure(targetChunk, wx, height, wz, 5, 5, 8)) {
          this.placeIgloo(targetChunk, wx, height, wz, rng);
        }
      } else if (type === 'swampHut' && biome === BiomeId.Swamp) {
        if (this.canPlaceSurfaceStructure(targetChunk, wx, height, wz, 5, 5, 8)) {
          this.placeSwampHut(targetChunk, wx, height, wz);
        }
      }
    };

    tryPlace(JAVA_STRUCTURE_PLACEMENT.village, 'village');
    if (villagesOnly) return;
    tryPlace(JAVA_STRUCTURE_PLACEMENT.desertTemple, 'desertTemple');
    tryPlace(JAVA_STRUCTURE_PLACEMENT.jungleTemple, 'jungleTemple');
    tryPlace(JAVA_STRUCTURE_PLACEMENT.igloo, 'igloo');
    tryPlace(JAVA_STRUCTURE_PLACEMENT.swampHut, 'swampHut');
    tryPlace(JAVA_STRUCTURE_PLACEMENT.ruinedPortal, 'ruinedPortal');
  }

  private canPlaceSurfaceStructure(
    chunk: Chunk,
    wx: number,
    wy: number,
    wz: number,
    radiusX: number,
    radiusZ: number,
    clearanceHeight: number
  ): boolean {
    for (let dz = -radiusZ; dz <= radiusZ; dz++) {
      for (let dx = -radiusX; dx <= radiusX; dx++) {
        const x = wx + dx;
        const z = wz + dz;
        const column = this.sampleOverworldColumn(x, z);
        if (
          column.height < SEA_LEVEL + 1 ||
          column.biome === BiomeId.Ocean ||
          column.biome === BiomeId.River ||
          Math.abs(column.height - wy) > 2
        ) {
          return false;
        }
        const lx = x - chunk.cx * 16;
        const lz = z - chunk.cz * 16;
        if (lx < 0 || lx >= 16 || lz < 0 || lz >= 16) continue;
        for (let y = Math.max(wy + 1, column.height + 1); y <= wy + clearanceHeight; y++) {
          const blockId = chunk.getBlock(lx, y, lz);
          if (blockId !== BlockId.Air && (isFluidBlock(blockId) || !getBlockDef(blockId).isReplaceable)) return false;
        }
      }
    }
    return true;
  }

  private populateDungeons(chunk: Chunk, chunkX: number, chunkZ: number): void {
    const rng = new SeededRNG(hashCoord2D(this.seed + 2929, chunkX, chunkZ));
    for (let attempt = 0; attempt < 8; attempt++) {
      const lx = 4 + rng.nextInt(8);
      const lz = 4 + rng.nextInt(8);
      const wx = chunkX * 16 + lx;
      const wz = chunkZ * 16 + lz;
      const surface = this.sampleOverworldColumn(wx, wz);
      const maxY = Math.min(surface.height - 8, 96);
      if (maxY <= 10) continue;

      const wy = 5 + rng.nextInt(maxY - 5);
      const radiusX = 3 + rng.nextInt(2);
      const radiusZ = 3 + rng.nextInt(2);
      if (!this.canPlaceDungeon(chunk, lx, wy, lz, radiusX, radiusZ)) continue;
      this.placeDungeon(chunk, wx, wy, wz, rng, radiusX, radiusZ);
    }
  }

  private canPlaceDungeon(chunk: Chunk, lx: number, wy: number, lz: number, radiusX: number, radiusZ: number): boolean {
    let openings = 0;
    for (let dx = -radiusX; dx <= radiusX; dx++) {
      for (let dz = -radiusZ; dz <= radiusZ; dz++) {
        const floor = chunk.getBlock(lx + dx, wy - 1, lz + dz);
        const ceiling = chunk.getBlock(lx + dx, wy + 3, lz + dz);
        if (!getBlockDef(floor).isSolid || !getBlockDef(ceiling).isSolid) return false;

        const boundary = Math.abs(dx) === radiusX || Math.abs(dz) === radiusZ;
        if (!boundary) {
          for (let dy = 0; dy <= 2; dy++) {
            if (chunk.getBlock(lx + dx, wy + dy, lz + dz) !== BlockId.Air) return false;
          }
          continue;
        }

        for (let dy = 0; dy <= 1; dy++) {
          if (chunk.getBlock(lx + dx, wy + dy, lz + dz) === BlockId.Air) openings++;
        }
      }
    }
    return openings >= 1 && openings <= 5;
  }

  private canPlaceDesertWell(chunk: Chunk, wx: number, wy: number, wz: number): boolean {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = wx + dx;
        const z = wz + dz;
        const column = this.sampleOverworldColumn(x, z);
        if (column.biome !== BiomeId.Desert || Math.abs(column.height - wy) > 1) return false;
        const lx = x - chunk.cx * 16;
        const lz = z - chunk.cz * 16;
        if (chunk.getBlock(lx, column.height, lz) !== BlockId.Sand) return false;
      }
    }
    return true;
  }

  private placeVillage(chunk: Chunk, wx: number, wy: number, wz: number, biome: BiomeId, rng: SeededRNG): void {
    let log = BlockId.OakLog;
    let planks = BlockId.OakPlanks;
    if (biome === BiomeId.Taiga || biome === BiomeId.SnowyPlains) {
      log = BlockId.SpruceLog;
      planks = BlockId.SprucePlanks;
    } else if (biome === BiomeId.Savanna) {
      log = BlockId.AcaciaLog;
      planks = BlockId.AcaciaPlanks;
    } else if (biome === BiomeId.Desert) {
      log = BlockId.Sandstone;
      planks = BlockId.Sandstone;
    }

    const houses: Array<[number, number]> = [[8, 1], [-7, 3], [1, 9], [8, -8], [-8, -7], [0, -10]];
    const villageHouses = houses.slice(0, 3 + rng.nextInt(4));
    for (const [dx, dz] of villageHouses) {
      const hx = wx + dx;
      const hz = wz + dz;
      const local = this.sampleOverworldColumn(hx, hz);
      if (local.height < SEA_LEVEL + 1 || local.biome === BiomeId.Ocean || local.biome === BiomeId.River) continue;
      this.placeVillageHouse(chunk, hx, local.height, hz, log, planks, rng.nextInt(4));

      const endX = Math.abs(dx) >= Math.abs(dz) ? hx - Math.sign(dx) * 3 : hx;
      const endZ = Math.abs(dz) > Math.abs(dx) ? hz - Math.sign(dz) * 3 : hz;
      let pathX = wx;
      let pathZ = wz;
      while (pathX !== endX || pathZ !== endZ) {
        if (pathX !== endX) pathX += Math.sign(endX - pathX);
        else pathZ += Math.sign(endZ - pathZ);
        const path = this.sampleOverworldColumn(pathX, pathZ);
        if (path.height >= SEA_LEVEL && Math.abs(path.height - wy) <= 3) {
          this.setIfInChunk(chunk, pathX, path.height, pathZ, biome === BiomeId.Desert ? BlockId.Sandstone : BlockId.Gravel);
        }
      }
    }

    if (biome !== BiomeId.Desert) {
      this.setIfInChunk(chunk, wx, wy, wz, BlockId.Cobblestone);
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        this.setIfInChunk(chunk, wx + dx, wy + 1, wz + dz, BlockId.CobblestoneSlab);
      }
      this.setIfInChunk(chunk, wx, wy + 1, wz, BlockId.Water);
    }
  }

  private placeVillageHouse(chunk: Chunk, wx: number, wy: number, wz: number, log: BlockId, planks: BlockId, facing: number): void {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        this.setIfInChunk(chunk, wx + dx, wy - 1, wz + dz, BlockId.Cobblestone);
        this.setIfInChunk(chunk, wx + dx, wy, wz + dz, planks);
        const corner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
        for (let dy = 1; dy <= 2; dy++) {
          const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
          if (!wall) {
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, BlockId.Air);
          } else if (corner) {
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, log);
          } else {
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, planks);
          }
        }
      }
    }

    const doorX = facing === 1 ? wx + 2 : facing === 3 ? wx - 2 : wx;
    const doorZ = facing === 0 ? wz - 2 : facing === 2 ? wz + 2 : wz;
    this.setIfInChunk(chunk, doorX, wy + 1, doorZ, BlockId.OakDoor, facing);
    this.setIfInChunk(chunk, doorX, wy + 2, doorZ, BlockId.OakDoor, facing | 8);
    for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
      if (dx === doorX - wx && dz === doorZ - wz) continue;
      this.setIfInChunk(chunk, wx + dx, wy + 2, wz + dz, BlockId.Glass);
    }

    for (let dx = -2; dx <= 2; dx++) {
      const roofY = wy + 3 + 2 - Math.abs(dx);
      for (let dz = -2; dz <= 2; dz++) {
        this.setIfInChunk(chunk, wx + dx, roofY, wz + dz, planks);
      }
    }
    this.setIfInChunk(chunk, wx, wy + 1, wz, BlockId.Torch);
  }

  private placeDesertTemple(chunk: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG): void {
    for (let layer = 0; layer <= 8; layer++) {
      const radius = 10 - layer;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          this.setIfInChunk(chunk, wx + dx, wy + layer, wz + dz, BlockId.Sandstone);
        }
      }
    }

    for (let dy = 0; dy <= 8; dy++) {
      this.setIfInChunk(chunk, wx, wy + dy, wz, BlockId.Air);
    }
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      this.setIfInChunk(chunk, wx + dx, wy + 8, wz + dz, BlockId.WoolOrange);
    }
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      this.setIfInChunk(chunk, wx + dx, wy + 8, wz + dz, BlockId.WoolBlue);
    }

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = -4; dy < 0; dy++) {
          const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2 || dy === -4;
          this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, wall ? BlockId.Sandstone : BlockId.Air);
        }
      }
    }
    for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      this.placeStructureChest(chunk, wx + dx, wy - 2, wz + dz, [
        { id: ItemId.GoldIngot, count: 2 + rng.nextInt(5) },
        { id: ItemId.IronIngot, count: 1 + rng.nextInt(4) },
        { id: ItemId.Bone, count: 1 + rng.nextInt(5) },
      ]);
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        this.setIfInChunk(chunk, wx + dx, wy - 3, wz + dz, BlockId.Tnt);
      }
    }
    this.setIfInChunk(chunk, wx, wy - 2, wz, BlockId.StonePressurePlate);
  }

  private placeJungleTemple(chunk: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG): void {
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -5; dz <= 4; dz++) {
        this.setIfInChunk(chunk, wx + dx, wy, wz + dz, BlockId.MossyCobblestone);
        const wall = Math.abs(dx) === 4 || dz === -5 || dz === 4;
        for (let dy = 1; dy <= 4; dy++) {
          if (wall && (dy !== 2 || Math.abs(dx) === 4)) {
            const mossy = (hashCoord3D(this.seed, wx + dx, wy + dy, wz + dz) & 3) !== 0;
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, mossy ? BlockId.MossyCobblestone : BlockId.Cobblestone);
          } else {
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, BlockId.Air);
          }
        }
      }
    }
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -5; dz <= 4; dz++) {
        this.setIfInChunk(chunk, wx + dx, wy + 5, wz + dz, BlockId.MossyCobblestone);
      }
    }
    this.setIfInChunk(chunk, wx, wy + 1, wz + 4, BlockId.Air);
    this.setIfInChunk(chunk, wx, wy + 2, wz + 4, BlockId.Air);
    this.setIfInChunk(chunk, wx + 2, wy + 1, wz + 1, BlockId.Tnt);
    this.setIfInChunk(chunk, wx + 2, wy + 2, wz + 1, BlockId.OakPressurePlate);
    this.setIfInChunk(chunk, wx - 1, wy + 1, wz, BlockId.Lever, 1);
    this.setIfInChunk(chunk, wx + 1, wy + 1, wz, BlockId.Lever, 3);
    this.placeStructureChest(chunk, wx - 2, wy + 1, wz - 3, [
      { id: ItemId.GoldIngot, count: 2 + rng.nextInt(4) },
      { id: ItemId.IronIngot, count: 1 + rng.nextInt(3) },
      { id: ItemId.Bone, count: 2 + rng.nextInt(4) },
    ]);
    this.placeStructureChest(chunk, wx + 2, wy + 1, wz - 3, [
      { id: ItemId.GoldIngot, count: 1 + rng.nextInt(4) },
      { id: ItemId.IronIngot, count: 1 + rng.nextInt(3) },
      { id: ItemId.Arrow, count: 4 + rng.nextInt(9) },
    ]);
  }

  private placeIgloo(chunk: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG): void {
    for (let layer = 0; layer < 4; layer++) {
      const radius = 3 - Math.floor(layer / 2);
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (dx * dx + dz * dz <= radius * radius + 1) {
            this.setIfInChunk(chunk, wx + dx, wy + layer, wz + dz, BlockId.SnowBlock);
          }
        }
      }
    }
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = 1; dy <= 2; dy++) {
          this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, BlockId.Air);
        }
      }
    }
    this.setIfInChunk(chunk, wx, wy + 1, wz + 3, BlockId.Air);
    this.setIfInChunk(chunk, wx, wy + 2, wz + 3, BlockId.Air);
    this.setIfInChunk(chunk, wx - 2, wy + 2, wz, BlockId.PackedIce);
    this.setIfInChunk(chunk, wx + 2, wy + 2, wz, BlockId.PackedIce);
    this.setIfInChunk(chunk, wx - 1, wy + 1, wz, BlockId.Bed, 0);
    this.setIfInChunk(chunk, wx + 1, wy + 1, wz, BlockId.Furnace);
    this.setIfInChunk(chunk, wx, wy + 1, wz - 1, BlockId.CraftingTable);
    this.setIfInChunk(chunk, wx, wy + 2, wz - 1, BlockId.RedstoneTorch);
    if (rng.chance(0.5)) this.placeIglooBasement(chunk, wx, wy, wz, rng);
  }

  private placeIglooBasement(chunk: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG): void {
    this.setIfInChunk(chunk, wx, wy, wz, BlockId.OakTrapdoor);
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        for (let dy = -9; dy <= -5; dy++) {
          const wall = Math.abs(dx) === 3 || Math.abs(dz) === 3 || dy === -9 || dy === -5;
          this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, wall ? BlockId.StoneBricks : BlockId.Air);
        }
      }
    }
    this.setIfInChunk(chunk, wx, wy - 5, wz, BlockId.Air);
    for (let dy = -1; dy >= -5; dy--) this.setIfInChunk(chunk, wx, wy + dy, wz, BlockId.Ladder);
    this.placeStructureChest(chunk, wx + 2, wy - 8, wz, [
      { id: ItemId.GoldenApple, count: 1 },
      { id: ItemId.GoldIngot, count: 1 + rng.nextInt(3) },
      { id: ItemId.Bread, count: 1 + rng.nextInt(3) },
    ]);
    this.setIfInChunk(chunk, wx - 2, wy - 8, wz, BlockId.Furnace);
    this.setIfInChunk(chunk, wx + 1, wy - 8, wz + 1, BlockId.Water);
  }

  private placeSwampHut(chunk: Chunk, wx: number, wy: number, wz: number): void {
    for (const [dx, dz] of [[-3, -3], [-3, 3], [3, -3], [3, 3]]) {
      const ground = this.sampleOverworldColumn(wx + dx, wz + dz).height;
      for (let y = wy + 2; y >= ground; y--) {
        this.setIfInChunk(chunk, wx + dx, y, wz + dz, BlockId.OakLog);
      }
    }
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (Math.abs(dx) === 3 || Math.abs(dz) === 3) {
          for (let dy = 1; dy <= 3; dy++) {
            if ((dx === -3 || dx === 3) && (dz === -3 || dz === 3)) {
              this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, BlockId.OakFence);
            }
          }
        }
        this.setIfInChunk(chunk, wx + dx, wy + 3, wz + dz, BlockId.OakPlanks);
      }
    }
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        for (let dy = 4; dy <= 5; dy++) {
          this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, wall ? BlockId.OakPlanks : BlockId.Air);
        }
      }
    }
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        this.setIfInChunk(chunk, wx + dx, wy + 6, wz + dz, BlockId.OakPlanks);
      }
    }
    this.setIfInChunk(chunk, wx, wy + 4, wz + 2, BlockId.Air);
    this.setIfInChunk(chunk, wx, wy + 5, wz + 2, BlockId.Air);
    this.setIfInChunk(chunk, wx, wy + 4, wz, BlockId.CraftingTable);
    for (let dx = -1; dx <= 1; dx++) {
      this.setIfInChunk(chunk, wx + dx, wy + 3, wz + 4, BlockId.OakPlanks);
    }
    this.setIfInChunk(chunk, wx - 2, wy + 4, wz + 4, BlockId.OakFence);
    this.setIfInChunk(chunk, wx + 2, wy + 4, wz + 4, BlockId.OakFence);
  }

  private placeStructureChest(chunk: Chunk, wx: number, wy: number, wz: number, loot: Array<{ id: number; count: number }>): void {
    this.setIfInChunk(chunk, wx, wy, wz, BlockId.Chest);
    const lx = wx - chunk.cx * 16;
    const lz = wz - chunk.cz * 16;
    if (lx < 0 || lx >= 16 || lz < 0 || lz >= 16) return;
    const slots = new Array(27).fill(null);
    for (let i = 0; i < loot.length; i++) slots[i * 5 + 2] = loot[i];
    chunk.blockEntities.set(`${wx},${wy},${wz}`, { type: 'chest', state: { slots } });
  }

  private setIfInChunk(chunk: Chunk, wx: number, wy: number, wz: number, id: BlockId, meta = 0, overwrite = true): void {
    if (wy < 1 || wy >= CHUNK_H) return;
    const lx = wx - chunk.cx * 16;
    const lz = wz - chunk.cz * 16;
    if (lx < 0 || lx >= 16 || lz < 0 || lz >= 16) return;
    if (!overwrite) {
      const cur = chunk.getBlock(lx, wy, lz);
      if (cur !== BlockId.Air && cur !== BlockId.SnowLayer && cur !== BlockId.TallGrass) return;
    }
    chunk.setBlock(lx, wy, lz, id, meta);
  }

  private canPlaceTree(
    chunk: Chunk,
    wx: number,
    wy: number,
    wz: number,
    biome: BiomeId,
    clearanceHeight: number
  ): boolean {
    const surface = this.sampleOverworldColumn(wx, wz);
    if (surface.height !== wy - 1 || surface.biome !== biome || wy + clearanceHeight >= CHUNK_H) return false;

    const lx = wx - chunk.cx * 16;
    const lz = wz - chunk.cz * 16;
    let groundBlock: number;
    if (lx >= 0 && lx < 16 && lz >= 0 && lz < 16) {
      groundBlock = chunk.getBlock(lx, wy - 1, lz);
    } else if (surface.height < SEA_LEVEL - 1 || biome === BiomeId.Desert || biome === BiomeId.Beach) {
      groundBlock = BlockId.Sand;
    } else if (biome === BiomeId.Mountains && surface.height >= 112) {
      groundBlock = surface.height >= 122 ? BlockId.SnowBlock : BlockId.Stone;
    } else if (biome === BiomeId.Taiga && (hashCoord2D(this.seed + 31, wx, wz) & 7) === 0) {
      groundBlock = BlockId.Podzol;
    } else {
      groundBlock = BlockId.GrassBlock;
    }
    if (
      groundBlock !== BlockId.GrassBlock &&
      groundBlock !== BlockId.Dirt &&
      groundBlock !== BlockId.Podzol &&
      groundBlock !== BlockId.Mycelium &&
      groundBlock !== BlockId.SnowBlock
    ) {
      return false;
    }

    for (let y = wy; y <= wy + clearanceHeight; y++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = wx + dx - chunk.cx * 16;
          const z = wz + dz - chunk.cz * 16;
          if (x < 0 || x >= 16 || z < 0 || z >= 16) continue;
          const id = chunk.getBlock(x, y, z);
          if (id !== BlockId.Air && (isFluidBlock(id) || !getBlockDef(id).isReplaceable)) return false;
        }
      }
    }
    return true;
  }

  private placeTreeInChunk(chunk: Chunk, wx: number, wy: number, wz: number, biome: BiomeId, rng: SeededRNG): void {
    const clearanceHeight =
      biome === BiomeId.Jungle ? 16 :
      biome === BiomeId.Taiga || biome === BiomeId.SnowyPlains ? 11 :
      biome === BiomeId.Savanna ? 9 : 10;
    if (!this.canPlaceTree(chunk, wx, wy, wz, biome, clearanceHeight)) return;

    let logId = BlockId.OakLog;
    let leafId = BlockId.OakLeaves;
    let trunkH = 4 + rng.nextInt(3);

    if (biome === BiomeId.BirchForest || (biome === BiomeId.Forest && rng.chance(0.32))) {
      logId = BlockId.BirchLog;
      leafId = BlockId.BirchLeaves;
      trunkH = 5 + rng.nextInt(3);
    } else if (biome === BiomeId.Taiga || biome === BiomeId.SnowyPlains) {
      logId = BlockId.SpruceLog;
      leafId = BlockId.SpruceLeaves;
      trunkH = 6 + rng.nextInt(4);
      // Conical pine tree
      for (let y = 0; y < trunkH; y++) {
        this.setIfInChunk(chunk, wx, wy + y, wz, logId, 0, true);
      }
      this.setIfInChunk(chunk, wx, wy + trunkH, wz, leafId, 0, false);
      for (let dy = 2; dy <= trunkH; dy++) {
        const radius = dy === trunkH ? 1 : (dy % 2 === 0 ? 2 : 1);
        for (let dx = -radius; dx <= radius; dx++) {
          for (let dz = -radius; dz <= radius; dz++) {
            if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius > 1) continue;
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, leafId, 0, false);
          }
        }
      }
      return;
    } else if (biome === BiomeId.Savanna) {
      logId = BlockId.AcaciaLog;
      leafId = BlockId.AcaciaLeaves;
      trunkH = 5 + rng.nextInt(2);
      const bendDir = rng.nextInt(4);
      const bdx = bendDir === 1 ? 1 : bendDir === 3 ? -1 : 0;
      const bdz = bendDir === 2 ? 1 : bendDir === 0 ? -1 : 0;
      for (let y = 0; y < trunkH; y++) {
        const off = y >= 3 ? 1 : 0;
        this.setIfInChunk(chunk, wx + bdx * off, wy + y, wz + bdz * off, logId, 0, true);
      }
      const cx = wx + bdx;
      const cz = wz + bdz;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
          this.setIfInChunk(chunk, cx + dx, wy + trunkH - 1, cz + dz, leafId, 0, false);
          if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
            this.setIfInChunk(chunk, cx + dx, wy + trunkH, cz + dz, leafId, 0, false);
          }
        }
      }
      return;
    } else if (biome === BiomeId.Jungle) {
      logId = BlockId.JungleLog;
      leafId = BlockId.JungleLeaves;
      trunkH = 8 + rng.nextInt(6);
    }

    // Standard rounded canopy (Oak / Birch / Jungle / Swamp)
    for (let y = 0; y < trunkH; y++) {
      this.setIfInChunk(chunk, wx, wy + y, wz, logId, 0, true);
    }
    for (let dy = -2; dy <= 1; dy++) {
      const ly = wy + trunkH + dy;
      const rad = dy >= 0 ? 1 : 2;
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (Math.abs(dx) === rad && Math.abs(dz) === rad && (dy === 1 || rng.chance(0.45))) continue;
          this.setIfInChunk(chunk, wx + dx, ly, wz + dz, leafId, 0, false);
          if ((biome === BiomeId.Jungle || biome === BiomeId.Swamp) && dy === -2 && (Math.abs(dx) === 2 || Math.abs(dz) === 2) && rng.chance(0.25)) {
            for (let vy = 1; vy <= 3; vy++) {
              this.setIfInChunk(chunk, wx + dx, ly - vy, wz + dz, BlockId.Vines, 0, false);
            }
          }
        }
      }
    }
  }

  private placeDesertWell(chunk: Chunk, wx: number, wy: number, wz: number): void {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        this.setIfInChunk(chunk, wx + dx, wy, wz + dz, BlockId.Sandstone);
        const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        if (edge) {
          this.setIfInChunk(chunk, wx + dx, wy + 1, wz + dz, BlockId.SandstoneSlab);
        } else if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
          this.setIfInChunk(chunk, wx + dx, wy, wz + dz, BlockId.Water, 0);
        }
      }
    }
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      this.setIfInChunk(chunk, wx + px, wy + 1, wz + pz, BlockId.Sandstone);
      this.setIfInChunk(chunk, wx + px, wy + 2, wz + pz, BlockId.Sandstone);
      this.setIfInChunk(chunk, wx + px, wy + 3, wz + pz, BlockId.Sandstone);
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        this.setIfInChunk(chunk, wx + dx, wy + 4, wz + dz, BlockId.SandstoneSlab);
      }
    }
  }

  private placeRuinedPortal(chunk: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG): void {
    const rotation = rng.nextInt(4);
    const place = (dx: number, dy: number, dz: number, id: BlockId): void => {
      const rx = rotation === 1 ? -dz : rotation === 3 ? dz : rotation === 2 ? -dx : dx;
      const rz = rotation === 1 ? dx : rotation === 3 ? -dx : rotation === 2 ? -dz : dz;
      this.setIfInChunk(chunk, wx + rx, wy + dy, wz + rz, id);
    };

    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const distance = Math.abs(dx) + Math.abs(dz);
        if (distance <= 5 && rng.chance(distance < 3 ? 0.9 : 0.55)) {
          place(dx, 0, dz, rng.chance(0.04) ? BlockId.MagmaBlock : BlockId.Netherrack);
        }
      }
    }

    for (let dx = -2; dx <= 3; dx++) {
      if (rng.chance(0.82)) place(dx, 1, 0, BlockId.Obsidian);
    }
    for (let dy = 2; dy <= 6; dy++) {
      if (rng.chance(0.78)) place(-2, dy, 0, BlockId.Obsidian);
      if (rng.chance(0.68)) place(3, dy, 0, BlockId.Obsidian);
    }
    for (let dx = -2; dx <= 3; dx++) {
      if (rng.chance(0.72)) place(dx, 6, 0, BlockId.Obsidian);
    }
    if (rng.chance(0.35)) place(2, 1, 1, BlockId.GoldBlock);

    const chestX = wx + (rotation === 0 ? 3 : rotation === 1 ? -1 : rotation === 2 ? -3 : 1);
    const chestZ = wz + (rotation === 0 ? 1 : rotation === 1 ? 3 : rotation === 2 ? -1 : -3);
    this.placeStructureChest(chunk, chestX, wy + 1, chestZ, [
      { id: ItemId.FlintAndSteel, count: 1 },
      { id: BlockId.Obsidian, count: 1 + rng.nextInt(3) },
      { id: ItemId.GoldIngot, count: 1 + rng.nextInt(3) },
      { id: ItemId.GoldenApple, count: 1 },
    ]);
  }

  private placeDungeon(chunk: Chunk, wx: number, wy: number, wz: number, rng: SeededRNG, radiusX: number, radiusZ: number): void {
    for (let dx = -radiusX; dx <= radiusX; dx++) {
      for (let dz = -radiusZ; dz <= radiusZ; dz++) {
        for (let dy = -1; dy <= 3; dy++) {
          const boundary = Math.abs(dx) === radiusX || Math.abs(dz) === radiusZ;
          const opening = boundary && dy >= 0 && dy <= 1 &&
            chunk.getBlock(wx + dx - chunk.cx * 16, wy + dy, wz + dz - chunk.cz * 16) === BlockId.Air;
          if (opening) continue;
          const wall = boundary || dy === -1 || dy === 3;
          if (wall) {
            const mat = dy === -1 && rng.chance(0.75) ? BlockId.MossyCobblestone : BlockId.Cobblestone;
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, mat);
          } else {
            this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, BlockId.Air);
          }
        }
      }
    }
    this.setIfInChunk(chunk, wx, wy, wz, BlockId.MossyCobblestone);
    this.setIfInChunk(chunk, wx, wy + 1, wz, BlockId.Torch, 0);
    const loot = [
      { id: ItemId.IronIngot, count: 1 + rng.nextInt(4) },
      { id: ItemId.Bread, count: 1 + rng.nextInt(3) },
      { id: ItemId.Gunpowder, count: 1 + rng.nextInt(4) },
      { id: ItemId.Bone, count: 2 + rng.nextInt(4) },
    ];
    this.placeStructureChest(chunk, wx - radiusX + 1, wy, wz, loot);
    if (rng.chance(0.5)) this.placeStructureChest(chunk, wx + radiusX - 1, wy, wz, loot);
  }

  private generateNether(chunk: Chunk): void {
    const baseX = chunk.cx * 16;
    const baseZ = chunk.cz * 16;

    for (let lz = 0; lz < 16; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < 16; lx++) {
        const wx = baseX + lx;
        const biome = this.sampleNetherBiome(wx, wz);
        chunk.setBiome(lx, lz, biome);
        const floorHeight = 32 + this.nNetherFloor.fbm2D(wx * 0.008, wz * 0.008, 3) * 18;
        const ceilingHeight = 111 + this.nNetherCeiling.fbm2D(wx * 0.006, wz * 0.006, 3) * 18;

        for (let y = 0; y < 128; y++) {
          if (y <= 2 || y >= 125) {
            chunk.setBlock(lx, y, lz, BlockId.Bedrock);
            continue;
          }
          if (y <= 4 || y >= 123) {
            if ((hashCoord3D(this.seed, wx, y, wz) & 1) === 0) {
              chunk.setBlock(lx, y, lz, BlockId.Bedrock);
              continue;
            }
          }

          const n = this.nNetherCaves.fbm3D(wx * 0.012, y * 0.022, wz * 0.012, 4);
          const caveDetail = this.nNetherDetail.noise3D(wx * 0.045, y * 0.055, wz * 0.045) * 0.12;
          const floorFactor = Math.max(0, floorHeight - y) * 0.055;
          const ceilFactor = Math.max(0, y - ceilingHeight) * 0.055;
          const pillarNoise = this.nNetherPillars.noise2D(wx * 0.024, wz * 0.024);
          const pillarFactor = pillarNoise > 0.34 && y > floorHeight + 4 && y < ceilingHeight - 4
            ? (pillarNoise - 0.34) * 0.8
            : 0;
          const deltaNoise = biome === BiomeId.BasaltDeltas
            ? this.nNetherPillars.noise3D(wx * 0.045, y * 0.035, wz * 0.045)
            : -1;
          const deltaSpikes = deltaNoise > 0.12 && y > floorHeight + 4 && y < 88 ? (deltaNoise - 0.12) * 1.1 : 0;
          const density = n + caveDetail + floorFactor + ceilFactor + pillarFactor + deltaSpikes;

          if (density > 0.08) {
            const oreGate = hashCoord3D(this.seed + 8181, wx, y, wz);
            if (biome === BiomeId.BasaltDeltas && deltaNoise > 0.18) {
              chunk.setBlock(lx, y, lz, (oreGate & 3) === 0 ? BlockId.Blackstone : BlockId.Basalt);
            } else if (biome === BiomeId.SoulSandValley && y < 48 && this.nDetail.noise2D(wx * 0.06, wz * 0.06) > 0.1) {
              chunk.setBlock(lx, y, lz, BlockId.SoulSand);
            } else {
              chunk.setBlock(lx, y, lz, BlockId.Netherrack);
            }
          } else if (y <= 31) {
            chunk.setBlock(lx, y, lz, BlockId.Lava, 0);
          }
        }
      }
    }

    this.placeOreVeins(chunk, BlockId.Netherrack);

    for (let lz = 0; lz < 16; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < 16; lx++) {
        const wx = baseX + lx;
        const biome = chunk.getBiome(lx, lz);
        const feature = hashCoord2D(this.seed + 9123, wx, wz);
        let surfaceFungusPlaced = false;

        for (let y = 31; y < 124; y++) {
          let block = chunk.getBlock(lx, y, lz);
          const above = chunk.getBlock(lx, y + 1, lz);
          const below = chunk.getBlock(lx, y - 1, lz);
          if (block === BlockId.Lava) continue;

          if (above === BlockId.Air && block === BlockId.Netherrack) {
            if (biome === BiomeId.SoulSandValley) {
              const material = y < 45 && (hashCoord2D(this.seed + 9013, wx, wz) & 3) !== 0
                ? BlockId.SoulSand
                : BlockId.Gravel;
              chunk.setBlock(lx, y, lz, material);
              block = material;
            } else if (biome === BiomeId.BasaltDeltas) {
              const material = (hashCoord3D(this.seed + 9014, wx, y, wz) & 3) === 0
                ? BlockId.MagmaBlock
                : BlockId.Basalt;
              chunk.setBlock(lx, y, lz, material);
              block = material;
            } else if (biome === BiomeId.CrimsonForest) {
              chunk.setBlock(lx, y, lz, BlockId.CrimsonNylium);
              block = BlockId.CrimsonNylium;
            } else if (biome === BiomeId.WarpedForest) {
              chunk.setBlock(lx, y, lz, BlockId.WarpedNylium);
              block = BlockId.WarpedNylium;
            } else if (y <= 36 && (hashCoord2D(this.seed + 9015, wx, wz) & 7) === 0) {
              chunk.setBlock(lx, y, lz, BlockId.Gravel);
              block = BlockId.Gravel;
            }

            if (!surfaceFungusPlaced && y > 32 && (feature & 127) === 0) {
              if (biome === BiomeId.CrimsonForest) {
                this.placeNetherFungus(chunk, wx, y, wz, true, feature);
                surfaceFungusPlaced = true;
              } else if (biome === BiomeId.WarpedForest) {
                this.placeNetherFungus(chunk, wx, y, wz, false, feature);
                surfaceFungusPlaced = true;
              }
            } else if (biome === BiomeId.WarpedForest && (feature & 63) === 1 && y > 32) {
              chunk.setBlock(lx, y + 1, lz, BlockId.NetherSprouts);
            }
            if (y > 68 && (hashCoord3D(this.seed + 911, wx, y, wz) & 255) < 2) {
              chunk.setBlock(lx, y + 1, lz, BlockId.Fire);
            }
          }

          if (
            block === BlockId.Air &&
            (above === BlockId.Netherrack || above === BlockId.Basalt || above === BlockId.Blackstone)
          ) {
            const glowNoise = this.nNetherOre.noise3D(wx * 0.11, y * 0.12, wz * 0.11);
            if (glowNoise > -0.35 && (hashCoord3D(this.seed + 9191, wx, y, wz) & 63) === 0) {
              chunk.setBlock(lx, y, lz, BlockId.Glowstone);
              if (below === BlockId.Air && y > 69) chunk.setBlock(lx, y - 1, lz, BlockId.Glowstone);
            }
          }
        }

        chunk.recomputeHeightColumn(lx, lz);
      }
    }

    this.generateNetherStructures(chunk);
  }

  private placeNetherFungus(chunk: Chunk, wx: number, wy: number, wz: number, crimson: boolean, feature: number): void {
    const stem = crimson ? BlockId.CrimsonStem : BlockId.WarpedStem;
    const wart = crimson ? BlockId.CrimsonWartBlock : BlockId.WarpedWartBlock;
    const height = 4 + (feature % 3);
    for (let dy = 1; dy <= height; dy++) this.setIfInChunk(chunk, wx, wy + dy, wz, stem);
    for (let dy = height - 1; dy <= height + 1; dy++) {
      const radius = dy === height + 1 ? 1 : 2;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius > 1) continue;
          this.setIfInChunk(chunk, wx + dx, wy + dy, wz + dz, wart);
        }
      }
    }
  }

  private generateNetherStructures(chunk: Chunk): void {
    const placement = JAVA_STRUCTURE_PLACEMENT.netherFortress;
    const regionX = Math.floor(chunk.cx / placement.spacing);
    const regionZ = Math.floor(chunk.cz / placement.spacing);
    for (let rz = regionZ - 1; rz <= regionZ + 1; rz++) {
      for (let rx = regionX - 1; rx <= regionX + 1; rx++) {
        const placementRng = new SeededRNG(hashCoord2D(this.seed + placement.salt, rx, rz));
        const candidate = getStructureCandidateChunk(this.seed, rx, rz, placement);
        placementRng.nextInt(placement.spacing - placement.separation);
        placementRng.nextInt(placement.spacing - placement.separation);
        const candidateChunkX = candidate.x;
        const candidateChunkZ = candidate.z;
        const wx = candidateChunkX * 16 + 8;
        const wz = candidateChunkZ * 16 + 8;
        if (Math.abs(wx - chunk.cx * 16 - 8) > 42 || Math.abs(wz - chunk.cz * 16 - 8) > 42) continue;

        const biome = this.sampleNetherBiome(wx, wz);
        const isFortress = biome === BiomeId.BasaltDeltas || placementRng.nextInt(5) < 2;
        const floorY = 54 + placementRng.nextInt(9);
        if (isFortress) {
          this.placeNetherFortress(chunk, wx, wz, floorY);
        } else {
          this.placeBastion(chunk, wx, wz, floorY, placementRng);
        }
      }
    }
  }

  private placeNetherFortress(chunk: Chunk, wx: number, wz: number, floorY: number): void {
    const bridge = (dx: number, dz: number, length: number): void => {
      for (let offset = -length; offset <= length; offset++) {
        for (let side = -2; side <= 2; side++) {
          const x = wx + dx * offset - dz * side;
          const z = wz + dz * offset + dx * side;
          const railing = Math.abs(side) === 2 && ((offset + 2 * side) & 3) !== 0;
          this.setIfInChunk(chunk, x, floorY, z, BlockId.NetherBricks);
          this.setIfInChunk(chunk, x, floorY + 1, z, railing ? BlockId.NetherBricks : BlockId.Air);
          this.setIfInChunk(chunk, x, floorY + 2, z, BlockId.Air);
          this.setIfInChunk(chunk, x, floorY + 3, z, BlockId.Air);
        }
      }
    };

    bridge(1, 0, 27);
    bridge(0, 1, 19);
    for (const [dx, dz] of [[-24, 0], [24, 0], [0, -16], [0, 16]]) {
      this.placeNetherFortressTower(chunk, wx + dx, wz + dz, floorY);
    }
    for (const offset of [-24, -12, 12, 24]) {
      for (const side of [-2, 2]) {
        const x = wx + offset;
        const z = wz + side;
        for (let y = floorY - 1; y > 31; y--) {
          const lx = x - chunk.cx * 16;
          const lz = z - chunk.cz * 16;
          if (lx < 0 || lx >= 16 || lz < 0 || lz >= 16) break;
          const block = chunk.getBlock(lx, y, lz);
          if (block !== BlockId.Air && block !== BlockId.Lava) break;
          this.setIfInChunk(chunk, x, y, z, BlockId.NetherBricks);
        }
      }
    }
  }

  private placeNetherFortressTower(chunk: Chunk, wx: number, wz: number, floorY: number): void {
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        const wall = Math.abs(dx) === 4 || Math.abs(dz) === 4;
        this.setIfInChunk(chunk, wx + dx, floorY, wz + dz, BlockId.NetherBricks);
        for (let dy = 1; dy <= 10; dy++) {
          const window = dy >= 4 && dy <= 6 && (Math.abs(dx) === 4 || Math.abs(dz) === 4) && ((dx + dz) & 1) === 0;
          if (wall && !window) this.setIfInChunk(chunk, wx + dx, floorY + dy, wz + dz, BlockId.NetherBricks);
          else this.setIfInChunk(chunk, wx + dx, floorY + dy, wz + dz, BlockId.Air);
        }
        if (Math.abs(dx) === 4 || Math.abs(dz) === 4) {
          this.setIfInChunk(chunk, wx + dx, floorY + 11, wz + dz, ((dx + dz) & 1) === 0 ? BlockId.NetherBricks : BlockId.Air);
        }
      }
    }
  }

  private placeBastion(chunk: Chunk, wx: number, wz: number, floorY: number, rng: SeededRNG): void {
    this.placeBastionRoom(chunk, wx, wz, floorY, 10, 6, 8);
    this.placeBastionRoom(chunk, wx - 9, wz - 10, floorY, 5, 5, 6);
    this.placeBastionRoom(chunk, wx + 9, wz - 10, floorY, 5, 5, 6);
    this.placeBastionRoom(chunk, wx, wz + 10, floorY, 7, 5, 7);
    this.setIfInChunk(chunk, wx, floorY + 1, wz, BlockId.GoldBlock);
    this.setIfInChunk(chunk, wx + 1, floorY + 1, wz, BlockId.MagmaBlock);
    this.placeStructureChest(chunk, wx - 2, floorY + 1, wz, [
      { id: ItemId.GoldIngot, count: 3 + rng.nextInt(6) },
      { id: ItemId.IronIngot, count: 2 + rng.nextInt(4) },
      { id: ItemId.Quartz, count: 2 + rng.nextInt(5) },
    ]);
    if (rng.chance(0.6)) {
      this.placeStructureChest(chunk, wx + 2, floorY + 1, wz, [
        { id: ItemId.GoldIngot, count: 2 + rng.nextInt(5) },
        { id: ItemId.Quartz, count: 2 + rng.nextInt(4) },
        { id: ItemId.Diamond, count: 1 + rng.nextInt(2) },
      ]);
    }
  }

  private placeBastionRoom(chunk: Chunk, wx: number, wz: number, floorY: number, radiusX: number, radiusZ: number, height: number): void {
    for (let dx = -radiusX; dx <= radiusX; dx++) {
      for (let dz = -radiusZ; dz <= radiusZ; dz++) {
        const edge = Math.abs(dx) === radiusX || Math.abs(dz) === radiusZ;
        this.setIfInChunk(chunk, wx + dx, floorY, wz + dz, BlockId.Blackstone);
        for (let dy = 1; dy <= height; dy++) {
          const damaged = (hashCoord3D(this.seed + 30303, wx + dx, floorY + dy, wz + dz) & 7) === 0;
          const block = edge && !damaged && dy < height ? BlockId.Blackstone : BlockId.Air;
          this.setIfInChunk(chunk, wx + dx, floorY + dy, wz + dz, block);
        }
        if (edge && (hashCoord3D(this.seed + 30304, wx + dx, floorY + height + 1, wz + dz) & 3) !== 0) {
          this.setIfInChunk(chunk, wx + dx, floorY + height + 1, wz + dz, BlockId.Blackstone);
        }
      }
    }
  }
}
