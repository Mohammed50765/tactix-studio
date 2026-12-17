import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  FlaskConical,
  RefreshCw,
  Save,
  Sparkles,
  Video,
  Wand2,
} from 'lucide-react';
import { ensureBilingualProduction, MOVE_ENGLISH_META } from '../bilingualEngine';
import { scoreHookCandidate } from '../scoringAndGates';
import {
  computeWordProportionalSceneBeats,
  parseArabicScriptToStoryboard,
  TACTICAL_MOVE_LIST,
} from '../tacticalMoves';
import {
  EnglishProductionPack,
  HookCandidate,
  IdeaRecord,
  PILLAR_LABELS,
  ProductionPackage18,
  ReelLanguage,
  SceneKeyframePlan,
  TacticalMoveId,
} from '../types';
import { BilingualToggle } from './BilingualToggle';
import { analyzeProductionReadiness } from '../productionReadiness';
import { ProductionReadinessPanel } from './ProductionReadinessPanel';
import {
  CAMERA_FRAMING_PRESETS,
  CAMERA_FOCUS_MAX,
  CAMERA_FOCUS_MIN,
  getSceneCameraFramingPresetId,
  normalizeSceneCameraPitch,
  normalizeSceneCameraRoll,
  normalizeSceneCameraYaw,
  normalizeSceneCameraZoom,
  normalizeSceneCameraFocus,
  getSceneCameraDefaults,
} from '../sceneDirectorControls';

interface ProductionStudioViewProps {
  selectedIdea: IdeaRecord | null;
  ideas: IdeaRecord[];
  reelLanguage: ReelLanguage;
  onChangeReelLanguage: (lang: ReelLanguage) => void;
  onSelectIdea: (idea: IdeaRecord) => void;
  onSaveProduction: (ideaId: string, production: ProductionPackage18) => void;
  onRegenerateProduction: (idea: IdeaRecord) => void;
  onSendToRenderer: (idea: IdeaRecord) => void;
  onEnhanceHookWithAI?: (
    idea: IdeaRecord,
    language: ReelLanguage
  ) => Promise<{
    enhancedHook: string;
    semanticDuplicateNote: string;
  }>;
}

export const ProductionStudioView: React.FC<ProductionStudioViewProps> = ({
  selectedIdea,
  ideas,
  reelLanguage,
  onChangeReelLanguage,
  onSelectIdea,
  onSaveProduction,
  onRegenerateProduction,
  onSendToRenderer,
  onEnhanceHookWithAI,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [customHookInput, setCustomHookInput] = useState('');
  const [customHookTestResult, setCustomHookTestResult] = useState<HookCandidate | null>(null);
  const [rawParserText, setRawParserText] = useState('');
  const [showParserBox, setShowParserBox] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [isEnhancing, setIsEnhancing] = useState(false);

  const isEn = reelLanguage === 'en';
  const pkg = useMemo(() => {
    if (!selectedIdea?.production) return null;
    return ensureBilingualProduction(selectedIdea, selectedIdea.production);
  }, [selectedIdea]);
  const enPack: EnglishProductionPack | null = pkg?.en ?? null;

  const readinessReport = useMemo(() => {
    if (!pkg) return null;
    const localizedScenes = pkg.scenes.map((scene) => ({
      id: scene.id,
      phaseLabel: scene.phaseLabel,
      phaseLabelEn: scene.phaseLabelEn,
      startSec: scene.startSec,
      endSec: scene.endSec,
      endSecEn: scene.endSecEn,
      voiceLine: isEn ? scene.voiceLineEn || '' : scene.voiceLine,
      onScreenText: isEn ? scene.onScreenTextEn || '' : scene.onScreenText,
      moveId: scene.moveId,
      visualDirection: scene.visualDirection,
      ballAndSpaceNotes: scene.ballAndSpaceNotes,
      cameraNote: scene.cameraNote,
    }));
    return analyzeProductionReadiness({
      language: isEn ? 'en' : 'ar',
      title: isEn && enPack ? enPack.title : pkg.title,
      selectedHook: isEn && enPack ? enPack.selectedHook : pkg.selectedHook,
      fullVoiceoverScript: isEn && enPack ? enPack.fullVoiceoverScript : pkg.fullVoiceoverScript,
      voiceAndSfxDirection: isEn && enPack ? enPack.voiceAndSfxDirection : pkg.voiceAndSfxDirection,
      totalDurationSec: pkg.totalDurationSec,
      scenes: localizedScenes,
      thumbnailHeadline: isEn && enPack ? enPack.thumbnailConcept.headline : pkg.thumbnailConcept.headline,
      caption: isEn && enPack ? enPack.captionAndHashtags.caption : pkg.captionAndHashtags.caption,
      finalRuleLine1: isEn && enPack ? enPack.finalRevealAndSaveRule.ruleLine1 : pkg.finalRevealAndSaveRule.ruleLine1,
      finalRuleLine2: isEn && enPack ? enPack.finalRevealAndSaveRule.ruleLine2 : pkg.finalRevealAndSaveRule.ruleLine2,
      hasEnglishTrack: Boolean(enPack?.fullVoiceoverScript.trim()),
    });
  }, [pkg, isEn, enPack]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const updatePackage = (updater: (prev: ProductionPackage18) => ProductionPackage18) => {
    if (!selectedIdea || !pkg) return;
    const next = { ...updater(pkg), updatedAt: Date.now() };
    onSaveProduction(selectedIdea.id, next);
  };

  const handleSelectHookCandidate = (candidate: HookCandidate) => {
    if (!pkg) return;
    if (!candidate.promisePayoffPassed) {
      setCustomHookTestResult(candidate);
      return;
    }
    updatePackage((prev) => {
      const nextScenes = prev.scenes.map((sc, i) =>
        i === 0 ? { ...sc, voiceLine: candidate.text } : sc
      );
      const nextFullScript = nextScenes.map((s) => s.voiceLine).join('\n');
      return {
        ...prev,
        selectedHook: candidate.text,
        fullVoiceoverScript: nextFullScript,
        scenes: nextScenes,
        hookLab: {
          ...prev.hookLab,
          selectedHookId: candidate.id,
          winnerReason: candidate.selectionReason,
        },
      };
    });
  };

  const handleTestCustomHook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkg || !customHookInput.trim()) return;
    const result = scoreHookCandidate({
      id: `custom-hook-${Date.now()}`,
      pattern: 'كشف غير متوقع',
      text: customHookInput.trim(),
      fullScript: pkg.fullVoiceoverScript,
    });
    setCustomHookTestResult(result);
    if (result.promisePayoffPassed && !result.hasCliche) {
      updatePackage((prev) => ({
        ...prev,
        hookLab: {
          ...prev.hookLab,
          candidates: [result, ...prev.hookLab.candidates],
        },
      }));
    }
  };

  const updateEnPack = (updater: (prevEn: EnglishProductionPack) => EnglishProductionPack) => {
    if (!pkg || !enPack) return;
    updatePackage((prev) => {
      const hydrated = selectedIdea ? ensureBilingualProduction(selectedIdea, prev) : prev;
      if (!hydrated.en) return hydrated;
      return {
        ...hydrated,
        en: updater(hydrated.en),
      };
    });
  };

  const handleSelectEnglishHook = (hookText: string) => {
    if (!pkg || !enPack) return;
    updatePackage((prev) => {
      const hydrated = selectedIdea ? ensureBilingualProduction(selectedIdea, prev) : prev;
      const nextScenes = hydrated.scenes.map((sc, i) =>
        i === 0 ? { ...sc, voiceLineEn: hookText } : sc
      );
      const nextEnScript = nextScenes.map((s) => s.voiceLineEn || '').join('\n');
      return {
        ...hydrated,
        scenes: nextScenes,
        en: hydrated.en
          ? {
              ...hydrated.en,
              selectedHook: hookText,
              fullVoiceoverScript: nextEnScript,
            }
          : hydrated.en,
      };
    });
  };

  const handleUpdateScene = (sceneIdx: number, patch: Partial<SceneKeyframePlan>) => {
    if (!pkg) return;
    updatePackage((prev) => {
      const hydrated = selectedIdea ? ensureBilingualProduction(selectedIdea, prev) : prev;
      const nextScenes = hydrated.scenes.map((s, idx) =>
        idx === sceneIdx ? { ...s, ...patch } : s
      );
      if (isEn) {
        const enVoiceLines = nextScenes.map((s) => s.voiceLineEn || '');
        return {
          ...hydrated,
          scenes: nextScenes,
          en: hydrated.en
            ? {
                ...hydrated.en,
                fullVoiceoverScript: enVoiceLines.join('\n'),
                selectedHook: enVoiceLines[0] || hydrated.en.selectedHook,
              }
            : hydrated.en,
        };
      }
      const voiceLines = nextScenes.map((s) => s.voiceLine);
      const nextEnds = computeWordProportionalSceneBeats(voiceLines, hydrated.totalDurationSec);
      const reTimed = nextScenes.map((s, idx) => ({
        ...s,
        startSec: idx === 0 ? 0 : nextEnds[idx - 1]!,
        endSec: nextEnds[idx]!,
      }));
      return {
        ...hydrated,
        scenes: reTimed,
        fullVoiceoverScript: voiceLines.join('\n'),
      };
    });
  };

  const handleParseArabicScript = () => {
    if (!selectedIdea || !pkg || !rawParserText.trim()) return;
    const parsed = parseArabicScriptToStoryboard(rawParserText, selectedIdea.pitchFormat);
    updatePackage((prev) =>
      ensureBilingualProduction(selectedIdea, {
        ...prev,
        scenes: parsed.scenes,
        totalDurationSec: parsed.totalDurationSec,
        fullVoiceoverScript: parsed.scenes.map((s) => s.voiceLine).join('\n'),
        selectedHook: parsed.scenes[0]?.voiceLine ?? prev.selectedHook,
        en: undefined,
      })
    );
    setShowParserBox(false);
    setRawParserText('');
  };

  const handleRunAiHookEnhance = async () => {
    if (!selectedIdea || !onEnhanceHookWithAI) return;
    setIsEnhancing(true);
    setAiStatusMsg(null);
    try {
      const res = await onEnhanceHookWithAI(selectedIdea, reelLanguage);
      if (isEn) {
        handleSelectEnglishHook(res.enhancedHook);
        setAiStatusMsg(`EN Hook Ready: ${res.semanticDuplicateNote}`);
      } else {
        setCustomHookInput(res.enhancedHook);
        setAiStatusMsg(`تم توليد تحسين دلالي: ${res.semanticDuplicateNote}`);
      }
    } catch (err) {
      setAiStatusMsg(err instanceof Error ? err.message : 'تعذر التحسين الدلالي.');
    } finally {
      setIsEnhancing(false);
    }
  };

  const selectedHookObj = useMemo(() => {
    if (!pkg) return null;
    return (
      pkg.hookLab.candidates.find((c) => c.id === pkg.hookLab.selectedHookId) ??
      pkg.hookLab.candidates[0] ??
      null
    );
  }, [pkg]);

  if (!selectedIdea) {
    return (
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-10">
        <div className="bg-[#11151B] border border-[#1E242E] rounded-xl p-8 text-center space-y-4">
          <h1 className="text-xl font-extrabold text-[#F3F3EE]">
            استوديو الإخراج والسكربت (حزمة الـ 18 بنداً + Hook Lab)
          </h1>
          <p className="text-sm text-[#9CA3AF]">
            اختر فكرة من بنك الأفكار أدناه أو انتقل للبنك واضغط «استوديو الإخراج» لتوليد حزمة الإنتاج الكاملة.
          </p>
          {ideas.length > 0 && (
            <div className="max-w-md mx-auto pt-2">
              <select
                aria-label="اختيار فكرة للإنتاج"
                defaultValue=""
                onChange={(e) => {
                  const found = ideas.find((i) => i.id === e.target.value);
                  if (found) onSelectIdea(found);
                }}
                className="w-full bg-[#0B0D10] border border-[#262E3B] rounded-lg px-3 py-2.5 text-sm text-[#F3F3EE]"
              >
                <option value="" disabled>
                  اختر فكرة من المكتبة ({ideas.length})...
                </option>
                {ideas.slice(0, 60).map((i) => (
                  <option key={i.id} value={i.id}>
                    #{i.serialNumber} · {i.pitchFormat} · {i.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Studio Header Bar */}
      <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#9CA3AF]">
              <span className="font-mono-tabular text-[#F5B700]">#{selectedIdea.serialNumber}</span>
              <span>·</span>
              <span className="text-[#E5E7EB] font-semibold">{selectedIdea.pitchFormat}</span>
              <span>·</span>
              <span>{PILLAR_LABELS[selectedIdea.pillar]}</span>
              <span>·</span>
              <span>الهدف: {pkg?.primaryGoal ?? selectedIdea.goal}</span>
              <span>·</span>
              <span className="font-mono-tabular">
                المدة الذكية: {pkg?.totalDurationSec.toFixed(1) ?? '—'}s
              </span>
            </div>
            <h1
              dir={isEn ? 'ltr' : 'rtl'}
              className={`text-xl font-extrabold text-[#F3F3EE] leading-snug ${isEn ? 'text-left' : ''}`}
            >
              {isEn && enPack ? enPack.title : pkg?.title ?? selectedIdea.title}
            </h1>
            <p dir={isEn ? 'ltr' : 'rtl'} className={`text-xs text-[#9CA3AF] ${isEn ? 'text-left' : ''}`}>
              {isEn && enPack ? enPack.targetAudienceAndPitch : pkg?.targetAudienceAndPitch}
            </p>
          </div>

          <div className="shrink-0">
            <BilingualToggle value={reelLanguage} onChange={onChangeReelLanguage} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#1D222B]">

          <select
            aria-label="تبديل الفكرة النشطة في الاستوديو"
            value={selectedIdea.id}
            onChange={(e) => {
              const found = ideas.find((i) => i.id === e.target.value);
              if (found) onSelectIdea(found);
            }}
            className="bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#E5E7EB] max-w-[240px]"
          >
            {ideas.slice(0, 80).map((i) => (
              <option key={i.id} value={i.id}>
                #{i.serialNumber} · {i.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowParserBox((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171C24] border border-[#272F3C] hover:border-[#3A4557] text-xs font-semibold text-[#E5E7EB] whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5 text-[#F5B700]" />
            تحويل نص عربي لمشاهد
          </button>

          <button
            type="button"
            onClick={() => onRegenerateProduction(selectedIdea)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171C24] border border-[#272F3C] hover:border-[#3A4557] text-xs font-semibold text-[#E5E7EB] whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            إعادة بناء الحزمة
          </button>

          <button
            type="button"
            onClick={() => onSendToRenderer(selectedIdea)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] text-xs font-extrabold whitespace-nowrap"
          >
            <Video className="w-4 h-4" />
            تشغيل وتصدير في محرك الـ 3D
          </button>
        </div>
      </section>

      {/* Text-to-Reel Quick Arabic Script Parser */}
      {showParserBox && (
        <section className="bg-[#11151B] border border-[#26303D] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#F3F3EE]">
            محلّل النص العربي المباشر (Text-to-Reel Parser)
          </h2>
          <p className="text-xs text-[#9CA3AF]">
            الصق أي سكربت كروي عربي (كل جملة أو سطر = مشهد)، وسيقوم المحلل بربطه تلقائياً بأقرب حركات تكتيكية من مكتبة الـ 32 لبنة وحساب التوقيت بدقة.
          </p>
          <textarea
            rows={4}
            value={rawParserText}
            onChange={(e) => setRawParserText(e.target.value)}
            placeholder="مثال:&#10;أغلب الفرق تخسر وسط الملعب بالضغط العالي.&#10;الحل فتح قلبي الدفاع وتقدم الحارس كلاعب إضافي.&#10;ثم تمريرة الرجل الثالث تكسر الخط بلمستين.&#10;احفظ القاعدة وشاركها مع فريقك!"
            className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg p-3 text-sm text-[#F3F3EE] focus:outline-none focus:border-[#F5B700]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowParserBox(false)}
              className="px-3 py-1.5 text-xs text-[#9CA3AF]"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleParseArabicScript}
              className="px-4 py-1.5 rounded-lg bg-[#0F3622] border border-[#1E6B43] text-[#4ADE80] text-xs font-bold"
            >
              توليد المشاهد وحركات الـ 3D فوراً
            </button>
          </div>
        </section>
      )}

      {!pkg ? (
        <div className="bg-[#11151B] border border-[#1E242E] rounded-xl p-8 text-center">
          <button
            type="button"
            onClick={() => onRegenerateProduction(selectedIdea)}
            className="px-5 py-2.5 rounded-lg bg-[#F5B700] text-[#090B0E] text-sm font-extrabold"
          >
            توليد حزمة الإنتاج الكاملة (18 بنداً)
          </button>
        </div>
      ) : (
        <>
          {readinessReport && (
            <ProductionReadinessPanel
              report={readinessReport}
              scenes={pkg.scenes.map((scene, sceneIndex) => {
                const previousScene = pkg.scenes[sceneIndex - 1];
                return {
                  id: scene.id,
                  startSec: isEn
                    ? sceneIndex === 0
                      ? 0
                      : typeof previousScene?.endSecEn === 'number'
                        ? previousScene.endSecEn
                        : previousScene?.endSec ?? 0
                    : scene.startSec,
                  endSec: isEn && typeof scene.endSecEn === 'number' ? scene.endSecEn : scene.endSec,
                  label: isEn ? scene.phaseLabelEn || scene.phaseLabel : scene.phaseLabel,
                };
              })}
              isEn={isEn}
            />
          )}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Column A (7 cols): Hook Lab + Full Voiceover + Synchronized Scene Editor */}
          <div className="xl:col-span-7 space-y-6">
            {/* Section 4: Hook Laboratory (7+ distinct hooks + Promise-Payoff Gate) */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-[#F3F3EE] flex items-center gap-2">
                    <FlaskConical className="w-4 h-4 text-[#F5B700]" />
                    4. مختبر الافتتاحيات (Hook Lab — {pkg.hookLab.candidates.length} افتتاحيات)
                  </h2>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">{pkg.hookLab.winnerReason}</p>
                </div>
                {onEnhanceHookWithAI && (
                  <button
                    type="button"
                    disabled={isEnhancing}
                    onClick={handleRunAiHookEnhance}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171C24] border border-[#272F3C] text-xs font-semibold text-[#F5B700] hover:border-[#F5B700]/50 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {isEnhancing ? 'جاري التحسين...' : 'تحسين الهوك عبر المزود'}
                  </button>
                )}
              </div>

              {aiStatusMsg && (
                <p className="text-xs text-[#F5B700] bg-[#1D180A] border border-[#3E3213] rounded-lg px-3 py-2">
                  {aiStatusMsg}
                </p>
              )}

              {/* Live Custom Hook Tester (Promise-Payoff Check + Anti-Cliché) */}
              <form onSubmit={handleTestCustomHook} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  aria-label="اختبار هوك مخصص ضد السكربت"
                  value={customHookInput}
                  onChange={(e) => setCustomHookInput(e.target.value)}
                  placeholder="اختبر أي هوك مخصص لفحص تطابق الوعد (Promise-Payoff) ومنع العبارات المستهلكة..."
                  className="flex-1 bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE] focus:outline-none focus:border-[#F5B700]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-[#1A2431] hover:bg-[#233143] text-xs font-bold text-[#F3F3EE] whitespace-nowrap"
                >
                  اختبار تطابق الوعد
                </button>
              </form>

              {customHookTestResult && (
                <div
                  className={`p-3 rounded-lg border text-xs space-y-1 ${
                    customHookTestResult.promisePayoffPassed && !customHookTestResult.hasCliche
                      ? 'bg-[#0C2117] border-[#1B4A32] text-[#A7F3D0]'
                      : 'bg-[#281214] border-[#7F1D1D] text-[#FECACA]'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span className="flex items-center gap-1.5">
                      {customHookTestResult.promisePayoffPassed && !customHookTestResult.hasCliche ? (
                        <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-[#F87171]" />
                      )}
                      نتيجة اختبار الهوك ({customHookTestResult.totalScore}/100 · {customHookTestResult.wordCount} كلمات)
                    </span>
                    <span>
                      {customHookTestResult.promisePayoffPassed ? 'الوعد مطابق' : 'مرفوض تلقائياً'}
                    </span>
                  </div>
                  <p>{customHookTestResult.promisePayoffReason}</p>
                  {customHookTestResult.hasCliche && (
                    <p>عبارة مستهلكة مرصودة: «{customHookTestResult.clicheDetected}»</p>
                  )}
                </div>
              )}

              {/* 7 Hook Candidates List (AR or EN track sharing same tactical angle) */}
              {isEn && enPack ? (
                <div
                  dir="ltr"
                  className="divide-y divide-[#1C212B] border border-[#1E242E] rounded-lg bg-[#0D1015] text-left"
                >
                  {enPack.hookCandidates.map((cand) => {
                    const isSelected = cand.text === enPack.selectedHook;
                    return (
                      <div
                        key={cand.id}
                        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#9CA3AF]">
                            <span className="text-[#E5E7EB] font-semibold">{cand.patternEn}</span>
                            <span>·</span>
                            <span className="font-mono-tabular">
                              {cand.text.trim().split(/\s+/).length} words
                            </span>
                            <span>·</span>
                            <span className="text-[#4ADE80]">Authentic Football EN ✓</span>
                          </div>
                          <p className="text-sm font-bold text-[#F3F3EE]">{cand.text}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectEnglishHook(cand.text)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-[#F5B700] text-[#090B0E]'
                              : 'bg-[#171C24] border border-[#272F3C] text-[#E5E7EB] hover:border-[#F5B700]'
                          }`}
                        >
                          {isSelected ? 'Active EN Hook' : 'Use EN Hook'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="divide-y divide-[#1C212B] border border-[#1E242E] rounded-lg bg-[#0D1015]">
                  {pkg.hookLab.candidates.map((cand) => {
                    const isSelected = cand.id === selectedHookObj?.id;
                    return (
                      <div key={cand.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-[#9CA3AF]">
                            <span className="text-[#E5E7EB] font-semibold">{cand.pattern}</span>
                            <span>·</span>
                            <span className="font-mono-tabular">{cand.wordCount} كلمات</span>
                            <span>·</span>
                            <span className="font-mono-tabular text-[#F5B700] font-bold">
                              {cand.totalScore}/100
                            </span>
                            <span>·</span>
                            <span className={cand.promisePayoffPassed ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
                              {cand.promisePayoffPassed ? 'الوعد صادق ✓' : 'مخالف للوعد ✗'}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[#F3F3EE]">{cand.text}</p>
                          <p className="text-[11px] text-[#9CA3AF]">{cand.selectionReason}</p>
                        </div>
                        <button
                          type="button"
                          disabled={!cand.promisePayoffPassed || cand.hasCliche}
                          onClick={() => handleSelectHookCandidate(cand)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-[#F5B700] text-[#090B0E]'
                              : !cand.promisePayoffPassed || cand.hasCliche
                                ? 'bg-[#1A1D24] text-[#6B7280] cursor-not-allowed'
                                : 'bg-[#171C24] border border-[#272F3C] text-[#E5E7EB] hover:border-[#F5B700]'
                          }`}
                        >
                          {isSelected ? 'الهوك المعتمد' : 'اعتماد'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 5: Full Voiceover Script with 1-Click Copy */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#F3F3EE]">
                  {isEn ? '5. السكربت الصوتي الكامل (🇬🇧 EN Track)' : '5. السكربت الصوتي الكامل (🇸🇦 AR Track)'}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'script',
                      isEn && enPack ? enPack.fullVoiceoverScript : pkg.fullVoiceoverScript
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171C24] border border-[#272F3C] hover:border-[#F5B700] text-xs font-semibold text-[#E5E7EB]"
                >
                  {copiedKey === 'script' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                      تم النسخ
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      {isEn ? 'نسخ السكربت الإنجليزي' : 'نسخ السكربت كاملاً'}
                    </>
                  )}
                </button>
              </div>
              <pre
                dir={isEn ? 'ltr' : 'rtl'}
                className={`whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#E5E7EB] bg-[#0B0D10] border border-[#1D222B] rounded-lg p-3.5 ${
                  isEn ? 'text-left' : ''
                }`}
              >
                {isEn && enPack ? enPack.fullVoiceoverScript : pkg.fullVoiceoverScript}
              </pre>
            </section>

            {/* Sections 6-11: Synchronized Scene Editor + Anti-Boredom 3-5s Rule */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-[#F3F3EE]">
                    6–11. محرر المشاهد المتزامن وهندسة الاحتفاظ (3–5 ثوانٍ)
                  </h2>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    كل مشهد مرتبط بلبنة تكتيكية حقيقية وتغيّر بصري يمنع هبوط المشاهدة عند الثانية 8.
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-[#4ADE80]">
                  {pkg.antiDropCompliant ? 'قانون الإيقاع (Anti-Drop): متحقق ✓' : 'يحتاج تقصير مشهد'}
                </span>
              </div>

              <div className="rounded-lg border border-[#242B36] bg-[#0B0D10] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#D4AF37]">
                    {isEn ? 'Shot navigator · Select a scene to edit' : 'التنقّل السريع بين اللقطات · اضغط للانتقال إلى التحرير'}
                  </span>
                  <span className="font-mono-tabular text-[10px] text-[#94A3B8]">
                    {pkg.scenes.length} {isEn ? 'scenes' : 'مشاهد'} · {pkg.totalDurationSec.toFixed(1)}s
                  </span>
                </div>
                <div className="flex min-h-[54px] gap-1.5 overflow-x-auto pb-1">
                  {pkg.scenes.map((scene, sceneIndex) => (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() =>
                        document
                          .getElementById(`production-scene-${scene.id}`)
                          ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      }
                      title={isEn ? 'Jump to scene controls' : 'الانتقال إلى تحكمات هذا المشهد'}
                      className="flex min-w-[84px] flex-col justify-between rounded-md border border-[#D4AF37]/25 bg-[#171C24] px-2 py-1.5 text-start hover:border-[#D4AF37]/70"
                      style={{ flexGrow: Math.max(0.35, scene.endSec - scene.startSec), flexBasis: 0 }}
                    >
                      <span className="text-[10px] font-bold text-[#D4AF37]">
                        {isEn ? `Shot ${sceneIndex + 1}` : `لقطة ${sceneIndex + 1}`}
                      </span>
                      <span className="font-mono-tabular text-[9px] text-[#94A3B8]" dir="ltr">
                        {scene.startSec.toFixed(1)}–{scene.endSec.toFixed(1)}s
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {pkg.scenes.map((scene, idx) => (
                  <div
                    key={scene.id}
                    id={`production-scene-${scene.id}`}
                    className="scroll-mt-24 p-4 rounded-lg bg-[#0D1015] border border-[#1E242E] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-bold text-[#F5B700]">
                          {scene.startSec.toFixed(1)}s → {scene.endSec.toFixed(1)}s
                        </span>
                        <span className="text-[#6B7280]">·</span>
                        <span className="font-bold text-[#F3F3EE]">
                          {isEn
                            ? `Scene ${idx + 1}: ${scene.phaseLabelEn || scene.phaseLabel}`
                            : `المشهد ${idx + 1}: ${scene.phaseLabel}`}
                        </span>
                        <span className="text-[#6B7280]">·</span>
                        <span className="text-[#4ADE80]">{scene.retentionBeat}</span>
                      </div>

                      <select
                        dir={isEn ? 'ltr' : 'rtl'}
                        aria-label={`اللبنة التكتيكية للمشهد ${idx + 1}`}
                        value={scene.moveId}
                        onChange={(e) =>
                          handleUpdateScene(idx, { moveId: e.target.value as TacticalMoveId })
                        }
                        className="bg-[#11151B] border border-[#242B36] rounded-md px-2.5 py-1 text-xs text-[#E5E7EB]"
                      >
                        {TACTICAL_MOVE_LIST.map((m) => (
                          <option key={m.id} value={m.id}>
                            {isEn ? MOVE_ENGLISH_META[m.id].name : m.arabicName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#9CA3AF]">
                          {isEn ? 'English Voiceover Line (LTR)' : 'جملة التعليق الصوتي'}
                        </span>
                        <textarea
                          rows={2}
                          dir={isEn ? 'ltr' : 'rtl'}
                          value={isEn ? scene.voiceLineEn || '' : scene.voiceLine}
                          onChange={(e) =>
                            handleUpdateScene(
                              idx,
                              isEn ? { voiceLineEn: e.target.value } : { voiceLine: e.target.value }
                            )
                          }
                          className={`w-full bg-[#11151B] border border-[#232934] rounded-lg px-2.5 py-1.5 text-xs text-[#F3F3EE] ${
                            isEn ? 'text-left' : ''
                          }`}
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#9CA3AF]">
                          {isEn
                            ? 'On-Screen Safe-Zone Caption (LTR)'
                            : 'النص القصير على الشاشة (داخل المنطقة الآمنة Reels)'}
                        </span>
                        <input
                          type="text"
                          dir={isEn ? 'ltr' : 'rtl'}
                          value={isEn ? scene.onScreenTextEn || '' : scene.onScreenText}
                          onChange={(e) =>
                            handleUpdateScene(
                              idx,
                              isEn
                                ? { onScreenTextEn: e.target.value }
                                : { onScreenText: e.target.value }
                            )
                          }
                          className={`w-full bg-[#11151B] border border-[#232934] rounded-lg px-2.5 py-2 text-xs text-[#F5B700] font-bold ${
                            isEn ? 'text-left' : ''
                          }`}
                        />
                        <input
                          type="text"
                          dir={isEn ? 'ltr' : 'rtl'}
                          aria-label={`سبب التغيير البصري للمشهد ${idx + 1}`}
                          value={scene.visualShiftTrigger}
                          onChange={(e) => handleUpdateScene(idx, { visualShiftTrigger: e.target.value })}
                          placeholder="ما الذي يجب أن يتغير بصرياً في هذه اللحظة؟"
                          className="w-full rounded-md border border-[#232934] bg-[#0B0D10] px-2.5 py-1.5 text-[11px] text-[#9CA3AF] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 pt-3 border-t border-[#181D26] sm:grid-cols-2">
                      <label className="block min-w-0 space-y-1">
                        <span className="text-[11px] font-bold text-[#D4AF37]">الإخراج البصري للمشهد</span>
                        <textarea
                          rows={2}
                          dir="rtl"
                          value={scene.visualDirection}
                          onChange={(e) => handleUpdateScene(idx, { visualDirection: e.target.value })}
                          className="w-full resize-y rounded-lg border border-[#292F3A] bg-[#11151B] px-3 py-2 text-xs leading-5 text-[#E5E7EB] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className="text-[11px] font-bold text-[#D4AF37]">توجيه الكاميرا واللقطة</span>
                        <textarea
                          rows={2}
                          dir="rtl"
                          value={scene.cameraNote}
                          onChange={(e) => handleUpdateScene(idx, { cameraNote: e.target.value })}
                          className="w-full resize-y rounded-lg border border-[#292F3A] bg-[#11151B] px-3 py-2 text-xs leading-5 text-[#E5E7EB] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className="text-[11px] font-bold text-[#D4AF37]">الكرة والمساحات التكتيكية</span>
                        <textarea
                          rows={2}
                          dir="rtl"
                          value={scene.ballAndSpaceNotes}
                          onChange={(e) => handleUpdateScene(idx, { ballAndSpaceNotes: e.target.value })}
                          className="w-full resize-y rounded-lg border border-[#292F3A] bg-[#11151B] px-3 py-2 text-xs leading-5 text-[#E5E7EB] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className="text-[11px] font-bold text-[#D4AF37]">تعليمات الانتقال بين اللقطات</span>
                        <textarea
                          rows={2}
                          dir="rtl"
                          value={scene.transitionNote}
                          onChange={(e) => handleUpdateScene(idx, { transitionNote: e.target.value })}
                          className="w-full resize-y rounded-lg border border-[#292F3A] bg-[#11151B] px-3 py-2 text-xs leading-5 text-[#E5E7EB] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="rounded-lg border border-[#D4AF37]/20 bg-[#121720] p-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold text-[#E5E7EB]">
                          <Camera className="h-4 w-4 text-[#D4AF37]" />
                          {isEn ? 'Cinematic framing controls' : 'التحكم السينمائي بالكادر'}
                        </div>
                        <span className="font-mono-tabular text-[10px] text-[#94A3B8]">
                          {normalizeSceneCameraZoom(scene.cameraZoom ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).zoom).toFixed(2)}x
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {CAMERA_FRAMING_PRESETS.map((preset) => {
                          const selectedPreset =
                            getSceneCameraFramingPresetId(
                              {
                                zoom: scene.cameraZoom,
                                pitchDeg: scene.cameraPitchDeg,
                                yawDeg: scene.cameraYawDeg,
                                rollDeg: scene.cameraRollDeg,
                              },
                              getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay))
                            ) === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-pressed={selectedPreset}
                              onClick={() =>
                                handleUpdateScene(idx, {
                                  cameraZoom: preset.zoom,
                                  cameraPitchDeg: preset.pitchDeg,
                                  cameraYawDeg: preset.yawDeg,
                                  cameraRollDeg: preset.rollDeg,
                                  cameraNote: isEn ? preset.noteEn : preset.noteAr,
                                })
                              }
                              className={`rounded-lg border px-3 py-2 text-[11px] font-bold transition-colors ${
                                selectedPreset
                                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F5D77A]'
                                  : 'border-[#2A313D] bg-[#0B0D10] text-[#AEB7C4] hover:border-[#D4AF37]/60 hover:text-[#F3F3EE]'
                              }`}
                            >
                              {isEn ? preset.labelEn : preset.labelAr}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          aria-label={isEn ? 'Restore default camera framing for this scene' : 'إعادة الكادر الافتراضي لهذا المشهد'}
                          onClick={() => {
                            const defaults = getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay));
                            handleUpdateScene(idx, {
                              cameraZoom: defaults.zoom,
                              cameraPitchDeg: defaults.pitchDeg,
                              cameraYawDeg: defaults.yawDeg,
                              cameraRollDeg: defaults.rollDeg,
                              cameraFocus: { x: defaults.focusX, y: defaults.focusY },
                            });
                          }}
                          className="rounded-lg border border-[#D4AF37]/30 px-3 py-2 text-[10px] font-bold text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/10"
                        >
                          {isEn ? 'Reset frame' : 'إعادة الكادر الافتراضي'}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <label htmlFor={`scene-camera-zoom-${scene.id}`} className="text-[11px] font-semibold text-[#AEB7C4]">
                          {isEn ? 'Camera zoom' : 'مستوى التقريب'}
                        </label>
                        <input
                          id={`scene-camera-zoom-${scene.id}`}
                          type="range"
                          dir="ltr"
                          min={0.84}
                          max={1.2}
                          step={0.02}
                          value={normalizeSceneCameraZoom(scene.cameraZoom ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).zoom)}
                          onChange={(e) =>
                            handleUpdateScene(idx, {
                              cameraZoom: normalizeSceneCameraZoom(Number(e.target.value)),
                            })
                          }
                          className="min-w-[130px] flex-1 accent-[#D4AF37]"
                        />
                        <output htmlFor={`scene-camera-zoom-${scene.id}`} className="font-mono-tabular text-xs font-bold text-[#D4AF37]">
                          {normalizeSceneCameraZoom(scene.cameraZoom ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).zoom).toFixed(2)}x
                        </output>
                      </div>

                      <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-3">
                        <label className="block min-w-0 space-y-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#AEB7C4]">
                            <span>{isEn ? 'Pitch angle' : 'ارتفاع الكاميرا'}</span>
                            <output className="font-mono-tabular text-[#D4AF37]">
                              {normalizeSceneCameraPitch(scene.cameraPitchDeg ?? getSceneCameraDefaults(idx, pkg.scenes.length).pitchDeg)}°
                            </output>
                          </span>
                          <input
                            type="range"
                            dir="ltr"
                            min={38}
                            max={72}
                            step={1}
                            aria-label={isEn ? 'Camera pitch angle' : 'زاوية ارتفاع الكاميرا'}
                            value={normalizeSceneCameraPitch(scene.cameraPitchDeg ?? getSceneCameraDefaults(idx, pkg.scenes.length).pitchDeg)}
                            onChange={(e) => handleUpdateScene(idx, { cameraPitchDeg: normalizeSceneCameraPitch(Number(e.target.value)) })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </label>
                        <label className="block min-w-0 space-y-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#AEB7C4]">
                            <span>{isEn ? 'Broadcast swing' : 'دوران الكاميرا'}</span>
                            <output className="font-mono-tabular text-[#D4AF37]">
                              {normalizeSceneCameraYaw(scene.cameraYawDeg ?? getSceneCameraDefaults(idx, pkg.scenes.length).yawDeg).toFixed(1)}°
                            </output>
                          </span>
                          <input
                            type="range"
                            dir="ltr"
                            min={-16}
                            max={16}
                            step={0.1}
                            aria-label={isEn ? 'Camera yaw angle' : 'زاوية دوران الكاميرا'}
                            value={normalizeSceneCameraYaw(scene.cameraYawDeg ?? getSceneCameraDefaults(idx, pkg.scenes.length).yawDeg)}
                            onChange={(e) => handleUpdateScene(idx, { cameraYawDeg: normalizeSceneCameraYaw(Number(e.target.value)) })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </label>
                        <label className="block min-w-0 space-y-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#AEB7C4]">
                            <span>{isEn ? 'Camera bank' : 'ميل الكاميرا'}</span>
                            <output className="font-mono-tabular text-[#D4AF37]">
                              {normalizeSceneCameraRoll(scene.cameraRollDeg ?? getSceneCameraDefaults(idx, pkg.scenes.length).rollDeg).toFixed(1)}°
                            </output>
                          </span>
                          <input
                            type="range"
                            dir="ltr"
                            min={-7}
                            max={7}
                            step={0.1}
                            aria-label={isEn ? 'Camera roll angle' : 'زاوية ميل الكاميرا'}
                            value={normalizeSceneCameraRoll(scene.cameraRollDeg ?? getSceneCameraDefaults(idx, pkg.scenes.length).rollDeg)}
                            onChange={(e) => handleUpdateScene(idx, { cameraRollDeg: normalizeSceneCameraRoll(Number(e.target.value)) })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
                        <label className="block min-w-0 space-y-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#AEB7C4]">
                            <span>{isEn ? 'Horizontal frame focus' : 'تركيز الكادر أفقياً'}</span>
                            <output className="font-mono-tabular text-[#D4AF37]">
                              {normalizeSceneCameraFocus(scene.cameraFocus?.x ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusX).toFixed(2)}
                            </output>
                          </span>
                          <input
                            type="range"
                            min={0.24}
                            max={0.76}
                            step={0.01}
                            aria-label={isEn ? 'Horizontal camera focus' : 'موضع تركيز الكاميرا أفقياً'}
                            value={normalizeSceneCameraFocus(scene.cameraFocus?.x ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusX)}
                            onChange={(e) => handleUpdateScene(idx, {
                              cameraFocus: {
                                x: normalizeSceneCameraFocus(Number(e.target.value)),
                                y: normalizeSceneCameraFocus(scene.cameraFocus?.y ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusY),
                              },
                            })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </label>
                        <label className="block min-w-0 space-y-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#AEB7C4]">
                            <span>{isEn ? 'Vertical frame focus' : 'تركيز الكادر عمودياً'}</span>
                            <output className="font-mono-tabular text-[#D4AF37]">
                              {normalizeSceneCameraFocus(scene.cameraFocus?.y ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusY).toFixed(2)}
                            </output>
                          </span>
                          <input
                            type="range"
                            min={0.24}
                            max={0.76}
                            step={0.01}
                            aria-label={isEn ? 'Vertical camera focus' : 'موضع تركيز الكاميرا عمودياً'}
                            value={normalizeSceneCameraFocus(scene.cameraFocus?.y ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusY)}
                            onChange={(e) => handleUpdateScene(idx, {
                              cameraFocus: {
                                x: normalizeSceneCameraFocus(scene.cameraFocus?.x ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusX),
                                y: normalizeSceneCameraFocus(Number(e.target.value)),
                              },
                            })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
                        <label className="block min-w-0 space-y-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#AEB7C4]">
                            <span>{isEn ? 'Horizontal frame focus' : 'تمركز الكادر أفقيًا'}</span>
                            <output className="font-mono-tabular text-[#D4AF37]">
                              {normalizeSceneCameraFocus(scene.cameraFocus?.x ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusX).toFixed(2)}
                            </output>
                          </span>
                          <input
                            type="range"
                            dir="ltr"
                            min={CAMERA_FOCUS_MIN}
                            max={CAMERA_FOCUS_MAX}
                            step={0.01}
                            aria-label={isEn ? 'Horizontal camera framing focus' : 'تمركز الكادر أفقيًا'}
                            value={normalizeSceneCameraFocus(scene.cameraFocus?.x ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusX)}
                            onChange={(e) => handleUpdateScene(idx, {
                              cameraFocus: {
                                x: normalizeSceneCameraFocus(Number(e.target.value)),
                                y: normalizeSceneCameraFocus(scene.cameraFocus?.y ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusY),
                              },
                            })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </label>
                        <label className="block min-w-0 space-y-1">
                          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#AEB7C4]">
                            <span>{isEn ? 'Vertical frame focus' : 'تمركز الكادر عموديًا'}</span>
                            <output className="font-mono-tabular text-[#D4AF37]">
                              {normalizeSceneCameraFocus(scene.cameraFocus?.y ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusY).toFixed(2)}
                            </output>
                          </span>
                          <input
                            type="range"
                            dir="ltr"
                            min={CAMERA_FOCUS_MIN}
                            max={CAMERA_FOCUS_MAX}
                            step={0.01}
                            aria-label={isEn ? 'Vertical camera framing focus' : 'تمركز الكادر عموديًا'}
                            value={normalizeSceneCameraFocus(scene.cameraFocus?.y ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusY)}
                            onChange={(e) => handleUpdateScene(idx, {
                              cameraFocus: {
                                x: normalizeSceneCameraFocus(scene.cameraFocus?.x ?? getSceneCameraDefaults(idx, pkg.scenes.length, Boolean(pkg.playerOverlay)).focusX),
                                y: normalizeSceneCameraFocus(Number(e.target.value)),
                              },
                            })}
                            className="w-full accent-[#D4AF37]"
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/[0.06] pt-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[#C7D0DA]">
                          <input
                            type="checkbox"
                            checked={Boolean(scene.cameraFollowBall)}
                            onChange={(e) => handleUpdateScene(idx, { cameraFollowBall: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#D4AF37]"
                          />
                          {isEn ? 'Track the live ball' : 'تتبّع الكرة بالكاميرا'}
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[#C7D0DA]">
                          <input
                            type="checkbox"
                            checked={Boolean(scene.goalImpactShake)}
                            onChange={(e) => handleUpdateScene(idx, { goalImpactShake: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#D4AF37]"
                          />
                          {isEn ? 'Goal impact camera shake' : 'اهتزاز خفيف عند اصطدام الكرة بالشباك'}
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[#C7D0DA]">
                          <input
                            type="checkbox"
                            checked={Boolean(scene.seamlessLoopOut)}
                            onChange={(e) => handleUpdateScene(idx, { seamlessLoopOut: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#D4AF37]"
                          />
                          {isEn ? 'Seamless camera loop-out' : 'عودة الكاميرا بسلاسة لبداية الحلقة'}
                        </label>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Column B (5 cols): Production Package Items 12-18 */}
          <div className="xl:col-span-5 space-y-5">
            {/* 12. Voice & Light Tactical SFX */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-extrabold text-[#F3F3EE]">
                12. توجيهات نبرة الصوت والمؤثرات التكتيكية (بلا موسيقى)
              </h2>
              <p
                dir={isEn ? 'ltr' : 'rtl'}
                className={`text-xs text-[#D1D5DB] leading-relaxed ${isEn ? 'text-left' : ''}`}
              >
                {isEn && enPack ? enPack.voiceAndSfxDirection : pkg.voiceAndSfxDirection}
              </p>
            </section>

            {/* 13. Final Reveal & Saveable 2-Line Rule Card */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-extrabold text-[#F3F3EE]">
                13. لحظة الكشف النهائي وبطاقة القاعدة للحفظ
              </h2>
              <p dir={isEn ? 'ltr' : 'rtl'} className={`text-xs text-[#9CA3AF] ${isEn ? 'text-left' : ''}`}>
                {isEn && enPack
                  ? enPack.finalRevealAndSaveRule.revealBeat
                  : pkg.finalRevealAndSaveRule.revealBeat}
              </p>
              <div className="space-y-2">
                <input
                  type="text"
                  dir={isEn ? 'ltr' : 'rtl'}
                  aria-label="السطر الأول لبطاقة الحفظ"
                  value={
                    isEn && enPack
                      ? enPack.finalRevealAndSaveRule.ruleLine1
                      : pkg.finalRevealAndSaveRule.ruleLine1
                  }
                  onChange={(e) => {
                    if (isEn) {
                      updateEnPack((prevEn) => ({
                        ...prevEn,
                        finalRevealAndSaveRule: {
                          ...prevEn.finalRevealAndSaveRule,
                          ruleLine1: e.target.value,
                        },
                      }));
                    } else {
                      updatePackage((prev) => ({
                        ...prev,
                        finalRevealAndSaveRule: {
                          ...prev.finalRevealAndSaveRule,
                          ruleLine1: e.target.value,
                        },
                      }));
                    }
                  }}
                  className={`w-full bg-[#0B0D10] border border-[#2A2412] rounded-lg px-3 py-2 text-xs font-bold text-[#F5B700] ${
                    isEn ? 'text-left' : ''
                  }`}
                />
                <input
                  type="text"
                  dir={isEn ? 'ltr' : 'rtl'}
                  aria-label="السطر الثاني لبطاقة الحفظ"
                  value={
                    isEn && enPack
                      ? enPack.finalRevealAndSaveRule.ruleLine2
                      : pkg.finalRevealAndSaveRule.ruleLine2
                  }
                  onChange={(e) => {
                    if (isEn) {
                      updateEnPack((prevEn) => ({
                        ...prevEn,
                        finalRevealAndSaveRule: {
                          ...prevEn.finalRevealAndSaveRule,
                          ruleLine2: e.target.value,
                        },
                      }));
                    } else {
                      updatePackage((prev) => ({
                        ...prev,
                        finalRevealAndSaveRule: {
                          ...prev.finalRevealAndSaveRule,
                          ruleLine2: e.target.value,
                        },
                      }));
                    }
                  }}
                  className={`w-full bg-[#0B0D10] border border-[#153524] rounded-lg px-3 py-2 text-xs font-bold text-[#4ADE80] ${
                    isEn ? 'text-left' : ''
                  }`}
                />
              </div>
            </section>

            {/* 14. Thumbnail Concept */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-extrabold text-[#F3F3EE]">
                14. تصميم الغلاف (Thumbnail) والعنوان المختصر
              </h2>
              <div
                dir={isEn ? 'ltr' : 'rtl'}
                className={`text-sm font-extrabold text-[#F5B700] ${isEn ? 'text-left' : ''}`}
              >
                {isEn && enPack ? enPack.thumbnailConcept.headline : pkg.thumbnailConcept.headline}
              </div>
              <p
                dir={isEn ? 'ltr' : 'rtl'}
                className={`text-xs text-[#D1D5DB] leading-relaxed ${isEn ? 'text-left' : ''}`}
              >
                {isEn && enPack
                  ? enPack.thumbnailConcept.visualComposition
                  : pkg.thumbnailConcept.visualComposition}
              </p>
            </section>

            {/* 15. Ready Caption & Hashtags */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#F3F3EE]">
                  {isEn ? '15. الكابشن والهاشتاقات (🇬🇧 EN)' : '15. الكابشن الجاهز والهاشتاقات'}
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'caption',
                      isEn && enPack
                        ? enPack.captionAndHashtags.caption
                        : pkg.captionAndHashtags.caption
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#171C24] border border-[#272F3C] text-[11px] text-[#E5E7EB]"
                >
                  {copiedKey === 'caption' ? 'تم النسخ ✓' : isEn ? 'نسخ كابشن EN' : 'نسخ الكابشن'}
                </button>
              </div>
              <textarea
                rows={5}
                dir={isEn ? 'ltr' : 'rtl'}
                value={
                  isEn && enPack
                    ? enPack.captionAndHashtags.caption
                    : pkg.captionAndHashtags.caption
                }
                onChange={(e) => {
                  if (isEn) {
                    updateEnPack((prevEn) => ({
                      ...prevEn,
                      captionAndHashtags: { ...prevEn.captionAndHashtags, caption: e.target.value },
                    }));
                  } else {
                    updatePackage((prev) => ({
                      ...prev,
                      captionAndHashtags: { ...prev.captionAndHashtags, caption: e.target.value },
                    }));
                  }
                }}
                className={`w-full bg-[#0B0D10] border border-[#232934] rounded-lg p-3 text-xs text-[#D1D5DB] leading-relaxed ${
                  isEn ? 'text-left' : ''
                }`}
              />
            </section>

            {/* 16, 17, 18: 50/50 Debate, Save/Share Reason & Primary KPI */}
            <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold text-[#F3F3EE]">
                  16. سؤال النقاش الجدلي (50/50 حقيقي)
                </h2>
                <input
                  type="text"
                  dir={isEn ? 'ltr' : 'rtl'}
                  value={isEn && enPack ? enPack.debateQuestion5050 : pkg.debateQuestion5050}
                  onChange={(e) => {
                    if (isEn) {
                      updateEnPack((prevEn) => ({
                        ...prevEn,
                        debateQuestion5050: e.target.value,
                      }));
                    } else {
                      updatePackage((prev) => ({ ...prev, debateQuestion5050: e.target.value }));
                    }
                  }}
                  className={`w-full bg-[#0B0D10] border border-[#232934] rounded-lg px-3 py-2 text-xs text-[#F3F3EE] ${
                    isEn ? 'text-left' : ''
                  }`}
                />
              </div>

              <div className="space-y-1 pt-3 border-t border-[#1D222B]">
                <h3 className="text-sm font-extrabold text-[#F3F3EE]">
                  17. سبب الحفظ والمشاركة المتوقع
                </h3>
                <p className="text-xs text-[#D1D5DB] leading-relaxed">{pkg.expectedSaveShareReason}</p>
              </div>

              <div className="space-y-1 pt-3 border-t border-[#1D222B]">
                <h3 className="text-sm font-extrabold text-[#F3F3EE]">
                  18. مؤشر الأداء الأساسي بعد النشر (Primary KPI)
                </h3>
                <p className="text-sm font-mono-tabular font-bold text-[#4ADE80]">
                  {pkg.primaryKpiToWatch}
                </p>
              </div>

              <div className="pt-2 flex items-center justify-between text-[11px] text-[#9CA3AF]">
                <span className="inline-flex items-center gap-1">
                  <Save className="w-3.5 h-3.5 text-[#4ADE80]" />
                  يُحفظ كل تعديل تلقائياً في IndexedDB
                </span>
                <button
                  type="button"
                  onClick={() => onSendToRenderer(selectedIdea)}
                  className="text-[#F5B700] font-bold hover:underline"
                >
                  الانتقال لمحرك الـ 3D ←
                </button>
              </div>
            </section>
          </div>
          </div>
        </>
      )}
    </div>
  );
};
