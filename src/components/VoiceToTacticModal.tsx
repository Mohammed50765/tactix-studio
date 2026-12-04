import React, { useRef, useState } from 'react';
import { Mic, Sparkles, Square, Wand2, X } from 'lucide-react';
import { type ActiveMicSession, startMicRecording } from '../audio/micRecorder';
import {
  type AiSceneBeat,
  IDEA_VAULT_BLUEPRINTS,
  PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT,
  applyAiScriptDeckToProject,
  buildProjectFromIdeaBlueprint,
  sanitizeDocumentaryCopy,
} from '../data/ideaVault';
import {
  buildMultiSignalArabicCaption,
  toBroadcastTacticalArabic,
} from '../data/masterSeries100';
import { getTheme } from '../engine/themes';
import { useStudioStore } from '../store/useStudioStore';

interface VoiceToTacticModalProps {
  open: boolean;
  onClose: () => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const base64 = res.includes(',') ? res.split(',')[1]! : res;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('فشل قراءة التسجيل الصوتي'));
    reader.readAsDataURL(blob);
  });
}

export const VoiceToTacticModal: React.FC<VoiceToTacticModalProps> = ({ open, onClose }) => {
  const { project, ttsConfig, loadProject, pushToast } = useStudioStore();
  const theme = getTheme(project.themeId);

  const [isRecording, setIsRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [spokenBrief, setSpokenBrief] = useState(
    'سحب الرقيب بتمويه الجسد في النقطة العمياء ثم الاستلام بالوقفة النصف مفتوحة وفتح زاوية التمرير للجناح بالتوقيت القاتل.'
  );
  const [isBuilding, setIsBuilding] = useState(false);
  const micRef = useRef<ActiveMicSession | null>(null);

  if (!open) return null;

  const handleToggleRecord = async (): Promise<void> => {
    if (isRecording && micRef.current) {
      try {
        const blob = await micRef.current.stop();
        micRef.current = null;
        setIsRecording(false);
        setRecordedBlob(blob);
        pushToast('تم التقاط الفكرة الصوتية بنجاح — اضغط تحويل إلى تكتيك', 'success');
      } catch (err) {
        micRef.current?.cancel();
        micRef.current = null;
        setIsRecording(false);
        pushToast(err instanceof Error ? err.message : 'تعذر إيقاف التسجيل', 'error');
      }
      return;
    }

    try {
      const session = await startMicRecording();
      micRef.current = session;
      setIsRecording(true);
      pushToast('تحدث الآن واشرح فكرتك التكتيكية (10–30 ثانية)...', 'info');
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : 'تعذر الوصول للميكروفون — يمكنك كتابة فكرتك في المربع مباشرة',
        'error'
      );
    }
  };

  const handleTransformToTactic = async (): Promise<void> => {
    if (isBuilding) return;
    setIsBuilding(true);

    try {
      let audioBase64: string | undefined;
      let mimeType: string | undefined;
      if (recordedBlob) {
        audioBase64 = await blobToBase64(recordedBlob);
        mimeType = recordedBlob.type || 'audio/webm';
      }

      const prompt = `${PRO_DOCUMENTARY_COPYWRITING_SYSTEM_PROMPT}

حوّل الفكرة التكتيكية التالية (أو التسجيل الصوتي المرفق) إلى JSON كامل لريل سداسي 6v6 من 4 نبضات زمنية دقيقة (إجمالي المدة بين 25 و35 ثانية وإجمالي كلمات التعليق الصوتي بين 55 و75 كلمة فقط) بالحقول التالية:
{
  "title": "عنوان تكتيكي صادم (2-5 كلمات بحد أقصى)",
  "shockHook": "جملة افتتاحية حادة تفضح الخطأ فوراً بدون أي تحية",
  "curiosityHook": "عنوان فرعي يكشف السر التكتيكي",
  "challengeHook": "تحدي بصري لمتابعة رقم 10",
  "openingLine": "بداية الجملة للحلقة اللانهائية",
  "closingLine": "نهاية الجملة المكملة للبداية",
  "promptSeed": "شرح التحرك التكتيكي بمصطلحات كروية أصيلة",
  "pinnedComment": "سؤال جدلي للتعليقات",
  "storyTeaser": {
    "storyHookTitle": "عنوان ستوري تشويقي (بحد أقصى 5 كلمات)",
    "pollQuestion": "سؤال تصويت مباشر مرتبط بالحلقة",
    "pollOption1": "خيار أول قصير (2-4 كلمات)",
    "pollOption2": "خيار ثانٍ قصير (2-4 كلمات)",
    "viralCommentCTA": "سؤال نقاشي أو طلب منشن زميل في آخر 6 ثوانٍ"
  },
  "recommendedVfx": ["fog-of-war", "laser-lane", "ghost-trail", "scan-radar", "threat-meter", "open-space"],
  "scenes": [
    { "title": "هوك صادم (≤5 كلمات)", "subtitle": "سلسلة ذكاء السداسي", "narrationText": "8-11 كلمة تفضح الخطأ فوراً", "durationMs": 3000 },
    { "title": "الخطأ القاتل", "subtitle": "لماذا تخسر الكرة؟", "narrationText": "17-21 كلمة تشرح الخطأ التكتيكي باللون القرمزي", "durationMs": 9000 },
    { "title": "الحل الذهبي", "subtitle": "فتح زاوية التمرير", "narrationText": "22-27 كلمة تشرح التصحيح ومسار التمرير والإنهاء", "durationMs": 13000 },
    { "title": "شاركنا قرارك", "subtitle": "سؤال نقاشي للجمهور", "narrationText": "10-13 كلمة تحفز التعليق أو منشن زميل الفريق", "durationMs": 6000 }
  ]
}
وصف المستخدم: ${sanitizeDocumentaryCopy(spokenBrief)}`;

      let parsedAi: Record<string, unknown> | null = null;

      const apiKeys = ttsConfig.geminiApiKey
        .split(/[\r\n,;]+/)
        .map((k) => k.trim())
        .filter(Boolean);

      try {
        const res = await fetch('/api/ai/generate-json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, audioBase64, mimeType, apiKeys }),
        });
        if (res.ok) {
          const data = (await res.json()) as { jsonText?: string };
          if (data.jsonText) {
            parsedAi = JSON.parse(data.jsonText) as Record<string, unknown>;
          }
        }
      } catch {
        // Fall back to local intelligent tactical parser
      }

      const fallbackBase = IDEA_VAULT_BLUEPRINTS[0]!;
      const briefText = sanitizeDocumentaryCopy(spokenBrief.trim() || fallbackBase.promptSeed);
      const detectedVfx: string[] = ['open-space', 'laser-lane', 'threat-meter'];
      if (briefText.includes('عمياء') || briefText.includes('ظل')) detectedVfx.push('fog-of-war');
      if (briefText.includes('تمويه') || briefText.includes('خدعة')) detectedVfx.push('ghost-trail');
      if (briefText.includes('مسح') || briefText.includes('كتف')) detectedVfx.push('scan-radar');
      if (briefText.includes('سحب') || briefText.includes('رقيب')) detectedVfx.push('elastic-tether');
      if (briefText.includes('مقارنة') || briefText.includes('عادي')) detectedVfx.push('split-screen');

      const title = sanitizeDocumentaryCopy(
        (typeof parsedAi?.title === 'string' && parsedAi.title) || briefText.slice(0, 48)
      );
      const shock = sanitizeDocumentaryCopy(
        (typeof parsedAi?.shockHook === 'string' && parsedAi.shockHook) ||
          '90% من اللاعبين يقعون في فخ المراقبة قبل استلام الكرة!'
      );
      const aiStory =
        parsedAi?.storyTeaser && typeof parsedAi.storyTeaser === 'object'
          ? (parsedAi.storyTeaser as Record<string, string>)
          : undefined;

      const customBlueprint = {
        ...fallbackBase,
        id: `voice-${Date.now()}`,
        title,
        hookOptions: {
          shock,
          curiosity: sanitizeDocumentaryCopy(
            (typeof parsedAi?.curiosityHook === 'string' && parsedAi.curiosityHook) ||
              `تفصيلة النقطة العمياء التي تفتح زاوية التمرير في ${title}`
          ),
          challenge: sanitizeDocumentaryCopy(
            (typeof parsedAi?.challengeHook === 'string' && parsedAi.challengeHook) ||
              'راقب سحب الرقيب من الرقم 10 وكيف انفتح الممر بين الخطوط!'
          ),
        },
        loopBridge: {
          openingLine: sanitizeDocumentaryCopy(
            (typeof parsedAi?.openingLine === 'string' && parsedAi.openingLine) ||
              'تخلق تفوقاً تكتيكياً بين الخطوط من اللمسة الأولى.'
          ),
          closingLine: sanitizeDocumentaryCopy(
            (typeof parsedAi?.closingLine === 'string' && parsedAi.closingLine) ||
              'وهذه الوقفة النصف مفتوحة بالتوقيت القاتل هي التي تجعلك دائماً...'
          ),
        },
        recommendedVfx: Array.isArray(parsedAi?.recommendedVfx)
          ? (parsedAi.recommendedVfx as string[])
          : detectedVfx,
        promptSeed: toBroadcastTacticalArabic(
          (typeof parsedAi?.promptSeed === 'string' && parsedAi.promptSeed) || briefText
        ),
        seoCaption: buildMultiSignalArabicCaption({
          summaryLine: `${title} — ${toBroadcastTacticalArabic((typeof parsedAi?.promptSeed === 'string' && parsedAi.promptSeed) || briefText)}`,
          debatePrompt:
            aiStory?.viralCommentCTA ||
            (typeof parsedAi?.pinnedComment === 'string' && parsedAi.pinnedComment) ||
            'هل يطبّق فريقك هذه القاعدة في مباريات السداسي أم يعتمد على الحلول الفردية؟ شاركنا رأيك',
          hashtags: [
            '#تكتيك_السداسي',
            '#كرة_القدم_السداسية',
            '#تحليل_تكتيكي',
            '#ذكاء_كروي',
            '#موسوعة_ميدان',
            '#ميدان_6v6',
          ],
        }),
        pinnedComment: toBroadcastTacticalArabic(
          aiStory?.viralCommentCTA ||
            (typeof parsedAi?.pinnedComment === 'string' && parsedAi.pinnedComment) ||
            'أشر إلى زميلك في فريق السداسي: هل يطبّق هذه القاعدة أم يفقد الكرة؟ 👇'
        ),
      };

      const baseBuilt = buildProjectFromIdeaBlueprint(customBlueprint, project.brand);
      const aiScenes = Array.isArray(parsedAi?.scenes)
        ? (parsedAi.scenes as AiSceneBeat[])
        : undefined;
      const finalProject = applyAiScriptDeckToProject(baseBuilt, aiScenes, aiStory);

      loadProject(finalProject);
      pushToast('تم بناء ريل فيرال من 4 نبضات (31 ثانية) مع بطاقة ستوري مترابطة ⚡', 'success');
      onClose();
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-tactic-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#242B27] bg-[#111513]">
        <div className="flex items-center justify-between border-b border-[#242B27] px-5 py-4">
          <div className="flex items-center gap-2">
            <Mic className="h-4 w-4 text-[#C9F73A]" />
            <h2 id="voice-tactic-title" className="text-base font-bold text-[#F4F7F5]">
              بناء الريل التكتيكي بالصوت (Voice-to-Tactic AI)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة البناء بالصوت"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#242B27] text-[#B5BDB8] hover:text-[#F4F7F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <p className="text-xs leading-relaxed text-[#9CA6A0]">
            سجّل ملاحظة صوتية قصيرة (10–30 ثانية) باللهجة العربية تشرح فيها الفكرة التكتيكية، أو اكتبها مباشرة، وسيقوم المحرك ببناء المشاهد، مسارات الركض، والمؤثرات البصرية فوراً.
          </p>

          <button
            type="button"
            onClick={() => void handleToggleRecord()}
            className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-xs font-bold transition-colors ${
              isRecording
                ? 'border-[#FF455E] bg-[#FF455E]/20 text-[#FF455E]'
                : 'border-[#242B27] bg-[#141916] text-[#F4F7F5] hover:border-[#C9F73A]'
            }`}
          >
            {isRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4 text-[#C9F73A]" />}
            <span>
              {isRecording
                ? 'جاري الاستماع... اضغط لإيقاف التسجيل'
                : recordedBlob
                ? 'تم حفظ التسجيل الصوتي ✅ (اضغط لإعادة التسجيل)'
                : 'تسجيل الفكرة بصوتك (10–30 ثانية)'}
            </span>
          </button>

          <div>
            <label htmlFor="voice-brief-input" className="block text-xs font-semibold text-[#B5BDB8]">
              وصف التكتيك المنطوق أو المكتوب
            </label>
            <textarea
              id="voice-brief-input"
              rows={3}
              value={spokenBrief}
              onChange={(e) => setSpokenBrief(e.target.value)}
              placeholder="مثال: اليوم بدي اشرح كيف صانع الألعاب بيسحب المحور بالتمويه وبيفتح ممر تمرير للجناح..."
              className="mt-1.5 w-full rounded-xl border border-[#242B27] bg-[#0B0D0C] p-3 text-xs leading-relaxed text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleTransformToTactic()}
            disabled={isBuilding}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-[#0B0D0C] disabled:opacity-50"
            style={{ backgroundColor: theme.accent }}
          >
            {isBuilding ? <Sparkles className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            <span>{isBuilding ? 'جاري تحليل التكتيك وبناء المشاهد...' : 'تحويل الفكرة إلى ريل تكتيكي فوراً'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
