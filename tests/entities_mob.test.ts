import { describe, expect, it, vi } from 'vitest';
import { MobEntity, MobTickContext } from '../src/entities/Mob';
import { BlockId } from '../src/registry/blocks';
import { EntityWorldView } from '../src/entities/Entity';

function makeMobWorld(blocks = new Map<string, number>()): EntityWorldView {
  return {
    getBlock: (x, y, z) => blocks.get(`${x},${y},${z}`) ?? (y === 0 ? BlockId.Stone : BlockId.Air),
    getMeta: () => 0,
    getSkyLight: () => 15,
    getBlockLight: () => 0,
    setBlock: vi.fn(),
    explode: vi.fn(),
    spawnDroppedItem: vi.fn(),
  };
}

function makeContext(overrides: Partial<MobTickContext> = {}): MobTickContext {
  return {
    playerX: 0.5,
    playerY: 1,
    playerZ: 5.5,
    playerHeldItemId: 0,
    playerAlive: true,
    isDaylight: true,
    isRaining: false,
    dimension: 'overworld',
    onMeleeAttackPlayer: vi.fn(),
    onShootArrow: vi.fn(),
    onMobSound: vi.fn(),
    ...overrides,
  };
}

describe('MobEntity environmental and targeting behavior', () => {
  it('only burns undead in direct sunlight, and rain prevents burning', () => {
    const mob = new MobEntity('zombie', 0.5, 1, 0.5);
    const coveredWorld = makeMobWorld(new Map([['0,10,0', BlockId.Stone]]));
    mob.tick(coveredWorld, makeContext());
    expect(mob.fireTicks).toBe(0);

    mob.tick(makeMobWorld(), makeContext({ isRaining: true }));
    expect(mob.fireTicks).toBe(0);

    mob.tick(makeMobWorld(), makeContext());
    expect(mob.fireTicks).toBeGreaterThan(0);
  });

  it('deals periodic damage while sun-burning instead of resetting its fire timer forever', () => {
    const mob = new MobEntity('skeleton', 0.5, 1, 0.5);
    mob.ageTicks = 19;

    mob.tick(makeMobWorld(), makeContext());

    expect(mob.health).toBe(18);
    expect(mob.fireTicks).toBeGreaterThan(0);
  });

  it('does not ignite a creeper through an opaque wall', () => {
    const mob = new MobEntity('creeper', 0.5, 1, 0.5);
    const world = makeMobWorld(new Map([['0,2,1', BlockId.Stone]]));

    mob.tick(world, makeContext({ playerZ: 2 }));

    expect(mob.fuseTicks).toBe(0);
  });

  it('applies fall, cactus, magma, drowning, and void damage', () => {
    const fallingMob = new MobEntity('pig', 0.5, 6, 0.5);
    const solidFloor = makeMobWorld();
    const context = makeContext({ playerX: 0.5, playerY: 1, playerZ: 5.5 });
    for (let tick = 0; tick < 60 && !fallingMob.onGround; tick++) fallingMob.tick(solidFloor, context);
    expect(fallingMob.health).toBeLessThan(fallingMob.maxHealth);

    const cactusMob = new MobEntity('pig', 0.5, 1, 0.5);
    cactusMob.tick(makeMobWorld(new Map([['0,1,0', BlockId.Cactus]])), context);
    expect(cactusMob.health).toBe(9);

    const magmaMob = new MobEntity('pig', 0.5, 1, 0.5);
    magmaMob.tick(makeMobWorld(new Map([['0,0,0', BlockId.MagmaBlock]])), context);
    expect(magmaMob.health).toBe(9);

    const drowningMob = new MobEntity('pig', 0.5, 1, 0.5);
    drowningMob.air = -19;
    drowningMob.ageTicks = 19;
    drowningMob.tick(makeMobWorld(new Map([['0,1,0', BlockId.Water]])), context);
    expect(drowningMob.health).toBe(8);

    const voidMob = new MobEntity('pig', 0.5, -65, 0.5);
    voidMob.tick(makeMobWorld(), context);
    expect(voidMob.health).toBe(6);
  });

  it('does not spawn zero-count mob drops', () => {
    const mob = new MobEntity('zombie', 0.5, 1, 0.5);
    mob.health = 1;
    const world = makeMobWorld();
    vi.spyOn(Math, 'random').mockReturnValue(0);

    mob.takeDamage(1, 0, 0, world);

    expect(world.spawnDroppedItem).not.toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.objectContaining({ count: 0 })
    );
    vi.restoreAllMocks();
  });

  it('emits the hurt sound event when damaged', () => {
    const mob = new MobEntity('zombie', 0.5, 1, 0.5);
    const onMobSound = vi.fn();
    const context = makeContext({ onMobSound });
    const world = makeMobWorld();
    mob.tick(world, context);
    onMobSound.mockClear();

    mob.takeDamage(1, 0, 0, world);

    expect(onMobSound).toHaveBeenCalledWith(
      'zombie',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      'hurt'
    );
  });

  it('keeps spiders neutral in daylight and hostile at night', () => {
    const spider = new MobEntity('spider', 0.5, 1, 0.5);
    const world = makeMobWorld();
    const dayAttack = vi.fn();
    spider.tick(world, makeContext({ playerZ: 1.5, isDaylight: true, onMeleeAttackPlayer: dayAttack }));
    expect(dayAttack).not.toHaveBeenCalled();

    const nightAttack = vi.fn();
    spider.tick(world, makeContext({ playerZ: 1.5, isDaylight: false, onMeleeAttackPlayer: nightAttack }));
    expect(nightAttack).toHaveBeenCalled();
  });
});