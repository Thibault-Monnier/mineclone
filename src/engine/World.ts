import { AABB, aabbIntersects, floorMod } from '../math/math';
import { BiomeId } from '../registry/biomes';
import { BlockId, getBlockCollisionBoxes, getBlockDef, isFluidBlock } from '../registry/blocks';
import { ItemId, ItemStack, getBlockDrops, getItemDef } from '../registry/items';
import { findSmeltingRecipe } from '../registry/recipes';
import {
  BlockEntityData,
  CHUNK_H,
  ChestState,
  Chunk,
  DimensionId,
  FurnaceState,
  SUBCHUNK_COUNT,
  SUBCHUNK_H,
  SerializedChunk,
  chunkKey,
  deserializeChunk,
  serializeChunk,
} from '../world/Chunk';
import { WorldAccess, stitchChunkBorderLighting, updateLightForBlockChange } from '../world/Lighting';
import { WorldGenerator, WorldType } from '../world/WorldGen';
import { MesherWorldView, SubChunkMeshBuffers, buildSubChunkMesh } from '../render/ChunkMesher';
import { WeatherType } from '../render/SkyRenderer';
import {
  ArrowEntity,
  EntityBase,
  EntityWorldView,
  DroppedItemEntity,
  FallingBlockEntity,
  PrimedTntEntity,
} from '../entities/Entity';
import { MOB_STATS, MobEntity } from '../entities/Mob';
import { MobKind } from '../entities/EntityTypes';
import {
  MechanicsWorld,
  checkFallingBlock,
  collapseNetherPortal,
  performRandomBlockTick,
  popUnsupportedBlocksAround,
  redstoneTorchSupport,
  isRedstonePoweredAt,
  tickFluidAt,
  updateRedstoneAround,
} from './BlockMechanics';
import { Player } from './Player';
import { WorkerPool } from '../worker/WorkerPool';

export interface SerializedScheduledTick {
  wx: number;
  wy: number;
  wz: number;
  triggerTick: number;
  kind: string;
  dimension: DimensionId;
}

interface SerializedEntityBase {
  uid: number;
  dimension: DimensionId;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  width: number;
  height: number;
  onGround: boolean;
  inWater: boolean;
  walkPhase: number;
  walkSpeed: number;
  hurtTimer: number;
  ageTicks: number;
  dead: boolean;
}

type SerializedMobState = Pick<
  MobEntity,
  | 'health'
  | 'maxHealth'
  | 'sheared'
  | 'panicTimer'
  | 'attackCooldown'
  | 'wanderTimer'
  | 'wanderAngle'
  | 'fuseTicks'
  | 'fuseMax'
  | 'fireTicks'
  | 'air'
  | 'fallDistance'
  | 'loveTicks'
  | 'breedCooldown'
  | 'ambientSoundTimer'
>;

export type SerializedEntityState =
  | (SerializedEntityBase & { kind: 'item'; itemStack: ItemStack; pickupDelay: number })
  | (SerializedEntityBase & { kind: 'tnt'; fuseTicks: number; fuseMax: number })
  | (SerializedEntityBase & { kind: 'falling_block'; blockId: number; meta: number })
  | (SerializedEntityBase & {
      kind: 'arrow';
      damage: number;
      fromPlayer: boolean;
      inGround: boolean;
      inGroundBlock: [number, number, number] | null;
    })
  | (SerializedEntityBase & { kind: MobKind; mobState: SerializedMobState });

export interface SerializedWorldState {
  tickCount: number;
  weatherTimer: number;
  scheduledTicks: SerializedScheduledTick[];
  activeFurnaces: string[];
  entities: SerializedEntityState[];
}

function serializeEntity(entity: EntityBase): SerializedEntityState {
  const common: SerializedEntityBase = {
    uid: entity.uid,
    dimension: entity.dimension,
    x: entity.x,
    y: entity.y,
    z: entity.z,
    prevX: entity.prevX,
    prevY: entity.prevY,
    prevZ: entity.prevZ,
    vx: entity.vx,
    vy: entity.vy,
    vz: entity.vz,
    yaw: entity.yaw,
    pitch: entity.pitch,
    width: entity.width,
    height: entity.height,
    onGround: entity.onGround,
    inWater: entity.inWater,
    walkPhase: entity.walkPhase,
    walkSpeed: entity.walkSpeed,
    hurtTimer: entity.hurtTimer,
    ageTicks: entity.ageTicks,
    dead: entity.dead,
  };

  if (entity instanceof MobEntity) {
    const mobState: SerializedMobState = {
      health: entity.health,
      maxHealth: entity.maxHealth,
      sheared: entity.sheared,
      panicTimer: entity.panicTimer,
      attackCooldown: entity.attackCooldown,
      wanderTimer: entity.wanderTimer,
      wanderAngle: entity.wanderAngle,
      fuseTicks: entity.fuseTicks,
      fuseMax: entity.fuseMax,
      fireTicks: entity.fireTicks,
      air: entity.air,
      fallDistance: entity.fallDistance,
      loveTicks: entity.loveTicks,
      breedCooldown: entity.breedCooldown,
      ambientSoundTimer: entity.ambientSoundTimer,
    };
    return { ...common, kind: entity.kind, mobState };
  }
  if (entity instanceof DroppedItemEntity) {
    return { ...common, kind: 'item', itemStack: { ...entity.itemStack }, pickupDelay: entity.pickupDelay };
  }
  if (entity instanceof PrimedTntEntity) {
    return { ...common, kind: 'tnt', fuseTicks: entity.fuseTicks, fuseMax: entity.fuseMax };
  }
  if (entity instanceof FallingBlockEntity) {
    return { ...common, kind: 'falling_block', blockId: entity.blockId, meta: entity.meta };
  }
  if (entity instanceof ArrowEntity) {
    return {
      ...common,
      kind: 'arrow',
      damage: entity.damage,
      fromPlayer: entity.fromPlayer,
      inGround: entity.inGround,
      inGroundBlock: entity.inGroundBlock ? [...entity.inGroundBlock] : null,
    };
  }
  throw new Error(`Unsupported world entity kind: ${entity.kind}`);
}

function deserializeEntity(state: SerializedEntityState): EntityBase {
  let entity: EntityBase;
  if (state.kind === 'item') {
    entity = new DroppedItemEntity(state.x, state.y, state.z, state.itemStack, state.pickupDelay, state.uid);
  } else if (state.kind === 'tnt') {
    entity = new PrimedTntEntity(state.x, state.y, state.z, state.fuseTicks, state.uid, state.fuseMax);
  } else if (state.kind === 'falling_block') {
    entity = new FallingBlockEntity(state.x, state.y, state.z, state.blockId, state.meta, state.uid);
  } else if (state.kind === 'arrow') {
    entity = new ArrowEntity(
      state.x,
      state.y,
      state.z,
      state.vx,
      state.vy,
      state.vz,
      state.damage,
      state.fromPlayer,
      state.uid
    );
  } else {
    entity = new MobEntity(state.kind, state.x, state.y, state.z, state.uid);
    Object.assign(entity, state.mobState);
  }
  Object.assign(entity, {
    dimension: state.dimension,
    prevX: state.prevX,
    prevY: state.prevY,
    prevZ: state.prevZ,
    vx: state.vx,
    vy: state.vy,
    vz: state.vz,
    yaw: state.yaw,
    pitch: state.pitch,
    width: state.width,
    height: state.height,
    onGround: state.onGround,
    inWater: state.inWater,
    walkPhase: state.walkPhase,
    walkSpeed: state.walkSpeed,
    hurtTimer: state.hurtTimer,
    ageTicks: state.ageTicks,
    dead: state.dead,
  });
  if (entity instanceof ArrowEntity && state.kind === 'arrow') {
    entity.inGround = state.inGround;
    entity.inGroundBlock = state.inGroundBlock ? [...state.inGroundBlock] : null;
  }
  return entity;
}

export interface WorldEvents {
  onBlockBroken?: (wx: number, wy: number, wz: number, blockId: number) => void;
  onExplosion?: (wx: number, wy: number, wz: number, radius: number) => void;
  onItemPickup?: (stack: ItemStack) => void;
  onSound?: (name: string, x: number, y: number, z: number) => void;
  onChunkUnloaded?: (cx: number, cz: number) => void;
  onChunkGenerationError?: (error: unknown, cx: number, cz: number, dimension: DimensionId) => void;
  onDimensionChanged?: (dim: DimensionId) => void;
}

interface PartialSubChunkMeshBuild {
  revision: number;
  fancyGraphics: boolean;
  nextLy: number;
  opaque: Uint32Array[];
  cutout: Uint32Array[];
  translucent: Uint32Array[];
}

const MESH_LAYERS_PER_SLICE = 1;

function combineMeshParts(parts: Uint32Array[]): Uint32Array {
  const length = parts.reduce((total, part) => total + part.length, 0);
  const combined = new Uint32Array(length);
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    offset += part.length;
  }
  return combined;
}

export class World implements WorldAccess, MesherWorldView, EntityWorldView, MechanicsWorld {
  readonly seed: string;
  readonly worldType: WorldType;
  readonly generator: WorldGenerator;
  private workerPool: WorkerPool | null;

  dimension: DimensionId = 'overworld';
  readonly chunksByDim: Record<DimensionId, Map<string, Chunk>> = {
    overworld: new Map(),
    nether: new Map(),
  };
  private readonly loadingKeys = new Set<string>();
  private readonly streamCenters: Record<DimensionId, { cx: number; cz: number; unloadDist: number } | undefined> = {
    overworld: undefined,
    nether: undefined,
  };
  private readonly meshBuildStates = new WeakMap<Chunk, Map<number, PartialSubChunkMeshBuild>>();
  private currentTickPlayer: Player | null = null;
  private disposed = false;
  private blockChangeDepth = 0;

  readonly entities: EntityBase[] = [];
  readonly scheduledTicks: SerializedScheduledTick[] = [];
  readonly activeFurnaces = new Set<string>();

  tickCount = 0;
  timeOfDayTicks = 6000; // Start at bright noon
  weather: WeatherType = 'clear';
  weatherTimer = 12000;
  lightningFlash = 0;

  events: WorldEvents = {};

  constructor(seed: string, worldType: WorldType = 'default', useWorkers = true) {
    this.seed = seed;
    this.worldType = worldType;
    this.generator = new WorldGenerator(seed, worldType);
    this.workerPool = useWorkers ? new WorkerPool() : null;
  }

  get chunks(): Map<string, Chunk> {
    return this.chunksByDim[this.dimension];
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  getBlock(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_H) return BlockId.Air;
    const cx = wx >> 4;
    const cz = wz >> 4;
    const c = this.chunks.get(chunkKey(cx, cz));
    if (!c) return BlockId.Air;
    return c.getBlock(floorMod(wx, 16), wy, floorMod(wz, 16));
  }

  getMeta(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_H) return 0;
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return 0;
    return c.getMeta(floorMod(wx, 16), wy, floorMod(wz, 16));
  }

  getSkyLight(wx: number, wy: number, wz: number): number {
    if (wy >= CHUNK_H) return this.dimension === 'overworld' ? 15 : 0;
    if (wy < 0) return 0;
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return this.dimension === 'overworld' ? 15 : 0;
    return c.getSkyLight(floorMod(wx, 16), wy, floorMod(wz, 16));
  }

  setSkyLight(wx: number, wy: number, wz: number, val: number): void {
    if (wy < 0 || wy >= CHUNK_H) return;
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return;
    c.setSkyLight(floorMod(wx, 16), wy, floorMod(wz, 16), val);
  }

  getBlockLight(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_H) return 0;
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return 0;
    return c.getBlockLight(floorMod(wx, 16), wy, floorMod(wz, 16));
  }

  setBlockLight(wx: number, wy: number, wz: number, val: number): void {
    if (wy < 0 || wy >= CHUNK_H) return;
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return;
    c.setBlockLight(floorMod(wx, 16), wy, floorMod(wz, 16), val);
  }

  getBiome(wx: number, wz: number): BiomeId {
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return BiomeId.Plains;
    return c.getBiome(floorMod(wx, 16), floorMod(wz, 16));
  }

  getHeightAt(wx: number, wz: number): number {
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return 0;
    return c.getHeight(floorMod(wx, 16), floorMod(wz, 16));
  }

  markSubChunkDirty(wx: number, wy: number, wz: number): void {
    if (wy < 0 || wy >= CHUNK_H) return;
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return;
    c.markSubChunkDirty(wy >> 4);
  }

  private markVoxelAndBordersDirty(wx: number, wy: number, wz: number): void {
    const lx = floorMod(wx, 16);
    const ly = floorMod(wy, 16);
    const lz = floorMod(wz, 16);
    this.markSubChunkDirty(wx, wy, wz);
    if (lx === 0) this.markSubChunkDirty(wx - 1, wy, wz);
    if (lx === 15) this.markSubChunkDirty(wx + 1, wy, wz);
    if (lz === 0) this.markSubChunkDirty(wx, wy, wz - 1);
    if (lz === 15) this.markSubChunkDirty(wx, wy, wz + 1);
    if (ly === 0 && wy > 0) this.markSubChunkDirty(wx, wy - 1, wz);
    if (ly === 15 && wy < CHUNK_H - 1) this.markSubChunkDirty(wx, wy + 1, wz);
  }

  setBlock(wx: number, wy: number, wz: number, id: number, meta = 0): void {
    if (wy < 0 || wy >= CHUNK_H) return;
    const cx = wx >> 4;
    const cz = wz >> 4;
    const c = this.chunks.get(chunkKey(cx, cz));
    if (!c) return;
    const lx = floorMod(wx, 16);
    const lz = floorMod(wz, 16);
    const oldId = c.getBlock(lx, wy, lz);
    const oldMeta = c.getMeta(lx, wy, lz);
    if (oldId === id && oldMeta === meta) return;

    c.setBlock(lx, wy, lz, id, meta);
    c.modified = true;
    c.recomputeHeightColumn(lx, lz);

    const beKey = `${wx},${wy},${wz}`;
    if (oldId !== id) {
      if (oldId === BlockId.Chest || oldId === BlockId.Furnace || oldId === BlockId.LitFurnace) {
        if (!(id === BlockId.LitFurnace && oldId === BlockId.Furnace) && !(id === BlockId.Furnace && oldId === BlockId.LitFurnace)) {
          const oldBe = c.blockEntities.get(beKey);
          if (oldBe?.type === 'chest') {
            for (const s of oldBe.state.slots) {
              if (s) this.spawnDroppedItem(wx + 0.5, wy + 0.5, wz + 0.5, s);
            }
          } else if (oldBe?.type === 'furnace') {
            for (const s of [oldBe.state.input, oldBe.state.fuel, oldBe.state.output]) {
              if (s) this.spawnDroppedItem(wx + 0.5, wy + 0.5, wz + 0.5, s);
            }
          }
          c.blockEntities.delete(beKey);
          this.activeFurnaces.delete(`${this.dimension}:${beKey}`);
          this.activeFurnaces.delete(beKey);
        }
      }
      if (id === BlockId.Furnace && !c.blockEntities.has(beKey)) {
        c.blockEntities.set(beKey, {
          type: 'furnace',
          state: { input: null, fuel: null, output: null, burnTime: 0, burnMax: 0, cookTime: 0 },
        });
      } else if (id === BlockId.Chest && !c.blockEntities.has(beKey)) {
        c.blockEntities.set(beKey, {
          type: 'chest',
          state: { slots: new Array(27).fill(null) },
        });
      }
    }

    if (oldId !== id) {
      updateLightForBlockChange(this, wx, wy, wz, oldId, id, this.dimension);
    }
    this.markVoxelAndBordersDirty(wx, wy, wz);

    // Schedule fluid / gravity reactions around edit
    if (isFluidBlock(id)) {
      this.scheduleBlockTick(wx, wy, wz, id === BlockId.Water ? 4 : 14, 'fluid');
    }
    if (getBlockDef(id).gravity) {
      this.scheduleBlockTick(wx, wy, wz, 2, 'fall');
    }
    for (const [dx, dy, dz] of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
      const nb = this.getBlock(wx + dx, wy + dy, wz + dz);
      if (isFluidBlock(nb)) {
        this.scheduleBlockTick(wx + dx, wy + dy, wz + dz, nb === BlockId.Water ? 4 : 14, 'fluid');
      }
      if (dy === 1 && getBlockDef(nb).gravity) {
        this.scheduleBlockTick(wx + dx, wy + dy, wz + dz, 2, 'fall');
      }
    }

    if (this.blockChangeDepth === 0 && (oldId !== id || oldMeta !== meta)) {
      this.blockChangeDepth++;
      try {
        if (
          (oldId === BlockId.Obsidian && id !== BlockId.Obsidian) ||
          (oldId === BlockId.NetherPortal && id !== BlockId.NetherPortal)
        ) {
          collapseNetherPortal(this, wx, wy, wz);
        }
        popUnsupportedBlocksAround(this, wx, wy, wz);
        updateRedstoneAround(this, wx, wy, wz);
      } finally {
        this.blockChangeDepth--;
      }
    }
  }

  setMeta(wx: number, wy: number, wz: number, meta: number): void {
    if (wy < 0 || wy >= CHUNK_H) return;
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    if (!c) return;
    c.setMeta(floorMod(wx, 16), wy, floorMod(wz, 16), meta);
    c.modified = true;
    this.markVoxelAndBordersDirty(wx, wy, wz);
  }

  getBlockEntity(wx: number, wy: number, wz: number): BlockEntityData | undefined {
    const c = this.chunks.get(chunkKey(wx >> 4, wz >> 4));
    return c?.blockEntities.get(`${wx},${wy},${wz}`);
  }

  getFurnaceState(wx: number, wy: number, wz: number): FurnaceState | undefined {
    const be = this.getBlockEntity(wx, wy, wz);
    if (be?.type === 'furnace') return be.state;
    return undefined;
  }

  getChestState(wx: number, wy: number, wz: number): ChestState | undefined {
    const be = this.getBlockEntity(wx, wy, wz);
    if (be?.type === 'chest') return be.state;
    return undefined;
  }

  exportState(): SerializedWorldState {
    return {
      tickCount: this.tickCount,
      weatherTimer: this.weatherTimer,
      scheduledTicks: this.scheduledTicks.map((tick) => ({ ...tick })),
      activeFurnaces: [...this.activeFurnaces],
      entities: this.entities.map(serializeEntity),
    };
  }

  importState(state: SerializedWorldState | undefined): void {
    if (state) {
      this.tickCount = state.tickCount;
      this.weatherTimer = state.weatherTimer;
      this.scheduledTicks.splice(
        0,
        this.scheduledTicks.length,
        ...state.scheduledTicks.map((tick) => ({ ...tick, dimension: tick.dimension ?? this.dimension }))
      );
      this.activeFurnaces.clear();
      for (const furnace of state.activeFurnaces) {
        this.activeFurnaces.add(furnace.includes(':') ? furnace : `${this.dimension}:${furnace}`);
      }
      this.entities.splice(0, this.entities.length, ...state.entities.map(deserializeEntity));
    }
    this.rebuildActiveFurnaces();
  }

  rebuildActiveFurnaces(): void {
    for (const chunk of this.chunks.values()) {
      this.registerActiveFurnaces(chunk, this.dimension);
    }
  }

  private registerActiveFurnaces(chunk: Chunk, dimension: DimensionId): void {
    for (const [position, blockEntity] of chunk.blockEntities) {
      if (blockEntity.type !== 'furnace') continue;
      const state = blockEntity.state;
      if (state.burnTime > 0 || (state.input && state.fuel)) {
        this.activeFurnaces.add(`${dimension}:${position}`);
      }
    }
  }

  scheduleBlockTick(wx: number, wy: number, wz: number, delayTicks: number, kind: string): void {
    const triggerTick = this.tickCount + Math.max(1, delayTicks);
    for (const t of this.scheduledTicks) {
      if (t.dimension === this.dimension && t.wx === wx && t.wy === wy && t.wz === wz && t.kind === kind) {
        if (triggerTick < t.triggerTick) t.triggerTick = triggerTick;
        return;
      }
    }
    this.scheduledTicks.push({ wx, wy, wz, triggerTick, kind, dimension: this.dimension });
  }

  spawnDroppedItem(x: number, y: number, z: number, stack: ItemStack, pickupDelay = 10): void {
    if (!stack || stack.count <= 0) return;
    const item = new DroppedItemEntity(x, y, z, stack, pickupDelay);
    item.dimension = this.dimension;
    item.vx = (Math.random() - 0.5) * 0.16;
    item.vy = 0.2;
    item.vz = (Math.random() - 0.5) * 0.16;
    this.entities.push(item);
  }

  spawnFallingBlock(wx: number, wy: number, wz: number, blockId: number, meta: number): void {
    const entity = new FallingBlockEntity(wx + 0.5, wy, wz + 0.5, blockId, meta);
    entity.dimension = this.dimension;
    this.entities.push(entity);
  }

  spawnPrimedTnt(wx: number, wy: number, wz: number, fuse = 80): void {
    const entity = new PrimedTntEntity(wx + 0.5, wy, wz + 0.5, fuse);
    entity.dimension = this.dimension;
    this.entities.push(entity);
    this.events.onSound?.('fuse', wx + 0.5, wy + 0.5, wz + 0.5);
  }

  spawnMob(kind: MobKind, x: number, y: number, z: number): MobEntity {
    const mob = new MobEntity(kind, x, y, z);
    mob.dimension = this.dimension;
    this.entities.push(mob);
    return mob;
  }

  explode(cx: number, cy: number, cz: number, radius: number, player?: Player): void {
    const targetPlayer = player ?? this.currentTickPlayer ?? undefined;
    this.events.onExplosion?.(cx, cy, cz, radius);
    this.events.onSound?.('explode', cx, cy, cz);

    const origin = [Math.floor(cx), Math.floor(cy), Math.floor(cz)];
    const hasExplosionLineOfSight = (tx: number, ty: number, tz: number): boolean => {
      const dx = tx - cx;
      const dy = ty - cy;
      const dz = tz - cz;
      const steps = Math.ceil(Math.hypot(dx, dy, dz) * 2);
      for (let step = 1; step < steps; step++) {
        const t = step / steps;
        const bx = Math.floor(cx + dx * t);
        const by = Math.floor(cy + dy * t);
        const bz = Math.floor(cz + dz * t);
        if ((bx === tx && by === ty && bz === tz) || (bx === origin[0] && by === origin[1] && bz === origin[2])) {
          continue;
        }
        const blockId = this.getBlock(bx, by, bz);
        if (blockId === BlockId.Air || blockId === BlockId.Fire || blockId === BlockId.NetherPortal) continue;
        const def = getBlockDef(blockId);
        if (blockId === BlockId.Water || blockId === BlockId.Lava || (def.isSolid && def.blastResistance >= radius)) {
          return false;
        }
      }
      return true;
    };

    const rInt = Math.ceil(radius * 1.4);
    const blocksToDestroy: Array<{ wx: number; wy: number; wz: number; id: number; meta: number }> = [];
    for (let dy = -rInt; dy <= rInt; dy++) {
      for (let dz = -rInt; dz <= rInt; dz++) {
        for (let dx = -rInt; dx <= rInt; dx++) {
          const wx = Math.floor(cx + dx);
          const wy = Math.floor(cy + dy);
          const wz = Math.floor(cz + dz);
          if (wy <= 0 || wy >= CHUNK_H) continue;
          const dist = Math.hypot(wx + 0.5 - cx, wy + 0.5 - cy, wz + 0.5 - cz);
          if (dist > radius * (0.75 + Math.random() * 0.45)) continue;

          const id = this.getBlock(wx, wy, wz);
          if (id === BlockId.Air) continue;
          const def = getBlockDef(id);
          if (def.hardness < 0 || def.blastResistance > radius * 5) continue;
          if (!hasExplosionLineOfSight(wx, wy, wz)) continue;
          blocksToDestroy.push({ wx, wy, wz, id, meta: this.getMeta(wx, wy, wz) });
        }
      }
    }

    const entityVisibility = this.entities
      .filter((entity) => entity.dimension === this.dimension && !entity.dead)
      .map((entity) => ({
        entity,
        visible: hasExplosionLineOfSight(Math.floor(entity.x), Math.floor(entity.y + entity.height * 0.5), Math.floor(entity.z)),
      }));
    const playerVisible =
      targetPlayer !== undefined &&
      targetPlayer.dimension === this.dimension &&
      hasExplosionLineOfSight(
        Math.floor(targetPlayer.x),
        Math.floor(targetPlayer.y + 0.9),
        Math.floor(targetPlayer.z)
      );

    for (const { wx, wy, wz, id, meta } of blocksToDestroy) {
      if (id === BlockId.Tnt) {
        this.setBlock(wx, wy, wz, BlockId.Air, 0);
        this.spawnPrimedTnt(wx, wy, wz, 8 + Math.floor(Math.random() * 14));
      } else {
        if (Math.random() < 0.3) {
          for (const drop of getBlockDrops(id, meta, 0, Math.random)) {
            this.spawnDroppedItem(wx + 0.5, wy + 0.5, wz + 0.5, drop);
          }
        }
        this.setBlock(wx, wy, wz, BlockId.Air, 0);
      }
    }

    const blastDmgRadius = radius * 2.0;
    for (const { entity: e, visible } of entityVisibility) {
      if (!visible) continue;
      const dist = Math.hypot(e.x - cx, e.y + 0.5 - cy, e.z - cz);
      if (dist >= blastDmgRadius) continue;
      const impact = 1 - dist / blastDmgRadius;
      const len = dist || 1;
      const kbX = ((e.x - cx) / len) * impact * 1.2;
      const kbZ = ((e.z - cz) / len) * impact * 1.2;
      if (e instanceof MobEntity) {
        e.takeDamage(Math.round(impact * 24), kbX, kbZ, this);
      } else if (e instanceof PrimedTntEntity) {
        e.fuseTicks = Math.min(e.fuseTicks, 8);
      } else {
        e.dead = true;
      }
    }
    if (targetPlayer && playerVisible) {
      const dist = Math.hypot(targetPlayer.x - cx, targetPlayer.y + 0.9 - cy, targetPlayer.z - cz);
      if (dist < blastDmgRadius) {
        const impact = 1 - dist / blastDmgRadius;
        const len = dist || 1;
        targetPlayer.takeDamage(
          Math.round(impact * 22),
          'explosion',
          ((targetPlayer.x - cx) / len) * impact * 0.9,
          ((targetPlayer.z - cz) / len) * impact * 0.9
        );
      }
    }
  }

  sampleLightAt(x: number, y: number, z: number): number {
    const wx = Math.floor(x);
    const wy = Math.max(0, Math.min(CHUNK_H - 1, Math.floor(y)));
    const wz = Math.floor(z);
    const sky = this.getSkyLight(wx, wy, wz) / 15;
    const blk = this.getBlockLight(wx, wy, wz) / 15;
    const dayTick = ((this.timeOfDayTicks % 24000) + 24000) % 24000;
    const sunY = Math.sin((dayTick / 24000) * Math.PI * 2);
    const dayScale = this.dimension === 'overworld' ? Math.max(0.16, Math.min(1, sunY * 1.8 + 0.35)) : 0;
    return Math.max(0.14, Math.min(1.0, Math.max(sky * dayScale, blk)));
  }

  /**
   * Synchronously ensures a square of chunks around (centerCx, centerCz) is loaded (used at initial spawn).
   */
  ensureAreaLoadedSync(centerCx: number, centerCz: number, radius: number, preloaded?: Map<string, SerializedChunk>): void {
    const loaded: Chunk[] = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = chunkKey(cx, cz);
        if (this.chunks.has(key)) continue;

        const saved =
          preloaded?.get(`${this.dimension}:${key}`) ??
          (this.dimension === 'overworld' ? preloaded?.get(key) : undefined);
        const chunk = saved
          ? deserializeChunk(saved, this.dimension)
          : this.generator.generateChunk(cx, cz, this.dimension);
        this.chunks.set(key, chunk);
        loaded.push(chunk);
      }
    }
    for (const c of loaded) {
      stitchChunkBorderLighting(this, c, this.dimension);
      this.registerActiveFurnaces(c, this.dimension);
      this.markChunkNeighborsDirty(c.cx, c.cz);
    }
  }

  /**
   * Streams chunks around the player asynchronously using Web Workers (or sync fallback).
   */
  streamChunksAround(
    playerCx: number,
    playerCz: number,
    renderDist: number,
    savedChunks?: Map<string, SerializedChunk>,
    maxSpawnPerTick = 4
  ): void {
    if (this.disposed) return;
    const dim = this.dimension;
    const map = this.chunksByDim[dim];

    // Unload distant unmodified or far chunks
    const unloadDist = renderDist + 3;
    this.streamCenters[dim] = { cx: playerCx, cz: playerCz, unloadDist };
    for (const [key, c] of map) {
      if (Math.abs(c.cx - playerCx) > unloadDist || Math.abs(c.cz - playerCz) > unloadDist) {
        if (c.modified && !savedChunks) continue;
        if (c.modified) savedChunks!.set(`${dim}:${key}`, serializeChunk(c, dim));
        map.delete(key);
        this.events.onChunkUnloaded?.(c.cx, c.cz);
      }
    }

    // Collect missing coords sorted nearest-first
    const needed: Array<{ cx: number; cz: number; d2: number }> = [];
    for (let dz = -renderDist; dz <= renderDist; dz++) {
      for (let dx = -renderDist; dx <= renderDist; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > (renderDist + 0.5) * (renderDist + 0.5)) continue;
        const cx = playerCx + dx;
        const cz = playerCz + dz;
        const key = chunkKey(cx, cz);
        const loadKey = `${dim}:${key}`;
        if (!map.has(key) && !this.loadingKeys.has(loadKey)) {
          needed.push({ cx, cz, d2 });
        }
      }
    }
    needed.sort((a, b) => a.d2 - b.d2);

    let launched = 0;
    for (const { cx, cz } of needed) {
      if (launched >= maxSpawnPerTick) break;
      const key = chunkKey(cx, cz);
      const saved =
        savedChunks?.get(`${dim}:${key}`) ??
        (dim === 'overworld' ? savedChunks?.get(key) : undefined);
      if (saved) {
        const chunk = deserializeChunk(saved, dim);
        map.set(key, chunk);
        this.registerActiveFurnaces(chunk, dim);
        stitchChunkBorderLighting(this, chunk, dim);
        this.markChunkNeighborsDirty(cx, cz);
        launched++;
        continue;
      }

      if (this.workerPool) {
        if (this.workerPool.inFlightCount >= 8) break;
        const loadKey = `${dim}:${key}`;
        this.loadingKeys.add(loadKey);
        launched++;
        this.workerPool
          .generateChunk(cx, cz, this.seed, this.worldType, dim)
          .then((chunk) => {
            this.loadingKeys.delete(loadKey);
            if (this.disposed) return;
            const center = this.streamCenters[dim];
            if (
              dim !== this.dimension ||
              !center ||
              Math.abs(cx - center.cx) > center.unloadDist ||
              Math.abs(cz - center.cz) > center.unloadDist
            ) return;
            const targetMap = this.chunksByDim[dim];
            if (!targetMap.has(key)) {
              targetMap.set(key, chunk);
              this.registerActiveFurnaces(chunk, dim);
              if (dim === this.dimension) {
                stitchChunkBorderLighting(this, chunk, dim);
                this.markChunkNeighborsDirty(cx, cz);
              }
            }
          })
          .catch((error: unknown) => {
            this.loadingKeys.delete(loadKey);
            if (!this.disposed) this.events.onChunkGenerationError?.(error, cx, cz, dim);
          });
      } else {
        const chunk = this.generator.generateChunk(cx, cz, dim);
        map.set(key, chunk);
        stitchChunkBorderLighting(this, chunk, dim);
        this.markChunkNeighborsDirty(cx, cz);
        launched++;
      }
    }
  }

  private markChunkNeighborsDirty(cx: number, cz: number): void {
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const c = this.getChunk(cx + dx, cz + dz);
      if (c) c.markAllDirty();
    }
  }

  /**
   * Builds dirty subchunk meshes within a per-frame time budget (prioritized closest to player).
   */
  flushDirtyMeshes(
    playerX: number,
    playerY: number,
    playerZ: number,
    fancyGraphics: boolean,
    upload: (cx: number, sy: number, cz: number, mesh: SubChunkMeshBuffers) => void,
    budgetMs = 5.5
  ): void {
    const start = performance.now();
    const candidates: Array<{ chunk: Chunk; sy: number; distSq: number }> = [];
    this.chunks.forEach((chunk) => {
      for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
        if (chunk.dirtySubChunks[sy] === 0) continue;
        const sc = chunk.subChunks[sy];
        if (!sc || sc.nonAirCount === 0) {
          chunk.dirtySubChunks[sy] = 0;
          this.meshBuildStates.get(chunk)?.delete(sy);
          if (chunk.meshUploadedSubChunks[sy] !== 0) {
            chunk.meshUploadedSubChunks[sy] = 0;
            upload(chunk.cx, sy, chunk.cz, {
              opaque: new Uint32Array(0),
              cutout: new Uint32Array(0),
              translucent: new Uint32Array(0),
            });
          }
          continue;
        }
        const dx = chunk.cx * 16 + 8 - playerX;
        const dy = sy * SUBCHUNK_H + 8 - playerY;
        const dz = chunk.cz * 16 + 8 - playerZ;
        candidates.push({ chunk, sy, distSq: dx * dx + dy * dy + dz * dz });
      }
    });

    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.distSq - b.distSq);

    for (let i = 0; i < candidates.length; i++) {
      const { chunk, sy } = candidates[i];
      let states = this.meshBuildStates.get(chunk);
      if (!states) {
        states = new Map();
        this.meshBuildStates.set(chunk, states);
      }
      let state = states.get(sy);
      const revision = chunk.meshRevision[sy];
      if (!state || state.revision !== revision || state.fancyGraphics !== fancyGraphics) {
        state = { revision, fancyGraphics, nextLy: 0, opaque: [], cutout: [], translucent: [] };
        states.set(sy, state);
      }

      const endLy = Math.min(state.nextLy + MESH_LAYERS_PER_SLICE, SUBCHUNK_H);
      const meshSlice = buildSubChunkMesh(this, chunk, sy, fancyGraphics, state.nextLy, endLy);
      if (meshSlice.opaque.length > 0) state.opaque.push(meshSlice.opaque);
      if (meshSlice.cutout.length > 0) state.cutout.push(meshSlice.cutout);
      if (meshSlice.translucent.length > 0) state.translucent.push(meshSlice.translucent);
      state.nextLy = endLy;

      if (endLy === SUBCHUNK_H) {
        chunk.dirtySubChunks[sy] = 0;
        const mesh = {
          opaque: combineMeshParts(state.opaque),
          cutout: combineMeshParts(state.cutout),
          translucent: combineMeshParts(state.translucent),
        };
        states.delete(sy);
        upload(chunk.cx, sy, chunk.cz, mesh);
        chunk.meshUploadedSubChunks[sy] =
          mesh.opaque.length > 0 || mesh.cutout.length > 0 || mesh.translucent.length > 0 ? 1 : 0;
      }
      if (performance.now() - start >= budgetMs) break;
    }
  }

  flushDirtyMeshesImmediatelyAt(
    wx: number,
    wy: number,
    wz: number,
    fancyGraphics: boolean,
    upload: (cx: number, sy: number, cz: number, mesh: SubChunkMeshBuffers) => void
  ): void {
    if (wy < 0 || wy >= CHUNK_H) return;

    const lx = floorMod(wx, 16);
    const ly = floorMod(wy, 16);
    const lz = floorMod(wz, 16);
    const affected: Array<[number, number, number]> = [[wx, wy, wz]];
    if (lx === 0) affected.push([wx - 1, wy, wz]);
    if (lx === 15) affected.push([wx + 1, wy, wz]);
    if (lz === 0) affected.push([wx, wy, wz - 1]);
    if (lz === 15) affected.push([wx, wy, wz + 1]);
    if (ly === 0 && wy > 0) affected.push([wx, wy - 1, wz]);
    if (ly === 15 && wy < CHUNK_H - 1) affected.push([wx, wy + 1, wz]);

    const visited = new Set<string>();
    for (const [x, y, z] of affected) {
      const cx = x >> 4;
      const cz = z >> 4;
      const sy = y >> 4;
      const key = `${chunkKey(cx, cz)}:${sy}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const chunk = this.chunks.get(chunkKey(cx, cz));
      if (!chunk || chunk.dirtySubChunks[sy] === 0) continue;

      const subChunk = chunk.subChunks[sy];
      const mesh = subChunk && subChunk.nonAirCount > 0
        ? buildSubChunkMesh(this, chunk, sy, fancyGraphics)
        : { opaque: new Uint32Array(0), cutout: new Uint32Array(0), translucent: new Uint32Array(0) };

      chunk.dirtySubChunks[sy] = 0;
      this.meshBuildStates.get(chunk)?.delete(sy);
      upload(chunk.cx, sy, chunk.cz, mesh);
      chunk.meshUploadedSubChunks[sy] =
        mesh.opaque.length > 0 || mesh.cutout.length > 0 || mesh.translucent.length > 0 ? 1 : 0;
    }
  }

  /**
   * Finds safe surface spawn point near (x, z).
   */
  findSpawnY(wx: number, wz: number): number {
    for (let y = CHUNK_H - 2; y >= 1; y--) {
      const b = this.getBlock(wx, y, wz);
      if (b !== BlockId.Air && !isFluidBlock(b)) {
        return y + 1;
      }
    }
    return 70;
  }

  private findPortalNear(wx: number, wz: number, range = 8): { x: number; y: number; z: number; alongX: boolean } | null {
    for (let y = 1; y < CHUNK_H - 3; y++) {
      for (let dz = -range; dz <= range; dz++) {
        for (let dx = -range; dx <= range; dx++) {
          const x = wx + dx;
          const z = wz + dz;
          if (this.getBlock(x, y, z) !== BlockId.NetherPortal) continue;
          if (this.getBlock(x + 1, y, z) === BlockId.NetherPortal) return { x, y, z, alongX: true };
          if (this.getBlock(x, y, z + 1) === BlockId.NetherPortal) return { x, y, z, alongX: false };
        }
      }
    }
    return null;
  }

  private findPortalSite(wx: number, wz: number): { x: number; y: number; z: number } | null {
    for (let radius = 0; radius <= 8; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
          const x = wx + dx;
          const z = wz + dz;
          const y = this.findSpawnY(x, z) + 1;
          if (y < 5 || y >= CHUNK_H - 4) continue;

          let valid = true;
          for (let frameY = -1; frameY <= 3 && valid; frameY++) {
            for (let frameX = -1; frameX <= 2; frameX++) {
              const isInterior = frameX >= 0 && frameX <= 1 && frameY >= 0 && frameY <= 2;
              if (!isInterior && frameX !== -1 && frameX !== 2 && frameY !== -1 && frameY !== 3) continue;
              const blockId = this.getBlock(x + frameX, y + frameY, z - 2);
              if (
                blockId !== BlockId.Air &&
                blockId !== BlockId.Obsidian &&
                !getBlockDef(blockId).isReplaceable
              ) {
                valid = false;
                break;
              }
            }
          }
          for (let platformX = -1; platformX <= 2 && valid; platformX++) {
            for (let platformZ = -2; platformZ <= 0; platformZ++) {
              const blockId = this.getBlock(x + platformX, y - 1, z + platformZ);
              if (isFluidBlock(blockId) && blockId !== BlockId.Water) {
                valid = false;
                break;
              }
            }
          }
          if (valid) return { x, y, z };
        }
      }
    }
    return null;
  }

  private buildPortal(site: { x: number; y: number; z: number }): void {
    const { x, y, z } = site;
    for (let platformX = -1; platformX <= 2; platformX++) {
      for (let platformZ = -2; platformZ <= 0; platformZ++) {
        const px = x + platformX;
        const pz = z + platformZ;
        if (!getBlockDef(this.getBlock(px, y - 1, pz)).isSolid) {
          this.setBlock(px, y - 1, pz, BlockId.Obsidian, 0);
        }
      }
    }
    for (let frameX = -1; frameX <= 2; frameX++) {
      this.setBlock(x + frameX, y - 1, z - 2, BlockId.Obsidian, 0);
      this.setBlock(x + frameX, y + 3, z - 2, BlockId.Obsidian, 0);
    }
    for (let frameY = 0; frameY <= 2; frameY++) {
      this.setBlock(x - 1, y + frameY, z - 2, BlockId.Obsidian, 0);
      this.setBlock(x + 2, y + frameY, z - 2, BlockId.Obsidian, 0);
      this.setBlock(x, y + frameY, z - 2, BlockId.NetherPortal, 0);
      this.setBlock(x + 1, y + frameY, z - 2, BlockId.NetherPortal, 0);
    }
  }

  switchDimension(player: Player): void {
    const nextDim: DimensionId = this.dimension === 'overworld' ? 'nether' : 'overworld';
    let targetX = player.x;
    let targetZ = player.z;
    if (nextDim === 'nether') {
      targetX = Math.floor(player.x / 8) + 0.5;
      targetZ = Math.floor(player.z / 8) + 0.5;
    } else {
      targetX = Math.floor(player.x * 8) + 0.5;
      targetZ = Math.floor(player.z * 8) + 0.5;
    }
    this.dimension = nextDim;
    player.dimension = nextDim;
    player.portalCooldown = 100;

    const pcx = Math.floor(targetX) >> 4;
    const pcz = Math.floor(targetZ) >> 4;
    this.ensureAreaLoadedSync(pcx, pcz, 1);
    const portal = this.findPortalNear(Math.floor(targetX), Math.floor(targetZ));
    if (portal) {
      player.x = portal.alongX ? portal.x + 1 : portal.x + 0.5;
      player.z = portal.alongX ? portal.z + 0.5 : portal.z + 1;
      player.y = portal.y + 0.1;
    } else {
      const site = this.findPortalSite(Math.floor(targetX), Math.floor(targetZ));
      if (site) {
        this.buildPortal(site);
        player.x = site.x + 1;
        player.z = site.z - 1.5;
        player.y = site.y + 0.1;
      } else {
        player.x = targetX;
        player.z = targetZ;
        player.y = this.findSpawnY(Math.floor(targetX), Math.floor(targetZ)) + 0.1;
      }
    }
    player.prevX = player.x;
    player.prevZ = player.z;
    player.vx = player.vy = player.vz = 0;
    this.events.onDimensionChanged?.(nextDim);
  }

  /**
   * Advances simulation by 1 tick (50ms / 20 TPS).
   */
  tick(player: Player): void {
    this.currentTickPlayer = player;
    try {
    this.tickCount++;
    this.timeOfDayTicks = (this.timeOfDayTicks + 1) % 2400000;

    // Weather cycle
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - 0.12);
    }
    if (this.dimension === 'overworld') {
      this.weatherTimer--;
      if (this.weatherTimer <= 0) {
        if (this.weather === 'clear') {
          this.weather = Math.random() < 0.25 ? 'thunder' : 'rain';
          this.weatherTimer = 3600 + Math.floor(Math.random() * 6000);
        } else {
          this.weather = 'clear';
          this.weatherTimer = 12000 + Math.floor(Math.random() * 18000);
        }
      }
      if (this.weather === 'thunder' && Math.random() < 0.005) {
        this.lightningFlash = 1.0;
        this.events.onSound?.('thunder', player.x, player.y, player.z);
      }
    }

    // 1. Scheduled block ticks
    for (let i = this.scheduledTicks.length - 1; i >= 0; i--) {
      const t = this.scheduledTicks[i];
      if (t.dimension !== this.dimension || t.triggerTick > this.tickCount) continue;
      this.scheduledTicks.splice(i, 1);

      if (t.kind === 'fluid') {
        tickFluidAt(this, t.wx, t.wy, t.wz);
      } else if (t.kind === 'fall') {
        checkFallingBlock(this, t.wx, t.wy, t.wz);
      } else if (t.kind === 'torch_off' || t.kind === 'torch_on') {
        if (this.getBlock(t.wx, t.wy, t.wz) !== BlockId.RedstoneTorch) continue;
        const meta = this.getMeta(t.wx, t.wy, t.wz);
        const [supportX, supportY, supportZ] = redstoneTorchSupport(t.wx, t.wy, t.wz, meta);
        const hostPowered = isRedstonePoweredAt(this, supportX, supportY, supportZ, [t.wx, t.wy, t.wz]);
        const isOff = (meta & 8) !== 0;
        if (t.kind === 'torch_off' && hostPowered && !isOff) {
          this.setMeta(t.wx, t.wy, t.wz, meta | 8);
          updateRedstoneAround(this, t.wx, t.wy, t.wz);
        } else if (t.kind === 'torch_on' && !hostPowered && isOff) {
          this.setMeta(t.wx, t.wy, t.wz, meta & ~8);
          updateRedstoneAround(this, t.wx, t.wy, t.wz);
        }
      } else if (t.kind === 'button_off') {
        if (this.getBlock(t.wx, t.wy, t.wz) === BlockId.StoneButton) {
          this.setMeta(t.wx, t.wy, t.wz, this.getMeta(t.wx, t.wy, t.wz) & ~4);
          updateRedstoneAround(this, t.wx, t.wy, t.wz);
        }
      } else if (t.kind === 'plate_check') {
        const plateId = this.getBlock(t.wx, t.wy, t.wz);
        if (plateId === BlockId.OakPressurePlate || plateId === BlockId.StonePressurePlate) {
          const occupied = this.isPressurePlateOccupied(t.wx, t.wy, t.wz, player);
          const m = this.getMeta(t.wx, t.wy, t.wz);
          if (occupied) {
            this.scheduleBlockTick(t.wx, t.wy, t.wz, 10, 'plate_check');
          } else if ((m & 4) !== 0) {
            this.setMeta(t.wx, t.wy, t.wz, m & ~4);
            updateRedstoneAround(this, t.wx, t.wy, t.wz);
            this.events.onSound?.('click', t.wx + 0.5, t.wy + 0.1, t.wz + 0.5);
          }
        }
      }
    }

    // 2. Random ticks (2 per subchunk around player)
    const pcx = Math.floor(player.x) >> 4;
    const pcz = Math.floor(player.z) >> 4;
    for (let dz = -3; dz <= 3; dz++) {
      for (let dx = -3; dx <= 3; dx++) {
        const c = this.getChunk(pcx + dx, pcz + dz);
        if (!c) continue;
        for (let sy = 0; sy < SUBCHUNK_COUNT; sy++) {
          const sc = c.subChunks[sy];
          if (!sc || sc.nonAirCount === 0) continue;
          const baseY = sy * SUBCHUNK_H;
          for (let r = 0; r < 2; r++) {
            const lx = Math.floor(Math.random() * 16);
            const ly = Math.floor(Math.random() * 16);
            const lz = Math.floor(Math.random() * 16);
            performRandomBlockTick(this, c.cx * 16 + lx, baseY + ly, c.cz * 16 + lz);
          }
        }
      }
    }

    // 3. Active furnaces
    for (const key of this.activeFurnaces) {
      const separator = key.indexOf(':');
      const dimension = separator < 0 ? this.dimension : key.slice(0, separator) as DimensionId;
      if (dimension !== this.dimension) continue;
      const position = separator < 0 ? key : key.slice(separator + 1);
      const [fx, fy, fz] = position.split(',').map(Number);
      if (![fx, fy, fz].every(Number.isFinite)) {
        this.activeFurnaces.delete(key);
        continue;
      }
      if (!this.getChunk(fx >> 4, fz >> 4)) continue;
      const id = this.getBlock(fx, fy, fz);
      if (id !== BlockId.Furnace && id !== BlockId.LitFurnace) {
        this.activeFurnaces.delete(key);
        continue;
      }
      const st = this.getFurnaceState(fx, fy, fz);
      if (!st) {
        this.activeFurnaces.delete(key);
        continue;
      }

      const wasBurning = st.burnTime > 0;
      if (st.burnTime > 0) st.burnTime--;

      const recipe = st.input ? findSmeltingRecipe(st.input.id) : undefined;
      const canOutput =
        recipe &&
        (!st.output || (st.output.id === recipe.result.id && st.output.count + recipe.result.count <= 64));

      if (st.burnTime === 0 && canOutput && st.fuel && st.fuel.count > 0) {
        const fuelDef = getItemDef(st.fuel.id);
        if (fuelDef && fuelDef.fuelTicks > 0) {
          st.burnMax = fuelDef.fuelTicks;
          st.burnTime = fuelDef.fuelTicks;
          if (st.fuel.id === ItemId.LavaBucket) {
            st.fuel = { id: ItemId.Bucket, count: 1 };
          } else {
            st.fuel.count--;
            if (st.fuel.count <= 0) st.fuel = null;
          }
        }
      }

      if (st.burnTime > 0 && canOutput && recipe && st.input) {
        st.cookTime++;
        if (st.cookTime >= 200) {
          st.cookTime = 0;
          st.input.count--;
          if (st.input.count <= 0) st.input = null;
          if (!st.output) {
            st.output = { ...recipe.result };
          } else {
            st.output.count += recipe.result.count;
          }
        }
      } else {
        st.cookTime = Math.max(0, st.cookTime - 2);
      }

      const isBurning = st.burnTime > 0;
      if (wasBurning !== isBurning) {
        this.setBlock(fx, fy, fz, isBurning ? BlockId.LitFurnace : BlockId.Furnace, this.getMeta(fx, fy, fz));
      }
      if (!isBurning && !canOutput) {
        this.activeFurnaces.delete(key);
      }
    }

    // 4. Entities tick & interactions
    const dayTick = ((this.timeOfDayTicks % 24000) + 24000) % 24000;
    const isDaylight = this.dimension === 'overworld' && dayTick < 12600;
    const heldId = player.getHeldItem()?.id ?? 0;

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      if (e.dimension !== this.dimension) continue;
      if (e.dead) {
        this.entities.splice(i, 1);
        continue;
      }
      if (!this.getChunk(Math.floor(e.x) >> 4, Math.floor(e.z) >> 4)) continue;

      if (e instanceof MobEntity) {
        e.tick(this, {
          playerX: player.x,
          playerY: player.y,
          playerZ: player.z,
          playerHeldItemId: heldId,
          playerAlive: player.health > 0 && player.gamemode === 'survival',
          isDaylight,
          isRaining: this.weather === 'rain' || this.weather === 'thunder',
          dimension: this.dimension,
          onMeleeAttackPlayer: (dmg, kbX, kbZ, kind) => {
            player.takeDamage(dmg, kind, kbX, kbZ);
          },
          onShootArrow: (ax, ay, az, avx, avy, avz) => {
            const arrow = new ArrowEntity(ax, ay, az, avx, avy, avz, 4, false);
            arrow.dimension = this.dimension;
            this.entities.push(arrow);
            this.events.onSound?.('bow', ax, ay, az);
          },
          onMobSound: (kind, sx, sy, sz, ev) => {
            this.events.onSound?.(`${kind}_${ev}`, sx, sy, sz);
          },
        });
      } else if (e instanceof DroppedItemEntity) {
        e.tick(this);
        // Pickup check
        if (e.pickupDelay <= 0 && player.health > 0 && player.gamemode !== 'spectator') {
          const dist = Math.hypot(e.x - player.x, e.y - (player.y + 0.7), e.z - player.z);
          if (dist < 1.8 && player.getItemCapacity(e.itemStack) > 0) {
            // Pull gently
            e.vx += (player.x - e.x) * 0.12;
            e.vy += (player.y + 0.7 - e.y) * 0.12;
            e.vz += (player.z - e.z) * 0.12;
            if (dist < 1.05) {
              const countBeforePickup = e.itemStack.count;
              player.addItem(e.itemStack);
              const collectedCount = countBeforePickup - e.itemStack.count;
              if (collectedCount > 0) {
                if (e.itemStack.count <= 0) e.dead = true;
                this.events.onItemPickup?.({ ...e.itemStack, count: collectedCount });
                this.events.onSound?.('pop', player.x, player.y, player.z);
              }
            }
          }
        }
      } else if (e instanceof PrimedTntEntity) {
        e.tick(this);
      } else if (e instanceof FallingBlockEntity) {
        e.tick(this);
      } else if (e instanceof ArrowEntity) {
        e.tick(
          this,
          (box: AABB) => {
            for (const target of this.entities) {
              if (
                target.dimension === this.dimension &&
                target instanceof MobEntity &&
                !target.dead &&
                aabbIntersects(box, target.getAABB())
              ) {
                const killed = target.takeDamage(e.damage, e.vx * 0.5, e.vz * 0.5, this);
                if (killed && target.dead) {
                  player.addXp(MOB_STATS[target.kind].xp);
                }
                this.events.onSound?.('arrow_hit', e.x, e.y, e.z);
                return true;
              }
            }
            return false;
          },
          (box: AABB) => {
            if (player.gamemode === 'survival' && aabbIntersects(box, player.getAABB())) {
              player.takeDamage(e.damage, 'arrow', e.vx * 0.3, e.vz * 0.3);
              this.events.onSound?.('arrow_hit', e.x, e.y, e.z);
              return true;
            }
            return false;
          }
        );
        if (!e.dead && e.fromPlayer && e.inGround && e.ageTicks > 10 && player.gamemode !== 'spectator') {
          const dist = Math.hypot(e.x - player.x, e.y - (player.y + 0.7), e.z - player.z);
          if (dist < 1.35) {
            if (player.gamemode === 'creative' || player.addItem({ id: ItemId.Arrow, count: 1 })) {
              e.dead = true;
              this.events.onSound?.('pop', player.x, player.y, player.z);
            }
          }
        }
      }
    }

    // 5. Natural Mob Spawning (every 40 ticks, capped at 28 hostile / 10 passive)
    if (this.tickCount % 40 === 0 && this.dimension === 'overworld') {
      const mobs = this.entities.filter(
        (entity): entity is MobEntity => entity.dimension === this.dimension && entity instanceof MobEntity
      );
      const hostileCount = mobs.filter((mob) => MOB_STATS[mob.kind].hostile).length;
      const passiveCount = mobs.length - hostileCount;
      this.tryNaturalMobSpawn(player, isDaylight, hostileCount < 28, passiveCount < 10);
    }

    // 6. Nether Portal Check
    const inPortal = this.getBlock(Math.floor(player.x), Math.floor(player.y + 0.6), Math.floor(player.z)) === BlockId.NetherPortal;
    if (inPortal && player.portalCooldown <= 0) {
      player.portalTimer++;
      if (player.portalTimer >= (player.gamemode === 'creative' ? 10 : 80)) {
        player.portalTimer = 0;
        this.switchDimension(player);
      }
    } else {
      player.portalTimer = 0;
    }

    // 7. Pressure Plate activation & Animal breeding
    this.checkPressurePlates(player);
    this.checkAnimalBreeding(player);
    } finally {
      this.currentTickPlayer = null;
    }
  }

  private checkAnimalBreeding(player: Player): void {
    for (let i = 0; i < this.entities.length; i++) {
      const a = this.entities[i];
      if (a.dimension !== this.dimension || !(a instanceof MobEntity) || a.dead || a.loveTicks <= 0) continue;
      for (let j = i + 1; j < this.entities.length; j++) {
        const b = this.entities[j];
        if (
          b.dimension !== this.dimension ||
          !(b instanceof MobEntity) ||
          b.dead ||
          b.loveTicks <= 0 ||
          b.kind !== a.kind
        ) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        if (d < 2.6) {
          a.loveTicks = 0;
          b.loveTicks = 0;
          a.breedCooldown = 1200;
          b.breedCooldown = 1200;
          this.spawnMob(a.kind, (a.x + b.x) * 0.5, Math.max(a.y, b.y) + 0.2, (a.z + b.z) * 0.5);
          player.addXp(2);
          this.events.onSound?.('pop', a.x, a.y, a.z);
          break;
        }
      }
    }
  }

  private isPressurePlateOccupied(wx: number, wy: number, wz: number, player: Player): boolean {
    const plateId = this.getBlock(wx, wy, wz);
    const plateBox: AABB = {
      minX: wx + 0.0625, minY: wy, minZ: wz + 0.0625,
      maxX: wx + 0.9375, maxY: wy + 0.35, maxZ: wz + 0.9375,
    };
    if (player.gamemode !== 'spectator' && aabbIntersects(player.getAABB(), plateBox)) {
      return true;
    }
    for (const e of this.entities) {
      if (e.dimension !== this.dimension || e.dead || !aabbIntersects(e.getAABB(), plateBox)) continue;
      if (e instanceof MobEntity) return true;
      if (plateId === BlockId.OakPressurePlate && (e instanceof DroppedItemEntity || e instanceof ArrowEntity)) {
        return true;
      }
    }
    return false;
  }

  private checkPressurePlates(player: Player): void {
    const activateInBox = (box: AABB, canActivateStone: boolean): void => {
      const y = Math.floor(box.minY + 0.05);
      for (let wx = Math.floor(box.minX); wx <= Math.floor(box.maxX - 1e-6); wx++) {
        for (let wz = Math.floor(box.minZ); wz <= Math.floor(box.maxZ - 1e-6); wz++) {
          const plateId = this.getBlock(wx, y, wz);
          if (plateId !== BlockId.OakPressurePlate && plateId !== BlockId.StonePressurePlate) continue;
          if (plateId === BlockId.StonePressurePlate && !canActivateStone) continue;
          const meta = this.getMeta(wx, y, wz);
          if ((meta & 4) !== 0) continue;
          this.setMeta(wx, y, wz, meta | 4);
          updateRedstoneAround(this, wx, y, wz);
          this.events.onSound?.('click', wx + 0.5, y + 0.1, wz + 0.5);
          this.scheduleBlockTick(wx, y, wz, 10, 'plate_check');
        }
      }
    };
    if (player.gamemode !== 'spectator') {
      activateInBox(player.getAABB(), true);
    }
    for (const e of this.entities) {
      if (
        e.dimension === this.dimension &&
        !e.dead &&
        (e instanceof MobEntity || e instanceof DroppedItemEntity || e instanceof ArrowEntity)
      ) {
        activateInBox(e.getAABB(), e instanceof MobEntity);
      }
    }
  }

  private tryNaturalMobSpawn(
    player: Player,
    isDaylight: boolean,
    allowHostiles: boolean,
    allowPassives: boolean
  ): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 24 + Math.random() * 26;
    const sx = Math.floor(player.x + Math.cos(angle) * dist);
    const sz = Math.floor(player.z + Math.sin(angle) * dist);
    const c = this.getChunk(sx >> 4, sz >> 4);
    if (!c) return;

    const top = c.getHeight(floorMod(sx, 16), floorMod(sz, 16));
    const spawnY = Math.random() < 0.35 ? 4 + Math.floor(Math.random() * Math.max(1, top - 6)) : top;
    const isSurfaceSpawn = spawnY === top;
    if (spawnY < 5 || spawnY >= CHUNK_H - 3) return;
    const floorBlock = this.getBlock(sx, spawnY - 1, sz);
    if (this.getBlock(sx, spawnY, sz) !== BlockId.Air || this.getBlock(sx, spawnY + 1, sz) !== BlockId.Air) return;

    const sky = this.getSkyLight(sx, spawnY, sz);
    const blk = this.getBlockLight(sx, spawnY, sz);
    const effLight = Math.max(isDaylight ? sky : Math.min(sky, 4), blk);

    let kind: MobKind | null = null;
    if (allowPassives && isSurfaceSpawn && floorBlock === BlockId.GrassBlock && effLight >= 9 && Math.random() < 0.45) {
      const kinds: MobKind[] = ['pig', 'cow', 'sheep', 'chicken'];
      kind = kinds[Math.floor(Math.random() * kinds.length)];
    } else if (allowHostiles && effLight <= 7 && getBlockDef(floorBlock).isSolid) {
      const hostiles: MobKind[] = ['zombie', 'skeleton', 'creeper', 'spider'];
      kind = hostiles[Math.floor(Math.random() * hostiles.length)];
    }
    if (!kind || !this.canSpawnMob(kind, sx + 0.5, spawnY, sz + 0.5)) return;
    this.spawnMob(kind, sx + 0.5, spawnY, sz + 0.5);
  }

  private canSpawnMob(kind: MobKind, x: number, y: number, z: number): boolean {
    const stats = MOB_STATS[kind];
    const halfWidth = stats.width * 0.5;
    const entityBox: AABB = {
      minX: x - halfWidth,
      minY: y,
      minZ: z - halfWidth,
      maxX: x + halfWidth,
      maxY: y + stats.height,
      maxZ: z + halfWidth,
    };
    for (let blockY = Math.floor(entityBox.minY); blockY <= Math.floor(entityBox.maxY - 1e-6); blockY++) {
      for (let blockZ = Math.floor(entityBox.minZ); blockZ <= Math.floor(entityBox.maxZ - 1e-6); blockZ++) {
        for (let blockX = Math.floor(entityBox.minX); blockX <= Math.floor(entityBox.maxX - 1e-6); blockX++) {
          const blockId = this.getBlock(blockX, blockY, blockZ);
          for (const localBox of getBlockCollisionBoxes(blockId, this.getMeta(blockX, blockY, blockZ))) {
            const blockBox: AABB = {
              minX: blockX + localBox.minX,
              minY: blockY + localBox.minY,
              minZ: blockZ + localBox.minZ,
              maxX: blockX + localBox.maxX,
              maxY: blockY + localBox.maxY,
              maxZ: blockZ + localBox.maxZ,
            };
            if (aabbIntersects(entityBox, blockBox)) return false;
          }
        }
      }
    }
    return true;
  }

  exportModifiedChunks(): SerializedChunk[] {
    const out: SerializedChunk[] = [];
    for (const dim of ['overworld', 'nether'] as const) {
      this.chunksByDim[dim].forEach((c) => {
        if (c.modified) {
          out.push(serializeChunk(c, dim));
        }
      });
    }
    return out;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.workerPool?.dispose();
    this.workerPool = null;
  }
}
