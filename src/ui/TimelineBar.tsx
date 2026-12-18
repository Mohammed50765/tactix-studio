import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Target,
  Trash2,
} from 'lucide-react';
import { applyTapSyncToScene } from '../audio/micRecorder';
import { getTheme } from '../engine/themes';
import { useStudioStore } from '../store/useStudioStore';
import {
  FALLBACK_WAVEFORM,
  buildSceneTimeline,
  formatTimecode,
  getCueRatioFromKeyboard,
  getCueRatioFromPointer,
} from './timelineUtils';

export const TimelineBar: React.FC = () => {
  const {
    project,
    selectedSceneId,
    currentTimeMs,
    setCurrentTimeMs,
    isPlaying,
    togglePlay,
    totalDurationMs,
    waveforms,
    jumpToScene,
    addScene,
    duplicateScene,
    deleteScene,
    moveScene,
    moveCuePin,
    updateScene,
    pushToast,
  } = useStudioStore();

  const [tapSyncActive, setTapSyncActive] = useState(false);
  const tapBeatsRef = useRef<number[]>([]);
  const tapSyncSceneIdRef = useRef(selectedSceneId);
  const pointerCleanupRef = useRef<(() => void) | null>(null);

  const activeTheme = getTheme(project.themeId);
  const { windows: sceneWindows, startMsBySceneId: sceneStartMsMap } = useMemo(
    () => buildSceneTimeline(project.scenes),
    [project.scenes]
  );

  useEffect(() => {
    if (tapSyncSceneIdRef.current === selectedSceneId) return;
    tapSyncSceneIdRef.current = selectedSceneId;
    tapBeatsRef.current = [];
    if (tapSyncActive) {
      pushToast('تم تغيير المشهد؛ بدأت قائمة نبضات مستقلة للمشهد الجديد.', 'info');
    }
  }, [selectedSceneId, tapSyncActive, pushToast]);

  useEffect(() => () => pointerCleanupRef.current?.(), []);

  const recordTapBeat = useCallback(() => {
    if (tapSyncSceneIdRef.current !== selectedSceneId) {
      tapSyncSceneIdRef.current = selectedSceneId;
      tapBeatsRef.current = [];
    }
    const startMs = sceneStartMsMap.get(selectedSceneId) ?? 0;
    const localMs = Math.max(0, currentTimeMs - startMs);
    tapBeatsRef.current.push(localMs);
    const activeScene = project.scenes.find((s) => s.id === selectedSceneId);
    if (activeScene) {
      updateScene(selectedSceneId, (sc) => applyTapSyncToScene(sc, tapBeatsRef.current));
      pushToast(
        `تم تثبيت نبضة تزامن #${tapBeatsRef.current.length} عند ${(localMs / 1000).toFixed(2)}s`,
        'success'
      );
    }
  }, [currentTimeMs, project.scenes, selectedSceneId, updateScene, pushToast]);

  // Keep the Space shortcut out of text fields and native interactive controls.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code !== 'Space' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest('input, textarea, select, button, a, [role="button"], [role="textbox"], [contenteditable="true"]'))
      ) {
        return;
      }

      e.preventDefault();
      if (tapSyncActive && isPlaying) {
        recordTapBeat();
      } else {
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tapSyncActive, isPlaying, recordTapBeat, togglePlay]);

  const handlePinPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    sceneId: string,
    eventId: string
  ): void => {
    e.stopPropagation();
    const trackEl = e.currentTarget.parentElement;
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const pointerId = e.pointerId;

    pointerCleanupRef.current?.();
    const onMove = (ev: PointerEvent): void => {
      if (ev.pointerId !== pointerId) return;
      moveCuePin(sceneId, eventId, getCueRatioFromPointer(ev.clientX, rect.right, rect.width));
    };
    function cleanup(): void {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onFinish);
      window.removeEventListener('pointercancel', onFinish);
      if (pointerCleanupRef.current === cleanup) pointerCleanupRef.current = null;
    }
    function onFinish(ev: PointerEvent): void {
      if (ev.pointerId === pointerId) cleanup();
    }

    pointerCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onFinish);
    window.addEventListener('pointercancel', onFinish);
  };

  return (
    <section
      aria-label="الخط الزمني للمشاهد"
      className="flex shrink-0 flex-col border-t border-[#242B27] bg-[#0F1311] px-3 py-2.5 sm:px-4"
    >
      {/* Transport + Scrubber Row */}
      <div className="mb-2.5 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل المعاينة'}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#0B0D0C] transition-transform active:scale-95"
            style={{ backgroundColor: activeTheme.accent }}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setCurrentTimeMs(0)}
            aria-label="إعادة من البداية"
            title="إعادة من 00:00"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#242B27] bg-[#141916] text-[#B5BDB8] hover:text-[#F4F7F5]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <span
            data-testid="timeline-timecode"
            dir="ltr"
            className="font-mono-tabular px-2 text-xs font-medium text-[#E4EAE6] whitespace-nowrap"
          >
            {formatTimecode(currentTimeMs)} / {formatTimecode(totalDurationMs)}
          </span>

          <span
            data-testid="timeline-charon-pure-tag"
            dir="ltr"
            className="font-mono-tabular rounded border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#E8C96D] whitespace-nowrap"
          >
            v-charon-pure
          </span>
        </div>

        {/* Smooth Scrubber */}
        <div className="flex min-w-[140px] flex-1 items-center">
          <label htmlFor="timeline-scrubber" className="sr-only">
            شريط التمرير الزمني
          </label>
          <input
            id="timeline-scrubber"
            type="range"
            min={0}
            max={Math.max(100, totalDurationMs)}
            step={1}
            value={Math.max(0, Math.min(totalDurationMs, currentTimeMs))}
            aria-valuetext={`${formatTimecode(currentTimeMs)} من ${formatTimecode(totalDurationMs)}`}
            onChange={(e) => setCurrentTimeMs(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#242B27] accent-[#C9F73A]"
          />
        </div>

        {/* Tap-to-Sync & Scene Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={tapSyncActive}
            onClick={() => {
              if (!tapSyncActive) {
                tapBeatsRef.current = [];
                tapSyncSceneIdRef.current = selectedSceneId;
                setTapSyncActive(true);
                pushToast('وضع Tap-to-Sync فعّال: شغّل المقطع واضغط Space أو زر النبضة على الكلمات', 'info');
              } else {
                recordTapBeat();
              }
            }}
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tapSyncActive
                ? 'border-[#C9F73A] bg-[#C9F73A]/15 text-[#C9F73A]'
                : 'border-[#242B27] bg-[#141916] text-[#B5BDB8] hover:text-[#F4F7F5]'
            }`}
          >
            <Target className="h-3.5 w-3.5" />
            <span>{tapSyncActive ? 'تثبيت نبضة' : 'Tap-to-Sync'}</span>
          </button>

          {tapSyncActive && (
            <button
              type="button"
              onClick={() => {
                setTapSyncActive(false);
                tapBeatsRef.current = [];
                tapSyncSceneIdRef.current = selectedSceneId;
              }}
              className="h-8 rounded-lg border border-[#242B27] px-2 text-xs text-[#8A948E] hover:text-[#F4F7F5]"
            >
              إنهاء
            </button>
          )}

          <button
            type="button"
            onClick={addScene}
            className="flex h-8 items-center gap-1 rounded-lg border border-[#242B27] bg-[#141916] px-2.5 text-xs font-medium text-[#F4F7F5] hover:border-[#3A443E] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>مشهد</span>
          </button>
        </div>
      </div>

      {/* Horizontal Scene Strip with Mini Waveforms & Draggable Cue Pins */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {project.scenes.map((scene, idx) => {
          const isSelected = scene.id === selectedSceneId;
          const win = sceneWindows[idx];
          const isActiveNow =
            win !== undefined && currentTimeMs >= win.startMs && currentTimeMs < win.endMs;
          const peaks = waveforms[scene.id];

          return (
            <div
              key={scene.id}
              className={`group flex w-44 shrink-0 flex-col rounded-xl border p-2 transition-colors ${
                isSelected
                  ? 'bg-[#171D19]'
                  : isActiveNow
                  ? 'border-[#4B5851] bg-[#141916]'
                  : 'border-[#242B27] bg-[#121614] hover:border-[#35403A]'
              }`}
              style={isSelected ? { borderColor: activeTheme.accent } : undefined}
            >
              <button
                type="button"
                onClick={() => jumpToScene(scene.id)}
                aria-current={isSelected ? 'step' : undefined}
                className="flex w-full items-center justify-between gap-1 text-right"
              >
                <span className="truncate text-xs font-bold text-[#F4F7F5]">
                  {scene.badge ? `${scene.badge.replace(/\{\{|\}\}/g, '')}. ` : ''}
                  {scene.title.replace(/\{\{|\}\}/g, '')}
                </span>
                <span className="font-mono-tabular shrink-0 text-[11px] text-[#8A948E]">
                  {(scene.durationMs / 1000).toFixed(1)}s
                </span>
              </button>

              {/* Mini Audio Waveform + Draggable Event Cue Pins */}
              <div
                className="relative mt-2 flex h-7 items-end gap-[2px] rounded-md bg-[#0B0D0C] px-1.5 py-1"
                title="اسحب نقاط المؤشرات لتغيير توقيت الحركات"
              >
                {(peaks ?? FALLBACK_WAVEFORM).map(
                  (amp, barIdx) => (
                    <div
                      key={barIdx}
                      className="flex-1 rounded-sm"
                      style={{
                        height: `${Math.max(14, Math.round(amp * 100))}%`,
                        backgroundColor: peaks ? activeTheme.accent : '#2A332E',
                        opacity: peaks ? 0.65 : 0.45,
                      }}
                    />
                  )
                )}

                {scene.events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onPointerDown={(e) => handlePinPointerDown(e, scene.id, ev.id)}
                    onKeyDown={(event) => {
                      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                      event.preventDefault();
                      moveCuePin(scene.id, ev.id, getCueRatioFromKeyboard(ev.startRatio, event.key, event.shiftKey));
                    }}
                    aria-label={`مؤشر ${ev.type}: ${Math.round(ev.startRatio * 100)}%؛ استخدم السهمين لضبط التوقيت`}
                    aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight"
                    title={`${ev.type} (${Math.round(ev.startRatio * 100)}%) — اسحب أو استخدم الأسهم لضبط التوقيت`}
                    className="absolute top-0.5 h-6 w-2 -translate-x-1/2 cursor-ew-resize touch-none rounded-sm bg-white hover:scale-125"
                    style={{ right: `${Math.round(ev.startRatio * 100)}%` }}
                  />
                ))}
              </div>

              {/* Compact Reorder / Duplicate / Delete Controls */}
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#8A948E]">
                <span>{scene.audioMeta ? 'صوت متزامن' : `${scene.events.length} حركات`}</span>
                <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => moveScene(scene.id, -1)}
                    disabled={idx === 0}
                    aria-label={`تقديم المشهد ${scene.title}`}
                    className="rounded p-0.5 hover:bg-[#222A25] disabled:opacity-30"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveScene(scene.id, 1)}
                    disabled={idx === project.scenes.length - 1}
                    aria-label={`تأخير المشهد ${scene.title}`}
                    className="rounded p-0.5 hover:bg-[#222A25] disabled:opacity-30"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateScene(scene.id)}
                    aria-label={`تكرار المشهد ${scene.title}`}
                    className="rounded p-0.5 hover:bg-[#222A25]"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteScene(scene.id)}
                    disabled={project.scenes.length <= 1}
                    aria-label={`حذف المشهد ${scene.title}`}
                    className="rounded p-0.5 hover:bg-[#2E1A1E] hover:text-[#FF455E] disabled:opacity-30"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
