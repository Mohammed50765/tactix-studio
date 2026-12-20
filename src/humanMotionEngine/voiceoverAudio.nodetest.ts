import test from 'node:test';
import assert from 'node:assert/strict';
import { build7v7_231BuildUpEpisode } from './director/referenceEpisodes';
import {
  AI_VOICE_OPTIONS,
  buildTtsRequestPayload,
  decodePcm16MonoBase64ToFloat32,
  DEFAULT_AI_VOICE_NAME,
  DEFAULT_ARABIC_REEL_VOICE_STYLE_PROMPT,
  extractEpisodeVoiceoverScript,
  resolveExportVoiceoverInput,
} from './voiceoverAudio';

function encodeInt16ToBase64(samples: number[]): string {
  const buf = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => buf.writeInt16LE(s, i * 2));
  return buf.toString('base64');
}

test('decodePcm16MonoBase64ToFloat32 decodes signed little-endian PCM16 samples accurately', () => {
  const base64 = encodeInt16ToBase64([0, 16384, -16384, 32767, -32768]);
  const out = decodePcm16MonoBase64ToFloat32(base64);

  assert.equal(out.length, 5);
  assert.equal(out[0], 0);
  assert.ok(Math.abs(out[1]! - 0.5) < 1e-4);
  assert.ok(Math.abs(out[2]! + 0.5) < 1e-4);
  assert.ok(out[3]! > 0.999 && out[3]! <= 1);
  assert.equal(out[4], -1);
});

test('decodePcm16MonoBase64ToFloat32 handles empty input and odd trailing byte safely', () => {
  assert.equal(decodePcm16MonoBase64ToFloat32('').length, 0);
  // 3 raw bytes -> 1 valid int16 sample
  const oddBase64 = Buffer.from([0x00, 0x40, 0x7f]).toString('base64');
  const out = decodePcm16MonoBase64ToFloat32(oddBase64);
  assert.equal(out.length, 1);
  assert.ok(Math.abs(out[0]! - 0.5) < 1e-4);
});

test('AI voice options default to Orus and include Puck and Charon', () => {
  assert.equal(DEFAULT_AI_VOICE_NAME, 'Orus');
  assert.deepEqual(
    AI_VOICE_OPTIONS.map((v) => v.id),
    ['Orus', 'Puck', 'Charon']
  );
  assert.equal(AI_VOICE_OPTIONS[0]?.recommended, true);
});

test('buildTtsRequestPayload sends Orus, natural pace, and expressive Arabic voiceStylePrompt by default', () => {
  const payload = buildTtsRequestPayload({
    script: '  اختبار التعليق الصوتي  ',
    language: 'ar',
  });
  assert.equal(payload.script, 'اختبار التعليق الصوتي');
  assert.equal(payload.voiceName, 'Orus');
  assert.equal(payload.pace, 'natural');
  assert.equal(payload.language, 'ar');
  assert.equal(payload.voiceStylePrompt, DEFAULT_ARABIC_REEL_VOICE_STYLE_PROMPT);
  assert.ok(payload.voiceStylePrompt?.includes('ممنوع تماماً القراءة على نبرة واحدة ثابتة'));

  const custom = buildTtsRequestPayload({
    script: 'Test',
    voiceName: 'Charon',
    language: 'en',
  });
  assert.equal(custom.voiceName, 'Charon');
  assert.equal(custom.voiceStylePrompt, undefined);
});

test('extractEpisodeVoiceoverScript extracts the full viral Arabic 4-phase narration script', () => {
  const graph = build7v7_231BuildUpEpisode({ language: 'ar', aspect: '9:16' });
  const script = extractEpisodeVoiceoverScript(graph, 'ar');

  assert.ok(script.includes('التمريرة هي...'));
  assert.ok(script.includes('وقّف ثانية...'));
  assert.ok(script.includes('نرجع ثلاث ثواني...'));
  assert.ok(script.includes('الجناح بيفتح على الخط'));
  assert.ok(script.includes('الغلط الأكبر على المدافع اللي مرّر'));
});

test('resolveExportVoiceoverInput passes through custom voiceover buffer and skips director fallback fetches', () => {
  const mockBuf = { duration: 24.8, sampleRate: 24000 };
  const withCustom = resolveExportVoiceoverInput({
    customVoiceoverBuffer: mockBuf,
    includeDirectorFallback: true,
  });
  assert.equal(withCustom.narrationBuffer, mockBuf);
  assert.equal(withCustom.shouldFetchDirectorBeats, false);

  const withoutCustom = resolveExportVoiceoverInput({
    customVoiceoverBuffer: null,
    includeDirectorFallback: true,
  });
  assert.equal(withoutCustom.narrationBuffer, null);
  assert.equal(withoutCustom.shouldFetchDirectorBeats, true);
});
