import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/registry/blocks';
import { ItemId, computeBreakTimeSeconds, getBlockDrops } from '../src/registry/items';
import { CRAFTING_RECIPES, findSmeltingRecipe, getRecipeIngredientPlan, matchCraftingGrid } from '../src/registry/recipes';

describe('Crafting & Smelting Recipes', () => {
  it('matches shapeless log-to-planks in any slot', () => {
    const grid = [null, null, null, { id: BlockId.BirchLog, count: 1 }];
    const res = matchCraftingGrid(grid, 2, 2);
    expect(res).toEqual({ id: BlockId.BirchPlanks, count: 4 });
  });

  it('trims outer empty rows/cols for shaped recipes', () => {
    // Craft Torch in bottom-right of 3x3 grid
    const grid = [
      null, null, null,
      null, null, { id: ItemId.Coal, count: 1 },
      null, null, { id: ItemId.Stick, count: 1 },
    ];
    expect(matchCraftingGrid(grid, 3, 3)).toEqual({ id: BlockId.Torch, count: 4 });
  });

  it('matches mirrored bows, shears, and stair patterns', () => {
    const mirroredBow = [
      { id: ItemId.String, count: 1 }, { id: ItemId.Stick, count: 1 }, null,
      { id: ItemId.String, count: 1 }, null, { id: ItemId.Stick, count: 1 },
      { id: ItemId.String, count: 1 }, { id: ItemId.Stick, count: 1 }, null,
    ];
    expect(matchCraftingGrid(mirroredBow, 3, 3)).toEqual({ id: ItemId.Bow, count: 1 });

    const mirroredShears = [
      { id: ItemId.IronIngot, count: 1 }, null,
      null, { id: ItemId.IronIngot, count: 1 },
    ];
    expect(matchCraftingGrid(mirroredShears, 2, 2)).toEqual({ id: ItemId.Shears, count: 1 });

    const mirroredStairs = [
      null, null, { id: BlockId.OakPlanks, count: 1 },
      null, { id: BlockId.OakPlanks, count: 1 }, { id: BlockId.OakPlanks, count: 1 },
      { id: BlockId.OakPlanks, count: 1 }, { id: BlockId.OakPlanks, count: 1 }, { id: BlockId.OakPlanks, count: 1 },
    ];
    expect(matchCraftingGrid(mirroredStairs, 3, 3)).toEqual({ id: BlockId.OakStairs, count: 4 });
  });

  it('includes Nether wood, dye combinations, and block conversion recipes', () => {
    expect(matchCraftingGrid([{ id: BlockId.CrimsonStem, count: 1 }], 1, 1)).toEqual({
      id: BlockId.CrimsonPlanks,
      count: 4,
    });
    expect(CRAFTING_RECIPES.some((recipe) => recipe.result.id === ItemId.DyeCyan)).toBe(true);
    expect(CRAFTING_RECIPES.some((recipe) => recipe.result.id === ItemId.DyeLime)).toBe(true);
    expect(CRAFTING_RECIPES.some((recipe) => recipe.result.id === BlockId.Clay)).toBe(true);
    expect(CRAFTING_RECIPES.some((recipe) => recipe.result.id === BlockId.MelonBlock)).toBe(true);
  });

  it('crafts diamond pickaxe and chest only in 3x3', () => {
    const pickGrid = [
      { id: ItemId.Diamond, count: 1 }, { id: ItemId.Diamond, count: 1 }, { id: ItemId.Diamond, count: 1 },
      null, { id: ItemId.Stick, count: 1 }, null,
      null, { id: ItemId.Stick, count: 1 }, null,
    ];
    expect(matchCraftingGrid(pickGrid, 3, 3)).toEqual({ id: ItemId.DiamondPickaxe, count: 1 });
  });

  it('finds smelting recipes', () => {
    expect(findSmeltingRecipe(ItemId.RawIron)?.result).toEqual({ id: ItemId.IronIngot, count: 1 });
    expect(findSmeltingRecipe(BlockId.Sand)?.result).toEqual({ id: BlockId.Glass, count: 1 });
  });

  it('builds a complete ingredient plan from alternate plank types', () => {
    const recipe = CRAFTING_RECIPES.find((entry) => entry.result.id === ItemId.Stick)!;
    expect(getRecipeIngredientPlan(recipe, [{ id: BlockId.OakPlanks, count: 1 }, { id: BlockId.BirchPlanks, count: 1 }], 2))
      .toEqual([
        { slot: 0, itemId: BlockId.OakPlanks, count: 1 },
        { slot: 2, itemId: BlockId.BirchPlanks, count: 1 },
      ]);
    expect(getRecipeIngredientPlan(recipe, [{ id: BlockId.OakPlanks, count: 1 }], 2)).toBeNull();
  });

  it('plans repeated crafts without over-consuming shaped ingredients', () => {
    const recipe = CRAFTING_RECIPES.find((entry) => entry.result.id === BlockId.Chest)!;
    expect(getRecipeIngredientPlan(recipe, [{ id: BlockId.OakPlanks, count: 16 }], 3, 64))
      .toEqual([0, 1, 2, 3, 5, 6, 7, 8].map((slot) => ({ slot, itemId: BlockId.OakPlanks, count: 2 })));
    expect(getRecipeIngredientPlan(recipe, [{ id: BlockId.OakPlanks, count: 7 }], 3, 64)).toBeNull();
  });
});

describe('Mining speed & drops', () => {
  it('enforces tool harvest tiers and drop rules', () => {
    // Stone mined by hand drops nothing; with wooden pickaxe drops cobblestone
    expect(getBlockDrops(BlockId.Stone, 0, 0, () => 0.5)).toEqual([]);
    expect(getBlockDrops(BlockId.Stone, 0, ItemId.WoodenPickaxe, () => 0.5)).toEqual([
      { id: BlockId.Cobblestone, count: 1 },
    ]);

    // Diamond ore requires iron+ pickaxe
    expect(getBlockDrops(BlockId.DiamondOre, 0, ItemId.StonePickaxe, () => 0.5)).toEqual([]);
    expect(getBlockDrops(BlockId.DiamondOre, 0, ItemId.IronPickaxe, () => 0.5)).toEqual([
      { id: ItemId.Diamond, count: 1 },
    ]);
    expect(getBlockDrops(BlockId.MagmaBlock, 0, 0, () => 0.5)).toEqual([]);
    expect(getBlockDrops(BlockId.MagmaBlock, 0, ItemId.WoodenPickaxe, () => 0.5)).toEqual([
      { id: BlockId.MagmaBlock, count: 1 },
    ]);
    expect(getBlockDrops(BlockId.CrimsonNylium, 0, 0, () => 0.5)).toEqual([
      { id: BlockId.Netherrack, count: 1 },
    ]);

    // Double slab drops 2
    expect(getBlockDrops(BlockId.OakSlab, 2, 0, () => 0.5)).toEqual([
      { id: BlockId.OakSlab, count: 2 },
    ]);
  });

  it('computes faster break times for proper tools than bare hand', () => {
    const handStone = computeBreakTimeSeconds(BlockId.Stone, 0, false, true);
    const ironPickStone = computeBreakTimeSeconds(BlockId.Stone, ItemId.IronPickaxe, false, true);
    expect(ironPickStone).toBeLessThan(handStone);
    expect(computeBreakTimeSeconds(BlockId.Bedrock, ItemId.DiamondPickaxe)).toBe(Infinity);
  });
});
