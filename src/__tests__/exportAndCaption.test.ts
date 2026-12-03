import { describe, expect, it } from 'vitest';
import {
  type BatchQueueItem,
  applyUnifiedBrand,
  runBatchQueue,
} from '../export/batchExporter';
import { generateViralIgCaption } from '../export/captionGenerator';
import { selectSupportedMediaRecorderMime } from '../export/fallbackExporter';
import { detectWebCodecsSupport, sanitizeFilename } from '../export/mp4Exporter';
import { getAllTemplates, getDefaultTemplate } from '../library/index';

describe('mp4Exporter, batchExporter, and captionGenerator', () => {
  it('detects WebCodecs capability safely in non-browser environment and sanitizes filenames', async () => {
    const cap = await detectWebCodecsSupport();
    expect(typeof cap.supported).toBe('boolean');
    expect(cap.supported).toBe(false);
    expect(selectSupportedMediaRecorderMime()).toBeNull();

    expect(sanitizeFilename('دليل السداسي: 1-2-2 / 2-1-2', 'mp4')).toBe('دليل_السداسي_1-2-2_2-1-2.mp4');
  });

  it('applies unified brand skin + @handle and supports batch queue cancellation cleanly', async () => {
    const templates = getAllTemplates().slice(0, 3);
    const items: BatchQueueItem[] = templates.map((project, idx) => ({
      queueId: `q-${idx}`,
      project,
      status: 'pending',
      percent: 0,
    }));

    const branded = applyUnifiedBrand(templates[0]!, {
      themeId: 'obsidian_gold',
      brand: {
        brandNameAr: 'خُطّة برو',
        brandNameEn: 'TACTIX PRO',
        igHandle: '@khutta.pro',
        promoCtaText: 'حمّل التطبيق الآن',
        showPromoOutro: true,
      },
      loopSeamless: true,
    });
    expect(branded.themeId).toBe('obsidian_gold');
    expect(branded.brand.igHandle).toBe('@khutta.pro');
    expect(branded.loopSeamless).toBe(true);

    // Abort after first item completes to verify cancellation
    const controller = new AbortController();
    const statuses: Record<string, string> = {};

    const summary = await runBatchQueue(items, {
      fps: 30,
      autoDownload: false,
      signal: controller.signal,
      brandOverride: {
        themeId: 'euro_cyan',
        brand: branded.brand,
      },
      onItemUpdate: (id, patch) => {
        if (patch.status) statuses[id] = patch.status;
      },
      exporterFn: async (proj) => {
        expect(proj.themeId).toBe('euro_cyan');
        expect(proj.brand.igHandle).toBe('@khutta.pro');
        controller.abort();
        return {
          blob: new Blob(['ok'], { type: 'video/mp4' }),
          filename: 'out.mp4',
          mimeType: 'video/mp4',
          engine: 'webcodecs',
        };
      },
    });

    expect(summary.completed).toBe(1);
    expect(summary.cancelled).toBe(2);
    expect(statuses['q-0']).toBe('done');
    expect(statuses['q-1']).toBe('cancelled');
    expect(statuses['q-2']).toBe('cancelled');
  });

  it('generates non-empty viral Arabic IG caption with hook, takeaways, comment-bait, promo CTA, and hashtags', () => {
    const project = getDefaultTemplate();
    const caption = generateViralIgCaption(project);

    expect(caption.hook.length).toBeGreaterThan(10);
    expect(caption.takeaways.length).toBeGreaterThanOrEqual(3);
    expect(caption.commentBait).toContain('التعليقات');
    expect(caption.promoCta).toContain(project.brand.igHandle);
    expect(caption.promoCta).toContain(project.brand.promoCtaText);
    expect(caption.hashtags.length).toBeGreaterThanOrEqual(5);
    expect(caption.fullText).toContain(caption.promoCta);
  });
});
