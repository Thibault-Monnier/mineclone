import { describe, expect, it, vi } from 'vitest';
import { Game, getRenderInterpolationAlpha, normalizeGiveItemKey, rayAabbDistance } from '../src/Game';
import { getBlockIconKind } from '../src/ui/ItemIconRenderer';
import {
  clampTooltipPosition,
  completeChatCommand,
  getRecipeCraftLimit,
  getPlayerPreviewGaze,
  getMinecraftFacingDegrees,
  getMinecraftFacingDirection,
  isRecipeShortcutAllowed,
  loadGameOptions,
  saveGameOptions,
  UIManager,
} from '../src/ui/UIManager';

describe('game interaction helpers', () => {
  const box = { minX: -1, minY: -1, minZ: -1, maxX: 1, maxY: 1, maxZ: 1 };

  it('returns the closest ray entry into an AABB and respects range', () => {
    expect(rayAabbDistance({ x: -3, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, box, 5)).toBe(2);
    expect(rayAabbDistance({ x: -3, y: 2, z: 0 }, { x: 1, y: 0, z: 0 }, box, 5)).toBeNull();
    expect(rayAabbDistance({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, box, 5)).toBe(0);
    expect(rayAabbDistance({ x: -3, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, box, 1.5)).toBeNull();
  });

  it('accepts namespaced item keys for /give', () => {
    expect(normalizeGiveItemKey('minecraft:diamond_pickaxe')).toBe('diamond_pickaxe');
    expect(normalizeGiveItemKey(' Diamond_Pickaxe ')).toBe('diamond_pickaxe');
  });
});

describe('render interpolation', () => {
  it.each(['pause', 'options', 'death', 'chat'] as const)('uses the latest simulation position in %s mode', (mode) => {
    expect(getRenderInterpolationAlpha(mode, 0.025)).toBe(1);
  });

  it('interpolates normally while playing', () => {
    expect(getRenderInterpolationAlpha('playing', 0.025)).toBe(0.5);
  });
});

describe('block icon silhouettes', () => {
  it('classifies non-cube render shapes separately', () => {
    expect(getBlockIconKind(3)).toBe('stairs');
    expect(getBlockIconKind(4)).toBe('fence');
    expect(getBlockIconKind(6)).toBe('pane');
    expect(getBlockIconKind(7)).toBe('door');
    expect(getBlockIconKind(25)).toBe('fire');
  });
});

describe('UI helpers', () => {
  it('maps engine yaw to compass bearings and cardinal directions', () => {
    expect(getMinecraftFacingDegrees(0)).toBe(0);
    expect(getMinecraftFacingDegrees(Math.PI / 2)).toBe(270);
    expect(getMinecraftFacingDegrees(Math.PI)).toBe(180);
    expect(getMinecraftFacingDegrees(-Math.PI / 2)).toBe(90);
    expect(getMinecraftFacingDirection(0)).toBe('north');
    expect(getMinecraftFacingDirection(-Math.PI / 2)).toBe('east');
    expect(getMinecraftFacingDirection(Math.PI)).toBe('south');
    expect(getMinecraftFacingDirection(Math.PI / 2)).toBe('west');
  });

  it('aims the inventory character at the pointer and clamps gaze at the preview edges', () => {
    const preview = { left: 10, top: 20, width: 100, height: 80 };

    expect(getPlayerPreviewGaze(60, 60, preview)).toEqual({ x: 0, y: 0 });
    expect(getPlayerPreviewGaze(10, 20, preview)).toEqual({ x: -1, y: -1 });
    expect(getPlayerPreviewGaze(130, 120, preview)).toEqual({ x: 1, y: 1 });
  });

  it('completes unambiguous command prefixes', () => {
    expect(completeChatCommand('/hel')).toBe('/help ');
    expect(completeChatCommand('/g')).toBeNull();
    expect(completeChatCommand('give diamond')).toBeNull();
  });
  it('keeps recipe-repeat shortcuts out of unrelated containers and text fields', () => {
    expect(isRecipeShortcutAllowed('crafting_table', null)).toBe(true);
    expect(isRecipeShortcutAllowed('inventory', null)).toBe(true);
    expect(isRecipeShortcutAllowed('inventory', null, true)).toBe(false);
    expect(isRecipeShortcutAllowed('furnace', null)).toBe(false);
    expect(isRecipeShortcutAllowed('chest', null)).toBe(false);
    expect(isRecipeShortcutAllowed('inventory', 'INPUT')).toBe(false);
  });

  it('clamps tooltips to the viewport and flips them when near an edge', () => {
    expect(clampTooltipPosition(90, 78, 40, 20, 100, 80)).toEqual({ left: 46, top: 56 });
    expect(clampTooltipPosition(0, 0, 30, 18, 100, 80)).toEqual({ left: 14, top: 4 });
  });

  it('clears stale tooltip content when the tooltip is hidden', () => {
    const tooltipEl = { innerHTML: 'Previous item', style: { display: 'block' } } as unknown as HTMLElement;
    const ui = Object.assign(Object.create(UIManager.prototype) as UIManager, { tooltipEl });

    (ui as unknown as { updateTooltip: (item: null) => void }).updateTooltip(null);

    expect(tooltipEl.style.display).toBe('none');
    expect(tooltipEl.innerHTML).toBe('');
  });

  it('limits craft-all plans to one result stack', () => {
    expect(getRecipeCraftLimit(1, 1, 64)).toBe(1);
    expect(getRecipeCraftLimit(16, 1, 64)).toBe(16);
    expect(getRecipeCraftLimit(64, 4, 64)).toBe(16);
  });

  it('loads validated options and persists updates when storage is available', () => {
    let saved = '';
    const storage = {
      getItem: () => JSON.stringify({ fovDeg: 500, masterVolume: 0.25, sfxVolume: 2, clouds: false }),
      setItem: (_key: string, value: string) => {
        saved = value;
      },
    };

    const options = loadGameOptions(storage);
    expect(options.fovDeg).toBe(110);
    expect(options.masterVolume).toBe(0.25);
    expect(options.sfxVolume).toBe(1);
    expect(options.clouds).toBe(false);
    expect(options.musicVolume).toBe(0.35);
    expect(saveGameOptions(options, storage)).toBe(true);
    expect(JSON.parse(saved)).toEqual(options);
  });

  it('falls back to defaults when stored options are malformed or unavailable', () => {
    expect(loadGameOptions({ getItem: () => '{bad json', setItem: () => {} }).fovDeg).toBe(75);
    expect(loadGameOptions(null).sfxVolume).toBe(0.8);
    expect(saveGameOptions(loadGameOptions(null), { getItem: () => null, setItem: () => { throw new Error('blocked'); } })).toBe(false);
  });
});

describe('game Escape handling', () => {
  it('retries pointer lock from movement input if Escape resume is denied', () => {
    const listeners = new Map<string, Array<(event: Event) => void>>();
    const fakeWindow = {
      addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
        const handlers = listeners.get(type) ?? [];
        handlers.push(listener as (event: Event) => void);
        listeners.set(type, handlers);
      },
    } as unknown as Window;
    const fakeDocument = {
      activeElement: { tagName: 'BODY' },
      addEventListener: vi.fn(),
      pointerLockElement: null as Element | null,
      visibilityState: 'visible',
    };
    const uiRoot = { mode: 'pause' as string, isContainerOpen: () => false, showF3: false };
    const player = {};
    const setMode = vi.fn((mode: string) => {
      uiRoot.mode = mode;
    });
    const ui = Object.assign(uiRoot, { setMode });
    const requestPointerLock = vi.fn()
      .mockRejectedValueOnce(new Error('Pointer lock request denied'))
      .mockImplementation(() => {
        fakeDocument.pointerLockElement = canvas;
        return Promise.resolve();
      });
    const canvas = {
      addEventListener: vi.fn(),
      tabIndex: -1,
      focus: vi.fn(),
      requestPointerLock,
    } as unknown as HTMLCanvasElement;
    const game = Object.create(Game.prototype) as unknown as {
      bindEvents: () => void;
      canvas: HTMLCanvasElement;
      currentWorldMeta: null;
      keys: Set<string>;
      player: object;
      lastWTap: number;
      sprintLatch: boolean;
      sound: { unlock: () => void };
      ui: typeof uiRoot & { setMode: typeof setMode };
    };

    Object.assign(game, {
      canvas,
      currentWorldMeta: null,
      keys: new Set<string>(),
      lastWTap: 0,
      player,
      sprintLatch: false,
      sound: { unlock: vi.fn() },
      ui,
    });
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);

    try {
      game.bindEvents();
      const event = {
        code: 'Escape',
        key: 'Escape',
        preventDefault: vi.fn(),
      } as unknown as KeyboardEvent;
      for (const listener of listeners.get('keydown') ?? []) listener(event);

      expect(ui.mode).toBe('playing');
      expect(canvas.tabIndex).toBe(0);
      expect(canvas.focus).toHaveBeenCalledOnce();
      expect(requestPointerLock).toHaveBeenCalledOnce();
      expect(event.preventDefault).toHaveBeenCalledOnce();

      const movementEvent = {
        code: 'KeyW',
        key: 'w',
        repeat: false,
        preventDefault: vi.fn(),
      } as unknown as KeyboardEvent;
      for (const listener of listeners.get('keydown') ?? []) listener(movementEvent);

      expect(requestPointerLock).toHaveBeenCalledTimes(2);
      expect(fakeDocument.pointerLockElement).toBe(canvas);
      expect(game.keys.has('KeyW')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('closes chat when the browser focus has moved away from the chat input', () => {
    const listeners = new Map<string, Array<(event: Event) => void>>();
    const fakeWindow = {
      addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
        const handlers = listeners.get(type) ?? [];
        handlers.push(listener as (event: Event) => void);
        listeners.set(type, handlers);
      },
    } as unknown as Window;
    const fakeDocument = {
      activeElement: { tagName: 'BODY' },
      addEventListener: vi.fn(),
      pointerLockElement: null,
      visibilityState: 'visible',
    } as unknown as Document;
    const uiRoot = { mode: 'chat' as string, isContainerOpen: () => false, showF3: false };
    const player = {};
    const setMode = vi.fn((mode: string) => {
      uiRoot.mode = mode;
    });
    const ui = Object.assign(uiRoot, { setMode });
    const game = Object.create(Game.prototype) as unknown as {
      bindEvents: () => void;
      canvas: HTMLCanvasElement;
      currentWorldMeta: null;
      player: object;
      requestLock: () => void;
      sound: { unlock: () => void };
      ui: typeof uiRoot & { setMode: typeof setMode };
    };

    Object.assign(game, {
      canvas: { addEventListener: vi.fn() },
      currentWorldMeta: null,
      player,
      requestLock: vi.fn(),
      sound: { unlock: vi.fn() },
      ui,
    });
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', fakeDocument);

    try {
      game.bindEvents();
      const event = {
        code: 'Escape',
        key: 'Escape',
        preventDefault: vi.fn(),
      } as unknown as KeyboardEvent;
      for (const listener of listeners.get('keydown') ?? []) listener(event);

      expect(setMode).toHaveBeenCalledWith('playing', player);
      expect(game.ui.mode).toBe('playing');
      expect(game.requestLock).toHaveBeenCalledOnce();
      expect(event.preventDefault).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('HUD focus prompt', () => {
  it('does not show a click-to-lock-cursor notice', () => {
    const hudEl = {
      style: { display: 'block' },
      innerHTML: '',
      querySelector: vi.fn(() => null),
    } as unknown as HTMLElement;
    const ui = Object.create(UIManager.prototype) as unknown as UIManager;
    Object.assign(ui, {
      actionLabelText: '',
      actionLabelUntil: 0,
      chatMessages: [],
      hudEl,
      lastHudHtml: '',
      lastOverlayBackground: '',
      mode: 'playing',
      overlayEl: { style: { background: '' } },
      renderChatHistory: vi.fn(),
    });
    const player = {
      hurtTimer: 0,
      eyesInLava: false,
      eyesInWater: false,
      portalTimer: 0,
      fireTicks: 0,
      gamemode: 'creative',
      inventory: [],
      selectedHotbar: 0,
      xpProgress: 0,
    };

    ui.updateHUD(player as never);

    expect(hudEl.innerHTML).not.toContain('Click to lock cursor');
  });
});

describe('block targeting HUD', () => {
  it('does not show a persistent block popup while targeting a block', () => {
    const hudEl = {
      style: { display: 'block' },
      innerHTML: '',
      querySelector: vi.fn(() => null),
    } as unknown as HTMLElement;
    const ui = Object.create(UIManager.prototype) as unknown as UIManager;
    Object.assign(ui, {
      actionLabelText: '',
      actionLabelUntil: 0,
      chatMessages: [],
      hudEl,
      lastHudHtml: '',
      lastOverlayBackground: '',
      mode: 'playing',
      overlayEl: { style: { background: '' } },
      renderChatHistory: vi.fn(),
    });
    const player = {
      hurtTimer: 0,
      eyesInLava: false,
      eyesInWater: false,
      portalTimer: 0,
      fireTicks: 0,
      gamemode: 'creative',
      inventory: [],
      selectedHotbar: 0,
      xpProgress: 0,
    };

    ui.updateHUD(player as never, true, 1);

    expect(hudEl.innerHTML).not.toContain('class="target-feedback"');
    expect(hudEl.innerHTML).not.toContain('Stone');
    expect(hudEl.innerHTML).not.toContain('Left</kbd> Mine');
    expect(hudEl.innerHTML).not.toContain('Right</kbd> Use');
    expect(hudEl.innerHTML).not.toContain('Middle</kbd> Pick');

    ui.updateHUD(player as never, false, 1);

    expect(hudEl.innerHTML).not.toContain('class="target-feedback"');
  });
});

describe('HUD updates', () => {
  it('does not rewrite an unchanged item-label opacity', () => {
    let opacity = '';
    const setOpacity = vi.fn((value: string) => {
      opacity = value;
    });
    const labelStyle = Object.defineProperty({}, 'opacity', {
      get: () => opacity,
      set: setOpacity,
    });
    const hudEl = {
      style: { display: 'block' },
      innerHTML: '',
      querySelector: vi.fn(() => ({ style: labelStyle })),
    } as unknown as HTMLElement;
    const ui = Object.create(UIManager.prototype) as unknown as UIManager;
    Object.assign(ui, {
      actionLabelText: '',
      actionLabelUntil: 0,
      chatMessages: [],
      hudEl,
      lastHudHtml: '',
      lastOverlayBackground: '',
      mode: 'playing',
      overlayEl: { style: { background: '' } },
      renderChatHistory: vi.fn(),
    });
    const player = {
      hurtTimer: 0,
      eyesInLava: false,
      eyesInWater: false,
      portalTimer: 0,
      fireTicks: 0,
      gamemode: 'creative',
      inventory: [],
      selectedHotbar: 0,
      xpProgress: 0,
    };

    ui.updateHUD(player as never);
    ui.updateHUD(player as never);

    expect(setOpacity).toHaveBeenCalledOnce();
  });

  it('does not rewrite unchanged furnace progress styles', () => {
    const setHeight = vi.fn();
    const setWidth = vi.fn();
    const flameFill = {
      style: Object.defineProperty({}, 'height', { get: () => '30%', set: setHeight }),
    } as HTMLElement;
    const progressFill = {
      style: Object.defineProperty({}, 'width', { get: () => '10%', set: setWidth }),
    } as HTMLElement;
    const modalEl = {
      querySelector: (selector: string) => selector === '.flame-fill' ? flameFill : progressFill,
    } as unknown as HTMLElement;
    const hudEl = {
      style: { display: 'block' },
      innerHTML: '',
      querySelector: vi.fn(() => null),
    } as unknown as HTMLElement;
    const furnace = { input: null, fuel: null, output: null, burnMax: 100, burnTime: 30, cookTime: 20 };
    const ui = Object.create(UIManager.prototype) as unknown as UIManager;
    Object.assign(ui, {
      actionLabelText: '',
      actionLabelUntil: 0,
      activeFurnace: furnace,
      chatMessages: [],
      hudEl,
      lastFurnaceSig: '0:0|0:0|0:0',
      lastHudHtml: '',
      lastOverlayBackground: '',
      modalEl,
      mode: 'furnace',
      overlayEl: { style: { background: '' } },
      renderChatHistory: vi.fn(),
      renderContainerScreen: vi.fn(),
    });
    const player = {
      hurtTimer: 0,
      eyesInLava: false,
      eyesInWater: false,
      portalTimer: 0,
      fireTicks: 0,
      gamemode: 'creative',
      inventory: [],
      selectedHotbar: 0,
      xpProgress: 0,
    };

    ui.updateHUD(player as never);
    ui.updateHUD(player as never);

    expect(setHeight).not.toHaveBeenCalled();
    expect(setWidth).not.toHaveBeenCalled();
  });
});