import React from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { FORMAT_PRESETS } from '../../schema/defaults';
import type { PitchFormat, SceneKind } from '../../schema/projectSchema';
import { useStudioStore } from '../../store/useStudioStore';
import { SceneVfxControls } from './SceneVfxControls';

const SCENE_KINDS: Array<{ id: SceneKind; label: string }> = [
  { id: 'intro_3d', label: 'مقدمة 3D (Tilt-Back)' },
  { id: 'tactical', label: 'تكتيكي قياسي' },
  { id: 'split_screen', label: 'شاشة مزدوجة (اللاعب العادي ❌ vs الذكي ✅)' },
  { id: 'wrong_vs_right', label: 'غلط ❌ -> إعادة -> صح ✅' },
  { id: 'pause_guess', label: 'تحدي 3-2-1 (Pause & Guess)' },
  { id: 'vs_compare', label: 'مقارنة VS' },
  { id: 'freeze_frame', label: 'تحليل لقطة حقيقية (Freeze-Frame)' },
  { id: 'checklist', label: 'قائمة قواعد حركية' },
  { id: 'outro', label: 'خاتمة وهوية القناة' },
];

export const SceneTab: React.FC = () => {
  const {
    project,
    selectedSceneId,
    setFormat,
    updateScene,
    updateBrand,
    commitProject,
    attachFreezeImageToScene,
    pushToast,
  } = useStudioStore();

  const scene = project.scenes.find((s) => s.id === selectedSceneId) ?? project.scenes[0];
  if (!scene) return null;

  const handleFreezeUpload = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await attachFreezeImageToScene(scene.id, file);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'فشل رفع الصورة [DB/WRITE_ERROR]',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Pitch Format */}
      <div>
        <label htmlFor="pitch-format-select" className="block text-xs font-semibold text-[#B5BDB8]">
          نوع الملعب
        </label>
        <select
          id="pitch-format-select"
          value={project.format}
          onChange={(e) => setFormat(e.target.value as PitchFormat)}
          className="mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#141916] px-3 py-2 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
        >
          {(Object.keys(FORMAT_PRESETS) as PitchFormat[]).map((fmt) => (
            <option key={fmt} value={fmt}>
              {FORMAT_PRESETS[fmt].labelAr}
            </option>
          ))}
        </select>
      </div>

      {/* Scene Kind */}
      <div>
        <label htmlFor="scene-kind-select" className="block text-xs font-semibold text-[#B5BDB8]">
          نمط المشهد الحالي
        </label>
        <select
          id="scene-kind-select"
          value={scene.kind}
          onChange={(e) => {
            const nextKind = e.target.value as SceneKind;
            updateScene(scene.id, (s) => ({
              ...s,
              kind: nextKind,
              wrongRightConfig:
                nextKind === 'wrong_vs_right' && !s.wrongRightConfig
                  ? {
                      wrongLabel: 'غلط ❌',
                      rightLabel: 'صح ✅',
                      wrongEvents: [],
                      rightEvents: [],
                    }
                  : s.wrongRightConfig,
              vsConfig:
                nextKind === 'vs_compare' && !s.vsConfig
                  ? { topLabel: 'الخيار الأول', bottomLabel: 'الخيار الثاني', votePercentTop: 65 }
                  : s.vsConfig,
              checklistItems:
                nextKind === 'checklist' && !s.checklistItems
                  ? [{ text: 'تحرّك فور التمرير لفتح زاوية جديدة', accentWord: 'لفتح زاوية' }]
                  : s.checklistItems,
            }));
          }}
          className="mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#141916] px-3 py-2 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
        >
          {SCENE_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </div>

      {/* Badge & Duration */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="scene-badge" className="block text-xs font-semibold text-[#B5BDB8]">
            رقم المشهد
          </label>
          <input
            id="scene-badge"
            type="text"
            maxLength={12}
            value={scene.badge}
            onChange={(e) => updateScene(scene.id, (s) => ({ ...s, badge: e.target.value }))}
            placeholder="01"
            className="mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#141916] px-3 py-2 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="scene-duration" className="block text-xs font-semibold text-[#B5BDB8]">
            المدة (مللي ثانية)
          </label>
          <input
            id="scene-duration"
            type="number"
            min={1500}
            max={60000}
            step={100}
            value={scene.durationMs}
            onChange={(e) => {
              const v = Math.max(1500, Math.min(60000, Number(e.target.value) || 3500));
              updateScene(scene.id, (s) => ({ ...s, durationMs: v }));
            }}
            className="font-mono-tabular mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#141916] px-3 py-2 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
          />
        </div>
      </div>

      {/* Title & Subtitle */}
      <div>
        <label htmlFor="scene-title" className="block text-xs font-semibold text-[#B5BDB8]">
          العنوان الرئيسي
        </label>
        <input
          id="scene-title"
          type="text"
          value={scene.title.replace(/\{\{|\}\}/g, '')}
          onChange={(e) =>
            updateScene(scene.id, (s) => ({
              ...s,
              title: e.target.value.replace(/\{\{|\}\}/g, ''),
            }))
          }
          className="mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#141916] px-3 py-2 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="scene-subtitle" className="block text-xs font-semibold text-[#B5BDB8]">
          العنوان الفرعي
        </label>
        <input
          id="scene-subtitle"
          type="text"
          value={scene.subtitle.replace(/\{\{|\}\}/g, '')}
          onChange={(e) =>
            updateScene(scene.id, (s) => ({
              ...s,
              subtitle: e.target.value.replace(/\{\{|\}\}/g, ''),
            }))
          }
          className="mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#141916] px-3 py-2 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
        />
      </div>

      {/* Narration Script */}
      <div>
        <label htmlFor="scene-narration" className="block text-xs font-semibold text-[#B5BDB8]">
          نص التعليق الصوتي الوثائقي
        </label>
        <textarea
          id="scene-narration"
          rows={3}
          value={scene.narrationText.replace(/\{\{|\}\}/g, '')}
          onChange={(e) =>
            updateScene(scene.id, (s) => ({
              ...s,
              narrationText: e.target.value.replace(/\{\{|\}\}/g, ''),
            }))
          }
          className="mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#141916] px-3 py-2 text-xs leading-relaxed text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
        />
      </div>

      {/* Outro Controls */}
      {scene.kind === 'outro' && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-[#242B27] bg-[#141916] p-3">
          <div className="text-xs font-bold text-[#F4F7F5]">إعدادات شاشة النهاية (Outro)</div>
          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#E4EAE6]">
            <span>إظهار جملة «رتّب فريقك السداسي على ميدان»</span>
            <input
              type="checkbox"
              checked={Boolean(project.brand.showMaydanPlug)}
              onChange={(e) => updateBrand({ showMaydanPlug: e.target.checked })}
              className="accent-[#C9F73A]"
            />
          </label>
          {project.brand.showMaydanPlug && (
            <input
              type="text"
              aria-label="نص جملة شاشة النهاية"
              value={
                project.brand.maydanPlugText ??
                'رتّب فريقك السداسي مجاناً على تطبيق ميدان • الرابط بالبايو'
              }
              onChange={(e) => updateBrand({ maydanPlugText: e.target.value })}
              className="w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
            />
          )}
        </div>
      )}

      {/* Freeze-Frame Photo Upload Controls */}
      {(scene.kind === 'freeze_frame' || project.format === 'freeze_frame') && (
        <div className="flex flex-col gap-2.5 border-t border-[#1E2420] pt-3">
          <div className="text-xs font-bold text-[#F4F7F5]">لقطة مباراة حقيقية (Freeze-Frame)</div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#344039] bg-[#141916] py-3 text-xs font-medium text-[#D0D8D3] hover:border-[#C9F73A]">
            <ImagePlus className="h-4 w-4 text-[#C9F73A]" />
            <span>رفع صورة لقطة مباراة (JPG/PNG)</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handleFreezeUpload(e)}
              className="hidden"
            />
          </label>
          <div className="flex items-center justify-between gap-3 text-xs text-[#B5BDB8]">
            <span>تعتيم الخلفية</span>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.05}
              value={scene.freezeDim ?? 0.35}
              onChange={(e) =>
                updateScene(scene.id, (s) => ({ ...s, freezeDim: Number(e.target.value) }))
              }
              className="w-32 accent-[#C9F73A]"
            />
          </div>
          <label className="flex items-center justify-between text-xs text-[#B5BDB8]">
            <span>تقريب سينمائي ناعم (Ken Burns)</span>
            <input
              type="checkbox"
              checked={scene.freezeKenBurns ?? true}
              onChange={(e) =>
                updateScene(scene.id, (s) => ({ ...s, freezeKenBurns: e.target.checked }))
              }
              className="accent-[#C9F73A]"
            />
          </label>
        </div>
      )}

      {/* Wrong vs Right Labels */}
      {scene.kind === 'wrong_vs_right' && scene.wrongRightConfig && (
        <div className="grid grid-cols-2 gap-2 border-t border-[#1E2420] pt-3">
          <div>
            <label htmlFor="wr-wrong" className="block text-[11px] text-[#8A948E]">
              عنوان اللقطة الخاطئة
            </label>
            <input
              id="wr-wrong"
              type="text"
              value={scene.wrongRightConfig.wrongLabel}
              onChange={(e) =>
                updateScene(scene.id, (s) => ({
                  ...s,
                  wrongRightConfig: s.wrongRightConfig
                    ? { ...s.wrongRightConfig, wrongLabel: e.target.value }
                    : undefined,
                }))
              }
              className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
            />
          </div>
          <div>
            <label htmlFor="wr-right" className="block text-[11px] text-[#8A948E]">
              عنوان اللقطة الصحيحة
            </label>
            <input
              id="wr-right"
              type="text"
              value={scene.wrongRightConfig.rightLabel}
              onChange={(e) =>
                updateScene(scene.id, (s) => ({
                  ...s,
                  wrongRightConfig: s.wrongRightConfig
                    ? { ...s.wrongRightConfig, rightLabel: e.target.value }
                    : undefined,
                }))
              }
              className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
            />
          </div>
        </div>
      )}

      {/* Checklist Editor */}
      {scene.kind === 'checklist' && (
        <div className="flex flex-col gap-2 border-t border-[#1E2420] pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#F4F7F5]">بنود القائمة الحركية</span>
            <button
              type="button"
              onClick={() =>
                updateScene(scene.id, (s) => ({
                  ...s,
                  checklistItems: [
                    ...(s.checklistItems ?? []),
                    { text: 'قاعدة تكتيكية جديدة', accentWord: 'تكتيكية' },
                  ],
                }))
              }
              className="flex items-center gap-1 rounded-md border border-[#242B27] px-2 py-1 text-[11px] text-[#C9F73A]"
            >
              <Plus className="h-3 w-3" />
              <span>بند</span>
            </button>
          </div>
          {(scene.checklistItems ?? []).map((item, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <input
                type="text"
                value={item.text}
                onChange={(e) =>
                  updateScene(scene.id, (s) => ({
                    ...s,
                    checklistItems: (s.checklistItems ?? []).map((it, i) =>
                      i === idx ? { ...it, text: e.target.value } : it
                    ),
                  }))
                }
                className="flex-1 rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
              />
              <button
                type="button"
                aria-label={`حذف البند ${idx + 1}`}
                onClick={() =>
                  updateScene(scene.id, (s) => ({
                    ...s,
                    checklistItems: (s.checklistItems ?? []).filter((_, i) => i !== idx),
                  }))
                }
                className="rounded-lg p-1.5 text-[#8A948E] hover:text-[#FF455E]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Quick Spotlight & Tactical Events List */}
      <div className="flex flex-col gap-2 border-t border-[#1E2420] pt-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#F4F7F5]">
            الأحداث التكتيكية ({scene.events.length})
          </span>
          <button
            type="button"
            onClick={() =>
              updateScene(scene.id, (s) => ({
                ...s,
                events: [
                  ...s.events,
                  {
                    id: `sp-${Date.now()}`,
                    type: 'spotlight',
                    startRatio: 0.2,
                    endRatio: 0.85,
                    fx: 0.5,
                    fy: 0.45,
                    zoom: 1.38,
                  },
                ],
              }))
            }
            className="rounded-md border border-[#242B27] bg-[#141916] px-2 py-1 text-[11px] text-[#D0D8D3] hover:border-[#C9F73A]"
          >
            + Spotlight 1.38x
          </button>
        </div>

        {scene.events.length === 0 ? (
          <p className="text-[11px] text-[#6F7A74]">
            اختر أداة من شريط الملعب (تمريرة، تسديدة R2، مخروط رؤية، ملاحظة) لإضافتها هنا.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {scene.events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded-lg border border-[#1E2420] bg-[#141916] px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-[#F4F7F5]">{ev.type}</span>
                  <span className="font-mono-tabular mr-2 text-[11px] text-[#8A948E]">
                    {Math.round(ev.startRatio * 100)}% – {Math.round(ev.endRatio * 100)}%
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`حذف الحدث ${ev.type}`}
                  onClick={() =>
                    updateScene(scene.id, (s) => ({
                      ...s,
                      events: s.events.filter((item) => item.id !== ev.id),
                    }))
                  }
                  className="rounded p-1 text-[#8A948E] hover:text-[#FF455E]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <SceneVfxControls
        project={project}
        scene={scene}
        updateScene={updateScene}
        commitProject={commitProject}
      />
    </div>
  );
};
