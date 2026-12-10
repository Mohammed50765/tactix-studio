import { WorldClassPlayerDNA } from './playersDb';
import { PlayerAssetRecord } from './types';

export interface PlayerAutoFetchProgress {
  total: number;
  completed: number;
  fetched: number;
  skipped: number;
  failed: number;
  currentPlayerId: string | null;
  currentPlayerName: string | null;
  status: 'idle' | 'running' | 'paused' | 'done';
}

interface SportsDbSearchResponse {
  player?: Array<{
    strPlayer?: string;
    strSport?: string;
    strCutout?: string | null;
    strThumb?: string | null;
    strRender?: string | null;
  }> | null;
}

interface WikipediaSummaryResponse {
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
}

const MAX_ASSET_DIMENSION = 512;

function isAllowedRemoteImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

async function fetchJsonWithTimeout<T>(url: string, signal?: AbortSignal, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchCorsSafeImageBlob(url: string, signal?: AbortSignal): Promise<Blob | null> {
  if (!isAllowedRemoteImageUrl(url)) return null;

  // Attempt 1: direct CORS fetch (Wikimedia supports CORS natively)
  try {
    const direct = await fetch(url, { mode: 'cors', signal });
    if (direct.ok) {
      const blob = await direct.blob();
      if (blob.size > 512 && blob.type.startsWith('image/')) {
        return blob;
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  // Attempt 2: local SSRF-safe server proxy (guarantees zero Canvas CORS taint for TheSportsDB R2)
  try {
    const proxied = await fetch(
      `/api/maydan/player-image-proxy?url=${encodeURIComponent(url)}`,
      { signal }
    );
    if (proxied.ok) {
      const blob = await proxied.blob();
      if (blob.size > 512 && blob.type.startsWith('image/')) {
        return blob;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function detectCanvasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    const totalPixels = width * height;
    if (totalPixels === 0) return false;
    let sampled = 0;
    let transparent = 0;
    for (let i = 3; i < data.length; i += 32) {
      sampled += 1;
      if (data[i]! < 220) {
        transparent += 1;
      }
    }
    return sampled > 0 && transparent / sampled >= 0.06;
  } catch {
    return false;
  }
}

function loadBlobIntoImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image blob'));
    };
    img.src = objectUrl;
  });
}

/**
 * Converts any local image Blob into a compact, CORS-free DataURL (max 512px)
 * and automatically detects transparent PNG cutouts.
 */
export async function convertBlobToPlayerAsset(
  playerId: string,
  blob: Blob,
  source: PlayerAssetRecord['source'],
  hintIsCutout?: boolean
): Promise<PlayerAssetRecord> {
  const img = await loadBlobIntoImage(blob);
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);
  const scale = Math.min(1, MAX_ASSET_DIMENSION / Math.max(srcW, srcH));
  const outW = Math.max(64, Math.round(srcW * scale));
  const outH = Math.max(64, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas unavailable for image resizing.');
  }
  ctx.clearRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);

  const detectedTransparent = detectCanvasTransparency(ctx, outW, outH);
  const isCutout = detectedTransparent || Boolean(hintIsCutout && blob.type.includes('png'));

  const dataUrl = isCutout
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.86);

  return {
    playerId,
    dataUrl,
    source,
    isCutout,
    width: outW,
    height: outH,
    updatedAt: Date.now(),
  };
}

/**
 * Resolves a single player's image from TheSportsDB (cutout -> thumb) or Wikipedia REST API,
 * converting it strictly into an offline CORS-safe DataURL record.
 */
export async function fetchSinglePlayerAsset(
  player: WorldClassPlayerDNA,
  signal?: AbortSignal
): Promise<PlayerAssetRecord | null> {
  if (signal?.aborted) return null;

  const sportsDbUrl = `https://www.thesportsdb.com/api/v1/json/3/searchplayers.php?p=${encodeURIComponent(
    player.sportsDbQuery
  )}`;
  const sportsData = await fetchJsonWithTimeout<SportsDbSearchResponse>(sportsDbUrl, signal);
  if (signal?.aborted) return null;

  const playersList = Array.isArray(sportsData?.player) ? sportsData.player : [];
  const soccerMatch =
    playersList.find((p) => (p.strSport ?? '').toLowerCase() === 'soccer') ?? playersList[0];

  const candidateUrls: Array<{
    url: string;
    source: PlayerAssetRecord['source'];
    isCutoutHint: boolean;
  }> = [];

  if (soccerMatch) {
    if (soccerMatch.strCutout) {
      candidateUrls.push({
        url: soccerMatch.strCutout,
        source: 'thesportsdb-cutout',
        isCutoutHint: true,
      });
    }
    if (soccerMatch.strRender) {
      candidateUrls.push({
        url: soccerMatch.strRender,
        source: 'thesportsdb-cutout',
        isCutoutHint: true,
      });
    }
    if (soccerMatch.strThumb) {
      candidateUrls.push({
        url: soccerMatch.strThumb,
        source: 'thesportsdb-thumb',
        isCutoutHint: false,
      });
    }
  }

  for (const candidate of candidateUrls) {
    if (signal?.aborted) return null;
    const blob = await fetchCorsSafeImageBlob(candidate.url, signal);
    if (blob) {
      try {
        return await convertBlobToPlayerAsset(
          player.id,
          blob,
          candidate.source,
          candidate.isCutoutHint
        );
      } catch {
        continue;
      }
    }
  }

  if (signal?.aborted) return null;
  const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    player.wikiTitle
  )}`;
  const wikiData = await fetchJsonWithTimeout<WikipediaSummaryResponse>(wikiUrl, signal);
  if (signal?.aborted) return null;

  const wikiThumb = wikiData?.thumbnail?.source || wikiData?.originalimage?.source;
  if (wikiThumb) {
    const blob = await fetchCorsSafeImageBlob(wikiThumb, signal);
    if (blob) {
      try {
        return await convertBlobToPlayerAsset(player.id, blob, 'wikipedia', false);
      } catch {
        return null;
      }
    }
  }

  return null;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}

/**
 * Throttled (~300ms) resumable batch auto-fetcher for all 50 world-class players.
 * Skips already-cached players so Resume picks up instantly where Stop paused.
 */
export async function runAutoFetchPlayerImagesBatch(params: {
  players: readonly WorldClassPlayerDNA[];
  existingAssets: Record<string, PlayerAssetRecord>;
  onAssetSaved: (asset: PlayerAssetRecord) => Promise<void> | void;
  onProgress: (progress: PlayerAutoFetchProgress) => void;
  signal: AbortSignal;
  delayMs?: number;
}): Promise<PlayerAutoFetchProgress> {
  const { players, existingAssets, onAssetSaved, onProgress, signal, delayMs = 300 } = params;
  const total = players.length;
  let completed = 0;
  let fetched = 0;
  let skipped = 0;
  let failed = 0;

  onProgress({
    total,
    completed,
    fetched,
    skipped,
    failed,
    currentPlayerId: null,
    currentPlayerName: null,
    status: 'running',
  });

  for (const player of players) {
    if (signal.aborted) {
      const pausedState: PlayerAutoFetchProgress = {
        total,
        completed,
        fetched,
        skipped,
        failed,
        currentPlayerId: null,
        currentPlayerName: null,
        status: 'paused',
      };
      onProgress(pausedState);
      return pausedState;
    }

    if (existingAssets[player.id]?.dataUrl?.startsWith('data:image/')) {
      skipped += 1;
      completed += 1;
      onProgress({
        total,
        completed,
        fetched,
        skipped,
        failed,
        currentPlayerId: player.id,
        currentPlayerName: player.nameEn,
        status: 'running',
      });
      continue;
    }

    onProgress({
      total,
      completed,
      fetched,
      skipped,
      failed,
      currentPlayerId: player.id,
      currentPlayerName: player.nameEn,
      status: 'running',
    });

    const asset = await fetchSinglePlayerAsset(player, signal);
    if (signal.aborted) {
      const pausedState: PlayerAutoFetchProgress = {
        total,
        completed,
        fetched,
        skipped,
        failed,
        currentPlayerId: null,
        currentPlayerName: null,
        status: 'paused',
      };
      onProgress(pausedState);
      return pausedState;
    }

    if (asset) {
      await onAssetSaved(asset);
      fetched += 1;
    } else {
      failed += 1;
    }
    completed += 1;

    onProgress({
      total,
      completed,
      fetched,
      skipped,
      failed,
      currentPlayerId: player.id,
      currentPlayerName: player.nameEn,
      status: 'running',
    });

    if (completed < total) {
      await sleep(delayMs, signal);
    }
  }

  const finalState: PlayerAutoFetchProgress = {
    total,
    completed,
    fetched,
    skipped,
    failed,
    currentPlayerId: null,
    currentPlayerName: null,
    status: signal.aborted ? 'paused' : 'done',
  };
  onProgress(finalState);
  return finalState;
}

/**
 * Strictly decodes ONLY local data:image/ URLs into HTMLImageElement so external URLs
 * can NEVER taint the 2D/WebGL export canvas.
 */
export function decodeSafeDataUrlImage(dataUrl: string | undefined | null): Promise<HTMLImageElement | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
