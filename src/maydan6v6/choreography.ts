import {
  BeatEndsTuple,
  DEFAULT_BEAT_ENDS,
  KineticCaptionChunk,
  SCENE_META,
  SceneIndex,
  SceneSchedule,
  getTotalDuration,
  resolveActiveCaptionChunk,
  resolveSceneWindow,
} from './beats';
import { Camera3D } from './camera3d';

export type OurRole = 'GK' | 'LCB' | 'RCB' | 'CM' | 'LW' | 'RW' | 'ST';

export interface Coord {
  x: number; // 0..1 left -> right
  y: number; // 0..1 top (opponent goal) -> bottom (our goal)
}

export interface Coord3D extends Coord {
  z: number; // Height above grass in world units (0 = on turf)
}

export interface TokenVisual {
  id: string;
  team: 'gold' | 'opponent';
  label: string;
  x: number;
  y: number;
  /** For opponents: 0 = Matte Slate #64748B, 1 = Danger Red #EF4444 */
  dangerLevel: number;
  /** Soft golden spotlight halo underneath token (0..1) */
  goldHalo: number;
  /** Pulsing crimson warning ring around token (0..1) */
  dangerRing: number;
  /** Directional facing angle in radians on turf for directional ring accent */
  facingRad: number;
  /** Subtle animated sprint trail behind fast-moving runners (LW, RW, ST) */
  trail: Coord[];
  opacity: number;
  /** Optional short Arabic role label rendered cleanly above the 3D token (5v5 sleek style) */
  aboveLabel?: string;
  /** Optional sleek hollow matte dark fill (#14161B / #181A20) with crisp thin rim (5v5 only) */
  hollowStyle?: boolean;
  /** Optional subtle emerald balance/coverage halo (0..1) */
  emeraldHalo?: number;
  /** Optional solid matte metallic slate-gray/silver 3D puck shading for 5v5 opponents */
  metallicSlate?: boolean;
  /** Optional 3D geometric silhouette ('hex-prism' for sleek non-living hexagonal prisms) */
  geometricShape?: 'cylinder' | 'hex-prism';
  /** Optional matte white/silver geometric opponent styling with high-contrast dark jersey number */
  whiteSilverStyle?: boolean;
  /** Optional crisp geometric directional pointer outside the perimeter showing orientation/attention */
  showDirectionPointer?: boolean;
  directionPointerColor?: 'gold' | 'white' | 'red';
}

export interface BallVisual {
  x: number;
  y: number;
  z: number; // True 3D height above turf
  scale: number;
  opacity: number;
  isShot: boolean;
  trail: Coord3D[];
  /** Optional 3D trail color override ('emerald' for lofted green switch pass) */
  trailColor?: 'gold' | 'emerald' | 'white';
}

export interface DashedLineVisual {
  from: Coord;
  to: Coord;
  color: 'red' | 'gold' | 'emerald' | 'gray';
  dashed: boolean;
  width: number;
  opacity: number;
  progress: number;
}

export interface PolygonOverlay {
  points: Coord[];
  fill: string;
  stroke: string;
  opacity: number;
  progress?: number;
}

export interface CorridorZone {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  opacity: number;
}

export interface CurvedArrowVisual {
  points: Coord[];
  color: 'gold' | 'red' | 'emerald' | 'white' | 'blue';
  progress: number;
  opacity: number;
  dashed: boolean;
}

export interface PassPreviewArcVisual {
  points: Coord[]; // 2 (linear) or 3 (quadratic Bezier)
  color: 'gold' | 'emerald' | 'red';
  opacity: number;
  pulsePhase: number; // 0..1 traveling pulse along preview arc
}

export interface TurfBadgeVisual {
  x: number;
  y: number;
  z: number;
  text: string;
  tone: 'red' | 'gold' | 'emerald';
  pulse: number; // 0..1
  opacity: number;
}

export interface VisionConeVisual {
  x: number;
  y: number;
  facingRad: number;
  spreadRad: number;
  range: number;
  color: 'gold' | 'red' | 'emerald' | 'white';
  opacity: number;
  /** Optional crisp geometric boundary rays outlining the attention sector */
  strokeBorder?: boolean;
}

export interface TurfZoneBoxVisual {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  tone: 'red' | 'emerald' | 'gold';
  label?: string;
  pulse: number; // 0..1
  opacity: number;
  progress?: number;
}

export interface SaveCardVisual {
  opacity: number;
  dimStrength: number;
  title: string;
  headline?: string;
  items: string[];
  compactPills?: string[];
  placement?: 'center' | 'upper-glass' | 'upper-rule-banner' | 'lower-rule-banner' | 'center-minimal';
  ruleLines?: Array<{ text: string; tone: 'gold' | 'emerald' }>;
}

export interface FollowCardVisual {
  opacity: number;
  handle: string;
  channelBadgeLetter: string;
  isEnglish?: boolean;
  /** 0..1 animation progress across the final 4 seconds (cursor glide -> click ripple -> glowing gold Followed ✓) */
  animProgress: number;
}

export interface ShieldArcVisual {
  x: number;
  y: number;
  facingRad: number;
  radius: number;
  opacity: number;
  color?: 'gold' | 'emerald';
}

export interface PlayerCardFrameOverlay {
  mode: 'play_like' | 'style_vs_style' | 'small_sided' | 'micro_weapon';
  /** 0 = centered intro card (0:00-0:03), 1 = sleek top-corner badge (0:03+) */
  morphT: number;
  opacity: number;
  playerId: string;
  playerName: string;
  positionCode: string;
  jerseyNumber: number;
  subtitle: string;
  minimalBroadcastIntro?: boolean;
  comparePlayerId?: string;
  comparePlayerName?: string;
  compareJerseyNumber?: number;
  compareSubtitle?: string;
}

export interface BrandRenderPalette {
  studioBg?: string;
  stripeEven?: string;
  stripeOdd?: string;
  lineColor?: string;
  accentGold?: string;
  opponentSlate?: string;
  watermarkHandle?: string;
  watermarkOpacity?: number;
}

export interface MatchCutOverlayState {
  imageDataUrl: string;
  opacity: number;
  badgeText?: string;
}

export interface BroadcastHudState {
  sceneTag: string;
  headline: string;
  badgeType: 'x' | 'check' | 'vs';
  slideProgress: number; // 0..1
  topLeftBrand?: string;
}

export interface DualCutoutOverlayState {
  active: boolean;
  rightProgress: number; // 0..1
  leftProgress: number; // 0..1
  vsSnapProgress: number; // 0..1
  exitProgress?: number; // 0..1
  simultaneous?: boolean;
  rightLabel?: string;
  leftLabel?: string;
}

export interface MaydanFrameState {
  timeSec: number;
  totalDurationSec: number;
  progress01: number; // 0..1 smooth top edge completion bar
  sceneIndex: SceneIndex;
  localProgress: number;
  topCallout: string;
  topCalloutTone: 'gold' | 'red' | 'emerald' | 'white';
  topCalloutPopScale: number; // punch-in pop scale (~1.0 steady, 0.88..1.08 on switch)
  subtitleText: string;
  activeCaptionChunk: KineticCaptionChunk | null;
  /** Optional canvas text direction override ('rtl' default for Arabic, 'ltr' for English reels) */
  textDirection?: 'rtl' | 'ltr';
  showGrass231Watermark: number; // 0..1 opacity
  /** Full 3D perspective broadcast camera parameters */
  camera: Camera3D;
  /** Compatibility mirrors of camera zoom & focus */
  cameraZoom: number;
  cameraFocus: Coord;
  freezeFrameStrength: number; // 0..1 subtle contrast/vignette during Scene 2 freeze
  rewindEffectStrength: number; // 0..1 subtle visual rewind streaks during 11.0-11.6s
  goalFlashOpacity: number; // 0..1 clean flash on 24.8s shot into top net
  netRippleStrength: number; // 0..1 animated top-goal net ripple on Scene 4 score
  /** Scene 5 glowing 3D semi-transparent vertical energy wall/barrier */
  energyWallStrength: number;
  energyWallPoints: Coord[];
  /** Scene 6 vertical 3D golden spotlight cones rising from LW & RW */
  spotlightConeStrength: number;
  passPreviews: PassPreviewArcVisual[];
  turfBadges: TurfBadgeVisual[];
  tokens: TokenVisual[];
  ball: BallVisual;
  lines: DashedLineVisual[];
  polygons: PolygonOverlay[];
  corridor: CorridorZone | null;
  arrows: CurvedArrowVisual[];
  /** Optional preset-specific broadcast pitch styling & tactical elements */
  presetPitchType?: '7v7' | '5v5' | '8v8';
  grassWatermarkText?: string;
  /** 'formation' (default large translucent formation label) or 'center-circle-brand' (anti-theft MAYDAN inside center circle) */
  grassWatermarkStyle?: 'formation' | 'center-circle-brand';
  opponentColorHex?: string;
  visionCones?: VisionConeVisual[];
  zoneBoxes?: TurfZoneBoxVisual[];
  shieldArc?: ShieldArcVisual | null;
  energyWallColor?: 'emerald-gold' | 'red';
  netRippleBottomStrength?: number;
  debatePillText?: string | null;
  saveCard?: SaveCardVisual | null;
  /** Animated black & gold channel follow card with cursor click ripple (final 4 seconds) */
  followCard?: FollowCardVisual | null;
  /** Optional pitch surface theme ('obsidian' default for 7v7/5v5, 'tactical-turf' dark realistic green for Reel 001) */
  pitchTheme?: 'obsidian' | 'tactical-turf';
  /** Optional realistic 3D football pentagon panel rendering */
  realisticSoccerBall?: boolean;
  /** Optional watermark override (text & 0..1 opacity so Reel 001 displays small MAYDAN only at the end) */
  watermarkText?: string;
  watermarkOpacity?: number;
  /** Optional Reels raised bottom safe zone flag */
  reelsSafeBottom?: boolean;
  /** Optional subtle corner series badge (e.g. '01 / 11') inside top-left safe zone */
  seriesBadgeText?: string | null;
  /** Optional Star Blueprint Obsidian & Gold Player Card / top-corner badge overlay */
  playerCardOverlay?: PlayerCardFrameOverlay | null;
  /** Enables lightweight broadcast polish (obsidian caption pill + outer studio vignette) */
  cinematicBroadcastPolish?: boolean;
  /** Optional White-Label Brand Pack colors & watermark */
  brandPalette?: BrandRenderPalette;
  /** Optional real-match freeze photo cross-dissolving into 3D tactical pitch */
  matchCutOverlay?: MatchCutOverlayState | null;
  /** Optional rich visual overlay effects for FC_AR_VIRAL_3ROLES_V1 */
  viralOverlay?: ViralOverlayState;
  /** Optional Broadcast HUD overlay (Top brand/tag + Glassmorphism alert card) */
  broadcastHud?: BroadcastHudState | null;
  /** Optional Staggered Dual VS / Single player PNG cutout overlay */
  dualCutoutOverlay?: DualCutoutOverlayState | null;
  /** Enables edge-to-edge 3D stadium + broadcast perspective framing */
  stadiumFullBleed?: boolean;
}

export interface ViralExcuseLine {
  text: string;
  appearProgress: number; // 0..1
  strikeProgress: number; // 0..1 red strikethrough sweep
}

export interface ViralOverlayState {
  flashColor?: 'red' | 'green';
  flashOpacity?: number;
  rgbGlitchStrength?: number;
  motionBlurStrength?: number;
  desaturateBlueShift?: number; // 0..1 cool rewind grading
  rewindTimecode?: string;
  emptyGoalArrow?: { from: Coord; to: Coord; opacity: number };
  kineticHeadline?: {
    text: string;
    tone: 'white-red-shadow' | 'gold' | 'red' | 'emerald' | 'white';
    animation: 'pop' | 'slide_up' | 'typewriter';
    animProgress: number; // 0..1
    microShake?: number;
    yRatio?: number;
  };
  excuseLines?: ViralExcuseLine[];
  persistentBadges?: {
    topLeft?: string;
    topRight?: string;
  };
  ctaStack?: {
    opacity: number;
    mainText: string;
    subText: string;
  };
  /** Optional glowing red X warning projected onto a forbidden 3D passing lane */
  forbiddenPassX?: {
    x: number;
    y: number;
    size?: number;
    opacity: number;
    progress?: number;
  };
  /** Optional multiple glowing red X warnings projected onto blocked passing lanes */
  forbiddenPassXs?: Array<{
    x: number;
    y: number;
    size?: number;
    opacity: number;
    progress?: number;
  }>;
  /** Optional crisp secondary sub-banner badge directly under the headline */
  subBanner?: {
    text: string;
    tone?: 'emerald' | 'gold' | 'red';
    opacity: number;
  };
  /** Optional subtle golden frame border (#FFD60A) for Scene 5 loop hold */
  goldFrameOpacity?: number;
}

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function subProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function mixCoord(a: Coord, b: Coord, t: number): Coord {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function quadBezierCoord(p0: Coord, p1: Coord, p2: Coord, t: number): Coord {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

/**
 * Generates a realistic 3D ball pass height with a primary flight arc + subtle turf bounce.
 */
function passHeightZ(leg: number, peakZ = 0.036): number {
  const u = clamp01(leg);
  if (u < 0.72) {
    const a = u / 0.72;
    return Math.sin(a * Math.PI) * peakZ;
  }
  // Subtle crisp ground bounce on arrival
  const b = (u - 0.72) / 0.28;
  return Math.sin(b * Math.PI) * (peakZ * 0.28);
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 6,
  stepDelta = 0.045
): Coord3D[] {
  if (leg <= 0.03 || leg >= 0.99) return [];
  const trail: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    const back = Math.max(0, leg - i * stepDelta);
    trail.push(evalPt(back));
  }
  return trail;
}

function buildPlayerSprintTrail(from: Coord, to: Coord, moveP: number, easeFn = easeInOutCubic): Coord[] {
  if (moveP <= 0.04 || moveP >= 0.98) return [];
  const trail: Coord[] = [];
  for (let i = 1; i <= 5; i++) {
    const back = Math.max(0, moveP - i * 0.055);
    trail.push(mixCoord(from, to, easeFn(back)));
  }
  return trail;
}

const OUR_ROLES: OurRole[] = ['GK', 'LCB', 'RCB', 'CM', 'LW', 'RW', 'ST'];

// Rigid flat lines (Scene 2 exact specification)
const RIGID_OUR: Record<OurRole, Coord> = {
  GK: { x: 0.5, y: 0.93 },
  LCB: { x: 0.35, y: 0.76 },
  RCB: { x: 0.65, y: 0.76 },
  LW: { x: 0.2, y: 0.5 },
  CM: { x: 0.5, y: 0.5 },
  RW: { x: 0.8, y: 0.5 },
  ST: { x: 0.5, y: 0.24 },
};

// Living attacking 2-3-1 shape (Scene 3 exact specification)
const ATTACK_OUR: Record<OurRole, Coord> = {
  GK: { x: 0.5, y: 0.92 },
  LCB: { x: 0.33, y: 0.74 },
  RCB: { x: 0.67, y: 0.72 },
  CM: { x: 0.5, y: 0.58 },
  LW: { x: 0.1, y: 0.36 },
  RW: { x: 0.9, y: 0.36 },
  ST: { x: 0.5, y: 0.21 },
};

// 4-man defensive wall (Scene 5 exact specification)
const WALL4_OUR: Record<OurRole, Coord> = {
  GK: { x: 0.5, y: 0.93 },
  LCB: { x: 0.39, y: 0.74 },
  RCB: { x: 0.61, y: 0.74 },
  LW: { x: 0.22, y: 0.68 },
  RW: { x: 0.78, y: 0.68 },
  CM: { x: 0.5, y: 0.57 },
  ST: { x: 0.5, y: 0.39 },
};

const OPP_BASE: Coord[] = [
  { x: 0.5, y: 0.07 }, // GK
  { x: 0.3, y: 0.23 }, // Left CB
  { x: 0.7, y: 0.23 }, // Right CB
  { x: 0.5, y: 0.36 }, // Central Mid / Interceptor
  { x: 0.22, y: 0.42 }, // Left Attacker
  { x: 0.78, y: 0.42 }, // Right Attacker
  { x: 0.5, y: 0.46 }, // Striker
];

function computePopScale(elapsedSec: number, durationSec = 0.14): number {
  if (elapsedSec < 0 || elapsedSec >= durationSec) return 1;
  const u = elapsedSec / durationSec;
  if (u < 0.58) {
    return lerp(0.86, 1.07, easeOutExpo(u / 0.58));
  }
  return lerp(1.07, 1.0, (u - 0.58) / 0.42);
}

export function evaluateMaydanFrame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = DEFAULT_BEAT_ENDS,
  subtitleLines: string[] = SCENE_META.map((m) => m.defaultSubtitle)
): MaydanFrameState {
  const totalDurationSec = Math.max(0.5, getTotalDuration(beatEndsOrSchedule));
  const progress01 = clamp01(timeSec / totalDurationSec);
  const win = resolveSceneWindow(timeSec, beatEndsOrSchedule);
  const { sceneIndex, localProgress: p, startSec, endSec } = win;
  const sceneSpanSec = Math.max(0.5, endSec - startSec);
  const sceneElapsedSec = Math.max(0, timeSec - startSec);
  const meta = SCENE_META[sceneIndex]!;

  // Helper: convert 0.35s preview lead into local scene progress units
  const previewLeadP = Math.min(0.14, 0.35 / sceneSpanSec);

  const ourPos: Record<OurRole, Coord> = {
    GK: { ...ATTACK_OUR.GK },
    LCB: { ...ATTACK_OUR.LCB },
    RCB: { ...ATTACK_OUR.RCB },
    CM: { ...ATTACK_OUR.CM },
    LW: { ...ATTACK_OUR.LW },
    RW: { ...ATTACK_OUR.RW },
    ST: { ...ATTACK_OUR.ST },
  };
  const ourHalo: Record<OurRole, number> = {
    GK: 0,
    LCB: 0,
    RCB: 0,
    CM: 0,
    LW: 0,
    RW: 0,
    ST: 0,
  };
  const ourDangerRing: Record<OurRole, number> = {
    GK: 0,
    LCB: 0,
    RCB: 0,
    CM: 0,
    LW: 0,
    RW: 0,
    ST: 0,
  };
  const ourTrails: Record<OurRole, Coord[]> = {
    GK: [],
    LCB: [],
    RCB: [],
    CM: [],
    LW: [],
    RW: [],
    ST: [],
  };
  const ourFacing: Record<OurRole, number> = {
    GK: -Math.PI / 2,
    LCB: -Math.PI / 2,
    RCB: -Math.PI / 2,
    CM: -Math.PI / 2,
    LW: -Math.PI / 2,
    RW: -Math.PI / 2,
    ST: -Math.PI / 2,
  };

  const oppPos: Coord[] = OPP_BASE.map((c) => ({ ...c }));
  const oppDanger: number[] = OPP_BASE.map(() => 0);
  const oppRing: number[] = OPP_BASE.map(() => 0);

  let ball: BallVisual = { x: 0.5, y: 0.5, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
  const lines: DashedLineVisual[] = [];
  const polygons: PolygonOverlay[] = [];
  const arrows: CurvedArrowVisual[] = [];
  const passPreviews: PassPreviewArcVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  let corridor: CorridorZone | null = null;

  let topCallout = meta.topCallout;
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'white';
  let topCalloutPopScale = computePopScale(sceneElapsedSec, 0.14);
  let showGrass231Watermark = 0;

  // Dynamic 3D broadcast camera (updated per scene + continuous micro breathing)
  let pitchDeg = 60;
  let yawDeg = 0;
  let cameraZoom = 1.0;
  let panX = 0.5;
  let panY = 0.5;
  let shakeX = 0;
  let shakeY = 0;

  let freezeFrameStrength = 0;
  let rewindEffectStrength = 0;
  let goalFlashOpacity = 0;
  let netRippleStrength = 0;
  let energyWallStrength = 0;
  let energyWallPoints: Coord[] = [];
  let spotlightConeStrength = 0;

  // =========================================================================
  // SCENE 1: SPLIT CURIOSITY HOOK (55% Gold Control -> 45% Snap-Cut Counter Disaster!)
  // =========================================================================
  if (sceneIndex === 0) {
    const cutP = 0.55;

    if (p < cutP) {
      topCallout = '2-3-1: سيطرة كاملة...';
      topCalloutTone = 'gold';
      showGrass231Watermark = 1.0;
      const flowRaw = subProgress(p, 0, cutP);
      const flowP = easeInOutCubic(flowRaw);

      pitchDeg = lerp(38, 43, flowP);
      yawDeg = lerp(-4.5, 3.5, flowP);
      cameraZoom = lerp(1.03, 1.14, flowP);
      panX = lerp(0.49, 0.52, flowP);
      panY = lerp(0.56, 0.48, flowP);

      const lwFrom = { x: 0.16, y: 0.44 };
      const lwTo = { x: 0.11, y: 0.34 };
      const rwFrom = { x: 0.84, y: 0.44 };
      const rwTo = { x: 0.89, y: 0.34 };
      const stFrom = { x: 0.5, y: 0.28 };
      const stTo = { x: 0.5, y: 0.2 };

      ourPos.GK = { x: 0.5, y: 0.92 };
      ourPos.LCB = mixCoord({ x: 0.34, y: 0.78 }, { x: 0.32, y: 0.72 }, flowP);
      ourPos.RCB = mixCoord({ x: 0.66, y: 0.78 }, { x: 0.68, y: 0.7 }, flowP);
      ourPos.CM = mixCoord({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.54 }, flowP);
      ourPos.LW = mixCoord(lwFrom, lwTo, flowP);
      ourPos.RW = mixCoord(rwFrom, rwTo, flowP);
      ourPos.ST = mixCoord(stFrom, stTo, flowP);

      ourTrails.LW = buildPlayerSprintTrail(lwFrom, lwTo, flowRaw);
      ourTrails.RW = buildPlayerSprintTrail(rwFrom, rwTo, flowRaw);
      ourTrails.ST = buildPlayerSprintTrail(stFrom, stTo, flowRaw);

      polygons.push(
        {
          points: [ourPos.LCB, ourPos.CM, ourPos.LW],
          fill: 'rgba(245, 183, 0, 0.14)',
          stroke: 'rgba(245, 183, 0, 0.55)',
          opacity: clamp01(flowP * 1.4),
        },
        {
          points: [ourPos.RCB, ourPos.CM, ourPos.RW],
          fill: 'rgba(245, 183, 0, 0.18)',
          stroke: 'rgba(245, 183, 0, 0.68)',
          opacity: clamp01(flowP * 1.6),
        },
        {
          points: [ourPos.CM, ourPos.RW, ourPos.ST],
          fill: 'rgba(245, 183, 0, 0.14)',
          stroke: 'rgba(245, 183, 0, 0.55)',
          opacity: clamp01((flowP - 0.25) * 1.6),
        }
      );

      // 0.35s anticipation arc before CM -> RW pass at flowP = 0.5
      if (flowP >= 0.32 && flowP < 0.52) {
        const ant = clamp01((flowP - 0.32) / 0.16);
        passPreviews.push({
          points: [
            ourPos.CM,
            { x: (ourPos.CM.x + ourPos.RW.x) * 0.5, y: (ourPos.CM.y + ourPos.RW.y) * 0.5 - 0.04 },
            ourPos.RW,
          ],
          color: 'gold',
          opacity: Math.sin(clamp01((flowP - 0.32) / 0.2) * Math.PI) * 0.9,
          pulsePhase: ant,
        });
      }

      if (flowP < 0.5) {
        const leg = easeOutExpo(flowP * 2);
        const evalPass = (u: number): Coord3D => ({
          ...mixCoord(ourPos.LCB, ourPos.CM, u),
          z: passHeightZ(u, 0.032),
        });
        const cur = evalPass(leg);
        ball = {
          ...cur,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: buildBallTrail3D(evalPass, leg, 5, 0.05),
        };
      } else {
        const leg = easeOutExpo((flowP - 0.5) * 2);
        const evalPass = (u: number): Coord3D => ({
          ...mixCoord(ourPos.CM, ourPos.RW, u),
          z: passHeightZ(u, 0.04),
        });
        const cur = evalPass(leg);
        ball = {
          ...cur,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: buildBallTrail3D(evalPass, leg, 5, 0.05),
        };
      }
      ourHalo.CM = 0.58;
    } else {
      // Snap-cut to Danger Red hook ("أو كارثة مرتدة! ❌") + crisp punch-in pop + counter rush
      topCallout = 'أو كارثة مرتدة! ❌';
      topCalloutTone = 'red';
      const sinceCutSec = (p - cutP) * sceneSpanSec;
      topCalloutPopScale = computePopScale(sinceCutSec, 0.16);
      showGrass231Watermark = 0.32;

      const rushRaw = subProgress(p, cutP, 1.0);
      const rushP = easeInOutCubic(rushRaw);

      pitchDeg = lerp(45, 40, rushP);
      yawDeg = lerp(-9.5, 4.0, rushP);
      cameraZoom = lerp(1.06, 1.15, rushP);
      panX = 0.5;
      panY = lerp(0.56, 0.66, rushP);

      if (sinceCutSec < 0.12) {
        const decay = 1 - sinceCutSec / 0.12;
        const frameIdx = Math.floor(sinceCutSec * 30);
        const sign = frameIdx % 2 === 0 ? 1 : -1;
        shakeX = sign * 11 * decay;
        shakeY = (frameIdx % 3 === 0 ? -1 : 1) * 7 * decay;
      }

      ourPos.GK = { x: 0.5, y: 0.93 };
      ourPos.LCB = mixCoord({ x: 0.36, y: 0.72 }, { x: 0.38, y: 0.79 }, rushP);
      ourPos.RCB = mixCoord({ x: 0.64, y: 0.72 }, { x: 0.62, y: 0.79 }, rushP);
      ourPos.CM = { x: 0.52, y: 0.45 };
      ourPos.LW = { x: 0.16, y: 0.33 };
      ourPos.RW = { x: 0.84, y: 0.33 };
      ourPos.ST = { x: 0.5, y: 0.22 };

      oppPos[4] = mixCoord({ x: 0.24, y: 0.46 }, { x: 0.22, y: 0.74 }, rushP);
      oppPos[6] = mixCoord({ x: 0.5, y: 0.48 }, { x: 0.5, y: 0.72 }, rushP);
      oppPos[5] = mixCoord({ x: 0.76, y: 0.46 }, { x: 0.78, y: 0.74 }, rushP);

      for (const idx of [4, 5, 6]) {
        oppDanger[idx] = 1;
        oppRing[idx] = 0.65 + 0.35 * Math.sin(timeSec * 10);
      }
      ourDangerRing.LCB = 0.8;
      ourDangerRing.RCB = 0.8;

      arrows.push(
        {
          points: [{ x: 0.24, y: 0.48 }, { x: 0.22, y: 0.76 }],
          color: 'red',
          progress: easeOutExpo(rushP),
          opacity: 0.85,
          dashed: true,
        },
        {
          points: [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.76 }],
          color: 'red',
          progress: easeOutExpo(rushP),
          opacity: 0.92,
          dashed: false,
        },
        {
          points: [{ x: 0.76, y: 0.48 }, { x: 0.78, y: 0.76 }],
          color: 'red',
          progress: easeOutExpo(rushP),
          opacity: 0.85,
          dashed: true,
        }
      );

      const carrier = oppPos[6]!;
      const evalCarry = (u: number): Coord3D => ({
        ...mixCoord({ x: 0.5, y: 0.51 }, { x: 0.5, y: 0.75 }, u),
        z: Math.abs(Math.sin(u * Math.PI * 3)) * 0.014,
      });
      ball = {
        x: carrier.x,
        y: carrier.y + 0.03,
        z: Math.abs(Math.sin(rushP * Math.PI * 3)) * 0.014,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalCarry, rushP, 4, 0.05),
      };
    }
  }
  // =========================================================================
  // SCENE 2: FAST INTERCEPTION (<= 1.2s!) -> 3D FREEZE-ORBIT + PULSING "3 vs 2" BADGE
  // =========================================================================
  else if (sceneIndex === 1) {
    topCallout = 'صفوف جامدة ❌';
    topCalloutTone = 'red';

    // Kick off intercepted LCB -> CM pass quickly (~1.0s into Scene 2, zero idle wait)
    const passStartP = Math.min(0.16, 0.95 / sceneSpanSec);
    const interceptP = passStartP + 0.11;
    const freezeStartP = interceptP + 0.04;

    for (const role of OUR_ROLES) {
      ourPos[role] = { ...RIGID_OUR[role] };
    }

    const rowFade = clamp01(p * 6);
    lines.push(
      {
        from: { x: 0.08, y: 0.76 },
        to: { x: 0.92, y: 0.76 },
        color: 'red',
        dashed: true,
        width: 3.2,
        opacity: 0.58 * rowFade,
        progress: easeOutExpo(clamp01(p * 4.5)),
      },
      {
        from: { x: 0.08, y: 0.5 },
        to: { x: 0.92, y: 0.5 },
        color: 'red',
        dashed: true,
        width: 3.8,
        opacity: 0.78 * rowFade,
        progress: easeOutExpo(clamp01(p * 4.5)),
      },
      {
        from: { x: 0.14, y: 0.63 },
        to: { x: 0.86, y: 0.63 },
        color: 'red',
        dashed: true,
        width: 2.2,
        opacity: 0.36 * rowFade,
        progress: easeOutExpo(clamp01(p * 4.0)),
      }
    );

    const interceptSpot: Coord = { x: 0.44, y: 0.61 };

    // Anticipation dotted pass-preview arc on turf before pass launches
    if (p >= Math.max(0.02, passStartP - previewLeadP) && p < passStartP + 0.02) {
      const ant = clamp01((p - (passStartP - previewLeadP)) / previewLeadP);
      passPreviews.push({
        points: [
          { x: 0.36, y: 0.74 },
          { x: 0.43, y: 0.62 },
          RIGID_OUR.CM,
        ],
        color: 'red',
        opacity: 0.85 * clamp01(ant * 1.4),
        pulsePhase: ant,
      });
    }

    if (p < passStartP) {
      const craneP = easeInOutCubic(subProgress(p, 0, passStartP));
      pitchDeg = lerp(58, 72, craneP);
      yawDeg = lerp(3.0, -2.5, craneP);
      cameraZoom = lerp(1.04, 1.0, craneP);
      panX = 0.5;
      panY = lerp(0.56, 0.52, craneP);

      oppPos[3] = mixCoord({ x: 0.5, y: 0.53 }, { x: 0.48, y: 0.56 }, craneP);
      oppPos[4] = mixCoord({ x: 0.24, y: 0.52 }, { x: 0.24, y: 0.55 }, craneP);
      oppPos[5] = mixCoord({ x: 0.76, y: 0.52 }, { x: 0.76, y: 0.55 }, craneP);
      oppPos[6] = { x: 0.52, y: 0.42 };
      ball = { x: 0.36, y: 0.74, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
    } else if (p < interceptP) {
      const leg = easeOutExpo(subProgress(p, passStartP, interceptP));
      pitchDeg = lerp(72, 66, leg);
      yawDeg = lerp(-2.5, -5.5, leg);
      cameraZoom = lerp(1.0, 1.07, leg);
      panX = 0.5;
      panY = lerp(0.52, 0.59, leg);

      oppPos[3] = mixCoord({ x: 0.48, y: 0.56 }, interceptSpot, leg);
      oppPos[4] = mixCoord({ x: 0.24, y: 0.55 }, { x: 0.22, y: 0.64 }, leg);
      oppPos[5] = mixCoord({ x: 0.76, y: 0.55 }, { x: 0.78, y: 0.64 }, leg);
      oppPos[6] = { x: 0.52, y: 0.42 };
      oppDanger[3] = leg;

      const evalPass = (u: number): Coord3D => ({
        ...mixCoord({ x: 0.36, y: 0.74 }, interceptSpot, u),
        z: passHeightZ(u, 0.03),
      });
      const pt = evalPass(leg);
      ball = {
        ...pt,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalPass, leg, 5, 0.05),
      };
    } else {
      // 3D Freeze-Orbit push-in + 14° orbit + crisp pulsing red "3 vs 2" badge above exposed LCB/RCB!
      const sprintP = easeOutExpo(subProgress(p, interceptP, freezeStartP + 0.14));
      const pushP = easeInOutCubic(subProgress(p, freezeStartP, freezeStartP + 0.22));
      const orbitP = easeInOutCubic(subProgress(p, freezeStartP, 1.0));

      pitchDeg = lerp(66, 46, pushP);
      yawDeg = lerp(-7.0, 7.0, orbitP);
      cameraZoom = lerp(1.07, 1.21, pushP);
      panX = 0.5;
      panY = lerp(0.59, 0.71, pushP);
      freezeFrameStrength = pushP;

      // Subtle micro threat drift on attackers so tension keeps building through 1.0
      const probe = subProgress(p, freezeStartP + 0.14, 1.0);
      oppPos[3] = mixCoord(interceptSpot, { x: 0.5, y: 0.65 + probe * 0.025 }, sprintP);
      oppPos[4] = mixCoord({ x: 0.22, y: 0.64 }, { x: 0.23, y: 0.68 + probe * 0.02 }, sprintP);
      oppPos[5] = mixCoord({ x: 0.78, y: 0.64 }, { x: 0.77, y: 0.68 + probe * 0.02 }, sprintP);
      oppPos[6] = { x: 0.52, y: 0.42 };

      const pulse = 0.6 + 0.4 * Math.sin(timeSec * 8.5);
      for (const idx of [3, 4, 5]) {
        oppDanger[idx] = 1;
        oppRing[idx] = pulse;
      }
      ourDangerRing.LCB = pulse;
      ourDangerRing.RCB = pulse;

      // Pulsing "3 vs 2" tactical alert badge hovered in 3D above exposed LCB & RCB defenders
      if (pushP > 0.12) {
        turfBadges.push({
          x: 0.5,
          y: 0.735,
          z: 0.095,
          text: '3 vs 2',
          tone: 'red',
          pulse,
          opacity: clamp01(pushP * 1.35),
        });
      }

      arrows.push(
        {
          points: [oppPos[4]!, { x: 0.26, y: 0.84 }],
          color: 'red',
          progress: pushP,
          opacity: 0.85,
          dashed: true,
        },
        {
          points: [oppPos[3]!, { x: 0.5, y: 0.84 }],
          color: 'red',
          progress: pushP,
          opacity: 0.92,
          dashed: false,
        },
        {
          points: [oppPos[5]!, { x: 0.74, y: 0.84 }],
          color: 'red',
          progress: pushP,
          opacity: 0.85,
          dashed: true,
        }
      );

      ball = {
        x: oppPos[3]!.x,
        y: oppPos[3]!.y + 0.028,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }
  }
  // =========================================================================
  // SCENE 3: REWIND -> EXPANSION -> CONTINUOUS CM SCANNING DRIBBLE (ZERO FROZEN SECONDS!)
  // =========================================================================
  else if (sceneIndex === 2) {
    topCallout = 'حالة الهجوم';
    topCalloutTone = 'gold';

    const rewindEndP = 0.08;

    if (p < rewindEndP) {
      const rwP = easeInOutCubic(subProgress(p, 0, rewindEndP));
      rewindEffectStrength = Math.sin(rwP * Math.PI);

      pitchDeg = lerp(46, 52, rwP);
      yawDeg = lerp(7.0, -3.5, rwP);
      cameraZoom = lerp(1.21, 1.02, rwP);
      panX = lerp(0.5, 0.46, rwP);
      panY = lerp(0.71, 0.6, rwP);

      for (const role of OUR_ROLES) {
        ourPos[role] = { ...RIGID_OUR[role] };
      }

      oppPos[3] = mixCoord({ x: 0.5, y: 0.65 }, OPP_BASE[3]!, rwP);
      oppPos[4] = mixCoord({ x: 0.23, y: 0.68 }, OPP_BASE[4]!, rwP);
      oppPos[5] = mixCoord({ x: 0.77, y: 0.68 }, OPP_BASE[5]!, rwP);
      oppDanger[3] = 1 - rwP;
      oppDanger[4] = 1 - rwP;
      oppDanger[5] = 1 - rwP;

      const evalRw = (u: number): Coord3D => ({
        ...mixCoord({ x: 0.5, y: 0.678 }, { x: 0.35, y: 0.74 }, u),
        z: Math.sin(u * Math.PI) * 0.02,
      });
      const ballPt = evalRw(rwP);
      ball = {
        ...ballPt,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalRw, rwP, 5, 0.055),
      };
    } else {
      const shapeRaw = subProgress(p, rewindEndP, 0.48);
      const shapeP = easeInOutCubic(shapeRaw);
      const passStartP = 0.48;
      const passEndP = 0.68;
      const passRaw = subProgress(p, passStartP, passEndP);
      const passP = easeOutExpo(passRaw);
      // Continuous alive dribble & width adjustment after CM receives ball (0.68 -> 1.0)
      const aliveRaw = subProgress(p, passEndP, 1.0);
      const aliveP = easeInOutCubic(aliveRaw);

      for (const role of OUR_ROLES) {
        ourPos[role] = mixCoord(RIGID_OUR[role], ATTACK_OUR[role], shapeP);
      }

      if (aliveRaw > 0) {
        // CM scans left-to-right and glides forward smoothly between midfield lines
        const pivotOsc = Math.sin(aliveRaw * Math.PI * 1.6);
        ourPos.CM = {
          x: ATTACK_OUR.CM.x + pivotOsc * 0.022,
          y: lerp(ATTACK_OUR.CM.y, 0.545, aliveP),
        };
        ourFacing.CM = -Math.PI / 2 + pivotOsc * 0.42;

        // Wingers stay alive stretching depth along touchlines; ST checks shoulder ready for Scene 4
        ourPos.LW = { x: 0.1, y: lerp(ATTACK_OUR.LW.y, 0.335, aliveP) };
        ourPos.RW = { x: 0.9, y: lerp(ATTACK_OUR.RW.y, 0.335, aliveP) };
        ourPos.ST = { x: lerp(ATTACK_OUR.ST.x, 0.55, aliveP), y: ATTACK_OUR.ST.y };
        ourFacing.ST = -Math.PI / 2 + 0.32 * aliveP;
      }

      ourTrails.LW = buildPlayerSprintTrail(RIGID_OUR.LW, ATTACK_OUR.LW, shapeRaw);
      ourTrails.RW = buildPlayerSprintTrail(RIGID_OUR.RW, ATTACK_OUR.RW, shapeRaw);
      ourTrails.ST = buildPlayerSprintTrail(RIGID_OUR.ST, ATTACK_OUR.ST, shapeRaw);
      ourFacing.LW = Math.atan2(ATTACK_OUR.LW.y - RIGID_OUR.LW.y, ATTACK_OUR.LW.x - RIGID_OUR.LW.x);
      ourFacing.RW = Math.atan2(ATTACK_OUR.RW.y - RIGID_OUR.RW.y, ATTACK_OUR.RW.x - RIGID_OUR.RW.x);

      // Opponents react continuously as width stretches and CM carries forward
      oppPos[1] = mixCoord(OPP_BASE[1]!, { x: 0.26, y: 0.27 }, shapeP);
      oppPos[2] = mixCoord(OPP_BASE[2]!, { x: 0.74, y: 0.27 }, shapeP);
      oppPos[3] = mixCoord(OPP_BASE[3]!, { x: 0.5 + Math.sin(aliveRaw * Math.PI) * 0.04, y: 0.36 + aliveP * 0.03 }, clamp01(shapeP + aliveP * 0.3));
      oppPos[4] = mixCoord(OPP_BASE[4]!, { x: 0.19 - aliveP * 0.02, y: 0.42 }, shapeP);
      oppPos[5] = mixCoord(OPP_BASE[5]!, { x: 0.81 + aliveP * 0.02, y: 0.42 }, shapeP);

      const guideOpacity = clamp01(shapeP * 1.4) * (1 - clamp01((p - 0.65) * 3));
      if (guideOpacity > 0.02) {
        arrows.push(
          {
            points: [RIGID_OUR.LW, { x: 0.13, y: 0.43 }, ATTACK_OUR.LW],
            color: 'gold',
            progress: shapeP,
            opacity: 0.72 * guideOpacity,
            dashed: true,
          },
          {
            points: [RIGID_OUR.RW, { x: 0.87, y: 0.43 }, ATTACK_OUR.RW],
            color: 'gold',
            progress: shapeP,
            opacity: 0.72 * guideOpacity,
            dashed: true,
          },
          {
            points: [RIGID_OUR.CM, ATTACK_OUR.CM],
            color: 'gold',
            progress: shapeP,
            opacity: 0.78 * guideOpacity,
            dashed: true,
          }
        );
      }

      // Dotted pass-preview arc 0.35s before LCB -> CM pass launches
      if (p >= passStartP - previewLeadP && p < passStartP + 0.02) {
        const ant = clamp01((p - (passStartP - previewLeadP)) / previewLeadP);
        passPreviews.push({
          points: [
            ourPos.LCB,
            { x: (ourPos.LCB.x + ourPos.CM.x) * 0.5 - 0.03, y: (ourPos.LCB.y + ourPos.CM.y) * 0.5 },
            ourPos.CM,
          ],
          color: 'gold',
          opacity: 0.88 * clamp01(ant * 1.4),
          pulsePhase: ant,
        });
      }

      ourHalo.CM = clamp01(shapeP * 1.1) * (0.72 + 0.28 * Math.sin(timeSec * 4.5));

      const passOrigin = ourPos.LCB;
      const passTarget = ATTACK_OUR.CM;
      if (p < passStartP) {
        ball = {
          x: passOrigin.x + 0.02,
          y: passOrigin.y - 0.02,
          z: 0,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: [],
        };
      } else if (p < passEndP) {
        const evalPass = (u: number): Coord3D => ({
          ...mixCoord(passOrigin, passTarget, u),
          z: passHeightZ(u, 0.036),
        });
        const pt = evalPass(passP);
        ball = {
          ...pt,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: buildBallTrail3D(evalPass, passP, 5, 0.05),
        };
      } else {
        // Active dribbling ball at CM's feet during scanning pivot
        ball = {
          x: ourPos.CM.x + Math.sin(aliveRaw * Math.PI * 1.6) * 0.014,
          y: ourPos.CM.y - 0.024,
          z: Math.abs(Math.sin(aliveRaw * Math.PI * 3)) * 0.008,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: [],
        };
      }

      const trackP = easeInOutCubic(subProgress(p, rewindEndP, 1.0));
      pitchDeg = lerp(52, 54.5, trackP);
      yawDeg = lerp(-3.5, 4.5, trackP);
      cameraZoom = lerp(1.02, 1.08, trackP);
      panX = lerp(0.46, 0.51, passP > 0 ? passP : shapeP * 0.4);
      panY = lerp(0.58, 0.52, trackP);
    }
  }
  // =========================================================================
  // SCENE 4: DIVING 3D ZOOM (1.22x) + 10° YAW + PASS PREVIEWS + RISING CURVED 3D SHOT
  // =========================================================================
  else if (sceneIndex === 3) {
    topCallout = 'مثلثات + عمق';
    topCalloutTone = 'emerald';

    const diveP = easeInOutCubic(subProgress(p, 0, 0.34));
    const finishP = easeInOutCubic(subProgress(p, 0.62, 1.0));

    pitchDeg = lerp(54, 46, diveP) - finishP * 4.5;
    yawDeg = lerp(4.5, 10.0, diveP) - finishP * 4.0;
    cameraZoom = lerp(1.08, 1.22, diveP) + finishP * 0.055;
    panX = lerp(0.51, 0.56, diveP) - finishP * 0.06;
    panY = lerp(0.52, 0.36, diveP) - finishP * 0.08;

    const stretchP = easeInOutCubic(subProgress(p, 0.08, 0.45));
    const stDartRaw = subProgress(p, 0.46, 0.72);
    const stDartP = easeInOutCubic(stDartRaw);
    const followThru = easeInOutCubic(subProgress(p, 0.915, 1.0));

    ourPos.GK = { x: 0.5, y: 0.92 };
    ourPos.LCB = { x: 0.33, y: 0.74 };
    ourPos.RCB = { x: 0.67, y: 0.72 };
    ourPos.CM = mixCoord({ x: 0.5, y: 0.56 }, { x: 0.52, y: 0.54 }, diveP);
    ourPos.LW = { x: 0.11, y: 0.34 + followThru * 0.02 };
    ourPos.RW = { x: 0.89, y: 0.34 + followThru * 0.015 };
    ourPos.ST = {
      x: mixCoord({ x: 0.55, y: 0.21 }, { x: 0.5, y: 0.25 }, stDartP).x - followThru * 0.028,
      y: mixCoord({ x: 0.55, y: 0.21 }, { x: 0.5, y: 0.25 }, stDartP).y - followThru * 0.018,
    };
    ourTrails.ST = buildPlayerSprintTrail({ x: 0.55, y: 0.21 }, { x: 0.5, y: 0.25 }, stDartRaw);

    oppPos[0] = { x: 0.54, y: 0.07 };
    oppPos[1] = mixCoord({ x: 0.26, y: 0.27 }, { x: 0.18, y: 0.32 }, stretchP);
    oppPos[2] = mixCoord({ x: 0.74, y: 0.27 }, { x: 0.8, y: 0.32 }, stretchP);
    oppPos[3] = mixCoord({ x: 0.5, y: 0.36 }, { x: 0.67, y: 0.44 }, stretchP);
    oppPos[4] = mixCoord({ x: 0.21, y: 0.42 }, { x: 0.16, y: 0.44 }, stretchP);
    oppPos[5] = mixCoord({ x: 0.79, y: 0.42 }, { x: 0.83, y: 0.46 }, stretchP);
    oppPos[6] = { x: 0.46, y: 0.5 };

    const triIn = easeOutExpo(subProgress(p, 0.14, 0.32));
    polygons.push({
      points: [ourPos.RCB, ourPos.CM, ourPos.RW],
      fill: 'rgba(245, 183, 0, 0.22)',
      stroke: 'rgba(245, 183, 0, 0.88)',
      opacity: triIn,
    });

    const corrIn = easeInOutCubic(subProgress(p, 0.34, 0.56));
    if (corrIn > 0.01) {
      corridor = {
        xMin: 0.42,
        xMax: 0.58,
        yMin: 0.16,
        yMax: 0.42,
        opacity: corrIn,
      };
    }

    const pass1Start = 0.28;
    const pass1End = 0.48;
    const pass2Start = 0.6;
    const pass2End = 0.76;
    const shotStart = 0.82;
    const shotEnd = 0.915;

    // Animated dotted anticipation arcs 0.35s before CM->RW, RW->ST, and ST shot!
    if (p >= pass1Start - previewLeadP && p < pass1Start + 0.02) {
      const ant = clamp01((p - (pass1Start - previewLeadP)) / previewLeadP);
      passPreviews.push({
        points: [ourPos.CM, { x: 0.72, y: 0.48 }, ourPos.RW],
        color: 'gold',
        opacity: 0.88 * clamp01(ant * 1.4),
        pulsePhase: ant,
      });
    }
    if (p >= pass2Start - previewLeadP && p < pass2Start + 0.02) {
      const ant = clamp01((p - (pass2Start - previewLeadP)) / previewLeadP);
      passPreviews.push({
        points: [ourPos.RW, { x: 0.68, y: 0.27 }, { x: 0.5, y: 0.25 }],
        color: 'emerald',
        opacity: 0.9 * clamp01(ant * 1.4),
        pulsePhase: ant,
      });
    }
    if (p >= shotStart - previewLeadP && p < shotStart + 0.02) {
      const ant = clamp01((p - (shotStart - previewLeadP)) / previewLeadP);
      passPreviews.push({
        points: [{ x: 0.5, y: 0.24 }, { x: 0.56, y: 0.11 }, { x: 0.445, y: -0.012 }],
        color: 'emerald',
        opacity: 0.92 * clamp01(ant * 1.4),
        pulsePhase: ant,
      });
    }

    if (p < pass1Start) {
      ball = { x: ourPos.CM.x, y: ourPos.CM.y - 0.02, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
      ourHalo.CM = 0.62;
    } else if (p < pass1End) {
      const leg = easeOutExpo(subProgress(p, pass1Start, pass1End));
      const evalPass = (u: number): Coord3D => ({
        ...mixCoord(ourPos.CM, ourPos.RW, u),
        z: passHeightZ(u, 0.042),
      });
      ball = {
        ...evalPass(leg),
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalPass, leg, 5, 0.05),
      };
    } else if (p < pass2Start) {
      ball = { x: ourPos.RW.x - 0.025, y: ourPos.RW.y, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
      ourHalo.RW = 0.68;
    } else if (p < pass2End) {
      const leg = easeOutExpo(subProgress(p, pass2Start, pass2End));
      const evalDiag = (u: number): Coord3D => ({
        ...mixCoord(ourPos.RW, { x: 0.5, y: 0.25 }, u),
        z: passHeightZ(u, 0.036),
      });
      ball = {
        ...evalDiag(leg),
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalDiag, leg, 6, 0.045),
      };
      arrows.push({
        points: [ourPos.RW, { x: 0.5, y: 0.25 }],
        color: 'emerald',
        progress: leg,
        opacity: 0.78,
        dashed: true,
      });
    } else if (p < shotStart) {
      ball = { x: 0.5, y: 0.24, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
      ourHalo.ST = 0.88;
    } else if (p < shotEnd) {
      const leg = easeOutExpo(subProgress(p, shotStart, shotEnd));
      const shotFrom: Coord = { x: 0.5, y: 0.24 };
      const shotCtrl: Coord = { x: 0.56, y: 0.11 };
      const shotTarget: Coord = { x: 0.445, y: -0.012 };

      const evalShot = (u: number): Coord3D => {
        const xy = quadBezierCoord(shotFrom, shotCtrl, shotTarget, u);
        const z = Math.sin(u * Math.PI * 0.78) * 0.115 + u * 0.018;
        return { ...xy, z };
      };
      const cur = evalShot(leg);
      ball = {
        ...cur,
        scale: 1.08,
        opacity: 1,
        isShot: true,
        trail: buildBallTrail3D(evalShot, leg, 8, 0.042),
      };
      ourHalo.ST = 0.96;
      goalFlashOpacity = clamp01((leg - 0.55) * 2.2);
      netRippleStrength = clamp01((leg - 0.65) * 2.8);
    } else {
      const postP = subProgress(p, shotEnd, 1.0);
      const dropZ = lerp(0.068, 0.008, easeOutExpo(postP));
      ball = {
        x: 0.445,
        y: -0.014,
        z: dropZ,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
      goalFlashOpacity = (1 - postP) * 0.9;
      netRippleStrength = Math.max(0, 1 - postP * 1.15);
      ourHalo.ST = 1 - postP * 0.5;
    }
  }
  // =========================================================================
  // SCENE 5: BALL STAYS AT RED ATTACKER'S FEET (Y=0.54->0.62), NEVER SNAPS TO CM!
  // 4-MAN WALL SEALS LANE & REPELLS PROBES RIGHT UNTIL SCENE 6!
  // =========================================================================
  else if (sceneIndex === 4) {
    const fixStartP = 0.46;
    const labelSwitchP = 0.52;

    if (p < labelSwitchP) {
      topCallout = '3 ضد 2 ⚠️';
      topCalloutTone = 'red';
    } else {
      topCallout = 'جدار من 4 ✓';
      topCalloutTone = 'emerald';
      topCalloutPopScale = computePopScale((p - labelSwitchP) * sceneSpanSec, 0.15);
    }

    if (p < fixStartP) {
      const threatRaw = subProgress(p, 0.0, fixStartP);
      const threatP = easeInOutCubic(threatRaw);
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 9);

      pitchDeg = lerp(44, 40, threatP);
      yawDeg = lerp(4.0, -5.5, threatP);
      cameraZoom = lerp(1.06, 1.16, threatP);
      panX = 0.5;
      panY = lerp(0.58, 0.66, threatP);

      ourPos.GK = { x: 0.5, y: 0.93 };
      ourPos.LCB = mixCoord({ x: 0.35, y: 0.72 }, { x: 0.39, y: 0.77 }, threatP);
      ourPos.RCB = mixCoord({ x: 0.65, y: 0.72 }, { x: 0.61, y: 0.77 }, threatP);
      ourPos.CM = mixCoord({ x: 0.5, y: 0.54 }, { x: 0.52, y: 0.55 }, threatP);
      ourPos.LW = mixCoord({ x: 0.13, y: 0.34 }, { x: 0.16, y: 0.4 }, threatP);
      ourPos.RW = mixCoord({ x: 0.87, y: 0.34 }, { x: 0.84, y: 0.4 }, threatP);
      ourPos.ST = { x: 0.5, y: 0.27 };

      // Red attackers rush downfield while central red carrier brings ball toward Y = 0.61 (outside wall)
      oppPos[4] = mixCoord({ x: 0.22, y: 0.46 }, { x: 0.21, y: 0.63 }, threatP);
      oppPos[6] = mixCoord({ x: 0.5, y: 0.48 }, { x: 0.5, y: 0.615 }, threatP);
      oppPos[5] = mixCoord({ x: 0.78, y: 0.46 }, { x: 0.79, y: 0.63 }, threatP);

      for (const idx of [4, 5, 6]) {
        oppDanger[idx] = 1;
        oppRing[idx] = pulse;
      }
      ourDangerRing.LCB = pulse;
      ourDangerRing.RCB = pulse;

      arrows.push(
        {
          points: [oppPos[4]!, { x: 0.24, y: 0.81 }],
          color: 'red',
          progress: threatP,
          opacity: 0.85,
          dashed: true,
        },
        {
          points: [oppPos[6]!, { x: 0.5, y: 0.81 }],
          color: 'red',
          progress: threatP,
          opacity: 0.92,
          dashed: false,
        },
        {
          points: [oppPos[5]!, { x: 0.76, y: 0.81 }],
          color: 'red',
          progress: threatP,
          opacity: 0.85,
          dashed: true,
        }
      );

      // Ball firmly at red central attacker's feet (outside our defensive line)
      ball = {
        x: oppPos[6]!.x,
        y: oppPos[6]!.y + 0.018,
        z: Math.abs(Math.sin(threatP * Math.PI * 3)) * 0.01,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    } else {
      // Phase 2 (0.46 -> 1.0): LW & RW sprint back to lock 4-man wall;
      // Red ball-carrier probes side-to-side outside wall (Y = 0.54..0.62) and gets repelled backward!
      const sprintRaw = subProgress(p, fixStartP, 0.7);
      const sprintP = easeOutExpo(sprintRaw);
      const liftP = easeInOutCubic(subProgress(p, fixStartP, 1.0));
      const lockP = easeOutExpo(subProgress(p, 0.54, 0.74));
      const probeRaw = subProgress(p, 0.58, 1.0);

      // Side-to-side probing shift against the locked 4-man wall, then forced backward!
      const carrierProbeX =
        probeRaw <= 0
          ? 0.5
          : probeRaw < 0.4
            ? lerp(0.5, 0.59, easeInOutCubic(probeRaw / 0.4))
            : probeRaw < 0.78
              ? lerp(0.59, 0.41, easeInOutCubic((probeRaw - 0.4) / 0.38))
              : lerp(0.41, 0.48, easeInOutCubic((probeRaw - 0.78) / 0.22));
      const carrierRepelY =
        probeRaw <= 0
          ? 0.615
          : probeRaw < 0.32
            ? lerp(0.615, 0.62, easeInOutCubic(probeRaw / 0.32))
            : lerp(0.62, 0.54, easeInOutCubic((probeRaw - 0.32) / 0.68));

      // Wall shifts compactly laterally to mirror & deny every probing gap!
      const wallShiftX = (carrierProbeX - 0.5) * 0.28 * lockP;

      pitchDeg = lerp(40, 58, liftP);
      yawDeg = lerp(-5.5, 5.5, liftP) + (carrierProbeX - 0.5) * 14;
      cameraZoom = lerp(1.16, 1.05, liftP);
      panX = 0.5 + (carrierProbeX - 0.5) * 0.2;
      panY = lerp(0.66, 0.59, liftP);

      ourPos.GK = WALL4_OUR.GK;
      ourPos.LCB = {
        x: mixCoord({ x: 0.39, y: 0.77 }, WALL4_OUR.LCB, sprintP).x + wallShiftX,
        y: mixCoord({ x: 0.39, y: 0.77 }, WALL4_OUR.LCB, sprintP).y,
      };
      ourPos.RCB = {
        x: mixCoord({ x: 0.61, y: 0.77 }, WALL4_OUR.RCB, sprintP).x + wallShiftX,
        y: mixCoord({ x: 0.61, y: 0.77 }, WALL4_OUR.RCB, sprintP).y,
      };
      ourPos.CM = {
        x: mixCoord({ x: 0.52, y: 0.55 }, { x: 0.5, y: 0.47 }, sprintP).x + wallShiftX * 0.6,
        y: mixCoord({ x: 0.52, y: 0.55 }, { x: 0.5, y: 0.47 }, sprintP).y,
      };
      ourPos.LW = {
        x: mixCoord({ x: 0.16, y: 0.4 }, WALL4_OUR.LW, sprintP).x + wallShiftX,
        y: mixCoord({ x: 0.16, y: 0.4 }, WALL4_OUR.LW, sprintP).y,
      };
      ourPos.RW = {
        x: mixCoord({ x: 0.84, y: 0.4 }, WALL4_OUR.RW, sprintP).x + wallShiftX,
        y: mixCoord({ x: 0.84, y: 0.4 }, WALL4_OUR.RW, sprintP).y,
      };
      ourPos.ST = mixCoord({ x: 0.5, y: 0.27 }, WALL4_OUR.ST, sprintP);

      ourTrails.LW = buildPlayerSprintTrail({ x: 0.16, y: 0.4 }, WALL4_OUR.LW, sprintRaw, easeOutExpo);
      ourTrails.RW = buildPlayerSprintTrail({ x: 0.84, y: 0.4 }, WALL4_OUR.RW, sprintRaw, easeOutExpo);
      ourFacing.LW = Math.PI / 2;
      ourFacing.RW = Math.PI / 2;

      // Flank attackers actively try to probe channels and are forced back outside wall
      oppPos[4] = mixCoord({ x: 0.21, y: 0.63 }, { x: 0.22 + Math.sin(probeRaw * Math.PI * 2) * 0.03, y: 0.56 - probeRaw * 0.03 }, sprintP);
      oppPos[6] = { x: carrierProbeX, y: carrierRepelY };
      oppPos[5] = mixCoord({ x: 0.79, y: 0.63 }, { x: 0.78 - Math.sin(probeRaw * Math.PI * 2) * 0.03, y: 0.56 - probeRaw * 0.03 }, sprintP);

      for (const idx of [4, 5, 6]) {
        oppDanger[idx] = lerp(1, 0.55, lockP);
      }

      const trackFade = 1 - subProgress(p, 0.72, 0.9);
      if (trackFade > 0.02) {
        arrows.push(
          {
            points: [{ x: 0.16, y: 0.4 }, { x: 0.18, y: 0.56 }, WALL4_OUR.LW],
            color: 'gold',
            progress: sprintP,
            opacity: 0.85 * trackFade,
            dashed: true,
          },
          {
            points: [{ x: 0.84, y: 0.4 }, { x: 0.82, y: 0.56 }, WALL4_OUR.RW],
            color: 'gold',
            progress: sprintP,
            opacity: 0.85 * trackFade,
            dashed: true,
          }
        );
      }

      // Blocked-probe rebound arrows showing the red ball-carrier pushed backward away from the wall
      if (probeRaw > 0.35) {
        const repP = clamp01((probeRaw - 0.35) / 0.5);
        arrows.push({
          points: [
            { x: carrierProbeX, y: Math.min(0.63, carrierRepelY + 0.035) },
            { x: carrierProbeX, y: Math.max(0.51, carrierRepelY - 0.055) },
          ],
          color: 'emerald',
          progress: repP,
          opacity: 0.75 * Math.sin(repP * Math.PI),
          dashed: true,
        });
      }

      lines.push(
        {
          from: ourPos.LW,
          to: ourPos.LCB,
          color: 'emerald',
          dashed: false,
          width: 5.5,
          opacity: 0.95 * lockP,
          progress: lockP,
        },
        {
          from: ourPos.LCB,
          to: ourPos.RCB,
          color: 'gold',
          dashed: false,
          width: 6,
          opacity: 0.98 * lockP,
          progress: lockP,
        },
        {
          from: ourPos.RCB,
          to: ourPos.RW,
          color: 'emerald',
          dashed: false,
          width: 5.5,
          opacity: 0.95 * lockP,
          progress: lockP,
        }
      );

      energyWallStrength = lockP;
      energyWallPoints = [ourPos.LW, ourPos.LCB, ourPos.RCB, ourPos.RW];
      ourHalo.LW = 0.78 * lockP;
      ourHalo.RW = 0.78 * lockP;

      // CRITICAL: Ball stays glued to red central attacker's feet outside the wall (Y = 0.54..0.62)
      ball = {
        x: oppPos[6]!.x + Math.sin(probeRaw * Math.PI * 4) * 0.012,
        y: Math.min(0.62, Math.max(0.54, oppPos[6]!.y + 0.012)),
        z: Math.abs(Math.sin(probeRaw * Math.PI * 5)) * 0.008,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }
  }
  // =========================================================================
  // SCENE 6: DRONE CRANE PULL-UP (68°) + GENTLE ORBIT + 3D SPOTLIGHT CONES
  // =========================================================================
  else {
    topCallout = 'التزام الأطراف';
    topCalloutTone = 'gold';
    showGrass231Watermark = 0.62;

    const droneP = easeInOutCubic(p);
    pitchDeg = lerp(58, 68, droneP);
    yawDeg = lerp(5.5, -6.5, droneP);
    cameraZoom = lerp(1.05, 0.99, droneP);
    panX = 0.5;
    panY = lerp(0.56, 0.5, droneP);

    const expandEnd = 2.5 / 6.0;
    const contractEnd = 4.5 / 6.0;

    if (p < expandEnd) {
      const expRaw = subProgress(p, 0, expandEnd);
      const expP = easeInOutCubic(expRaw);
      for (const role of OUR_ROLES) {
        ourPos[role] = mixCoord(WALL4_OUR[role], ATTACK_OUR[role], expP);
      }

      ourTrails.LW = buildPlayerSprintTrail(WALL4_OUR.LW, ATTACK_OUR.LW, expRaw);
      ourTrails.RW = buildPlayerSprintTrail(WALL4_OUR.RW, ATTACK_OUR.RW, expRaw);

      lines.push(
        {
          from: ourPos.CM,
          to: ourPos.LW,
          color: 'gold',
          dashed: true,
          width: 3.5,
          opacity: 0.75 * expP,
          progress: expP,
        },
        {
          from: ourPos.CM,
          to: ourPos.RW,
          color: 'gold',
          dashed: true,
          width: 3.5,
          opacity: 0.75 * expP,
          progress: expP,
        }
      );

      ourHalo.LW = 0.65 * expP;
      ourHalo.RW = 0.65 * expP;
    } else if (p < contractEnd) {
      const conRaw = subProgress(p, expandEnd, contractEnd);
      const conP = easeInOutCubic(conRaw);
      for (const role of OUR_ROLES) {
        ourPos[role] = mixCoord(ATTACK_OUR[role], WALL4_OUR[role], conP);
      }

      ourTrails.LW = buildPlayerSprintTrail(ATTACK_OUR.LW, WALL4_OUR.LW, conRaw);
      ourTrails.RW = buildPlayerSprintTrail(ATTACK_OUR.RW, WALL4_OUR.RW, conRaw);

      lines.push(
        {
          from: ourPos.LW,
          to: ourPos.LCB,
          color: 'emerald',
          dashed: false,
          width: 4.5,
          opacity: 0.85 * conP,
          progress: conP,
        },
        {
          from: ourPos.LCB,
          to: ourPos.RCB,
          color: 'gold',
          dashed: false,
          width: 5,
          opacity: 0.9 * conP,
          progress: conP,
        },
        {
          from: ourPos.RCB,
          to: ourPos.RW,
          color: 'emerald',
          dashed: false,
          width: 4.5,
          opacity: 0.85 * conP,
          progress: conP,
        }
      );

      energyWallStrength = conP * 0.65;
      energyWallPoints = [ourPos.LW, ourPos.LCB, ourPos.RCB, ourPos.RW];
      ourHalo.LW = 0.75;
      ourHalo.RW = 0.75;
    } else {
      const finRaw = subProgress(p, contractEnd, 1.0);
      const finP = easeInOutCubic(finRaw);
      const swayY = Math.sin(finRaw * Math.PI * 2) * 0.018;
      const balancedFin: Record<OurRole, Coord> = {
        GK: { x: 0.5, y: 0.92 },
        LCB: { x: 0.34, y: 0.74 },
        RCB: { x: 0.66, y: 0.74 },
        CM: { x: 0.5, y: 0.55 },
        LW: { x: 0.14, y: 0.45 + swayY },
        RW: { x: 0.86, y: 0.45 - swayY },
        ST: { x: 0.5, y: 0.24 },
      };

      for (const role of OUR_ROLES) {
        ourPos[role] = mixCoord(WALL4_OUR[role], balancedFin[role], finP);
      }

      const spotPulse = 0.76 + 0.24 * Math.sin(timeSec * 8.0);
      ourHalo.LW = spotPulse;
      ourHalo.RW = spotPulse;
      spotlightConeStrength =
        easeOutExpo(subProgress(p, contractEnd, contractEnd + 0.14)) *
        (0.85 + 0.15 * Math.sin(timeSec * 5.0));

      lines.push(
        {
          from: ourPos.LW,
          to: ourPos.CM,
          color: 'gold',
          dashed: true,
          width: 3,
          opacity: 0.65,
          progress: 1,
        },
        {
          from: ourPos.CM,
          to: ourPos.RW,
          color: 'gold',
          dashed: true,
          width: 3,
          opacity: 0.65,
          progress: 1,
        }
      );
    }

    for (let i = 0; i < oppPos.length; i++) {
      oppPos[i] = { ...OPP_BASE[i]! };
    }
    ball = { x: 0.5, y: 0.5, z: 0, scale: 1, opacity: 0.85, isShot: false, trail: [] };
  }

  // Continuous subtle micro camera breathing so the frame is NEVER static > 1.5s
  const breathYaw = Math.sin(timeSec * 1.15) * 0.75;
  const breathPitch = Math.cos(timeSec * 0.88) * 0.55;
  const breathZoom = Math.sin(timeSec * 0.72) * 0.01;

  const camera: Camera3D = {
    pitchDeg: Math.max(30, Math.min(84, pitchDeg + breathPitch)),
    yawDeg: yawDeg + breathYaw,
    zoom: cameraZoom + breathZoom,
    panX,
    panY,
    shakeX,
    shakeY,
  };

  const tokens: TokenVisual[] = [
    ...oppPos.map((c, idx) => ({
      id: `opp-${idx + 1}`,
      team: 'opponent' as const,
      label: '',
      x: c.x,
      y: c.y,
      dangerLevel: oppDanger[idx] ?? 0,
      goldHalo: 0,
      dangerRing: oppRing[idx] ?? 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: sceneIndex === 5 ? 0.45 : 0.94,
    })),
    ...OUR_ROLES.map((role) => ({
      id: `our-${role.toLowerCase()}`,
      team: 'gold' as const,
      label: role,
      x: ourPos[role].x,
      y: ourPos[role].y,
      dangerLevel: 0,
      goldHalo: ourHalo[role],
      dangerRing: ourDangerRing[role],
      facingRad: ourFacing[role],
      trail: ourTrails[role],
      opacity: 1,
    })),
  ];

  const subtitleSentence = subtitleLines[sceneIndex] ?? '';
  const activeCaptionChunk = resolveActiveCaptionChunk(
    subtitleSentence,
    startSec,
    endSec,
    timeSec,
    sceneIndex,
    p
  );

  return {
    timeSec,
    totalDurationSec,
    progress01,
    sceneIndex,
    localProgress: p,
    topCallout,
    topCalloutTone,
    topCalloutPopScale,
    subtitleText: subtitleSentence,
    activeCaptionChunk,
    showGrass231Watermark,
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength,
    rewindEffectStrength,
    goalFlashOpacity,
    netRippleStrength,
    energyWallStrength,
    energyWallPoints,
    spotlightConeStrength,
    passPreviews,
    turfBadges,
    tokens,
    ball,
    lines,
    polygons,
    corridor,
    arrows,
  };
}
