import { BUILTIN_BRAND_PACKS } from './brandPacks';
import {
  BatchCheckpoint,
  BrandPack,
  DEFAULT_FACTORY_SETTINGS,
  FactoryBackupBundle,
  FactorySettings,
  IdeaRecord,
  PILLAR_LABELS,
  PerformanceLog,
  PlayerAssetRecord,
} from './types';

const DB_NAME = 'MaydanReelFactoryDB';
const DB_VERSION = 2;
const STORE_IDEAS = 'ideas';
const STORE_PERFORMANCE = 'performance';
const STORE_META = 'meta';
const STORE_PLAYER_ASSETS = 'player_assets';
const META_BRAND_PACKS_KEY = 'brand-packs';

export interface FactoryStorageAdapter {
  getAllIdeas(): Promise<IdeaRecord[]>;
  putIdea(idea: IdeaRecord): Promise<void>;
  putIdeasBulk(ideas: IdeaRecord[]): Promise<void>;
  deleteIdea(id: string): Promise<void>;
  clearIdeas(): Promise<void>;

  getAllPerformance(): Promise<PerformanceLog[]>;
  putPerformance(log: PerformanceLog): Promise<void>;
  deletePerformance(id: string): Promise<void>;

  getAllPlayerAssets(): Promise<PlayerAssetRecord[]>;
  putPlayerAsset(asset: PlayerAssetRecord): Promise<void>;
  deletePlayerAsset(playerId: string): Promise<void>;

  getBrandPacks(): Promise<BrandPack[]>;
  saveBrandPacks(packs: BrandPack[]): Promise<void>;

  getSettings(): Promise<FactorySettings>;
  saveSettings(settings: FactorySettings): Promise<void>;

  getBatchCheckpoint(): Promise<BatchCheckpoint | null>;
  saveBatchCheckpoint(checkpoint: BatchCheckpoint | null): Promise<void>;

  exportFullBundle(): Promise<FactoryBackupBundle>;
  importFullBundle(bundle: FactoryBackupBundle, mode?: 'replace' | 'merge'): Promise<{
    importedIdeas: number;
    importedPerformance: number;
    importedPlayerAssets: number;
  }>;
}

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this runtime.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_IDEAS)) {
        const ideaStore = db.createObjectStore(STORE_IDEAS, { keyPath: 'id' });
        ideaStore.createIndex('createdAt', 'createdAt', { unique: false });
        ideaStore.createIndex('pillar', 'pillar', { unique: false });
        ideaStore.createIndex('pitchFormat', 'pitchFormat', { unique: false });
        ideaStore.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PERFORMANCE)) {
        const perfStore = db.createObjectStore(STORE_PERFORMANCE, { keyPath: 'id' });
        perfStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PLAYER_ASSETS)) {
        db.createObjectStore(STORE_PLAYER_ASSETS, { keyPath: 'playerId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

export class IndexedDbFactoryStore implements FactoryStorageAdapter {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = openIndexedDb();
    }
    return this.dbPromise;
  }

  async getAllIdeas(): Promise<IdeaRecord[]> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_IDEAS, 'readonly');
    const items = await reqToPromise<IdeaRecord[]>(tx.objectStore(STORE_IDEAS).getAll());
    return items.sort((a, b) => b.createdAt - a.createdAt || b.serialNumber - a.serialNumber);
  }

  async putIdea(idea: IdeaRecord): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_IDEAS, 'readwrite');
    tx.objectStore(STORE_IDEAS).put(idea);
    await txDone(tx);
  }

  async putIdeasBulk(ideas: IdeaRecord[]): Promise<void> {
    if (ideas.length === 0) return;
    const db = await this.getDb();
    const tx = db.transaction(STORE_IDEAS, 'readwrite');
    const store = tx.objectStore(STORE_IDEAS);
    for (const idea of ideas) {
      store.put(idea);
    }
    await txDone(tx);
  }

  async deleteIdea(id: string): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_IDEAS, 'readwrite');
    tx.objectStore(STORE_IDEAS).delete(id);
    await txDone(tx);
  }

  async clearIdeas(): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_IDEAS, 'readwrite');
    tx.objectStore(STORE_IDEAS).clear();
    await txDone(tx);
  }

  async getAllPerformance(): Promise<PerformanceLog[]> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_PERFORMANCE, 'readonly');
    const logs = await reqToPromise<PerformanceLog[]>(tx.objectStore(STORE_PERFORMANCE).getAll());
    return logs.sort((a, b) => b.createdAt - a.createdAt);
  }

  async putPerformance(log: PerformanceLog): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_PERFORMANCE, 'readwrite');
    tx.objectStore(STORE_PERFORMANCE).put(log);
    await txDone(tx);
  }

  async deletePerformance(id: string): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_PERFORMANCE, 'readwrite');
    tx.objectStore(STORE_PERFORMANCE).delete(id);
    await txDone(tx);
  }

  async getAllPlayerAssets(): Promise<PlayerAssetRecord[]> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_PLAYER_ASSETS, 'readonly');
    const items = await reqToPromise<PlayerAssetRecord[]>(
      tx.objectStore(STORE_PLAYER_ASSETS).getAll()
    );
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async putPlayerAsset(asset: PlayerAssetRecord): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_PLAYER_ASSETS, 'readwrite');
    tx.objectStore(STORE_PLAYER_ASSETS).put(asset);
    await txDone(tx);
  }

  async deletePlayerAsset(playerId: string): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_PLAYER_ASSETS, 'readwrite');
    tx.objectStore(STORE_PLAYER_ASSETS).delete(playerId);
    await txDone(tx);
  }

  async getSettings(): Promise<FactorySettings> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const found = await reqToPromise<FactorySettings | undefined>(
      tx.objectStore(STORE_META).get('singleton')
    );
    if (!found) {
      return { ...DEFAULT_FACTORY_SETTINGS };
    }
    return {
      ...DEFAULT_FACTORY_SETTINGS,
      ...found,
      pillarDistribution: {
        ...DEFAULT_FACTORY_SETTINGS.pillarDistribution,
        ...(found.pillarDistribution ?? {}),
      },
      scoringWeights: {
        ...DEFAULT_FACTORY_SETTINGS.scoringWeights,
        ...(found.scoringWeights ?? {}),
      },
    };
  }

  async saveSettings(settings: FactorySettings): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ ...settings, id: 'singleton', updatedAt: Date.now() });
    await txDone(tx);
  }

  async getBatchCheckpoint(): Promise<BatchCheckpoint | null> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const found = await reqToPromise<BatchCheckpoint | undefined>(
      tx.objectStore(STORE_META).get('active-batch')
    );
    return found ?? null;
  }

  async saveBatchCheckpoint(checkpoint: BatchCheckpoint | null): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, 'readwrite');
    const store = tx.objectStore(STORE_META);
    if (checkpoint === null) {
      store.delete('active-batch');
    } else {
      store.put({ ...checkpoint, id: 'active-batch', lastUpdatedAt: Date.now() });
    }
    await txDone(tx);
  }

  async getBrandPacks(): Promise<BrandPack[]> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const found = await reqToPromise<{ id: string; packs?: BrandPack[] } | undefined>(
      tx.objectStore(STORE_META).get(META_BRAND_PACKS_KEY)
    );
    if (!found || !Array.isArray(found.packs) || found.packs.length === 0) {
      return BUILTIN_BRAND_PACKS.map((p) => ({ ...p }));
    }
    const merged = new Map<string, BrandPack>();
    for (const b of BUILTIN_BRAND_PACKS) {
      merged.set(b.id, { ...b });
    }
    for (const custom of found.packs) {
      if (custom && typeof custom.id === 'string') {
        merged.set(custom.id, { ...custom });
      }
    }
    return Array.from(merged.values());
  }

  async saveBrandPacks(packs: BrandPack[]): Promise<void> {
    const db = await this.getDb();
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({
      id: META_BRAND_PACKS_KEY,
      packs: packs.map((p) => ({ ...p })),
      updatedAt: Date.now(),
    });
    await txDone(tx);
  }

  async exportFullBundle(): Promise<FactoryBackupBundle> {
    const [ideas, performance, settings, checkpoint, playerAssets, brandPacks] = await Promise.all([
      this.getAllIdeas(),
      this.getAllPerformance(),
      this.getSettings(),
      this.getBatchCheckpoint(),
      this.getAllPlayerAssets(),
      this.getBrandPacks(),
    ]);
    return {
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      app: 'MAYDAN_FOOTBALL_REEL_ENGINE',
      ideas,
      performance,
      settings,
      checkpoint,
      playerAssets,
      brandPacks,
    };
  }

  async importFullBundle(
    bundle: FactoryBackupBundle,
    mode: 'replace' | 'merge' = 'merge'
  ): Promise<{ importedIdeas: number; importedPerformance: number; importedPlayerAssets: number }> {
    if (!bundle || !Array.isArray(bundle.ideas)) {
      throw new Error('ملف النسخة الاحتياطية غير صالح أو لا يحتوي على قائمة أفكار.');
    }
    const db = await this.getDb();
    const tx = db.transaction(
      [STORE_IDEAS, STORE_PERFORMANCE, STORE_META, STORE_PLAYER_ASSETS],
      'readwrite'
    );
    const ideaStore = tx.objectStore(STORE_IDEAS);
    const perfStore = tx.objectStore(STORE_PERFORMANCE);
    const metaStore = tx.objectStore(STORE_META);
    const assetStore = tx.objectStore(STORE_PLAYER_ASSETS);

    if (mode === 'replace') {
      ideaStore.clear();
      perfStore.clear();
      if (Array.isArray(bundle.playerAssets)) {
        assetStore.clear();
      }
    }

    for (const idea of bundle.ideas) {
      if (idea && typeof idea.id === 'string') {
        ideaStore.put(idea);
      }
    }
    const perfList = Array.isArray(bundle.performance) ? bundle.performance : [];
    for (const log of perfList) {
      if (log && typeof log.id === 'string') {
        perfStore.put(log);
      }
    }
    const assetList = Array.isArray(bundle.playerAssets) ? bundle.playerAssets : [];
    let importedPlayerAssets = 0;
    for (const asset of assetList) {
      if (
        asset &&
        typeof asset.playerId === 'string' &&
        typeof asset.dataUrl === 'string' &&
        asset.dataUrl.startsWith('data:image/')
      ) {
        assetStore.put(asset);
        importedPlayerAssets += 1;
      }
    }
    if (bundle.settings) {
      metaStore.put({ ...DEFAULT_FACTORY_SETTINGS, ...bundle.settings, id: 'singleton' });
    }
    if (bundle.checkpoint) {
      metaStore.put({ ...bundle.checkpoint, id: 'active-batch' });
    }
    if (Array.isArray(bundle.brandPacks) && bundle.brandPacks.length > 0) {
      metaStore.put({
        id: META_BRAND_PACKS_KEY,
        packs: bundle.brandPacks.filter((p) => p && typeof p.id === 'string'),
        updatedAt: Date.now(),
      });
    }
    await txDone(tx);
    return {
      importedIdeas: bundle.ideas.length,
      importedPerformance: perfList.length,
      importedPlayerAssets,
    };
  }
}

/**
 * In-Memory Storage Adapter for deterministic Node.js unit tests & non-IDB fallback.
 */
export class MemoryFactoryStore implements FactoryStorageAdapter {
  private ideas = new Map<string, IdeaRecord>();
  private performance = new Map<string, PerformanceLog>();
  private playerAssets = new Map<string, PlayerAssetRecord>();
  private brandPacks: BrandPack[] = BUILTIN_BRAND_PACKS.map((p) => structuredClone(p));
  private settings: FactorySettings = { ...DEFAULT_FACTORY_SETTINGS };
  private checkpoint: BatchCheckpoint | null = null;

  async getAllIdeas(): Promise<IdeaRecord[]> {
    return Array.from(this.ideas.values()).sort(
      (a, b) => b.createdAt - a.createdAt || b.serialNumber - a.serialNumber
    );
  }

  async putIdea(idea: IdeaRecord): Promise<void> {
    this.ideas.set(idea.id, structuredClone(idea));
  }

  async putIdeasBulk(ideas: IdeaRecord[]): Promise<void> {
    for (const idea of ideas) {
      this.ideas.set(idea.id, structuredClone(idea));
    }
  }

  async deleteIdea(id: string): Promise<void> {
    this.ideas.delete(id);
  }

  async clearIdeas(): Promise<void> {
    this.ideas.clear();
  }

  async getAllPerformance(): Promise<PerformanceLog[]> {
    return Array.from(this.performance.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  async putPerformance(log: PerformanceLog): Promise<void> {
    this.performance.set(log.id, structuredClone(log));
  }

  async deletePerformance(id: string): Promise<void> {
    this.performance.delete(id);
  }

  async getAllPlayerAssets(): Promise<PlayerAssetRecord[]> {
    return Array.from(this.playerAssets.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async putPlayerAsset(asset: PlayerAssetRecord): Promise<void> {
    this.playerAssets.set(asset.playerId, structuredClone(asset));
  }

  async deletePlayerAsset(playerId: string): Promise<void> {
    this.playerAssets.delete(playerId);
  }

  async getSettings(): Promise<FactorySettings> {
    return structuredClone(this.settings);
  }

  async saveSettings(settings: FactorySettings): Promise<void> {
    this.settings = structuredClone({ ...settings, id: 'singleton' });
  }

  async getBatchCheckpoint(): Promise<BatchCheckpoint | null> {
    return this.checkpoint ? structuredClone(this.checkpoint) : null;
  }

  async saveBatchCheckpoint(checkpoint: BatchCheckpoint | null): Promise<void> {
    this.checkpoint = checkpoint ? structuredClone(checkpoint) : null;
  }

  async getBrandPacks(): Promise<BrandPack[]> {
    return structuredClone(this.brandPacks);
  }

  async saveBrandPacks(packs: BrandPack[]): Promise<void> {
    const merged = new Map<string, BrandPack>();
    for (const b of BUILTIN_BRAND_PACKS) {
      merged.set(b.id, structuredClone(b));
    }
    for (const p of packs) {
      if (p && typeof p.id === 'string') {
        merged.set(p.id, structuredClone(p));
      }
    }
    this.brandPacks = Array.from(merged.values());
  }

  async exportFullBundle(): Promise<FactoryBackupBundle> {
    return {
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      app: 'MAYDAN_FOOTBALL_REEL_ENGINE',
      ideas: await this.getAllIdeas(),
      performance: await this.getAllPerformance(),
      settings: await this.getSettings(),
      checkpoint: await this.getBatchCheckpoint(),
      playerAssets: await this.getAllPlayerAssets(),
      brandPacks: await this.getBrandPacks(),
    };
  }

  async importFullBundle(
    bundle: FactoryBackupBundle,
    mode: 'replace' | 'merge' = 'merge'
  ): Promise<{ importedIdeas: number; importedPerformance: number; importedPlayerAssets: number }> {
    if (!bundle || !Array.isArray(bundle.ideas)) {
      throw new Error('Invalid backup bundle');
    }
    if (mode === 'replace') {
      this.ideas.clear();
      this.performance.clear();
      if (Array.isArray(bundle.playerAssets)) {
        this.playerAssets.clear();
      }
    }
    for (const idea of bundle.ideas) {
      this.ideas.set(idea.id, structuredClone(idea));
    }
    const perfList = Array.isArray(bundle.performance) ? bundle.performance : [];
    for (const log of perfList) {
      this.performance.set(log.id, structuredClone(log));
    }
    const assetList = Array.isArray(bundle.playerAssets) ? bundle.playerAssets : [];
    let importedPlayerAssets = 0;
    for (const asset of assetList) {
      if (
        asset &&
        typeof asset.playerId === 'string' &&
        typeof asset.dataUrl === 'string' &&
        asset.dataUrl.startsWith('data:image/')
      ) {
        this.playerAssets.set(asset.playerId, structuredClone(asset));
        importedPlayerAssets += 1;
      }
    }
    if (bundle.settings) {
      this.settings = structuredClone({ ...DEFAULT_FACTORY_SETTINGS, ...bundle.settings, id: 'singleton' });
    }
    this.checkpoint = bundle.checkpoint ? structuredClone(bundle.checkpoint) : null;
    if (Array.isArray(bundle.brandPacks) && bundle.brandPacks.length > 0) {
      await this.saveBrandPacks(bundle.brandPacks);
    }
    return {
      importedIdeas: bundle.ideas.length,
      importedPerformance: perfList.length,
      importedPlayerAssets,
    };
  }
}

export function createDefaultFactoryStore(): FactoryStorageAdapter {
  if (typeof indexedDB !== 'undefined') {
    return new IndexedDbFactoryStore();
  }
  return new MemoryFactoryStore();
}

function escapeCsvCell(value: string | number | boolean): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Exports all ideas into UTF-8 BOM CSV (Excel/Sheets Arabic compatible).
 */
export function exportIdeasToCsv(ideas: readonly IdeaRecord[]): string {
  const headers = [
    'ID',
    'الرقم',
    'العنوان',
    'الملعب',
    'العمود التكتيكي',
    'الصيغة المعرفية',
    'الهدف',
    'التقييم الداخلي (/100)',
    'بوابة الدقة التكتيكية',
    'حالة التكرار',
    'قوة الدليل',
    'الحالة',
    'مفضلة',
    'الهوك',
    'المشكلة',
    'الحل التكتيكي',
  ];
  const rows = ideas.map((idea) =>
    [
      idea.id,
      idea.serialNumber,
      idea.title,
      idea.pitchFormat,
      PILLAR_LABELS[idea.pillar],
      idea.cognitiveFormat,
      idea.goal,
      idea.scoring.total,
      idea.scoring.tacticalGate.passed ? 'ناجحة' : 'يحتاج مراجعة تكتيكية',
      idea.duplicateCheck.status,
      idea.demand.evidenceTier,
      idea.status,
      idea.favorite ? 'نعم' : 'لا',
      idea.hookPreview,
      idea.problemSummary,
      idea.tacticalSolution,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${headers.map(escapeCsvCell).join(',')}\n${rows.join('\n')}`;
}

/**
 * Exports all ideas & produced scripts into readable Markdown archive.
 */
export function exportIdeasToMarkdown(
  ideas: readonly IdeaRecord[],
  performance: readonly PerformanceLog[] = []
): string {
  const lines: string[] = [
    '# مكتبة أفكار MAYDAN Football Reel Engine',
    `> إجمالي الأفكار: **${ideas.length}** · سجلات الأداء: **${performance.length}**`,
    '',
  ];

  for (const idea of ideas) {
    lines.push(`## #${idea.serialNumber} — ${idea.title}`);
    lines.push(
      `- **الملعب:** ${idea.pitchFormat} | **العمود:** ${PILLAR_LABELS[idea.pillar]} | **الصيغة:** ${idea.cognitiveFormat}`
    );
    lines.push(
      `- **التقييم الداخلي:** ${idea.scoring.total}/100 | **الحالة:** ${idea.status} | **التكرار:** ${idea.duplicateCheck.status} | **الدليل:** ${idea.demand.evidenceTier}`
    );
    lines.push(`- **الهوك:** ${idea.hookPreview}`);
    lines.push(`- **المشكلة:** ${idea.problemSummary}`);
    lines.push(`- **الحل التكتيكي:** ${idea.tacticalSolution}`);
    if (idea.production) {
      lines.push('### السكربت الصوتي:');
      lines.push(idea.production.fullVoiceoverScript);
      lines.push(`- **قاعدة الحفظ:** ${idea.production.finalRevealAndSaveRule.ruleLine1} / ${idea.production.finalRevealAndSaveRule.ruleLine2}`);
      lines.push(`- **سؤال النقاش:** ${idea.production.debateQuestion5050}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
