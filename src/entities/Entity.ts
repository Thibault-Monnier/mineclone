import { AABB, aabbIntersects } from '../math/math';
import { BlockId, getBlockCollisionBoxes, getBlockDef, isBlockSolidAt } from '../registry/blocks';
import { ItemStack } from '../registry/items';
import { EntityKind, RenderableEntity } from './EntityTypes';
import type { DimensionId } from '../world/Chunk';

export interface EntityWorldView {
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
  getSkyLight(wx: number, wy: number, wz: number): number;
  getBlockLight(wx: number, wy: number, wz: number): number;
  setBlock(wx: number, wy: number, wz: number, id: number, meta?: number): void;
  scheduleBlockTick?(wx: number, wy: number, wz: number, delayTicks: number, kind: string): void;
  explode(wx: number, wy: number, wz: number, power: number): void;
  spawnDroppedItem(x: number, y: number, z: number, stack: ItemStack): void;
}

let NEXT_ENTITY_UID = 1;
const HORIZONTAL_DIRECTIONS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function applyFluidCurrent(entity: EntityBase, world: EntityWorldView, fluidId: number, strength: number): void {
  const wx = Math.floor(entity.x);
  const wy = Math.floor(entity.y + 0.1);
  const wz = Math.floor(entity.z);
  const level = world.getMeta(wx, wy, wz) & 7;
  let flowX = 0;
  let flowZ = 0;
  for (const [dx, dz] of HORIZONTAL_DIRECTIONS) {
    const nx = wx + dx;
    const nz = wz + dz;
    if (world.getBlock(nx, wy, nz) !== fluidId) continue;
    const difference = (world.getMeta(nx, wy, nz) & 7) - level;
    flowX += dx * difference;
    flowZ += dz * difference;
  }
  const length = Math.hypot(flowX, flowZ);
  if (length > 0) {
    entity.vx += (flowX / length) * strength;
    entity.vz += (flowZ / length) * strength;
  }
}

export class EntityBase implements RenderableEntity {
  readonly uid: number;
  readonly kind: EntityKind;
  dimension: DimensionId = 'overworld';
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  width = 0.6;
  height = 0.6;
  onGround = false;
  inWater = false;
  walkPhase = 0;
  walkSpeed = 0;
  hurtTimer = 0;
  ageTicks = 0;
  dead = false;

  constructor(kind: EntityKind, x: number, y: number, z: number, uid?: number) {
    this.uid = uid ?? NEXT_ENTITY_UID++;
    if (uid !== undefined && uid >= NEXT_ENTITY_UID) NEXT_ENTITY_UID = uid + 1;
    this.kind = kind;
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.z = this.prevZ = z;
  }

  getAABB(): AABB {
    const hw = this.width * 0.5;
    return {
      minX: this.x - hw,
      minY: this.y,
      minZ: this.z - hw,
      maxX: this.x + hw,
      maxY: this.y + this.height,
      maxZ: this.z + hw,
    };
  }

  protected moveAABB(world: EntityWorldView, dx: number, dy: number, dz: number): { hitX: boolean; hitY: boolean; hitZ: boolean } {
    const hw = this.width * 0.5;
    const h = this.height;
    const x0 = Math.floor(this.x - hw + Math.min(0, dx)) - 1;
    const y0 = Math.floor(this.y + Math.min(0, dy)) - 1;
    const z0 = Math.floor(this.z - hw + Math.min(0, dz)) - 1;
    const x1 = Math.floor(this.x + hw + Math.max(0, dx)) + 1;
    const y1 = Math.floor(this.y + h + Math.max(0, dy)) + 1;
    const z1 = Math.floor(this.z + hw + Math.max(0, dz)) + 1;

    const boxes: AABB[] = [];
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const id = world.getBlock(x, y, z);
          if (id === BlockId.Air) continue;
          const lbs = getBlockCollisionBoxes(id, world.getMeta(x, y, z));
          for (const lb of lbs) {
            boxes.push({
              minX: x + lb.minX, minY: y + lb.minY, minZ: z + lb.minZ,
              maxX: x + lb.maxX, maxY: y + lb.maxY, maxZ: z + lb.maxZ,
            });
          }
        }
      }
    }

    let ny = dy, hitY = false;
    for (const b of boxes) {
      if (this.x + hw > b.minX && this.x - hw < b.maxX && this.z + hw > b.minZ && this.z - hw < b.maxZ) {
        if (ny > 0 && this.y + h <= b.minY + 1e-4 && this.y + h + ny > b.minY) {
          ny = b.minY - (this.y + h);
          hitY = true;
        } else if (ny < 0 && this.y >= b.maxY - 1e-4 && this.y + ny < b.maxY) {
          ny = b.maxY - this.y;
          hitY = true;
        } else if (ny < 0 && this.y < b.maxY && this.y + h > b.minY && this.y >= b.minY) {
          ny = b.maxY - this.y;
          hitY = true;
        } else if (ny > 0 && this.y < b.minY && this.y + h > b.minY) {
          ny = b.minY - (this.y + h);
          hitY = true;
        }
      }
    }
    this.y += ny;

    let nx = dx, hitX = false;
    for (const b of boxes) {
      if (this.y + h > b.minY && this.y < b.maxY && this.z + hw > b.minZ && this.z - hw < b.maxZ) {
        if (nx > 0 && this.x + hw <= b.minX + 1e-4 && this.x + hw + nx > b.minX) {
          nx = b.minX - (this.x + hw);
          hitX = true;
        } else if (nx < 0 && this.x - hw >= b.maxX - 1e-4 && this.x - hw + nx < b.maxX) {
          nx = b.maxX - (this.x - hw);
          hitX = true;
        } else if (nx > 0 && this.x - hw < b.minX && this.x + hw > b.minX) {
          nx = b.minX - (this.x + hw);
          hitX = true;
        } else if (nx < 0 && this.x + hw > b.maxX && this.x - hw < b.maxX) {
          nx = b.maxX - (this.x - hw);
          hitX = true;
        }
      }
    }
    this.x += nx;

    let nz = dz, hitZ = false;
    for (const b of boxes) {
      if (this.y + h > b.minY && this.y < b.maxY && this.x + hw > b.minX && this.x - hw < b.maxX) {
        if (nz > 0 && this.z + hw <= b.minZ + 1e-4 && this.z + hw + nz > b.minZ) {
          nz = b.minZ - (this.z + hw);
          hitZ = true;
        } else if (nz < 0 && this.z - hw >= b.maxZ - 1e-4 && this.z - hw + nz < b.maxZ) {
          nz = b.maxZ - (this.z - hw);
          hitZ = true;
        } else if (nz > 0 && this.z - hw < b.minZ && this.z + hw > b.minZ) {
          nz = b.minZ - (this.z + hw);
          hitZ = true;
        } else if (nz < 0 && this.z + hw > b.maxZ && this.z - hw < b.maxZ) {
          nz = b.maxZ - (this.z - hw);
          hitZ = true;
        }
      }
    }
    this.z += nz;

    if (hitX) this.vx = 0;
    if (hitZ) this.vz = 0;
    if (hitY) {
      if (dy < 0) this.onGround = true;
      this.vy = 0;
    } else if (dy !== 0) {
      this.onGround = false;
    }
    return { hitX, hitY, hitZ };
  }
}

export class DroppedItemEntity extends EntityBase {
  itemStack: ItemStack;
  pickupDelay: number;

  constructor(x: number, y: number, z: number, stack: ItemStack, pickupDelay = 10, uid?: number) {
    super('item', x, y, z, uid);
    this.itemStack = { ...stack };
    this.pickupDelay = pickupDelay;
    this.width = 0.25;
    this.height = 0.25;
  }

  tick(world: EntityWorldView): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.ageTicks++;
    if (this.pickupDelay > 0) this.pickupDelay--;
    if (this.ageTicks > 6000) {
      this.dead = true;
      return;
    }

    this.inWater = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z)) === BlockId.Water;
    if (this.inWater) {
      this.vy += 0.025;
      applyFluidCurrent(this, world, BlockId.Water, 0.014);
    } else {
      this.vy -= 0.04;
    }
    this.moveAABB(world, this.vx, this.vy, this.vz);
    this.vx *= this.onGround ? 0.65 : 0.96;
    this.vy *= 0.96;
    this.vz *= this.onGround ? 0.65 : 0.96;
  }
}

export class PrimedTntEntity extends EntityBase {
  fuseTicks: number;
  fuseMax: number;
  get fuseProgress(): number {
    return 1 - this.fuseTicks / this.fuseMax;
  }

  constructor(x: number, y: number, z: number, fuse = 80, uid?: number, fuseMax = fuse) {
    super('tnt', x, y, z, uid);
    this.fuseTicks = fuse;
    this.fuseMax = Math.max(1, fuseMax);
    this.width = 0.98;
    this.height = 0.98;
    this.vy = 0.2;
    this.vx = (Math.random() - 0.5) * 0.04;
    this.vz = (Math.random() - 0.5) * 0.04;
  }

  tick(world: EntityWorldView): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.ageTicks++;
    this.inWater = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z)) === BlockId.Water;
    if (this.inWater) {
      this.vy += 0.02;
      applyFluidCurrent(this, world, BlockId.Water, 0.01);
    } else {
      this.vy -= 0.04;
    }
    this.moveAABB(world, this.vx, this.vy, this.vz);
    this.vx *= 0.96;
    this.vy *= 0.98;
    this.vz *= 0.96;
    this.fuseTicks--;
    if (this.fuseTicks <= 0) {
      this.dead = true;
      world.explode(this.x, this.y + 0.49, this.z, 4.0);
    }
  }
}

export class FallingBlockEntity extends EntityBase {
  blockId: number;
  meta: number;

  constructor(x: number, y: number, z: number, blockId: number, meta = 0, uid?: number) {
    super('falling_block', x, y, z, uid);
    this.blockId = blockId;
    this.meta = meta;
    this.width = 0.98;
    this.height = 0.98;
  }

  tick(world: EntityWorldView): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.ageTicks++;
    this.vy -= 0.04;
    this.inWater = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z)) === BlockId.Water;
    if (this.inWater) applyFluidCurrent(this, world, BlockId.Water, 0.012);
    this.moveAABB(world, 0, this.vy, 0);
    this.vy *= 0.98;

    const bx = Math.floor(this.x);
    const by = Math.floor(this.y);
    const bz = Math.floor(this.z);
    if (this.onGround) {
      this.dead = true;
      const cur = world.getBlock(bx, by, bz);
      if (cur === BlockId.Air || cur === BlockId.Water || cur === BlockId.Lava || getBlockDef(cur).isReplaceable) {
        world.setBlock(bx, by, bz, this.blockId, this.meta);
      } else {
        world.spawnDroppedItem(this.x, this.y + 0.3, this.z, { id: this.blockId, count: 1 });
      }
    } else if (this.y < -10) {
      this.dead = true;
    }
  }
}

export class ArrowEntity extends EntityBase {
  damage: number;
  fromPlayer: boolean;
  inGround = false;
  inGroundBlock: [number, number, number] | null = null;

  constructor(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    damage = 6, fromPlayer = true, uid?: number
  ) {
    super('arrow', x, y, z, uid);
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.damage = damage;
    this.fromPlayer = fromPlayer;
    this.width = 0.3;
    this.height = 0.3;
    this.updateAngles();
  }

  private updateAngles(): void {
    const h = Math.hypot(this.vx, this.vz);
    this.yaw = Math.atan2(-this.vx, -this.vz);
    this.pitch = Math.atan2(this.vy, h);
  }

  tick(
    world: EntityWorldView,
    onHitMob?: (box: AABB) => boolean,
    onHitPlayer?: (box: AABB) => boolean
  ): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.ageTicks++;

    if (this.ageTicks > 1200) {
      this.dead = true;
      return;
    }

    if (this.inGround) {
      const bx = this.inGroundBlock?.[0] ?? Math.floor(this.x);
      const by = this.inGroundBlock?.[1] ?? Math.floor(this.y);
      const bz = this.inGroundBlock?.[2] ?? Math.floor(this.z);
      if (!isBlockSolidAt(world.getBlock(bx, by, bz), world.getMeta(bx, by, bz))) {
        this.inGround = false;
        this.inGroundBlock = null;
      }
      return;
    }

    const steps = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vy, this.vz) / 0.2));
    const stepX = this.vx / steps;
    const stepY = this.vy / steps;
    const stepZ = this.vz / steps;
    for (let step = 0; step < steps; step++) {
      this.x += stepX;
      this.y += stepY;
      this.z += stepZ;
      const box = this.getAABB();
      for (let by = Math.floor(box.minY); by <= Math.floor(box.maxY - 1e-6); by++) {
        for (let bz = Math.floor(box.minZ); bz <= Math.floor(box.maxZ - 1e-6); bz++) {
          for (let bx = Math.floor(box.minX); bx <= Math.floor(box.maxX - 1e-6); bx++) {
            const bId = world.getBlock(bx, by, bz);
            const meta = world.getMeta(bx, by, bz);
            if (bId === BlockId.Air || (!isBlockSolidAt(bId, meta) && bId !== BlockId.StoneButton)) continue;
            for (const localBox of getBlockCollisionBoxes(bId, meta)) {
              const worldBox: AABB = {
                minX: bx + localBox.minX,
                minY: by + localBox.minY,
                minZ: bz + localBox.minZ,
                maxX: bx + localBox.maxX,
                maxY: by + localBox.maxY,
                maxZ: bz + localBox.maxZ,
              };
              if (!aabbIntersects(box, worldBox)) continue;
              if (bId === BlockId.StoneButton && (meta & 4) === 0) {
                world.setBlock(bx, by, bz, bId, meta | 4);
                world.scheduleBlockTick?.(bx, by, bz, 20, 'button_off');
              }
              this.inGround = true;
              this.inGroundBlock = [bx, by, bz];
              this.vx = this.vy = this.vz = 0;
              return;
            }
          }
        }
      }

      if (this.fromPlayer && onHitMob?.(box)) {
        this.dead = true;
        return;
      }
      if (!this.fromPlayer && onHitPlayer?.(box)) {
        this.dead = true;
        return;
      }
    }

    this.inWater = world.getBlock(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)) === BlockId.Water;
    if (this.inWater) applyFluidCurrent(this, world, BlockId.Water, 0.01);
    this.vy -= this.inWater ? 0.02 : 0.05;
    const drag = this.inWater ? 0.6 : 0.99;
    this.vx *= drag;
    this.vy *= drag;
    this.vz *= drag;
    this.updateAngles();
  }
}
