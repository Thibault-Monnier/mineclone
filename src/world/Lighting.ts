import { ALL_BLOCKS, BlockId } from '../registry/blocks';
import { CHUNK_H, Chunk, DimensionId } from './Chunk';

export interface WorldAccess {
  getChunk(cx: number, cz: number): Chunk | undefined;
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
  getSkyLight(wx: number, wy: number, wz: number): number;
  setSkyLight(wx: number, wy: number, wz: number, val: number): void;
  getBlockLight(wx: number, wy: number, wz: number): number;
  setBlockLight(wx: number, wy: number, wz: number, val: number): void;
  markSubChunkDirty(wx: number, wy: number, wz: number): void;
}

const DIRS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

const MAX_BLOCK_ID = ALL_BLOCKS.reduce((max, block) => Math.max(max, block.id), 0);
const LIGHT_OPACITY = new Uint8Array(MAX_BLOCK_ID + 1);
const LIGHT_EMISSION = new Uint8Array(MAX_BLOCK_ID + 1);
for (const block of ALL_BLOCKS) {
  LIGHT_OPACITY[block.id] = block.lightOpacity;
  LIGHT_EMISSION[block.id] = block.lightEmission;
}

function getOpacity(blockId: number): number {
  return LIGHT_OPACITY[blockId] ?? 0;
}

function getEmission(blockId: number, meta = 0): number {
  if (blockId === BlockId.RedstoneOre) return (meta & 4) !== 0 ? 9 : 0;
  return LIGHT_EMISSION[blockId] ?? 0;
}

/**
 * Fast initial lighting pass for a single freshly generated chunk (runs in worker or main thread).
 */
export function initChunkLighting(chunk: Chunk, dimension: DimensionId): void {
  const isOverworld = dimension === 'overworld';
  const subChunks = chunk.subChunks;
  const skyVals = chunk.skyLightValues;
  let highestSubChunk = subChunks.length - 1;
  while (highestSubChunk >= 0 && !subChunks[highestSubChunk]) highestSubChunk--;
  if (isOverworld) {
    skyVals.fill(15, (highestSubChunk + 1) * 16 * 256);
  }

  // Ring/flat array queues storing packed local coords: (y << 8) | (lz << 4) | lx
  const skyQueue: number[] = [];
  const blockQueue: number[] = [];

  for (let lz = 0; lz < 16; lz++) {
    const lzShift = lz << 4;
    for (let lx = 0; lx < 16; lx++) {
      let sky = isOverworld ? 15 : 0;
      let height = 0;
      const colIdx = lzShift | lx;
      for (let sy = highestSubChunk; sy >= 0; sy--) {
        const sc = subChunks[sy];
        const yBase = sy << 4;
        if (!sc) {
          if (isOverworld) {
            if (sky > 0) {
              for (let ly = 15; ly >= 0; ly--) {
                skyVals[((yBase + ly) << 8) | colIdx] = sky;
              }
            }
          }
          continue;
        }
        const scBlocks = sc.blocks;
        const scLight = sc.light;
        for (let ly = 15; ly >= 0; ly--) {
          const y = yBase + ly;
          const idx = (ly << 8) | colIdx;
          const id = scBlocks[idx];
          const opacity = id === BlockId.Air ? 0 : getOpacity(id);
          if (height === 0 && opacity > 0) height = y + 1;
          if (isOverworld) {
            sky = opacity >= 15 ? 0 : Math.max(0, sky - opacity);
            skyVals[(y << 8) | colIdx] = sky;
          }

          if (id === BlockId.Air) {
            scLight[idx] = sky << 4;
            continue;
          }
          const emit = getEmission(id, sc.meta[idx]);
          scLight[idx] = (sky << 4) | emit;
          if (emit > 0) {
            blockQueue.push((y << 8) | colIdx);
          }
        }
      }
      chunk.heightMap[colIdx] = height;
    }
  }
  chunk.finishSkyLightInitialization();

  // Seed sky BFS along height transitions & attenuated columns inside chunk
  if (isOverworld) {
    for (let lz = 0; lz < 16; lz++) {
      const lzShift = lz << 4;
      for (let lx = 0; lx < 16; lx++) {
        const colIdx = lzShift | lx;
        const h = chunk.heightMap[colIdx];
        let maxNeighborH = h;
        if (lx > 0 && chunk.heightMap[colIdx - 1] > maxNeighborH) maxNeighborH = chunk.heightMap[colIdx - 1];
        if (lx < 15 && chunk.heightMap[colIdx + 1] > maxNeighborH) maxNeighborH = chunk.heightMap[colIdx + 1];
        if (lz > 0 && chunk.heightMap[colIdx - 16] > maxNeighborH) maxNeighborH = chunk.heightMap[colIdx - 16];
        if (lz < 15 && chunk.heightMap[colIdx + 16] > maxNeighborH) maxNeighborH = chunk.heightMap[colIdx + 16];

        const topCheck = Math.min(CHUNK_H - 1, maxNeighborH);
        for (let y = Math.max(0, h - 1); y <= topCheck; y++) {
          if (skyVals[(y << 8) | colIdx] > 1) {
            skyQueue.push((y << 8) | colIdx);
          }
        }
        // Also seed where leaves/water attenuated skyLight above cave mouths
        for (let y = Math.max(0, h - 24); y < h; y++) {
          const sl = skyVals[(y << 8) | colIdx];
          if (sl > 1 && sl < 15) {
            skyQueue.push((y << 8) | colIdx);
          }
        }
      }
    }

    // BFS Skylight inside chunk (direct array reads, unrolled neighbor checks)
    let head = 0;
    const dxArr = [1, -1, 0, 0, 0, 0];
    const dyArr = [0, 0, 1, -1, 0, 0];
    const dzArr = [0, 0, 0, 0, 1, -1];
    while (head < skyQueue.length) {
      const packed = skyQueue[head++];
      const lx = packed & 15;
      const lz = (packed >> 4) & 15;
      const y = packed >> 8;
      const cur = skyVals[packed];
      if (cur <= 1) continue;

      for (let d = 0; d < 6; d++) {
        const nx = lx + dxArr[d];
        const ny = y + dyArr[d];
        const nz = lz + dzArr[d];
        if ((nx | nz) < 0 || nx >= 16 || nz >= 16 || ny < 0 || ny >= CHUNK_H) continue;
        const nIdx = (ny << 8) | (nz << 4) | nx;
        const nsc = subChunks[ny >> 4];
        const localIdx = ((ny & 15) << 8) | (nz << 4) | nx;
        const nid = nsc ? nsc.blocks[localIdx] : BlockId.Air;
        const op = nid === BlockId.Air ? 0 : getOpacity(nid);
        const nextVal = cur === 15 && d === 3 && op === 0 ? 15 : cur - (op > 1 ? op : 1);
        if (nextVal > skyVals[nIdx]) {
          skyVals[nIdx] = nextVal;
          const targetSc = nsc ?? chunk.getOrCreateSubChunk(ny >> 4, 0);
          targetSc.light[localIdx] = (nextVal << 4) | (targetSc.light[localIdx] & 0x0f);
          if (nextVal > 1) {
            skyQueue.push(nIdx);
          }
        }
      }
    }
  }

  // BFS Blocklight inside chunk
  let bHead = 0;
  while (bHead < blockQueue.length) {
    const packed = blockQueue[bHead++];
    const lx = packed & 15;
    const lz = (packed >> 4) & 15;
    const y = packed >> 8;
    const cur = chunk.getBlockLight(lx, y, lz);
    if (cur <= 1) continue;

    for (const [dx, dy, dz] of DIRS) {
      const nx = lx + dx;
      const ny = y + dy;
      const nz = lz + dz;
      if (nx < 0 || nx >= 16 || nz < 0 || nz >= 16 || ny < 0 || ny >= CHUNK_H) continue;
      const nid = chunk.getBlock(nx, ny, nz);
      const op = Math.max(1, getOpacity(nid));
      const nextVal = cur - op;
      if (nextVal > chunk.getBlockLight(nx, ny, nz)) {
        chunk.setBlockLight(nx, ny, nz, nextVal);
        if (nextVal > 1) {
          blockQueue.push((ny << 8) | (nz << 4) | nx);
        }
      }
    }
  }

  chunk.lit = true;
}

/**
 * Propagates light from a chunk's borders into its loaded neighbors so cave mouths/torches near chunk edges bleed seamlessly!
 */
export function stitchChunkBorderLighting(world: WorldAccess, chunk: Chunk, dimension: DimensionId): void {
  const baseX = chunk.cx * 16;
  const baseZ = chunk.cz * 16;
  const isOverworld = dimension === 'overworld';
  const skyQueue: Array<[number, number, number]> = [];
  const blockQueue: Array<[number, number, number]> = [];
  const edges = [
    { lx: 0, lz: 0, dx: -1, dz: 0, horizontal: true },
    { lx: 15, lz: 0, dx: 1, dz: 0, horizontal: true },
    { lx: 0, lz: 0, dx: 0, dz: -1, horizontal: false },
    { lx: 0, lz: 15, dx: 0, dz: 1, horizontal: false },
  ] as const;

  for (const edge of edges) {
    const ncx = chunk.cx + edge.dx;
    const ncz = chunk.cz + edge.dz;
    const neighbor = world.getChunk(ncx, ncz);
    if (!neighbor?.lit) continue;

    for (let i = 0; i < 16; i++) {
      const lx = edge.horizontal ? edge.lx : i;
      const lz = edge.horizontal ? i : edge.lz;
      const nlx = edge.horizontal ? (edge.dx > 0 ? 0 : 15) : i;
      const nlz = edge.horizontal ? i : (edge.dz > 0 ? 0 : 15);
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const nwx = wx + edge.dx;
      const nwz = wz + edge.dz;
      const maxH = Math.max(chunk.getHeight(lx, lz), neighbor.getHeight(nlx, nlz));

      for (let sy = 0; sy < 16; sy++) {
        const sc = chunk.subChunks[sy];
        const nsc = neighbor.subChunks[sy];
        const yBase = sy << 4;
        if (!sc && !nsc && (!isOverworld || yBase >= maxH)) continue;

        for (let ly = 0; ly < 16; ly++) {
          const y = yBase + ly;
          if (isOverworld && (sc || nsc || y < maxH)) {
            const sSky = sc ? sc.getSkyLight(lx, ly, lz) : chunk.getSkyLight(lx, y, lz);
            const nSky = nsc ? nsc.getSkyLight(nlx, ly, nlz) : neighbor.getSkyLight(nlx, y, nlz);
            if (sSky > nSky + 1) {
              const nid = nsc ? nsc.getBlock(nlx, ly, nlz) : BlockId.Air;
              const op = nid === BlockId.Air ? 0 : getOpacity(nid);
              if (sSky - (op > 1 ? op : 1) > nSky) skyQueue.push([wx, y, wz]);
            } else if (nSky > sSky + 1) {
              const sid = sc ? sc.getBlock(lx, ly, lz) : BlockId.Air;
              const op = sid === BlockId.Air ? 0 : getOpacity(sid);
              if (nSky - (op > 1 ? op : 1) > sSky) skyQueue.push([nwx, y, nwz]);
            }
          }

          if (sc || nsc) {
            const sBlk = sc ? sc.getBlockLight(lx, ly, lz) : 0;
            const nBlk = nsc ? nsc.getBlockLight(nlx, ly, nlz) : 0;
            if (sBlk > nBlk + 1) {
              const nid = nsc ? nsc.getBlock(nlx, ly, nlz) : BlockId.Air;
              const op = nid === BlockId.Air ? 0 : getOpacity(nid);
              if (sBlk - (op > 1 ? op : 1) > nBlk) blockQueue.push([wx, y, wz]);
            } else if (nBlk > sBlk + 1) {
              const sid = sc ? sc.getBlock(lx, ly, lz) : BlockId.Air;
              const op = sid === BlockId.Air ? 0 : getOpacity(sid);
              if (nBlk - (op > 1 ? op : 1) > sBlk) blockQueue.push([nwx, y, nwz]);
            }
          }
        }
      }
    }
  }

  if (isOverworld && skyQueue.length > 0) {
    propagateSkyLightBFS(world, skyQueue);
  }
  if (blockQueue.length > 0) {
    propagateBlockLightBFS(world, blockQueue);
  }
}

function markNeighborsDirty(world: WorldAccess, wx: number, wy: number, wz: number): void {
  world.markSubChunkDirty(wx, wy, wz);
  for (const [dx, dy, dz] of DIRS) {
    world.markSubChunkDirty(wx + dx, wy + dy, wz + dz);
  }
}

function propagateSkyLightBFS(world: WorldAccess, queue: Array<[number, number, number]>): void {
  let head = 0;
  while (head < queue.length) {
    const [wx, wy, wz] = queue[head++];
    const cur = world.getSkyLight(wx, wy, wz);
    if (cur <= 1) continue;

    for (const [dx, dy, dz] of DIRS) {
      const nx = wx + dx;
      const ny = wy + dy;
      const nz = wz + dz;
      if (ny < 0 || ny >= CHUNK_H) continue;
      if (!world.getChunk(nx >> 4, nz >> 4)) continue;

      const nid = world.getBlock(nx, ny, nz);
      const op = getOpacity(nid);
      // Downward unobstructed sky ray with light 15 stays 15
      const stepCost = (dy === -1 && cur === 15 && op === 0) ? 0 : Math.max(1, op);
      const nextVal = cur - stepCost;
      if (nextVal > world.getSkyLight(nx, ny, nz)) {
        world.setSkyLight(nx, ny, nz, nextVal);
        markNeighborsDirty(world, nx, ny, nz);
        if (nextVal > 1) queue.push([nx, ny, nz]);
      }
    }
  }
}

function propagateBlockLightBFS(world: WorldAccess, queue: Array<[number, number, number]>): void {
  let head = 0;
  while (head < queue.length) {
    const [wx, wy, wz] = queue[head++];
    const cur = world.getBlockLight(wx, wy, wz);
    if (cur <= 1) continue;

    for (const [dx, dy, dz] of DIRS) {
      const nx = wx + dx;
      const ny = wy + dy;
      const nz = wz + dz;
      if (ny < 0 || ny >= CHUNK_H) continue;
      if (!world.getChunk(nx >> 4, nz >> 4)) continue;

      const nid = world.getBlock(nx, ny, nz);
      const op = Math.max(1, getOpacity(nid));
      const nextVal = cur - op;
      if (nextVal > world.getBlockLight(nx, ny, nz)) {
        world.setBlockLight(nx, ny, nz, nextVal);
        markNeighborsDirty(world, nx, ny, nz);
        if (nextVal > 1) queue.push([nx, ny, nz]);
      }
    }
  }
}

/**
 * Updates sky light and block light incrementally whenever a block at (wx, wy, wz) changes.
 */
export function updateLightForBlockChange(
  world: WorldAccess,
  wx: number,
  wy: number,
  wz: number,
  oldId: number,
  newId: number,
  dimension: DimensionId,
  oldMeta = 0,
  newMeta = 0
): void {
  const oldEmit = getEmission(oldId, oldMeta);
  const newEmit = getEmission(newId, newMeta);
  const oldOp = getOpacity(oldId);
  const newOp = getOpacity(newId);

  // 1. Block Light Update
  if (oldEmit !== newEmit || oldOp !== newOp) {
    const oldVal = world.getBlockLight(wx, wy, wz);
    const removeQueue: Array<[number, number, number, number]> = [];
    const relightQueue: Array<[number, number, number]> = [];

    if (oldVal > 0 && (newOp > oldOp || oldEmit > newEmit)) {
      removeQueue.push([wx, wy, wz, oldVal]);
      world.setBlockLight(wx, wy, wz, 0);
      markNeighborsDirty(world, wx, wy, wz);

      let head = 0;
      while (head < removeQueue.length) {
        const [cx, cy, cz, prevVal] = removeQueue[head++];
        for (const [dx, dy, dz] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          const nz = cz + dz;
          if (ny < 0 || ny >= CHUNK_H) continue;
          if (!world.getChunk(nx >> 4, nz >> 4)) continue;
          const nVal = world.getBlockLight(nx, ny, nz);
          if (nVal !== 0 && nVal < prevVal) {
            world.setBlockLight(nx, ny, nz, 0);
            markNeighborsDirty(world, nx, ny, nz);
            // If neighbor itself emits light, re-seed it!
            const nEmit = getEmission(world.getBlock(nx, ny, nz), world.getMeta(nx, ny, nz));
            if (nEmit > 0) {
              world.setBlockLight(nx, ny, nz, nEmit);
              relightQueue.push([nx, ny, nz]);
            }
            if (nVal > 1) {
              removeQueue.push([nx, ny, nz, nVal]);
            }
          } else if (nVal >= prevVal) {
            relightQueue.push([nx, ny, nz]);
          }
        }
      }
    }

    if (newEmit > 0) {
      world.setBlockLight(wx, wy, wz, newEmit);
      markNeighborsDirty(world, wx, wy, wz);
      relightQueue.push([wx, wy, wz]);
    } else if (newOp < oldOp) {
      // Transparent opening: pull light from surrounding brighter blocks
      for (const [dx, dy, dz] of DIRS) {
        const nx = wx + dx;
        const ny = wy + dy;
        const nz = wz + dz;
        if (ny < 0 || ny >= CHUNK_H) continue;
        if (world.getBlockLight(nx, ny, nz) > 1) {
          relightQueue.push([nx, ny, nz]);
        }
      }
    }

    if (relightQueue.length > 0) {
      propagateBlockLightBFS(world, relightQueue);
    }
  }

  // 2. Sky Light Update (Overworld only)
  if (dimension === 'overworld' && oldOp !== newOp) {
    const skyRemove: Array<[number, number, number, number]> = [];
    const skyAdd: Array<[number, number, number]> = [];

    if (newOp > oldOp) {
      // Placed opaque/attenuating block: strip skylight below if column lost direct sky
      const curSky = world.getSkyLight(wx, wy, wz);
      if (curSky > 0) {
        skyRemove.push([wx, wy, wz, curSky]);
        world.setSkyLight(wx, wy, wz, 0);
        markNeighborsDirty(world, wx, wy, wz);
      }
      // Also strip direct column beneath if curSky was 15
      if (curSky === 15) {
        for (let y = wy - 1; y >= 0; y--) {
          const sl = world.getSkyLight(wx, y, wz);
          if (sl === 0) break;
          skyRemove.push([wx, y, wz, sl]);
          world.setSkyLight(wx, y, wz, 0);
          markNeighborsDirty(world, wx, y, wz);
        }
      }

      let head = 0;
      while (head < skyRemove.length) {
        const [cx, cy, cz, prevVal] = skyRemove[head++];
        for (const [dx, dy, dz] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          const nz = cz + dz;
          if (ny < 0 || ny >= CHUNK_H) continue;
          if (!world.getChunk(nx >> 4, nz >> 4)) continue;
          const nVal = world.getSkyLight(nx, ny, nz);
          if (nVal !== 0 && (nVal < prevVal || (dy === -1 && prevVal === 15 && nVal === 15))) {
            world.setSkyLight(nx, ny, nz, 0);
            markNeighborsDirty(world, nx, ny, nz);
            if (nVal > 1) skyRemove.push([nx, ny, nz, nVal]);
          } else if (nVal >= prevVal) {
            skyAdd.push([nx, ny, nz]);
          }
        }
      }

      if (newOp < 15) {
        for (const [dx, dy, dz] of DIRS) {
          const nx = wx + dx;
          const ny = wy + dy;
          const nz = wz + dz;
          if (ny >= 0 && ny < CHUNK_H && world.getSkyLight(nx, ny, nz) > 0) {
            skyAdd.push([nx, ny, nz]);
          }
        }
      }
    } else {
      // Removed opaque block: check if sky is open directly above!
      const aboveSky = wy + 1 >= CHUNK_H ? 15 : world.getSkyLight(wx, wy + 1, wz);
      if (aboveSky === 15 && newOp === 0) {
        for (let y = wy; y >= 0; y--) {
          const id = world.getBlock(wx, y, wz);
          const op = getOpacity(id);
          if (op >= 15) break;
          const val = op === 0 ? 15 : Math.max(0, 15 - op);
          world.setSkyLight(wx, y, wz, val);
          markNeighborsDirty(world, wx, y, wz);
          skyAdd.push([wx, y, wz]);
          if (op > 0) break;
        }
      } else {
        for (const [dx, dy, dz] of DIRS) {
          const nx = wx + dx;
          const ny = wy + dy;
          const nz = wz + dz;
          if (ny >= 0 && ny < CHUNK_H && world.getSkyLight(nx, ny, nz) > 0) {
            skyAdd.push([nx, ny, nz]);
          }
        }
      }
    }

    if (skyAdd.length > 0) {
      propagateSkyLightBFS(world, skyAdd);
    }
  }
}
