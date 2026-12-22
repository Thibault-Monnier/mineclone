import { describe, expect, it } from 'vitest';
import { ArrowEntity } from '../src/entities/Entity';
import { Player } from '../src/engine/Player';
import { World } from '../src/engine/World';
import { BlockId } from '../src/registry/blocks';
import { ItemId } from '../src/registry/items';

describe('World mechanics edge cases', () => {
  it('lets players and mobs activate stone plates but not dropped items or arrows', () => {
    const world = new World('stone-plate-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    const player = new Player();
    player.x = 0.5;
    player.y = 64;
    player.z = 0.5;
    world.setBlock(0, 64, 0, BlockId.StonePressurePlate);
    world.spawnDroppedItem(0.5, 64.1, 0.5, { id: ItemId.Coal, count: 1 }, 100);
    world.entities.push(new ArrowEntity(0.5, 64.1, 0.5, 0, 0, 0));

    world.tick(player);

    expect(world.getMeta(0, 64, 0) & 4).toBe(4);
    world.dispose();

    const itemOnlyWorld = new World('stone-plate-item-test', 'superflat', false);
    itemOnlyWorld.ensureAreaLoadedSync(0, 0, 0);
    itemOnlyWorld.setBlock(0, 64, 0, BlockId.StonePressurePlate);
    itemOnlyWorld.spawnDroppedItem(0.5, 64.1, 0.5, { id: ItemId.Coal, count: 1 }, 100);
    itemOnlyWorld.entities.push(new ArrowEntity(0.5, 64.1, 0.5, 0, 0, 0));
    const distantPlayer = new Player();
    distantPlayer.x = 10;
    distantPlayer.z = 10;

    itemOnlyWorld.tick(distantPlayer);

    expect(itemOnlyWorld.getMeta(0, 64, 0) & 4).toBe(0);
    itemOnlyWorld.dispose();
  });

  it('allows arrows and dropped items to activate wooden pressure plates', () => {
    const world = new World('wood-plate-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(0, 64, 0, BlockId.OakPressurePlate);
    world.spawnDroppedItem(0.5, 64.1, 0.5, { id: ItemId.Coal, count: 1 }, 100);
    world.entities.push(new ArrowEntity(0.5, 64.1, 0.5, 0, 0, 0));
    const distantPlayer = new Player();
    distantPlayer.x = 10;
    distantPlayer.z = 10;

    world.tick(distantPlayer);

    expect(world.getMeta(0, 64, 0) & 4).toBe(4);
    world.dispose();
  });

  it('cools furnace progress instead of resetting it when smelting pauses', () => {
    const world = new World('furnace-cooldown-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(0, 64, 0, BlockId.Furnace);
    const furnace = world.getFurnaceState(0, 64, 0)!;
    furnace.input = { id: ItemId.RawIron, count: 1 };
    furnace.cookTime = 10;
    world.activeFurnaces.add('overworld:0,64,0');

    world.tick(new Player());

    expect(furnace.cookTime).toBe(8);
    world.dispose();
  });

  it('pops a cactus when an adjacent solid block is placed', () => {
    const world = new World('cactus-neighbor-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(5, 63, 5, BlockId.Sand);
    world.setBlock(5, 64, 5, BlockId.Cactus);

    world.setBlock(6, 64, 5, BlockId.Stone);

    expect(world.getBlock(5, 64, 5)).toBe(BlockId.Air);
    expect(world.entities.some((entity) => entity.kind === 'item')).toBe(true);
    world.dispose();
  });

  it('does not spawn more than 28 mobs at the natural-spawn cap', () => {
    const world = new World('mob-cap-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    for (let i = 0; i < 28; i++) world.spawnMob('pig', 8.5 + (i % 4) * 0.2, 64, 8.5 + Math.floor(i / 4) * 0.2);
    world.tickCount = 39;

    world.tick(new Player());

    expect(world.entities.filter((entity) => entity.kind === 'pig')).toHaveLength(28);
    world.dispose();
  });

  it('keeps wall-mounted levers attached when the block below them is broken', () => {
    const world = new World('wall-lever-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(4, 64, 5, BlockId.Stone);
    world.setBlock(5, 63, 5, BlockId.Stone);
    world.setBlock(5, 64, 5, BlockId.Lever, 4);

    world.setBlock(5, 63, 5, BlockId.Air);

    expect(world.getBlock(5, 64, 5)).toBe(BlockId.Lever);
    world.dispose();
  });

  it('re-derives active furnaces from loaded block entities during importState', () => {
    const world = new World('furnace-import-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    world.setBlock(2, 64, 2, BlockId.Furnace);
    const furnace = world.getFurnaceState(2, 64, 2)!;
    furnace.burnTime = 40;
    world.activeFurnaces.clear();

    world.importState(undefined);

    expect(world.activeFurnaces.has('overworld:2,64,2')).toBe(true);
    world.dispose();
  });
});