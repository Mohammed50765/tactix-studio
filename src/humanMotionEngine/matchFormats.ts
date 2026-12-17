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
    defaultHomeFormation: '2-2',
    defaultAwayFormation: '1-2-1',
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
        { role: 'LW', jerseyNumber: 7, xFrac: -0.62, zDepthFrac: 0.54 },
        { role: 'CM', jerseyNumber: 8, xFrac: 0.0, zDepthFrac: 0.50 },
        { role: 'RW', jerseyNumber: 11, xFrac: 0.62, zDepthFrac: 0.54 },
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
    defaultHomeFormation: '2-3-1',
    defaultAwayFormation: '3-2-1',
    formations: {
      '2-3-1': [
        { role: 'GK', jerseyNumber: 1, xFrac: 0.0, zDepthFrac: 0.06 },
        { role: 'CB', jerseyNumber: 5, xFrac: -0.34, zDepthFrac: 0.26 },
        { role: 'CB', jerseyNumber: 4, xFrac: 0.34, zDepthFrac: 0.26 },
        { role: 'LW', jerseyNumber: 7, xFrac: -0.66, zDepthFrac: 0.55 },
        { role: 'CM', jerseyNumber: 8, xFrac: 0.0, zDepthFrac: 0.50 },
        { role: 'RW', jerseyNumber: 11, xFrac: 0.66, zDepthFrac: 0.55 },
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
  const bounds = preset.playableBounds;
  const clampX = (x: number) => Math.max(-bounds.halfWidthM + 1.2, Math.min(bounds.halfWidthM - 1.2, x));
  const clampZ = (z: number) => Math.max(-bounds.halfLengthM + 1.2, Math.min(bounds.halfLengthM - 1.2, z));
  const point = (x: number, z: number) => ({ x: Number(clampX(x).toFixed(2)), z: Number(clampZ(z).toFixed(2)) });
  const distance = (a: ScenarioPlayerSpec, b: ScenarioPlayerSpec) =>
    Math.hypot(a.startX - b.startX, a.startZ - b.startZ);

  // The ball always starts at the feet of the named carrier in the home team.
  const carrier = homePlayers[1] ?? homePlayers.find((p) => p.role !== 'GK')!;
  const striker = homePlayers.find((p) => p.role === 'ST' && p.id !== carrier.id) ?? homePlayers[homePlayers.length - 1]!;
  const pivot =
    homePlayers.find((p) => (p.role === 'CM' || p.role === 'CDM') && p.id !== carrier.id && p.id !== striker.id) ??
    [...homePlayers]
      .filter((p) => p.id !== carrier.id && p.id !== striker.id && p.role !== 'GK')
      .sort((a, b) => distance(carrier, a) - distance(carrier, b))[0] ??
    striker;

  const wide =
    [...homePlayers]
      .filter((p) => (p.role === 'RW' || p.role === 'LW') && p.id !== carrier.id && p.id !== pivot.id && p.id !== striker.id)
      .sort((a, b) => distance(pivot, a) - distance(pivot, b))[0] ?? null;

  const carrierCarry = point(carrier.startX * 0.78, carrier.startZ + bounds.halfLengthM * 0.13);
  const pivotReceive = point(
    pivot.startX * 0.82,
    Math.max(pivot.startZ + 1.0, carrierCarry.z + 1.8)
  );
  const pivotCarryAdvance = params.format === '6v6' ? 0.28 : 0.46;
  const pivotCarry = point(pivotReceive.x * 0.62, pivotReceive.z + bounds.halfLengthM * pivotCarryAdvance);
  // When a wide outlet exists, send the striker toward the far-side finishing pocket
  // rather than into the congested central lane screened by the opposition pivot.
  const strikerReceive = wide
    // The compact 6v6 midfield screen occupies the central cutback lane. Attack the
    // near-side channel instead of feeding the striker through the screening CDM.
    ? params.format === '6v6'
      ? point(Math.sign(wide.startX || 1) * bounds.halfWidthM * 0.28, bounds.halfLengthM * 0.72)
      : point(striker.startX * 0.2, bounds.halfLengthM * 0.72)
    : point(striker.startX * 0.28, bounds.halfLengthM * 0.58);
  const goalTarget = point(0.55, bounds.halfLengthM - 0.45);

  const events: ScenarioEventCommand[] = [
    {
      id: 'match_carrier_carry',
      timeSec: 0.35,
      actorId: carrier.id,
      type: 'dribble',
      targetX: carrierCarry.x,
      targetZ: carrierCarry.z,
      pace: 'jog',
      dribbleStyle: 'close-control',
    },
    {
      id: 'match_pivot_offer',
      timeSec: 0.65,
      actorId: pivot.id,
      type: 'move',
      targetX: pivotReceive.x,
      targetZ: pivotReceive.z,
      pace: 'jog',
      facingDeg: 180,
      // Keep the support option in the receiving pocket until the first pass is played.
      commandLockDurationSec: 3.4,
    },
    {
      id: 'match_first_pass',
      timeSec: 2.8,
      actorId: carrier.id,
      type: 'pass',
      targetX: pivotReceive.x,
      targetZ: pivotReceive.z,
      targetActorId: pivot.id,
      passLoftType: 'ground-short',
      powerMps: 11.6,
      loftMps: 0.14,
    },
    {
      id: 'match_pivot_progress',
      timeSec: 4.55,
      actorId: pivot.id,
      type: 'dribble',
      targetX: pivotCarry.x,
      targetZ: pivotCarry.z,
      pace: 'jog',
      dribbleStyle: 'body-feint',
    },
  ];

  if (wide) {
    const wideReceive = point(
      wide.startX * 0.78,
      pivotCarry.z + bounds.halfLengthM * 0.18
    );
    // Preserve the touchline lane and accelerate beyond the pressing midfielder
    // before delivering the cross; cutting centrally here would pass into the marker.
    const wideCarry = point(
      // Keep the winger outside the defensive midfielder's challenge radius until delivery.
      wide.startX * 0.88,
      wideReceive.z + bounds.halfLengthM * 0.22
    );
    events.push(
      {
        id: 'match_wide_release_run',
        timeSec: 5.0,
        actorId: wide.id,
        type: 'move',
        targetX: wideReceive.x,
        targetZ: wideReceive.z,
        pace: 'sprint',
        facingDeg: 180,
      },
      {
        id: 'match_carrier_clear_switch_lane',
        timeSec: 5.15,
        actorId: carrier.id,
        type: 'move',
        // The first passer must not drift into the diagonal switch lane.
        targetX: Math.sign(wide.startX || 1) * bounds.halfWidthM * 0.72,
        targetZ: pivotCarry.z - 3.0,
        pace: 'sprint',
        facingDeg: pivot.startX < 0 ? -90 : 90,
        commandLockDurationSec: 12.5,
      },
      {
        id: 'match_switch_to_wide',
        // In 6v6 the compact midfield closes faster: release the ball before the pivot is trapped.
        timeSec: params.format === '6v6' ? 6.45 : 7.3,
        actorId: pivot.id,
        type: 'pass',
        targetX: wideReceive.x,
        targetZ: wideReceive.z,
        targetActorId: wide.id,
        passLoftType: 'ground-long',
        powerMps: 15.2,
        loftMps: 0.22,
      },
      {
        id: 'match_wide_carry',
        timeSec: 9.35,
        actorId: wide.id,
        type: 'dribble',
        targetX: wideCarry.x,
        targetZ: wideCarry.z,
        pace: 'jog',
        dribbleStyle: 'outside-cut',
      },
      {
        id: 'match_striker_attack_space',
        timeSec: 9.45,
        actorId: striker.id,
        type: 'move',
        targetX: strikerReceive.x,
        targetZ: strikerReceive.z,
        pace: 'sprint',
        facingDeg: 0,
      },
      {
        id: 'match_cutback_to_striker',
        timeSec: params.format === '6v6' ? 10.4 : 12.0,
        actorId: wide.id,
        type: 'pass',
        targetX: strikerReceive.x,
        targetZ: strikerReceive.z,
        targetActorId: striker.id,
        // Lift the cutback over the screening midfielder; the single ball must descend
        // into the striker's playable control window rather than pass through a body.
        passLoftType: 'loft-cross',
        // Higher crossing arc clears the compact 6v6 midfield screen before dropping to a controllable striker touch.
        desiredApexM: params.format === '6v6' ? 6.0 : 4.4,
        // Explicit vertical release velocity removes any ambiguity in the 6v6 aerial delivery.
        loftMps: params.format === '6v6' ? 10.8 : undefined,
        curveSpin: 0,
      },
      {
        id: 'match_striker_shield_cutback',
        timeSec: params.format === '6v6' ? 12.8 : 14.2,
        actorId: striker.id,
        type: 'shield',
        targetX: strikerReceive.x,
        targetZ: strikerReceive.z,
        pace: 'walk',
        dribbleStyle: 'shield-carry',
      },
      {
        id: 'match_striker_finish',
        timeSec: params.format === '6v6' ? 13.6 : 15.0,
        actorId: striker.id,
        type: 'shoot',
        targetX: goalTarget.x,
        targetZ: goalTarget.z,
        shotTechnique: 'placed',
      }
    );
  } else {
    events.push(
      {
        id: 'match_striker_attack_space',
        timeSec: 6.15,
        actorId: striker.id,
        type: 'move',
        targetX: strikerReceive.x,
        targetZ: strikerReceive.z,
        pace: 'sprint',
        facingDeg: 0,
      },
      {
        id: 'match_final_entry_pass',
        timeSec: 8.55,
        actorId: pivot.id,
        type: 'pass',
        targetX: strikerReceive.x,
        targetZ: strikerReceive.z,
        targetActorId: striker.id,
        passLoftType: 'through-ball',
        powerMps: 14.4,
        loftMps: 0.24,
      },
      {
        id: 'match_striker_finish',
        timeSec: 12.2,
        actorId: striker.id,
        type: 'shoot',
        targetX: goalTarget.x,
        targetZ: goalTarget.z,
        shotTechnique: 'placed',
      }
    );
  }

  const wideLabel = wide ? ' + انتقال للطرف وعرضية أرضية' : ' + تمريرة بينية للمهاجم';
  const durationSec = wide ? (params.format === '6v6' ? 18.0 : 20.0) : 15.8;
  return {
    id: `custom-${params.format}-${homeForm}-vs-${awayForm}`,
    category: 'attacking',
    titleAr: `مباراة ${params.format.toUpperCase()} كاملة · ${homeForm} ضد ${awayForm}`,
    titleEn: `Full ${params.format.toUpperCase()} Match · ${homeForm} vs ${awayForm}`,
    descriptionAr: `مباراة كاملة بفريقين متساويين (${preset.playersPerSide} ضد ${preset.playersPerSide})، بناء من الخلف، تحرك بدون كرة، ضغط وارتداد، تمريرات إلى مستقبل محدد وإنهاء هجومي${wideLabel}.`,
    descriptionEn: `Full-sided ${params.format} match (${preset.playersPerSide} vs ${preset.playersPerSide}) with a real single ball, build-up, support runs, pressing, named receivers, a wide progression when available, and a shot finish.`,
    durationSec,
    loop: true,
    matchFormat: params.format,
    homeFormation: homeForm,
    awayFormation: awayForm,
    pitchBounds: preset.playableBounds,
    goalDimensions: preset.goalDimensions,
    enableTeamCooperation: true,
    ballStart: {
      x: carrier.startX,
      y: 0.115,
      z: carrier.startZ + 0.62,
      ownerActorId: carrier.id,
    },
    players: [...homePlayers, ...awayPlayers],
    events,
    cameraCues: [
      { timeSec: 0.0, preset: 'tactical_overview', focusActorId: 'centroid' },
      { timeSec: 3.0, preset: 'broadcast', focusActorId: 'ball' },
      { timeSec: wide ? 8.8 : 7.8, preset: 'touchline', focusActorId: wide?.id ?? pivot.id },
      { timeSec: durationSec - 3.0, preset: 'low_action', focusActorId: 'ball' },
    ],
    markers: [
      { timeSec: 0.0, labelAr: '1) تنظيم الفريقين وبناء اللعب من الخلف', labelEn: '1) Team Shape & Build-Out' },
      { timeSec: 2.8, labelAr: '2) تمريرة آمنة للاعب المحوري', labelEn: '2) Named Receiver & First Touch' },
      { timeSec: wide ? 7.3 : 8.55, labelAr: wide ? '3) تحويل اللعب للطرف والتحرك بالكرة' : '3) تقدم المحور والتمريرة البينية', labelEn: wide ? '3) Switch to Wide Channel' : '3) Pivot Progression & Through Ball' },
      { timeSec: wide ? (params.format === '6v6' ? 10.4 : 12.0) : 12.2, labelAr: wide ? '4) عرضية وإنهاء المهاجم' : '4) تمريرة في العمق وتسديدة المهاجم', labelEn: wide ? '4) Cross & Striker Finish' : '4) Through Ball & Striker Finish' },
    ],
  };
}