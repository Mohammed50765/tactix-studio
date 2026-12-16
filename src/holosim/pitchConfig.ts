import {
  HoloAspectMode,
  HoloCameraMode,
  HoloLang,
  HoloPitchFormat,
  HoloPlaybackSpeed,
  HoloScenarioId,
  ImportedFormation,
  ImportedPlayerCoord,
  PitchDimensions,
  ShareCodePayload,
  TeamSide,
} from './types';

export const PITCH_CONFIGS: Record<HoloPitchFormat, PitchDimensions> = {
  '5v5': {
    format: '5v5',
    length: 36,
    width: 20,
    goalWidth: 3.6,
    goalHeight: 2.0,
    goalDepth: 1.5,
    penaltyLength: 6.5,
    penaltyWidth: 11.5,
    goalAreaLength: 2.8,
    goalAreaWidth: 6.2,
    centerCircleRadius: 3.8,
    penaltySpotDist: 6.0,
    cornerArcRadius: 0.7,
  },
  '6v6': {
    format: '6v6',
    length: 44,
    width: 24,
    goalWidth: 4.5,
    goalHeight: 2.1,
    goalDepth: 1.8,
    penaltyLength: 8.5,
    penaltyWidth: 14.5,
    goalAreaLength: 3.5,
    goalAreaWidth: 7.5,
    centerCircleRadius: 4.6,
    penaltySpotDist: 7.5,
    cornerArcRadius: 0.85,
  },
  '7v7': {
    format: '7v7',
    length: 50,
    width: 30,
    goalWidth: 5.0,
    goalHeight: 2.2,
    goalDepth: 1.9,
    penaltyLength: 10.0,
    penaltyWidth: 18.0,
    goalAreaLength: 4.0,
    goalAreaWidth: 9.0,
    centerCircleRadius: 5.4,
    penaltySpotDist: 8.5,
    cornerArcRadius: 0.9,
  },
  '8v8': {
    format: '8v8',
    length: 56,
    width: 34,
    goalWidth: 5.5,
    goalHeight: 2.25,
    goalDepth: 2.0,
    penaltyLength: 11.5,
    penaltyWidth: 21.0,
    goalAreaLength: 4.2,
    goalAreaWidth: 10.5,
    centerCircleRadius: 6.0,
    penaltySpotDist: 9.0,
    cornerArcRadius: 0.9,
  },
  '11v11': {
    format: '11v11',
    length: 100,
    width: 64,
    goalWidth: 7.32,
    goalHeight: 2.44,
    goalDepth: 2.5,
    penaltyLength: 16.5,
    penaltyWidth: 40.32,
    goalAreaLength: 5.5,
    goalAreaWidth: 18.32,
    centerCircleRadius: 9.15,
    penaltySpotDist: 11.0,
    cornerArcRadius: 1.0,
  },
};

export function getPitchDimensions(format: HoloPitchFormat): PitchDimensions {
  return PITCH_CONFIGS[format];
}

/**
 * Scenario-to-Pitch Auto-Sync:
 * Scenarios 1, 2 & 3 -> 6v6 (44x24m); Scenario 4 -> 7v7 (50x30m).
 */
export function getRecommendedPitchFormat(scenarioId: HoloScenarioId): HoloPitchFormat {
  if (scenarioId === 's4_weak_side_7v7') return '7v7';
  return '6v6';
}

/**
 * Resolve crisp camera-aware visual ball radius:
 * - 0.34m in tactical overview / X-Ray / Broadcast views so the interlocking star pattern stays immediately readable
 * - 0.22m (official FIFA Size 5) in FPV and Close-Up views
 */
export function computeVisualBallRadius(camMode: Exclude<HoloCameraMode, 'auto'>): number {
  if (camMode === 'xray' || camMode === 'broadcast') return 0.34;
  return 0.22;
}

/**
 * Recalibrate vertical FOV so horizontal coverage stays protected when toggling
 * between 9:16 vertical Reels and 16:9 widescreen Coaching viewports.
 */
export function computeCalibratedVerticalFov(
  baseVerticalFov16x9Deg: number,
  viewportAspect: number,
  aspectMode: HoloAspectMode,
): number {
  const effectiveAspect = aspectMode === '9:16'
    ? Math.min(viewportAspect, 9 / 16)
    : Math.max(viewportAspect, 1.15);

  if (effectiveAspect >= 1.2) {
    return baseVerticalFov16x9Deg;
  }
  // Keep horizontal field of view wide enough so wide wingers are never cropped in 9:16
  const refAspect = 1.22;
  const refVRad = (baseVerticalFov16x9Deg * Math.PI) / 180;
  const targetHRad = 2 * Math.atan(Math.tan(refVRad / 2) * refAspect);
  const vRad = 2 * Math.atan(Math.tan(targetHRad / 2) / Math.max(0.45, effectiveAspect));
  const vDeg = (vRad * 180) / Math.PI;
  return Math.max(baseVerticalFov16x9Deg, Math.min(92, vDeg));
}

export interface XRayCameraFrame {
  pos: { x: number; y: number; z: number };
  lookAt: { x: number; y: number; z: number };
  fovDeg: number;
  elevationDeg: number;
  topGroundX: number;
  bottomGroundX: number;
}

/**
 * Compute an authentic 78°–82° high angled top-down X-Ray board camera pose.
 * - Looks along +X (attacking upward on screen, matching MAYDAN's signature vertical tactical board).
 * - In 9:16 Reels, frames the entire pitch vertically with clean side margins, ZERO empty grey horizon
 *   above the far goal, and keeps the near goalpost strictly below the bottom foreground edge.
 * - In 16:9 Coaching, frames the active attacking two-thirds cleanly at 80° elevation with no horizon
 *   void and no near goalpost obstruction.
 */
export function computeXRayCameraFrame(
  dims: PitchDimensions,
  viewportAspect: number,
  aspectMode: HoloAspectMode,
  focalX = 0,
  customHeight?: number,
): XRayCameraFrame {
  const fovDeg = 46;
  const elevationDeg = 80; // Strictly within 75°–85°
  const elevRad = (elevationDeg * Math.PI) / 180;
  const halfVRad = ((fovDeg * 0.5) * Math.PI) / 180;
  const tanHalfV = Math.tan(halfVRad);
  const sinElev = Math.sin(elevRad);
  const tanElev = Math.tan(elevRad);

  const effAspect =
    aspectMode === '9:16'
      ? Math.max(0.45, Math.min(viewportAspect || 9 / 16, 0.65))
      : Math.max(1.2, viewportAspect || 16 / 9);
  const tanHalfH = tanHalfV * effAspect;

  let height: number;
  let lookX: number;

  const topRayAngle = elevRad - halfVRad;
  const botRayAngle = elevRad + halfVRad;
  const spanBelowRatio = 1 / tanElev - 1 / Math.tan(botRayAngle);

  if (aspectMode === '9:16') {
    // Pitch width maps horizontally across the 9:16 frame; pitch length maps vertically!
    const hForWidth = (dims.width * 1.05) / (2 * tanHalfH);
    const hForLength = (dims.length * 1.02) / ((2 * tanHalfV) / sinElev);
    height = Math.max(hForWidth, hForLength);
    // Shift lookX just enough forward so the attacking goal fits cleanly near top
    // while the near goalpost at -L/2 stays strictly below the bottom foreground edge!
    const minLookXNoNearPost = -dims.length * 0.5 + 0.6 + spanBelowRatio * height;
    lookX = Math.max(dims.length * 0.04, minLookXNoNearPost);
  } else {
    // 16:9 widescreen: frame ~84% of pitch length cleanly so attacking goal sits at top & near goal is excluded
    const targetSpanX = dims.length * 0.84;
    const hAuto = targetSpanX / ((2 * tanHalfV) / sinElev);
    height = customHeight && customHeight > 18 ? Math.max(hAuto * 0.72, Math.min(hAuto * 1.18, customHeight * 1.45)) : hAuto;
    // Shift lookX gently toward attacking end & focal action while keeping far goal inside top frame
    const idealLookX = dims.length * 0.08 + focalX * 0.14;
    const minLookXNoNearPost = -dims.length * 0.5 + 0.6 + spanBelowRatio * height;
    lookX = Math.max(minLookXNoNearPost, Math.min(dims.length * 0.14, idealLookX));
  }

  const dx = height / tanElev;
  const camX = lookX - dx;

  // Verify exact ground-plane frustum bounds along pitch X axis
  const topGroundX = camX + height / Math.tan(topRayAngle);
  const bottomGroundX = camX + height / Math.tan(botRayAngle);

  return {
    pos: { x: camX, y: height, z: 0 },
    lookAt: { x: lookX, y: 0, z: 0 },
    fovDeg,
    elevationDeg,
    topGroundX,
    bottomGroundX,
  };
}

function toBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  const b64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): string {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

const VALID_SCENARIOS: ReadonlySet<HoloScenarioId> = new Set([
  's1_dribble_curl',
  's2_shot_duel',
  's3_press_escape',
  's4_weak_side_7v7',
  's5_messi_10_dna',
  's6_magic_half_turn',
  'custom_import',
]);
const VALID_FORMATS: ReadonlySet<HoloPitchFormat> = new Set(['5v5', '6v6', '7v7', '8v8', '11v11']);
const VALID_THEMES: ReadonlySet<'maydan_obsidian' | 'dark_slate'> = new Set(['maydan_obsidian', 'dark_slate']);
const VALID_CAMERAS: ReadonlySet<HoloCameraMode> = new Set(['auto', 'fpv', 'xray', 'broadcast', 'closeup']);
const VALID_ASPECTS: ReadonlySet<HoloAspectMode> = new Set(['9:16', '16:9']);
const VALID_LANGS: ReadonlySet<HoloLang> = new Set(['en', 'ar']);
const VALID_SPEEDS: ReadonlySet<HoloPlaybackSpeed> = new Set([0.25, 0.5, 1.0]);

export function encodeHoloSimShareCode(payload: ShareCodePayload): string {
  const compact: ShareCodePayload = {
    ...payload,
    t: Math.round(payload.t * 100) / 100,
    sr: payload.sr && payload.sr.trim().length > 0 ? payload.sr.trim() : null,
  };
  return `HS1-${toBase64Url(JSON.stringify(compact))}`;
}

export function decodeHoloSimShareCode(rawInput: string): ShareCodePayload | null {
  try {
    let candidate = rawInput.trim();
    if (!candidate) return null;

    if (candidate.includes('holosim=')) {
      const match = candidate.match(/[?&]holosim=([^&#]+)/);
      if (match && match[1]) {
        candidate = decodeURIComponent(match[1]);
      }
    }

    if (!candidate.startsWith('HS1-')) return null;
    const json = fromBase64Url(candidate.slice(4));
    const parsed = JSON.parse(json) as Partial<ShareCodePayload>;

    if (
      parsed.v !== 1 ||
      !parsed.sc || !VALID_SCENARIOS.has(parsed.sc) ||
      !parsed.pf || !VALID_FORMATS.has(parsed.pf) ||
      !parsed.cm || !VALID_CAMERAS.has(parsed.cm) ||
      !parsed.ar || !VALID_ASPECTS.has(parsed.ar) ||
      !parsed.lg || !VALID_LANGS.has(parsed.lg) ||
      typeof parsed.t !== 'number' || !Number.isFinite(parsed.t) ||
      !parsed.sp || !VALID_SPEEDS.has(parsed.sp)
    ) {
      return null;
    }

    const rawTheme = parsed.pt as string | undefined;
    const resolvedTheme =
      rawTheme === 'dark_slate'
        ? 'dark_slate'
        : rawTheme && VALID_THEMES.has(rawTheme as 'maydan_obsidian' | 'dark_slate')
          ? (rawTheme as 'maydan_obsidian' | 'dark_slate')
          : 'maydan_obsidian';

    return {
      v: 1,
      sc: parsed.sc,
      pf: parsed.pf,
      pt: resolvedTheme,
      cm: parsed.cm,
      ar: parsed.ar,
      lg: parsed.lg,
      t: Math.max(0, parsed.t),
      sp: parsed.sp,
      mv: Boolean(parsed.mv),
      dt: Boolean(parsed.dt),
      vs: Boolean(parsed.vs),
      fp: typeof parsed.fp === 'string' ? parsed.fp : null,
      cf: parsed.cf ?? null,
      sr: typeof parsed.sr === 'string' && parsed.sr.trim() ? parsed.sr : null,
    };
  } catch {
    return null;
  }
}

function normalizePitchFormat(raw: unknown): HoloPitchFormat {
  if (typeof raw === 'string') {
    const clean = raw.toLowerCase().trim();
    if (clean.includes('5')) return '5v5';
    if (clean.includes('6')) return '6v6';
    if (clean.includes('7')) return '7v7';
    if (clean.includes('8')) return '8v8';
    if (clean.includes('11')) return '11v11';
  }
  return '7v7';
}

function mapTeamSide(rawTeam: unknown, isGk: boolean): TeamSide {
  const s = String(rawTeam ?? '').toLowerCase();
  const isOpp =
    s.includes('opp') ||
    s.includes('red') ||
    s.includes('away') ||
    s.includes('def') ||
    s === 'b' ||
    s === '2';
  if (isGk) return isOpp ? 'gk_opponent' : 'gk_user';
  return isOpp ? 'opponent' : 'user';
}

function clamp01(v: number): number {
  return Math.max(0.03, Math.min(0.97, v));
}

function normalizeCoord(raw: number, maxRange: number): number {
  if (raw >= 0 && raw <= 1) return clamp01(raw);
  if (raw >= 0 && raw <= 100) return clamp01(raw / 100);
  if (raw >= -maxRange && raw <= maxRange) return clamp01((raw + maxRange) / (2 * maxRange));
  return 0.5;
}

/**
 * One-way JSON Formation Importer from core MAYDAN HQ exports without coupling stores.
 * Accepts:
 *  - Direct `{ pitchFormat, players: [{ id, number, team, x, y|z }] }`
 *  - MAYDAN SceneState `{ players: ... }` or `{ scenes: [{ players: ... }] }`
 *  - MAYDAN FactoryBackupBundle `{ ideas: [{ production: { storyboard: ... } }] }`
 */
export function parseMaydanFormationJson(rawText: string): ImportedFormation | null {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    let rawPlayers: Array<Record<string, unknown>> | null = null;
    let format = normalizePitchFormat(parsed.pitchFormat ?? parsed.format);
    let name = typeof parsed.name === 'string' && parsed.name.trim()
      ? parsed.name.trim()
      : 'MAYDAN Formation';

    if (Array.isArray(parsed.players)) {
      rawPlayers = parsed.players as Array<Record<string, unknown>>;
    } else if (Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
      const firstScene = parsed.scenes[0] as Record<string, unknown>;
      if (Array.isArray(firstScene?.players)) {
        rawPlayers = firstScene.players as Array<Record<string, unknown>>;
      }
      if (typeof firstScene?.title === 'string') name = firstScene.title;
    } else if (parsed.formation && typeof parsed.formation === 'object') {
      const f = parsed.formation as Record<string, unknown>;
      if (Array.isArray(f.players)) rawPlayers = f.players as Array<Record<string, unknown>>;
      format = normalizePitchFormat(f.pitchFormat ?? f.format ?? format);
    } else if (Array.isArray(parsed.ideas) && parsed.ideas.length > 0) {
      // Extract players from a MAYDAN HQ backup bundle if present
      for (const item of parsed.ideas as Array<Record<string, unknown>>) {
        const prod = item?.production as Record<string, unknown> | undefined;
        const scenes = (prod?.scenes ?? prod?.keyframes) as Array<Record<string, unknown>> | undefined;
        if (Array.isArray(scenes) && scenes.length > 0 && Array.isArray(scenes[0]?.players)) {
          rawPlayers = scenes[0].players as Array<Record<string, unknown>>;
          format = normalizePitchFormat(item.format ?? format);
          if (typeof item.title === 'string') name = item.title;
          break;
        }
      }
    }

    if (!rawPlayers || rawPlayers.length === 0) return null;

    const dims = getPitchDimensions(format);
    const players: ImportedPlayerCoord[] = [];

    for (let i = 0; i < rawPlayers.length && players.length < 22; i++) {
      const p = rawPlayers[i];
      if (!p || typeof p !== 'object') continue;
      const rawX = typeof p.x === 'number' ? p.x : typeof p.xNorm === 'number' ? p.xNorm : null;
      const rawZ = typeof p.z === 'number'
        ? p.z
        : typeof p.y === 'number'
          ? p.y
          : typeof p.zNorm === 'number'
            ? p.zNorm
            : null;
      if (rawX === null || rawZ === null) continue;

      const roleStr = String(p.role ?? p.position ?? p.label ?? '').toLowerCase();
      const num = typeof p.number === 'number' && Number.isFinite(p.number)
        ? Math.max(1, Math.min(99, Math.round(p.number)))
        : (i % 11) + 1;
      const isGk = roleStr.includes('gk') || roleStr.includes('keeper') || num === 1;
      const team = mapTeamSide(p.team ?? p.side ?? p.color, isGk);

      players.push({
        id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `imp_${i + 1}`,
        number: num,
        team,
        xNorm: normalizeCoord(rawX, dims.length / 2),
        zNorm: normalizeCoord(rawZ, dims.width / 2),
      });
    }

    if (players.length === 0) return null;
    return { name, pitchFormat: format, players };
  } catch {
    return null;
  }
}

export const SAMPLE_MAYDAN_7V7_JSON = JSON.stringify(
  {
    name: 'MAYDAN 7v7 (3-2-1) High Press',
    pitchFormat: '7v7',
    players: [
      { id: 'u1', number: 1, team: 'user', role: 'GK', x: 8, y: 50 },
      { id: 'u4', number: 4, team: 'user', role: 'CB', x: 24, y: 50 },
      { id: 'u2', number: 2, team: 'user', role: 'RB', x: 34, y: 78 },
      { id: 'u3', number: 3, team: 'user', role: 'LB', x: 34, y: 22 },
      { id: 'u8', number: 8, team: 'user', role: 'CM', x: 52, y: 38 },
      { id: 'u10', number: 10, team: 'user', role: 'CAM', x: 58, y: 60 },
      { id: 'u9', number: 9, team: 'user', role: 'ST', x: 76, y: 50 },
      { id: 'o1', number: 1, team: 'opponent', role: 'GK', x: 93, y: 50 },
      { id: 'o5', number: 5, team: 'opponent', role: 'CB', x: 78, y: 42 },
      { id: 'o6', number: 6, team: 'opponent', role: 'CB', x: 78, y: 60 },
      { id: 'o7', number: 7, team: 'opponent', role: 'RM', x: 64, y: 72 },
      { id: 'o11', number: 11, team: 'opponent', role: 'LM', x: 62, y: 28 },
      { id: 'o9', number: 9, team: 'opponent', role: 'ST', x: 50, y: 54 },
      { id: 'o10', number: 10, team: 'opponent', role: 'CF', x: 42, y: 44 },
    ],
  },
  null,
  2,
);
