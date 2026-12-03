import React, { useEffect, useRef, useState } from 'react';
import {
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
  type ExportProgress,
  type WebCodecsCapability,
  detectWebCodecsSupport,
  exportReelToMp4,
  triggerBlobDownload,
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
  const [enableAbHookExport, setEnableAbHookExport] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [capability, setCapability] = useState<WebCodecsCapability | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const theme = getTheme(project.themeId);

  useEffect(() => {
    if (!open) return;
    void detectWebCodecsSupport().then(setCapability);
  }, [open]);

  if (!open) return null;

  const hookATitle =
    project.hookTitleVariantA ||
    project.scenes[0]?.title ||
    project.name;
  const hookBTitle =
    project.hookTitleVariantB ||
    project.launchPack?.coverTitles.curiosity ||
    `السر التكتيكي وراء ${project.name}`;

  const handleExportMp4 = async (): Promise<void> => {
    if (isExporting) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsExporting(true);
    setProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames: 1,
      percent: 1,
      etaSec: 0,
      engine: capability?.supported ? 'webcodecs' : 'mediarecorder',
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
        triggerBlobDownload(result.blob, seoFilename);
        pushToast(`تم تصدير الفيديو بنجاح (${seoFilename})`, 'success');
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
          triggerBlobDownload(res.blob, seoName);
        }

        if (!controller.signal.aborted) {
          pushToast('تم تصدير نسختي الاختبار (Hook A + Hook B) بنجاح 🎯', 'success');
        }
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'فشل تصدير الفيديو [EXPORT/ERROR]',
        'error'
      );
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
      });
      downloadStaticExport(blob, filename);
      pushToast('تم تصدير صورة الستوري التمهيدية مع إطار التصويت PNG 🔥', 'success');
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
              1080×1920 عمودي ·{' '}
              {capability?.supported
                ? 'محرك WebCodecs H.264/AAC (إطار بإطار بدون تقطيع)'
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
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#D0D8D3]">
                    {progress.phase === 'audio'
                      ? 'مكساج الصوت والمؤثرات...'
                      : progress.phase === 'muxing'
                      ? 'تغليف ملف MP4...'
                      : progress.phase === 'done'
                      ? 'اكتمل التصدير!'
                      : `رسم الإطار ${progress.currentFrame} من ${progress.totalFrames}`}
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
                  لقطة 1080×1920 مع بطاقة تشويقية ومنطقة «ضع ملصق التصويت هنا 👇» لتسخين التفاعل.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleExportStoryBridge()}
                className="rounded-lg border border-[#C9F73A]/50 bg-[#C9F73A]/15 py-2 text-xs font-bold text-[#C9F73A] hover:bg-[#C9F73A]/25"
              >
                تصدير صورة ستوري تمهيدية (PNG)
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
