import { describe, expect, it, vi } from 'vitest';
import {
  type BatchQueueItem,
  applyUnifiedBrand,
  runBatchQueue,
} from '../export/batchExporter';
import { generateViralIgCaption } from '../export/captionGenerator';
import { selectSupportedMediaRecorderMime } from '../export/fallbackExporter';
import {
  EXPORT_AUDIO_CODEC,
  EXPORT_AUDIO_SAMPLE_RATE,
  ExportError,
  FALLBACK_720P_HEIGHT,
  FALLBACK_720P_WIDTH,
  H264_LEVEL_42_CODECS,
  MAX_ENCODE_QUEUE_SIZE,
  buildVideoEncoderCandidates,
  detectAudioEncoderSupport,
  detectWebCodecsSupport,
  sanitizeFilename,
  waitForEncoderBackpressure,
} from '../export/mp4Exporter';
import { getAllTemplates, getDefaultTemplate } from '../library/index';

describe('mp4Exporter, batchExporter, and captionGenerator', () => {
  it('detects WebCodecs capability safely in non-browser environment and sanitizes filenames', async () => {
    const cap = await detectWebCodecsSupport();
    expect(typeof cap.supported).toBe('boolean');
    expect(cap.supported).toBe(false);
    expect(cap.selectedVideoConfig).toBeNull();
    expect(cap.audioCodecSupported).toBe(false);
    expect(selectSupportedMediaRecorderMime()).toBeNull();

    expect(sanitizeFilename('دليل السداسي: 1-2-2 / 2-1-2', 'mp4')).toBe('دليل_السداسي_1-2-2_2-1-2.mp4');
  });

  it('orders H.264 Level 4.2 codecs (avc1.64002a -> avc1.4d002a -> avc1.42002a) at 1080p60 then auto-downgrades to 720p60', async () => {
    expect(H264_LEVEL_42_CODECS).toEqual(['avc1.64002a', 'avc1.4d002a', 'avc1.42002a']);
    const candidates = buildVideoEncoderCandidates(60);

    // First 3 candidates must be 1080x1920 @ 60fps in exact codec order
    expect(candidates.slice(0, 3).map((c) => c.codec)).toEqual([
      'avc1.64002a',
      'avc1.4d002a',
      'avc1.42002a',
    ]);
    expect(candidates[0]).toMatchObject({
      width: 1080,
      height: 1920,
      framerate: 60,
      downgradedTo720p: false,
    });

    // Later candidates automatically step down to 720x1280 @ 60fps in the same codec order
    const tier720 = candidates.filter((c) => c.downgradedTo720p);
    expect(tier720.length).toBeGreaterThanOrEqual(3);
    expect(tier720.slice(0, 3).map((c) => c.codec)).toEqual([
      'avc1.64002a',
      'avc1.4d002a',
      'avc1.42002a',
    ]);
    expect(tier720[0]).toMatchObject({
      width: FALLBACK_720P_WIDTH,
      height: FALLBACK_720P_HEIGHT,
      framerate: 60,
      downgradedTo720p: true,
    });

    // Mock VideoEncoder + AudioEncoder: reject ALL 1080p@60fps and avc1.64002a@720p, accept avc1.4d002a@720p
    const probedConfigs: VideoEncoderConfig[] = [];
    const MockVideoEncoder = {
      isConfigSupported: vi.fn(async (cfg: VideoEncoderConfig) => {
        probedConfigs.push(cfg);
        const ok =
          cfg.width === FALLBACK_720P_WIDTH &&
          cfg.height === FALLBACK_720P_HEIGHT &&
          cfg.framerate === 60 &&
          cfg.codec === 'avc1.4d002a';
        return { supported: ok, config: cfg };
      }),
    };
    const MockAudioEncoder = {
      isConfigSupported: vi.fn(async (cfg: AudioEncoderConfig) => ({
        supported:
          cfg.codec === EXPORT_AUDIO_CODEC &&
          cfg.sampleRate === EXPORT_AUDIO_SAMPLE_RATE &&
          cfg.numberOfChannels === 2,
        config: cfg,
      })),
    };

    vi.stubGlobal('VideoEncoder', MockVideoEncoder);
    vi.stubGlobal('VideoFrame', class {});
    vi.stubGlobal('AudioEncoder', MockAudioEncoder);
    vi.stubGlobal('AudioData', class {});
    try {
      const cap = await detectWebCodecsSupport(60);
      expect(cap.supported).toBe(true);
      expect(cap.selectedVideoConfig).toMatchObject({
        codec: 'avc1.4d002a',
        width: 720,
        height: 1280,
        framerate: 60,
        downgradedTo720p: true,
      });
      expect(cap.audioCodecSupported).toBe(true);
      expect(cap.selectedAudioConfig).toMatchObject({
        codec: 'mp4a.40.2',
        sampleRate: 48000,
        numberOfChannels: 2,
      });
      // Probed 1080p Level 4.2 codecs in strict order first
      expect(probedConfigs.slice(0, 3).map((c) => c.codec)).toEqual([
        'avc1.64002a',
        'avc1.4d002a',
        'avc1.42002a',
      ]);

      const audioCfg = await detectAudioEncoderSupport();
      expect(audioCfg?.codec).toBe('mp4a.40.2');
      expect(audioCfg?.sampleRate).toBe(48000);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('enforces strict RAM backpressure (pauses while encodeQueueSize > 4) and probes MediaRecorder isTypeSupported', async () => {
    expect(MAX_ENCODE_QUEUE_SIZE).toBe(4);

    let queueSize = 6;
    const listeners = new Set<() => void>();
    const fakeEncoder = {
      get encodeQueueSize() {
        return queueSize;
      },
      state: 'configured',
      addEventListener: (_type: string, fn: EventListenerOrEventListenerObject) => {
        if (typeof fn === 'function') listeners.add(fn as () => void);
      },
      removeEventListener: (_type: string, fn: EventListenerOrEventListenerObject) => {
        if (typeof fn === 'function') listeners.delete(fn as () => void);
      },
    };

    let resolved = false;
    const waitPromise = waitForEncoderBackpressure(fakeEncoder, 4, () => null, undefined, 100).then(
      () => {
        resolved = true;
      }
    );

    // Still paused while queueSize is 6 (> 4)
    await new Promise((r) => setTimeout(r, 15));
    expect(resolved).toBe(false);

    // Drain queue to 4 and fire dequeue event -> resumes immediately
    queueSize = 4;
    for (const fn of Array.from(listeners)) fn();
    await waitPromise;
    expect(resolved).toBe(true);

    // Async encoder error surfaces immediately with technical cause (never hangs or cancels silently)
    queueSize = 7;
    const asyncErr = new ExportError(
      'EXPORT/VIDEO_ENCODE_ERROR',
      'خطأ في التشفير',
      'EncodingError: hardware codec failed'
    );
    await expect(
      waitForEncoderBackpressure(fakeEncoder, 4, () => asyncErr, undefined, 5)
    ).rejects.toThrow(/EXPORT\/VIDEO_ENCODE_ERROR/);

    // Verify MediaRecorder.isTypeSupported fallback selection
    vi.stubGlobal('MediaRecorder', {
      isTypeSupported: (mime: string) => mime === 'video/webm;codecs=vp9,opus',
    });
    try {
      const picked = selectSupportedMediaRecorderMime();
      expect(picked).toEqual({ mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' });
    } finally {
      vi.unstubAllGlobals();
    }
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
