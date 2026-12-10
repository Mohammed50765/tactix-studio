import type { ReelProject } from '../schema/projectSchema';

const DB_NAME = 'tactix_studio_db';
const DB_VERSION = 1;

const STORE_PROJECTS = 'projects';
const STORE_AUDIO = 'audio_blobs';
const STORE_IMAGES = 'freeze_images';
const STORE_TTS_CACHE = 'tts_cache';

let dbPromise: Promise<IDBDatabase> | null = null;

// In-memory fallback for non-browser / Vitest environments
const memoryProjects = new Map<string, ReelProject>();
const memoryAudio = new Map<string, Blob>();
const memoryImages = new Map<string, Blob>();
const memoryTtsCache = new Map<string, Blob>();

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO);
      }
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        db.createObjectStore(STORE_IMAGES);
      }
      if (!db.objectStoreNames.contains(STORE_TTS_CACHE)) {
        db.createObjectStore(STORE_TTS_CACHE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(new Error('تعذر فتح قاعدة البيانات المحلية [DB/OPEN_ERROR]'));
  });
  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(new Error('فشل قراءة البيانات من التخزين المحلي [DB/READ_ERROR]'));
  });
}

async function idbPut<T>(storeName: string, value: T, key?: string): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = key !== undefined ? store.put(value, key) : store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => {
      const isQuota = req.error?.name === 'QuotaExceededError';
      reject(
        new Error(
          isQuota
            ? 'مساحة التخزين المحلي ممتلئة [DB/QUOTA_ERROR]'
            : 'فشل حفظ البيانات في التخزين المحلي [DB/WRITE_ERROR]'
        )
      );
    };
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(new Error('فشل جلب قائمة المشاريع [DB/READ_ERROR]'));
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(new Error('فشل حذف العنصر [DB/DELETE_ERROR]'));
  });
}

async function idbClear(storeName: string): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(new Error('فشل مسح الكاش المحلي [DB/CLEAR_ERROR]'));
  });
}

export async function saveProjectToDb(project: ReelProject): Promise<void> {
  if (!hasIndexedDB()) {
    memoryProjects.set(project.id, project);
    return;
  }
  await idbPut(STORE_PROJECTS, project);
}

export async function loadAllProjectsFromDb(): Promise<ReelProject[]> {
  if (!hasIndexedDB()) {
    return Array.from(memoryProjects.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  const all = await idbGetAll<ReelProject>(STORE_PROJECTS);
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteProjectFromDb(id: string): Promise<void> {
  if (!hasIndexedDB()) {
    memoryProjects.delete(id);
    return;
  }
  await idbDelete(STORE_PROJECTS, id);
}

export async function putAudioBlob(id: string, blob: Blob): Promise<void> {
  if (!hasIndexedDB()) {
    memoryAudio.set(id, blob);
    return;
  }
  await idbPut(STORE_AUDIO, blob, id);
}

export async function getAudioBlob(id: string): Promise<Blob | null> {
  if (!hasIndexedDB()) {
    return memoryAudio.get(id) ?? null;
  }
  return (await idbGet<Blob>(STORE_AUDIO, id)) ?? null;
}

export async function putFreezeImageBlob(id: string, blob: Blob): Promise<void> {
  if (!hasIndexedDB()) {
    memoryImages.set(id, blob);
    return;
  }
  await idbPut(STORE_IMAGES, blob, id);
}

export async function getFreezeImageBlob(id: string): Promise<Blob | null> {
  if (!hasIndexedDB()) {
    return memoryImages.get(id) ?? null;
  }
  return (await idbGet<Blob>(STORE_IMAGES, id)) ?? null;
}

export async function putCachedTtsBlob(hash: string, blob: Blob): Promise<void> {
  if (!hasIndexedDB()) {
    memoryTtsCache.set(hash, blob);
    return;
  }
  await idbPut(STORE_TTS_CACHE, blob, hash);
}

export async function getCachedTtsBlob(hash: string): Promise<Blob | null> {
  if (!hasIndexedDB()) {
    return memoryTtsCache.get(hash) ?? null;
  }
  return (await idbGet<Blob>(STORE_TTS_CACHE, hash)) ?? null;
}

export async function deleteAudioBlob(id: string): Promise<void> {
  memoryAudio.delete(id);
  if (!hasIndexedDB()) return;
  await idbDelete(STORE_AUDIO, id).catch(() => undefined);
}

export async function deleteAudioBlobs(ids: string[]): Promise<void> {
  for (const id of ids) {
    memoryAudio.delete(id);
  }
  if (!hasIndexedDB()) return;
  await Promise.all(ids.map((id) => idbDelete(STORE_AUDIO, id).catch(() => undefined)));
}

export async function clearTtsCacheStore(): Promise<void> {
  memoryTtsCache.clear();
  if (!hasIndexedDB()) return;
  await idbClear(STORE_TTS_CACHE).catch(() => undefined);
}
