import { describe, expect, it } from 'vitest';
import { Player } from '../src/engine/Player';
import { World } from '../src/engine/World';
import { BlockId } from '../src/registry/blocks';

describe('World dimension portals', () => {
  it('reuses existing exit portals, preserves nearby blocks, and creates a return portal', () => {
    const world = new World('portal-link-test', 'superflat', false);
    world.dimension = 'nether';
    world.ensureAreaLoadedSync(0, 0, 1);
    for (let y = 64; y <= 66; y++) {
      world.setBlock(1, y, 0, BlockId.NetherPortal);
      world.setBlock(2, y, 0, BlockId.NetherPortal);
    }
    world.setBlock(0, 64, 0, BlockId.DiamondBlock);
    world.dimension = 'overworld';
    world.ensureAreaLoadedSync(0, 0, 1);

    const player = new Player();
    player.x = 8.5;
    player.y = 64;
    player.z = 0.5;
    world.switchDimension(player);

    expect(world.dimension).toBe('nether');
    expect(player.x).toBe(2);
    expect(player.z).toBe(0.5);
    expect(world.getBlock(0, 64, 0)).toBe(BlockId.DiamondBlock);

    world.switchDimension(player);

    expect(world.dimension).toBe('overworld');
    expect(world.getBlock(16, Math.floor(player.y), 2)).toBe(BlockId.NetherPortal);
    expect(world.getBlock(17, Math.floor(player.y), 2)).toBe(BlockId.NetherPortal);
    world.dispose();
  });
});