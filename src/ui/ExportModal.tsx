import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Share2,
  Split,
  X,
} from 'lucide-react';
import { ViralLaunchpadPanel } from '../components/ViralLaunchpadPanel';
import { getTheme } from '../engine/themes';
import {
  ExportError,
  type ExportProgress,
  type ExportResult,
  type WebCodecsCapability,
  detectWebCodecsSupport,
  exportReelToMp4,
  formatTechnicalError,
} from '../export/mp4Exporter';
import {
  downloadStaticExport,
  exportCarouselSlidesPng,
  exportReelCoverPng,
  exportStoryBridgePng,
} from '../export/staticExports';
import type { ReelProject } from '../schema/projectSchema';
import { useStudioStore } from '../store/useStudioStore';
import { buildSeoMp4Filename } from '../utils/viralAudit';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

interface CompletedExportItem {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  fps: 30 | 60;
  codec: string;
  engine: 'webcodecs' | 'mediarecorder';
  audioIncluded: boolean;
  downgradedTo720p: boolean;
}

interface ExportErrorState {
  summary: string;
  technicalDetail: string;
  isCancelled: boolean;
}

function formatFileSizeMb(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function matchFilenameToMime(baseMp4Filename: string, mimeType: string): string {
  if (mimeType.toLowerCase().includes('webm')) {
    return baseMp4Filename.replace(/\.mp4$/i, '.webm');
  }
  return baseMp4Filename;
}

function triggerDownloadFromExistingUrl(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function parseExportError(err: unknown, wasUserCancelled: boolean): ExportErrorState {
  if (wasUserCancelled) {
    return {
      summary: 'تم إيقاف التصدير بناءً على طلبك.',
      technicalDetail: 'User cancelled export via AbortController.',
      isCancelled: true,
    };
  }

  if (err instanceof ExportError) {
    return {
      summary: err.message,
      technicalDetail: `${err.code}: ${err.technicalDetail}`,
      isCancelled: err.isCancelled,
    };
  }

  const errObj = err as Partial<{ code: string; technicalDetail: string; isCancelled: boolean }> | null;
  if (errObj && typeof errObj === 'object' && typeof errObj.technicalDetail === 'string') {
    return {
      summary: err instanceof Error ? err.message : 'فشل تصدير الفيديو.',
      technicalDetail: `${errObj.code ?? 'EXPORT/ERROR'}: ${errObj.technicalDetail}`,
      isCancelled: Boolean(errObj.isCancelled),
    };
  }

  return {
    summary:
      err instanceof Error && err.message
        ? err.message
        : 'فشل تصدير الفيديو بسبب خطأ تقني غير متوقع.',
    technicalDetail: formatTechnicalError(err),
    isCancelled: false,
  };
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, onClose }) => {
  const {
    project,
    currentTimeMs,
    broadcastEqEnabled,
    sfxEnabled,
    freezeImages,
    commitProject,
    pushToast,
  } = useStudioStore();

  const [fps, setFps] = useState<30 | 60>(60);
  const [showProfileCrop, setShowProfileCrop] = useState(true);
  const [hideStoryGuideText, setHideStoryGuideText] = useState(false);
  const [enableAbHookExport, setEnableAbHookExport] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [capability, setCapability] = useState<WebCodecsCapability | null>(null);
  const [exportError, setExportError] = useState<ExportErrorState | null>(null);
  const [completedExports, setCompletedExports] = useState<CompletedExportItem[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const completedUrlsRef = useRef<string[]>([]);
  const theme = getTheme(project.themeId);

  const revokeCompletedUrls = (): void => {
    for (const url of completedUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    completedUrlsRef.current = [];
  };

  useEffect(() => {
    if (!open) {
      revokeCompletedUrls();
      setCompletedExports([]);
      setExportError(null);
      return;
    }
    let active = true;
    void detectWebCodecsSupport(fps).then((cap) => {
      if (active) setCapability(cap);
    });
    return () => {
      active = false;
    };
  }, [open, fps]);

  useEffect(() => {
    return () => {
      revokeCompletedUrls();
    };
  }, []);

  if (!open) return null;

  const hookATitle =
    project.hookTitleVariantA ||
    project.scenes[0]?.title ||
    project.name;
  const hookBTitle =
    project.hookTitleVariantB ||
    project.launchPack?.coverTitles.curiosity ||
    `السر التكتيكي وراء ${project.name}`;

  const registerCompletedExport = (
    result: ExportResult,
    desiredSeoMp4Filename: string
  ): CompletedExportItem => {
    const finalFilename = matchFilenameToMime(desiredSeoMp4Filename, result.mimeType);
    const url = URL.createObjectURL(result.blob);
    completedUrlsRef.current.push(url);

    const item: CompletedExportItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      url,
      filename: finalFilename,
      mimeType: result.mimeType,
      sizeBytes: result.blob.size,
      width: result.width ?? 1080,
      height: result.height ?? 1920,
      fps: result.fps ?? fps,
      codec: result.codec ?? (result.engine === 'webcodecs' ? 'avc1' : result.mimeType),
      engine: result.engine,
      audioIncluded: result.audioIncluded !== false,
      downgradedTo720p: Boolean(result.downgradedTo720p),
    };

    setCompletedExports((prev) => [...prev, item]);
    // Best-effort automatic download (the persistent direct download button stays visible below)
    try {
      triggerDownloadFromExistingUrl(url, finalFilename);
    } catch {
      // Mobile browsers that block async auto-downloads can tap the direct download button
    }
    return item;
  };

  const handleExportMp4 = async (): Promise<void> => {
    if (isExporting) return;
    const controller = new AbortController();
    abortRef.current = controller;

    revokeCompletedUrls();
    setCompletedExports([]);
    setExportError(null);
    setIsExporting(true);
    setProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames: 1,
      percent: 1,
      etaSec: 0,
      engine: capability?.supported ? 'webcodecs' : 'mediarecorder',
      width: capability?.selectedVideoConfig?.width ?? 1080,
      height: capability?.selectedVideoConfig?.height ?? 1920,
      fps,
      codec: capability?.selectedVideoConfig?.codec,
      downgradedTo720p: capability?.selectedVideoConfig?.downgradedTo720p,
    });

    try {
      if (!enableAbHookExport) {
        const seoFilename = buildSeoMp4Filename(project);
        const result = await exportReelToMp4(project, {
          fps,
          enableBroadcastEq: broadcastEqEnabled,
          enableSfx: sfxEnabled,
          assets: { freezeImages },
          signal: controller.signal,
          onProgress: setProgress,
        });
        const saved = registerCompletedExport(result, seoFilename);
        pushToast(
          saved.downgradedTo720p
            ? `تم التصدير بنجاح بدقة 720p@${saved.fps}fps (${saved.filename})`
            : `تم تصدير الفيديو بنجاح (${saved.filename})`,
          'success'
        );
      } else {
        // 5.3 A/B Hook Tester (Trial Reels Sequential Batch Export)
        const variants: Array<{ suffix: 'hook-A' | 'hook-B'; title: string }> = [
          { suffix: 'hook-A', title: hookATitle },
          { suffix: 'hook-B', title: hookBTitle },
        ];

        for (const variant of variants) {
          if (controller.signal.aborted) break;
          const variantProject: ReelProject = {
            ...project,
            scenes: project.scenes.map((sc, idx) =>
              idx === 0 ? { ...sc, title: variant.title } : sc
            ),
          };
          const seoName = buildSeoMp4Filename(variantProject, variant.suffix);
          const res = await exportReelToMp4(variantProject, {
            fps,
            enableBroadcastEq: broadcastEqEnabled,
            enableSfx: sfxEnabled,
            assets: { freezeImages },
            signal: controller.signal,
            onProgress: setProgress,
          });
          registerCompletedExport(res, seoName);
        }

        if (!controller.signal.aborted) {
          pushToast('تم تصدير نسختي الاختبار (Hook A + Hook B) بنجاح 🎯', 'success');
        }
      }
    } catch (err) {
      const parsed = parseExportError(err, controller.signal.aborted);
      setExportError(parsed);
      setProgress(null);
      pushToast(parsed.summary, parsed.isCancelled ? 'info' : 'error');
    } finally {
      abortRef.current = null;
      setIsExporting(false);
    }
  };

  const handleExportCover = async (): Promise<void> => {
    try {
      const { blob, filename } = await exportReelCoverPng(project, currentTimeMs, {
        showProfileSafeFrame: showProfileCrop,
        assets: { freezeImages },
      });
      downloadStaticExport(blob, filename);
      pushToast('تم تنزيل غلاف الريل 1080×1920 PNG', 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'تعذر تصدير الغلاف [EXPORT/PNG_ERROR]',
        'error'
      );
    }
  };

  const handleExportStoryBridge = async (): Promise<void> => {
    try {
      const { blob, filename } = await exportStoryBridgePng(project, currentTimeMs, {
        assets: { freezeImages },
        hideGuideText: hideStoryGuideText,
      });
      downloadStaticExport(blob, filename);
      pushToast(
        hideStoryGuideText
          ? 'تم تصدير الستوري بإطار تصويت فارغ وجاهز لملصق إنستغرام'
          : 'تم تصدير صورة الستوري التمهيدية مع دليل التصويت PNG',
        'success'
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'تعذر تصدير صورة الستوري [EXPORT/PNG_ERROR]',
        'error'
      );
    }
  };

  const handleExportCarousel = async (): Promise<void> => {
    try {
      const slides = await exportCarouselSlidesPng(project, { freezeImages });
      for (const slide of slides) {
        downloadStaticExport(slide.blob, slide.filename);
      }
      pushToast(`تم تصدير ${slides.length} شريحة كاروسيل 1080×1350 PNG`, 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'تعذر تصدير شرائح الكاروسيل [EXPORT/PNG_ERROR]',
        'error'
      );
    }
  };

  const detectedResLabel = capability?.selectedVideoConfig
    ? `${capability.selectedVideoConfig.width}×${capability.selectedVideoConfig.height}`
    : '1080×1920';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 md:p-5"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#242B27] bg-[#111513]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#242B27] px-5 py-3.5">
          <div>
            <h2 id="export-modal-title" className="text-base font-bold text-[#F4F7F5]">
              منصة الإطلاق الفيرال والتصدير الاحترافي (Viral Launchpad & Pro Export)
            </h2>
            <p className="mt-0.5 text-xs text-[#8A948E]">
              {detectedResLabel} عمودي ·{' '}
              {capability?.supported && capability.selectedVideoConfig
                ? `محرك WebCodecs (${capability.selectedVideoConfig.codec} · ${fps}fps${
                    capability.selectedVideoConfig.downgradedTo720p ? ' · 720p تلقائي للتوافق' : ''
                  }${capability.audioCodecSupported ? ' · AAC 48kHz' : ' · فيديو فقط'})`
                : 'وضع MediaRecorder البديل التلقائي'}{' '}
              · اسم الملف: <code className="text-[#C9F73A]">{buildSeoMp4Filename(project)}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isExporting) abortRef.current?.abort();
              onClose();
            }}
            aria-label="إغلاق نافذة التصدير"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#242B27] text-[#B5BDB8] hover:text-[#F4F7F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          {/* 1. Video MP4 Export + A/B Hook Tester */}
          <div className="flex flex-col gap-3 rounded-xl border border-[#242B27] bg-[#141916] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-bold text-[#F4F7F5]">
                <Film className="h-4 w-4 text-[#C9F73A]" />
                تصدير فيديو MP4 محلي (Offline Frame-by-Frame Render)
              </span>
              <div className="flex items-center gap-1 rounded-lg bg-[#0B0D0C] p-1">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setFps(60)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    fps === 60 ? 'text-[#0B0D0C]' : 'text-[#8A948E]'
                  }`}
                  style={fps === 60 ? { backgroundColor: theme.accent } : undefined}
                >
                  60fps فائق
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => setFps(30)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold ${
                    fps === 30 ? 'text-[#0B0D0C]' : 'text-[#8A948E]'
                  }`}
                  style={fps === 30 ? { backgroundColor: theme.accent } : undefined}
                >
                  30fps سريع
                </button>
              </div>
            </div>

            {/* A/B Hook Tester Toggle (Instagram Trial Reels) */}
            <div className="rounded-lg border border-[#242B27] bg-[#0B0D0C] p-3">
              <label className="flex cursor-pointer items-center justify-between text-xs font-bold text-[#E4EAE6]">
                <span className="flex items-center gap-1.5">
                  <Split className="h-3.5 w-3.5 text-[#C9F73A]" />
                  اختبار A/B للهوك الافتتاحي (تصدير نسختين Hook-A و Hook-B لـ Trial Reels)
                </span>
                <input
                  type="checkbox"
                  checked={enableAbHookExport}
                  onChange={(e) => setEnableAbHookExport(e.target.checked)}
                  className="accent-[#C9F73A]"
                />
              </label>

              {enableAbHookExport && (
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-[#8A948E]">
                      عنوان الهوك A (النسخة الأولى -hook-A.mp4)
                    </label>
                    <input
                      type="text"
                      value={hookATitle}
                      onChange={(e) =>
                        commitProject((p) => ({ ...p, hookTitleVariantA: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#8A948E]">
                      عنوان الهوك B البديل (النسخة الثانية -hook-B.mp4)
                    </label>
                    <input
                      type="text"
                      value={hookBTitle}
                      onChange={(e) =>
                        commitProject((p) => ({ ...p, hookTitleVariantB: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
                    />
                  </div>
                </div>
              )}
            </div>

            {progress && (
              <div className="rounded-xl border border-[#242B27] bg-[#0B0D0C] p-3">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#D0D8D3]">
                    {progress.phase === 'preparing'
                      ? 'فحص دعم الكوديك وتجهيز المحرك...'
                      : progress.phase === 'audio'
                      ? 'مكساج الصوت والمؤثرات (48kHz)...'
                      : progress.phase === 'muxing'
                      ? 'دمج الصوت وتغليف ملف MP4...'
                      : progress.phase === 'done'
                      ? 'اكتمل التصدير بنجاح!'
                      : `رسم وضغط الإطار ${progress.currentFrame} من ${progress.totalFrames}`}
                    {progress.width && progress.height && (
                      <span className="mr-1.5 text-[11px] text-[#8A948E]">
                        ({progress.width}×{progress.height} · {progress.fps ?? fps}fps
                        {progress.downgradedTo720p ? ' · نزول تلقائي 720p' : ''})
                      </span>
                    )}
                  </span>
                  <span className="font-mono-tabular text-[#C9F73A]">
                    {progress.percent}% · متبقي {progress.etaSec}s
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#1E2420]">
                  <div
                    className="h-full transition-all"
                    style={{ width: `${progress.percent}%`, backgroundColor: theme.accent }}
                  />
                </div>
              </div>
            )}

            {/* Explicit Error / Cancellation Panel — Never fails silently */}
            {exportError && (
              <div
                role="alert"
                className={`rounded-xl border p-3.5 text-xs ${
                  exportError.isCancelled
                    ? 'border-[#EAB308]/40 bg-[#1F1B0D] text-[#FDE68A]'
                    : 'border-[#FF455E]/50 bg-[#1E0F13] text-[#FDA4AF]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="space-y-1">
                      <p className="font-bold">{exportError.summary}</p>
                      <p
                        dir="ltr"
                        className="font-mono-tabular break-all rounded-md bg-black/40 px-2 py-1 text-[11px] text-[#F8FAFC]/85"
                      >
                        {exportError.technicalDetail}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="إغلاق رسالة الخطأ"
                    onClick={() => setExportError(null)}
                    className="shrink-0 opacity-70 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Direct Download Card(s) — Always visible after export completion (crucial on Android/Tablet Chrome) */}
            {completedExports.length > 0 && (
              <div className="flex flex-col gap-2.5 rounded-xl border border-[#C9F73A]/40 bg-[#101A12] p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#C9F73A]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>الفيديو جاهز للحفظ — اضغط على زر التحميل المباشر أدناه:</span>
                </div>
                {completedExports.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#243227] bg-[#0B0D0C] p-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p dir="ltr" className="truncate font-mono-tabular text-xs font-semibold text-[#F4F7F5]">
                        {item.filename}
                      </p>
                      <p className="text-[11px] text-[#8A948E]">
                        {item.width}×{item.height} · {item.fps}fps · {formatFileSizeMb(item.sizeBytes)} ·{' '}
                        {item.engine === 'webcodecs' ? `WebCodecs (${item.codec})` : 'MediaRecorder'}
                        {item.downgradedTo720p ? ' · تم التحويل تلقائياً إلى 720p@60fps للتوافق' : ''}
                        {!item.audioIncluded ? ' · بدون صوت (AAC غير مدعوم على المتصفح)' : ''}
                      </p>
                    </div>
                    <a
                      href={item.url}
                      download={item.filename}
                      className="inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold text-[#0B0D0C] transition-opacity hover:opacity-90"
                      style={{ backgroundColor: theme.accent }}
                    >
                      <Download className="h-4 w-4" />
                      <span>تحميل الملف الآن</span>
                    </a>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleExportMp4()}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold text-[#0B0D0C] disabled:opacity-50"
                style={{ backgroundColor: theme.accent }}
              >
                <Download className="h-4 w-4" />
                <span>
                  {isExporting
                    ? 'جاري التصدير...'
                    : enableAbHookExport
                    ? `تصدير نسختي الاختبار A/B MP4 (${fps}fps)`
                    : `تصدير MP4 باسم SEO (${fps}fps)`}
                </span>
              </button>
              {isExporting && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="rounded-xl border border-[#FF455E] px-4 py-2.5 text-xs font-bold text-[#FF455E]"
                >
                  إلغاء
                </button>
              )}
            </div>
          </div>

          {/* 2. Static Cover, Story Bridge PNG & Carousel Suite */}
          <div className="grid gap-3 sm:grid-cols-3">
            {/* Cover PNG */}
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-[#242B27] bg-[#141916] p-3.5">
              <div>
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#F4F7F5]">
                  <ImageIcon className="h-4 w-4 text-[#C9F73A]" />
                  غلاف الريل (1080×1920)
                </span>
                <label className="mt-2 flex items-center justify-between text-[11px] text-[#B5BDB8]">
                  <span>إطار القص المربع 1:1 للبروفايل</span>
                  <input
                    type="checkbox"
                    checked={showProfileCrop}
                    onChange={(e) => setShowProfileCrop(e.target.checked)}
                    className="accent-[#C9F73A]"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => void handleExportCover()}
                className="mt-1 rounded-lg border border-[#2A332E] bg-[#0F1311] py-2 text-xs font-semibold text-[#F4F7F5] hover:border-[#C9F73A]"
              >
                تنزيل غلاف PNG
              </button>
            </div>

            {/* Story Bridge PNG Exporter */}
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-[#242B27] bg-[#141916] p-3.5">
              <div>
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#F4F7F5]">
                  <Share2 className="h-4 w-4 text-[#C9F73A]" />
                  ستوري تمهيدية + إطار تصويت
                </span>
                <p className="mt-1 text-[11px] text-[#8A948E]">
                  بطاقة عنوان مشدودة وإطار منقط متناسق لملصق التصويت الأصلي في إنستغرام.
                </p>
                <label className="mt-2 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#242B27] bg-[#0B0D0C] px-2.5 py-1.5 text-[11px] text-[#D0D8D3]">
                  <span>إخفاء نص الدليل قبل الحفظ</span>
                  <input
                    type="checkbox"
                    data-testid="toggle-hide-story-guide"
                    checked={hideStoryGuideText}
                    onChange={(e) => setHideStoryGuideText(e.target.checked)}
                    className="accent-[#FACC15]"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() => void handleExportStoryBridge()}
                className="rounded-lg border border-[#FACC15]/50 bg-[#FACC15]/15 py-2 text-xs font-bold text-[#FACC15] hover:bg-[#FACC15]/25"
              >
                {hideStoryGuideText
                  ? 'تصدير ستوري نظيفة لملصق التصويت (PNG)'
                  : 'تصدير صورة ستوري تمهيدية (PNG)'}
              </button>
            </div>

            {/* Carousel PNGs */}
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-[#242B27] bg-[#141916] p-3.5">
              <div>
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#F4F7F5]">
                  <Layers className="h-4 w-4 text-[#C9F73A]" />
                  شرائح الكاروسيل (1080×1350)
                </span>
                <p className="mt-1 text-[11px] text-[#8A948E]">
                  تحويل {project.scenes.length} مشاهد إلى صور PNG مع مؤشر «← اسحب».
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleExportCarousel()}
                className="rounded-lg border border-[#2A332E] bg-[#0F1311] py-2 text-xs font-semibold text-[#F4F7F5] hover:border-[#C9F73A]"
              >
                تنزيل كل الشرائح PNG
              </button>
            </div>
          </div>

          {/* 3. Viral Launchpad & Audit Score Panel */}
          <ViralLaunchpadPanel />
        </div>
      </div>
    </div>
  );
};
