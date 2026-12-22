import { describe, expect, it } from 'vitest';
import { normalizeGiveItemKey, rayAabbDistance } from '../src/Game';
import { getBlockIconKind } from '../src/ui/ItemIconRenderer';
import {
  clampTooltipPosition,
  completeChatCommand,
  getRecipeCraftLimit,
  getMinecraftFacingDegrees,
  getMinecraftFacingDirection,
  isRecipeShortcutAllowed,
  loadGameOptions,
  saveGameOptions,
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