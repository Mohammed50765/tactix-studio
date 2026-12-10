import { DEFAULT_TACTIC_CARDS, PhaseId, TacticCard, TOTAL_DURATION_SEC, getActiveCard } from './cards';

export type PositionRole = 'GK' | 'LCB' | 'RCB' | 'CDM' | 'LW' | 'RW' | 'ST';

export interface PlayerTokenState {
  id: string;
  team: 'gold' | 'opponent';
  jersey: number;
  role?: PositionRole;
  /** Normalized pitch space u in [0..1] (left->right), v in [0..1] (top->bottom) */
  u: number;
  v: number;
  opacity: number;
  scale: number;
  dropOffsetPx: number;
  rippleProgress: number; // 0..1 when landing in intro, -1 otherwise
  haloStrength: number; // 0..1 golden spotlight/halo
  crimsonHaloStrength: number; // 0..1 alert ring
  dimmed: boolean;
}

export interface BallState {
  u: number;
  v: number;
  scale: number;
  opacity: number;
  trail: Array<{ u: number; v: number }>;
}

export interface TacticalLine {
  from: { u: number; v: number };
  to: { u: number; v: number };
  color: 'gold' | 'crimson' | 'safety';
  dashed: boolean;
  progress: number; // 0..1
  opacity: number;
  width: number;
  pulse?: boolean;
}

export interface TacticalArrow {
  points: Array<{ u: number; v: number }>;
  color: 'gold' | 'crimson';
  dashed: boolean;
  progress: number; // 0..1
  opacity: number;
  width: number;
  glow: boolean;
}

export interface TacticalPolygon {
  points: Array<{ u: number; v: number }>;
  color: 'gold' | 'crimson';
  fillOpacity: number;
  strokeOpacity: number;
}

export interface FloatingCallout {
  u: number;
  v: number;
  text: string;
  tone: 'gold' | 'crimson' | 'neutral';
  opacity: number;
  scale: number;
  /** Optional canvas Y override for bottom-of-pitch CTA pill */
  absoluteCanvasY?: number;
}

export interface CrimsonZoneCircle {
  u: number;
  v: number;
  radiusNorm: number;
  opacity: number;
  pulsePhase: number;
}

export interface HexShieldEffect {
  u: number;
  v: number;
  opacity: number;
  scale: number;
}

export interface TacticsFrameState {
  timeSec: number;
  phaseId: PhaseId;
  activeCard: TacticCard;
  tiltDeg: number; // 52 -> 0 during intro, 0 afterward
  pitchPanU: number; // subtle camera framing pan in u-space
  shakeOffsetPx: { x: number; y: number };
  tokens: PlayerTokenState[];
  ball: BallState;
  lines: TacticalLine[];
  arrows: TacticalArrow[];
  polygons: TacticalPolygon[];
  crimsonZones: CrimsonZoneCircle[];
  hexShield: HexShieldEffect | null;
  goalFlashOpacity: number; // 0..1 for Card 05 goal celebration
  callouts: FloatingCallout[];
}

export function clamp01(val: number): number {
  if (val <= 0) return 0;
  if (val >= 1) return 1;
  return val;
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

export function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function windowProgress(timeSec: number, startSec: number, endSec: number): number {
  if (endSec <= startSec) return timeSec >= endSec ? 1 : 0;
  return clamp01((timeSec - startSec) / (endSec - startSec));
}

function mixPos(
  a: { u: number; v: number },
  b: { u: number; v: number },
  t: number
): { u: number; v: number } {
  return { u: lerp(a.u, b.u, t), v: lerp(a.v, b.v, t) };
}

function quadraticBezier(
  p0: { u: number; v: number },
  p1: { u: number; v: number },
  p2: { u: number; v: number },
  t: number
): { u: number; v: number } {
  const mt = 1 - t;
  return {
    u: mt * mt * p0.u + 2 * mt * t * p1.u + t * t * p2.u,
    v: mt * mt * p0.v + 2 * mt * t * p1.v + t * t * p2.v,
  };
}

interface Coord {
  u: number;
  v: number;
}

const GOLD_META: Array<{ id: string; jersey: number; role: PositionRole }> = [
  { id: 'g-gk', jersey: 1, role: 'GK' },
  { id: 'g-lcb', jersey: 4, role: 'LCB' },
  { id: 'g-rcb', jersey: 5, role: 'RCB' },
  { id: 'g-cdm', jersey: 6, role: 'CDM' },
  { id: 'g-lw', jersey: 7, role: 'LW' },
  { id: 'g-rw', jersey: 11, role: 'RW' },
  { id: 'g-st', jersey: 9, role: 'ST' },
];

const FORMATION_231: Record<PositionRole, Coord> = {
  GK: { u: 0.5, v: 0.91 },
  LCB: { u: 0.29, v: 0.74 },
  RCB: { u: 0.71, v: 0.74 },
  CDM: { u: 0.5, v: 0.55 },
  LW: { u: 0.16, v: 0.44 },
  RW: { u: 0.84, v: 0.44 },
  ST: { u: 0.5, v: 0.24 },
};

const CHAOS_GOLD: Record<PositionRole, Coord> = {
  GK: { u: 0.52, v: 0.9 },
  LCB: { u: 0.64, v: 0.56 },
  RCB: { u: 0.86, v: 0.61 },
  CDM: { u: 0.73, v: 0.48 },
  LW: { u: 0.69, v: 0.37 },
  RW: { u: 0.88, v: 0.45 },
  ST: { u: 0.8, v: 0.31 },
};

const OPPONENTS_BASE: Coord[] = [
  { u: 0.5, v: 0.08 },
  { u: 0.28, v: 0.22 },
  { u: 0.72, v: 0.22 },
  { u: 0.5, v: 0.32 },
  { u: 0.2, v: 0.41 },
  { u: 0.8, v: 0.41 },
  { u: 0.5, v: 0.51 },
];

const OPPONENTS_CHAOS: Coord[] = [
  { u: 0.5, v: 0.08 },
  { u: 0.64, v: 0.39 },
  { u: 0.78, v: 0.59 },
  { u: 0.91, v: 0.53 },
  { u: 0.26, v: 0.44 }, // Left-wing runner ready to punish empty flank
  { u: 0.62, v: 0.49 },
  { u: 0.87, v: 0.34 },
];

function computeMicroShake(timeSec: number, windows: Array<[number, number]>, amp = 2.5): { x: number; y: number } {
  for (const [s, e] of windows) {
    if (timeSec >= s && timeSec <= e) {
      const env = 1 - windowProgress(timeSec, s, e);
      const x = Math.sin(timeSec * 82.0) * amp * env;
      const y = Math.cos(timeSec * 67.0 + 0.9) * amp * 0.85 * env;
      return { x, y };
    }
  }
  return { x: 0, y: 0 };
}

export function evaluateTacticsFrame(
  rawTimeSec: number,
  cards: TacticCard[] = DEFAULT_TACTIC_CARDS
): TacticsFrameState {
  const t = Math.max(0, Math.min(TOTAL_DURATION_SEC, rawTimeSec));
  const activeCard = getActiveCard(t, cards);

  const lines: TacticalLine[] = [];
  const arrows: TacticalArrow[] = [];
  const polygons: TacticalPolygon[] = [];
  const crimsonZones: CrimsonZoneCircle[] = [];
  const callouts: FloatingCallout[] = [];
  let hexShield: HexShieldEffect | null = null;
  let goalFlashOpacity = 0;
  let tiltDeg = 0;
  let pitchPanU = 0;

  const goldPos: Record<PositionRole, Coord> = {
    GK: { ...FORMATION_231.GK },
    LCB: { ...FORMATION_231.LCB },
    RCB: { ...FORMATION_231.RCB },
    CDM: { ...FORMATION_231.CDM },
    LW: { ...FORMATION_231.LW },
    RW: { ...FORMATION_231.RW },
    ST: { ...FORMATION_231.ST },
  };
  const goldScale: Record<PositionRole, number> = {
    GK: 1,
    LCB: 1,
    RCB: 1,
    CDM: 1,
    LW: 1,
    RW: 1,
    ST: 1,
  };
  const goldOpacity: Record<PositionRole, number> = {
    GK: 1,
    LCB: 1,
    RCB: 1,
    CDM: 1,
    LW: 1,
    RW: 1,
    ST: 1,
  };
  const goldDropPx: Record<PositionRole, number> = {
    GK: 0,
    LCB: 0,
    RCB: 0,
    CDM: 0,
    LW: 0,
    RW: 0,
    ST: 0,
  };
  const goldRipple: Record<PositionRole, number> = {
    GK: -1,
    LCB: -1,
    RCB: -1,
    CDM: -1,
    LW: -1,
    RW: -1,
    ST: -1,
  };
  const goldHalo: Record<PositionRole, number> = {
    GK: 0,
    LCB: 0,
    RCB: 0,
    CDM: 0,
    LW: 0,
    RW: 0,
    ST: 0,
  };
  const goldCrimsonHalo: Record<PositionRole, number> = {
    GK: 0,
    LCB: 0,
    RCB: 0,
    CDM: 0,
    LW: 0,
    RW: 0,
    ST: 0,
  };
  const goldDimmed: Record<PositionRole, boolean> = {
    GK: false,
    LCB: false,
    RCB: false,
    CDM: false,
    LW: false,
    RW: false,
    ST: false,
  };

  const oppPos: Coord[] = OPPONENTS_BASE.map((p) => ({ ...p }));
  const oppOpacity: number[] = OPPONENTS_BASE.map(() => 0.92);

  let ballPos: Coord = { u: 0.5, v: 0.5 };
  let ballScale = 1;
  let ballOpacity = 1;
  const ballTrail: Coord[] = [];

  // =========================================================================
  // INTRO (0.0s – 2.5s): 3D tilted pitch flattening + staggered gold drop-in
  // =========================================================================
  if (t < 2.5) {
    if (t < 1.4) {
      tiltDeg = 52;
    } else {
      const flattenP = easeInOutCubic(windowProgress(t, 1.4, 2.5));
      tiltDeg = lerp(52, 0, flattenP);
    }

    const dropStarts: Record<PositionRole, number> = {
      GK: 0.3,
      LCB: 0.45,
      RCB: 0.6,
      CDM: 0.75,
      LW: 0.9,
      RW: 1.05,
      ST: 1.2,
    };

    for (const meta of GOLD_META) {
      const s = dropStarts[meta.role];
      const p = windowProgress(t, s, s + 0.42);
      if (p <= 0) {
        goldOpacity[meta.role] = 0;
        goldDropPx[meta.role] = -120;
      } else {
        const eased = easeOutBack(p);
        goldOpacity[meta.role] = clamp01(p * 2.4);
        goldDropPx[meta.role] = lerp(-125, 0, clamp01(eased));
        goldScale[meta.role] = lerp(1.22, 1.0, clamp01(p));
      }
      const rip = windowProgress(t, s + 0.34, s + 0.98);
      goldRipple[meta.role] = rip > 0 && rip < 1 ? rip : -1;
    }

    // Lock pulse at 2.2s
    if (t >= 2.15 && t <= 2.5) {
      const lockP = windowProgress(t, 2.15, 2.5);
      const glow = Math.sin(lockP * Math.PI);
      for (const meta of GOLD_META) {
        goldHalo[meta.role] = glow * 0.75;
      }
    }

    // Opponents appear gently near end of intro
    const oppFade = easeInOutCubic(windowProgress(t, 1.7, 2.45));
    for (let i = 0; i < oppOpacity.length; i++) {
      oppOpacity[i] = oppFade * 0.65;
    }

    ballOpacity = easeInOutCubic(windowProgress(t, 1.4, 2.1));
    ballPos = { u: 0.5, v: 0.5 };
  }
  // =========================================================================
  // CARD 01 (2.5s – 7.0s): Chaos Clump + Empty Left Half Danger
  // =========================================================================
  else if (t < 7.0) {
    const clumpP = easeInOutCubic(windowProgress(t, 2.5, 3.3));
    const jitterFreq = 5.4;

    for (const meta of GOLD_META) {
      const target = CHAOS_GOLD[meta.role];
      const base = mixPos(FORMATION_231[meta.role], target, clumpP);
      // Subtle frantic ball-chasing jitter for field players near right wing
      const isClumped = meta.role !== 'GK';
      const jx = isClumped ? Math.sin(t * jitterFreq + meta.jersey) * 0.011 * clumpP : 0;
      const jy = isClumped ? Math.cos(t * (jitterFreq * 0.85) + meta.jersey * 2) * 0.01 * clumpP : 0;
      goldPos[meta.role] = { u: base.u + jx, v: base.v + jy };
    }

    for (let i = 0; i < oppPos.length; i++) {
      const origin = OPPONENTS_BASE[i] ?? { u: 0.5, v: 0.3 };
      const target = OPPONENTS_CHAOS[i] ?? origin;
      oppPos[i] = mixPos(origin, target, clumpP);
    }

    // Ball trapped inside right sideline pile
    ballPos = {
      u: lerp(0.5, 0.79, clumpP) + Math.sin(t * 9) * 0.006,
      v: lerp(0.5, 0.48, clumpP) + Math.cos(t * 8) * 0.006,
    };

    // Pulsing crimson chaos ring
    const ringIn = easeOutExpo(windowProgress(t, 2.7, 3.3));
    crimsonZones.push({
      u: 0.77,
      v: 0.46,
      radiusNorm: 0.195 * lerp(0.7, 1.0, ringIn),
      opacity: ringIn * 0.9,
      pulsePhase: (t - 2.5) * 3.8,
    });

    if (t < 5.3) {
      const tagIn = easeOutExpo(windowProgress(t, 2.85, 3.3));
      const tagOut = 1 - windowProgress(t, 4.9, 5.3);
      callouts.push({
        u: 0.76,
        v: 0.25,
        text: 'فوضى!',
        tone: 'crimson',
        opacity: tagIn * tagOut,
        scale: lerp(0.85, 1.0, tagIn),
      });
    }

    // 4.8s - 7.0s: Pan slight left & draw crimson diagonal danger arrow across empty left half
    if (t >= 4.75) {
      const dangerP = windowProgress(t, 4.8, 6.7);
      const slideP = easeInOutCubic(windowProgress(t, 4.8, 5.6));
      pitchPanU = lerp(0, 0.045, slideP);

      // Left-wing opponent sprints into massive empty left channel
      const runnerP = easeInOutCubic(windowProgress(t, 4.95, 6.8));
      oppPos[4] = mixPos({ u: 0.26, v: 0.44 }, { u: 0.22, v: 0.78 }, runnerP);

      const arrowDraw = easeOutExpo(windowProgress(t, 4.85, 5.95));
      arrows.push({
        points: [
          { u: 0.65, v: 0.47 },
          { u: 0.36, v: 0.56 },
          { u: 0.23, v: 0.85 },
        ],
        color: 'crimson',
        dashed: true,
        progress: arrowDraw,
        opacity: clamp01(dangerP * 2.5),
        width: 7,
        glow: true,
      });

      const emptyLabelIn = easeOutExpo(windowProgress(t, 5.05, 5.5));
      callouts.push({
        u: 0.26,
        v: 0.64,
        text: 'مساحة مكشوفة!',
        tone: 'crimson',
        opacity: emptyLabelIn,
        scale: lerp(0.9, 1.0, emptyLabelIn),
      });
    }
  }
  // =========================================================================
  // CARD 02 (7.0s – 12.0s): Snap to Symmetrical 2-3-1 + Golden Geometry
  // =========================================================================
  else if (t < 12.0) {
    const snapP = easeOutExpo(windowProgress(t, 7.0, 8.35));

    for (const meta of GOLD_META) {
      goldPos[meta.role] = mixPos(CHAOS_GOLD[meta.role], FORMATION_231[meta.role], snapP);
    }

    const oppResetOrigin = OPPONENTS_CHAOS.map((p, idx) => (idx === 4 ? { u: 0.22, v: 0.78 } : p));
    for (let i = 0; i < oppPos.length; i++) {
      const origin = oppResetOrigin[i] ?? { u: 0.5, v: 0.3 };
      const target = OPPONENTS_BASE[i] ?? origin;
      oppPos[i] = mixPos(origin, target, snapP);
      oppOpacity[i] = 0.75;
    }

    // Ball snaps cleanly to CDM pivot
    ballPos = mixPos({ u: 0.79, v: 0.48 }, { u: 0.5, v: 0.51 }, snapP);

    // 8.8s – 12.0s: Sequential golden dashed lines + diamond + CDM halo
    if (t >= 8.8) {
      const l1 = easeOutExpo(windowProgress(t, 8.8, 9.45));
      const l2 = easeOutExpo(windowProgress(t, 9.35, 10.05));
      const l3 = easeOutExpo(windowProgress(t, 9.95, 10.85));

      // Back 2 link (LCB - RCB)
      lines.push({
        from: FORMATION_231.LCB,
        to: FORMATION_231.RCB,
        color: 'gold',
        dashed: true,
        progress: l1,
        opacity: 0.85,
        width: 4,
      });

      // Mid 3 links (LW - CDM - RW)
      lines.push({
        from: FORMATION_231.LW,
        to: FORMATION_231.CDM,
        color: 'gold',
        dashed: true,
        progress: l2,
        opacity: 0.85,
        width: 4,
      });
      lines.push({
        from: FORMATION_231.CDM,
        to: FORMATION_231.RW,
        color: 'gold',
        dashed: true,
        progress: l2,
        opacity: 0.85,
        width: 4,
      });

      // Diamond links to ST (LW - ST - RW)
      lines.push({
        from: FORMATION_231.LW,
        to: FORMATION_231.ST,
        color: 'gold',
        dashed: true,
        progress: l3,
        opacity: 0.78,
        width: 3.5,
      });
      lines.push({
        from: FORMATION_231.RW,
        to: FORMATION_231.ST,
        color: 'gold',
        dashed: true,
        progress: l3,
        opacity: 0.78,
        width: 3.5,
      });

      // Pulsing golden halo highlights CDM pivot
      const haloIn = clamp01(windowProgress(t, 9.8, 10.4));
      goldHalo.CDM = haloIn * (0.65 + 0.35 * Math.sin((t - 9.8) * 5.2));
      if (t >= 10.1) {
        const cdmTagIn = easeOutExpo(windowProgress(t, 10.1, 10.6));
        callouts.push({
          u: 0.5,
          v: 0.635,
          text: 'محور الارتكاز 👑',
          tone: 'gold',
          opacity: cdmTagIn,
          scale: lerp(0.9, 1.0, cdmTagIn),
        });
      }
    }
  }
  // =========================================================================
  // CARD 03 (12.0s – 17.5s): 2-1-3 Attack + LCB/RCB Red-Line Safety Rule
  // =========================================================================
  else if (t < 17.5) {
    const attack213: Record<PositionRole, Coord> = {
      GK: { u: 0.5, v: 0.89 },
      LCB: { u: 0.3, v: 0.73 },
      RCB: { u: 0.7, v: 0.69 },
      CDM: { u: 0.5, v: 0.49 },
      LW: { u: 0.1, v: 0.25 },
      RW: { u: 0.9, v: 0.25 },
      ST: { u: 0.5, v: 0.17 },
    };

    const expandP = easeInOutCubic(windowProgress(t, 12.0, 14.3));
    for (const meta of GOLD_META) {
      goldPos[meta.role] = mixPos(FORMATION_231[meta.role], attack213[meta.role], expandP);
    }

    // 14.8s - 17.5s: RCB steps forward while LCB drops 2 steps back
    if (t >= 14.8) {
      const balanceP = easeInOutCubic(windowProgress(t, 14.8, 16.0));
      goldPos.RCB = mixPos(attack213.RCB, { u: 0.66, v: 0.55 }, balanceP);
      goldPos.LCB = mixPos(attack213.LCB, { u: 0.34, v: 0.8 }, balanceP);

      // Elastic glowing red-gold safety bar connecting LCB and RCB
      lines.push({
        from: goldPos.LCB,
        to: goldPos.RCB,
        color: 'safety',
        dashed: false,
        progress: balanceP,
        opacity: 0.95,
        width: 5.5,
        pulse: true,
      });

      const warnIn = easeOutExpo(windowProgress(t, 15.1, 15.65));
      callouts.push({
        u: 0.5,
        v: 0.68,
        text: 'خط أحمر 🔒 ممنوع الصعود معاً',
        tone: 'crimson',
        opacity: warnIn,
        scale: lerp(0.88, 1.0, warnIn),
      });
    }

    // Opponents shift back compactly defending box
    const oppDefend: Coord[] = [
      { u: 0.5, v: 0.07 },
      { u: 0.33, v: 0.17 },
      { u: 0.67, v: 0.17 },
      { u: 0.5, v: 0.26 },
      { u: 0.24, v: 0.32 },
      { u: 0.76, v: 0.32 },
      { u: 0.52, v: 0.42 },
    ];
    for (let i = 0; i < oppPos.length; i++) {
      const origin = OPPONENTS_BASE[i] ?? { u: 0.5, v: 0.3 };
      const target = oppDefend[i] ?? origin;
      oppPos[i] = mixPos(origin, target, expandP);
      oppOpacity[i] = 0.78;
    }

    // Ball passing sequence: GK -> RCB -> CDM -> RW
    const gkOrigin = { u: 0.5, v: 0.86 };
    const rcbSpot = { u: 0.7, v: 0.68 };
    const cdmSpot = { u: 0.5, v: 0.49 };
    const rwSpot = { u: 0.87, v: 0.26 };

    if (t < 12.85) {
      const p = easeOutExpo(windowProgress(t, 12.1, 12.8));
      ballPos = mixPos(gkOrigin, rcbSpot, p);
      ballScale = 1 + Math.sin(p * Math.PI) * 0.22;
      if (p > 0.05 && p < 0.95) ballTrail.push(mixPos(gkOrigin, rcbSpot, Math.max(0, p - 0.18)));
    } else if (t < 13.7) {
      const p = easeOutExpo(windowProgress(t, 12.95, 13.65));
      ballPos = mixPos(rcbSpot, cdmSpot, p);
      ballScale = 1 + Math.sin(p * Math.PI) * 0.22;
      if (p > 0.05 && p < 0.95) ballTrail.push(mixPos(rcbSpot, cdmSpot, Math.max(0, p - 0.18)));
    } else if (t < 14.8) {
      const p = easeOutExpo(windowProgress(t, 13.8, 14.6));
      ballPos = mixPos(cdmSpot, rwSpot, p);
      ballScale = 1 + Math.sin(p * Math.PI) * 0.24;
      if (p > 0.05 && p < 0.95) ballTrail.push(mixPos(cdmSpot, rwSpot, Math.max(0, p - 0.18)));
    } else {
      ballPos = { u: 0.87, v: 0.26 };
    }

    // Passing triangles glow subtly (CDM-RW-ST and CDM-LW-ST)
    const triFade = clamp01(windowProgress(t, 13.0, 14.1));
    polygons.push({
      points: [goldPos.CDM, goldPos.RW, goldPos.ST],
      color: 'gold',
      fillOpacity: triFade * 0.09,
      strokeOpacity: triFade * 0.55,
    });
    polygons.push({
      points: [goldPos.CDM, goldPos.LW, goldPos.ST],
      color: 'gold',
      fillOpacity: triFade * 0.05,
      strokeOpacity: triFade * 0.35,
    });
  }
  // =========================================================================
  // CARD 04 (17.5s – 23.0s): 3-Second Defense + Frozen LW Counter Trap
  // =========================================================================
  else if (t < 23.0) {
    const start04: Record<PositionRole, Coord> = {
      GK: { u: 0.5, v: 0.89 },
      LCB: { u: 0.34, v: 0.8 },
      RCB: { u: 0.66, v: 0.55 },
      CDM: { u: 0.5, v: 0.49 },
      LW: { u: 0.1, v: 0.25 }, // Stays frozen upfield!
      RW: { u: 0.9, v: 0.25 },
      ST: { u: 0.5, v: 0.17 },
    };

    const target04: Record<PositionRole, Coord> = {
      GK: { u: 0.5, v: 0.91 },
      LCB: { u: 0.34, v: 0.77 },
      RCB: { u: 0.62, v: 0.75 },
      CDM: { u: 0.5, v: 0.62 },
      LW: { u: 0.12, v: 0.25 }, // Lazy! Doesn't track back
      RW: { u: 0.79, v: 0.69 }, // Sprints back fast!
      ST: { u: 0.52, v: 0.39 },
    };

    const recoverP = easeInOutCubic(windowProgress(t, 17.8, 20.1));
    for (const meta of GOLD_META) {
      goldPos[meta.role] = mixPos(start04[meta.role], target04[meta.role], recoverP);
    }

    // Turnover crimson flash ring on RW at 17.5s
    if (t < 18.6) {
      const flashP = windowProgress(t, 17.5, 18.5);
      crimsonZones.push({
        u: 0.87,
        v: 0.26,
        radiusNorm: lerp(0.06, 0.16, easeOutExpo(flashP)),
        opacity: (1 - flashP) * 0.95,
        pulsePhase: flashP * 4,
      });
    }

    // Golden dashed recovery track for RW
    if (t >= 17.7 && t < 20.8) {
      const trackFade = t < 20.1 ? 1 : 1 - windowProgress(t, 20.1, 20.8);
      arrows.push({
        points: [
          { u: 0.89, v: 0.27 },
          { u: 0.85, v: 0.48 },
          { u: 0.79, v: 0.67 },
        ],
        color: 'gold',
        dashed: true,
        progress: easeOutExpo(windowProgress(t, 17.75, 19.3)),
        opacity: trackFade * 0.9,
        width: 5,
        glow: true,
      });
    }

    // Glowing hexagonal shield in front of CDM ("قفل العمق")
    if (t >= 18.6) {
      const shieldIn = easeOutExpo(windowProgress(t, 18.6, 19.4));
      hexShield = {
        u: 0.5,
        v: 0.555,
        opacity: shieldIn * (t >= 20.4 ? 0.55 : 0.95),
        scale: lerp(0.7, 1.0, shieldIn),
      };
      if (t < 20.7) {
        callouts.push({
          u: 0.5,
          v: 0.46,
          text: 'قفل العمق',
          tone: 'gold',
          opacity: shieldIn * (1 - windowProgress(t, 20.1, 20.7)),
          scale: 0.95,
        });
      }
    }

    // Opponents recover ball & launch counter down exposed left wing
    const oppStart: Coord[] = [
      { u: 0.5, v: 0.07 },
      { u: 0.33, v: 0.17 },
      { u: 0.67, v: 0.17 },
      { u: 0.5, v: 0.26 },
      { u: 0.24, v: 0.32 },
      { u: 0.76, v: 0.32 },
      { u: 0.52, v: 0.42 },
    ];
    const oppCounterEnd: Coord[] = [
      { u: 0.5, v: 0.08 },
      { u: 0.35, v: 0.21 },
      { u: 0.66, v: 0.21 },
      { u: 0.5, v: 0.36 },
      { u: 0.17, v: 0.79 }, // Opponent left-channel sprinter exploits LW absence!
      { u: 0.74, v: 0.38 },
      { u: 0.46, v: 0.5 },
    ];
    const counterP = easeInOutCubic(windowProgress(t, 19.8, 22.7));
    for (let i = 0; i < oppPos.length; i++) {
      const origin = oppStart[i] ?? { u: 0.5, v: 0.3 };
      const target = oppCounterEnd[i] ?? origin;
      oppPos[i] = mixPos(origin, target, counterP);
      oppOpacity[i] = 0.85;
    }

    // Ball passes from turnover (0.87,0.26) -> central opp (0.50,0.36) -> left wing counter
    if (t < 19.9) {
      const p = easeInOutCubic(windowProgress(t, 17.6, 19.8));
      ballPos = mixPos({ u: 0.87, v: 0.26 }, { u: 0.48, v: 0.37 }, p);
    } else {
      const p = easeInOutCubic(windowProgress(t, 19.9, 22.7));
      ballPos = mixPos({ u: 0.48, v: 0.37 }, { u: 0.19, v: 0.77 }, p);
      if (p > 0.05 && p < 0.95) ballTrail.push(mixPos({ u: 0.48, v: 0.37 }, { u: 0.19, v: 0.77 }, p - 0.15));
    }

    // 20.2s - 23.0s: Spotlight hits frozen LW ("المتفرّج 😴") + Crimson counter arrow
    if (t >= 20.2) {
      const spotP = easeOutExpo(windowProgress(t, 20.2, 20.8));
      for (const meta of GOLD_META) {
        if (meta.role !== 'LW') {
          goldDimmed[meta.role] = true;
        }
      }
      goldCrimsonHalo.LW = spotP * (0.7 + 0.3 * Math.sin((t - 20.2) * 6));

      callouts.push({
        u: 0.16,
        v: 0.145,
        text: 'المتفرّج 😴',
        tone: 'crimson',
        opacity: spotP,
        scale: lerp(0.88, 1.0, spotP),
      });

      const trapArrowP = easeOutExpo(windowProgress(t, 20.35, 21.6));
      arrows.push({
        points: [
          { u: 0.36, v: 0.39 },
          { u: 0.2, v: 0.56 },
          { u: 0.17, v: 0.84 },
        ],
        color: 'crimson',
        dashed: false,
        progress: trapArrowP,
        opacity: 0.96,
        width: 7.5,
        glow: true,
      });

      const gapLabelIn = easeOutExpo(windowProgress(t, 20.9, 21.5));
      callouts.push({
        u: 0.24,
        v: 0.62,
        text: 'ثغرة المرتدة!',
        tone: 'crimson',
        opacity: gapLabelIn,
        scale: lerp(0.9, 1.0, gapLabelIn),
      });
    }
  }
  // =========================================================================
  // CARD 05 (23.0s – 28.0s): Back-Post Wing Secret + Goal Flash
  // =========================================================================
  else if (t < 28.0) {
    const setupP = easeInOutCubic(windowProgress(t, 23.0, 23.8));

    const start05: Record<PositionRole, Coord> = {
      GK: { u: 0.5, v: 0.91 },
      LCB: { u: 0.34, v: 0.75 },
      RCB: { u: 0.64, v: 0.68 },
      CDM: { u: 0.5, v: 0.51 },
      LW: { u: 0.14, v: 0.31 },
      RW: { u: 0.86, v: 0.31 },
      ST: { u: 0.53, v: 0.21 }, // Pins central defender near spot
    };

    const runP = easeInOutCubic(windowProgress(t, 23.6, 26.25));
    const lwBackPost = quadraticBezier(
      start05.LW,
      { u: 0.22, v: 0.19 },
      { u: 0.36, v: 0.14 },
      runP
    );

    goldPos.GK = start05.GK;
    goldPos.LCB = start05.LCB;
    goldPos.RCB = start05.RCB;
    goldPos.CDM = start05.CDM;
    goldPos.RW = mixPos({ u: 0.84, v: 0.35 }, start05.RW, setupP);
    goldPos.ST = mixPos(start05.ST, { u: 0.57, v: 0.19 }, runP * 0.5);
    goldPos.LW = lwBackPost;

    // Defenders pulled toward ball on right flank (2 defenders!)
    const oppGoalSetup: Coord[] = [
      { u: 0.58, v: 0.065 }, // GK shifted slightly toward near post!
      { u: 0.74, v: 0.26 }, // Defender 1 pulled right to RW
      { u: 0.65, v: 0.33 }, // Defender 2 pulled right to RW
      { u: 0.54, v: 0.19 }, // Defender pinned by ST
      { u: 0.31, v: 0.33 },
      { u: 0.79, v: 0.47 },
      { u: 0.45, v: 0.45 },
    ];
    for (let i = 0; i < oppPos.length; i++) {
      const spot = oppGoalSetup[i] ?? { u: 0.5, v: 0.3 };
      oppPos[i] = { u: spot.u, v: spot.v };
      oppOpacity[i] = 0.82;
    }

    // Bold curved glowing golden arrow showing LW diagonal back-post run
    const arrowDraw = easeOutExpo(windowProgress(t, 23.35, 25.1));
    arrows.push({
      points: [
        { u: 0.15, v: 0.3 },
        { u: 0.22, v: 0.2 },
        { u: 0.35, v: 0.145 },
      ],
      color: 'gold',
      dashed: false,
      progress: arrowDraw,
      opacity: 0.96,
      width: 7.5,
      glow: true,
    });

    if (t < 26.2) {
      const tagIn = easeOutExpo(windowProgress(t, 23.7, 24.3));
      callouts.push({
        u: 0.28,
        v: 0.095,
        text: 'مهاجم ثاني 🎯',
        tone: 'gold',
        opacity: tagIn,
        scale: lerp(0.9, 1.0, tagIn),
      });
    }

    // Ball choreography:
    // 23.0-25.5: on RW foot; 25.5-26.25: crisp cutback RW -> LW; 26.25-26.65: finish LW -> Top Net!
    if (t < 25.5) {
      ballPos = { u: 0.83, v: 0.3 };
    } else if (t < 26.25) {
      const passP = easeOutExpo(windowProgress(t, 25.5, 26.22));
      ballPos = mixPos({ u: 0.83, v: 0.3 }, { u: 0.38, v: 0.14 }, passP);
      ballScale = 1 + Math.sin(passP * Math.PI) * 0.2;
      if (passP > 0.05) ballTrail.push(mixPos({ u: 0.83, v: 0.3 }, { u: 0.38, v: 0.14 }, Math.max(0, passP - 0.18)));
    } else if (t < 26.7) {
      const shotP = easeOutExpo(windowProgress(t, 26.24, 26.65));
      ballPos = mixPos({ u: 0.38, v: 0.14 }, { u: 0.44, v: 0.012 }, shotP);
      ballScale = 1 + Math.sin(shotP * Math.PI) * 0.28;
      ballTrail.push(mixPos({ u: 0.38, v: 0.14 }, { u: 0.44, v: 0.012 }, Math.max(0, shotP - 0.25)));
      goldHalo.LW = 0.95;
    } else {
      ballPos = { u: 0.44, v: 0.012 };
      const flashP = windowProgress(t, 26.55, 27.95);
      goalFlashOpacity = Math.sin(clamp01(flashP * 1.4) * Math.PI) * (1 - flashP * 0.4);
      goldHalo.LW = 1 - flashP * 0.5;
      callouts.push({
        u: 0.44,
        v: 0.075,
        text: 'هدف حاسم! ⚽🔥',
        tone: 'gold',
        opacity: clamp01(1 - (flashP - 0.7) * 3),
        scale: lerp(0.92, 1.06, Math.min(1, flashP * 3)),
      });
    }
  }
  // =========================================================================
  // CARD 06 (28.0s – 33.0s): Final 2-Minute Chaos Flip (1-3-2) + High Press
  // =========================================================================
  else {
    const flip132: Record<PositionRole, Coord> = {
      GK: { u: 0.5, v: 0.72 }, // Sweeper Keeper!
      LCB: { u: 0.5, v: 0.58 }, // Lone anchor defender
      RCB: { u: 0.82, v: 0.41 }, // Surges high!
      CDM: { u: 0.48, v: 0.38 }, // Joins high midfield band
      LW: { u: 0.16, v: 0.39 },
      RW: { u: 0.65, v: 0.19 }, // Second striker!
      ST: { u: 0.35, v: 0.19 },
    };

    const start06: Record<PositionRole, Coord> = {
      GK: { u: 0.5, v: 0.91 },
      LCB: { u: 0.34, v: 0.75 },
      RCB: { u: 0.64, v: 0.68 },
      CDM: { u: 0.5, v: 0.51 },
      LW: { u: 0.36, v: 0.14 },
      RW: { u: 0.86, v: 0.31 },
      ST: { u: 0.57, v: 0.19 },
    };

    const morphP = easeInOutCubic(windowProgress(t, 28.0, 30.1));
    for (const meta of GOLD_META) {
      goldPos[meta.role] = mixPos(start06[meta.role], flip132[meta.role], morphP);
    }

    // Opponents pinned deep inside own box
    const oppPinned: Coord[] = [
      { u: 0.5, v: 0.065 },
      { u: 0.29, v: 0.14 },
      { u: 0.71, v: 0.14 },
      { u: 0.49, v: 0.18 },
      { u: 0.21, v: 0.27 },
      { u: 0.78, v: 0.27 },
      { u: 0.5, v: 0.31 },
    ];
    for (let i = 0; i < oppPos.length; i++) {
      const origin = OPPONENTS_BASE[i] ?? { u: 0.5, v: 0.3 };
      const target = oppPinned[i] ?? origin;
      oppPos[i] = mixPos(origin, target, morphP);
      oppOpacity[i] = 0.8;
    }

    ballPos = mixPos({ u: 0.48, v: 0.38 }, { u: 0.36, v: 0.21 }, morphP);

    // Multiple forward high-pressure golden arrows
    const pressDraw = easeOutExpo(windowProgress(t, 28.6, 30.2));
    arrows.push(
      {
        points: [
          { u: 0.16, v: 0.36 },
          { u: 0.21, v: 0.23 },
        ],
        color: 'gold',
        dashed: false,
        progress: pressDraw,
        opacity: 0.92,
        width: 5.5,
        glow: true,
      },
      {
        points: [
          { u: 0.48, v: 0.35 },
          { u: 0.49, v: 0.21 },
        ],
        color: 'gold',
        dashed: false,
        progress: pressDraw,
        opacity: 0.92,
        width: 5.5,
        glow: true,
      },
      {
        points: [
          { u: 0.82, v: 0.37 },
          { u: 0.76, v: 0.23 },
        ],
        color: 'gold',
        dashed: false,
        progress: pressDraw,
        opacity: 0.92,
        width: 5.5,
        glow: true,
      }
    );

    if (t >= 28.8) {
      const badgeIn = easeOutExpo(windowProgress(t, 28.8, 29.4));
      callouts.push({
        u: 0.5,
        v: 0.1,
        text: 'ضغط عالي 🔥',
        tone: 'gold',
        opacity: badgeIn,
        scale: lerp(0.9, 1.0, badgeIn),
      });
      callouts.push({
        u: 0.5,
        v: 0.83,
        text: 'حارس ليبرو',
        tone: 'neutral',
        opacity: badgeIn,
        scale: lerp(0.9, 1.0, badgeIn),
      });
      goldHalo.GK = 0.55 * badgeIn;
    }

    // 30.5s - 33.0s: Glowing save-prompt pill neatly below pitch
    if (t >= 30.5) {
      const saveIn = easeOutExpo(windowProgress(t, 30.5, 31.1));
      callouts.push({
        u: 0.5,
        v: 1.0,
        text: 'احفظ الخطة لفريقك قبل المباراة 🔖',
        tone: 'gold',
        opacity: saveIn,
        scale: lerp(0.92, 1.0, saveIn),
        absoluteCanvasY: 1592,
      });
    }
  }

  const shakeOffsetPx = computeMicroShake(
    t,
    [
      [4.95, 5.35],
      [17.5, 17.85],
      [26.5, 26.9],
    ],
    2.5
  );

  const tokens: PlayerTokenState[] = [
    ...GOLD_META.map((meta) => ({
      id: meta.id,
      team: 'gold' as const,
      jersey: meta.jersey,
      role: meta.role,
      u: goldPos[meta.role].u,
      v: goldPos[meta.role].v,
      opacity: goldOpacity[meta.role],
      scale: goldScale[meta.role],
      dropOffsetPx: goldDropPx[meta.role],
      rippleProgress: goldRipple[meta.role],
      haloStrength: goldHalo[meta.role],
      crimsonHaloStrength: goldCrimsonHalo[meta.role],
      dimmed: goldDimmed[meta.role],
    })),
    ...oppPos.map((pos, idx) => ({
      id: `opp-${idx + 1}`,
      team: 'opponent' as const,
      jersey: idx + 1,
      u: pos.u,
      v: pos.v,
      opacity: oppOpacity[idx] ?? 0.85,
      scale: 1,
      dropOffsetPx: 0,
      rippleProgress: -1,
      haloStrength: 0,
      crimsonHaloStrength: 0,
      dimmed: activeCard.id === '04' && t >= 20.2 && idx !== 4,
    })),
  ];

  return {
    timeSec: t,
    phaseId: activeCard.id,
    activeCard,
    tiltDeg,
    pitchPanU,
    shakeOffsetPx,
    tokens,
    ball: {
      u: ballPos.u,
      v: ballPos.v,
      scale: ballScale,
      opacity: ballOpacity,
      trail: ballTrail,
    },
    lines,
    arrows,
    polygons,
    crimsonZones,
    hexShield,
    goalFlashOpacity,
    callouts,
  };
}
