import { DimensionId, SerializedChunk, chunkKey } from '../world/Chunk';
import { WorldType } from '../world/WorldGen';
import { Gamemode, SerializedPlayer } from '../engine/Player';
import type { SerializedWorldState } from '../engine/World';
import { WeatherType } from '../render/SkyRenderer';

export interface WorldMetadata {
  id: string;
  name: string;
  seed: string;
  worldType: WorldType;
  gamemode: Gamemode;
  createdAt: number;
  lastPlayed: number;
  timeOfDayTicks: number;
  weather: WeatherType;
  dimension: DimensionId;
}

export interface WorldSaveBundle {
  meta: WorldMetadata;
  player: SerializedPlayer;
  chunks: SerializedChunk[];
  worldState?: SerializedWorldState;
}

const DB_NAME = 'mineclone_saves_v1';
const DB_VERSION = 2;
const STORE_WORLDS = 'worlds';
const STORE_METADATA = 'worldMetadata';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WORLDS)) {
        db.createObjectStore(STORE_WORLDS, { keyPath: 'meta.id' });
      }
      if (!db.objectStoreNames.contains(STORE_METADATA)) {
        const metadataStore = db.createObjectStore(STORE_METADATA, { keyPath: 'id' });
        const worldStore = req.transaction?.objectStore(STORE_WORLDS);
        if (worldStore) {
          const cursorRequest = worldStore.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) return;
            const bundle = cursor.value as WorldSaveBundle;
            if (bundle.meta?.id) metadataStore.put(bundle.meta);
            cursor.continue();
          };
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error ?? new Error('Failed to open world storage.'));
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error('Opening world storage was blocked by another connection.'));
    };
  });
}

export class WorldStorage {
  async listWorlds(): Promise<WorldMetadata[]> {
    const db = await openDB();
    try {
      return await new Promise<WorldMetadata[]>((resolve, reject) => {
        const tx = db.transaction(STORE_METADATA, 'readonly');
        let list: WorldMetadata[] = [];
        const req = tx.objectStore(STORE_METADATA).getAll();
        req.onsuccess = () => {
          list = req.result as WorldMetadata[];
          list.sort((a, b) => b.lastPlayed - a.lastPlayed);
        };
        req.onerror = () => reject(req.error ?? new Error('Failed to list saved worlds.'));
        tx.oncomplete = () => resolve(list);
        tx.onerror = () => reject(tx.error ?? new Error('Failed to list saved worlds.'));
        tx.onabort = () => reject(tx.error ?? new Error('Listing saved worlds was aborted.'));
      });
    } finally {
      db.close();
    }
  }

  async saveWorld(bundle: WorldSaveBundle): Promise<void> {
    const db = await openDB();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_WORLDS, STORE_METADATA], 'readwrite');
        tx.objectStore(STORE_WORLDS).put(bundle);
        tx.objectStore(STORE_METADATA).put(bundle.meta);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to save world.'));
        tx.onabort = () => reject(tx.error ?? new Error('Saving world was aborted.'));
      });
    } finally {
      db.close();
    }
  }

  async loadWorld(id: string): Promise<WorldSaveBundle | null> {
    const db = await openDB();
    try {
      return await new Promise<WorldSaveBundle | null>((resolve, reject) => {
        const tx = db.transaction(STORE_WORLDS, 'readonly');
        const req = tx.objectStore(STORE_WORLDS).get(id);
        let bundle: WorldSaveBundle | null = null;
        req.onsuccess = () => {
          bundle = (req.result as WorldSaveBundle | undefined) ?? null;
        };
        req.onerror = () => reject(req.error ?? new Error('Failed to load world.'));
        tx.oncomplete = () => resolve(bundle);
        tx.onerror = () => reject(tx.error ?? new Error('Failed to load world.'));
        tx.onabort = () => reject(tx.error ?? new Error('Loading world was aborted.'));
      });
    } finally {
      db.close();
    }
  }

  async deleteWorld(id: string): Promise<void> {
    const db = await openDB();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_WORLDS, STORE_METADATA], 'readwrite');
        tx.objectStore(STORE_WORLDS).delete(id);
        tx.objectStore(STORE_METADATA).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to delete world.'));
        tx.onabort = () => reject(tx.error ?? new Error('Deleting world was aborted.'));
      });
    } finally {
      db.close();
    }
  }

  chunksToMap(chunks: SerializedChunk[]): Map<string, SerializedChunk> {
    const map = new Map<string, SerializedChunk>();
    for (const c of chunks) {
      const dim = c.dimension ?? 'overworld';
      map.set(`${dim}:${chunkKey(c.cx, c.cz)}`, c);
    }
    return map;
  }
}
