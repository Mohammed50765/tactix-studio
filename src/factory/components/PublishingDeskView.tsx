import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Clipboard, Download, FileText, Film, MessageCircle, Send, Video } from 'lucide-react';
import type { BrandPack, IdeaRecord, ReelLanguage } from '../types';
import { buildPublishingKit, formatPublishingKitMarkdown } from '../publishingKit';

interface PublishingDeskViewProps {
  ideas: IdeaRecord[];
  selectedIdea: IdeaRecord | null;
  brandPack: BrandPack;
  language: ReelLanguage;
  onSelectIdea: (idea: IdeaRecord) => void;
  onOpenStudio: (idea: IdeaRecord) => void;
  onOpenRenderer: (idea: IdeaRecord) => void;
  onNotify: (message: string) => void;
}

const CHECKLIST = [
  { id: 'script', ar: 'مراجعة السكربت والوعد الافتتاحي', en: 'Review the script and opening promise' },
  { id: 'visual', ar: 'معاينة حركة اللاعبين والكاميرا', en: 'Review player motion and camera shots' },
  { id: 'voice', ar: 'سماع التعليق والمؤثرات كاملة', en: 'Listen to the complete voiceover and effects' },
  { id: 'subs', ar: 'تدقيق الترجمة وتوقيتها', en: 'Check subtitles and timing' },
  { id: 'cover', ar: 'اختيار الغلاف النهائي', en: 'Choose the final cover' },
  { id: 'export', ar: 'فحص ملف الفيديو بعد التصدير', en: 'Verify the exported video file' },
  { id: 'post', ar: 'إضافة الوصف والوسوم والتعليق المثبّت', en: 'Add caption, hashtags, and pinned comment' },
] as const;

function getChecklistStorageKey(ideaId: string | undefined): string | null {
  return ideaId ? 'maydan_publishing_checklist_v1:' + ideaId : null;
}

function readStoredChecklist(storageKey: string | null): Record<string, boolean> {
  if (!storageKey || typeof window === 'undefined') return {};
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
    const stored = raw as Record<string, unknown>;
    return CHECKLIST.reduce<Record<string, boolean>>((result, item) => {
      result[item.id] = stored[item.id] === true;
      return result;
    }, {});
  } catch {
    return {};
  }
}

function safeFilename(value: string): string {
  const cleaned = value.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').slice(0, 60);
  return cleaned || 'maydan_publishing_kit';
}

function normalizeEscapedLineBreaks(value: string): string {
  return value.replace(/\\n/g, '\n');
}

export const PublishingDeskView: React.FC<PublishingDeskViewProps> = ({
  ideas,
  selectedIdea,
  brandPack,
  language,
  onSelectIdea,
  onOpenStudio,
  onOpenRenderer,
  onNotify,
}) => {
  const isEn = language === 'en';
  const checklistKey = getChecklistStorageKey(selectedIdea?.id);
  const [checklistState, setChecklistState] = useState(() => ({
    key: checklistKey,
    values: readStoredChecklist(checklistKey),
  }));
  const checked = checklistState.key === checklistKey ? checklistState.values : {};

  useEffect(() => {
    if (!checklistKey) return;
    if (checklistState.key !== checklistKey) {
      setChecklistState({ key: checklistKey, values: readStoredChecklist(checklistKey) });
      return;
    }
    try {
      window.localStorage.setItem(checklistKey, JSON.stringify(checklistState.values));
    } catch {
      // Keep the checklist usable when browser storage is disabled or full.
    }
  }, [checklistKey, checklistState]);
  const kit = useMemo(
    () => selectedIdea ? buildPublishingKit(selectedIdea, language, brandPack) : null,
    [selectedIdea, language, brandPack]
  );
  const completedCount = CHECKLIST.filter((item) => checked[item.id]).length;

  const copy = async (label: string, value: string): Promise<void> => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(value);
      onNotify(isEn ? `${label} copied.` : `تم نسخ ${label}.`);
    } catch {
      onNotify(isEn ? 'Clipboard permission is unavailable in this browser.' : 'تعذر الوصول إلى الحافظة في هذا المتصفح.');
    }
  };

  const getExportMarkdown = (): string | null => {
    if (!selectedIdea || !kit) return null;
    const exportKit = {
      ...kit,
      voiceoverScript: normalizeEscapedLineBreaks(kit.voiceoverScript),
      caption: normalizeEscapedLineBreaks(kit.caption),
      pinnedComment: normalizeEscapedLineBreaks(kit.pinnedComment),
      finalRule: normalizeEscapedLineBreaks(kit.finalRule),
    };
    return formatPublishingKitMarkdown(exportKit);
  };

  const copyCompleteKit = async (): Promise<void> => {
    const markdown = getExportMarkdown();
    if (markdown) await copy(isEn ? 'complete publishing kit' : 'ملف النشر الكامل', markdown);
  };

  const downloadKit = (): void => {
    const markdown = getExportMarkdown();
    if (!selectedIdea || !kit || !markdown) return;
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${safeFilename(kit.title)}_publishing_kit.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    onNotify(isEn ? 'Publishing kit downloaded.' : 'تم تنزيل ملف تجهيز النشر.');
  };

  const card = (title: string, value: string, label: string, icon: React.ReactNode = null, dir: 'rtl' | 'ltr' = isEn ? 'ltr' : 'rtl') => {
    const normalizedValue = normalizeEscapedLineBreaks(value);
    return (
      <section className="min-w-0 rounded-xl border border-white/[0.08] bg-[#12161D] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#F4F5F7]">{icon}{title}</h3>
          <button type="button" onClick={() => void copy(label, normalizedValue)} className="inline-flex items-center gap-1 rounded-lg border border-[#F5C518]/30 px-2.5 py-1.5 text-[11px] font-bold text-[#F5C518] hover:bg-[#F5C518]/10">
            <Clipboard className="h-3.5 w-3.5" />{isEn ? 'Copy' : 'نسخ'}
          </button>
        </div>
        <p dir={dir} className="whitespace-pre-wrap break-words text-xs leading-7 text-[#CBD5E1]">{normalizedValue || (isEn ? 'Not prepared yet.' : 'لم يتم تجهيزه بعد.')}</p>
      </section>
    );
  };

  if (!selectedIdea || !kit) {
    return (
      <div className="mx-auto max-w-[1100px] rounded-2xl border border-white/[0.08] bg-[#12161D] p-6 sm:p-10 text-center space-y-4">
        <Send className="mx-auto h-8 w-8 text-[#F5C518]" />
        <h1 className="text-xl font-black text-[#F4F5F7]">{isEn ? 'MAYDAN Publishing Desk' : 'مركز نشر MAYDAN'}</h1>
        <p className="text-sm text-[#94A3B8]">{isEn ? 'Select an idea to prepare its caption, voiceover, cover, and publishing checklist.' : 'اختر فكرة لتجهيز الوصف والسكربت والغلاف وقائمة النشر.'}</p>
        <select aria-label={isEn ? 'Select an idea' : 'اختيار فكرة'} defaultValue="" onChange={(event) => {
          const idea = ideas.find((item) => item.id === event.target.value);
          if (idea) onSelectIdea(idea);
        }} className="mx-auto w-full max-w-xl rounded-lg border border-white/[0.12] bg-[#090B0E] px-3 py-2.5 text-sm text-[#F4F5F7]">
          <option value="" disabled>{isEn ? 'Choose from the idea bank…' : 'اختر من بنك الأفكار…'}</option>
          {ideas.slice(0, 100).map((idea) => <option key={idea.id} value={idea.id}>#{idea.serialNumber} · {idea.title}</option>)}
        </select>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1360px] space-y-5">
      <header className="rounded-2xl border border-white/[0.08] bg-[#12161D] p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold text-[#94A3B8]">
              <span className="text-[#F5C518]">MAYDAN · PUBLISHING DESK</span>
              <span>·</span><span>{kit.pitchFormat}</span>
              <span>·</span><span>{kit.sceneCount} {isEn ? 'scenes' : 'مشاهد'}</span>
              {kit.durationSec !== null && <><span>·</span><span>{kit.durationSec.toFixed(1)}s</span></>}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-[#F4F5F7]" dir={isEn ? 'ltr' : 'rtl'}>{kit.title}</h1>
            <p className="text-xs leading-6 text-[#94A3B8]" dir={isEn ? 'ltr' : 'rtl'}>{kit.audiencePitch || kit.brandTagline}</p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <select aria-label={isEn ? 'Change selected idea' : 'تغيير الفكرة'} value={selectedIdea.id} onChange={(event) => {
              const idea = ideas.find((item) => item.id === event.target.value);
              if (idea) onSelectIdea(idea);
            }} className="max-w-[230px] rounded-lg border border-white/[0.12] bg-[#090B0E] px-2.5 py-2 text-xs text-[#F4F5F7]">
              {ideas.slice(0, 100).map((idea) => <option key={idea.id} value={idea.id}>#{idea.serialNumber} · {idea.title}</option>)}
            </select>
            <button type="button" onClick={downloadKit} className="inline-flex items-center gap-2 rounded-lg bg-[#F5C518] px-3 py-2 text-xs font-black text-[#090B0E] hover:bg-[#E9B90D]">
              <Download className="h-4 w-4" />{isEn ? 'Download kit' : 'تنزيل ملف النشر'}
            </button>
            <button type="button" onClick={() => void copyCompleteKit()} className="inline-flex items-center gap-2 rounded-lg border border-[#F5C518]/35 px-3 py-2 text-xs font-bold text-[#F5C518] hover:bg-[#F5C518]/10">
              <Clipboard className="h-4 w-4" />{isEn ? 'Copy full kit' : 'نسخ ملف النشر كاملاً'}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
          <button type="button" onClick={() => onOpenStudio(selectedIdea)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-2 text-xs font-bold text-[#CBD5E1] hover:border-[#F5C518]/50">
            <ArrowLeft className="h-3.5 w-3.5" />{isEn ? 'Edit script' : 'تعديل السكربت'}
          </button>
          <button type="button" onClick={() => onOpenRenderer(selectedIdea)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5C518]/15 border border-[#F5C518]/35 px-3 py-2 text-xs font-black text-[#F5C518] hover:bg-[#F5C518]/20">
            <Video className="h-3.5 w-3.5" />{isEn ? 'Open 3D renderer' : 'فتح المخرج 3D'}
          </button>
          <span className="text-[11px] text-[#94A3B8]">{isEn ? 'Brand' : 'الهوية'}: <b dir="ltr" className="text-[#F5C518]">{kit.brandHandle}</b></span>
        </div>
      </header>

      {!selectedIdea.production && (
        <div role="status" className="rounded-xl border border-amber-400/30 bg-amber-400/[0.06] p-3 text-xs leading-6 text-amber-200">
          {isEn ? 'This idea has no full production package yet. The desk is using the idea brief as a draft. Build the package in Script Studio for scene-by-scene publishing details.' : 'هذه الفكرة لا تملك حزمة إنتاج كاملة بعد. يعرض المركز ملخص الفكرة كمسودة؛ ولتجهيز تفاصيل كل مشهد أنشئ الحزمة من استوديو السكربت.'}
        </div>
      )}

      <section
        aria-label={isEn ? 'Publishing readiness audit' : 'فحص اكتمال ملف النشر'}
        className="rounded-xl border border-white/[0.08] bg-[#12161D] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-sm font-extrabold text-[#F4F5F7]">{isEn ? 'Publishing readiness' : 'اكتمال تجهيز النشر'}</h2>
            <p className="text-[10px] leading-5 text-[#94A3B8]">
              {isEn
                ? 'A completeness check for the handoff file, not a prediction of reach or virality.'
                : 'هذا فحص لاكتمال ملف التسليم فقط، وليس توقعاً للمشاهدات أو الانتشار.'}
            </p>
          </div>
          <div className="text-end">
            <strong className="font-mono-tabular text-2xl font-black text-[#F5C518]">{kit.audit.score}%</strong>
            <p className="text-[10px] text-[#94A3B8]">
              {kit.audit.readyCount}/{kit.audit.totalCount} {isEn ? 'checks ready' : 'عناصر مكتملة'}
            </p>
          </div>
        </div>
        <div
          role="progressbar"
          aria-label={isEn ? 'Publishing completeness' : 'نسبة اكتمال التجهيز'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={kit.audit.score}
          className="h-2 overflow-hidden rounded-full bg-[#090B0E]"
        >
          <div className="h-full rounded-full bg-[#F5C518] transition-all" style={{ width: `${kit.audit.score}%` }} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {kit.audit.checks.map((check) => (
            <div key={check.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-white/[0.06] bg-[#090B0E] px-3 py-2.5">
              <span className={check.ready ? 'text-emerald-400' : 'text-amber-300'} aria-hidden="true">
                {check.ready ? <Check className="h-3.5 w-3.5" /> : '○'}
              </span>
              <span className="min-w-0 text-[11px] leading-5 text-[#CBD5E1]">{isEn ? check.labelEn : check.labelAr}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {card(isEn ? 'Opening hook' : 'الهوك الافتتاحي', kit.hook, isEn ? 'hook' : 'الهوك', <Film className="h-4 w-4 text-[#F5C518]" />)}
        {card(isEn ? 'Cover title' : 'عنوان الغلاف', kit.coverTitle, isEn ? 'cover title' : 'عنوان الغلاف', <FileText className="h-4 w-4 text-[#F5C518]" />)}
        {card(isEn ? 'Voiceover script' : 'نص التعليق الصوتي', kit.voiceoverScript, isEn ? 'voiceover script' : 'السكربت', <FileText className="h-4 w-4 text-[#F5C518]" />)}
        {card(isEn ? 'Instagram caption' : 'وصف إنستغرام', kit.caption, isEn ? 'caption' : 'الوصف', <MessageCircle className="h-4 w-4 text-[#F5C518]" />)}
        {card(isEn ? 'Pinned comment' : 'التعليق المثبّت', kit.pinnedComment, isEn ? 'pinned comment' : 'التعليق المثبّت', <MessageCircle className="h-4 w-4 text-[#F5C518]" />)}
        {card(isEn ? 'Final save rule' : 'قاعدة الحفظ الختامية', kit.finalRule, isEn ? 'final rule' : 'قاعدة الحفظ', <Check className="h-4 w-4 text-[#F5C518]" />)}
      </div>

      {kit.scenes.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#12161D] p-4 space-y-3">
          <h2 className="text-sm font-extrabold text-[#F4F5F7]">{isEn ? 'Scene-by-scene rundown' : 'تفصيل المشاهد'}</h2>
          <div className="space-y-2">
            {kit.scenes.map((scene) => (
              <div key={scene.id} className="grid grid-cols-[48px_minmax(0,1fr)] gap-3 rounded-lg bg-[#090B0E] p-3">
                <span className="font-mono-tabular text-[10px] text-[#F5C518]" dir="ltr">{scene.startSec.toFixed(1)}s</span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-xs text-[#E2E8F0]">{scene.index}. {scene.phase}</b><span className="text-[10px] text-[#94A3B8]" dir="ltr">{scene.startSec.toFixed(1)}–{scene.endSec.toFixed(1)}s</span></div>
                  <p className="whitespace-pre-wrap text-xs leading-6 text-[#CBD5E1]" dir={isEn ? 'ltr' : 'rtl'}>{scene.narration}</p>
                  {scene.onScreenText && <p className="text-[10px] text-[#F5C518]" dir={isEn ? 'ltr' : 'rtl'}>{scene.onScreenText}</p>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border border-white/[0.08] bg-[#12161D] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-[#F4F5F7]">{isEn ? 'Publishing checklist' : 'قائمة تجهيز النشر'}</h2>
          <span className="font-mono-tabular text-xs font-bold text-[#F5C518]">{completedCount}/{CHECKLIST.length}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#090B0E]"><div className="h-full bg-[#F5C518] transition-all" style={{ width: `${(completedCount / CHECKLIST.length) * 100}%` }} /></div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CHECKLIST.map((item) => (
            <label key={item.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-white/[0.06] bg-[#090B0E] p-3 text-xs text-[#CBD5E1]">
              <input
                type="checkbox"
                checked={Boolean(checked[item.id])}
                onChange={() =>
                  setChecklistState((prev) => ({
                    key: checklistKey,
                    values: {
                      ...(prev.key === checklistKey ? prev.values : checked),
                      [item.id]: !checked[item.id],
                    },
                  }))
                }
                className="mt-0.5 accent-[#F5C518]"
              />
              <span className={checked[item.id] ? 'text-[#94A3B8] line-through' : ''}>{isEn ? item.en : item.ar}</span>
              {checked[item.id] && <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-emerald-400" />}
            </label>
          ))}
        </div>
        <p className="text-[10px] text-[#64748B]">{isEn ? 'Checklist progress is saved locally for this idea in this browser.' : 'يُحفظ تقدم القائمة محلياً لهذه الفكرة في هذا المتصفح.'}</p>
      </section>
    </div>
  );
};
