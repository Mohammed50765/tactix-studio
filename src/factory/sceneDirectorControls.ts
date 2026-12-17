export const CAMERA_ZOOM_MIN = 0.84;
export const CAMERA_ZOOM_MAX = 1.2;
export const CAMERA_ZOOM_STEP = 0.02;
export const DEFAULT_CAMERA_ZOOM = 0.94;

export const CAMERA_FRAMING_PRESETS = [
  {
    id: 'wide',
    labelAr: 'واسعة تكتيكية',
    labelEn: 'Wide tactical',
    zoom: 0.88,
    pitchDeg: 68,
    yawDeg: 0,
    rollDeg: 0,
    noteAr: 'لقطة واسعة تُظهر خطوط التمرير والتمركز والمساحات خلف الضغط.',
    noteEn: 'Wide tactical frame showing passing lanes, team shape and space behind the press.',
  },
  {
    id: 'broadcast',
    labelAr: 'بث متوازنة',
    labelEn: 'Balanced broadcast',
    zoom: 0.94,
    pitchDeg: 54,
    yawDeg: 0,
    rollDeg: 0,
    noteAr: 'زاوية بث متوازنة تُبقي حامل الكرة وخياراته القريبة داخل إطار واضح.',
    noteEn: 'Balanced broadcast framing keeps the ball carrier and nearby options clearly visible.',
  },
  {
    id: 'detail',
    labelAr: 'تفصيل سينمائي',
    labelEn: 'Cinematic detail',
    zoom: 1.08,
    pitchDeg: 44,
    yawDeg: 3,
    rollDeg: 1.5,
    noteAr: 'تقريب سينمائي على اللاعب المستهدف مع الحفاظ على سياق الحركة والضغط.',
    noteEn: 'Cinematic push-in on the target player while retaining enough context around the action.',
  },
] as const;

export type CameraFramingPresetId = (typeof CAMERA_FRAMING_PRESETS)[number]['id'];

export function normalizeSceneCameraZoom(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CAMERA_ZOOM;
  const clamped = Math.min(CAMERA_ZOOM_MAX, Math.max(CAMERA_ZOOM_MIN, value));
  return Math.round(clamped * 100) / 100;
}

export function getCameraFramingPresetId(value: number): CameraFramingPresetId | null {
  const zoom = normalizeSceneCameraZoom(value);
  const preset = CAMERA_FRAMING_PRESETS.find(
    (candidate) => Math.abs(candidate.zoom - zoom) <= CAMERA_ZOOM_STEP / 2
  );
  return preset?.id ?? null;
}

export function getSceneCameraFramingPresetId(
  settings: Partial<SceneCameraDefaults>,
  defaults: SceneCameraDefaults
): CameraFramingPresetId | null {
  const zoom = normalizeSceneCameraZoom(settings.zoom ?? defaults.zoom);
  const pitchDeg = normalizeSceneCameraPitch(settings.pitchDeg ?? defaults.pitchDeg);
  const yawDeg = normalizeSceneCameraYaw(settings.yawDeg ?? defaults.yawDeg);
  const rollDeg = normalizeSceneCameraRoll(settings.rollDeg ?? defaults.rollDeg);
  const preset = CAMERA_FRAMING_PRESETS.find((candidate) =>
    Math.abs(candidate.zoom - zoom) <= CAMERA_ZOOM_STEP / 2 &&
    Math.abs(candidate.pitchDeg - pitchDeg) <= 0.5 &&
    Math.abs(candidate.yawDeg - yawDeg) <= 0.1 &&
    Math.abs(candidate.rollDeg - rollDeg) <= 0.1
  );
  return preset?.id ?? null;
}

export const CAMERA_PITCH_MIN = 38;
export const CAMERA_PITCH_MAX = 72;
export const CAMERA_YAW_MIN = -16;
export const CAMERA_YAW_MAX = 16;
export const CAMERA_ROLL_MIN = -7;
export const CAMERA_ROLL_MAX = 7;

export interface SceneCameraDefaults {
  zoom: number;
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
  focusX: number;
  focusY: number;
}

/** Mirrors the broadcast camera defaults used by evaluateFactoryReelFrame. */
export function getSceneCameraDefaults(
  index: number,
  sceneCount: number,
  hasStarSpec = false
): SceneCameraDefaults {
  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const safeCount = Number.isFinite(sceneCount) ? Math.max(1, Math.floor(sceneCount)) : 1;
  const isLast = safeIndex === safeCount - 1;
  const isPenult = safeCount >= 4 && safeIndex === safeCount - 2;

  return {
    zoom: safeIndex === 0 ? 1.03 : safeIndex === 1 ? 0.91 : safeIndex === 2 ? 1.02 : isLast ? 0.92 : isPenult && !hasStarSpec ? 0.9 : 0.98,
    pitchDeg: safeIndex === 0 ? 54 : safeIndex === 1 ? 61 : safeIndex === 2 ? 52 : isLast ? 62 : 55,
    yawDeg: safeIndex === 0 ? -2.2 : safeIndex === 1 ? 0.5 : safeIndex === 2 ? 4.2 : isLast ? 0 : -2.6,
    rollDeg: safeIndex === 0 ? -1.1 : safeIndex === 1 ? 0 : safeIndex === 2 ? 2.1 : isLast ? 0 : -1.2,
    focusX: 0.5,
    focusY: isPenult && !hasStarSpec ? 0.58 : 0.52,
  };
}

function clampAndRound(value: number, min: number, max: number, decimals: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  const factor = 10 ** decimals;
  return Math.round(Math.min(max, Math.max(min, value)) * factor) / factor;
}

export function normalizeSceneCameraPitch(value: number): number {
  return clampAndRound(value, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX, 0, 55);
}

export function normalizeSceneCameraYaw(value: number): number {
  return clampAndRound(value, CAMERA_YAW_MIN, CAMERA_YAW_MAX, 1, 0);
}

export function normalizeSceneCameraRoll(value: number): number {
  return clampAndRound(value, CAMERA_ROLL_MIN, CAMERA_ROLL_MAX, 1, 0);
}

export const CAMERA_FOCUS_MIN = 0.24;
export const CAMERA_FOCUS_MAX = 0.76;

export function normalizeSceneCameraFocus(value: number): number {
  return clampAndRound(value, CAMERA_FOCUS_MIN, CAMERA_FOCUS_MAX, 2, 0.5);
}
