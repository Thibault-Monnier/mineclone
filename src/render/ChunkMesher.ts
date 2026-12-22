import { getBiomeDef } from '../registry/biomes';
import {
  BlockId,
  RenderPass,
  RenderShape,
  getBlockCollisionBoxes,
  getBlockDef,
  isBlockFullOpaque,
  getBlockSelectionBoxes,
  isLeavesBlock,
} from '../registry/blocks';
import { TexId } from '../textures/TexIds';
import { CHUNK_H, Chunk, SUBCHUNK_H } from '../world/Chunk';

export interface MesherWorldView {
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
  getSkyLight(wx: number, wy: number, wz: number): number;
  getBlockLight(wx: number, wy: number, wz: number): number;
  getBiome(wx: number, wz: number): number;
  getAOOcclusion?(wx: number, wy: number, wz: number): number;
}

export interface SubChunkMeshBuffers {
  opaque: Uint32Array;
  cutout: Uint32Array;
  translucent: Uint32Array;
}

const FLAG_GRASS_SIDE = 1;
const FLAG_WAVING_FOLIAGE = 2;
const FLAG_WAVING_WATER = 4;
const FLAG_NO_DIR_SHADE = 8;
const AO_LIGHT_RESULT: [number, number, number] = [0, 0, 0];

class MeshBuilder {
  private data = new Uint32Array(4096 * 3);
  private count = 0; // number of uint32s
  faceMask = 0x3f;
  aoShade = 3;

  private ensure(extraUints: number): void {
    if (this.count + extraUints <= this.data.length) return;
    let nextLen = this.data.length * 2;
    while (nextLen < this.count + extraUints) nextLen *= 2;
    const next = new Uint32Array(nextLen);
    next.set(this.data.subarray(0, this.count));
    this.data = next;
  }

  pushVertex(
    lx: number, ly: number, lz: number,
    face: number, ao: number,
    u: number, v: number, texLayer: number,
    sky: number, blk: number,
    r: number, g: number, b: number, flags: number
  ): void {
    this.ensure(3);
    this.writeVertexUnchecked(
      lx, ly, lz, face, ao, u, v, texLayer, sky, blk, r, g, b, flags
    );
  }

  private writeVertexUnchecked(
    lx: number, ly: number, lz: number,
    face: number, ao: number,
    u: number, v: number, texLayer: number,
    sky: number, blk: number,
    r: number, g: number, b: number, flags: number
  ): void {
    const qx = Math.max(0, Math.min(256, Math.round(lx * 16)));
    const qy = Math.max(0, Math.min(256, Math.round(ly * 16)));
    const qz = Math.max(0, Math.min(256, Math.round(lz * 16)));
    const qu = Math.max(0, Math.min(256, Math.round(u * 16)));
    const qv = Math.max(0, Math.min(256, Math.round(v * 16)));

    const w0 = (qx & 0x1ff) | ((qy & 0x1ff) << 9) | ((qz & 0x1ff) << 18) | ((face & 7) << 27) | ((ao & 3) << 30);
    const w1 = (qu & 0x1ff) | ((qv & 0x1ff) << 9) | ((texLayer & 0x3ff) << 18) | ((sky & 15) << 28);
    const w2 = (blk & 15) | ((r & 255) << 4) | ((g & 255) << 12) | ((b & 255) << 20) | ((flags & 15) << 28);

    const o = this.count;
    this.data[o] = w0 >>> 0;
    this.data[o + 1] = w1 >>> 0;
    this.data[o + 2] = w2 >>> 0;
    this.count += 3;
  }

  pushQuad(
    v0: [number, number, number, number, number, number, number, number], // x,y,z, u,v, ao, sky, blk
    v1: [number, number, number, number, number, number, number, number],
    v2: [number, number, number, number, number, number, number, number],
    v3: [number, number, number, number, number, number, number, number],
    face: number,
    texLayer: number,
    r: number, g: number, b: number,
    flags: number
  ): void {
    this.ensure(12);
    // Flip quad diagonal if AO warrants it
    if (v0[5] + v2[5] < v1[5] + v3[5]) {
      this.writeVertexUnchecked(v1[0], v1[1], v1[2], face, v1[5], v1[3], v1[4], texLayer, v1[6], v1[7], r, g, b, flags);
      this.writeVertexUnchecked(v2[0], v2[1], v2[2], face, v2[5], v2[3], v2[4], texLayer, v2[6], v2[7], r, g, b, flags);
      this.writeVertexUnchecked(v3[0], v3[1], v3[2], face, v3[5], v3[3], v3[4], texLayer, v3[6], v3[7], r, g, b, flags);
      this.writeVertexUnchecked(v0[0], v0[1], v0[2], face, v0[5], v0[3], v0[4], texLayer, v0[6], v0[7], r, g, b, flags);
    } else {
      this.writeVertexUnchecked(v0[0], v0[1], v0[2], face, v0[5], v0[3], v0[4], texLayer, v0[6], v0[7], r, g, b, flags);
      this.writeVertexUnchecked(v1[0], v1[1], v1[2], face, v1[5], v1[3], v1[4], texLayer, v1[6], v1[7], r, g, b, flags);
      this.writeVertexUnchecked(v2[0], v2[1], v2[2], face, v2[5], v2[3], v2[4], texLayer, v2[6], v2[7], r, g, b, flags);
      this.writeVertexUnchecked(v3[0], v3[1], v3[2], face, v3[5], v3[3], v3[4], texLayer, v3[6], v3[7], r, g, b, flags);
    }
  }

  finish(): Uint32Array {
    return this.data.slice(0, this.count);
  }
}

const FACE_NORMALS: ReadonlyArray<[number, number, number]> = [
  [0, 1, 0],  // 0: +Y
  [0, -1, 0], // 1: -Y
  [0, 0, -1], // 2: -Z North
  [0, 0, 1],  // 3: +Z South
  [-1, 0, 0], // 4: -X West
  [1, 0, 0],  // 5: +X East
];

function sampleBiomeTint(
  view: MesherWorldView,
  wx: number,
  wz: number,
  tintType: string,
  column: number,
  cache: Map<string, { colors: Uint32Array; ready: Uint8Array }>
): number {
  if (tintType === 'none') return 0xffffff;
  if (tintType === 'redstone') return 0xd21c1c;

  let tintCache = cache.get(tintType);
  if (!tintCache) {
    tintCache = { colors: new Uint32Array(256), ready: new Uint8Array(256) };
    cache.set(tintType, tintCache);
  }
  if (tintCache.ready[column]) return tintCache.colors[column];

  let r = 0, g = 0, b = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const def = getBiomeDef(view.getBiome(wx + dx, wz + dz));
      const c = tintType === 'grass' ? def.grassColor : tintType === 'foliage' ? def.foliageColor : def.waterColor;
      r += c[0];
      g += c[1];
      b += c[2];
    }
  }
  const color =
    (Math.round(r / 9) << 16) |
    (Math.round(g / 9) << 8) |
    Math.round(b / 9);
  tintCache.colors[column] = color;
  tintCache.ready[column] = 1;
  return color;
}

function isOccluding(view: MesherWorldView, wx: number, wy: number, wz: number): number {
  if (view.getAOOcclusion) return view.getAOOcclusion(wx, wy, wz);
  if (wy < 0 || wy >= CHUNK_H) return 0;
  const id = view.getBlock(wx, wy, wz);
  if (id === BlockId.Air) return 0;
  return isBlockFullOpaque(id, view.getMeta(wx, wy, wz)) ? 1 : 0;
}

function vertexAOAndLight(
  view: MesherWorldView,
  wx: number, wy: number, wz: number,
  nx: number, ny: number, nz: number,
  t1x: number, t1y: number, t1z: number,
  t2x: number, t2y: number, t2z: number
): [number, number, number] {
  const bx = wx + nx;
  const by = wy + ny;
  const bz = wz + nz;

  const s1 = isOccluding(view, bx + t1x, by + t1y, bz + t1z);
  const s2 = isOccluding(view, bx + t2x, by + t2y, bz + t2z);
  const c = isOccluding(view, bx + t1x + t2x, by + t1y + t2y, bz + t1z + t2z);
  const ao = s1 && s2 ? 0 : 3 - (s1 + s2 + c);

  // Smooth lighting average across 4 cells around vertex
  let skySum = 0;
  let blkSum = 0;
  let samples = 0;
  const x0 = bx, y0 = by, z0 = bz;
  const x1 = bx + t1x, y1 = by + t1y, z1 = bz + t1z;
  const x2 = bx + t2x, y2 = by + t2y, z2 = bz + t2z;
  const x3 = x1 + t2x, y3 = y1 + t2y, z3 = z1 + t2z;

  skySum += y0 < 0 ? 0 : y0 >= CHUNK_H ? 15 : view.getSkyLight(x0, y0, z0);
  if (y0 >= 0 && y0 < CHUNK_H) blkSum += view.getBlockLight(x0, y0, z0);
  samples++;
  if (y1 < 0 || y1 >= CHUNK_H || isOccluding(view, x1, y1, z1) === 0) {
    skySum += y1 < 0 ? 0 : y1 >= CHUNK_H ? 15 : view.getSkyLight(x1, y1, z1);
    if (y1 >= 0 && y1 < CHUNK_H) blkSum += view.getBlockLight(x1, y1, z1);
    samples++;
  }
  if (y2 < 0 || y2 >= CHUNK_H || isOccluding(view, x2, y2, z2) === 0) {
    skySum += y2 < 0 ? 0 : y2 >= CHUNK_H ? 15 : view.getSkyLight(x2, y2, z2);
    if (y2 >= 0 && y2 < CHUNK_H) blkSum += view.getBlockLight(x2, y2, z2);
    samples++;
  }
  if (!(s1 && s2) && (y3 < 0 || y3 >= CHUNK_H || isOccluding(view, x3, y3, z3) === 0)) {
    skySum += y3 < 0 ? 0 : y3 >= CHUNK_H ? 15 : view.getSkyLight(x3, y3, z3);
    if (y3 >= 0 && y3 < CHUNK_H) blkSum += view.getBlockLight(x3, y3, z3);
    samples++;
  }

  if (samples === 0) samples = 1;
  AO_LIGHT_RESULT[0] = ao;
  AO_LIGHT_RESULT[1] = Math.round(skySum / samples);
  AO_LIGHT_RESULT[2] = Math.round(blkSum / samples);
  return AO_LIGHT_RESULT;
}

function getOrientedTextures(id: number, meta: number): [TexId, TexId, TexId, TexId, TexId, TexId] {
  const def = getBlockDef(id);
  const base = def.textures;

  // Log axis rotation: 0=Y, 1=X, 2=Z
  if (
    id === BlockId.OakLog ||
    id === BlockId.BirchLog ||
    id === BlockId.SpruceLog ||
    id === BlockId.JungleLog ||
    id === BlockId.AcaciaLog
  ) {
    const axis = meta & 3;
    const top = base[0];
    const side = base[2];
    if (axis === 1) return [side, side, side, side, top, top];
    if (axis === 2) return [side, side, top, top, side, side];
    return base;
  }

  // Orientable blocks (CraftingTable / Furnace / LitFurnace / Chest / JackOLantern)
  if (
    id === BlockId.Furnace ||
    id === BlockId.LitFurnace ||
    id === BlockId.Chest ||
    id === BlockId.JackOLantern
  ) {
    const facing = meta & 3; // 0=N,1=E,2=S,3=W
    const top = base[0];
    const bot = base[1];
    const front = base[2];
    const side = base[3];
    return [
      top,
      bot,
      facing === 0 ? front : side,
      facing === 2 ? front : side,
      facing === 3 ? front : side,
      facing === 1 ? front : side,
    ];
  }

  return base;
}

function emitSimpleBox(
  builder: MeshBuilder,
  lx: number, ly: number, lz: number,
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number,
  textures: [TexId, TexId, TexId, TexId, TexId, TexId],
  sky: number, blk: number,
  r: number, g: number, b: number,
  flags = 0,
  faceMask?: number,
  uvBounds?: [number, number, number, number],
  aoShade?: number
): void {
  const x0 = lx + minX, x1 = lx + maxX;
  const y0 = ly + minY, y1 = ly + maxY;
  const z0 = lz + minZ, z1 = lz + maxZ;
  const u0 = uvBounds?.[0] ?? minX;
  const v0 = uvBounds?.[1] ?? minZ;
  const u1 = uvBounds?.[2] ?? maxX;
  const v1 = uvBounds?.[3] ?? maxZ;
  const sideV0 = uvBounds?.[1] ?? 1 - maxY;
  const sideV1 = uvBounds?.[3] ?? 1 - minY;
  const ao = aoShade ?? builder.aoShade;
  let visibleFaces = faceMask ?? builder.faceMask;
  if (faceMask === undefined) {
    if (maxY < 1) visibleFaces |= 1;
    if (minY > 0) visibleFaces |= 2;
    if (minZ > 0) visibleFaces |= 4;
    if (maxZ < 1) visibleFaces |= 8;
    if (minX > 0) visibleFaces |= 16;
    if (maxX < 1) visibleFaces |= 32;
  }

  // +Y
  if (visibleFaces & 1) {
    builder.pushQuad(
      [x0, y1, z0, u0, v0, ao, sky, blk],
      [x0, y1, z1, u0, v1, ao, sky, blk],
      [x1, y1, z1, u1, v1, ao, sky, blk],
      [x1, y1, z0, u1, v0, ao, sky, blk],
      0, textures[0], r, g, b, flags
    );
  }
  // -Y
  if (visibleFaces & 2) {
    builder.pushQuad(
      [x0, y0, z1, u0, v1, ao, sky, blk],
      [x0, y0, z0, u0, v0, ao, sky, blk],
      [x1, y0, z0, u1, v0, ao, sky, blk],
      [x1, y0, z1, u1, v1, ao, sky, blk],
      1, textures[1], r, g, b, flags
    );
  }
  // -Z
  if (visibleFaces & 4) {
    builder.pushQuad(
      [x1, y1, z0, uvBounds?.[2] ?? 1 - maxX, sideV0, ao, sky, blk],
      [x1, y0, z0, uvBounds?.[2] ?? 1 - maxX, sideV1, ao, sky, blk],
      [x0, y0, z0, uvBounds?.[0] ?? 1 - minX, sideV1, ao, sky, blk],
      [x0, y1, z0, uvBounds?.[0] ?? 1 - minX, sideV0, ao, sky, blk],
      2, textures[2], r, g, b, flags
    );
  }
  // +Z
  if (visibleFaces & 8) {
    builder.pushQuad(
      [x0, y1, z1, u0, sideV0, ao, sky, blk],
      [x0, y0, z1, u0, sideV1, ao, sky, blk],
      [x1, y0, z1, u1, sideV1, ao, sky, blk],
      [x1, y1, z1, u1, sideV0, ao, sky, blk],
      3, textures[3], r, g, b, flags
    );
  }
  // -X
  if (visibleFaces & 16) {
    builder.pushQuad(
      [x0, y1, z0, uvBounds?.[0] ?? minZ, sideV0, ao, sky, blk],
      [x0, y0, z0, uvBounds?.[0] ?? minZ, sideV1, ao, sky, blk],
      [x0, y0, z1, uvBounds?.[2] ?? maxZ, sideV1, ao, sky, blk],
      [x0, y1, z1, uvBounds?.[2] ?? maxZ, sideV0, ao, sky, blk],
      4, textures[4], r, g, b, flags
    );
  }
  // +X
  if (visibleFaces & 32) {
    builder.pushQuad(
      [x1, y1, z1, uvBounds?.[2] ?? 1 - maxZ, sideV0, ao, sky, blk],
      [x1, y0, z1, uvBounds?.[2] ?? 1 - maxZ, sideV1, ao, sky, blk],
      [x1, y0, z0, uvBounds?.[0] ?? 1 - minZ, sideV1, ao, sky, blk],
      [x1, y1, z0, uvBounds?.[0] ?? 1 - minZ, sideV0, ao, sky, blk],
      5, textures[5], r, g, b, flags
    );
  }
}

function getFluidCornerHeight(view: MesherWorldView, wx: number, wy: number, wz: number, fluidId: number): number {
  let count = 0;
  let sum = 0;
  let hasFluidAbove = false;
  for (let dz = -1; dz <= 0; dz++) {
    for (let dx = -1; dx <= 0; dx++) {
      const above = view.getBlock(wx + dx, wy + 1, wz + dz);
      if (above === fluidId) {
        hasFluidAbove = true;
        continue;
      }
      const b = view.getBlock(wx + dx, wy, wz + dz);
      if (b === fluidId) {
        const meta = view.getMeta(wx + dx, wy, wz + dz);
        const lvl = meta & 7;
        const h = (meta & 8) ? 1.0 : 1.0 - (lvl + 1) / 9;
        sum += lvl === 0 ? 0.875 : h;
        count++;
      } else if (b === BlockId.Air || !getBlockDef(b).isSolid) {
        sum += 0.05;
        count++;
      }
    }
  }
  if (hasFluidAbove) return 1.0;
  return count > 0 ? Math.min(0.875, sum / count) : 0.875;
}

export function buildSubChunkMesh(
  view: MesherWorldView,
  chunk: Chunk,
  sy: number,
  fancyGraphics = true,
  startLy = 0,
  endLy = SUBCHUNK_H
): SubChunkMeshBuffers {
  const sc = chunk.subChunks[sy];
  if (!sc || sc.nonAirCount === 0) {
    return {
      opaque: new Uint32Array(0),
      cutout: new Uint32Array(0),
      translucent: new Uint32Array(0),
    };
  }

  const opaqueB = new MeshBuilder();
  const cutoutB = new MeshBuilder();
  const transB = new MeshBuilder();

  const chunkX = chunk.cx * 16;
  const chunkZ = chunk.cz * 16;
  const subBaseY = sy * SUBCHUNK_H;
  const worldView = view;
  const localIndex = (wx: number, wy: number, wz: number): number => {
    if (
      wy < 0 || wy >= CHUNK_H ||
      wx < chunkX || wx >= chunkX + 16 ||
      wz < chunkZ || wz >= chunkZ + 16
    ) return -1;
    return ((wy & 15) << 8) | ((wz & 15) << 4) | (wx & 15);
  };
  const neighborhoodIndex = (wx: number, wy: number, wz: number): number => {
    const x = wx - chunkX + 1;
    const y = wy - subBaseY + 1;
    const z = wz - chunkZ + 1;
    if (x < 0 || x >= 18 || y < 0 || y >= 18 || z < 0 || z >= 18) return -1;
    return (y * 18 + z) * 18 + x;
  };
  const occlusionCache = new Uint8Array(18 * 18 * 18);
  occlusionCache.fill(255);
  const lightCache = new Uint16Array(18 * 18 * 18);
  lightCache.fill(0x100);
  view = {
    getBlock: (wx, wy, wz) => {
      const index = localIndex(wx, wy, wz);
      if (index < 0) return worldView.getBlock(wx, wy, wz);
      return chunk.subChunks[wy >> 4]?.blocks[index] ?? BlockId.Air;
    },
    getMeta: (wx, wy, wz) => {
      const index = localIndex(wx, wy, wz);
      if (index < 0) return worldView.getMeta(wx, wy, wz);
      return chunk.subChunks[wy >> 4]?.meta[index] ?? 0;
    },
    getSkyLight: (wx, wy, wz) => {
      const index = localIndex(wx, wy, wz);
      if (index < 0) return worldView.getSkyLight(wx, wy, wz);
      const sc = chunk.subChunks[wy >> 4];
      const cacheIndex = neighborhoodIndex(wx, wy, wz);
      if (cacheIndex < 0) return sc ? (sc.light[index] >> 4) & 15 : wy >= chunk.heightMap[((wz & 15) << 4) | (wx & 15)] ? 15 : 0;
      let light = lightCache[cacheIndex];
      if (light === 0x100) {
        const sky = sc ? (sc.light[index] >> 4) & 15 : wy >= chunk.heightMap[((wz & 15) << 4) | (wx & 15)] ? 15 : 0;
        const block = sc ? sc.light[index] & 15 : 0;
        light = (sky << 4) | block;
        lightCache[cacheIndex] = light;
      }
      return light >> 4;
    },
    getBlockLight: (wx, wy, wz) => {
      const index = localIndex(wx, wy, wz);
      if (index < 0) return worldView.getBlockLight(wx, wy, wz);
      const cacheIndex = neighborhoodIndex(wx, wy, wz);
      if (cacheIndex < 0) return (chunk.subChunks[wy >> 4]?.light[index] ?? 0) & 15;
      let light = lightCache[cacheIndex];
      if (light === 0x100) {
        const sc = chunk.subChunks[wy >> 4];
        const sky = sc ? (sc.light[index] >> 4) & 15 : wy >= chunk.heightMap[((wz & 15) << 4) | (wx & 15)] ? 15 : 0;
        const block = sc ? sc.light[index] & 15 : 0;
        light = (sky << 4) | block;
        lightCache[cacheIndex] = light;
      }
      return light & 15;
    },
    getBiome: (wx, wz) => {
      if (wx < chunkX || wx >= chunkX + 16 || wz < chunkZ || wz >= chunkZ + 16) {
        return worldView.getBiome(wx, wz);
      }
      return chunk.biomes[((wz & 15) << 4) | (wx & 15)];
    },
    getAOOcclusion: (wx, wy, wz) => {
      if (wy < 0 || wy >= CHUNK_H) return 0;
      const cacheIndex = neighborhoodIndex(wx, wy, wz);
      if (cacheIndex < 0) return isOccluding(worldView, wx, wy, wz);
      const cached = occlusionCache[cacheIndex];
      if (cached !== 255) return cached;
      const id = view.getBlock(wx, wy, wz);
      const opaque = id !== BlockId.Air && isBlockFullOpaque(id, view.getMeta(wx, wy, wz)) ? 1 : 0;
      occlusionCache[cacheIndex] = opaque;
      return opaque;
    },
  };
  const biomeTintCache = new Map<string, { colors: Uint32Array; ready: Uint8Array }>();

  for (let ly = startLy; ly < endLy; ly++) {
    const wy = subBaseY + ly;
    for (let lz = 0; lz < 16; lz++) {
      const wz = chunkZ + lz;
      for (let lx = 0; lx < 16; lx++) {
        const wx = chunkX + lx;
        const id = sc.getBlock(lx, ly, lz);
        if (id === BlockId.Air) continue;

        const meta = sc.getMeta(lx, ly, lz);
        const def = getBlockDef(id);
        const renderPass = id === BlockId.Cactus ? RenderPass.Opaque : def.pass;
        const target =
          renderPass === RenderPass.Opaque
            ? opaqueB
            : renderPass === RenderPass.Cutout
            ? cutoutB
            : transB;

        target.faceMask = 0x3f;
        target.aoShade = 3;
        if (!def.isFullCube && def.shape !== RenderShape.Fluid) {
          let opaqueNeighbors = 0;
          for (let face = 0; face < FACE_NORMALS.length; face++) {
            const [dx, dy, dz] = FACE_NORMALS[face];
            const nx = wx + dx;
            const ny = wy + dy;
            const nz = wz + dz;
            if (isBlockFullOpaque(view.getBlock(nx, ny, nz), view.getMeta(nx, ny, nz))) {
              target.faceMask &= ~(1 << face);
              opaqueNeighbors++;
            }
          }
          target.aoShade = Math.max(0, 3 - Math.floor(opaqueNeighbors / 2));
        }

        const textures = getOrientedTextures(id, meta);
        const tint = sampleBiomeTint(view, wx, wz, def.tint, (lz << 4) | lx, biomeTintCache);
        let tr = (tint >> 16) & 255;
        let tg = (tint >> 8) & 255;
        let tb = tint & 255;
        const selfSky = sc.getSkyLight(lx, ly, lz);
        const selfBlk = Math.max(def.lightEmission, sc.getBlockLight(lx, ly, lz));

        if (id === BlockId.Farmland) {
          emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 1, 0.9375, 1, textures, selfSky, selfBlk, tr, tg, tb);
          continue;
        }

        // 1. Standard Full Cube (with face culling, smooth AO, biome tint, grass snow/overlay)
        if (def.shape === RenderShape.Cube || (def.shape === RenderShape.Slab && (meta & 2) !== 0)) {
          const isSnowGrass =
            id === BlockId.GrassBlock && view.getBlock(wx, wy + 1, wz) === BlockId.SnowLayer;

          for (let f = 0; f < 6; f++) {
            const [nx, ny, nz] = FACE_NORMALS[f];
            const nwx = wx + nx, nwy = wy + ny, nwz = wz + nz;
            const nid = nwy < 0 || nwy >= CHUNK_H ? BlockId.Air : view.getBlock(nwx, nwy, nwz);
            const nmeta = nwy < 0 || nwy >= CHUNK_H ? 0 : view.getMeta(nwx, nwy, nwz);

            if (isBlockFullOpaque(nid, nmeta)) continue;
            // Fancy vs fast leaves culling, and glass-to-glass culling
            if (id === BlockId.Glass && nid === BlockId.Glass) continue;
            if (id === BlockId.Ice && nid === BlockId.Ice) continue;
            if (!fancyGraphics && isLeavesBlock(id) && isLeavesBlock(nid)) continue;

            // Compute 4 corner AO & light
            let tex = textures[f];
            let fr = tr, fg = tg, fb = tb;
            let flags = 0;
            if (isLeavesBlock(id)) {
              const hasSolidNeighbor =
                isBlockFullOpaque(view.getBlock(wx + 1, wy, wz), view.getMeta(wx + 1, wy, wz)) ||
                isBlockFullOpaque(view.getBlock(wx - 1, wy, wz), view.getMeta(wx - 1, wy, wz)) ||
                isBlockFullOpaque(view.getBlock(wx, wy + 1, wz), view.getMeta(wx, wy + 1, wz)) ||
                isBlockFullOpaque(view.getBlock(wx, wy - 1, wz), view.getMeta(wx, wy - 1, wz)) ||
                isBlockFullOpaque(view.getBlock(wx, wy, wz + 1), view.getMeta(wx, wy, wz + 1)) ||
                isBlockFullOpaque(view.getBlock(wx, wy, wz - 1), view.getMeta(wx, wy, wz - 1));
              if (!hasSolidNeighbor) flags = FLAG_WAVING_FOLIAGE;
            }

            if (id === BlockId.GrassBlock) {
              if (f === 0) {
                if (isSnowGrass) {
                  tex = TexId.Snow;
                  fr = 255; fg = 255; fb = 255;
                }
              } else if (f === 1) {
                fr = 255; fg = 255; fb = 255;
              } else {
                if (isSnowGrass) {
                  tex = TexId.GrassSideSnow;
                  fr = 255; fg = 255; fb = 255;
                } else {
                  flags |= FLAG_GRASS_SIDE;
                }
              }
            } else if (id === BlockId.Farmland) {
              if (f === 0 && (meta & 1)) tex = TexId.FarmlandWet;
            }

            const x0 = lx, x1 = lx + 1;
            const y0 = ly, y1 = ly + 1;
            const z0 = lz, z1 = lz + 1;

            if (f === 0) {
              const [a0, s0, b0] = vertexAOAndLight(view, wx, wy, wz, 0, 1, 0, -1, 0, 0, 0, 0, -1);
              const [a1, s1, b1] = vertexAOAndLight(view, wx, wy, wz, 0, 1, 0, -1, 0, 0, 0, 0, 1);
              const [a2, s2, b2] = vertexAOAndLight(view, wx, wy, wz, 0, 1, 0, 1, 0, 0, 0, 0, 1);
              const [a3, s3, b3] = vertexAOAndLight(view, wx, wy, wz, 0, 1, 0, 1, 0, 0, 0, 0, -1);
              target.pushQuad(
                [x0, y1, z0, 0, 0, a0, s0, b0],
                [x0, y1, z1, 0, 1, a1, s1, b1],
                [x1, y1, z1, 1, 1, a2, s2, b2],
                [x1, y1, z0, 1, 0, a3, s3, b3],
                f, tex, fr, fg, fb, flags
              );
            } else if (f === 1) {
              const [a0, s0, b0] = vertexAOAndLight(view, wx, wy, wz, 0, -1, 0, -1, 0, 0, 0, 0, 1);
              const [a1, s1, b1] = vertexAOAndLight(view, wx, wy, wz, 0, -1, 0, -1, 0, 0, 0, 0, -1);
              const [a2, s2, b2] = vertexAOAndLight(view, wx, wy, wz, 0, -1, 0, 1, 0, 0, 0, 0, -1);
              const [a3, s3, b3] = vertexAOAndLight(view, wx, wy, wz, 0, -1, 0, 1, 0, 0, 0, 0, 1);
              target.pushQuad(
                [x0, y0, z1, 0, 1, a0, s0, b0],
                [x0, y0, z0, 0, 0, a1, s1, b1],
                [x1, y0, z0, 1, 0, a2, s2, b2],
                [x1, y0, z1, 1, 1, a3, s3, b3],
                f, tex, fr, fg, fb, flags
              );
            } else if (f === 2) {
              const [a0, s0, b0] = vertexAOAndLight(view, wx, wy, wz, 0, 0, -1, 1, 0, 0, 0, 1, 0);
              const [a1, s1, b1] = vertexAOAndLight(view, wx, wy, wz, 0, 0, -1, 1, 0, 0, 0, -1, 0);
              const [a2, s2, b2] = vertexAOAndLight(view, wx, wy, wz, 0, 0, -1, -1, 0, 0, 0, -1, 0);
              const [a3, s3, b3] = vertexAOAndLight(view, wx, wy, wz, 0, 0, -1, -1, 0, 0, 0, 1, 0);
              target.pushQuad(
                [x1, y1, z0, 0, 0, a0, s0, b0],
                [x1, y0, z0, 0, 1, a1, s1, b1],
                [x0, y0, z0, 1, 1, a2, s2, b2],
                [x0, y1, z0, 1, 0, a3, s3, b3],
                f, tex, fr, fg, fb, flags
              );
            } else if (f === 3) {
              const [a0, s0, b0] = vertexAOAndLight(view, wx, wy, wz, 0, 0, 1, -1, 0, 0, 0, 1, 0);
              const [a1, s1, b1] = vertexAOAndLight(view, wx, wy, wz, 0, 0, 1, -1, 0, 0, 0, -1, 0);
              const [a2, s2, b2] = vertexAOAndLight(view, wx, wy, wz, 0, 0, 1, 1, 0, 0, 0, -1, 0);
              const [a3, s3, b3] = vertexAOAndLight(view, wx, wy, wz, 0, 0, 1, 1, 0, 0, 0, 1, 0);
              target.pushQuad(
                [x0, y1, z1, 0, 0, a0, s0, b0],
                [x0, y0, z1, 0, 1, a1, s1, b1],
                [x1, y0, z1, 1, 1, a2, s2, b2],
                [x1, y1, z1, 1, 0, a3, s3, b3],
                f, tex, fr, fg, fb, flags
              );
            } else if (f === 4) {
              const [a0, s0, b0] = vertexAOAndLight(view, wx, wy, wz, -1, 0, 0, 0, 0, -1, 0, 1, 0);
              const [a1, s1, b1] = vertexAOAndLight(view, wx, wy, wz, -1, 0, 0, 0, 0, -1, 0, -1, 0);
              const [a2, s2, b2] = vertexAOAndLight(view, wx, wy, wz, -1, 0, 0, 0, 0, 1, 0, -1, 0);
              const [a3, s3, b3] = vertexAOAndLight(view, wx, wy, wz, -1, 0, 0, 0, 0, 1, 0, 1, 0);
              target.pushQuad(
                [x0, y1, z0, 0, 0, a0, s0, b0],
                [x0, y0, z0, 0, 1, a1, s1, b1],
                [x0, y0, z1, 1, 1, a2, s2, b2],
                [x0, y1, z1, 1, 0, a3, s3, b3],
                f, tex, fr, fg, fb, flags
              );
            } else {
              const [a0, s0, b0] = vertexAOAndLight(view, wx, wy, wz, 1, 0, 0, 0, 0, 1, 0, 1, 0);
              const [a1, s1, b1] = vertexAOAndLight(view, wx, wy, wz, 1, 0, 0, 0, 0, 1, 0, -1, 0);
              const [a2, s2, b2] = vertexAOAndLight(view, wx, wy, wz, 1, 0, 0, 0, 0, -1, 0, -1, 0);
              const [a3, s3, b3] = vertexAOAndLight(view, wx, wy, wz, 1, 0, 0, 0, 0, -1, 0, 1, 0);
              target.pushQuad(
                [x1, y1, z1, 0, 0, a0, s0, b0],
                [x1, y0, z1, 0, 1, a1, s1, b1],
                [x1, y0, z0, 1, 1, a2, s2, b2],
                [x1, y1, z0, 1, 0, a3, s3, b3],
                f, tex, fr, fg, fb, flags
              );
            }
          }
          continue;
        }

        // 2. Fluid (Water & Lava)
        if (def.shape === RenderShape.Fluid) {
          const isWater = id === BlockId.Water;
          const stillTex = textures[0];
          const flowTex = textures[2];
          const wFlag = isWater ? FLAG_WAVING_WATER : 0;

          const aboveSame = view.getBlock(wx, wy + 1, wz) === id;
          const hNW = aboveSame ? 1.0 : getFluidCornerHeight(view, wx, wy, wz, id);
          const hNE = aboveSame ? 1.0 : getFluidCornerHeight(view, wx + 1, wy, wz, id);
          const hSW = aboveSame ? 1.0 : getFluidCornerHeight(view, wx, wy, wz + 1, id);
          const hSE = aboveSame ? 1.0 : getFluidCornerHeight(view, wx + 1, wy, wz + 1, id);

          const isFlowing = (meta & 7) > 0;
          const topTex = isFlowing ? flowTex : stillTex;

          if (!aboveSame) {
            target.pushQuad(
              [lx, ly + hNW, lz, 0, 0, 3, selfSky, selfBlk],
              [lx, ly + hSW, lz + 1, 0, 1, 3, selfSky, selfBlk],
              [lx + 1, ly + hSE, lz + 1, 1, 1, 3, selfSky, selfBlk],
              [lx + 1, ly + hNE, lz, 1, 0, 3, selfSky, selfBlk],
              0, topTex, tr, tg, tb, wFlag
            );
            // Underside visible when looking up from underwater
            if (isWater) {
              const undersideY = ly - 0.001;
              target.pushQuad(
                [lx, undersideY + hSW, lz + 1, 0, 1, 3, selfSky, selfBlk],
                [lx, undersideY + hNW, lz, 0, 0, 3, selfSky, selfBlk],
                [lx + 1, undersideY + hNE, lz, 1, 0, 3, selfSky, selfBlk],
                [lx + 1, undersideY + hSE, lz + 1, 1, 1, 3, selfSky, selfBlk],
                1, topTex, tr, tg, tb, wFlag
              );
            }
          }

          const below = view.getBlock(wx, wy - 1, wz);
          if (below !== id && !isBlockFullOpaque(below, view.getMeta(wx, wy - 1, wz))) {
            target.pushQuad(
              [lx, ly, lz + 1, 0, 1, 3, selfSky, selfBlk],
              [lx, ly, lz, 0, 0, 3, selfSky, selfBlk],
              [lx + 1, ly, lz, 1, 0, 3, selfSky, selfBlk],
              [lx + 1, ly, lz + 1, 1, 1, 3, selfSky, selfBlk],
              1, stillTex, tr, tg, tb, 0
            );
          }

          // Side walls
          const sideFlags = isWater ? wFlag | FLAG_NO_DIR_SHADE : 0;
          const sides: Array<[number, number, number, number, number, number, number, number, number]> = [
            [0, -1, 2, lx + 1, lz, hNE, lx, lz, hNW],
            [0, 1, 3, lx, lz + 1, hSW, lx + 1, lz + 1, hSE],
            [-1, 0, 4, lx, lz, hNW, lx, lz + 1, hSW],
            [1, 0, 5, lx + 1, lz + 1, hSE, lx + 1, lz, hNE],
          ];
          for (const [dx, dz, face, xA, zA, hA, xB, zB, hB] of sides) {
            const nb = view.getBlock(wx + dx, wy, wz + dz);
            if (nb === id || isBlockFullOpaque(nb, view.getMeta(wx + dx, wy, wz + dz))) continue;
            const nSky = Math.max(selfSky, view.getSkyLight(wx + dx, wy, wz + dz));
            const nBlk = Math.max(selfBlk, view.getBlockLight(wx + dx, wy, wz + dz));
            target.pushQuad(
              [xA, ly + hA, zA, 0, 1 - hA, 3, nSky, nBlk],
              [xA, ly, zA, 0, 1, 3, nSky, nBlk],
              [xB, ly, zB, 1, 1, 3, nSky, nBlk],
              [xB, ly + hB, zB, 1, 1 - hB, 3, nSky, nBlk],
              face, flowTex, tr, tg, tb, sideFlags
            );
          }
          continue;
        }

        // 3. Cross Plants & Fire
        if (id === BlockId.Fire) {
          const x0 = lx + 0.08, x1 = lx + 0.92;
          const z0 = lz + 0.08, z1 = lz + 0.92;
          const cx = lx + 0.5, cz = lz + 0.5;
          const y0 = ly, apexY = ly + 1.15;
          const corners: Array<[number, number]> = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
          for (let side = 0; side < 4; side++) {
            const [ax, az] = corners[side];
            const [bx, bz] = corners[(side + 1) & 3];
            target.pushQuad(
              [ax, y0, az, 0, 1, 3, selfSky, selfBlk],
              [bx, y0, bz, 1, 1, 3, selfSky, selfBlk],
              [cx, apexY, cz, 0.5, 0, 3, selfSky, selfBlk],
              [cx, apexY, cz, 0.5, 0, 3, selfSky, selfBlk],
              side, TexId.Fire, 255, 255, 255, FLAG_NO_DIR_SHADE
            );
            target.pushQuad(
              [bx, y0, bz, 1, 1, 3, selfSky, selfBlk],
              [ax, y0, az, 0, 1, 3, selfSky, selfBlk],
              [cx, apexY, cz, 0.5, 0, 3, selfSky, selfBlk],
              [cx, apexY, cz, 0.5, 0, 3, selfSky, selfBlk],
              side, TexId.Fire, 255, 255, 255, FLAG_NO_DIR_SHADE
            );
          }
          continue;
        }
        if (def.shape === RenderShape.Cross) {
          const flags = FLAG_NO_DIR_SHADE | FLAG_WAVING_FOLIAGE;
          const pad = 0.125;
          const x0 = lx + pad, x1 = lx + 1 - pad;
          const z0 = lz + pad, z1 = lz + 1 - pad;
          const y0 = ly, y1 = ly + 1;
          const tex = textures[0];
          // Two crossed double-sided planes
          target.pushQuad([x0, y1, z0, 0, 0, 3, selfSky, selfBlk], [x0, y0, z0, 0, 1, 3, selfSky, selfBlk], [x1, y0, z1, 1, 1, 3, selfSky, selfBlk], [x1, y1, z1, 1, 0, 3, selfSky, selfBlk], 2, tex, tr, tg, tb, flags);
          target.pushQuad([x1, y1, z1, 0, 0, 3, selfSky, selfBlk], [x1, y0, z1, 0, 1, 3, selfSky, selfBlk], [x0, y0, z0, 1, 1, 3, selfSky, selfBlk], [x0, y1, z0, 1, 0, 3, selfSky, selfBlk], 2, tex, tr, tg, tb, flags);
          target.pushQuad([x1, y1, z0, 0, 0, 3, selfSky, selfBlk], [x1, y0, z0, 0, 1, 3, selfSky, selfBlk], [x0, y0, z1, 1, 1, 3, selfSky, selfBlk], [x0, y1, z1, 1, 0, 3, selfSky, selfBlk], 3, tex, tr, tg, tb, flags);
          target.pushQuad([x0, y1, z1, 0, 0, 3, selfSky, selfBlk], [x0, y0, z1, 0, 1, 3, selfSky, selfBlk], [x1, y0, z0, 1, 1, 3, selfSky, selfBlk], [x1, y1, z0, 1, 0, 3, selfSky, selfBlk], 3, tex, tr, tg, tb, flags);
          continue;
        }

        // 4. Crops (# grid)
        if (def.shape === RenderShape.Crop) {
          const tex = (TexId.Wheat0 + (meta & 7)) as TexId;
          const flags = FLAG_NO_DIR_SHADE | FLAG_WAVING_FOLIAGE;
          for (const d of [0.25, 0.75]) {
            target.pushQuad([lx, ly + 1, lz + d, 0, 0, 3, selfSky, selfBlk], [lx, ly, lz + d, 0, 1, 3, selfSky, selfBlk], [lx + 1, ly, lz + d, 1, 1, 3, selfSky, selfBlk], [lx + 1, ly + 1, lz + d, 1, 0, 3, selfSky, selfBlk], 3, tex, tr, tg, tb, flags);
            target.pushQuad([lx + 1, ly + 1, lz + d, 0, 0, 3, selfSky, selfBlk], [lx + 1, ly, lz + d, 0, 1, 3, selfSky, selfBlk], [lx, ly, lz + d, 1, 1, 3, selfSky, selfBlk], [lx, ly + 1, lz + d, 1, 0, 3, selfSky, selfBlk], 2, tex, tr, tg, tb, flags);
            target.pushQuad([lx + d, ly + 1, lz, 0, 0, 3, selfSky, selfBlk], [lx + d, ly, lz, 0, 1, 3, selfSky, selfBlk], [lx + d, ly, lz + 1, 1, 1, 3, selfSky, selfBlk], [lx + d, ly + 1, lz + 1, 1, 0, 3, selfSky, selfBlk], 4, tex, tr, tg, tb, flags);
            target.pushQuad([lx + d, ly + 1, lz + 1, 0, 0, 3, selfSky, selfBlk], [lx + d, ly, lz + 1, 0, 1, 3, selfSky, selfBlk], [lx + d, ly, lz, 1, 1, 3, selfSky, selfBlk], [lx + d, ly + 1, lz, 1, 0, 3, selfSky, selfBlk], 5, tex, tr, tg, tb, flags);
          }
          continue;
        }

        // 5. Slabs
        if (def.shape === RenderShape.Slab) {
          const top = (meta & 1) !== 0;
          let slabSky = selfSky;
          let slabBlk = selfBlk;
          if (slabSky === 0 && slabBlk === 0) {
            const up = wy + 1 < CHUNK_H ? view.getSkyLight(wx, wy + 1, wz) : 15;
            const upB = wy + 1 < CHUNK_H ? view.getBlockLight(wx, wy + 1, wz) : 0;
            slabSky = Math.max(
              up,
              wy > 0 ? view.getSkyLight(wx, wy - 1, wz) : 0,
              view.getSkyLight(wx + 1, wy, wz),
              view.getSkyLight(wx - 1, wy, wz),
              view.getSkyLight(wx, wy, wz + 1),
              view.getSkyLight(wx, wy, wz - 1)
            );
            slabBlk = Math.max(
              upB,
              wy > 0 ? view.getBlockLight(wx, wy - 1, wz) : 0,
              view.getBlockLight(wx + 1, wy, wz),
              view.getBlockLight(wx - 1, wy, wz),
              view.getBlockLight(wx, wy, wz + 1),
              view.getBlockLight(wx, wy, wz - 1)
            );
          }
          emitSimpleBox(target, lx, ly, lz, 0, top ? 0.5 : 0, 0, 1, top ? 1 : 0.5, 1, textures, slabSky, slabBlk, tr, tg, tb);
          continue;
        }

        // 6. Stairs
        if (def.shape === RenderShape.Stairs) {
          const top = (meta & 4) !== 0;
          const facing = meta & 3;
          let stSky = selfSky;
          let stBlk = selfBlk;
          if (stSky === 0 && stBlk === 0) {
            const up = wy + 1 < CHUNK_H ? view.getSkyLight(wx, wy + 1, wz) : 15;
            const upB = wy + 1 < CHUNK_H ? view.getBlockLight(wx, wy + 1, wz) : 0;
            stSky = Math.max(
              up,
              wy > 0 ? view.getSkyLight(wx, wy - 1, wz) : 0,
              view.getSkyLight(wx + 1, wy, wz),
              view.getSkyLight(wx - 1, wy, wz),
              view.getSkyLight(wx, wy, wz + 1),
              view.getSkyLight(wx, wy, wz - 1)
            );
            stBlk = Math.max(
              upB,
              wy > 0 ? view.getBlockLight(wx, wy - 1, wz) : 0,
              view.getBlockLight(wx + 1, wy, wz),
              view.getBlockLight(wx - 1, wy, wz),
              view.getBlockLight(wx, wy, wz + 1),
              view.getBlockLight(wx, wy, wz - 1)
            );
          }
          emitSimpleBox(target, lx, ly, lz, 0, top ? 0.5 : 0, 0, 1, top ? 1 : 0.5, 1, textures, stSky, stBlk, tr, tg, tb);
          const y0 = top ? 0 : 0.5;
          const y1 = top ? 0.5 : 1;
          if (facing === 0) emitSimpleBox(target, lx, ly, lz, 0, y0, 0, 1, y1, 0.5, textures, stSky, stBlk, tr, tg, tb);
          else if (facing === 1) emitSimpleBox(target, lx, ly, lz, 0.5, y0, 0, 1, y1, 1, textures, stSky, stBlk, tr, tg, tb);
          else if (facing === 2) emitSimpleBox(target, lx, ly, lz, 0, y0, 0.5, 1, y1, 1, textures, stSky, stBlk, tr, tg, tb);
          else emitSimpleBox(target, lx, ly, lz, 0, y0, 0, 0.5, y1, 1, textures, stSky, stBlk, tr, tg, tb);
          continue;
        }

        // 7. Fences (auto-connecting to neighbors)
        if (def.shape === RenderShape.Fence) {
          emitSimpleBox(target, lx, ly, lz, 0.375, 0, 0.375, 0.625, 1, 0.625, textures, selfSky, selfBlk, tr, tg, tb);
          const connects = (dx: number, dz: number) => {
            const nb = view.getBlock(wx + dx, wy, wz + dz);
            const nd = getBlockDef(nb);
            return nd.isOpaque || nd.shape === RenderShape.Fence || nd.shape === RenderShape.FenceGate;
          };
          if (connects(0, -1)) {
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.75, 0, 0.5625, 0.9375, 0.375, textures, selfSky, selfBlk, tr, tg, tb);
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.375, 0, 0.5625, 0.5625, 0.375, textures, selfSky, selfBlk, tr, tg, tb);
          }
          if (connects(0, 1)) {
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.75, 0.625, 0.5625, 0.9375, 1, textures, selfSky, selfBlk, tr, tg, tb);
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.375, 0.625, 0.5625, 0.5625, 1, textures, selfSky, selfBlk, tr, tg, tb);
          }
          if (connects(-1, 0)) {
            emitSimpleBox(target, lx, ly, lz, 0, 0.75, 0.4375, 0.375, 0.9375, 0.5625, textures, selfSky, selfBlk, tr, tg, tb);
            emitSimpleBox(target, lx, ly, lz, 0, 0.375, 0.4375, 0.375, 0.5625, 0.5625, textures, selfSky, selfBlk, tr, tg, tb);
          }
          if (connects(1, 0)) {
            emitSimpleBox(target, lx, ly, lz, 0.625, 0.75, 0.4375, 1, 0.9375, 0.5625, textures, selfSky, selfBlk, tr, tg, tb);
            emitSimpleBox(target, lx, ly, lz, 0.625, 0.375, 0.4375, 1, 0.5625, 0.5625, textures, selfSky, selfBlk, tr, tg, tb);
          }
          continue;
        }

        // 8. Fence Gate
        if (def.shape === RenderShape.FenceGate) {
          const facing = meta & 3;
          const open = (meta & 4) !== 0;
          if (facing === 0 || facing === 2) {
            emitSimpleBox(target, lx, ly, lz, 0, 0.3125, 0.4375, 0.125, 1, 0.5625, textures, selfSky, selfBlk, tr, tg, tb);
            emitSimpleBox(target, lx, ly, lz, 0.875, 0.3125, 0.4375, 1, 1, 0.5625, textures, selfSky, selfBlk, tr, tg, tb);
            if (!open) {
              emitSimpleBox(target, lx, ly, lz, 0.125, 0.375, 0.4375, 0.875, 0.9375, 0.5625, textures, selfSky, selfBlk, tr, tg, tb);
            } else {
              emitSimpleBox(target, lx, ly, lz, 0, 0.375, 0.5625, 0.125, 0.9375, 0.9375, textures, selfSky, selfBlk, tr, tg, tb);
              emitSimpleBox(target, lx, ly, lz, 0.875, 0.375, 0.5625, 1, 0.9375, 0.9375, textures, selfSky, selfBlk, tr, tg, tb);
            }
          } else {
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.3125, 0, 0.5625, 1, 0.125, textures, selfSky, selfBlk, tr, tg, tb);
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.3125, 0.875, 0.5625, 1, 1, textures, selfSky, selfBlk, tr, tg, tb);
            if (!open) {
              emitSimpleBox(target, lx, ly, lz, 0.4375, 0.375, 0.125, 0.5625, 0.9375, 0.875, textures, selfSky, selfBlk, tr, tg, tb);
            } else {
              emitSimpleBox(target, lx, ly, lz, 0.5625, 0.375, 0, 0.9375, 0.9375, 0.125, textures, selfSky, selfBlk, tr, tg, tb);
              emitSimpleBox(target, lx, ly, lz, 0.5625, 0.375, 0.875, 0.9375, 0.9375, 1, textures, selfSky, selfBlk, tr, tg, tb);
            }
          }
          continue;
        }

        // 9. Glass Pane
        if (def.shape === RenderShape.Pane) {
          const con = (dx: number, dz: number) => {
            const nb = view.getBlock(wx + dx, wy, wz + dz);
            const nd = getBlockDef(nb);
            return nd.isOpaque || nd.shape === RenderShape.Pane || nb === BlockId.Glass;
          };
          const n = con(0, -1), s = con(0, 1), w = con(-1, 0), e = con(1, 0);
          emitSimpleBox(target, lx, ly, lz, 0.4375, 0, 0.4375, 0.5625, 1, 0.5625, textures, selfSky, selfBlk, tr, tg, tb, 0, 0x3f, [0, 0, 1, 1]);
          if (n) emitSimpleBox(target, lx, ly, lz, 0.4375, 0, 0, 0.5625, 1, 0.4375, textures, selfSky, selfBlk, tr, tg, tb, 0, 0x3f, [0, 0, 1, 1]);
          if (s) emitSimpleBox(target, lx, ly, lz, 0.4375, 0, 0.5625, 0.5625, 1, 1, textures, selfSky, selfBlk, tr, tg, tb, 0, 0x3f, [0, 0, 1, 1]);
          if (w) emitSimpleBox(target, lx, ly, lz, 0, 0, 0.4375, 0.4375, 1, 0.5625, textures, selfSky, selfBlk, tr, tg, tb, 0, 0x3f, [0, 0, 1, 1]);
          if (e) emitSimpleBox(target, lx, ly, lz, 0.5625, 0, 0.4375, 1, 1, 0.5625, textures, selfSky, selfBlk, tr, tg, tb, 0, 0x3f, [0, 0, 1, 1]);
          continue;
        }

        // 10. Torch & Redstone Torch
        if (def.shape === RenderShape.Torch) {
          const tex = id === BlockId.RedstoneTorch && (meta & 8) !== 0 ? TexId.RedstoneTorchOff : textures[0];
          const attach = meta & 7; // 0=floor, 1=N(on S wall z=1), 2=E(on W wall x=0), 3=S(on N wall z=0), 4=W(on E wall x=1)
          const rX = 0.0625;
          let bx = 0.5, by = 0, bz = 0.5;
          let tiltX = 0, tiltZ = 0;
          if (attach === 1) { bz = 0.9375; by = 0.22; tiltZ = -0.22; }
          else if (attach === 2) { bx = 0.0625; by = 0.22; tiltX = 0.22; }
          else if (attach === 3) { bz = 0.0625; by = 0.22; tiltZ = 0.22; }
          else if (attach === 4) { bx = 0.9375; by = 0.22; tiltX = -0.22; }

          const tx = bx + tiltX, tz = bz + tiltZ;
          const x0 = lx + bx - rX, x1 = lx + bx + rX;
          const tx0 = lx + tx - rX, tx1 = lx + tx + rX;
          const z0 = lz + bz - rX, z1 = lz + bz + rX;
          const tz0 = lz + tz - rX, tz1 = lz + tz + rX;
          const y0 = ly + by, y1 = ly + by + 0.625;
          // UV cropped to stick center (cols 7..9, rows 3..15)
          const u0 = 7 / 16, u1 = 9 / 16, v0 = 3 / 16, v1 = 1;

          target.pushQuad([tx1, y1, tz0, u0, v0, 3, selfSky, selfBlk], [x1, y0, z0, u0, v1, 3, selfSky, selfBlk], [x0, y0, z0, u1, v1, 3, selfSky, selfBlk], [tx0, y1, tz0, u1, v0, 3, selfSky, selfBlk], 2, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([tx0, y1, tz1, u0, v0, 3, selfSky, selfBlk], [x0, y0, z1, u0, v1, 3, selfSky, selfBlk], [x1, y0, z1, u1, v1, 3, selfSky, selfBlk], [tx1, y1, tz1, u1, v0, 3, selfSky, selfBlk], 3, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([tx0, y1, tz0, u0, v0, 3, selfSky, selfBlk], [x0, y0, z0, u0, v1, 3, selfSky, selfBlk], [x0, y0, z1, u1, v1, 3, selfSky, selfBlk], [tx0, y1, tz1, u1, v0, 3, selfSky, selfBlk], 4, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([tx1, y1, tz1, u0, v0, 3, selfSky, selfBlk], [x1, y0, z1, u0, v1, 3, selfSky, selfBlk], [x1, y0, z0, u1, v1, 3, selfSky, selfBlk], [tx1, y1, tz0, u1, v0, 3, selfSky, selfBlk], 5, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([x0, y0, z1, u0, v1, 3, selfSky, selfBlk], [x0, y0, z0, u0, v0, 3, selfSky, selfBlk], [x1, y0, z0, u1, v0, 3, selfSky, selfBlk], [x1, y0, z1, u1, v1, 3, selfSky, selfBlk], 1, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          const flameX0 = lx + bx - 0.125, flameX1 = lx + bx + 0.125;
          const flameZ0 = lz + bz - 0.125, flameZ1 = lz + bz + 0.125;
          const flameY0 = y1 - 0.05, flameY1 = y1 + 0.18;
          const flameColor: [number, number, number] = id === BlockId.RedstoneTorch
            ? ((meta & 8) !== 0 ? [125, 45, 37] : [255, 92, 63])
            : [255, 210, 112];
          const flameTex = TexId.ParticleFlame;
          const flags = FLAG_NO_DIR_SHADE;
          target.pushQuad(
            [flameX0, flameY0, lz + bz, 0, 1, 3, selfSky, selfBlk],
            [flameX0, flameY1, lz + bz, 0, 0, 3, selfSky, selfBlk],
            [flameX1, flameY1, lz + bz, 1, 0, 3, selfSky, selfBlk],
            [flameX1, flameY0, lz + bz, 1, 1, 3, selfSky, selfBlk],
            3, flameTex, flameColor[0], flameColor[1], flameColor[2], flags
          );
          target.pushQuad(
            [flameX1, flameY0, lz + bz, 1, 1, 3, selfSky, selfBlk],
            [flameX1, flameY1, lz + bz, 1, 0, 3, selfSky, selfBlk],
            [flameX0, flameY1, lz + bz, 0, 0, 3, selfSky, selfBlk],
            [flameX0, flameY0, lz + bz, 0, 1, 3, selfSky, selfBlk],
            3, flameTex, flameColor[0], flameColor[1], flameColor[2], flags
          );
          target.pushQuad(
            [lx + bx, flameY0, flameZ1, 0, 1, 3, selfSky, selfBlk],
            [lx + bx, flameY1, flameZ1, 0, 0, 3, selfSky, selfBlk],
            [lx + bx, flameY1, flameZ0, 1, 0, 3, selfSky, selfBlk],
            [lx + bx, flameY0, flameZ0, 1, 1, 3, selfSky, selfBlk],
            4, flameTex, flameColor[0], flameColor[1], flameColor[2], flags
          );
          target.pushQuad(
            [lx + bx, flameY0, flameZ0, 1, 1, 3, selfSky, selfBlk],
            [lx + bx, flameY1, flameZ0, 1, 0, 3, selfSky, selfBlk],
            [lx + bx, flameY1, flameZ1, 0, 0, 3, selfSky, selfBlk],
            [lx + bx, flameY0, flameZ1, 0, 1, 3, selfSky, selfBlk],
            4, flameTex, flameColor[0], flameColor[1], flameColor[2], flags
          );
          continue;
        }

        // 11. Door & Trapdoor
        if (def.shape === RenderShape.Door) {
          const upper = (meta & 8) !== 0;
          const open = (meta & 4) !== 0;
          const f = open ? ((meta & 3) + 1) & 3 : (meta & 3);
          const tex = upper ? textures[0] : textures[1];
          const tArr: [TexId, TexId, TexId, TexId, TexId, TexId] = [tex, tex, tex, tex, tex, tex];
          const t = 0.1875;
          if (f === 0) emitSimpleBox(target, lx, ly, lz, 0, 0, 1 - t, 1, 1, 1, tArr, selfSky, selfBlk, tr, tg, tb);
          else if (f === 1) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, t, 1, 1, tArr, selfSky, selfBlk, tr, tg, tb);
          else if (f === 2) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 1, 1, t, tArr, selfSky, selfBlk, tr, tg, tb);
          else emitSimpleBox(target, lx, ly, lz, 1 - t, 0, 0, 1, 1, 1, tArr, selfSky, selfBlk, tr, tg, tb);
          continue;
        }

        if (def.shape === RenderShape.Trapdoor) {
          const open = (meta & 4) !== 0;
          const top = (meta & 8) !== 0;
          if (!open) {
            emitSimpleBox(target, lx, ly, lz, 0, top ? 0.8125 : 0, 0, 1, top ? 1 : 0.1875, 1, textures, selfSky, selfBlk, tr, tg, tb);
          } else {
            const f = meta & 3;
            if (f === 0) emitSimpleBox(target, lx, ly, lz, 0, 0, 0.8125, 1, 1, 1, textures, selfSky, selfBlk, tr, tg, tb);
            else if (f === 1) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 0.1875, 1, 1, textures, selfSky, selfBlk, tr, tg, tb);
            else if (f === 2) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 1, 1, 0.1875, textures, selfSky, selfBlk, tr, tg, tb);
            else emitSimpleBox(target, lx, ly, lz, 0.8125, 0, 0, 1, 1, 1, textures, selfSky, selfBlk, tr, tg, tb);
          }
          continue;
        }

        // 12. Chest / Bed / Cactus / Lantern / SnowLayer / Ladder / Vine / Rail / Redstone / Lever / Button / Plate / Portal / LilyPad
        if (def.shape === RenderShape.Chest) {
          emitSimpleBox(target, lx, ly, lz, 0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375, textures, selfSky, selfBlk, tr, tg, tb, 0, 0x3f, [0, 0, 1, 1]);
          continue;
        }
        if (def.shape === RenderShape.Bed) {
          const isHead = (meta & 4) !== 0;
          const facing = meta & 3; // 0=N(-Z), 1=E(+X), 2=S(+Z), 3=W(-X)
          const topTex = isHead ? TexId.BedTopHead : TexId.BedTopFoot;
          const sideTex = TexId.BedSideFoot;
          const bTex: [TexId, TexId, TexId, TexId, TexId, TexId] = [
            topTex, TexId.OakPlanks, sideTex, sideTex, sideTex, sideTex,
          ];
          // Draw sides & bottom without top face, then draw rotated top face
          emitSimpleBox(target, lx, ly, lz, 0, 0.1875, 0, 1, 0.5625, 1, bTex, selfSky, selfBlk, 255, 255, 255, 0, 0x3e);
          const yTop = ly + 0.5625;
          const uvs: Array<[number, number]> =
            facing === 0
              ? [[0, 0], [0, 1], [1, 1], [1, 0]]
              : facing === 1
              ? [[0, 1], [1, 1], [1, 0], [0, 0]]
              : facing === 2
              ? [[1, 1], [1, 0], [0, 0], [0, 1]]
              : [[1, 0], [0, 0], [0, 1], [1, 1]];
          target.pushQuad(
            [lx, yTop, lz, uvs[0][0], uvs[0][1], 3, selfSky, selfBlk],
            [lx, yTop, lz + 1, uvs[1][0], uvs[1][1], 3, selfSky, selfBlk],
            [lx + 1, yTop, lz + 1, uvs[2][0], uvs[2][1], 3, selfSky, selfBlk],
            [lx + 1, yTop, lz, uvs[3][0], uvs[3][1], 3, selfSky, selfBlk],
            0, topTex, 255, 255, 255, 0
          );
          const legTex: [TexId, TexId, TexId, TexId, TexId, TexId] = [TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks];
          // Only emit 2 outer-end legs per bed half (4 total legs instead of 8)
          const emitNW = (isHead && (facing === 0 || facing === 3)) || (!isHead && (facing === 1 || facing === 2));
          const emitNE = (isHead && (facing === 0 || facing === 1)) || (!isHead && (facing === 2 || facing === 3));
          const emitSW = (isHead && (facing === 2 || facing === 3)) || (!isHead && (facing === 0 || facing === 1));
          const emitSE = (isHead && (facing === 1 || facing === 2)) || (!isHead && (facing === 0 || facing === 3));
          if (emitNW) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 0.1875, 0.1875, 0.1875, legTex, selfSky, selfBlk, 255, 255, 255);
          if (emitNE) emitSimpleBox(target, lx, ly, lz, 0.8125, 0, 0, 1, 0.1875, 0.1875, legTex, selfSky, selfBlk, 255, 255, 255);
          if (emitSW) emitSimpleBox(target, lx, ly, lz, 0, 0, 0.8125, 0.1875, 0.1875, 1, legTex, selfSky, selfBlk, 255, 255, 255);
          if (emitSE) emitSimpleBox(target, lx, ly, lz, 0.8125, 0, 0.8125, 1, 0.1875, 1, legTex, selfSky, selfBlk, 255, 255, 255);
          continue;
        }
        if (def.shape === RenderShape.Cactus) {
          emitSimpleBox(target, lx, ly, lz, 0.0625, 0, 0.0625, 0.9375, 1, 0.9375, textures, selfSky, selfBlk, 255, 255, 255, 0, 0x3f, [0, 0, 1, 1]);
          continue;
        }
        if (def.shape === RenderShape.Lantern) {
          // Map lantern body UVs directly to the drawn lantern silhouette (cols 5..11, rows 4..14)
          const x0 = lx + 0.3125, x1 = lx + 0.6875;
          const y0 = ly, y1 = ly + 0.5;
          const z0 = lz + 0.3125, z1 = lz + 0.6875;
          const u0 = 5 / 16, u1 = 11 / 16;
          const sv0 = 4 / 16, sv1 = 14 / 16;
          const cv0 = 2 / 16, cv1 = 5 / 16;
          const tex = textures[0];
          target.pushQuad([x0, y1, z0, u0, cv0, 3, selfSky, selfBlk], [x0, y1, z1, u0, cv1, 3, selfSky, selfBlk], [x1, y1, z1, u1, cv1, 3, selfSky, selfBlk], [x1, y1, z0, u1, cv0, 3, selfSky, selfBlk], 0, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([x0, y0, z1, u0, cv1, 3, selfSky, selfBlk], [x0, y0, z0, u0, cv0, 3, selfSky, selfBlk], [x1, y0, z0, u1, cv0, 3, selfSky, selfBlk], [x1, y0, z1, u1, cv1, 3, selfSky, selfBlk], 1, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([x1, y1, z0, u0, sv0, 3, selfSky, selfBlk], [x1, y0, z0, u0, sv1, 3, selfSky, selfBlk], [x0, y0, z0, u1, sv1, 3, selfSky, selfBlk], [x0, y1, z0, u1, sv0, 3, selfSky, selfBlk], 2, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([x0, y1, z1, u0, sv0, 3, selfSky, selfBlk], [x0, y0, z1, u0, sv1, 3, selfSky, selfBlk], [x1, y0, z1, u1, sv1, 3, selfSky, selfBlk], [x1, y1, z1, u1, sv0, 3, selfSky, selfBlk], 3, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([x0, y1, z0, u0, sv0, 3, selfSky, selfBlk], [x0, y0, z0, u0, sv1, 3, selfSky, selfBlk], [x0, y0, z1, u1, sv1, 3, selfSky, selfBlk], [x0, y1, z1, u1, sv0, 3, selfSky, selfBlk], 4, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          target.pushQuad([x1, y1, z1, u0, sv0, 3, selfSky, selfBlk], [x1, y0, z1, u0, sv1, 3, selfSky, selfBlk], [x1, y0, z0, u1, sv1, 3, selfSky, selfBlk], [x1, y1, z0, u1, sv0, 3, selfSky, selfBlk], 5, tex, 255, 255, 255, FLAG_NO_DIR_SHADE);
          continue;
        }
        if (def.shape === RenderShape.SnowLayer) {
          const h = ((meta & 7) + 1) * 0.125;
          emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 1, h, 1, textures, selfSky, selfBlk, 255, 255, 255);
          continue;
        }
        if (def.shape === RenderShape.Ladder) {
          const f = meta & 3;
          const t = 0.0625;
          if (f === 0) emitSimpleBox(target, lx, ly, lz, 0, 0, 1 - t, 1, 1, 1, textures, selfSky, selfBlk, 255, 255, 255);
          else if (f === 1) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, t, 1, 1, textures, selfSky, selfBlk, 255, 255, 255);
          else if (f === 2) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 1, 1, t, textures, selfSky, selfBlk, 255, 255, 255);
          else emitSimpleBox(target, lx, ly, lz, 1 - t, 0, 0, 1, 1, 1, textures, selfSky, selfBlk, 255, 255, 255);
          continue;
        }
        if (def.shape === RenderShape.Vine) {
          const tex = textures[0];
          const attach = meta & 15;
          const t = 0.0625;
          if (attach === 0 || (attach & 1)) emitSimpleBox(target, lx, ly, lz, 0, 0, 1 - t, 1, 1, 1, [tex, tex, tex, tex, tex, tex], selfSky, selfBlk, tr, tg, tb);
          if (attach & 2) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, t, 1, 1, [tex, tex, tex, tex, tex, tex], selfSky, selfBlk, tr, tg, tb);
          if (attach & 4) emitSimpleBox(target, lx, ly, lz, 0, 0, 0, 1, 1, t, [tex, tex, tex, tex, tex, tex], selfSky, selfBlk, tr, tg, tb);
          if (attach & 8) emitSimpleBox(target, lx, ly, lz, 1 - t, 0, 0, 1, 1, 1, [tex, tex, tex, tex, tex, tex], selfSky, selfBlk, tr, tg, tb);
          continue;
        }
        if (def.shape === RenderShape.LilyPad) {
          // Sit just above the 0.875 water surface below
          const yPad = ly - 0.115;
          target.pushQuad([lx + 0.0625, yPad, lz + 0.0625, 0, 0, 3, selfSky, selfBlk], [lx + 0.0625, yPad, lz + 0.9375, 0, 1, 3, selfSky, selfBlk], [lx + 0.9375, yPad, lz + 0.9375, 1, 1, 3, selfSky, selfBlk], [lx + 0.9375, yPad, lz + 0.0625, 1, 0, 3, selfSky, selfBlk], 0, textures[0], tr, tg, tb, 0);
          continue;
        }
        if (def.shape === RenderShape.Rail) {
          const dir = meta & 1;
          const y = ly + 0.001;
          if (dir === 0) {
            target.pushQuad([lx, y, lz, 0, 0, 3, selfSky, selfBlk], [lx, y, lz + 1, 0, 1, 3, selfSky, selfBlk], [lx + 1, y, lz + 1, 1, 1, 3, selfSky, selfBlk], [lx + 1, y, lz, 1, 0, 3, selfSky, selfBlk], 0, textures[0], 255, 255, 255, 0);
          } else {
            target.pushQuad([lx, y, lz, 1, 0, 3, selfSky, selfBlk], [lx, y, lz + 1, 0, 0, 3, selfSky, selfBlk], [lx + 1, y, lz + 1, 0, 1, 3, selfSky, selfBlk], [lx + 1, y, lz, 1, 1, 3, selfSky, selfBlk], 0, textures[0], 255, 255, 255, 0);
          }
          continue;
        }
        if (def.shape === RenderShape.RedstoneDust) {
          const power = meta & 15;
          const intensity = power > 0 ? 110 + power * 9 : 72;
          const y = ly + 0.001;
          const isRed = (dx: number, dz: number) => {
            const nb = view.getBlock(wx + dx, wy, wz + dz);
            return nb === BlockId.RedstoneDust || nb === BlockId.RedstoneTorch || nb === BlockId.Lever ||
              nb === BlockId.StoneButton || nb === BlockId.OakPressurePlate ||
              nb === BlockId.StonePressurePlate || nb === BlockId.RedstoneBlock;
          };
          const cn = isRed(0, -1), cs = isRed(0, 1), cw = isRed(-1, 0), ce = isRed(1, 0);
          const dotMin = 0.375;
          const dotMax = 0.625;
          target.pushQuad(
            [lx + dotMin, y + 0.001, lz + dotMin, 0, 0, 3, selfSky, power],
            [lx + dotMin, y + 0.001, lz + dotMax, 0, 1, 3, selfSky, power],
            [lx + dotMax, y + 0.001, lz + dotMax, 1, 1, 3, selfSky, power],
            [lx + dotMax, y + 0.001, lz + dotMin, 1, 0, 3, selfSky, power],
            0, TexId.RedstoneDustDot, intensity, 12, 12, FLAG_NO_DIR_SHADE
          );
          if (cn || cs) {
            const zMin = cn ? 0 : dotMin;
            const zMax = cs ? 1 : dotMax;
            target.pushQuad(
              [lx + 0.4375, y + 0.002, lz + zMin, 0, 0, 3, selfSky, power],
              [lx + 0.4375, y + 0.002, lz + zMax, 0, 1, 3, selfSky, power],
              [lx + 0.5625, y + 0.002, lz + zMax, 1, 1, 3, selfSky, power],
              [lx + 0.5625, y + 0.002, lz + zMin, 1, 0, 3, selfSky, power],
              0, TexId.RedstoneDustLine, intensity, 12, 12, FLAG_NO_DIR_SHADE
            );
          }
          if (cw || ce) {
            const xMin = cw ? 0 : dotMin;
            const xMax = ce ? 1 : dotMax;
            target.pushQuad(
              [lx + xMin, y + 0.003, lz + 0.4375, 0, 0, 3, selfSky, power],
              [lx + xMin, y + 0.003, lz + 0.5625, 0, 1, 3, selfSky, power],
              [lx + xMax, y + 0.003, lz + 0.5625, 1, 1, 3, selfSky, power],
              [lx + xMax, y + 0.003, lz + 0.4375, 1, 0, 3, selfSky, power],
              0, TexId.RedstoneDustLine, intensity, 12, 12, FLAG_NO_DIR_SHADE
            );
          }
          continue;
        }
        if (def.shape === RenderShape.Lever) {
          const on = (meta & 4) !== 0;
          const attach = meta & 7;
          const stoneTextures: [TexId, TexId, TexId, TexId, TexId, TexId] = [TexId.LeverBase, TexId.LeverBase, TexId.LeverBase, TexId.LeverBase, TexId.LeverBase, TexId.LeverBase];
          const rodTextures: [TexId, TexId, TexId, TexId, TexId, TexId] = [TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks, TexId.OakPlanks];
          if (attach === 1) {
            emitSimpleBox(target, lx, ly, lz, 0.25, 0.3, 0.875, 0.75, 0.7, 1, stoneTextures, selfSky, selfBlk, 255, 255, 255);
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.4, on ? 0.5 : 0.68, 0.5625, 0.7, 0.875, rodTextures, selfSky, selfBlk, 255, 255, 255);
          } else if (attach === 2) {
            emitSimpleBox(target, lx, ly, lz, 0, 0.3, 0.25, 0.125, 0.7, 0.75, stoneTextures, selfSky, selfBlk, 255, 255, 255);
            emitSimpleBox(target, lx, ly, lz, on ? 0.125 : 0.3, 0.4, 0.4375, 0.5, 0.7, 0.5625, rodTextures, selfSky, selfBlk, 255, 255, 255);
          } else if (attach === 3) {
            emitSimpleBox(target, lx, ly, lz, 0.25, 0.3, 0, 0.75, 0.7, 0.125, stoneTextures, selfSky, selfBlk, 255, 255, 255);
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.4, 0.125, 0.5625, 0.7, on ? 0.5 : 0.32, rodTextures, selfSky, selfBlk, 255, 255, 255);
          } else if (attach === 4) {
            emitSimpleBox(target, lx, ly, lz, 0.875, 0.3, 0.25, 1, 0.7, 0.75, stoneTextures, selfSky, selfBlk, 255, 255, 255);
            emitSimpleBox(target, lx, ly, lz, 0.5, 0.4, 0.4375, on ? 0.875 : 0.7, 0.7, 0.5625, rodTextures, selfSky, selfBlk, 255, 255, 255);
          } else if (attach === 5) {
            emitSimpleBox(target, lx, ly, lz, 0.25, 0.875, 0.25, 0.75, 1, 0.75, stoneTextures, selfSky, selfBlk, 255, 255, 255);
            emitSimpleBox(target, lx, ly, lz, 0.4375, on ? 0.5 : 0.68, 0.4375, 0.5625, 0.875, 0.5625, rodTextures, selfSky, selfBlk, 255, 255, 255);
          } else {
            emitSimpleBox(target, lx, ly, lz, 0.25, 0, 0.25, 0.75, 0.125, 0.75, stoneTextures, selfSky, selfBlk, 255, 255, 255);
            emitSimpleBox(target, lx, ly, lz, 0.4375, 0.125, on ? 0.5 : 0.25, 0.5625, 0.625, on ? 0.625 : 0.375, rodTextures, selfSky, selfBlk, 255, 255, 255);
          }
          continue;
        }
        if (def.shape === RenderShape.Button) {
          for (const box of getBlockCollisionBoxes(id, meta)) {
            emitSimpleBox(target, lx, ly, lz, box.minX, box.minY, box.minZ, box.maxX, box.maxY, box.maxZ, textures, selfSky, selfBlk, 255, 255, 255);
          }
          continue;
        }
        if (def.shape === RenderShape.PressurePlate) {
          const pressed = (meta & 4) !== 0;
          emitSimpleBox(target, lx, ly, lz, 0.0625, 0, 0.0625, 0.9375, pressed ? 0.0625 : 0.125, 0.9375, textures, selfSky, selfBlk, 255, 255, 255);
          continue;
        }
        if (def.shape === RenderShape.Portal) {
          const zAxis = (meta & 1) !== 0;
          let mask = 0;
          if (view.getBlock(wx, wy + 1, wz) !== BlockId.NetherPortal) mask |= 1;
          if (view.getBlock(wx, wy - 1, wz) !== BlockId.NetherPortal) mask |= 2;
          if (view.getBlock(wx, wy, wz - 1) !== BlockId.NetherPortal) mask |= 4;
          if (view.getBlock(wx, wy, wz + 1) !== BlockId.NetherPortal) mask |= 8;
          if (view.getBlock(wx - 1, wy, wz) !== BlockId.NetherPortal) mask |= 16;
          if (view.getBlock(wx + 1, wy, wz) !== BlockId.NetherPortal) mask |= 32;
          if (!zAxis) {
            emitSimpleBox(target, lx, ly, lz, 0, 0, 0.375, 1, 1, 0.625, textures, 15, 11, 255, 255, 255, FLAG_NO_DIR_SHADE, mask);
          } else {
            emitSimpleBox(target, lx, ly, lz, 0.375, 0, 0, 0.625, 1, 1, textures, 15, 11, 255, 255, 255, FLAG_NO_DIR_SHADE, mask);
          }
          continue;
        }
      }
    }
  }

  return {
    opaque: opaqueB.finish(),
    cutout: cutoutB.finish(),
    translucent: transB.finish(),
  };
}

/**
 * Builds a single centered 1x1x1 block mesh for dropped items or 3D held blocks.
 */
export function buildSingleBlockItemMesh(blockId: number): Float32Array {
  const def = getBlockDef(blockId);
  const verts: number[] = [];
  const tex = def.textures;
  // Returns flat [x, y, z, nx, ny, nz, u, v, texLayer] * 36 vertices (6 faces * 2 tris)
  const addQuad = (
    p0: [number, number, number], p1: [number, number, number],
    p2: [number, number, number], p3: [number, number, number],
    n: [number, number, number], layer: number
  ) => {
    const pts = [
      [...p0, 0, 0], [...p1, 0, 1], [...p2, 1, 1],
      [...p0, 0, 0], [...p2, 1, 1], [...p3, 1, 0],
    ];
    for (const pt of pts) {
      verts.push(pt[0], pt[1], pt[2], n[0], n[1], n[2], pt[3], pt[4], layer);
    }
  };

  if (def.shape === RenderShape.Cross || def.shape === RenderShape.Crop) {
    const bottom = -0.5;
    const top = 0.5;
    addQuad([-0.5, bottom, -0.5], [0.5, bottom, 0.5], [0.5, top, 0.5], [-0.5, top, -0.5], [0, 0, 1], tex[0]);
    addQuad([-0.5, top, -0.5], [0.5, top, 0.5], [0.5, bottom, 0.5], [-0.5, bottom, -0.5], [0, 0, -1], tex[0]);
    addQuad([-0.5, bottom, 0.5], [0.5, bottom, -0.5], [0.5, top, -0.5], [-0.5, top, 0.5], [0, 0, -1], tex[0]);
    addQuad([-0.5, top, 0.5], [0.5, top, -0.5], [0.5, bottom, -0.5], [-0.5, bottom, 0.5], [0, 0, 1], tex[0]);
  } else {
    for (const box of getBlockSelectionBoxes(blockId, 0)) {
      const x0 = box.minX - 0.5, x1 = box.maxX - 0.5;
      const y0 = box.minY - 0.5, y1 = box.maxY - 0.5;
      const z0 = box.minZ - 0.5, z1 = box.maxZ - 0.5;
      addQuad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], tex[0]);
      addQuad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0], tex[1]);
      addQuad([x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [0, 0, -1], tex[2]);
      addQuad([x0, y1, z1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [0, 0, 1], tex[3]);
      addQuad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [-1, 0, 0], tex[4]);
      addQuad([x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [1, 0, 0], tex[5]);
    }
  }
  return new Float32Array(verts);
}
