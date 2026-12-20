import {
  GoalDimensionsSpec,
  MatchFormatId,
  PitchZoneBounds,
  PlayerRole,
  ScenarioEventCommand,
  ScenarioPlayerSpec,
  TacticalScenarioDefinition,
  TeamSide,
} from './types';

export interface FormationSlotSpec {
  role: PlayerRole;
  jerseyNumber: number;
  /** Normalized across pitch width [-1..+1] (negative = left side, positive = right side) */
  xFrac: number;
  /** Normalized depth from own goal toward midfield [0..1] (0 = own goal line, 1 = halfway line) */
  zDepthFrac: number;
}

export interface MatchFormatPresetSpec {
  id: Exclude<MatchFormatId, 'custom'>;
  playersPerSide: number;
  totalPlayers: number;
  labelAr: string;
  labelEn: string;
  pitchWidthM: number;
  pitchLengthM: number;
  playableBounds: PitchZoneBounds;
  goalDimensions: GoalDimensionsSpec;
  formations: Record<string, FormationSlotSpec[]>;
  defaultHomeFormation: string;
  defaultAwayFormation: string;
}

export const MATCH_FORMAT_PRESETS: Record<
  Exclude<MatchFormatId, 'custom'>,
  MatchFormatPresetSpec
> = {
  '5v5': {
    id: '5v5',
    playersPerSide: 5,
    totalPlayers: 10,
    labelAr: '5 ضد 5 (10 لاعبين · ملعب صغير)',
    labelEn: '5v5 (10 Players · Compact Cage/Turf)',
    pitchWidthM: 28.0,
    pitchLengthM: 42.0,
    playableBounds: { halfWidthM: 13.0, halfLengthM: 19.6 },
    goalDimensions: { widthM: 4.0, heightM: 2.0, depthM: 1.4 },
    defaultHomeFormation: '1-2-1',
    defaultAwayFormation: '2-2',
    formations: {
      '2-2': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.07 },
        { role: 'CB', jerseyNumber: 4, xFrac: -0.34, zDepthFrac: 0.28 },
        { role: 'CB', jerseyNumber: 5, xFrac: 0.34, zDepthFrac: 0.28 },
        { role: 'CM', jerseyNumber: 8, xFrac: -0.44, zDepthFrac: 0.64 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.42, zDepthFrac: 0.72 },
      ],
      '1-2-1': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.07 },
        { role: 'CDM', jerseyNumber: 6, xFrac: 0.0, zDepthFrac: 0.26 },
        { role: 'LW', jerseyNumber: 7, xFrac: -0.58, zDepthFrac: 0.54 },
        { role: 'RW', jerseyNumber: 11, xFrac: 0.58, zDepthFrac: 0.54 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.0, zDepthFrac: 0.80 },
      ],
    },
  },
  '6v6': {
    id: '6v6',
    playersPerSide: 6,
    totalPlayers: 12,
    labelAr: '6 ضد 6 (12 لاعباً · ملعب متوسط)',
    labelEn: '6v6 (12 Players · Medium Pitch)',
    pitchWidthM: 34.0,
    pitchLengthM: 50.0,
    playableBounds: { halfWidthM: 15.8, halfLengthM: 23.4 },
    goalDimensions: { widthM: 5.0, heightM: 2.15, depthM: 1.6 },
    defaultHomeFormation: '2-2-1',
    defaultAwayFormation: '2-1-2',
    formations: {
      '2-2-1': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'LB', jerseyNumber: 3, xFrac: -0.38, zDepthFrac: 0.27 },
        { role: 'RB', jerseyNumber: 2, xFrac: 0.38, zDepthFrac: 0.27 },
        { role: 'LW', jerseyNumber: 7, xFrac: -0.52, zDepthFrac: 0.56 },
        { role: 'RW', jerseyNumber: 11, xFrac: 0.52, zDepthFrac: 0.56 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.0, zDepthFrac: 0.84 },
      ],
      '1-3-1': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'CB', jerseyNumber: 4, xFrac: 0.0, zDepthFrac: 0.24 },
        { role: 'LW', jerseyNumber: 7, xFrac: -0.56, zDepthFrac: 0.54 },
        { role: 'CM', jerseyNumber: 8, xFrac: 0.0, zDepthFrac: 0.50 },
        { role: 'RW', jerseyNumber: 11, xFrac: 0.56, zDepthFrac: 0.54 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.0, zDepthFrac: 0.84 },
      ],
      '2-1-2': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'CB', jerseyNumber: 4, xFrac: -0.36, zDepthFrac: 0.28 },
        { role: 'CB', jerseyNumber: 5, xFrac: 0.36, zDepthFrac: 0.28 },
        { role: 'CDM', jerseyNumber: 6, xFrac: 0.0, zDepthFrac: 0.52 },
        { role: 'ST', jerseyNumber: 9, xFrac: -0.34, zDepthFrac: 0.80 },
        { role: 'ST', jerseyNumber: 10, xFrac: 0.34, zDepthFrac: 0.80 },
      ],
    },
  },
  '7v7': {
    id: '7v7',
    playersPerSide: 7,
    totalPlayers: 14,
    labelAr: '7 ضد 7 (14 لاعباً · ملعب كبير)',
    labelEn: '7v7 (14 Players · Full 7-a-Side Pitch)',
    pitchWidthM: 42.0,
    pitchLengthM: 62.0,
    playableBounds: { halfWidthM: 19.2, halfLengthM: 29.2 },
    goalDimensions: { widthM: 6.0, heightM: 2.2, depthM: 1.85 },
    defaultHomeFormation: '3-2-1',
    defaultAwayFormation: '2-3-1',
    formations: {
      '2-3-1': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'CB', jerseyNumber: 5, xFrac: -0.34, zDepthFrac: 0.26 },
        { role: 'CB', jerseyNumber: 4, xFrac: 0.34, zDepthFrac: 0.26 },
        { role: 'LW', jerseyNumber: 7, xFrac: -0.56, zDepthFrac: 0.55 },
        { role: 'CM', jerseyNumber: 8, xFrac: 0.0, zDepthFrac: 0.50 },
        { role: 'RW', jerseyNumber: 11, xFrac: 0.56, zDepthFrac: 0.55 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.0, zDepthFrac: 0.84 },
      ],
      '3-2-1': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'LB', jerseyNumber: 3, xFrac: -0.54, zDepthFrac: 0.28 },
        { role: 'CB', jerseyNumber: 4, xFrac: 0.0, zDepthFrac: 0.24 },
        { role: 'RB', jerseyNumber: 2, xFrac: 0.54, zDepthFrac: 0.28 },
        { role: 'CM', jerseyNumber: 6, xFrac: -0.30, zDepthFrac: 0.55 },
        { role: 'CM', jerseyNumber: 10, xFrac: 0.30, zDepthFrac: 0.55 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.0, zDepthFrac: 0.84 },
      ],
      '2-1-2-1': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'CB', jerseyNumber: 5, xFrac: -0.34, zDepthFrac: 0.25 },
        { role: 'CB', jerseyNumber: 4, xFrac: 0.34, zDepthFrac: 0.25 },
        { role: 'CDM', jerseyNumber: 6, xFrac: 0.0, zDepthFrac: 0.44 },
        { role: 'LW', jerseyNumber: 7, xFrac: -0.48, zDepthFrac: 0.66 },
        { role: 'RW', jerseyNumber: 11, xFrac: 0.48, zDepthFrac: 0.66 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.0, zDepthFrac: 0.86 },
      ],
      '2-2-2': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'CB', jerseyNumber: 4, xFrac: -0.34, zDepthFrac: 0.26 },
        { role: 'CB', jerseyNumber: 5, xFrac: 0.34, zDepthFrac: 0.26 },
        { role: 'CM', jerseyNumber: 8, xFrac: -0.38, zDepthFrac: 0.54 },
        { role: 'CM', jerseyNumber: 10, xFrac: 0.38, zDepthFrac: 0.54 },
        { role: 'ST', jerseyNumber: 9, xFrac: -0.30, zDepthFrac: 0.82 },
        { role: 'ST', jerseyNumber: 11, xFrac: 0.30, zDepthFrac: 0.82 },
      ],
      '3-1-2': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'LB', jerseyNumber: 3, xFrac: -0.52, zDepthFrac: 0.27 },
        { role: 'CB', jerseyNumber: 4, xFrac: 0.0, zDepthFrac: 0.24 },
        { role: 'RB', jerseyNumber: 2, xFrac: 0.52, zDepthFrac: 0.27 },
        { role: 'CDM', jerseyNumber: 6, xFrac: 0.0, zDepthFrac: 0.50 },
        { role: 'ST', jerseyNumber: 10, xFrac: -0.30, zDepthFrac: 0.80 },
        { role: 'ST', jerseyNumber: 9, xFrac: 0.30, zDepthFrac: 0.80 },
      ],
    },
  },
};

export const REELS_PITCH_PRESETS: Record<
  Exclude<MatchFormatId, 'custom'>,
  {
    pitchLengthM: number;
    pitchWidthM: number;
    playableBounds: PitchZoneBounds;
    goalDimensions: GoalDimensionsSpec;
    defaultFormation: string;
  }
> = {
  '5v5': {
    pitchLengthM: 34.0,
    pitchWidthM: 20.0,
    playableBounds: { halfWidthM: 9.2, halfLengthM: 16.0 },
    goalDimensions: { widthM: 3.6, heightM: 2.0, depthM: 1.3 },
    defaultFormation: '1-2-1',
  },
  '6v6': {
    pitchLengthM: 40.0,
    pitchWidthM: 24.0,
    playableBounds: { halfWidthM: 11.2, halfLengthM: 18.8 },
    goalDimensions: { widthM: 4.4, heightM: 2.1, depthM: 1.5 },
    defaultFormation: '2-2-1',
  },
  '7v7': {
    pitchLengthM: 46.0,
    pitchWidthM: 28.0,
    playableBounds: { halfWidthM: 13.0, halfLengthM: 21.8 },
    goalDimensions: { widthM: 5.0, heightM: 2.2, depthM: 1.7 },
    defaultFormation: '3-2-1',
  },
};

export function getMatchFormatPreset(format: MatchFormatId): MatchFormatPresetSpec {
  if (format === '5v5' || format === '6v6' || format === '7v7') {
    return MATCH_FORMAT_PRESETS[format];
  }
  return MATCH_FORMAT_PRESETS['7v7'];
}

export function buildFormationPlayers(params: {
  format: Exclude<MatchFormatId, 'custom'>;
  team: TeamSide;
  formationName: string;
  idPrefix?: string;
  ballOwnerSlotIndex?: number;
}): ScenarioPlayerSpec[] {
  const preset = MATCH_FORMAT_PRESETS[params.format];
  const slots =
    preset.formations[params.formationName] ??
    preset.formations[
      params.team === 'home' ? preset.defaultHomeFormation : preset.defaultAwayFormation
    ]!;
  const halfW = preset.playableBounds.halfWidthM - 0.8;
  const halfL = preset.playableBounds.halfLengthM - 0.8;
  const prefix = params.idPrefix ?? params.team;
  const dirSign = params.team === 'home' ? 1 : -1;
  const headingDeg = params.team === 'home' ? 0 : 180;

  return slots.map((slot, idx) => {
    const worldX = Number((slot.xFrac * halfW * (params.team === 'home' ? 1 : -1)).toFixed(2));
    const worldZ = Number(((-1 + slot.zDepthFrac * 0.92) * halfL * dirSign).toFixed(2));
    return {
      id: `${prefix}_${slot.role.toLowerCase()}_${slot.jerseyNumber}`,
      label: `${slot.role} #${slot.jerseyNumber}`,
      jerseyNumber: slot.jerseyNumber,
      team: params.team,
      role: slot.role,
      startX: worldX,
      startZ: worldZ,
      startHeadingDeg: headingDeg,
      startsWithBall: params.ballOwnerSlotIndex === idx,
    };
  });
}

/**
 * Generates a full cooperative match scenario dynamically for ANY 5v5 / 6v6 / 7v7 formation pair,
 * picking realistic build-up, dribbling, ground/lofted passes, and finishing beats from the active roles.
 */
export function buildCustomMatchFormatScenario(params: {
  format: Exclude<MatchFormatId, 'custom'>;
  homeFormation?: string;
  awayFormation?: string;
}): TacticalScenarioDefinition {
  const preset = MATCH_FORMAT_PRESETS[params.format];
  const homeForm =
    params.homeFormation && preset.formations[params.homeFormation]
      ? params.homeFormation
      : preset.defaultHomeFormation;
  const awayForm =
    params.awayFormation && preset.formations[params.awayFormation]
      ? params.awayFormation
      : preset.defaultAwayFormation;

  const homePlayers = buildFormationPlayers({
    format: params.format,
    team: 'home',
    formationName: homeForm,
    idPrefix: 'home',
    ballOwnerSlotIndex: 1,
  });
  const awayPlayers = buildFormationPlayers({
    format: params.format,
    team: 'away',
    formationName: awayForm,
    idPrefix: 'away',
  });

  const carrier1 = homePlayers[1] ?? homePlayers[0]!;
  const mid2 = homePlayers[2] ?? carrier1;
  const mid3 = homePlayers[3] ?? mid2;
  const striker = homePlayers[homePlayers.length - 1] ?? mid3;
  // In 5v5 (slots 0..4), index 4 IS the striker — assign slot 3 as wide creator so no actor ever self-passes.
  const rawWing = homePlayers.length <= 5 ? mid3 : (homePlayers[4] ?? mid3);
  const wing4 = rawWing.id === striker.id ? mid3 : rawWing;
  const bounds = preset.playableBounds;
  const boxTargetZ = Number((bounds.halfLengthM * 0.60).toFixed(2));
  const goalTargetZ = Number((bounds.halfLengthM + 0.15).toFixed(2));
  const safeGoalX = Math.max(-(preset.goalDimensions.widthM * 0.5 - 0.55), -0.9);

  const events: ScenarioEventCommand[] = [
    // Beat 1: Defender carries forward with close-control weave, plays crisp short pass to #2
    {
      id: 'mf_b1_car',
      timeSec: 0.35,
      actorId: carrier1.id,
      type: 'move',
      targetX: carrier1.startX * 0.6,
      targetZ: carrier1.startZ + 4.2,
      pace: 'jog',
      dribbleStyle: 'close-control',
    },
    {
      id: 'mf_b1_pass',
      timeSec: 1.9,
      actorId: carrier1.id,
      targetActorId: mid2.id,
      type: 'pass',
      targetX: mid2.startX,
      targetZ: Math.min(bounds.halfLengthM * 0.35, mid2.startZ + 3.5),
      passLoftType: 'ground-short',
    },
    // Beat 2: Midfielder executes body-feint dribble & delivers lofted chip/switch to flank
    {
      id: 'mf_b2_drib',
      timeSec: 3.1,
      actorId: mid2.id,
      type: 'move',
      targetX: mid2.startX * 0.5,
      targetZ: Math.min(bounds.halfLengthM * 0.38, mid2.startZ + 7.0),
      pace: 'sprint',
      dribbleStyle: 'body-feint',
    },
    {
      id: 'mf_b2_loft',
      timeSec: 5.2,
      actorId: mid2.id,
      targetActorId: wing4.id,
      type: 'pass',
      targetX: wing4.startX,
      targetZ: Math.min(bounds.halfLengthM * 0.42, wing4.startZ + 5.5),
      passLoftType: params.format === '5v5' ? 'loft-chip' : 'loft-switch',
    },
    // Beat 3: Winger uses stepover & cut-inside while striker surges cleanly ahead into the box
    {
      id: 'mf_b3_cut',
      timeSec: 7.4,
      actorId: wing4.id,
      type: 'move',
      targetX: wing4.startX * 0.42,
      targetZ: Math.min(bounds.halfLengthM * 0.56, wing4.startZ + 9.0),
      pace: 'sprint',
      dribbleStyle: 'stepover',
    },
    {
      id: 'mf_b4_run',
      timeSec: 8.5,
      actorId: striker.id,
      type: 'move',
      targetX: 0.4,
      targetZ: boxTargetZ,
      pace: 'sprint',
    },
    {
      id: 'mf_b3_pass',
      timeSec: 9.8,
      actorId: wing4.id,
      targetActorId: striker.id,
      type: 'pass',
      targetX: 0.4,
      targetZ: boxTargetZ,
      passLoftType: params.format === '5v5' ? 'through-ball' : 'loft-cross',
    },
    // Beat 4: Striker strikes cleanly under the crossbar with >= 3s net-settle tail before loop
    {
      id: 'mf_b4_shoot',
      timeSec: 12.2,
      actorId: striker.id,
      type: 'shoot',
      targetX: safeGoalX,
      targetZ: goalTargetZ,
      powerMps: 22.0,
      loftMps: 1.85,
      curveSpin: 0.4,
    },
  ];

  return {
    id: `custom-${params.format}-${homeForm}-vs-${awayForm}`,
    category: 'attacking',
    titleAr: `${params.format.toUpperCase()} (${homeForm} ضد ${awayForm}) · ${preset.totalPlayers} لاعباً`,
    titleEn: `${params.format.toUpperCase()} Match (${homeForm} vs ${awayForm}) · ${preset.totalPlayers} Players`,
    descriptionAr: `مباراة تعاونية كاملة بصيغة ${params.format} (${preset.totalPlayers} لاعبين) على ملعب ${preset.pitchWidthM}×${preset.pitchLengthM}م.`,
    descriptionEn: `Full ${params.format} cooperative match (${preset.totalPlayers} players) on a ${preset.pitchWidthM}×${preset.pitchLengthM}m proportional pitch.`,
    durationSec: 15.5,
    loop: true,
    matchFormat: params.format,
    homeFormation: homeForm,
    awayFormation: awayForm,
    pitchBounds: preset.playableBounds,
    goalDimensions: preset.goalDimensions,
    enableTeamCooperation: true,
    enableLeadTimeWindup: true,
    ballStart: {
      x: carrier1.startX,
      y: 0.115,
      z: carrier1.startZ + 0.62,
      ownerActorId: carrier1.id,
    },
    players: [...homePlayers, ...awayPlayers],
    events,
    cameraCues: [
      { timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 4.5, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: 9.5, preset: 'follow', focusActorId: striker.id },
    ],
    markers: [
      { timeSec: 0.0, labelAr: `1) تنظيم ${homeForm} وبداية البناء`, labelEn: `1) ${homeForm} Build-Up & Close Dribble` },
      { timeSec: 5.2, labelAr: '2) تمريرة هوائية ساقطة نحو الرواق', labelEn: '2) Lofted Switch / Chip Delivery' },
      { timeSec: 9.8, labelAr: '3) مراوغة وتمريرة حاسمة داخل الصندوق', labelEn: '3) Stepover Cut & Box Delivery' },
      { timeSec: 12.2, labelAr: '4) تسديدة إنهاء على المرمى', labelEn: '4) Clinical Box Finish' },
    ],
  };
}

