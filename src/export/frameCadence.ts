/**
 * Frame-deadline helpers for wall-clock MediaRecorder capture.
 * Deadlines are derived from the export start time, never accumulated from rounded delays.
 */
export function computeFrameDeadlineMs(frameIndex: number, fps: 30 | 60): number {
  const safeIndex = Number.isFinite(frameIndex) ? Math.max(0, Math.floor(frameIndex)) : 0;
  const safeFps: 30 | 60 = fps === 60 ? 60 : 30;
  return ((safeIndex + 1) * 1_000) / safeFps;
}

export function computeFrameDelayMs(
  startedAtMs: number,
  frameIndex: number,
  fps: 30 | 60,
  nowMs: number
): number {
  const safeStart = Number.isFinite(startedAtMs) ? startedAtMs : 0;
  const safeNow = Number.isFinite(nowMs) ? nowMs : safeStart;
  return Math.max(0, safeStart + computeFrameDeadlineMs(frameIndex, fps) - safeNow);
}
