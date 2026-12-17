import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Palette, SlidersHorizontal } from 'lucide-react';
import { MaydanStudio } from '../../maydan6v6/MaydanStudio';

const LazyHoloSimModule = lazy(() => import('../../holosim/HoloSimModule'));
const LazyHumanMotionWorkspace = lazy(
  () => import('../../humanMotionEngine/components/HumanMotionWorkspace')
);
import {
  createAIProviderAdapter,
  loadStoredByokKeys,
  StoredByokKeys,
} from '../aiProvider';
import { BUILTIN_BRAND_PACKS, resolveActiveBrandPack } from '../brandPacks';
import {
  createDefaultFactoryStore,
  exportIdeasToCsv,
  exportIdeasToMarkdown,
  FactoryStorageAdapter,
} from '../db';
import {
  createCustomIdeaRecord,
  generateDeterministicIdea,
  generateProductionPackage18,
} from '../ideaEngine';
import {
  buildVaultIdeaRecord,
  isLegacyRoboticIdea,
  ProVaultReelEntry,
  THIRD_MAN_MIRROR_35S_PRESET,
} from '../proVault30s';
import { evaluateIdeaScore } from '../scoringAndGates';
import { parseArabicScriptToStoryboard } from '../tacticalMoves';
import {
  AIProviderType,
  BatchCheckpoint,
  BrandPack,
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
import { BilingualToggle } from './BilingualToggle';
import { BrandPacksView } from './BrandPacksView';
import { FactoryRendererView } from './FactoryRendererView';
import { IdeaBankView } from './IdeaBankView';
import { PerformanceView } from './PerformanceView';
import { PlayerBlueprintsView } from './PlayerBlueprintsView';
import { ProductionStudioView } from './ProductionStudioView';
import { SettingsModal } from './SettingsModal';
import { MaydanHqWorkspace } from '../../hq/components/MaydanHqWorkspace';
import { convertHqProjectToFactoryIdea } from '../../hq/humanizerAndQa';
import { HqVideoProject } from '../../hq/types';
import { createMaydanProjectFromFactoryIdea, createMaydanProjectFromHqProject } from '../../core/project/adapters';
import { getMaydanProjectRepository } from '../../core/project/projectRepository';
import type { MaydanProject } from '../../core/project/projectSchema';
import type { TacticalSceneGraph } from '../../humanMotionEngine/director/sceneGraph';

type WorkspaceTab =
  | 'hq'
  | 'bank'
  | 'studio'
  | 'renderer'
  | 'brand_packs'
  | 'players'
  | 'performance'
  | 'classic'
  | 'holosim'
  | 'human_motion';

function buildNavTabs(lang: ReelLanguage): Array<{ id: WorkspaceTab; label: string }> {
  return [
    { id: 'bank', label: lang === 'en' ? 'Million-View Vault' : 'خزنة المليون' },
    { id: 'renderer', label: lang === 'en' ? 'One-Script 3D Studio' : 'المخرج الواحد 3D' },
    { id: 'players', label: lang === 'en' ? 'Player Blueprints' : 'نجوم التكتيك' },
    { id: 'studio', label: lang === 'en' ? 'Script Studio (18)' : 'استوديو الإخراج' },
    { id: 'brand_packs', label: lang === 'en' ? 'Brand Packs' : 'هويات العرض' },
    { id: 'performance', label: lang === 'en' ? 'Performance Memory' : 'ذاكرة الأداء' },
    { id: 'hq', label: lang === 'en' ? 'MAYDAN HQ' : 'MAYDAN HQ | مقر الشركة' },
    { id: 'holosim', label: 'HoloSim 3D' },
    { id: 'human_motion', label: lang === 'en' ? 'Human Motion 3D' : 'محرك الحركة البشرية 3D' },
    { id: 'classic', label: lang === 'en' ? 'Classic Episodes' : 'حلقات MAYDAN' },
  ];
}

function getInitialTab(): WorkspaceTab {
  if (typeof window === 'undefined') return 'bank';
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  if (tab === 'human_motion' || params.has('human_motion')) return 'human_motion';
  if (tab === 'holosim' || params.has('holosim')) return 'holosim';
  if (tab === 'studio') return 'studio';
  if (tab === 'renderer') return 'renderer';
  if (tab === 'hq') return 'hq';
  if (tab === 'classic' || params.has('preset')) return 'classic';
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
  const factoryMigrationStartedRef = useRef(false);
  if (!storeRef.current) {
    storeRef.current = createDefaultFactoryStore();
  }

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(getInitialTab);
  const [reelLanguage, setReelLanguage] = useState<ReelLanguage>('ar');
  const [isHydrating, setIsHydrating] = useState(true);
  const [ideas, setIdeas] = useState<IdeaRecord[]>([]);
  const [performanceLogs, setPerformanceLogs] = useState<PerformanceLog[]>([]);
  const [playerAssets, setPlayerAssets] = useState<Record<string, PlayerAssetRecord>>({});
  const [brandPacks, setBrandPacks] = useState<BrandPack[]>(BUILTIN_BRAND_PACKS);
  const [settings, setSettings] = useState<FactorySettings>(DEFAULT_FACTORY_SETTINGS);
  const [checkpoint, setCheckpoint] = useState<BatchCheckpoint | null>(null);
  const [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingDirectorScript, setPendingDirectorScript] = useState<{
    script: string;
    titleHint?: string;
    pitchFormat?: PitchFormat;
  } | null>(null);

  const [connectionStatus, setConnectionStatus] = useState<ProviderConnectionStatus>(() =>
    buildInitialConnectionStatus('offline')
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [keysVersion, setKeysVersion] = useState(0);
  const [autoPlayTrigger, setAutoPlayTrigger] = useState(0);
  const [pendingCanonicalSceneGraph, setPendingCanonicalSceneGraph] = useState<TacticalSceneGraph | null>(null);
  const [activeCanonicalProject, setActiveCanonicalProject] = useState<MaydanProject | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  const handleOpenCanonicalProjectIn3D = useCallback((project: MaydanProject) => {
    if (!project.sceneGraph) {
      showToast(reelLanguage === 'en' ? 'This project has no compiled 3D scene.' : 'هذا المشروع لا يحتوي على مشهد 3D جاهز.');
      return;
    }
    setPendingCanonicalSceneGraph(project.sceneGraph);
    setActiveCanonicalProject(project);
    setActiveTab('human_motion');
    showToast(reelLanguage === 'en' ? `Opening ${project.title} in Human Motion 3D.` : `جاري فتح «${project.title}» في محرك الحركة البشرية 3D.`);
  }, [reelLanguage, showToast]);

  const handleInitialCanonicalSceneLoaded = useCallback(() => {
    setPendingCanonicalSceneGraph(null);
  }, []);

  const handleCanonicalProjectUpdated = useCallback((project: MaydanProject) => {
    setActiveCanonicalProject(project);
  }, []);

  const handleCanonicalProjectDetached = useCallback(() => {
    setActiveCanonicalProject(null);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const hydrateFromStore = useCallback(async () => {
    const store = storeRef.current!;
    try {
      const [loadedIdeas, loadedPerf, loadedSettings, loadedCheckpoint, loadedAssets, loadedPacks] =
        await Promise.all([
          store.getAllIdeas(),
          store.getAllPerformance(),
          store.getSettings(),
          store.getBatchCheckpoint(),
          store.getAllPlayerAssets(),
          store.getBrandPacks(),
        ]);
      // Upgrade any previously cached 35s Mirror Trick preset to V3 (all 12 discs numbered 1-11 + natural Arabic role copy + zero AR REWIND)
      let migratedMirror = false;
      const hydratedIdeas = loadedIdeas.map((item) => {
        const isMirrorPreset =
          item.id.startsWith(THIRD_MAN_MIRROR_35S_PRESET.id) ||
          item.id.startsWith(`vault-${THIRD_MAN_MIRROR_35S_PRESET.id}`) ||
          item.title === THIRD_MAN_MIRROR_35S_PRESET.titleAr;
        const firstScene = item.production?.scenes?.[0];
        const secondScene = item.production?.scenes?.[1];
        const rewindScene = item.production?.scenes?.[4];
        const hasUpdatedMirrorV3 =
          firstScene?.tokenOverrides?.some((o) => o.id === 'LCB' && o.label === '6') &&
          firstScene?.tokenOverrides?.some((o) => o.id === 'CM' && o.label === '9') &&
          firstScene?.tokenOverrides?.some((o) => o.id === 'ST' && o.label === '10') &&
          firstScene?.tokenOverrides?.some((o) => o.id === 'O3' && o.label === '4') &&
          firstScene?.tokenOverrides?.some((o) => o.id === 'O4' && o.label === '5') &&
          firstScene?.tokenOverrides?.every((o) => /^[1-9]$|^1[01]$/.test(o.label ?? '')) &&
          firstScene?.actorTracks?.some(
            (t) => t.tokenId === 'CM' && Math.abs(t.from.x - 0.72) < 0.01 && Math.abs(t.from.y - 0.49) < 0.01
          ) &&
          !secondScene?.voiceLine?.includes('تسعة') &&
          !item.hookPreview.includes('6') &&
          !rewindScene?.turfBadges?.some((b) => /REWIND/i.test(b.textAr));
        if (isMirrorPreset && !hasUpdatedMirrorV3) {
          migratedMirror = true;
          const fresh = buildVaultIdeaRecord(THIRD_MAN_MIRROR_35S_PRESET, loadedIdeas, loadedSettings);
          return {
            ...fresh,
            id: item.id,
            serialNumber: item.serialNumber,
            createdAt: item.createdAt,
          };
        }
        return item;
      });
      if (migratedMirror) {
        void Promise.all(
          hydratedIdeas
            .filter(
              (item) =>
                item.id.startsWith(THIRD_MAN_MIRROR_35S_PRESET.id) ||
                item.id.startsWith(`vault-${THIRD_MAN_MIRROR_35S_PRESET.id}`) ||
                item.title === THIRD_MAN_MIRROR_35S_PRESET.titleAr
            )
            .map((item) => store.putIdea(item))
        );
      }
      setIdeas(hydratedIdeas);
      setPerformanceLogs(loadedPerf);
      setSettings(loadedSettings);
      setCheckpoint(loadedCheckpoint);
      const normalizedPacks = (loadedPacks.length > 0 ? loadedPacks : BUILTIN_BRAND_PACKS).map(
        (pack) =>
          pack.isBuiltIn && pack.handle.toLowerCase() === '@maydan.6v6'
            ? { ...pack, handle: '@Maydan.tactics' }
            : pack
      );
      setBrandPacks(normalizedPacks);
      if (loadedPacks.some((p) => p.isBuiltIn && p.handle.toLowerCase() === '@maydan.6v6')) {
        void store.saveBrandPacks(normalizedPacks);
      }
      const assetMap: Record<string, PlayerAssetRecord> = {};
      for (const a of loadedAssets) {
        assetMap[a.playerId] = a;
      }
      setPlayerAssets(assetMap);
      setConnectionStatus(buildInitialConnectionStatus(loadedSettings.provider));
      if (hydratedIdeas.length > 0) {
        setSelectedIdeaId((prev) =>
          prev && hydratedIdeas.some((i) => i.id === prev) ? prev : hydratedIdeas[0]!.id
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

  const activeBrandPack = useMemo(
    () => resolveActiveBrandPack(brandPacks, settings.activeBrandPackId),
    [brandPacks, settings.activeBrandPackId]
  );

  const aiAdapter = useMemo(() => {
    void keysVersion;
    return createAIProviderAdapter(settings.provider, loadStoredByokKeys());
  }, [settings.provider, keysVersion]);

  const calibratedFromAccountData = performanceLogs.length >= 2;

  const syncFactoryIdeaToCanonical = useCallback(
    async (idea: IdeaRecord) => {
      try {
        const canonical = createMaydanProjectFromFactoryIdea(idea, { language: reelLanguage });
        await getMaydanProjectRepository().save(canonical);
      } catch {
        showToast(
          reelLanguage === 'en'
            ? 'Factory save succeeded, but the unified MAYDAN project could not be synchronized.'
            : 'تم حفظ الفكرة في المصنع، لكن تعذرت مزامنتها مع سجل مشاريع MAYDAN الموحد.'
        );
      }
    },
    [reelLanguage, showToast]
  );

  // One-time import of the user's existing Factory library into the canonical
  // registry. The original Factory database remains the source of truth.
  useEffect(() => {
    if (isHydrating || ideas.length === 0 || factoryMigrationStartedRef.current) return;
    factoryMigrationStartedRef.current = true;
    void (async () => {
      let failedCount = 0;
      for (const idea of ideas) {
        try {
          const canonical = createMaydanProjectFromFactoryIdea(idea, { language: reelLanguage });
          await getMaydanProjectRepository().save(canonical);
        } catch {
          failedCount += 1;
        }
      }
      if (failedCount > 0) {
        showToast(
          reelLanguage === 'en'
            ? `Unified registry migration skipped ${failedCount} Factory item(s); the original library is unchanged.`
            : `تعذرت مزامنة ${failedCount} فكرة قديمة؛ مكتبة المصنع الأصلية لم تتغير.`
        );
      }
    })();
  }, [isHydrating, ideas, reelLanguage, showToast]);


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
      await syncFactoryIdeaToCanonical(created);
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
    [ideas, settings.scoringWeights, calibratedFromAccountData, showToast, syncFactoryIdeaToCanonical]
  );

  const handleUpdateIdea = useCallback(async (updated: IdeaRecord) => {
    const store = storeRef.current!;
    await store.putIdea(updated);
    await syncFactoryIdeaToCanonical(updated);
    setIdeas((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }, [syncFactoryIdeaToCanonical]);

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

  const handleLaunchVaultEpisode = useCallback(
    async (
      entry: ProVaultReelEntry,
      targetTab: 'renderer' | 'studio',
      autoPlay?: boolean
    ) => {
      const store = storeRef.current!;
      const vaultIdea = buildVaultIdeaRecord(entry, ideas, settings);
      await store.putIdea(vaultIdea);
      await syncFactoryIdeaToCanonical(vaultIdea);
      setIdeas((prev) => [vaultIdea, ...prev]);
      setSelectedIdeaId(vaultIdea.id);
      setActiveTab(targetTab);
      if (autoPlay && targetTab === 'renderer') {
        setAutoPlayTrigger((n) => n + 1);
      }
      showToast(
        reelLanguage === 'en'
          ? `Loaded Pro Vault episode: ${entry.seriesTagEn} — ${entry.titleEn}`
          : `تم فتح وتشغيل السيناريو: ${entry.titleAr}`
      );
    },
    [ideas, settings, reelLanguage, showToast, syncFactoryIdeaToCanonical]
  );

  const handlePurgeLegacyRoboticIdeas = useCallback(async () => {
    const store = storeRef.current!;
    const toRemove = ideas.filter(isLegacyRoboticIdea);
    if (toRemove.length === 0) {
      showToast('لا توجد أفكار آلية قديمة للحذف.');
      return;
    }
    await Promise.all(toRemove.map((item) => store.deleteIdea(item.id)));
    const removedIds = new Set(toRemove.map((i) => i.id));
    setIdeas((prev) => prev.filter((item) => !removedIds.has(item.id)));
    if (selectedIdeaId && removedIds.has(selectedIdeaId)) {
      setSelectedIdeaId(null);
    }
    showToast(
      `تم حذف ${toRemove.length} فكرة آلية قديمة بنجاح مع الاحتفاظ بكل حلقات الخزنة والنجوم والسكربتات الخاصة.`
    );
  }, [ideas, selectedIdeaId, showToast]);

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
        await syncFactoryIdeaToCanonical(target);
        setIdeas((prev) => prev.map((item) => (item.id === target.id ? target : item)));
      }
      setSelectedIdeaId(target.id);
      setActiveTab(targetTab);
    },
    [settings, syncFactoryIdeaToCanonical]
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
      await syncFactoryIdeaToCanonical(updated);
      setIdeas((prev) => prev.map((item) => (item.id === ideaId ? updated : item)));
    },
    [ideas, syncFactoryIdeaToCanonical]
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
      await syncFactoryIdeaToCanonical(savedIdea);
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

  const handleSaveBrandPacks = useCallback(async (packs: BrandPack[]) => {
    const store = storeRef.current!;
    await store.saveBrandPacks(packs);
    setBrandPacks(packs);
  }, []);

  const handleSelectActiveBrandPack = useCallback(
    (packId: string) => {
      void handleUpdatePartialSettings({ activeBrandPackId: packId });
    },
    [handleUpdatePartialSettings]
  );

  const handleCreateProductionFromDirector = useCallback(
    async (pkg: ProductionPackage18, pitchFormat: PitchFormat, titleHint?: string) => {
      const store = storeRef.current!;
      const created = createCustomIdeaRecord({
        title: titleHint?.trim() || pkg.title,
        pitchFormat,
        pillar: 'off_ball',
        cognitiveFormat: 'صدمة خطأ وحل',
        problemSummary: pkg.scenes[1]?.voiceLine || pkg.selectedHook,
        tacticalSolution: pkg.finalRevealAndSaveRule.ruleLine1 || pkg.scenes[2]?.voiceLine || pkg.title,
        hookPreview: pkg.selectedHook,
        evidenceTier: 'فرضية إبداعية تحتاج اختباراً',
        existingIdeas: ideas,
        weights: settings.scoringWeights,
        calibratedFromAccountData,
      });

      const savedIdea: IdeaRecord = {
        ...created,
        production: pkg,
        status: created.scoring.tacticalGate.passed ? 'جاهز للإنتاج' : 'يحتاج مراجعة تكتيكية',
      };

      await store.putIdea(savedIdea);
      setIdeas((prev) => [savedIdea, ...prev]);
      setSelectedIdeaId(savedIdea.id);
      setActiveTab('renderer');
      showToast(
        reelLanguage === 'en'
          ? `Director built ${pkg.scenes.length} synchronized 3D scenes.`
          : `تم بناء ${pkg.scenes.length} مشاهد 3D متزامنة من السكربت وحفظها.`
      );
    },
    [ideas, settings.scoringWeights, calibratedFromAccountData, reelLanguage, showToast, syncFactoryIdeaToCanonical]
  );

  const handleLaunchDirectorWithScript = useCallback(
    (script: string, titleHint?: string, pitchFormat?: PitchFormat) => {
      setPendingDirectorScript({ script, titleHint, pitchFormat });
      setActiveTab('renderer');
    },
    []
  );

  const handleClearPendingDirectorScript = useCallback(() => {
    setPendingDirectorScript(null);
  }, []);

  const handleGenerateReplyReelFromComment = useCallback(
    (comment: string, log: PerformanceLog) => {
      const cleanComment = comment.trim();
      const script = [
        `كثيرين كتبوا: "${cleanComment}" — خلينا نشرح الحقيقة على الملعب في 25 ثانية!`,
        `أغلب اللاعبين يظنون أن ${log.title} خطأ فردي، لكن الحقيقة إن زاوية التمركز هي التي تكشف المساحة.`,
        `الحل العملي بالملعب: افتح زاوية الاستلام قبل وصول الكرة وغطِّ العمق مباشرة.`,
        `احفظ القاعدة وشاركنا رأيك بالتعليقات: مع أم ضد هذا الحل؟`,
      ].join('\n');
      handleLaunchDirectorWithScript(
        script,
        `رد تكتيكي: ${cleanComment.slice(0, 48)}`,
        log.pitchFormat
      );
      showToast('تم تجهيز سكربت الرد على التعليق داخل المخرج الواحد 3D.');
    },
    [handleLaunchDirectorWithScript, showToast]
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
      await syncFactoryIdeaToCanonical(starIdea);
      setIdeas((prev) => [starIdea, ...prev]);
      setSelectedIdeaId(starIdea.id);
      setActiveTab(targetTab);
      showToast(
        reelLanguage === 'en'
          ? `Star Reel ready: ${starIdea.en?.title ?? starIdea.title}`
          : `تم تجهيز ريل النجم وحفظه: ${starIdea.title}`
      );
    },
    [reelLanguage, showToast, syncFactoryIdeaToCanonical]
  );

  const handleSendHqProjectTo3D = useCallback(
    async (project: HqVideoProject) => {
      const store = storeRef.current!;
      const converted = convertHqProjectToFactoryIdea(project, ideas, settings);
      await store.putIdea(converted);
      await syncFactoryIdeaToCanonical(converted);
      setIdeas((prev) => [converted, ...prev]);
      setSelectedIdeaId(converted.id);
      setActiveTab('renderer');

      let canonicalSaved = false;
      try {
        const canonicalProject = createMaydanProjectFromHqProject(project, {
          language: reelLanguage,
        });
        await getMaydanProjectRepository().save(canonicalProject);
        canonicalSaved = true;
      } catch {
        // Preserve the established HQ-to-Factory transfer even if the new
        // canonical store is unavailable; the source HQ project remains saved.
      }

      showToast(
        canonicalSaved
          ? reelLanguage === 'en'
            ? `Sent "${project.titleEn}" to the 3D workspace and linked its canonical MAYDAN project.`
            : `تم إرسال «${project.titleAr}» للاستوديو وربطه بمشروع MAYDAN الموحد.`
          : reelLanguage === 'en'
            ? `Sent "${project.titleEn}" to the 3D workspace; canonical sync will retry on the next save.`
            : `تم إرسال «${project.titleAr}» للاستوديو؛ تعذرت المزامنة الموحدة حالياً.`
      );
    },
    [ideas, settings, reelLanguage, showToast, syncFactoryIdeaToCanonical]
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
    <div dir="rtl" className="min-h-screen bg-[#090B0E] text-[#F4F5F7] flex flex-col">
      {/* Compact Obsidian Top Bar (strictly clean single row) */}
      <header className="sticky top-0 z-40 bg-[#090B0E]/95 backdrop-blur border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-5 h-13 flex items-center justify-between gap-2 lg:gap-4">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('renderer')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-right group"
          >
            <span className="text-base sm:text-lg font-black tracking-tight text-[#F5C518] font-en-display">
              MAYDAN
            </span>
            <span className="hidden sm:inline text-[11px] font-medium text-[#94A3B8]">
              {reelLanguage === 'en' ? 'Tactical Reels Studio' : 'استوديو الريلز التكتيكية'}
            </span>
          </button>

          {/* Zone 2: Active Brand Pack Quick Switcher + Language + Settings */}
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 bg-[#12161D] border border-white/[0.08] rounded-lg px-2.5 py-1">
              <Palette className="w-3.5 h-3.5 text-[#F5C518] shrink-0" />
              <select
                aria-label={reelLanguage === 'en' ? 'Active Brand Pack' : 'الهوية النشطة'}
                value={activeBrandPack.id}
                onChange={(e) => handleSelectActiveBrandPack(e.target.value)}
                className="bg-transparent text-[11px] font-bold text-[#F4F5F7] focus:outline-none max-w-[165px] truncate cursor-pointer"
              >
                {brandPacks.map((pack) => (
                  <option key={pack.id} value={pack.id} className="bg-[#12161D] text-[#F4F5F7]">
                    {pack.clientLabel} ({pack.handle})
                  </option>
                ))}
              </select>
            </div>

            <BilingualToggle value={reelLanguage} onChange={setReelLanguage} />

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[#12161D] hover:bg-[#191F29] border border-white/[0.08] text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#F5C518]" />
              <span className="hidden sm:inline">
                {reelLanguage === 'en' ? 'Settings & Backup' : 'الإعدادات والنسخ'}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Compact Horizontal Nav Strip */}
        <nav
          aria-label="مساحات عمل MAYDAN للجوال"
          className="lg:hidden border-t border-white/[0.06] px-2 py-1.5 flex items-center gap-1 overflow-x-auto"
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
                    ? 'bg-[#F5C518]/15 text-[#F5C518] border border-[#F5C518]/40'
                    : 'text-[#94A3B8] hover:text-[#F4F5F7] border border-transparent'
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
          className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-50 bg-[#12161D] border border-[#F5C518]/50 text-[#F4F5F7] text-xs font-medium px-4 py-2.5 rounded-lg shadow-xl"
        >
          {toastMsg}
        </div>
      )}

      {/* Main Obsidian Workstation Body: Desktop Sidebar + Focused Content */}
      <div className="flex-1 flex min-w-0">
        <aside
          aria-label="تنقل الاستوديو"
          className="hidden lg:flex w-56 shrink-0 flex-col justify-between bg-[#090B0E] border-l border-white/[0.08] p-3"
        >
          <nav aria-label="مساحات عمل MAYDAN" className="space-y-1">
            {navTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`nav-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full text-right px-3 py-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-[#12161D] text-[#F5C518] border border-[#F5C518]/40'
                      : 'text-[#94A3B8] hover:text-[#F4F5F7] hover:bg-[#12161D]/60 border border-transparent'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  {active && <span className="w-1.5 h-1.5 rounded-full bg-[#F5C518] shrink-0" />}
                </button>
              );
            })}
          </nav>

          {/* Compact Active Brand Pack Card at Sidebar Footer */}
          <button
            type="button"
            onClick={() => setActiveTab('brand_packs')}
            className="mt-4 text-right bg-[#12161D] border border-white/[0.08] hover:border-[#F5C518]/40 rounded-xl p-3 space-y-1.5 transition-colors"
          >
            <div className="flex items-center justify-between text-[10px] text-[#94A3B8]">
              <span>{reelLanguage === 'en' ? 'Active Brand' : 'الهوية المفعّلة'}</span>
              <span
                className="w-2.5 h-2.5 rounded-sm border border-white/20"
                style={{ backgroundColor: activeBrandPack.accentGold }}
              />
            </div>
            <div className="text-xs font-extrabold text-[#F4F5F7] truncate">
              {activeBrandPack.clientLabel}
            </div>
            <div className="text-[11px] font-mono-tabular text-[#F5C518] truncate" dir="ltr">
              {activeBrandPack.handle}
            </div>
          </button>
        </aside>

        {/* Active View Surface */}
        {activeTab === 'human_motion' ? (
          <div className="flex-1 min-w-0 bg-[#090B0E]">
            <Suspense
              fallback={
                <div className="w-full h-[calc(100vh-52px)] bg-[#090B0E] flex items-center justify-center text-sm font-bold text-[#F5C518]">
                  Loading Human Motion Engine (Babylon.js)...
                </div>
              }
            >
              <LazyHumanMotionWorkspace
                initialLang={reelLanguage === 'en' ? 'en' : 'ar'}
                onOpenTacticalDiscStudio={() => setActiveTab('classic')}
                initialSceneGraph={pendingCanonicalSceneGraph}
                onInitialSceneGraphLoaded={handleInitialCanonicalSceneLoaded}
                initialCanonicalProject={activeCanonicalProject}
                onCanonicalProjectUpdated={handleCanonicalProjectUpdated}
                onCanonicalProjectDetached={handleCanonicalProjectDetached}
              />
            </Suspense>
          </div>
        ) : activeTab === 'holosim' ? (
          <div className="flex-1 min-w-0 bg-[#0B132B]">
            <Suspense
              fallback={
                <div className="w-full h-[calc(100vh-52px)] bg-[#0B132B] flex items-center justify-center text-sm font-bold text-[#38BDF8]">
                  Loading HoloSim 3D Engine...
                </div>
              }
            >
              <LazyHoloSimModule initialLang={reelLanguage === 'en' ? 'en' : 'ar'} />
            </Suspense>
          </div>
        ) : activeTab === 'classic' ? (
          <div className="flex-1 min-w-0">
            <MaydanStudio language={reelLanguage} onLanguageChange={setReelLanguage} />
          </div>
        ) : (
          <main className="flex-1 min-w-0 max-w-[1360px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">
            {isHydrating ? (
              <div className="bg-[#12161D] border border-white/[0.08] rounded-xl p-10 text-center text-sm text-[#94A3B8]">
                جاري تحميل قاعدة بيانات MAYDAN المحلية (IndexedDB)...
              </div>
            ) : activeTab === 'hq' ? (
              <MaydanHqWorkspace
                initialLanguage={reelLanguage}
                onLanguageChange={setReelLanguage}
                onSendProjectTo3D={(proj) => void handleSendHqProjectTo3D(proj)}
                onNotify={showToast}
                onOpenCanonicalProjectIn3D={handleOpenCanonicalProjectIn3D}
              />
            ) : activeTab === 'bank' ? (
              <IdeaBankView
                ideas={ideas}
                reelLanguage={reelLanguage}
                onAddCustomIdea={(input) => void handleAddCustomIdea(input)}
                onUpdateIdea={(idea) => void handleUpdateIdea(idea)}
                onDeleteIdea={(id) => void handleDeleteIdea(id)}
                onOpenInStudio={(idea) => void ensureProductionAndNavigate(idea, 'studio')}
                onOpenInRenderer={(idea) => void ensureProductionAndNavigate(idea, 'renderer')}
                onLaunchVaultEpisode={(entry, tab, autoPlay) =>
                  void handleLaunchVaultEpisode(entry, tab, autoPlay)
                }
                onLaunchVaultInOneScript={(entry) => {
                  const fullScript = entry.scenes.map((s) => s.voiceAr).join('\n');
                  void handleLaunchVaultEpisode(entry, 'renderer', false);
                  handleLaunchDirectorWithScript(fullScript, entry.titleAr, entry.pitchFormat);
                }}
                onPurgeLegacyRoboticIdeas={() => void handlePurgeLegacyRoboticIdeas()}
                onSendToOneScriptDirector={(idea) => {
                  const scriptLines = idea.production?.fullVoiceoverScript
                    ? idea.production.fullVoiceoverScript
                    : `${idea.hookPreview}\n${idea.problemSummary}\n${idea.tacticalSolution}`;
                  handleLaunchDirectorWithScript(scriptLines, idea.title, idea.pitchFormat);
                }}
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
                activeBrandPack={activeBrandPack}
                pendingDirectorScript={pendingDirectorScript}
                autoPlayTrigger={autoPlayTrigger}
                onClearPendingDirectorScript={handleClearPendingDirectorScript}
                onChangeReelLanguage={setReelLanguage}
                onUpdateSettings={(patch) => void handleUpdatePartialSettings(patch)}
                onSaveProduction={(ideaId, prod) => void handleSaveProduction(ideaId, prod)}
                onCreateFromRawScript={(script, fmt) => void handleCreateFromRawScript(script, fmt)}
                onCreateProductionFromDirector={handleCreateProductionFromDirector}
              />
            ) : activeTab === 'brand_packs' ? (
              <BrandPacksView
                brandPacks={brandPacks}
                activeBrandPackId={activeBrandPack.id}
                language={reelLanguage}
                onSelectActivePack={handleSelectActiveBrandPack}
                onSaveBrandPacks={handleSaveBrandPacks}
                onNotify={showToast}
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
                onGenerateReplyReelFromComment={handleGenerateReplyReelFromComment}
              />
            )}
          </main>
        )}
      </div>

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
