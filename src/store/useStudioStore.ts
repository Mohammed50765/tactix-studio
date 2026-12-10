import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_INTER_SCENE_GAP_MS,
  decodeAudioBlob,
  extractWaveformPeaks,
  lockSceneToAudio,
  moveEventCueRatio,
} from '../audio/syncEngine';
import { type TtsConfig, loadTtsConfig, saveTtsConfig } from '../audio/ttsEngine';
import {
  applyDualThemeBrandDefaults,
  isMaydanGoldTheme,
  loadPersistedDualTheme,
  savePersistedDualTheme,
} from '../engine/themes';
import type { BatchQueueItem } from '../export/batchExporter';
import { sanitizeMasterSeriesProjectOverlays } from '../data/masterSeries100';
import { cloneTemplateAsNewProject, getDefaultTemplate } from '../library/index';
import {
  type BrandConfig,
  type DualThemeMode,
  type PitchFormat,
  type ReelProject,
  type ReelScene,
  type TacticalEvent,
  type ThemeId,
  getTotalDurationMs,
} from '../schema/projectSchema';
import {
  clearTtsCacheStore,
  deleteAudioBlobs,
  deleteProjectFromDb,
  getAudioBlob,
  getFreezeImageBlob,
  loadAllProjectsFromDb,
  putAudioBlob,
  putFreezeImageBlob,
  saveProjectToDb,
} from './db';

export type StageTool = 'select' | 'pass' | 'shot' | 'run' | 'vision_cone' | 'callout' | 'pulse';
export type InspectorTabId = 'library' | 'scene' | 'audio' | 'factory';

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'error';
  message: string;
}

const MAX_HISTORY = 40;
const PREFS_KEY = 'tactix_studio_prefs_v1';

interface StudioPrefs {
  broadcastEqEnabled: boolean;
  sfxEnabled: boolean;
}

function loadPrefs(): StudioPrefs {
  if (typeof window === 'undefined') return { broadcastEqEnabled: true, sfxEnabled: true };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { broadcastEqEnabled: true, sfxEnabled: true };
    const parsed = JSON.parse(raw) as Partial<StudioPrefs>;
    return {
      broadcastEqEnabled: parsed.broadcastEqEnabled ?? true,
      sfxEnabled: parsed.sfxEnabled ?? true,
    };
  } catch {
    return { broadcastEqEnabled: true, sfxEnabled: true };
  }
}

interface StudioContextValue {
  project: ReelProject;
  savedProjects: ReelProject[];
  selectedSceneId: string;
  selectedPlayerId: string | undefined;
  activeTool: StageTool;
  activeTab: InspectorTabId;
  currentTimeMs: number;
  isPlaying: boolean;
  showSafeZone: boolean;
  isFullscreen: boolean;
  mobileInspectorOpen: boolean;
  broadcastEqEnabled: boolean;
  sfxEnabled: boolean;
  ttsConfig: TtsConfig;
  audioCacheEpoch: number;
  batchQueue: BatchQueueItem[];
  waveforms: Record<string, number[]>;
  freezeImages: Record<string, HTMLImageElement>;
  toasts: ToastNotice[];
  canUndo: boolean;
  canRedo: boolean;
  totalDurationMs: number;

  setSelectedSceneId: (sceneId: string) => void;
  setSelectedPlayerId: (playerId: string | undefined) => void;
  setActiveTool: (tool: StageTool) => void;
  setActiveTab: (tab: InspectorTabId) => void;
  setCurrentTimeMs: (ms: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setShowSafeZone: (v: boolean) => void;
  setIsFullscreen: (v: boolean) => void;
  setMobileInspectorOpen: (v: boolean) => void;
  setBroadcastEqEnabled: (v: boolean) => void;
  setSfxEnabled: (v: boolean) => void;
  updateTtsConfig: (patch: Partial<TtsConfig>) => void;

  commitProject: (
    updater: (prev: ReelProject) => ReelProject,
    recordHistory?: boolean,
    historyBase?: ReelProject
  ) => void;
  loadProject: (next: ReelProject) => void;
  loadTemplate: (template: ReelProject) => void;
  deleteSavedProject: (id: string) => Promise<void>;
  undo: () => void;
  redo: () => void;

  setThemeId: (themeId: ThemeId) => void;
  setFormat: (format: PitchFormat) => void;
  updateBrand: (patch: Partial<BrandConfig>) => void;
  updateScene: (sceneId: string, updater: (scene: ReelScene) => ReelScene) => void;
  addScene: () => void;
  duplicateScene: (sceneId: string) => void;
  deleteScene: (sceneId: string) => void;
  moveScene: (sceneId: string, direction: -1 | 1) => void;
  addEventToScene: (sceneId: string, event: TacticalEvent) => void;
  moveCuePin: (sceneId: string, eventId: string, newStartRatio: number) => void;
  attachAudioToScene: (
    sceneId: string,
    blob: Blob,
    source: 'tts' | 'mic' | 'import',
    textHash: string,
    explicitBlobId?: string
  ) => Promise<void>;
  clearEpisodeTtsAudio: () => Promise<void>;
  attachFreezeImageToScene: (sceneId: string, file: Blob) => Promise<void>;
  attachMusicTrack: (file: Blob) => Promise<void>;

  addToBatchQueue: (projects: ReelProject[]) => void;
  removeFromBatchQueue: (queueId: string) => void;
  updateBatchItem: (queueId: string, patch: Partial<BatchQueueItem>) => void;
  clearBatchQueue: () => void;

  pushToast: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
  jumpToScene: (sceneId: string) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialProject = useMemo(() => {
    const base = getDefaultTemplate();
    const persistedMode = loadPersistedDualTheme();
    return {
      ...base,
      themeId: persistedMode,
      brand: applyDualThemeBrandDefaults(base.brand, persistedMode),
    };
  }, []);
  const [project, setProject] = useState<ReelProject>(initialProject);
  const [savedProjects, setSavedProjects] = useState<ReelProject[]>([initialProject]);
  const [undoStack, setUndoStack] = useState<ReelProject[]>([]);
  const [redoStack, setRedoStack] = useState<ReelProject[]>([]);

  const [selectedSceneId, setSelectedSceneId] = useState<string>(initialProject.scenes[0]?.id ?? '');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | undefined>(undefined);
  const [activeTool, setActiveTool] = useState<StageTool>('select');
  const [activeTab, setActiveTab] = useState<InspectorTabId>('library');
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [showSafeZone, setShowSafeZone] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState<boolean>(false);

  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [broadcastEqEnabled, setBroadcastEqEnabledState] = useState<boolean>(
    initialPrefs.broadcastEqEnabled
  );
  const [sfxEnabled, setSfxEnabledState] = useState<boolean>(initialPrefs.sfxEnabled);
  const [ttsConfig, setTtsConfig] = useState<TtsConfig>(() => loadTtsConfig());
  const [audioCacheEpoch, setAudioCacheEpoch] = useState<number>(0);
  const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
  const [waveforms, setWaveforms] = useState<Record<string, number[]>>({});
  const [freezeImages, setFreezeImages] = useState<Record<string, HTMLImageElement>>({});
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const freezeUrlsRef = useRef<Map<string, string>>(new Map());
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushToast = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load persisted projects from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadAllProjectsFromDb()
      .then((list) => {
        if (!active) return;
        if (list.length > 0) {
          setSavedProjects(list.map((p) => sanitizeMasterSeriesProjectOverlays(p)));
        } else {
          void saveProjectToDb(initialProject);
        }
      })
      .catch(() => {
        // Fallback already populated
      });
    return () => {
      active = false;
    };
  }, [initialProject]);

  // Debounced auto-save to IndexedDB whenever project changes
  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void saveProjectToDb(project)
        .then(() => {
          setSavedProjects((prev) => {
            const exists = prev.some((p) => p.id === project.id);
            const next = exists
              ? prev.map((p) => (p.id === project.id ? project : p))
              : [project, ...prev];
            return next.sort((a, b) => b.updatedAt - a.updatedAt);
          });
        })
        .catch((err) => {
          pushToast(
            err instanceof Error ? err.message : 'تعذر حفظ المشروع محلياً [DB/WRITE_ERROR]',
            'error'
          );
        });
    }, 450);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [project, pushToast]);

  // Load freeze-frame images & waveforms for active project's scenes from IndexedDB
  useEffect(() => {
    let cancelled = false;

    const loadAssets = async (): Promise<void> => {
      for (const scene of project.scenes) {
        if (scene.freezeImageBlobId && !freezeImages[scene.freezeImageBlobId]) {
          const blob = await getFreezeImageBlob(scene.freezeImageBlobId).catch(() => null);
          if (blob && !cancelled) {
            const url = URL.createObjectURL(blob);
            freezeUrlsRef.current.set(scene.freezeImageBlobId, url);
            const img = new Image();
            img.onload = () => {
              if (!cancelled) {
                setFreezeImages((prev) => ({ ...prev, [scene.freezeImageBlobId!]: img }));
              }
            };
            img.src = url;
          }
        }
        if (scene.audioMeta?.audioBlobId && !waveforms[scene.id]) {
          const blob = await getAudioBlob(scene.audioMeta.audioBlobId).catch(() => null);
          if (blob && !cancelled && typeof AudioContext !== 'undefined') {
            try {
              const decoded = await decodeAudioBlob(blob);
              if (!cancelled) {
                const peaks = extractWaveformPeaks(decoded, 32);
                setWaveforms((prev) => ({ ...prev, [scene.id]: peaks }));
              }
            } catch {
              // ignore decode errors for missing waveform previews
            }
          }
        }
      }
    };

    void loadAssets();
    return () => {
      cancelled = true;
    };
  }, [project.scenes, freezeImages, waveforms]);

  // Revoke all ObjectURLs cleanly on unmount
  useEffect(() => {
    const map = freezeUrlsRef.current;
    return () => {
      for (const url of map.values()) {
        URL.revokeObjectURL(url);
      }
      map.clear();
    };
  }, []);

  const persistPrefs = useCallback((next: StudioPrefs) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    }
  }, []);

  const setBroadcastEqEnabled = useCallback(
    (v: boolean) => {
      setBroadcastEqEnabledState(v);
      persistPrefs({ broadcastEqEnabled: v, sfxEnabled });
    },
    [persistPrefs, sfxEnabled]
  );

  const setSfxEnabled = useCallback(
    (v: boolean) => {
      setSfxEnabledState(v);
      persistPrefs({ broadcastEqEnabled, sfxEnabled: v });
    },
    [persistPrefs, broadcastEqEnabled]
  );

  const updateTtsConfig = useCallback((patch: Partial<TtsConfig>) => {
    setTtsConfig((prev) => {
      const next: TtsConfig = { ...prev, ...patch, geminiVoice: 'Charon' };
      saveTtsConfig(next);
      return next;
    });
  }, []);

  const commitProject = useCallback(
    (
      updater: (prev: ReelProject) => ReelProject,
      recordHistory = true,
      historyBase?: ReelProject
    ) => {
      setProject((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        const stamped: ReelProject = { ...next, updatedAt: Date.now() };
        if (recordHistory) {
          setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), historyBase ?? prev]);
          setRedoStack([]);
        }
        return stamped;
      });
    },
    []
  );

  const loadProject = useCallback((next: ReelProject) => {
    setIsPlaying(false);
    const persistedMode = loadPersistedDualTheme();
    const cloned = sanitizeMasterSeriesProjectOverlays(structuredClone(next));
    // Keep user's active Dual-Theme selection when opening templates/ideas
    const effectiveThemeId: ThemeId =
      cloned.themeId === 'euro_cyan' || cloned.themeId === 'red_alert'
        ? cloned.themeId
        : persistedMode;
    cloned.themeId = effectiveThemeId;
    cloned.brand = applyDualThemeBrandDefaults(
      cloned.brand,
      isMaydanGoldTheme(effectiveThemeId) ? 'maydan-gold' : 'tactix-classic'
    );
    setProject(cloned);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedSceneId(cloned.scenes[0]?.id ?? '');
    setSelectedPlayerId(undefined);
    setCurrentTimeMs(0);
  }, []);

  const loadTemplate = useCallback(
    (template: ReelProject) => {
      const fresh = cloneTemplateAsNewProject(template);
      loadProject(fresh);
      pushToast(`تم تحميل القالب: ${template.name}`, 'success');
    },
    [loadProject, pushToast]
  );

  const deleteSavedProject = useCallback(
    async (id: string) => {
      await deleteProjectFromDb(id);
      setSavedProjects((prev) => prev.filter((p) => p.id !== id));
    },
    []
  );

  const undo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), project]);
      setProject(last);
      return prev.slice(0, -1);
    });
  }, [project]);

  const redo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1]!;
      setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), project]);
      setProject(next);
      return prev.slice(0, -1);
    });
  }, [project]);

  const setThemeId = useCallback(
    (themeId: ThemeId) => {
      const dualMode: DualThemeMode = isMaydanGoldTheme(themeId)
        ? 'maydan-gold'
        : 'tactix-classic';
      if (
        themeId === 'maydan-gold' ||
        themeId === 'obsidian_gold' ||
        themeId === 'tactix-classic' ||
        themeId === 'volt'
      ) {
        savePersistedDualTheme(dualMode);
      }
      commitProject((p) => ({
        ...p,
        themeId,
        brand: applyDualThemeBrandDefaults(p.brand, dualMode),
      }));
    },
    [commitProject]
  );

  const setFormat = useCallback(
    (format: PitchFormat) => commitProject((p) => ({ ...p, format })),
    [commitProject]
  );

  const updateBrand = useCallback(
    (patch: Partial<BrandConfig>) =>
      commitProject((p) => ({ ...p, brand: { ...p.brand, ...patch } })),
    [commitProject]
  );

  const updateScene = useCallback(
    (sceneId: string, updater: (scene: ReelScene) => ReelScene) => {
      commitProject((p) => ({
        ...p,
        scenes: p.scenes.map((s) => (s.id === sceneId ? updater(s) : s)),
      }));
    },
    [commitProject]
  );

  const addScene = useCallback(() => {
    const newId = `s-${Date.now()}`;
    commitProject((p) => {
      const base = p.scenes.find((s) => s.id === selectedSceneId) ?? p.scenes[p.scenes.length - 1]!;
      const nextNum = String(p.scenes.length + 1).padStart(2, '0');
      const created: ReelScene = {
        id: newId,
        badge: nextNum,
        title: `مشهد تكتيكي ${nextNum}`,
        subtitle: 'اشرح الفكرة التكتيكية بوضوح',
        narrationText: 'شرح تكتيكي سريع وواضح لهذه اللقطة.',
        kind: 'tactical',
        durationMs: 4000,
        paddingMs: MAX_INTER_SCENE_GAP_MS,
        players: structuredClone(base.players),
        events: [],
      };
      return { ...p, scenes: [...p.scenes, created] };
    });
    setSelectedSceneId(newId);
  }, [commitProject, selectedSceneId]);

  const duplicateScene = useCallback(
    (sceneId: string) => {
      const newId = `s-${Date.now()}`;
      commitProject((p) => {
        const idx = p.scenes.findIndex((s) => s.id === sceneId);
        if (idx === -1) return p;
        const copy = structuredClone(p.scenes[idx]!);
        copy.id = newId;
        copy.title = `${copy.title} (نسخة)`;
        const scenes = [...p.scenes];
        scenes.splice(idx + 1, 0, copy);
        return { ...p, scenes };
      });
      setSelectedSceneId(newId);
    },
    [commitProject]
  );

  const deleteScene = useCallback(
    (sceneId: string) => {
      commitProject((p) => {
        if (p.scenes.length <= 1) return p;
        const nextScenes = p.scenes.filter((s) => s.id !== sceneId);
        if (selectedSceneId === sceneId) {
          setSelectedSceneId(nextScenes[0]?.id ?? '');
        }
        return { ...p, scenes: nextScenes };
      });
    },
    [commitProject, selectedSceneId]
  );

  const moveScene = useCallback(
    (sceneId: string, direction: -1 | 1) => {
      commitProject((p) => {
        const idx = p.scenes.findIndex((s) => s.id === sceneId);
        const target = idx + direction;
        if (idx === -1 || target < 0 || target >= p.scenes.length) return p;
        const scenes = [...p.scenes];
        const [item] = scenes.splice(idx, 1);
        if (item) scenes.splice(target, 0, item);
        return { ...p, scenes };
      });
    },
    [commitProject]
  );

  const addEventToScene = useCallback(
    (sceneId: string, event: TacticalEvent) => {
      updateScene(sceneId, (scene) => ({
        ...scene,
        events: [...scene.events, event],
      }));
    },
    [updateScene]
  );

  const moveCuePin = useCallback(
    (sceneId: string, eventId: string, newStartRatio: number) => {
      updateScene(sceneId, (scene) => moveEventCueRatio(scene, eventId, newStartRatio));
    },
    [updateScene]
  );

  const attachAudioToScene = useCallback(
    async (
      sceneId: string,
      blob: Blob,
      source: 'tts' | 'mic' | 'import',
      textHash: string,
      explicitBlobId?: string
    ) => {
      const audioBlobId =
        explicitBlobId ?? `aud_${source}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      // Store raw, untouched audio Blob and decode at exact WAV sample rate (strict 24000 Hz for Gemini TTS)
      const decoded = await decodeAudioBlob(blob);

      await putAudioBlob(audioBlobId, blob);
      const peaks = extractWaveformPeaks(decoded, 32);
      setWaveforms((prev) => ({ ...prev, [sceneId]: peaks }));

      updateScene(sceneId, (scene) =>
        lockSceneToAudio(scene, decoded.duration, {
          audioBlobId,
          source,
          textHash,
        })
      );
    },
    [updateScene]
  );

  const clearEpisodeTtsAudio = useCallback(async () => {
    setIsPlaying(false);

    const blobIdsToDelete: string[] = [];
    const clearedSceneIds: string[] = [];
    for (const s of project.scenes) {
      if (s.audioMeta?.source === 'tts' || s.audioMeta?.audioBlobId?.startsWith('tts_')) {
        if (s.audioMeta?.audioBlobId) {
          blobIdsToDelete.push(s.audioMeta.audioBlobId);
        }
        clearedSceneIds.push(s.id);
      }
    }

    await Promise.all([
      deleteAudioBlobs(blobIdsToDelete),
      clearTtsCacheStore(),
    ]);

    // Wipe any cached TTS audio entries in localStorage while preserving API keys & settings
    if (typeof window !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (
            k &&
            k !== 'tactix_studio_tts_config_v1' &&
            (k.includes('tts_cache') || k.includes('tts_audio') || k.includes('audio_cache'))
          ) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          window.localStorage.removeItem(k);
        }
      } catch {
        // Ignore storage restrictions
      }
    }

    setWaveforms((prev) => {
      const next = { ...prev };
      for (const id of clearedSceneIds) {
        delete next[id];
      }
      return next;
    });

    commitProject(
      (prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) => {
          if (s.audioMeta?.source === 'tts' || s.audioMeta?.audioBlobId?.startsWith('tts_')) {
            const { audioMeta: _removed, ...rest } = s;
            void _removed;
            return rest;
          }
          return s;
        }),
      }),
      false
    );

    setAudioCacheEpoch((n) => n + 1);
  }, [project.scenes, commitProject]);

  const attachFreezeImageToScene = useCallback(
    async (sceneId: string, file: Blob) => {
      const blobId = `freeze_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await putFreezeImageBlob(blobId, file);
      const url = URL.createObjectURL(file);
      freezeUrlsRef.current.set(blobId, url);
      const img = new Image();
      img.onload = () => {
        setFreezeImages((prev) => ({ ...prev, [blobId]: img }));
      };
      img.src = url;

      updateScene(sceneId, (scene) => ({
        ...scene,
        kind: 'freeze_frame',
        freezeImageBlobId: blobId,
        freezeDim: scene.freezeDim ?? 0.35,
        freezeKenBurns: scene.freezeKenBurns ?? true,
      }));
      pushToast('تم رفع لقطة المباراة بنجاح', 'success');
    },
    [updateScene, pushToast]
  );

  const attachMusicTrack = useCallback(
    async (file: Blob) => {
      const audioBlobId = `music_${Date.now()}`;
      await putAudioBlob(audioBlobId, file);
      commitProject((p) => ({
        ...p,
        music: {
          audioBlobId,
          volumeDb: p.music?.volumeDb ?? -14,
          startOffsetSec: p.music?.startOffsetSec ?? 0,
          autoDuckDb: p.music?.autoDuckDb ?? -16,
        },
      }));
      pushToast('تم إرفاق الموسيقى الخلفية مع Auto-Ducking (-16dB)', 'success');
    },
    [commitProject, pushToast]
  );

  const addToBatchQueue = useCallback(
    (projects: ReelProject[]) => {
      setBatchQueue((prev) => [
        ...prev,
        ...projects.map((p) => ({
          queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          project: structuredClone(p),
          status: 'pending' as const,
          percent: 0,
        })),
      ]);
      pushToast(`تمت إضافة ${projects.length} حلقة إلى طابور الإنتاج الدفعي`, 'success');
    },
    [pushToast]
  );

  const removeFromBatchQueue = useCallback((queueId: string) => {
    setBatchQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  }, []);

  const updateBatchItem = useCallback((queueId: string, patch: Partial<BatchQueueItem>) => {
    setBatchQueue((prev) =>
      prev.map((item) => (item.queueId === queueId ? { ...item, ...patch } : item))
    );
  }, []);

  const clearBatchQueue = useCallback(() => setBatchQueue([]), []);

  const totalDurationMs = useMemo(() => getTotalDurationMs(project), [project]);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && currentTimeMs >= totalDurationMs - 40) {
        setCurrentTimeMs(0);
      }
      return !prev;
    });
  }, [currentTimeMs, totalDurationMs]);

  const jumpToScene = useCallback(
    (sceneId: string) => {
      let cursor = 0;
      for (const s of project.scenes) {
        if (s.id === sceneId) {
          setSelectedSceneId(sceneId);
          setCurrentTimeMs(cursor + 10);
          return;
        }
        cursor += s.durationMs;
      }
    },
    [project.scenes]
  );

  const value: StudioContextValue = {
    project,
    savedProjects,
    selectedSceneId,
    selectedPlayerId,
    activeTool,
    activeTab,
    currentTimeMs,
    isPlaying,
    showSafeZone,
    isFullscreen,
    mobileInspectorOpen,
    broadcastEqEnabled,
    sfxEnabled,
    ttsConfig,
    audioCacheEpoch,
    batchQueue,
    waveforms,
    freezeImages,
    toasts,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    totalDurationMs,
    setSelectedSceneId,
    setSelectedPlayerId,
    setActiveTool,
    setActiveTab,
    setCurrentTimeMs,
    setIsPlaying,
    togglePlay,
    setShowSafeZone,
    setIsFullscreen,
    setMobileInspectorOpen,
    setBroadcastEqEnabled,
    setSfxEnabled,
    updateTtsConfig,
    commitProject,
    loadProject,
    loadTemplate,
    deleteSavedProject,
    undo,
    redo,
    setThemeId,
    setFormat,
    updateBrand,
    updateScene,
    addScene,
    duplicateScene,
    deleteScene,
    moveScene,
    addEventToScene,
    moveCuePin,
    attachAudioToScene,
    clearEpisodeTtsAudio,
    attachFreezeImageToScene,
    attachMusicTrack,
    addToBatchQueue,
    removeFromBatchQueue,
    updateBatchItem,
    clearBatchQueue,
    pushToast,
    dismissToast,
    jumpToScene,
  };

  return React.createElement(StudioContext.Provider, { value }, children);
};

export function useStudioStore(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error('useStudioStore must be used inside StudioProvider');
  }
  return ctx;
}
