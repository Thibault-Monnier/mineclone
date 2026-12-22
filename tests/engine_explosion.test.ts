import { describe, expect, it } from 'vitest';
import { Player } from '../src/engine/Player';
import { World } from '../src/engine/World';
import { BlockId } from '../src/registry/blocks';

describe('World explosions', () => {
  it('lets obsidian shield mobs and players from blast damage', () => {
    const world = new World('explosion-shield-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(2, 64, 0, BlockId.Obsidian);
    const mob = world.spawnMob('zombie', 3.5, 64, 0.5);
    const player = new Player();
    player.x = 3.5;
    player.y = 64;
    player.z = 0.5;

    world.explode(0.5, 64.5, 0.5, 2, player);

    expect(mob.health).toBe(mob.maxHealth);
    expect(player.health).toBe(player.maxHealth);
    expect(world.getBlock(2, 64, 0)).toBe(BlockId.Obsidian);
    world.dispose();
  });

  it('damages exposed mobs and removes nearby dropped items', () => {
    const world = new World('explosion-exposed-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    const mob = world.spawnMob('zombie', 3.5, 64, 0.5);
    world.spawnDroppedItem(1.5, 64, 0.5, { id: BlockId.DiamondBlock, count: 1 });
    const droppedItem = world.entities.find((entity) => entity.kind === 'item');

    world.explode(0.5, 64.5, 0.5, 2);

    expect(mob.health).toBeLessThan(mob.maxHealth);
    expect(droppedItem?.dead).toBe(true);
    world.dispose();
  });
});