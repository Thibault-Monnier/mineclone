import { describe, expect, it, vi } from 'vitest';
import { Game } from '../src/Game';
import { Player } from '../src/engine/Player';
import { World } from '../src/engine/World';
import type { RaycastBlockHit } from '../src/engine/Raycast';
import { buildSubChunkMesh } from '../src/render/ChunkMesher';
import { BlockId } from '../src/registry/blocks';
import { Chunk } from '../src/world/Chunk';

describe('immediate block meshes', () => {
  it('uploads the complete edited section without waiting for incremental slices', () => {
    const world = new World('immediate-mesh-test', 'default', false);
    const chunk = new Chunk(0, 0);
    world.chunks.set('0,0', chunk);

    chunk.setBlock(8, 8, 8, BlockId.Stone);
    world.flushDirtyMeshes(8, 8, 8, true, () => {}, 0);
    expect(chunk.dirtySubChunks[0]).toBe(1);

    chunk.setBlock(8, 9, 8, BlockId.Dirt);
    const expectedMesh = buildSubChunkMesh(world, chunk, 0);
    const uploaded: Array<{ sy: number; mesh: ReturnType<typeof buildSubChunkMesh> }> = [];

    world.flushDirtyMeshesImmediatelyAt(8, 9, 8, true, (_cx, sy, _cz, mesh) => {
      uploaded.push({ sy, mesh });
    });

    expect(uploaded).toHaveLength(1);
    expect(uploaded[0].sy).toBe(0);
    expect(uploaded[0].mesh.opaque).toEqual(expectedMesh.opaque);
    expect(uploaded[0].mesh.cutout).toEqual(expectedMesh.cutout);
    expect(uploaded[0].mesh.translucent).toEqual(expectedMesh.translucent);
    expect(chunk.dirtySubChunks[0]).toBe(0);
    expect(chunk.meshUploadedSubChunks[0]).toBe(1);
    world.dispose();
  });

  it('immediately refreshes the neighboring chunk mesh at a chunk edge', () => {
    const world = new World('immediate-boundary-mesh-test', 'default', false);
    world.chunks.set('0,0', new Chunk(0, 0));
    world.chunks.set('1,0', new Chunk(1, 0));
    world.setBlock(15, 8, 8, BlockId.Stone);
    world.setBlock(16, 8, 8, BlockId.Dirt);
    const uploadedChunks: number[] = [];

    world.flushDirtyMeshesImmediatelyAt(15, 8, 8, true, (cx) => uploadedChunks.push(cx));

    expect(uploadedChunks).toEqual(expect.arrayContaining([0, 1]));
    expect(world.getChunk(0, 0)!.dirtySubChunks[0]).toBe(0);
    expect(world.getChunk(1, 0)!.dirtySubChunks[0]).toBe(0);
    world.dispose();
  });

  it('immediately uploads the updated mesh when a block is broken', () => {
    const world = new World('immediate-break-mesh-test', 'default', false);
    world.dimension = 'nether';
    const chunk = new Chunk(0, 0, undefined, undefined, 'nether');
    world.chunks.set('0,0', chunk);
    chunk.setBlock(8, 8, 8, BlockId.Dirt);
    world.flushDirtyMeshes(8, 8, 8, true, () => {}, 60_000);

    const player = new Player();
    player.gamemode = 'creative';
    const uploadSubChunkMesh = vi.fn();
    const game = Object.assign(Object.create(Game.prototype) as Game, {
      world,
      player,
      renderer: { uploadSubChunkMesh },
      ui: { options: { fancyGraphics: true } },
    });
    const hit: RaycastBlockHit = {
      wx: 8,
      wy: 8,
      wz: 8,
      prevX: 8,
      prevY: 8,
      prevZ: 7,
      normal: [0, 0, 1],
      blockId: BlockId.Dirt,
      meta: 0,
      distance: 1,
      boxes: [],
    };

    (game as unknown as { breakTargetedBlock: (target: RaycastBlockHit) => void }).breakTargetedBlock(hit);

    const expectedMesh = buildSubChunkMesh(world, chunk, 0);
    expect(uploadSubChunkMesh).toHaveBeenCalledTimes(1);
    expect(uploadSubChunkMesh).toHaveBeenCalledWith(0, 0, 0, expectedMesh);
    expect(chunk.dirtySubChunks[0]).toBe(0);
    world.dispose();
  });
});