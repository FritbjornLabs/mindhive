// MindHive Resilient IndexedDB Offline Storage & Local Video/Audio Media Store
import { AudioSource } from '../types';

const DB_NAME = 'MindHive_Offline_Vault_v2';
const STORE_NAME = 'memories';
const BLOB_STORE_NAME = 'media_blobs';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

export const initOfflineDb = (): Promise<IDBDatabase> => {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      console.warn('IndexedDB not supported on this platform, falling back to in-memory/localStorage.');
      return reject(new Error('IndexedDB not available'));
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BLOB_STORE_NAME)) {
        db.createObjectStore(BLOB_STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = (err) => {
      console.error('Failed to open MindHive Offline IndexedDB:', err);
      reject(request.error);
    };
  });

  return dbPromise;
};

/**
 * Save an AudioSource memory item and optionally its binary media blob (video, audio, snapshot) to IndexedDB
 */
export const saveOfflineMemory = async (memory: AudioSource, mediaBlob?: Blob): Promise<void> => {
  try {
    const db = await initOfflineDb();
    
    // Save metadata in memories store
    const tx = db.transaction([STORE_NAME, BLOB_STORE_NAME], 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const blobStore = tx.objectStore(BLOB_STORE_NAME);

    const memoryToSave = {
      ...memory,
      isOfflineSaved: true,
    };

    store.put(memoryToSave);

    if (mediaBlob) {
      blobStore.put({
        id: memory.id,
        blob: mediaBlob,
        mimeType: mediaBlob.type || memory.mimeType || 'video/webm',
        savedAt: new Date().toISOString(),
      });
    }

    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        console.warn('Transaction error while saving memory to IndexedDB:', tx.error);
        resolve(); // resolve gracefully so app never crashes
      };
      tx.onabort = () => resolve();
    });
  } catch (err) {
    console.warn('IndexedDB saveOfflineMemory error (fallback active):', err);
  }
};

/**
 * Retrieve all offline memories from IndexedDB and hydrate their live media blob URLs
 */
export const getAllOfflineMemories = async (): Promise<AudioSource[]> => {
  try {
    const db = await initOfflineDb();
    const tx = db.transaction([STORE_NAME, BLOB_STORE_NAME], 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const blobStore = tx.objectStore(BLOB_STORE_NAME);

    const memories: AudioSource[] = await new Promise((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });

    // Hydrate media blob URLs if blob exists in storage
    const hydratedMemories = await Promise.all(
      memories.map(async (mem) => {
        try {
          const blobRecord: any = await new Promise((resolve) => {
            const req = blobStore.get(mem.id);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
          });

          if (blobRecord && blobRecord.blob) {
            const liveBlobUrl = URL.createObjectURL(blobRecord.blob);
            return {
              ...mem,
              mediaUrl: liveBlobUrl,
              isOfflineSaved: true,
            };
          }
        } catch (e) {}
        return mem;
      })
    );

    return hydratedMemories;
  } catch (err) {
    console.warn('Failed to load from IndexedDB, returning empty:', err);
    return [];
  }
};

/**
 * Retrieve a specific media blob by memory ID
 */
export const getOfflineMediaBlob = async (id: string): Promise<Blob | null> => {
  try {
    const db = await initOfflineDb();
    const tx = db.transaction([BLOB_STORE_NAME], 'readonly');
    const blobStore = tx.objectStore(BLOB_STORE_NAME);

    const record: any = await new Promise((resolve) => {
      const req = blobStore.get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });

    if (record && record.blob) {
      return record.blob;
    }
    return null;
  } catch (err) {
    console.warn('Error fetching media blob from IndexedDB:', err);
    return null;
  }
};

/**
 * Update memory analysis results in IndexedDB
 */
export const updateOfflineMemoryAnalysis = async (
  id: string,
  updates: Partial<AudioSource>
): Promise<void> => {
  try {
    const db = await initOfflineDb();
    const tx = db.transaction([STORE_NAME], 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    const existing: AudioSource = await new Promise((resolve) => {
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null as any);
    });

    if (existing) {
      const updated = {
        ...existing,
        ...updates,
      };
      store.put(updated);
    }
  } catch (err) {
    console.warn('Error updating offline memory in IndexedDB:', err);
  }
};

/**
 * Delete a memory and its associated media blob from IndexedDB
 */
export const deleteOfflineMemory = async (id: string): Promise<void> => {
  try {
    const db = await initOfflineDb();
    const tx = db.transaction([STORE_NAME, BLOB_STORE_NAME], 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.objectStore(BLOB_STORE_NAME).delete(id);
  } catch (err) {
    console.warn('Error deleting offline memory from IndexedDB:', err);
  }
};
