import { ALL_BLOCKS, BlockDef, BlockId, ToolType, getBlockDef, isLeavesBlock } from './blocks';

export const enum ToolTier {
  None = 0,
  Wood = 1,
  Stone = 2,
  Iron = 3,
  Gold = 4,
  Diamond = 5,
}

export const enum ArmorSlot {
  None = 0,
  Helmet = 1,
  Chestplate = 2,
  Leggings = 3,
  Boots = 4,
}

export type CreativeTab = 'building' | 'natural' | 'functional' | 'tools' | 'combat' | 'food' | 'materials';

export const enum ItemId {
  // Block items share IDs 1..999 with BlockId
  // Non-block items start at 1000
  Stick = 1000,
  Coal = 1001,
  Charcoal = 1002,
  RawIron = 1003,
  IronIngot = 1004,
  RawCopper = 1005,
  CopperIngot = 1006,
  RawGold = 1007,
  GoldIngot = 1008,
  Diamond = 1009,
  Emerald = 1010,
  LapisLazuli = 1011,
  Redstone = 1012,
  Quartz = 1013,
  GlowstoneDust = 1014,
  Flint = 1015,
  ClayBall = 1016,
  Brick = 1017,
  NetherBrick = 1018,
  Feather = 1019,
  Leather = 1020,
  String = 1021,
  Gunpowder = 1022,
  Bone = 1023,
  BoneMeal = 1024,
  Paper = 1025,
  Book = 1026,
  Sugar = 1027,
  WheatSeeds = 1028,
  WheatItem = 1029,
  Arrow = 1030,
  Bow = 1031,
  FlintAndSteel = 1032,
  Shears = 1033,
  Bucket = 1034,
  WaterBucket = 1035,
  LavaBucket = 1036,
  Compass = 1037,
  Clock = 1038,

  // Food
  Apple = 1040,
  GoldenApple = 1041,
  Bread = 1042,
  RawPorkchop = 1043,
  CookedPorkchop = 1044,
  RawBeef = 1045,
  CookedBeef = 1046,
  RawChicken = 1047,
  CookedChicken = 1048,
  RottenFlesh = 1049,
  MelonSlice = 1050,

  // Tools & Swords
  WoodenPickaxe = 1060,
  WoodenAxe = 1061,
  WoodenShovel = 1062,
  WoodenHoe = 1063,
  WoodenSword = 1064,

  StonePickaxe = 1065,
  StoneAxe = 1066,
  StoneShovel = 1067,
  StoneHoe = 1068,
  StoneSword = 1069,

  IronPickaxe = 1070,
  IronAxe = 1071,
  IronShovel = 1072,
  IronHoe = 1073,
  IronSword = 1074,

  GoldenPickaxe = 1075,
  GoldenAxe = 1076,
  GoldenShovel = 1077,
  GoldenHoe = 1078,
  GoldenSword = 1079,

  DiamondPickaxe = 1080,
  DiamondAxe = 1081,
  DiamondShovel = 1082,
  DiamondHoe = 1083,
  DiamondSword = 1084,

  // Armor
  LeatherHelmet = 1090,
  LeatherChestplate = 1091,
  LeatherLeggings = 1092,
  LeatherBoots = 1093,
  IronHelmet = 1094,
  IronChestplate = 1095,
  IronLeggings = 1096,
  IronBoots = 1097,
  GoldenHelmet = 1098,
  GoldenChestplate = 1099,
  GoldenLeggings = 1100,
  GoldenBoots = 1101,
  DiamondHelmet = 1102,
  DiamondChestplate = 1103,
  DiamondLeggings = 1104,
  DiamondBoots = 1105,

  // Dyes
  DyeRed = 1110,
  DyeOrange = 1111,
  DyeYellow = 1112,
  DyeLime = 1113,
  DyeGreen = 1114,
  DyeCyan = 1115,
  DyeLightBlue = 1116,
  DyePurple = 1117,
  DyePink = 1118,
  DyeBlack = 1119,
  DyeGray = 1120,
  IronNugget = 1130,
  Snowball = 1131,
  RawMutton = 1132,
  CookedMutton = 1133,
  SpiderEye = 1134,
  GoldNugget = 1135,
  NetheriteScrap = 1136,
  NetheriteIngot = 1137,
}

export interface ItemDef {
  id: number;
  key: string;
  name: string;
  stackSize: number;
  blockId?: BlockId;
  toolType: ToolType;
  toolTier: ToolTier;
  harvestLevel: number;
  miningSpeed: number;
  attackDamage: number;
  attackSpeed: number;
  maxDurability: number;
  foodPoints: number;
  saturation: number;
  armorSlot: ArmorSlot;
  armorPoints: number;
  armorToughness?: number;
  fuelTicks: number; // in 20 TPS ticks (1 item smelt = 200 ticks = 10s)
  creativeTab: CreativeTab;
  inCreative: boolean;
}

export interface ItemStack {
  id: number;
  count: number;
  durability?: number;
}

const ITEM_DEFS = new Map<number, ItemDef>();
const KEY_TO_ITEM = new Map<string, number>();

function addItem(d: ItemDef): void {
  ITEM_DEFS.set(d.id, d);
  KEY_TO_ITEM.set(d.key, d.id);
}

const HIDDEN_BLOCKS = new Set<BlockId>([
  BlockId.Air,
  BlockId.Water,
  BlockId.Lava,
  BlockId.Fire,
  BlockId.LitFurnace,
  BlockId.RedstoneLampOn,
  BlockId.Farmland,
  BlockId.Wheat,
  BlockId.NetherPortal,
  BlockId.RedstoneDust,
]);

function inferCreativeTab(b: BlockDef): CreativeTab {
  if (
    b.id === BlockId.GrassBlock ||
    b.id === BlockId.Dirt ||
    b.id === BlockId.Podzol ||
    b.id === BlockId.Mycelium ||
    b.id === BlockId.Sand ||
    b.id === BlockId.RedSand ||
    b.id === BlockId.Gravel ||
    b.id === BlockId.Clay ||
    b.id === BlockId.SnowBlock ||
    b.id === BlockId.SnowLayer ||
    b.id === BlockId.Ice ||
    b.id === BlockId.PackedIce ||
    b.id === BlockId.Obsidian ||
    b.key.includes('ore') ||
    b.key.includes('log') ||
    b.key.includes('leaves') ||
    b.key.includes('sapling') ||
    b.id === BlockId.TallGrass ||
    b.id === BlockId.Fern ||
    b.id === BlockId.DeadBush ||
    b.id === BlockId.Dandelion ||
    b.id === BlockId.Poppy ||
    b.id === BlockId.BlueOrchid ||
    b.id === BlockId.OxeyeDaisy ||
    b.id === BlockId.SugarCane ||
    b.id === BlockId.Cactus ||
    b.id === BlockId.LilyPad ||
    b.id === BlockId.Vines ||
    b.id === BlockId.MushroomRed ||
    b.id === BlockId.MushroomBrown ||
    b.id === BlockId.Pumpkin ||
    b.id === BlockId.MelonBlock ||
    b.id === BlockId.Netherrack ||
    b.id === BlockId.SoulSand ||
    b.id === BlockId.Glowstone ||
    b.key.includes('basalt') ||
    b.key.includes('blackstone') ||
    b.key.includes('nylium') ||
    b.key.includes('magma') ||
    b.id === BlockId.CrimsonStem ||
    b.id === BlockId.WarpedStem ||
    b.key.includes('fungus') ||
    b.key.includes('wart_block') ||
    b.key.includes('nether_sprouts')
  ) {
    return 'natural';
  }
  if (
    b.id === BlockId.CraftingTable ||
    b.id === BlockId.Furnace ||
    b.id === BlockId.Chest ||
    b.id === BlockId.Torch ||
    b.id === BlockId.RedstoneTorch ||
    b.id === BlockId.Lantern ||
    b.id === BlockId.Ladder ||
    b.id === BlockId.Rail ||
    b.id === BlockId.Bed ||
    b.id === BlockId.Tnt ||
    b.id === BlockId.RedstoneLamp ||
    b.id === BlockId.Lever ||
    b.id === BlockId.StoneButton ||
    b.id === BlockId.OakPressurePlate ||
    b.id === BlockId.StonePressurePlate ||
    b.id === BlockId.Bookshelf ||
    b.id === BlockId.OakDoor ||
    b.id === BlockId.IronDoor ||
    b.id === BlockId.OakTrapdoor ||
    b.id === BlockId.IronTrapdoor ||
    b.id === BlockId.OakFenceGate
  ) {
    return 'functional';
  }
  return 'building';
}

// Register block items
for (const b of ALL_BLOCKS) {
  if (b.id === BlockId.Air) continue;
  let fuel = 0;
  if (
    b.flammable &&
    (b.key.includes('planks') || b.key.includes('log') || b.key.includes('fence') || b.key.includes('stairs') || b.key.includes('door') || b.key.includes('trapdoor'))
  ) {
    fuel = 300;
  } else if (b.flammable && b.key.includes('slab')) {
    fuel = 150;
  } else if (b.id === BlockId.CoalBlock) {
    fuel = 16000;
  } else if (b.id === BlockId.CraftingTable || b.id === BlockId.Chest || b.id === BlockId.Bookshelf) {
    fuel = 300;
  } else if (b.key.includes('sapling')) {
    fuel = 100;
  }

  addItem({
    id: b.id,
    key: b.key,
    name: b.name,
    stackSize: b.id === BlockId.Bed ? 1 : 64,
    blockId: b.id,
    toolType: ToolType.None,
    toolTier: ToolTier.None,
    harvestLevel: 0,
    miningSpeed: 1,
    attackDamage: 1,
    attackSpeed: 4,
    maxDurability: 0,
    foodPoints: 0,
    saturation: 0,
    armorSlot: ArmorSlot.None,
    armorPoints: 0,
    fuelTicks: fuel,
    creativeTab: inferCreativeTab(b),
    inCreative: !HIDDEN_BLOCKS.has(b.id),
  });
}

function addMat(
  id: ItemId, key: string, name: string,
  opts: Partial<ItemDef> = {}
): void {
  addItem({
    id, key, name,
    stackSize: opts.stackSize ?? 64,
    blockId: opts.blockId,
    toolType: opts.toolType ?? ToolType.None,
    toolTier: opts.toolTier ?? ToolTier.None,
    harvestLevel: opts.harvestLevel ?? 0,
    miningSpeed: opts.miningSpeed ?? 1,
    attackDamage: opts.attackDamage ?? 1,
    attackSpeed: opts.attackSpeed ?? 4,
    maxDurability: opts.maxDurability ?? 0,
    foodPoints: opts.foodPoints ?? 0,
    saturation: opts.saturation ?? 0,
    armorSlot: opts.armorSlot ?? ArmorSlot.None,
    armorPoints: opts.armorPoints ?? 0,
    armorToughness: opts.armorToughness ?? 0,
    fuelTicks: opts.fuelTicks ?? 0,
    creativeTab: opts.creativeTab ?? 'materials',
    inCreative: opts.inCreative ?? true,
  });
}

addMat(ItemId.Stick, 'stick', 'Stick', { fuelTicks: 100 });
addMat(ItemId.Coal, 'coal', 'Coal', { fuelTicks: 1600 });
addMat(ItemId.Charcoal, 'charcoal', 'Charcoal', { fuelTicks: 1600 });
addMat(ItemId.RawIron, 'raw_iron', 'Raw Iron');
addMat(ItemId.IronIngot, 'iron_ingot', 'Iron Ingot');
addMat(ItemId.RawCopper, 'raw_copper', 'Raw Copper');
addMat(ItemId.CopperIngot, 'copper_ingot', 'Copper Ingot');
addMat(ItemId.RawGold, 'raw_gold', 'Raw Gold');
addMat(ItemId.GoldIngot, 'gold_ingot', 'Gold Ingot');
addMat(ItemId.Diamond, 'diamond', 'Diamond');
addMat(ItemId.Emerald, 'emerald', 'Emerald');
addMat(ItemId.LapisLazuli, 'lapis_lazuli', 'Lapis Lazuli');
addMat(ItemId.Redstone, 'redstone', 'Redstone Dust', { blockId: BlockId.RedstoneDust, creativeTab: 'functional' });
addMat(ItemId.Quartz, 'quartz', 'Nether Quartz');
addMat(ItemId.IronNugget, 'iron_nugget', 'Iron Nugget');
addMat(ItemId.GlowstoneDust, 'glowstone_dust', 'Glowstone Dust');
addMat(ItemId.Flint, 'flint', 'Flint');
addMat(ItemId.ClayBall, 'clay_ball', 'Clay Ball');
addMat(ItemId.Brick, 'brick', 'Brick');
addMat(ItemId.NetherBrick, 'nether_brick', 'Nether Brick');
addMat(ItemId.Feather, 'feather', 'Feather');
addMat(ItemId.Leather, 'leather', 'Leather');
addMat(ItemId.String, 'string', 'String');
addMat(ItemId.Gunpowder, 'gunpowder', 'Gunpowder');
addMat(ItemId.Bone, 'bone', 'Bone');
addMat(ItemId.BoneMeal, 'bone_meal', 'Bone Meal');
addMat(ItemId.Paper, 'paper', 'Paper');
addMat(ItemId.Book, 'book', 'Book');
addMat(ItemId.Sugar, 'sugar', 'Sugar');
addMat(ItemId.WheatSeeds, 'wheat_seeds', 'Wheat Seeds', { blockId: BlockId.Wheat, creativeTab: 'natural' });
addMat(ItemId.WheatItem, 'wheat_item', 'Wheat');
addMat(ItemId.Arrow, 'arrow', 'Arrow', { creativeTab: 'combat' });
addMat(ItemId.Bow, 'bow', 'Bow', { stackSize: 1, maxDurability: 384, creativeTab: 'combat' });
addMat(ItemId.FlintAndSteel, 'flint_and_steel', 'Flint and Steel', { stackSize: 1, maxDurability: 64, creativeTab: 'tools' });
addMat(ItemId.Shears, 'shears', 'Shears', { stackSize: 1, toolType: ToolType.Shears, miningSpeed: 5, maxDurability: 238, creativeTab: 'tools' });
addMat(ItemId.Bucket, 'bucket', 'Bucket', { stackSize: 16, creativeTab: 'tools' });
addMat(ItemId.WaterBucket, 'water_bucket', 'Water Bucket', { stackSize: 1, creativeTab: 'tools' });
addMat(ItemId.LavaBucket, 'lava_bucket', 'Lava Bucket', { stackSize: 1, fuelTicks: 20000, creativeTab: 'tools' });
addMat(ItemId.Compass, 'compass', 'Compass', { creativeTab: 'tools' });
addMat(ItemId.Clock, 'clock', 'Clock', { creativeTab: 'tools' });

// Food
addMat(ItemId.Apple, 'apple', 'Apple', { foodPoints: 4, saturation: 2.4, creativeTab: 'food' });
addMat(ItemId.GoldenApple, 'golden_apple', 'Golden Apple', { foodPoints: 4, saturation: 9.6, creativeTab: 'food' });
addMat(ItemId.Bread, 'bread', 'Bread', { foodPoints: 5, saturation: 6.0, creativeTab: 'food' });
addMat(ItemId.RawPorkchop, 'raw_porkchop', 'Raw Porkchop', { foodPoints: 3, saturation: 1.8, creativeTab: 'food' });
addMat(ItemId.CookedPorkchop, 'cooked_porkchop', 'Cooked Porkchop', { foodPoints: 8, saturation: 12.8, creativeTab: 'food' });
addMat(ItemId.RawBeef, 'raw_beef', 'Raw Beef', { foodPoints: 3, saturation: 1.8, creativeTab: 'food' });
addMat(ItemId.CookedBeef, 'cooked_beef', 'Steak', { foodPoints: 8, saturation: 12.8, creativeTab: 'food' });
addMat(ItemId.RawChicken, 'raw_chicken', 'Raw Chicken', { foodPoints: 2, saturation: 1.2, creativeTab: 'food' });
addMat(ItemId.CookedChicken, 'cooked_chicken', 'Cooked Chicken', { foodPoints: 6, saturation: 7.2, creativeTab: 'food' });
addMat(ItemId.RottenFlesh, 'rotten_flesh', 'Rotten Flesh', { foodPoints: 4, saturation: 0.8, creativeTab: 'food' });
addMat(ItemId.MelonSlice, 'melon_slice', 'Melon Slice', { foodPoints: 2, saturation: 1.2, creativeTab: 'food' });
addMat(ItemId.Snowball, 'snowball', 'Snowball', { stackSize: 16, creativeTab: 'materials' });
addMat(ItemId.RawMutton, 'raw_mutton', 'Raw Mutton', { foodPoints: 2, saturation: 1.2, creativeTab: 'food' });
addMat(ItemId.CookedMutton, 'cooked_mutton', 'Cooked Mutton', { foodPoints: 6, saturation: 9.6, creativeTab: 'food' });
addMat(ItemId.SpiderEye, 'spider_eye', 'Spider Eye', { foodPoints: 2, saturation: 3.2, creativeTab: 'food' });
addMat(ItemId.GoldNugget, 'gold_nugget', 'Gold Nugget');
addMat(ItemId.NetheriteScrap, 'netherite_scrap', 'Netherite Scrap');
addMat(ItemId.NetheriteIngot, 'netherite_ingot', 'Netherite Ingot');

// Dyes
for (const [id, key, name] of [
  [ItemId.DyeRed, 'red_dye', 'Red Dye'],
  [ItemId.DyeOrange, 'orange_dye', 'Orange Dye'],
  [ItemId.DyeYellow, 'yellow_dye', 'Yellow Dye'],
  [ItemId.DyeLime, 'lime_dye', 'Lime Dye'],
  [ItemId.DyeGreen, 'green_dye', 'Green Dye'],
  [ItemId.DyeCyan, 'cyan_dye', 'Cyan Dye'],
  [ItemId.DyeLightBlue, 'light_blue_dye', 'Light Blue Dye'],
  [ItemId.DyePurple, 'purple_dye', 'Purple Dye'],
  [ItemId.DyePink, 'pink_dye', 'Pink Dye'],
  [ItemId.DyeBlack, 'black_dye', 'Black Dye'],
  [ItemId.DyeGray, 'gray_dye', 'Gray Dye'],
] as const) {
  addMat(id, key, name);
}

// Tool sets
function addToolSet(
  tier: ToolTier, tierKey: string, tierLabel: string,
  durability: number, speed: number, harvest: number, swordDmg: number,
  pickId: ItemId, axeId: ItemId, shovelId: ItemId, hoeId: ItemId, swordId: ItemId
): void {
  const fuel = tier === ToolTier.Wood ? 200 : 0;
  addMat(pickId, `${tierKey}_pickaxe`, `${tierLabel} Pickaxe`, {
    stackSize: 1, toolType: ToolType.Pickaxe, toolTier: tier, harvestLevel: harvest,
    miningSpeed: speed, attackDamage: Math.max(2, swordDmg - 2), attackSpeed: 1.2, maxDurability: durability,
    fuelTicks: fuel, creativeTab: 'tools',
  });
  addMat(axeId, `${tierKey}_axe`, `${tierLabel} Axe`, {
    stackSize: 1, toolType: ToolType.Axe, toolTier: tier, harvestLevel: harvest,
    miningSpeed: speed,
    attackDamage: tier === ToolTier.Stone || tier === ToolTier.Iron || tier === ToolTier.Diamond ? 9 : 7,
    attackSpeed: tier === ToolTier.Iron ? 0.9 : tier === ToolTier.Diamond || tier === ToolTier.Gold ? 1 : 0.8,
    maxDurability: durability,
    fuelTicks: fuel, creativeTab: 'tools',
  });
  addMat(shovelId, `${tierKey}_shovel`, `${tierLabel} Shovel`, {
    stackSize: 1, toolType: ToolType.Shovel, toolTier: tier, harvestLevel: harvest,
    miningSpeed: speed, attackDamage: swordDmg - 1.5, attackSpeed: 1, maxDurability: durability,
    fuelTicks: fuel, creativeTab: 'tools',
  });
  addMat(hoeId, `${tierKey}_hoe`, `${tierLabel} Hoe`, {
    stackSize: 1, toolType: ToolType.Hoe, toolTier: tier, harvestLevel: harvest,
    miningSpeed: speed, attackDamage: 1,
    attackSpeed: tier === ToolTier.Diamond ? 4 : tier === ToolTier.Stone ? 2 : tier === ToolTier.Iron ? 3 : 1,
    maxDurability: durability,
    fuelTicks: fuel, creativeTab: 'tools',
  });
  addMat(swordId, `${tierKey}_sword`, `${tierLabel} Sword`, {
    stackSize: 1, toolType: ToolType.Sword, toolTier: tier, harvestLevel: 0,
    miningSpeed: 1.5, attackDamage: swordDmg, attackSpeed: 1.6, maxDurability: durability,
    fuelTicks: fuel, creativeTab: 'combat',
  });
}

addToolSet(ToolTier.Wood, 'wooden', 'Wooden', 59, 2, 1, 4, ItemId.WoodenPickaxe, ItemId.WoodenAxe, ItemId.WoodenShovel, ItemId.WoodenHoe, ItemId.WoodenSword);
addToolSet(ToolTier.Stone, 'stone', 'Stone', 131, 4, 2, 5, ItemId.StonePickaxe, ItemId.StoneAxe, ItemId.StoneShovel, ItemId.StoneHoe, ItemId.StoneSword);
addToolSet(ToolTier.Iron, 'iron', 'Iron', 250, 6, 3, 6, ItemId.IronPickaxe, ItemId.IronAxe, ItemId.IronShovel, ItemId.IronHoe, ItemId.IronSword);
addToolSet(ToolTier.Gold, 'golden', 'Golden', 32, 12, 1, 4, ItemId.GoldenPickaxe, ItemId.GoldenAxe, ItemId.GoldenShovel, ItemId.GoldenHoe, ItemId.GoldenSword);
addToolSet(ToolTier.Diamond, 'diamond', 'Diamond', 1561, 8, 4, 7, ItemId.DiamondPickaxe, ItemId.DiamondAxe, ItemId.DiamondShovel, ItemId.DiamondHoe, ItemId.DiamondSword);

// Armor sets
function addArmorSet(
  key: string, label: string, mult: number,
  pts: [number, number, number, number],
  hId: ItemId, cId: ItemId, lId: ItemId, bId: ItemId,
  toughness = 0
): void {
  addMat(hId, `${key}_helmet`, `${label} Helmet`, {
    stackSize: 1, armorSlot: ArmorSlot.Helmet, armorPoints: pts[0], armorToughness: toughness, maxDurability: 11 * mult, creativeTab: 'combat',
  });
  addMat(cId, `${key}_chestplate`, `${label} Chestplate`, {
    stackSize: 1, armorSlot: ArmorSlot.Chestplate, armorPoints: pts[1], armorToughness: toughness, maxDurability: 16 * mult, creativeTab: 'combat',
  });
  addMat(lId, `${key}_leggings`, `${label} Leggings`, {
    stackSize: 1, armorSlot: ArmorSlot.Leggings, armorPoints: pts[2], armorToughness: toughness, maxDurability: 15 * mult, creativeTab: 'combat',
  });
  addMat(bId, `${key}_boots`, `${label} Boots`, {
    stackSize: 1, armorSlot: ArmorSlot.Boots, armorPoints: pts[3], armorToughness: toughness, maxDurability: 13 * mult, creativeTab: 'combat',
  });
}

addArmorSet('leather', 'Leather', 5, [1, 3, 2, 1], ItemId.LeatherHelmet, ItemId.LeatherChestplate, ItemId.LeatherLeggings, ItemId.LeatherBoots);
addArmorSet('iron', 'Iron', 15, [2, 6, 5, 2], ItemId.IronHelmet, ItemId.IronChestplate, ItemId.IronLeggings, ItemId.IronBoots);
addArmorSet('golden', 'Golden', 7, [2, 5, 3, 1], ItemId.GoldenHelmet, ItemId.GoldenChestplate, ItemId.GoldenLeggings, ItemId.GoldenBoots);
addArmorSet('diamond', 'Diamond', 33, [3, 8, 6, 3], ItemId.DiamondHelmet, ItemId.DiamondChestplate, ItemId.DiamondLeggings, ItemId.DiamondBoots, 2);

export const ALL_ITEMS: readonly ItemDef[] = Array.from(ITEM_DEFS.values());

export function getItemDef(id: number): ItemDef | undefined {
  return ITEM_DEFS.get(id);
}

export function getAttackCooldownTicks(itemId: number): number {
  return Math.max(1, Math.ceil(20 / (getItemDef(itemId)?.attackSpeed ?? 4)));
}

export function getItemIdByKey(key: string): number | undefined {
  return KEY_TO_ITEM.get(key);
}

export function isBlockItem(id: number): boolean {
  const def = ITEM_DEFS.get(id);
  return def !== undefined && def.blockId !== undefined;
}

/**
 * Computes mining break time in seconds (exact Minecraft formula).
 */
export function computeBreakTimeSeconds(blockId: number, heldItemId: number, inWater = false, onGround = true): number {
  const b = getBlockDef(blockId);
  if (b.hardness < 0) return Infinity;
  if (b.hardness === 0) return 0.05;

  const held = heldItemId > 0 ? getItemDef(heldItemId) : undefined;
  const isCorrectTool =
    (held !== undefined && b.tool !== ToolType.None && held.toolType === b.tool) ||
    (b.id === BlockId.Cobweb && held?.toolType === ToolType.Shears);
  const canHarvest =
    !b.requiresCorrectTool ||
    (held !== undefined &&
      held.harvestLevel >= b.harvestLevel &&
      (b.tool === ToolType.None || isCorrectTool));

  let speedMult = 1;
  if (isCorrectTool && held) {
    speedMult = held.miningSpeed;
  }
  if (held?.toolType === ToolType.Sword && b.id === BlockId.Cobweb) {
    speedMult = 15;
  }
  if (held?.toolType === ToolType.Shears && (isLeavesBlock(b.id) || b.id === BlockId.Cobweb)) {
    speedMult = 15;
  }

  let damage = speedMult / b.hardness;
  damage /= canHarvest ? 30 : 100;

  if (inWater) damage /= 5;
  if (!onGround) damage /= 5;

  if (damage >= 1) return 0.05;
  const ticks = Math.ceil(1 / damage);
  return ticks / 20;
}

/**
 * Computes drops when breaking a block with a given held item.
 */
export function getBlockDrops(blockId: number, meta: number, heldItemId: number, rand: () => number): ItemStack[] {
  const b = getBlockDef(blockId);
  if (b.id === BlockId.Air || b.hardness < 0) return [];

  const held = heldItemId > 0 ? getItemDef(heldItemId) : undefined;
  const isCorrectTool =
    (held !== undefined && b.tool !== ToolType.None && held.toolType === b.tool) ||
    (b.id === BlockId.Cobweb && held?.toolType === ToolType.Shears);
  const canHarvest =
    !b.requiresCorrectTool ||
    (held !== undefined &&
      held.harvestLevel >= b.harvestLevel &&
      (b.tool === ToolType.None || isCorrectTool));

  if (!canHarvest) return [];

  switch (blockId) {
    case BlockId.Stone:
      return [{ id: BlockId.Cobblestone, count: 1 }];
    case BlockId.GrassBlock:
    case BlockId.Podzol:
    case BlockId.Mycelium:
    case BlockId.Farmland:
      return [{ id: BlockId.Dirt, count: 1 }];
    case BlockId.CoalOre:
      return [{ id: ItemId.Coal, count: 1 }];
    case BlockId.IronOre:
      return [{ id: ItemId.RawIron, count: 1 }];
    case BlockId.CopperOre:
      return [{ id: ItemId.RawCopper, count: 2 + Math.floor(rand() * 3) }];
    case BlockId.GoldOre:
      return [{ id: ItemId.RawGold, count: 1 }];
    case BlockId.RedstoneOre:
      return [{ id: ItemId.Redstone, count: 4 + Math.floor(rand() * 2) }];
    case BlockId.LapisOre:
      return [{ id: ItemId.LapisLazuli, count: 4 + Math.floor(rand() * 5) }];
    case BlockId.DiamondOre:
      return [{ id: ItemId.Diamond, count: 1 }];
    case BlockId.EmeraldOre:
      return [{ id: ItemId.Emerald, count: 1 }];
    case BlockId.NetherGoldOre:
      return [{ id: ItemId.GoldNugget, count: 2 + Math.floor(rand() * 5) }];
    case BlockId.AncientDebris:
      return [{ id: BlockId.AncientDebris, count: 1 }];
    case BlockId.CrimsonNylium:
    case BlockId.WarpedNylium:
      return [{ id: BlockId.Netherrack, count: 1 }];
    case BlockId.NetherQuartzOre:
      return [{ id: ItemId.Quartz, count: 1 }];
    case BlockId.Glowstone:
      return [{ id: ItemId.GlowstoneDust, count: 2 + Math.floor(rand() * 3) }];
    case BlockId.Clay:
      return [{ id: ItemId.ClayBall, count: 4 }];
    case BlockId.SnowBlock:
      return held?.toolType === ToolType.Shovel ? [{ id: ItemId.Snowball, count: 4 }] : [];
    case BlockId.SnowLayer:
      return held?.toolType === ToolType.Shovel ? [{ id: ItemId.Snowball, count: 1 }] : [];
    case BlockId.Cobweb:
      return held?.toolType === ToolType.Sword || held?.toolType === ToolType.Shears
        ? [{ id: ItemId.String, count: 1 }]
        : [];
    case BlockId.Gravel:
      return [{ id: rand() < 0.1 ? ItemId.Flint : BlockId.Gravel, count: 1 }];
    case BlockId.Glass:
    case BlockId.GlassPane:
    case BlockId.Ice:
      return [];
    case BlockId.Bookshelf:
      return [{ id: ItemId.Book, count: 3 }];
    case BlockId.MelonBlock:
      return [{ id: ItemId.MelonSlice, count: 3 + Math.floor(rand() * 5) }];
    case BlockId.TallGrass:
    case BlockId.Fern:
      if (held?.toolType === ToolType.Shears) return [{ id: blockId, count: 1 }];
      return rand() < 0.18 ? [{ id: ItemId.WheatSeeds, count: 1 }] : [];
    case BlockId.DeadBush:
      if (held?.toolType === ToolType.Shears) return [{ id: BlockId.DeadBush, count: 1 }];
      return rand() < 0.5 ? [{ id: ItemId.Stick, count: 1 + Math.floor(rand() * 2) }] : [];
    case BlockId.OakLeaves: {
      if (held?.toolType === ToolType.Shears) return [{ id: blockId, count: 1 }];
      const out: ItemStack[] = [];
      if (rand() < 0.08) out.push({ id: BlockId.OakSapling, count: 1 });
      if (rand() < 0.03) out.push({ id: ItemId.Apple, count: 1 });
      if (rand() < 0.04) out.push({ id: ItemId.Stick, count: 1 });
      return out;
    }
    case BlockId.BirchLeaves:
      if (held?.toolType === ToolType.Shears) return [{ id: blockId, count: 1 }];
      return rand() < 0.08
        ? [{ id: BlockId.BirchSapling, count: 1 }]
        : rand() < 0.04 ? [{ id: ItemId.Stick, count: 1 }] : [];
    case BlockId.SpruceLeaves:
      if (held?.toolType === ToolType.Shears) return [{ id: blockId, count: 1 }];
      return rand() < 0.08
        ? [{ id: BlockId.SpruceSapling, count: 1 }]
        : rand() < 0.04 ? [{ id: ItemId.Stick, count: 1 }] : [];
    case BlockId.JungleLeaves:
      if (held?.toolType === ToolType.Shears) return [{ id: blockId, count: 1 }];
      return rand() < 0.08
        ? [{ id: BlockId.JungleSapling, count: 1 }]
        : rand() < 0.04 ? [{ id: ItemId.Stick, count: 1 }] : [];
    case BlockId.AcaciaLeaves:
      if (held?.toolType === ToolType.Shears) return [{ id: blockId, count: 1 }];
      return rand() < 0.08
        ? [{ id: BlockId.AcaciaSapling, count: 1 }]
        : rand() < 0.04 ? [{ id: ItemId.Stick, count: 1 }] : [];
    case BlockId.Vines:
    case BlockId.NetherSprouts:
      return held?.toolType === ToolType.Shears ? [{ id: blockId, count: 1 }] : [];
    case BlockId.Fire:
      return [];
    case BlockId.Wheat: {
      const age = meta & 7;
      if (age >= 7) {
        return [
          { id: ItemId.WheatItem, count: 1 },
          { id: ItemId.WheatSeeds, count: 1 + Math.floor(rand() * 3) },
        ];
      }
      return [{ id: ItemId.WheatSeeds, count: 1 }];
    }
    case BlockId.RedstoneDust:
      return [{ id: ItemId.Redstone, count: 1 }];
    case BlockId.LitFurnace:
      return [{ id: BlockId.Furnace, count: 1 }];
    case BlockId.RedstoneLampOn:
      return [{ id: BlockId.RedstoneLamp, count: 1 }];
    case BlockId.OakSlab:
    case BlockId.CobblestoneSlab:
    case BlockId.StoneBrickSlab:
    case BlockId.BrickSlab:
    case BlockId.SandstoneSlab:
      return [{ id: blockId, count: (meta & 2) !== 0 ? 2 : 1 }];
    default:
      return [{ id: blockId, count: 1 }];
  }
}
