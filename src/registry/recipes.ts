import { BlockId } from './blocks';
import { ItemId, ItemStack } from './items';

export type IngredientMatcher = number | readonly number[]; // exact item ID or group of accepted item IDs

export interface ShapedRecipe {
  type: 'shaped';
  pattern: readonly string[];
  key: Record<string, IngredientMatcher>;
  result: ItemStack;
}

export interface ShapelessRecipe {
  type: 'shapeless';
  ingredients: readonly IngredientMatcher[];
  result: ItemStack;
}

export type CraftingRecipe = ShapedRecipe | ShapelessRecipe;

export interface SmeltingRecipe {
  input: number;
  result: ItemStack;
  xp: number;
}

const ANY_PLANKS: readonly number[] = [
  BlockId.OakPlanks,
  BlockId.BirchPlanks,
  BlockId.SprucePlanks,
  BlockId.JunglePlanks,
  BlockId.AcaciaPlanks,
  BlockId.CrimsonPlanks,
  BlockId.WarpedPlanks,
];

const ANY_LOG: readonly number[] = [
  BlockId.OakLog,
  BlockId.BirchLog,
  BlockId.SpruceLog,
  BlockId.JungleLog,
  BlockId.AcaciaLog,
];

const ANY_COAL: readonly number[] = [ItemId.Coal, ItemId.Charcoal];

const ANY_WOOL: readonly number[] = [
  BlockId.WoolWhite, BlockId.WoolRed, BlockId.WoolOrange, BlockId.WoolYellow,
  BlockId.WoolLime, BlockId.WoolGreen, BlockId.WoolCyan, BlockId.WoolLightBlue,
  BlockId.WoolBlue, BlockId.WoolPurple, BlockId.WoolPink, BlockId.WoolBrown,
  BlockId.WoolBlack, BlockId.WoolGray, BlockId.WoolMagenta, BlockId.WoolLightGray,
];

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  // Wood conversion
  { type: 'shapeless', ingredients: [BlockId.OakLog], result: { id: BlockId.OakPlanks, count: 4 } },
  { type: 'shapeless', ingredients: [BlockId.BirchLog], result: { id: BlockId.BirchPlanks, count: 4 } },
  { type: 'shapeless', ingredients: [BlockId.SpruceLog], result: { id: BlockId.SprucePlanks, count: 4 } },
  { type: 'shapeless', ingredients: [BlockId.JungleLog], result: { id: BlockId.JunglePlanks, count: 4 } },
  { type: 'shapeless', ingredients: [BlockId.AcaciaLog], result: { id: BlockId.AcaciaPlanks, count: 4 } },
  { type: 'shapeless', ingredients: [BlockId.CrimsonStem], result: { id: BlockId.CrimsonPlanks, count: 4 } },
  { type: 'shapeless', ingredients: [BlockId.WarpedStem], result: { id: BlockId.WarpedPlanks, count: 4 } },

  // Sticks, Crafting Table, Chest, Furnace
  { type: 'shaped', pattern: ['P', 'P'], key: { P: ANY_PLANKS }, result: { id: ItemId.Stick, count: 4 } },
  { type: 'shaped', pattern: ['PP', 'PP'], key: { P: ANY_PLANKS }, result: { id: BlockId.CraftingTable, count: 1 } },
  { type: 'shaped', pattern: ['PPP', 'P P', 'PPP'], key: { P: ANY_PLANKS }, result: { id: BlockId.Chest, count: 1 } },
  { type: 'shaped', pattern: ['CCC', 'C C', 'CCC'], key: { C: BlockId.Cobblestone }, result: { id: BlockId.Furnace, count: 1 } },

  // Torches, Lantern
  { type: 'shaped', pattern: ['C', 'S'], key: { C: ANY_COAL, S: ItemId.Stick }, result: { id: BlockId.Torch, count: 4 } },
  { type: 'shaped', pattern: ['R', 'S'], key: { R: ItemId.Redstone, S: ItemId.Stick }, result: { id: BlockId.RedstoneTorch, count: 1 } },
  { type: 'shaped', pattern: ['NNN', 'NTN', 'NNN'], key: { N: ItemId.IronNugget, T: BlockId.Torch }, result: { id: BlockId.Lantern, count: 1 } },

  // Ladders, Fences, Fence Gate, Doors, Trapdoors, Bed
  { type: 'shaped', pattern: ['S S', 'SSS', 'S S'], key: { S: ItemId.Stick }, result: { id: BlockId.Ladder, count: 3 } },
  { type: 'shaped', pattern: ['PSP', 'PSP'], key: { P: ANY_PLANKS, S: ItemId.Stick }, result: { id: BlockId.OakFence, count: 3 } },
  { type: 'shaped', pattern: ['SPS', 'SPS'], key: { P: ANY_PLANKS, S: ItemId.Stick }, result: { id: BlockId.OakFenceGate, count: 1 } },
  { type: 'shaped', pattern: ['PP', 'PP', 'PP'], key: { P: ANY_PLANKS }, result: { id: BlockId.OakDoor, count: 3 } },
  { type: 'shaped', pattern: ['II', 'II', 'II'], key: { I: ItemId.IronIngot }, result: { id: BlockId.IronDoor, count: 3 } },
  { type: 'shaped', pattern: ['PPP', 'PPP'], key: { P: ANY_PLANKS }, result: { id: BlockId.OakTrapdoor, count: 2 } },
  { type: 'shaped', pattern: ['II', 'II'], key: { I: ItemId.IronIngot }, result: { id: BlockId.IronTrapdoor, count: 1 } },
  { type: 'shaped', pattern: ['WWW', 'PPP'], key: { W: ANY_WOOL, P: ANY_PLANKS }, result: { id: BlockId.Bed, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.IronIngot], result: { id: ItemId.IronNugget, count: 9 } },
  { type: 'shaped', pattern: ['NNN', 'NNN', 'NNN'], key: { N: ItemId.IronNugget }, result: { id: ItemId.IronIngot, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.GoldIngot], result: { id: ItemId.GoldNugget, count: 9 } },
  { type: 'shaped', pattern: ['NNN', 'NNN', 'NNN'], key: { N: ItemId.GoldNugget }, result: { id: ItemId.GoldIngot, count: 1 } },
  {
    type: 'shapeless',
    ingredients: [ItemId.NetheriteScrap, ItemId.NetheriteScrap, ItemId.NetheriteScrap, ItemId.NetheriteScrap,
      ItemId.GoldIngot, ItemId.GoldIngot, ItemId.GoldIngot, ItemId.GoldIngot],
    result: { id: ItemId.NetheriteIngot, count: 1 },
  },

  // Slabs & Stairs
  { type: 'shaped', pattern: ['PPP'], key: { P: ANY_PLANKS }, result: { id: BlockId.OakSlab, count: 6 } },
  { type: 'shaped', pattern: ['P  ', 'PP ', 'PPP'], key: { P: ANY_PLANKS }, result: { id: BlockId.OakStairs, count: 4 } },
  { type: 'shaped', pattern: ['CCC'], key: { C: BlockId.Cobblestone }, result: { id: BlockId.CobblestoneSlab, count: 6 } },
  { type: 'shaped', pattern: ['C  ', 'CC ', 'CCC'], key: { C: BlockId.Cobblestone }, result: { id: BlockId.CobblestoneStairs, count: 4 } },
  { type: 'shaped', pattern: ['SSS'], key: { S: BlockId.StoneBricks }, result: { id: BlockId.StoneBrickSlab, count: 6 } },
  { type: 'shaped', pattern: ['S  ', 'SS ', 'SSS'], key: { S: BlockId.StoneBricks }, result: { id: BlockId.StoneBrickStairs, count: 4 } },
  { type: 'shaped', pattern: ['BBB'], key: { B: BlockId.Bricks }, result: { id: BlockId.BrickSlab, count: 6 } },
  { type: 'shaped', pattern: ['B  ', 'BB ', 'BBB'], key: { B: BlockId.Bricks }, result: { id: BlockId.BrickStairs, count: 4 } },
  { type: 'shaped', pattern: ['SSS'], key: { S: BlockId.Sandstone }, result: { id: BlockId.SandstoneSlab, count: 6 } },
  { type: 'shaped', pattern: ['S  ', 'SS ', 'SSS'], key: { S: BlockId.Sandstone }, result: { id: BlockId.SandstoneStairs, count: 4 } },

  // Building Blocks
  { type: 'shaped', pattern: ['SS', 'SS'], key: { S: BlockId.Stone }, result: { id: BlockId.StoneBricks, count: 4 } },
  { type: 'shaped', pattern: ['SS', 'SS'], key: { S: BlockId.Sand }, result: { id: BlockId.Sandstone, count: 1 } },
  { type: 'shaped', pattern: ['BB', 'BB'], key: { B: ItemId.Brick }, result: { id: BlockId.Bricks, count: 1 } },
  { type: 'shaped', pattern: ['BB', 'BB'], key: { B: ItemId.NetherBrick }, result: { id: BlockId.NetherBricks, count: 1 } },
  { type: 'shaped', pattern: ['GGG', 'GGG'], key: { G: BlockId.Glass }, result: { id: BlockId.GlassPane, count: 16 } },
  { type: 'shaped', pattern: ['GG', 'GG'], key: { G: ItemId.GlowstoneDust }, result: { id: BlockId.Glowstone, count: 1 } },
  { type: 'shaped', pattern: ['PPP', 'BBB', 'PPP'], key: { P: ANY_PLANKS, B: ItemId.Book }, result: { id: BlockId.Bookshelf, count: 1 } },
  { type: 'shaped', pattern: ['SS', 'SS'], key: { S: ItemId.String }, result: { id: BlockId.WoolWhite, count: 1 } },
  { type: 'shaped', pattern: ['GSG', 'SGS', 'GSG'], key: { G: ItemId.Gunpowder, S: BlockId.Sand }, result: { id: BlockId.Tnt, count: 1 } },
  { type: 'shaped', pattern: ['I I', 'ISI', 'I I'], key: { I: ItemId.IronIngot, S: ItemId.Stick }, result: { id: BlockId.Rail, count: 16 } },
  { type: 'shaped', pattern: ['WWW', 'WWW', 'WWW'], key: { W: ItemId.WheatItem }, result: { id: BlockId.HayBale, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.HayBale], result: { id: ItemId.WheatItem, count: 9 } },
  { type: 'shapeless', ingredients: [BlockId.Cobblestone, BlockId.Vines], result: { id: BlockId.MossyCobblestone, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.StoneBricks, BlockId.Vines], result: { id: BlockId.MossyStoneBricks, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.Pumpkin, BlockId.Torch], result: { id: BlockId.JackOLantern, count: 1 } },

  // Storage Mineral Blocks & Unpack
  { type: 'shaped', pattern: ['XXX', 'XXX', 'XXX'], key: { X: ItemId.Coal }, result: { id: BlockId.CoalBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.CoalBlock], result: { id: ItemId.Coal, count: 9 } },
  { type: 'shaped', pattern: ['XXX', 'XXX', 'XXX'], key: { X: ItemId.IronIngot }, result: { id: BlockId.IronBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.IronBlock], result: { id: ItemId.IronIngot, count: 9 } },
  { type: 'shaped', pattern: ['XXX', 'XXX', 'XXX'], key: { X: ItemId.GoldIngot }, result: { id: BlockId.GoldBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.GoldBlock], result: { id: ItemId.GoldIngot, count: 9 } },
  { type: 'shaped', pattern: ['XXX', 'XXX', 'XXX'], key: { X: ItemId.Diamond }, result: { id: BlockId.DiamondBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.DiamondBlock], result: { id: ItemId.Diamond, count: 9 } },
  { type: 'shaped', pattern: ['XXX', 'XXX', 'XXX'], key: { X: ItemId.Emerald }, result: { id: BlockId.EmeraldBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.EmeraldBlock], result: { id: ItemId.Emerald, count: 9 } },
  { type: 'shaped', pattern: ['XXX', 'XXX', 'XXX'], key: { X: ItemId.LapisLazuli }, result: { id: BlockId.LapisBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.LapisBlock], result: { id: ItemId.LapisLazuli, count: 9 } },
  { type: 'shaped', pattern: ['XXX', 'XXX', 'XXX'], key: { X: ItemId.Redstone }, result: { id: BlockId.RedstoneBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.RedstoneBlock], result: { id: ItemId.Redstone, count: 9 } },

  // Redstone Components
  { type: 'shaped', pattern: [' R ', 'RGR', ' R '], key: { R: ItemId.Redstone, G: BlockId.Glowstone }, result: { id: BlockId.RedstoneLamp, count: 1 } },
  { type: 'shaped', pattern: ['S', 'C'], key: { S: ItemId.Stick, C: BlockId.Cobblestone }, result: { id: BlockId.Lever, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.Stone], result: { id: BlockId.StoneButton, count: 1 } },
  { type: 'shaped', pattern: ['PP'], key: { P: ANY_PLANKS }, result: { id: BlockId.OakPressurePlate, count: 1 } },
  { type: 'shaped', pattern: ['SS'], key: { S: BlockId.Stone }, result: { id: BlockId.StonePressurePlate, count: 1 } },

  // Food & Paper & Books & Dyes
  { type: 'shaped', pattern: ['WWW'], key: { W: ItemId.WheatItem }, result: { id: ItemId.Bread, count: 1 } },
  { type: 'shaped', pattern: ['GGG', 'GAG', 'GGG'], key: { G: ItemId.GoldIngot, A: ItemId.Apple }, result: { id: ItemId.GoldenApple, count: 1 } },
  { type: 'shaped', pattern: ['CCC'], key: { C: BlockId.SugarCane }, result: { id: ItemId.Paper, count: 3 } },
  { type: 'shapeless', ingredients: [BlockId.SugarCane], result: { id: ItemId.Sugar, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.Paper, ItemId.Paper, ItemId.Paper, ItemId.Leather], result: { id: ItemId.Book, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.Bone], result: { id: ItemId.BoneMeal, count: 3 } },
  { type: 'shaped', pattern: ['CC', 'CC'], key: { C: ItemId.ClayBall }, result: { id: BlockId.Clay, count: 1 } },
  { type: 'shaped', pattern: ['MMM', 'MMM', 'MMM'], key: { M: ItemId.MelonSlice }, result: { id: BlockId.MelonBlock, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.Poppy], result: { id: ItemId.DyeRed, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.Dandelion], result: { id: ItemId.DyeYellow, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.BlueOrchid], result: { id: ItemId.DyeLightBlue, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.DyeRed, ItemId.DyeYellow], result: { id: ItemId.DyeOrange, count: 2 } },
  { type: 'shapeless', ingredients: [ItemId.DyeRed, ItemId.BoneMeal], result: { id: ItemId.DyePink, count: 2 } },
  { type: 'shapeless', ingredients: [ItemId.DyeGreen, ItemId.BoneMeal], result: { id: ItemId.DyeLime, count: 2 } },
  { type: 'shapeless', ingredients: [ItemId.DyeGreen, ItemId.LapisLazuli], result: { id: ItemId.DyeCyan, count: 2 } },
  { type: 'shapeless', ingredients: [ItemId.DyeRed, ItemId.LapisLazuli], result: { id: ItemId.DyePurple, count: 2 } },
  { type: 'shapeless', ingredients: [ItemId.Coal], result: { id: ItemId.DyeBlack, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.Charcoal], result: { id: ItemId.DyeBlack, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.DyeBlack, ItemId.BoneMeal], result: { id: ItemId.DyeGray, count: 2 } },

  // Wool Dyeing
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeRed], result: { id: BlockId.WoolRed, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeOrange], result: { id: BlockId.WoolOrange, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeYellow], result: { id: BlockId.WoolYellow, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeLime], result: { id: BlockId.WoolLime, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeGreen], result: { id: BlockId.WoolGreen, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeCyan], result: { id: BlockId.WoolCyan, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeLightBlue], result: { id: BlockId.WoolLightBlue, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.LapisLazuli], result: { id: BlockId.WoolBlue, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyePurple], result: { id: BlockId.WoolPurple, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyePink], result: { id: BlockId.WoolPink, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeBlack], result: { id: BlockId.WoolBlack, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeGray], result: { id: BlockId.WoolGray, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyePurple, ItemId.DyePink], result: { id: BlockId.WoolMagenta, count: 1 } },
  { type: 'shapeless', ingredients: [BlockId.WoolWhite, ItemId.DyeGray, ItemId.BoneMeal], result: { id: BlockId.WoolLightGray, count: 1 } },

  // Utilities & Combat
  { type: 'shaped', pattern: ['I I', ' I '], key: { I: ItemId.IronIngot }, result: { id: ItemId.Bucket, count: 1 } },
  { type: 'shaped', pattern: [' I', 'I '], key: { I: ItemId.IronIngot }, result: { id: ItemId.Shears, count: 1 } },
  { type: 'shapeless', ingredients: [ItemId.IronIngot, ItemId.Flint], result: { id: ItemId.FlintAndSteel, count: 1 } },
  { type: 'shaped', pattern: [' ST', 'S T', ' ST'], key: { S: ItemId.Stick, T: ItemId.String }, result: { id: ItemId.Bow, count: 1 } },
  { type: 'shaped', pattern: ['F', 'S', 'E'], key: { F: ItemId.Flint, S: ItemId.Stick, E: ItemId.Feather }, result: { id: ItemId.Arrow, count: 4 } },
  { type: 'shaped', pattern: [' I ', 'IRI', ' I '], key: { I: ItemId.IronIngot, R: ItemId.Redstone }, result: { id: ItemId.Compass, count: 1 } },
  { type: 'shaped', pattern: [' G ', 'GRG', ' G '], key: { G: ItemId.GoldIngot, R: ItemId.Redstone }, result: { id: ItemId.Clock, count: 1 } },
];

// Tool & Armor Set Generators
function registerToolRecipes(
  mat: IngredientMatcher,
  pick: ItemId, axe: ItemId, shovel: ItemId, hoe: ItemId, sword: ItemId
): void {
  const S = ItemId.Stick;
  CRAFTING_RECIPES.push(
    { type: 'shaped', pattern: ['MMM', ' S ', ' S '], key: { M: mat, S }, result: { id: pick, count: 1 } },
    { type: 'shaped', pattern: ['MM', 'MS', ' S'], key: { M: mat, S }, result: { id: axe, count: 1 } },
    { type: 'shaped', pattern: ['MM', 'SM', 'S '], key: { M: mat, S }, result: { id: axe, count: 1 } },
    { type: 'shaped', pattern: ['M', 'S', 'S'], key: { M: mat, S }, result: { id: shovel, count: 1 } },
    { type: 'shaped', pattern: ['MM', ' S', ' S'], key: { M: mat, S }, result: { id: hoe, count: 1 } },
    { type: 'shaped', pattern: ['MM', 'S ', 'S '], key: { M: mat, S }, result: { id: hoe, count: 1 } },
    { type: 'shaped', pattern: ['M', 'M', 'S'], key: { M: mat, S }, result: { id: sword, count: 1 } }
  );
}

registerToolRecipes(ANY_PLANKS, ItemId.WoodenPickaxe, ItemId.WoodenAxe, ItemId.WoodenShovel, ItemId.WoodenHoe, ItemId.WoodenSword);
registerToolRecipes(BlockId.Cobblestone, ItemId.StonePickaxe, ItemId.StoneAxe, ItemId.StoneShovel, ItemId.StoneHoe, ItemId.StoneSword);
registerToolRecipes(ItemId.IronIngot, ItemId.IronPickaxe, ItemId.IronAxe, ItemId.IronShovel, ItemId.IronHoe, ItemId.IronSword);
registerToolRecipes(ItemId.GoldIngot, ItemId.GoldenPickaxe, ItemId.GoldenAxe, ItemId.GoldenShovel, ItemId.GoldenHoe, ItemId.GoldenSword);
registerToolRecipes(ItemId.Diamond, ItemId.DiamondPickaxe, ItemId.DiamondAxe, ItemId.DiamondShovel, ItemId.DiamondHoe, ItemId.DiamondSword);

function registerArmorRecipes(mat: number, h: ItemId, c: ItemId, l: ItemId, b: ItemId): void {
  CRAFTING_RECIPES.push(
    { type: 'shaped', pattern: ['MMM', 'M M'], key: { M: mat }, result: { id: h, count: 1 } },
    { type: 'shaped', pattern: ['M M', 'MMM', 'MMM'], key: { M: mat }, result: { id: c, count: 1 } },
    { type: 'shaped', pattern: ['MMM', 'M M', 'M M'], key: { M: mat }, result: { id: l, count: 1 } },
    { type: 'shaped', pattern: ['M M', 'M M'], key: { M: mat }, result: { id: b, count: 1 } }
  );
}

registerArmorRecipes(ItemId.Leather, ItemId.LeatherHelmet, ItemId.LeatherChestplate, ItemId.LeatherLeggings, ItemId.LeatherBoots);
registerArmorRecipes(ItemId.IronIngot, ItemId.IronHelmet, ItemId.IronChestplate, ItemId.IronLeggings, ItemId.IronBoots);
registerArmorRecipes(ItemId.GoldIngot, ItemId.GoldenHelmet, ItemId.GoldenChestplate, ItemId.GoldenLeggings, ItemId.GoldenBoots);
registerArmorRecipes(ItemId.Diamond, ItemId.DiamondHelmet, ItemId.DiamondChestplate, ItemId.DiamondLeggings, ItemId.DiamondBoots);

// Smelting Recipes
export const SMELTING_RECIPES: SmeltingRecipe[] = [
  { input: ItemId.RawIron, result: { id: ItemId.IronIngot, count: 1 }, xp: 0.7 },
  { input: BlockId.IronOre, result: { id: ItemId.IronIngot, count: 1 }, xp: 0.7 },
  { input: ItemId.RawCopper, result: { id: ItemId.CopperIngot, count: 1 }, xp: 0.7 },
  { input: BlockId.CopperOre, result: { id: ItemId.CopperIngot, count: 1 }, xp: 0.7 },
  { input: ItemId.RawGold, result: { id: ItemId.GoldIngot, count: 1 }, xp: 1.0 },
  { input: BlockId.GoldOre, result: { id: ItemId.GoldIngot, count: 1 }, xp: 1.0 },
  { input: BlockId.Cobblestone, result: { id: BlockId.Stone, count: 1 }, xp: 0.1 },
  { input: BlockId.StoneBricks, result: { id: BlockId.CrackedStoneBricks, count: 1 }, xp: 0.1 },
  { input: BlockId.Sand, result: { id: BlockId.Glass, count: 1 }, xp: 0.1 },
  { input: BlockId.RedSand, result: { id: BlockId.Glass, count: 1 }, xp: 0.1 },
  { input: ItemId.ClayBall, result: { id: ItemId.Brick, count: 1 }, xp: 0.3 },
  { input: BlockId.Netherrack, result: { id: ItemId.NetherBrick, count: 1 }, xp: 0.1 },
  { input: BlockId.NetherQuartzOre, result: { id: ItemId.Quartz, count: 1 }, xp: 0.2 },
  { input: ItemId.RawPorkchop, result: { id: ItemId.CookedPorkchop, count: 1 }, xp: 0.35 },
  { input: ItemId.RawBeef, result: { id: ItemId.CookedBeef, count: 1 }, xp: 0.35 },
  { input: ItemId.RawChicken, result: { id: ItemId.CookedChicken, count: 1 }, xp: 0.35 },
  { input: ItemId.RawMutton, result: { id: ItemId.CookedMutton, count: 1 }, xp: 0.35 },
  { input: BlockId.AncientDebris, result: { id: ItemId.NetheriteScrap, count: 1 }, xp: 2 },
  { input: BlockId.Cactus, result: { id: ItemId.DyeGreen, count: 1 }, xp: 0.2 },
  ...ANY_LOG.map((log) => ({ input: log, result: { id: ItemId.Charcoal, count: 1 }, xp: 0.15 })),
];

export function matchIngredient(itemId: number, matcher: IngredientMatcher): boolean {
  if (typeof matcher === 'number') return itemId === matcher;
  return matcher.includes(itemId);
}

export interface RecipeIngredientPlacement {
  slot: number;
  itemId: number;
  count: number;
}

export function getRecipeIngredientPlan(
  recipe: CraftingRecipe,
  inventory: ReadonlyArray<ItemStack | null>,
  gridSize: 2 | 3,
  maxCrafts = 1
): RecipeIngredientPlacement[] | null {
  const requirements: Array<{ slot: number; matcher: IngredientMatcher }> = [];

  if (recipe.type === 'shaped') {
    if (recipe.pattern.length > gridSize || recipe.pattern.some((row) => row.length > gridSize)) return null;
    for (let y = 0; y < recipe.pattern.length; y++) {
      for (let x = 0; x < recipe.pattern[y].length; x++) {
        const key = recipe.pattern[y][x];
        if (key === ' ') continue;
        const matcher = recipe.key[key];
        if (matcher === undefined) return null;
        requirements.push({ slot: y * gridSize + x, matcher });
      }
    }
  } else {
    if (recipe.ingredients.length > gridSize * gridSize) return null;
    recipe.ingredients.forEach((matcher, slot) => requirements.push({ slot, matcher }));
  }

  if (requirements.length === 0) return null;

  const available = new Map<number, number>();
  for (const stack of inventory) {
    if (stack) available.set(stack.id, (available.get(stack.id) ?? 0) + stack.count);
  }

  const ordered = requirements.slice().sort((a, b) => {
    const countIds = (matcher: IngredientMatcher) => (typeof matcher === 'number' ? 1 : matcher.length);
    return countIds(a.matcher) - countIds(b.matcher);
  });

  for (let crafts = Math.min(64, Math.max(1, Math.floor(maxCrafts))); crafts > 0; crafts--) {
    const remaining = new Map(available);
    const placements: RecipeIngredientPlacement[] = [];
    let canCraft = true;

    for (const requirement of ordered) {
      const candidates = typeof requirement.matcher === 'number' ? [requirement.matcher] : requirement.matcher;
      const itemId = [...candidates]
        .filter((id) => (remaining.get(id) ?? 0) >= crafts)
        .sort((a, b) => (remaining.get(b) ?? 0) - (remaining.get(a) ?? 0))[0];
      if (itemId === undefined) {
        canCraft = false;
        break;
      }
      remaining.set(itemId, (remaining.get(itemId) ?? 0) - crafts);
      placements.push({ slot: requirement.slot, itemId, count: crafts });
    }

    if (canCraft) return placements.sort((a, b) => a.slot - b.slot);
  }

  return null;
}

export function findSmeltingRecipe(inputId: number): SmeltingRecipe | undefined {
  return SMELTING_RECIPES.find((r) => r.input === inputId);
}

/**
 * Matches a crafting grid (width x height array of ItemStack|null) against all recipes.
 * Automatically trims empty outer rows & columns for shaped recipes.
 */
export function matchCraftingGrid(
  grid: ReadonlyArray<ItemStack | null>,
  gridWidth: number,
  gridHeight: number
): ItemStack | null {
  // Collect non-empty bounds
  let minX = gridWidth, maxX = -1, minY = gridHeight, maxY = -1;
  const nonEmptyIds: number[] = [];

  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      const slot = grid[y * gridWidth + x];
      if (slot && slot.count > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        nonEmptyIds.push(slot.id);
      }
    }
  }

  if (nonEmptyIds.length === 0) return null;

  const trimW = maxX - minX + 1;
  const trimH = maxY - minY + 1;

  for (const recipe of CRAFTING_RECIPES) {
    if (recipe.type === 'shaped') {
      const patH = recipe.pattern.length;
      const patW = recipe.pattern[0].length;
      if (patW !== trimW || patH !== trimH) continue;

      for (let mirrored = 0; mirrored < 2; mirrored++) {
        let matches = true;
        for (let py = 0; py < patH && matches; py++) {
          for (let px = 0; px < patW; px++) {
            const patternX = mirrored ? patW - 1 - px : px;
            const ch = recipe.pattern[py][patternX];
            const slot = grid[(minY + py) * gridWidth + (minX + px)];
            if (ch === ' ') {
              if (slot && slot.count > 0) {
                matches = false;
                break;
              }
            } else {
              const matcher = recipe.key[ch];
              if (!slot || slot.count <= 0 || !matchIngredient(slot.id, matcher)) {
                matches = false;
                break;
              }
            }
          }
        }
        if (matches) return { ...recipe.result };
      }
    } else {
      if (recipe.ingredients.length !== nonEmptyIds.length) continue;
      const used = new Array<boolean>(nonEmptyIds.length).fill(false);
      let allMatched = true;
      for (const req of recipe.ingredients) {
        let found = false;
        for (let i = 0; i < nonEmptyIds.length; i++) {
          if (!used[i] && matchIngredient(nonEmptyIds[i], req)) {
            used[i] = true;
            found = true;
            break;
          }
        }
        if (!found) {
          allMatched = false;
          break;
        }
      }
      if (allMatched) {
        return { ...recipe.result };
      }
    }
  }

  return null;
}
