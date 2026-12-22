import { aabbIntersects, clamp, getCardinalDirection, getLookVector, lerp } from './math/math';
import { getBiomeDef } from './registry/biomes';
import {
  BlockId,
  RenderShape,
  getBlockCollisionBoxes,
  getBlockDef,
  isBlockSolidAt,
  isFluidBlock,
  isPlantBlock,
  isSaplingBlock,
  ToolType,
} from './registry/blocks';
import {
  ArmorSlot,
  ItemId,
  ItemStack,
  computeBreakTimeSeconds,
  getAttackCooldownTicks,
  getBlockDrops,
  getItemDef,
  getItemIdByKey,
} from './registry/items';
import { SMELTING_RECIPES } from './registry/recipes';
import { MobKind } from './entities/EntityTypes';
import { ArrowEntity } from './entities/Entity';
import { MOB_STATS, MobEntity } from './entities/Mob';
import { SoundEngine } from './audio/SoundEngine';
import { WebGLRenderer } from './render/WebGLRenderer';
import { WeatherType } from './render/SkyRenderer';
import { WorldMetadata, WorldStorage } from './storage/WorldStorage';
import { ItemIconRenderer } from './ui/ItemIconRenderer';
import { GameOptions, UIManager, getBlockTargetDebugLabel, type ScreenMode } from './ui/UIManager';
import { getCameraPose, nextCameraMode, type CameraMode } from './render/Camera';
import { DimensionId } from './world/Chunk';
import { WorldType } from './world/WorldGen';
import {
  growTree,
  tryIgniteNetherPortal,
  updateRedstoneAround,
} from './engine/BlockMechanics';
import { Gamemode, Player } from './engine/Player';
import { RaycastBlockHit, raycastBlocks } from './engine/Raycast';
import { World } from './engine/World';

interface RayPoint {
  x: number;
  y: number;
  z: number;
}

interface RayBounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export function rayAabbDistance(origin: RayPoint, direction: RayPoint, box: RayBounds, maxDistance: number): number | null {
  let near = 0;
  let far = maxDistance;
  const axes: Array<[number, number, number, number]> = [
    [origin.x, direction.x, box.minX, box.maxX],
    [origin.y, direction.y, box.minY, box.maxY],
    [origin.z, direction.z, box.minZ, box.maxZ],
  ];
  for (const [position, velocity, min, max] of axes) {
    if (Math.abs(velocity) < 1e-8) {
      if (position < min || position > max) return null;
      continue;
    }
    let first = (min - position) / velocity;
    let last = (max - position) / velocity;
    if (first > last) [first, last] = [last, first];
    near = Math.max(near, first);
    far = Math.min(far, last);
    if (near > far) return null;
  }
  return far >= 0 && near <= maxDistance ? near : null;
}

export function normalizeGiveItemKey(key: string): string {
  return key.trim().toLowerCase().replace(/^minecraft:/, '');
}

const SIMULATION_PAUSED_MODES = new Set<ScreenMode>(['pause', 'options', 'death', 'chat']);

export function getRenderInterpolationAlpha(mode: ScreenMode, tickAccumulator: number): number {
  return SIMULATION_PAUSED_MODES.has(mode) ? 1 : tickAccumulator / 0.05;
}

export class Game {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly icons: ItemIconRenderer;
  private readonly sound: SoundEngine;
  private readonly storage: WorldStorage;
  readonly ui: UIManager;

  world: World;
  readonly player = new Player();
  private currentWorldMeta: WorldMetadata | null = null;
  private savedChunkMap = new Map<string, ReturnType<World['exportModifiedChunks']>[number]>();

  // Input state
  private keys = new Set<string>();
  private mouseLeft = false;
  private mouseRight = false;
  private lastSpaceTap = 0;
  private lastWTap = 0;
  private sprintLatch = false;
  private f3Pressed = false;
  private f3ComboUsed = false;
  private showChunkBorders = false;
  private cameraMode: CameraMode = 'first-person';

  // Mining / interaction state
  private miningPos: [number, number, number] | null = null;
  private miningProgress = 0;
  private miningCooldown = 0;
  private miningSoundTimer = 0;
  private placeCooldown = 0;
  private repeatRightClickPlacement = false;
  private attackCooldown = 0;
  private targetHit: RaycastBlockHit | null = null;

  // Loop timing
  private lastFrameTime = performance.now();
  private tickAccumulator = 0;
  private fpsCounter = 0;
  private fpsTimer = performance.now();
  private currentFps = 60;
  private tpsCounter = 0;
  private currentTps = 20;
  private autoSaveTimer = 0;
  private animId = 0;
  private lifecycleSave: Promise<void> | null = null;
  private sprintFovModifier = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    let iconRenderer: ItemIconRenderer | null = null;
    this.renderer = new WebGLRenderer(canvas, (id) => iconRenderer?.getIconCanvas(id) ?? null);
    this.icons = new ItemIconRenderer(this.renderer.atlas);
    iconRenderer = this.icons;
    this.sound = new SoundEngine();
    this.storage = new WorldStorage();

    // Create scenic preview world for Title Screen panorama
    this.world = new World('mineclone-panorama', 'default', true);
    this.initPanoramaWorld();

    this.ui = new UIManager(uiRoot, this.icons, {
      onPlayQuick: (gm) => this.startNewWorld(`Quick ${gm === 'creative' ? 'Creative' : 'Survival'}`, String(Math.floor(Math.random() * 999999)), gm, 'default'),
      onLoadWorld: (id) => void this.loadSavedWorld(id).catch((error) => this.reportStorageError('load', error)),
      onDeleteWorld: (id) => this.storage.deleteWorld(id),
      onCreateWorld: (name, seed, gm, wt) => this.startNewWorld(name, seed, gm, wt),
      onListWorlds: () => this.storage.listWorlds(),
      onResume: () => {
        void this.ui.setMode('playing', this.player);
        this.requestLock();
      },
      onSaveAndQuit: () => void this.saveAndReturnToTitle().catch((error) => this.reportStorageError('save', error)),
      onRespawn: () => this.respawnPlayer(),
      onOptionsChanged: (opts) => this.applyOptions(opts),
      onCommand: (cmd) => this.handleChatOrCommand(cmd),
      onDropCursorStack: (stack) => {
        const dir = getLookVector(this.player.yaw, this.player.pitch);
        this.world.spawnDroppedItem(
          this.player.x + dir.x * 1.1,
          this.player.y + 1.3,
          this.player.z + dir.z * 1.1,
          stack,
          40
        );
      },
      onClickSound: () => this.sound.playNamed('click'),
      onMarkFurnaceActive: (wx, wy, wz) => {
        this.world.activeFurnaces.add(`${this.world.dimension}:${wx},${wy},${wz}`);
      },
      onTakeFurnaceOutput: (itemId, count) => {
        const rec = SMELTING_RECIPES.find((r) => r.result.id === itemId);
        const xp = Math.round((rec?.xp ?? 0.5) * count);
        if (xp > 0) this.player.addXp(xp);
      },
      onCloseChest: () => this.sound.playNamed('chest_close'),
    });

    this.applyOptions(this.ui.options);
    this.bindEvents();
    this.exposeDebugHook();
    this.loop(performance.now());
  }

  private resetTransientGameState(): void {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.lastSpaceTap = 0;
    this.lastWTap = 0;
    this.sprintLatch = false;
    this.f3Pressed = false;
    this.f3ComboUsed = false;
    this.showChunkBorders = false;
    this.cameraMode = 'first-person';
    this.miningPos = null;
    this.miningProgress = 0;
    this.miningCooldown = 0;
    this.miningSoundTimer = 0;
    this.placeCooldown = 0;
    this.repeatRightClickPlacement = false;
    this.attackCooldown = 0;
    this.targetHit = null;
    this.autoSaveTimer = 0;
    this.tpsCounter = 0;
    this.currentTps = 20;
    this.player.resetUseState();
    this.ui.showF3 = false;
    this.ui.cursorStack = null;
    this.ui.craftGrid.fill(null);
    this.ui.activeChest = null;
    this.ui.activeFurnace = null;
    this.ui.activeContainerPos = null;
  }

  private initPanoramaWorld(): void {
    this.world.ensureAreaLoadedSync(0, 0, 0);
    const py = this.world.findSpawnY(8, 8);
    this.player.x = this.player.prevX = 8.5;
    this.player.y = this.player.prevY = py + 12;
    this.player.z = this.player.prevZ = 8.5;
    this.player.pitch = -0.22;
  }

  private attachWorldEvents(): void {
    this.world.events = {
      onBlockBroken: (wx, wy, wz, blockId) => {
        this.renderer.particles.spawnBlockBreak(wx, wy, wz, blockId);
        this.sound.playMaterial(getBlockDef(blockId).sound, 'break');
      },
      onExplosion: (wx, wy, wz, radius) => {
        this.renderer.particles.spawnExplosion(wx, wy, wz, Math.round(radius * 14));
      },
      onItemPickup: () => {
        this.sound.playNamed('pop');
      },
      onSound: (name, x, y, z) => {
        this.sound.playNamed(name, x, y, z);
      },
      onChunkUnloaded: (cx, cz) => {
        this.renderer.unloadChunkMeshes(cx, cz);
      },
      onChunkGenerationError: (error, cx, cz, dimension) => {
        const detail = error instanceof Error ? error.message : String(error);
        this.ui.addChatMessage(`Chunk ${cx},${cz} in ${dimension} failed to generate: ${detail}`);
      },
      onDimensionChanged: () => {
        this.renderer.clearAllMeshes();
        this.renderer.particles.clear();
        this.sound.playNamed('portal');
      },
    };
  }

  private setupPlayerCallbacks(): void {
    this.player.onDamage = (_amount, source) => {
      this.sound.playNamed('hurt');
      if (this.player.health <= 0) {
        this.clearGameplayInput();
        this.player.xpLevel = 0;
        this.player.xpProgress = 0;
        for (let i = 0; i < 36; i++) {
          const s = this.player.inventory[i];
          if (s) {
            this.world.spawnDroppedItem(this.player.x, this.player.y + 0.5, this.player.z, s);
            this.player.inventory[i] = null;
          }
        }
        for (let i = 0; i < 4; i++) {
          const a = this.player.armor[i];
          if (a) {
            this.world.spawnDroppedItem(this.player.x, this.player.y + 0.5, this.player.z, a);
            this.player.armor[i] = null;
          }
        }
        for (const stack of this.ui.craftGrid) {
          if (stack) this.world.spawnDroppedItem(this.player.x, this.player.y + 0.5, this.player.z, stack);
        }
        if (this.ui.cursorStack) {
          this.world.spawnDroppedItem(this.player.x, this.player.y + 0.5, this.player.z, this.ui.cursorStack);
        }
        this.ui.craftGrid.fill(null);
        this.ui.cursorStack = null;
        if (document.pointerLockElement === this.canvas) {
          document.exitPointerLock();
        }
        const msgMap: Record<string, string> = {
          fall: 'You fell from a high place.',
          lava: 'You tried to swim in lava.',
          fire: 'You went up in flames.',
          drown: 'You drowned.',
          starve: 'You starved to death.',
          void: 'You fell out of the world.',
          cactus: 'You were pricked to death.',
          explosion: 'You blew up!',
          tnt: 'You blew up!',
          creeper: 'You were blown up by Creeper.',
          command: 'You were killed by command.',
          arrow: 'You were shot by Skeleton.',
          zombie: 'You were slain by Zombie.',
          spider: 'You were slain by Spider.',
        };
        this.ui.setDeath(msgMap[source] ?? 'You died in action!', this.player);
      }
    };
    this.player.onStepSound = (blockId) => {
      this.sound.playMaterial(getBlockDef(blockId).sound, 'step');
    };
    this.player.onSplash = (x, y, z) => {
      this.renderer.particles.spawnSplash(x, y, z);
      this.sound.playNamed('splash');
    };
    this.player.onLevelUp = () => {
      this.sound.playNamed('levelup');
    };
  }

  startNewWorld(name: string, seed: string, gamemode: Gamemode, worldType: WorldType): void {
    this.resetTransientGameState();
    this.renderer.clearAllMeshes();
    this.world.dispose();

    this.world = new World(seed, worldType, true);
    this.attachWorldEvents();
    this.savedChunkMap.clear();

    this.world.ensureAreaLoadedSync(0, 0, 1);
    const sx = 8;
    const sz = 8;
    const sy = this.world.findSpawnY(sx, sz);

    this.player.load({
      x: sx + 0.5,
      y: sy + 0.1,
      z: sz + 0.5,
      yaw: 0,
      pitch: 0,
      dimension: 'overworld',
      gamemode,
      health: 20,
      hunger: 20,
      saturation: 5,
      air: 300,
      xpLevel: 0,
      xpProgress: 0,
      selectedHotbar: 0,
      spawnX: sx + 0.5,
      spawnY: sy + 0.1,
      spawnZ: sz + 0.5,
      inventory: new Array(36).fill(null),
      armor: new Array(4).fill(null),
    });
    this.player.isFlying = gamemode === 'creative';
    this.setupPlayerCallbacks();

    // Helpful starter loadout in Creative (or modest starter kit? In real survival you start empty-handed, in creative let's pre-fill hotbar with iconic blocks & tools!)
    if (gamemode === 'creative') {
      this.player.inventory[0] = { id: BlockId.GrassBlock, count: 64 };
      this.player.inventory[1] = { id: BlockId.Cobblestone, count: 64 };
      this.player.inventory[2] = { id: BlockId.OakPlanks, count: 64 };
      this.player.inventory[3] = { id: BlockId.Glass, count: 64 };
      this.player.inventory[4] = { id: BlockId.Torch, count: 64 };
      this.player.inventory[5] = { id: BlockId.Obsidian, count: 64 };
      this.player.inventory[6] = { id: ItemId.FlintAndSteel, count: 1 };
      this.player.inventory[7] = { id: ItemId.DiamondSword, count: 1 };
      this.player.inventory[8] = { id: ItemId.DiamondPickaxe, count: 1 };
    }

    // Spawn a couple friendly animals nearby on Overworld start
    for (const [kind, ox, oz] of [
      ['pig', 14, 12],
      ['cow', 4, 15],
      ['sheep', 16, 4],
      ['chicken', 2, 3],
    ] as Array<[MobKind, number, number]>) {
      const my = this.world.findSpawnY(ox, oz);
      this.world.spawnMob(kind, ox + 0.5, my, oz + 0.5);
    }

    this.currentWorldMeta = {
      id: `world_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      name,
      seed,
      worldType,
      gamemode,
      createdAt: Date.now(),
      lastPlayed: Date.now(),
      timeOfDayTicks: this.world.timeOfDayTicks,
      weather: this.world.weather,
      dimension: 'overworld',
    };

    void this.ui.setMode('playing', this.player);
    this.ui.addChatMessage(`Loaded "${name}" (Seed: ${seed})`);
    this.requestLock();
    void this.saveCurrentWorld().catch((error) => this.reportStorageError('initial save', error));
  }

  async loadSavedWorld(worldId: string): Promise<void> {
    const bundle = await this.storage.loadWorld(worldId);
    if (!bundle) return;

    this.resetTransientGameState();
    this.renderer.clearAllMeshes();
    this.world.dispose();

    this.currentWorldMeta = { ...bundle.meta };
    this.savedChunkMap = this.storage.chunksToMap(bundle.chunks);
    this.world = new World(bundle.meta.seed, bundle.meta.worldType, true);
    this.world.dimension = bundle.meta.dimension;
    this.world.timeOfDayTicks = bundle.meta.timeOfDayTicks;
    this.world.weather = bundle.meta.weather;
    this.attachWorldEvents();

    this.player.load(bundle.player);
    this.setupPlayerCallbacks();

    const pcx = Math.floor(this.player.x) >> 4;
    const pcz = Math.floor(this.player.z) >> 4;
    this.world.ensureAreaLoadedSync(pcx, pcz, 1, this.savedChunkMap);
    this.world.importState(bundle.worldState);
    this.world.rebuildActiveFurnaces();

    await this.ui.setMode('playing', this.player);
    this.ui.addChatMessage(`Loaded "${bundle.meta.name}"`);
    this.requestLock();
  }

  private async saveCurrentWorld(): Promise<void> {
    if (!this.currentWorldMeta) return;
    this.currentWorldMeta.lastPlayed = Date.now();
    this.currentWorldMeta.gamemode = this.player.gamemode;
    this.currentWorldMeta.timeOfDayTicks = this.world.timeOfDayTicks;
    this.currentWorldMeta.weather = this.world.weather;
    this.currentWorldMeta.dimension = this.world.dimension;

    const modifiedChunks = this.world.exportModifiedChunks();
    const chunks = this.storage.chunksToMap([...this.savedChunkMap.values(), ...modifiedChunks]);
    const playerState = this.player.serialize();
    if (playerState.health <= 0) playerState.health = 1;
    await this.storage.saveWorld({
      meta: this.currentWorldMeta,
      player: playerState,
      chunks: [...chunks.values()],
      worldState: this.world.exportState(),
    });
    this.savedChunkMap = chunks;
  }

  private reportStorageError(operation: string, error: unknown): void {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`World ${operation} failed:`, error);
    this.ui.addChatMessage(`World ${operation} failed: ${detail}`);
  }

  private async saveAndReturnToTitle(): Promise<void> {
    await this.saveCurrentWorld();
    this.resetTransientGameState();
    this.currentWorldMeta = null;
    this.savedChunkMap.clear();
    this.renderer.clearAllMeshes();
    this.world.dispose();
    this.world = new World('mineclone-panorama', 'default', true);
    this.initPanoramaWorld();
    await this.ui.setMode('title');
  }

  private respawnPlayer(): void {
    this.resetTransientGameState();
    this.player.health = 20;
    this.player.hunger = 20;
    this.player.saturation = 5;
    this.player.air = 300;
    this.player.fireTicks = 0;
    this.player.fallDistance = 0;
    this.player.vx = this.player.vy = this.player.vz = 0;
    if (this.world.dimension !== 'overworld') {
      this.world.dimension = 'overworld';
      this.player.dimension = 'overworld';
      this.renderer.clearAllMeshes();
    }
    const pcx = Math.floor(this.player.spawnX) >> 4;
    const pcz = Math.floor(this.player.spawnZ) >> 4;
    this.world.ensureAreaLoadedSync(pcx, pcz, 1, this.savedChunkMap);
    if (this.player.hasBedSpawn) {
      const bedBlock = this.world.getBlock(
        Math.floor(this.player.spawnX),
        Math.floor(this.player.spawnY - 0.1),
        Math.floor(this.player.spawnZ)
      );
      if (bedBlock !== BlockId.Bed) {
        this.player.hasBedSpawn = false;
        this.world.ensureAreaLoadedSync(0, 0, 1, this.savedChunkMap);
        this.player.spawnX = 8.5;
        this.player.spawnY = this.world.findSpawnY(8, 8) + 0.1;
        this.player.spawnZ = 8.5;
        this.ui.addChatMessage('Your home bed was missing or obstructed.');
      }
    }
    this.player.x = this.player.prevX = this.player.spawnX;
    this.player.y = this.player.prevY = this.player.spawnY;
    this.player.z = this.player.prevZ = this.player.spawnZ;
    void this.ui.setMode('playing', this.player);
    this.requestLock();
  }

  private applyOptions(opts: GameOptions): void {
    this.sound.masterVolume = opts.masterVolume;
    this.sound.musicVolume = opts.musicVolume;
    this.sound.sfxVolume = opts.sfxVolume;
    this.sound.applyVolumes();
  }

  requestLock(): void {
    this.sound.unlock();
    if (document.pointerLockElement !== this.canvas && this.ui.mode === 'playing') {
      this.canvas.tabIndex = 0;
      this.canvas.focus?.();
      try {
        const res = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Browser may block pointer lock (e.g. immediately after Escape); next canvas click will lock.
      }
    }
  }

  private clearGameplayInput(): void {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.repeatRightClickPlacement = false;
    this.miningPos = null;
    this.miningProgress = 0;
    this.miningSoundTimer = 0;
    this.player.resetUseState();
  }

  private bindEvents(): void {
    window.addEventListener('beforeunload', () => this.requestLifecycleSave());
    window.addEventListener('pagehide', () => this.requestLifecycleSave());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.requestLifecycleSave();
    });

    this.canvas.addEventListener('mousedown', (e) => {
      this.sound.unlock();
      if (this.ui.mode !== 'playing') return;
      if (document.pointerLockElement !== this.canvas) {
        this.requestLock();
        return;
      }
      if (e.button === 0) {
        this.mouseLeft = true;
        this.handleLeftClickStart();
      } else if (e.button === 2) {
        this.mouseRight = true;
        this.handleRightClickAction();
      } else if (e.button === 1) {
        e.preventDefault();
        this.handlePickBlock();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseLeft = false;
        this.miningProgress = 0;
        this.miningPos = null;
      } else if (e.button === 2) {
        if (this.mouseRight && this.player.bowChargeTicks > 0) {
          this.releaseBowShot();
        }
        this.mouseRight = false;
        this.repeatRightClickPlacement = false;
        this.player.bowChargeTicks = 0;
        this.player.eatTicks = 0;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas || this.ui.mode !== 'playing') return;
      const sens = 0.0022 * this.ui.options.mouseSensitivity;
      this.player.yaw -= e.movementX * sens;
      this.player.pitch = clamp(this.player.pitch - e.movementY * sens, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    });

    window.addEventListener('wheel', (e) => {
      if (this.ui.mode !== 'playing') return;
      const dir = e.deltaY > 0 ? 1 : -1;
      this.selectHotbar((this.player.selectedHotbar + dir + 9) % 9);
    }, { passive: true });

    window.addEventListener('blur', () => {
      this.clearGameplayInput();
      this.f3Pressed = false;
      this.miningPos = null;
      this.miningProgress = 0;
    });

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.canvas && this.ui.mode === 'playing') {
        this.clearGameplayInput();
        void this.ui.setMode('pause', this.player);
      }
    });

    window.addEventListener('keydown', (e) => {
      this.sound.unlock();
      const activeTag = document.activeElement?.tagName;
      if (e.code === 'Escape') {
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
          (document.activeElement as HTMLElement).blur();
        }
        if (this.ui.mode === 'chat') {
          e.preventDefault();
          void this.ui.setMode('playing', this.player);
          this.requestLock();
        } else if (this.ui.mode === 'options') {
          e.preventDefault();
          void this.ui.setMode(this.currentWorldMeta ? 'pause' : 'title', this.player);
        } else if (this.ui.isContainerOpen()) {
          e.preventDefault();
          void this.ui.setMode('playing', this.player);
          this.requestLock();
        } else if (this.ui.mode === 'pause') {
          e.preventDefault();
          void this.ui.setMode('playing', this.player);
          this.requestLock();
        } else if (this.ui.mode === 'playing') {
          this.clearGameplayInput();
          if (document.pointerLockElement === this.canvas) document.exitPointerLock();
          void this.ui.setMode('pause', this.player);
        } else if (this.ui.mode === 'create_world') {
          e.preventDefault();
          void this.ui.setMode('worlds');
        } else if (this.ui.mode === 'worlds') {
          e.preventDefault();
          void this.ui.setMode('title');
        }
        return;
      }

      if (this.ui.mode === 'chat') return;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        return;
      }

      if (
        this.ui.mode === 'playing' &&
        document.pointerLockElement !== this.canvas &&
        (e.code === 'KeyW' ||
          e.code === 'KeyA' ||
          e.code === 'KeyS' ||
          e.code === 'KeyD' ||
          e.code === 'Space' ||
          e.code === 'ShiftLeft' ||
          e.code === 'ShiftRight')
      ) {
        this.requestLock();
      }

      if (e.code === 'F3') {
        e.preventDefault();
        this.f3Pressed = true;
        this.f3ComboUsed = false;
        return;
      }
      if (this.f3Pressed && e.code === 'KeyG') {
        e.preventDefault();
        this.f3ComboUsed = true;
        this.showChunkBorders = !this.showChunkBorders;
        this.ui.addChatMessage(`Chunk borders: ${this.showChunkBorders ? 'Shown' : 'Hidden'}`);
        return;
      }

      if (e.code === 'KeyE') {
        if (this.ui.mode === 'playing') {
          e.preventDefault();
          this.clearGameplayInput();
          if (document.pointerLockElement === this.canvas) document.exitPointerLock();
          void this.ui.setMode('inventory', this.player);
          return;
        } else if (this.ui.isContainerOpen()) {
          e.preventDefault();
          void this.ui.setMode('playing', this.player);
          this.requestLock();
          return;
        }
      }

      if (this.ui.mode !== 'playing') return;

      if (e.code === 'F5') {
        e.preventDefault();
        if (!e.repeat) {
          this.cameraMode = nextCameraMode(this.cameraMode);
          const label = this.cameraMode === 'first-person'
            ? 'First person'
            : this.cameraMode === 'third-person-back'
            ? 'Third person (back)'
            : 'Third person (front)';
          this.ui.addChatMessage(`Perspective: ${label}`);
        }
        return;
      }

      if (e.code === 'KeyT' || e.key === '/') {
        e.preventDefault();
        this.clearGameplayInput();
        if (document.pointerLockElement === this.canvas) document.exitPointerLock();
        void this.ui.setMode('chat', this.player);
        if (e.key === '/') {
          setTimeout(() => {
            const inp = document.querySelector('#chat-input-bar input') as HTMLInputElement | null;
            if (inp) {
              inp.value = '/';
              inp.setSelectionRange(1, 1);
            }
          }, 15);
        }
        return;
      }

      if (e.code >= 'Digit1' && e.code <= 'Digit9') {
        this.selectHotbar(Number(e.code.slice(5)) - 1);
        return;
      }

      if (e.code === 'KeyQ') {
        this.dropSelectedItem(e.ctrlKey);
        return;
      }

      if (!e.repeat) {
        if (e.code === 'Space' && this.player.gamemode === 'creative') {
          const now = performance.now();
          if (now - this.lastSpaceTap < 280) {
            this.player.isFlying = !this.player.isFlying;
            this.player.vy = 0;
          }
          this.lastSpaceTap = now;
        }
        if (e.code === 'KeyW') {
          const now = performance.now();
          if (this.lastWTap > 0 && now - this.lastWTap < 350) {
            this.sprintLatch = true;
          }
          this.lastWTap = now;
        }
      }

      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'F3') {
        this.f3Pressed = false;
        if (!this.f3ComboUsed) {
          this.ui.showF3 = !this.ui.showF3;
        }
        return;
      }
      if (e.code === 'KeyW') this.sprintLatch = false;
      this.keys.delete(e.code);
    });
  }

  private requestLifecycleSave(): void {
    if (!this.currentWorldMeta || this.lifecycleSave) return;
    const save = this.saveCurrentWorld().catch((error) => this.reportStorageError('save', error));
    this.lifecycleSave = save;
    void save.finally(() => {
      if (this.lifecycleSave === save) this.lifecycleSave = null;
    });
  }

  private selectHotbar(idx: number): void {
    this.player.selectedHotbar = idx;
    this.player.bowChargeTicks = 0;
    this.player.eatTicks = 0;
    this.miningProgress = 0;
    this.miningPos = null;
    const item = this.player.getHeldItem();
    if (item) {
      const def = getItemDef(item.id);
      if (def) this.ui.showHeldItemLabel(def.name);
    }
  }

  private dropSelectedItem(all: boolean): void {
    const cur = this.player.getHeldItem();
    if (!cur) return;
    const dropCount = all ? cur.count : 1;
    const dropped: ItemStack = { id: cur.id, count: dropCount, durability: cur.durability };
    cur.count -= dropCount;
    if (cur.count <= 0) this.player.inventory[this.player.selectedHotbar] = null;
    this.miningPos = null;
    this.miningProgress = 0;

    const dir = getLookVector(this.player.yaw, this.player.pitch);
    this.world.spawnDroppedItem(
      this.player.x + dir.x * 0.8,
      this.player.y + 1.3,
      this.player.z + dir.z * 0.8,
      dropped,
      40
    );
    const last = this.world.entities[this.world.entities.length - 1];
    if (last) {
      last.vx = dir.x * 0.35;
      last.vy = dir.y * 0.25 + 0.1;
      last.vz = dir.z * 0.35;
    }
  }

  private handlePickBlock(): void {
    if (!this.targetHit || this.player.gamemode !== 'creative') return;
    const id = this.targetHit.blockId;
    const def = getItemDef(id);
    if (!def) return;
    const existing = this.player.inventory.slice(0, 9).findIndex((s) => s?.id === id);
    if (existing >= 0) {
      this.selectHotbar(existing);
    } else {
      this.player.inventory[this.player.selectedHotbar] = { id, count: 1 };
      this.ui.showHeldItemLabel(def.name);
    }
  }

  private getTargetedMob(maxDistance: number): MobEntity | null {
    const origin = { x: this.player.x, y: this.player.y + this.player.getEyeHeight(), z: this.player.z };
    const direction = getLookVector(this.player.yaw, this.player.pitch);
    const blockDistance = this.targetHit?.distance ?? Infinity;
    let nearest = maxDistance;
    let target: MobEntity | null = null;

    for (const entity of this.world.entities) {
      if (entity.dimension !== this.world.dimension || !(entity instanceof MobEntity) || entity.dead) continue;
      const distance = rayAabbDistance(origin, direction, entity.getAABB(), nearest);
      if (distance === null || blockDistance + 0.001 < distance) continue;
      target = entity;
      nearest = distance;
    }
    return target;
  }

  private handleLeftClickStart(): void {
    if (this.player.gamemode === 'spectator') return;
    this.player.swingTimer = 1.0;

    // 1. Check mob melee hit first
    const dir = getLookVector(this.player.yaw, this.player.pitch);
    const reach = this.targetHit ? Math.min(3.6, this.targetHit.distance + 0.1) : 3.6;
    const hitMob = this.getTargetedMob(reach);

    if (hitMob) {
      const held = this.player.getHeldItem();
      const attackTicks = getAttackCooldownTicks(held?.id ?? 0);
      const strength = Math.max(0, Math.min(1, 1 - this.attackCooldown / attackTicks));
      if (strength >= 0.2) {
        this.attackCooldown = attackTicks;
        const heldDef = held ? getItemDef(held.id) : undefined;
        let dmg = (heldDef?.attackDamage ?? 1) * Math.max(0.2, strength * strength);
        const isCrit = strength > 0.9 && !this.player.onGround && this.player.vy < 0 && !this.player.inWater;
        if (isCrit) {
          dmg *= 1.5;
          this.renderer.particles.spawnCrit(hitMob.x, hitMob.y + hitMob.height * 0.6, hitMob.z);
        }
        const hLen = Math.hypot(dir.x, dir.z) || 1;
        if (hitMob.takeDamage(dmg, dir.x / hLen, dir.z / hLen, this.world)) {
          this.sound.playNamed('mob_hurt', hitMob.x, hitMob.y + hitMob.height * 0.5, hitMob.z);
          const toolType = heldDef?.toolType;
          if (toolType === ToolType.Sword) this.player.damageHeldTool(1);
          else if (
            toolType === ToolType.Pickaxe ||
            toolType === ToolType.Axe ||
            toolType === ToolType.Shovel ||
            toolType === ToolType.Hoe
          ) this.player.damageHeldTool(2);
          this.player.addExhaustion(0.1);
          if (hitMob.dead) this.player.addXp(MOB_STATS[hitMob.kind].xp);
        }
      }
      return;
    }

    // 2. Creative instant break
    if (this.player.gamemode === 'creative' && this.targetHit) {
      this.breakTargetedBlock(this.targetHit);
      this.placeCooldown = 5;
    }
  }

  private breakTargetedBlock(hit: RaycastBlockHit): void {
    const { wx, wy, wz, blockId, meta } = hit;
    const def = getBlockDef(blockId);
    if (def.hardness < 0 && this.player.gamemode !== 'creative') return;

    if (this.player.gamemode === 'survival') {
      const heldId = this.player.getHeldItem()?.id ?? 0;
      const drops = getBlockDrops(blockId, meta, heldId, Math.random);
      for (const drop of drops) {
        this.world.spawnDroppedItem(wx + 0.5, wy + 0.4, wz + 0.5, drop);
      }
      if (drops.length > 0) {
        const oreXp: Partial<Record<BlockId, number>> = {
          [BlockId.CoalOre]: 1,
          [BlockId.RedstoneOre]: 2,
          [BlockId.LapisOre]: 3,
          [BlockId.DiamondOre]: 5,
          [BlockId.EmeraldOre]: 5,
          [BlockId.NetherQuartzOre]: 3,
        };
        const xp = oreXp[blockId as BlockId];
        if (xp) this.player.addXp(xp);
      }
      if (def.hardness > 0) this.player.damageHeldTool(1);
      this.player.addExhaustion(0.005);
    }

    // Double door cleanup
    if (def.shape === RenderShape.Door) {
      const otherY = (meta & 8) !== 0 ? wy - 1 : wy + 1;
      if (this.world.getBlock(wx, otherY, wz) === blockId) {
        this.world.setBlock(wx, otherY, wz, BlockId.Air, 0);
      }
    }
    // Bed cleanup
    if (def.shape === RenderShape.Bed) {
      const isHead = (meta & 4) !== 0;
      const facing = meta & 3;
      const dirs: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      const [dx, dz] = dirs[facing];
      const ox = wx + (isHead ? -dx : dx);
      const oz = wz + (isHead ? -dz : dz);
      if (this.world.getBlock(ox, wy, oz) === BlockId.Bed) {
        this.world.setBlock(ox, wy, oz, BlockId.Air, 0);
      }
    }

    this.world.setBlock(wx, wy, wz, BlockId.Air, 0);
  }

  private handleRightClickAction(): void {
    if (this.player.gamemode === 'spectator') return;
    this.repeatRightClickPlacement = false;
    if (this.placeCooldown > 0) return;

    const held = this.player.getHeldItem();
    const heldDef = held ? getItemDef(held.id) : undefined;

    // 1. Check sheep shearing & animal breeding
    if (held?.id === ItemId.Shears) {
      const target = this.getTargetedMob(3.5);
      if (target?.kind === 'sheep' && !target.sheared) {
        target.sheared = true;
        this.world.spawnDroppedItem(target.x, target.y + 0.7, target.z, { id: BlockId.WoolWhite, count: 1 + Math.floor(Math.random() * 2) });
        this.player.damageHeldTool(1);
        this.sound.playMaterial('wool', 'break');
        this.placeCooldown = 4;
        return;
      }
    }
    if (held && (held.id === ItemId.WheatItem || held.id === ItemId.WheatSeeds)) {
      const target = this.getTargetedMob(3.5);
      if (target && target.breedCooldown <= 0 && target.loveTicks <= 0) {
        const likes =
          (target.kind === 'chicken' && held.id === ItemId.WheatSeeds) ||
          ((target.kind === 'cow' || target.kind === 'sheep') && held.id === ItemId.WheatItem);
        if (likes) {
          target.loveTicks = 600;
          this.player.consumeHeldItem(1);
          this.sound.playNamed('eat');
          for (let h = 0; h < 5; h++) {
            this.renderer.particles.spawnHeart(target.x, target.y + target.height + 0.2, target.z);
          }
          this.placeCooldown = 5;
          return;
        }
      }
    }

    // 2. Interact with target block (unless sneaking with block in hand)
    if (this.targetHit && !this.player.isSneaking) {
      const { wx, wy, wz, blockId, meta } = this.targetHit;
      const def = getBlockDef(blockId);

      if (blockId === BlockId.CraftingTable) {
        this.clearGameplayInput();
        if (document.pointerLockElement === this.canvas) document.exitPointerLock();
        void this.ui.setMode('crafting_table', this.player);
        return;
      }
      if (blockId === BlockId.Furnace || blockId === BlockId.LitFurnace) {
        const f = this.world.getFurnaceState(wx, wy, wz);
        if (f) {
          this.clearGameplayInput();
          if (document.pointerLockElement === this.canvas) document.exitPointerLock();
          this.ui.activeContainerPos = [wx, wy, wz];
          this.ui.activeFurnace = f;
          void this.ui.setMode('furnace', this.player);
        }
        return;
      }
      if (blockId === BlockId.Chest) {
        const c = this.world.getChestState(wx, wy, wz);
        if (c) {
          this.clearGameplayInput();
          this.sound.playNamed('chest_open');
          if (document.pointerLockElement === this.canvas) document.exitPointerLock();
          this.ui.activeContainerPos = [wx, wy, wz];
          this.ui.activeChest = c;
          void this.ui.setMode('chest', this.player);
        }
        return;
      }
      if (blockId === BlockId.OakDoor || blockId === BlockId.OakTrapdoor || blockId === BlockId.OakFenceGate) {
        const toggled = meta ^ 4;
        this.world.setMeta(wx, wy, wz, toggled);
        if (blockId === BlockId.OakDoor) {
          const otherY = (meta & 8) !== 0 ? wy - 1 : wy + 1;
          if (this.world.getBlock(wx, otherY, wz) === BlockId.OakDoor) {
            this.world.setMeta(wx, otherY, wz, this.world.getMeta(wx, otherY, wz) ^ 4);
          }
        }
        this.sound.playNamed('door');
        this.placeCooldown = 4;
        return;
      }
      if (blockId === BlockId.Lever) {
        this.world.setMeta(wx, wy, wz, meta ^ 4);
        updateRedstoneAround(this.world, wx, wy, wz);
        this.sound.playNamed('click');
        this.placeCooldown = 4;
        return;
      }
      if (blockId === BlockId.StoneButton) {
        if ((meta & 4) !== 0) return;
        this.world.setMeta(wx, wy, wz, meta | 4);
        updateRedstoneAround(this.world, wx, wy, wz);
        this.world.scheduleBlockTick(wx, wy, wz, 20, 'button_off');
        this.sound.playNamed('click');
        this.placeCooldown = 4;
        return;
      }
      if (blockId === BlockId.Bed) {
        if (this.world.dimension !== 'overworld') {
          this.world.setBlock(wx, wy, wz, BlockId.Air, 0);
          this.flushPlacedBlockMesh(wx, wy, wz);
          this.world.explode(wx + 0.5, wy + 0.5, wz + 0.5, 5, this.player);
          this.placeCooldown = 8;
          return;
        }
        this.player.spawnX = wx + 0.5;
        this.player.spawnY = wy + 0.6;
        this.player.spawnZ = wz + 0.5;
        this.player.hasBedSpawn = true;
        const dayTick = ((this.world.timeOfDayTicks % 24000) + 24000) % 24000;
        if (this.world.dimension === 'overworld' && (dayTick >= 12500 || this.world.weather === 'thunder')) {
          this.world.timeOfDayTicks = Math.floor(this.world.timeOfDayTicks / 24000 + 1) * 24000;
          this.world.weather = 'clear';
          this.ui.addChatMessage('Respawn point set — slept until morning.');
        } else {
          this.ui.addChatMessage('Respawn point set (you can only sleep at night).');
        }
        this.placeCooldown = 8;
        return;
      }
      if (blockId === BlockId.Tnt && held?.id === ItemId.FlintAndSteel) {
        this.world.setBlock(wx, wy, wz, BlockId.Air, 0);
        this.flushPlacedBlockMesh(wx, wy, wz);
        this.world.spawnPrimedTnt(wx, wy, wz, 80);
        this.player.damageHeldTool(1);
        this.placeCooldown = 5;
        return;
      }
      if (held?.id === ItemId.BoneMeal) {
        if (blockId === BlockId.Wheat) {
          const age = Math.min(7, (meta & 7) + 3);
          this.world.setMeta(wx, wy, wz, age);
          this.player.consumeHeldItem(1);
          this.placeCooldown = 4;
          return;
        }
        if (isSaplingBlock(blockId)) {
          if (growTree(this.world, wx, wy, wz, blockId)) {
            this.player.consumeHeldItem(1);
          }
          this.placeCooldown = 4;
          return;
        }
      }
      if (heldDef?.toolType && heldDef.toolType === 4 && (blockId === BlockId.GrassBlock || blockId === BlockId.Dirt)) {
        // Hoe -> Farmland
        if (this.world.getBlock(wx, wy + 1, wz) === BlockId.Air) {
          this.world.setBlock(wx, wy, wz, BlockId.Farmland, 0);
          this.flushPlacedBlockMesh(wx, wy, wz);
          this.player.damageHeldTool(1);
          this.sound.playMaterial('dirt', 'place');
          this.placeCooldown = 4;
          return;
        }
      }
      void def;
    }

    // 3. Equip armor on right-click
    if (held && heldDef && heldDef.armorSlot !== ArmorSlot.None) {
      const idx = heldDef.armorSlot - 1;
      const old = this.player.armor[idx];
      this.player.armor[idx] = { ...held };
      this.player.inventory[this.player.selectedHotbar] = old;
      this.sound.playMaterial('wool', 'place');
      this.placeCooldown = 5;
      return;
    }

    // 4. Bucket / Flint & Steel / Food / Bow
    if (held?.id === ItemId.Bucket) {
      const fluidHit = raycastBlocks(
        this.world,
        this.player.x,
        this.player.y + this.player.getEyeHeight(),
        this.player.z,
        this.player.yaw,
        this.player.pitch,
        5.0,
        true
      );
      if (fluidHit && isFluidBlock(fluidHit.blockId) && (fluidHit.meta & 7) === 0) {
        const filled = fluidHit.blockId === BlockId.Water ? ItemId.WaterBucket : ItemId.LavaBucket;
        this.world.setBlock(fluidHit.wx, fluidHit.wy, fluidHit.wz, BlockId.Air, 0);
        this.flushPlacedBlockMesh(fluidHit.wx, fluidHit.wy, fluidHit.wz);
        if (this.player.gamemode === 'survival') {
          if (held.count > 1) {
            held.count -= 1;
            if (!this.player.addItem({ id: filled, count: 1 })) {
              this.world.spawnDroppedItem(this.player.x, this.player.y + 0.5, this.player.z, { id: filled, count: 1 });
            }
          } else {
            this.player.inventory[this.player.selectedHotbar] = { id: filled, count: 1 };
          }
        }
        this.sound.playNamed('splash');
        this.placeCooldown = 5;
        return;
      }
    }

    if (held && (held.id === ItemId.WaterBucket || held.id === ItemId.LavaBucket) && this.targetHit) {
      const { prevX, prevY, prevZ } = this.targetHit;
      const fluidId = held.id === ItemId.WaterBucket ? BlockId.Water : BlockId.Lava;
      if (fluidId === BlockId.Water && this.world.dimension === 'nether') {
        if (this.player.gamemode === 'survival') {
          this.player.inventory[this.player.selectedHotbar] = { id: ItemId.Bucket, count: 1 };
        }
        this.ui.addChatMessage('Water evaporates in the Nether.');
        this.placeCooldown = 5;
        return;
      }
      if (!getBlockDef(this.world.getBlock(prevX, prevY, prevZ)).isReplaceable) return;
      this.world.setBlock(prevX, prevY, prevZ, fluidId, 0);
      this.flushPlacedBlockMesh(prevX, prevY, prevZ);
      if (this.player.gamemode === 'survival') {
        this.player.inventory[this.player.selectedHotbar] = { id: ItemId.Bucket, count: 1 };
      }
      this.sound.playNamed('splash');
      this.placeCooldown = 5;
      return;
    }

    if (held?.id === ItemId.FlintAndSteel && this.targetHit) {
      const { prevX, prevY, prevZ } = this.targetHit;
      if (getBlockDef(this.world.getBlock(prevX, prevY, prevZ)).isReplaceable) {
        const ignitedPortal = tryIgniteNetherPortal(this.world, prevX, prevY, prevZ);
        if (!ignitedPortal) {
          const below = this.world.getBlock(prevX, prevY - 1, prevZ);
          if (!isBlockSolidAt(below, this.world.getMeta(prevX, prevY - 1, prevZ))) return;
          this.world.setBlock(prevX, prevY, prevZ, BlockId.Fire, 0);
          this.flushPlacedBlockMesh(prevX, prevY, prevZ);
        } else {
          this.sound.playNamed('portal');
        }
        this.player.damageHeldTool(1);
        this.placeCooldown = 5;
        return;
      }
    }

    if (held?.id === ItemId.Bow) {
      const hasArrow =
        this.player.gamemode === 'creative' ||
        this.player.inventory.some((s) => s?.id === ItemId.Arrow && s.count > 0);
      if (hasArrow) {
        this.player.bowChargeTicks = 1;
      }
      return;
    }

    if (held && heldDef && heldDef.foodPoints > 0 && (this.player.hunger < 20 || held.id === ItemId.GoldenApple || this.player.gamemode === 'creative')) {
      this.player.eatTicks = 1;
      return;
    }

    // 4b. Lily Pad placement on Water surface
    if (held?.id === BlockId.LilyPad) {
      const fluidHit = raycastBlocks(
        this.world,
        this.player.x,
        this.player.y + this.player.getEyeHeight(),
        this.player.z,
        this.player.yaw,
        this.player.pitch,
        5.0,
        true
      );
      if (fluidHit && fluidHit.blockId === BlockId.Water && this.world.getBlock(fluidHit.wx, fluidHit.wy + 1, fluidHit.wz) === BlockId.Air) {
        this.world.setBlock(fluidHit.wx, fluidHit.wy + 1, fluidHit.wz, BlockId.LilyPad, 0);
        this.flushPlacedBlockMesh(fluidHit.wx, fluidHit.wy + 1, fluidHit.wz);
        this.player.consumeHeldItem(1);
        this.player.swingTimer = 1.0;
        this.sound.playMaterial('grass', 'place');
        this.placeCooldown = 4;
        this.repeatRightClickPlacement = true;
        return;
      }
    }

    // 5. Place Block!
    if (held && heldDef?.blockId !== undefined && this.targetHit) {
      this.tryPlaceBlock(heldDef.blockId, this.targetHit);
    }
  }

  private tryPlaceBlock(blockId: BlockId, hit: RaycastBlockHit): void {
    const curTargetDef = getBlockDef(hit.blockId);
    let px = curTargetDef.isReplaceable ? hit.wx : hit.prevX;
    let py = curTargetDef.isReplaceable ? hit.wy : hit.prevY;
    let pz = curTargetDef.isReplaceable ? hit.wz : hit.prevZ;

    // Slab merge into double slab!
    if (getBlockDef(blockId).shape === RenderShape.Slab && hit.blockId === blockId && (hit.meta & 2) === 0) {
      const isTop = (hit.meta & 1) !== 0;
      if ((!isTop && hit.normal[1] === 1) || (isTop && hit.normal[1] === -1)) {
        this.world.setBlock(hit.wx, hit.wy, hit.wz, blockId, hit.meta | 2);
        this.flushPlacedBlockMesh(hit.wx, hit.wy, hit.wz);
        this.player.consumeHeldItem(1);
        this.player.swingTimer = 1.0;
        this.sound.playMaterial(getBlockDef(blockId).sound, 'place');
        this.placeCooldown = 4;
        return;
      }
    }

    const existing = this.world.getBlock(px, py, pz);
    if (existing !== BlockId.Air && !getBlockDef(existing).isReplaceable) return;

    // Compute placement meta (facing, axis, top/bottom, wall attachment)
    let meta = 0;
    const def = getBlockDef(blockId);
    const facing = getCardinalDirection(this.player.yaw);

    if (
      blockId === BlockId.OakLog ||
      blockId === BlockId.BirchLog ||
      blockId === BlockId.SpruceLog ||
      blockId === BlockId.JungleLog ||
      blockId === BlockId.AcaciaLog
    ) {
      if (Math.abs(hit.normal[0]) > 0) meta = 1;
      else if (Math.abs(hit.normal[2]) > 0) meta = 2;
      else meta = 0;
    } else if (def.shape === RenderShape.Slab) {
      const eyeY = this.player.y + this.player.getEyeHeight();
      const dir = getLookVector(this.player.yaw, this.player.pitch);
      const hitFracY = eyeY + dir.y * hit.distance - hit.wy;
      meta = hit.normal[1] === -1 || (hit.normal[1] === 0 && hitFracY > 0.5) ? 1 : 0;
    } else if (def.shape === RenderShape.Stairs) {
      const eyeY = this.player.y + this.player.getEyeHeight();
      const dir = getLookVector(this.player.yaw, this.player.pitch);
      const hitFracY = eyeY + dir.y * hit.distance - hit.wy;
      const top = hit.normal[1] === -1 || (hit.normal[1] === 0 && hitFracY > 0.5) ? 4 : 0;
      meta = facing | top;
    } else if (blockId === BlockId.Furnace || blockId === BlockId.Chest || blockId === BlockId.JackOLantern || blockId === BlockId.Pumpkin) {
      meta = (facing + 2) & 3; // face towards player
    } else if (def.shape === RenderShape.FenceGate) {
      meta = facing;
    } else if (def.shape === RenderShape.Trapdoor) {
      const eyeY = this.player.y + this.player.getEyeHeight();
      const dir = getLookVector(this.player.yaw, this.player.pitch);
      const hitFracY = eyeY + dir.y * hit.distance - hit.wy;
      const top = hit.normal[1] === -1 || (hit.normal[1] === 0 && hitFracY > 0.5) ? 8 : 0;
      meta = facing | top;
    } else if (def.shape === RenderShape.Torch) {
      if (hit.normal[1] === -1) return;
      if (hit.normal[2] === -1) meta = 1;
      else if (hit.normal[0] === 1) meta = 2;
      else if (hit.normal[2] === 1) meta = 3;
      else if (hit.normal[0] === -1) meta = 4;
      else {
        if (!isBlockSolidAt(this.world.getBlock(px, py - 1, pz), this.world.getMeta(px, py - 1, pz))) return;
        meta = 0;
      }
      if (meta !== 0) {
        const sx = px - hit.normal[0], sy = py - hit.normal[1], sz = pz - hit.normal[2];
        if (!isBlockSolidAt(this.world.getBlock(sx, sy, sz), this.world.getMeta(sx, sy, sz))) return;
      }
    } else if (def.shape === RenderShape.Ladder) {
      if (hit.normal[2] === -1) meta = 0;
      else if (hit.normal[0] === 1) meta = 1;
      else if (hit.normal[2] === 1) meta = 2;
      else if (hit.normal[0] === -1) meta = 3;
      else return;
      const sx = px - hit.normal[0], sy = py - hit.normal[1], sz = pz - hit.normal[2];
      if (!isBlockSolidAt(this.world.getBlock(sx, sy, sz), this.world.getMeta(sx, sy, sz))) return;
    } else if (def.shape === RenderShape.Vine) {
      if (hit.normal[2] === -1) meta = 1;
      else if (hit.normal[0] === 1) meta = 2;
      else if (hit.normal[2] === 1) meta = 4;
      else if (hit.normal[0] === -1) meta = 8;
      else meta = 1;
    } else if (def.shape === RenderShape.Door) {
      if (!getBlockDef(this.world.getBlock(px, py + 1, pz)).isReplaceable) return;
      if (!isBlockSolidAt(this.world.getBlock(px, py - 1, pz), this.world.getMeta(px, py - 1, pz))) return;
      meta = facing;
    } else if (def.shape === RenderShape.Bed) {
      const dirs: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      const [dx, dz] = dirs[facing];
      if (!getBlockDef(this.world.getBlock(px + dx, py, pz + dz)).isReplaceable) return;
      meta = facing;
    } else if (blockId === BlockId.Wheat) {
      if (this.world.getBlock(px, py - 1, pz) !== BlockId.Farmland) return;
    } else if (blockId === BlockId.SugarCane) {
      const below = this.world.getBlock(px, py - 1, pz);
      if (below !== BlockId.SugarCane) {
        if (below !== BlockId.GrassBlock && below !== BlockId.Dirt && below !== BlockId.Sand) return;
        const hasWater =
          this.world.getBlock(px + 1, py - 1, pz) === BlockId.Water ||
          this.world.getBlock(px - 1, py - 1, pz) === BlockId.Water ||
          this.world.getBlock(px, py - 1, pz + 1) === BlockId.Water ||
          this.world.getBlock(px, py - 1, pz - 1) === BlockId.Water;
        if (!hasWater) return;
      }
    } else if (blockId === BlockId.Cactus) {
      const below = this.world.getBlock(px, py - 1, pz);
      if (below !== BlockId.Sand && below !== BlockId.RedSand && below !== BlockId.Cactus) return;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (isBlockSolidAt(this.world.getBlock(px + dx, py, pz + dz), 0)) return;
      }
    } else if (
      blockId === BlockId.CrimsonFungus ||
      blockId === BlockId.WarpedFungus ||
      blockId === BlockId.NetherSprouts
    ) {
      const below = this.world.getBlock(px, py - 1, pz);
      if (![BlockId.Netherrack, BlockId.CrimsonNylium, BlockId.WarpedNylium, BlockId.SoulSand].includes(below)) return;
    } else if (isPlantBlock(blockId)) {
      const below = this.world.getBlock(px, py - 1, pz);
      if (blockId === BlockId.DeadBush) {
        if (below !== BlockId.Sand && below !== BlockId.RedSand && below !== BlockId.Dirt && below !== BlockId.Podzol) return;
      } else if (below !== BlockId.GrassBlock && below !== BlockId.Dirt && below !== BlockId.Podzol && below !== BlockId.Farmland) {
        return;
      }
    } else if (
      def.shape === RenderShape.Rail ||
      def.shape === RenderShape.RedstoneDust ||
      def.shape === RenderShape.PressurePlate ||
      def.shape === RenderShape.SnowLayer
    ) {
      if (!isBlockSolidAt(this.world.getBlock(px, py - 1, pz), this.world.getMeta(px, py - 1, pz))) return;
    }

    // Prevent placing solid block overlapping player's own AABB
    if (isBlockSolidAt(blockId, meta)) {
      const pBox = this.player.getAABB();
      for (const lb of getBlockCollisionBoxes(blockId, meta)) {
        const wb = {
          minX: px + lb.minX, minY: py + lb.minY, minZ: pz + lb.minZ,
          maxX: px + lb.maxX, maxY: py + lb.maxY, maxZ: pz + lb.maxZ,
        };
        if (aabbIntersects(pBox, wb)) return;
      }
    }

    this.world.setBlock(px, py, pz, blockId, meta);
    if (def.shape === RenderShape.Door) {
      this.world.setBlock(px, py + 1, pz, blockId, facing | 8);
    } else if (def.shape === RenderShape.Bed) {
      const dirs: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      const [dx, dz] = dirs[facing];
      this.world.setBlock(px + dx, py, pz + dz, BlockId.Bed, facing | 4);
    }

    this.flushPlacedBlockMesh(px, py, pz);
    this.player.consumeHeldItem(1);
    this.player.swingTimer = 1.0;
    this.sound.playMaterial(def.sound, 'place');
    this.placeCooldown = 4;
    this.repeatRightClickPlacement = true;
  }

  private flushPlacedBlockMesh(wx: number, wy: number, wz: number): void {
    this.world.flushDirtyMeshesImmediatelyAt(
      wx,
      wy,
      wz,
      this.ui.options.fancyGraphics,
      (cx, sy, cz, mesh) => this.renderer.uploadSubChunkMesh(cx, sy, cz, mesh)
    );
  }

  private releaseBowShot(): void {
    const charge = Math.min(1, this.player.bowChargeTicks / 20);
    if (charge < 0.15) return;

    if (this.player.gamemode === 'survival') {
      const arrowIdx = this.player.inventory.findIndex((s) => s?.id === ItemId.Arrow && s.count > 0);
      if (arrowIdx < 0) return;
      const slot = this.player.inventory[arrowIdx]!;
      slot.count--;
      if (slot.count <= 0) this.player.inventory[arrowIdx] = null;
      this.player.damageHeldTool(1);
    }

    const dir = getLookVector(this.player.yaw, this.player.pitch);
    const spd = 1.6 * (0.4 + charge * 0.85);
    const dmg = Math.round(2 + charge * 8);
    this.world.entities.push(
      new ArrowEntity(
        this.player.x + dir.x * 0.6,
        this.player.y + this.player.getEyeHeight() - 0.1,
        this.player.z + dir.z * 0.6,
        dir.x * spd,
        dir.y * spd,
        dir.z * spd,
        dmg,
        true
      )
    );
    this.world.entities[this.world.entities.length - 1].dimension = this.world.dimension;
    this.sound.playNamed('bow');
  }

  private handleChatOrCommand(raw: string): void {
    if (!raw.startsWith('/')) {
      this.ui.addChatMessage(`<Player> ${raw}`);
      return;
    }
    const parts = raw.slice(1).trim().split(/\s+/);
    const cmd = parts[0]?.toLowerCase();

    switch (cmd) {
      case 'help':
        this.ui.addChatMessage('Commands: /gamemode, /time set, /tp, /give, /weather, /summon, /seed, /heal, /kill, /clear, /spawnpoint, /dimension');
        break;
      case 'gamemode':
      case 'gm': {
        const arg = (parts[1] ?? '').toLowerCase();
        if (arg === 'creative' || arg === 'c' || arg === '1') {
          this.player.gamemode = 'creative';
          this.player.isFlying = true;
          this.ui.addChatMessage('Set own game mode to Creative Mode');
        } else if (arg === 'survival' || arg === 's' || arg === '0') {
          this.player.gamemode = 'survival';
          this.player.isFlying = false;
          this.ui.addChatMessage('Set own game mode to Survival Mode');
        } else if (arg === 'spectator' || arg === 'sp' || arg === '3') {
          this.player.gamemode = 'spectator';
          this.player.isFlying = true;
          this.ui.addChatMessage('Set own game mode to Spectator Mode');
        } else {
          this.ui.addChatMessage('Usage: /gamemode <survival|creative|spectator>');
        }
        break;
      }
      case 'time': {
        if (parts[1] === 'set') {
          const tMap: Record<string, number> = { day: 1000, noon: 6000, sunset: 12000, night: 13500, midnight: 18000 };
          const val = tMap[parts[2]] ?? Number(parts[2]);
          if (Number.isFinite(val)) {
            this.world.timeOfDayTicks = Math.max(0, Math.floor(val));
            this.ui.addChatMessage(`Set time to ${this.world.timeOfDayTicks}`);
          }
        }
        break;
      }
      case 'tp': {
        const parseRel = (str: string, cur: number) =>
          str.startsWith('~') ? cur + (str.length > 1 ? Number(str.slice(1)) : 0) : Number(str);
        if (parts.length >= 4) {
          const nx = parseRel(parts[1], this.player.x);
          const ny = parseRel(parts[2], this.player.y);
          const nz = parseRel(parts[3], this.player.z);
          if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
            this.player.x = this.player.prevX = nx;
            this.player.y = this.player.prevY = ny;
            this.player.z = this.player.prevZ = nz;
            this.player.vx = this.player.vy = this.player.vz = 0;
            this.ui.addChatMessage(`Teleported to ${nx.toFixed(1)}, ${ny.toFixed(1)}, ${nz.toFixed(1)}`);
          }
        }
        break;
      }
      case 'give': {
        const key = normalizeGiveItemKey(parts[1] ?? '');
        const cnt = Math.max(1, Math.min(64, Math.floor(Number(parts[2] ?? 1)) || 1));
        const itemId = getItemIdByKey(key);
        if (itemId !== undefined) {
          const stack = { id: itemId, count: cnt };
          this.player.addItem(stack);
          const given = cnt - stack.count;
          if (stack.count > 0) {
            this.world.spawnDroppedItem(this.player.x, this.player.y + 0.5, this.player.z, stack);
            this.ui.addChatMessage(`Gave ${given}x ${getItemDef(itemId)?.name ?? key}; dropped ${stack.count}x nearby.`);
          } else {
            this.ui.addChatMessage(`Gave ${given}x ${getItemDef(itemId)?.name ?? key}`);
          }
        } else {
          this.ui.addChatMessage(`Unknown item "${key}". Try e.g. diamond_pickaxe, oak_log, tnt, obsidian, flint_and_steel`);
        }
        break;
      }
      case 'weather': {
        const w = parts[1] as WeatherType;
        if (w === 'clear' || w === 'rain' || w === 'thunder') {
          this.world.weather = w;
          this.world.weatherTimer = 6000;
          this.ui.addChatMessage(`Changing weather to ${w}`);
        }
        break;
      }
      case 'summon': {
        const k = (parts[1] ?? '').toLowerCase();
        const dir = getLookVector(this.player.yaw, 0);
        const sx = this.player.x + dir.x * 3;
        const sy = this.player.y + 0.5;
        const sz = this.player.z + dir.z * 3;
        if (k === 'tnt') {
          this.world.spawnPrimedTnt(Math.floor(sx), Math.floor(sy), Math.floor(sz), 80);
          this.ui.addChatMessage('Summoned Primed TNT');
        } else if (k in MOB_STATS) {
          this.world.spawnMob(k as MobKind, sx, sy, sz);
          this.ui.addChatMessage(`Summoned ${k}`);
        } else {
          this.ui.addChatMessage('Usage: /summon <pig|cow|sheep|chicken|zombie|skeleton|creeper|spider|tnt>');
        }
        break;
      }
      case 'seed':
        this.ui.addChatMessage(`Seed: ${this.world.seed}`);
        break;
      case 'heal':
        this.player.health = 20;
        this.player.hunger = 20;
        this.player.saturation = 10;
        this.ui.addChatMessage('Restored health & hunger.');
        break;
      case 'clear':
        this.player.inventory.fill(null);
        this.player.armor.fill(null);
        this.ui.addChatMessage('Cleared inventory and armor.');
        break;
      case 'kill':
        this.player.kill('command');
        break;
      case 'spawnpoint':
        this.player.spawnX = this.player.x;
        this.player.spawnY = this.player.y;
        this.player.spawnZ = this.player.z;
        this.ui.addChatMessage('Updated spawnpoint.');
        break;
      case 'dimension': {
        const d = parts[1] as DimensionId;
        if (d === 'overworld' || d === 'nether') {
          if (this.world.dimension !== d) {
            this.world.switchDimension(this.player);
          }
          this.ui.addChatMessage(`Entered ${d}`);
        }
        break;
      }
      default:
        this.ui.addChatMessage(`Unknown command "/${cmd}". Type /help for list.`);
    }
  }

  private runTick(): void {
    if (this.ui.mode === 'title' || this.ui.mode === 'worlds' || this.ui.mode === 'create_world') {
      const pcx = Math.floor(this.player.x) >> 4;
      const pcz = Math.floor(this.player.z) >> 4;
      this.world.streamChunksAround(
        pcx,
        pcz,
        this.ui.options.renderDistanceChunks,
        undefined,
        8
      );
      // Slowly rotate panorama camera
      this.player.yaw += 0.004;
      this.world.timeOfDayTicks += 1;
      return;
    }

    if (++this.autoSaveTimer >= 600) {
      this.autoSaveTimer = 0;
      void this.saveCurrentWorld().catch((error) => this.reportStorageError('auto-save', error));
    }

    if (SIMULATION_PAUSED_MODES.has(this.ui.mode)) {
      return;
    }

    this.tpsCounter++;
    if (this.placeCooldown > 0) this.placeCooldown--;
    if (this.attackCooldown > 0) this.attackCooldown--;
    const miningReady = this.miningCooldown <= 0;
    if (this.miningCooldown > 0) this.miningCooldown--;

    // Continuous player input only when in playing mode (containers allow world to tick while standing still!)
    const activePlay = this.ui.mode === 'playing';
    const fwd = activePlay ? (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0) : 0;
    const strafe = activePlay ? (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0) : 0;
    const jump = activePlay && this.keys.has('Space');
    const sneak = activePlay && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'));
    const sprint = activePlay && (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.sprintLatch);

    this.player.tick(this.world, { forward: fwd, strafe, jump, sneak, sprint });

    // Stream chunks around player
    const pcx = Math.floor(this.player.x) >> 4;
    const pcz = Math.floor(this.player.z) >> 4;
    this.world.streamChunksAround(
      pcx,
      pcz,
      this.ui.options.renderDistanceChunks,
      this.savedChunkMap,
      4
    );

    // Tick world simulation
    this.world.tick(this.player);

    // Mob status particles (burning undead / breeding hearts)
    for (const e of this.world.entities) {
      if (e.dimension === this.world.dimension && e instanceof MobEntity && !e.dead) {
        if (e.fireTicks > 0 && Math.random() < 0.35) {
          this.renderer.particles.spawnFlame(e.x, e.y + e.height * 0.7, e.z);
        }
        if (e.loveTicks > 0 && Math.random() < 0.12) {
          this.renderer.particles.spawnHeart(e.x, e.y + e.height + 0.2, e.z);
        }
      }
    }

    // Bow charging & Food eating
    if (this.mouseRight && activePlay) {
      if (this.player.bowChargeTicks > 0) {
        this.player.bowChargeTicks = Math.min(25, this.player.bowChargeTicks + 1);
      } else if (this.player.eatTicks > 0) {
        this.player.eatTicks++;
        if (this.player.eatTicks % 4 === 0) this.sound.playNamed('eat');
        if (this.player.eatTicks >= Player.EAT_DURATION_TICKS) {
          this.player.eatTicks = 0;
          const held = this.player.getHeldItem();
          const def = held ? getItemDef(held.id) : undefined;
          if (held && def && def.foodPoints > 0) {
            this.player.hunger = Math.min(20, this.player.hunger + def.foodPoints);
            this.player.saturation = Math.min(this.player.hunger, this.player.saturation + def.saturation);
            if (held.id === ItemId.GoldenApple) {
              this.player.health = Math.min(20, this.player.health + 8);
            } else if (held.id === ItemId.RottenFlesh && Math.random() < 0.8) {
              this.player.addExhaustion(6.0);
            }
            this.player.consumeHeldItem(1);
            this.sound.playNamed('burp');
          }
        }
      }
    }

    if (this.mouseRight && activePlay && this.repeatRightClickPlacement && this.placeCooldown === 0) {
      this.handleRightClickAction();
    }

    // Mining progress (and continuous creative breaking)
    if (this.mouseLeft && activePlay && this.player.gamemode === 'creative') {
      if (this.targetHit && this.placeCooldown === 0) {
        this.breakTargetedBlock(this.targetHit);
        this.placeCooldown = 5;
      }
    } else if (this.mouseLeft && activePlay && this.player.gamemode === 'survival') {
      if (!miningReady) {
        this.miningProgress = 0;
        this.miningPos = null;
      } else if (this.targetHit) {
        const { wx, wy, wz, blockId } = this.targetHit;
        if (
          !this.miningPos ||
          this.miningPos[0] !== wx ||
          this.miningPos[1] !== wy ||
          this.miningPos[2] !== wz
        ) {
          this.miningPos = [wx, wy, wz];
          this.miningProgress = 0;
        }
        const heldId = this.player.getHeldItem()?.id ?? 0;
        const breakSec = computeBreakTimeSeconds(blockId, heldId, this.player.eyesInWater, this.player.onGround);
        if (Number.isFinite(breakSec)) {
          this.miningProgress += 0.05 / breakSec;
          if (this.player.swingTimer <= 0.15) this.player.swingTimer = 1.0;
          if (++this.miningSoundTimer >= 4) {
            this.miningSoundTimer = 0;
            this.sound.playMaterial(getBlockDef(blockId).sound, 'step');
          }
          if (this.miningProgress >= 1.0) {
            this.breakTargetedBlock(this.targetHit);
            this.miningProgress = 0;
            this.miningPos = null;
            this.miningCooldown = 5;
          }
        }
      } else {
        this.miningProgress = 0;
        this.miningPos = null;
      }
    }

  }

  private loop = (now: number): void => {
    this.animId = requestAnimationFrame(this.loop);

    const frameDt = Math.min(0.1, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    this.tickAccumulator += frameDt;
    let steps = 0;
    while (this.tickAccumulator >= 0.05 && steps < 4) {
      this.runTick();
      this.tickAccumulator -= 0.05;
      steps++;
    }
    const alpha = getRenderInterpolationAlpha(this.ui.mode, this.tickAccumulator);

    // Update target raycast
    if (this.ui.mode === 'playing') {
      this.targetHit = raycastBlocks(
        this.world,
        this.player.x,
        this.player.y + this.player.getEyeHeight(),
        this.player.z,
        this.player.yaw,
        this.player.pitch,
        5.0
      );
    } else {
      this.targetHit = null;
    }

    // Flush budgeted subchunk meshes to GPU
    this.world.flushDirtyMeshes(
      this.player.x,
      this.player.y,
      this.player.z,
      this.ui.options.fancyGraphics,
      (cx, sy, cz, mesh) => this.renderer.uploadSubChunkMesh(cx, sy, cz, mesh),
      6.0
    );

    // Update particles
    this.renderer.particles.update(frameDt);

    // Compute camera position & sprint/bow FOV & view bobbing / hurt roll
    const isMenu =
      this.ui.mode === 'title' || this.ui.mode === 'worlds' || this.ui.mode === 'create_world';
    const isBobbing = !isMenu && this.ui.options.viewBobbing && !this.player.isFlying && this.player.onGround;
    const bobPhase = this.player.walkDistance * 2.2;
    const bobAmount = isBobbing ? Math.min(1, Math.hypot(this.player.vx, this.player.vz) / 0.12) : 0;
    const bobCamY = Math.sin(bobPhase) * 0.04 * bobAmount;
    const bobSide = Math.cos(bobPhase * 0.5) * 0.025 * bobAmount;
    const bobRoll = Math.cos(bobPhase) * 0.015 * bobAmount;
    const hurtRoll =
      this.player.hurtTimer > 0 ? Math.sin((this.player.hurtTimer / 0.4) * Math.PI) * 0.09 : 0;

    const playerX = lerp(this.player.prevX, this.player.x, alpha);
    const playerY = lerp(this.player.prevY, this.player.y, alpha);
    const playerZ = lerp(this.player.prevZ, this.player.z, alpha);
    const activeCameraMode = isMenu ? 'first-person' : this.cameraMode;
    let cameraPose = getCameraPose(
      playerX,
      playerY,
      playerZ,
      this.player.yaw,
      this.player.pitch,
      activeCameraMode
    );
    if (cameraPose.showPlayer) {
      const obstructionYaw = activeCameraMode === 'third-person-back' ? this.player.yaw + Math.PI : this.player.yaw;
      const obstructionPitch = activeCameraMode === 'third-person-back' ? -this.player.pitch : this.player.pitch;
      const obstruction = raycastBlocks(
        this.world,
        playerX,
        playerY + 1.25,
        playerZ,
        obstructionYaw,
        obstructionPitch,
        4
      );
      const distance = obstruction ? Math.max(0.35, obstruction.distance - 0.18) : 4;
      cameraPose = getCameraPose(
        playerX,
        playerY,
        playerZ,
        this.player.yaw,
        this.player.pitch,
        activeCameraMode,
        distance
      );
    } else {
      cameraPose.x = playerX + Math.cos(this.player.yaw) * bobSide;
      cameraPose.z = playerZ - Math.sin(this.player.yaw) * bobSide;
      cameraPose.y = playerY + this.player.getEyeHeight() + (isMenu ? 0 : bobCamY);
    }
    const camX = cameraPose.x;
    const camY = cameraPose.y;
    const camZ = cameraPose.z;
    const targetSprintFov = this.player.isSprinting ? 8 : 0;
    this.sprintFovModifier += (targetSprintFov - this.sprintFovModifier) * (1 - Math.exp(-12 * frameDt));
    const sprintFov = this.sprintFovModifier;
    const bowZoom = this.player.bowChargeTicks > 0 ? Math.min(12, this.player.bowChargeTicks * 0.6) : 0;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(window.innerWidth * dpr));
    const height = Math.max(1, Math.floor(window.innerHeight * dpr));

    const biomeId = this.world.getBiome(Math.floor(camX), Math.floor(camZ));
    const isSnowyBiome = getBiomeDef(biomeId).snowy;
    const breakStage =
      this.targetHit && this.miningProgress > 0.02
        ? Math.min(9, Math.floor(this.miningProgress * 10))
        : -1;

    const heldId = this.player.getHeldItem()?.id ?? 0;

    const stats = this.renderer.renderFrame({
      width,
      height,
      camX,
      camY,
      camZ,
      yaw: cameraPose.yaw,
      pitch: cameraPose.pitch,
      rollOffset: hurtRoll + bobRoll,
      timeSec: now / 1000,
      timeOfDayTicks: this.world.timeOfDayTicks,
      dimension: this.world.dimension,
      weather: this.world.weather,
      lightningFlash: this.world.lightningFlash,
      inWater: this.player.eyesInWater,
      inLava: this.player.eyesInLava,
      isSnowyBiome,
      options: {
        fovDeg: this.ui.options.fovDeg + sprintFov - bowZoom,
        renderDistanceChunks: this.ui.options.renderDistanceChunks,
        fancyGraphics: this.ui.options.fancyGraphics,
        smoothLighting: this.ui.options.smoothLighting,
        clouds: this.ui.options.clouds,
        showChunkBorders: this.showChunkBorders,
      },
      entities: this.world.entities.filter((entity) => entity.dimension === this.world.dimension),
      playerAvatar: cameraPose.showPlayer
        ? {
            x: playerX,
            y: playerY,
            z: playerZ,
            yaw: this.player.yaw,
            walkBob: this.player.walkDistance * 2.2,
            armor: this.player.armor.map((stack) => stack?.id ?? 0),
          }
        : null,
      alpha,
      sampleLightAt: (x, y, z) => this.world.sampleLightAt(x, y, z),
      getHeightAt: (wx, wz) => this.world.getHeightAt(wx, wz),
      targetBlock: this.targetHit
        ? {
            wx: this.targetHit.wx,
            wy: this.targetHit.wy,
            wz: this.targetHit.wz,
            boxes: this.targetHit.boxes,
            breakStage,
          }
        : null,
      heldItemId: heldId,
      swingProgress: 1 - this.player.swingTimer,
      walkBob: this.player.walkDistance * 2.2,
      bowCharge: this.player.bowChargeTicks > 0 ? Math.min(1, this.player.bowChargeTicks / 20) : 0,
      eatProgress: this.player.getEatProgress(),
      renderHand: !isMenu && !cameraPose.showPlayer,
    });

    this.fpsCounter++;
    if (now - this.fpsTimer >= 1000) {
      this.currentFps = this.fpsCounter;
      this.currentTps = this.tpsCounter;
      this.fpsCounter = 0;
      this.tpsCounter = 0;
      this.fpsTimer = now;
    }

    const attackProgress = clamp(1 - this.attackCooldown / getAttackCooldownTicks(heldId), 0, 1);
    this.ui.updateHUD(
      this.player,
      this.cameraMode === 'first-person',
      attackProgress,
      this.targetHit ? getBlockDef(this.targetHit.blockId).name : null
    );
    this.ui.updateF3({
      fps: this.currentFps,
      tps: this.currentTps,
      drawCalls: stats.drawCalls,
      visibleSubChunks: stats.visibleSubChunks,
      loadedChunks: this.world.chunks.size,
      entityCount: this.world.entities.filter((entity) => entity.dimension === this.world.dimension).length,
      x: this.player.x,
      y: this.player.y,
      z: this.player.z,
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      biomeId: this.world.getBiome(Math.floor(this.player.x), Math.floor(this.player.z)),
      skyLight: this.world.getSkyLight(Math.floor(this.player.x), Math.floor(this.player.y + 0.5), Math.floor(this.player.z)),
      blockLight: this.world.getBlockLight(Math.floor(this.player.x), Math.floor(this.player.y + 0.5), Math.floor(this.player.z)),
      dimension: this.world.dimension,
      weather: this.world.weather,
      timeOfDay: this.world.timeOfDayTicks,
      targetName: this.targetHit ? getBlockTargetDebugLabel(this.targetHit.blockId, this.targetHit.meta) : null,
      targetPos: this.targetHit ? [this.targetHit.wx, this.targetHit.wy, this.targetHit.wz] : null,
    });
  };

  private exposeDebugHook(): void {
    (window as unknown as { __MINECLONE__: unknown }).__MINECLONE__ = {
      game: this,
      getState: () => ({
        mode: this.ui.mode,
        fps: this.currentFps,
        tps: this.currentTps,
        dimension: this.world.dimension,
        loadedChunks: this.world.chunks.size,
        entities: this.world.entities.filter((entity) => entity.dimension === this.world.dimension).length,
        player: {
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          health: this.player.health,
          hunger: this.player.hunger,
          gamemode: this.player.gamemode,
        },
        biome: getBiomeDef(this.world.getBiome(Math.floor(this.player.x), Math.floor(this.player.z))).name,
      }),
      runCommand: (cmd: string) => this.handleChatOrCommand(cmd),
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.animId);
    this.world.dispose();
    this.sound.dispose();
  }
}
