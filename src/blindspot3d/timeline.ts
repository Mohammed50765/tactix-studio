import {
  type BlindSpotChapter,
  CLASSIC_42S_CHAPTERS,
  EPISODE_01,
  type EpisodeChoreography,
  type EpisodeConfig,
  MESSI_CR7_47S_CHAPTERS,
  type Vec2XZ,
} from './episodes';

export type { BlindSpotChapter };

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface TokenPose {
  id: 'p6' | 'p2' | 'p8' | 'p10' | 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7' | 'd8';
  team: 'gold' | 'charcoal';
  numberLabel: string;
  x: number;
  z: number;
  yaw: number;
  highlight: number;
  visible: boolean;
}

export interface FloatingWorldLabel {
  id: string;
  text: string;
  worldPos: Vec3Tuple;
  opacity: number;
  tone: 'gold' | 'white' | 'crimson';
}

export interface BlindSpotFrameState {
  timeSec: number;
  durationSec: number;
  choreography: EpisodeChoreography;
  chapters: readonly BlindSpotChapter[];
  episodeId: string;
  episodeNumber: string;
  episodeTitle: string;
  optionALabel: string;
  optionBLabel: string;
  goldenRule: string;
  goldenRuleSubLine?: string;
  chapter: BlindSpotChapter;
  cameraPos: Vec3Tuple;
  cameraLookAt: Vec3Tuple;
  cameraFov: number;
  cameraShake: number;
  tokens: Record<TokenPose['id'], TokenPose>;
  ballPos: Vec3Tuple;
  fogOpacity: number;
  fogRevealRadius: number;
  visionConeIntensity: number;
  visionConeSpread: number;
  visionConeYaw: number;
  visionConeOriginId: 'p6' | 'p2';
  optionADashProgress: number;
  optionADashOpacity: number;
  openingOptionBPreviewOpacity: number;
  trapZoneIntensity: number;
  trapPulsePhase: number;
  trapCrossIntensity: number;
  rewindIntensity: number;
  glitchIntensity: number;
  baitHighlightIntensity: number;
  centralGhostGlow: number;
  tensionTetherProgress: number;
  tensionTetherOpacity: number;
  optionBBeamProgress: number;
  optionBBeamOpacity: number;
  passTo10Progress: number;
  passTo10Opacity: number;
  targetZone8Intensity: number;
  targetZone10Intensity: number;
  outroFade: number;
  // 47s Flagship Messi & CR7 visual cues (0 when running classic-42s)
  defensiveBlockTetherOpacity: number;
  magneticBeamProgress: number;
  magneticBeamOpacity: number;
  vacatedSpaceIntensity: number;
  vacatedSpacePos: Vec2XZ;
  cr7HoldAuraIntensity: number;
  decoyDashProgress: number;
  decoyDashOpacity: number;
  decoyStartPos: Vec2XZ;
  decoyEndPos: Vec2XZ;
  separationArrowProgress: number;
  separationArrowOpacity: number;
  separationStartPos: Vec2XZ;
  separationEndPos: Vec2XZ;
  gapBracketOpacity: number;
  gapPointA: Vec2XZ;
  gapPointB: Vec2XZ;
  cr7GhostTrailOpacity: number;
  floatingLabels: readonly FloatingWorldLabel[];
  hudTitlePrimary: string;
  hudTitleAccent: string;
  hudSubCaption: string;
  showOptionCallouts: boolean;
  optionCalloutOpacity: number;
}

export const TOTAL_DURATION_SEC = 42.0;
export const MESSI_CR7_DURATION_SEC = 45.0;
export const REWIND_START_SEC = 13.0;
export const REWIND_END_SEC = 14.2;

export const BLINDSPOT_CHAPTERS: readonly BlindSpotChapter[] = CLASSIC_42S_CHAPTERS;

export const GOLDEN_RULE_TEXT = EPISODE_01.goldenRule;
export const INITIAL_POSITIONS = EPISODE_01.initialPositions;
export const OPTION_B_CONTROL = EPISODE_01.solutionTargets.optionBControl;

export function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutQuart(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 8 * c * c * c * c : 1 - Math.pow(-2 * c + 2, 4) / 2;
}

export function smoothRange(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0;
  return easeInOutCubic((t - start) / (end - start));
}

function lerpVec3(a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

function angleToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

/** Quadratic Bezier evaluation on XZ plane for curved Option B pass & beam */
export function evalQuadBezierXZ(
  p0x: number,
  p0z: number,
  cpx: number,
  cpz: number,
  p1x: number,
  p1z: number,
  t: number
): { x: number; z: number } {
  const u = 1 - t;
  return {
    x: u * u * p0x + 2 * u * t * cpx + t * t * p1x,
    z: u * u * p0z + 2 * u * t * cpz + t * t * p1z,
  };
}

function getChapterIndexFromList(
  chapters: readonly BlindSpotChapter[],
  timeSec: number
): number {
  for (let i = chapters.length - 1; i >= 0; i--) {
    const ch = chapters[i];
    if (ch && timeSec >= ch.startSec) return i;
  }
  return 0;
}

/**
 * Maps real timeline/audio `timeSec` through the active chapter's normalized
 * progress `u` (0.0 -> 1.0) onto the canonical choreography curve.
 * Ensures every 3D keyframe, camera move, pass, magnetic pull, and decoy brake
 * stays 100% locked to each chapter's spoken segment regardless of TTS duration.
 */
export function mapTimeToChapterNormalizedSec(
  timeSec: number,
  activeChapters: readonly BlindSpotChapter[],
  canonicalChapters: readonly BlindSpotChapter[]
): {
  chapter: BlindSpotChapter;
  chapterIndex: number;
  u: number;
  canonicalSec: number;
} {
  const safeActive = activeChapters.length > 0 ? activeChapters : canonicalChapters;
  const idx = Math.min(getChapterIndexFromList(safeActive, timeSec), canonicalChapters.length - 1);
  const activeCh = safeActive[idx]!;
  const canonCh = canonicalChapters[idx]!;
  const activeSpan = Math.max(0.0001, activeCh.endSec - activeCh.startSec);
  const u = clamp01((timeSec - activeCh.startSec) / activeSpan);
  const canonSpan = canonCh.endSec - canonCh.startSec;
  return {
    chapter: activeCh,
    chapterIndex: idx,
    u,
    canonicalSec: canonCh.startSec + u * canonSpan,
  };
}

interface CameraKey {
  t: number;
  pos: Vec3Tuple;
  look: Vec3Tuple;
  fov: number;
}

const CLASSIC_CAMERA_KEYS: readonly CameraKey[] = [
  { t: 0.0, pos: { x: -26.5, y: 34.0, z: 36.2 }, look: { x: 0.2, y: 4.4, z: -3.2 }, fov: 45 },
  { t: 3.0, pos: { x: -25.4, y: 33.2, z: 35.0 }, look: { x: 0.8, y: 4.3, z: -3.0 }, fov: 44.5 },
  { t: 7.0, pos: { x: -17.2, y: 28.4, z: 29.6 }, look: { x: 4.6, y: 3.5, z: -1.4 }, fov: 43 },
  { t: 9.2, pos: { x: -8.8, y: 23.2, z: 24.0 }, look: { x: 6.7, y: 2.8, z: 0.2 }, fov: 41.5 },
  { t: 13.0, pos: { x: -8.5, y: 23.4, z: 24.2 }, look: { x: 6.8, y: 2.8, z: 0.2 }, fov: 41.5 },
  { t: 14.2, pos: { x: -26.5, y: 34.0, z: 36.2 }, look: { x: 0.2, y: 4.4, z: -3.2 }, fov: 45 },
  { t: 16.0, pos: { x: -27.8, y: 35.4, z: 37.4 }, look: { x: 0.2, y: 4.8, z: -3.8 }, fov: 45 },
  { t: 23.0, pos: { x: -28.4, y: 36.0, z: 38.0 }, look: { x: 0.0, y: 4.9, z: -4.2 }, fov: 45 },
  { t: 26.0, pos: { x: -24.8, y: 31.8, z: 33.6 }, look: { x: 0.2, y: 4.4, z: -3.4 }, fov: 44 },
  { t: 29.8, pos: { x: -23.5, y: 30.8, z: 28.8 }, look: { x: -0.2, y: 4.2, z: -6.2 }, fov: 43.5 },
  { t: 34.0, pos: { x: -22.5, y: 29.8, z: 23.6 }, look: { x: -1.0, y: 4.1, z: -9.2 }, fov: 43 },
  { t: 42.0, pos: { x: -26.8, y: 34.8, z: 32.8 }, look: { x: 0.0, y: 4.8, z: -4.8 }, fov: 44.5 },
];

const MESSI_CR7_CAMERA_KEYS: readonly CameraKey[] = [
  // Ch 1 (0.0-4.5s): Elevated diagonal view showing #10 outside arc & #7 inside box
  { t: 0.0, pos: { x: -20.5, y: 29.0, z: 16.0 }, look: { x: 0.0, y: 3.4, z: -10.5 }, fov: 44.5 },
  { t: 4.5, pos: { x: -19.2, y: 28.0, z: 14.8 }, look: { x: -0.2, y: 3.3, z: -10.4 }, fov: 44.0 },
  // Ch 2 (4.5-12.0s): Smooth zoom onto zone outside penalty box (#10 + 4 defenders ahead)
  { t: 6.0, pos: { x: -11.4, y: 21.4, z: 7.4 }, look: { x: -0.4, y: 1.9, z: -8.6 }, fov: 42.5 },
  { t: 12.0, pos: { x: -12.0, y: 21.8, z: 8.0 }, look: { x: -0.6, y: 1.9, z: -8.8 }, fov: 42.5 },
  // Ch 3 (12.0-20.0s): Pull-back showing full defensive line + massive vacated corridor behind
  { t: 13.4, pos: { x: -14.8, y: 25.4, z: 10.6 }, look: { x: -1.6, y: 2.4, z: -10.4 }, fov: 43.5 },
  { t: 20.0, pos: { x: -15.2, y: 25.8, z: 11.0 }, look: { x: -1.6, y: 2.4, z: -10.8 }, fov: 43.5 },
  // Ch 4 (20.0-23.0s): Fast cinematic swoop directly into box onto #7 + CB
  { t: 21.2, pos: { x: -8.2, y: 16.6, z: -2.0 }, look: { x: -0.2, y: 1.3, z: -14.2 }, fov: 40.0 },
  { t: 23.0, pos: { x: -7.4, y: 16.0, z: -2.6 }, look: { x: 0.0, y: 1.2, z: -14.4 }, fov: 39.8 },
  // Ch 5 (23.0-32.0s): Tight elevated top-down tilt directly over #7 & CB inside the box
  { t: 24.2, pos: { x: -4.2, y: 15.6, z: -4.5 }, look: { x: 0.0, y: 1.0, z: -14.8 }, fov: 39.5 },
  { t: 32.0, pos: { x: -4.4, y: 15.8, z: -4.2 }, look: { x: 0.0, y: 1.0, z: -14.8 }, fov: 39.5 },
  // Ch 6 (32.0-38.0s): Smooth pull-back to broadcast angle for curved 3D golden cross
  { t: 33.5, pos: { x: -16.8, y: 25.4, z: 10.6 }, look: { x: 1.0, y: 2.5, z: -12.6 }, fov: 43.5 },
  { t: 38.0, pos: { x: -17.4, y: 26.2, z: 11.4 }, look: { x: 0.8, y: 2.6, z: -12.6 }, fov: 43.5 },
  // Ch 7 (38.0-45.0s): Wide dual overview (38-41s) then smooth fade to matte obsidian outro (41-45s)
  { t: 39.3, pos: { x: -23.0, y: 33.0, z: 18.6 }, look: { x: 0.0, y: 3.6, z: -10.6 }, fov: 45.0 },
  { t: 41.0, pos: { x: -23.4, y: 33.6, z: 19.2 }, look: { x: 0.0, y: 3.7, z: -10.6 }, fov: 45.0 },
  { t: 45.0, pos: { x: -24.5, y: 34.8, z: 20.5 }, look: { x: 0.0, y: 4.0, z: -10.8 }, fov: 45.0 },
];

export interface ScreenLabelPoint {
  xPct: number;
  yPct: number;
  visible: boolean;
}

/**
 * Pure screen-space de-overlap layout for floating Arabic on-pitch labels
 * shared identically between live HUD and 1080x1920 video export.
 */
export function resolveCalloutLabelPositions(
  p2: ScreenLabelPoint,
  p8: ScreenLabelPoint
): { p2: ScreenLabelPoint; p8: ScreenLabelPoint } {
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  let ax = clamp(p2.xPct, 18, 82);
  let ay = clamp(p2.yPct - 2.6, 30, 76);
  let bx = clamp(p8.xPct, 18, 82);
  let by = clamp(p8.yPct - 2.6, 30, 76);

  if (p2.visible && p8.visible) {
    const dx = Math.abs(ax - bx);
    const dy = Math.abs(ay - by);
    if (dx < 38 && dy < 7.2) {
      const aAbove = ay <= by;
      const midY = (ay + by) / 2;
      if (aAbove) {
        ay = clamp(midY - 4.0, 30, 71);
        by = clamp(midY + 4.0, 35, 77);
      } else {
        by = clamp(midY - 4.0, 30, 71);
        ay = clamp(midY + 4.0, 35, 77);
      }
      if (dx < 26) {
        if (ax >= bx) {
          ax = clamp(ax + 6, 18, 82);
          bx = clamp(bx - 6, 18, 82);
        } else {
          ax = clamp(ax - 6, 18, 82);
          bx = clamp(bx + 6, 18, 82);
        }
      }
    }
  }

  return {
    p2: { xPct: ax, yPct: ay, visible: p2.visible },
    p8: { xPct: bx, yPct: by, visible: p8.visible },
  };
}

function sampleCamera(
  keys: readonly CameraKey[],
  timeSec: number
): { pos: Vec3Tuple; look: Vec3Tuple; fov: number } {
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;
  if (timeSec <= first.t) {
    return { pos: first.pos, look: first.look, fov: first.fov };
  }
  if (timeSec >= last.t) {
    return { pos: last.pos, look: last.look, fov: last.fov };
  }
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (timeSec >= a.t && timeSec <= b.t) {
      const local = (timeSec - a.t) / (b.t - a.t);
      const eased = easeInOutCubic(local);
      return {
        pos: lerpVec3(a.pos, b.pos, eased),
        look: lerpVec3(a.look, b.look, eased),
        fov: lerp(a.fov, b.fov, eased),
      };
    }
  }
  return { pos: last.pos, look: last.look, fov: last.fov };
}

function evaluateClassicFormationAtTime(
  t: number,
  episode: EpisodeConfig
): {
  positions: Record<'p6' | 'p2' | 'p8' | 'p10' | 'd1' | 'd2' | 'd3' | 'd4', Vec2XZ>;
  ball: Vec3Tuple;
} {
  const init = episode.initialPositions;
  const trap = episode.trapTargets;
  const sol = episode.solutionTargets;

  let p6x = init.p6.x;
  let p6z = init.p6.z;
  let p2x = init.p2.x;
  let p2z = init.p2.z;
  let p8x = init.p8.x;
  let p8z = init.p8.z;
  let p10x = init.p10.x;
  let p10z = init.p10.z;

  let d1x = init.d1.x;
  let d1z = init.d1.z;
  let d2x = init.d2.x;
  let d2z = init.d2.z;
  let d3x = init.d3.x;
  let d3z = init.d3.z;
  let d4x = init.d4.x;
  let d4z = init.d4.z;

  let bx = p6x + 0.52;
  let bz = p6z - 0.42;
  let by = 0.24;

  if (t > 3.0 && t <= 13.0) {
    const passT = smoothRange(t, 3.2, 6.2);
    const trapT = smoothRange(t, 6.8, 10.2);

    p2x = lerp(init.p2.x, trap.p2End.x, smoothRange(t, 3.5, 6.5));
    p2z = lerp(init.p2.z, trap.p2End.z, trapT);

    p6x = lerp(init.p6.x, lerp(init.p6.x, sol.p6Bait.x, 0.42), smoothRange(t, 3.0, 6.0));
    p6z = lerp(init.p6.z, lerp(init.p6.z, sol.p6Bait.z, 0.42), smoothRange(t, 3.0, 6.0));

    d1x = lerp(init.d1.x, trap.d1End.x, trapT);
    d1z = lerp(init.d1.z, trap.d1End.z, trapT);

    d2x = lerp(init.d2.x, trap.d2End.x, trapT);
    d2z = lerp(init.d2.z, trap.d2End.z, trapT);

    d3x = lerp(init.d3.x, trap.d3End.x, trapT);
    d3z = lerp(init.d3.z, trap.d3End.z, trapT);

    const startBx = init.p6.x + 0.52;
    const startBz = init.p6.z - 0.42;
    const endBx = p2x - 0.45;
    const endBz = p2z + 0.22;
    bx = lerp(startBx, endBx, passT);
    bz = lerp(startBz, endBz, passT);
    by = 0.24 + Math.sin(passT * Math.PI) * 0.14;
  } else if (t > 13.0 && t <= REWIND_END_SEC) {
    const rewindRatio = easeInOutQuart(
      (t - REWIND_START_SEC) / (REWIND_END_SEC - REWIND_START_SEC)
    );
    const endOfTrap = evaluateClassicFormationAtTime(13.0, episode);
    const initial = evaluateClassicFormationAtTime(0.0, episode);

    const ids = ['p6', 'p2', 'p8', 'p10', 'd1', 'd2', 'd3', 'd4'] as const;
    const blended = {} as Record<
      'p6' | 'p2' | 'p8' | 'p10' | 'd1' | 'd2' | 'd3' | 'd4',
      Vec2XZ
    >;
    for (const id of ids) {
      blended[id] = {
        x: lerp(endOfTrap.positions[id].x, initial.positions[id].x, rewindRatio),
        z: lerp(endOfTrap.positions[id].z, initial.positions[id].z, rewindRatio),
      };
    }
    return {
      positions: blended,
      ball: lerpVec3(endOfTrap.ball, initial.ball, rewindRatio),
    };
  } else if (t > 23.0) {
    const baitT = smoothRange(t, 23.2, 25.8);
    const beamT = smoothRange(t, 26.0, 29.2);
    const pass10T = smoothRange(t, 29.6, 32.8);

    p6x = lerp(init.p6.x, sol.p6Bait.x, baitT);
    p6z = lerp(init.p6.z, sol.p6Bait.z, baitT);

    d2x = lerp(init.d2.x, sol.d2Pulled.x, baitT);
    d2z = lerp(init.d2.z, sol.d2Pulled.z, baitT);

    d1x = lerp(init.d1.x, sol.d1Shifted.x, baitT);
    d1z = lerp(init.d1.z, sol.d1Shifted.z, baitT);

    p8x = lerp(init.p8.x, sol.p8Pocket.x, smoothRange(t, 24.5, 27.5));
    p8z = lerp(init.p8.z, sol.p8Pocket.z, smoothRange(t, 24.5, 27.5));

    d4x = lerp(init.d4.x, sol.d4Shifted.x, smoothRange(t, 27.0, 31.2));
    d4z = lerp(init.d4.z, sol.d4Shifted.z, smoothRange(t, 27.0, 31.2));

    const run10T = smoothRange(t, 27.6, 33.2);
    p10x = lerp(init.p10.x, sol.p10Surge.x, run10T);
    p10z = lerp(init.p10.z, sol.p10Surge.z, run10T);

    if (t < 26.0) {
      bx = p6x + 0.5;
      bz = p6z - 0.45;
      by = 0.24;
    } else if (t < 29.6) {
      const curvePt = evalQuadBezierXZ(
        sol.p6Bait.x + 0.45,
        sol.p6Bait.z - 0.42,
        sol.optionBControl.x,
        sol.optionBControl.z,
        p8x,
        p8z + 0.35,
        beamT
      );
      bx = curvePt.x;
      bz = curvePt.z;
      by = 0.24 + Math.sin(beamT * Math.PI) * 0.16;
    } else {
      bx = lerp(p8x, p10x + 0.3, pass10T);
      bz = lerp(p8z + 0.35, p10z + 0.45, pass10T);
      by = 0.24 + Math.sin(pass10T * Math.PI) * 0.18;
    }
  }

  return {
    positions: {
      p6: { x: p6x, z: p6z },
      p2: { x: p2x, z: p2z },
      p8: { x: p8x, z: p8z },
      p10: { x: p10x, z: p10z },
      d1: { x: d1x, z: d1z },
      d2: { x: d2x, z: d2z },
      d3: { x: d3x, z: d3z },
      d4: { x: d4x, z: d4z },
    },
    ball: { x: bx, y: by, z: bz },
  };
}

function getClassicHudCopy(
  timeSec: number,
  episode: EpisodeConfig
): { primary: string; accent: string; sub: string } {
  const pc = episode.phaseCopy;
  if (timeSec < 3.0) return pc.freezeFog;
  if (timeSec < 7.0) return pc.instinctPass;
  if (timeSec < 13.0) return pc.trapClosure;
  if (timeSec < 16.0) return pc.rewindClear;
  if (timeSec < 23.0) return pc.revealDeception;
  if (timeSec < 34.0) return pc.mindPath;
  return pc.goldenRule;
}

function evaluateClassic42Frame(
  rawTimeSec: number,
  episode: EpisodeConfig
): BlindSpotFrameState {
  const durationSec = episode.durationSec || TOTAL_DURATION_SEC;
  const timeSec = Math.max(0, Math.min(durationSec, rawTimeSec));
  const chapters = episode.chapters.length > 0 ? episode.chapters : CLASSIC_42S_CHAPTERS;
  const { chapter, canonicalSec: t } = mapTimeToChapterNormalizedSec(
    timeSec,
    chapters,
    CLASSIC_42S_CHAPTERS
  );
  const cam = sampleCamera(CLASSIC_CAMERA_KEYS, t);
  const { positions, ball } = evaluateClassicFormationAtTime(t, episode);

  let cameraShake = 0;
  if (t >= 7.4 && t <= 9.8) {
    const env = Math.sin(((t - 7.4) / 2.4) * Math.PI);
    cameraShake = env * env * 0.24;
  }

  const fogDissolveT = smoothRange(t, 14.2, 16.0);
  const fogOpacity = clamp01(1.0 - fogDissolveT);
  const fogRevealRadius = lerp(12.5, 48.0, fogDissolveT);

  const coneOpenT = smoothRange(t, 0.1, 1.4);
  const coneFadeOut = smoothRange(t, 13.8, 15.6);
  const visionConeIntensity = clamp01(coneOpenT * (1 - coneFadeOut));
  const visionConeSpread = lerp(0.32, 0.72, coneOpenT);

  const baseConeYaw = angleToward(
    positions.p6.x,
    positions.p6.z,
    lerp(positions.p8.x, positions.p2.x, 0.54),
    lerp(positions.p8.z, positions.p2.z, 0.54)
  );
  const panToRight = smoothRange(t, 3.0, 5.2) * (1 - smoothRange(t, 13.0, 14.2));
  const visionConeYaw = lerp(
    baseConeYaw,
    angleToward(positions.p6.x, positions.p6.z, positions.p2.x, positions.p2.z),
    panToRight * 0.55
  );

  const optionADashProgress = smoothRange(t, 0.45, 2.0);
  const optionADashOpacity =
    smoothRange(t, 0.35, 1.0) * (1 - smoothRange(t, 12.9, 13.5));

  const openingOptionBPreviewOpacity =
    smoothRange(t, 0.45, 1.2) * (1 - smoothRange(t, 2.8, 3.6));

  const trapZoneIntensity =
    smoothRange(t, 7.0, 8.2) * (1 - smoothRange(t, 12.9, 13.5));
  const trapCrossIntensity =
    smoothRange(t, 7.8, 8.6) * (1 - smoothRange(t, 12.9, 13.4));
  const trapPulsePhase = timeSec * 4.2;

  const rewindIntensity =
    t >= REWIND_START_SEC && t <= REWIND_END_SEC
      ? Math.sin(((t - REWIND_START_SEC) / (REWIND_END_SEC - REWIND_START_SEC)) * Math.PI)
      : 0;
  const glitchIntensity = rewindIntensity > 0 ? clamp01(rewindIntensity * 1.15) : 0;

  const baitHighlightIntensity =
    smoothRange(t, 16.2, 17.8) * (1 - smoothRange(t, 22.2, 23.6));
  const centralGhostGlow = Math.max(
    openingOptionBPreviewOpacity * 0.9,
    smoothRange(t, 17.5, 19.4) * (1 - smoothRange(t, 25.4, 26.8))
  );

  const tensionTetherProgress = smoothRange(t, 23.3, 25.4);
  const tensionTetherOpacity =
    smoothRange(t, 23.2, 23.9) * (1 - smoothRange(t, 26.8, 28.0));

  const optionBBeamProgress = smoothRange(t, 25.8, 29.0);
  const optionBBeamOpacity =
    smoothRange(t, 25.6, 26.3) * (1 - smoothRange(t, 33.8, 35.2));

  const targetZone8Intensity =
    smoothRange(t, 26.8, 28.6) * (1 - smoothRange(t, 33.8, 35.0));

  const passTo10Progress = smoothRange(t, 29.5, 32.7);
  const passTo10Opacity =
    smoothRange(t, 29.3, 30.0) * (1 - smoothRange(t, 34.0, 35.4));

  const targetZone10Intensity =
    smoothRange(t, 29.8, 31.8) * (1 - smoothRange(t, 34.2, 35.8));

  const outroFade = smoothRange(t, 34.0, 35.6);

  const p6LookTarget =
    t < 13.0 ? positions.p2 : t < 25.5 ? positions.d2 : positions.p8;

  const nums = episode.tokenNumbers;
  const hiddenDefender = (id: 'd5' | 'd6' | 'd7' | 'd8'): TokenPose => ({
    id,
    team: 'charcoal',
    numberLabel: '',
    x: 0,
    z: 0,
    yaw: 0,
    highlight: 0,
    visible: false,
  });

  const tokens: Record<TokenPose['id'], TokenPose> = {
    p6: {
      id: 'p6',
      team: 'gold',
      numberLabel: nums.p6,
      x: positions.p6.x,
      z: positions.p6.z,
      yaw: angleToward(positions.p6.x, positions.p6.z, p6LookTarget.x, p6LookTarget.z),
      highlight: t < 26.0 ? 1.0 : 0.45,
      visible: true,
    },
    p2: {
      id: 'p2',
      team: 'gold',
      numberLabel: nums.p2,
      x: positions.p2.x,
      z: positions.p2.z,
      yaw: angleToward(positions.p2.x, positions.p2.z, positions.p6.x, positions.p6.z),
      highlight: t >= 3.0 && t <= 13.0 ? 1.0 : 0.35,
      visible: true,
    },
    p8: {
      id: 'p8',
      team: 'gold',
      numberLabel: nums.p8,
      x: positions.p8.x,
      z: positions.p8.z,
      yaw:
        t >= 29.0
          ? angleToward(positions.p8.x, positions.p8.z, positions.p10.x, positions.p10.z)
          : angleToward(positions.p8.x, positions.p8.z, positions.p6.x, positions.p6.z),
      highlight: t >= 25.5 && t <= 34.0 ? 1.0 : 0.4,
      visible: true,
    },
    p10: {
      id: 'p10',
      team: 'gold',
      numberLabel: nums.p10,
      x: positions.p10.x,
      z: positions.p10.z,
      yaw: angleToward(positions.p10.x, positions.p10.z, 0, -18),
      highlight: t >= 29.0 ? 1.0 : 0.3,
      visible: true,
    },
    d1: {
      id: 'd1',
      team: 'charcoal',
      numberLabel: '',
      x: positions.d1.x,
      z: positions.d1.z,
      yaw: angleToward(positions.d1.x, positions.d1.z, ball.x, ball.z),
      highlight: 0,
      visible: true,
    },
    d2: {
      id: 'd2',
      team: 'charcoal',
      numberLabel: '',
      x: positions.d2.x,
      z: positions.d2.z,
      yaw: angleToward(positions.d2.x, positions.d2.z, ball.x, ball.z),
      highlight: tensionTetherOpacity,
      visible: true,
    },
    d3: {
      id: 'd3',
      team: 'charcoal',
      numberLabel: '',
      x: positions.d3.x,
      z: positions.d3.z,
      yaw: angleToward(positions.d3.x, positions.d3.z, positions.p2.x, positions.p2.z),
      highlight: 0,
      visible: true,
    },
    d4: {
      id: 'd4',
      team: 'charcoal',
      numberLabel: '',
      x: positions.d4.x,
      z: positions.d4.z,
      yaw: angleToward(positions.d4.x, positions.d4.z, positions.p8.x, positions.p8.z),
      highlight: 0,
      visible: true,
    },
    d5: hiddenDefender('d5'),
    d6: hiddenDefender('d6'),
    d7: hiddenDefender('d7'),
    d8: hiddenDefender('d8'),
  };

  const hud = getClassicHudCopy(t, episode);
  const optionCalloutOpacity =
    smoothRange(t, 0.5, 1.1) * (1 - smoothRange(t, 5.4, 6.4));

  return {
    timeSec,
    durationSec,
    choreography: 'classic-42s',
    chapters,
    episodeId: episode.id,
    episodeNumber: episode.episodeNumber,
    episodeTitle: episode.title,
    optionALabel: episode.optionALabel,
    optionBLabel: episode.optionBLabel,
    goldenRule: episode.goldenRule,
    goldenRuleSubLine: episode.goldenRuleSubLine,
    chapter,
    cameraPos: cam.pos,
    cameraLookAt: cam.look,
    cameraFov: cam.fov,
    cameraShake,
    tokens,
    ballPos: ball,
    fogOpacity,
    fogRevealRadius,
    visionConeIntensity,
    visionConeSpread,
    visionConeYaw,
    visionConeOriginId: 'p6',
    optionADashProgress,
    optionADashOpacity,
    openingOptionBPreviewOpacity,
    trapZoneIntensity,
    trapPulsePhase,
    trapCrossIntensity,
    rewindIntensity,
    glitchIntensity,
    baitHighlightIntensity,
    centralGhostGlow,
    tensionTetherProgress,
    tensionTetherOpacity,
    optionBBeamProgress,
    optionBBeamOpacity,
    passTo10Progress,
    passTo10Opacity,
    targetZone8Intensity,
    targetZone10Intensity,
    outroFade,
    defensiveBlockTetherOpacity: 0,
    magneticBeamProgress: 0,
    magneticBeamOpacity: 0,
    vacatedSpaceIntensity: 0,
    vacatedSpacePos: { x: 0, z: 0 },
    cr7HoldAuraIntensity: 0,
    decoyDashProgress: 0,
    decoyDashOpacity: 0,
    decoyStartPos: { x: 0, z: 0 },
    decoyEndPos: { x: 0, z: 0 },
    separationArrowProgress: 0,
    separationArrowOpacity: 0,
    separationStartPos: { x: 0, z: 0 },
    separationEndPos: { x: 0, z: 0 },
    gapBracketOpacity: 0,
    gapPointA: { x: 0, z: 0 },
    gapPointB: { x: 0, z: 0 },
    cr7GhostTrailOpacity: 0,
    floatingLabels: [],
    hudTitlePrimary: hud.primary,
    hudTitleAccent: hud.accent,
    hudSubCaption: hud.sub,
    showOptionCallouts: optionCalloutOpacity > 0.02,
    optionCalloutOpacity,
  };
}

function getMessiCr7HudCopy(timeSec: number): {
  primary: string;
  accent: string;
  sub: string;
} {
  if (timeSec < 4.5) {
    return {
      primary: 'يمشي... وينتظر الجاهز؟',
      accent: 'أذكى خدعة في الكرة',
      sub: 'سكون #10 خارج القوس وهدوء #7 داخل المنطقة',
    };
  }
  if (timeSec < 12.0) {
    return {
      primary: '1. ميسي:',
      accent: 'يمشي ويمسح الملعب',
      sub: 'يمشي ببطء 4 أمتار بعيداً عن الرقابة... فيتراخى المدافع',
    };
  }
  if (timeSec < 20.0) {
    return {
      primary: 'يسحب ثلاثة مدافعين...',
      accent: 'فيفتح المرمى',
      sub: 'لحظة استلامه تندفع 3 عناصر نحوه... ويُفتح الممر الذهبي خلفهم',
    };
  }
  if (timeSec < 23.0) {
    return {
      primary: '2. كريستيانو:',
      accent: 'العكس داخل المنطقة',
      sub: 'مراقبة لصيقة داخل الصندوق قبل لحظة التحول والخدعة',
    };
  }
  if (timeSec < 32.0) {
    return {
      primary: 'خطوة تسحب المدافع...',
      accent: 'ثم ارتداد للخلف',
      sub: 'اندفاع 4 أمتار للقائم القريب ثم ارتداد 3 أمتار يترك المدافع خلفه',
    };
  }
  if (timeSec < 38.0) {
    return {
      primary: 'لم تأتِ على الجاهز...',
      accent: 'هو من صنع الفراغ',
      sub: 'العرضية تهبط في المساحة التي صنعها قبل ثانيتين',
    };
  }
  if (timeSec < 41.0) {
    return {
      primary: 'يسحب الدفاع... أو يهرب منه',
      accent: 'معادلة صناعة المساحة',
      sub: 'ميسي يجذب التكتل إليه... وكريستيانو يفرّ من ظله',
    };
  }
  return {
    primary: 'الزاوية العمياء',
    accent: 'القاعدة الذهبية',
    sub: 'لا تراقب الكرة فقط... راقب المهاجم بدون كرة',
  };
}

/**
 * Evaluates the flagship 45.0s Episode: "خدعة السكون — ميسي وكريستيانو"
 */
function evaluateMessiCr7Frame(
  rawTimeSec: number,
  episode: EpisodeConfig
): BlindSpotFrameState {
  const durationSec = episode.durationSec || MESSI_CR7_DURATION_SEC;
  const timeSec = Math.max(0, Math.min(durationSec, rawTimeSec));
  const chapters =
    episode.chapters.length > 0 ? episode.chapters : MESSI_CR7_47S_CHAPTERS;
  const { chapter, canonicalSec: t } = mapTimeToChapterNormalizedSec(
    timeSec,
    chapters,
    MESSI_CR7_47S_CHAPTERS
  );
  const cam = sampleCamera(MESSI_CR7_CAMERA_KEYS, t);

  // 4 Gold Tokens (#6 flank passer/crosser, #10 Messi, #7 CR7, #11 space runner)
  // + 8 Charcoal Defenders (4-man front line d5,d1,d2,d6 + 4-man back line d7,d3[CB],d4,d8)
  const messiStart: Vec2XZ = { x: 0.4, z: -6.0 };
  const messiScanEnd: Vec2XZ = { x: -3.8, z: -6.6 }; // 4.24m lateral walk into open pocket

  const cr7Start: Vec2XZ = { x: -1.6, z: -12.6 };
  const cr7DecoyEnd: Vec2XZ = { x: 1.4, z: -15.4 }; // 4.10m sprint hard forward toward near post
  const cr7SepEnd: Vec2XZ = { x: -0.6, z: -13.1 }; // 3.05m snap backward toward penalty spot

  const p6Start: Vec2XZ = { x: 8.0, z: -6.5 };
  const p6Cross: Vec2XZ = { x: 8.6, z: -11.5 };

  const p11Start: Vec2XZ = { x: -7.4, z: -8.5 };
  const p11SpaceEnd: Vec2XZ = { x: -3.8, z: -13.2 }; // darts into left half-space vacated corridor (3.2m clear of #7)

  const d5Base: Vec2XZ = { x: -5.6, z: -11.0 };
  const d5Mag: Vec2XZ = { x: -5.0, z: -6.55 }; // 4.49m magnetic surge toward #10

  const d1Base: Vec2XZ = { x: -1.8, z: -11.0 };
  const d1Mag: Vec2XZ = { x: -2.7, z: -6.6 }; // 4.49m magnetic surge toward #10

  const d2Base: Vec2XZ = { x: 1.0, z: -9.8 };
  const d2Relax: Vec2XZ = { x: 3.1, z: -9.2 }; // 2.18m step toward ball leaving #10 free
  const d2Mag: Vec2XZ = { x: -1.6, z: -7.8 }; // 4.90m magnetic surge toward #10

  const d6Base: Vec2XZ = { x: 4.4, z: -10.8 };
  const d7Base: Vec2XZ = { x: -6.2, z: -14.8 };
  const cbStart: Vec2XZ = { x: -2.4, z: -13.2 };
  const cbChaseAtBrake: Vec2XZ = { x: 0.5, z: -15.6 };
  const cbOvershootEnd: Vec2XZ = { x: 1.4, z: -17.4 }; // 2.01m momentum overshoot toward goal line
  const d4Base: Vec2XZ = { x: 2.0, z: -14.2 };
  const d8Base: Vec2XZ = { x: 5.2, z: -14.0 };

  let p6x = p6Start.x;
  let p6z = p6Start.z;
  let p2x = messiStart.x;
  let p2z = messiStart.z;
  let p8x = cr7Start.x;
  let p8z = cr7Start.z;
  let p10x = p11Start.x;
  let p10z = p11Start.z;

  let d1x = d1Base.x;
  let d1z = d1Base.z;
  let d2x = d2Base.x;
  let d2z = d2Base.z;
  let d3x = cbStart.x;
  let d3z = cbStart.z;
  const d4x = d4Base.x;
  const d4z = d4Base.z;
  let d5x = d5Base.x;
  let d5z = d5Base.z;
  const d6x = d6Base.x;
  const d6z = d6Base.z;
  const d7x = d7Base.x;
  const d7z = d7Base.z;
  const d8x = d8Base.x;
  const d8z = d8Base.z;

  // Ch 2 (4.5-12.0s): #10 walks slowly 4m laterally into open pocket; nearest defender d2 relaxes 2m toward ball
  if (t >= 4.7) {
    const walkT = smoothRange(t, 4.7, 11.4);
    p2x = lerp(messiStart.x, messiScanEnd.x, walkT);
    p2z = lerp(messiStart.z, messiScanEnd.z, walkT);
  }
  if (t >= 5.5 && t < 13.5) {
    const relaxT = smoothRange(t, 5.5, 11.4);
    d2x = lerp(d2Base.x, d2Relax.x, relaxT);
    d2z = lerp(d2Base.z, d2Relax.z, relaxT);
  } else if (t >= 13.5) {
    // Ch 3 (13.5-16.5s): EXACT instant #10 receives ball, 3 defenders break line & sprint 4.5m toward #10
    const magT = smoothRange(t, 13.5, 16.5);
    d5x = lerp(d5Base.x, d5Mag.x, magT);
    d5z = lerp(d5Base.z, d5Mag.z, magT);
    d1x = lerp(d1Base.x, d1Mag.x, magT);
    d1z = lerp(d1Base.z, d1Mag.z, magT);
    d2x = lerp(d2Relax.x, d2Mag.x, magT);
    d2z = lerp(d2Relax.z, d2Mag.z, magT);
  }

  // Ch 3 (16.5-20.0s): #11 sprints into huge vacated golden corridor behind the 3 defenders
  if (t >= 16.2) {
    const run11T = smoothRange(t, 16.2, 19.8);
    p10x = lerp(p11Start.x, p11SpaceEnd.x, run11T);
    p10z = lerp(p11Start.z, p11SpaceEnd.z, run11T);
  }

  // #6 smoothly advances to right wing crossing position during Ch 4 (19.5-22.8s)
  if (t >= 19.5) {
    const wingT = smoothRange(t, 19.5, 22.8);
    p6x = lerp(p6Start.x, p6Cross.x, wingT);
    p6z = lerp(p6Start.z, p6Cross.z, wingT);
  }

  // Ch 5 (23.0-32.0s): CR7 & CB Double Movement
  // 23.0-26.0s: #7 sprints hard 4m forward toward near post along dashed gold arrow; CB sprints alongside
  // 26.0-29.5s: #7 abruptly brakes and snaps 3m backward toward penalty spot along solid luminous arrow
  // 26.0-27.3s: CB momentum carries him 2m too far forward toward goal line
  if (t >= 23.0 && t <= 26.0) {
    const decoyT = smoothRange(t, 23.0, 26.0);
    p8x = lerp(cr7Start.x, cr7DecoyEnd.x, decoyT);
    p8z = lerp(cr7Start.z, cr7DecoyEnd.z, decoyT);
    const chaseT = smoothRange(t, 23.15, 26.0);
    d3x = lerp(cbStart.x, cbChaseAtBrake.x, chaseT);
    d3z = lerp(cbStart.z, cbChaseAtBrake.z, chaseT);
  } else if (t > 26.0) {
    const sepT = smoothRange(t, 26.0, 29.5);
    p8x = lerp(cr7DecoyEnd.x, cr7SepEnd.x, sepT);
    p8z = lerp(cr7DecoyEnd.z, cr7SepEnd.z, sepT);

    // CB forward momentum continues 2m past #7's brake point toward goal line
    const overshootT = easeOutCubic((t - 26.0) / 1.3);
    d3x = lerp(cbChaseAtBrake.x, cbOvershootEnd.x, overshootT);
    d3z = lerp(cbChaseAtBrake.z, cbOvershootEnd.z, overshootT);
  }

  // Ball Choreography across normalized chapters:
  // Ch 1-2: held by #6 on right flank
  // Ch 3 (0.0-0.19): crisp ground pass #6 -> #10
  // Ch 3 (0.19-0.60): at #10's feet as 3 defenders sprint 4.5m toward him
  // Ch 3 (0.60-1.0): sharp golden laser through-ball #10 -> #11 into vacated corridor toward goal
  // Ch 4-5: ball positioned with #6 on right wing ready to cross
  // Ch 6 (0.03-0.73): high curved 3D golden cross #6 -> unmarked #7
  let bx = p6x - 0.85;
  let bz = p6z - 0.25;
  let by = 0.24;

  if (t >= 12.0 && t < 13.5) {
    const passT = smoothRange(t, 12.0, 13.5);
    bx = lerp(p6Start.x - 0.85, messiScanEnd.x + 0.85, passT);
    bz = lerp(p6Start.z - 0.25, messiScanEnd.z - 0.35, passT);
    by = 0.24 + Math.sin(passT * Math.PI) * 0.14;
  } else if (t >= 13.5 && t < 16.8) {
    bx = p2x + 0.85;
    bz = p2z - 0.35;
    by = 0.24;
  } else if (t >= 16.8 && t < 20.0) {
    const throughT = smoothRange(t, 16.8, 19.5);
    bx = lerp(messiScanEnd.x + 0.55, p11SpaceEnd.x + 0.35, throughT);
    bz = lerp(messiScanEnd.z - 0.45, p11SpaceEnd.z - 0.35, throughT);
    by = 0.24 + Math.sin(throughT * Math.PI) * 0.12;
  } else if (t >= 20.0 && t < 22.8) {
    const resetWingT = smoothRange(t, 20.0, 22.8);
    bx = lerp(p11SpaceEnd.x + 0.35, p6Cross.x - 0.85, resetWingT);
    bz = lerp(p11SpaceEnd.z - 0.35, p6Cross.z - 0.2, resetWingT);
    by = 0.24;
  } else if (t >= 32.2 && t < 36.4) {
    const crossT = smoothRange(t, 32.2, 36.2);
    const curvePt = evalQuadBezierXZ(
      p6Cross.x - 0.85,
      p6Cross.z - 0.2,
      episode.solutionTargets.optionBControl.x,
      episode.solutionTargets.optionBControl.z,
      cr7SepEnd.x + 0.85,
      cr7SepEnd.z + 0.15,
      crossT
    );
    bx = curvePt.x;
    bz = curvePt.z;
    by = 0.24 + Math.sin(crossT * Math.PI) * 2.45;
  } else if (t >= 36.4) {
    bx = cr7SepEnd.x + 0.85;
    bz = cr7SepEnd.z + 0.15;
    by = 0.24;
  }

  // Spotlight & Token Highlights across 7 chapters:
  // Ch 1 (0.0-4.5s): Spotlight alternates onto #10 (0-2s) then #7 (2-4.5s)
  let p2Highlight = 0.35;
  let p8Highlight = 0.35;
  let p10Highlight = 0.35;
  if (t < 2.0) {
    p2Highlight = 1.0;
    p8Highlight = 0.22;
  } else if (t < 4.5) {
    p2Highlight = 0.22;
    p8Highlight = 1.0;
  } else if (t >= 4.5 && t < 20.0) {
    p2Highlight = 1.0;
    p10Highlight = t >= 16.5 ? 1.0 : 0.35;
  } else if (t >= 20.0 && t < 38.0) {
    p8Highlight = 1.0;
  } else {
    p2Highlight = 1.0;
    p8Highlight = 1.0;
    p10Highlight = 0.9;
  }

  // Defensive line tether (visible subtly in Ch 1-2 to highlight the 4-man line ahead of #10)
  const defensiveBlockTetherOpacity =
    smoothRange(t, 4.5, 5.2) * (1 - smoothRange(t, 11.4, 12.2));

  // Ch 2 (4.5-12.0s): Golden scanning radar arc sweeping left-to-right from #10
  const scanOpen = smoothRange(t, 5.0, 5.9);
  const scanClose = smoothRange(t, 11.4, 12.1);
  const visionConeIntensity = clamp01(scanOpen * (1 - scanClose));
  const scanSweep = smoothRange(t, 5.4, 11.4);
  const visionConeYaw = Math.PI + lerp(-0.68, 0.58, scanSweep);
  const visionConeSpread = 0.82;

  // Ch 3 (13.5-20.0s) & Ch 7 overview (38-41s) & outro watermark (41-45s):
  // 3 glowing golden magnetic tether beams pulling d5, d1, d2 into #10
  const magneticCh3 = smoothRange(t, 13.5, 14.1) * (1 - smoothRange(t, 19.7, 20.3));
  const magneticCh7 = smoothRange(t, 38.0, 38.7) * (1 - smoothRange(t, 41.0, 42.3));
  const outroWatermark = smoothRange(t, 41.0, 42.3) * 0.26;
  const magneticBeamOpacity = Math.max(magneticCh3, magneticCh7, outroWatermark);
  const magneticBeamProgress =
    t < 35.0 ? smoothRange(t, 13.5, 15.0) : 1.0;

  // Massive glowing golden corridor in the vacated space behind the 3 defenders (16.5-20.0s)
  const vacatedSpaceIntensity = Math.max(
    smoothRange(t, 16.4, 17.2) * (1 - smoothRange(t, 19.7, 20.3)),
    smoothRange(t, 38.1, 38.8) * (1 - smoothRange(t, 40.8, 41.8))
  );
  const vacatedSpacePos: Vec2XZ = { x: -3.2, z: -11.4 };

  // Sharp golden laser through-ball (#10 -> #11 toward goal)
  const passTo10Progress =
    t < 35.0 ? smoothRange(t, 16.8, 19.3) : 1.0;
  const passTo10Opacity = Math.max(
    smoothRange(t, 16.7, 17.1) * (1 - smoothRange(t, 19.7, 20.3)),
    smoothRange(t, 38.2, 38.9) * (1 - smoothRange(t, 40.9, 42.1))
  );

  // Ch 4 (20.0-23.0s): Brief glowing lock-on ring around #7 and CB
  const cr7HoldAuraIntensity =
    smoothRange(t, 20.0, 20.4) * (1 - smoothRange(t, 22.6, 23.2));

  // Ch 5 (23.0-32.0s): Decoy sprint dashed gold arrow (23.0-26.0s), solid luminous arrow (26.0-29.5s), 3m bracket (29.5-32.0s)
  const decoyDashProgress = smoothRange(t, 23.0, 25.9);
  const decoyDashOpacity =
    smoothRange(t, 23.0, 23.5) * (1 - smoothRange(t, 31.6, 32.3));

  const separationArrowProgress =
    t < 36.0 ? smoothRange(t, 26.0, 29.2) : 1.0;
  const separationArrowOpacity = Math.max(
    smoothRange(t, 26.0, 26.5) * (1 - smoothRange(t, 37.6, 38.2)),
    smoothRange(t, 38.0, 38.7) * (1 - smoothRange(t, 41.0, 42.3)),
    outroWatermark
  );

  const gapBracketOpacity =
    smoothRange(t, 29.4, 29.9) * (1 - smoothRange(t, 31.8, 32.4));

  // Ch 6 (32.0-38.0s): High curved 3D golden cross (#6 -> #7) + finish circle + faint dotted ghost trail
  const optionBBeamProgress = smoothRange(t, 32.2, 36.0);
  const optionBBeamOpacity =
    smoothRange(t, 32.0, 32.6) * (1 - smoothRange(t, 37.6, 38.3));

  const targetZone8Intensity = Math.max(
    smoothRange(t, 32.4, 33.4) * (1 - smoothRange(t, 37.6, 38.3)),
    smoothRange(t, 38.2, 38.9) * (1 - smoothRange(t, 40.9, 42.0))
  );

  const cr7GhostTrailOpacity = Math.max(
    smoothRange(t, 32.0, 32.8) * (1 - smoothRange(t, 37.6, 38.3)),
    smoothRange(t, 38.0, 38.8) * (1 - smoothRange(t, 41.0, 42.3)),
    outroWatermark
  );

  const outroFade = smoothRange(t, 41.0, 42.3);

  // Floating Arabic Pitch Labels (zero dark pill boxes, positioned clear of token faces)
  const floatingLabels: FloatingWorldLabel[] = [];
  if (t >= 5.2 && t <= 11.8) {
    const op = smoothRange(t, 5.2, 5.9) * (1 - smoothRange(t, 11.2, 11.8));
    floatingLabels.push({
      id: 'scan-label',
      text: 'مسح الملعب',
      worldPos: { x: p2x - 0.6, y: 0.75, z: p2z - 3.3 },
      opacity: op,
      tone: 'gold',
    });
  }
  if (t >= 23.2 && t <= 26.0) {
    const op = smoothRange(t, 23.2, 23.7) * (1 - smoothRange(t, 25.5, 26.0));
    floatingLabels.push({
      id: 'decoy-label',
      text: 'خدعة للأمام',
      worldPos: { x: 2.6, y: 0.4, z: -14.8 },
      opacity: op,
      tone: 'gold',
    });
  }
  if (t >= 26.2 && t <= 29.6) {
    const op = smoothRange(t, 26.2, 26.7) * (1 - smoothRange(t, 29.1, 29.6));
    floatingLabels.push({
      id: 'separation-label',
      text: 'انفصال 3 أمتار',
      worldPos: { x: -2.8, y: 0.35, z: -11.4 },
      opacity: op,
      tone: 'white',
    });
  }
  if (gapBracketOpacity > 0.05) {
    floatingLabels.push({
      id: 'gap-3m',
      text: '3m',
      worldPos: {
        x: (cr7SepEnd.x + cbOvershootEnd.x) * 0.5 + 1.85,
        y: 0.35,
        z: (cr7SepEnd.z + cbOvershootEnd.z) * 0.5,
      },
      opacity: gapBracketOpacity,
      tone: 'gold',
    });
  }
  if (t >= 38.1 && t <= 40.9) {
    const op = smoothRange(t, 38.1, 38.7) * (1 - smoothRange(t, 40.4, 40.9));
    floatingLabels.push(
      {
        id: 'dual-messi',
        text: 'يسحب الدفاع',
        worldPos: { x: p2x - 0.2, y: 0.4, z: p2z + 2.3 },
        opacity: op,
        tone: 'gold',
      },
      {
        id: 'dual-cr7',
        text: 'يهرب من الدفاع',
        worldPos: { x: p8x - 1.1, y: 0.4, z: p8z + 2.1 },
        opacity: op,
        tone: 'white',
      }
    );
  }

  const nums = episode.tokenNumbers;
  const tokens: Record<TokenPose['id'], TokenPose> = {
    p6: {
      id: 'p6',
      team: 'gold',
      numberLabel: nums.p6,
      x: p6x,
      z: p6z,
      yaw: t < 19.5 ? angleToward(p6x, p6z, p2x, p2z) : angleToward(p6x, p6z, p8x, p8z),
      highlight: (t >= 11.5 && t <= 13.6) || (t >= 32.0 && t <= 36.2) ? 1.0 : 0.42,
      visible: true,
    },
    p2: {
      id: 'p2',
      team: 'gold',
      numberLabel: nums.p2,
      x: p2x,
      z: p2z,
      yaw: t >= 4.5 && t < 12.0 ? visionConeYaw : angleToward(p2x, p2z, p10x, p10z),
      highlight: p2Highlight,
      visible: true,
    },
    p8: {
      id: 'p8',
      team: 'gold',
      numberLabel: nums.p8,
      x: p8x,
      z: p8z,
      yaw:
        t >= 23.0 && t <= 26.0
          ? angleToward(cr7Start.x, cr7Start.z, cr7DecoyEnd.x, cr7DecoyEnd.z)
          : angleToward(p8x, p8z, p6x, p6z),
      highlight: p8Highlight,
      visible: true,
    },
    p10: {
      id: 'p10',
      team: 'gold',
      numberLabel: nums.p10,
      x: p10x,
      z: p10z,
      yaw: angleToward(p10x, p10z, p11SpaceEnd.x, p11SpaceEnd.z),
      highlight: p10Highlight,
      visible: true,
    },
    d1: {
      id: 'd1',
      team: 'charcoal',
      numberLabel: '',
      x: d1x,
      z: d1z,
      yaw: angleToward(d1x, d1z, p2x, p2z),
      highlight: magneticBeamOpacity > 0.2 ? 0.65 : 0,
      visible: true,
    },
    d2: {
      id: 'd2',
      team: 'charcoal',
      numberLabel: '',
      x: d2x,
      z: d2z,
      yaw: angleToward(d2x, d2z, bx, bz),
      highlight: magneticBeamOpacity > 0.2 ? 0.65 : 0,
      visible: true,
    },
    d3: {
      id: 'd3',
      team: 'charcoal',
      numberLabel: '',
      x: d3x,
      z: d3z,
      yaw: angleToward(d3x, d3z, p8x, p8z),
      highlight: cr7HoldAuraIntensity,
      visible: true,
    },
    d4: {
      id: 'd4',
      team: 'charcoal',
      numberLabel: '',
      x: d4x,
      z: d4z,
      yaw: angleToward(d4x, d4z, bx, bz),
      highlight: 0,
      visible: true,
    },
    d5: {
      id: 'd5',
      team: 'charcoal',
      numberLabel: '',
      x: d5x,
      z: d5z,
      yaw: angleToward(d5x, d5z, p2x, p2z),
      highlight: magneticBeamOpacity > 0.2 ? 0.65 : 0,
      visible: true,
    },
    d6: {
      id: 'd6',
      team: 'charcoal',
      numberLabel: '',
      x: d6x,
      z: d6z,
      yaw: angleToward(d6x, d6z, p6x, p6z),
      highlight: 0,
      visible: true,
    },
    d7: {
      id: 'd7',
      team: 'charcoal',
      numberLabel: '',
      x: d7x,
      z: d7z,
      yaw: angleToward(d7x, d7z, p10x, p10z),
      highlight: 0,
      visible: true,
    },
    d8: {
      id: 'd8',
      team: 'charcoal',
      numberLabel: '',
      x: d8x,
      z: d8z,
      yaw: angleToward(d8x, d8z, p6x, p6z),
      highlight: 0,
      visible: true,
    },
  };

  const hud = getMessiCr7HudCopy(t);

  return {
    timeSec,
    durationSec,
    choreography: 'messi-cr7-47s',
    chapters,
    episodeId: episode.id,
    episodeNumber: episode.episodeNumber,
    episodeTitle: episode.title,
    optionALabel: episode.optionALabel,
    optionBLabel: episode.optionBLabel,
    goldenRule: episode.goldenRule,
    goldenRuleSubLine: episode.goldenRuleSubLine,
    chapter,
    cameraPos: cam.pos,
    cameraLookAt: cam.look,
    cameraFov: cam.fov,
    cameraShake: 0,
    tokens,
    ballPos: { x: bx, y: by, z: bz },
    fogOpacity: 0,
    fogRevealRadius: 48.0,
    visionConeIntensity,
    visionConeSpread,
    visionConeYaw,
    visionConeOriginId: 'p2',
    optionADashProgress: 0,
    optionADashOpacity: 0,
    openingOptionBPreviewOpacity: 0,
    trapZoneIntensity: 0,
    trapPulsePhase: 0,
    trapCrossIntensity: 0,
    rewindIntensity: 0,
    glitchIntensity: 0,
    baitHighlightIntensity: 0,
    centralGhostGlow: 0,
    tensionTetherProgress: 0,
    tensionTetherOpacity: 0,
    optionBBeamProgress,
    optionBBeamOpacity,
    passTo10Progress,
    passTo10Opacity,
    targetZone8Intensity,
    targetZone10Intensity: vacatedSpaceIntensity,
    outroFade,
    defensiveBlockTetherOpacity,
    magneticBeamProgress,
    magneticBeamOpacity,
    vacatedSpaceIntensity,
    vacatedSpacePos,
    cr7HoldAuraIntensity,
    decoyDashProgress,
    decoyDashOpacity,
    decoyStartPos: cr7Start,
    decoyEndPos: cr7DecoyEnd,
    separationArrowProgress,
    separationArrowOpacity,
    separationStartPos: cr7DecoyEnd,
    separationEndPos: cr7SepEnd,
    gapBracketOpacity,
    gapPointA: cr7SepEnd,
    gapPointB: cbOvershootEnd,
    cr7GhostTrailOpacity,
    floatingLabels,
    hudTitlePrimary: hud.primary,
    hudTitleAccent: hud.accent,
    hudSubCaption: hud.sub,
    showOptionCallouts: false,
    optionCalloutOpacity: 0,
  };
}

export function evaluateBlindSpotFrame(
  rawTimeSec: number,
  episode: EpisodeConfig = EPISODE_01
): BlindSpotFrameState {
  if (episode.choreography === 'messi-cr7-47s') {
    return evaluateMessiCr7Frame(rawTimeSec, episode);
  }
  return evaluateClassic42Frame(rawTimeSec, episode);
}
