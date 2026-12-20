import assert from 'node:assert/strict';
import express from 'express';
import test from 'node:test';
import type { NextFunction, Request, Response as ExpressResponse } from 'express';
import {
  ALLOWED_GEMINI_TEXT_MODELS,
  ALLOWED_GEMINI_TTS_MODELS,
  createInMemoryRateLimiter,
  createModelCooldownRegistry,
  isAllowedPlayerImageUrl,
  readResponseBytesLimited,
  normalizeGeminiApiKeys,
  hasOversizedTextFields,
  resolveAllowedModel,
} from './httpSecurity';

function runLimiter(
  limiter: ReturnType<typeof createInMemoryRateLimiter>,
  ip: string
): { nextCalls: number; statusCode: number | null; payload: unknown; headers: Record<string, string> } {
  let nextCalls = 0;
  let statusCode: number | null = null;
  let payload: unknown = null;
  const headers: Record<string, string> = {};
  const response = {
    setHeader: (name: string, value: string | number) => {
      headers[name.toLowerCase()] = String(value);
      return response;
    },
    status: (code: number) => {
      statusCode = code;
      return response;
    },
    json: (value: unknown) => {
      payload = value;
      return response;
    },
  } as unknown as ExpressResponse;
  limiter(
    { ip, socket: { remoteAddress: ip } } as unknown as Request,
    response,
    (() => {
      nextCalls += 1;
    }) as NextFunction
  );
  return { nextCalls, statusCode, payload, headers };
}

test('rate limiter enforces per-IP and global ceilings and resets by window', () => {
  let clock = 10_000;
  const limiter = createInMemoryRateLimiter({
    windowMs: 1_000,
    maxRequests: 2,
    globalMaxRequests: 4,
    now: () => clock,
  });

  assert.equal(runLimiter(limiter, '192.0.2.1').nextCalls, 1);
  assert.equal(runLimiter(limiter, '192.0.2.1').nextCalls, 1);
  const blocked = runLimiter(limiter, '192.0.2.1');
  assert.equal(blocked.statusCode, 429);
  assert.equal((blocked.payload as { code: string }).code, 'HTTP/RATE_LIMITED');

  assert.equal(runLimiter(limiter, '192.0.2.2').nextCalls, 1);
  const globalBlocked = runLimiter(limiter, '192.0.2.3');
  assert.equal(globalBlocked.statusCode, 429);

  clock += 1_001;
  assert.equal(runLimiter(limiter, '192.0.2.1').nextCalls, 1);
});

test('global rate-limit reset header reflects only the exhausted global window', () => {
  let clock = 10_000;
  const limiter = createInMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 5,
    globalMaxRequests: 2,
    now: () => clock,
  });

  assert.equal(runLimiter(limiter, '192.0.2.10').nextCalls, 1);
  clock = 30_000;
  assert.equal(runLimiter(limiter, '192.0.2.11').nextCalls, 1);
  clock = 40_000;
  const blocked = runLimiter(limiter, '192.0.2.12');
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.headers['ratelimit-reset'], '30');
  assert.equal(blocked.headers['retry-after'], '30');
});

test('image proxy URL validation rejects redirects to unlisted hosts and unsafe URL forms', () => {
  const allowed = new Set(['upload.wikimedia.org', 'www.thesportsdb.com']);
  assert.equal(
    isAllowedPlayerImageUrl(new URL('https://upload.wikimedia.org/wikipedia/commons/a.jpg'), allowed),
    true
  );
  assert.equal(isAllowedPlayerImageUrl(new URL('http://upload.wikimedia.org/a.jpg'), allowed), false);
  assert.equal(isAllowedPlayerImageUrl(new URL('https://evil.example/a.jpg'), allowed), false);
  assert.equal(
    isAllowedPlayerImageUrl(new URL('https://user:pass@upload.wikimedia.org/a.jpg'), allowed),
    false
  );
  assert.equal(isAllowedPlayerImageUrl(new URL('https://upload.wikimedia.org:8443/a.jpg'), allowed), false);
});

test('response reader accepts content within limit and rejects oversized streams', async () => {
  const accepted = await readResponseBytesLimited(new Response('image-bytes'), 11);
  assert.equal(new TextDecoder().decode(accepted), 'image-bytes');

  await assert.rejects(
    readResponseBytesLimited(new Response('too-large-body'), 4),
    /exceeds the 4-byte limit/
  );
  await assert.rejects(
    readResponseBytesLimited(new Response('too-large-body', { headers: { 'content-length': '14' } }), 4),
    /exceeds the 4-byte limit/
  );
});


test('API key normalization deduplicates values, bounds attempts, and falls back safely', () => {
  assert.deepEqual(
    normalizeGeminiApiKeys(['key-one,key-two', 'key-one', 'key-three', 'key-four', 'key-five', 'key-six'], 'fallback'),
    ['key-one', 'key-two', 'key-three', 'key-four', 'key-five']
  );
  assert.deepEqual(normalizeGeminiApiKeys(['x'.repeat(300)], 'server-key'), ['server-key']);
  assert.deepEqual(normalizeGeminiApiKeys([], ''), []);
  assert.deepEqual(
    normalizeGeminiApiKeys(Array.from({ length: 20_000 }, (_, index) => `key-${index}`).join(','), ''),
    ['key-0', 'key-1', 'key-2', 'key-3', 'key-4']
  );
});

test('large text fields are rejected while audio base64 remains governed by the JSON body limit', () => {
  assert.equal(hasOversizedTextFields({ prompt: 'x'.repeat(11) }, 10), true);
  assert.equal(hasOversizedTextFields({ audioBase64: 'x'.repeat(100), prompt: 'ok' }, 10), false);
  assert.equal(hasOversizedTextFields({ AUDIOBASE64: 'x'.repeat(11) }, 10), true);
  assert.equal(hasOversizedTextFields({ nested: [{ script: 'x'.repeat(11) }] }, 10), true);
});


test('parsed API text fields are bounded without blocking base64 audio payloads', async () => {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', (req, res, next) => {
    if (hasOversizedTextFields(req.body, 50_000)) {
      res.status(413).json({ code: 'HTTP/INPUT_TOO_LARGE' });
      return;
    }
    next();
  });
  app.post('/api/test', (_req, res) => res.json({ ok: true }));

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Test HTTP server did not bind to a TCP port.');
  }

  try {
    const url = `http://127.0.0.1:${address.port}/api/test`;
    const oversizedText = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'x'.repeat(50_001) }),
    });
    assert.equal(oversizedText.status, 413);
    assert.equal((await oversizedText.json() as { code?: string }).code, 'HTTP/INPUT_TOO_LARGE');

    const audioPayload = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ audioBase64: 'x'.repeat(60_000), prompt: 'short' }),
    });
    assert.equal(audioPayload.status, 200);
  } finally {
    const closed = new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    server.closeAllConnections();
    await closed;
  }
});


test('API rate limiting runs before JSON body parsing', async () => {
  const app = express();
  app.use(
    '/api',
    createInMemoryRateLimiter({
      windowMs: 60_000,
      maxRequests: 1,
      now: () => 10_000,
    })
  );
  app.use(express.json({ limit: '32b' }));
  app.post('/api/test', (_req, res) => res.json({ ok: true }));

  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Test HTTP server did not bind to a TCP port.');
  }

  try {
    const url = `http://127.0.0.1:${address.port}/api/test`;
    const first = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"ok":true}',
    });
    assert.equal(first.status, 200);

    const oversized = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ payload: 'x'.repeat(256) }),
    });
    assert.equal(oversized.status, 429, 'rate limiter should reject before JSON parser reads the body');
    const payload = await oversized.json() as { code?: string };
    assert.equal(payload.code, 'HTTP/RATE_LIMITED');
  } finally {
    const closed = new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    server.closeAllConnections();
    await closed;
  }
});

test('model allowlists reject unknown models and allow documented Gemini models', () => {
  assert.deepEqual(
    resolveAllowedModel('', ALLOWED_GEMINI_TEXT_MODELS, 'gemini-3.5-flash-lite'),
    { ok: true, model: 'gemini-3.5-flash-lite' }
  );
  assert.deepEqual(
    resolveAllowedModel('gemini-4-hydrogen', ALLOWED_GEMINI_TEXT_MODELS, 'gemini-3.5-flash-lite'),
    { ok: true, model: 'gemini-4-hydrogen' }
  );
  assert.deepEqual(
    resolveAllowedModel('evil/model', ALLOWED_GEMINI_TEXT_MODELS, 'gemini-3.5-flash-lite'),
    { ok: false, rejected: 'evil/model' }
  );
  assert.deepEqual(
    resolveAllowedModel('gemini-3.8-flash-tts', ALLOWED_GEMINI_TTS_MODELS, 'gemini-3.8-flash-lite-tts'),
    { ok: true, model: 'gemini-3.8-flash-tts' }
  );
  assert.deepEqual(
    resolveAllowedModel('arbitrary-model', ALLOWED_GEMINI_TTS_MODELS, 'gemini-3.8-flash-lite-tts'),
    { ok: false, rejected: 'arbitrary-model' }
  );
});

test('shared model cooldown registry skips cooling models until expiry or clear', () => {
  let nowMs = 1_000;
  const registry = createModelCooldownRegistry(() => nowMs);
  registry.markCooldown('model-a', 5_000);
  assert.equal(registry.isCoolingDown('model-a'), true);
  assert.deepEqual(registry.filterAvailable(['model-a', 'model-b']), ['model-b']);

  nowMs = 6_001;
  assert.equal(registry.isCoolingDown('model-a'), false);
  assert.deepEqual(registry.filterAvailable(['model-a', 'model-b']), ['model-a', 'model-b']);

  registry.markCooldown('model-b', 10_000);
  registry.clear('model-b');
  assert.equal(registry.isCoolingDown('model-b'), false);
});
