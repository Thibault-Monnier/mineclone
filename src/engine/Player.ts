import { AABB, aabbIntersects, clamp } from '../math/math';
import { BlockId, getBlockCollisionBoxes } from '../registry/blocks';
import { ArmorSlot, ItemStack, getItemDef } from '../registry/items';
import { DimensionId } from '../world/Chunk';

export type Gamemode = 'survival' | 'creative' | 'spectator';

export interface PlayerInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  jump: boolean;
  sneak: boolean;
  sprint: boolean;
}

export interface PhysicsWorldView {
  getBlock(wx: number, wy: number, wz: number): number;
  getMeta(wx: number, wy: number, wz: number): number;
  getSkyLight?(wx: number, wy: number, wz: number): number;
  weather?: 'clear' | 'rain' | 'thunder';
}

export interface SerializedPlayer {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  dimension: DimensionId;
  gamemode: Gamemode;
  health: number;
  hunger: number;
  saturation: number;
  air: number;
  xpLevel: number;
  xpProgress: number;
  selectedHotbar: number;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  hasBedSpawn?: boolean;
  isFlying?: boolean;
  fireTicks?: number;
  fallDistance?: number;
  exhaustion?: number;
  score?: number;
  inventory: Array<ItemStack | null>;
  armor: Array<ItemStack | null>;
}

const HORIZONTAL_DIRECTIONS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export class Player {
  static readonly EAT_DURATION_TICKS = 32;
  static readonly WIDTH = 0.6;
  static readonly HEIGHT = 1.8;
  static readonly EYE_HEIGHT = 1.62;
  static readonly SNEAK_HEIGHT = 1.5;
  static readonly SNEAK_EYE_HEIGHT = 1.27;
  static readonly STEP_HEIGHT = 0.6;

  x = 8.5;
  y = 80;
  z = 8.5;
  prevX = 8.5;
  prevY = 80;
  prevZ = 8.5;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;

  dimension: DimensionId = 'overworld';
  gamemode: Gamemode = 'survival';

  health = 20;
  maxHealth = 20;
  hunger = 20;
  saturation = 5;
  exhaustion = 0;
  air = 300;
  xpLevel = 0;
  xpProgress = 0;
  score = 0;

  spawnX = 8.5;
  spawnY = 80;
  spawnZ = 8.5;
  hasBedSpawn = false;

  onGround = false;
  isFlying = false;
  isSprinting = false;
  isSneaking = false;
  isSwimming = false;
  inWater = false;
  inLava = false;
  eyesInWater = false;
  eyesInLava = false;
  onLadder = false;
  fallDistance = 0;
  hurtTimer = 0;
  invulnTimer = 0;
  private jumpCooldownTicks = 0;
  private flightToggleTicks = 0;
  private lastDamageAmount = 0;
  fireTicks = 0;
  regenTimer = 0;
  starveTimer = 0;
  portalCooldown = 0;
  portalTimer = 0;

  // First-person & interaction state
  selectedHotbar = 0;
  inventory: Array<ItemStack | null> = new Array(36).fill(null);
  armor: Array<ItemStack | null> = new Array(4).fill(null);
  swingTimer = 0;
  walkDistance = 0;
  stepSoundDist = 0;
  bowChargeTicks = 0;
  eatTicks = 0;

  // Callbacks set by Game/World
  onDamage?: (amount: number, source: string) => void;
  onStepSound?: (blockId: number) => void;
  onSplash?: (wx: number, wy: number, wz: number) => void;
  onLevelUp?: (newLevel: number) => void;

  getEyeHeight(): number {
    return this.isSwimming ? 0.4 : this.isSneaking ? Player.SNEAK_EYE_HEIGHT : Player.EYE_HEIGHT;
  }

  handleJumpKeyPress(): void {
    if (this.gamemode !== 'creative') return;
    if (this.flightToggleTicks > 0) {
      this.flightToggleTicks = 0;
      this.isFlying = !this.isFlying;
      if (this.isFlying && this.onGround) this.jumpFromGround();
    } else {
      this.flightToggleTicks = 7;
    }
  }

  getAABB(px = this.x, py = this.y, pz = this.z): AABB {
    const hw = Player.WIDTH * 0.5;
    const h = this.isSwimming ? 0.6 : this.isSneaking ? Player.SNEAK_HEIGHT : Player.HEIGHT;
    return {
      minX: px - hw,
      minY: py,
      minZ: pz - hw,
      maxX: px + hw,
      maxY: py + h,
      maxZ: pz + hw,
    };
  }

  getHeldItem(): ItemStack | null {
    return this.inventory[this.selectedHotbar];
  }

  getEatProgress(): number {
    return clamp(this.eatTicks / Player.EAT_DURATION_TICKS, 0, 1);
  }

  getArmorPoints(): number {
    let pts = 0;
    for (const piece of this.armor) {
      if (!piece) continue;
      const def = getItemDef(piece.id);
      if (def) pts += def.armorPoints;
    }
    return pts;
  }

  getArmorToughness(): number {
    let toughness = 0;
    for (const piece of this.armor) {
      if (!piece) continue;
      toughness += getItemDef(piece.id)?.armorToughness ?? 0;
    }
    return toughness;
  }

  equipArmorOrAdd(stack: ItemStack): boolean {
    const def = getItemDef(stack.id);
    if (def && def.armorSlot !== ArmorSlot.None) {
      const idx = def.armorSlot - 1;
      if (!this.armor[idx]) {
        this.armor[idx] = { ...stack };
        return true;
      }
    }
    return this.addItem(stack);
  }

  addItem(stack: ItemStack): boolean {
    const def = getItemDef(stack.id);
    const maxStack = def?.stackSize ?? 64;
    let remaining = stack.count;

    // 1. Merge into existing stacks (hotbar first, then main)
    if (maxStack > 1) {
      for (let i = 0; i < 36 && remaining > 0; i++) {
        const s = this.inventory[i];
        if (s && s.id === stack.id && s.count < maxStack) {
          const take = Math.min(remaining, maxStack - s.count);
          s.count += take;
          remaining -= take;
        }
      }
    }

    // 2. Empty slots
    for (let i = 0; i < 36 && remaining > 0; i++) {
      if (!this.inventory[i]) {
        const take = Math.min(remaining, maxStack);
        this.inventory[i] = { id: stack.id, count: take, durability: stack.durability };
        remaining -= take;
      }
    }

    stack.count = remaining;
    return remaining === 0;
  }

  getItemCapacity(stack: ItemStack): number {
    const def = getItemDef(stack.id);
    const maxStack = def?.stackSize ?? 64;
    let capacity = 0;
    for (const slot of this.inventory) {
      if (!slot) capacity += maxStack;
      else if (slot.id === stack.id) capacity += Math.max(0, maxStack - slot.count);
      if (capacity >= stack.count) return stack.count;
    }
    return Math.max(0, Math.min(stack.count, capacity));
  }

  consumeHeldItem(amount = 1): void {
    if (this.gamemode === 'creative') return;
    const s = this.inventory[this.selectedHotbar];
    if (!s) return;
    s.count -= amount;
    if (s.count <= 0) {
      this.inventory[this.selectedHotbar] = null;
    }
  }

  damageHeldTool(amount = 1): boolean {
    if (this.gamemode === 'creative') return false;
    const s = this.inventory[this.selectedHotbar];
    if (!s) return false;
    const def = getItemDef(s.id);
    if (!def || def.maxDurability <= 0) return false;
    s.durability = (s.durability ?? def.maxDurability) - amount;
    if (s.durability <= 0) {
      this.inventory[this.selectedHotbar] = null;
      return true;
    }
    return false;
  }

  addExhaustion(amount: number): void {
    if (this.gamemode !== 'survival') return;
    this.exhaustion += amount;
    while (this.exhaustion >= 4) {
      this.exhaustion -= 4;
      if (this.saturation > 0) {
        this.saturation = Math.max(0, this.saturation - 1);
      } else if (this.hunger > 0) {
        this.hunger = Math.max(0, this.hunger - 1);
      }
    }
  }

  addXp(points: number): void {
    const prevLevel = this.xpLevel;
    this.score += points;
    let cur = this.xpProgress * this.xpToNextLevel() + points;
    while (cur >= this.xpToNextLevel()) {
      cur -= this.xpToNextLevel();
      this.xpLevel++;
    }
    this.xpProgress = cur / this.xpToNextLevel();
    if (this.xpLevel > prevLevel) {
      this.onLevelUp?.(this.xpLevel);
    }
  }

  xpToNextLevel(): number {
    if (this.xpLevel >= 30) return 112 + (this.xpLevel - 30) * 9;
    if (this.xpLevel >= 15) return 37 + (this.xpLevel - 15) * 5;
    return 7 + this.xpLevel * 2;
  }

  takeDamage(rawAmount: number, source: string, kbX = 0, kbZ = 0, ignoreArmor = false): boolean {
    if (this.gamemode !== 'survival' || this.health <= 0) return false;
    const differenceWindow = this.invulnTimer > 10;
    if (differenceWindow && rawAmount <= this.lastDamageAmount) return false;

    const incomingDamage = rawAmount;
    const unmitigatedDamage = differenceWindow ? rawAmount - this.lastDamageAmount : rawAmount;
    let dmg = unmitigatedDamage;
    if (!ignoreArmor) {
      const armor = this.getArmorPoints();
      const toughness = this.getArmorToughness();
      const armorReduction = clamp(Math.max(armor / 5, armor - unmitigatedDamage / (2 + toughness / 4)), 0, 20);
      dmg = unmitigatedDamage * (1 - armorReduction / 25);
      // Damage armor durability
      for (let i = 0; i < 4; i++) {
        const piece = this.armor[i];
        if (!piece) continue;
        const def = getItemDef(piece.id);
        if (def && def.maxDurability > 0) {
          piece.durability = (piece.durability ?? def.maxDurability) - Math.max(1, Math.ceil(unmitigatedDamage / 4));
          if (piece.durability <= 0) this.armor[i] = null;
        }
      }
    }

    this.health = Math.max(0, this.health - dmg);
    this.hurtTimer = 0.4;
    this.invulnTimer = 20;
    this.lastDamageAmount = incomingDamage;
    if (kbX !== 0 || kbZ !== 0) {
      this.vx = this.vx * 0.5 + kbX;
      this.vy = this.vy * 0.5 + 0.36;
      this.vz = this.vz * 0.5 + kbZ;
    }
    this.onDamage?.(dmg, source);
    return true;
  }

  kill(cause: string): void {
    if (this.health <= 0) return;
    this.health = 0;
    this.hurtTimer = 0.4;
    this.invulnTimer = 0;
    this.lastDamageAmount = 0;
    this.onDamage?.(0, cause);
  }

  private collectCollisionBoxes(world: PhysicsWorldView, area: AABB): AABB[] {
    const boxes: AABB[] = [];
    const x0 = Math.floor(area.minX) - 1;
    const y0 = Math.floor(area.minY) - 1;
    const z0 = Math.floor(area.minZ) - 1;
    const x1 = Math.floor(area.maxX) + 1;
    const y1 = Math.floor(area.maxY) + 1;
    const z1 = Math.floor(area.maxZ) + 1;

    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const id = world.getBlock(x, y, z);
          if (id === BlockId.Air) continue;
          const localBoxes = getBlockCollisionBoxes(id, world.getMeta(x, y, z));
          for (const lb of localBoxes) {
            boxes.push({
              minX: x + lb.minX,
              minY: y + lb.minY,
              minZ: z + lb.minZ,
              maxX: x + lb.maxX,
              maxY: y + lb.maxY,
              maxZ: z + lb.maxZ,
            });
          }
        }
      }
    }
    return boxes;
  }

  private intersectsBlock(world: PhysicsWorldView, blockId: number, area: AABB): boolean {
    for (let y = Math.floor(area.minY); y <= Math.floor(area.maxY - 1e-6); y++) {
      for (let z = Math.floor(area.minZ); z <= Math.floor(area.maxZ - 1e-6); z++) {
        for (let x = Math.floor(area.minX); x <= Math.floor(area.maxX - 1e-6); x++) {
          if (world.getBlock(x, y, z) === blockId) return true;
        }
      }
    }
    return false;
  }

  private applyFluidCurrent(world: PhysicsWorldView, fluidId: number): void {
    const wx = Math.floor(this.x);
    const wy = Math.floor(this.y + 0.1);
    const wz = Math.floor(this.z);
    const level = world.getMeta(wx, wy, wz) & 7;
    let flowX = 0;
    let flowZ = 0;
    for (const [dx, dz] of HORIZONTAL_DIRECTIONS) {
      const nx = wx + dx;
      const nz = wz + dz;
      if (world.getBlock(nx, wy, nz) !== fluidId) continue;
      const neighborMeta = world.getMeta(nx, wy, nz);
      const neighborLevel = neighborMeta & 7;
      const difference = neighborLevel - level;
      flowX += dx * difference;
      flowZ += dz * difference;
    }
    const length = Math.hypot(flowX, flowZ);
    if (length > 0) {
      const strength = fluidId === BlockId.Lava ? 0.006 : 0.014;
      this.vx += (flowX / length) * strength;
      this.vz += (flowZ / length) * strength;
    }
  }

  private jumpFromGround(): void {
    this.vy = Math.max(this.vy, 0.42);
    this.onGround = false;
    if (this.isSprinting) {
      this.vx -= Math.sin(this.yaw) * 0.2;
      this.vz -= Math.cos(this.yaw) * 0.2;
      this.addExhaustion(0.2);
    } else {
      this.addExhaustion(0.05);
    }
  }

  private moveWithCollision(world: PhysicsWorldView, dx: number, dy: number, dz: number): void {
    if (this.gamemode === 'spectator') {
      this.x += dx;
      this.y += dy;
      this.z += dz;
      return;
    }

    const hw = Player.WIDTH * 0.5;
    const h = this.isSwimming ? 0.6 : this.isSneaking ? Player.SNEAK_HEIGHT : Player.HEIGHT;

    // Sneak edge clamping: prevent walking off ledges while sneaking on ground
    if (this.isSneaking && this.onGround && !this.isFlying && dy <= 0) {
      const step = 0.05;
      while (dx !== 0) {
        const testBox: AABB = {
          minX: this.x + dx - hw,
          minY: this.y - 0.6,
          minZ: this.z - hw,
          maxX: this.x + dx + hw,
          maxY: this.y,
          maxZ: this.z + hw,
        };
        if (this.collectCollisionBoxes(world, testBox).some((b) => b.maxY > testBox.minY && b.minY < testBox.maxY && b.maxX > testBox.minX && b.minX < testBox.maxX && b.maxZ > testBox.minZ && b.minZ < testBox.maxZ)) {
          break;
        }
        if (Math.abs(dx) <= step) { dx = 0; break; }
        dx -= Math.sign(dx) * step;
      }
      while (dz !== 0) {
        const testBox: AABB = {
          minX: this.x + dx - hw,
          minY: this.y - 0.6,
          minZ: this.z + dz - hw,
          maxX: this.x + dx + hw,
          maxY: this.y,
          maxZ: this.z + dz + hw,
        };
        if (this.collectCollisionBoxes(world, testBox).some((b) => b.maxY > testBox.minY && b.minY < testBox.maxY && b.maxX > testBox.minX && b.minX < testBox.maxX && b.maxZ > testBox.minZ && b.minZ < testBox.maxZ)) {
          break;
        }
        if (Math.abs(dz) <= step) { dz = 0; break; }
        dz -= Math.sign(dz) * step;
      }
    }

    const sweepArea: AABB = {
      minX: this.x - hw + Math.min(0, dx) - 0.2,
      minY: this.y + Math.min(0, dy) - 0.2,
      minZ: this.z - hw + Math.min(0, dz) - 0.2,
      maxX: this.x + hw + Math.max(0, dx) + 0.2,
      maxY: this.y + h + Math.max(0, dy) + Player.STEP_HEIGHT + 0.2,
      maxZ: this.z + hw + Math.max(0, dz) + 0.2,
    };
    const boxes = this.collectCollisionBoxes(world, sweepArea);

    const resolveAxis = (
      curX: number, curY: number, curZ: number,
      adx: number, ady: number, adz: number
    ): { x: number; y: number; z: number; hitX: boolean; hitY: boolean; hitZ: boolean } => {
      let cx = curX, cy = curY, cz = curZ;
      let hitX = false, hitY = false, hitZ = false;

      // Y axis
      let ny = ady;
      for (const b of boxes) {
        if (cx + hw > b.minX && cx - hw < b.maxX && cz + hw > b.minZ && cz - hw < b.maxZ) {
          if (ny > 0 && cy + h <= b.minY + 1e-5 && cy + h + ny > b.minY) {
            ny = b.minY - (cy + h);
            hitY = true;
          } else if (ny < 0 && cy >= b.maxY - 1e-5 && cy + ny < b.maxY) {
            ny = b.maxY - cy;
            hitY = true;
          }
        }
      }
      cy += ny;

      // X axis
      let nx = adx;
      for (const b of boxes) {
        if (cy + h > b.minY && cy < b.maxY && cz + hw > b.minZ && cz - hw < b.maxZ) {
          if (nx > 0 && cx + hw <= b.minX + 1e-5 && cx + hw + nx > b.minX) {
            nx = b.minX - (cx + hw);
            hitX = true;
          } else if (nx < 0 && cx - hw >= b.maxX - 1e-5 && cx - hw + nx < b.maxX) {
            nx = b.maxX - (cx - hw);
            hitX = true;
          }
        }
      }
      cx += nx;

      // Z axis
      let nz = adz;
      for (const b of boxes) {
        if (cy + h > b.minY && cy < b.maxY && cx + hw > b.minX && cx - hw < b.maxX) {
          if (nz > 0 && cz + hw <= b.minZ + 1e-5 && cz + hw + nz > b.minZ) {
            nz = b.minZ - (cz + hw);
            hitZ = true;
          } else if (nz < 0 && cz - hw >= b.maxZ - 1e-5 && cz - hw + nz < b.maxZ) {
            nz = b.maxZ - (cz - hw);
            hitZ = true;
          }
        }
      }
      cz += nz;

      return { x: cx, y: cy, z: cz, hitX, hitY, hitZ };
    };

    const origOnGround = this.onGround;
    const baseRes = resolveAxis(this.x, this.y, this.z, dx, dy, dz);

    // Step-up support for slabs & stairs (up to 0.6 blocks)
    if (origOnGround && (baseRes.hitX || baseRes.hitZ)) {
      const stepRes = resolveAxis(this.x, this.y, this.z, dx, Player.STEP_HEIGHT, dz);
      const dropRes = resolveAxis(stepRes.x, stepRes.y, stepRes.z, 0, -Player.STEP_HEIGHT, 0);
      const baseDistSq = (baseRes.x - this.x) ** 2 + (baseRes.z - this.z) ** 2;
      const stepDistSq = (dropRes.x - this.x) ** 2 + (dropRes.z - this.z) ** 2;
      if (dropRes.hitY && stepDistSq > baseDistSq + 1e-4) {
        this.x = dropRes.x;
        this.y = dropRes.y;
        this.z = dropRes.z;
        this.onGround = true;
        this.vy = 0;
        if (dropRes.hitX) this.vx = 0;
        if (dropRes.hitZ) this.vz = 0;
        return;
      }
    }

    this.x = baseRes.x;
    this.y = baseRes.y;
    this.z = baseRes.z;
    if (baseRes.hitX) this.vx = 0;
    if (baseRes.hitZ) this.vz = 0;
    if (baseRes.hitY) {
      if (dy < 0) {
        this.onGround = true;
      }
      this.vy = 0;
    } else if (dy !== 0) {
      this.onGround = false;
    }
  }

  /**
   * Runs one 20 TPS (0.05s) physics & survival tick.
   */
  tick(world: PhysicsWorldView, input: PlayerInput): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevZ = this.z;

    if (this.jumpCooldownTicks > 0) this.jumpCooldownTicks--;
    if (this.flightToggleTicks > 0) this.flightToggleTicks--;
    if (!input.jump) this.jumpCooldownTicks = 0;

    if (this.invulnTimer > 0) {
      this.invulnTimer--;
      if (this.invulnTimer === 0) this.lastDamageAmount = 0;
    }
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - 0.05);
    const standingInPortal =
      world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.6), Math.floor(this.z)) === BlockId.NetherPortal;
    if (this.portalCooldown > 0 && !standingInPortal) this.portalCooldown--;
    if (this.swingTimer > 0) this.swingTimer = Math.max(0, this.swingTimer - 0.16);

    const feetBlock = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z));
    const bodyBlock = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.8), Math.floor(this.z));

    const prevInWater = this.inWater;
    const interactionBox: AABB = {
      minX: this.x - Player.WIDTH * 0.5,
      minY: this.y,
      minZ: this.z - Player.WIDTH * 0.5,
      maxX: this.x + Player.WIDTH * 0.5,
      maxY: this.y + Player.HEIGHT,
      maxZ: this.z + Player.WIDTH * 0.5,
    };
    this.inWater = this.intersectsBlock(world, BlockId.Water, interactionBox);
    this.inLava = this.intersectsBlock(world, BlockId.Lava, interactionBox);
    this.onLadder =
      this.intersectsBlock(world, BlockId.Ladder, interactionBox) ||
      this.intersectsBlock(world, BlockId.Vines, interactionBox);

    if (!prevInWater && this.inWater && this.vy < -0.25) {
      this.onSplash?.(this.x, this.y, this.z);
    }

    const wantsSneaking = input.sneak && !this.isFlying && !this.inWater;
    if (wantsSneaking) {
      this.isSneaking = true;
    } else if (this.isSneaking) {
      const standingBox: AABB = { ...interactionBox, maxY: this.y + Player.HEIGHT };
      this.isSneaking = this.collectCollisionBoxes(world, standingBox).some((box) => aabbIntersects(box, standingBox));
    } else {
      this.isSneaking = false;
    }
    this.isSprinting =
      input.sprint &&
      input.forward > 0 &&
      !this.isSneaking &&
      this.bowChargeTicks === 0 &&
      this.eatTicks === 0 &&
      (this.gamemode !== 'survival' || this.hunger > 6) &&
      !this.inLava;
    const ordinaryEyeBlock = world.getBlock(
      Math.floor(this.x),
      Math.floor(this.y + Player.EYE_HEIGHT),
      Math.floor(this.z)
    );
    const headSpace: AABB = { ...interactionBox, minY: this.y + Player.SNEAK_HEIGHT };
    const lowCeiling = this.collectCollisionBoxes(world, headSpace).some((box) => aabbIntersects(box, headSpace));
    this.isSwimming = this.inWater && this.isSprinting && !this.isFlying &&
      (ordinaryEyeBlock === BlockId.Water || lowCeiling);
    const eyeBlock = world.getBlock(Math.floor(this.x), Math.floor(this.y + this.getEyeHeight()), Math.floor(this.z));
    this.eyesInWater = eyeBlock === BlockId.Water;
    this.eyesInLava = eyeBlock === BlockId.Lava;

    // Apply the 26.3 client input friction and square-movement correction before rotation.
    let moveForward = input.forward;
    let moveStrafe = input.strafe;
    const rawInputLength = Math.hypot(moveForward, moveStrafe);
    if (rawInputLength > 1) {
      moveForward /= rawInputLength;
      moveStrafe /= rawInputLength;
    }
    if (rawInputLength > 0) {
      let inputScale = 0.98;
      if (this.bowChargeTicks > 0 || this.eatTicks > 0) inputScale *= 0.2;
      if (this.isSneaking) inputScale *= 0.3;
      moveForward *= inputScale;
      moveStrafe *= inputScale;

      const modifiedInputLength = Math.hypot(moveForward, moveStrafe);
      const directionForward = Math.abs(moveForward / modifiedInputLength);
      const directionStrafe = Math.abs(moveStrafe / modifiedInputLength);
      const tangent = Math.min(directionForward, directionStrafe) / Math.max(directionForward, directionStrafe);
      const squareMovementFactor = Math.sqrt(1 + tangent * tangent);
      const correctedLength = Math.min(modifiedInputLength * squareMovementFactor, 1);
      moveForward = (moveForward / modifiedInputLength) * correctedLength;
      moveStrafe = (moveStrafe / modifiedInputLength) * correctedLength;
    }

    // Movement vector in horizontal plane
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const wishX = fwdX * moveForward + rightX * moveStrafe;
    const wishZ = fwdZ * moveForward + rightZ * moveStrafe;

    if (this.isFlying || this.gamemode === 'spectator') {
      const flyingSpeed = this.isSprinting ? 0.1 : 0.05;
      this.vx += wishX * flyingSpeed;
      this.vz += wishZ * flyingSpeed;
      this.vy += (Number(input.jump) - Number(input.sneak)) * 0.15;
      const originalMovementY = this.vy;
      this.fallDistance = 0;
      this.moveWithCollision(world, this.vx, this.vy, this.vz);
      this.vx *= 0.91;
      this.vz *= 0.91;
      this.vy = originalMovementY * 0.6;
      if (this.onGround && this.gamemode === 'creative') this.isFlying = false;
    } else if (this.inWater || this.inLava) {
      if (input.jump) this.vy += 0.04;
      else if (this.inWater && input.sneak) this.vy -= 0.04;

      if (this.inWater && this.isSwimming) {
        const lookAngleY = Math.sin(this.pitch);
        const bodyInWater = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.9), Math.floor(this.z)) === BlockId.Water;
        if (lookAngleY <= 0 || input.jump || bodyInWater) {
          const multiplier = lookAngleY < -0.2 ? 0.085 : 0.06;
          this.vy += (lookAngleY - this.vy) * multiplier;
        }
      }

      this.vx += wishX * 0.02;
      this.vz += wishZ * 0.02;
      if (this.onLadder) {
        this.vy = input.jump ? 0.2 : input.forward !== 0 || input.strafe !== 0 ? 0.15 : input.sneak ? 0 : -0.02;
        this.fallDistance = 0;
      }
      if (this.inWater) this.applyFluidCurrent(world, BlockId.Water);
      if (this.inLava) this.applyFluidCurrent(world, BlockId.Lava);
      this.moveWithCollision(world, this.vx, this.vy, this.vz);
      if (this.inLava && !this.inWater) {
        this.vx *= 0.5;
        this.vy *= this.eyesInLava ? 0.5 : 0.8;
        this.vz *= 0.5;
        if (!this.eyesInLava && !this.isSprinting) this.vy -= 0.005;
        this.vy -= 0.02;
        this.fallDistance *= 0.5;
      } else {
        const waterSlowDown = this.isSprinting ? 0.9 : 0.8;
        this.vx *= waterSlowDown;
        this.vy *= 0.8;
        this.vz *= waterSlowDown;
        if (!this.isSprinting) this.vy -= 0.005;
        this.fallDistance = 0;
      }
    } else {
      // Standard Minecraft ground / air physics (blocks/tick)
      const inCobweb = feetBlock === BlockId.Cobweb || bodyBlock === BlockId.Cobweb;
      const underBlock = world.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z));
      const onSoulSand =
        this.onGround && (feetBlock === BlockId.SoulSand || underBlock === BlockId.SoulSand);
      const iceSlip =
        this.onGround &&
        (underBlock === BlockId.Ice || underBlock === BlockId.PackedIce);
      const slipperiness = this.onGround ? (iceSlip ? 0.98 : 0.6) : 1;
      const baseAccel = this.onGround
        ? 0.1 * (slipperiness > 0.6 ? 0.216 / (slipperiness * slipperiness * slipperiness) : 1)
        : this.isSprinting ? 0.026 : 0.02;
      const sprintMultiplier = this.onGround && this.isSprinting ? 1.3 : 1;
      const accel = baseAccel * sprintMultiplier * (onSoulSand ? 0.4 : 1);
      this.vx += wishX * accel;
      this.vz += wishZ * accel;

      if (this.onLadder) {
        this.vx = clamp(this.vx, -0.15, 0.15);
        this.vz = clamp(this.vz, -0.15, 0.15);
        this.vy = Math.max(this.vy, -0.15);
        if (input.jump) this.vy = 0.2;
        else if (input.forward !== 0 || input.strafe !== 0) this.vy = 0.15;
        else if (input.sneak) this.vy = 0;
        this.fallDistance = 0;
      } else {
        if (input.jump && this.onGround && this.jumpCooldownTicks === 0) {
          this.jumpCooldownTicks = 10;
          this.jumpFromGround();
        }
      }

      if (inCobweb) {
        this.vx *= 0.25;
        this.vy *= 0.05;
        this.vz *= 0.25;
        this.fallDistance = 0;
      }

      const preY = this.y;
      const wasOnGround = this.onGround;
      this.moveWithCollision(world, this.vx, this.vy, this.vz);

      if (this.y < preY && !wasOnGround && !this.onLadder) {
        this.fallDistance += preY - this.y;
      }

      if (this.onGround) {
        const groundY = Math.floor(this.y - 0.2);
        const groundBlock = world.getBlock(Math.floor(this.x), groundY, Math.floor(this.z));
        const bouncesOnBed = groundBlock === BlockId.Bed && this.fallDistance > 0 && !input.sneak;
        if (this.fallDistance > 3.0 && !this.inWater && groundBlock !== BlockId.Bed) {
          const reduction = groundBlock === BlockId.HayBale ? 0.2 : 1;
          const fallDmg = Math.ceil((this.fallDistance - 3.0) * reduction);
          if (fallDmg > 0) {
            this.takeDamage(fallDmg, 'fall', 0, 0, true);
          }
        }
        if (bouncesOnBed) {
          this.vy = 0.66;
          this.onGround = false;
        }
        this.fallDistance = 0;
      }

      // Gravity & Drag
      this.vy -= 0.08;
      this.vy *= 0.98;
      const horizDrag = this.onGround ? slipperiness * 0.91 : 0.91;
      this.vx *= horizDrag;
      this.vz *= horizDrag;
    }

    // Walk bobbing & step sound distance
    const hDist = Math.hypot(this.x - this.prevX, this.z - this.prevZ);
    if (!this.isFlying && hDist > 0.005) {
      if (this.onGround) {
        this.walkDistance += hDist;
        this.stepSoundDist += hDist;
        if (this.stepSoundDist > 1.8) {
          this.stepSoundDist = 0;
          const under = world.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z));
          if (under !== BlockId.Air) this.onStepSound?.(under);
        }
      }
      this.addExhaustion(hDist * (this.isSprinting ? 0.1 : this.inWater ? 0.01 : 0));
    }

    // Survival vitals: drowning, fire, lava, hunger regen & starvation
    if (this.gamemode === 'survival') {
      if (this.eyesInWater) {
        this.air = Math.max(-20, this.air - 1);
        if (this.air <= -20) {
          this.air = 0;
          this.takeDamage(2, 'drown', 0, 0, true);
        }
      } else {
        this.air = Math.min(300, this.air + 4);
      }

      if (this.inLava) {
        this.fireTicks = 300;
        this.takeDamage(4, 'lava', 0, 0, false);
      } else if (
        this.inWater ||
        ((world.weather === 'rain' || world.weather === 'thunder') &&
          (world.getSkyLight?.(Math.floor(this.x), Math.floor(this.y + Player.HEIGHT), Math.floor(this.z)) ?? 0) >= 12)
      ) {
        this.fireTicks = 0;
      }

      if (this.intersectsBlock(world, BlockId.Fire, this.getAABB())) {
        this.takeDamage(1, 'fire', 0, 0, false);
        this.fireTicks = 160;
      } else {
        // Cactus hurts on contact from any side (slightly expanded AABB)
        const pBox = this.getAABB();
        let touchedCactus = false;
        const cx0 = Math.floor(pBox.minX - 0.05);
        const cx1 = Math.floor(pBox.maxX + 0.05);
        const cy0 = Math.floor(pBox.minY);
        const cy1 = Math.floor(pBox.maxY);
        const cz0 = Math.floor(pBox.minZ - 0.05);
        const cz1 = Math.floor(pBox.maxZ + 0.05);
        for (let cy = cy0; cy <= cy1 && !touchedCactus; cy++) {
          for (let cz = cz0; cz <= cz1 && !touchedCactus; cz++) {
            for (let cx = cx0; cx <= cx1; cx++) {
              if (world.getBlock(cx, cy, cz) === BlockId.Cactus) {
                touchedCactus = true;
                break;
              }
            }
          }
        }
        if (touchedCactus) {
          this.takeDamage(1, 'cactus', 0, 0, false);
        }
        const groundBlock = world.getBlock(Math.floor(this.x), Math.floor(this.y - 0.2), Math.floor(this.z));
        if (groundBlock === BlockId.MagmaBlock) {
          this.takeDamage(1, 'magma', 0, 0, false);
          this.fireTicks = Math.max(this.fireTicks, 40);
        }
      }

      if (this.fireTicks > 0) {
        this.fireTicks--;
        if (this.fireTicks % 20 === 0) {
          this.takeDamage(1, 'fire', 0, 0, false);
        }
      }

      // Natural health regeneration
      if (this.health > 0 && this.health < this.maxHealth && this.hunger >= 18) {
        this.regenTimer++;
        const rate = this.hunger === 20 && this.saturation > 0 ? 10 : 80;
        if (this.regenTimer >= rate) {
          this.regenTimer = 0;
          this.health = Math.min(this.maxHealth, this.health + 1);
          this.addExhaustion(6.0);
        }
      } else {
        this.regenTimer = 0;
      }

      // Starvation
      if (this.hunger <= 0 && this.health > 1) {
        this.starveTimer++;
        if (this.starveTimer >= 80) {
          this.starveTimer = 0;
          this.takeDamage(1, 'starve', 0, 0, true);
        }
      } else {
        this.starveTimer = 0;
      }

      // Void damage
      if (this.y < -16) {
        this.takeDamage(4, 'void', 0, 0, true);
      }
    }

    if (this.gamemode !== 'survival' && this.fireTicks > 0) {
      this.fireTicks = Math.max(0, this.fireTicks - 1);
    }
  }

  serialize(): SerializedPlayer {
    return {
      x: this.x,
      y: this.y,
      z: this.z,
      yaw: this.yaw,
      pitch: this.pitch,
      dimension: this.dimension,
      gamemode: this.gamemode,
      health: this.health,
      hunger: this.hunger,
      saturation: this.saturation,
      air: this.air,
      xpLevel: this.xpLevel,
      xpProgress: this.xpProgress,
      selectedHotbar: this.selectedHotbar,
      spawnX: this.spawnX,
      spawnY: this.spawnY,
      spawnZ: this.spawnZ,
      hasBedSpawn: this.hasBedSpawn,
      isFlying: this.isFlying,
      fireTicks: this.fireTicks,
      fallDistance: this.fallDistance,
      exhaustion: this.exhaustion,
      score: this.score,
      inventory: this.inventory.map((s) => (s ? { ...s } : null)),
      armor: this.armor.map((s) => (s ? { ...s } : null)),
    };
  }

  resetUseState(): void {
    this.bowChargeTicks = 0;
    this.eatTicks = 0;
  }

  load(data: SerializedPlayer): void {
    this.x = this.prevX = data.x;
    this.y = this.prevY = data.y;
    this.z = this.prevZ = data.z;
    this.yaw = data.yaw;
    this.pitch = data.pitch;
    this.dimension = data.dimension;
    this.gamemode = data.gamemode;
    this.health = data.health;
    this.hunger = data.hunger;
    this.saturation = data.saturation;
    this.air = data.air;
    this.isFlying = data.isFlying ?? false;
    this.fireTicks = data.fireTicks ?? 0;
    this.fallDistance = data.fallDistance ?? 0;
    this.exhaustion = data.exhaustion ?? 0;
    this.score = data.score ?? 0;
    this.xpLevel = data.xpLevel;
    this.xpProgress = data.xpProgress;
    this.selectedHotbar = data.selectedHotbar;
    this.spawnX = data.spawnX;
    this.spawnY = data.spawnY;
    this.spawnZ = data.spawnZ;
    this.hasBedSpawn = data.hasBedSpawn ?? false;
    this.inventory = data.inventory.map((s) => (s ? { ...s } : null));
    while (this.inventory.length < 36) this.inventory.push(null);
    this.armor = data.armor.map((s) => (s ? { ...s } : null));
    while (this.armor.length < 4) this.armor.push(null);
    this.vx = this.vy = this.vz = 0;
    this.onGround = false;
    this.jumpCooldownTicks = 0;
    this.flightToggleTicks = 0;
    this.isSprinting = false;
    this.isSneaking = false;
    this.isSwimming = false;
    this.inWater = false;
    this.inLava = false;
    this.eyesInWater = false;
    this.eyesInLava = false;
    this.onLadder = false;
    this.hurtTimer = 0;
    this.invulnTimer = 0;
    this.lastDamageAmount = 0;
    this.regenTimer = 0;
    this.starveTimer = 0;
    this.portalCooldown = 0;
    this.portalTimer = 0;
    this.swingTimer = 0;
    this.walkDistance = 0;
    this.stepSoundDist = 0;
    this.resetUseState();
  }
}
