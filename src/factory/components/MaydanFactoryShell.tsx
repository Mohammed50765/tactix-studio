import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { MaydanStudio } from '../../maydan6v6/MaydanStudio';
import {
  createAIProviderAdapter,
  loadStoredByokKeys,
  StoredByokKeys,
} from '../aiProvider';
import {
  createDefaultFactoryStore,
  exportIdeasToCsv,
  exportIdeasToMarkdown,
  FactoryStorageAdapter,
} from '../db';
import {
  createCustomIdeaRecord,
  generateDeterministicIdea,
  generateIdeaBatch,
  generateProductionPackage18,
  runTacticalRoulette,
} from '../ideaEngine';
import { evaluateIdeaScore } from '../scoringAndGates';
import { parseArabicScriptToStoryboard } from '../tacticalMoves';
import {
  AIProviderType,
  BatchCheckpoint,
  CognitiveFormat,
  DEFAULT_FACTORY_SETTINGS,
  EvidenceTier,
  FactoryBackupBundle,
  FactorySettings,
  IdeaRecord,
  PILLAR_LABELS,
  PerformanceLog,
  PillarId,
  PitchFormat,
  PlayerAssetRecord,
  ProductionPackage18,
  ProviderConnectionStatus,
  ReelLanguage,
  ScoringWeights,
} from '../types';
import { FactoryRendererView } from './FactoryRendererView';
import { IdeaBankView } from './IdeaBankView';
import { PerformanceView } from './PerformanceView';
import { PlayerBlueprintsView } from './PlayerBlueprintsView';
import { ProductionStudioView } from './ProductionStudioView';
import { SettingsModal } from './SettingsModal';

type WorkspaceTab = 'bank' | 'studio' | 'renderer' | 'players' | 'performance' | 'classic';

function buildNavTabs(lang: ReelLanguage): Array<{ id: WorkspaceTab; label: string }> {
  return [
    { id: 'bank', label: 'بنك الأفكار' },
    { id: 'studio', label: 'استوديو الإخراج' },
    { id: 'renderer', label: 'محرك الـ 3D' },
    { id: 'players', label: lang === 'en' ? '⭐ Player Blueprints' : '⭐ نجوم التكتيك' },
    { id: 'performance', label: 'ذاكرة الأداء' },
    { id: 'classic', label: 'حلقات MAYDAN' },
  ];
}

function getInitialTab(): WorkspaceTab {
  if (typeof window === 'undefined') return 'bank';
  const params = new URLSearchParams(window.location.search);
  if (params.has('preset')) return 'classic';
  return 'bank';
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildInitialConnectionStatus(provider: AIProviderType): ProviderConnectionStatus {
  if (provider === 'offline') {
    return {
      provider: 'offline',
      state: 'offline-ready',
      message: 'الوضع المحلي (100% Offline) نشط ويعمل داخل المتصفح للأبد دون أي API.',
      lastCheckedAt: Date.now(),
      ttsReady: false,
    };
  }
  return {
    provider,
    state: 'untested',
    message: 'لم يتم إجراء اختبار اتصال حقيقي بعد — اضغط «اختبار الاتصال الحقيقي».',
    lastCheckedAt: null,
    ttsReady: false,
  };
}

export const MaydanFactoryShell: React.FC = () => {
  const storeRef = useRef<FactoryStorageAdapter | null>(null);
  if (!storeRef.current) {
    storeRef.current = createDefaultFactoryStore();
  }
  const stopBatchRef = useRef(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(getInitialTab);
  const [reelLanguage, setReelLanguage] = useState<ReelLanguage>('ar');
  const [isHydrating, setIsHydrating] = useState(true);
  const [ideas, setIdeas] = useState<IdeaRecord[]>([]);
  const [performanceLogs, setPerformanceLogs] = useState<PerformanceLog[]>([]);
  const [playerAssets, setPlayerAssets] = useState<Record<string, PlayerAssetRecord>>({});
  const [settings, setSettings] = useState<FactorySettings>(DEFAULT_FACTORY_SETTINGS);
  const [checkpoint, setCheckpoint] = useState<BatchCheckpoint | null>(null);
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [isGeneratingBatch, setIsGeneratingBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ProviderConnectionStatus>(() =>
    buildInitialConnectionStatus('offline')
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [keysVersion, setKeysVersion] = useState(0);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const hydrateFromStore = useCallback(async () => {
    const store = storeRef.current!;
    try {
      const [loadedIdeas, loadedPerf, loadedSettings, loadedCheckpoint, loadedAssets] =
        await Promise.all([
          store.getAllIdeas(),
          store.getAllPerformance(),
          store.getSettings(),
          store.getBatchCheckpoint(),
          store.getAllPlayerAssets(),
        ]);
      setIdeas(loadedIdeas);
      setPerformanceLogs(loadedPerf);
      setSettings(loadedSettings);
      setCheckpoint(loadedCheckpoint);
      const assetMap: Record<string, PlayerAssetRecord> = {};
      for (const a of loadedAssets) {
        assetMap[a.playerId] = a;
      }
      setPlayerAssets(assetMap);
      setConnectionStatus(buildInitialConnectionStatus(loadedSettings.provider));
      if (loadedIdeas.length > 0) {
        setSelectedIdeaId((prev) =>
          prev && loadedIdeas.some((i) => i.id === prev) ? prev : loadedIdeas[0]!.id
        );
      }
    } finally {
      setIsHydrating(false);
    }
  }, []);

  useEffect(() => {
    void hydrateFromStore();
  }, [hydrateFromStore]);

  const selectedIdea = useMemo(
    () => ideas.find((i) => i.id === selectedIdeaId) ?? ideas[0] ?? null,
    [ideas, selectedIdeaId]
  );

  const aiAdapter = useMemo(() => {
    void keysVersion;
    return createAIProviderAdapter(settings.provider, loadStoredByokKeys());
  }, [settings.provider, keysVersion]);

  const calibratedFromAccountData = performanceLogs.length >= 2;

  const handleGenerateBatch = useCallback(
    async (requestedSize: 5 | 10 | 20 | 50, resume: boolean) => {
      if (isGeneratingBatch) return;
      const store = storeRef.current!;
      stopBatchRef.current = false;

      const isResumingPaused = Boolean(
        resume && checkpoint && checkpoint.paused && checkpoint.generatedCount < checkpoint.targetTotal
      );

      const remainingTarget = isResumingPaused
        ? Math.max(1, checkpoint!.targetTotal - checkpoint!.generatedCount)
        : requestedSize;

      const clampedBatchSize: 5 | 10 | 20 | 50 =
        remainingTarget <= 5
          ? 5
          : remainingTarget <= 10
            ? 10
            : remainingTarget <= 20
              ? 20
              : 50;

      const startCursor =
        isResumingPaused ? checkpoint!.cursorIndex : checkpoint?.cursorIndex ?? ideas.length;
      const alreadyDone = isResumingPaused ? checkpoint!.generatedCount : 0;
      const totalRequested = isResumingPaused ? checkpoint!.targetTotal : requestedSize;

      setIsGeneratingBatch(true);
      setBatchProgress({ done: alreadyDone, total: totalRequested });

      let latestCursor = startCursor;
      let latestDoneInBatch = 0;

      try {
        const result = await generateIdeaBatch({
          batchSize: clampedBatchSize,
          startCursor,
          existingIdeas: ideas,
          settings,
          calibratedFromAccountData,
          shouldStop: () =>
            stopBatchRef.current || alreadyDone + latestDoneInBatch >= totalRequested,
          onIdeaGenerated: async (idea, cursor, doneInBatch) => {
            latestCursor = cursor;
            latestDoneInBatch = doneInBatch;
            await store.putIdea(idea);

            const nextCp: BatchCheckpoint = {
              id: 'active-batch',
              targetTotal: totalRequested,
              generatedCount: alreadyDone + doneInBatch,
              batchSize: requestedSize,
              cursorIndex: cursor,
              paused: false,
              lastUpdatedAt: Date.now(),
            };
            await store.saveBatchCheckpoint(nextCp);
            setCheckpoint(nextCp);
            setIdeas((prev) => [idea, ...prev]);
            setBatchProgress({ done: alreadyDone + doneInBatch, total: totalRequested });

            // Yield briefly so UI renders live progress & Stop button responds immediately
            await new Promise((r) => window.setTimeout(r, 8));
          },
        });

        const totalDoneNow = alreadyDone + result.created.length;
        const wasPaused = stopBatchRef.current && totalDoneNow < totalRequested;
        const finalCp: BatchCheckpoint = {
          id: 'active-batch',
          targetTotal: totalRequested,
          generatedCount: totalDoneNow,
          batchSize: requestedSize,
          cursorIndex: result.nextCursor || latestCursor,
          paused: wasPaused,
          lastUpdatedAt: Date.now(),
        };
        await store.saveBatchCheckpoint(finalCp);
        setCheckpoint(finalCp);

        if (result.created.length > 0 && !selectedIdeaId) {
          setSelectedIdeaId(result.created[0]!.id);
        }
        showToast(
          wasPaused
            ? `تم الإيقاف المؤقت وحفظ ${result.created.length} فكرة في IndexedDB — يمكنك الاستكمال لاحقاً.`
            : `تم توليد وحفظ ${result.created.length} فكرة تكتيكية جديدة دون تكرار.`
        );
      } finally {
        setIsGeneratingBatch(false);
        setBatchProgress(null);
      }
    },
    [
      isGeneratingBatch,
      checkpoint,
      ideas,
      settings,
      calibratedFromAccountData,
      selectedIdeaId,
      showToast,
    ]
  );

  const handleStopBatch = useCallback(() => {
    stopBatchRef.current = true;
  }, []);

  const handleTacticalRoulette = useCallback(async () => {
    const store = storeRef.current!;
    const rouletteIdea = runTacticalRoulette({
      existingIdeas: ideas,
      settings,
      calibratedFromAccountData,
    });
    await store.putIdea(rouletteIdea);
    setIdeas((prev) => [rouletteIdea, ...prev]);
    setSelectedIdeaId(rouletteIdea.id);
    setActiveTab('studio');
    showToast(`قرعة تكتيكية: تم توليد «${rouletteIdea.title}» وتجهيز حزمة الإنتاج الـ 18.`);
  }, [ideas, settings, calibratedFromAccountData, showToast]);

  const handleAddCustomIdea = useCallback(
    async (input: {
      title: string;
      pitchFormat: PitchFormat;
      pillar: PillarId;
      cognitiveFormat: CognitiveFormat;
      problemSummary: string;
      tacticalSolution: string;
      hookPreview: string;
      evidenceTier: EvidenceTier;
    }) => {
      const store = storeRef.current!;
      const created = createCustomIdeaRecord({
        ...input,
        existingIdeas: ideas,
        weights: settings.scoringWeights,
        calibratedFromAccountData,
      });
      await store.putIdea(created);
      setIdeas((prev) => [created, ...prev]);
      setSelectedIdeaId(created.id);
      if (!created.scoring.tacticalGate.passed) {
        showToast('بوابة الدقة التكتيكية أوقفت الفكرة تلقائياً: حالتها «يحتاج مراجعة تكتيكية».');
      } else if (created.duplicateCheck.status === 'مكررة') {
        showToast('كاشف التكرار رصد تشابهاً مرتفعاً مع فكرة سابقة في الأرشيف.');
      } else {
        showToast('تم تقييم الفكرة وحفظها في بنك الأفكار (IndexedDB).');
      }
    },
    [ideas, settings.scoringWeights, calibratedFromAccountData, showToast]
  );

  const handleUpdateIdea = useCallback(async (updated: IdeaRecord) => {
    const store = storeRef.current!;
    await store.putIdea(updated);
    setIdeas((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  const handleDeleteIdea = useCallback(
    async (id: string) => {
      const store = storeRef.current!;
      await store.deleteIdea(id);
      setIdeas((prev) => prev.filter((item) => item.id !== id));
      if (selectedIdeaId === id) {
        setSelectedIdeaId(null);
      }
    },
    [selectedIdeaId]
  );

  const ensureProductionAndNavigate = useCallback(
    async (idea: IdeaRecord, targetTab: 'studio' | 'renderer') => {
      const store = storeRef.current!;
      let target = idea;
      if (!idea.production) {
        const pkg = generateProductionPackage18(idea, settings);
        target = {
          ...idea,
          production: pkg,
          status:
            idea.status === 'فكرة جديدة' || idea.status === 'قيد التقييم'
              ? idea.scoring.tacticalGate.passed
                ? 'جاهز للإنتاج'
                : 'يحتاج مراجعة تكتيكية'
              : idea.status,
          updatedAt: Date.now(),
        };
        await store.putIdea(target);
        setIdeas((prev) => prev.map((item) => (item.id === target.id ? target : item)));
      }
      setSelectedIdeaId(target.id);
      setActiveTab(targetTab);
    },
    [settings]
  );

  const handleSaveProduction = useCallback(
    async (ideaId: string, production: ProductionPackage18) => {
      const store = storeRef.current!;
      const existing = ideas.find((i) => i.id === ideaId);
      if (!existing) return;
      const updated: IdeaRecord = {
        ...existing,
        production,
        hookPreview: production.selectedHook || existing.hookPreview,
        updatedAt: Date.now(),
      };
      await store.putIdea(updated);
      setIdeas((prev) => prev.map((item) => (item.id === ideaId ? updated : item)));
    },
    [ideas]
  );

  const handleRegenerateProduction = useCallback(
    async (idea: IdeaRecord) => {
      const pkg = generateProductionPackage18(idea, settings);
      await handleSaveProduction(idea.id, pkg);
      showToast('تمت إعادة بناء حزمة الإنتاج الـ 18 ومختبر الهوكات بنجاح.');
    },
    [settings, handleSaveProduction, showToast]
  );

  const handleEnhanceHookWithAI = useCallback(
    async (idea: IdeaRecord, language: ReelLanguage) => {
      const res = await aiAdapter.generateSemanticIdeaTwist(idea, language);
      return {
        enhancedHook: res.enhancedHook,
        semanticDuplicateNote: res.semanticDuplicateNote,
      };
    },
    [aiAdapter]
  );

  const handleCreateFromRawScript = useCallback(
    async (script: string, pitchFormat: PitchFormat) => {
      const store = storeRef.current!;
      const trimmed = script.trim();
      if (!trimmed) return;
      const lines = trimmed
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);
      const firstLine = lines[0] ?? 'فكرة تكتيكية من نص عربي';
      const lastLine = lines[lines.length - 1] ?? firstLine;

      const created = createCustomIdeaRecord({
        title: firstLine.slice(0, 62),
        pitchFormat,
        pillar: 'off_ball',
        cognitiveFormat: 'صدمة خطأ وحل',
        problemSummary: lines[1] ?? firstLine,
        tacticalSolution: lastLine,
        hookPreview: firstLine,
        evidenceTier: 'فرضية إبداعية تحتاج اختباراً',
        existingIdeas: ideas,
        weights: settings.scoringWeights,
        calibratedFromAccountData,
      });

      const parsed = parseArabicScriptToStoryboard(trimmed, pitchFormat);
      const basePkg = generateProductionPackage18(created, settings);
      const customPkg: ProductionPackage18 = {
        ...basePkg,
        selectedHook: parsed.scenes[0]?.voiceLine ?? firstLine,
        fullVoiceoverScript: trimmed,
        scenes: parsed.scenes,
        totalDurationSec: parsed.totalDurationSec,
        updatedAt: Date.now(),
      };

      const savedIdea: IdeaRecord = {
        ...created,
        production: customPkg,
        status: created.scoring.tacticalGate.passed ? 'جاهز للإنتاج' : 'يحتاج مراجعة تكتيكية',
      };

      await store.putIdea(savedIdea);
      setIdeas((prev) => [savedIdea, ...prev]);
      setSelectedIdeaId(savedIdea.id);
      setActiveTab('renderer');
      showToast(`تم تحويل السكربت العربي تلقائياً إلى ${parsed.scenes.length} مشاهد 3D متزامنة.`);
    },
    [ideas, settings, calibratedFromAccountData, showToast]
  );

  const handleAddPerformanceLog = useCallback(
    async (log: PerformanceLog) => {
      const store = storeRef.current!;
      await store.putPerformance(log);
      setPerformanceLogs((prev) => [log, ...prev]);
      if (log.ideaId) {
        const linked = ideas.find((i) => i.id === log.ideaId);
        if (linked && linked.status !== 'تم تحليل أدائه') {
          const updatedLinked: IdeaRecord = {
            ...linked,
            status: 'تم تحليل أدائه',
            updatedAt: Date.now(),
          };
          await store.putIdea(updatedLinked);
          setIdeas((prev) =>
            prev.map((item) => (item.id === updatedLinked.id ? updatedLinked : item))
          );
        }
      }
      showToast('تم حفظ بيانات الريل المنشور وتحديث متوسط أداء الحساب.');
    },
    [ideas, showToast]
  );

  const handleDeletePerformanceLog = useCallback(async (id: string) => {
    const store = storeRef.current!;
    await store.deletePerformance(id);
    setPerformanceLogs((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleApplyCalibratedWeights = useCallback(
    async (weights: ScoringWeights) => {
      const store = storeRef.current!;
      const nextSettings: FactorySettings = {
        ...settings,
        scoringWeights: weights,
        updatedAt: Date.now(),
      };
      await store.saveSettings(nextSettings);
      setSettings(nextSettings);

      // Re-score all existing ideas with the newly calibrated account weights
      const rescored = ideas.map((idea) => ({
        ...idea,
        scoring: evaluateIdeaScore({
          title: idea.title,
          pitchFormat: idea.pitchFormat,
          cognitiveFormat: idea.cognitiveFormat,
          problemSummary: idea.problemSummary,
          tacticalSolution: idea.tacticalSolution,
          hookPreview: idea.hookPreview,
          practicalBenefit: idea.demand.practicalBenefit,
          moveCount: idea.defaultMoves.length,
          duplicateCheck: idea.duplicateCheck,
          weights,
          calibratedFromAccountData: true,
        }),
        updatedAt: Date.now(),
      }));
      await store.putIdeasBulk(rescored);
      setIdeas(rescored);
      showToast('تمت معايرة أوزان محرك التقييم وإعادة حساب تقييمات البنك وفق بيانات حسابك.');
    },
    [settings, ideas, showToast]
  );

  const handleGenerateFromWinningPrinciple = useCallback(
    async (pillar: PillarId, format: CognitiveFormat) => {
      const store = storeRef.current!;
      const created: IdeaRecord[] = [];
      let workingArchive = [...ideas];
      let cursor = (checkpoint?.cursorIndex ?? ideas.length) + 17;
      let nextSerial = workingArchive.reduce((m, i) => Math.max(m, i.serialNumber), 0) + 1;

      for (let i = 0; i < 5; i++) {
        const idea = generateDeterministicIdea({
          cursor: cursor + i * 3,
          serialNumber: nextSerial + i,
          existingIdeas: workingArchive,
          settings,
          forcedPillar: pillar,
          forcedFormat: format,
          calibratedFromAccountData: true,
        });
        workingArchive = [idea, ...workingArchive];
        created.push(idea);
      }

      await store.putIdeasBulk(created);
      setIdeas((prev) => [...created, ...prev]);
      if (created[0]) setSelectedIdeaId(created[0].id);
      setActiveTab('bank');
      showToast(
        `تم توليد 5 أفكار جديدة وفق المبدأ الرابح (${PILLAR_LABELS[pillar]} · ${format}).`
      );
    },
    [ideas, checkpoint, settings, showToast]
  );

  const handleSaveSettings = useCallback(
    async (next: FactorySettings) => {
      const store = storeRef.current!;
      await store.saveSettings(next);
      setSettings(next);
      setKeysVersion((v) => v + 1);
      if (next.provider !== connectionStatus.provider) {
        setConnectionStatus(buildInitialConnectionStatus(next.provider));
      }
      showToast('تم حفظ الإعدادات في IndexedDB.');
    },
    [connectionStatus.provider, showToast]
  );

  const handleUpdatePartialSettings = useCallback(
    async (patch: Partial<FactorySettings>) => {
      const store = storeRef.current!;
      const next: FactorySettings = { ...settings, ...patch, updatedAt: Date.now() };
      await store.saveSettings(next);
      setSettings(next);
    },
    [settings]
  );

  const handleTestConnection = useCallback(
    async (provider: AIProviderType, keys: StoredByokKeys) => {
      const adapter = createAIProviderAdapter(provider, keys);
      const status = await adapter.testConnection();
      setConnectionStatus(status);
      setKeysVersion((v) => v + 1);
    },
    []
  );

  const handleSavePlayerAsset = useCallback(async (asset: PlayerAssetRecord) => {
    const store = storeRef.current!;
    await store.putPlayerAsset(asset);
    setPlayerAssets((prev) => ({ ...prev, [asset.playerId]: asset }));
  }, []);

  const handleDeletePlayerAsset = useCallback(
    async (playerId: string) => {
      const store = storeRef.current!;
      await store.deletePlayerAsset(playerId);
      setPlayerAssets((prev) => {
        const next = { ...prev };
        delete next[playerId];
        return next;
      });
      showToast('تمت إزالة الصورة المخزنة واستعادة شارة القميص التكتيكية.');
    },
    [showToast]
  );

  const handleGenerateStarReel = useCallback(
    async (starIdea: IdeaRecord, targetTab: 'renderer' | 'studio') => {
      const store = storeRef.current!;
      await store.putIdea(starIdea);
      setIdeas((prev) => [starIdea, ...prev]);
      setSelectedIdeaId(starIdea.id);
      setActiveTab(targetTab);
      showToast(
        reelLanguage === 'en'
          ? `Star Reel ready: ${starIdea.en?.title ?? starIdea.title}`
          : `تم تجهيز ريل النجم وحفظه: ${starIdea.title}`
      );
    },
    [reelLanguage, showToast]
  );

  const handleExportJson = useCallback(async () => {
    const store = storeRef.current!;
    const bundle = await store.exportFullBundle();
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `maydan-reel-factory-backup-${dateStamp}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json;charset=utf-8'
    );
    const assetCount = bundle.playerAssets?.length ?? 0;
    showToast(
      `تم تصدير النسخة الكاملة JSON (${bundle.ideas.length} فكرة · ${assetCount} صورة نجم).`
    );
  }, [showToast]);

  const handleExportCsv = useCallback(() => {
    const csv = exportIdeasToCsv(ideas);
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `maydan-ideas-${dateStamp}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    showToast(`تم تصدير جدول الأفكار CSV (${ideas.length} صف).`);
  }, [ideas, showToast]);

  const handleExportMarkdown = useCallback(() => {
    const md = exportIdeasToMarkdown(ideas, performanceLogs);
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      `maydan-ideas-archive-${dateStamp}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
    showToast('تم تصدير أرشيف Markdown بنجاح.');
  }, [ideas, performanceLogs, showToast]);

  const handleImportJson = useCallback(
    async (bundle: FactoryBackupBundle, mode: 'merge' | 'replace') => {
      const store = storeRef.current!;
      const res = await store.importFullBundle(bundle, mode);
      await hydrateFromStore();
      showToast(
        `تم استيراد ${res.importedIdeas} فكرة و ${res.importedPerformance} سجل أداء و ${res.importedPlayerAssets} صورة نجم بنجاح.`
      );
    },
    [hydrateFromStore, showToast]
  );

  const navTabs = useMemo(() => buildNavTabs(reelLanguage), [reelLanguage]);

  return (
    <div dir="rtl" className="min-h-screen bg-[#080A0D] text-[#F3F3EE] flex flex-col">
      {/* Compact 3-Zone Top Bar (strictly <= 15% mobile viewport height) */}
      <header className="sticky top-0 z-40 bg-[#0B0E13]/95 backdrop-blur border-b border-[#1D222B]">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 h-12 sm:h-14 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('bank')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 text-right group"
          >
            <span className="text-base sm:text-lg font-black tracking-tight text-[#D4AF37]">
              MAYDAN
            </span>
            <span className="hidden md:inline text-[11px] font-medium text-[#8B93A1]">
              محرك الريلز الكروية
            </span>
          </button>

          {/* Zone 2: Primary Desktop Navigation */}
          <nav
            aria-label="مساحات عمل MAYDAN"
            className="hidden md:flex items-center gap-1 lg:gap-2 overflow-x-auto"
          >
            {navTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`nav-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#D4AF37]/15 text-[#F3D878] border border-[#D4AF37]/35'
                      : 'text-[#9CA3AF] hover:text-[#F3F3EE] hover:bg-[#141922] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Settings/Backup Action */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-[#141922] hover:bg-[#1C2330] border border-[#28303E] text-xs font-bold text-[#F3F3EE] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>الإعدادات والنسخ</span>
          </button>
        </div>

        {/* Mobile Compact Horizontal Nav Strip (single 38px row -> total header 86px < 11% of 844px) */}
        <nav
          aria-label="مساحات عمل MAYDAN للجوال"
          className="md:hidden border-t border-[#181D26] px-2 py-1.5 flex items-center gap-1 overflow-x-auto"
        >
          {navTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`mobile-nav-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#D4AF37]/15 text-[#F3D878] border border-[#D4AF37]/35'
                    : 'text-[#9CA3AF] hover:text-[#F3F3EE] border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Transient Non-Blocking Toast Notice */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 bg-[#141922] border border-[#D4AF37]/45 text-[#F3F3EE] text-xs font-medium px-4 py-2.5 rounded-lg shadow-xl"
        >
          {toastMsg}
        </div>
      )}

      {/* Main Workspace */}
      {activeTab === 'classic' ? (
        <div className="flex-1">
          <MaydanStudio />
        </div>
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 sm:py-6">
          {isHydrating ? (
            <div className="bg-[#0F131A] border border-[#1E242E] rounded-xl p-10 text-center text-sm text-[#9CA3AF]">
              جاري تحميل قاعدة بيانات MAYDAN المحلية (IndexedDB)...
            </div>
          ) : activeTab === 'bank' ? (
            <IdeaBankView
              ideas={ideas}
              checkpoint={checkpoint}
              isGeneratingBatch={isGeneratingBatch}
              batchProgress={batchProgress}
              onGenerateBatch={(size, resume) => void handleGenerateBatch(size, resume)}
              onStopBatch={handleStopBatch}
              onTacticalRoulette={() => void handleTacticalRoulette()}
              onAddCustomIdea={(input) => void handleAddCustomIdea(input)}
              onUpdateIdea={(idea) => void handleUpdateIdea(idea)}
              onDeleteIdea={(id) => void handleDeleteIdea(id)}
              onOpenInStudio={(idea) => void ensureProductionAndNavigate(idea, 'studio')}
              onOpenInRenderer={(idea) => void ensureProductionAndNavigate(idea, 'renderer')}
            />
          ) : activeTab === 'studio' ? (
            <ProductionStudioView
              selectedIdea={selectedIdea}
              ideas={ideas}
              reelLanguage={reelLanguage}
              onChangeReelLanguage={setReelLanguage}
              onSelectIdea={(idea) => void ensureProductionAndNavigate(idea, 'studio')}
              onSaveProduction={(ideaId, prod) => void handleSaveProduction(ideaId, prod)}
              onRegenerateProduction={(idea) => void handleRegenerateProduction(idea)}
              onSendToRenderer={(idea) => void ensureProductionAndNavigate(idea, 'renderer')}
              onEnhanceHookWithAI={handleEnhanceHookWithAI}
            />
          ) : activeTab === 'renderer' ? (
            <FactoryRendererView
              idea={selectedIdea}
              settings={settings}
              aiAdapter={aiAdapter}
              reelLanguage={reelLanguage}
              playerAssets={playerAssets}
              onChangeReelLanguage={setReelLanguage}
              onUpdateSettings={(patch) => void handleUpdatePartialSettings(patch)}
              onSaveProduction={(ideaId, prod) => void handleSaveProduction(ideaId, prod)}
              onCreateFromRawScript={(script, fmt) => void handleCreateFromRawScript(script, fmt)}
            />
          ) : activeTab === 'players' ? (
            <PlayerBlueprintsView
              ideas={ideas}
              settings={settings}
              reelLanguage={reelLanguage}
              playerAssets={playerAssets}
              onChangeReelLanguage={setReelLanguage}
              onSavePlayerAsset={handleSavePlayerAsset}
              onDeletePlayerAsset={handleDeletePlayerAsset}
              onGenerateStarReel={handleGenerateStarReel}
              onNotify={showToast}
            />
          ) : (
            <PerformanceView
              logs={performanceLogs}
              ideas={ideas}
              onAddLog={(log) => void handleAddPerformanceLog(log)}
              onDeleteLog={(id) => void handleDeletePerformanceLog(id)}
              onApplyCalibratedWeights={(weights) => void handleApplyCalibratedWeights(weights)}
              onGenerateFromWinningPrinciple={(pillar, format) =>
                void handleGenerateFromWinningPrinciple(pillar, format)
              }
            />
          )}
        </main>
      )}

      {/* Settings, Dual-Mode BYOK & Portability Modal */}
      {settingsOpen && (
        <SettingsModal
          open={settingsOpen}
          settings={settings}
          connectionStatus={connectionStatus}
          onClose={() => setSettingsOpen(false)}
          onSaveSettings={(next) => void handleSaveSettings(next)}
          onTestConnection={handleTestConnection}
          onExportJson={() => void handleExportJson()}
          onExportCsv={handleExportCsv}
          onExportMarkdown={handleExportMarkdown}
          onImportJson={handleImportJson}
        />
      )}
    </div>
  );
};
