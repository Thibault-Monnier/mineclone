import { clamp } from '../math/math';
import { BlockId, getBlockDef, isBlockSolidAt } from '../registry/blocks';
import { ItemId, ItemStack } from '../registry/items';
import { CHUNK_H } from '../world/Chunk';
import { EntityBase, EntityWorldView } from './Entity';
import { MobKind } from './EntityTypes';

export interface MobStats {
  maxHealth: number;
  width: number;
  height: number;
  speed: number;
  hostile: boolean;
  burnsInSun: boolean;
  xp: number;
}

export const MOB_STATS: Record<MobKind, MobStats> = {
  pig: { maxHealth: 10, width: 0.9, height: 0.9, speed: 0.075, hostile: false, burnsInSun: false, xp: 2 },
  cow: { maxHealth: 10, width: 0.9, height: 1.4, speed: 0.07, hostile: false, burnsInSun: false, xp: 2 },
  sheep: { maxHealth: 8, width: 0.9, height: 1.3, speed: 0.075, hostile: false, burnsInSun: false, xp: 2 },
  chicken: { maxHealth: 4, width: 0.5, height: 0.7, speed: 0.08, hostile: false, burnsInSun: false, xp: 1 },
  zombie: { maxHealth: 20, width: 0.6, height: 1.95, speed: 0.085, hostile: true, burnsInSun: true, xp: 5 },
  skeleton: { maxHealth: 20, width: 0.6, height: 1.95, speed: 0.082, hostile: true, burnsInSun: true, xp: 5 },
  creeper: { maxHealth: 20, width: 0.6, height: 1.7, speed: 0.082, hostile: true, burnsInSun: false, xp: 5 },
  spider: { maxHealth: 16, width: 1.2, height: 0.9, speed: 0.11, hostile: true, burnsInSun: false, xp: 5 },
};

export interface MobTickContext {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerHeldItemId: number;
  playerAlive: boolean;
  isDaylight: boolean;
  isRaining?: boolean;
  dimension?: 'overworld' | 'nether';
  onMeleeAttackPlayer: (dmg: number, kbX: number, kbZ: number, mobKind: MobKind) => void;
  onShootArrow: (x: number, y: number, z: number, vx: number, vy: number, vz: number) => void;
  onMobSound: (kind: MobKind, x: number, y: number, z: number, event: 'ambient' | 'hurt' | 'fuse') => void;
}

export class MobEntity extends EntityBase {
  declare kind: MobKind;
  health: number;
  maxHealth: number;
  sheared = false;
  panicTimer = 0;
  attackCooldown = 0;
  wanderTimer = 0;
  wanderAngle = Math.random() * Math.PI * 2;
  fuseTicks = 0;
  fuseMax = 30;
  fireTicks = 0;
  air = 300;
  fallDistance = 0;
  loveTicks = 0;
  breedCooldown = 0;
  ambientSoundTimer = 60 + Math.floor(Math.random() * 140);
  onHurtSound?: () => void;

  get fuseProgress(): number {
    return this.fuseTicks > 0 ? this.fuseTicks / this.fuseMax : 0;
  }

  constructor(kind: MobKind, x: number, y: number, z: number, uid?: number) {
    super(kind, x, y, z, uid);
    const st = MOB_STATS[kind];
    this.maxHealth = st.maxHealth;
    this.health = st.maxHealth;
    this.width = st.width;
    this.height = st.height;
    this.yaw = Math.random() * Math.PI * 2;
  }

  private intersectsBlock(world: EntityWorldView, blockId: number): boolean {
    const box = this.getAABB();
    for (let y = Math.floor(box.minY); y <= Math.floor(box.maxY - 1e-6); y++) {
      for (let z = Math.floor(box.minZ); z <= Math.floor(box.maxZ - 1e-6); z++) {
        for (let x = Math.floor(box.minX); x <= Math.floor(box.maxX - 1e-6); x++) {
          if (world.getBlock(x, y, z) === blockId) return true;
        }
      }
    }
    return false;
  }

  private hasDirectSky(world: EntityWorldView): boolean {
    for (let y = Math.floor(this.y + this.height); y < CHUNK_H; y++) {
      if (getBlockDef(world.getBlock(Math.floor(this.x), y, Math.floor(this.z))).lightOpacity >= 15) {
        return false;
      }
    }
    return true;
  }

  private hasLineOfSight(world: EntityWorldView, targetX: number, targetY: number, targetZ: number): boolean {
    const startX = this.x;
    const startY = this.y + this.height * 0.75;
    const startZ = this.z;
    const dx = targetX - startX;
    const dy = targetY - startY;
    const dz = targetZ - startZ;
    const steps = Math.ceil(Math.hypot(dx, dy, dz) * 3);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const id = world.getBlock(
        Math.floor(startX + dx * t),
        Math.floor(startY + dy * t),
        Math.floor(startZ + dz * t)
      );
      if (getBlockDef(id).isSolid && id !== BlockId.NetherPortal) return false;
    }
    return true;
  }

  takeDamage(amount: number, kbX: number, kbZ: number, world: EntityWorldView): boolean {
    if (this.dead || this.hurtTimer > 0) return false;
    this.health -= amount;
    this.hurtTimer = 0.5;
    this.onHurtSound?.();
    this.vx += kbX * 0.45;
    this.vy = Math.max(this.vy, 0.34);
    this.vz += kbZ * 0.45;
    if (!MOB_STATS[this.kind].hostile) {
      this.panicTimer = 80;
      this.wanderAngle = Math.atan2(kbX, kbZ);
    }
    if (this.health <= 0) {
      this.dead = true;
      for (const drop of this.getDrops()) {
        if (drop.count > 0) world.spawnDroppedItem(this.x, this.y + 0.4, this.z, drop);
      }
    }
    return true;
  }

  getDrops(): ItemStack[] {
    const r = (max: number) => Math.floor(Math.random() * (max + 1));
    switch (this.kind) {
      case 'pig':
        return [{ id: ItemId.RawPorkchop, count: 1 + r(2) }];
      case 'cow':
        return [
          { id: ItemId.RawBeef, count: 1 + r(2) },
          ...(r(2) > 0 ? [{ id: ItemId.Leather, count: r(2) }] : []),
        ];
      case 'sheep':
        return [
          { id: this.fireTicks > 0 ? ItemId.CookedMutton : ItemId.RawMutton, count: 1 + r(2) },
          ...(!this.sheared ? [{ id: BlockId.WoolWhite, count: 1 }] : []),
        ];
      case 'chicken':
        return [
          { id: ItemId.RawChicken, count: 1 },
          ...(r(2) > 0 ? [{ id: ItemId.Feather, count: r(2) }] : []),
        ];
      case 'zombie':
        return [
          { id: ItemId.RottenFlesh, count: r(2) },
          ...(Math.random() < 0.08 ? [{ id: ItemId.IronIngot, count: 1 }] : []),
        ];
      case 'skeleton':
        return [
          { id: ItemId.Bone, count: r(2) },
          { id: ItemId.Arrow, count: r(2) },
        ];
      case 'creeper':
        return [{ id: ItemId.Gunpowder, count: r(2) }];
      case 'spider':
        return [
          { id: ItemId.String, count: r(2) },
          ...(Math.random() < 1 / 3 ? [{ id: ItemId.SpiderEye, count: 1 }] : []),
        ];
    }
  }

  tick(world: EntityWorldView, ctx: MobTickContext): void {
    this.onHurtSound = () => ctx.onMobSound(this.kind, this.x, this.y, this.z, 'hurt');
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;
    this.ageTicks++;

    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - 0.05);
    if (this.attackCooldown > 0) this.attackCooldown--;
    if (this.panicTimer > 0) this.panicTimer--;
    if (this.loveTicks > 0) this.loveTicks--;
    if (this.breedCooldown > 0) this.breedCooldown--;

    // Sheep wool regrowth on grass
    if (this.kind === 'sheep' && this.sheared && this.onGround && Math.random() < 0.0005) {
      const under = world.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z));
      if (under === BlockId.GrassBlock) this.sheared = false;
    }

    const st = MOB_STATS[this.kind];
    const distToPlayer = Math.hypot(ctx.playerX - this.x, ctx.playerY - this.y, ctx.playerZ - this.z);

    // Despawn far mobs (hostile > 96, passive > 160)
    if ((st.hostile && distToPlayer > 96) || (!st.hostile && distToPlayer > 160)) {
      this.dead = true;
      return;
    }

    // Ambient sound
    if (--this.ambientSoundTimer <= 0) {
      this.ambientSoundTimer = 100 + Math.floor(Math.random() * 180);
      if (distToPlayer < 24) {
        ctx.onMobSound(this.kind, this.x, this.y, this.z, 'ambient');
      }
    }

    // Sunlight burn for undead
    this.inWater = this.intersectsBlock(world, BlockId.Water);
    const sunlightBurn =
      st.burnsInSun &&
      ctx.dimension !== 'nether' &&
      ctx.isDaylight &&
      !ctx.isRaining &&
      !this.inWater &&
      this.hasDirectSky(world);
    const environmentalFire = this.intersectsBlock(world, BlockId.Lava) || this.intersectsBlock(world, BlockId.Fire);
    if (this.inWater) this.fireTicks = 0;
    else {
      if (sunlightBurn) this.fireTicks = Math.max(this.fireTicks, 160);
      if (environmentalFire) this.fireTicks = Math.max(this.fireTicks, 80);
    }

    if (this.fireTicks > 0) {
      this.fireTicks--;
      if (this.ageTicks % 20 === 0) {
        this.takeDamage(2, 0, 0, world);
        if (this.dead) return;
      }
    }

    // AI Decision
    let moveSpeed = 0;
    let targetYaw = this.yaw;

    const temptedByFood =
      !st.hostile &&
      ctx.playerAlive &&
      distToPlayer < 12 &&
      ((this.kind === 'chicken' && ctx.playerHeldItemId === ItemId.WheatSeeds) ||
        (this.kind !== 'chicken' && ctx.playerHeldItemId === ItemId.WheatItem));

    const targetVisible =
      st.hostile &&
      ctx.playerAlive &&
      (this.kind !== 'spider' || !ctx.isDaylight) &&
      distToPlayer < 22 &&
      this.hasLineOfSight(world, ctx.playerX, ctx.playerY + 1, ctx.playerZ);
    if (targetVisible) {
      const dx = ctx.playerX - this.x;
      const dz = ctx.playerZ - this.z;
      targetYaw = Math.atan2(-dx, -dz);

      if (this.kind === 'creeper') {
        if (distToPlayer < 3.2) {
          if (this.fuseTicks === 0) {
            ctx.onMobSound('creeper', this.x, this.y, this.z, 'fuse');
          }
          this.fuseTicks++;
          if (this.fuseTicks >= this.fuseMax) {
            this.dead = true;
            world.explode(this.x, this.y + 0.8, this.z, 3.2);
            return;
          }
        } else {
          if (this.fuseTicks > 0) this.fuseTicks = Math.max(0, this.fuseTicks - 2);
          moveSpeed = st.speed;
        }
      } else if (this.kind === 'skeleton') {
        if (distToPlayer > 10) {
          moveSpeed = st.speed;
        } else if (distToPlayer < 5) {
          moveSpeed = -st.speed * 0.6;
        }
        if (this.attackCooldown <= 0 && distToPlayer < 18) {
          this.attackCooldown = 42;
          const aimX = ctx.playerX - this.x;
          const aimY = ctx.playerY + 1.1 - (this.y + 1.5);
          const aimZ = ctx.playerZ - this.z;
          const len = Math.hypot(aimX, aimY, aimZ) || 1;
          const spd = 1.15;
          ctx.onShootArrow(
            this.x,
            this.y + 1.5,
            this.z,
            (aimX / len) * spd,
            (aimY / len) * spd + distToPlayer * 0.015,
            (aimZ / len) * spd
          );
        }
      } else {
        // Zombie & Spider
        moveSpeed = st.speed;
        if (this.kind === 'spider' && this.onGround && distToPlayer < 4.5 && distToPlayer > 2.0 && Math.random() < 0.08) {
          this.vy = 0.4;
          moveSpeed *= 1.8;
        }
        if (distToPlayer < 1.85 && Math.abs(ctx.playerY - this.y) < 1.8 && this.attackCooldown <= 0) {
          this.attackCooldown = 22;
          const horiz = Math.hypot(dx, dz) || 1;
          ctx.onMeleeAttackPlayer(
            this.kind === 'zombie' ? 3 : 2,
            (dx / horiz) * 0.35,
            (dz / horiz) * 0.35,
            this.kind
          );
        }
      }
    } else if (temptedByFood) {
      targetYaw = Math.atan2(-(ctx.playerX - this.x), -(ctx.playerZ - this.z));
      moveSpeed = distToPlayer > 2.2 ? st.speed * 1.15 : 0;
    } else {
      // Wander / Panic
      if (--this.wanderTimer <= 0) {
        this.wanderTimer = this.panicTimer > 0 ? 15 : 40 + Math.floor(Math.random() * 90);
        if (this.panicTimer > 0 || Math.random() < 0.65) {
          this.wanderAngle += (Math.random() - 0.5) * 2.4;
        }
      }
      if (this.panicTimer > 0) {
        targetYaw = this.wanderAngle;
        moveSpeed = st.speed * 1.85;
      } else if (this.wanderTimer > 20) {
        targetYaw = this.wanderAngle;
        moveSpeed = st.speed * 0.65;
      }
    }

    // Smooth yaw turn
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += clamp(diff, -0.25, 0.25);

    if (moveSpeed !== 0) {
      const dirX = -Math.sin(this.yaw) * moveSpeed;
      const dirZ = -Math.cos(this.yaw) * moveSpeed;

      // Avoid walking into lava or off big cliffs when wandering peacefully
      const stepX = dirX > 0 ? 1 : dirX < 0 ? -1 : 0;
      const stepZ = dirZ > 0 ? 1 : dirZ < 0 ? -1 : 0;
      const aheadX = Math.floor(this.x + stepX * (this.width * 0.6 + 0.5));
      const aheadZ = Math.floor(this.z + stepZ * (this.width * 0.6 + 0.5));
      const aheadFoot = world.getBlock(aheadX, Math.floor(this.y), aheadZ);
      const aheadSupport = world.getBlock(aheadX, Math.floor(this.y - 0.1), aheadZ);
      if (
        (aheadFoot === BlockId.Lava || (!getBlockDef(aheadSupport).isSolid && !st.hostile)) &&
        this.panicTimer <= 0
      ) {
        this.wanderAngle += Math.PI;
      } else {
        this.vx += dirX * 0.55;
        this.vz += dirZ * 0.55;
      }
    }

    if (this.inWater) {
      this.vy += 0.035;
      this.vx *= 0.8;
      this.vz *= 0.8;
    } else if (this.kind === 'chicken' && this.vy < 0) {
      this.vy = Math.max(this.vy - 0.04, -0.14);
    } else {
      this.vy -= 0.08;
    }

    const wasOnGround = this.onGround;
    const previousY = this.y;
    const res = this.moveAABB(world, this.vx, this.vy, this.vz);
    if (!wasOnGround && this.y < previousY) this.fallDistance += previousY - this.y;
    if (this.onGround) {
      const groundY = Math.floor(this.y - 0.1);
      const groundBlock = world.getBlock(Math.floor(this.x), groundY, Math.floor(this.z));
      const reduction = groundBlock === BlockId.HayBale ? 0.2 : 1;
      if (this.fallDistance > 3) {
        this.takeDamage(Math.ceil((this.fallDistance - 3) * reduction), 0, 0, world);
      }
      this.fallDistance = 0;
    }

    if (this.y < -64) this.takeDamage(4, 0, 0, world);
    if (this.intersectsBlock(world, BlockId.Cactus)) this.takeDamage(1, 0, 0, world);
    if (groundBlockForMob(world, this) === BlockId.MagmaBlock) this.takeDamage(1, 0, 0, world);
    const eyesInWater = world.getBlock(Math.floor(this.x), Math.floor(this.y + this.height * 0.9), Math.floor(this.z)) === BlockId.Water;
    if (eyesInWater) {
      this.air = Math.max(-20, this.air - 1);
      if (this.air <= -20 && this.ageTicks % 20 === 0) this.takeDamage(2, 0, 0, world);
    } else {
      this.air = Math.min(300, this.air + 4);
    }

    // Jump up 1-block obstacle or spider climb
    if ((res.hitX || res.hitZ) && moveSpeed > 0) {
      if (this.kind === 'spider') {
        this.vy = 0.2;
      } else if (this.onGround) {
        const checkX = Math.floor(this.x - Math.sin(this.yaw) * (this.width * 0.6 + 0.3));
        const checkZ = Math.floor(this.z - Math.cos(this.yaw) * (this.width * 0.6 + 0.3));
        const headY = Math.floor(this.y + this.height + 0.1);
        const headBlock = world.getBlock(checkX, headY, checkZ);
        const headClear = !isBlockSolidAt(headBlock, world.getMeta(checkX, headY, checkZ));
        if (headClear) {
          this.vy = 0.42;
        }
      }
    }

    const horizMoved = Math.hypot(this.x - this.prevX, this.z - this.prevZ);
    this.walkSpeed = horizMoved * 14;
    this.walkPhase += horizMoved * 4.5;

    this.vx *= this.onGround ? 0.55 : 0.91;
    this.vy *= 0.98;
    this.vz *= this.onGround ? 0.55 : 0.91;
  }
}

function groundBlockForMob(world: EntityWorldView, mob: MobEntity): number {
  return world.getBlock(Math.floor(mob.x), Math.floor(mob.y - 0.1), Math.floor(mob.z));
}
