import { PerformanceProfileSnapshot, PerformanceQualityPreset } from './types';

export interface PerformancePresetConfig {
  preset: PerformanceQualityPreset;
  maxDpr: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  maxIkActors: number;
  labelAr: string;
  labelEn: string;
  note: string;
}

export const PERFORMANCE_PRESETS: Record<PerformanceQualityPreset, PerformancePresetConfig> = {
  high: {
    preset: 'high',
    maxDpr: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    maxIkActors: 14,
    labelAr: 'جودة عالية (Desktop)',
    labelEn: 'High (Desktop GPU)',
    note: 'Full DPR up to 2x, 1024px PCF shadows, 2-bone Foot IK on all up to 14 active players (7v7).',
  },
  balanced: {
    preset: 'balanced',
    maxDpr: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 512,
    maxIkActors: 6,
    labelAr: 'متوازن (Balanced)',
    labelEn: 'Balanced (Mid-Tier)',
    note: '1.25x DPR cap, 512px shadows, shared AssetContainer geometry, Foot IK on up to 6 actors.',
  },
  'android-mobile': {
    preset: 'android-mobile',
    maxDpr: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 0,
    maxIkActors: 3,
    labelAr: 'وضع أندرويد (Mobile)',
    labelEn: 'Android Mobile Optimized',
    note: '1.0x DPR, dynamic shadows disabled for tile-based mobile GPUs, Foot IK prioritized on ball-carrier + focus actors.',
  },
};

export function resolveDefaultPerformancePreset(
  viewportWidthPx: number,
  hasCoarsePointer: boolean
): PerformanceQualityPreset {
  const width = Number.isFinite(viewportWidthPx) ? Math.max(0, viewportWidthPx) : 1280;
  if (hasCoarsePointer && width <= 640) return 'android-mobile';
  if (hasCoarsePointer || width <= 1024) return 'balanced';
  return 'high';
}

export function resolveHardwareScalingLevel(
  preset: PerformanceQualityPreset,
  devicePixelRatio = 1
): number {
  const cfg = PERFORMANCE_PRESETS[preset];
  const clampedDpr = Math.max(0.75, Math.min(cfg.maxDpr, devicePixelRatio || 1));
  return Number((1 / clampedDpr).toFixed(3));
}

export function buildPerformanceSnapshot(
  preset: PerformanceQualityPreset,
  devicePixelRatio: number,
  activeIkActors: number
): PerformanceProfileSnapshot {
  const cfg = PERFORMANCE_PRESETS[preset];
  return {
    preset,
    hardwareScalingLevel: resolveHardwareScalingLevel(preset, devicePixelRatio),
    shadowsEnabled: cfg.shadowsEnabled,
    shadowMapSize: cfg.shadowMapSize,
    ikActiveActors: activeIkActors,
    estimatedAndroidNote: cfg.note,
  };
}
