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

/**
 * Resolves authentic football dribbling mechanics across all 13 discrete dribble styles
 * (close-control with alternating L/R boot weave, sprint push, inside/outside cut,
 * direction change, body feint, stepover, stop-and-go hesitation, cut-inside, cut-outside,
 * shield-carry, turn-with-ball, beat-defender, and heavy-touch knock-ahead + recovery).
 */
export function resolveDribblePhysicsTuning(input: DribbleStepInput): DribblePhysicsTuning {
  const safeNumber = (value: number, fallback: number, min: number, max: number): number =>
    Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  const supportedStyles: DribbleStyle[] = [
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
    'heavy-touch-recover',
  ];
  const safeInput: DribbleStepInput = {
    ...input,
    style: supportedStyles.includes(safeInput.style) ? safeInput.style : 'close-control',
    ownerSpeedMps: safeNumber(safeInput.ownerSpeedMps, 0, 0, 8.4),
    turnRateDegPerSec: safeNumber(safeInput.turnRateDegPerSec, 0, -360, 360),
    stridePhase: safeNumber(safeInput.stridePhase, 0, 0, 1),
    forwardDistM: safeNumber(safeInput.forwardDistM, 0, -20, 20),
    lateralDistM: safeNumber(safeInput.lateralDistM, 0, -20, 20),
    nearestOpponentDistM: safeNumber(safeInput.nearestOpponentDistM, 100, 0, 100),
    nearestOpponentLatSign: safeNumber(safeInput.nearestOpponentLatSign, 0, -1, 1),
    activeRightSide: safeInput.activeRightSide === true,
    rightFootTouchWindow: safeInput.rightFootTouchWindow === true,
    leftFootTouchWindow: safeInput.leftFootTouchWindow === true,
  };
  const speedFrac = Math.min(1, safeInput.ownerSpeedMps / 8.4);
  const alternatingSign = safeInput.leftFootTouchWindow ? -0.14 : safeInput.rightFootTouchWindow ? 0.14 : 0.08;
  const turnSign =
    safeInput.turnRateDegPerSec < -14 ? -1 : safeInput.turnRateDegPerSec > 14 ? 1 : 0;

  switch (safeInput.style) {
    case 'close-control':
      return {
        desiredAheadM: 0.62 + speedFrac * 0.24,
        touchTriggerAheadM: 0.64 + speedFrac * 0.22,
        cooldownSec: safeInput.ownerSpeedMps > 4.8 ? 0.25 : 0.29,
        pushMultiplier: 1.2 + 0.08 * speedFrac,
        pushAdditiveMps: 0.62,
        sideBiasM: alternatingSign,
        curveSpin: turnSign * 1.1,
        maxLeashM: 1.22,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Close-control L/R weave dribble',
      };

    case 'sprint-push':
      return {
        desiredAheadM: 1.04 + speedFrac * 0.34,
        touchTriggerAheadM: 0.88 + speedFrac * 0.22,
        cooldownSec: 0.34,
        pushMultiplier: 1.32,
        pushAdditiveMps: 0.92,
        sideBiasM: 0.12,
        curveSpin: 0,
        maxLeashM: 1.65,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Sprint push knock-ahead',
      };

    case 'inside-cut': {
      const cutSign = turnSign !== 0 ? turnSign : -1;
      return {
        desiredAheadM: 0.55,
        touchTriggerAheadM: 0.59,
        cooldownSec: 0.17,
        pushMultiplier: 1.14,
        pushAdditiveMps: 0.52,
        sideBiasM: cutSign * 0.24,
        curveSpin: cutSign * -2.2,
        maxLeashM: 1.05,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Inside-foot directional cut',
      };
    }

    case 'outside-cut': {
      const outSign = turnSign !== 0 ? turnSign : 1;
      return {
        desiredAheadM: 0.72 + speedFrac * 0.18,
        touchTriggerAheadM: 0.72,
        cooldownSec: 0.21,
        pushMultiplier: 1.24,
        pushAdditiveMps: 0.68,
        sideBiasM: outSign * 0.26,
        curveSpin: outSign * 2.0,
        maxLeashM: 1.24,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Outside-boot cut & burst',
      };
    }

    case 'body-feint': {
      const evadeSign = safeInput.nearestOpponentDistM < 4.5 ? -safeInput.nearestOpponentLatSign : 1;
      return {
        desiredAheadM: 0.66 + speedFrac * 0.16,
        touchTriggerAheadM: 0.66,
        cooldownSec: 0.22,
        pushMultiplier: 1.26,
        pushAdditiveMps: 0.72,
        sideBiasM: evadeSign * 0.28,
        curveSpin: evadeSign * 1.8,
        maxLeashM: 1.22,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Body-feint evasion dribble',
      };
    }

    case 'stepover': {
      // Hovering foot waves over ball, then explodes onto opposite side
      const evadeSign = safeInput.nearestOpponentDistM < 5.0 ? -safeInput.nearestOpponentLatSign : -1;
      return {
        desiredAheadM: 0.62 + speedFrac * 0.2,
        touchTriggerAheadM: 0.64,
        cooldownSec: 0.26,
        pushMultiplier: 1.28,
        pushAdditiveMps: 0.78,
        sideBiasM: evadeSign * 0.3,
        curveSpin: evadeSign * 2.1,
        maxLeashM: 1.28,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Stepover fake & burst',
      };
    }

    case 'stop-and-go': {
      const isHesitationBeat =
        safeInput.stridePhase > 0.36 && safeInput.stridePhase < 0.62 && safeInput.ownerSpeedMps < 3.6;
      return {
        desiredAheadM: isHesitationBeat ? 0.48 : 0.92 + speedFrac * 0.22,
        touchTriggerAheadM: isHesitationBeat ? 0.52 : 0.78,
        cooldownSec: isHesitationBeat ? 0.28 : 0.24,
        pushMultiplier: isHesitationBeat ? 0.85 : 1.34,
        pushAdditiveMps: isHesitationBeat ? 0.18 : 0.88,
        sideBiasM: 0.08,
        curveSpin: 0,
        maxLeashM: 1.38,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Stop-and-go hesitation dribble',
      };
    }

    case 'cut-inside':
      return {
        desiredAheadM: 0.62,
        touchTriggerAheadM: 0.64,
        cooldownSec: 0.19,
        pushMultiplier: 1.18,
        pushAdditiveMps: 0.62,
        sideBiasM: (safeInput.activeRightSide ? -1 : 1) * 0.25,
        curveSpin: (safeInput.activeRightSide ? -1 : 1) * -2.2,
        maxLeashM: 1.16,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Cut inside onto shooting foot',
      };

    case 'cut-outside':
      return {
        desiredAheadM: 0.78 + speedFrac * 0.22,
        touchTriggerAheadM: 0.76,
        cooldownSec: 0.22,
        pushMultiplier: 1.26,
        pushAdditiveMps: 0.74,
        sideBiasM: (safeInput.activeRightSide ? 1 : -1) * 0.24,
        curveSpin: (safeInput.activeRightSide ? 1 : -1) * 1.6,
        maxLeashM: 1.32,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Cut outside into space',
      };

    case 'shield-carry':
      return {
        desiredAheadM: 0.52,
        touchTriggerAheadM: 0.56,
        cooldownSec: 0.18,
        pushMultiplier: 1.04,
        pushAdditiveMps: 0.34,
        sideBiasM: -safeInput.nearestOpponentLatSign * 0.26,
        curveSpin: 0,
        maxLeashM: 0.92,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Shielded close carry',
      };

    case 'turn-with-ball':
      return {
        desiredAheadM: 0.52,
        touchTriggerAheadM: 0.56,
        cooldownSec: 0.16,
        pushMultiplier: 1.06,
        pushAdditiveMps: 0.38,
        sideBiasM: turnSign !== 0 ? turnSign * 0.14 : -0.14,
        curveSpin: turnSign * 1.4,
        maxLeashM: 0.95,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Turn & spin away with ball',
      };

    case 'beat-defender': {
      const evadeSign = safeInput.nearestOpponentDistM < 5.5 ? -safeInput.nearestOpponentLatSign : 1;
      return {
        desiredAheadM: 0.86 + speedFrac * 0.22,
        touchTriggerAheadM: 0.76,
        cooldownSec: 0.22,
        pushMultiplier: 1.3,
        pushAdditiveMps: 0.82,
        sideBiasM: evadeSign * 0.3,
        curveSpin: evadeSign * 2.1,
        maxLeashM: 1.38,
        isHeavyKnock: false,
        heavyTouchRecoverySec: 0,
        label: 'Beat defender 1v1',
      };
    }

    case 'heavy-touch-recover':
      return {
        desiredAheadM: 1.68 + speedFrac * 0.55,
        touchTriggerAheadM: 1.1,
        cooldownSec: 0.45,
        pushMultiplier: 1.48,
        pushAdditiveMps: 1.25,
        sideBiasM: 0.06,
        curveSpin: 0,
        maxLeashM: 2.35,
        isHeavyKnock: true,
        heavyTouchRecoverySec: 0.58,
        label: 'Heavy knock-ahead & sprint recovery',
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
