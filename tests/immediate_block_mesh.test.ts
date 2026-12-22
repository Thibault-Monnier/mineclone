import { describe, expect, it } from 'vitest';
import { World } from '../src/engine/World';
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
});