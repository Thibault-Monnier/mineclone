import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/registry/blocks';
import { ParticleSystem } from '../src/render/ParticleSystem';
import { TexId } from '../src/textures/TexIds';
import { TextureAtlas } from '../src/textures/TextureAtlas';
import { buildSingleBlockItemMesh } from '../src/render/ChunkMesher';

describe('ParticleSystem', () => {
  it('uses distinct atlas layers for visual particle effects', () => {
    const particles = new ParticleSystem();
    particles.spawnExplosion(0, 0, 0, 1);
    particles.spawnFlame(0, 0, 0);
    particles.spawnCrit(0, 0, 0);
    particles.spawnSplash(0, 0, 0);
    particles.spawnHeart(0, 0, 0);

    expect(particles.particles[0].texLayer).toBe(TexId.ParticleExplosion);
    expect(particles.particles[1].texLayer).toBe(TexId.ParticleFlame);
    expect(particles.particles[2].texLayer).toBe(TexId.ParticleCrit);
    expect(particles.particles[12].texLayer).toBe(TexId.ParticleSplash);
    expect(particles.particles[24].texLayer).toBe(TexId.ParticleHeart);

    particles.spawnBlockBreak(0, 0, 0, BlockId.GrassBlock, 1);
    expect(particles.particles[25].texLayer).toBe(TexId.GrassTop);
    particles.clear();
    expect(particles.particles).toHaveLength(0);
  });

  it('initializes non-empty atlas layers for every particle effect', () => {
    const atlas = new TextureAtlas();
    for (const id of [
      TexId.ParticleExplosion,
      TexId.ParticleFlame,
      TexId.ParticleCrit,
      TexId.ParticleSplash,
      TexId.ParticleHeart,
    ]) {
      expect(atlas.getLayer(id).some((value) => value !== 0)).toBe(true);
    }
  });

  it('uses block selection geometry for held and dropped block meshes', () => {
    const stone = buildSingleBlockItemMesh(BlockId.Stone);
    const slab = buildSingleBlockItemMesh(BlockId.OakSlab);
    const stairs = buildSingleBlockItemMesh(BlockId.OakStairs);
    const flower = buildSingleBlockItemMesh(BlockId.Poppy);
    const maxY = (vertices: Float32Array) => {
      let highest = -Infinity;
      for (let i = 1; i < vertices.length; i += 9) highest = Math.max(highest, vertices[i]);
      return highest;
    };

    expect(maxY(stone)).toBe(0.5);
    expect(maxY(slab)).toBe(0);
    expect(stairs.length).toBeGreaterThan(stone.length);
    expect(flower.length).toBeLessThan(stone.length);
  });

  it('removes expired particles without retaining the last element', () => {
    const particles = new ParticleSystem();
    particles.spawn({
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.1,
      life: 0, maxLife: 0.1, gravity: 0, texLayer: TexId.White,
      u0: 0, v0: 0, u1: 1, v1: 1, r: 1, g: 1, b: 1, a: 1,
    });
    particles.spawn({
      x: 1, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.1,
      life: 0, maxLife: 1, gravity: 0, texLayer: TexId.White,
      u0: 0, v0: 0, u1: 1, v1: 1, r: 1, g: 1, b: 1, a: 1,
    });

    particles.update(0.2);

    expect(particles.particles).toHaveLength(1);
    expect(particles.particles[0].x).toBe(1);
  });
});