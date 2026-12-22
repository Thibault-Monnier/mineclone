import { DimensionId, SUBCHUNK_COUNT, SerializedChunk } from '../world/Chunk';
import { WorldGenerator, WorldType } from '../world/WorldGen';

export interface GenerateChunkRequest {
  type: 'generate';
  jobId: number;
  cx: number;
  cz: number;
  seed: string | number;
  worldType: WorldType;
  dimension: DimensionId;
}

export interface GeneratedSubChunkTransfer {
  sy: number;
  blocks: ArrayBuffer;
  meta: ArrayBuffer;
  light: ArrayBuffer;
  nonAirCount: number;
}

export interface GenerateChunkResponse {
  type: 'generated';
  jobId: number;
  cx: number;
  cz: number;
  dimension: DimensionId;
  biomes: ArrayBuffer;
  heightMap: ArrayBuffer;
  sections: GeneratedSubChunkTransfer[];
  blockEntities: SerializedChunk['blockEntities'];
}

export interface GenerateChunkErrorResponse {
  type: 'error';
  jobId: number;
  message: string;
}

const genCache = new Map<string, WorldGenerator>();
const MAX_CACHED_GENERATORS = 4;

function getTransferableBuffer(buffer: ArrayBufferLike): ArrayBuffer {
  if (buffer instanceof ArrayBuffer) return buffer;
  throw new TypeError('Generated chunk data must use transferable ArrayBuffers.');
}

function getGen(seed: string | number, worldType: WorldType): WorldGenerator {
  const key = `${seed}|${worldType}`;
  let g = genCache.get(key);
  if (g) {
    genCache.delete(key);
    genCache.set(key, g);
    return g;
  }

  g = new WorldGenerator(seed, worldType);
  genCache.set(key, g);
  if (genCache.size > MAX_CACHED_GENERATORS) {
    const oldestKey = genCache.keys().next().value;
    if (oldestKey !== undefined) genCache.delete(oldestKey);
  }
  return g;
}

self.onmessage = (ev: MessageEvent<GenerateChunkRequest>) => {
  const msg = ev.data;
  if (msg.type !== 'generate') return;

  try {
    const gen = getGen(msg.seed, msg.worldType);
    const chunk = gen.generateChunk(msg.cx, msg.cz, msg.dimension);

    const sections: GeneratedSubChunkTransfer[] = [];
    const biomes = getTransferableBuffer(chunk.biomes.buffer);
    const heightMap = getTransferableBuffer(chunk.heightMap.buffer);
    const transfers: Transferable[] = [biomes, heightMap];

    for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
      const sc = chunk.subChunks[sy];
      if (!sc) continue;
      const blocks = getTransferableBuffer(sc.blocks.buffer);
      const meta = getTransferableBuffer(sc.meta.buffer);
      const light = getTransferableBuffer(sc.light.buffer);
      sections.push({
        sy,
        blocks,
        meta,
        light,
        nonAirCount: sc.nonAirCount,
      });
      transfers.push(blocks, meta, light);
    }

    const blockEntities: SerializedChunk['blockEntities'] = [];
    chunk.blockEntities.forEach((data, key) => blockEntities.push({ key, data }));

    const resp: GenerateChunkResponse = {
      type: 'generated',
      jobId: msg.jobId,
      cx: chunk.cx,
      cz: chunk.cz,
      dimension: msg.dimension,
      biomes,
      heightMap,
      sections,
      blockEntities,
    };

    (self as unknown as Worker).postMessage(resp, transfers);
  } catch (error) {
    const response: GenerateChunkErrorResponse = {
      type: 'error',
      jobId: msg.jobId,
      message: error instanceof Error ? error.message : String(error),
    };
    (self as unknown as Worker).postMessage(response);
  }
};
