import { PerformanceProfileSnapshot, PerformanceQualityPreset } from './types';

export interface PerformancePresetConfig {
  preset: PerformanceQualityPreset;
  maxDpr: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  maxIkActors: number;
  bloomEnabled: boolean;
  fxaaEnabled: boolean;
  bloomWeight: number;
  bloomKernel: number;
  labelAr: string;
  labelEn: string;
  note: string;
}

/**
 * Fills a caller-owned list with actors selected for full-body foot IK.
 * Ball carrier and explicit camera focus always take priority over roster order.
 * A reusable output array keeps the per-frame path allocation-free.
 */
export function fillFootIkActorPriorityOrder<T extends { id: string }>(
  actors: readonly T[],
  maxIkActors: number,
  ballOwnerActorId: string | null,
  focusActorId: string,
  out: T[]
): T[] {
  out.length = 0;
  const limit = Number.isFinite(maxIkActors)
    ? Math.max(0, Math.min(actors.length, Math.floor(maxIkActors)))
    : 0;
  if (limit === 0) return out;

  if (ballOwnerActorId && ballOwnerActorId !== 'ball' && ballOwnerActorId !== 'centroid') {
    for (const actor of actors) {
      if (actor.id === ballOwnerActorId) {
        out.push(actor);
        break;
      }
    }
  }

  if (
    out.length < limit &&
    focusActorId &&
    focusActorId !== ballOwnerActorId &&
    focusActorId !== 'ball' &&
    focusActorId !== 'centroid'
  ) {
    for (const actor of actors) {
      if (actor.id === focusActorId) {
        out.push(actor);
        break;
      }
    }
  }

  for (const actor of actors) {
    if (out.length >= limit) break;
    let alreadySelected = false;
    for (const selected of out) {
      if (selected.id === actor.id) {
        alreadySelected = true;
        break;
      }
    }
    if (!alreadySelected) out.push(actor);
  }

  return out;
}

export const PERFORMANCE_PRESETS: Record<PerformanceQualityPreset, PerformancePresetConfig> = {
  high: {
    preset: 'high',
    maxDpr: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    maxIkActors: 14,
    bloomEnabled: true,
    fxaaEnabled: true,
    bloomWeight: 0.28,
    bloomKernel: 48,
    labelAr: 'جودة عالية (Desktop)',
    labelEn: 'High (Desktop GPU)',
    note: 'Full DPR up to 2x, 2048px pitch-fitted PCF shadows, FXAA + HDR bloom, 2-bone Foot IK on all up to 14 active players (7v7).',
  },
  balanced: {
    preset: 'balanced',
    maxDpr: 1.25,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    maxIkActors: 6,
    bloomEnabled: true,
    fxaaEnabled: true,
    bloomWeight: 0.2,
    bloomKernel: 32,
    labelAr: 'متوازن (Balanced)',
    labelEn: 'Balanced (Mid-Tier)',
    note: '1.25x DPR cap, 1024px PCF shadows, lighter bloom, Foot IK on up to 6 actors.',
  },
  'android-mobile': {
    preset: 'android-mobile',
    maxDpr: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 0,
    maxIkActors: 3,
    bloomEnabled: false,
    fxaaEnabled: true,
    bloomWeight: 0,
    bloomKernel: 16,
    labelAr: 'وضع أندرويد (Mobile)',
    labelEn: 'Android Mobile Optimized',
    note: '1.0x DPR, dynamic shadows & bloom disabled for tile-based mobile GPUs, Foot IK prioritized on ball-carrier + focus actors.',
  },
};

/**
 * Offline renders can spend additional CPU/GPU time per frame, so they use the
 * desktop-quality actor budget even when the interactive preview is mobile-tuned.
 */
export function resolveEffectiveMaxIkActors(
  previewPreset: PerformanceQualityPreset,
  isExporting: boolean
): number {
  return PERFORMANCE_PRESETS[isExporting ? 'high' : previewPreset].maxIkActors;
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
