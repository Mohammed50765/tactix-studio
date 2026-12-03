import type { BrandConfig, PitchFormat } from './projectSchema';

export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;
export const CAROUSEL_WIDTH = 1080;
export const CAROUSEL_HEIGHT = 1350;

export const SAFE_ZONES = {
  topStatusBarHeight: 120,
  headerTop: 135,
  headerBottom: 370,
  pitchLeft: 205,
  pitchRight: 875,
  pitchWidth: 670,
  pitchTop: 470,
  pitchBottom: 1590,
  pitchHeight: 1120,
  rightRailWidth: 205,
  bottomCaptionTop: 1620,
  watermarkY: 1790,
  coverProfileCropTop: 420,
  coverProfileCropSize: 1080,
} as const;

export const TYPOGRAPHY = {
  fontFamily: '"IBM Plex Sans Arabic", "Cairo", sans-serif',
  monoFamily: '"IBM Plex Mono", monospace',
  hookTitleSize: 136,
  sceneTitleSize: 68,
  badgeWidth: 72,
  badgeHeight: 36,
  badgeRadius: 18,
  subtitleSize: 32,
  subtitleLineHeight: 1.45,
  checklistSize: 46,
} as const;

export const DEFAULT_BRAND: BrandConfig = {
  brandNameAr: 'خُطّة',
  brandNameEn: 'TACTIX',
  igHandle: '@tactix.football',
  promoCtaText: 'احفظ الريل وشاركه مع فريقك قبل المباراة الجاية',
  showPromoOutro: true,
  seriesTag: 'سلسلة ذكاء السداسي • حـ 01',
  showTopProgressBar: true,
  shareBaitText: 'ابعته لصاحبك اللي ما بيدافع بس بيسجل ⚽😂',
  shareBaitPrompt: 'ابعته لصاحبك اللي ما بيدافع بس بيسجل ⚽😂',
  showMaydanPlug: false,
  maydanPlugText: 'رتّب فريقك السداسي مجاناً على تطبيق ميدان • الرابط بالبايو',
};

export const DEFAULT_BRAND_CONFIG = DEFAULT_BRAND;

export interface FormatPresetInfo {
  id: PitchFormat;
  labelAr: string;
  playersPerSide: number;
  pitchAspect: number;
  hasPenaltyD: boolean;
}

export const FORMAT_PRESETS: Record<PitchFormat, FormatPresetInfo> = {
  '5v5': {
    id: '5v5',
    labelAr: 'خماسي 5v5',
    playersPerSide: 5,
    pitchAspect: 1120 / 670,
    hasPenaltyD: true,
  },
  '6v6': {
    id: '6v6',
    labelAr: 'سداسي 6v6',
    playersPerSide: 6,
    pitchAspect: 1120 / 670,
    hasPenaltyD: true,
  },
  '7v7': {
    id: '7v7',
    labelAr: 'سباعي 7v7',
    playersPerSide: 7,
    pitchAspect: 1120 / 670,
    hasPenaltyD: true,
  },
  '11v11': {
    id: '11v11',
    labelAr: 'ملعب كامل 11v11',
    playersPerSide: 11,
    pitchAspect: 1120 / 670,
    hasPenaltyD: true,
  },
  freeze_frame: {
    id: 'freeze_frame',
    labelAr: 'تحليل لقطة حقيقية',
    playersPerSide: 11,
    pitchAspect: 1120 / 670,
    hasPenaltyD: false,
  },
};

export function pitchNormalizedToStage(nx: number, ny: number): { x: number; y: number } {
  return {
    x: SAFE_ZONES.pitchLeft + nx * SAFE_ZONES.pitchWidth,
    y: SAFE_ZONES.pitchTop + ny * SAFE_ZONES.pitchHeight,
  };
}

export function stageToPitchNormalized(sx: number, sy: number): { x: number; y: number } {
  const x = (sx - SAFE_ZONES.pitchLeft) / SAFE_ZONES.pitchWidth;
  const y = (sy - SAFE_ZONES.pitchTop) / SAFE_ZONES.pitchHeight;
  return {
    x: Math.min(1, Math.max(0, x)),
    y: Math.min(1, Math.max(0, y)),
  };
}
