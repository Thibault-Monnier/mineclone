import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorldSaveBundle, WorldStorage } from '../src/storage/WorldStorage';

function stubIndexedDBOpenFailure(message: string): void {
  vi.stubGlobal('indexedDB', {
    open: () => {
      const request = {
        error: new Error(message) as DOMException,
        onerror: null as ((event: Event) => void) | null,
      } as unknown as IDBOpenDBRequest;
      queueMicrotask(() => request.onerror?.(new Event('error')));
      return request;
    },
  });
}

describe('WorldStorage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(['list', 'save', 'load', 'delete'])('rejects when opening IndexedDB fails (%s)', async (operation) => {
    const errorMessage = 'IndexedDB unavailable';
    stubIndexedDBOpenFailure(errorMessage);
    const storage = new WorldStorage();
    const bundle = {} as WorldSaveBundle;
    const result =
      operation === 'list'
        ? storage.listWorlds()
        : operation === 'save'
          ? storage.saveWorld(bundle)
          : operation === 'load'
            ? storage.loadWorld('world-id')
            : storage.deleteWorld('world-id');

    await expect(result).rejects.toThrow(errorMessage);
  });
});