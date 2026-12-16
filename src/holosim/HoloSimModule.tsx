import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileJson,
  Film,
  Gauge,
  Languages,
  Layers,
  Maximize2,
  Mic,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Smartphone,
  Snowflake,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { renderScenarioAudioWavBlob, UploadedVoiceoverInfo } from './audioSynth';
import { HoloSimEngine } from './HoloSimEngine';
import { getHoloDict } from './i18n';
import {
  decodeHoloSimShareCode,
  encodeHoloSimShareCode,
  getRecommendedPitchFormat,
  parseMaydanFormationJson,
  SAMPLE_MAYDAN_7V7_JSON,
} from './pitchConfig';
import { SCENARIO_DURATIONS } from './scenarios';
import {
  createVideoExportSession,
  triggerBlobDownload,
  VideoExportSession,
} from './videoExporter';
import {
  DEFAULT_SCENARIO_SCRIPTS,
  EXTRA_SCRIPT_TEMPLATES,
  parseDirectorScript,
  QUICK_INSERT_SNIPPETS,
} from './scriptDirector';
import {
  HoloCameraMode,
  HoloLang,
  HoloPitchFormat,
  HoloPlaybackSpeed,
  HoloScenarioId,
  HoloSimConfig,
  HoloSimHudSnapshot,
  ShareCodePayload,
} from './types';

export interface HoloSimModuleProps {
  initialLang?: HoloLang;
}

const DEFAULT_CONFIG: HoloSimConfig = {
  scenarioId: 's3_press_escape',
  pitchFormat: '6v6',
  pitchTheme: 'maydan_obsidian', // MAYDAN Obsidian Charcoal Pitch is the DEFAULT theme!
  cameraMode: 'auto',
  aspectMode: '16:9',
  lang: 'en',
  speed: 1.0,
  multiverseEnabled: true,
  decisionTimerEnabled: true,
  visorEnabled: true,
  liteCaptureMode: false,
  audioEnabled: false,
  hideUi: false,
  fpvTargetPlayerId: null,
  customFormation: null,
  activeScriptText: DEFAULT_SCENARIO_SCRIPTS.s3_press_escape,
  scriptActive: true,
};

function readInitialConfigFromUrl(initialLang?: HoloLang): {
  config: HoloSimConfig;
  initialTime: number;
} {
  const base: HoloSimConfig = {
    ...DEFAULT_CONFIG,
    lang: initialLang ?? 'en',
  };
  if (typeof window === 'undefined') return { config: base, initialTime: 0 };

  const params = new URLSearchParams(window.location.search);
  const code = params.get('holosim');
  if (code) {
    const decoded = decodeHoloSimShareCode(code);
    if (decoded) {
      const scriptText =
        typeof decoded.sr === 'string' && decoded.sr.trim().length > 0
          ? decoded.sr
          : DEFAULT_SCENARIO_SCRIPTS[decoded.sc];
      return {
        config: {
          ...base,
          scenarioId: decoded.sc,
          pitchFormat: decoded.pf,
          pitchTheme: decoded.pt ?? 'maydan_obsidian',
          cameraMode: decoded.cm,
          aspectMode: decoded.ar,
          lang: decoded.lg,
          speed: decoded.sp,
          multiverseEnabled: decoded.mv,
          decisionTimerEnabled: decoded.dt,
          visorEnabled: decoded.vs,
          fpvTargetPlayerId: decoded.fp ?? null,
          customFormation: decoded.cf ?? null,
          activeScriptText: scriptText,
          scriptActive: true,
        },
        initialTime: decoded.t,
      };
    }
  }
  return { config: base, initialTime: 0 };
}

const CAMERA_MODES: HoloCameraMode[] = ['auto', 'fpv', 'xray', 'broadcast', 'closeup'];
const SPEEDS: HoloPlaybackSpeed[] = [0.25, 0.5, 1.0];
const PITCH_FORMATS: HoloPitchFormat[] = ['5v5', '6v6', '7v7', '8v8', '11v11'];
const PRESET_SCENARIOS: HoloScenarioId[] = [
  's1_dribble_curl',
  's2_shot_duel',
  's3_press_escape',
  's4_weak_side_7v7',
  's5_messi_10_dna',
  's6_magic_half_turn',
];
const QUICK_CHIP_KEYS: Array<keyof typeof QUICK_INSERT_SNIPPETS> = [
  'fpv',
  'freeze',
  'xray',
  'orbit',
  'slowmo',
  'split',
  'shot',
];

export const HoloSimModule: React.FC<HoloSimModuleProps> = ({ initialLang }) => {
  const initial = useMemo(() => readInitialConfigFromUrl(initialLang), [initialLang]);
  const [config, setConfig] = useState<HoloSimConfig>(initial.config);
  const [dockExpanded, setDockExpanded] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  );
  const [hud, setHud] = useState<HoloSimHudSnapshot>({
    simTime: initial.initialTime,
    duration: SCENARIO_DURATIONS[initial.config.scenarioId],
    playing: true,
    frozen: false,
    fps: 60,
    suggestLiteCapture: false,
    tunnelVisionIntensity: 0,
    countdown: null,
    calloutBadge: null,
    phaseLabelKey: 's3_scan',
    activeFpvPlayerNumber: 10,
    activeCameraResolved: 'fpv',
    isSoftwareGl: false,
    webglError: null,
    activeScriptCommandCount: parseDirectorScript(initial.config.activeScriptText).commands.length,
  });

  // Scriptable Camera & Scene Director Drawer state
  const [scriptDrawerOpen, setScriptDrawerOpen] = useState(false);
  const [draftScript, setDraftScript] = useState(initial.config.activeScriptText);
  const [scriptCopied, setScriptCopied] = useState(false);
  const scriptTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const draftValidation = useMemo(() => parseDirectorScript(draftScript), [draftScript]);

  // Share & Import Modals
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTab, setShareTab] = useState<'export' | 'import'>('export');
  const [shareImportText, setShareImportText] = useState('');
  const [shareError, setShareError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'code' | 'link' | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Procedural Audio Popover, AI Voiceover Upload & WAV Export state
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [renderingWav, setRenderingWav] = useState(false);
  const [voiceoverInfo, setVoiceoverInfo] = useState<UploadedVoiceoverInfo | null>(null);
  const [voiceoverError, setVoiceoverError] = useState<string | null>(null);
  const voiceoverInputRef = useRef<HTMLInputElement | null>(null);

  // Direct Composited Video Export state
  const [videoExporting, setVideoExporting] = useState(false);
  const [videoExportPct, setVideoExportPct] = useState(0);
  const [videoExportError, setVideoExportError] = useState<string | null>(null);
  const exportSessionRef = useRef<VideoExportSession | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HoloSimEngine | null>(null);
  const configRef = useRef<HoloSimConfig>(config);
  configRef.current = config;
  const hudRef = useRef<HoloSimHudSnapshot>(hud);
  hudRef.current = hud;

  const dict = useMemo(() => getHoloDict(config.lang), [config.lang]);
  const isRtl = config.lang === 'ar';

  const handleSelectPlayerForFpv = useCallback((playerId: string) => {
    setConfig((prev) => ({
      ...prev,
      cameraMode: 'fpv',
      fpvTargetPlayerId: playerId,
    }));
  }, []);

  // Initialize isolated Three.js Engine strictly once on mount & dispose completely on unmount
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new HoloSimEngine(
      el,
      configRef.current,
      (snap) => setHud(snap),
      handleSelectPlayerForFpv,
    );
    engineRef.current = engine;

    if (initial.initialTime > 0) {
      engine.seekTo(initial.initialTime);
    }

    (window as unknown as Record<string, unknown>).__HOLOSIM_DEBUG__ = {
      getState: () => ({
        simTime: engine.getCurrentSimTime(),
        config: configRef.current,
        hud: hudRef.current,
      }),
      seekTo: (t: number) => engine.seekTo(t),
      setPlaying: (playing: boolean) => engine.setPlaying(playing),
    };

    return () => {
      if (exportSessionRef.current) {
        exportSessionRef.current.cancel();
        exportSessionRef.current = null;
      }
      delete (window as unknown as Record<string, unknown>).__HOLOSIM_DEBUG__;
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleSelectPlayerForFpv, initial.initialTime]);

  // Propagate live config changes to engine without re-mounting WebGL context or resetting t on language/theme switch
  useEffect(() => {
    engineRef.current?.updateConfig(config);
  }, [config]);

  // Keep mobile portrait viewports uncluttered when viewport shrinks below 640px
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 640) {
        setDockExpanded(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const updateConfig = useCallback((patch: Partial<HoloSimConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleScenarioChange = useCallback((sc: HoloScenarioId) => {
    const nextScript = DEFAULT_SCENARIO_SCRIPTS[sc];
    setDraftScript(nextScript);
    setConfig((prev) => ({
      ...prev,
      scenarioId: sc,
      pitchFormat:
        sc === 'custom_import'
          ? (prev.customFormation?.pitchFormat ?? prev.pitchFormat)
          : getRecommendedPitchFormat(sc),
      fpvTargetPlayerId: null,
      activeScriptText: nextScript,
      scriptActive: true,
    }));
  }, []);

  const toggleLanguage = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      lang: prev.lang === 'en' ? 'ar' : 'en',
    }));
  }, []);

  const togglePitchTheme = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      pitchTheme: prev.pitchTheme === 'maydan_obsidian' ? 'dark_slate' : 'maydan_obsidian',
    }));
  }, []);

  const toggleAspectMode = useCallback(() => {
    setConfig((prev) => ({
      ...prev,
      aspectMode: prev.aspectMode === '16:9' ? '9:16' : '16:9',
    }));
  }, []);

  // AI Voiceover MP3/WAV Upload & Removal (mixed at gain 1.0 over SFX gain 0.45)
  const handleVoiceoverFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !engineRef.current) return;
      setVoiceoverError(null);
      try {
        const info = await engineRef.current.loadVoiceoverFile(file);
        setVoiceoverInfo(info);
        setConfig((prev) => (prev.audioEnabled ? prev : { ...prev, audioEnabled: true }));
        engineRef.current.restart();
      } catch {
        setVoiceoverError(getHoloDict(configRef.current.lang).controls.voiceoverError);
      }
    },
    [],
  );

  const handleRemoveVoiceover = useCallback(() => {
    engineRef.current?.clearVoiceover();
    setVoiceoverInfo(null);
    setVoiceoverError(null);
  }, []);

  // Offline WAV Procedural SFX + Voiceover Mix Export for CapCut / External Editors
  const handleDownloadAudioWav = useCallback(async () => {
    if (renderingWav) return;
    setRenderingWav(true);
    try {
      const cfg = configRef.current;
      const wavBlob = await renderScenarioAudioWavBlob({
        scenarioId: cfg.scenarioId,
        pitchFormat: cfg.pitchFormat,
        multiverseEnabled: cfg.multiverseEnabled,
        decisionTimerEnabled: cfg.decisionTimerEnabled,
        customFormation: cfg.customFormation,
        activeScriptText: cfg.activeScriptText,
        scriptActive: cfg.scriptActive,
        voiceoverBuffer: engineRef.current?.getVoiceoverBuffer() ?? null,
      });
      triggerBlobDownload(wavBlob, `maydan-holosim-${cfg.scenarioId}-sfx.wav`);
    } catch {
      // Ignore unexpected browser offline audio errors gracefully
    } finally {
      setRenderingWav(false);
    }
  }, [renderingWav]);

  // One-Click Direct Composited Video Export (WebGL 3D + On-Pitch HUD + Procedural Web Audio + AI Voiceover)
  const handleCancelVideoExport = useCallback(() => {
    engineRef.current?.stopRecordingPass();
    if (exportSessionRef.current) {
      exportSessionRef.current.cancel();
      exportSessionRef.current = null;
    }
    setVideoExporting(false);
    setVideoExportPct(0);
  }, []);

  const handleStartVideoExport = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || videoExporting) return;
    const glCanvas = engine.getWebGLCanvas();
    if (!glCanvas) return;

    setScriptDrawerOpen(false);
    setAudioPopoverOpen(false);
    setVideoExportError(null);

    const cfg = configRef.current;
    const audioStream =
      cfg.audioEnabled || Boolean(engine.getVoiceoverInfo()) ? engine.getAudioMediaStream() : null;

    const session = createVideoExportSession({
      glCanvas,
      audioStream,
      aspectMode: cfg.aspectMode,
      liteCaptureMode: cfg.liteCaptureMode,
      lang: cfg.lang,
      scenarioId: cfg.scenarioId,
      onFinished: () => {
        exportSessionRef.current = null;
        setVideoExporting(false);
        setVideoExportPct(0);
      },
      onError: () => {
        exportSessionRef.current = null;
        engine.stopRecordingPass();
        setVideoExporting(false);
        setVideoExportPct(0);
        setVideoExportError(getHoloDict(configRef.current.lang).controls.exportUnsupported);
      },
    });

    if (!session) return;
    exportSessionRef.current = session;
    setVideoExporting(true);
    setVideoExportPct(0);

    engine.startRecordingPass(
      (snap) => {
        session.compositeFrame(snap);
        const pct = Math.min(100, Math.round((snap.simTime / Math.max(0.1, snap.duration)) * 100));
        setVideoExportPct(pct);
      },
      () => {
        session.finishAndDownload();
      },
    );
  }, [videoExporting]);

  // Script Director handlers
  const handleQuickInsertChip = useCallback(
    (chipKey: keyof typeof QUICK_INSERT_SNIPPETS) => {
      const snippetFn = QUICK_INSERT_SNIPPETS[chipKey];
      if (!snippetFn) return;
      const line = snippetFn(engineRef.current?.getCurrentSimTime() ?? hud.simTime);
      const ta = scriptTextareaRef.current;
      if (ta && typeof ta.selectionStart === 'number') {
        const start = ta.selectionStart;
        const end = ta.selectionEnd ?? start;
        const before = draftScript.slice(0, start);
        const after = draftScript.slice(end);
        const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
        const suffix = after.length > 0 && !after.startsWith('\n') ? '\n' : '';
        const nextVal = `${before}${prefix}${line}${suffix}${after}`;
        setDraftScript(nextVal);
        requestAnimationFrame(() => {
          const cursorPos = before.length + prefix.length + line.length;
          ta.focus();
          ta.setSelectionRange(cursorPos, cursorPos);
        });
      } else {
        setDraftScript((prev) => (prev.trim().length ? `${prev.trimEnd()}\n${line}` : line));
      }
    },
    [draftScript, hud.simTime],
  );

  const handleLoadScriptTemplate = useCallback((templateKey: string) => {
    if (!templateKey) return;
    if (templateKey in DEFAULT_SCENARIO_SCRIPTS) {
      setDraftScript(DEFAULT_SCENARIO_SCRIPTS[templateKey as HoloScenarioId]);
    } else if (templateKey in EXTRA_SCRIPT_TEMPLATES) {
      setDraftScript(EXTRA_SCRIPT_TEMPLATES[templateKey]!);
    }
  }, []);

  const handleRunScript = useCallback(() => {
    if (!draftValidation.valid) return;
    setConfig((prev) => ({
      ...prev,
      cameraMode: 'auto',
      fpvTargetPlayerId: null,
      activeScriptText: draftScript,
      scriptActive: true,
    }));
    setTimeout(() => {
      engineRef.current?.restart();
    }, 20);
  }, [draftScript, draftValidation.valid]);

  const handleCopyScript = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(draftScript);
    } catch {
      // Fallback no-op in restricted clipboard contexts
    }
    setScriptCopied(true);
    setTimeout(() => setScriptCopied(false), 1600);
  }, [draftScript]);

  const handlePasteScript = useCallback(async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) setDraftScript(txt);
    } catch {
      scriptTextareaRef.current?.focus();
    }
  }, []);

  // Build Share Code payload reflecting exact current timestamp, pitchTheme & active Script Director text
  const activeShareCode = useMemo(() => {
    if (!shareOpen) return '';
    const isCustomScript =
      config.activeScriptText.trim() !== DEFAULT_SCENARIO_SCRIPTS[config.scenarioId].trim();
    const payload: ShareCodePayload = {
      v: 1,
      sc: config.scenarioId,
      pf: config.pitchFormat,
      pt: config.pitchTheme,
      cm: config.cameraMode,
      ar: config.aspectMode,
      lg: config.lang,
      t: engineRef.current?.getCurrentSimTime() ?? hud.simTime,
      sp: config.speed,
      mv: config.multiverseEnabled,
      dt: config.decisionTimerEnabled,
      vs: config.visorEnabled,
      fp: config.fpvTargetPlayerId,
      cf: config.scenarioId === 'custom_import' ? config.customFormation : null,
      sr: isCustomScript ? config.activeScriptText : null,
    };
    return encodeHoloSimShareCode(payload);
  }, [shareOpen, config, hud.simTime]);

  const activeShareLink = useMemo(() => {
    if (!activeShareCode || typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('tab', 'holosim');
    url.searchParams.set('holosim', activeShareCode);
    return url.toString();
  }, [activeShareCode]);

  const handleCopy = useCallback(async (text: string, key: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard denial in headless context
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }, []);

  const handleApplyShareCode = useCallback(() => {
    const decoded = decodeHoloSimShareCode(shareImportText);
    if (!decoded) {
      setShareError(dict.shareModal.invalidCode);
      return;
    }
    setShareError(null);
    const nextScript =
      typeof decoded.sr === 'string' && decoded.sr.trim().length > 0
        ? decoded.sr
        : DEFAULT_SCENARIO_SCRIPTS[decoded.sc];
    setDraftScript(nextScript);
    setConfig((prev) => ({
      ...prev,
      scenarioId: decoded.sc,
      pitchFormat: decoded.pf,
      pitchTheme: decoded.pt ?? 'maydan_obsidian',
      cameraMode: decoded.cm,
      aspectMode: decoded.ar,
      lang: decoded.lg,
      speed: decoded.sp,
      multiverseEnabled: decoded.mv,
      decisionTimerEnabled: decoded.dt,
      visorEnabled: decoded.vs,
      fpvTargetPlayerId: decoded.fp ?? null,
      customFormation: decoded.cf ?? prev.customFormation,
      activeScriptText: nextScript,
      scriptActive: true,
    }));
    setTimeout(() => {
      engineRef.current?.seekTo(decoded.t);
    }, 30);
    setShareOpen(false);
    setShareImportText('');
  }, [shareImportText, dict.shareModal.invalidCode]);

  const handleApplyImportedFormation = useCallback(() => {
    const parsed = parseMaydanFormationJson(importJsonText);
    if (!parsed) {
      setImportError(dict.importModal.invalidJson);
      return;
    }
    setImportError(null);
    const nextScript = DEFAULT_SCENARIO_SCRIPTS.custom_import;
    setDraftScript(nextScript);
    setConfig((prev) => ({
      ...prev,
      scenarioId: 'custom_import',
      pitchFormat: parsed.pitchFormat,
      cameraMode: 'broadcast',
      customFormation: parsed,
      fpvTargetPlayerId: null,
      activeScriptText: nextScript,
      scriptActive: true,
    }));
    setImportOpen(false);
  }, [importJsonText, dict.importModal.invalidJson]);

  const handleImportFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportJsonText(reader.result);
        setImportError(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, []);

  const calloutLabel = useMemo(() => {
    switch (hud.calloutBadge) {
      case 'save':
        return { text: dict.hud3d.save, accent: '#38BDF8' };
      case 'goal':
        return { text: dict.hud3d.goal, accent: '#FFD60A' };
      case 'post':
        return { text: dict.hud3d.post, accent: '#FFD60A' };
      case 'bulletTime':
        return { text: dict.hud3d.bulletTime, accent: '#FFD60A' };
      case 'multiverse':
        return { text: dict.hud3d.multiverse, accent: '#34C759' };
      default:
        return null;
    }
  }, [hud.calloutBadge, dict.hud3d]);

  const phaseText = dict.phases[hud.phaseLabelKey] ?? '';
  const scenarioOptions: HoloScenarioId[] = config.customFormation
    ? [...PRESET_SCENARIOS, 'custom_import']
    : PRESET_SCENARIOS;

  const countdownRatio = hud.countdown
    ? Math.max(0, Math.min(1, hud.countdown.remainingSec / Math.max(0.1, hud.countdown.totalSec)))
    : 0;
  const ringCircumference = 2 * Math.PI * 34;
  const countdownDisplayText = hud.countdown
    ? isRtl
      ? hud.countdown.customTextAr || dict.hud3d.whereDoYouPass
      : hud.countdown.customTextEn || dict.hud3d.whereDoYouPass
    : dict.hud3d.whereDoYouPass;

  const magicOverlay = hud.magicOverlay ?? null;
  const magicTopBadge = magicOverlay
    ? isRtl
      ? magicOverlay.topBadgeTextAr || null
      : magicOverlay.topBadgeTextEn || null
    : null;
  const magicBottomCaption = magicOverlay
    ? isRtl
      ? magicOverlay.bottomCaptionAr || null
      : magicOverlay.bottomCaptionEn || null
    : null;

  const stageBgClass = config.pitchTheme === 'maydan_obsidian' ? 'bg-[#050608]' : 'bg-[#0B132B]';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="holosim-root"
      data-lang={config.lang}
      data-aspect={config.aspectMode}
      data-theme={config.pitchTheme}
      className={`relative w-full h-[calc(100vh-52px)] md:h-[calc(100vh-52px)] min-h-[540px] ${stageBgClass} text-[#F3F3EE] overflow-hidden select-none flex items-center justify-center`}
    >
      {/* Aspect-Ratio Viewport Stage: Full-bleed 16:9 Coaching OR Crisp Centered 9:16 Reels Frame */}
      <div
        data-testid="holosim-stage"
        className={
          config.aspectMode === '9:16'
            ? `relative h-full max-w-full aspect-[9/16] ${stageBgClass} border-x border-[#262E3B] shadow-2xl overflow-hidden`
            : `relative w-full h-full ${stageBgClass} overflow-hidden`
        }
      >
        {/* Dedicated Empty WebGL Mount Node (Strict Sibling Isolation from React HUD) */}
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        {/* WebGL Fallback Banner if context unavailable */}
        {hud.webglError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#050608]/95 p-6 text-center">
            <div className="max-w-sm rounded-xl border border-[#FF3B30]/40 bg-[#11151B] p-5">
              <p className="text-sm font-bold text-[#FF3B30]">{hud.webglError}</p>
            </div>
          </div>
        )}

        {/* FPV Peripheral Red Tunnel Vision Vignette when Pressing Defender < 2.5m */}
        {hud.tunnelVisionIntensity > 0.02 && (
          <div
            data-testid="holosim-tunnel-vision"
            className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-150"
            style={{
              opacity: hud.tunnelVisionIntensity,
              background:
                'radial-gradient(circle at 50% 50%, rgba(255,59,48,0) 46%, rgba(255,59,48,0.42) 86%, rgba(255,59,48,0.72) 100%)',
            }}
          />
        )}

        {/* Magic Half-Turn Beat 1 Pulsing Crimson Screen-Edge Flash */}
        {magicOverlay && magicOverlay.edgeFlashRedOpacity > 0.01 && (
          <div
            data-testid="holosim-magic-red-flash"
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              opacity: Math.min(1, magicOverlay.edgeFlashRedOpacity / 0.35),
              background:
                'radial-gradient(circle at 50% 50%, rgba(255,59,48,0) 46%, rgba(255,59,48,0.22) 82%, rgba(255,59,48,0.35) 100%)',
              boxShadow: 'inset 0 0 42px rgba(255, 59, 48, 0.55)',
            }}
          />
        )}

        {/* Magic Half-Turn Beat 3 Quick Golden Rewind Flash (8.0s - 8.4s) */}
        {magicOverlay && magicOverlay.rewindFlashGoldOpacity > 0.01 && (
          <div
            data-testid="holosim-magic-gold-rewind"
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              opacity: magicOverlay.rewindFlashGoldOpacity,
              background:
                'radial-gradient(circle at 50% 50%, rgba(255,244,185,0.92) 0%, rgba(255,214,10,0.62) 55%, rgba(255,214,10,0.25) 100%)',
            }}
          />
        )}

        {/* Magic Half-Turn Beat 5 Soft Darkening Spotlight Vignette (0.55) */}
        {magicOverlay && magicOverlay.vignetteDarkOpacity > 0.01 && (
          <div
            data-testid="holosim-magic-vignette"
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              background: `radial-gradient(circle at 50% 42%, rgba(5,6,8,${(
                magicOverlay.vignetteDarkOpacity * 0.25
              ).toFixed(3)}) 16%, rgba(5,6,8,${(magicOverlay.vignetteDarkOpacity * 0.78).toFixed(
                3,
              )}) 64%, rgba(5,6,8,${Math.min(0.92, magicOverlay.vignetteDarkOpacity * 1.25).toFixed(
                3,
              )}) 100%)`,
            }}
          />
        )}

        {/* Top-Corner Clean Recording Restore Hotspot when Hide UI is active */}
        {config.hideUi && (
          <button
            type="button"
            data-testid="holosim-restore-ui"
            onClick={() => updateConfig({ hideUi: false })}
            className="absolute top-3 end-3 z-30 px-3 py-1.5 rounded-lg bg-[#0A0B0D]/95 hover:bg-[#171C24] border border-[#272F3C] text-xs font-extrabold text-[#F3F3EE] inline-flex items-center gap-1.5 transition-opacity"
            title={dict.controls.restoreUi}
          >
            <Eye className="w-3.5 h-3.5 text-[#FFD60A]" />
            <span>{dict.controls.restoreUi}</span>
          </button>
        )}

        {/* Unified Structured Top Overlay Stack: Guarantees ZERO collision between Title Card, Callout Ribbon & Countdown Ring at ALL widths */}
        <div className="pointer-events-none absolute top-3 inset-x-3 z-20 flex flex-col gap-2.5">
          {/* Row 1: Scenario Title Card + Quick Actions (Hidden in Hide UI Mode) */}
          {!config.hideUi && (
            <div className="flex items-start justify-between gap-2">
              <div
                data-testid="holosim-title-card"
                className={`pointer-events-auto flex-1 min-w-0 rounded-xl bg-[#0A0B0D]/95 border border-[#FFD60A]/45 px-3 py-2 shadow-lg ${
                  config.aspectMode === '9:16'
                    ? 'max-w-[225px]'
                    : 'max-w-[300px] sm:max-w-[360px]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#FFD60A] truncate">
                  <span className="truncate">{dict.scenarios[config.scenarioId].short}</span>
                  <span className="text-[#9CA3AF]/50">·</span>
                  <span className="text-[#F3F3EE] whitespace-nowrap font-mono-tabular">
                    {config.pitchFormat}
                  </span>
                  {config.aspectMode !== '9:16' && (
                    <>
                      <span className="hidden sm:inline text-[#9CA3AF]/50">·</span>
                      <span className="hidden sm:inline text-[#FFD60A] whitespace-nowrap">
                        {dict.pitchThemes[config.pitchTheme]}
                      </span>
                    </>
                  )}
                  {hud.activeCameraResolved === 'fpv' && hud.activeFpvPlayerNumber !== null && (
                    <>
                      <span className="text-[#9CA3AF]/50">·</span>
                      <span className="text-[#34C759] whitespace-nowrap font-mono-tabular">
                        {dict.hud3d.fpvBadge} #{hud.activeFpvPlayerNumber}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs sm:text-sm font-bold text-[#F3F3EE] truncate mt-0.5">
                  {phaseText}
                </p>
              </div>

              {/* Quick Top-Corner Action Pair: Live [EN | عربي] + Hide UI */}
              <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="holosim-lang-toggle"
                  onClick={toggleLanguage}
                  className="px-2.5 sm:px-3 py-2 rounded-lg bg-[#0A0B0D]/95 hover:bg-[#171C24] border border-[#FFD60A]/45 text-xs font-extrabold text-[#FFD60A] inline-flex items-center gap-1.5 whitespace-nowrap shadow-lg"
                >
                  <Languages className="w-3.5 h-3.5" />
                  <span>{dict.langToggle}</span>
                </button>
                <button
                  type="button"
                  data-testid="holosim-hide-ui"
                  onClick={() => updateConfig({ hideUi: true })}
                  className="px-2.5 sm:px-3 py-2 rounded-lg bg-[#0A0B0D]/95 hover:bg-[#171C24] border border-[#272F3C] hover:border-[#FFD60A]/45 text-xs font-extrabold text-[#F3F3EE] inline-flex items-center gap-1.5 whitespace-nowrap shadow-lg"
                  title={dict.controls.hideUi}
                >
                  <EyeOff className="w-3.5 h-3.5 text-[#FFD60A]" />
                  {config.aspectMode !== '9:16' && (
                    <span className="hidden sm:inline">{dict.controls.hideUi}</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Row 2: Dedicated Centered Callout Ribbon (Magic Top Badge takes precedence over generic callout!) */}
          {magicTopBadge ? (
            <div className="flex justify-center">
              <div
                data-testid="holosim-magic-top-badge"
                className={`px-5 py-2 rounded-xl border-2 text-base sm:text-xl font-black tracking-wide shadow-2xl whitespace-nowrap ${
                  magicOverlay?.topBadgeVariant === 'danger'
                    ? 'bg-[#1A080A]/95 border-[#FF3B30] text-[#FF5E57]'
                    : 'bg-[#0E0D0A]/95 border-[#FFD60A] text-[#FFD60A]'
                }`}
              >
                {magicTopBadge}
              </div>
            </div>
          ) : (
            calloutLabel && (
              <div className="flex justify-center">
                <div
                  data-testid="holosim-callout-badge"
                  className="px-4 py-1.5 rounded-lg bg-[#0A0B0D]/95 border border-[#FFD60A]/55 text-sm sm:text-base font-extrabold tracking-wide shadow-xl whitespace-nowrap"
                  style={{
                    color: calloutLabel.accent === '#38BDF8' ? '#FFD60A' : calloutLabel.accent,
                  }}
                >
                  {calloutLabel.text}
                </div>
              </div>
            )
          )}

          {/* Row 3: FPV Circular Decision Countdown HUD — cleanly stacked below Row 1/2 */}
          {hud.countdown && hud.countdown.active && (
            <div
              data-testid="holosim-decision-countdown"
              className="flex flex-col items-center gap-2 pt-0.5"
            >
              <div className="relative w-20 h-20 flex items-center justify-center rounded-full bg-[#0A0B0D]/95 border border-[#FFD60A]/55 shadow-xl">
                <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                  <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="5" />
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="none"
                    stroke="#FFD60A"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringCircumference * (1 - countdownRatio)}
                  />
                </svg>
                <span className="absolute text-xl font-extrabold font-mono-tabular text-[#FFD60A]">
                  {hud.countdown.remainingSec.toFixed(1)}s
                </span>
              </div>
              <div className="px-4 py-1.5 rounded-lg bg-[#0A0B0D]/95 border border-[#FFD60A]/55 text-base sm:text-lg font-extrabold tracking-wide text-[#F3F3EE] shadow-xl whitespace-nowrap">
                {countdownDisplayText}
              </div>
            </div>
          )}
        </div>

        {/* Magic Half-Turn Bottom Caption Pill (Beats 2-3, strictly above dock so zero overlap) */}
        {magicBottomCaption && !magicOverlay?.showCtaSaveCard && (
          <div
            className={`pointer-events-none absolute inset-x-4 z-20 flex justify-center ${
              config.hideUi
                ? 'bottom-12'
                : dockExpanded
                  ? 'bottom-[208px] sm:bottom-[200px]'
                  : 'bottom-[86px]'
            }`}
          >
            <div
              data-testid="holosim-magic-caption"
              className={`px-5 py-2.5 rounded-xl bg-[#0A0B0D]/95 border text-sm sm:text-lg font-extrabold text-white shadow-2xl text-center max-w-xl ${
                magicOverlay?.showRedXStamp ? 'border-[#FF3B30]/80' : 'border-[#FFD60A]/60'
              }`}
            >
              {magicBottomCaption}
            </div>
          </div>
        )}

        {/* Magic Half-Turn Beat 5 Animated Gold & White Bookmark / Save CTA Card (24.0s - 30.0s) */}
        {magicOverlay?.showCtaSaveCard && (
          <div
            className={`pointer-events-none absolute inset-x-4 z-20 flex justify-center ${
              config.hideUi
                ? 'bottom-14'
                : dockExpanded
                  ? 'bottom-[196px] sm:bottom-[186px]'
                  : 'bottom-[84px]'
            }`}
          >
            <div
              data-testid="holosim-magic-cta-card"
              className="w-full max-w-md rounded-2xl bg-[#0A0B0D]/95 border-2 border-[#FFD60A]/85 px-6 py-4 shadow-2xl flex flex-col items-center gap-2.5 text-center"
            >
              <div
                className="px-6 py-2 rounded-xl bg-[#FFD60A] text-[#0A0B0D] font-black text-base sm:text-lg inline-flex items-center gap-2 shadow-lg transition-transform duration-150"
                style={{
                  transform: `scale(${(0.97 + 0.06 * (magicOverlay.ctaPulse ?? 1)).toFixed(3)})`,
                }}
              >
                <Bookmark className="w-5 h-5 fill-[#0A0B0D] stroke-[#0A0B0D]" />
                <span>{dict.hud3d.saveCtaLabel}</span>
              </div>
              <p className="text-sm sm:text-base font-extrabold text-white">
                {dict.hud3d.ctaSubtext}
              </p>
              <span dir="ltr" className="text-xs sm:text-sm font-extrabold tracking-wider text-[#FFD60A]">
                @maydan.6v6
              </span>
            </div>
          </div>
        )}

        {/* Subtle Muted @maydan.6v6 Caption Cleanly Outside/Below Pitch Boundary (12px, opacity 0.35) */}
        {!magicOverlay?.showCtaSaveCard && (
          <div
            data-testid="holosim-watermark"
            dir="ltr"
            className={`pointer-events-none absolute z-10 text-[12px] font-semibold tracking-wider text-white opacity-35 ${
              config.hideUi
                ? 'bottom-3 left-1/2 -translate-x-1/2'
                : 'bottom-1 end-3'
            }`}
          >
            @maydan.6v6
          </div>
        )}

        {/* Hidden AI Voiceover MP3/WAV File Input */}
        <input
          ref={voiceoverInputRef}
          data-testid="holosim-voiceover-file-input"
          type="file"
          accept="audio/*,.mp3,.wav"
          onChange={(e) => void handleVoiceoverFileChange(e)}
          className="hidden"
        />

        {/* Compact Floating Video Export Progress Badge (Rendered strictly outside the recorded 2D canvas) */}
        {videoExporting && (
          <div
            data-testid="holosim-export-progress"
            className="absolute top-16 start-3 z-40 rounded-lg bg-[#0A0B0D]/95 border border-[#FFD60A]/65 px-3 py-2 shadow-2xl flex items-center gap-2.5"
          >
            <Film className="w-4 h-4 text-[#FFD60A] shrink-0" />
            <div className="min-w-[126px]">
              <div className="flex items-center justify-between text-xs font-extrabold text-white">
                <span>{dict.controls.exportingVideo}</span>
                <span className="tabular-nums text-[#FFD60A]">{videoExportPct}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#34C759] transition-[width] duration-100"
                  style={{ width: `${videoExportPct}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              data-testid="holosim-export-cancel-btn"
              onClick={handleCancelVideoExport}
              className="px-2 py-1 rounded-md bg-[#FF3B30]/20 hover:bg-[#FF3B30]/35 border border-[#FF3B30]/55 text-[11px] font-extrabold text-[#FF8A80] whitespace-nowrap"
            >
              {dict.controls.cancelExport}
            </button>
          </div>
        )}

        {/* Export Unsupported Error Toast */}
        {videoExportError && !videoExporting && (
          <div className="absolute top-16 start-3 z-40 rounded-lg bg-[#0A0B0D]/95 border border-[#FF3B30]/60 px-3 py-2 shadow-xl flex items-center gap-2 text-xs font-bold text-[#FF8A80]">
            <span>{videoExportError}</span>
            <button
              type="button"
              onClick={() => setVideoExportError(null)}
              className="p-0.5 rounded hover:bg-white/10 text-white/80"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Non-Intrusive Lite Capture Mode FPS Prompt (< 35 FPS auto-trigger) */}
        {!config.hideUi && hud.suggestLiteCapture && !config.liteCaptureMode && (
          <div
            data-testid="holosim-lite-prompt"
            className="absolute top-20 end-3 z-30 max-w-xs rounded-xl bg-[#11151B]/95 border border-[#FFD60A]/50 p-3 shadow-xl"
          >
            <p className="text-xs text-[#F3F3EE]/90 leading-relaxed">{dict.litePrompt.message}</p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => updateConfig({ liteCaptureMode: true })}
                className="px-2.5 py-1 rounded-md bg-[#34C759] text-[#050608] text-xs font-extrabold whitespace-nowrap"
              >
                {dict.litePrompt.enable}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.dismissLitePrompt()}
                className="px-2.5 py-1 rounded-md bg-[#171C24] border border-[#272F3C] text-[#D1D5DB] text-xs font-bold whitespace-nowrap"
              >
                {dict.litePrompt.dismiss}
              </button>
            </div>
          </div>
        )}

        {/* Procedural Audio SFX & WAV Download Popover (Exact MAYDAN Matte Obsidian Card — ZERO backdrop-blur) */}
        {!config.hideUi && audioPopoverOpen && (
          <div
            data-testid="holosim-audio-popover"
            className={`absolute end-3 z-30 w-72 rounded-xl bg-[#0A0B0D]/97 border border-[#FFD60A]/50 p-3.5 shadow-2xl ${
              dockExpanded ? 'bottom-[196px] sm:bottom-[186px]' : 'bottom-[74px]'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Music2 className="w-4 h-4 text-[#FFD60A] shrink-0" />
                <h4 className="text-xs font-extrabold text-[#F3F3EE]">{dict.controls.audioPopoverTitle}</h4>
              </div>
              <button
                type="button"
                onClick={() => setAudioPopoverOpen(false)}
                className="p-0.5 rounded text-[#9CA3AF] hover:text-white hover:bg-[#171C24]"
                aria-label="Close"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-[#9CA3AF] leading-relaxed">
              {dict.controls.audioPopoverSub}
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => updateConfig({ audioEnabled: !config.audioEnabled })}
                className={`w-full py-1.5 px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 border ${
                  config.audioEnabled
                    ? 'bg-[#34C759]/20 border-[#34C759]/75 text-[#34C759]'
                    : 'bg-[#FFD60A]/15 border-[#FFD60A]/55 text-[#FFD60A] hover:bg-[#FFD60A]/25'
                }`}
              >
                {config.audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>{config.audioEnabled ? dict.controls.audioOn : dict.controls.generateAudio}</span>
              </button>
              <button
                type="button"
                data-testid="holosim-download-wav-btn"
                disabled={renderingWav}
                onClick={() => void handleDownloadAudioWav()}
                className="w-full py-1.5 px-3 rounded-lg bg-[#171C24] hover:bg-[#1E242E] border border-[#272F3C] text-xs font-extrabold text-[#F3F3EE] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-[#FFD60A]" />
                <span>{renderingWav ? dict.controls.renderingWav : dict.controls.downloadAudioWav}</span>
              </button>

              {/* AI Voiceover MP3/WAV Upload (Gain 1.0 over SFX 0.45) */}
              <div className="pt-2 mt-1 border-t border-[#1E242E] space-y-1.5">
                <button
                  type="button"
                  data-testid="holosim-popover-upload-voiceover-btn"
                  onClick={() => voiceoverInputRef.current?.click()}
                  className="w-full py-1.5 px-3 rounded-lg bg-[#171C24] hover:bg-[#1E242E] border border-[#FFD60A]/45 text-xs font-extrabold text-[#FFD60A] inline-flex items-center justify-center gap-1.5"
                >
                  <Mic className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{dict.controls.uploadVoiceover}</span>
                </button>
                {voiceoverInfo && (
                  <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#34C759]/15 border border-[#34C759]/50 text-[11px] font-bold text-[#34C759]">
                    <span className="truncate">
                      {dict.controls.voiceoverReady}: {voiceoverInfo.name} ({voiceoverInfo.durationSec.toFixed(1)}s)
                    </span>
                    <button
                      type="button"
                      onClick={handleRemoveVoiceover}
                      className="p-0.5 rounded hover:bg-white/10 text-[#FF8A80] shrink-0"
                      title={dict.controls.removeVoiceover}
                      aria-label={dict.controls.removeVoiceover}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {voiceoverError && (
                  <p className="text-[11px] font-bold text-[#FF8A80]">{voiceoverError}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Scriptable Camera & Scene Director Drawer (MAYDAN Stealth Obsidian — ZERO backdrop-blur) */}
        {!config.hideUi && scriptDrawerOpen && (
          <div
            data-testid="holosim-script-drawer"
            className={`absolute inset-x-2.5 z-30 mx-auto max-w-4xl rounded-xl bg-[#11151B]/98 border border-[#272F3C] shadow-2xl overflow-hidden flex flex-col max-h-[48vh] ${
              dockExpanded ? 'bottom-[196px] sm:bottom-[186px]' : 'bottom-[74px]'
            }`}
          >
            {/* Drawer Header */}
            <div className="px-3.5 py-2.5 border-b border-[#1E242E] flex flex-wrap items-center justify-between gap-2 bg-[#0A0B0D]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[#FFD60A] shrink-0" />
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#F3F3EE] truncate">
                    {dict.scriptEditor.title}
                  </h3>
                  {draftValidation.valid ? (
                    <span
                      data-testid="holosim-script-valid-badge"
                      className="px-2 py-0.5 rounded bg-[#34C759]/18 border border-[#34C759]/50 text-[10px] font-bold text-[#34C759] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        {dict.scriptEditor.validStatus} · {draftValidation.commands.length}{' '}
                        {dict.scriptEditor.commandsLabel}
                      </span>
                    </span>
                  ) : (
                    <span
                      data-testid="holosim-script-error-badge"
                      className="px-2 py-0.5 rounded bg-[#FF3B30]/18 border border-[#FF3B30]/55 text-[10px] font-bold text-[#FF3B30] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <AlertTriangle className="w-3 h-3" />
                      <span>
                        {dict.scriptEditor.errorStatus} ({draftValidation.errors.length})
                      </span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">{dict.scriptEditor.subtitle}</p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label={dict.scriptEditor.loadTemplate}
                  data-testid="holosim-script-template-select"
                  defaultValue=""
                  onChange={(e) => {
                    handleLoadScriptTemplate(e.target.value);
                    e.target.value = '';
                  }}
                  className="bg-[#0B0D10] border border-[#242B36] rounded-md px-2 py-1 text-[11px] font-bold text-[#FFD60A] max-w-[190px] truncate"
                >
                  <option value="" disabled>
                    {dict.scriptEditor.loadTemplate}
                  </option>
                  {Object.entries(dict.scriptEditor.templates).map(([key, label]) => (
                    <option key={key} value={key} className="bg-[#0B0D10] text-[#F3F3EE]">
                      {label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => void handleCopyScript()}
                  className="px-2 py-1 rounded-md bg-[#171C24] hover:bg-[#1E242E] border border-[#272F3C] text-[11px] font-bold text-[#E5E7EB] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  {scriptCopied ? <Check className="w-3 h-3 text-[#34C759]" /> : <Copy className="w-3 h-3" />}
                  <span className="hidden sm:inline">
                    {scriptCopied ? dict.scriptEditor.copied : dict.scriptEditor.copy}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handlePasteScript()}
                  className="px-2 py-1 rounded-md bg-[#171C24] hover:bg-[#1E242E] border border-[#272F3C] text-[11px] font-bold text-[#E5E7EB] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span className="hidden sm:inline">{dict.scriptEditor.paste}</span>
                </button>

                <button
                  type="button"
                  data-testid="holosim-script-close"
                  onClick={() => setScriptDrawerOpen(false)}
                  className="p-1 rounded-md text-[#9CA3AF] hover:text-white hover:bg-[#171C24]"
                  aria-label={dict.scriptEditor.close}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick-Insert Command Chips Row */}
            <div className="px-3.5 py-2 border-b border-[#1E242E] bg-[#0D1015] flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-[#9CA3AF] me-1 whitespace-nowrap">
                {dict.scriptEditor.quickInsertLabel}
              </span>
              {QUICK_CHIP_KEYS.map((chipKey) => (
                <button
                  key={chipKey}
                  type="button"
                  data-testid={`holosim-chip-${chipKey}`}
                  onClick={() => handleQuickInsertChip(chipKey)}
                  className="px-2 py-0.5 rounded-md bg-[#171C24] hover:bg-[#1E242E] border border-[#FFD60A]/35 text-[11px] font-extrabold text-[#FFD60A] whitespace-nowrap"
                >
                  {dict.scriptEditor.chips[chipKey as keyof typeof dict.scriptEditor.chips]}
                </button>
              ))}
            </div>

            {/* Multiline Monospace Script Editor (always LTR inside editor for timestamp/token alignment) */}
            <div className="p-3 flex-1 overflow-y-auto flex flex-col gap-2">
              <textarea
                ref={scriptTextareaRef}
                dir="ltr"
                rows={7}
                spellCheck={false}
                data-testid="holosim-script-textarea"
                value={draftScript}
                onChange={(e) => setDraftScript(e.target.value)}
                className="w-full min-h-[135px] bg-[#090B0E] border border-[#242B36] focus:border-[#FFD60A] focus:outline-none rounded-lg p-2.5 text-xs font-mono leading-relaxed text-[#F3F3EE] select-text resize-y"
              />

              {/* Live Line-Level Syntax Errors */}
              {!draftValidation.valid && (
                <div
                  data-testid="holosim-script-errors"
                  className="rounded-lg bg-[#FF3B30]/12 border border-[#FF3B30]/45 px-3 py-2 space-y-1 max-h-24 overflow-y-auto"
                >
                  {draftValidation.errors.map((err, i) => (
                    <p key={`${err.line}-${i}`} className="text-[11px] font-bold text-[#FF8A80]">
                      {dict.scriptEditor.linePrefix} {err.line}:{' '}
                      {isRtl ? err.messageAr : err.messageEn}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* Drawer Footer: Reset Default + Run Script */}
            <div className="px-3.5 py-2 border-t border-[#1E242E] bg-[#0A0B0D] flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid="holosim-script-reset"
                onClick={() => setDraftScript(DEFAULT_SCENARIO_SCRIPTS[config.scenarioId])}
                className="px-2.5 py-1.5 rounded-lg bg-[#171C24] hover:bg-[#1E242E] border border-[#272F3C] text-xs font-bold text-[#E5E7EB] whitespace-nowrap"
              >
                {dict.scriptEditor.resetDefault}
              </button>

              <button
                type="button"
                data-testid="holosim-script-run"
                disabled={!draftValidation.valid}
                onClick={handleRunScript}
                className={`px-4 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  draftValidation.valid
                    ? 'bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E]'
                    : 'bg-[#171C24] text-[#9CA3AF]/50 cursor-not-allowed'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                <span>{dict.scriptEditor.runScript}</span>
              </button>
            </div>
          </div>
        )}

        {/* Unified Floating Collapsible Bottom Director Dock — Exact MAYDAN HQ Obsidian Chrome (No backdrop-filter!) */}
        {!config.hideUi && (
          <div
            data-testid="holosim-director-dock"
            className="absolute bottom-4 inset-x-2.5 z-20 mx-auto max-w-5xl rounded-xl bg-[#0A0B0D]/95 border border-[#1E242E] shadow-2xl"
          >
            {/* Compact Dock Header / Timeline Row */}
            <div className="px-3 py-2 flex flex-wrap items-center gap-2">
              {/* Transport Controls */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="holosim-play-pause"
                  onClick={() => engineRef.current?.setPlaying(!hud.playing)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#34C759] hover:bg-[#2EB850] text-[#0B132B] text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap"
                  aria-label={hud.playing ? dict.controls.pause : dict.controls.play}
                >
                  {hud.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{hud.playing ? dict.controls.pause : dict.controls.play}</span>
                </button>
                <button
                  type="button"
                  data-testid="holosim-freeze"
                  onClick={() => engineRef.current?.toggleFreeze()}
                  className={`px-2 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap border ${
                    hud.frozen
                      ? 'bg-[#FFD60A]/20 border-[#FFD60A] text-[#FFD60A]'
                      : 'bg-white/5 border-white/15 text-white/85 hover:bg-white/10'
                  }`}
                  title={hud.frozen ? dict.controls.unfreeze : dict.controls.freeze}
                >
                  <Snowflake className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">
                    {hud.frozen ? dict.controls.unfreeze : dict.controls.freeze}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="holosim-restart"
                  onClick={() => engineRef.current?.restart()}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-white/85"
                  title={dict.controls.restart}
                  aria-label={dict.controls.restart}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Timeline Scrubber */}
              <div className="flex-1 min-w-[120px] flex items-center gap-2">
                <input
                  type="range"
                  aria-label="Timeline scrubber"
                  data-testid="holosim-scrubber"
                  min={0}
                  max={hud.duration}
                  step={0.05}
                  value={hud.simTime}
                  onChange={(e) => engineRef.current?.seekTo(Number(e.target.value))}
                  className="w-full accent-[#34C759] cursor-pointer h-1.5"
                />
                <span className="text-[11px] font-bold font-mono-tabular text-[#D1D5DB] whitespace-nowrap">
                  {hud.simTime.toFixed(1)}s / {hud.duration.toFixed(1)}s
                </span>
              </div>

              {/* Speed Pills (0.25x, 0.5x, 1.0x) */}
              <div className="flex items-center gap-0.5 rounded-lg bg-[#11151B] p-0.5 border border-[#1E242E] shrink-0">
                {SPEEDS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    data-testid={`holosim-speed-${sp}`}
                    onClick={() => updateConfig({ speed: sp })}
                    className={`px-2 py-1 rounded-md text-[11px] font-extrabold font-mono-tabular whitespace-nowrap ${
                      config.speed === sp
                        ? 'bg-[#F5B700] text-[#090B0E]'
                        : 'text-[#9CA3AF] hover:text-[#F3F3EE]'
                    }`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>

              {/* Quick Script Director Drawer Button right on primary dock bar */}
              <button
                type="button"
                data-testid="holosim-script-btn"
                onClick={() => {
                  setAudioPopoverOpen(false);
                  setScriptDrawerOpen((v) => !v);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap border shrink-0 ${
                  scriptDrawerOpen
                    ? 'bg-[#F5B700] text-[#090B0E] border-[#F5B700]'
                    : 'bg-[#171C24] hover:bg-[#1E242E] border-[#272F3C] text-[#F3F3EE]'
                }`}
              >
                <FileCode2 className={`w-3.5 h-3.5 ${scriptDrawerOpen ? 'text-[#090B0E]' : 'text-[#F5B700]'}`} />
                <span>{dict.controls.scriptBtn}</span>
              </button>

              {/* Prominent Procedural Audio SFX Split Toggle + WAV Popover Button */}
              <div className="inline-flex items-center rounded-lg overflow-hidden border border-[#FFD60A]/45 shrink-0">
                <button
                  type="button"
                  data-testid="holosim-toggle-audio"
                  onClick={() => updateConfig({ audioEnabled: !config.audioEnabled })}
                  className={`px-2.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap ${
                    config.audioEnabled
                      ? 'bg-[#34C759]/25 text-[#34C759]'
                      : 'bg-[#171C24] hover:bg-[#1E242E] text-[#FFD60A]'
                  }`}
                  title={config.audioEnabled ? dict.controls.audioOn : dict.controls.generateAudio}
                >
                  {config.audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <Music2 className="w-3.5 h-3.5" />}
                  <span>{config.audioEnabled ? dict.controls.audioActive : dict.controls.generateAudio}</span>
                </button>
                <button
                  type="button"
                  data-testid="holosim-audio-popover-btn"
                  onClick={() => {
                    setScriptDrawerOpen(false);
                    setAudioPopoverOpen((v) => !v);
                  }}
                  className={`px-1.5 py-1.5 border-s border-[#FFD60A]/30 ${
                    audioPopoverOpen
                      ? 'bg-[#FFD60A] text-[#0A0B0D]'
                      : 'bg-[#171C24] hover:bg-[#1E242E] text-[#FFD60A]'
                  }`}
                  title={dict.controls.downloadAudioWav}
                  aria-label={dict.controls.downloadAudioWav}
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Dedicated One-Click Direct Video Download Button */}
              <button
                type="button"
                data-testid="holosim-download-video-btn"
                disabled={videoExporting}
                onClick={handleStartVideoExport}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  videoExporting
                    ? 'bg-[#FFD60A]/30 text-[#FFD60A] border border-[#FFD60A]/60 cursor-wait'
                    : 'bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E]'
                }`}
                title={dict.controls.downloadVideo}
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {videoExporting
                    ? `${dict.controls.exportingVideo} ${videoExportPct}%`
                    : dict.controls.downloadVideo}
                </span>
              </button>

              {/* Collapse / Expand Dock Toggle */}
              <button
                type="button"
                data-testid="holosim-dock-toggle"
                onClick={() => setDockExpanded((v) => !v)}
                className="p-1.5 rounded-lg bg-[#171C24] hover:bg-[#1E242E] border border-[#272F3C] text-[#D1D5DB] shrink-0"
                title={dockExpanded ? dict.controls.collapseDock : dict.controls.expandDock}
                aria-label={dockExpanded ? dict.controls.collapseDock : dict.controls.expandDock}
              >
                {dockExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
            </div>

            {/* Expandable Full Director Controls */}
            {dockExpanded && (
              <div className="border-t border-[#1E242E] px-3 py-2 flex flex-col gap-2 max-h-[38vh] overflow-y-auto">
                {/* Row A: Scenario Selector + Pitch Format + One-Tap Pitch Theme Toggle + 5 Camera Pills */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={dict.controls.scenarioLabel}
                    data-testid="holosim-scenario-select"
                    value={config.scenarioId}
                    onChange={(e) => handleScenarioChange(e.target.value as HoloScenarioId)}
                    className="bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#F3F3EE] max-w-[220px] sm:max-w-[260px] truncate"
                  >
                    {scenarioOptions.map((id) => (
                      <option key={id} value={id} className="bg-[#0B0D10] text-[#F3F3EE]">
                        {dict.scenarios[id].title}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={dict.controls.pitchLabel}
                    data-testid="holosim-pitch-select"
                    value={config.pitchFormat}
                    onChange={(e) => updateConfig({ pitchFormat: e.target.value as HoloPitchFormat })}
                    className="bg-[#0B0D10] border border-[#242B36] rounded-lg px-2 py-1.5 text-xs font-bold text-[#FFD60A] whitespace-nowrap"
                  >
                    {PITCH_FORMATS.map((pf) => (
                      <option key={pf} value={pf} className="bg-[#0B0D10] text-[#F3F3EE]">
                        {dict.pitchFormats[pf]}
                      </option>
                    ))}
                  </select>

                  {/* One-Tap Pitch Theme Toggle (MAYDAN Obsidian DEFAULT <-> Dark Slate Studio) */}
                  <button
                    type="button"
                    data-testid="holosim-theme-toggle"
                    onClick={togglePitchTheme}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap border ${
                      config.pitchTheme === 'maydan_obsidian'
                        ? 'bg-[#171C24] border-[#FFD60A]/55 text-[#FFD60A] hover:bg-[#1E242E]'
                        : 'bg-[#121E3D] border-[#38BDF8]/55 text-[#38BDF8] hover:bg-[#192952]'
                    }`}
                    title={dict.controls.themeLabel}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{dict.pitchThemes[config.pitchTheme]}</span>
                  </button>

                  {/* 5 Camera Mode Pills */}
                  <div className="flex flex-wrap items-center gap-1 py-0.5">
                    {CAMERA_MODES.map((cm) => {
                      const active = config.cameraMode === cm;
                      return (
                        <button
                          key={cm}
                          type="button"
                          data-testid={`holosim-cam-${cm}`}
                          onClick={() =>
                            updateConfig({
                              cameraMode: cm,
                              fpvTargetPlayerId: cm === 'fpv' ? config.fpvTargetPlayerId : null,
                            })
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap border transition-colors ${
                            active
                              ? 'bg-[#FFD60A]/18 border-[#FFD60A]/75 text-[#FFD60A]'
                              : 'bg-[#171C24] border-[#272F3C] text-[#D1D5DB] hover:text-white hover:border-[#3A4557]'
                          }`}
                        >
                          {dict.cameras[cm]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Row B: Feature Toggles + Aspect Ratio + Lite Capture + Audio + Import JSON + Share Code */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="holosim-toggle-multiverse"
                      onClick={() => updateConfig({ multiverseEnabled: !config.multiverseEnabled })}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap border ${
                        config.multiverseEnabled
                          ? 'bg-[#34C759]/20 border-[#34C759]/70 text-[#34C759]'
                          : 'bg-white/5 border-white/12 text-white/65'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{dict.controls.multiverse}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="holosim-toggle-timer"
                      onClick={() => updateConfig({ decisionTimerEnabled: !config.decisionTimerEnabled })}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap border ${
                        config.decisionTimerEnabled
                          ? 'bg-[#FFD60A]/20 border-[#FFD60A]/70 text-[#FFD60A]'
                          : 'bg-white/5 border-white/12 text-white/65'
                      }`}
                    >
                      <Timer className="w-3 h-3" />
                      <span>{dict.controls.decisionTimer}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="holosim-toggle-visor"
                      onClick={() => updateConfig({ visorEnabled: !config.visorEnabled })}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap border ${
                        config.visorEnabled
                          ? 'bg-[#38BDF8]/20 border-[#38BDF8]/70 text-[#38BDF8]'
                          : 'bg-white/5 border-white/12 text-white/65'
                      }`}
                    >
                      <Camera className="w-3 h-3" />
                      <span>{dict.controls.visor}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="holosim-toggle-aspect"
                      onClick={toggleAspectMode}
                      className="px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap border bg-white/5 hover:bg-white/10 border-white/15 text-white"
                    >
                      {config.aspectMode === '9:16' ? (
                        <Smartphone className="w-3 h-3 text-[#34C759]" />
                      ) : (
                        <Maximize2 className="w-3 h-3 text-[#38BDF8]" />
                      )}
                      <span>
                        {config.aspectMode === '9:16'
                          ? dict.controls.aspectReels
                          : dict.controls.aspectWide}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="holosim-toggle-lite"
                      onClick={() => updateConfig({ liteCaptureMode: !config.liteCaptureMode })}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap border ${
                        config.liteCaptureMode
                          ? 'bg-[#FFD60A]/20 border-[#FFD60A]/70 text-[#FFD60A]'
                          : 'bg-white/5 border-white/12 text-white/75'
                      }`}
                    >
                      <Gauge className="w-3 h-3" />
                      <span>{dict.controls.liteCapture}</span>
                    </button>
                  </div>

                  {/* Right Actions: AI Voiceover Upload + Import JSON + Share Code */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center rounded-md overflow-hidden border border-[#FFD60A]/45">
                      <button
                        type="button"
                        data-testid="holosim-upload-voiceover-btn"
                        onClick={() => voiceoverInputRef.current?.click()}
                        className={`px-2.5 py-1 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                          voiceoverInfo
                            ? 'bg-[#34C759]/20 text-[#34C759] max-w-[220px]'
                            : 'bg-white/5 hover:bg-white/12 text-[#FFD60A]'
                        }`}
                        title={dict.controls.uploadVoiceover}
                      >
                        <Mic className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {voiceoverInfo
                            ? `${voiceoverInfo.name} (${voiceoverInfo.durationSec.toFixed(0)}s)`
                            : dict.controls.uploadVoiceover}
                        </span>
                      </button>
                      {voiceoverInfo && (
                        <button
                          type="button"
                          data-testid="holosim-remove-voiceover-btn"
                          onClick={handleRemoveVoiceover}
                          className="px-1.5 py-1 bg-[#FF3B30]/20 hover:bg-[#FF3B30]/35 text-[#FF8A80] border-s border-[#FFD60A]/30"
                          title={dict.controls.removeVoiceover}
                          aria-label={dict.controls.removeVoiceover}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      data-testid="holosim-import-json-btn"
                      onClick={() => {
                        setImportError(null);
                        setImportOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap bg-white/5 hover:bg-white/12 border border-white/15 text-white/90"
                    >
                      <FileJson className="w-3.5 h-3.5 text-[#38BDF8]" />
                      <span>{dict.controls.importJson}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="holosim-share-code-btn"
                      onClick={() => {
                        setShareError(null);
                        setShareTab('export');
                        setShareOpen(true);
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap bg-[#FFD60A] hover:bg-[#F5CB00] text-[#0B132B]"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{dict.controls.shareCode}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Shareable Coach Code Modal — MAYDAN Stealth Obsidian */}
      {shareOpen && (
        <div
          data-testid="holosim-share-modal"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-[#11151B] border border-[#262E3B] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#F3F3EE]">{dict.shareModal.title}</h2>
                <p className="text-xs text-[#9CA3AF] mt-0.5">{dict.shareModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="p-1 rounded-md text-[#9CA3AF] hover:text-white hover:bg-[#171C24]"
                aria-label={dict.shareModal.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex gap-1.5 rounded-lg bg-[#0B0D10] p-1 border border-[#1E242E]">
              <button
                type="button"
                data-testid="holosim-share-export-tab"
                onClick={() => setShareTab('export')}
                className={`flex-1 py-1.5 rounded-md text-xs font-bold ${
                  shareTab === 'export' ? 'bg-[#F5B700] text-[#090B0E]' : 'text-[#9CA3AF]'
                }`}
              >
                {dict.shareModal.exportTab}
              </button>
              <button
                type="button"
                data-testid="holosim-share-import-tab"
                onClick={() => setShareTab('import')}
                className={`flex-1 py-1.5 rounded-md text-xs font-bold ${
                  shareTab === 'import' ? 'bg-[#F5B700] text-[#090B0E]' : 'text-[#9CA3AF]'
                }`}
              >
                {dict.shareModal.importTab}
              </button>
            </div>

            {shareTab === 'export' ? (
              <div className="mt-4 space-y-3">
                <p className="text-[11px] font-semibold text-[#34C759]">
                  {dict.shareModal.includesScriptHint}
                </p>
                <div>
                  <label className="block text-[11px] font-bold text-[#9CA3AF] mb-1">
                    {dict.shareModal.codeLabel}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      readOnly
                      data-testid="holosim-share-code-output"
                      value={activeShareCode}
                      className="flex-1 bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs font-mono text-[#FFD60A]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(activeShareCode, 'code')}
                      className="px-3 py-2 rounded-lg bg-[#F5B700] text-[#090B0E] text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      {copiedKey === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'code' ? dict.shareModal.copied : dict.shareModal.copyCode}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#9CA3AF] mb-1">
                    {dict.shareModal.linkLabel}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={activeShareLink}
                      className="flex-1 bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs font-mono text-[#D1D5DB]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(activeShareLink, 'link')}
                      className="px-3 py-2 rounded-lg bg-[#171C24] hover:bg-[#1E242E] border border-[#272F3C] text-[#F3F3EE] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      {copiedKey === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'link' ? dict.shareModal.copied : dict.shareModal.copyLink}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <textarea
                  rows={3}
                  data-testid="holosim-share-code-input"
                  value={shareImportText}
                  onChange={(e) => {
                    setShareImportText(e.target.value);
                    setShareError(null);
                  }}
                  placeholder={dict.shareModal.pastePlaceholder}
                  className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg p-2.5 text-xs font-mono text-[#F3F3EE] placeholder:text-[#9CA3AF]/50"
                />
                {shareError && <p className="text-xs font-bold text-[#FF3B30]">{shareError}</p>}
                <button
                  type="button"
                  data-testid="holosim-share-apply-btn"
                  onClick={handleApplyShareCode}
                  className="w-full py-2 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] text-xs font-extrabold"
                >
                  {dict.shareModal.applyCode}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* One-Way Import JSON Formation Modal — MAYDAN Stealth Obsidian */}
      {importOpen && (
        <div
          data-testid="holosim-import-modal"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#11151B] border border-[#262E3B] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-[#F3F3EE]">{dict.importModal.title}</h2>
                <p className="text-xs text-[#9CA3AF] mt-0.5">{dict.importModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1 rounded-md text-[#9CA3AF] hover:text-white hover:bg-[#171C24]"
                aria-label={dict.importModal.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-[#171C24] hover:bg-[#1E242E] border border-[#272F3C] text-xs font-bold text-[#F3F3EE] inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-[#FFD60A]" />
                  <span>{dict.importModal.loadFile}</span>
                </button>
                <button
                  type="button"
                  data-testid="holosim-import-sample-btn"
                  onClick={() => {
                    setImportJsonText(SAMPLE_MAYDAN_7V7_JSON);
                    setImportError(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#171C24] hover:bg-[#1E242E] border border-[#FFD60A]/45 text-xs font-bold text-[#FFD60A]"
                >
                  {dict.importModal.sampleFormation}
                </button>
              </div>

              <textarea
                rows={7}
                data-testid="holosim-import-textarea"
                value={importJsonText}
                onChange={(e) => {
                  setImportJsonText(e.target.value);
                  setImportError(null);
                }}
                placeholder={dict.importModal.pastePlaceholder}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg p-2.5 text-xs font-mono text-[#F3F3EE] placeholder:text-[#9CA3AF]/50"
              />
              {importError && <p className="text-xs font-bold text-[#FF3B30]">{importError}</p>}

              <button
                type="button"
                data-testid="holosim-import-apply-btn"
                onClick={handleApplyImportedFormation}
                className="w-full py-2 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] text-xs font-extrabold"
              >
                {dict.importModal.applyFormation}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HoloSimModule;
