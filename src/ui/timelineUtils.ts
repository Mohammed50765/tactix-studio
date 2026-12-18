export interface TimelineSceneInput {
  id: string;
  durationMs: number;
}

export interface TimelineSceneWindow {
  id: string;
  startMs: number;
  endMs: number;
}

export interface TimelineLayout {
  windows: TimelineSceneWindow[];
  startMsBySceneId: Map<string, number>;
  totalDurationMs: number;
}

export function buildSceneTimeline(scenes: readonly TimelineSceneInput[]): TimelineLayout {
  let cursorMs = 0;
  const windows: TimelineSceneWindow[] = [];
  const startMsBySceneId = new Map<string, number>();

  for (const scene of scenes) {
    const durationMs = Number.isFinite(scene.durationMs) ? Math.max(0, scene.durationMs) : 0;
    const startMs = cursorMs;
    const endMs = startMs + durationMs;
    windows.push({ id: scene.id, startMs, endMs });
    startMsBySceneId.set(scene.id, startMs);
    cursorMs = endMs;
  }

  return { windows, startMsBySceneId, totalDurationMs: cursorMs };
}

/** Formats to tenths of a second without producing invalid 00:60.0 rollover. */
export function formatTimecode(ms: number): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalTenths = Math.round(safeMs / 100);
  const totalSeconds = Math.floor(totalTenths / 10);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenths = totalTenths % 10;
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0') + '.' + tenths;
}

export function getCueRatioFromPointer(
  clientX: number,
  rectRight: number,
  rectWidth: number
): number {
  if (![clientX, rectRight, rectWidth].every(Number.isFinite)) return 0;
  const width = Math.max(1, rectWidth);
  const ratio = (rectRight - clientX) / width;
  return Math.min(0.95, Math.max(0, ratio));
}

export function getCueRatioFromKeyboard(
  currentRatio: number,
  key: 'ArrowLeft' | 'ArrowRight',
  shiftKey = false
): number {
  const current = Number.isFinite(currentRatio)
    ? Math.min(0.95, Math.max(0, currentRatio))
    : 0;
  const step = shiftKey ? 0.1 : 0.01;
  const direction = key === 'ArrowLeft' ? 1 : -1;
  return Math.min(0.95, Math.max(0, current + direction * step));
}

export const FALLBACK_WAVEFORM: readonly number[] = Object.freeze(
  Array.from({ length: 24 }, (_, index) => 0.12 + ((index * 7) % 5) * 0.04)
);
