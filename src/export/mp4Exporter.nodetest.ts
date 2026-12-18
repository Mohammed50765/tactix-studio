import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXPORT_AUDIO_CODEC,
  EXPORT_AUDIO_SAMPLE_RATE,
  FALLBACK_720P_HEIGHT,
  FALLBACK_720P_WIDTH,
  H264_LEVEL_42_CODECS,
  MAX_ENCODE_QUEUE_SIZE,
  buildVideoEncoderCandidates,
  waitForEncoderBackpressure,
  ExportError,
} from './mp4Exporter';

test('buildVideoEncoderCandidates prioritizes Level 4.2 H.264 codecs at 1080p60 then falls back to 720p60', () => {
  assert.deepEqual([...H264_LEVEL_42_CODECS], ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a']);
  const cands = buildVideoEncoderCandidates(60);

  assert.equal(cands[0]?.width, 1080);
  assert.equal(cands[0]?.height, 1920);
  assert.equal(cands[0]?.framerate, 60);
  assert.equal(cands[0]?.codec, 'avc1.64002a');
  assert.equal(cands[1]?.codec, 'avc1.4d002a');
  assert.equal(cands[2]?.codec, 'avc1.42002a');

  const fallback720 = cands.find((c) => c.downgradedTo720p);
  assert.ok(fallback720);
  assert.equal(fallback720.width, FALLBACK_720P_WIDTH);
  assert.equal(fallback720.height, FALLBACK_720P_HEIGHT);
  assert.equal(fallback720.framerate, 60);
  assert.equal(fallback720.codec, 'avc1.64002a');
});

test('audio constants and backpressure threshold match Android/Tablet Chrome 60fps requirements', async () => {
  assert.equal(EXPORT_AUDIO_CODEC, 'mp4a.40.2');
  assert.equal(EXPORT_AUDIO_SAMPLE_RATE, 48000);
  assert.equal(MAX_ENCODE_QUEUE_SIZE, 4);

  let q = 5;
  const encoder = {
    get encodeQueueSize() {
      return q;
    },
    state: 'configured',
  };

  setTimeout(() => {
    q = 3;
  }, 15);

  await waitForEncoderBackpressure(encoder, MAX_ENCODE_QUEUE_SIZE, () => null, undefined, 5);
  assert.equal(q, 3);
});


test('encoder backpressure waiting aborts with an explicit cancellation error', async () => {
  const controller = new AbortController();
  const encoder = {
    encodeQueueSize: 8,
    state: 'configured',
  };
  const pending = waitForEncoderBackpressure(
    encoder,
    MAX_ENCODE_QUEUE_SIZE,
    () => null,
    controller.signal,
    5
  );
  controller.abort();

  await assert.rejects(pending, (error: unknown) => {
    assert.ok(error instanceof ExportError);
    assert.equal(error.code, 'EXPORT/CANCELLED');
    assert.equal(error.isCancelled, true);
    return true;
  });
});
