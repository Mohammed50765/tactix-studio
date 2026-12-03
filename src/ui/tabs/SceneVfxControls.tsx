import React from 'react';
import { Eye, Flame, Layers, Sparkles, Zap } from 'lucide-react';
import type { ReelProject, ReelScene, SceneVfxConfig } from '../../schema/projectSchema';

interface SceneVfxControlsProps {
  project: ReelProject;
  scene: ReelScene;
  updateScene: (sceneId: string, updater: (s: ReelScene) => ReelScene) => void;
  commitProject: (updater: (p: ReelProject) => ReelProject) => void;
}

export const SceneVfxControls: React.FC<SceneVfxControlsProps> = ({
  project,
  scene,
  updateScene,
  commitProject,
}) => {
  const vfx: SceneVfxConfig = scene.vfx ?? {};
  const isSplit =
    scene.mode === 'split-screen' ||
    scene.kind === 'split_screen' ||
    Boolean(scene.splitScreenConfig?.enabled);

  const patchVfx = (updater: (prev: SceneVfxConfig) => SceneVfxConfig): void => {
    updateScene(scene.id, (s) => ({
      ...s,
      vfx: updater(s.vfx ?? {}),
    }));
  };

  const defA = scene.players.find((p) => p.team === 'away')?.id ?? 'a4';
  const defB =
    scene.players.filter((p) => p.team === 'away')[1]?.id ??
    scene.players[1]?.id ??
    'a5';
  const attMain =
    scene.players.find((p) => p.highlight)?.id ??
    scene.players.find((p) => p.team === 'home')?.id ??
    'h10';

  return (
    <div className="flex flex-col gap-3 border-t border-[#1E2420] pt-3">
      {/* Header */}
      <div className="flex items-center gap-1.5 text-xs font-bold text-[#C9F73A]">
        <Sparkles className="h-3.5 w-3.5" />
        <span>محرك المؤثرات البصرية المغناطيسية (11 VFX Layers)</span>
      </div>

      {/* 1. Split-Screen & 2. Kinetic Captions */}
      <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#242B27] bg-[#141916] p-2.5 text-xs">
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span className="flex items-center gap-1.5 font-semibold">
            <Layers className="h-3.5 w-3.5 text-[#C9F73A]" />
            شاشة مقارنة مزدوجة (اللاعب العادي ❌ vs الذكي ✅)
          </span>
          <input
            type="checkbox"
            checked={isSplit}
            onChange={(e) => {
              const enabled = e.target.checked;
              updateScene(scene.id, (s) => ({
                ...s,
                mode: enabled ? 'split-screen' : 'standard',
                splitScreenConfig: enabled
                  ? s.splitScreenConfig ?? {
                      enabled: true,
                      topLabel: 'اللاعب العادي ❌',
                      bottomLabel: 'اللاعب الذكي ✅',
                      topPlayers: s.players,
                      bottomPlayers: s.players,
                      topEvents: s.events,
                      bottomEvents: s.events,
                    }
                  : s.splitScreenConfig
                  ? { ...s.splitScreenConfig, enabled: false }
                  : undefined,
              }));
            }}
            className="accent-[#C9F73A]"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>الكابشن العربي الحركي المتزامن كلمة بكلمة (y ≈ 72%)</span>
          <input
            type="checkbox"
            checked={project.enableKineticCaptions !== false && scene.enableKineticCaptions !== false}
            onChange={(e) => {
              const checked = e.target.checked;
              commitProject((p) => ({ ...p, enableKineticCaptions: checked }));
              updateScene(scene.id, (s) => ({ ...s, enableKineticCaptions: checked }));
            }}
            className="accent-[#C9F73A]"
          />
        </label>
      </div>

      {/* Tactical Pitch VFX Checkboxes */}
      <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#242B27] bg-[#141916] p-2.5 text-xs">
        {/* 3. Open-Space Hatched Polygon */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>3. مضلع المساحة المفتوحة المخطط (مساحة مفتوحة!)</span>
          <input
            type="checkbox"
            checked={Boolean(vfx.openSpaceZones && vfx.openSpaceZones.length > 0)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                openSpaceZones: e.target.checked
                  ? [
                      {
                        id: 'osz-auto',
                        label: 'مساحة مفتوحة!',
                        color: 'accent',
                        startRatio: 0.08,
                        endRatio: 0.94,
                        points: [
                          { x: 0.5, y: 0.3 },
                          { x: 0.78, y: 0.25 },
                          { x: 0.75, y: 0.46 },
                          { x: 0.46, y: 0.44 },
                        ],
                      },
                    ]
                  : [],
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* 4. Fog of War & Blindspot */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span className="flex items-center gap-1">
            <Eye className="h-3.5 w-3.5 text-[#C9F73A]" />
            4. ضباب الرؤية التكتيكي والنقطة العمياء (نقطة عمياء 👁️)
          </span>
          <input
            type="checkbox"
            checked={Boolean(vfx.fogOfWar?.enabled)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                fogOfWar: {
                  enabled: e.target.checked,
                  defenderIds: prev.fogOfWar?.defenderIds ?? [],
                  coneSpreadDeg: 68,
                  coneLengthNorm: 0.34,
                  darknessOpacity: 0.72,
                  blindspotTargetPlayerId: attMain,
                  blindspotLabel: 'نقطة عمياء 👁️',
                },
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* 5. Laser Passing Lanes */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span className="flex items-center gap-1">
            <Zap className="h-3.5 w-3.5 text-[#FF3B5C]" />
            5. خط الليزر الدفاعي وكسر الممر الأخضر (Laser Shatter)
          </span>
          <input
            type="checkbox"
            checked={Boolean(vfx.laserLanes && vfx.laserLanes.length > 0)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                laserLanes: e.target.checked
                  ? [
                      {
                        id: 'll-auto',
                        fromDefenderId: defA,
                        toDefenderId: defB,
                        breakAtSec: 1.5,
                        corridorTarget: { x: 0.5, y: 0.14 },
                        corridorWidthNorm: 0.09,
                      },
                    ]
                  : [],
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* 6. Ghost Trail & Body-Feint */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>6. طيف التمويه الجسدي الثلاثي (Ghost Feint Trail)</span>
          <input
            type="checkbox"
            checked={Boolean(vfx.ghostTrails && vfx.ghostTrails.length > 0)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                ghostTrails: e.target.checked
                  ? [
                      {
                        id: 'gt-auto',
                        playerId: attMain,
                        feintAtRatio: 0.18,
                        endRatio: 0.75,
                        fakeDirection: { x: 0.28, y: 0.52 },
                        burstDirection: { x: 0.66, y: 0.36 },
                      },
                    ]
                  : [],
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* 7. Pre-Receive Scan Radar HUD */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>7. رادار المسح البصري قبل الاستلام (خصم 1.5م / جناح فاضي ✅)</span>
          <input
            type="checkbox"
            checked={Boolean(vfx.scanRadars && vfx.scanRadars.length > 0)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                scanRadars: e.target.checked
                  ? [
                      {
                        id: 'sr-auto',
                        playerId: attMain,
                        triggerRatio: 0.12,
                        durationSec: 0.65,
                        tags: ['خصم 1.5م ⚠️', 'جناح فاضي ✅'],
                      },
                    ]
                  : [],
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* 8. Elastic Defensive Tether */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>8. خيط الجاذبية وسحب المدافع (Elastic Tether)</span>
          <input
            type="checkbox"
            checked={Boolean(vfx.elasticTethers && vfx.elasticTethers.length > 0)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                elasticTethers: e.target.checked
                  ? [
                      {
                        id: 'et-auto',
                        fromPlayerId: defA,
                        toPlayerId: attMain,
                        startRatio: 0.05,
                        endRatio: 0.92,
                        label: 'سحب الرقيب',
                      },
                    ]
                  : [],
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* 10. Live Threat / xG Meter HUD */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span className="flex items-center gap-1">
            <Flame className="h-3.5 w-3.5 text-[#10B981]" />
            10. عداد نسبة الخطورة الحي (xG Threat Meter HUD)
          </span>
          <input
            type="checkbox"
            checked={Boolean(vfx.threatMeter?.enabled)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                threatMeter: {
                  enabled: e.target.checked,
                  label: 'نسبة الخطورة',
                  keyframes: [
                    { atRatio: 0, percent: 14 },
                    { atRatio: 0.45, percent: 46 },
                    { atRatio: 0.78, percent: 86 },
                  ],
                },
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* 11. 11v11 -> 6v6 Pitch Scale Morph */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>11. تحويل هندسي للملعب (11v11 ➔ 6v6 Pitch Morph)</span>
          <input
            type="checkbox"
            checked={Boolean(vfx.pitchScaleMorph?.enabled)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                pitchScaleMorph: {
                  enabled: e.target.checked,
                  fromFormat: '11v11',
                  toFormat: '6v6',
                  startRatio: 0.15,
                  endRatio: 0.65,
                },
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>

        {/* Debate Trap (Pause & Guess A vs B) */}
        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>فخ الجدل والتصويت (خيار A vs خيار B + نبض القلب)</span>
          <input
            type="checkbox"
            checked={Boolean(vfx.debateTrap?.enabled)}
            onChange={(e) =>
              patchVfx((prev) => ({
                ...prev,
                debateTrap: {
                  enabled: e.target.checked,
                  triggerAtSec: 1.2,
                  pauseDurationSec: 2.5,
                  question: 'مين الغلطان؟ المدافع رقم 4 أم المحور رقم 6؟',
                  optionA: 'خيار A: المدافع رقم 4',
                  optionB: 'خيار B: المحور رقم 6',
                  leaveOpenForComments: true,
                },
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>
      </div>

      {/* 9. Camera Rig Mode Selector (POV Drop / Ball-Tracking Slow-Mo / Standard) */}
      <div className="rounded-xl border border-[#242B27] bg-[#141916] p-2.5 text-xs">
        <label htmlFor="camera-rig-mode" className="block font-semibold text-[#B5BDB8]">
          9. كاميرا السينما والتصوير البطيء (POV Drop & Ball-Tracking)
        </label>
        <select
          id="camera-rig-mode"
          value={vfx.cameraRig?.mode ?? 'standard'}
          onChange={(e) => {
            const mode = e.target.value as 'standard' | 'pov-drop' | 'ball-tracking';
            patchVfx((prev) => ({
              ...prev,
              cameraRig: {
                mode,
                povTargetPlayerId: attMain,
                povStartRatio: 0.18,
                povEndRatio: 0.75,
                zoomLevel: 1.32,
                slowMoStartRatio: mode === 'ball-tracking' ? 0.35 : undefined,
                slowMoEndRatio: mode === 'ball-tracking' ? 0.62 : undefined,
                slowMoFactor: 0.25,
                enableImpactShake: true,
              },
            }));
          }}
          className="mt-1.5 w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
        >
          <option value="standard">كاميرا تكتيكية قياسية + اهتزاز التسديد (3px Impact Shake)</option>
          <option value="pov-drop">منظور كتف اللاعب الأول 3D (1st-Person POV Drop)</option>
          <option value="ball-tracking">تتبع الكرة 1.3x + تصوير بطيء 0.25x (Ball-Tracking Slow-Mo)</option>
        </select>
      </div>

      {/* Algorithmic Retention Settings (Series Tag & Rewatch Hook) */}
      <div className="flex flex-col gap-2 rounded-xl border border-[#242B27] bg-[#141916] p-2.5 text-xs">
        <div className="font-bold text-[#F4F7F5]">هندسة الاحتفاظ بالمشاهد (Retention & Rewatch)</div>
        <div>
          <label htmlFor="series-tag-input" className="block text-[11px] text-[#8A948E]">
            شارة السلسلة أعلى اليمين (Episode Series Badge)
          </label>
          <input
            id="series-tag-input"
            type="text"
            value={project.brand.seriesTag ?? ''}
            onChange={(e) =>
              commitProject((p) => ({
                ...p,
                brand: { ...p.brand, seriesTag: e.target.value },
              }))
            }
            placeholder="سلسلة ذكاء السداسي • حـ 01"
            className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between text-[#E4EAE6]">
          <span>هوك التفصيلة الخفية لإعادة المشاهدة (ثانية 4 ➔ ارجع شوفه 👀)</span>
          <input
            type="checkbox"
            checked={Boolean(project.hiddenDetailHook?.enabled)}
            onChange={(e) =>
              commitProject((p) => ({
                ...p,
                hiddenDetailHook: {
                  enabled: e.target.checked,
                  targetPlayerNumber: p.hiddenDetailHook?.targetPlayerNumber ?? 7,
                  targetTimeSec: p.hiddenDetailHook?.targetTimeSec ?? 4,
                  promptText:
                    p.hiddenDetailHook?.promptText ??
                    'انتبهت شو ساوى رقم 7 بالثانية 4؟ ارجع شوفه 👀',
                },
              }))
            }
            className="accent-[#C9F73A]"
          />
        </label>
      </div>
    </div>
  );
};
