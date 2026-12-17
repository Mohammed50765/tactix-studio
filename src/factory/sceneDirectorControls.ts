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
    noteAr: 'لقطة واسعة تُظهر خطوط التمرير والتمركز والمساحات خلف الضغط.',
    noteEn: 'Wide tactical frame showing passing lanes, team shape and space behind the press.',
  },
  {
    id: 'broadcast',
    labelAr: 'بث متوازنة',
    labelEn: 'Balanced broadcast',
    zoom: 0.94,
    noteAr: 'زاوية بث متوازنة تُبقي حامل الكرة وخياراته القريبة داخل إطار واضح.',
    noteEn: 'Balanced broadcast framing keeps the ball carrier and nearby options clearly visible.',
  },
  {
    id: 'detail',
    labelAr: 'تفصيل سينمائي',
    labelEn: 'Cinematic detail',
    zoom: 1.08,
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
