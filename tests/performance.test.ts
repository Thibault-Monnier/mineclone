import { describe, expect, it } from 'vitest';
import { World } from '../src/engine/World';
import { buildSubChunkMesh } from '../src/render/ChunkMesher';
import type { SubChunkMeshBuffers } from '../src/render/ChunkMesher';
import { BlockId } from '../src/registry/blocks';
import { Chunk } from '../src/world/Chunk';

describe('World performance', () => {
  it('benchmarks chunk generation and meshing for a render-distance-3 neighborhood', () => {
    const world = new World('performance-seed', 'default', false);
    const generationStarted = performance.now();
    world.ensureAreaLoadedSync(0, 0, 3);
    const generationMs = performance.now() - generationStarted;

    let worldFingerprint = 2166136261;
    const mixWorld = (value: number): void => {
      worldFingerprint = Math.imul(worldFingerprint ^ value, 16777619) >>> 0;
    };
    for (const chunk of world.chunks.values()) {
      mixWorld(chunk.cx);
      mixWorld(chunk.cz);
      for (const value of chunk.biomes) mixWorld(value);
      for (const value of chunk.heightMap) mixWorld(value);
      for (const subChunk of chunk.subChunks) {
        if (!subChunk) {
          mixWorld(0xffffffff);
          continue;
        }
        for (const value of subChunk.blocks) mixWorld(value);
        for (const value of subChunk.meta) mixWorld(value);
        for (const value of subChunk.light) mixWorld(value);
      }
    }

    let updateCount = 0;
    let meshCount = 0;
    let vertexCount = 0;
    let meshFingerprint = 2166136261;
    const completedMeshes: Array<{ cx: number; sy: number; cz: number; mesh: SubChunkMeshBuffers }> = [];
    const mixMesh = (value: number): void => {
      meshFingerprint = Math.imul(meshFingerprint ^ value, 16777619) >>> 0;
    };
    const uploadMesh = (cx: number, sy: number, cz: number, mesh: SubChunkMeshBuffers): void => {
      updateCount++;
      let meshVertexCount = 0;
      for (const data of [mesh.opaque, mesh.cutout, mesh.translucent]) {
        meshVertexCount += data.length;
        vertexCount += data.length;
      }
      if (meshVertexCount === 0) return;
      meshCount++;
      completedMeshes.push({ cx, sy, cz, mesh });
      mixMesh(cx);
      mixMesh(sy);
      mixMesh(cz);
      for (const data of [mesh.opaque, mesh.cutout, mesh.translucent]) {
        for (const value of data) mixMesh(value);
      }
    };
    const meshingStarted = performance.now();
    world.flushDirtyMeshes(8, 80, 8, true, uploadMesh, 5.5);
    const firstFlushMs = performance.now() - meshingStarted;
    let remainingDirtySubChunks = 0;
    for (const chunk of world.chunks.values()) {
      for (const isDirty of chunk.dirtySubChunks) {
        if (isDirty !== 0) remainingDirtySubChunks++;
      }
    }
    const dirtyAfterFirstFlush = remainingDirtySubChunks;
    let flushPassCount = 1;
    while (remainingDirtySubChunks > 0 && flushPassCount < 5000) {
      world.flushDirtyMeshes(8, 80, 8, true, uploadMesh, 5.5);
      remainingDirtySubChunks = 0;
      for (const chunk of world.chunks.values()) {
        for (const isDirty of chunk.dirtySubChunks) {
          if (isDirty !== 0) remainingDirtySubChunks++;
        }
      }
      flushPassCount++;
    }
    const meshingMs = performance.now() - meshingStarted;

    let referenceMeshFingerprint = 2166136261;
    const mixReferenceMesh = (value: number): void => {
      referenceMeshFingerprint = Math.imul(referenceMeshFingerprint ^ value, 16777619) >>> 0;
    };
    for (const { cx, sy, cz, mesh } of completedMeshes) {
      const reference = buildSubChunkMesh(world, world.getChunk(cx, cz)!, sy, true);
      expect(mesh.opaque.length).toBe(reference.opaque.length);
      expect(mesh.cutout.length).toBe(reference.cutout.length);
      expect(mesh.translucent.length).toBe(reference.translucent.length);
      mixReferenceMesh(cx);
      mixReferenceMesh(sy);
      mixReferenceMesh(cz);
      for (const data of [reference.opaque, reference.cutout, reference.translucent]) {
        for (const value of data) mixReferenceMesh(value);
      }
    }

    console.info(
      `Render-distance-3 benchmark: ${world.chunks.size} chunks generated in ${generationMs.toFixed(1)} ms; ` +
      `first 5.5 ms-budget flush ${firstFlushMs.toFixed(1)} ms / ${dirtyAfterFirstFlush} sections left; ` +
      `${meshCount} non-empty meshes / ${updateCount} updates in ${meshingMs.toFixed(1)} ms ` +
      `(${vertexCount} packed vertex words) over ${flushPassCount} 5.5 ms-budgeted flushes; ` +
      `world=${worldFingerprint}, mesh=${meshFingerprint}.`
    );

    expect(world.chunks.size).toBe(49);
    expect(meshCount).toBeGreaterThan(0);
    expect(firstFlushMs).toBeGreaterThan(0);
    expect(dirtyAfterFirstFlush).toBeGreaterThan(0);
    expect(remainingDirtySubChunks).toBe(0);
    expect(flushPassCount).toBeGreaterThan(1);
    expect(flushPassCount).toBeLessThan(5000);
    expect(vertexCount).toBeGreaterThan(0);
    expect(worldFingerprint).toBe(1429967946);
    expect(meshFingerprint).toBe(3179605593);
    expect(referenceMeshFingerprint).toBe(meshFingerprint);
    world.dispose();
  }, 30_000);

  it('skips empty mesh uploads but clears a section after its last block is removed', () => {
    const world = new World('empty-mesh-test', 'default', false);
    const chunk = new Chunk(0, 0);
    world.chunks.set('0,0', chunk);

    let updateCount = 0;
    world.flushDirtyMeshes(8, 80, 8, true, () => updateCount++, 60_000);
    expect(updateCount).toBe(0);

    chunk.setBlock(8, 0, 8, BlockId.Stone);
    world.flushDirtyMeshes(8, 80, 8, true, () => updateCount++, 0);
    expect(chunk.dirtySubChunks[0]).toBe(1);
    chunk.setBlock(8, 8, 8, BlockId.Glass);
    const expectedMesh = buildSubChunkMesh(world, chunk, 0);
    const uploadedMeshes: SubChunkMeshBuffers[] = [];
    for (let pass = 0; chunk.dirtySubChunks[0] !== 0 && pass < 20; pass++) {
      world.flushDirtyMeshes(8, 80, 8, true, (_cx, sy, _cz, mesh) => {
        if (sy === 0) uploadedMeshes.push(mesh);
      }, 60_000);
    }
    expect(uploadedMeshes).toHaveLength(1);
    expect(uploadedMeshes[0].opaque).toEqual(expectedMesh.opaque);
    expect(uploadedMeshes[0].cutout).toEqual(expectedMesh.cutout);
    expect(uploadedMeshes[0].translucent).toEqual(expectedMesh.translucent);
    expect(chunk.dirtySubChunks[0]).toBe(0);

    chunk.setBlock(8, 0, 8, BlockId.Air);
    chunk.setBlock(8, 8, 8, BlockId.Air);
    let clearedMesh = false;
    world.flushDirtyMeshes(8, 80, 8, true, (_cx, sy, _cz, mesh) => {
      if (sy === 0) clearedMesh = mesh.opaque.length + mesh.cutout.length + mesh.translucent.length === 0;
    }, 60_000);
    expect(clearedMesh).toBe(true);
    expect(chunk.meshUploadedSubChunks[0]).toBe(0);
    world.dispose();
  });
});