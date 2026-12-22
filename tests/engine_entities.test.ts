import { describe, expect, it, vi } from 'vitest';
import { ArrowEntity, DroppedItemEntity, EntityBase, EntityWorldView, PrimedTntEntity } from '../src/entities/Entity';
import { BlockId } from '../src/registry/blocks';
import { ItemId } from '../src/registry/items';
import { Player } from '../src/engine/Player';
import { World } from '../src/engine/World';

describe('entity and world edge cases', () => {
  it('resolves slight ground overlap and preserves grounded state on zero vertical motion', () => {
    class MovableEntity extends EntityBase {
      move(world: EntityWorldView, dy: number): void {
        this.moveAABB(world, 0, dy, 0);
      }
    }
    const world: EntityWorldView = {
      getBlock: (_x, y) => y === 0 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
      getSkyLight: () => 0,
      getBlockLight: () => 0,
      setBlock: vi.fn(),
      explode: vi.fn(),
      spawnDroppedItem: vi.fn(),
    };
    const entity = new MovableEntity('item', 0.5, 1.00001, 0.5);
    entity.height = 0.5;

    entity.move(world, -0.001);
    expect(entity.y).toBe(1);
    expect(entity.onGround).toBe(true);

    entity.move(world, 0);
    expect(entity.onGround).toBe(true);
  });

  it('stops arrows at the first solid block even when moving quickly', () => {
    const blocks = new Map<string, number>([['2,1,0', BlockId.Stone]]);
    const world: EntityWorldView = {
      getBlock: (x, y, z) => blocks.get(`${x},${y},${z}`) ?? BlockId.Air,
      getMeta: () => 0,
      getSkyLight: () => 0,
      getBlockLight: () => 0,
      setBlock: (x, y, z, id) => blocks.set(`${x},${y},${z}`, id),
      explode: vi.fn(),
      spawnDroppedItem: vi.fn(),
    };
    const arrow = new ArrowEntity(0.5, 1, 0.5, 4, 0, 0);

    arrow.tick(world);

    expect(arrow.inGround).toBe(true);
    expect(arrow.inGroundBlock).toEqual([2, 1, 0]);
    expect(arrow.x).toBeLessThan(2.5);
  });

  it('uses the actual fuse length to report TNT fuse progress', () => {
    const tnt = new PrimedTntEntity(0, 0, 0, 20, undefined, 40);
    expect(tnt.fuseProgress).toBe(0.5);
  });

  it('presses a stone button when an arrow hits it', () => {
    const blocks = new Map<string, number>([['0,0,0', BlockId.StoneButton]]);
    const metadata = new Map<string, number>();
    const scheduleBlockTick = vi.fn();
    const world: EntityWorldView = {
      getBlock: (x, y, z) => blocks.get(`${x},${y},${z}`) ?? BlockId.Air,
      getMeta: (x, y, z) => metadata.get(`${x},${y},${z}`) ?? 0,
      getSkyLight: () => 0,
      getBlockLight: () => 0,
      setBlock: (x, y, z, id, meta = 0) => {
        blocks.set(`${x},${y},${z}`, id);
        metadata.set(`${x},${y},${z}`, meta);
      },
      scheduleBlockTick,
      explode: vi.fn(),
      spawnDroppedItem: vi.fn(),
    };
    const arrow = new ArrowEntity(0.5, 0.05, 0.5, 0, 0, 0);

    arrow.tick(world);

    expect(metadata.get('0,0,0')! & 4).toBe(4);
    expect(scheduleBlockTick).toHaveBeenCalledWith(0, 0, 0, 20, 'button_off');
  });

  it('reports the count actually picked up when an item stack only partially fits', () => {
    const world = new World('pickup-test', 'superflat', false);
    world.chunks.set('0,0', world.generator.generateChunk(0, 0, world.dimension));
    const player = new Player();
    player.x = 0.5;
    player.y = 64;
    player.z = 0.5;
    player.inventory = Array.from({ length: 36 }, () => ({ id: ItemId.Coal, count: 64 }));
    player.inventory[0] = { id: BlockId.DiamondBlock, count: 63 };
    const dropped = new DroppedItemEntity(0.5, 64.7, 0.5, { id: BlockId.DiamondBlock, count: 2 }, 0);
    world.entities.push(dropped);
    const pickupHandler = vi.fn();
    world.events.onItemPickup = pickupHandler;

    world.tick(player);

    expect(pickupHandler).toHaveBeenCalledWith({ id: BlockId.DiamondBlock, count: 1 });
    expect(dropped.itemStack.count).toBe(1);
    expect(dropped.dead).toBe(false);
    world.dispose();
  });

  it('does not pull dropped stacks toward a player whose inventory is full', () => {
    const world = new World('full-inventory-test', 'superflat', false);
    world.chunks.set('0,0', world.generator.generateChunk(0, 0, world.dimension));
    const player = new Player();
    player.x = 0.5;
    player.y = 64;
    player.z = 0.5;
    player.inventory = Array.from({ length: 36 }, () => ({ id: ItemId.Coal, count: 64 }));
    const dropped = new DroppedItemEntity(0.5, 64.7, 0.5, { id: ItemId.Coal, count: 1 }, 0);
    world.entities.push(dropped);
    const initialX = dropped.x;

    world.tick(player);

    expect(dropped.vx).toBe(0);
    expect(dropped.x).toBe(initialX);
    expect(dropped.dead).toBe(false);
    world.dispose();
  });

  it('kills players through the death callback regardless of gamemode', () => {
    const player = new Player();
    const onDamage = vi.fn();
    player.gamemode = 'creative';
    player.onDamage = onDamage;

    player.kill('command');
    player.kill('command');

    expect(player.health).toBe(0);
    expect(onDamage).toHaveBeenCalledTimes(1);
    expect(onDamage).toHaveBeenCalledWith(0, 'command');
  });
});