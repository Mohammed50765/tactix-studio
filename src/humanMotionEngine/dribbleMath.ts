import { DribbleStyle } from './types';

export interface DribblePhysicsTuning {
  desiredAheadM: number;
  touchTriggerAheadM: number;
  cooldownSec: number;
  pushMultiplier: number;
  pushAdditiveMps: number;
  sideBiasM: number;
  curveSpin: number;
  maxLeashM: number;
  isHeavyKnock: boolean;
  heavyTouchRecoverySec: number;
  label: string;
}

export interface DribbleStepInput {
  style: DribbleStyle;
  ownerSpeedMps: number;
  turnRateDegPerSec: number;
  stridePhase: number;
  forwardDistM: number;
  lateralDistM: number;
  nearestOpponentDistM: number;
  nearestOpponentLatSign: number;
  activeRightSide: boolean;
  rightFootTouchWindow: boolean;
  leftFootTouchWindow: boolean;
}

const SUPPORTED_DRIBBLE_STYLES = new Set<DribbleStyle>([
  'close-control',
  'sprint-push',
  'inside-cut',
  'outside-cut',
  'body-feint',
  'stepover',
  'stop-and-go',
  'cut-inside',
  'cut-outside',
  'shield-carry',
  'turn-with-ball',
  'beat-defender',
  'double-touch',
  'ball-roll',
  'heavy-touch-recover',
]);

function clampFiniteInput(value: number, fallback: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

/**
 * Resolves authentic football dribbling mechanics across all 13 discrete dribble styles
 * (close-control with alternating L/R boot weave, sprint push, inside/outside cut,
 * direction change, body feint, stepover, stop-and-go hesitation, cut-inside, cut-outside,
 * shield-carry, turn-with-ball, beat-defender, and heavy-touch knock-ahead + recovery).
 */
export function resolveDribblePhysicsTuning(input: DribbleStepInput): DribblePhysicsTuning {
  // Keep hot-path normalization allocation-free: static style lookup and scalar locals only.
  const style = SUPPORTED_DRIBBLE_STYLES.has(input.style) ? input.style : 'close-control';
  const ownerSpeedMps = clampFiniteInput(input.ownerSpeedMps, 0, 0, 8.4);
  const turnRateDegPerSec = clampFiniteInput(input.turnRateDegPerSec, 0, -360, 360);
  const stridePhase = clampFiniteInput(input.stridePhase, 0, 0, 1);
  const nearestOpponentDistM = clampFiniteInput(input.nearestOpponentDistM, 100, 0, 100);
  const nearestOpponentLatSign = clampFiniteInput(input.nearestOpponentLatSign, 0, -1, 1);
  const activeRightSide = input.activeRightSide === true;
  const rightFootTouchWindow = input.rightFootTouchWindow === true;
  const leftFootTouchWindow = input.leftFootTouchWindow === true;
  const speedFrac = Math.min(1, ownerSpeedMps / 8.4);
  const alternatingSign = leftFootTouchWindow ? -0.07 : rightFootTouchWindow ? 0.07 : 0.03;
  const turnSign =
    turnRateDegPerSec < -14 ? -1 : turnRateDegPerSec > 14 ? 1 : 0;

  switch (style) {
    case 'close-control':
      return {
        desiredAheadM: 0.48 + speedFrac * 0.08,
        touchTriggerAheadM: 0.48 + speedFrac * 0.06,
        cooldownSec: ownerSpeedMps > 4.8 ? 0.22 : 0.26,
        pushMultiplier: 1.12 + 0.06 * speedFrac,
        pushAdditiveMps: 0.46,
        sideBiasM: alternatingSign,
        curveSpin: turnSign * 0.9,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Close-control L/R weave dribble',
      };

    case 'sprint-push':
      return {
        desiredAheadM: 0.52 + speedFrac * 0.07,
        touchTriggerAheadM: 0.50 + speedFrac * 0.05,
        cooldownSec: 0.24,
        pushMultiplier: 1.18,
        pushAdditiveMps: 0.55,
        sideBiasM: 0.04,
        curveSpin: 0,
        maxLeashM: 0.64,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Sprint push knock-ahead',
      };

    case 'inside-cut': {
      const cutSign = turnSign !== 0 ? turnSign : -1;
      return {
        desiredAheadM: 0.47,
        touchTriggerAheadM: 0.49,
        cooldownSec: 0.16,
        pushMultiplier: 1.1,
        pushAdditiveMps: 0.42,
        sideBiasM: cutSign * 0.11,
        curveSpin: cutSign * -1.8,
        maxLeashM: 0.62,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Inside-foot directional cut',
      };
    }

    case 'outside-cut': {
      const outSign = turnSign !== 0 ? turnSign : 1;
      return {
        desiredAheadM: 0.5 + speedFrac * 0.06,
        touchTriggerAheadM: 0.5,
        cooldownSec: 0.19,
        pushMultiplier: 1.14,
        pushAdditiveMps: 0.48,
        sideBiasM: outSign * 0.11,
        curveSpin: outSign * 1.6,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Outside-boot cut & burst',
      };
    }

    case 'body-feint': {
      const evadeSign = nearestOpponentDistM < 4.5 ? -nearestOpponentLatSign : 1;
      return {
        desiredAheadM: 0.49 + speedFrac * 0.06,
        touchTriggerAheadM: 0.49,
        cooldownSec: 0.2,
        pushMultiplier: 1.16,
        pushAdditiveMps: 0.5,
        sideBiasM: evadeSign * 0.12,
        curveSpin: evadeSign * 1.4,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Body-feint evasion dribble',
      };
    }

    case 'stepover': {
      const evadeSign = nearestOpponentDistM < 5.0 ? -nearestOpponentLatSign : -1;
      return {
        desiredAheadM: 0.49 + speedFrac * 0.06,
        touchTriggerAheadM: 0.49,
        cooldownSec: 0.22,
        pushMultiplier: 1.16,
        pushAdditiveMps: 0.52,
        sideBiasM: evadeSign * 0.12,
        curveSpin: evadeSign * 1.6,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Stepover fake & burst',
      };
    }

    case 'stop-and-go': {
      const isHesitationBeat =
        stridePhase > 0.36 && stridePhase < 0.62 && ownerSpeedMps < 3.6;
      return {
        desiredAheadM: isHesitationBeat ? 0.45 : 0.54 + speedFrac * 0.05,
        touchTriggerAheadM: isHesitationBeat ? 0.46 : 0.52,
        cooldownSec: isHesitationBeat ? 0.24 : 0.2,
        pushMultiplier: isHesitationBeat ? 0.88 : 1.18,
        pushAdditiveMps: isHesitationBeat ? 0.18 : 0.54,
        sideBiasM: 0.04,
        curveSpin: 0,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Stop-and-go hesitation dribble',
      };
    }

    case 'cut-inside':
      return {
        desiredAheadM: 0.48,
        touchTriggerAheadM: 0.49,
        cooldownSec: 0.18,
        pushMultiplier: 1.12,
        pushAdditiveMps: 0.46,
        sideBiasM: (activeRightSide ? -1 : 1) * 0.11,
        curveSpin: (activeRightSide ? -1 : 1) * -1.8,
        maxLeashM: 0.62,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Cut inside onto shooting foot',
      };

    case 'cut-outside':
      return {
        desiredAheadM: 0.51 + speedFrac * 0.06,
        touchTriggerAheadM: 0.5,
        cooldownSec: 0.2,
        pushMultiplier: 1.16,
        pushAdditiveMps: 0.52,
        sideBiasM: (activeRightSide ? 1 : -1) * 0.11,
        curveSpin: (activeRightSide ? 1 : -1) * 1.4,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Cut outside into space',
      };

    case 'shield-carry':
      return {
        desiredAheadM: 0.46,
        touchTriggerAheadM: 0.48,
        cooldownSec: 0.16,
        pushMultiplier: 1.04,
        pushAdditiveMps: 0.26,
        sideBiasM: -nearestOpponentLatSign * 0.12,
        curveSpin: 0,
        maxLeashM: 0.60,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Shielded close carry',
      };

    case 'turn-with-ball':
      return {
        desiredAheadM: 0.46,
        touchTriggerAheadM: 0.48,
        cooldownSec: 0.15,
        pushMultiplier: 1.06,
        pushAdditiveMps: 0.3,
        sideBiasM: turnSign !== 0 ? turnSign * 0.08 : -0.08,
        curveSpin: turnSign * 1.2,
        maxLeashM: 0.61,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Turn & spin away with ball',
      };

    case 'beat-defender': {
      const evadeSign = nearestOpponentDistM < 5.5 ? -nearestOpponentLatSign : 1;
      return {
        desiredAheadM: 0.52 + speedFrac * 0.06,
        touchTriggerAheadM: 0.5,
        cooldownSec: 0.2,
        pushMultiplier: 1.18,
        pushAdditiveMps: 0.55,
        sideBiasM: evadeSign * 0.12,
        curveSpin: evadeSign * 1.6,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Beat defender 1v1',
      };
    }

    case 'double-touch':
      return {
        desiredAheadM: 0.48,
        touchTriggerAheadM: 0.49,
        cooldownSec: 0.13,
        pushMultiplier: 1.08,
        pushAdditiveMps: 0.36,
        sideBiasM: Math.sin(stridePhase * Math.PI * 4) * 0.17,
        curveSpin: 0,
        maxLeashM: 0.62,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Double-touch left-right escape',
      };

    case 'ball-roll':
      return {
        desiredAheadM: 0.44,
        touchTriggerAheadM: 0.46,
        cooldownSec: 0.11,
        pushMultiplier: 1.04,
        pushAdditiveMps: 0.24,
        sideBiasM: Math.sin(stridePhase * Math.PI * 2) * 0.19,
        curveSpin: 0,
        maxLeashM: 0.60,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Sole ball-roll across body',
      };

    case 'heavy-touch-recover':
      return {
        // This is a deliberate release from close control, not another 0.5m micro-touch.
        desiredAheadM: 2.3 + speedFrac * 0.35,
        touchTriggerAheadM: 0.52,
        cooldownSec: 0.48,
        pushMultiplier: 1.22,
        pushAdditiveMps: 1.8,
        sideBiasM: 0.06,
        curveSpin: 0,
        maxLeashM: 2.8,
        isHeavyKnock: true,
        heavyTouchRecoverySec: 0.52,
        label: 'Heavy knock-on 2.3m + sprint recovery',
      };

    default:
      // Defensive exhaustiveness fallback for future dribble styles.
      return {
        desiredAheadM: 0.48 + speedFrac * 0.08,
        touchTriggerAheadM: 0.48 + speedFrac * 0.06,
        cooldownSec: ownerSpeedMps > 4.8 ? 0.22 : 0.26,
        pushMultiplier: 1.12 + 0.06 * speedFrac,
        pushAdditiveMps: 0.46,
        sideBiasM: alternatingSign,
        curveSpin: turnSign * 0.9,
        maxLeashM: 0.63,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Close-control fallback',
      };
  }
}

/**
 * Selects natural active dribble style automatically when scenario doesn't specify one,
 * reacting to carrier speed, turning rate, and nearby defenders.
 */
export function selectContextualDribbleStyle(params: {
  explicitStyle?: DribbleStyle | null;
  speedMps: number;
  turnRateDegPerSec: number;
  isShielding?: boolean;
  nearestOpponentDistM: number;
}): DribbleStyle {
  if (params.explicitStyle) return params.explicitStyle;
  if (params.isShielding) return 'shield-carry';
  if (Math.abs(params.turnRateDegPerSec) > 105) return 'turn-with-ball';
  if (Math.abs(params.turnRateDegPerSec) > 55) return 'inside-cut';
  if (params.nearestOpponentDistM < 2.8 && params.speedMps > 2.2) return 'beat-defender';
  if (params.speedMps > 5.8) return 'sprint-push';
  return 'close-control';
}
