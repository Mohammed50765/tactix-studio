import type { NextFunction, Request, Response } from 'express';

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

  return (req: Request, res: Response, next: NextFunction): void => {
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
    const resetAt = Math.ceil((bucket.startedAtMs + windowMs) / 1_000);

    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetAt));

    const ipLimited = bucket.count > maxRequests;
    const globalLimited =
      globalBucket !== null &&
      globalMaxRequests !== null &&
      globalBucket.count > globalMaxRequests;

    if (ipLimited || globalLimited) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (timeMs - bucket.startedAtMs)) / 1_000));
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
export async function readResponseBytesLimited(
  response: Response,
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
