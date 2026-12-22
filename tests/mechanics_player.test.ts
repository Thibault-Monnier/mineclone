import { describe, expect, it } from 'vitest';
import { BlockId } from '../src/registry/blocks';
import { getAttackCooldownTicks, getItemDef, ItemId } from '../src/registry/items';
import {
  collapseNetherPortal,
  MechanicsWorld,
  tickFluidAt,
  tryIgniteNetherPortal,
  updateRedstoneAround,
} from '../src/engine/BlockMechanics';
import { Player } from '../src/engine/Player';
import { World } from '../src/engine/World';

describe('Block Mechanics, Redstone, Fluids, Portals & Player', () => {
  it('uses Minecraft attack speeds for the held tool', () => {
    expect(getItemDef(ItemId.WoodenSword)?.attackSpeed).toBe(1.6);
    expect(getItemDef(ItemId.WoodenSword)?.attackDamage).toBe(4);
    expect(getItemDef(ItemId.IronPickaxe)?.attackSpeed).toBe(1.2);
    expect(getItemDef(ItemId.WoodenShovel)?.attackDamage).toBe(2.5);
    expect(getItemDef(ItemId.WoodenAxe)?.attackSpeed).toBe(0.8);
    expect(getItemDef(ItemId.WoodenAxe)?.attackDamage).toBe(7);
    expect(getItemDef(ItemId.DiamondHoe)?.attackSpeed).toBe(4);
    expect(getAttackCooldownTicks(ItemId.WoodenSword)).toBe(13);
    expect(getAttackCooldownTicks(ItemId.WoodenAxe)).toBe(25);
  });

  it('keeps eating progress continuous across the full use duration', () => {
    const player = new Player();
    player.eatTicks = 9;
    const before = player.getEatProgress();
    player.eatTicks = 10;
    const middle = player.getEatProgress();
    player.eatTicks = 11;

    expect(before).toBeLessThan(middle);
    expect(middle).toBeLessThan(player.getEatProgress());
    expect(middle).toBeCloseTo(10 / Player.EAT_DURATION_TICKS);

    player.eatTicks = Player.EAT_DURATION_TICKS + 1;
    expect(player.getEatProgress()).toBe(1);
    player.eatTicks = 0;
    expect(player.getEatProgress()).toBe(0);
  });

  it('uses Minecraft exhaustion for natural regeneration', () => {
    const player = new Player();
    player.health = 19;
    player.saturation = 2;
    player.y = player.prevY = 64;
    player.onGround = true;
    const world = {
      getBlock: (_x: number, y: number) => y === 63 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };

    for (let i = 0; i < 10; i++) {
      player.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });
    }

    expect(player.health).toBe(20);
    expect(player.saturation).toBe(1);
  });

  it('uses toughness-aware armor, proportional durability loss, and Java hurt resistance', () => {
    const armoredPlayer = new Player();
    armoredPlayer.armor = [
      { id: ItemId.DiamondHelmet, count: 1 },
      { id: ItemId.DiamondChestplate, count: 1 },
      { id: ItemId.DiamondLeggings, count: 1 },
      { id: ItemId.DiamondBoots, count: 1 },
    ];
    const helmet = getItemDef(ItemId.DiamondHelmet)!;
    armoredPlayer.armor[0]!.durability = helmet.maxDurability;
    armoredPlayer.takeDamage(20, 'test');

    expect(armoredPlayer.health).toBe(12);
    expect(armoredPlayer.getArmorToughness()).toBe(8);
    expect(armoredPlayer.armor[0]?.durability).toBe(helmet.maxDurability - 5);

    const player = new Player();
    player.vx = 2;
    player.takeDamage(4, 'test', 1, -1, true);
    expect(player.vx).toBe(2);
    expect(player.vz).toBe(-1);
    expect(player.takeDamage(3, 'test')).toBe(false);
    player.takeDamage(6, 'test');
    expect(player.health).toBe(14);
    player.invulnTimer = 10;
    player.takeDamage(2, 'test');
    expect(player.health).toBe(12);
  });

  it('applies the vanilla sprint-jump impulse without an extra launch boost', () => {
    const makePlayer = () => {
      const player = new Player();
      player.x = player.prevX = 0.5;
      player.y = player.prevY = 64;
      player.z = player.prevZ = 0.5;
      player.onGround = true;
      return {
        player,
        world: {
          getBlock: (_x: number, y: number) => y < 64 ? BlockId.Stone : BlockId.Air,
          getMeta: () => 0,
        },
      };
    };
    const sprinting = makePlayer();
    const sprintJumping = makePlayer();

    sprinting.player.tick(sprinting.world, {
      forward: 1, strafe: 0, jump: false, sneak: false, sprint: true,
    });
    sprintJumping.player.tick(sprintJumping.world, {
      forward: 1, strafe: 0, jump: true, sneak: false, sprint: true,
    });

    expect(sprinting.player.z - sprintJumping.player.z).toBeCloseTo(0.2);
  });

  it('does not retrigger a held jump early after landing on an obstacle', () => {
    const player = new Player();
    player.x = player.prevX = 0.5;
    player.y = player.prevY = 64;
    player.z = player.prevZ = 4.5;
    player.onGround = true;
    const world = {
      getBlock: (_x: number, y: number, z: number) =>
        y < 64 || (y === 64 && z === 0) ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };
    const sprintInput = { forward: 1, strafe: 0, jump: false, sneak: false, sprint: true };
    for (let i = 0; i < 10; i++) player.tick(world, sprintInput);

    const jumpTicks: number[] = [];
    for (let tick = 1; tick <= 12; tick++) {
      player.tick(world, { ...sprintInput, jump: true });
      if (player.vy > 0.3) jumpTicks.push(tick);
    }

    expect(jumpTicks.length).toBeGreaterThan(1);
    expect(jumpTicks[1]! - jumpTicks[0]!).toBeGreaterThanOrEqual(10);
  });

  it('keeps walking, sprinting, and sprint-jumping at distinct Minecraft-like speeds', () => {
    const makePlayer = () => {
      const player = new Player();
      player.x = player.prevX = 0.5;
      player.y = player.prevY = 64;
      player.z = player.prevZ = 0.5;
      player.onGround = true;
      const world = {
        getBlock: (_x: number, y: number) => y < 64 ? BlockId.Stone : BlockId.Air,
        getMeta: () => 0,
      };
      return { player, world };
    };
    const speedAfterTicks = (sprint: boolean, jump: boolean, ticks: number) => {
      const { player, world } = makePlayer();
      for (let i = 0; i < ticks; i++) {
        player.tick(world, { forward: 1, strafe: 0, jump, sneak: false, sprint });
      }
      return Math.hypot(player.x - player.prevX, player.z - player.prevZ) * 20;
    };

    const walkingSpeed = speedAfterTicks(false, false, 40);
    const sprintSpeed = speedAfterTicks(true, false, 40);
    const sprintJumpSpeed = speedAfterTicks(true, true, 8);
    const distanceAfterEightTicks = (jump: boolean) => {
      const { player, world } = makePlayer();
      for (let i = 0; i < 8; i++) {
        player.tick(world, { forward: 1, strafe: 0, jump, sneak: false, sprint: true });
      }
      return Math.hypot(player.x - 0.5, player.z - 0.5);
    };

    expect(walkingSpeed).toBeCloseTo(4.317, 2);
    expect(sprintSpeed).toBeCloseTo(5.612, 2);
    expect(sprintJumpSpeed).toBeGreaterThan(sprintSpeed * 1.05);
    expect(sprintJumpSpeed).toBeLessThan(sprintSpeed * 1.15);
    expect(distanceAfterEightTicks(true)).toBeGreaterThan(distanceAfterEightTicks(false) * 1.1);
  });

  it('uses Minecraft input friction and square movement for diagonal input', () => {
    const speed = (forward: number, strafe: number) => {
      const player = new Player();
      player.x = player.prevX = 0.5;
      player.y = player.prevY = 64;
      player.z = player.prevZ = 0.5;
      player.onGround = true;
      const world = {
        getBlock: (_x: number, y: number) => y < 64 ? BlockId.Stone : BlockId.Air,
        getMeta: () => 0,
      };

      for (let i = 0; i < 40; i++) {
        player.tick(world, { forward, strafe, jump: false, sneak: false, sprint: false });
      }

      return Math.hypot(player.x - player.prevX, player.z - player.prevZ) * 20;
    };

    const straightSpeed = speed(1, 0);
    const diagonalSpeed = speed(1, 1);
    expect(straightSpeed).toBeCloseTo(4.317, 2);
    expect(diagonalSpeed / straightSpeed).toBeCloseTo(1 / 0.98, 2);
  });

  it('matches Minecraft creative flight speed, vertical input, and momentum retention', () => {
    const world = { getBlock: () => BlockId.Air, getMeta: () => 0 };
    const flightSpeed = (sprint: boolean) => {
      const player = new Player();
      player.x = player.prevX = 0.5;
      player.y = player.prevY = 64;
      player.z = player.prevZ = 0.5;
      player.gamemode = 'creative';
      player.isFlying = true;

      for (let i = 0; i < 100; i++) {
        player.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint });
      }

      return Math.hypot(player.vx, player.vz) * 20;
    };

    expect(flightSpeed(false)).toBeCloseTo((0.05 * 0.98 * 0.91 * 20) / (1 - 0.91), 2);
    expect(flightSpeed(true)).toBeCloseTo((0.1 * 0.98 * 0.91 * 20) / (1 - 0.91), 2);

    const player = new Player();
    player.gamemode = 'creative';
    player.isFlying = true;
    player.vy = 1;
    player.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });
    expect(player.vy).toBeCloseTo(0.6);

    const ascending = new Player();
    ascending.gamemode = 'creative';
    ascending.isFlying = true;
    ascending.y = ascending.prevY = 64;
    for (let i = 0; i < 100; i++) {
      ascending.tick(world, { forward: 0, strafe: 0, jump: true, sneak: false, sprint: false });
    }
    expect((ascending.y - ascending.prevY) * 20).toBeCloseTo(7.5, 1);
  });

  it('toggles creative flight only on a second jump within seven ticks', () => {
    const player = new Player();
    player.gamemode = 'creative';
    player.x = player.prevX = 0.5;
    player.y = player.prevY = 64;
    player.z = player.prevZ = 0.5;
    player.onGround = true;
    const world = {
      getBlock: (_x: number, y: number) => y < 64 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };
    const idleInput = { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false };

    player.handleJumpKeyPress();
    for (let i = 0; i < 6; i++) player.tick(world, idleInput);
    player.handleJumpKeyPress();

    expect(player.isFlying).toBe(true);
    expect(player.vy).toBeGreaterThanOrEqual(0.42);

    const tooLate = new Player();
    tooLate.gamemode = 'creative';
    tooLate.handleJumpKeyPress();
    for (let i = 0; i < 7; i++) tooLate.tick(world, idleInput);
    tooLate.handleJumpKeyPress();
    expect(tooLate.isFlying).toBe(false);
  });

  it('starts sprint-swimming underwater and moves faster than a normal swim', () => {
    const makePlayer = () => {
      const player = new Player();
      player.x = player.prevX = 0.5;
      player.y = player.prevY = 64;
      player.z = player.prevZ = 0.5;
      const world = {
        getBlock: (_x: number, y: number) => y < 50 ? BlockId.Stone : y <= 75 ? BlockId.Water : BlockId.Air,
        getMeta: () => 0,
      };
      return { player, world };
    };
    const swim = (sprint: boolean) => {
      const { player, world } = makePlayer();
      for (let i = 0; i < 100; i++) {
        player.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint });
      }
      return { speed: Math.hypot(player.x - player.prevX, player.z - player.prevZ) * 20, player };
    };

    const normalSwim = swim(false);
    const sprintSwim = swim(true);
    expect(sprintSwim.player.isSwimming).toBe(true);
    expect(sprintSwim.player.isSprinting).toBe(true);
    expect(sprintSwim.player.getAABB().maxY - sprintSwim.player.y).toBeCloseTo(0.6);
    expect(sprintSwim.player.getEyeHeight()).toBeCloseTo(0.4);
    expect(normalSwim.speed).toBeCloseTo(1.96, 2);
    expect(sprintSwim.speed).toBeCloseTo(3.92, 2);

    const descending = makePlayer();
    descending.player.tick(descending.world, { forward: 1, strafe: 0, jump: false, sneak: true, sprint: true });
    expect(descending.player.isSwimming).toBe(true);
    expect(descending.player.y).toBeLessThan(64);

    const ascending = makePlayer();
    ascending.player.tick(ascending.world, { forward: 1, strafe: 0, jump: true, sneak: false, sprint: true });
    expect(ascending.player.y).toBeGreaterThan(64);

    const lookingUp = makePlayer();
    lookingUp.player.pitch = Math.PI / 4;
    lookingUp.player.tick(lookingUp.world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: true });
    expect(lookingUp.player.y).toBeGreaterThan(64);
  });

  it('updates the eye-water state when sprint swimming begins', () => {
    const player = new Player();
    player.x = player.prevX = 0.5;
    player.y = player.prevY = 64;
    player.z = player.prevZ = 0.5;
    const world = {
      getBlock: (_x: number, y: number) => y === 64 ? BlockId.Water : y === 65 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };

    player.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: true });

    expect(player.isSwimming).toBe(true);
    expect(player.eyesInWater).toBe(true);
  });

  it('pauses portal cooldown while standing in a portal and resumes it after leaving', () => {
    const player = new Player();
    player.x = 0.5;
    player.y = 64;
    player.z = 0.5;
    player.portalCooldown = 2;
    let inPortal = true;
    const world = {
      getBlock: (_x: number, y: number) => y === 64 && inPortal ? BlockId.NetherPortal : BlockId.Air,
      getMeta: () => 0,
    };
    const input = { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false };

    player.tick(world, input);
    player.tick(world, input);
    expect(player.portalCooldown).toBe(2);

    inPortal = false;
    player.tick(world, input);
    expect(player.portalCooldown).toBe(1);
    player.tick(world, input);
    expect(player.portalCooldown).toBe(0);
  });

  it('is pushed by flowing fluid and hops out at the water surface', () => {
    const makePlayer = () => {
      const player = new Player();
      player.x = player.prevX = 0.5;
      player.y = player.prevY = 64;
      player.z = player.prevZ = 0.5;
      const world = {
        getBlock: (x: number, y: number) => y === 64 && (x === 0 || x === 1) ? BlockId.Water : BlockId.Air,
        getMeta: (x: number) => x === 1 ? 1 : 0,
      };
      return { player, world };
    };

    const currentPlayer = makePlayer();
    currentPlayer.player.tick(currentPlayer.world, {
      forward: 0,
      strafe: 0,
      jump: false,
      sneak: false,
      sprint: false,
    });
    expect(currentPlayer.player.x).toBeGreaterThan(0.5);

    const hoppingPlayer = makePlayer();
    hoppingPlayer.player.tick(hoppingPlayer.world, {
      forward: 0,
      strafe: 0,
      jump: true,
      sneak: false,
      sprint: false,
    });
    expect(hoppingPlayer.player.y).toBeGreaterThan(64);
  });

  it('climbs ladders while moving against them without holding jump', () => {
    const player = new Player();
    player.x = player.prevX = 0.5;
    player.y = player.prevY = 64;
    player.z = player.prevZ = 0.5;
    const world = {
      getBlock: (_x: number, y: number) => y >= 64 && y < 66 ? BlockId.Ladder : y < 64 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };

    player.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false });

    expect(player.onLadder).toBe(true);
    expect(player.y).toBeGreaterThan(64);
  });

  it('persists player survival and creative state while resetting transient state on load', () => {
    const savedPlayer = new Player();
    savedPlayer.gamemode = 'creative';
    savedPlayer.isFlying = true;
    savedPlayer.fireTicks = 43;
    savedPlayer.fallDistance = 5.5;
    savedPlayer.exhaustion = 2.5;
    savedPlayer.score = 37;

    const restoredPlayer = new Player();
    restoredPlayer.invulnTimer = 8;
    restoredPlayer.hurtTimer = 0.3;
    restoredPlayer.portalCooldown = 20;
    restoredPlayer.portalTimer = 40;
    restoredPlayer.bowChargeTicks = 12;
    restoredPlayer.eatTicks = 9;
    restoredPlayer.isSprinting = true;
    restoredPlayer.isSneaking = true;
    restoredPlayer.isSwimming = true;
    restoredPlayer.load(savedPlayer.serialize());

    expect(restoredPlayer.isFlying).toBe(true);
    expect(restoredPlayer.fireTicks).toBe(43);
    expect(restoredPlayer.fallDistance).toBe(5.5);
    expect(restoredPlayer.exhaustion).toBe(2.5);
    expect(restoredPlayer.score).toBe(37);
    expect(restoredPlayer.invulnTimer).toBe(0);
    expect(restoredPlayer.hurtTimer).toBe(0);
    expect(restoredPlayer.portalCooldown).toBe(0);
    expect(restoredPlayer.portalTimer).toBe(0);
    expect(restoredPlayer.bowChargeTicks).toBe(0);
    expect(restoredPlayer.eatTicks).toBe(0);
    expect(restoredPlayer.isSprinting).toBe(false);
    expect(restoredPlayer.isSneaking).toBe(false);
    expect(restoredPlayer.isSwimming).toBe(false);
  });

  it('keeps the crouch hitbox beneath a low ceiling until there is room to stand', () => {
    const player = new Player();
    player.x = 0.5;
    player.y = 64;
    player.z = 0.5;
    player.onGround = true;
    player.isSneaking = true;
    let ceilingPresent = true;
    const world = {
      getBlock: (_x: number, y: number) =>
        y === 63 ? BlockId.Stone : y === 65 && ceilingPresent ? BlockId.OakSlab : BlockId.Air,
      getMeta: (_x: number, y: number) => y === 65 ? 1 : 0,
    };

    player.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });
    expect(player.isSneaking).toBe(true);
    expect(player.getAABB().maxY - player.y).toBeCloseTo(Player.SNEAK_HEIGHT);

    ceilingPresent = false;
    player.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });
    expect(player.isSneaking).toBe(false);
  });

  it('includes the landing tick and Java rounding in fall damage', () => {
    const player = new Player();
    player.x = 0.5;
    player.y = 67.1;
    player.z = 0.5;
    player.onGround = false;
    const world = {
      getBlock: (_x: number, y: number) => y === 63 ? BlockId.Stone : BlockId.Air,
      getMeta: () => 0,
    };

    for (let tick = 0; tick < 40 && !player.onGround; tick++) {
      player.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });
    }

    expect(player.onGround).toBe(true);
    expect(player.health).toBe(19);
  });

  it('bounces on beds after a fall unless the player is sneaking', () => {
    const player = new Player();
    player.x = 0.5;
    player.y = 67.1;
    player.z = 0.5;
    const world = {
      getBlock: (_x: number, y: number) => y === 63 ? BlockId.Bed : BlockId.Air,
      getMeta: () => 0,
    };
    let bounced = false;

    for (let tick = 0; tick < 40 && !bounced; tick++) {
      const previousY = player.y;
      player.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });
      bounced = player.y > previousY && player.y < 67;
    }

    expect(bounced).toBe(true);
    expect(player.health).toBe(20);
  });

  it('mixes lava and water into obsidian and cobblestone', () => {
    const world = new World('fluid-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);

    world.setBlock(5, 64, 5, BlockId.Lava, 0);
    world.setBlock(6, 64, 5, BlockId.Water, 0);
    for (let i = 0; i < 10; i++) world.tick(new Player());

    expect(world.getBlock(5, 64, 5)).toBe(BlockId.Obsidian);
    world.dispose();
  });

  it('propagates redstone power through dust, torches (NOT gate), and lamps/doors', () => {
    const world = new World('redstone-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);

    // Lever -> Dust -> Lamp & IronDoor (adjacent to dust)
    world.setBlock(2, 64, 5, BlockId.Lever, 0);
    world.setBlock(3, 64, 5, BlockId.RedstoneDust, 0);
    world.setBlock(4, 64, 5, BlockId.RedstoneLamp, 0);
    world.setBlock(3, 64, 6, BlockId.IronDoor, 0);
    world.setBlock(3, 65, 6, BlockId.IronDoor, 8);

    // Flip lever ON
    world.setMeta(2, 64, 5, 4);
    updateRedstoneAround(world, 2, 64, 5);
    expect(world.getMeta(3, 64, 5)).toBe(15);
    expect(world.getBlock(4, 64, 5)).toBe(BlockId.RedstoneLampOn);
    expect((world.getMeta(3, 64, 6) & 4) !== 0).toBe(true);

    // Flip lever OFF
    world.setMeta(2, 64, 5, 0);
    updateRedstoneAround(world, 2, 64, 5);
    expect(world.getMeta(3, 64, 5)).toBe(0);
    expect(world.getBlock(4, 64, 5)).toBe(BlockId.RedstoneLamp);
    expect((world.getMeta(3, 64, 6) & 4) !== 0).toBe(false);

    // Redstone torch inverter: powered adjacent dust turns torch off
    world.setBlock(8, 64, 5, BlockId.Stone, 0);
    world.setBlock(8, 65, 5, BlockId.RedstoneTorch, 0);
    updateRedstoneAround(world, 8, 65, 5);
    expect((world.getMeta(8, 65, 5) & 8) !== 0).toBe(false);
    world.setBlock(7, 64, 5, BlockId.RedstoneDust, 0);
    world.setBlock(6, 64, 5, BlockId.RedstoneBlock, 0);
    updateRedstoneAround(world, 6, 64, 5);
    expect((world.getMeta(8, 65, 5) & 8) !== 0).toBe(false);
    world.tick(new Player());
    world.tick(new Player());
    expect((world.getMeta(8, 65, 5) & 8) !== 0).toBe(true);
    world.setBlock(6, 64, 5, BlockId.Air, 0);
    updateRedstoneAround(world, 6, 64, 5);
    world.tick(new Player());
    world.tick(new Player());
    expect((world.getMeta(8, 65, 5) & 8) !== 0).toBe(false);

    world.dispose();
  });

  it('does not spread horizontally over falling fluid or promote it to a source', () => {
    const blocks = new Map<string, number>([
      ['0,2,0', BlockId.Water],
      ['0,1,0', BlockId.Water],
      ['1,2,0', BlockId.Water],
      ['-1,2,0', BlockId.Water],
    ]);
    const metadata = new Map<string, number>([
      ['0,1,0', 8],
      ['1,2,0', 0],
      ['-1,2,0', 0],
      ['0,2,0', 1],
    ]);
    const world = {
      dimension: 'overworld' as const,
      getBlock: (x: number, y: number, z: number) => blocks.get(`${x},${y},${z}`) ?? BlockId.Air,
      getMeta: (x: number, y: number, z: number) => metadata.get(`${x},${y},${z}`) ?? 0,
      setBlock: (x: number, y: number, z: number, id: number, meta = 0) => {
        blocks.set(`${x},${y},${z}`, id);
        metadata.set(`${x},${y},${z}`, meta);
      },
      setMeta: (x: number, y: number, z: number, meta: number) => metadata.set(`${x},${y},${z}`, meta),
      scheduleBlockTick: () => {},
      spawnDroppedItem: () => {},
      spawnFallingBlock: () => {},
      spawnPrimedTnt: () => {},
      getSkyLight: () => 0,
    };

    tickFluidAt(world, 0, 2, 0);
    tickFluidAt(world, 0, 2, 0);

    expect(blocks.get('1,2,0')).toBe(BlockId.Water);
    expect(metadata.get('0,2,0')).toBe(1);
  });

  it('propagates strong power through solid blocks and long dust networks iteratively', () => {
    const blocks = new Map<string, number>([['0,64,0', BlockId.RedstoneBlock], ['1,64,0', BlockId.Stone]]);
    const metadata = new Map<string, number>();
    for (let x = 2; x <= 5002; x++) blocks.set(`${x},64,0`, BlockId.RedstoneDust);
    const world: MechanicsWorld = {
      dimension: 'overworld',
      getBlock: (x, y, z) => blocks.get(`${x},${y},${z}`) ?? BlockId.Air,
      getMeta: (x, y, z) => metadata.get(`${x},${y},${z}`) ?? 0,
      getSkyLight: () => 0,
      setBlock: (x, y, z, id, meta = 0) => {
        blocks.set(`${x},${y},${z}`, id);
        metadata.set(`${x},${y},${z}`, meta);
      },
      setMeta: (x, y, z, meta) => metadata.set(`${x},${y},${z}`, meta),
      scheduleBlockTick: () => {},
      spawnDroppedItem: () => {},
      spawnFallingBlock: () => {},
      spawnPrimedTnt: () => {},
    };

    updateRedstoneAround(world, 2, 64, 0);

    expect(metadata.get('2,64,0')).toBe(15);
    expect(metadata.get('16,64,0')).toBe(1);
    expect(metadata.get('17,64,0') ?? 0).toBe(0);
  });

  it('routes horizontal fluid spread toward the nearest drop-off', () => {
    const blocks = new Map<string, number>([
      ['0,2,0', BlockId.Water],
      ['0,1,0', BlockId.Stone],
      ['1,1,0', BlockId.Stone],
      ['2,1,0', BlockId.Stone],
      ['-1,2,0', BlockId.Stone],
      ['0,2,1', BlockId.Stone],
      ['0,2,-1', BlockId.Stone],
    ]);
    const metadata = new Map<string, number>();
    const world: MechanicsWorld = {
      dimension: 'overworld',
      getBlock: (x, y, z) => blocks.get(`${x},${y},${z}`) ?? BlockId.Air,
      getMeta: (x, y, z) => metadata.get(`${x},${y},${z}`) ?? 0,
      getSkyLight: () => 0,
      setBlock: (x, y, z, id, meta = 0) => {
        blocks.set(`${x},${y},${z}`, id);
        metadata.set(`${x},${y},${z}`, meta);
      },
      setMeta: (x, y, z, meta) => metadata.set(`${x},${y},${z}`, meta),
      scheduleBlockTick: () => {},
      spawnDroppedItem: () => {},
      spawnFallingBlock: () => {},
      spawnPrimedTnt: () => {},
    };

    tickFluidAt(world, 0, 2, 0);

    expect(blocks.get('1,2,0')).toBe(BlockId.Water);
    expect(blocks.has('-1,2,0')).toBe(true);
    expect(blocks.has('0,2,1')).toBe(true);
    expect(blocks.has('0,2,-1')).toBe(true);
  });

  it('ignites and collapses Nether Portals and switches dimensions', () => {
    const world = new World('portal-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 1);

    // Build 4x5 Obsidian frame at x=4..7, y=64..68, z=4
    for (let x = 4; x <= 7; x++) {
      world.setBlock(x, 64, 4, BlockId.Obsidian);
      world.setBlock(x, 68, 4, BlockId.Obsidian);
    }
    for (let y = 65; y <= 67; y++) {
      world.setBlock(4, y, 4, BlockId.Obsidian);
      world.setBlock(7, y, 4, BlockId.Obsidian);
    }

    expect(tryIgniteNetherPortal(world, 5, 65, 4)).toBe(true);
    expect(world.getBlock(5, 65, 4)).toBe(BlockId.NetherPortal);
    expect(world.getBlock(6, 67, 4)).toBe(BlockId.NetherPortal);

    // Breaking obsidian collapses portal
    world.setBlock(4, 65, 4, BlockId.Air);
    collapseNetherPortal(world, 4, 65, 4);
    expect(world.getBlock(5, 65, 4)).toBe(BlockId.Air);

    // Dimension switch saves/exports nether chunks too
    const player = new Player();
    player.x = 8.5;
    player.y = 64;
    player.z = 8.5;
    world.switchDimension(player);
    expect(world.dimension).toBe('nether');
    const exported = world.exportModifiedChunks();
    expect(exported.some((c) => c.dimension === 'nether')).toBe(true);
    world.dispose();
  });

  it('smelts items with lava bucket and returns empty bucket', () => {
    const world = new World('furnace-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 0);
    const player = new Player();

    world.setBlock(5, 64, 5, BlockId.Furnace, 0);
    const f = world.getFurnaceState(5, 64, 5)!;
    f.input = { id: ItemId.RawIron, count: 1 };
    f.fuel = { id: ItemId.LavaBucket, count: 1 };
    world.activeFurnaces.add('5,64,5');

    for (let i = 0; i < 205; i++) world.tick(player);

    expect(f.output).toEqual({ id: ItemId.IronIngot, count: 1 });
    expect(f.fuel).toEqual({ id: ItemId.Bucket, count: 1 });
    world.dispose();
  });

  it('handles player collision, fall damage, armor, cactus contact, and explosions', () => {
    const world = new World('player-test', 'superflat', false);
    world.ensureAreaLoadedSync(0, 0, 1);
    const player = new Player();
    player.x = player.prevX = 8.5;
    player.y = player.prevY = 64;
    player.z = player.prevZ = 8.5;
    player.onGround = true;

    // Step-up onto a slab
    world.setBlock(8, 64, 7, BlockId.OakSlab, 0);
    for (let i = 0; i < 6; i++) {
      player.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false });
    }
    expect(player.y).toBeCloseTo(64.5, 1);

    // Steady-state walking speed (~0.21-0.23 blocks/tick = ~4.3-4.5 blocks/sec)
    player.x = player.prevX = 8.5;
    player.y = player.prevY = 64;
    player.z = player.prevZ = 15.5;
    player.vx = player.vy = player.vz = 0;
    for (let i = 0; i < 20; i++) {
      player.tick(world, { forward: 1, strafe: 0, jump: false, sneak: false, sprint: false });
    }
    const tickDist = Math.hypot(player.x - player.prevX, player.z - player.prevZ);
    expect(tickDist).toBeGreaterThan(0.2);
    expect(tickDist).toBeLessThan(0.24);

    // Explosion damages player
    const hpBefore = player.health;
    world.explode(player.x + 1.5, player.y, player.z, 3.2, player);
    expect(player.health).toBeLessThan(hpBefore);

    // Cactus side contact hurts after invuln expires
    player.invulnTimer = 0;
    player.vx = player.vy = player.vz = 0;
    const hpBeforeCactus = player.health;
    const cx = Math.floor(player.x) + 1;
    world.setBlock(cx, Math.floor(player.y), Math.floor(player.z), BlockId.Cactus);
    player.x = cx - 0.28; // touching side of cactus
    player.tick(world, { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });
    expect(player.health).toBeLessThan(hpBeforeCactus);

    // Pressure plate activates when player stands on it
    world.setBlock(12, 64, 12, BlockId.OakPressurePlate, 0);
    world.setBlock(13, 64, 12, BlockId.RedstoneLamp, 0);
    player.x = 12.5;
    player.y = 64;
    player.z = 12.5;
    world.tick(player);
    expect(world.getBlock(13, 64, 12)).toBe(BlockId.RedstoneLampOn);

    world.dispose();
  });
});
