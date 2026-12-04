import { describe, expect, it, vi } from 'vitest';
import {
  estimateNarrationDurationMs,
  formatArabicNarrationPacing,
  prepareArabicForTTS,
  sanitizeArabicForTTS,
} from '../audio/pacingFormatter';
import { SFX_SPECS, buildProjectSfxSchedule, triggerSfx } from '../audio/sfxSynth';
import {
  computeLockedSceneDurationMs,
  lockSceneToAudio,
  moveEventCueRatio,
} from '../audio/syncEngine';
import {
  DEFAULT_TTS_CONFIG,
  GEMINI_DIRECT_TTS_BASE_URL,
  MISSING_GEMINI_KEY_ARABIC_MESSAGE,
  TTS_CACHE_VERSION,
  TTS_SEQUENTIAL_COOLDOWN_MS,
  computeTtsHash,
  ensurePlayableGeminiAudioBlob,
  generateAllScenes,
  pcmBytesToWavBytes,
  synthesizeSceneNarration,
} from '../audio/ttsEngine';
import {
  BROADCAST_MASTERING_PARAMS,
  createBroadcastMasteringChain,
  normalizeChannelsToDbfs,
} from '../audio/voiceMastering';
import { VoicePlaybackController } from '../audio/voicePlaybackController';
import { getDefaultTemplate } from '../library/index';

function createMockAudioContext(): {
  ctx: BaseAudioContext;
  createdBiquads: Array<{ type: string; frequency: number; gain: number; Q: number }>;
  createdCompressors: Array<{ threshold: number; ratio: number }>;
  startedNodes: number;
} {
  const createdBiquads: Array<{ type: string; frequency: number; gain: number; Q: number }> = [];
  const createdCompressors: Array<{ threshold: number; ratio: number }> = [];
  let startedNodes = 0;

  const makeParam = (initial = 0) => {
    let val = initial;
    return {
      get value() {
        return val;
      },
      set value(v: number) {
        val = v;
      },
      setValueAtTime: (v: number) => {
        val = v;
      },
      linearRampToValueAtTime: (v: number) => {
        val = v;
      },
      exponentialRampToValueAtTime: (v: number) => {
        val = v;
      },
    };
  };

  const ctx = {
    sampleRate: 48000,
    destination: { connect: () => undefined },
    createGain: () => ({
      gain: makeParam(1),
      connect: () => undefined,
    }),
    createBiquadFilter: () => {
      const record = { type: 'lowpass', frequency: 350, gain: 0, Q: 1 };
      createdBiquads.push(record);
      return {
        get type() {
          return record.type;
        },
        set type(t: string) {
          record.type = t;
        },
        frequency: {
          get value() {
            return record.frequency;
          },
          set value(v: number) {
            record.frequency = v;
          },
          setValueAtTime: (v: number) => {
            record.frequency = v;
          },
          exponentialRampToValueAtTime: (v: number) => {
            record.frequency = v;
          },
        },
        gain: {
          get value() {
            return record.gain;
          },
          set value(v: number) {
            record.gain = v;
          },
        },
        Q: {
          get value() {
            return record.Q;
          },
          set value(v: number) {
            record.Q = v;
          },
          setValueAtTime: (v: number) => {
            record.Q = v;
          },
        },
        connect: () => undefined,
      };
    },
    createDynamicsCompressor: () => {
      const record = { threshold: -24, ratio: 12 };
      createdCompressors.push(record);
      return {
        threshold: {
          get value() {
            return record.threshold;
          },
          set value(v: number) {
            record.threshold = v;
          },
        },
        ratio: {
          get value() {
            return record.ratio;
          },
          set value(v: number) {
            record.ratio = v;
          },
        },
        attack: makeParam(0.003),
        release: makeParam(0.25),
        connect: () => undefined,
      };
    },
    createOscillator: () => ({
      type: 'sine',
      frequency: makeParam(440),
      connect: () => undefined,
      start: () => {
        startedNodes++;
      },
      stop: () => undefined,
    }),
    createBuffer: (_ch: number, len: number) => {
      const arr = new Float32Array(len);
      return { getChannelData: () => arr };
    },
    createBufferSource: () => ({
      buffer: null,
      connect: () => undefined,
      start: () => {
        startedNodes++;
      },
      stop: () => undefined,
    }),
  };

  return {
    ctx: ctx as unknown as BaseAudioContext,
    createdBiquads,
    createdCompressors,
    get startedNodes() {
      return startedNodes;
    },
  };
}

describe('syncEngine, pacingFormatter, voiceMastering, and sfxSynth', () => {
  it('locks scene duration strictly to AudioBuffer.duration + paddingMs (min 2000ms)', () => {
    expect(computeLockedSceneDurationMs(4.25, 350)).toBe(4600);
    expect(computeLockedSceneDurationMs(0.8, 350)).toBe(2000);

    const tpl = getDefaultTemplate();
    const scene = tpl.scenes[2]!;
    const locked = lockSceneToAudio(scene, 5.12, {
      audioBlobId: 'aud-1',
      source: 'tts',
      textHash: 'hash1',
    });
    expect(locked.durationMs).toBe(5120 + scene.paddingMs);
    expect(locked.audioMeta?.durationMs).toBe(5120);

    const firstEvent = locked.events[0]!;
    const moved = moveEventCueRatio(locked, firstEvent.id, 0.5);
    expect(moved.events[0]!.startRatio).toBe(0.5);
    expect(moved.events[0]!.endRatio).toBeGreaterThan(0.5);
  });

  it('formats Arabic documentary narration with dramatic beats cleanly', () => {
    const out = formatArabicNarrationPacing('الرقم عشرة مو لاعب واحد - هو ثلاث أدوار');
    expect(out).toContain('الرقم عشرة...');
    expect(out).toContain('—');
    expect(out.endsWith('.')).toBe(true);
    expect(estimateNarrationDurationMs(out)).toBeGreaterThanOrEqual(2200);
  });

  it('constructs Broadcast EQ mastering chain with exact parameters and normalizes to -1dBFS', () => {
    const mock = createMockAudioContext();
    createBroadcastMasteringChain(mock.ctx);

    expect(mock.createdBiquads.length).toBe(3);
    expect(mock.createdBiquads[0]).toMatchObject({ type: 'highpass', frequency: 75 });
    expect(mock.createdBiquads[1]).toMatchObject({ type: 'lowshelf', frequency: 120, gain: 3.5 });
    expect(mock.createdBiquads[2]).toMatchObject({
      type: 'peaking',
      frequency: 3400,
      Q: 1.2,
      gain: 2.5,
    });
    expect(mock.createdCompressors[0]).toMatchObject({
      threshold: BROADCAST_MASTERING_PARAMS.compressorThresholdDb,
      ratio: BROADCAST_MASTERING_PARAMS.compressorRatio,
    });

    const buf = new Float32Array([0.1, -0.25, 0.5, -0.4]);
    normalizeChannelsToDbfs([buf], -1);
    const maxAbs = Math.max(...Array.from(buf).map(Math.abs));
    expect(maxAbs).toBeCloseTo(Math.pow(10, -1 / 20), 2);
  });

  it('synthesizes all 14 procedural SFX types cleanly (including errorBuzz & Subconscious Dopamine SFX) and schedules project cues within bounds', () => {
    const mock = createMockAudioContext();
    const kinds = Object.keys(SFX_SPECS) as Array<keyof typeof SFX_SPECS>;
    expect(kinds.length).toBe(14);

    for (const kind of kinds) {
      expect(SFX_SPECS[kind].durationSec).toBeGreaterThan(0);
      triggerSfx(mock.ctx, mock.ctx.destination, kind, 0.1, 0.9);
    }
    expect(mock.startedNodes).toBeGreaterThanOrEqual(14);

    const project = getDefaultTemplate();
    const schedule = buildProjectSfxSchedule(project);
    expect(schedule.length).toBeGreaterThan(7);
    expect(schedule[0]!.kind).toBe('openingImpact');
    expect(schedule[schedule.length - 1]!.kind).toBe('logoImpact');
  });

  it('sanitizes English tactical terms/emojis while preserving Arabic, punctuation, and digits, and bumps TTS cache version to v3_ar_clean_', () => {
    const raw =
      '🎯 تحليل TACTIX: في 6v6 و 7v7 و 11v11، دور CAM أو AMF مع ST و CDM و RW/LW و CB و GK، تسديدة R2 ضد Half-Spaces مع Cut-back (vs) 🔥 10 أو ٩٠؟!';
    const sanitized = sanitizeArabicForTTS(raw);

    expect(sanitized).toContain('تكتيكس');
    expect(sanitized).toContain('ستة ضد ستة');
    expect(sanitized).toContain('سبعة ضد سبعة');
    expect(sanitized).toContain('إحدعش ضد إحدعش');
    expect(sanitized).toContain('صانع الألعاب');
    expect(sanitized).toContain('رأس الحربة');
    expect(sanitized).toContain('المحور الدفاعي');
    expect(sanitized).toContain('الجناح');
    expect(sanitized).toContain('قلب الدفاع');
    expect(sanitized).toContain('حارس المرمى');
    expect(sanitized).toContain('آر تو');
    expect(sanitized).toContain('أنصاف المساحات');
    expect(sanitized).toContain('الكات باك');
    expect(sanitized).toContain('ضد');

    // Preserves digits (ASCII & Arabic-Indic) and Arabic punctuation intact
    expect(sanitized).toContain('10');
    expect(sanitized).toContain('٩٠');
    expect(sanitized).toContain('،');
    expect(sanitized).toContain('؟');
    expect(sanitized).toContain('!');

    // Zero Latin letters or emojis survive in TTS payload
    expect(/[A-Za-z]/.test(sanitized)).toBe(false);
    expect(/[\p{Extended_Pictographic}]/u.test(sanitized)).toBe(false);

    const prepared = prepareArabicForTTS(raw);
    expect(/[A-Za-z]/.test(prepared)).toBe(false);
    expect(/[.؟!…]$/.test(prepared)).toBe(true);

    // Fallback to scene title if narration becomes empty after sanitization
    const fallback = prepareArabicForTTS('🔥⚽️', 'مشهد التحول الدفاعي');
    expect(fallback).toBe('مشهد التحول الدفاعي.');

    // Cache version prefix invalidates old instruction-leaking clips
    expect(TTS_CACHE_VERSION).toBe('v3_ar_clean_');
    const hash = computeTtsHash('gemini', 'Charon', prepared);
    expect(hash.startsWith('v3_ar_clean_')).toBe(true);
  });

  it('calls Gemini REST directly from the browser with custom keys (no /api), wraps raw PCM cleanly, rotates on 429, and enforces custom key presence', async () => {
    const calledUrls: string[] = [];
    const sentPayloads: Array<Record<string, unknown>> = [];
    let callCount = 0;

    // 0.5s of 24kHz 16-bit mono PCM (24000 bytes) base64-encoded
    const samplePcm = new Uint8Array(24000);
    const samplePcmBase64 = Buffer.from(samplePcm).toString('base64');

    const fakeFetch = vi.fn(async (url: string, init?: RequestInit) => {
      callCount += 1;
      calledUrls.push(url);
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentPayloads.push(body);

      // Simulate transient 429 rate limit on the very first attempt (rotates to fallback model)
      if (callCount === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'Quota exceeded for TTS', status: 'RESOURCE_EXHAUSTED' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    inlineData: {
                      mimeType: 'audio/L16;codec=pcm;rate=24000',
                      data: samplePcmBase64,
                    },
                  },
                ],
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    });

    vi.stubGlobal('fetch', fakeFetch);
    try {
      // 0. Missing custom key rejects immediately with TTS/AUTH_INVALID without calling fetch
      await expect(
        synthesizeSceneNarration('جملة اختبار بدون مفتاح مخصص', DEFAULT_TTS_CONFIG, undefined, {
          retryBackoffMs: 1,
        })
      ).rejects.toThrow(new RegExp(`\\[TTS/AUTH_INVALID\\].*${MISSING_GEMINI_KEY_ARABIC_MESSAGE.slice(0, 18)}`));
      expect(fakeFetch).not.toHaveBeenCalled();

      // 1. Direct client-side synthesis with custom Gemini key
      const customConfig = {
        ...DEFAULT_TTS_CONFIG,
        geminiApiKey: 'test_gemini_key_1234',
      };

      const tpl = getDefaultTemplate();
      const miniProject = {
        ...tpl,
        scenes: [
          { ...tpl.scenes[0]!, narrationText: '🔥' }, // empties out -> falls back to scene.title
          { ...tpl.scenes[1]!, narrationText: 'تحكم بالعمق في 6v6 بدون أخطاء.' },
          { ...tpl.scenes[2]!, id: 'empty-both', title: '🔥', narrationText: '⚽' }, // skips cleanly
        ],
      };

      const syncedIds: string[] = [];
      const results = await generateAllScenes(
        miniProject,
        customConfig,
        () => undefined,
        undefined,
        {
          cooldownMs: 1,
          retryBackoffMs: 1,
          onSceneReady: (sceneId) => {
            syncedIds.push(sceneId);
          },
        }
      );

      expect(TTS_SEQUENTIAL_COOLDOWN_MS).toBe(1200);
      expect(syncedIds).toEqual([miniProject.scenes[0]!.id, miniProject.scenes[1]!.id]);
      expect(results.get('empty-both')?.skipped).toBe(true);

      // Verify direct client-side Gemini URLs (never /api/tts/gemini)
      expect(calledUrls.length).toBe(2);
      for (const url of calledUrls) {
        expect(url.startsWith(`${GEMINI_DIRECT_TTS_BASE_URL}/`)).toBe(true);
        expect(url).toContain('key=test_gemini_key_1234');
        expect(url).not.toContain('/api/tts/gemini');
      }

      // Verify zero director instructions or systemInstruction were sent in any payload
      for (const payload of sentPayloads) {
        expect(payload.directorPrompt).toBeUndefined();
        expect(payload.systemInstruction).toBeUndefined();
        expect(payload.instructions).toBeUndefined();
        const contents = payload.contents as Array<{ parts?: Array<{ text?: string }> }>;
        const sentText = contents?.[0]?.parts?.[0]?.text ?? '';
        expect(sentText.length).toBeGreaterThan(0);
        expect(sentText).not.toContain('اقرأ النص');
        const genConfig = payload.generationConfig as {
          responseModalities?: string[];
          speechConfig?: {
            voiceConfig?: {
              prebuiltVoiceConfig?: {
                voiceName?: string;
              };
            };
          };
        };
        expect(genConfig?.responseModalities).toEqual(['AUDIO']);
        expect(genConfig?.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName).toBe('Charon');
      }

      // Verify PCM-to-WAV wrapping works cleanly and does NOT double-wrap existing RIFF/WAVE bytes
      const wrappedPcmBlob = ensurePlayableGeminiAudioBlob(
        new Uint8Array([1, 2, 3, 4]),
        'audio/L16;codec=pcm;rate=24000'
      );
      const wrappedBytes = new Uint8Array(await wrappedPcmBlob.arrayBuffer());
      expect(wrappedBytes.length).toBe(48);
      expect(String.fromCharCode(...wrappedBytes.slice(0, 4))).toBe('RIFF');
      expect(String.fromCharCode(...wrappedBytes.slice(8, 12))).toBe('WAVE');

      const alreadyWav = pcmBytesToWavBytes(new Uint8Array([5, 6, 7, 8]), 24000);
      const preservedWavBlob = ensurePlayableGeminiAudioBlob(alreadyWav, 'audio/wav');
      expect(preservedWavBlob.size).toBe(alreadyWav.length);

      // Now verify HTTP 400 surfaces exact status code & error message
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          new Response(JSON.stringify({ error: { message: 'Invalid field in TTS request' } }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          })
        )
      );

      await expect(
        synthesizeSceneNarration('جملة تجريبية فريدة لاختبار الخطأ', customConfig, undefined, {
          retryBackoffMs: 1,
        })
      ).rejects.toThrow(/\[TTS\/HTTP_400\].*Invalid field in TTS request/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('prevents double-playback, enforces single active voiceover source, supports exact offset seeking, and cleans up on StrictMode dispose', async () => {
    const startedCalls: Array<{ when: number; offset: number }> = [];
    let stopCount = 0;
    let disconnectCount = 0;

    const fakeCtx = {
      sampleRate: 48000,
      destination: { connect: () => undefined },
      createBufferSource: () => ({
        buffer: null as AudioBuffer | null,
        onended: null as (() => void) | null,
        connect: () => undefined,
        disconnect: () => {
          disconnectCount++;
        },
        start: (when = 0, offset = 0) => {
          startedCalls.push({ when, offset });
        },
        stop: () => {
          stopCount++;
        },
      }),
    } as unknown as BaseAudioContext;

    const project = getDefaultTemplate();
    const sceneA = {
      ...project.scenes[0]!,
      audioMeta: { audioBlobId: 'blob-a', durationMs: 4000, source: 'tts' as const, textHash: 'h1' },
    };
    const sceneB = {
      ...project.scenes[1]!,
      audioMeta: { audioBlobId: 'blob-b', durationMs: 4000, source: 'tts' as const, textHash: 'h2' },
    };

    const fakeBuffer = { duration: 4.0 } as AudioBuffer;
    const controller = new VoicePlaybackController();

    // 1. Triggering same scene multiple times in one pass starts only ONCE
    const first = await controller.syncToScene(sceneA, 0, fakeCtx, {
      broadcastEqEnabled: false,
      loadAudioBuffer: async () => fakeBuffer,
    });
    const duplicate = await controller.syncToScene(sceneA, 0.25, fakeCtx, {
      broadcastEqEnabled: false,
      loadAudioBuffer: async () => fakeBuffer,
    });
    expect(first).toBe(true);
    expect(duplicate).toBe(false);
    expect(startedCalls.length).toBe(1);
    expect(controller.activeCount).toBe(1);

    // 2. Switching to sceneB immediately stops & disconnects sceneA before starting sceneB
    const switched = await controller.syncToScene(sceneB, 1.35, fakeCtx, {
      broadcastEqEnabled: false,
      loadAudioBuffer: async () => fakeBuffer,
    });
    expect(switched).toBe(true);
    expect(stopCount).toBe(1);
    expect(disconnectCount).toBeGreaterThanOrEqual(1);
    expect(controller.activeCount).toBe(1);
    // Exact mid-scene offset seeking (never resets to 0)
    expect(startedCalls[1]!.when).toBe(0);
    expect(startedCalls[1]!.offset).toBeGreaterThanOrEqual(1.35);

    // 3. Seeking past buffer.duration skips triggering completely
    controller.resetPass();
    expect(controller.activeCount).toBe(0);
    const skippedPastEnd = await controller.syncToScene(sceneB, 4.2, fakeCtx, {
      broadcastEqEnabled: false,
      loadAudioBuffer: async () => fakeBuffer,
    });
    expect(skippedPastEnd).toBe(false);
    expect(startedCalls.length).toBe(2);

    // 4. React 19 StrictMode unmount (dispose) cancels in-flight async decode so stale audio never starts
    controller.resetPass();
    const sceneC = {
      ...project.scenes[2]!,
      audioMeta: { audioBlobId: 'blob-c-uncached', durationMs: 4000, source: 'tts' as const, textHash: 'h3' },
    };
    let resolveDelayed!: (buf: AudioBuffer | null) => void;
    const pendingPromise = controller.syncToScene(sceneC, 0.5, fakeCtx, {
      broadcastEqEnabled: false,
      loadAudioBuffer: () =>
        new Promise<AudioBuffer | null>((resolve) => {
          resolveDelayed = resolve;
        }),
    });
    controller.dispose();
    resolveDelayed(fakeBuffer);
    const afterDispose = await pendingPromise;
    expect(afterDispose).toBe(false);
    expect(startedCalls.length).toBe(2);
    expect(controller.activeCount).toBe(0);
  });

  it('trims leading/trailing silence, binds kinetic captions strictly to audioDuration, and aligns export scene timestamps', async () => {
    const { createAudioBufferFromChannels, trimAudioBufferSilence } = await import('../audio/silenceSlicer');
    const { resolveCaptionSyncState } = await import('../engine/vfx/kineticCaptions');
    const { buildSceneAudioTimeline } = await import('../audio/offlineMixer');
    const { resolveSceneAtTime } = await import('../engine/renderer');

    // 1. Trim silence removes leading & trailing dead air
    const sr = 24000;
    const ch = new Float32Array(sr * 2); // 0.5s silence + 1.0s speech + 0.5s silence
    for (let i = 0; i < sr; i++) {
      ch[Math.round(sr * 0.5) + i] = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.35;
    }
    const trimmed = trimAudioBufferSilence(createAudioBufferFromChannels([ch], sr));
    expect(trimmed.wasSilent).toBe(false);
    expect(trimmed.trimmedLeadingMs).toBeGreaterThanOrEqual(450);
    expect(trimmed.trimmedTrailingMs).toBeGreaterThanOrEqual(450);
    expect(trimmed.buffer.duration).toBeGreaterThan(0.95);
    expect(trimmed.buffer.duration).toBeLessThan(1.12);

    // 2. Kinetic captions follow audioDurationMs and freeze during silence/pause/no-audio
    const speaking = resolveCaptionSyncState({
      localTimeMs: 1000,
      sceneDurationMs: 3000,
      audioDurationMs: 2000,
      isExporting: true,
      isPlaying: true,
    });
    expect(speaking.progress).toBeCloseTo(0.5, 4);
    expect(speaking.isSpeaking).toBe(true);

    const silentTail = resolveCaptionSyncState({
      localTimeMs: 2400,
      sceneDurationMs: 3000,
      audioDurationMs: 2000,
      isExporting: true,
      isPlaying: true,
    });
    expect(silentTail.mode).toBe('silent_tail');
    expect(silentTail.isSpeaking).toBe(false);
    expect(silentTail.progress).toBe(1);

    const noAudio = resolveCaptionSyncState({
      localTimeMs: 1500,
      sceneDurationMs: 3000,
      audioDurationMs: undefined,
      isPlaying: true,
    });
    expect(noAudio.mode).toBe('no_audio');
    expect(noAudio.isSpeaking).toBe(false);
    expect(noAudio.progress).toBe(0);

    // 3. Offline mixer scene start timestamps match resolveSceneAtTime with 0ms offset
    const project = getDefaultTemplate();
    const timeline = buildSceneAudioTimeline(project);
    for (const slot of timeline.slots) {
      const resolved = resolveSceneAtTime(project, slot.startMs);
      expect(resolved.scene.id).toBe(slot.sceneId);
      expect(resolved.sceneStartMs).toBe(slot.startMs);
    }
  });
});
