import { describe, expect, it } from 'vitest';
import { raycastBlocks } from '../src/engine/Raycast';
import { BlockId } from '../src/registry/blocks';

describe('raycastBlocks', () => {
  it('returns the correct exit face when the ray starts inside a solid block', () => {
    const world = {
      getBlock: (x: number, y: number, z: number) => x === 0 && y === 0 && z === 0 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };

    const hit = raycastBlocks(world, 0.5, 0.5, 0.5, 0, 0, 5);

    expect(hit).not.toBeNull();
    expect(hit?.distance).toBeGreaterThan(0);
    expect(hit?.normal).not.toEqual([0, 1, 0]);
  });

  it('skips flowing fluid and targets a source behind it', () => {
    const blocks = new Map<string, number>([
      ['0,0,0', BlockId.Water],
      ['0,0,-2', BlockId.Water],
    ]);
    const metadata = new Map<string, number>([['0,0,0', 1], ['0,0,-2', 0]]);
    const world = {
      getBlock: (x: number, y: number, z: number) => blocks.get(`${x},${y},${z}`) ?? BlockId.Air,
      getMeta: (x: number, y: number, z: number) => metadata.get(`${x},${y},${z}`) ?? 0,
    };

    const hit = raycastBlocks(world, 0.5, 0.5, 0.5, 0, 0, 5, true);

    expect(hit?.blockId).toBe(BlockId.Water);
    expect(hit?.wz).toBe(-2);
    expect(hit?.distance).toBeGreaterThan(0.5);
  });

  it('continues past the old 64-cell cap when the requested range is longer', () => {
    const world = {
      getBlock: (x: number, y: number, z: number) => x === 0 && y === 0 && z === -75 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };

    const hit = raycastBlocks(world, 0.5, 0.5, 0.5, 0, 0, 90);

    expect(hit?.blockId).toBe(BlockId.Stone);
    expect(hit?.wz).toBe(-75);
  });
});