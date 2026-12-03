import type { BrandConfig, ReelProject, ThemeId } from '../schema/projectSchema';
import {
  type ExportProgress,
  type ExportResult,
  exportReelToMp4,
  triggerBlobDownload,
} from './mp4Exporter';

export type BatchItemStatus = 'pending' | 'rendering' | 'done' | 'error' | 'cancelled';

export interface BatchQueueItem {
  queueId: string;
  project: ReelProject;
  status: BatchItemStatus;
  percent: number;
  errorMessage?: string;
}

export interface BatchBrandOverride {
  themeId: ThemeId;
  brand: BrandConfig;
  loopSeamless?: boolean;
}

export interface BatchRunOptions {
  fps: 30 | 60;
  brandOverride: BatchBrandOverride;
  autoDownload?: boolean;
  signal?: AbortSignal;
  onItemUpdate: (queueId: string, patch: Partial<BatchQueueItem>) => void;
  exporterFn?: (
    project: ReelProject,
    opts: { fps: 30 | 60; signal?: AbortSignal; onProgress?: (p: ExportProgress) => void }
  ) => Promise<ExportResult>;
}

/**
 * Applies unified brand skin, @handle, and promo outro config to a queued project.
 */
export function applyUnifiedBrand(
  project: ReelProject,
  override: BatchBrandOverride
): ReelProject {
  return {
    ...project,
    themeId: override.themeId,
    brand: { ...override.brand },
    loopSeamless: override.loopSeamless ?? project.loopSeamless,
  };
}

/**
 * Sequential Batch Reel Factory queue renderer with unified branding, live per-item progress,
 * and immediate AbortController cancellation.
 */
export async function runBatchQueue(
  items: BatchQueueItem[],
  options: BatchRunOptions
): Promise<{ completed: number; failed: number; cancelled: number }> {
  const {
    fps,
    brandOverride,
    autoDownload = true,
    signal,
    onItemUpdate,
    exporterFn = exportReelToMp4,
  } = options;

  let completed = 0;
  let failed = 0;
  let cancelled = 0;

  for (const item of items) {
    if (signal?.aborted) {
      cancelled++;
      onItemUpdate(item.queueId, { status: 'cancelled' });
      continue;
    }

    onItemUpdate(item.queueId, { status: 'rendering', percent: 0, errorMessage: undefined });
    const brandedProject = applyUnifiedBrand(item.project, brandOverride);

    try {
      const result = await exporterFn(brandedProject, {
        fps,
        signal,
        onProgress: (p) => {
          onItemUpdate(item.queueId, { percent: p.percent });
        },
      });

      if (autoDownload && typeof document !== 'undefined') {
        triggerBlobDownload(result.blob, result.filename);
      }

      completed++;
      onItemUpdate(item.queueId, { status: 'done', percent: 100 });
    } catch (err) {
      if (signal?.aborted) {
        cancelled++;
        onItemUpdate(item.queueId, { status: 'cancelled' });
      } else {
        failed++;
        const msg = err instanceof Error ? err.message : 'فشل تصدير العنصر [EXPORT/BATCH_ERROR]';
        onItemUpdate(item.queueId, { status: 'error', errorMessage: msg });
      }
    }
  }

  return { completed, failed, cancelled };
}
