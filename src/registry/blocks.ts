import { AABB } from '../math/math';
import { TexId } from '../textures/TexIds';

export const enum BlockId {
  Air = 0,
  Stone = 1,
  Cobblestone = 2,
  MossyCobblestone = 3,
  Granite = 4,
  Diorite = 5,
  Andesite = 6,
  Bedrock = 7,
  Dirt = 8,
  GrassBlock = 9,
  Podzol = 10,
  Mycelium = 11,
  Sand = 12,
  RedSand = 13,
  Sandstone = 14,
  Gravel = 15,
  Clay = 16,
  SnowBlock = 17,
  SnowLayer = 18,
  Ice = 19,
  PackedIce = 20,
  Obsidian = 21,

  // Ores & Mineral Blocks
  CoalOre = 22,
  IronOre = 23,
  CopperOre = 24,
  GoldOre = 25,
  RedstoneOre = 26,
  LapisOre = 27,
  DiamondOre = 28,
  EmeraldOre = 29,
  CoalBlock = 30,
  IronBlock = 31,
  GoldBlock = 32,
  DiamondBlock = 33,
  EmeraldBlock = 34,
  LapisBlock = 35,
  RedstoneBlock = 36,

  // Wood & Foliage
  OakLog = 37,
  OakPlanks = 38,
  OakLeaves = 39,
  BirchLog = 40,
  BirchPlanks = 41,
  BirchLeaves = 42,
  SpruceLog = 43,
  SprucePlanks = 44,
  SpruceLeaves = 45,
  JungleLog = 46,
  JunglePlanks = 47,
  JungleLeaves = 48,
  AcaciaLog = 49,
  AcaciaPlanks = 50,
  AcaciaLeaves = 51,

  // Slabs & Stairs & Fences
  OakSlab = 52,
  OakStairs = 53,
  OakFence = 54,
  OakFenceGate = 55,
  CobblestoneSlab = 56,
  CobblestoneStairs = 57,
  StoneBricks = 58,
  MossyStoneBricks = 59,
  CrackedStoneBricks = 60,
  StoneBrickSlab = 61,
  StoneBrickStairs = 62,
  Bricks = 63,
  BrickSlab = 64,
  BrickStairs = 65,
  SandstoneSlab = 66,
  SandstoneStairs = 67,

  // Utility & Building
  Glass = 68,
  GlassPane = 69,
  Bookshelf = 70,
  CraftingTable = 71,
  Furnace = 72,
  LitFurnace = 73,
  Chest = 74,
  Tnt = 75,
  Pumpkin = 76,
  JackOLantern = 77,
  MelonBlock = 78,
  HayBale = 79,
  Sponge = 80,
  Cobweb = 81,

  // Wool
  WoolWhite = 82,
  WoolRed = 83,
  WoolOrange = 84,
  WoolYellow = 85,
  WoolLime = 86,
  WoolGreen = 87,
  WoolCyan = 88,
  WoolLightBlue = 89,
  WoolBlue = 90,
  WoolPurple = 91,
  WoolPink = 92,
  WoolBrown = 93,
  WoolBlack = 94,
  WoolGray = 95,

  // Doors, Trapdoors, Torches, Ladders, Misc
  OakDoor = 96,
  IronDoor = 97,
  OakTrapdoor = 98,
  IronTrapdoor = 99,
  Torch = 100,
  RedstoneTorch = 101,
  Lantern = 102,
  Ladder = 103,
  Rail = 104,
  Bed = 105,

  // Plants & Crops
  TallGrass = 106,
  Fern = 107,
  DeadBush = 108,
  Dandelion = 109,
  Poppy = 110,
  BlueOrchid = 111,
  OxeyeDaisy = 112,
  SugarCane = 113,
  Cactus = 114,
  Farmland = 115,
  Wheat = 116,
  LilyPad = 117,
  Vines = 118,
  MushroomRed = 119,
  MushroomBrown = 120,
  OakSapling = 121,
  BirchSapling = 122,
  SpruceSapling = 123,
  JungleSapling = 124,
  AcaciaSapling = 125,

  // Redstone
  RedstoneDust = 126,
  RedstoneLamp = 127,
  RedstoneLampOn = 128,
  Lever = 129,
  StoneButton = 130,
  OakPressurePlate = 131,

  // Fluids, Fire, Nether
  Water = 132,
  Lava = 133,
  Fire = 134,
  Netherrack = 135,
  SoulSand = 136,
  Glowstone = 137,
  NetherQuartzOre = 138,
  NetherBricks = 139,
  NetherPortal = 140,
  Basalt = 141,
  Blackstone = 142,
  MagmaBlock = 143,
  CrimsonNylium = 144,
  WarpedNylium = 145,
  CrimsonStem = 146,
  WarpedStem = 147,
  CrimsonWartBlock = 148,
  WarpedWartBlock = 149,
  CrimsonFungus = 150,
  WarpedFungus = 151,
  NetherSprouts = 152,
  WoolMagenta = 153,
  WoolLightGray = 154,
  StonePressurePlate = 155,
  CrimsonPlanks = 156,
  WarpedPlanks = 157,
  NetherGoldOre = 158,
  AncientDebris = 159,
}

export const enum RenderShape {
  Empty = 0,
  Cube = 1,
  Slab = 2,
  Stairs = 3,
  Fence = 4,
  FenceGate = 5,
  Pane = 6,
  Door = 7,
  Trapdoor = 8,
  Torch = 9,
  Cross = 10,
  Crop = 11,
  Fluid = 12,
  Cactus = 13,
  Bed = 14,
  Chest = 15,
  Ladder = 16,
  Vine = 17,
  Rail = 18,
  SnowLayer = 19,
  RedstoneDust = 20,
  Lever = 21,
  Button = 22,
  PressurePlate = 23,
  Portal = 24,
  Fire = 25,
  Lantern = 26,
  LilyPad = 27,
}

export const enum RenderPass {
  Opaque = 0,
  Cutout = 1,
  Translucent = 2,
}

export const enum ToolType {
  None = 0,
  Pickaxe = 1,
  Axe = 2,
  Shovel = 3,
  Hoe = 4,
  Shears = 5,
  Sword = 6,
}

export type MaterialSound =
  | 'stone'
  | 'wood'
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'gravel'
  | 'glass'
  | 'metal'
  | 'snow'
  | 'leaves'
  | 'wool'
  | 'water'
  | 'lava'
  | 'netherrack';

export type TintType = 'none' | 'grass' | 'foliage' | 'water' | 'redstone';

export interface BlockDef {
  id: BlockId;
  name: string;
  key: string;
  shape: RenderShape;
  pass: RenderPass;
  isSolid: boolean;
  isOpaque: boolean; // occludes neighbor faces completely
  isFullCube: boolean;
  isReplaceable: boolean;
  hardness: number; // -1 = unbreakable
  blastResistance: number;
  tool: ToolType;
  harvestLevel: number; // 0=hand, 1=wood, 2=stone, 3=iron, 4=diamond
  requiresCorrectTool: boolean;
  lightEmission: number; // 0..15
  lightOpacity: number; // 0..15 (15 blocks skylight completely)
  flammable: boolean;
  gravity: boolean;
  sound: MaterialSound;
  tint: TintType;
  // [top, bottom, north, south, west, east]
  textures: [TexId, TexId, TexId, TexId, TexId, TexId];
  overlayTopSide?: TexId;
}

function cubeTex(all: TexId): [TexId, TexId, TexId, TexId, TexId, TexId] {
  return [all, all, all, all, all, all];
}

function topBottomSide(top: TexId, bottom: TexId, side: TexId): [TexId, TexId, TexId, TexId, TexId, TexId] {
  return [top, bottom, side, side, side, side];
}

function orientable(top: TexId, bottom: TexId, front: TexId, side: TexId): [TexId, TexId, TexId, TexId, TexId, TexId] {
  // Default north = front
  return [top, bottom, front, side, side, side];
}

const BLOCK_DEFS: BlockDef[] = [];

function def(d: BlockDef): void {
  BLOCK_DEFS[d.id] = d;
}

def({
  id: BlockId.Air,
  name: 'Air',
  key: 'air',
  shape: RenderShape.Empty,
  pass: RenderPass.Opaque,
  isSolid: false,
  isOpaque: false,
  isFullCube: false,
  isReplaceable: true,
  hardness: 0,
  blastResistance: 0,
  tool: ToolType.None,
  harvestLevel: 0,
  requiresCorrectTool: false,
  lightEmission: 0,
  lightOpacity: 0,
  flammable: false,
  gravity: false,
  sound: 'stone',
  tint: 'none',
  textures: cubeTex(TexId.Air),
});

function simpleStone(id: BlockId, key: string, name: string, tex: TexId, hardness = 1.5, harvestLevel = 1): void {
  def({
    id, name, key,
    shape: RenderShape.Cube,
    pass: RenderPass.Opaque,
    isSolid: true,
    isOpaque: true,
    isFullCube: true,
    isReplaceable: false,
    hardness,
    blastResistance: 6,
    tool: ToolType.Pickaxe,
    harvestLevel,
    requiresCorrectTool: true,
    lightEmission: 0,
    lightOpacity: 15,
    flammable: false,
    gravity: false,
    sound: 'stone',
    tint: 'none',
    textures: cubeTex(tex),
  });
}

simpleStone(BlockId.Stone, 'stone', 'Stone', TexId.Stone, 1.5, 1);
simpleStone(BlockId.Cobblestone, 'cobblestone', 'Cobblestone', TexId.Cobblestone, 2.0, 1);
simpleStone(BlockId.MossyCobblestone, 'mossy_cobblestone', 'Mossy Cobblestone', TexId.MossyCobblestone, 2.0, 1);
simpleStone(BlockId.Granite, 'granite', 'Granite', TexId.Granite, 1.5, 1);
simpleStone(BlockId.Diorite, 'diorite', 'Diorite', TexId.Diorite, 1.5, 1);
simpleStone(BlockId.Andesite, 'andesite', 'Andesite', TexId.Andesite, 1.5, 1);
simpleStone(BlockId.StoneBricks, 'stone_bricks', 'Stone Bricks', TexId.StoneBricks, 1.5, 1);
simpleStone(BlockId.MossyStoneBricks, 'mossy_stone_bricks', 'Mossy Stone Bricks', TexId.MossyStoneBricks, 1.5, 1);
simpleStone(BlockId.CrackedStoneBricks, 'cracked_stone_bricks', 'Cracked Stone Bricks', TexId.CrackedStoneBricks, 1.5, 1);
simpleStone(BlockId.Bricks, 'bricks', 'Bricks', TexId.Bricks, 2.0, 1);
simpleStone(BlockId.NetherBricks, 'nether_bricks', 'Nether Bricks', TexId.NetherBricks, 2.0, 1);

def({
  id: BlockId.Bedrock, name: 'Bedrock', key: 'bedrock',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: -1, blastResistance: 3600000,
  tool: ToolType.None, harvestLevel: 99, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none', textures: cubeTex(TexId.Bedrock),
});

def({
  id: BlockId.Dirt, name: 'Dirt', key: 'dirt',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'dirt', tint: 'none', textures: cubeTex(TexId.Dirt),
});

def({
  id: BlockId.GrassBlock, name: 'Grass Block', key: 'grass_block',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.6, blastResistance: 0.6,
  tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'grass', tint: 'grass',
  textures: topBottomSide(TexId.GrassTop, TexId.Dirt, TexId.GrassSide),
  overlayTopSide: TexId.GrassSideOverlay,
});

def({
  id: BlockId.Podzol, name: 'Podzol', key: 'podzol',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'dirt', tint: 'none',
  textures: topBottomSide(TexId.PodzolTop, TexId.Dirt, TexId.PodzolSide),
});

def({
  id: BlockId.Mycelium, name: 'Mycelium', key: 'mycelium',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.6, blastResistance: 0.6,
  tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'grass', tint: 'none',
  textures: topBottomSide(TexId.MyceliumTop, TexId.Dirt, TexId.MyceliumSide),
});

for (const [id, key, name, tex, sound, gravity] of [
  [BlockId.Sand, 'sand', 'Sand', TexId.Sand, 'sand', true],
  [BlockId.RedSand, 'red_sand', 'Red Sand', TexId.RedSand, 'sand', true],
  [BlockId.Gravel, 'gravel', 'Gravel', TexId.Gravel, 'gravel', true],
  [BlockId.Clay, 'clay', 'Clay', TexId.Clay, 'gravel', false],
  [BlockId.SoulSand, 'soul_sand', 'Soul Sand', TexId.SoulSand, 'sand', false],
] as const) {
  def({
    id, name, key,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 0.5, blastResistance: 0.5,
    tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: false, gravity,
    sound, tint: 'none', textures: cubeTex(tex),
  });
}

def({
  id: BlockId.Sandstone, name: 'Sandstone', key: 'sandstone',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.8, blastResistance: 0.8,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none',
  textures: topBottomSide(TexId.SandstoneTop, TexId.SandstoneBottom, TexId.SandstoneSide),
});

def({
  id: BlockId.SnowBlock, name: 'Snow Block', key: 'snow_block',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.2, blastResistance: 0.2,
  tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'snow', tint: 'none', textures: cubeTex(TexId.Snow),
});

def({
  id: BlockId.SnowLayer, name: 'Snow', key: 'snow',
  shape: RenderShape.SnowLayer, pass: RenderPass.Opaque,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: true,
  hardness: 0.1, blastResistance: 0.1,
  tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'snow', tint: 'none', textures: cubeTex(TexId.Snow),
});

def({
  id: BlockId.Ice, name: 'Ice', key: 'ice',
  shape: RenderShape.Cube, pass: RenderPass.Translucent,
  isSolid: true, isOpaque: false, isFullCube: true, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Pickaxe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 2, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.Ice),
});

def({
  id: BlockId.PackedIce, name: 'Packed Ice', key: 'packed_ice',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Pickaxe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.PackedIce),
});

def({
  id: BlockId.Obsidian, name: 'Obsidian', key: 'obsidian',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 50.0, blastResistance: 1200,
  tool: ToolType.Pickaxe, harvestLevel: 4, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none', textures: cubeTex(TexId.Obsidian),
});

// Ores
for (const [id, key, name, tex, harvestLevel, light] of [
  [BlockId.CoalOre, 'coal_ore', 'Coal Ore', TexId.CoalOre, 1, 0],
  [BlockId.IronOre, 'iron_ore', 'Iron Ore', TexId.IronOre, 2, 0],
  [BlockId.CopperOre, 'copper_ore', 'Copper Ore', TexId.CopperOre, 2, 0],
  [BlockId.GoldOre, 'gold_ore', 'Gold Ore', TexId.GoldOre, 3, 0],
  [BlockId.RedstoneOre, 'redstone_ore', 'Redstone Ore', TexId.RedstoneOre, 3, 0],
  [BlockId.LapisOre, 'lapis_ore', 'Lapis Lazuli Ore', TexId.LapisOre, 2, 0],
  [BlockId.DiamondOre, 'diamond_ore', 'Diamond Ore', TexId.DiamondOre, 3, 0],
  [BlockId.EmeraldOre, 'emerald_ore', 'Emerald Ore', TexId.EmeraldOre, 3, 0],
  [BlockId.NetherQuartzOre, 'nether_quartz_ore', 'Nether Quartz Ore', TexId.NetherQuartzOre, 1, 0],
] as const) {
  def({
    id, name, key,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 3.0, blastResistance: 3.0,
    tool: ToolType.Pickaxe, harvestLevel, requiresCorrectTool: true,
    lightEmission: light, lightOpacity: 15, flammable: false, gravity: false,
    sound: id === BlockId.NetherQuartzOre ? 'netherrack' : 'stone',
    tint: 'none', textures: cubeTex(tex),
  });
}

// Mineral Blocks
for (const [id, key, name, tex, sound, light] of [
  [BlockId.CoalBlock, 'coal_block', 'Block of Coal', TexId.CoalBlock, 'stone', 0],
  [BlockId.IronBlock, 'iron_block', 'Block of Iron', TexId.IronBlock, 'metal', 0],
  [BlockId.GoldBlock, 'gold_block', 'Block of Gold', TexId.GoldBlock, 'metal', 0],
  [BlockId.DiamondBlock, 'diamond_block', 'Block of Diamond', TexId.DiamondBlock, 'metal', 0],
  [BlockId.EmeraldBlock, 'emerald_block', 'Block of Emerald', TexId.EmeraldBlock, 'metal', 0],
  [BlockId.LapisBlock, 'lapis_block', 'Lapis Lazuli Block', TexId.LapisBlock, 'stone', 0],
  [BlockId.RedstoneBlock, 'redstone_block', 'Block of Redstone', TexId.RedstoneBlock, 'metal', 0],
] as const) {
  def({
    id, name, key,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 5.0, blastResistance: 6.0,
    tool: ToolType.Pickaxe, harvestLevel: id === BlockId.CoalBlock ? 1 : 2, requiresCorrectTool: true,
    lightEmission: light, lightOpacity: 15, flammable: id === BlockId.CoalBlock, gravity: false,
    sound, tint: 'none', textures: cubeTex(tex),
  });
}

// Wood species helper
function registerWood(
  logId: BlockId, planksId: BlockId, leavesId: BlockId, saplingId: BlockId,
  species: string, label: string,
  logTop: TexId, logSide: TexId, planksTex: TexId, leavesTex: TexId, saplingTex: TexId
): void {
  def({
    id: logId, name: `${label} Log`, key: `${species}_log`,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 2.0, blastResistance: 2.0,
    tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: true, gravity: false,
    sound: 'wood', tint: 'none',
    textures: topBottomSide(logTop, logTop, logSide),
  });
  def({
    id: planksId, name: `${label} Planks`, key: `${species}_planks`,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 2.0, blastResistance: 3.0,
    tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: true, gravity: false,
    sound: 'wood', tint: 'none',
    textures: cubeTex(planksTex),
  });
  def({
    id: leavesId, name: `${label} Leaves`, key: `${species}_leaves`,
    shape: RenderShape.Cube, pass: RenderPass.Cutout,
    isSolid: true, isOpaque: false, isFullCube: true, isReplaceable: false,
    hardness: 0.2, blastResistance: 0.2,
    tool: ToolType.Shears, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 1, flammable: true, gravity: false,
    sound: 'leaves', tint: 'foliage',
    textures: cubeTex(leavesTex),
  });
  def({
    id: saplingId, name: `${label} Sapling`, key: `${species}_sapling`,
    shape: RenderShape.Cross, pass: RenderPass.Cutout,
    isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
    hardness: 0, blastResistance: 0,
    tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
    sound: 'grass', tint: 'none',
    textures: cubeTex(saplingTex),
  });
}

registerWood(BlockId.OakLog, BlockId.OakPlanks, BlockId.OakLeaves, BlockId.OakSapling, 'oak', 'Oak', TexId.OakLogTop, TexId.OakLogSide, TexId.OakPlanks, TexId.OakLeaves, TexId.OakSapling);
registerWood(BlockId.BirchLog, BlockId.BirchPlanks, BlockId.BirchLeaves, BlockId.BirchSapling, 'birch', 'Birch', TexId.BirchLogTop, TexId.BirchLogSide, TexId.BirchPlanks, TexId.BirchLeaves, TexId.BirchSapling);
registerWood(BlockId.SpruceLog, BlockId.SprucePlanks, BlockId.SpruceLeaves, BlockId.SpruceSapling, 'spruce', 'Spruce', TexId.SpruceLogTop, TexId.SpruceLogSide, TexId.SprucePlanks, TexId.SpruceLeaves, TexId.SpruceSapling);
registerWood(BlockId.JungleLog, BlockId.JunglePlanks, BlockId.JungleLeaves, BlockId.JungleSapling, 'jungle', 'Jungle', TexId.JungleLogTop, TexId.JungleLogSide, TexId.JunglePlanks, TexId.JungleLeaves, TexId.JungleSapling);
registerWood(BlockId.AcaciaLog, BlockId.AcaciaPlanks, BlockId.AcaciaLeaves, BlockId.AcaciaSapling, 'acacia', 'Acacia', TexId.AcaciaLogTop, TexId.AcaciaLogSide, TexId.AcaciaPlanks, TexId.AcaciaLeaves, TexId.AcaciaSapling);

// Slabs, Stairs, Fences
function registerSlabStairs(
  slabId: BlockId, stairsId: BlockId,
  key: string, label: string,
  tex: [TexId, TexId, TexId, TexId, TexId, TexId],
  tool: ToolType, sound: MaterialSound, flammable: boolean
): void {
  def({
    id: slabId, name: `${label} Slab`, key: `${key}_slab`,
    shape: RenderShape.Slab, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
    hardness: 2.0, blastResistance: 6.0,
    tool, harvestLevel: tool === ToolType.Pickaxe ? 1 : 0, requiresCorrectTool: tool === ToolType.Pickaxe,
    lightEmission: 0, lightOpacity: 0, flammable, gravity: false,
    sound, tint: 'none', textures: tex,
  });
  def({
    id: stairsId, name: `${label} Stairs`, key: `${key}_stairs`,
    shape: RenderShape.Stairs, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
    hardness: 2.0, blastResistance: 6.0,
    tool, harvestLevel: tool === ToolType.Pickaxe ? 1 : 0, requiresCorrectTool: tool === ToolType.Pickaxe,
    lightEmission: 0, lightOpacity: 0, flammable, gravity: false,
    sound, tint: 'none', textures: tex,
  });
}

registerSlabStairs(BlockId.OakSlab, BlockId.OakStairs, 'oak', 'Oak', cubeTex(TexId.OakPlanks), ToolType.Axe, 'wood', true);
registerSlabStairs(BlockId.CobblestoneSlab, BlockId.CobblestoneStairs, 'cobblestone', 'Cobblestone', cubeTex(TexId.Cobblestone), ToolType.Pickaxe, 'stone', false);
registerSlabStairs(BlockId.StoneBrickSlab, BlockId.StoneBrickStairs, 'stone_brick', 'Stone Brick', cubeTex(TexId.StoneBricks), ToolType.Pickaxe, 'stone', false);
registerSlabStairs(BlockId.BrickSlab, BlockId.BrickStairs, 'brick', 'Brick', cubeTex(TexId.Bricks), ToolType.Pickaxe, 'stone', false);
registerSlabStairs(BlockId.SandstoneSlab, BlockId.SandstoneStairs, 'sandstone', 'Sandstone', topBottomSide(TexId.SandstoneTop, TexId.SandstoneBottom, TexId.SandstoneSide), ToolType.Pickaxe, 'stone', false);

def({
  id: BlockId.OakFence, name: 'Oak Fence', key: 'oak_fence',
  shape: RenderShape.Fence, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 2.0, blastResistance: 3.0,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: true, gravity: false,
  sound: 'wood', tint: 'none', textures: cubeTex(TexId.OakPlanks),
});

def({
  id: BlockId.OakFenceGate, name: 'Oak Fence Gate', key: 'oak_fence_gate',
  shape: RenderShape.FenceGate, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 2.0, blastResistance: 3.0,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: true, gravity: false,
  sound: 'wood', tint: 'none', textures: cubeTex(TexId.OakPlanks),
});

def({
  id: BlockId.Glass, name: 'Glass', key: 'glass',
  shape: RenderShape.Cube, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: true, isReplaceable: false,
  hardness: 0.3, blastResistance: 0.3,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.Glass),
});

def({
  id: BlockId.GlassPane, name: 'Glass Pane', key: 'glass_pane',
  shape: RenderShape.Pane, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.3, blastResistance: 0.3,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.Glass),
});

def({
  id: BlockId.Bookshelf, name: 'Bookshelf', key: 'bookshelf',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 1.5, blastResistance: 1.5,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: true, gravity: false,
  sound: 'wood', tint: 'none',
  textures: topBottomSide(TexId.OakPlanks, TexId.OakPlanks, TexId.Bookshelf),
});

def({
  id: BlockId.CraftingTable, name: 'Crafting Table', key: 'crafting_table',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 2.5, blastResistance: 2.5,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: true, gravity: false,
  sound: 'wood', tint: 'none',
  textures: orientable(TexId.CraftingTableTop, TexId.OakPlanks, TexId.CraftingTableFront, TexId.CraftingTableSide),
});

def({
  id: BlockId.Furnace, name: 'Furnace', key: 'furnace',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 3.5, blastResistance: 3.5,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none',
  textures: orientable(TexId.FurnaceTop, TexId.FurnaceTop, TexId.FurnaceFrontOff, TexId.FurnaceSide),
});

def({
  id: BlockId.LitFurnace, name: 'Lit Furnace', key: 'lit_furnace',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 3.5, blastResistance: 3.5,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 13, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none',
  textures: orientable(TexId.FurnaceTop, TexId.FurnaceTop, TexId.FurnaceFrontOn, TexId.FurnaceSide),
});

def({
  id: BlockId.Chest, name: 'Chest', key: 'chest',
  shape: RenderShape.Chest, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 2.5, blastResistance: 2.5,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: true, gravity: false,
  sound: 'wood', tint: 'none',
  textures: orientable(TexId.ChestTop, TexId.ChestTop, TexId.ChestFront, TexId.ChestSide),
});

def({
  id: BlockId.Tnt, name: 'TNT', key: 'tnt',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.0, blastResistance: 0.0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: true, gravity: false,
  sound: 'grass', tint: 'none',
  textures: topBottomSide(TexId.TntTop, TexId.TntBottom, TexId.TntSide),
});

def({
  id: BlockId.Pumpkin, name: 'Pumpkin', key: 'pumpkin',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 1.0, blastResistance: 1.0,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'wood', tint: 'none',
  textures: topBottomSide(TexId.PumpkinTop, TexId.PumpkinTop, TexId.PumpkinSide),
});

def({
  id: BlockId.JackOLantern, name: "Jack o'Lantern", key: 'jack_o_lantern',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 1.0, blastResistance: 1.0,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 15, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'wood', tint: 'none',
  textures: orientable(TexId.PumpkinTop, TexId.PumpkinTop, TexId.JackOLantern, TexId.PumpkinSide),
});

def({
  id: BlockId.MelonBlock, name: 'Melon', key: 'melon',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 1.0, blastResistance: 1.0,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'wood', tint: 'none',
  textures: topBottomSide(TexId.MelonTop, TexId.MelonTop, TexId.MelonSide),
});

def({
  id: BlockId.HayBale, name: 'Hay Bale', key: 'hay_block',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Hoe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: true, gravity: false,
  sound: 'grass', tint: 'none',
  textures: topBottomSide(TexId.HayBaleTop, TexId.HayBaleTop, TexId.HayBaleSide),
});

def({
  id: BlockId.Sponge, name: 'Sponge', key: 'sponge',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.6, blastResistance: 0.6,
  tool: ToolType.Hoe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'grass', tint: 'none', textures: cubeTex(TexId.Sponge),
});

def({
  id: BlockId.Cobweb, name: 'Cobweb', key: 'cobweb',
  shape: RenderShape.Cross, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 4.0, blastResistance: 4.0,
  tool: ToolType.Sword, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 1, flammable: false, gravity: false,
  sound: 'wool', tint: 'none', textures: cubeTex(TexId.Cobweb),
});

// Wool colors
for (const [id, key, name, tex] of [
  [BlockId.WoolWhite, 'white_wool', 'White Wool', TexId.WoolWhite],
  [BlockId.WoolRed, 'red_wool', 'Red Wool', TexId.WoolRed],
  [BlockId.WoolOrange, 'orange_wool', 'Orange Wool', TexId.WoolOrange],
  [BlockId.WoolYellow, 'yellow_wool', 'Yellow Wool', TexId.WoolYellow],
  [BlockId.WoolLime, 'lime_wool', 'Lime Wool', TexId.WoolLime],
  [BlockId.WoolGreen, 'green_wool', 'Green Wool', TexId.WoolGreen],
  [BlockId.WoolCyan, 'cyan_wool', 'Cyan Wool', TexId.WoolCyan],
  [BlockId.WoolLightBlue, 'light_blue_wool', 'Light Blue Wool', TexId.WoolLightBlue],
  [BlockId.WoolBlue, 'blue_wool', 'Blue Wool', TexId.WoolBlue],
  [BlockId.WoolPurple, 'purple_wool', 'Purple Wool', TexId.WoolPurple],
  [BlockId.WoolPink, 'pink_wool', 'Pink Wool', TexId.WoolPink],
  [BlockId.WoolBrown, 'brown_wool', 'Brown Wool', TexId.WoolBrown],
  [BlockId.WoolBlack, 'black_wool', 'Black Wool', TexId.WoolBlack],
  [BlockId.WoolGray, 'gray_wool', 'Gray Wool', TexId.WoolGray],
  [BlockId.WoolMagenta, 'magenta_wool', 'Magenta Wool', TexId.WoolMagenta],
  [BlockId.WoolLightGray, 'light_gray_wool', 'Light Gray Wool', TexId.WoolLightGray],
] as const) {
  def({
    id, name, key,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 0.8, blastResistance: 0.8,
    tool: ToolType.Shears, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: true, gravity: false,
    sound: 'wool', tint: 'none', textures: cubeTex(tex),
  });
}

// Doors, Trapdoors, Torches, Ladders, Rails, Bed
def({
  id: BlockId.OakDoor, name: 'Oak Door', key: 'oak_door',
  shape: RenderShape.Door, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 3.0, blastResistance: 3.0,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: true, gravity: false,
  sound: 'wood', tint: 'none',
  textures: topBottomSide(TexId.OakDoorTop, TexId.OakDoorBottom, TexId.OakDoorBottom),
});

def({
  id: BlockId.IronDoor, name: 'Iron Door', key: 'iron_door',
  shape: RenderShape.Door, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 5.0, blastResistance: 5.0,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'metal', tint: 'none',
  textures: topBottomSide(TexId.IronDoorTop, TexId.IronDoorBottom, TexId.IronDoorBottom),
});

def({
  id: BlockId.OakTrapdoor, name: 'Oak Trapdoor', key: 'oak_trapdoor',
  shape: RenderShape.Trapdoor, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 3.0, blastResistance: 3.0,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: true, gravity: false,
  sound: 'wood', tint: 'none', textures: cubeTex(TexId.OakTrapdoor),
});

def({
  id: BlockId.IronTrapdoor, name: 'Iron Trapdoor', key: 'iron_trapdoor',
  shape: RenderShape.Trapdoor, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 5.0, blastResistance: 5.0,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'metal', tint: 'none', textures: cubeTex(TexId.IronTrapdoor),
});

def({
  id: BlockId.Torch, name: 'Torch', key: 'torch',
  shape: RenderShape.Torch, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0, blastResistance: 0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 14, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wood', tint: 'none', textures: cubeTex(TexId.Torch),
});

def({
  id: BlockId.RedstoneTorch, name: 'Redstone Torch', key: 'redstone_torch',
  shape: RenderShape.Torch, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0, blastResistance: 0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 7, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wood', tint: 'none', textures: cubeTex(TexId.RedstoneTorchOn),
});

def({
  id: BlockId.Lantern, name: 'Lantern', key: 'lantern',
  shape: RenderShape.Lantern, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 3.5, blastResistance: 3.5,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 15, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'metal', tint: 'none', textures: cubeTex(TexId.Lantern),
});

def({
  id: BlockId.Ladder, name: 'Ladder', key: 'ladder',
  shape: RenderShape.Ladder, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.4, blastResistance: 0.4,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wood', tint: 'none', textures: cubeTex(TexId.Ladder),
});

def({
  id: BlockId.Rail, name: 'Rail', key: 'rail',
  shape: RenderShape.Rail, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.7, blastResistance: 0.7,
  tool: ToolType.Pickaxe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'metal', tint: 'none', textures: cubeTex(TexId.Rail),
});

def({
  id: BlockId.Bed, name: 'Red Bed', key: 'red_bed',
  shape: RenderShape.Bed, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.2, blastResistance: 0.2,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wool', tint: 'none',
  textures: [TexId.BedTopHead, TexId.OakPlanks, TexId.BedSideHead, TexId.BedSideFoot, TexId.BedTopFoot, TexId.OakPlanks],
});

// Plants & Crops
for (const [id, key, name, tex, tint] of [
  [BlockId.TallGrass, 'tall_grass', 'Grass', TexId.TallGrass, 'grass'],
  [BlockId.Fern, 'fern', 'Fern', TexId.Fern, 'grass'],
  [BlockId.DeadBush, 'dead_bush', 'Dead Bush', TexId.DeadBush, 'none'],
  [BlockId.Dandelion, 'dandelion', 'Dandelion', TexId.Dandelion, 'none'],
  [BlockId.Poppy, 'poppy', 'Poppy', TexId.Poppy, 'none'],
  [BlockId.BlueOrchid, 'blue_orchid', 'Blue Orchid', TexId.BlueOrchid, 'none'],
  [BlockId.OxeyeDaisy, 'oxeye_daisy', 'Oxeye Daisy', TexId.OxeyeDaisy, 'none'],
  [BlockId.SugarCane, 'sugar_cane', 'Sugar Cane', TexId.SugarCane, 'grass'],
  [BlockId.MushroomRed, 'red_mushroom', 'Red Mushroom', TexId.MushroomRed, 'none'],
  [BlockId.MushroomBrown, 'brown_mushroom', 'Brown Mushroom', TexId.MushroomBrown, 'none'],
] as const) {
  def({
    id, name, key,
    shape: RenderShape.Cross, pass: RenderPass.Cutout,
    isSolid: false, isOpaque: false, isFullCube: false,
    isReplaceable: id === BlockId.TallGrass || id === BlockId.Fern || id === BlockId.DeadBush,
    hardness: 0, blastResistance: 0,
    tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: id === BlockId.MushroomBrown ? 1 : 0, lightOpacity: 0,
    flammable: true, gravity: false,
    sound: 'grass', tint, textures: cubeTex(tex),
  });
}

def({
  id: BlockId.Cactus, name: 'Cactus', key: 'cactus',
  shape: RenderShape.Cactus, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.4, blastResistance: 0.4,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wool', tint: 'none',
  textures: topBottomSide(TexId.CactusTop, TexId.CactusBottom, TexId.CactusSide),
});

def({
  id: BlockId.Farmland, name: 'Farmland', key: 'farmland',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.6, blastResistance: 0.6,
  tool: ToolType.Shovel, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'dirt', tint: 'none',
  textures: topBottomSide(TexId.FarmlandDry, TexId.Dirt, TexId.Dirt),
});

def({
  id: BlockId.Wheat, name: 'Wheat Crops', key: 'wheat',
  shape: RenderShape.Crop, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0, blastResistance: 0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'grass', tint: 'none', textures: cubeTex(TexId.Wheat7),
});

def({
  id: BlockId.LilyPad, name: 'Lily Pad', key: 'lily_pad',
  shape: RenderShape.LilyPad, pass: RenderPass.Cutout,
  isSolid: true, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0, blastResistance: 0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'grass', tint: 'foliage', textures: cubeTex(TexId.LilyPad),
});

def({
  id: BlockId.Vines, name: 'Vines', key: 'vines',
  shape: RenderShape.Vine, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: true,
  hardness: 0.2, blastResistance: 0.2,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: true, gravity: false,
  sound: 'grass', tint: 'foliage', textures: cubeTex(TexId.Vines),
});

// Redstone
def({
  id: BlockId.RedstoneDust, name: 'Redstone Wire', key: 'redstone_wire',
  shape: RenderShape.RedstoneDust, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0, blastResistance: 0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'stone', tint: 'redstone',
  textures: topBottomSide(TexId.RedstoneDustDot, TexId.RedstoneDustDot, TexId.RedstoneDustLine),
});

def({
  id: BlockId.RedstoneLamp, name: 'Redstone Lamp', key: 'redstone_lamp',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.3, blastResistance: 0.3,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.RedstoneLampOff),
});

def({
  id: BlockId.RedstoneLampOn, name: 'Redstone Lamp (Lit)', key: 'redstone_lamp_on',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.3, blastResistance: 0.3,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 15, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.RedstoneLampOn),
});

def({
  id: BlockId.Lever, name: 'Lever', key: 'lever',
  shape: RenderShape.Lever, pass: RenderPass.Opaque,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wood', tint: 'none',
  textures: topBottomSide(TexId.LeverBase, TexId.Cobblestone, TexId.OakPlanks),
});

def({
  id: BlockId.StoneButton, name: 'Stone Button', key: 'stone_button',
  shape: RenderShape.Button, pass: RenderPass.Opaque,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Pickaxe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'stone', tint: 'none', textures: cubeTex(TexId.Stone),
});

def({
  id: BlockId.OakPressurePlate, name: 'Oak Pressure Plate', key: 'oak_pressure_plate',
  shape: RenderShape.PressurePlate, pass: RenderPass.Opaque,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wood', tint: 'none', textures: cubeTex(TexId.OakPlanks),
});

def({
  id: BlockId.StonePressurePlate, name: 'Stone Pressure Plate', key: 'stone_pressure_plate',
  shape: RenderShape.PressurePlate, pass: RenderPass.Opaque,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Pickaxe, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'stone', tint: 'none', textures: cubeTex(TexId.Stone),
});

// Fluids, Fire, Nether
def({
  id: BlockId.Water, name: 'Water', key: 'water',
  shape: RenderShape.Fluid, pass: RenderPass.Translucent,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: true,
  hardness: -1, blastResistance: 100,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 0, lightOpacity: 1, flammable: false, gravity: false,
  sound: 'water', tint: 'water',
  textures: topBottomSide(TexId.WaterStill, TexId.WaterStill, TexId.WaterFlow),
});

def({
  id: BlockId.Lava, name: 'Lava', key: 'lava',
  shape: RenderShape.Fluid, pass: RenderPass.Opaque,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: true,
  hardness: -1, blastResistance: 100,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 15, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'lava', tint: 'none',
  textures: topBottomSide(TexId.LavaStill, TexId.LavaStill, TexId.LavaFlow),
});

def({
  id: BlockId.Fire, name: 'Fire', key: 'fire',
  shape: RenderShape.Fire, pass: RenderPass.Cutout,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: true,
  hardness: 0, blastResistance: 0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 15, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'wool', tint: 'none', textures: cubeTex(TexId.Fire),
});

def({
  id: BlockId.Netherrack, name: 'Netherrack', key: 'netherrack',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.4, blastResistance: 0.4,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'netherrack', tint: 'none', textures: cubeTex(TexId.Netherrack),
});

def({
  id: BlockId.NetherGoldOre, name: 'Nether Gold Ore', key: 'nether_gold_ore',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 3.0, blastResistance: 3.0,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'netherrack', tint: 'none', textures: cubeTex(TexId.NetherGoldOre),
});

def({
  id: BlockId.AncientDebris, name: 'Ancient Debris', key: 'ancient_debris',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 30.0, blastResistance: 1200.0,
  tool: ToolType.Pickaxe, harvestLevel: 4, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none', textures: cubeTex(TexId.AncientDebris),
});

def({
  id: BlockId.Glowstone, name: 'Glowstone', key: 'glowstone',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.3, blastResistance: 0.3,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 15, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.Glowstone),
});

def({
  id: BlockId.NetherPortal, name: 'Nether Portal', key: 'nether_portal',
  shape: RenderShape.Portal, pass: RenderPass.Translucent,
  isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: false,
  hardness: -1, blastResistance: 0,
  tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
  lightEmission: 11, lightOpacity: 0, flammable: false, gravity: false,
  sound: 'glass', tint: 'none', textures: cubeTex(TexId.NetherPortal),
});

def({
  id: BlockId.Basalt, name: 'Basalt', key: 'basalt',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 1.25, blastResistance: 4.2,
  tool: ToolType.Pickaxe, harvestLevel: 1, requiresCorrectTool: true,
  lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none', textures: topBottomSide(TexId.BasaltTop, TexId.Basalt, TexId.Basalt),
});
simpleStone(BlockId.Blackstone, 'blackstone', 'Blackstone', TexId.Blackstone, 1.5, 1);

for (const [id, key, name, top, side] of [
  [BlockId.CrimsonNylium, 'crimson_nylium', 'Crimson Nylium', TexId.CrimsonNylium, TexId.CrimsonNyliumSide],
  [BlockId.WarpedNylium, 'warped_nylium', 'Warped Nylium', TexId.WarpedNylium, TexId.WarpedNyliumSide],
] as const) {
  def({
    id, key, name,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 0.4, blastResistance: 0.4,
    tool: ToolType.Hoe, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
    sound: 'grass', tint: 'none', textures: topBottomSide(top, TexId.Netherrack, side),
  });
}

for (const [id, key, name, tex, sound] of [
  [BlockId.CrimsonWartBlock, 'crimson_wart_block', 'Nether Wart Block', TexId.CrimsonWartBlock, 'leaves'],
  [BlockId.WarpedWartBlock, 'warped_wart_block', 'Warped Wart Block', TexId.WarpedWartBlock, 'leaves'],
] as const) {
  def({
    id, key, name,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 1.0, blastResistance: 1.0,
    tool: ToolType.Hoe, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
    sound, tint: 'none', textures: cubeTex(tex),
  });
}

for (const [id, key, name, tex] of [
  [BlockId.CrimsonStem, 'crimson_stem', 'Crimson Stem', TexId.CrimsonStem],
  [BlockId.WarpedStem, 'warped_stem', 'Warped Stem', TexId.WarpedStem],
] as const) {
  def({
    id, name, key,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 2.0, blastResistance: 2.0,
    tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
    sound: 'wood', tint: 'none', textures: topBottomSide(
      id === BlockId.CrimsonStem ? TexId.CrimsonStemTop : TexId.WarpedStemTop,
      tex,
      tex
    ),
  });
}

for (const [id, key, name, tex] of [
  [BlockId.CrimsonPlanks, 'crimson_planks', 'Crimson Planks', TexId.CrimsonPlanks],
  [BlockId.WarpedPlanks, 'warped_planks', 'Warped Planks', TexId.WarpedPlanks],
] as const) {
  def({
    id, key, name,
    shape: RenderShape.Cube, pass: RenderPass.Opaque,
    isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
    hardness: 2.0, blastResistance: 3.0,
    tool: ToolType.Axe, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 15, flammable: false, gravity: false,
    sound: 'wood', tint: 'none', textures: cubeTex(tex),
  });
}

def({
  id: BlockId.MagmaBlock, name: 'Magma Block', key: 'magma_block',
  shape: RenderShape.Cube, pass: RenderPass.Opaque,
  isSolid: true, isOpaque: true, isFullCube: true, isReplaceable: false,
  hardness: 0.5, blastResistance: 0.5,
  tool: ToolType.Pickaxe, harvestLevel: 0, requiresCorrectTool: true,
  lightEmission: 3, lightOpacity: 15, flammable: false, gravity: false,
  sound: 'stone', tint: 'none', textures: topBottomSide(TexId.MagmaTop, TexId.MagmaBottom, TexId.MagmaBlock),
});

for (const [id, key, name, tex] of [
  [BlockId.CrimsonFungus, 'crimson_fungus', 'Crimson Fungus', TexId.CrimsonFungus],
  [BlockId.WarpedFungus, 'warped_fungus', 'Warped Fungus', TexId.WarpedFungus],
  [BlockId.NetherSprouts, 'nether_sprouts', 'Nether Sprouts', TexId.NetherSprouts],
] as const) {
  def({
    id, name, key,
    shape: RenderShape.Cross, pass: RenderPass.Cutout,
    isSolid: false, isOpaque: false, isFullCube: false, isReplaceable: true,
    hardness: 0, blastResistance: 0,
    tool: ToolType.None, harvestLevel: 0, requiresCorrectTool: false,
    lightEmission: 0, lightOpacity: 0, flammable: false, gravity: false,
    sound: 'grass', tint: 'none', textures: cubeTex(tex),
  });
}

export const ALL_BLOCKS: readonly BlockDef[] = BLOCK_DEFS.filter(Boolean);

const KEY_TO_BLOCK = new Map<string, BlockId>();
for (const b of ALL_BLOCKS) {
  KEY_TO_BLOCK.set(b.key, b.id);
}

export function getBlockDef(id: number): BlockDef {
  return BLOCK_DEFS[id] ?? BLOCK_DEFS[BlockId.Air];
}

export function getBlockIdByKey(key: string): BlockId | undefined {
  return KEY_TO_BLOCK.get(key);
}

export function isFluidBlock(id: number): boolean {
  return id === BlockId.Water || id === BlockId.Lava;
}

export function isLeavesBlock(id: number): boolean {
  return (
    id === BlockId.OakLeaves ||
    id === BlockId.BirchLeaves ||
    id === BlockId.SpruceLeaves ||
    id === BlockId.JungleLeaves ||
    id === BlockId.AcaciaLeaves
  );
}

export function isLogBlock(id: number): boolean {
  return (
    id === BlockId.OakLog ||
    id === BlockId.BirchLog ||
    id === BlockId.SpruceLog ||
    id === BlockId.JungleLog ||
    id === BlockId.AcaciaLog ||
    id === BlockId.CrimsonStem ||
    id === BlockId.WarpedStem
  );
}

export function isSaplingBlock(id: number): boolean {
  return (
    id === BlockId.OakSapling ||
    id === BlockId.BirchSapling ||
    id === BlockId.SpruceSapling ||
    id === BlockId.JungleSapling ||
    id === BlockId.AcaciaSapling
  );
}

export function isPlantBlock(id: number): boolean {
  return (
    id === BlockId.TallGrass ||
    id === BlockId.Fern ||
    id === BlockId.DeadBush ||
    id === BlockId.Dandelion ||
    id === BlockId.Poppy ||
    id === BlockId.BlueOrchid ||
    id === BlockId.OxeyeDaisy ||
    id === BlockId.MushroomRed ||
    id === BlockId.MushroomBrown ||
    id === BlockId.CrimsonFungus ||
    id === BlockId.WarpedFungus ||
    id === BlockId.NetherSprouts ||
    isSaplingBlock(id)
  );
}

/**
 * Meta encoding conventions:
 * - Log: bits 0..1 = axis (0=Y, 1=X, 2=Z)
 * - Slab: bit 0 = top(1)/bottom(0), bit 1 = double(1)
 * - Stairs: bits 0..1 = facing (0=N,1=E,2=S,3=W), bit 2 = top(1)/bottom(0)
 * - Torch: bits 0..2 = attach (0=floor, 1=N, 2=E, 3=S, 4=W) -> offset direction
 * - Door: bits 0..1 = facing (0..3), bit 2 = open(1), bit 3 = upper(1)
 * - Trapdoor: bits 0..1 = facing, bit 2 = open(1), bit 3 = top(1)
 * - FenceGate: bits 0..1 = facing, bit 2 = open(1)
 * - Furnace / Chest / Bed / Ladder / Lever / Button: bits 0..1 = facing, bit 2 = active/head
 * - Fluid: bits 0..2 = level (0 = source, 1..7 = flowing distance), bit 3 = falling(1)
 * - Wheat: bits 0..2 = age (0..7)
 * - Farmland: bit 0 = wet(1)
 * - SnowLayer: bits 0..2 = layers-1 (0..7)
 * - RedstoneDust: bits 0..3 = signal power (0..15)
 * - Portal: bit 0 = axis (0=X-aligned, 1=Z-aligned)
 */
export function isBlockSolidAt(id: number, meta: number): boolean {
  const d = getBlockDef(id);
  if (!d.isSolid) return false;
  if (d.shape === RenderShape.Door || d.shape === RenderShape.FenceGate) {
    return (meta & 4) === 0; // open = passable!
  }
  return true;
}

export function isBlockFullOpaque(id: number, meta: number): boolean {
  const d = getBlockDef(id);
  if (d.shape === RenderShape.Slab && (meta & 2) !== 0) return true; // double slab
  return d.isOpaque;
}

const FULL_BOX: readonly AABB[] = [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }];
const BOTTOM_SLAB: readonly AABB[] = [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 0.5, maxZ: 1 }];
const TOP_SLAB: readonly AABB[] = [{ minX: 0, minY: 0.5, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }];
const CHEST_BOX: readonly AABB[] = [{ minX: 0.0625, minY: 0, minZ: 0.0625, maxX: 0.9375, maxY: 0.875, maxZ: 0.9375 }];
const BED_BOX: readonly AABB[] = [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 0.5625, maxZ: 1 }];
const CACTUS_BOX: readonly AABB[] = [{ minX: 0.0625, minY: 0, minZ: 0.0625, maxX: 0.9375, maxY: 1, maxZ: 0.9375 }];
const LILYPAD_BOX: readonly AABB[] = [{ minX: 0.0625, minY: 0, minZ: 0.0625, maxX: 0.9375, maxY: 0.09375, maxZ: 0.9375 }];
const LANTERN_BOX: readonly AABB[] = [{ minX: 0.3125, minY: 0, minZ: 0.3125, maxX: 0.6875, maxY: 0.5625, maxZ: 0.6875 }];
const FENCE_BOX: readonly AABB[] = [{ minX: 0.375, minY: 0, minZ: 0.375, maxX: 0.625, maxY: 1.5, maxZ: 0.625 }];
const FENCE_SELECT_BOX: readonly AABB[] = [{ minX: 0.375, minY: 0, minZ: 0.375, maxX: 0.625, maxY: 1.0, maxZ: 0.625 }];
const COLLISION_BOX_CACHE = new Map<number, readonly AABB[]>();
const SELECTION_BOX_CACHE = new Map<number, readonly AABB[]>();

function boxCacheKey(id: number, meta: number): number {
  return (id << 8) | (meta & 0xff);
}

export function getBlockCollisionBoxes(id: number, meta: number): readonly AABB[] {
  const key = boxCacheKey(id, meta);
  const cached = COLLISION_BOX_CACHE.get(key);
  if (cached) return cached;
  const boxes = computeBlockCollisionBoxes(id, meta);
  COLLISION_BOX_CACHE.set(key, boxes);
  return boxes;
}

function computeBlockCollisionBoxes(id: number, meta: number): readonly AABB[] {
  const d = getBlockDef(id);
  if (d.shape === RenderShape.Button) {
    const height = (meta & 4) !== 0 ? 0.0625 : 0.125;
    const facing = meta & 3;
    if (facing === 1) return [{ minX: 0.375, minY: 0.375, minZ: 0.875, maxX: 0.625, maxY: 0.625, maxZ: 1 }];
    if (facing === 2) return [{ minX: 0, minY: 0.375, minZ: 0.375, maxX: 0.125, maxY: 0.625, maxZ: 0.625 }];
    if (facing === 3) return [{ minX: 0.375, minY: 0.375, minZ: 0, maxX: 0.625, maxY: 0.625, maxZ: 0.125 }];
    if (facing === 0 && (meta & 8) !== 0) {
      return [{ minX: 0.375, minY: 0.875, minZ: 0.375, maxX: 0.625, maxY: 1, maxZ: 0.625 }];
    }
    return [{ minX: 0.375, minY: 0, minZ: 0.375, maxX: 0.625, maxY: height, maxZ: 0.625 }];
  }
  if (d.shape === RenderShape.Lever) {
    const facing = meta & 7;
    if (facing === 1) return [{ minX: 0.375, minY: 0.35, minZ: 0.75, maxX: 0.625, maxY: 0.8, maxZ: 1 }];
    if (facing === 2) return [{ minX: 0, minY: 0.35, minZ: 0.375, maxX: 0.25, maxY: 0.8, maxZ: 0.625 }];
    if (facing === 3) return [{ minX: 0.375, minY: 0.35, minZ: 0, maxX: 0.625, maxY: 0.8, maxZ: 0.25 }];
    if (facing === 4) return [{ minX: 0.75, minY: 0.35, minZ: 0.375, maxX: 1, maxY: 0.8, maxZ: 0.625 }];
    if (facing === 5) return [{ minX: 0.375, minY: 0.875, minZ: 0.375, maxX: 0.625, maxY: 1, maxZ: 0.625 }];
    return [{ minX: 0.25, minY: 0, minZ: 0.25, maxX: 0.75, maxY: 0.35, maxZ: 0.75 }];
  }
  if (!isBlockSolidAt(id, meta)) {
    if (id === BlockId.SnowLayer && (meta & 7) >= 4) {
      return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: ((meta & 7) + 1) * 0.125, maxZ: 1 }];
    }
    return [];
  }
  switch (d.shape) {
    case RenderShape.Slab:
      if (meta & 2) return FULL_BOX;
      return (meta & 1) ? TOP_SLAB : BOTTOM_SLAB;
    case RenderShape.Stairs: {
      const top = (meta & 4) !== 0;
      const facing = meta & 3; // 0=N(-Z), 1=E(+X), 2=S(+Z), 3=W(-X)
      const base = top ? TOP_SLAB[0] : BOTTOM_SLAB[0];
      const y0 = top ? 0 : 0.5;
      const y1 = top ? 0.5 : 1.0;
      let step: AABB;
      if (facing === 0) step = { minX: 0, minY: y0, minZ: 0, maxX: 1, maxY: y1, maxZ: 0.5 };
      else if (facing === 1) step = { minX: 0.5, minY: y0, minZ: 0, maxX: 1, maxY: y1, maxZ: 1 };
      else if (facing === 2) step = { minX: 0, minY: y0, minZ: 0.5, maxX: 1, maxY: y1, maxZ: 1 };
      else step = { minX: 0, minY: y0, minZ: 0, maxX: 0.5, maxY: y1, maxZ: 1 };
      return [base, step];
    }
    case RenderShape.Fence:
      return FENCE_BOX;
    case RenderShape.FenceGate: {
      const facing = meta & 3;
      if (facing === 0 || facing === 2) {
        return [{ minX: 0, minY: 0, minZ: 0.375, maxX: 1, maxY: 1.5, maxZ: 0.625 }];
      }
      return [{ minX: 0.375, minY: 0, minZ: 0, maxX: 0.625, maxY: 1.5, maxZ: 1 }];
    }
    case RenderShape.Pane:
      return [{ minX: 0.4375, minY: 0, minZ: 0.4375, maxX: 0.5625, maxY: 1, maxZ: 0.5625 }];
    case RenderShape.Door: {
      const facing = meta & 3;
      const t = 0.1875;
      if (facing === 0) return [{ minX: 0, minY: 0, minZ: 1 - t, maxX: 1, maxY: 1, maxZ: 1 }];
      if (facing === 1) return [{ minX: 0, minY: 0, minZ: 0, maxX: t, maxY: 1, maxZ: 1 }];
      if (facing === 2) return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: t }];
      return [{ minX: 1 - t, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }];
    }
    case RenderShape.Trapdoor: {
      const open = (meta & 4) !== 0;
      const top = (meta & 8) !== 0;
      if (!open) {
        return top
          ? [{ minX: 0, minY: 0.8125, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }]
          : [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 0.1875, maxZ: 1 }];
      }
      const facing = meta & 3;
      if (facing === 0) return [{ minX: 0, minY: 0, minZ: 0.8125, maxX: 1, maxY: 1, maxZ: 1 }];
      if (facing === 1) return [{ minX: 0, minY: 0, minZ: 0, maxX: 0.1875, maxY: 1, maxZ: 1 }];
      if (facing === 2) return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 0.1875 }];
      return [{ minX: 0.8125, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }];
    }
    case RenderShape.Chest:
      return CHEST_BOX;
    case RenderShape.Bed:
      return BED_BOX;
    case RenderShape.Cactus:
      return CACTUS_BOX;
    case RenderShape.LilyPad:
      return LILYPAD_BOX;
    case RenderShape.Lantern:
      return LANTERN_BOX;
    default:
      return FULL_BOX;
  }
}

export function getBlockSelectionBoxes(id: number, meta: number): readonly AABB[] {
  const key = boxCacheKey(id, meta);
  const cached = SELECTION_BOX_CACHE.get(key);
  if (cached) return cached;
  const boxes = computeBlockSelectionBoxes(id, meta);
  SELECTION_BOX_CACHE.set(key, boxes);
  return boxes;
}

function computeBlockSelectionBoxes(id: number, meta: number): readonly AABB[] {
  const d = getBlockDef(id);
  if (id === BlockId.Air || d.shape === RenderShape.Fluid) return [];
  switch (d.shape) {
    case RenderShape.Slab:
    case RenderShape.Stairs:
    case RenderShape.Chest:
    case RenderShape.Bed:
    case RenderShape.Cactus:
    case RenderShape.LilyPad:
    case RenderShape.Lantern:
    case RenderShape.Trapdoor:
    case RenderShape.Button:
    case RenderShape.Lever:
      return getBlockCollisionBoxes(id, meta);
    case RenderShape.Fence:
      return FENCE_SELECT_BOX;
    case RenderShape.FenceGate: {
      const facing = meta & 3;
      return (facing === 0 || facing === 2)
        ? [{ minX: 0, minY: 0, minZ: 0.375, maxX: 1, maxY: 1, maxZ: 0.625 }]
        : [{ minX: 0.375, minY: 0, minZ: 0, maxX: 0.625, maxY: 1, maxZ: 1 }];
    }
    case RenderShape.Door: {
      const open = (meta & 4) !== 0;
      const facing = open ? ((meta & 3) + 1) & 3 : (meta & 3);
      const t = 0.1875;
      if (facing === 0) return [{ minX: 0, minY: 0, minZ: 1 - t, maxX: 1, maxY: 1, maxZ: 1 }];
      if (facing === 1) return [{ minX: 0, minY: 0, minZ: 0, maxX: t, maxY: 1, maxZ: 1 }];
      if (facing === 2) return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: t }];
      return [{ minX: 1 - t, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }];
    }
    case RenderShape.Torch: {
      const attach = meta & 7;
      if (attach === 1) return [{ minX: 0.35, minY: 0.2, minZ: 0.65, maxX: 0.65, maxY: 0.85, maxZ: 1 }];
      if (attach === 2) return [{ minX: 0, minY: 0.2, minZ: 0.35, maxX: 0.35, maxY: 0.85, maxZ: 0.65 }];
      if (attach === 3) return [{ minX: 0.35, minY: 0.2, minZ: 0, maxX: 0.65, maxY: 0.85, maxZ: 0.35 }];
      if (attach === 4) return [{ minX: 0.65, minY: 0.2, minZ: 0.35, maxX: 1, maxY: 0.85, maxZ: 0.65 }];
      return [{ minX: 0.4, minY: 0, minZ: 0.4, maxX: 0.6, maxY: 0.625, maxZ: 0.6 }];
    }
    case RenderShape.Cross:
      return [{ minX: 0.1, minY: 0, minZ: 0.1, maxX: 0.9, maxY: 0.8, maxZ: 0.9 }];
    case RenderShape.Crop:
      return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 0.5, maxZ: 1 }];
    case RenderShape.SnowLayer:
      return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: ((meta & 7) + 1) * 0.125, maxZ: 1 }];
    case RenderShape.RedstoneDust:
    case RenderShape.Rail:
      return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 0.0625, maxZ: 1 }];
    case RenderShape.PressurePlate:
      return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: (meta & 4) !== 0 ? 0.0625 : 0.125, maxZ: 1 }];
    case RenderShape.Ladder: {
      const f = meta & 3;
      if (f === 0) return [{ minX: 0, minY: 0, minZ: 0.85, maxX: 1, maxY: 1, maxZ: 1 }];
      if (f === 1) return [{ minX: 0, minY: 0, minZ: 0, maxX: 0.15, maxY: 1, maxZ: 1 }];
      if (f === 2) return [{ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 0.15 }];
      return [{ minX: 0.85, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }];
    }
    default:
      return FULL_BOX;
  }
}
