import { describe, expect, it } from 'vitest';
import { BlockId, ToolType } from '../src/registry/blocks';
import {
  ItemId,
  computeBreakTimeSeconds,
  getBlockDrops,
  getItemDef,
} from '../src/registry/items';
import { CRAFTING_RECIPES, SMELTING_RECIPES } from '../src/registry/recipes';

describe('item and recipe registry', () => {
  it('only assigns furnace fuel to flammable wood variants', () => {
    expect(getItemDef(BlockId.OakSlab)?.fuelTicks).toBe(150);
    expect(getItemDef(BlockId.CobblestoneSlab)?.fuelTicks).toBe(0);
    expect(getItemDef(BlockId.StoneBrickStairs)?.fuelTicks).toBe(0);
    expect(getItemDef(BlockId.IronDoor)?.fuelTicks).toBe(0);
    expect(getItemDef(BlockId.OakDoor)?.fuelTicks).toBe(300);
    expect(getItemDef(BlockId.OakTrapdoor)?.fuelTicks).toBe(300);
    expect(getItemDef(BlockId.OakFence)?.fuelTicks).toBe(300);
  });

  it('registers new items, smelting, and nugget recipes', () => {
    for (const id of [
      ItemId.IronNugget,
      ItemId.GoldNugget,
      ItemId.NetheriteScrap,
      ItemId.NetheriteIngot,
      ItemId.Snowball,
      ItemId.RawMutton,
      ItemId.CookedMutton,
      ItemId.SpiderEye,
    ]) {
      expect(getItemDef(id)).toBeDefined();
    }
    expect(SMELTING_RECIPES.find((recipe) => recipe.input === ItemId.RawMutton)?.result).toEqual({
      id: ItemId.CookedMutton,
      count: 1,
    });
    expect(CRAFTING_RECIPES.some((recipe) => recipe.result.id === BlockId.Lantern)).toBe(true);
    expect(CRAFTING_RECIPES.some((recipe) => recipe.result.id === ItemId.IronNugget)).toBe(true);
    expect(CRAFTING_RECIPES.some((recipe) => recipe.result.id === ItemId.NetheriteIngot)).toBe(true);
    expect(SMELTING_RECIPES.some((recipe) => recipe.input === BlockId.AncientDebris && recipe.result.id === ItemId.NetheriteScrap)).toBe(true);
  });

  it('requires shears for vines and drops snowballs from shoveled snow', () => {
    expect(getBlockDrops(BlockId.Vines, 0, 0, () => 0)).toEqual([]);
    expect(getBlockDrops(BlockId.Vines, 0, ItemId.Shears, () => 0)).toEqual([
      { id: BlockId.Vines, count: 1 },
    ]);
    expect(getBlockDrops(BlockId.SnowBlock, 0, ItemId.WoodenShovel, () => 0)).toEqual([
      { id: ItemId.Snowball, count: 4 },
    ]);
  });

  it('uses the faster sword and shears speeds against cobwebs', () => {
    const swordTime = computeBreakTimeSeconds(BlockId.Cobweb, ItemId.WoodenSword);
    const shearsTime = computeBreakTimeSeconds(BlockId.Cobweb, ItemId.Shears);

    expect(getItemDef(ItemId.Shears)?.toolType).toBe(ToolType.Shears);
    expect(swordTime).toBeLessThan(1);
    expect(shearsTime).toBeLessThan(1);
  });

  it('drops Nether gold nuggets and ancient debris with a diamond pickaxe', () => {
    expect(getBlockDrops(BlockId.NetherGoldOre, 0, 0, () => 0)).toEqual([]);
    expect(getBlockDrops(BlockId.NetherGoldOre, 0, ItemId.IronPickaxe, () => 0)).toEqual([
      { id: ItemId.GoldNugget, count: 2 },
    ]);
    expect(getBlockDrops(BlockId.AncientDebris, 0, ItemId.IronPickaxe, () => 0)).toEqual([]);
    expect(getBlockDrops(BlockId.AncientDebris, 0, ItemId.DiamondPickaxe, () => 0)).toEqual([
      { id: BlockId.AncientDebris, count: 1 },
    ]);
  });
});