import { BlockId, RenderShape, getBlockDef, isLeavesBlock, isLogBlock, isPlantBlock, isSaplingBlock } from '../registry/blocks';
import { ItemId, ItemStack, getBlockDrops } from '../registry/items';
import { CHUNK_H, DimensionId } from '../world/Chunk';

export interface MechanicsWorld {
  dimension: DimensionId;
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
  getSkyLight(wx: number, wy: number, wz: number): number;
  setBlock(wx: number, wy: number, wz: number, id: number, meta?: number): void;
  setMeta(wx: number, wy: number, wz: number, meta: number): void;
  scheduleBlockTick(wx: number, wy: number, wz: number, delayTicks: number, kind: string): void;
  spawnDroppedItem(x: number, y: number, z: number, stack: ItemStack): void;
  spawnFallingBlock(wx: number, wy: number, wz: number, blockId: number, meta: number): void;
  spawnPrimedTnt(wx: number, wy: number, wz: number, fuse?: number): void;
}

const H_DIRS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const REDSTONE_DIRECTIONS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const REDSTONE_DUST_DIRECTIONS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
  [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1],
  [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1],
];

function redstoneSourcePower(world: MechanicsWorld, x: number, y: number, z: number): number {
  const id = world.getBlock(x, y, z);
  const meta = world.getMeta(x, y, z);
  if (id === BlockId.RedstoneBlock || (id === BlockId.RedstoneTorch && (meta & 8) === 0)) return 15;
  if (
    (id === BlockId.Lever ||
      id === BlockId.StoneButton ||
      id === BlockId.OakPressurePlate ||
      id === BlockId.StonePressurePlate) &&
    (meta & 4) !== 0
  ) {
    return 15;
  }
  return 0;
}

function solidRedstonePower(
  world: MechanicsWorld,
  x: number,
  y: number,
  z: number,
  excludedTorch?: [number, number, number]
): number {
  if (!getBlockDef(world.getBlock(x, y, z)).isSolid) return 0;
  for (const [dx, dy, dz] of REDSTONE_DIRECTIONS) {
    const nx = x + dx;
    const ny = y + dy;
    const nz = z + dz;
    if (excludedTorch && nx === excludedTorch[0] && ny === excludedTorch[1] && nz === excludedTorch[2]) continue;
    if (redstoneSourcePower(world, nx, ny, nz) > 0) return 15;
    if (world.getBlock(nx, ny, nz) === BlockId.RedstoneDust && (world.getMeta(nx, ny, nz) & 15) > 0) return 15;
  }
  return 0;
}

export function isRedstonePoweredAt(
  world: MechanicsWorld,
  x: number,
  y: number,
  z: number,
  excludedTorch?: [number, number, number]
): boolean {
  for (const [dx, dy, dz] of REDSTONE_DIRECTIONS) {
    const nx = x + dx;
    const ny = y + dy;
    const nz = z + dz;
    if (excludedTorch && nx === excludedTorch[0] && ny === excludedTorch[1] && nz === excludedTorch[2]) continue;
    if (redstoneSourcePower(world, nx, ny, nz) > 0) return true;
    if (world.getBlock(nx, ny, nz) === BlockId.RedstoneDust && (world.getMeta(nx, ny, nz) & 15) > 0) return true;
    if (solidRedstonePower(world, nx, ny, nz, excludedTorch) > 0) return true;
  }
  return false;
}

function isFluidPassable(id: number): boolean {
  if (id === BlockId.Air) return true;
  const def = getBlockDef(id);
  return (
    !def.isSolid &&
    id !== BlockId.Water &&
    id !== BlockId.Lava &&
    id !== BlockId.NetherPortal &&
    id !== BlockId.Ladder &&
    id !== BlockId.Vines
  );
}

function fluidDropDistance(world: MechanicsWorld, startX: number, y: number, startZ: number, fluidId: number): number {
  const queue: Array<{ x: number; z: number; distance: number }> = [{ x: startX, z: startZ, distance: 0 }];
  const visited = new Set<string>([`${startX},${startZ}`]);
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const below = world.getBlock(current.x, y - 1, current.z);
    if (
      isFluidPassable(below) ||
      (below === fluidId && (world.getMeta(current.x, y - 1, current.z) & 8) !== 0)
    ) {
      return current.distance;
    }
    if (current.distance >= 4) continue;
    for (const [dx, dz] of H_DIRS) {
      const x = current.x + dx;
      const z = current.z + dz;
      const key = `${x},${z}`;
      if (visited.has(key)) continue;
      const blockId = world.getBlock(x, y, z);
      if (!isFluidPassable(blockId) && blockId !== fluidId) continue;
      visited.add(key);
      queue.push({ x, z, distance: current.distance + 1 });
    }
  }
  return Infinity;
}

export function tickFluidAt(world: MechanicsWorld, wx: number, wy: number, wz: number): void {
  const id = world.getBlock(wx, wy, wz);
  if (id !== BlockId.Water && id !== BlockId.Lava) return;

  const isWater = id === BlockId.Water;
  const otherFluid = isWater ? BlockId.Lava : BlockId.Water;
  const maxSpread = isWater ? 7 : world.dimension === 'nether' ? 7 : 3;
  const flowDelay = isWater ? 4 : world.dimension === 'nether' ? 6 : 16;

  const meta = world.getMeta(wx, wy, wz);
  const curLevel = meta & 7;
  const isFalling = (meta & 8) !== 0;

  // Check fluid mixing with neighbors
  for (const [dx, dz] of H_DIRS) {
    const nx = wx + dx, nz = wz + dz;
    if (world.getBlock(nx, wy, nz) === otherFluid) {
      if (!isWater) {
        if (curLevel === 0 && !isFalling) {
          world.setBlock(wx, wy, wz, BlockId.Obsidian, 0);
        } else {
          world.setBlock(wx, wy, wz, BlockId.Cobblestone, 0);
        }
        return;
      } else {
        const nMeta = world.getMeta(nx, wy, nz);
        if ((nMeta & 7) === 0 && (nMeta & 8) === 0) {
          world.setBlock(nx, wy, nz, BlockId.Obsidian, 0);
        } else {
          world.setBlock(nx, wy, nz, BlockId.Cobblestone, 0);
        }
      }
    }
  }

  // Re-evaluate non-source fluid level from neighbors & above
  if (curLevel > 0 || isFalling) {
    const above = world.getBlock(wx, wy + 1, wz);
    let expectedLevel = 99;
    let expectedFalling = false;

    if (above === id) {
      expectedLevel = 0;
      expectedFalling = true;
    } else {
      let minNeighbor = 99;
      let adjacentSources = 0;
      for (const [dx, dz] of H_DIRS) {
        if (world.getBlock(wx + dx, wy, wz + dz) === id) {
          const nMeta = world.getMeta(wx + dx, wy, wz + dz);
          const nLvl = nMeta & 7;
          if (nLvl === 0 && (nMeta & 8) === 0) adjacentSources++;
          if (nLvl < minNeighbor) minNeighbor = nLvl;
        }
      }
      // Classic 2x2 infinite water source rule
      const below = world.getBlock(wx, wy - 1, wz);
      const belowMeta = world.getMeta(wx, wy - 1, wz);
      if (
        isWater &&
        adjacentSources >= 2 &&
        (getBlockDef(below).isSolid ||
          (below === BlockId.Water && (belowMeta & 7) === 0 && (belowMeta & 8) === 0))
      ) {
        world.setBlock(wx, wy, wz, BlockId.Water, 0);
        return;
      }
      if (minNeighbor < maxSpread) {
        expectedLevel = minNeighbor + 1;
      }
    }

    if (expectedLevel > maxSpread) {
      world.setBlock(wx, wy, wz, BlockId.Air, 0);
      for (const [dx, dz] of H_DIRS) {
        if (world.getBlock(wx + dx, wy, wz + dz) === id) {
          world.scheduleBlockTick(wx + dx, wy, wz + dz, flowDelay, 'fluid');
        }
      }
      if (world.getBlock(wx, wy - 1, wz) === id) {
        world.scheduleBlockTick(wx, wy - 1, wz, flowDelay, 'fluid');
      }
      return;
    }

    const newMeta = (expectedLevel & 7) | (expectedFalling ? 8 : 0);
    if (newMeta !== meta) {
      world.setMeta(wx, wy, wz, newMeta);
      world.scheduleBlockTick(wx, wy, wz, flowDelay, 'fluid');
      return;
    }
  }

  // Flow downward first
  if (wy > 0) {
    const below = world.getBlock(wx, wy - 1, wz);
    if (below === otherFluid) {
      const belowMeta = world.getMeta(wx, wy - 1, wz);
      const replacement = isWater
        ? (belowMeta & 7) === 0 && (belowMeta & 8) === 0 ? BlockId.Obsidian : BlockId.Cobblestone
        : BlockId.Stone;
      world.setBlock(wx, wy - 1, wz, replacement, 0);
      return;
    }
    if (isFluidPassable(below)) {
      if (below !== BlockId.Air) {
        for (const d of getBlockDrops(below, world.getMeta(wx, wy - 1, wz), 0, Math.random)) {
          world.spawnDroppedItem(wx + 0.5, wy - 0.5, wz + 0.5, d);
        }
      }
      world.setBlock(wx, wy - 1, wz, id, 8);
      world.scheduleBlockTick(wx, wy - 1, wz, flowDelay, 'fluid');
      return;
    }
    if (below === id && (world.getMeta(wx, wy - 1, wz) & 8) !== 0) return;
  }

  const effLevel = isFalling ? 0 : curLevel;
  if (effLevel < maxSpread) {
    const nextLvl = effLevel + 1;
    const dropDistances = H_DIRS.map(([dx, dz]) => {
      const blockId = world.getBlock(wx + dx, wy, wz + dz);
      if (!isFluidPassable(blockId) && blockId !== id) return Infinity;
      return fluidDropDistance(world, wx + dx, wy, wz + dz, id);
    });
    const nearestDrop = Math.min(...dropDistances);
    for (let direction = 0; direction < H_DIRS.length; direction++) {
      if (nearestDrop < Infinity && dropDistances[direction] !== nearestDrop) continue;
      const [dx, dz] = H_DIRS[direction];
      const nx = wx + dx, nz = wz + dz;
      const nb = world.getBlock(nx, wy, nz);
      if (nb === otherFluid) {
        const nMeta = world.getMeta(nx, wy, nz);
        const replacement = isWater
          ? (nMeta & 7) === 0 && (nMeta & 8) === 0 ? BlockId.Obsidian : BlockId.Cobblestone
          : BlockId.Stone;
        world.setBlock(nx, wy, nz, replacement, 0);
      } else if (isFluidPassable(nb)) {
        if (nb !== BlockId.Air) {
          for (const d of getBlockDrops(nb, world.getMeta(nx, wy, nz), 0, Math.random)) {
            world.spawnDroppedItem(nx + 0.5, wy + 0.3, nz + 0.5, d);
          }
        }
        world.setBlock(nx, wy, nz, id, nextLvl);
        world.scheduleBlockTick(nx, wy, nz, flowDelay, 'fluid');
      } else if (nb === id && (world.getMeta(nx, wy, nz) & 7) > nextLvl && (world.getMeta(nx, wy, nz) & 8) === 0) {
        world.setMeta(nx, wy, nz, nextLvl);
        world.scheduleBlockTick(nx, wy, nz, flowDelay, 'fluid');
      }
    }
  }
}

export function checkFallingBlock(world: MechanicsWorld, wx: number, wy: number, wz: number): void {
  if (wy <= 1) return;
  const id = world.getBlock(wx, wy, wz);
  if (!getBlockDef(id).gravity) return;
  const below = world.getBlock(wx, wy - 1, wz);
  if (below === BlockId.Air || below === BlockId.Water || below === BlockId.Lava || below === BlockId.Fire) {
    const meta = world.getMeta(wx, wy, wz);
    world.setBlock(wx, wy, wz, BlockId.Air, 0);
    world.spawnFallingBlock(wx, wy, wz, id, meta);
  }
}

export function growTree(world: MechanicsWorld, wx: number, wy: number, wz: number, saplingId: number): boolean {
  if (wy + 8 >= CHUNK_H) return false;
  let logId = BlockId.OakLog;
  let leafId = BlockId.OakLeaves;
  let trunkH = 4 + Math.floor(Math.random() * 3);

  if (saplingId === BlockId.BirchSapling) {
    logId = BlockId.BirchLog;
    leafId = BlockId.BirchLeaves;
    trunkH = 5 + Math.floor(Math.random() * 2);
  } else if (saplingId === BlockId.SpruceSapling) {
    logId = BlockId.SpruceLog;
    leafId = BlockId.SpruceLeaves;
    trunkH = 6 + Math.floor(Math.random() * 3);
  } else if (saplingId === BlockId.JungleSapling) {
    logId = BlockId.JungleLog;
    leafId = BlockId.JungleLeaves;
    trunkH = 7 + Math.floor(Math.random() * 4);
  } else if (saplingId === BlockId.AcaciaSapling) {
    logId = BlockId.AcaciaLog;
    leafId = BlockId.AcaciaLeaves;
  }

  for (let dy = 1; dy <= trunkH; dy++) {
    const cur = world.getBlock(wx, wy + dy, wz);
    if (cur !== BlockId.Air && !isLeavesBlock(cur)) return false;
  }

  world.setBlock(wx, wy, wz, logId, 0);
  for (let y = 1; y < trunkH; y++) {
    world.setBlock(wx, wy + y, wz, logId, 0);
  }
  for (let dy = -2; dy <= 1; dy++) {
    const rad = dy >= 0 ? 1 : 2;
    for (let dx = -rad; dx <= rad; dx++) {
      for (let dz = -rad; dz <= rad; dz++) {
        if (Math.abs(dx) === rad && Math.abs(dz) === rad && (dy === 1 || Math.random() < 0.4)) continue;
        const bx = wx + dx, by = wy + trunkH + dy, bz = wz + dz;
        if (world.getBlock(bx, by, bz) === BlockId.Air) {
          world.setBlock(bx, by, bz, leafId, 0);
        }
      }
    }
  }
  return true;
}

export function performRandomBlockTick(world: MechanicsWorld, wx: number, wy: number, wz: number): void {
  const id = world.getBlock(wx, wy, wz);
  if (id === BlockId.Air) return;

  if (id === BlockId.GrassBlock) {
    const above = world.getBlock(wx, wy + 1, wz);
    if (getBlockDef(above).lightOpacity >= 15) {
      world.setBlock(wx, wy, wz, BlockId.Dirt, 0);
      return;
    }
    if (world.getSkyLight(wx, wy + 1, wz) >= 9) {
      const tx = wx + Math.floor(Math.random() * 3) - 1;
      const ty = wy + Math.floor(Math.random() * 5) - 3;
      const tz = wz + Math.floor(Math.random() * 3) - 1;
      if (
        world.getBlock(tx, ty, tz) === BlockId.Dirt &&
        getBlockDef(world.getBlock(tx, ty + 1, tz)).lightOpacity < 15 &&
        world.getSkyLight(tx, ty + 1, tz) >= 4
      ) {
        world.setBlock(tx, ty, tz, BlockId.GrassBlock, 0);
      }
    }
  } else if (id === BlockId.Farmland) {
    let hydrated = false;
    for (let dz = -4; dz <= 4 && !hydrated; dz++) {
      for (let dx = -4; dx <= 4 && !hydrated; dx++) {
        for (let dy = 0; dy <= 1; dy++) {
          if (world.getBlock(wx + dx, wy + dy, wz + dz) === BlockId.Water) {
            hydrated = true;
            break;
          }
        }
      }
    }
    const meta = world.getMeta(wx, wy, wz);
    if (hydrated && meta === 0) world.setMeta(wx, wy, wz, 1);
    else if (!hydrated && meta === 1 && world.getBlock(wx, wy + 1, wz) !== BlockId.Wheat) {
      world.setMeta(wx, wy, wz, 0);
    }
  } else if (id === BlockId.Wheat) {
    const age = world.getMeta(wx, wy, wz) & 7;
    if (age < 7) {
      const wet = world.getBlock(wx, wy - 1, wz) === BlockId.Farmland && (world.getMeta(wx, wy - 1, wz) & 1) !== 0;
      if (Math.random() < (wet ? 0.55 : 0.25)) {
        world.setMeta(wx, wy, wz, age + 1);
      }
    }
  } else if (isSaplingBlock(id)) {
    if (world.getSkyLight(wx, wy, wz) >= 9 && Math.random() < 0.22) {
      growTree(world, wx, wy, wz, id);
    }
  } else if (isLeavesBlock(id)) {
    // Check if any log is within 4 blocks
    let hasLog = false;
    for (let dy = -4; dy <= 4 && !hasLog; dy++) {
      for (let dz = -4; dz <= 4 && !hasLog; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          if (isLogBlock(world.getBlock(wx + dx, wy + dy, wz + dz))) {
            hasLog = true;
            break;
          }
        }
      }
    }
    if (!hasLog && Math.random() < 0.35) {
      for (const d of getBlockDrops(id, 0, 0, Math.random)) {
        world.spawnDroppedItem(wx + 0.5, wy + 0.5, wz + 0.5, d);
      }
      world.setBlock(wx, wy, wz, BlockId.Air, 0);
    }
  } else if (id === BlockId.Fire) {
    const below = world.getBlock(wx, wy - 1, wz);
    if (below !== BlockId.Netherrack && Math.random() < 0.3) {
      world.setBlock(wx, wy, wz, BlockId.Air, 0);
    }
  } else if (id === BlockId.SugarCane) {
    if (world.getBlock(wx, wy + 1, wz) === BlockId.Air) {
      let height = 1;
      while (world.getBlock(wx, wy - height, wz) === BlockId.SugarCane) height++;
      if (height < 3 && Math.random() < 0.35) {
        world.setBlock(wx, wy + 1, wz, BlockId.SugarCane, 0);
      }
    }
  }
}

/**
 * Redstone network power propagation from nearby components.
 */
export function redstoneTorchSupport(x: number, y: number, z: number, meta: number): [number, number, number] {
  const attach = meta & 7;
  if (attach === 1) return [x, y, z + 1];
  if (attach === 2) return [x - 1, y, z];
  if (attach === 3) return [x, y, z - 1];
  if (attach === 4) return [x + 1, y, z];
  return [x, y - 1, z];
}

export function updateRedstoneAround(world: MechanicsWorld, ox: number, oy: number, oz: number, depth = 0): void {
  if (depth > 16) return;
  const visited = new Set<string>();
  const dustQueue: Array<[number, number, number]> = [];
  const checkBlocks = new Set<string>();
  const collectQueue: Array<[number, number, number]> = [];

  for (let dy = -1; dy <= 1; dy++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = ox + dx;
        const y = oy + dy;
        const z = oz + dz;
        checkBlocks.add(`${x},${y},${z}`);
        if (world.getBlock(x, y, z) === BlockId.RedstoneDust) collectQueue.push([x, y, z]);
      }
    }
  }

  let collectHead = 0;
  while (collectHead < collectQueue.length) {
    const [x, y, z] = collectQueue[collectHead++];
    const key = `${x},${y},${z}`;
    if (visited.has(key) || world.getBlock(x, y, z) !== BlockId.RedstoneDust) continue;
    visited.add(key);
    world.setMeta(x, y, z, 0);
    dustQueue.push([x, y, z]);
    for (const [dx, dy, dz] of REDSTONE_DUST_DIRECTIONS) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      checkBlocks.add(`${nx},${ny},${nz}`);
      if (dy === 1) {
        if (getBlockDef(world.getBlock(x, y + 1, z)).isSolid) continue;
        if (!getBlockDef(world.getBlock(nx, ny - 1, nz)).isSolid) continue;
      }
      if (world.getBlock(nx, ny, nz) === BlockId.RedstoneDust) collectQueue.push([nx, ny, nz]);
    }
  }

  const propagationQueue: Array<[number, number, number, number]> = [];
  const poweredDust = dustQueue.filter(([x, y, z]) => isRedstonePoweredAt(world, x, y, z));
  for (const [x, y, z] of poweredDust) {
    world.setMeta(x, y, z, 15);
    propagationQueue.push([x, y, z, 15]);
  }

  let propagationHead = 0;
  while (propagationHead < propagationQueue.length) {
    const [x, y, z, power] = propagationQueue[propagationHead++];
    if (power <= 1) continue;
    const nextPower = power - 1;
    for (const [dx, dy, dz] of REDSTONE_DUST_DIRECTIONS) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      checkBlocks.add(`${nx},${ny},${nz}`);
      if (dy === 1) {
        if (getBlockDef(world.getBlock(x, y + 1, z)).isSolid) continue;
        if (!getBlockDef(world.getBlock(nx, ny - 1, nz)).isSolid) continue;
      }
      if (world.getBlock(nx, ny, nz) !== BlockId.RedstoneDust) continue;
      const currentPower = world.getMeta(nx, ny, nz) & 15;
      if (nextPower <= currentPower) continue;
      world.setMeta(nx, ny, nz, nextPower);
      propagationQueue.push([nx, ny, nz, nextPower]);
    }
  }

  for (const key of checkBlocks) {
    const [x, y, z] = key.split(',').map(Number);
    const id = world.getBlock(x, y, z);
    const powered = isRedstonePoweredAt(world, x, y, z);
    if (id === BlockId.RedstoneLamp && powered) {
      world.setBlock(x, y, z, BlockId.RedstoneLampOn, 0);
    } else if (id === BlockId.RedstoneLampOn && !powered) {
      world.setBlock(x, y, z, BlockId.RedstoneLamp, 0);
    } else if (id === BlockId.Tnt && powered) {
      world.setBlock(x, y, z, BlockId.Air, 0);
      world.spawnPrimedTnt(x, y, z, 80);
    } else if (id === BlockId.RedstoneTorch) {
      const meta = world.getMeta(x, y, z);
      const [supportX, supportY, supportZ] = redstoneTorchSupport(x, y, z, meta);
      const hostPowered = isRedstonePoweredAt(world, supportX, supportY, supportZ, [x, y, z]);
      const isOff = (meta & 8) !== 0;
      if (hostPowered !== isOff) {
        world.scheduleBlockTick(x, y, z, 2, hostPowered ? 'torch_off' : 'torch_on');
      }
    } else if (id === BlockId.OakDoor || id === BlockId.IronDoor) {
      const meta = world.getMeta(x, y, z);
      const otherY = (meta & 8) !== 0 ? y - 1 : y + 1;
      const hasOther = world.getBlock(x, otherY, z) === id;
      const doorPowered = powered || (hasOther && isRedstonePoweredAt(world, x, otherY, z));
      const isOpen = (meta & 4) !== 0;
      if (doorPowered !== isOpen) {
        world.setMeta(x, y, z, doorPowered ? (meta | 4) : (meta & ~4));
        if (hasOther) {
          const otherMeta = world.getMeta(x, otherY, z);
          world.setMeta(x, otherY, z, doorPowered ? (otherMeta | 4) : (otherMeta & ~4));
        }
      }
    } else if (id === BlockId.OakTrapdoor || id === BlockId.IronTrapdoor || id === BlockId.OakFenceGate) {
      const meta = world.getMeta(x, y, z);
      const isOpen = (meta & 4) !== 0;
      if (powered !== isOpen) world.setMeta(x, y, z, powered ? (meta | 4) : (meta & ~4));
    }
  }
}

/**
 * Clears connected NetherPortal blocks when any portal tile or its Obsidian frame breaks.
 */
export function collapseNetherPortal(world: MechanicsWorld, wx: number, wy: number, wz: number): void {
  const queue: Array<[number, number, number]> = [];
  const visited = new Set<string>();
  for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
    const nx = wx + dx, ny = wy + dy, nz = wz + dz;
    if (world.getBlock(nx, ny, nz) === BlockId.NetherPortal) {
      const k = `${nx},${ny},${nz}`;
      if (!visited.has(k)) {
        visited.add(k);
        queue.push([nx, ny, nz]);
      }
    }
  }
  let head = 0;
  while (head < queue.length) {
    const [cx, cy, cz] = queue[head++];
    world.setBlock(cx, cy, cz, BlockId.Air, 0);
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const nx = cx + dx, ny = cy + dy, nz = cz + dz;
      if (world.getBlock(nx, ny, nz) === BlockId.NetherPortal) {
        const k = `${nx},${ny},${nz}`;
        if (!visited.has(k)) {
          visited.add(k);
          queue.push([nx, ny, nz]);
        }
      }
    }
  }
}

/**
 * Drops and removes blocks above/attached to a broken block that lost their support.
 */
export function popUnsupportedBlocksAround(world: MechanicsWorld, wx: number, wy: number, wz: number): void {
  const popAt = (x: number, y: number, z: number) => {
    const id = world.getBlock(x, y, z);
    if (id === BlockId.Air) return;
    const meta = world.getMeta(x, y, z);
    const toolId = id === BlockId.IronDoor ? ItemId.IronPickaxe : 0;
    for (const d of getBlockDrops(id, meta, toolId, Math.random)) {
      world.spawnDroppedItem(x + 0.5, y + 0.4, z + 0.5, d);
    }
    world.setBlock(x, y, z, BlockId.Air, 0);
    if (id === BlockId.RedstoneTorch) {
      updateRedstoneAround(world, x, y, z);
    }
    if (id === BlockId.OakDoor || id === BlockId.IronDoor) {
      if (world.getBlock(x, y + 1, z) === id) {
        world.setBlock(x, y + 1, z, BlockId.Air, 0);
        popUnsupportedBlocksAround(world, x, y + 1, z);
      }
    }
    popUnsupportedBlocksAround(world, x, y, z);
  };

  // Check block directly above
  const aboveId = world.getBlock(wx, wy + 1, wz);
  if (aboveId !== BlockId.Air) {
    const aboveDef = getBlockDef(aboveId);
    const aboveMeta = world.getMeta(wx, wy + 1, wz);
    const needsFloor =
      aboveDef.shape === RenderShape.Crop ||
      aboveDef.shape === RenderShape.Rail ||
      aboveDef.shape === RenderShape.RedstoneDust ||
      aboveDef.shape === RenderShape.PressurePlate ||
      aboveDef.shape === RenderShape.SnowLayer ||
      aboveDef.shape === RenderShape.Door ||
      ((aboveDef.shape === RenderShape.Lever || aboveDef.shape === RenderShape.Button) && (aboveMeta & 7) === 0) ||
      aboveId === BlockId.SugarCane ||
      aboveId === BlockId.Cactus ||
      isPlantBlock(aboveId) ||
      (aboveDef.shape === RenderShape.Torch && (aboveMeta & 7) === 0);

    if (needsFloor) {
      popAt(wx, wy + 1, wz);
    }
  }

  for (const [dx, dz] of H_DIRS) {
    const nx = wx + dx;
    const nz = wz + dz;
    if (world.getBlock(nx, wy, nz) !== BlockId.Cactus) continue;
    const cactusHasCollision = H_DIRS.some(([sideX, sideZ]) => {
      const neighborId = world.getBlock(nx + sideX, wy, nz + sideZ);
      return neighborId !== BlockId.Air && neighborId !== BlockId.Cactus;
    });
    if (cactusHasCollision) popAt(nx, wy, nz);
  }

  // Check wall-mounted torches & ladders on the 4 horizontal faces
  const wallChecks: Array<[number, number, number, number]> = [
    [0, -1, 1, 0],  // north neighbor (-Z) attached to S wall (attach=1 / ladder=0)
    [1, 0, 2, 1],   // east neighbor (+X) attached to W wall (attach=2 / ladder=1)
    [0, 1, 3, 2],   // south neighbor (+Z) attached to N wall (attach=3 / ladder=2)
    [-1, 0, 4, 3],  // west neighbor (-X) attached to E wall (attach=4 / ladder=3)
  ];
  for (const [dx, dz, torchAttach, ladderFacing] of wallChecks) {
    const nx = wx + dx, nz = wz + dz;
    const nb = world.getBlock(nx, wy, nz);
    const nm = world.getMeta(nx, wy, nz);
    const nd = getBlockDef(nb);
    if (nd.shape === RenderShape.Torch && (nm & 7) === torchAttach) {
      popAt(nx, wy, nz);
    } else if (
      (nd.shape === RenderShape.Lever || nd.shape === RenderShape.Button) &&
      (nm & 7) === torchAttach
    ) {
      popAt(nx, wy, nz);
    } else if (nd.shape === RenderShape.Ladder && (nm & 3) === ladderFacing) {
      popAt(nx, wy, nz);
    } else if (nd.shape === RenderShape.Vine && !hasVineSupport(world, nx, wy, nz, nm)) {
      popAt(nx, wy, nz);
    }
  }
}

function hasVineSupport(world: MechanicsWorld, x: number, y: number, z: number, meta: number): boolean {
  if (world.getBlock(x, y + 1, z) === BlockId.Vines) return true;
  const supports: Array<[number, number, number, number]> = [
    [1, 0, 0, 8],
    [-1, 0, 0, 2],
    [0, 0, 1, 1],
    [0, 0, -1, 4],
  ];
  return supports.some(([dx, dy, dz, bit]) =>
    (meta & bit) !== 0 && getBlockDef(world.getBlock(x + dx, y + dy, z + dz)).isSolid
  );
}

/**
 * Attempts to ignite a Nether Portal inside an Obsidian frame around (wx, wy, wz).
 */
export function tryIgniteNetherPortal(world: MechanicsWorld, wx: number, wy: number, wz: number): boolean {
  for (const axis of ['x', 'z'] as const) {
    const dx = axis === 'x' ? 1 : 0;
    const dz = axis === 'z' ? 1 : 0;

    // Scan left to find left obsidian border
    let minOffset = 0;
    while (minOffset > -21 && world.getBlock(wx + dx * (minOffset - 1), wy, wz + dz * (minOffset - 1)) === BlockId.Air) {
      minOffset--;
    }
    if (world.getBlock(wx + dx * (minOffset - 1), wy, wz + dz * (minOffset - 1)) !== BlockId.Obsidian) continue;

    let maxOffset = 0;
    while (maxOffset < 21 && world.getBlock(wx + dx * (maxOffset + 1), wy, wz + dz * (maxOffset + 1)) === BlockId.Air) {
      maxOffset++;
    }
    if (world.getBlock(wx + dx * (maxOffset + 1), wy, wz + dz * (maxOffset + 1)) !== BlockId.Obsidian) continue;

    const innerW = maxOffset - minOffset + 1;
    if (innerW < 2 || innerW > 21) continue;

    let minY = wy;
    while (minY > Math.max(1, wy - 21) && world.getBlock(wx, minY - 1, wz) === BlockId.Air) minY--;
    let maxY = wy;
    while (maxY < Math.min(CHUNK_H - 2, wy + 21) && world.getBlock(wx, maxY + 1, wz) === BlockId.Air) maxY++;

    const innerH = maxY - minY + 1;
    if (innerH < 3 || innerH > 21) continue;

    // Validate complete Obsidian rectangular frame
    let valid = true;
    for (let o = minOffset; o <= maxOffset && valid; o++) {
      if (world.getBlock(wx + dx * o, minY - 1, wz + dz * o) !== BlockId.Obsidian) valid = false;
      if (world.getBlock(wx + dx * o, maxY + 1, wz + dz * o) !== BlockId.Obsidian) valid = false;
      for (let y = minY; y <= maxY; y++) {
        if (world.getBlock(wx + dx * o, y, wz + dz * o) !== BlockId.Air) valid = false;
      }
    }
    for (let y = minY; y <= maxY && valid; y++) {
      if (world.getBlock(wx + dx * (minOffset - 1), y, wz + dz * (minOffset - 1)) !== BlockId.Obsidian) valid = false;
      if (world.getBlock(wx + dx * (maxOffset + 1), y, wz + dz * (maxOffset + 1)) !== BlockId.Obsidian) valid = false;
    }

    if (valid) {
      const portalMeta = axis === 'x' ? 0 : 1;
      for (let o = minOffset; o <= maxOffset; o++) {
        for (let y = minY; y <= maxY; y++) {
          world.setBlock(wx + dx * o, y, wz + dz * o, BlockId.NetherPortal, portalMeta);
        }
      }
      return true;
    }
  }
  return false;
}
