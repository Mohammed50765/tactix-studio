import {
  GoalDimensionsSpec,
  MAYDAN_3D_PITCH_BOUNDS,
  PerformanceQualityPreset,
  PitchZoneBounds,
  StadiumPresentationMode,
  TeamSide,
} from './types';

export interface MaydanArenaDimensions {
  pitchWidthM: number;
  pitchLengthM: number;
  apronRxM: number;
  apronRzM: number;
  lowerTierInnerRxM: number;
  lowerTierInnerRzM: number;
  lowerTierOuterRxM: number;
  lowerTierOuterRzM: number;
  lowerTierMinYM: number;
  lowerTierMaxYM: number;
  upperTierInnerRxM: number;
  upperTierInnerRzM: number;
  upperTierOuterRxM: number;
  upperTierOuterRzM: number;
  upperTierMinYM: number;
  upperTierMaxYM: number;
  exteriorShellRxM: number;
  exteriorShellRzM: number;
  exteriorMaxHeightM: number;
  roofOculusRxM: number;
  roofOculusRzM: number;
  roofOculusHeightM: number;
  goalWidthM: number;
  goalHeightM: number;
  goalDepthM: number;
  goalLineZM: number;
}

export const MAYDAN_ARENA_DIMENSIONS: MaydanArenaDimensions = {
  pitchWidthM: 42.0,
  pitchLengthM: 62.0,
  apronRxM: 28.5,
  apronRzM: 39.5,
  lowerTierInnerRxM: 29.0,
  lowerTierInnerRzM: 40.0,
  lowerTierOuterRxM: 41.5,
  lowerTierOuterRzM: 52.5,
  lowerTierMinYM: 1.15,
  lowerTierMaxYM: 8.4,
  upperTierInnerRxM: 42.4,
  upperTierInnerRzM: 53.4,
  upperTierOuterRxM: 56.5,
  upperTierOuterRzM: 67.5,
  upperTierMinYM: 9.6,
  upperTierMaxYM: 19.4,
  exteriorShellRxM: 62.5,
  exteriorShellRzM: 73.5,
  exteriorMaxHeightM: 24.4,
  roofOculusRxM: 31.5,
  roofOculusRzM: 43.0,
  roofOculusHeightM: 21.8,
  goalWidthM: 7.32,
  goalHeightM: 2.44,
  goalDepthM: 1.95,
  goalLineZM: 28.6,
};

export interface StadiumPresentationLightingConfig {
  mode: StadiumPresentationMode;
  clearColorHex: string;
  fogDensity: number;
  ambientIntensity: number;
  keyLightIntensity: number;
  fillLightIntensity: number;
  rimLightIntensity: number;
  facadeEmissiveIntensity: number;
  floodlightEmissiveIntensity: number;
  ledBoardEmissiveIntensity: number;
  crowdVisibilityAlpha: number;
  exteriorShellDimFactor: number;
  tacticalGridAlpha: number;
}

export const STADIUM_PRESENTATION_CONFIGS: Record<
  StadiumPresentationMode,
  StadiumPresentationLightingConfig
> = {
  cinematic: {
    mode: 'cinematic',
    clearColorHex: '#090B0E',
    fogDensity: 0.0022,
    ambientIntensity: 0.88,
    keyLightIntensity: 1.95,
    fillLightIntensity: 0.65,
    rimLightIntensity: 0.72,
    facadeEmissiveIntensity: 0.25,
    floodlightEmissiveIntensity: 0.2,
    ledBoardEmissiveIntensity: 0.0,
    crowdVisibilityAlpha: 0.18,
    exteriorShellDimFactor: 0.0,
    tacticalGridAlpha: 0.14,
  },
  tactical: {
    mode: 'tactical',
    clearColorHex: '#090B0E',
    fogDensity: 0.0014,
    ambientIntensity: 1.02,
    keyLightIntensity: 1.38,
    fillLightIntensity: 0.78,
    rimLightIntensity: 0.24,
    facadeEmissiveIntensity: 0.0,
    floodlightEmissiveIntensity: 0.0,
    ledBoardEmissiveIntensity: 0.0,
    crowdVisibilityAlpha: 0.0,
    exteriorShellDimFactor: 0.0,
    tacticalGridAlpha: 0.34,
  },
};

export interface StadiumSightlineReport {
  pitchClearanceValid: boolean;
  oculusClearsPlayablePitch: boolean;
  exteriorClearsUpperBowl: boolean;
  tacticalOverviewUnobstructed: boolean;
}

/**
 * Pure architectural verification helper ensuring MAYDAN ARENA's oval bowl, stands,
 * and roof oculus leave the playable pitch and elevated tactical cameras 100% unobstructed.
 */
export function validateMaydanArenaSightlines(
  dims: MaydanArenaDimensions = MAYDAN_ARENA_DIMENSIONS
): StadiumSightlineReport {
  const pitchClearanceValid =
    dims.pitchWidthM * 0.5 >= MAYDAN_3D_PITCH_BOUNDS.halfWidthM + 1.5 &&
    dims.pitchLengthM * 0.5 >= MAYDAN_3D_PITCH_BOUNDS.halfLengthM + 1.5 &&
    dims.lowerTierInnerRxM > dims.pitchWidthM * 0.5 + 5.0 &&
    dims.lowerTierInnerRzM > dims.pitchLengthM * 0.5 + 6.0;

  const oculusClearsPlayablePitch =
    dims.roofOculusRxM > MAYDAN_3D_PITCH_BOUNDS.halfWidthM + 10.0 &&
    dims.roofOculusRzM > MAYDAN_3D_PITCH_BOUNDS.halfLengthM + 11.0;

  const exteriorClearsUpperBowl =
    dims.exteriorShellRxM > dims.upperTierOuterRxM + 3.0 &&
    dims.exteriorShellRzM > dims.upperTierOuterRzM + 3.0 &&
    dims.exteriorMaxHeightM > dims.upperTierMaxYM + 2.0;

  // Verify tactical_overview camera (radius=25.5, beta=0.62 -> horiz ~14.8m, height ~21.7m) sits inside oculus
  const camHoriz = 25.5 * Math.sin(0.62);
  const tacticalOverviewUnobstructed =
    camHoriz < dims.roofOculusRxM - 4.0 && camHoriz < dims.roofOculusRzM - 4.0;

  return {
    pitchClearanceValid,
    oculusClearsPlayablePitch,
    exteriorClearsUpperBowl,
    tacticalOverviewUnobstructed,
  };
}

export function getStadiumDetailBudgets(preset: PerformanceQualityPreset): {
  ovalSegments: number;
  exteriorRibCount: number;
  showSkyDome: boolean;
  showRoofTrusses: boolean;
} {
  if (preset === 'android-mobile') {
    return {
      ovalSegments: 40,
      exteriorRibCount: 20,
      showSkyDome: true,
      showRoofTrusses: false,
    };
  }
  if (preset === 'balanced') {
    return {
      ovalSegments: 52,
      exteriorRibCount: 28,
      showSkyDome: true,
      showRoofTrusses: true,
    };
  }
  return {
    ovalSegments: 64,
    exteriorRibCount: 36,
    showSkyDome: true,
    showRoofTrusses: true,
  };
}

export interface ArenaFieldDimensions {
  pitchWidthM: number;
  pitchLengthM: number;
  goalWidthM: number;
  goalHeightM: number;
  goalDepthM: number;
  goalLineZM: number;
}

export function resolveArenaFieldDimensions(
  pitchBounds?: PitchZoneBounds,
  goalDims?: GoalDimensionsSpec
): ArenaFieldDimensions {
  const halfW = pitchBounds?.halfWidthM ?? MAYDAN_3D_PITCH_BOUNDS.halfWidthM;
  const halfL = pitchBounds?.halfLengthM ?? MAYDAN_3D_PITCH_BOUNDS.halfLengthM;
  return {
    pitchWidthM: halfW * 2,
    pitchLengthM: halfL * 2,
    goalWidthM: goalDims?.widthM ?? MAYDAN_ARENA_DIMENSIONS.goalWidthM,
    goalHeightM: goalDims?.heightM ?? MAYDAN_ARENA_DIMENSIONS.goalHeightM,
    goalDepthM: goalDims?.depthM ?? MAYDAN_ARENA_DIMENSIONS.goalDepthM,
    goalLineZM: halfL,
  };
}

export interface GoalMouthBounds {
  /** Which team defends this goal */
  defendingTeam: TeamSide;
  /** Which team attacks into this goal */
  attackingTeam: TeamSide;
  centerX: number;
  goalLineZ: number;
  backNetZ: number;
  halfWidthM: number;
  heightM: number;
  depthM: number;
  outwardSignZ: -1 | 1;
}

/**
 * Single authoritative world coordinate convention for MAYDAN 3D:
 * - Metric Y-up, center spot at (0, 0, 0)
 * - Home defends -halfLengthM and attacks +halfLengthM (+1)
 * - Away defends +halfLengthM and attacks -halfLengthM (-1)
 */
export function getTeamAttackDir(team: TeamSide): 1 | -1 {
  return team === 'home' ? 1 : -1;
}

export function resolveGoalDimensions(
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS,
  goalDims?: GoalDimensionsSpec
): GoalDimensionsSpec {
  if (
    goalDims &&
    Number.isFinite(goalDims.widthM) && goalDims.widthM > 1 &&
    Number.isFinite(goalDims.heightM) && goalDims.heightM > 0.5 &&
    Number.isFinite(goalDims.depthM) && goalDims.depthM > 0.4
  ) {
    return goalDims;
  }
  // Proportional fallback consistent with 5v5 / 6v6 / 7v7 presets
  if (bounds.halfLengthM <= 20.5) return { widthM: 4.0, heightM: 2.0, depthM: 1.4 };
  if (bounds.halfLengthM <= 25.0) return { widthM: 5.0, heightM: 2.15, depthM: 1.6 };
  return {
    widthM: MAYDAN_ARENA_DIMENSIONS.goalWidthM,
    heightM: MAYDAN_ARENA_DIMENSIONS.goalHeightM,
    depthM: MAYDAN_ARENA_DIMENSIONS.goalDepthM,
  };
}

export function getGoalMouthBounds(
  defendingTeam: TeamSide,
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS,
  goalDims?: GoalDimensionsSpec
): GoalMouthBounds {
  const dims = resolveGoalDimensions(bounds, goalDims);
  const outwardSignZ: -1 | 1 = defendingTeam === 'home' ? -1 : 1;
  const goalLineZ = outwardSignZ * bounds.halfLengthM;
  return {
    defendingTeam,
    attackingTeam: defendingTeam === 'home' ? 'away' : 'home',
    centerX: 0,
    goalLineZ,
    backNetZ: goalLineZ + outwardSignZ * dims.depthM,
    halfWidthM: dims.widthM * 0.5,
    heightM: dims.heightM,
    depthM: dims.depthM,
    outwardSignZ,
  };
}

export function getTeamGoalPositions(
  team: TeamSide,
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS,
  goalDims?: GoalDimensionsSpec
): {
  ownGoalPos: { x: number; y: number; z: number };
  opponentGoalPos: { x: number; y: number; z: number };
  attackDir: 1 | -1;
  opponentGoalMouth: GoalMouthBounds;
  ownGoalMouth: GoalMouthBounds;
} {
  const ownGoalMouth = getGoalMouthBounds(team, bounds, goalDims);
  const opponentGoalMouth = getGoalMouthBounds(team === 'home' ? 'away' : 'home', bounds, goalDims);
  return {
    ownGoalPos: { x: 0, y: 0, z: ownGoalMouth.goalLineZ },
    opponentGoalPos: { x: 0, y: 0, z: opponentGoalMouth.goalLineZ },
    attackDir: getTeamAttackDir(team),
    opponentGoalMouth,
    ownGoalMouth,
  };
}


