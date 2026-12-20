import type { NextFunction, Request, Response as ExpressResponse } from 'express';

interface RateLimitBucket {
  startedAtMs: number;
  count: number;
}

export interface InMemoryRateLimitOptions {
  windowMs: number;
  maxRequests: number;
  globalMaxRequests?: number;
  message?: string;
  now?: () => number;
}

/**
 * Small dependency-free limiter for a single Node process.
 * Uses the socket-derived Express IP (proxy trust must be configured explicitly).
 */
export function createInMemoryRateLimiter(options: InMemoryRateLimitOptions) {
  const windowMs = Math.max(1_000, Math.floor(options.windowMs));
  const maxRequests = Math.max(1, Math.floor(options.maxRequests));
  const globalMaxRequests =
    options.globalMaxRequests === undefined
      ? null
      : Math.max(1, Math.floor(options.globalMaxRequests));
  const now = options.now ?? Date.now;
  const buckets = new Map<string, RateLimitBucket>();
  let globalBucket: RateLimitBucket | null = null;
  let callsSinceSweep = 0;

  const currentBucket = (bucket: RateLimitBucket | null, timeMs: number): RateLimitBucket => {
    if (!bucket || timeMs - bucket.startedAtMs >= windowMs) {
      return { startedAtMs: timeMs, count: 0 };
    }
    return bucket;
  };

  return (req: Request, res: ExpressResponse, next: NextFunction): void => {
    const timeMs = now();
    const address = (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 96);
    let bucket = currentBucket(buckets.get(address) ?? null, timeMs);
    bucket.count += 1;
    buckets.set(address, bucket);

    if (globalMaxRequests !== null) {
      globalBucket = currentBucket(globalBucket, timeMs);
      globalBucket.count += 1;
    }

    callsSinceSweep += 1;
    if (callsSinceSweep >= 256 || buckets.size > 5_000) {
      callsSinceSweep = 0;
      for (const [key, value] of buckets) {
        if (timeMs - value.startedAtMs >= windowMs) buckets.delete(key);
      }
      while (buckets.size > 5_000) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }

    const ipRemaining = Math.max(0, maxRequests - bucket.count);
    const globalRemaining =
      globalBucket && globalMaxRequests !== null
        ? Math.max(0, globalMaxRequests - globalBucket.count)
        : Number.POSITIVE_INFINITY;
    const remaining = Math.min(ipRemaining, globalRemaining);
    const ipLimited = bucket.count > maxRequests;
    const globalLimited =
      globalBucket !== null &&
      globalMaxRequests !== null &&
      globalBucket.count > globalMaxRequests;
    const ipResetAt = ipLimited ? bucket.startedAtMs + windowMs : 0;
    const globalResetAt = globalLimited && globalBucket ? globalBucket.startedAtMs + windowMs : 0;
    const resetAfterSec = Math.max(
      0,
      Math.ceil((Math.max(ipResetAt, globalResetAt) - timeMs) / 1_000)
    );

    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetAfterSec));

    if (ipLimited || globalLimited) {
      const retryAfterSec = Math.max(1, resetAfterSec);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        code: 'HTTP/RATE_LIMITED',
        error: options.message ?? 'Too many requests. Please retry later.',
        retryAfterSec,
      });
      return;
    }

    next();
  };
}

/** Only exact HTTPS host matches are accepted; credentials and non-standard ports are rejected. */
export function isAllowedPlayerImageUrl(url: URL, allowedHosts: ReadonlySet<string>): boolean {
  return (
    url.protocol === 'https:' &&
    allowedHosts.has(url.hostname.toLowerCase()) &&
    url.username.length === 0 &&
    url.password.length === 0 &&
    (url.port === '' || url.port === '443')
  );
}

/** Reads a streamed response without ever buffering more than maxBytes. */
interface FetchResponseStream {
  headers: { get(name: string): string | null };
  body: ReadableStream<Uint8Array> | null;
}

export async function readResponseBytesLimited(
  response: FetchResponseStream,
  maxBytes: number
): Promise<Uint8Array> {
  const limit = Math.max(0, Math.floor(maxBytes));
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > limit) {
    await response.body?.cancel().catch(() => undefined);
    throw new RangeError(`Response exceeds the ${limit}-byte limit.`);
  }
  if (!response.body) return new Uint8Array();

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      const chunk = result.value;
      totalBytes += chunk.byteLength;
      if (totalBytes > limit) {
        await reader.cancel().catch(() => undefined);
        throw new RangeError(`Response exceeds the ${limit}-byte limit.`);
      }
      chunks.push(chunk);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }

  const output = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}


/** Normalize caller-provided keys, bound retries, and safely fall back to the server key. */
export function normalizeGeminiApiKeys(
  userApiKeys: unknown,
  fallbackEnvKey = '',
  maxKeys = 5,
  maxKeyLength = 256
): string[] {
  const limit = Math.max(1, Math.floor(maxKeys));
  const keyLengthLimit = Math.max(1, Math.floor(maxKeyLength));
  const normalized: string[] = [];
  const seen = new Set<string>();

  // Scan separators directly rather than String.split(), which can allocate millions
  // of entries from a single untrusted request body before applying maxKeys.
  const consume = (source: string): void => {
    let segmentStart = 0;
    for (let index = 0; index <= source.length && normalized.length < limit; index += 1) {
      const char = source[index];
      const isSeparator =
        index === source.length || char === '\r' || char === '\n' || char === ',' || char === ';';
      if (!isSeparator) continue;

      const rawLength = index - segmentStart;
      if (rawLength > 0 && rawLength <= keyLengthLimit + 64) {
        const key = source.slice(segmentStart, index).trim();
        if (key && key.length <= keyLengthLimit && !seen.has(key)) {
          seen.add(key);
          normalized.push(key);
        }
      }
      segmentStart = index + 1;
    }
  };

  if (Array.isArray(userApiKeys)) {
    for (const item of userApiKeys) {
      if (normalized.length >= limit) break;
      if (typeof item === 'string') consume(item);
    }
  } else if (typeof userApiKeys === 'string') {
    consume(userApiKeys);
  }

  if (normalized.length > 0) return normalized;

  const fallback = fallbackEnvKey.trim();
  return fallback && fallback.length <= keyLengthLimit ? [fallback] : [];
}

/** Reject unexpectedly large text fields while allowing bounded JSON audio payloads. */
export function hasOversizedTextFields(payload: unknown, maxChars = 50_000): boolean {
  const limit = Math.max(1, Math.floor(maxChars));
  const pending: Array<{ value: unknown; key: string }> = [{ value: payload, key: '' }];
  const visited = new Set<object>();

  while (pending.length > 0) {
    const current = pending.pop()!;
    if (typeof current.value === 'string') {
      if (current.key !== 'audioBase64' && current.value.length > limit) return true;
      continue;
    }
    if (!current.value || typeof current.value !== 'object') continue;
    if (visited.has(current.value)) continue;
    visited.add(current.value);

    if (Array.isArray(current.value)) {
      for (const value of current.value) pending.push({ value, key: current.key });
    } else {
      for (const [key, value] of Object.entries(current.value)) {
        if (key !== 'audioBase64') pending.push({ value, key });
      }
    }
  }
  return false;
}

export const ALLOWED_GEMINI_TEXT_MODELS = new Set<string>([
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-4-hydrogen',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
]);

export const ALLOWED_GEMINI_TTS_MODELS = new Set<string>([
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-2.5-flash-preview-tts',
]);

/** Validates requested model name against a strict allowlist (empty uses fallback). */
export function resolveAllowedModel(
  requested: unknown,
  allowed: ReadonlySet<string>,
  fallback: string
): { ok: true; model: string } | { ok: false; rejected: string } {
  if (typeof requested !== 'string' || !requested.trim()) {
    return { ok: true, model: fallback };
  }
  const trimmed = requested.trim();
  if (allowed.has(trimmed)) {
    return { ok: true, model: trimmed };
  }
  return { ok: false, rejected: trimmed };
}

/** Shared in-memory cooldown tracker across Gemini text/TTS endpoints. */
export function createModelCooldownRegistry(now: () => number = Date.now) {
  const untilByModel = new Map<string, number>();

  return {
    isCoolingDown(modelName: string): boolean {
      const until = untilByModel.get(modelName) ?? 0;
      if (until <= now()) {
        if (until > 0) untilByModel.delete(modelName);
        return false;
      }
      return true;
    },
    markCooldown(modelName: string, durationMs: number): void {
      const safeMs = Math.max(1_000, Math.floor(durationMs));
      untilByModel.set(modelName, now() + safeMs);
    },
    clear(modelName: string): void {
      untilByModel.delete(modelName);
    },
    filterAvailable<T extends string>(candidates: readonly T[]): T[] {
      return candidates.filter((m) => !this.isCoolingDown(m));
    },
  };
}

