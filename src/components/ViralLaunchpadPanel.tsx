import React from 'react';
import { CheckCircle2, Copy, FileText, Hash, MessageSquare, Sparkles } from 'lucide-react';
import { getTheme } from '../engine/themes';
import { useStudioStore } from '../store/useStudioStore';
import { evaluateViralAudit, resolveProjectLaunchPack } from '../utils/viralAudit';

export const ViralLaunchpadPanel: React.FC = () => {
  const { project, commitProject, pushToast } = useStudioStore();
  const theme = getTheme(project.themeId);

  const audit = evaluateViralAudit(project);
  const pack = resolveProjectLaunchPack(project);

  const copyText = async (text: string, label: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast(`تم نسخ ${label} بنجاح ✅`, 'success');
    } catch {
      pushToast('تعذر النسخ التلقائي للحافظة', 'error');
    }
  };

  const handleCopyAllPack = async (): Promise<void> => {
    const bundle = [
      `🎯 عناوين الغلاف (Cover Titles):`,
      `• صدمة: ${pack.coverTitles.shock}`,
      `• فضول: ${pack.coverTitles.curiosity}`,
      `• تحدي: ${pack.coverTitles.challenge}`,
      '',
      `📝 كابشن إنستغرام SEO:`,
      pack.seoCaption,
      '',
      `📌 أول تعليق مثبت (Pinned Comment):`,
      pack.pinnedComment,
      '',
      `🖼️ النص البديل (Instagram Alt-Text):`,
      pack.altText,
      '',
      `🏷️ المواضيع الموصى بها: ${pack.instagramTopics.join(' • ')}`,
      `📁 اسم ملف الفيديو SEO: ${pack.seoFilename}`,
    ].join('\n');

    await copyText(bundle, 'حزمة الإطلاق الفيرال الكاملة');
  };

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-[#242B27] bg-[#141916] p-4">
      {/* 5.1 Pre-Publish Viral Audit Score Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2420] pb-3.5">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#C9F73A]" />
            <h3 className="text-sm font-bold text-[#F4F7F5]">
              مؤشر الجاهزية الفيرال (Viral Audit Score)
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-[#8A948E]">{audit.gradeLabel}</p>
        </div>

        <div className="flex items-center gap-3">
          <div
            data-testid="viral-audit-score"
            className="flex h-12 w-16 items-center justify-center rounded-xl border font-mono-tabular text-lg font-black"
            style={{
              borderColor: audit.colorHex,
              color: audit.colorHex,
              backgroundColor: 'rgba(11, 13, 12, 0.9)',
            }}
          >
            {audit.score}%
          </div>
          <button
            type="button"
            onClick={() => void handleCopyAllPack()}
            className="flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-[#0B0D0C]"
            style={{ backgroundColor: theme.accent }}
          >
            <Copy className="h-3.5 w-3.5" />
            <span>نسخ عدة النشر كاملة</span>
          </button>
        </div>
      </div>

      {/* Checklist items */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {audit.checks.map((chk) => (
          <div
            key={chk.id}
            className="flex items-start gap-2 rounded-lg border border-[#242B27] bg-[#0B0D0C] p-2.5 text-xs"
          >
            <CheckCircle2
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                chk.passed ? 'text-[#10B981]' : 'text-[#F59E0B]'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1 font-bold text-[#E4EAE6]">
                <span>{chk.label}</span>
                <span className="font-mono-tabular text-[10px] text-[#C9F73A]">
                  {chk.points}/{chk.maxPoints}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#8A948E]">{chk.detail}</p>
            </div>
          </div>
        ))}
      </div>

      {/* 5.2 3 Psychological Cover Titles */}
      <div className="border-t border-[#1E2420] pt-3">
        <div className="mb-2 text-xs font-bold text-[#F4F7F5]">
          3 عناوين غلاف سيكولوجية مقترحة (صدمة / فضول / تحدي)
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {(
            [
              { key: 'shock', label: '⚡ صدمة / نفي', val: pack.coverTitles.shock },
              { key: 'curiosity', label: '🔍 سر / فضول', val: pack.coverTitles.curiosity },
              { key: 'challenge', label: '🎯 تحدي بصري', val: pack.coverTitles.challenge },
            ] as const
          ).map((item) => (
            <div
              key={item.key}
              className="flex flex-col justify-between gap-2 rounded-lg border border-[#242B27] bg-[#0B0D0C] p-2.5"
            >
              <div>
                <div className="text-[10px] font-bold text-[#C9F73A]">{item.label}</div>
                <div className="mt-1 text-xs font-semibold text-[#F4F7F5]">{item.val}</div>
              </div>
              <button
                type="button"
                onClick={() => void copyText(item.val, `عنوان (${item.label})`)}
                className="flex items-center justify-center gap-1 rounded border border-[#242B27] bg-[#141916] py-1 text-[11px] text-[#B5BDB8] hover:border-[#C9F73A] hover:text-[#F4F7F5]"
              >
                <Copy className="h-3 w-3" />
                <span>نسخ العنوان</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Structured SEO Caption + Pinned Comment + Alt Text */}
      <div className="grid grid-cols-1 gap-3 border-t border-[#1E2420] pt-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-xs font-bold text-[#F4F7F5]">
              <FileText className="h-3.5 w-3.5 text-[#C9F73A]" />
              كابشن SEO المتكامل (5 هاشتاقات مركزة)
            </span>
            <button
              type="button"
              onClick={() => void copyText(pack.seoCaption, 'كابشن SEO')}
              className="text-[11px] font-bold text-[#C9F73A] hover:underline"
            >
              نسخ
            </button>
          </div>
          <textarea
            rows={4}
            value={pack.seoCaption}
            onChange={(e) =>
              commitProject((p) => ({
                ...p,
                launchPack: { ...pack, seoCaption: e.target.value },
              }))
            }
            className="w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] p-2.5 text-xs leading-relaxed text-[#D0D8D3]"
          />
        </div>

        <div className="flex flex-col gap-2">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-bold text-[#F4F7F5]">
                <MessageSquare className="h-3.5 w-3.5 text-[#C9F73A]" />
                أول تعليق مثبت (Pinned Comment)
              </span>
              <button
                type="button"
                onClick={() => void copyText(pack.pinnedComment, 'التعليق المثبت')}
                className="text-[11px] font-bold text-[#C9F73A] hover:underline"
              >
                نسخ
              </button>
            </div>
            <input
              type="text"
              value={pack.pinnedComment}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  launchPack: { ...pack, pinnedComment: e.target.value },
                }))
              }
              className="w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-2.5 py-1.5 text-xs text-[#D0D8D3]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="flex items-center gap-1 text-xs font-bold text-[#F4F7F5]">
                <Hash className="h-3.5 w-3.5 text-[#C9F73A]" />
                النص البديل لخوارزمية الرؤية (Alt-Text)
              </span>
              <button
                type="button"
                onClick={() => void copyText(pack.altText, 'النص البديل Alt-Text')}
                className="text-[11px] font-bold text-[#C9F73A] hover:underline"
              >
                نسخ
              </button>
            </div>
            <input
              type="text"
              value={pack.altText}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  launchPack: { ...pack, altText: e.target.value },
                }))
              }
              className="w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-2.5 py-1.5 text-xs text-[#D0D8D3]"
            />
          </div>
        </div>
      </div>

      {/* Topics & SEO Filename */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2420] pt-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[#8A948E]">مواضيع إنستغرام:</span>
          {pack.instagramTopics.map((topic) => (
            <span
              key={topic}
              className="rounded-md border border-[#242B27] bg-[#0B0D0C] px-2 py-0.5 text-[11px] text-[#C9F73A]"
            >
              {topic}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[#8A948E]">اسم ملف التصدير SEO:</span>
          <code className="font-mono-tabular rounded bg-[#0B0D0C] px-2 py-0.5 text-[11px] text-[#E4EAE6]">
            {pack.seoFilename}
          </code>
        </div>
      </div>
    </div>
  );
};
