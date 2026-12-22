import { BlockId, getBlockDef } from '../registry/blocks';
import { BiomeId } from '../registry/biomes';
import { initChunkLighting } from './Lighting';

export const CHUNK_W = 16;
export const CHUNK_H = 256;
export const SUBCHUNK_H = 16;
export const SUBCHUNK_COUNT = CHUNK_H / SUBCHUNK_H; // 16
export const SUBCHUNK_VOL = CHUNK_W * SUBCHUNK_H * CHUNK_W; // 4096

export type DimensionId = 'overworld' | 'nether';

export interface FurnaceState {
  input: { id: number; count: number; durability?: number } | null;
  fuel: { id: number; count: number; durability?: number } | null;
  output: { id: number; count: number; durability?: number } | null;
  burnTime: number;
  burnMax: number;
  cookTime: number;
}

export interface ChestState {
  slots: Array<{ id: number; count: number; durability?: number } | null>;
}

export type BlockEntityData =
  | { type: 'furnace'; state: FurnaceState }
  | { type: 'chest'; state: ChestState };

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function subIdx(lx: number, ly: number, lz: number): number {
  return (ly << 8) | (lz << 4) | lx;
}

export class SubChunk {
  blocks: Uint16Array;
  meta: Uint8Array;
  /** Upper nibble (4..7): skyLight (0..15), Lower nibble (0..3): blockLight (0..15) */
  light: Uint8Array;
  nonAirCount = 0;

  constructor(
    defaultSkyLight = 15,
    blocks?: Uint16Array,
    meta?: Uint8Array,
    light?: Uint8Array
  ) {
    this.blocks = blocks ?? new Uint16Array(SUBCHUNK_VOL);
    this.meta = meta ?? new Uint8Array(SUBCHUNK_VOL);
    this.light = light ?? new Uint8Array(SUBCHUNK_VOL);
    if (!light && defaultSkyLight > 0) {
      this.light.fill((defaultSkyLight & 15) << 4);
    }
  }

  getBlock(lx: number, ly: number, lz: number): number {
    return this.blocks[subIdx(lx, ly, lz)];
  }

  setBlock(lx: number, ly: number, lz: number, id: number, m = 0): void {
    const i = subIdx(lx, ly, lz);
    const old = this.blocks[i];
    if (old === 0 && id !== 0) this.nonAirCount++;
    else if (old !== 0 && id === 0) this.nonAirCount--;
    this.blocks[i] = id;
    this.meta[i] = m;
  }

  getMeta(lx: number, ly: number, lz: number): number {
    return this.meta[subIdx(lx, ly, lz)];
  }

  setMeta(lx: number, ly: number, lz: number, m: number): void {
    this.meta[subIdx(lx, ly, lz)] = m;
  }

  getSkyLight(lx: number, ly: number, lz: number): number {
    return (this.light[subIdx(lx, ly, lz)] >> 4) & 15;
  }

  setSkyLight(lx: number, ly: number, lz: number, v: number): void {
    const i = subIdx(lx, ly, lz);
    this.light[i] = ((v & 15) << 4) | (this.light[i] & 15);
  }

  getBlockLight(lx: number, ly: number, lz: number): number {
    return this.light[subIdx(lx, ly, lz)] & 15;
  }

  setBlockLight(lx: number, ly: number, lz: number, v: number): void {
    const i = subIdx(lx, ly, lz);
    this.light[i] = (this.light[i] & 0xf0) | (v & 15);
  }
}

export class Chunk {
  readonly cx: number;
  readonly cz: number;
  dimension: DimensionId;
  readonly subChunks: Array<SubChunk | null> = new Array(SUBCHUNK_COUNT).fill(null);
  biomes: Uint8Array;
  /** Highest solid/light-blocking Y + 1 per column (0..256) */
  heightMap: Uint16Array;
  readonly dirtySubChunks = new Uint8Array(SUBCHUNK_COUNT); // 1 = needs remesh
  readonly meshRevision = new Uint32Array(SUBCHUNK_COUNT);
  readonly meshUploadedSubChunks = new Uint8Array(SUBCHUNK_COUNT); // 1 = renderer has geometry for this section
  readonly blockEntities = new Map<string, BlockEntityData>();
  private readonly skyLightValues = new Uint8Array(CHUNK_H * CHUNK_W * CHUNK_W);
  private skyLightInitialized = false;
  modified = false;
  populated = false;
  lit = false;

  constructor(
    cx: number,
    cz: number,
    biomes?: Uint8Array,
    heightMap?: Uint16Array,
    dimension: DimensionId = 'overworld'
  ) {
    this.cx = cx;
    this.cz = cz;
    this.dimension = dimension;
    this.biomes = biomes ?? new Uint8Array(CHUNK_W * CHUNK_W);
    this.heightMap = heightMap ?? new Uint16Array(CHUNK_W * CHUNK_W);
    if (!biomes) this.biomes.fill(BiomeId.Plains);
    this.dirtySubChunks.fill(1);
  }

  getOrCreateSubChunk(sy: number, defaultSkyLight = this.dimension === 'overworld' ? 15 : 0): SubChunk {
    let sc = this.subChunks[sy];
    if (!sc) {
      sc = new SubChunk(defaultSkyLight);
      this.subChunks[sy] = sc;
    }
    return sc;
  }

  getBlock(lx: number, y: number, lz: number): number {
    if (y < 0 || y >= CHUNK_H) return BlockId.Air;
    const sc = this.subChunks[y >> 4];
    if (!sc) return BlockId.Air;
    return sc.getBlock(lx & 15, y & 15, lz & 15);
  }

  getMeta(lx: number, y: number, lz: number): number {
    if (y < 0 || y >= CHUNK_H) return 0;
    const sc = this.subChunks[y >> 4];
    if (!sc) return 0;
    return sc.getMeta(lx & 15, y & 15, lz & 15);
  }

  setBlock(lx: number, y: number, lz: number, id: number, meta = 0): void {
    if (y < 0 || y >= CHUNK_H) return;
    const sy = y >> 4;
    let sc = this.subChunks[sy];
    if (!sc) {
      if (id === BlockId.Air) return;
      sc = this.getOrCreateSubChunk(sy, this.dimension === 'overworld' ? 15 : 0);
    }
    sc.setBlock(lx & 15, y & 15, lz & 15, id, meta);
    this.markSubChunkDirty(sy);
  }

  setMeta(lx: number, y: number, lz: number, meta: number): void {
    if (y < 0 || y >= CHUNK_H) return;
    const sy = y >> 4;
    const sc = this.subChunks[sy];
    if (!sc) return;
    sc.setMeta(lx & 15, y & 15, lz & 15, meta);
    this.markSubChunkDirty(sy);
  }

  getSkyLight(lx: number, y: number, lz: number): number {
    if (y < 0) return 0;
    if (y >= CHUNK_H) return this.dimension === 'overworld' ? 15 : 0;
    const sc = this.subChunks[y >> 4];
    if (!sc) {
      if (this.skyLightInitialized) {
        return this.skyLightValues[(y << 8) | ((lz & 15) << 4) | (lx & 15)];
      }
      return this.dimension === 'overworld' && y >= this.getHeight(lx, lz) ? 15 : 0;
    }
    return sc.getSkyLight(lx & 15, y & 15, lz & 15);
  }

  initializeSkyLight(lx: number, y: number, lz: number, value: number): void {
    this.skyLightValues[(y << 8) | ((lz & 15) << 4) | (lx & 15)] = value & 15;
    this.subChunks[y >> 4]?.setSkyLight(lx & 15, y & 15, lz & 15, value);
  }

  finishSkyLightInitialization(): void {
    this.skyLightInitialized = true;
  }

  setSkyLight(lx: number, y: number, lz: number, val: number): void {
    if (y < 0 || y >= CHUNK_H) return;
    const sy = y >> 4;
    const sc = this.getOrCreateSubChunk(sy, 0);
    this.skyLightValues[(y << 8) | ((lz & 15) << 4) | (lx & 15)] = val & 15;
    sc.setSkyLight(lx & 15, y & 15, lz & 15, val);
    this.markSubChunkDirty(sy);
  }

  getBlockLight(lx: number, y: number, lz: number): number {
    if (y < 0 || y >= CHUNK_H) return 0;
    const sc = this.subChunks[y >> 4];
    if (!sc) return 0;
    return sc.getBlockLight(lx & 15, y & 15, lz & 15);
  }

  setBlockLight(lx: number, y: number, lz: number, val: number): void {
    if (y < 0 || y >= CHUNK_H) return;
    const sy = y >> 4;
    const sc = this.getOrCreateSubChunk(sy, this.dimension === 'overworld' ? 15 : 0);
    sc.setBlockLight(lx & 15, y & 15, lz & 15, val);
    this.markSubChunkDirty(sy);
  }

  getBiome(lx: number, lz: number): BiomeId {
    return this.biomes[((lz & 15) << 4) | (lx & 15)] as BiomeId;
  }

  setBiome(lx: number, lz: number, b: BiomeId): void {
    this.biomes[((lz & 15) << 4) | (lx & 15)] = b;
  }

  getHeight(lx: number, lz: number): number {
    return this.heightMap[((lz & 15) << 4) | (lx & 15)];
  }

  recomputeHeightColumn(lx: number, lz: number): number {
    let top = 0;
    for (let sy = SUBCHUNK_COUNT - 1; sy >= 0; sy--) {
      const sc = this.subChunks[sy];
      if (!sc || sc.nonAirCount === 0) continue;
      for (let ly = SUBCHUNK_H - 1; ly >= 0; ly--) {
        const id = sc.getBlock(lx, ly, lz);
        if (id !== BlockId.Air && getBlockDef(id).lightOpacity > 0) {
          top = sy * SUBCHUNK_H + ly + 1;
          this.heightMap[((lz & 15) << 4) | (lx & 15)] = top;
          return top;
        }
      }
    }
    this.heightMap[((lz & 15) << 4) | (lx & 15)] = 0;
    return 0;
  }

  recomputeHeightMap(): void {
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        this.recomputeHeightColumn(lx, lz);
      }
    }
  }

  markAllDirty(): void {
    for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) this.markSubChunkDirty(sy);
  }

  markSubChunkDirty(sy: number): void {
    this.dirtySubChunks[sy] = 1;
    this.meshRevision[sy] = (this.meshRevision[sy] + 1) >>> 0;
  }
}

export interface SerializedChunk {
  cx: number;
  cz: number;
  dimension?: DimensionId;
  biomes: number[];
  sections: Array<{
    sy: number;
    rleBlocks: number[]; // [count, blockId, meta, count, blockId, meta, ...]
  }>;
  blockEntities: Array<{ key: string; data: BlockEntityData }>;
}

export function serializeChunk(chunk: Chunk, dimension: DimensionId = chunk.dimension): SerializedChunk {
  const sections: SerializedChunk['sections'] = [];
  for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
    const sc = chunk.subChunks[sy];
    if (!sc || sc.nonAirCount === 0) continue;
    const rle: number[] = [];
    let curId = sc.blocks[0];
    let curMeta = sc.meta[0];
    let run = 1;
    for (let i = 1; i < SUBCHUNK_VOL; i++) {
      if (sc.blocks[i] === curId && sc.meta[i] === curMeta) {
        run++;
      } else {
        rle.push(run, curId, curMeta);
        curId = sc.blocks[i];
        curMeta = sc.meta[i];
        run = 1;
      }
    }
    rle.push(run, curId, curMeta);
    sections.push({ sy, rleBlocks: rle });
  }

  const blockEntities: SerializedChunk['blockEntities'] = [];
  chunk.blockEntities.forEach((data, key) => {
    blockEntities.push({ key, data });
  });

  return {
    cx: chunk.cx,
    cz: chunk.cz,
    dimension,
    biomes: Array.from(chunk.biomes),
    sections,
    blockEntities,
  };
}

export function deserializeChunk(data: SerializedChunk, fallbackDimension: DimensionId = 'overworld'): Chunk {
  const dimension = data.dimension ?? fallbackDimension;
  const chunk = new Chunk(data.cx, data.cz, undefined, undefined, dimension);
  chunk.biomes.set(data.biomes);
  for (const sec of data.sections) {
    const sc = chunk.getOrCreateSubChunk(sec.sy, dimension === 'overworld' ? 15 : 0);
    let idx = 0;
    const rle = sec.rleBlocks;
    for (let p = 0; p < rle.length; p += 3) {
      const count = rle[p];
      const id = rle[p + 1];
      const m = rle[p + 2];
      for (let k = 0; k < count && idx < SUBCHUNK_VOL; k++) {
        sc.blocks[idx] = id;
        sc.meta[idx] = m;
        if (id !== 0) sc.nonAirCount++;
        idx++;
      }
    }
  }
  for (const be of data.blockEntities) {
    chunk.blockEntities.set(be.key, be.data);
  }
  chunk.recomputeHeightMap();
  initChunkLighting(chunk, dimension);
  chunk.populated = true;
  chunk.lit = true;
  chunk.modified = true;
  return chunk;
}
