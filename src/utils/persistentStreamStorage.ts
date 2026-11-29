// MindHive Persistent Stream Storage & Crash-Proof Recording Engine
// Writes recording chunks in real-time to persistent device storage (IndexedDB + OPFS Origin Private File System)
// Ensures zero footage is lost if the screen turns off, phone locks, user hits home, or the app is closed.

export interface StreamSessionMeta {
  sessionId: string;
  startedAt: string;
  updatedAt: string;
  mode: 'lite' | 'standard' | 'dual_split';
  mimeType: string;
  sourceTitle: string;
  chunkCount: number;
  totalBytes: number;
  isCompleted: boolean;
  isInterrupted?: boolean;
  telemetry?: any;
  durationSeconds?: number;
}

export interface StreamChunkRecord {
  id: string; // `${sessionId}_${chunkIndex}`
  sessionId: string;
  chunkIndex: number;
  blob: Blob;
  byteSize: number;
  timestamp: number;
}

const STREAM_DB_NAME = 'MindHive_Stream_Ledger_v1';
const SESSIONS_STORE = 'stream_sessions';
const CHUNKS_STORE = 'stream_chunks';
const DB_VERSION = 1;

let streamDbPromise: Promise<IDBDatabase> | null = null;
const opfsWritables = new Map<string, any>(); // Map<sessionId, FileSystemWritableFileStream>

/**
 * Initialize IndexedDB for real-time chunk persistence
 */
export const initStreamDb = (): Promise<IDBDatabase> => {
  if (streamDbPromise) return streamDbPromise;

  streamDbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB not supported'));
    }

    const request = indexedDB.open(STREAM_DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        db.createObjectStore(SESSIONS_STORE, { keyPath: 'sessionId' });
      }
      if (!db.objectStoreNames.contains(CHUNKS_STORE)) {
        const chunkStore = db.createObjectStore(CHUNKS_STORE, { keyPath: 'id' });
        chunkStore.createIndex('sessionId', 'sessionId', { unique: false });
        chunkStore.createIndex('chunkIndex', 'chunkIndex', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      console.error('Failed to open stream ledger IndexedDB:', request.error);
      reject(request.error);
    };
  });

  return streamDbPromise;
};

/**
 * Initialize an active persistent recording session
 */
export const startPersistentSession = async (options: {
  sessionId: string;
  mode: 'lite' | 'standard' | 'dual_split';
  mimeType: string;
  sourceTitle: string;
  telemetry?: any;
}): Promise<void> => {
  const { sessionId, mode, mimeType, sourceTitle, telemetry } = options;
  const now = new Date().toISOString();

  const meta: StreamSessionMeta = {
    sessionId,
    startedAt: now,
    updatedAt: now,
    mode,
    mimeType,
    sourceTitle,
    chunkCount: 0,
    totalBytes: 0,
    isCompleted: false,
    isInterrupted: false,
    telemetry,
    durationSeconds: 0,
  };

  try {
    const db = await initStreamDb();
    const tx = db.transaction([SESSIONS_STORE], 'readwrite');
    tx.objectStore(SESSIONS_STORE).put(meta);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Failed to register persistent session in IDB:', err);
  }

  // Also initialize OPFS (Origin Private File System) stream if supported
  try {
    if (typeof navigator !== 'undefined' && (navigator as any).storage?.getDirectory) {
      const rootDir = await (navigator as any).storage.getDirectory();
      const streamsDir = await rootDir.getDirectoryHandle('mindhive_active_streams', { create: true });
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const fileHandle = await streamsDir.getFileHandle(`${sessionId}.${ext}`, { create: true });
      const writable = await fileHandle.createWritable({ keepExistingData: false });
      opfsWritables.set(sessionId, writable);
    }
  } catch (e) {
    console.warn('OPFS initialization note (proceeding with IndexedDB storage):', e);
  }
};

/**
 * Append a chunk slice directly to persistent storage (IndexedDB + OPFS)
 * Invoked on every MediaRecorder.ondataavailable (e.g. every 1000ms)
 */
export const appendPersistentChunk = async (
  sessionId: string,
  chunkBlob: Blob,
  chunkIndex: number,
  currentDurationSecs = 0
): Promise<void> => {
  if (!chunkBlob || chunkBlob.size <= 0) return;

  const id = `${sessionId}_${chunkIndex.toString().padStart(6, '0')}`;
  const byteSize = chunkBlob.size;

  // 1. Write chunk into IndexedDB
  try {
    const db = await initStreamDb();
    const tx = db.transaction([CHUNKS_STORE, SESSIONS_STORE], 'readwrite');
    const chunkStore = tx.objectStore(CHUNKS_STORE);
    const sessionStore = tx.objectStore(SESSIONS_STORE);

    const chunkRecord: StreamChunkRecord = {
      id,
      sessionId,
      chunkIndex,
      blob: chunkBlob,
      byteSize,
      timestamp: Date.now(),
    };
    chunkStore.put(chunkRecord);

    // Update session metadata
    const sessionReq = sessionStore.get(sessionId);
    sessionReq.onsuccess = () => {
      const session: StreamSessionMeta = sessionReq.result;
      if (session) {
        session.chunkCount = (session.chunkCount || 0) + 1;
        session.totalBytes = (session.totalBytes || 0) + byteSize;
        session.updatedAt = new Date().toISOString();
        session.durationSeconds = currentDurationSecs;
        sessionStore.put(session);
      }
    };
  } catch (err) {
    console.warn('Error saving persistent chunk to IndexedDB:', err);
  }

  // 2. Stream chunk directly to OPFS file on disk
  const writable = opfsWritables.get(sessionId);
  if (writable) {
    try {
      await writable.write(chunkBlob);
    } catch (opfsErr) {
      console.warn('OPFS write note:', opfsErr);
    }
  }
};

/**
 * Complete and finalize an active session
 * Assembles all chunks into a final Blob and marks session complete
 */
export const finalizePersistentSession = async (
  sessionId: string,
  fallbackMimeType = 'video/webm'
): Promise<{ blob: Blob; meta: StreamSessionMeta } | null> => {
  try {
    // Close OPFS writable if open
    const writable = opfsWritables.get(sessionId);
    if (writable) {
      try {
        await writable.close();
      } catch (e) {}
      opfsWritables.delete(sessionId);
    }

    const db = await initStreamDb();

    // Retrieve session metadata
    const meta: StreamSessionMeta | null = await new Promise((resolve) => {
      const tx = db.transaction([SESSIONS_STORE], 'readonly');
      const req = tx.objectStore(SESSIONS_STORE).get(sessionId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });

    // Retrieve all chunks ordered by chunkIndex
    const chunks: Blob[] = await new Promise((resolve) => {
      const tx = db.transaction([CHUNKS_STORE], 'readonly');
      const store = tx.objectStore(CHUNKS_STORE);
      const index = store.index('sessionId');
      const req = index.getAll(sessionId);

      req.onsuccess = () => {
        const records: StreamChunkRecord[] = req.result || [];
        records.sort((a, b) => a.chunkIndex - b.chunkIndex);
        resolve(records.map((r) => r.blob));
      };
      req.onerror = () => resolve([]);
    });

    if (chunks.length === 0) {
      return null;
    }

    const finalMime = meta?.mimeType || fallbackMimeType;
    const finalBlob = new Blob(chunks, { type: finalMime });

    // Mark session as completed
    const writeTx = db.transaction([SESSIONS_STORE], 'readwrite');
    const sessStore = writeTx.objectStore(SESSIONS_STORE);
    if (meta) {
      meta.isCompleted = true;
      meta.totalBytes = finalBlob.size;
      meta.updatedAt = new Date().toISOString();
      sessStore.put(meta);
    }

    return { blob: finalBlob, meta: meta || {
      sessionId,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      mode: 'lite',
      mimeType: finalMime,
      sourceTitle: 'Recorded Session',
      chunkCount: chunks.length,
      totalBytes: finalBlob.size,
      isCompleted: true,
    } };
  } catch (err) {
    console.error('Error finalizing persistent session:', err);
    return null;
  }
};

/**
 * Check for any unfinished, interrupted, or unfinalized sessions
 * (e.g., phone locked, screen turned off, app was closed/reloaded while recording)
 */
export const getUnfinalizedSessions = async (): Promise<StreamSessionMeta[]> => {
  try {
    const db = await initStreamDb();
    const tx = db.transaction([SESSIONS_STORE], 'readonly');
    const store = tx.objectStore(SESSIONS_STORE);

    const allSessions: StreamSessionMeta[] = await new Promise((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });

    // Filter sessions that have chunks and were not properly completed
    return allSessions.filter((s) => !s.isCompleted && s.chunkCount > 0 && s.totalBytes > 0);
  } catch (err) {
    console.warn('Error checking unfinalized sessions:', err);
    return [];
  }
};

/**
 * Reconstruct an unfinalized or interrupted session into a playable video Blob
 */
export const recoverSessionAsBlob = async (sessionId: string): Promise<{ blob: Blob; meta: StreamSessionMeta } | null> => {
  try {
    const db = await initStreamDb();

    // Get metadata
    const meta: StreamSessionMeta | null = await new Promise((resolve) => {
      const tx = db.transaction([SESSIONS_STORE], 'readonly');
      const req = tx.objectStore(SESSIONS_STORE).get(sessionId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });

    // Get all chunks
    const chunks: Blob[] = await new Promise((resolve) => {
      const tx = db.transaction([CHUNKS_STORE], 'readonly');
      const store = tx.objectStore(CHUNKS_STORE);
      const index = store.index('sessionId');
      const req = index.getAll(sessionId);

      req.onsuccess = () => {
        const records: StreamChunkRecord[] = req.result || [];
        records.sort((a, b) => a.chunkIndex - b.chunkIndex);
        resolve(records.map((r) => r.blob));
      };
      req.onerror = () => resolve([]);
    });

    if (chunks.length === 0) return null;

    const mimeType = meta?.mimeType || 'video/webm';
    const blob = new Blob(chunks, { type: mimeType });

    return {
      blob,
      meta: meta || {
        sessionId,
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        mode: 'lite',
        mimeType,
        sourceTitle: 'Recovered Video',
        chunkCount: chunks.length,
        totalBytes: blob.size,
        isCompleted: true,
      },
    };
  } catch (err) {
    console.error('Failed to recover session as blob:', err);
    return null;
  }
};

/**
 * Clean up a session and all its chunks from IndexedDB (and OPFS)
 */
export const purgeSessionFromLedger = async (sessionId: string): Promise<void> => {
  try {
    const db = await initStreamDb();
    const tx = db.transaction([SESSIONS_STORE, CHUNKS_STORE], 'readwrite');
    const sessStore = tx.objectStore(SESSIONS_STORE);
    const chunkStore = tx.objectStore(CHUNKS_STORE);

    sessStore.delete(sessionId);

    // Delete all chunks for this session
    const index = chunkStore.index('sessionId');
    const req = index.getAllKeys(sessionId);
    req.onsuccess = () => {
      const keys = req.result || [];
      keys.forEach((k) => chunkStore.delete(k));
    };

    // Also close OPFS if open
    const writable = opfsWritables.get(sessionId);
    if (writable) {
      try {
        await writable.close();
      } catch (e) {}
      opfsWritables.delete(sessionId);
    }
  } catch (err) {
    console.warn('Error purging session from ledger:', err);
  }
};

/**
 * Setup lifecycle event protection for active recordings.
 * If the screen turns off, phone locks, or home button is tapped:
 * 1. Flushes current encoder buffer immediately (`requestData()`) to persistent storage.
 * 2. Checkpoints the session state.
 * 3. When foreground returns, re-evaluates recorder state.
 */
export const bindRecordingLifecycleProtection = (
  mediaRecorder: MediaRecorder | null,
  sessionId: string,
  onInterrupted?: () => void,
  onResumed?: () => void
): (() => void) => {
  if (typeof document === 'undefined') return () => {};

  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      // Screen was turned off, phone locked, or user pressed home/switched apps
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        try {
          // Immediately flush any in-memory buffer to ondataavailable
          mediaRecorder.requestData();
        } catch (e) {
          console.warn('Lifecycle requestData flush note:', e);
        }
      }
      if (onInterrupted) {
        onInterrupted();
      }
    } else if (document.visibilityState === 'visible') {
      // Returned to foreground
      if (onResumed) {
        onResumed();
      }
    }
  };

  const handlePageHide = () => {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      try {
        mediaRecorder.requestData();
      } catch (e) {}
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('beforeunload', handlePageHide);

  return () => {
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('beforeunload', handlePageHide);
  };
};
