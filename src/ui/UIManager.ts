import { getBiomeDef } from '../registry/biomes';
import { getBlockDef } from '../registry/blocks';
import { ALL_ITEMS, ArmorSlot, CreativeTab, ItemStack, getItemDef } from '../registry/items';
import { CRAFTING_RECIPES, findSmeltingRecipe, getRecipeIngredientPlan, matchCraftingGrid, type CraftingRecipe } from '../registry/recipes';
import { WorldMetadata } from '../storage/WorldStorage';
import { WorldType } from '../world/WorldGen';
import { ChestState, DimensionId, FurnaceState } from '../world/Chunk';
import { Gamemode, Player } from '../engine/Player';
import { WeatherType } from '../render/SkyRenderer';
import { ItemIconRenderer } from './ItemIconRenderer';

export type ScreenMode =
  | 'title'
  | 'worlds'
  | 'create_world'
  | 'playing'
  | 'pause'
  | 'options'
  | 'inventory'
  | 'crafting_table'
  | 'furnace'
  | 'chest'
  | 'death'
  | 'chat';

export interface GameOptions {
  fovDeg: number;
  renderDistanceChunks: number;
  mouseSensitivity: number;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  fancyGraphics: boolean;
  smoothLighting: boolean;
  clouds: boolean;
  viewBobbing: boolean;
}

export interface GameOptionsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const OPTIONS_STORAGE_KEY = 'mineclone.options';
const DEFAULT_GAME_OPTIONS: GameOptions = {
  fovDeg: 75,
  renderDistanceChunks: 8,
  mouseSensitivity: 1.0,
  masterVolume: 0.7,
  musicVolume: 0.35,
  sfxVolume: 0.8,
  fancyGraphics: true,
  smoothLighting: true,
  clouds: true,
  viewBobbing: true,
};

export function getMinecraftFacingDegrees(yaw: number): number {
  return (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
}

export function getMinecraftFacingDirection(yaw: number): 'north' | 'east' | 'south' | 'west' {
  const degrees = getMinecraftFacingDegrees(yaw);
  if (degrees >= 315 || degrees < 45) return 'north';
  if (degrees < 135) return 'east';
  if (degrees < 225) return 'south';
  return 'west';
}

export function getPlayerPreviewGaze(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
): { x: number; y: number } {
  const halfWidth = Math.max(1, rect.width / 2);
  const halfHeight = Math.max(1, rect.height / 2);
  return {
    x: Math.max(-1, Math.min(1, (clientX - rect.left - halfWidth) / halfWidth)),
    y: Math.max(-1, Math.min(1, (clientY - rect.top - halfHeight) / halfHeight)),
  };
}

export function completeChatCommand(value: string): string | null {
  if (!value.startsWith('/') || value.slice(1).includes(' ')) return null;
  const prefix = value.slice(1).toLowerCase();
  const commands = ['clear', 'dimension', 'gamemode', 'gm', 'give', 'heal', 'help', 'kill', 'seed', 'spawnpoint', 'summon', 'time', 'tp', 'weather'];
  const matches = commands.filter((command) => command.startsWith(prefix));
  if (matches.length === 0) return null;
  const commonPrefix = matches.reduce((left, right) => {
    let length = 0;
    while (length < left.length && left[length] === right[length]) length++;
    return left.slice(0, length);
  });
  if (matches.length === 1 && commonPrefix === matches[0]) return `/${matches[0]} `;
  return commonPrefix.length > prefix.length ? `/${commonPrefix}` : null;
}

function getOptionsStorage(): GameOptionsStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  return integer ? Math.round(clamped) : clamped;
}

export function loadGameOptions(storage: GameOptionsStorage | null = getOptionsStorage()): GameOptions {
  const defaults = { ...DEFAULT_GAME_OPTIONS };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(OPTIONS_STORAGE_KEY);
    if (!raw) return defaults;
    const stored = JSON.parse(raw) as Partial<GameOptions>;
    return {
      fovDeg: boundedNumber(stored.fovDeg, defaults.fovDeg, 30, 110, true),
      renderDistanceChunks: boundedNumber(stored.renderDistanceChunks, defaults.renderDistanceChunks, 4, 14, true),
      mouseSensitivity: boundedNumber(stored.mouseSensitivity, defaults.mouseSensitivity, 0.25, 2.5),
      masterVolume: boundedNumber(stored.masterVolume, defaults.masterVolume, 0, 1),
      musicVolume: boundedNumber(stored.musicVolume, defaults.musicVolume, 0, 1),
      sfxVolume: boundedNumber(stored.sfxVolume, defaults.sfxVolume, 0, 1),
      fancyGraphics: typeof stored.fancyGraphics === 'boolean' ? stored.fancyGraphics : defaults.fancyGraphics,
      smoothLighting: typeof stored.smoothLighting === 'boolean' ? stored.smoothLighting : defaults.smoothLighting,
      clouds: typeof stored.clouds === 'boolean' ? stored.clouds : defaults.clouds,
      viewBobbing: typeof stored.viewBobbing === 'boolean' ? stored.viewBobbing : defaults.viewBobbing,
    };
  } catch {
    return defaults;
  }
}

export function saveGameOptions(
  options: GameOptions,
  storage: GameOptionsStorage | null = getOptionsStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(options));
    return true;
  } catch {
    return false;
  }
}

export function isRecipeShortcutAllowed(mode: ScreenMode, activeTag: string | null, creativeMode = false): boolean {
  return (
    (mode === 'crafting_table' || (mode === 'inventory' && !creativeMode)) &&
    activeTag !== 'INPUT' &&
    activeTag !== 'TEXTAREA'
  );
}

export function clampTooltipPosition(
  mouseX: number,
  mouseY: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number
): { left: number; top: number } {
  const margin = 4;
  let left = mouseX + 14;
  let top = mouseY - 12;
  if (left + width > viewportWidth - margin) left = mouseX - width - margin;
  if (top + height > viewportHeight - margin) top = mouseY - height - 2;
  return {
    left: Math.max(margin, Math.min(left, Math.max(margin, viewportWidth - width - margin))),
    top: Math.max(margin, Math.min(top, Math.max(margin, viewportHeight - height - margin))),
  };
}

export function getRecipeCraftLimit(stackSize: number, resultCount: number, requestedCrafts: number): number {
  const maxForResultStack = Math.max(1, Math.floor(stackSize / Math.max(1, resultCount)));
  return Math.max(1, Math.min(64, Math.floor(requestedCrafts), maxForResultStack));
}

export interface UIActions {
  onPlayQuick: (gamemode: Gamemode) => void;
  onLoadWorld: (worldId: string) => void;
  onDeleteWorld: (worldId: string) => Promise<void>;
  onCreateWorld: (name: string, seed: string, gamemode: Gamemode, worldType: WorldType) => void;
  onListWorlds: () => Promise<WorldMetadata[]>;
  onResume: () => void;
  onSaveAndQuit: () => void;
  onRespawn: () => void;
  onOptionsChanged: (opts: GameOptions) => void;
  onCommand: (cmd: string) => void;
  onDropCursorStack: (stack: ItemStack) => void;
  onClickSound: () => void;
  onMarkFurnaceActive: (wx: number, wy: number, wz: number) => void;
  onTakeFurnaceOutput?: (itemId: number, count: number) => void;
  onCloseChest?: () => void;
}

export interface DebugInfo {
  fps: number;
  tps: number;
  drawCalls: number;
  visibleSubChunks: number;
  loadedChunks: number;
  entityCount: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  biomeId: number;
  skyLight: number;
  blockLight: number;
  dimension: DimensionId;
  weather: WeatherType;
  timeOfDay: number;
  targetName: string | null;
  targetPos: [number, number, number] | null;
}

const SPLASHES = [
  'WebGL2 Voxel Engine!',
  '20 TPS Fixed Timestep!',
  'Now with Nether Portals!',
  'Dual-Channel Smooth Lighting!',
  'Procedural Pixel Art!',
  'Try /gamemode creative!',
  'Dig straight down? Maybe not!',
];

export class UIManager {
  private readonly root: HTMLElement;
  private readonly icons: ItemIconRenderer;
  private readonly actions: UIActions;
  private readonly splash = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];

  mode: ScreenMode = 'title';
  private returnToPause = false;
  showF3 = false;

  // Container states
  cursorStack: ItemStack | null = null;
  craftGrid: Array<ItemStack | null> = [];
  activeContainerPos: [number, number, number] | null = null;
  activeFurnace: FurnaceState | null = null;
  activeChest: ChestState | null = null;
  creativeTab: CreativeTab | 'survival' = 'building';
  creativeSearch = '';
  private creativeScrollTop = 0;
  recipeSearch = '';
  showCraftableRecipes = false;
  private recipeBookOpen = true;

  // Persistent overlays
  private hudEl: HTMLElement | null = null;
  private overlayEl: HTMLElement | null = null;
  private f3El: HTMLElement | null = null;
  private chatHistEl: HTMLElement | null = null;
  private modalEl: HTMLElement | null = null;
  private tooltipEl: HTMLElement | null = null;
  private cursorEl: HTMLElement | null = null;

  private chatMessages: Array<{ text: string; expiresAt: number }> = [];
  private chatHistory: string[] = [];
  private chatHistoryIndex = -1;
  private chatDraft = '';
  private actionLabelText = '';
  private actionLabelUntil = 0;
  private deathCause = 'You died!';
  private worldListCache: WorldMetadata[] = [];
  private worldListError = '';
  private lastFurnaceSig = '';
  private lastHudHtml = '';
  private lastChatSignature = '';
  private lastOverlayBackground = '';
  private lastF3Html = '';
  private lastF3UpdateAt = 0;

  options: GameOptions = loadGameOptions();

  private mouseX = 0;
  private mouseY = 0;
  private hoveredItem: ItemStack | null = null;
  private containerPlayer: Player | null = null;
  private playerPreviewCanvas: HTMLCanvasElement | null = null;
  private playerPreviewPlayer: Player | null = null;
  private lastRecipe: CraftingRecipe | null = null;
  private slotSequence = 0;

  constructor(root: HTMLElement, icons: ItemIconRenderer, actions: UIActions) {
    this.root = root;
    this.icons = icons;
    this.actions = actions;

    this.overlayEl = document.createElement('div');
    this.overlayEl.id = 'screen-overlay';
    this.root.appendChild(this.overlayEl);

    this.hudEl = document.createElement('div');
    this.hudEl.id = 'hud-layer';
    this.root.appendChild(this.hudEl);

    this.f3El = document.createElement('div');
    this.f3El.id = 'f3-overlay';
    this.f3El.style.display = 'none';
    this.root.appendChild(this.f3El);

    this.chatHistEl = document.createElement('div');
    this.chatHistEl.id = 'chat-history';
    this.root.appendChild(this.chatHistEl);

    this.modalEl = document.createElement('div');
    this.root.appendChild(this.modalEl);

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'mc-tooltip';
    this.tooltipEl.style.display = 'none';
    this.root.appendChild(this.tooltipEl);

    this.cursorEl = document.createElement('div');
    this.cursorEl.className = 'cursor-stack';
    this.cursorEl.style.display = 'none';
    this.root.appendChild(this.cursorEl);

    window.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.positionCursorAndTooltip();
      if (this.mode === 'inventory' && this.playerPreviewCanvas && this.playerPreviewPlayer) {
        const gaze = getPlayerPreviewGaze(e.clientX, e.clientY, this.playerPreviewCanvas.getBoundingClientRect());
        this.drawPlayerPreview(this.playerPreviewCanvas, this.playerPreviewPlayer, gaze.x, gaze.y);
      }
    });

    window.addEventListener('keydown', (e) => {
      const activeTag = document.activeElement?.tagName;
      if (
        e.code !== 'KeyR' ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        !isRecipeShortcutAllowed(this.mode, activeTag ?? null, this.containerPlayer?.gamemode === 'creative') ||
        !this.containerPlayer ||
        !this.lastRecipe
      ) return;
      const gridSize = this.mode === 'crafting_table' ? 3 : 2;
      e.preventDefault();
      this.selectRecipe(this.containerPlayer, this.lastRecipe, gridSize, e.shiftKey);
    });

    window.addEventListener('keydown', (e) => {
      if (
        !/^Digit[1-9]$/.test(e.code) ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        this.mode !== 'inventory' ||
        this.creativeTab === 'survival'
      ) return;
      const player = this.containerPlayer;
      const activeTag = document.activeElement?.tagName;
      if (!player || player.gamemode !== 'creative' || activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      const hovered = document.elementFromPoint(this.mouseX, this.mouseY)?.closest<HTMLElement>('[data-creative-item-id]');
      const itemId = Number(hovered?.dataset.creativeItemId);
      const item = Number.isInteger(itemId) ? ALL_ITEMS.find((entry) => entry.id === itemId) : undefined;
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      player.inventory[Number(e.code.slice(-1)) - 1] = { id: item.id, count: item.stackSize };
      this.renderContainerScreen(player);
    });

    this.setMode('title');
  }

  private positionCursorAndTooltip(): void {
    if (this.cursorEl && this.cursorStack) {
      this.cursorEl.style.left = `${this.mouseX}px`;
      this.cursorEl.style.top = `${this.mouseY}px`;
    }
    if (this.tooltipEl && this.hoveredItem && !this.cursorStack) {
      const rect = this.tooltipEl.getBoundingClientRect();
      const pos = clampTooltipPosition(
        this.mouseX,
        this.mouseY,
        rect.width,
        rect.height,
        window.innerWidth,
        window.innerHeight
      );
      this.tooltipEl.style.left = `${pos.left}px`;
      this.tooltipEl.style.top = `${pos.top}px`;
    }
  }

  addChatMessage(text: string): void {
    this.chatMessages.push({ text, expiresAt: performance.now() + 9000 });
    if (this.chatMessages.length > 10) this.chatMessages.shift();
    this.renderChatHistory();
  }

  showHeldItemLabel(name: string): void {
    this.actionLabelText = name;
    this.actionLabelUntil = performance.now() + 2200;
  }

  private publishOptions(): void {
    saveGameOptions(this.options);
    this.actions.onOptionsChanged({ ...this.options });
  }

  setDeath(cause: string, player?: Player): void {
    this.deathCause = cause;
    void this.setMode('death', player);
  }

  isContainerOpen(): boolean {
    return (
      this.mode === 'inventory' ||
      this.mode === 'crafting_table' ||
      this.mode === 'furnace' ||
      this.mode === 'chest'
    );
  }

  isGameplayPausedOrMenu(): boolean {
    return this.mode !== 'playing';
  }

  async setMode(next: ScreenMode, player?: Player): Promise<void> {
    if (player && (this.mode === 'playing' || next === 'playing')) {
      player.resetUseState();
    }

    // Return leftover items from craft grid & cursor when closing containers
    if (this.isContainerOpen() && next !== this.mode) {
      if (this.mode === 'chest') {
        this.actions.onCloseChest?.();
      }
      if (player) {
        for (let i = 0; i < this.craftGrid.length; i++) {
          const s = this.craftGrid[i];
          if (s) {
            if (!player.addItem(s)) this.actions.onDropCursorStack(s);
            this.craftGrid[i] = null;
          }
        }
        if (this.cursorStack) {
          if (!player.addItem(this.cursorStack)) this.actions.onDropCursorStack(this.cursorStack);
          this.cursorStack = null;
        }
      } else {
        this.craftGrid.fill(null);
        this.cursorStack = null;
      }
      this.activeFurnace = null;
      this.activeChest = null;
      this.activeContainerPos = null;
    }

    if (next === 'inventory') this.craftGrid = new Array(4).fill(null);
    else if (next === 'crafting_table') this.craftGrid = new Array(9).fill(null);
    else if (next !== this.mode) this.craftGrid = [];

    this.mode = next;
    this.hoveredItem = null;
    this.updateTooltip(null);
    this.updateCursorVisual();

    if (next === 'worlds') {
      try {
        this.worldListCache = await this.actions.onListWorlds();
        this.worldListError = '';
      } catch (error) {
        this.worldListError = error instanceof Error ? error.message : String(error);
      }
    }

    this.renderModal(player);
    this.renderChatHistory();
  }

  private renderModal(player?: Player): void {
    if (!this.modalEl) return;
    if (this.mode !== 'inventory') {
      this.playerPreviewCanvas = null;
      this.playerPreviewPlayer = null;
    }
    this.modalEl.innerHTML = '';

    const showHud =
      this.mode !== 'title' &&
      this.mode !== 'worlds' &&
      this.mode !== 'create_world' &&
      this.mode !== 'death';
    if (this.hudEl) {
      this.hudEl.style.display = showHud ? 'block' : 'none';
      if (showHud) this.lastHudHtml = '';
    }

    if (this.mode === 'playing') return;

    if (this.mode === 'title') {
      const div = document.createElement('div');
      div.className = 'menu-screen menu-screen--title';
      div.innerHTML = `
        <div class="title-logo-wrap">
          <div class="title-logo">MINECLONE</div>
          <div class="title-splash">${this.splash}</div>
          <div class="title-tagline">A WORLD OF YOUR OWN</div>
        </div>
        <div class="menu-stack">
          <div class="menu-intro">
            <span class="menu-kicker">SURVIVE · BUILD · EXPLORE</span>
            <span class="menu-description">Every block is the start of something.</span>
          </div>
          <button class="mc-btn mc-btn--primary" id="btn-singleplayer">Singleplayer</button>
          <div class="menu-row">
            <button class="mc-btn" id="btn-quick-surv">Quick Survival</button>
            <button class="mc-btn" id="btn-quick-creat">Quick Creative</button>
          </div>
          <button class="mc-btn" id="btn-options">Options...</button>
        </div>
        <div class="menu-footer">
          <span>WEBGL2 VOXEL SANDBOX</span>
          <span>WASD Move · Space Jump · E Inventory · F5 View · / Commands · F3 Debug</span>
        </div>
      `;
      this.modalEl.appendChild(div);
      div.querySelector('#btn-singleplayer')!.addEventListener('click', () => {
        this.actions.onClickSound();
        void this.setMode('worlds');
      });
      div.querySelector('#btn-quick-surv')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.actions.onPlayQuick('survival');
      });
      div.querySelector('#btn-quick-creat')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.actions.onPlayQuick('creative');
      });
      div.querySelector('#btn-options')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.returnToPause = false;
        void this.setMode('options');
      });
      return;
    }

    if (this.mode === 'worlds') {
      const div = document.createElement('div');
      div.className = 'menu-screen menu-dirt-bg menu-screen--worlds';
      const rows = this.worldListCache
        .map(
          (w) => `
          <div class="world-card" data-id="${w.id}">
            <div class="world-card-info">
              <div class="world-card-name">${this.esc(w.name)}</div>
              <div class="world-card-meta">
                ${w.gamemode.toUpperCase()} <span>·</span> ${w.worldType} <span>·</span> Seed: ${this.esc(w.seed)} <span>·</span> ${new Date(w.lastPlayed).toLocaleString()}
              </div>
            </div>
            <div class="world-card-actions">
              <button class="mc-btn mc-btn--compact mc-btn--primary btn-play-w" data-id="${w.id}">Play</button>
              <button class="mc-btn mc-btn--compact mc-btn--danger btn-del-w" data-id="${w.id}">Delete</button>
            </div>
          </div>`
        )
        .join('');

      div.innerHTML = `
        <h2 class="menu-heading">Select World</h2>
        <p class="menu-subtitle">Choose an adventure to continue.</p>
        ${this.worldListError ? `<div class="menu-error" role="alert">Could not load saved worlds: ${this.esc(this.worldListError)}</div>` : ''}
        <div class="world-list-box">
          ${rows || '<div class="menu-empty">No saved worlds yet. Create one to begin!</div>'}
        </div>
        <div class="menu-row menu-actions">
          <button class="mc-btn mc-btn--primary" id="btn-new-world">Create New World</button>
          <button class="mc-btn" id="btn-back-title">Cancel</button>
        </div>
      `;
      this.modalEl.appendChild(div);
      div.querySelectorAll('.btn-play-w').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.actions.onClickSound();
          this.actions.onLoadWorld((b as HTMLElement).dataset.id!);
        });
      });
      div.querySelectorAll('.btn-del-w').forEach((b) => {
        b.addEventListener('click', async (e) => {
          e.stopPropagation();
          this.actions.onClickSound();
          const worldId = (b as HTMLElement).dataset.id!;
          const worldName = this.worldListCache.find((world) => world.id === worldId)?.name ?? 'this world';
          if (!window.confirm(`Delete "${worldName}"? This cannot be undone.`)) return;
          try {
            await this.actions.onDeleteWorld(worldId);
            await this.setMode('worlds');
          } catch (error) {
            this.worldListError = error instanceof Error ? error.message : String(error);
            this.renderModal();
          }
        });
      });
      div.querySelector('#btn-new-world')!.addEventListener('click', () => {
        this.actions.onClickSound();
        void this.setMode('create_world');
      });
      div.querySelector('#btn-back-title')!.addEventListener('click', () => {
        this.actions.onClickSound();
        void this.setMode('title');
      });
      return;
    }

    if (this.mode === 'create_world') {
      const div = document.createElement('div');
      div.className = 'menu-screen menu-dirt-bg menu-screen--form';
      let gm: Gamemode = 'survival';
      let wt: WorldType = 'default';
      div.innerHTML = `
        <h2 class="menu-heading">Create New World</h2>
        <p class="menu-subtitle">Name your world and choose how it is made.</p>
        <div class="menu-stack menu-stack--form">
          <label class="menu-field-label" for="inp-wname">World Name</label>
          <input class="mc-input" id="inp-wname" value="New World" />
          <label class="menu-field-label" for="inp-wseed">Seed <span>Leave empty for a random world</span></label>
          <input class="mc-input" id="inp-wseed" placeholder="e.g. 42 or mountain" />
          <div class="menu-row">
            <button class="mc-btn" id="btn-gm">Mode: Survival</button>
            <button class="mc-btn" id="btn-wt">Type: Default</button>
          </div>
          <div class="menu-row menu-actions">
            <button class="mc-btn mc-btn--primary" id="btn-create">Create World</button>
            <button class="mc-btn" id="btn-cancel-create">Cancel</button>
          </div>
        </div>
      `;
      this.modalEl.appendChild(div);
      const gmBtn = div.querySelector('#btn-gm') as HTMLButtonElement;
      const wtBtn = div.querySelector('#btn-wt') as HTMLButtonElement;
      gmBtn.onclick = () => {
        this.actions.onClickSound();
        gm = gm === 'survival' ? 'creative' : 'survival';
        gmBtn.textContent = `Mode: ${gm[0].toUpperCase() + gm.slice(1)}`;
      };
      wtBtn.onclick = () => {
        this.actions.onClickSound();
        wt = wt === 'default' ? 'amplified' : wt === 'amplified' ? 'superflat' : 'default';
        wtBtn.textContent = `Type: ${wt[0].toUpperCase() + wt.slice(1)}`;
      };
      div.querySelector('#btn-create')!.addEventListener('click', () => {
        this.actions.onClickSound();
        const name = (div.querySelector('#inp-wname') as HTMLInputElement).value.trim() || 'New World';
        const seed = (div.querySelector('#inp-wseed') as HTMLInputElement).value.trim() || String(Math.floor(Math.random() * 9999999));
        this.actions.onCreateWorld(name, seed, gm, wt);
      });
      div.querySelector('#btn-cancel-create')!.addEventListener('click', () => {
        this.actions.onClickSound();
        void this.setMode('worlds');
      });
      return;
    }

    if (this.mode === 'pause') {
      const div = document.createElement('div');
      div.className = 'menu-screen menu-screen--pause';
      div.innerHTML = `
        <h2 class="menu-heading">Game Paused</h2>
        <p class="menu-subtitle">Take a breather. Your world is waiting.</p>
        <div class="menu-stack">
          <button class="mc-btn mc-btn--primary" id="btn-resume">Back to Game</button>
          <button class="mc-btn" id="btn-opts">Options...</button>
          <button class="mc-btn mc-btn--secondary" id="btn-quit">Save and Quit to Title</button>
        </div>
      `;
      this.modalEl.appendChild(div);
      div.querySelector('#btn-resume')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.actions.onResume();
      });
      div.querySelector('#btn-opts')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.returnToPause = true;
        void this.setMode('options');
      });
      div.querySelector('#btn-quit')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.actions.onSaveAndQuit();
      });
      return;
    }

    if (this.mode === 'options') {
      const div = document.createElement('div');
      div.className = 'menu-screen menu-dirt-bg menu-screen--options';
      const o = this.options;
      div.innerHTML = `
        <h2 class="menu-heading">Options</h2>
        <p class="menu-subtitle">Tune your world to feel just right.</p>
        <div class="menu-stack menu-stack--options">
          <label class="option-field"><span class="option-label">Field of View <output id="v-fov">${o.fovDeg}°</output></span><input type="range" id="r-fov" min="30" max="110" value="${o.fovDeg}" /></label>
          <label class="option-field"><span class="option-label">Render Distance <output id="v-rd">${o.renderDistanceChunks} chunks</output></span><input type="range" id="r-rd" min="4" max="14" value="${o.renderDistanceChunks}" /></label>
          <label class="option-field"><span class="option-label">Mouse Sensitivity <output id="v-sens">${Math.round(o.mouseSensitivity * 100)}%</output></span><input type="range" id="r-sens" min="25" max="250" value="${Math.round(o.mouseSensitivity * 100)}" /></label>
          <label class="option-field"><span class="option-label">Master Volume <output id="v-vol">${Math.round(o.masterVolume * 100)}%</output></span><input type="range" id="r-vol" min="0" max="100" value="${Math.round(o.masterVolume * 100)}" /></label>
          <label class="option-field"><span class="option-label">Music Volume <output id="v-mus">${Math.round(o.musicVolume * 100)}%</output></span><input type="range" id="r-mus" min="0" max="100" value="${Math.round(o.musicVolume * 100)}" /></label>
          <label class="option-field"><span class="option-label">Sound Effects <output id="v-sfx">${Math.round(o.sfxVolume * 100)}%</output></span><input type="range" id="r-sfx" min="0" max="100" value="${Math.round(o.sfxVolume * 100)}" /></label>
          <div class="menu-row menu-toggle-row">
            <button class="mc-btn" id="b-fancy">Graphics: ${o.fancyGraphics ? 'Fancy' : 'Fast'}</button>
            <button class="mc-btn" id="b-ao">Smooth Light: ${o.smoothLighting ? 'ON' : 'OFF'}</button>
          </div>
          <div class="menu-row menu-toggle-row">
            <button class="mc-btn" id="b-clouds">Clouds: ${o.clouds ? 'ON' : 'OFF'}</button>
            <button class="mc-btn" id="b-bob">View Bob: ${o.viewBobbing ? 'ON' : 'OFF'}</button>
          </div>
          <button class="mc-btn mc-btn--primary" id="b-done">Done</button>
        </div>
      `;
      this.modalEl.appendChild(div);
      const bindRange = (id: string, valId: string, fn: (v: number) => string) => {
        const el = div.querySelector(id) as HTMLInputElement;
        const lbl = div.querySelector(valId)!;
        el.oninput = () => {
          lbl.textContent = fn(Number(el.value));
          this.publishOptions();
        };
      };
      bindRange('#r-fov', '#v-fov', (v) => `${(this.options.fovDeg = v)}°`);
      bindRange('#r-rd', '#v-rd', (v) => `${(this.options.renderDistanceChunks = v)} chunks`);
      bindRange('#r-sens', '#v-sens', (v) => {
        this.options.mouseSensitivity = v / 100;
        return `${v}%`;
      });
      bindRange('#r-vol', '#v-vol', (v) => {
        this.options.masterVolume = v / 100;
        return `${v}%`;
      });
      bindRange('#r-mus', '#v-mus', (v) => {
        this.options.musicVolume = v / 100;
        return `${v}%`;
      });
      bindRange('#r-sfx', '#v-sfx', (v) => {
        this.options.sfxVolume = v / 100;
        return `${v}%`;
      });
      div.querySelector('#b-fancy')!.addEventListener('click', (e) => {
        this.actions.onClickSound();
        this.options.fancyGraphics = !this.options.fancyGraphics;
        (e.target as HTMLElement).textContent = `Graphics: ${this.options.fancyGraphics ? 'Fancy' : 'Fast'}`;
        this.publishOptions();
      });
      div.querySelector('#b-ao')!.addEventListener('click', (e) => {
        this.actions.onClickSound();
        this.options.smoothLighting = !this.options.smoothLighting;
        (e.target as HTMLElement).textContent = `Smooth Light: ${this.options.smoothLighting ? 'ON' : 'OFF'}`;
        this.publishOptions();
      });
      div.querySelector('#b-clouds')!.addEventListener('click', (e) => {
        this.actions.onClickSound();
        this.options.clouds = !this.options.clouds;
        (e.target as HTMLElement).textContent = `Clouds: ${this.options.clouds ? 'ON' : 'OFF'}`;
        this.publishOptions();
      });
      div.querySelector('#b-bob')!.addEventListener('click', (e) => {
        this.actions.onClickSound();
        this.options.viewBobbing = !this.options.viewBobbing;
        (e.target as HTMLElement).textContent = `View Bob: ${this.options.viewBobbing ? 'ON' : 'OFF'}`;
        this.publishOptions();
      });
      div.querySelector('#b-done')!.addEventListener('click', () => {
        this.actions.onClickSound();
        void this.setMode(this.returnToPause ? 'pause' : 'title');
      });
      return;
    }

    if (this.mode === 'death') {
      const div = document.createElement('div');
      div.className = 'menu-screen menu-screen--death';
      div.innerHTML = `
        <h1 class="menu-heading">You Died!</h1>
        <div class="death-cause">${this.esc(this.deathCause)}</div>
        <div class="death-score">Score: ${player?.score ?? 0}</div>
        <div class="menu-stack">
          <button class="mc-btn mc-btn--primary" id="btn-respawn">Respawn</button>
          <button class="mc-btn" id="btn-title">Title Screen</button>
        </div>
      `;
      this.modalEl.appendChild(div);
      div.querySelector('#btn-respawn')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.actions.onRespawn();
      });
      div.querySelector('#btn-title')!.addEventListener('click', () => {
        this.actions.onClickSound();
        this.actions.onSaveAndQuit();
      });
      return;
    }

    if (this.mode === 'chat') {
      const bar = document.createElement('div');
      bar.id = 'chat-input-bar';
      const inp = document.createElement('input');
      inp.className = 'mc-input';
      inp.placeholder = 'Type message or command (/help, /gamemode, /give, /time, /tp, /weather, /summon)...';
      inp.autocomplete = 'off';
      bar.appendChild(inp);
      this.modalEl.appendChild(bar);
      setTimeout(() => inp.focus(), 10);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const val = inp.value.trim();
          if (val) {
            if (this.chatHistory[this.chatHistory.length - 1] !== val) this.chatHistory.push(val);
            if (this.chatHistory.length > 100) this.chatHistory.shift();
            this.chatHistoryIndex = -1;
            this.chatDraft = '';
            this.actions.onCommand(val);
          }
          this.actions.onResume();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (this.chatHistoryIndex === -1) this.chatDraft = inp.value;
          this.chatHistoryIndex = Math.min(this.chatHistory.length - 1, this.chatHistoryIndex + 1);
          if (this.chatHistoryIndex >= 0) inp.value = this.chatHistory[this.chatHistory.length - 1 - this.chatHistoryIndex];
        } else if (e.key === 'ArrowDown' && this.chatHistoryIndex >= 0) {
          e.preventDefault();
          this.chatHistoryIndex--;
          inp.value = this.chatHistoryIndex >= 0
            ? this.chatHistory[this.chatHistory.length - 1 - this.chatHistoryIndex]
            : this.chatDraft;
        } else if (e.key === 'Tab') {
          const completion = completeChatCommand(inp.value);
          if (completion) {
            e.preventDefault();
            inp.value = completion;
          }
        }
      });
      return;
    }

    if (this.isContainerOpen() && player) {
      this.renderContainerScreen(player);
    }
  }

  private renderContainerScreen(player: Player): void {
    if (!this.modalEl) return;
    this.hoveredItem = null;
    this.updateTooltip(null);
    this.playerPreviewCanvas = null;
    this.playerPreviewPlayer = null;
    const focusedSlotId = (document.activeElement as HTMLElement | null)?.dataset.slotIndex;
    this.containerPlayer = player;
    this.slotSequence = 0;
    this.modalEl.innerHTML = '';

    const backdrop = document.createElement('div');
    backdrop.className = 'mc-window-backdrop';
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop && this.cursorStack) {
        if (e.button === 0) {
          this.actions.onDropCursorStack(this.cursorStack);
          this.cursorStack = null;
          this.updateCursorVisual();
        }
      }
    });

    const win = document.createElement('div');
    const isSurvivalInventory = this.mode === 'inventory' && player.gamemode !== 'creative';
    win.className = this.mode === 'inventory'
      ? `mc-window mc-window--inventory${isSurvivalInventory ? ' mc-window--survival-inventory' : ''}`
      : 'mc-window';
    backdrop.appendChild(win);

    const closeButton = document.createElement('button');
    closeButton.className = 'mc-window-close';
    closeButton.type = 'button';
    closeButton.textContent = '×';
    closeButton.setAttribute('aria-label', 'Close inventory');
    closeButton.addEventListener('click', () => this.actions.onResume());
    win.appendChild(closeButton);

    const hasRecipeBook = (this.mode === 'inventory' && player.gamemode !== 'creative') || this.mode === 'crafting_table';
    if (hasRecipeBook && this.recipeBookOpen) {
      win.appendChild(this.buildRecipeBook(player, this.mode === 'crafting_table' ? 3 : 2));
    }

    const mainCol = document.createElement('div');
    mainCol.className = 'mc-window-main';
    win.appendChild(mainCol);

    if (hasRecipeBook && !isSurvivalInventory) {
      const recipeToggle = document.createElement('button');
      recipeToggle.className = 'recipe-book-toggle';
      recipeToggle.type = 'button';
      recipeToggle.textContent = this.recipeBookOpen ? 'Hide Recipe Book' : 'Show Recipe Book';
      recipeToggle.setAttribute('aria-expanded', String(this.recipeBookOpen));
      recipeToggle.addEventListener('click', () => {
        this.actions.onClickSound();
        this.recipeBookOpen = !this.recipeBookOpen;
        this.renderContainerScreen(player);
      });
      mainCol.appendChild(recipeToggle);
    }

    if (this.mode === 'inventory' && player.gamemode === 'creative') {
      this.buildCreativeUI(mainCol, player);
    } else if (this.mode === 'inventory') {
      this.buildSurvivalInventoryUI(mainCol, player);
    } else if (this.mode === 'crafting_table') {
      this.buildCraftingTableUI(mainCol, player);
    } else if (this.mode === 'furnace' && this.activeFurnace) {
      this.buildFurnaceUI(mainCol, player, this.activeFurnace);
    } else if (this.mode === 'chest' && this.activeChest) {
      this.buildChestUI(mainCol, player, this.activeChest);
    }

    const hint = document.createElement('div');
    hint.className = 'mc-window-hint';
    hint.textContent = this.mode === 'crafting_table'
      ? 'Tab to navigate · R repeats recipe · Shift+R crafts all · Shift-click output crafts repeatedly · Esc closes'
      : 'Tab to navigate · 1–9 swaps focused item to hotbar · Shift-click quick moves · E or Esc closes';
    mainCol.appendChild(hint);

    this.modalEl.appendChild(backdrop);
    if (focusedSlotId) {
      (this.modalEl.querySelector(`[data-slot-index="${focusedSlotId}"]`) as HTMLElement | null)?.focus();
    }
  }

  private createSlotEl(
    getStack: () => ItemStack | null,
    setStack: (s: ItemStack | null) => void,
    player: Player,
    opts: {
      isOutput?: boolean;
      onTakeOutput?: (shift: boolean) => void;
      filter?: (s: ItemStack) => boolean;
      quickTargets?: Array<{ list: Array<ItemStack | null>; start: number; end: number; step?: number }>;
      onShiftClick?: (cur: ItemStack) => boolean;
    } = {}
  ): HTMLElement {
    const el = document.createElement('div');
    el.className = 'inv-slot';
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.dataset.slotIndex = String(this.slotSequence++);
    el.setAttribute('aria-keyshortcuts', 'Enter Space 1 2 3 4 5 6 7 8 9');

    const paint = () => {
      el.innerHTML = '';
      const s = getStack();
      if (!s || s.count <= 0) {
        el.setAttribute('aria-label', 'Empty inventory slot');
        return;
      }
      const itemName = getItemDef(s.id)?.name ?? 'Unknown item';
      el.setAttribute('aria-label', `${itemName}, ${s.count} in stack. Press 1 to 9 to swap with that hotbar slot.`);
      const img = document.createElement('img');
      img.className = 'slot-img';
      img.src = this.icons.getIconDataUrl(s.id);
      el.appendChild(img);
      if (s.count > 1) {
        const cnt = document.createElement('div');
        cnt.className = 'slot-count';
        cnt.textContent = String(s.count);
        el.appendChild(cnt);
      }
      const def = getItemDef(s.id);
      if (def && def.maxDurability > 0 && s.durability !== undefined && s.durability < def.maxDurability) {
        const ratio = Math.max(0, s.durability / def.maxDurability);
        const bar = document.createElement('div');
        bar.className = 'slot-durability';
        const fill = document.createElement('div');
        fill.className = 'slot-durability-fill';
        fill.style.width = `${Math.round(ratio * 100)}%`;
        fill.style.background = ratio > 0.5 ? '#3be63b' : ratio > 0.25 ? '#e8d028' : '#e02c2c';
        bar.appendChild(fill);
        el.appendChild(bar);
      }
    };
    paint();

    el.addEventListener('mouseenter', () => {
      this.hoveredItem = getStack();
      this.updateTooltip(this.hoveredItem);
      this.positionCursorAndTooltip();
    });
    el.addEventListener('mouseleave', () => {
      this.hoveredItem = null;
      this.updateTooltip(null);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.dispatchEvent(new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          button: 0,
          shiftKey: e.shiftKey,
        }));
        return;
      }
      if (opts.isOutput || !/^Digit[1-9]$/.test(e.code)) return;
      e.preventDefault();
      const hotbarIndex = Number(e.code.slice(-1)) - 1;
      const current = getStack();
      const hotbarStack = player.inventory[hotbarIndex];
      if (hotbarStack && opts.filter && !opts.filter(hotbarStack)) return;
      if (current === hotbarStack) return;
      setStack(hotbarStack);
      player.inventory[hotbarIndex] = current;
      this.actions.onClickSound();
      this.renderContainerScreen(player);
    });

    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.actions.onClickSound();

      if (opts.isOutput) {
        opts.onTakeOutput?.(e.shiftKey);
        this.renderContainerScreen(player);
        return;
      }

      const cur = getStack();
      const maxFor = (id: number) => getItemDef(id)?.stackSize ?? 64;

      if (e.shiftKey && cur && (opts.onShiftClick || opts.quickTargets)) {
        if (opts.onShiftClick?.(cur)) {
          if (cur.count <= 0) setStack(null);
          this.renderContainerScreen(player);
          return;
        }
        if (opts.quickTargets) {
          for (const tgt of opts.quickTargets) {
            const step = tgt.step ?? 1;
            const inRange = (i: number) => step > 0 ? i < tgt.end : i > tgt.end;
            for (let i = tgt.start; inRange(i) && cur.count > 0; i += step) {
              const ds = tgt.list[i];
              if (ds && ds.id === cur.id && ds.count < maxFor(cur.id)) {
                const mv = Math.min(cur.count, maxFor(cur.id) - ds.count);
                ds.count += mv;
                cur.count -= mv;
              }
            }
            for (let i = tgt.start; inRange(i) && cur.count > 0; i += step) {
              if (!tgt.list[i]) {
                tgt.list[i] = { ...cur };
                cur.count = 0;
              }
            }
          }
          if (cur.count <= 0) setStack(null);
          this.renderContainerScreen(player);
          return;
        }
      }

      if (e.button === 0) {
        // Left click
        if (!this.cursorStack && cur) {
          this.cursorStack = cur;
          setStack(null);
        } else if (this.cursorStack && !cur) {
          if (!opts.filter || opts.filter(this.cursorStack)) {
            setStack(this.cursorStack);
            this.cursorStack = null;
          }
        } else if (this.cursorStack && cur) {
          if (this.cursorStack.id === cur.id && maxFor(cur.id) > 1) {
            const room = maxFor(cur.id) - cur.count;
            const add = Math.min(room, this.cursorStack.count);
            cur.count += add;
            this.cursorStack.count -= add;
            if (this.cursorStack.count <= 0) this.cursorStack = null;
          } else if (!opts.filter || opts.filter(this.cursorStack)) {
            const tmp = cur;
            setStack(this.cursorStack);
            this.cursorStack = tmp;
          }
        }
      } else if (e.button === 2) {
        // Right click: split half or place 1
        if (!this.cursorStack && cur) {
          const half = Math.ceil(cur.count / 2);
          this.cursorStack = { id: cur.id, count: half, durability: cur.durability };
          cur.count -= half;
          if (cur.count <= 0) setStack(null);
        } else if (this.cursorStack) {
          if (!opts.filter || opts.filter(this.cursorStack)) {
            if (!cur) {
              setStack({ id: this.cursorStack.id, count: 1, durability: this.cursorStack.durability });
              this.cursorStack.count--;
              if (this.cursorStack.count <= 0) this.cursorStack = null;
            } else if (cur.id === this.cursorStack.id && cur.count < maxFor(cur.id)) {
              cur.count++;
              this.cursorStack.count--;
              if (this.cursorStack.count <= 0) this.cursorStack = null;
            }
          }
        }
      }

      this.updateCursorVisual();
      this.renderContainerScreen(player);
    });

    return el;
  }

  private appendPlayerInventorySection(
    parent: HTMLElement,
    player: Player,
    extraQuick?: Array<{ list: Array<ItemStack | null>; start: number; end: number; step?: number }>,
    allowArmorShift = false,
    customShift?: (cur: ItemStack) => boolean
  ): void {
    const storage = document.createElement('section');
    storage.className = 'inventory-storage-panel';
    storage.setAttribute('aria-label', 'Player inventory storage');

    const heading = document.createElement('div');
    heading.className = 'inventory-storage-heading';
    const mainTitle = document.createElement('div');
    mainTitle.className = 'inventory-storage-title';
    mainTitle.textContent = 'Backpack';
    const capacity = document.createElement('span');
    capacity.className = 'inventory-storage-capacity';
    capacity.textContent = '27 SLOTS';
    heading.append(mainTitle, capacity);
    storage.appendChild(heading);

    const tryShift =
      customShift ??
      (allowArmorShift
        ? (cur: ItemStack) => {
            const def = getItemDef(cur.id);
            if (def && def.armorSlot !== ArmorSlot.None) {
              const idx = def.armorSlot - 1;
              if (!player.armor[idx]) {
                player.armor[idx] = { ...cur };
                cur.count = 0;
                return true;
              }
            }
            return false;
          }
        : undefined);

    const mainGrid = document.createElement('div');
    mainGrid.className = 'inv-grid inventory-storage-grid';
    mainGrid.style.gridTemplateColumns = 'repeat(9, var(--mc-slot-size))';
    for (let i = 9; i < 36; i++) {
      mainGrid.appendChild(
        this.createSlotEl(
          () => player.inventory[i],
          (s) => (player.inventory[i] = s),
          player,
          { quickTargets: extraQuick ?? [{ list: player.inventory, start: 0, end: 9 }], onShiftClick: tryShift }
        )
      );
    }
    storage.appendChild(mainGrid);

    const hotbar = document.createElement('section');
    hotbar.className = 'inventory-quickbar';
    hotbar.setAttribute('aria-label', 'Quick access hotbar');
    const hotbarHeading = document.createElement('div');
    hotbarHeading.className = 'inventory-storage-heading inventory-quickbar-heading';
    const hotbarTitle = document.createElement('div');
    hotbarTitle.className = 'inventory-storage-title';
    hotbarTitle.textContent = 'Quick access';
    const hotbarHint = document.createElement('span');
    hotbarHint.className = 'inventory-storage-capacity';
    hotbarHint.textContent = '1–9';
    hotbarHeading.append(hotbarTitle, hotbarHint);
    hotbar.appendChild(hotbarHeading);
    const hotGrid = document.createElement('div');
    hotGrid.className = 'inv-grid inventory-hotbar-grid';
    hotGrid.style.gridTemplateColumns = 'repeat(9, var(--mc-slot-size))';
    for (let i = 0; i < 9; i++) {
      hotGrid.appendChild(
        this.createSlotEl(
          () => player.inventory[i],
          (s) => (player.inventory[i] = s),
          player,
          { quickTargets: extraQuick ?? [{ list: player.inventory, start: 9, end: 36 }], onShiftClick: tryShift }
        )
      );
    }
    hotbar.appendChild(hotGrid);
    storage.appendChild(hotbar);
    parent.appendChild(storage);
  }

  private buildSurvivalInventoryUI(parent: HTMLElement, player: Player): void {
    const heading = document.createElement('header');
    heading.className = 'inventory-screen-heading';
    const headingCopy = document.createElement('div');
    headingCopy.className = 'inventory-screen-copy';
    const eyebrow = document.createElement('div');
    eyebrow.className = 'inventory-eyebrow';
    eyebrow.textContent = 'SURVIVAL LOADOUT';
    const title = document.createElement('div');
    title.className = 'inventory-screen-title';
    title.textContent = 'Your inventory';
    const description = document.createElement('div');
    description.className = 'inventory-screen-description';
    description.textContent = 'Gear up, organize your supplies, and craft something new.';
    headingCopy.append(eyebrow, title, description);
    heading.appendChild(headingCopy);

    if (this.mode === 'inventory' && player.gamemode !== 'creative') {
      const recipeToggle = document.createElement('button');
      recipeToggle.className = 'recipe-book-toggle inventory-recipe-toggle';
      recipeToggle.type = 'button';
      recipeToggle.textContent = this.recipeBookOpen ? 'Hide recipes' : 'Show recipes';
      recipeToggle.setAttribute('aria-expanded', String(this.recipeBookOpen));
      recipeToggle.addEventListener('click', () => {
        this.actions.onClickSound();
        this.recipeBookOpen = !this.recipeBookOpen;
        this.renderContainerScreen(player);
      });
      heading.appendChild(recipeToggle);
    }
    parent.appendChild(heading);

    const topRow = document.createElement('div');
    topRow.className = 'survival-inventory-top';

    const equipment = document.createElement('section');
    equipment.className = 'inventory-equipment inventory-card';
    equipment.setAttribute('aria-label', 'Armor equipment slots');
    const equipmentTitle = document.createElement('div');
    equipmentTitle.className = 'inventory-card-heading';
    const equipmentName = document.createElement('span');
    equipmentName.className = 'inventory-card-title';
    equipmentName.textContent = 'Equipment';
    const equipmentNote = document.createElement('span');
    equipmentNote.className = 'inventory-card-note';
    equipmentNote.textContent = 'ARMOR';
    equipmentTitle.append(equipmentName, equipmentNote);
    equipment.appendChild(equipmentTitle);

    const armorCol = document.createElement('div');
    armorCol.className = 'inv-grid armor-slots';
    const slots: ArmorSlot[] = [ArmorSlot.Helmet, ArmorSlot.Chestplate, ArmorSlot.Leggings, ArmorSlot.Boots];
    for (let i = 0; i < 4; i++) {
      const slotType = slots[i];
      armorCol.appendChild(
        this.createSlotEl(
          () => player.armor[i],
          (s) => (player.armor[i] = s),
          player,
          {
            filter: (s) => getItemDef(s.id)?.armorSlot === slotType,
            quickTargets: [{ list: player.inventory, start: 0, end: 36 }],
          }
        )
      );
    }
    equipment.appendChild(armorCol);
    topRow.appendChild(equipment);

    topRow.appendChild(this.buildPlayerPreview(player));

    // 2x2 Crafting
    const craftArea = document.createElement('div');
    craftArea.className = 'inventory-crafting inventory-card';
    const craftTitle = document.createElement('div');
    craftTitle.className = 'inventory-card-heading';
    const craftName = document.createElement('span');
    craftName.className = 'inventory-card-title';
    craftName.textContent = 'Crafting';
    const craftNote = document.createElement('span');
    craftNote.className = 'inventory-card-note';
    craftNote.textContent = '2 × 2';
    craftTitle.append(craftName, craftNote);
    craftArea.appendChild(craftTitle);
    const row = document.createElement('div');
    row.className = 'inventory-crafting-row';

    const grid2x2 = document.createElement('div');
    grid2x2.className = 'inv-grid';
    grid2x2.style.gridTemplateColumns = 'repeat(2, var(--mc-slot-size))';
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        const idx = y * 2 + x;
        grid2x2.appendChild(
          this.createSlotEl(
            () => this.craftGrid[idx],
            (s) => (this.craftGrid[idx] = s),
            player,
            { quickTargets: [{ list: player.inventory, start: 0, end: 36 }] }
          )
        );
      }
    }
    row.appendChild(grid2x2);

    const arrow = document.createElement('div');
    arrow.className = 'inventory-crafting-arrow';
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    row.appendChild(arrow);

    row.appendChild(
      this.createSlotEl(
        () => matchCraftingGrid(this.craftGrid.slice(0, 4), 2, 2),
        () => {},
        player,
        {
          isOutput: true,
          onTakeOutput: (shift) => this.takeCraftOutput(player, 2, shift),
        }
      )
    );
    craftArea.appendChild(row);
    topRow.appendChild(craftArea);

    parent.appendChild(topRow);
    this.appendPlayerInventorySection(parent, player, [{ list: this.craftGrid, start: 0, end: 4 }], true);
  }

  private buildPlayerPreview(player: Player): HTMLElement {
    const preview = document.createElement('section');
    preview.className = 'player-preview inventory-card';
    preview.setAttribute('aria-label', 'Player appearance and equipped armor');

    const title = document.createElement('div');
    title.className = 'player-preview-title';
    title.textContent = 'Character';
    preview.appendChild(title);

    const canvas = document.createElement('canvas');
    canvas.className = 'player-preview-skin';
    canvas.width = 96;
    canvas.height = 144;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Character preview; face follows the pointer');
    this.playerPreviewCanvas = canvas;
    this.playerPreviewPlayer = player;
    this.drawPlayerPreview(canvas, player, 0, 0);
    const stage = document.createElement('div');
    stage.className = 'player-preview-stage';
    stage.appendChild(canvas);
    preview.appendChild(stage);

    const stats = document.createElement('div');
    stats.className = 'player-preview-stats';
    const armorLabel = document.createElement('span');
    armorLabel.className = 'player-preview-armor-label';
    armorLabel.textContent = 'ARMOR RATING';
    const armor = document.createElement('span');
    armor.className = 'player-preview-armor';
    armor.textContent = String(player.getArmorPoints());
    stats.append(armorLabel, armor);
    preview.appendChild(stats);
    return preview;
  }

  private drawPlayerPreview(canvas: HTMLCanvasElement, player: Player, lookX: number, lookY: number): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const pixel = (x: number, y: number, width: number, height: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x * 3, y * 3, width * 3, height * 3);
    };
    const equippedColor = (index: number): string | null => {
      const name = getItemDef(player.armor[index]?.id ?? -1)?.name.toLowerCase() ?? '';
      if (!name) return null;
      if (name.includes('leather')) return '#794a29';
      if (name.includes('iron')) return '#b9c0c6';
      if (name.includes('gold')) return '#e8b52e';
      if (name.includes('diamond')) return '#48c5c6';
      return '#9b9da3';
    };

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(48, 132, 25, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    pixel(12, 24, 4, 11, '#353783');
    pixel(17, 24, 4, 11, '#292f74');
    pixel(12, 35, 4, 2, '#30251f');
    pixel(17, 35, 4, 2, '#30251f');
    pixel(11, 12, 10, 12, '#15949c');
    pixel(11, 12, 2, 12, '#117b83');
    pixel(19, 12, 2, 12, '#0f7078');
    pixel(7, 12, 3, 12, '#b97e5e');
    pixel(7, 12, 1, 12, '#965e49');
    pixel(22, 12, 3, 12, '#c6906e');
    pixel(24, 12, 1, 12, '#a66c52');

    ctx.save();
    ctx.translate(48, 21);
    ctx.rotate(lookX * 0.1);
    ctx.translate(-48, -21);
    pixel(11, 3, 10, 8, '#c6906e');
    pixel(11, 3, 10, 2, '#4b3021');
    pixel(11, 5, 1, 5, '#4b3021');
    pixel(20, 5, 1, 5, '#4b3021');
    pixel(12, 6, 2, 2, '#f3e5cf');
    pixel(18, 6, 2, 2, '#f3e5cf');
    const pupilX = Math.round(lookX);
    const pupilY = Math.round(lookY);
    pixel(13 + pupilX, 6 + pupilY, 1, 1, '#263f78');
    pixel(18 + pupilX, 6 + pupilY, 1, 1, '#263f78');
    pixel(15, 8, 2, 1, '#a96f58');
    pixel(14, 10, 4, 1, '#70463b');
    ctx.restore();

    const helmet = equippedColor(0);
    const chestplate = equippedColor(1);
    const leggings = equippedColor(2);
    const boots = equippedColor(3);
    if (helmet) {
      pixel(10, 2, 12, 3, helmet);
      pixel(11, 5, 10, 2, helmet);
      pixel(12, 2, 6, 1, 'rgba(255,255,255,0.28)');
    }
    if (chestplate) {
      pixel(10, 12, 12, 12, chestplate);
      pixel(7, 12, 3, 8, chestplate);
      pixel(22, 12, 3, 8, chestplate);
      pixel(14, 14, 4, 2, 'rgba(255,255,255,0.22)');
    }
    if (leggings) {
      pixel(12, 24, 4, 9, leggings);
      pixel(17, 24, 4, 9, leggings);
    }
    if (boots) {
      pixel(12, 34, 4, 3, boots);
      pixel(17, 34, 4, 3, boots);
    }
  }

  private buildCraftingTableUI(parent: HTMLElement, player: Player): void {
    const title = document.createElement('div');
    title.className = 'mc-window-title';
    title.textContent = 'Crafting';
    parent.appendChild(title);

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:18px;margin-bottom:10px';

    const grid3 = document.createElement('div');
    grid3.className = 'inv-grid';
    grid3.style.gridTemplateColumns = 'repeat(3, var(--mc-slot-size))';
    for (let i = 0; i < 9; i++) {
      grid3.appendChild(
        this.createSlotEl(
          () => this.craftGrid[i],
          (s) => (this.craftGrid[i] = s),
          player,
          { quickTargets: [{ list: player.inventory, start: 0, end: 36 }] }
        )
      );
    }
    row.appendChild(grid3);

    const arrow = document.createElement('div');
    arrow.textContent = '→';
    arrow.style.fontSize = '26px';
    row.appendChild(arrow);

    row.appendChild(
      this.createSlotEl(
        () => matchCraftingGrid(this.craftGrid, 3, 3),
        () => {},
        player,
        {
          isOutput: true,
          onTakeOutput: (shift) => this.takeCraftOutput(player, 3, shift),
        }
      )
    );
    parent.appendChild(row);
    this.appendPlayerInventorySection(parent, player, [{ list: this.craftGrid, start: 0, end: 9 }]);
  }

  private takeCraftOutput(player: Player, size: 2 | 3, shift: boolean): void {
    const len = size * size;
    const consumeOne = () => {
      for (let i = 0; i < len; i++) {
        const s = this.craftGrid[i];
        if (s) {
          s.count--;
          if (s.count <= 0) this.craftGrid[i] = null;
        }
      }
    };

    if (shift) {
      let guard = 64;
      while (guard-- > 0) {
        const res = matchCraftingGrid(this.craftGrid.slice(0, len), size, size);
        if (!res) break;
        const copy = { ...res };
        const addedAll = player.addItem(copy);
        if (addedAll) {
          consumeOne();
        } else if (copy.count < res.count) {
          consumeOne();
          this.actions.onDropCursorStack(copy);
          break;
        } else {
          break;
        }
      }
      return;
    }

    const res = matchCraftingGrid(this.craftGrid.slice(0, len), size, size);
    if (!res) return;
    const maxS = getItemDef(res.id)?.stackSize ?? 64;
    if (!this.cursorStack) {
      this.cursorStack = { ...res };
      consumeOne();
    } else if (this.cursorStack.id === res.id && this.cursorStack.count + res.count <= maxS) {
      this.cursorStack.count += res.count;
      consumeOne();
    }
    this.updateCursorVisual();
  }

  private buildRecipeBook(player: Player, gridSize: 2 | 3): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'recipe-book';
    const header = document.createElement('div');
    header.className = 'recipe-book-header';
    const title = document.createElement('div');
    title.className = 'recipe-book-title';
    title.textContent = 'Recipe Book';
    const subtitle = document.createElement('div');
    subtitle.className = 'recipe-book-subtitle';
    subtitle.textContent = `${gridSize}×${gridSize} crafting`;
    const heading = document.createElement('div');
    heading.className = 'recipe-book-heading';
    heading.append(title, subtitle);
    const mark = document.createElement('span');
    mark.className = 'recipe-book-mark';
    mark.setAttribute('aria-hidden', 'true');
    header.append(mark, heading);
    wrap.appendChild(header);

    const searchWrap = document.createElement('div');
    searchWrap.className = 'recipe-search-wrap';
    const searchIcon = document.createElement('span');
    searchIcon.className = 'recipe-search-icon';
    searchIcon.setAttribute('aria-hidden', 'true');
    const search = document.createElement('input');
    search.className = 'mc-input recipe-search';
    search.type = 'search';
    search.placeholder = 'Find a recipe…';
    search.value = this.recipeSearch;
    search.setAttribute('aria-label', 'Search recipes');
    searchWrap.append(searchIcon, search);
    wrap.appendChild(searchWrap);

    const filter = document.createElement('button');
    filter.className = 'recipe-filter';
    filter.type = 'button';
    filter.setAttribute('aria-label', 'Show craftable recipes only');
    const updateFilterLabel = () => {
      filter.setAttribute('aria-pressed', String(this.showCraftableRecipes));
    };
    updateFilterLabel();
    const filterIndicator = document.createElement('span');
    filterIndicator.className = 'recipe-filter-indicator';
    filterIndicator.setAttribute('aria-hidden', 'true');
    const filterLabel = document.createElement('span');
    filterLabel.textContent = 'Craftable';
    filter.append(filterIndicator, filterLabel);

    const list = document.createElement('div');
    list.className = 'recipe-list';
    list.setAttribute('aria-label', 'Recipes');
    const status = document.createElement('div');
    status.className = 'recipe-status';
    status.setAttribute('aria-live', 'polite');
    const toolbar = document.createElement('div');
    toolbar.className = 'recipe-toolbar';
    toolbar.append(filter, status);
    wrap.appendChild(toolbar);
    const empty = document.createElement('div');
    empty.className = 'recipe-empty';
    empty.hidden = true;

    const refreshVisibility = () => {
      const query = this.recipeSearch.trim().toLowerCase();
      let shown = 0;
      let ready = 0;
      for (const entry of Array.from(list.querySelectorAll<HTMLButtonElement>('.recipe-entry'))) {
        const visible = entry.dataset.searchText!.includes(query) && (!this.showCraftableRecipes || entry.dataset.craftable === 'true');
        entry.hidden = !visible;
        if (visible) {
          shown++;
          if (entry.dataset.craftable === 'true') ready++;
        }
      }
      status.textContent = `${shown} recipes · ${ready} ready`;
      empty.hidden = shown > 0;
      empty.textContent = query
        ? 'No recipes match your search.'
        : this.showCraftableRecipes
          ? 'No craftable recipes yet.'
          : 'No recipes available.';
    };

    filter.addEventListener('click', () => {
      this.actions.onClickSound();
      this.showCraftableRecipes = !this.showCraftableRecipes;
      updateFilterLabel();
      refreshVisibility();
    });
    search.addEventListener('input', () => {
      this.recipeSearch = search.value;
      refreshVisibility();
    });

    const availableItems = [...player.inventory, ...this.craftGrid.slice(0, gridSize * gridSize)];
    for (const recipe of CRAFTING_RECIPES) {
      if (recipe.type === 'shaped' && (recipe.pattern.length > gridSize || recipe.pattern.some((row) => row.length > gridSize))) continue;
      if (recipe.type === 'shapeless' && recipe.ingredients.length > gridSize * gridSize) continue;
      const outDef = getItemDef(recipe.result.id);
      if (!outDef) continue;

      const craftable = getRecipeIngredientPlan(recipe, availableItems, gridSize) !== null;
      const entry = document.createElement('button');
      entry.className = `recipe-entry${craftable ? '' : ' unavailable'}`;
      entry.type = 'button';
      entry.dataset.craftable = String(craftable);
      entry.dataset.searchText = `${outDef.name} ${outDef.key}`.toLowerCase();
      entry.setAttribute('aria-keyshortcuts', 'Enter Shift+Enter Space');
      entry.setAttribute('aria-label', `${outDef.name}${recipe.result.count > 1 ? `, ${recipe.result.count} items` : ''}${craftable ? ', ready to craft' : ', missing ingredients'}`);

      const img = document.createElement('img');
      img.src = this.icons.getIconDataUrl(recipe.result.id);
      img.alt = '';
      const icon = document.createElement('span');
      icon.className = 'recipe-entry-icon';
      icon.appendChild(img);
      const text = document.createElement('span');
      text.className = 'recipe-entry-name';
      text.textContent = `${outDef.name}${recipe.result.count > 1 ? ` ×${recipe.result.count}` : ''}`;
      const badge = document.createElement('span');
      badge.className = 'recipe-entry-status';
      badge.textContent = craftable ? 'Ready' : 'Need items';
      entry.append(icon, text, badge);

      const activateRecipe = (craftAll: boolean) => {
        if (!entry.dataset.craftable || entry.dataset.craftable === 'false') {
          status.textContent = `Missing ingredients for ${outDef.name}`;
          return;
        }
        this.actions.onClickSound();
        this.selectRecipe(player, recipe, gridSize, craftAll);
      };
      entry.addEventListener('click', (e) => activateRecipe(e.shiftKey));
      entry.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        activateRecipe(e.shiftKey);
      });
      list.appendChild(entry);
    }

    list.appendChild(empty);
    wrap.appendChild(list);
    const keyboardHint = document.createElement('div');
    keyboardHint.className = 'recipe-keyboard-hint';
    keyboardHint.textContent = 'Enter: place · Shift+Enter: craft all · R repeats · Shift+R crafts all';
    wrap.appendChild(keyboardHint);
    refreshVisibility();

    return wrap;
  }

  private selectRecipe(player: Player, recipe: CraftingRecipe, gridSize: 2 | 3, craftAll: boolean): void {
    const gridLength = gridSize * gridSize;
    const originalInventory = player.inventory.map((stack) => (stack ? { ...stack } : null));
    const restoreInventory = () => {
      for (let i = 0; i < player.inventory.length; i++) {
        player.inventory[i] = originalInventory[i] ? { ...originalInventory[i]! } : null;
      }
    };

    for (let i = 0; i < gridLength; i++) {
      const stack = this.craftGrid[i];
      if (stack && !player.addItem({ ...stack })) {
        restoreInventory();
        return;
      }
    }

    const maxStack = getItemDef(recipe.result.id)?.stackSize ?? 64;
    const maxCrafts = craftAll ? getRecipeCraftLimit(maxStack, recipe.result.count, 64) : 1;
    const plan = getRecipeIngredientPlan(recipe, player.inventory, gridSize, maxCrafts);
    if (!plan) {
      restoreInventory();
      this.renderContainerScreen(player);
      return;
    }

    for (let i = 0; i < gridLength; i++) this.craftGrid[i] = null;

    for (const placement of plan) {
      let remaining = placement.count;
      for (let i = 0; i < player.inventory.length && remaining > 0; i++) {
        const stack = player.inventory[i];
        if (!stack || stack.id !== placement.itemId) continue;
        const moved = Math.min(remaining, stack.count);
        const placed = this.craftGrid[placement.slot];
        this.craftGrid[placement.slot] = {
          id: stack.id,
          count: (placed?.count ?? 0) + moved,
          durability: stack.durability,
        };
        stack.count -= moved;
        remaining -= moved;
        if (stack.count <= 0) player.inventory[i] = null;
      }
    }

    this.lastRecipe = recipe;
    if (craftAll) this.takeCraftOutput(player, gridSize, true);
    this.renderContainerScreen(player);
  }

  private buildFurnaceUI(parent: HTMLElement, player: Player, f: FurnaceState): void {
    const title = document.createElement('div');
    title.className = 'mc-window-title';
    title.textContent = 'Furnace';
    parent.appendChild(title);

    const mark = () => {
      if (this.activeContainerPos) {
        this.actions.onMarkFurnaceActive(...this.activeContainerPos);
      }
    };

    const area = document.createElement('div');
    area.className = 'furnace-area';

    const leftCol = document.createElement('div');
    leftCol.appendChild(
      this.createSlotEl(
        () => f.input,
        (s) => {
          f.input = s;
          mark();
        },
        player,
        {
          filter: (s) => findSmeltingRecipe(s.id) !== undefined,
          quickTargets: [{ list: player.inventory, start: 0, end: 36 }],
        }
      )
    );
    const flame = document.createElement('div');
    flame.className = 'flame-box';
    const flamePct = f.burnMax > 0 ? Math.round((f.burnTime / f.burnMax) * 100) : 0;
    flame.innerHTML = `<div class="flame-fill" style="height:${flamePct}%"></div>`;
    leftCol.appendChild(flame);
    leftCol.appendChild(
      this.createSlotEl(
        () => f.fuel,
        (s) => {
          f.fuel = s;
          mark();
        },
        player,
        {
          filter: (s) => (getItemDef(s.id)?.fuelTicks ?? 0) > 0,
          quickTargets: [{ list: player.inventory, start: 0, end: 36 }],
        }
      )
    );
    area.appendChild(leftCol);

    const prog = document.createElement('div');
    prog.className = 'progress-box';
    const cookPct = Math.round((f.cookTime / 200) * 100);
    prog.innerHTML = `<div class="progress-fill" style="width:${cookPct}%"></div>`;
    area.appendChild(prog);

    area.appendChild(
      this.createSlotEl(
        () => f.output,
        (s) => {
          f.output = s;
        },
        player,
        {
          isOutput: true,
          onTakeOutput: (shift) => {
            if (!f.output) return;
            const outId = f.output.id;
            const maxS = getItemDef(outId)?.stackSize ?? 64;
            if (shift) {
              const before = f.output.count;
              if (player.addItem(f.output)) {
                f.output = null;
                this.actions.onTakeFurnaceOutput?.(outId, before);
              } else {
                const taken = before - f.output.count;
                if (taken > 0) this.actions.onTakeFurnaceOutput?.(outId, taken);
              }
            } else if (!this.cursorStack) {
              this.cursorStack = f.output;
              this.actions.onTakeFurnaceOutput?.(outId, f.output.count);
              f.output = null;
            } else if (this.cursorStack.id === outId && this.cursorStack.count < maxS) {
              const take = Math.min(f.output.count, maxS - this.cursorStack.count);
              this.cursorStack.count += take;
              f.output.count -= take;
              if (f.output.count <= 0) f.output = null;
              if (take > 0) this.actions.onTakeFurnaceOutput?.(outId, take);
            }
            this.updateCursorVisual();
          },
        }
      )
    );

    parent.appendChild(area);
    this.appendPlayerInventorySection(parent, player, undefined, false, (cur) => {
      const def = getItemDef(cur.id);
      const maxS = def?.stackSize ?? 64;
      if (def && def.fuelTicks > 0) {
        if (!f.fuel) {
          f.fuel = { ...cur };
          cur.count = 0;
          mark();
          return true;
        }
        if (f.fuel.id === cur.id && f.fuel.count < maxS) {
          const mv = Math.min(cur.count, maxS - f.fuel.count);
          f.fuel.count += mv;
          cur.count -= mv;
          mark();
          return true;
        }
      }
      if (!findSmeltingRecipe(cur.id)) return false;
      if (!f.input) {
        f.input = { ...cur };
        cur.count = 0;
        mark();
        return true;
      }
      if (f.input.id === cur.id && f.input.count < maxS) {
        const mv = Math.min(cur.count, maxS - f.input.count);
        f.input.count += mv;
        cur.count -= mv;
        mark();
        return true;
      }
      return false;
    });
  }

  private buildChestUI(parent: HTMLElement, player: Player, chest: ChestState): void {
    const title = document.createElement('div');
    title.className = 'mc-window-title';
    title.textContent = 'Chest';
    parent.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'inv-grid';
    grid.style.gridTemplateColumns = 'repeat(9, var(--mc-slot-size))';
    for (let i = 0; i < 27; i++) {
      grid.appendChild(
        this.createSlotEl(
          () => chest.slots[i],
          (s) => (chest.slots[i] = s),
          player,
          { quickTargets: [{ list: player.inventory, start: 35, end: -1, step: -1 }] }
        )
      );
    }
    parent.appendChild(grid);
    this.appendPlayerInventorySection(parent, player, [{ list: chest.slots, start: 0, end: 27 }]);
  }

  private buildCreativeUI(parent: HTMLElement, player: Player): void {
    const title = document.createElement('div');
    title.className = 'mc-window-title';
    title.textContent = 'Creative Inventory';
    parent.appendChild(title);

    const tabs: Array<[CreativeTab | 'survival', string]> = [
      ['survival', 'Survival'],
      ['building', 'Building'],
      ['natural', 'Natural'],
      ['functional', 'Functional'],
      ['tools', 'Tools'],
      ['combat', 'Combat'],
      ['food', 'Food'],
      ['materials', 'Materials'],
    ];

    const tabBar = document.createElement('div');
    tabBar.className = 'creative-tabs';
    for (const [key, label] of tabs) {
      const btn = document.createElement('button');
      btn.className = `creative-tab${this.creativeTab === key && !this.creativeSearch ? ' active' : ''}`;
      btn.type = 'button';
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(this.creativeTab === key && !this.creativeSearch));
      btn.onclick = () => {
        this.actions.onClickSound();
        this.creativeTab = key;
        this.creativeSearch = '';
        this.creativeScrollTop = 0;
        this.renderContainerScreen(player);
      };
      tabBar.appendChild(btn);
    }
    parent.appendChild(tabBar);

    if (this.creativeTab === 'survival' && !this.creativeSearch.trim()) {
      this.buildSurvivalInventoryUI(parent, player);
      return;
    }

    const search = document.createElement('input');
    search.className = 'mc-input';
    search.type = 'search';
    search.placeholder = 'Search items...';
    search.value = this.creativeSearch;
    search.setAttribute('aria-label', 'Search creative items');
    search.style.cssText = 'width:100%;margin-bottom:8px;padding:4px 8px;font-size:12px;';
    search.oninput = () => {
      this.creativeSearch = search.value;
      this.renderContainerScreen(player);
      const nextInp = this.modalEl?.querySelector('input');
      if (nextInp) {
        nextInp.focus();
        nextInp.setSelectionRange(this.creativeSearch.length, this.creativeSearch.length);
      }
    };
    parent.appendChild(search);

    const q = this.creativeSearch.trim().toLowerCase();
    const list = ALL_ITEMS.filter(
      (it) => it.inCreative && (q ? it.name.toLowerCase().includes(q) || it.key.includes(q) : it.creativeTab === this.creativeTab)
    );

    const catGrid = document.createElement('div');
    catGrid.className = 'inv-grid';
    catGrid.style.cssText = 'grid-template-columns:repeat(9, var(--mc-slot-size));max-height:198px;overflow-y:auto;margin-bottom:8px;';
    catGrid.scrollTop = this.creativeScrollTop;
    catGrid.addEventListener('scroll', () => {
      this.creativeScrollTop = catGrid.scrollTop;
    });
    for (const item of list) {
      const slotEl = document.createElement('button');
      slotEl.className = 'inv-slot';
      slotEl.type = 'button';
      slotEl.tabIndex = 0;
      slotEl.dataset.slotIndex = String(this.slotSequence++);
      slotEl.setAttribute('aria-label', `${item.name}, add to cursor stack`);
      slotEl.dataset.creativeItemId = String(item.id);
      slotEl.addEventListener('contextmenu', (e) => e.preventDefault());
      const img = document.createElement('img');
      img.className = 'slot-img';
      img.src = this.icons.getIconDataUrl(item.id);
      slotEl.appendChild(img);
      slotEl.addEventListener('mouseenter', () => {
        this.hoveredItem = { id: item.id, count: 1 };
        this.updateTooltip(this.hoveredItem);
        this.positionCursorAndTooltip();
      });
      slotEl.addEventListener('mouseleave', () => {
        this.hoveredItem = null;
        this.updateTooltip(null);
      });
      slotEl.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.actions.onClickSound();
        if (e.shiftKey && e.button === 0) {
          player.addItem({ id: item.id, count: item.stackSize });
        } else if (e.button === 2) {
          if (!this.cursorStack) {
            this.cursorStack = { id: item.id, count: 1 };
          } else if (this.cursorStack.id === item.id && this.cursorStack.count < item.stackSize) {
            this.cursorStack.count++;
          }
        } else if (e.button === 0) {
          this.cursorStack = { id: item.id, count: item.stackSize };
        }
        this.updateCursorVisual();
        this.renderContainerScreen(player);
      });
      slotEl.addEventListener('keydown', (e) => {
        if (/^Digit[1-9]$/.test(e.code)) {
          e.preventDefault();
          e.stopPropagation();
          const hotbarIndex = Number(e.code.slice(-1)) - 1;
          player.inventory[hotbarIndex] = { id: item.id, count: item.stackSize };
          this.renderContainerScreen(player);
          return;
        }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        slotEl.dispatchEvent(new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
          button: 0,
          shiftKey: e.shiftKey,
        }));
      });
      catGrid.appendChild(slotEl);
    }
    catGrid.scrollTop = this.creativeScrollTop;
    parent.appendChild(catGrid);

    // Hotbar at bottom
    const hotGrid = document.createElement('div');
    hotGrid.className = 'inv-grid';
    hotGrid.style.gridTemplateColumns = 'repeat(9, var(--mc-slot-size))';
    for (let i = 0; i < 9; i++) {
      hotGrid.appendChild(
        this.createSlotEl(
          () => player.inventory[i],
          (s) => (player.inventory[i] = s),
          player
        )
      );
    }
    parent.appendChild(hotGrid);
  }

  private updateCursorVisual(): void {
    if (!this.cursorEl) return;
    if (!this.cursorStack) {
      this.cursorEl.style.display = 'none';
      this.cursorEl.innerHTML = '';
      return;
    }
    this.cursorEl.style.display = 'block';
    const def = getItemDef(this.cursorStack.id);
    let durabilityBar = '';
    if (def && def.maxDurability > 0 && this.cursorStack.durability !== undefined && this.cursorStack.durability < def.maxDurability) {
      const ratio = Math.max(0, this.cursorStack.durability / def.maxDurability);
      const color = ratio > 0.5 ? '#3be63b' : ratio > 0.25 ? '#e8d028' : '#e02c2c';
      durabilityBar = `<div class="slot-durability"><div class="slot-durability-fill" style="width:${Math.round(ratio * 100)}%;background:${color}"></div></div>`;
    }
    this.cursorEl.innerHTML = `
      <img src="${this.icons.getIconDataUrl(this.cursorStack.id)}" style="width:32px;height:32px" />
      ${this.cursorStack.count > 1 ? `<div class="slot-count">${this.cursorStack.count}</div>` : ''}
      ${durabilityBar}
    `;
    this.positionCursorAndTooltip();
  }

  private updateTooltip(s: ItemStack | null): void {
    if (!this.tooltipEl) return;
    if (!s) {
      this.tooltipEl.style.display = 'none';
      return;
    }
    const def = getItemDef(s.id);
    if (!def) {
      this.tooltipEl.style.display = 'none';
      return;
    }
    let extra = '';
    if (def.attackDamage > 1) extra += `<div style="color:#55ff55">+${def.attackDamage - 1} Attack Damage</div>`;
    if (def.attackSpeed !== 4) extra += `<div style="color:#55ff55">${def.attackSpeed} Attack Speed</div>`;
    if (def.armorPoints > 0) extra += `<div style="color:#55aaff">+${def.armorPoints} Armor</div>`;
    if (def.foodPoints > 0) extra += `<div style="color:#ffaa44">+${def.foodPoints} Hunger</div>`;
    if (def.maxDurability > 0) {
      const dur = s.durability ?? def.maxDurability;
      extra += `<div style="color:#aaaaaa">Durability: ${dur}/${def.maxDurability}</div>`;
    }
    this.tooltipEl.innerHTML = `<div style="font-weight:bold">${this.esc(def.name)}</div>${extra}`;
    this.tooltipEl.style.display = 'block';
  }

  updateHUD(player: Player, showCrosshair = true, attackProgress = 1, targetBlockName?: string | null): void {
    if (!this.hudEl || !this.overlayEl) return;

    // Vignette overlays
    let bg = 'none';
    if (player.hurtTimer > 0) {
      bg = `radial-gradient(circle, transparent 40%, rgba(220, 20, 20, ${Math.min(0.6, player.hurtTimer * 1.4)}) 100%)`;
    } else if (player.eyesInLava) {
      bg = 'rgba(210, 62, 10, 0.55)';
    } else if (player.eyesInWater) {
      bg = 'rgba(24, 72, 168, 0.35)';
    } else if (player.portalTimer > 0) {
      const a = Math.min(0.75, player.portalTimer / 40);
      bg = `radial-gradient(circle, rgba(160,40,240,${a * 0.4}), rgba(90,10,160,${a}))`;
    } else if (player.fireTicks > 0) {
      bg = 'linear-gradient(0deg, rgba(255,90,12,0.45) 0%, transparent 45%)';
    }
    if (bg !== this.lastOverlayBackground) {
      this.lastOverlayBackground = bg;
      this.overlayEl.style.background = bg;
    }

    if (this.hudEl.style.display === 'none') return;

    const now = performance.now();
    const labelOpacity = Math.max(0, Math.min(1, (this.actionLabelUntil - now) / 250));

    // Hearts / Armor / Hunger / Oxygen SVGs
    const isSurv = player.gamemode === 'survival';
    let barsHtml = '';
    if (isSurv) {
      const armorPts = player.getArmorPoints();
      let armorHtml = '';
      if (armorPts > 0) {
        for (let i = 0; i < 10; i++) {
          const v = armorPts - i * 2;
          const col = v >= 2 ? '#d4dce4' : v === 1 ? 'linear-gradient(90deg, #d4dce4 50%, #2b2b2b 50%)' : '#2b2b2b';
          armorHtml += `<span style="display:inline-block;width:14px;height:14px;background:${col};border:1px solid #000;border-radius:2px"></span>`;
        }
      }

      let heartsHtml = '';
      const hp = Math.ceil(player.health);
      for (let i = 0; i < 10; i++) {
        const v = hp - i * 2;
        const fill = v >= 2 ? '#e02424' : v === 1 ? 'linear-gradient(90deg, #e02424 50%, #2a2a2a 50%)' : '#2a2a2a';
        heartsHtml += `<span style="display:inline-block;width:14px;height:13px;background:${fill};border:1px solid #000;clip-path:polygon(18% 0, 40% 0, 40% 12%, 50% 22%, 60% 12%, 60% 0, 82% 0, 100% 20%, 100% 52%, 50% 100%, 0 52%, 0 20%)"></span>`;
      }

      let oxygenHtml = '';
      if (player.eyesInWater || player.air < 300) {
        const bubbles = Math.ceil((player.air / 300) * 10);
        for (let i = 0; i < 10; i++) {
          const active = i >= 10 - bubbles;
          oxygenHtml += `<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${active ? '#4ab8ff' : 'rgba(74,184,255,0.12)'};border:1px solid #0a3c78"></span>`;
        }
      }

      let hungerHtml = '';
      const hg = Math.ceil(player.hunger);
      for (let i = 9; i >= 0; i--) {
        const v = hg - i * 2;
        const fill = v >= 2 ? '#b86828' : v === 1 ? 'linear-gradient(90deg, #2a2a2a 50%, #b86828 50%)' : '#2a2a2a';
        hungerHtml += `<span style="display:inline-block;width:14px;height:13px;background:${fill};border:1px solid #000;border-radius:4px"></span>`;
      }

      barsHtml = `
        <div class="hud-bars-row${player.hurtTimer > 0 ? ' hud-damaged' : ''}">
          <div class="hud-bar-col">
            <div class="hud-icons">${armorHtml}</div>
            <div class="hud-icons${player.health <= 4 ? ' hud-warning' : ''}">${heartsHtml}</div>
          </div>
          <div class="hud-bar-col" style="align-items:flex-end">
            <div class="hud-icons">${oxygenHtml}</div>
            <div class="hud-icons${player.hunger <= 4 ? ' hud-warning' : ''}">${hungerHtml}</div>
          </div>
        </div>
        <div class="xp-bar-wrap">
          <div class="xp-bar-fill" style="width:${Math.round(player.xpProgress * 100)}%"></div>
          ${player.xpLevel > 0 ? `<div class="xp-level-num">${player.xpLevel}</div>` : ''}
        </div>
      `;
    }

    let hotbarHtml = '';
    for (let i = 0; i < 9; i++) {
      const s = player.inventory[i];
      const sel = i === player.selectedHotbar ? ' selected' : '';
      let inner = '';
      if (s && s.count > 0) {
        const def = getItemDef(s.id);
        let durBar = '';
        if (def && def.maxDurability > 0 && s.durability !== undefined && s.durability < def.maxDurability) {
          const ratio = Math.max(0, s.durability / def.maxDurability);
          const col = ratio > 0.5 ? '#3be63b' : ratio > 0.25 ? '#e8d028' : '#e02c2c';
          durBar = `<div class="slot-durability"><div class="slot-durability-fill" style="width:${Math.round(ratio * 100)}%;background:${col}"></div></div>`;
        }
        inner = `
          <img class="slot-img" src="${this.icons.getIconDataUrl(s.id)}" />
          ${s.count > 1 ? `<div class="slot-count">${s.count}</div>` : ''}
          ${durBar}
        `;
      }
      hotbarHtml += `<div class="hotbar-slot${sel}"><span class="hotbar-key">${i + 1}</span>${inner}</div>`;
    }

    const showCombatHud = this.mode === 'playing' && showCrosshair;
    const attackIndicator = showCombatHud
      ? `<div class="attack-cooldown" aria-hidden="true"><div class="attack-cooldown-fill" style="width:${Math.round(Math.max(0, Math.min(1, attackProgress)) * 100)}%"></div></div>`
      : '';
    const targetFeedback = showCombatHud && targetBlockName
      ? `<div class="target-feedback" aria-hidden="true"><span class="target-name">${this.esc(targetBlockName)}</span><span class="target-controls"><kbd>Left</kbd> Mine <kbd>Right</kbd> Use${player.gamemode === 'creative' ? ' <kbd>Middle</kbd> Pick' : ''}</span></div>`
      : '';
    const nextHudHtml = `
      ${showCombatHud ? '<div class="crosshair"></div>' : ''}
      ${attackIndicator}
      ${targetFeedback}
      <div class="hud-bottom">
        <div class="hud-item-label">${this.esc(this.actionLabelText)}</div>
        ${barsHtml}
        ${player.gamemode === 'spectator' ? '' : `<div class="hotbar">${hotbarHtml}</div>`}
      </div>
    `;
    if (nextHudHtml !== this.lastHudHtml) {
      this.lastHudHtml = nextHudHtml;
      this.hudEl.innerHTML = nextHudHtml;
    }
    const itemLabel = this.hudEl.querySelector('.hud-item-label') as HTMLElement | null;
    if (itemLabel) itemLabel.style.opacity = String(labelOpacity);

    // Refresh Furnace progress bars and slot contents if smelting progresses while open
    if (this.mode === 'furnace' && this.activeFurnace && this.modalEl) {
      const f = this.activeFurnace;
      const sig = `${f.input?.id ?? 0}:${f.input?.count ?? 0}|${f.fuel?.id ?? 0}:${f.fuel?.count ?? 0}|${f.output?.id ?? 0}:${f.output?.count ?? 0}`;
      if (sig !== this.lastFurnaceSig) {
        this.lastFurnaceSig = sig;
        this.renderContainerScreen(player);
      }
      const flameFill = this.modalEl.querySelector('.flame-fill') as HTMLElement | null;
      const progFill = this.modalEl.querySelector('.progress-fill') as HTMLElement | null;
      if (flameFill) {
        flameFill.style.height = `${f.burnMax > 0 ? Math.round((f.burnTime / f.burnMax) * 100) : 0}%`;
      }
      if (progFill) {
        progFill.style.width = `${Math.round((f.cookTime / 200) * 100)}%`;
      }
    } else {
      this.lastFurnaceSig = '';
    }

    this.renderChatHistory();
  }

  updateF3(info: DebugInfo): void {
    if (!this.f3El) return;
    if (!this.showF3) {
      this.f3El.style.display = 'none';
      return;
    }
    const now = performance.now();
    if (now - this.lastF3UpdateAt < 100) return;
    this.lastF3UpdateAt = now;
    this.f3El.style.display = 'flex';
    const bDef = getBiomeDef(info.biomeId);
    const facing = {
      north: 'north (Towards negative Z)',
      east: 'east (Towards positive X)',
      south: 'south (Towards positive Z)',
      west: 'west (Towards negative X)',
    }[getMinecraftFacingDirection(info.yaw)];
    const deg = getMinecraftFacingDegrees(info.yaw);
    const bx = Math.floor(info.x);
    const by = Math.floor(info.y);
    const bz = Math.floor(info.z);
    const cx = bx >> 4;
    const cz = bz >> 4;
    const localX = bx & 15;
    const localY = by & 15;
    const localZ = bz & 15;
    const dayTick = Math.floor(((info.timeOfDay % 24000) + 24000) % 24000);
    const day = Math.floor(info.timeOfDay / 24000);

    const html = `
      <div>
        <div><span class="f3-line">MineClone 1.0 (WebGL2)</span></div>
        <div><span class="f3-line">${info.fps} fps | ${info.tps} tps | ${info.drawCalls} draw calls</span></div>
        <div><span class="f3-line">SubChunks: ${info.visibleSubChunks} | Chunks: ${info.loadedChunks} | Entities: ${info.entityCount}</span></div>
        <div><span class="f3-line">XYZ: ${info.x.toFixed(3)} / ${info.y.toFixed(5)} / ${info.z.toFixed(3)}</span></div>
        <div><span class="f3-line">Block: ${bx} ${by} ${bz} | Chunk: ${cx} ${by >> 4} ${cz} [${localX} ${localY} ${localZ}]</span></div>
        <div><span class="f3-line">Facing: ${facing} (${deg.toFixed(1)}° / ${((info.pitch * 180) / Math.PI).toFixed(1)}°)</span></div>
        <div><span class="f3-line">Biome: ${bDef.name} | Light: ${Math.max(info.skyLight, info.blockLight)} (${info.skyLight} sky, ${info.blockLight} block)</span></div>
        <div><span class="f3-line">Dim: ${info.dimension} | Weather: ${info.weather} | Time: ${dayTick} (Day ${day})</span></div>
      </div>
      <div style="text-align:right">
        <div><span class="f3-line">F3+G: Chunk Borders | T / /: Chat</span></div>
        ${
          info.targetName && info.targetPos
            ? `<div><span class="f3-line">Targeted Block: ${info.targetPos.join(', ')}</span></div>
               <div><span class="f3-line">${this.esc(info.targetName)}</span></div>`
            : ''
        }
      </div>
    `;
    if (html !== this.lastF3Html) {
      this.lastF3Html = html;
      this.f3El.innerHTML = html;
    }
  }

  private renderChatHistory(): void {
    if (!this.chatHistEl) return;
    const now = performance.now();
    const visible = this.mode === 'chat' ? this.chatMessages : this.chatMessages.filter((m) => m.expiresAt > now);
    const signature = visible.map((m) => m.text).join('\u0000');
    if (signature === this.lastChatSignature) return;
    this.lastChatSignature = signature;
    this.chatHistEl.innerHTML = visible.map((m) => `<div class="chat-msg">${this.esc(m.text)}</div>`).join('');
  }

  private esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

export function getBlockTargetDebugLabel(blockId: number, meta: number): string {
  const b = getBlockDef(blockId);
  return `${b.key} (id=${blockId}, meta=${meta})`;
}
