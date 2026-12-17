import { MaydanProjectSchema, type MaydanProject } from './projectSchema';

export interface MaydanProjectRepository {
  save(input: unknown): Promise<MaydanProject>;
  get(id: string): Promise<MaydanProject | null>;
  list(): Promise<MaydanProject[]>;
  delete(id: string): Promise<void>;
}

function cloneProject(project: MaydanProject): MaydanProject {
  if (typeof structuredClone === 'function') return structuredClone(project);
  return JSON.parse(JSON.stringify(project)) as MaydanProject;
}

export class MemoryMaydanProjectRepository implements MaydanProjectRepository {
  private readonly projects = new Map<string, MaydanProject>();

  async save(input: unknown): Promise<MaydanProject> {
    const project = MaydanProjectSchema.parse(input);
    this.projects.set(project.id, cloneProject(project));
    return cloneProject(project);
  }

  async get(id: string): Promise<MaydanProject | null> {
    const project = this.projects.get(id);
    return project ? cloneProject(project) : null;
  }

  async list(): Promise<MaydanProject[]> {
    return Array.from(this.projects.values())
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
      .map(cloneProject);
  }

  async delete(id: string): Promise<void> {
    this.projects.delete(id);
  }
}

const DB_NAME = 'maydan_platform_projects';
const DB_VERSION = 1;
const PROJECT_STORE = 'projects';

let databasePromise: Promise<IDBDatabase> | null = null;

function openPlatformDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(
      new Error('[MAYDAN/PROJECT_DB_UNAVAILABLE] IndexedDB is not available in this runtime.')
    );
  }

  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(PROJECT_STORE)) {
          const store = database.createObjectStore(PROJECT_STORE, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };

      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };

      request.onerror = () => {
        databasePromise = null;
        reject(
          new Error(
            `[MAYDAN/PROJECT_DB_OPEN] ${request.error?.message ?? 'Could not open project storage.'}`
          )
        );
      };

      request.onblocked = () => {
        databasePromise = null;
        reject(
          new Error('[MAYDAN/PROJECT_DB_BLOCKED] Close other MAYDAN tabs to finish the storage upgrade.')
        );
      };
    });
  }

  return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('[MAYDAN/PROJECT_DB_REQUEST] IndexedDB request failed.'));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('[MAYDAN/PROJECT_DB_TRANSACTION] Transaction failed.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('[MAYDAN/PROJECT_DB_ABORT] Transaction was aborted.'));
  });
}

/**
 * Independent IndexedDB database for canonical MAYDAN projects.
 *
 * It deliberately does not upgrade or rename any existing Factory, Reel,
 * HQ or Director storage database. Those stores remain untouched while
 * migration adapters are introduced.
 */
export class IndexedDbMaydanProjectRepository implements MaydanProjectRepository {
  async save(input: unknown): Promise<MaydanProject> {
    const project = MaydanProjectSchema.parse(input);
    const database = await openPlatformDatabase();
    const transaction = database.transaction(PROJECT_STORE, 'readwrite');
    const completed = transactionComplete(transaction);
    transaction.objectStore(PROJECT_STORE).put(project);
    await completed;
    return cloneProject(project);
  }

  async get(id: string): Promise<MaydanProject | null> {
    const database = await openPlatformDatabase();
    const transaction = database.transaction(PROJECT_STORE, 'readonly');
    const completed = transactionComplete(transaction);
    const result = await requestResult<MaydanProject | undefined>(
      transaction.objectStore(PROJECT_STORE).get(id)
    );
    await completed;
    return result === undefined ? null : cloneProject(MaydanProjectSchema.parse(result));
  }

  async list(): Promise<MaydanProject[]> {
    const database = await openPlatformDatabase();
    const transaction = database.transaction(PROJECT_STORE, 'readonly');
    const completed = transactionComplete(transaction);
    const result = await requestResult<MaydanProject[]>(
      transaction.objectStore(PROJECT_STORE).getAll()
    );
    await completed;
    return (result ?? [])
      .map((item) => MaydanProjectSchema.parse(item))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  }

  async delete(id: string): Promise<void> {
    const database = await openPlatformDatabase();
    const transaction = database.transaction(PROJECT_STORE, 'readwrite');
    const completed = transactionComplete(transaction);
    transaction.objectStore(PROJECT_STORE).delete(id);
    await completed;
  }
}

let defaultRepository: MaydanProjectRepository | null = null;

/** Returns a persistent browser repository, or an in-memory repository in SSR/test runtimes. */
export function getMaydanProjectRepository(): MaydanProjectRepository {
  if (!defaultRepository) {
    defaultRepository =
      typeof indexedDB === 'undefined'
        ? new MemoryMaydanProjectRepository()
        : new IndexedDbMaydanProjectRepository();
  }
  return defaultRepository;
}
