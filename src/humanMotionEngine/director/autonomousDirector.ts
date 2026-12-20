import { CMU_SOCCER_KICK_CONTACT_DELAY_SEC } from '../animationLibrary';
import { resolveArenaFieldDimensions } from '../stadiumSpec';
import { AnalyzedRoleSpec, FootballProductionPlan, TacticalConceptId } from './footballIntelligence';
import {
  createSceneGraphPlayer,
  inferActionExecutionMetadata,
  SceneGraphActionNode,
  SceneGraphBeat,
  SceneGraphPlayerNode,
  TacticalSceneGraph,
} from './sceneGraph';

interface DirectedConceptChoreography {
  ballStartOwnerId: string | null;
  ballStartX: number;
  ballStartZ: number;
  players: SceneGraphPlayerNode[];
  actions: Array<{
    id: string;
    normTime: number;
    beatIdx: number;
    actorId: string;
    type: SceneGraphActionNode['type'];
    targetX?: number;
    targetZ?: number;
    targetActorId?: string;
    pace?: SceneGraphActionNode['pace'];
    facingDeg?: number;
    powerMps?: number;
    loftMps?: number;
    curveSpin?: number;
    direction?: SceneGraphActionNode['direction'];
    noteAr?: string;
    noteEn?: string;
  }>;
}

function headingBetween(ax: number, az: number, bx: number, bz: number): number {
  return Number(((Math.atan2(bx - ax, bz - az) * 180) / Math.PI).toFixed(1));
}

function distanceAlongShotPath(
  startX: number,
  startZ: number,
  targetX: number,
  targetZ: number,
  actorX: number,
  actorZ: number
): number {
  const dx = targetX - startX;
  const dz = targetZ - startZ;
  const length = Math.hypot(dx, dz);
  if (length < 0.05) return Math.hypot(actorX - startX, actorZ - startZ);
  const t = Math.max(0, Math.min(1, ((actorX - startX) * dx + (actorZ - startZ) * dz) / (length * length)));
  return length * t;
}

function scriptedDefensiveContactDelay(action: SceneGraphActionNode['type']): number {
  switch (action) {
    case 'goalkeeper_save': return (27 / 30) * 0.58;
    case 'goalkeeper_claim': return (23 / 30) * 0.52;
    case 'goalkeeper_punch': return (21 / 30) * 0.61;
    case 'defender_block': return (21 / 30) * 0.56;
    case 'defender_tackle': return (27 / 30) * 0.58;
    default: return 0;
  }
}

function buildChoreographyForConcept(
  conceptId: TacticalConceptId,
  roles: AnalyzedRoleSpec[]
): DirectedConceptChoreography {
  const byId = new Map(roles.map((r) => [r.id, r]));
  const playerFromRole = (
    id: string,
    x: number,
    z: number,
    headingDeg: number,
    startsWithBall = false
  ): SceneGraphPlayerNode => {
    const r = byId.get(id) ?? {
      id,
      label: id.toUpperCase(),
      jerseyNumber: 8,
      team: 'home' as const,
      role: 'CM' as const,
      tacticalDutyAr: '',
      tacticalDutyEn: '',
    };
    return createSceneGraphPlayer({
      id: r.id,
      label: r.label,
      jerseyNumber: r.jerseyNumber,
      team: r.team,
      role: r.role,
      startX: x,
      startZ: z,
      startHeadingDeg: headingDeg,
      startsWithBall,
      tacticalRoleNoteAr: r.tacticalDutyAr,
      tacticalRoleNoteEn: r.tacticalDutyEn,
    });
  };

  switch (conceptId) {
    case 'goalkeeper-save-sequence':
      return {
        ballStartOwnerId: 'away_st',
        ballStartX: 3.8,
        ballStartZ: 15.2,
        players: [
          playerFromRole('home_gk', 0, 24.7, 180),
          playerFromRole('away_st', 3.8, 15.2, 0, true),
          playerFromRole('home_cb', 2.6, 18.8, 170),
        ],
        actions: [
          { id: 'gk_shooter_set', normTime: 0.12, beatIdx: 0, actorId: 'away_st', type: 'move', targetX: 3.8, targetZ: 15.8, pace: 'jog', facingDeg: 0 },
          { id: 'gk_shot', normTime: 0.48, beatIdx: 1, actorId: 'away_st', type: 'shoot', targetX: -0.8, targetZ: 28.5, powerMps: 21.8, loftMps: 1.2 },
          { id: 'gk_cb_rebound_cover', normTime: 0.78, beatIdx: 2, actorId: 'home_cb', type: 'move', targetX: 1.2, targetZ: 22.0, pace: 'sprint', facingDeg: 180 },
        ],
      };

    case 'defender-tackle-sequence':
      return {
        ballStartOwnerId: 'away_st',
        ballStartX: 1.2,
        ballStartZ: 5.8,
        players: [
          playerFromRole('home_cb', 0.0, 3.8, 0),
          playerFromRole('away_st', 1.2, 5.8, 180, true),
          playerFromRole('home_gk', 0.0, -23.8, 0),
        ],
        actions: [
          { id: 'def_cb_set', normTime: 0.04, beatIdx: 0, actorId: 'home_cb', type: 'move', targetX: 0.5, targetZ: 4.8, pace: 'jockey', facingDeg: 180 },
          { id: 'def_carrier_drive', normTime: 0.07, beatIdx: 0, actorId: 'away_st', type: 'move', targetX: 0.4, targetZ: 3.7, pace: 'jog', facingDeg: 180 },
          { id: 'def_gk_cover', normTime: 0.12, beatIdx: 0, actorId: 'home_gk', type: 'goalkeeper_set', facingDeg: 0 },
          { id: 'def_attacker_hold', normTime: 0.72, beatIdx: 2, actorId: 'away_st', type: 'move', targetX: 0.4, targetZ: 7.0, pace: 'jog', facingDeg: 180 },
        ],
      };

    case 'third-man-penetration':
      return {
        ballStartOwnerId: 'home_cm',
        ballStartX: -1.8,
        ballStartZ: -8.2,
        players: [
          playerFromRole('home_cm', -2.0, -9.0, 12, true),
          playerFromRole('home_st', 0.4, 2.0, 175),
          playerFromRole('home_rw', 8.5, 1.5, -18),
          playerFromRole('away_cb', 1.2, 6.2, 185),
          playerFromRole('away_lb', 6.4, 8.8, 175),
        ],
        actions: [
          { id: 'tm_cm_adv', normTime: 0.03, beatIdx: 0, actorId: 'home_cm', type: 'move', targetX: -0.6, targetZ: -3.6, pace: 'jog' },
          { id: 'tm_st_chk', normTime: 0.05, beatIdx: 0, actorId: 'home_st', type: 'move', targetX: 0.2, targetZ: 0.8, pace: 'walk', facingDeg: 185 },
          { id: 'tm_cb_pin', normTime: 0.09, beatIdx: 0, actorId: 'away_cb', type: 'move', targetX: 0.8, targetZ: 2.6, pace: 'jockey', facingDeg: 180 },
          { id: 'tm_pass_wall', normTime: 0.28, beatIdx: 1, actorId: 'home_cm', type: 'pass', targetX: 0.2, targetZ: 0.8, targetActorId: 'home_st', powerMps: 12.6, loftMps: 0.15 },
          { id: 'tm_rw_run', normTime: 0.30, beatIdx: 1, actorId: 'home_rw', type: 'move', targetX: 4.0, targetZ: 12.5, pace: 'sprint' },
          { id: 'tm_lb_trk', normTime: 0.35, beatIdx: 1, actorId: 'away_lb', type: 'move', targetX: 4.9, targetZ: 13.8, pace: 'jog', facingDeg: 170 },
          { id: 'tm_st_release', normTime: 0.56, beatIdx: 2, actorId: 'home_st', type: 'pass', targetX: 3.9, targetZ: 12.6, targetActorId: 'home_rw', powerMps: 14.5, loftMps: 0.25 },
          { id: 'tm_rw_box', normTime: 0.72, beatIdx: 2, actorId: 'home_rw', type: 'move', targetX: 2.6, targetZ: 16.5, pace: 'sprint' },
          { id: 'tm_rw_shoot', normTime: 0.86, beatIdx: 2, actorId: 'home_rw', type: 'shoot', targetX: 0.8, targetZ: 28.5, powerMps: 22.8, loftMps: 3.1, curveSpin: -1.8 },
        ],
      };

    case 'fullback-overlap-cross':
      return {
        ballStartOwnerId: 'home_rw',
        ballStartX: 9.8,
        ballStartZ: -3.2,
        players: [
          playerFromRole('home_rw', 10.2, -4.0, -15, true),
          playerFromRole('home_rb', 12.2, -9.0, 4),
          playerFromRole('home_st', 0.5, 4.0, 12),
          playerFromRole('away_lb', 8.4, 3.6, 175),
          playerFromRole('away_cb', 2.0, 11.0, 180),
        ],
        actions: [
          { id: 'ov_rw_cut', normTime: 0.04, beatIdx: 0, actorId: 'home_rw', type: 'move', targetX: 5.0, targetZ: 4.6, pace: 'jog' },
          { id: 'ov_lb_draw', normTime: 0.07, beatIdx: 0, actorId: 'away_lb', type: 'move', targetX: 6.2, targetZ: 6.2, pace: 'jockey', facingDeg: 170 },
          { id: 'ov_rb_sprint', normTime: 0.14, beatIdx: 0, actorId: 'home_rb', type: 'move', targetX: 11.4, targetZ: 12.4, pace: 'sprint' },
          { id: 'ov_pass_rb', normTime: 0.34, beatIdx: 1, actorId: 'home_rw', type: 'pass', targetX: 11.3, targetZ: 12.3, targetActorId: 'home_rb', powerMps: 14.2, loftMps: 0.2 },
          { id: 'ov_st_box', normTime: 0.38, beatIdx: 1, actorId: 'home_st', type: 'move', targetX: 1.8, targetZ: 15.2, pace: 'sprint' },
          { id: 'ov_cb_cov', normTime: 0.42, beatIdx: 1, actorId: 'away_cb', type: 'move', targetX: 2.8, targetZ: 16.0, pace: 'jog', facingDeg: 140 },
          { id: 'ov_rb_step', normTime: 0.58, beatIdx: 2, actorId: 'home_rb', type: 'move', targetX: 10.6, targetZ: 16.2, pace: 'jog' },
          { id: 'ov_cross', normTime: 0.69, beatIdx: 2, actorId: 'home_rb', type: 'pass', targetX: 1.8, targetZ: 15.4, targetActorId: 'home_st', powerMps: 13.8, loftMps: 0.35 },
          { id: 'ov_st_shot', normTime: 0.87, beatIdx: 2, actorId: 'home_st', type: 'shoot', targetX: 0.6, targetZ: 28.5, powerMps: 22.0, loftMps: 2.8, curveSpin: 1.4 },
        ],
      };

    case 'pressing-trap-counter':
      return {
        ballStartOwnerId: 'away_cm',
        ballStartX: 4.4,
        ballStartZ: 6.0,
        players: [
          playerFromRole('home_cdm', 3.4, -1.8, 12),
          playerFromRole('home_cb', 0.4, -6.4, 20),
          playerFromRole('home_st', -4.2, -1.5, 8),
          playerFromRole('away_cm', 4.5, 6.8, 180, true),
          playerFromRole('away_cam', -1.2, -0.5, 165),
        ],
        actions: [
          { id: 'pt_opp_adv', normTime: 0.03, beatIdx: 0, actorId: 'away_cm', type: 'move', targetX: 4.1, targetZ: 3.4, pace: 'walk' },
          { id: 'pt_opp_rec', normTime: 0.06, beatIdx: 0, actorId: 'away_cam', type: 'move', targetX: -0.6, targetZ: 0.2, pace: 'jog', facingDeg: 35 },
          { id: 'pt_cdm_press', normTime: 0.08, beatIdx: 0, actorId: 'home_cdm', type: 'press', targetX: 3.7, targetZ: 2.0, pace: 'sprint' },
          { id: 'pt_cb_screen', normTime: 0.11, beatIdx: 0, actorId: 'home_cb', type: 'move', targetX: 1.4, targetZ: -1.4, pace: 'jog', facingDeg: 25 },
          { id: 'pt_opp_pass', normTime: 0.36, beatIdx: 1, actorId: 'away_cm', type: 'pass', targetX: -0.6, targetZ: 0.2, powerMps: 12.2, loftMps: 0.18 },
          { id: 'pt_cb_int', normTime: 0.37, beatIdx: 1, actorId: 'home_cb', type: 'intercept', targetX: 0.8, targetZ: 0.8, pace: 'sprint' },
          { id: 'pt_st_break', normTime: 0.45, beatIdx: 1, actorId: 'home_st', type: 'move', targetX: -2.5, targetZ: 12.2, pace: 'sprint' },
          { id: 'pt_outlet', normTime: 0.62, beatIdx: 2, actorId: 'home_cb', type: 'pass', targetX: -2.4, targetZ: 12.2, targetActorId: 'home_st', powerMps: 15.2, loftMps: 0.25 },
          { id: 'pt_st_finish', normTime: 0.87, beatIdx: 2, actorId: 'home_st', type: 'shoot', targetX: -0.8, targetZ: 28.5, powerMps: 23.0, loftMps: 3.2, curveSpin: 1.6 },
        ],
      };

    case 'high-line-recovery':
      return {
        ballStartOwnerId: null,
        ballStartX: 0.0,
        ballStartZ: 12.5,
        players: [
          playerFromRole('home_rb', 8.2, -9.5, 0),
          playerFromRole('home_rcb', 2.8, -9.5, 0),
          playerFromRole('home_lcb', -2.8, -9.5, 0),
          playerFromRole('home_lb', -8.2, -9.5, 0),
        ],
        actions: [
          { id: 'hl_adv_1', normTime: 0.03, beatIdx: 0, actorId: 'home_rb', type: 'move', targetX: 8.2, targetZ: 0.8, pace: 'jog', facingDeg: 0 },
          { id: 'hl_adv_2', normTime: 0.03, beatIdx: 0, actorId: 'home_rcb', type: 'move', targetX: 2.8, targetZ: 0.8, pace: 'jog', facingDeg: 0 },
          { id: 'hl_adv_3', normTime: 0.03, beatIdx: 0, actorId: 'home_lcb', type: 'move', targetX: -2.8, targetZ: 0.8, pace: 'jog', facingDeg: 0 },
          { id: 'hl_adv_4', normTime: 0.03, beatIdx: 0, actorId: 'home_lb', type: 'move', targetX: -8.2, targetZ: 0.8, pace: 'jog', facingDeg: 0 },
          { id: 'hl_shf_1', normTime: 0.34, beatIdx: 1, actorId: 'home_rb', type: 'move', targetX: 5.4, targetZ: 0.8, pace: 'jockey', facingDeg: 0 },
          { id: 'hl_shf_2', normTime: 0.34, beatIdx: 1, actorId: 'home_rcb', type: 'move', targetX: 0.0, targetZ: 0.8, pace: 'jockey', facingDeg: 0 },
          { id: 'hl_shf_3', normTime: 0.34, beatIdx: 1, actorId: 'home_lcb', type: 'move', targetX: -5.4, targetZ: 0.8, pace: 'jockey', facingDeg: 0 },
          { id: 'hl_shf_4', normTime: 0.34, beatIdx: 1, actorId: 'home_lb', type: 'move', targetX: -10.8, targetZ: 0.8, pace: 'jockey', facingDeg: 0 },
          { id: 'hl_bck_2', normTime: 0.50, beatIdx: 1, actorId: 'home_rcb', type: 'move', targetX: 0.0, targetZ: -4.2, pace: 'backward', facingDeg: 0 },
          { id: 'hl_bck_3', normTime: 0.50, beatIdx: 1, actorId: 'home_lcb', type: 'move', targetX: -5.4, targetZ: -4.2, pace: 'backward', facingDeg: 0 },
          { id: 'hl_rec_1', normTime: 0.68, beatIdx: 2, actorId: 'home_rb', type: 'move', targetX: 6.4, targetZ: -15.5, pace: 'sprint' },
          { id: 'hl_rec_2', normTime: 0.68, beatIdx: 2, actorId: 'home_rcb', type: 'move', targetX: 2.0, targetZ: -15.5, pace: 'sprint' },
          { id: 'hl_rec_3', normTime: 0.68, beatIdx: 2, actorId: 'home_lcb', type: 'move', targetX: -2.8, targetZ: -15.5, pace: 'sprint' },
          { id: 'hl_rec_4', normTime: 0.68, beatIdx: 2, actorId: 'home_lb', type: 'move', targetX: -7.6, targetZ: -15.5, pace: 'sprint' },
          { id: 'hl_face_2', normTime: 0.90, beatIdx: 2, actorId: 'home_rcb', type: 'hold_face', facingDeg: 0 },
        ],
      };

    case 'one-two-wall-pass':
      return {
        ballStartOwnerId: 'home_cm',
        ballStartX: 2.2,
        ballStartZ: -5.8,
        players: [
          playerFromRole('home_cm', 2.0, -6.6, 15, true),
          playerFromRole('home_st', 5.2, 2.2, -145),
          playerFromRole('away_cdm', 3.4, 0.2, 180),
          playerFromRole('away_cb', 0.2, 8.8, 178),
        ],
        actions: [
          { id: 'ot_cm_drib', normTime: 0.04, beatIdx: 0, actorId: 'home_cm', type: 'move', targetX: 2.8, targetZ: -2.2, pace: 'jog' },
          { id: 'ot_pass_1', normTime: 0.26, beatIdx: 1, actorId: 'home_cm', type: 'pass', targetX: 5.0, targetZ: 2.0, targetActorId: 'home_st', powerMps: 12.2, loftMps: 0.15 },
          { id: 'ot_cm_go', normTime: 0.34, beatIdx: 1, actorId: 'home_cm', type: 'move', targetX: 1.8, targetZ: 8.8, pace: 'sprint' },
          { id: 'ot_pass_2', normTime: 0.54, beatIdx: 1, actorId: 'home_st', type: 'pass', targetX: 1.8, targetZ: 8.8, targetActorId: 'home_cm', powerMps: 13.0, loftMps: 0.18 },
          { id: 'ot_cm_box', normTime: 0.72, beatIdx: 2, actorId: 'home_cm', type: 'move', targetX: 0.6, targetZ: 14.0, pace: 'jog' },
          { id: 'ot_cm_shoot', normTime: 0.87, beatIdx: 2, actorId: 'home_cm', type: 'shoot', targetX: -1.4, targetZ: 28.5, powerMps: 22.5, loftMps: 3.1, curveSpin: 1.9 },
        ],
      };

    case 'central-switch-and-shoot':
      return {
        ballStartOwnerId: 'home_cm',
        ballStartX: -3.2,
        ballStartZ: -3.6,
        players: [
          playerFromRole('home_cm', -3.5, -4.4, 32, true),
          playerFromRole('home_rw', 10.8, 4.0, -25),
          playerFromRole('home_st', -1.2, 7.6, 8),
          playerFromRole('away_lb', 6.4, 9.2, 165),
          playerFromRole('away_cb', -0.2, 11.4, 180),
        ],
        actions: [
          { id: 'cs_cm_probe', normTime: 0.04, beatIdx: 0, actorId: 'home_cm', type: 'move', targetX: -2.2, targetZ: -1.6, pace: 'walk', facingDeg: 45 },
          { id: 'cs_rw_hold', normTime: 0.08, beatIdx: 0, actorId: 'home_rw', type: 'move', targetX: 10.6, targetZ: 6.2, pace: 'jog' },
          { id: 'cs_st_pin', normTime: 0.12, beatIdx: 0, actorId: 'home_st', type: 'move', targetX: -1.8, targetZ: 11.2, pace: 'jog' },
          { id: 'cs_switch', normTime: 0.30, beatIdx: 1, actorId: 'home_cm', type: 'pass', targetX: 10.4, targetZ: 6.4, targetActorId: 'home_rw', powerMps: 15.8, loftMps: 0.4 },
          { id: 'cs_lb_shift', normTime: 0.34, beatIdx: 1, actorId: 'away_lb', type: 'move', targetX: 7.4, targetZ: 11.4, pace: 'jockey', facingDeg: 155 },
          { id: 'cs_rw_cut', normTime: 0.56, beatIdx: 2, actorId: 'home_rw', type: 'move', targetX: 4.8, targetZ: 14.8, pace: 'sprint' },
          { id: 'cs_rw_shot', normTime: 0.86, beatIdx: 2, actorId: 'home_rw', type: 'shoot', targetX: -1.4, targetZ: 28.5, powerMps: 23.0, loftMps: 3.3, curveSpin: -2.2 },
        ],
      };

    case 'press-escape-222':
      return {
        ballStartOwnerId: 'home_lcb',
        ballStartX: -4.2,
        ballStartZ: -9.5,
        players: [
          playerFromRole('home_lcb', -4.2, -10.2, 8, true),
          playerFromRole('home_rcb', 4.2, -10.2, -8),
          playerFromRole('home_cm_left', -5.2, -2.8, 165),
          playerFromRole('home_cm_right', 4.4, -1.8, 150),
          playerFromRole('home_st_left', -3.2, 7.0, 175),
          playerFromRole('home_st_right', 3.2, 7.4, 165),
          playerFromRole('away_st', -2.2, -4.2, 190),
          playerFromRole('away_cm', 1.2, 1.4, 185),
        ],
        actions: [
          // Beat 1: the left center-back invites the first presser and releases into midfield.
          { id: 'pe22_lcb_bait', normTime: 0.03, beatIdx: 0, actorId: 'home_lcb', type: 'move', targetX: -3.8, targetZ: -7.6, pace: 'walk' },
          { id: 'pe22_press_1', normTime: 0.05, beatIdx: 0, actorId: 'away_st', type: 'press', targetX: -3.8, targetZ: -5.6, pace: 'sprint' },
          { id: 'pe22_cm_left_check', normTime: 0.09, beatIdx: 0, actorId: 'home_cm_left', type: 'move', targetX: -4.4, targetZ: -4.6, pace: 'jog', facingDeg: -145 },
          { id: 'pe22_rcb_hold', normTime: 0.11, beatIdx: 0, actorId: 'home_rcb', type: 'move', targetX: 4.4, targetZ: -9.0, pace: 'walk', facingDeg: -20 },
          { id: 'pe22_pass_mid', normTime: 0.20, beatIdx: 0, actorId: 'home_lcb', type: 'pass', targetX: -4.4, targetZ: -4.6, targetActorId: 'home_cm_left', powerMps: 12.4, loftMps: 0.12 },

          // Beat 2: two central midfielders combine to move the pressing screen.
          { id: 'pe22_cm_right_open', normTime: 0.27, beatIdx: 1, actorId: 'home_cm_right', type: 'move', targetX: 3.2, targetZ: -1.0, pace: 'jog', facingDeg: -120 },
          { id: 'pe22_press_screen', normTime: 0.31, beatIdx: 1, actorId: 'away_cm', type: 'press', targetX: 1.6, targetZ: -1.0, pace: 'sprint' },
          { id: 'pe22_wall_pass', normTime: 0.39, beatIdx: 1, actorId: 'home_cm_left', type: 'pass', targetX: 3.2, targetZ: -1.0, targetActorId: 'home_cm_right', powerMps: 12.8, loftMps: 0.12 },
          { id: 'pe22_cm_turn', normTime: 0.48, beatIdx: 1, actorId: 'home_cm_right', type: 'move', targetX: 3.8, targetZ: 2.4, pace: 'jog', facingDeg: 35 },

          // Beat 3: the front pair split the line while the midfielder turns into the free lane.
          { id: 'pe22_st_left_pin', normTime: 0.54, beatIdx: 2, actorId: 'home_st_left', type: 'move', targetX: -0.6, targetZ: 8.2, pace: 'jog', facingDeg: 180 },
          { id: 'pe22_st_right_run', normTime: 0.58, beatIdx: 2, actorId: 'home_st_right', type: 'move', targetX: 3.6, targetZ: 13.4, pace: 'sprint' },
          { id: 'pe22_cm_cover', normTime: 0.60, beatIdx: 2, actorId: 'home_cm_left', type: 'move', targetX: -2.0, targetZ: 1.0, pace: 'jog', facingDeg: 35 },
          { id: 'pe22_cm_through', normTime: 0.69, beatIdx: 2, actorId: 'home_cm_right', type: 'pass', targetX: 3.6, targetZ: 13.4, targetActorId: 'home_st_right', powerMps: 15.0, loftMps: 0.28 },
          
          // Beat 4: the second striker receives beyond the line and finishes.
          { id: 'pe22_second_touch', normTime: 0.76, beatIdx: 3, actorId: 'home_st_right', type: 'move', targetX: 2.8, targetZ: 16.2, pace: 'jog' },
          { id: 'pe22_finish', normTime: 0.88, beatIdx: 3, actorId: 'home_st_right', type: 'shoot', targetX: 0.8, targetZ: 28.5, powerMps: 23.2, loftMps: 3.1, curveSpin: 1.5 },
        ],
      };

    case 'press-escape-231':
      return {
        ballStartOwnerId: 'home_lcb',
        ballStartX: -3.8,
        ballStartZ: -8.6,
        players: [
          playerFromRole('home_lcb', -3.8, -9.4, 8, true),
          playerFromRole('home_rcb', 3.8, -9.4, -12),
          playerFromRole('home_cdm', -1.0, -3.0, 175),
          playerFromRole('home_lw', -7.6, -1.0, 165),
          playerFromRole('home_rw', 7.8, 1.4, -18),
          playerFromRole('home_st', 0.8, 7.6, 172),
          playerFromRole('away_st', -2.6, -2.4, 192),
          playerFromRole('away_cm', -5.4, 3.2, 185),
        ],
        actions: [
          { id: 'pe_lcb_bait', normTime: 0.02, beatIdx: 0, actorId: 'home_lcb', type: 'move', targetX: -3.5, targetZ: -6.4, pace: 'walk' },
          { id: 'pe_aw_st_press', normTime: 0.04, beatIdx: 0, actorId: 'away_st', type: 'press', targetX: -3.0, targetZ: -4.4, pace: 'sprint' },
          { id: 'pe_lw_drop', normTime: 0.06, beatIdx: 0, actorId: 'home_lw', type: 'move', targetX: -7.4, targetZ: -2.8, pace: 'jog', facingDeg: 145 },
          { id: 'pe_aw_cm_shift', normTime: 0.08, beatIdx: 0, actorId: 'away_cm', type: 'move', targetX: -5.6, targetZ: -0.6, pace: 'jog', facingDeg: 185 },
          { id: 'pe_rcb_open', normTime: 0.10, beatIdx: 0, actorId: 'home_rcb', type: 'move', targetX: 4.4, targetZ: -8.2, pace: 'walk', facingDeg: -22 },
          { id: 'pe_cdm_check', normTime: 0.12, beatIdx: 0, actorId: 'home_cdm', type: 'move', targetX: -1.8, targetZ: -4.4, pace: 'walk', facingDeg: -150 },
          { id: 'pe_pass_lw', normTime: 0.17, beatIdx: 0, actorId: 'home_lcb', type: 'pass', targetX: -7.4, targetZ: -2.8, targetActorId: 'home_lw', powerMps: 12.2, loftMps: 0.15 },

          { id: 'pe_lw_step', normTime: 0.26, beatIdx: 1, actorId: 'home_lw', type: 'move', targetX: -6.6, targetZ: -1.8, pace: 'walk' },
          { id: 'pe_cdm_open', normTime: 0.27, beatIdx: 1, actorId: 'home_cdm', type: 'move', targetX: 0.2, targetZ: -5.2, pace: 'jog', facingDeg: 55 },
          { id: 'pe_st_decoy', normTime: 0.29, beatIdx: 1, actorId: 'home_st', type: 'move', targetX: -1.4, targetZ: 4.0, pace: 'jog', facingDeg: 175 },
          { id: 'pe_pass_cdm', normTime: 0.36, beatIdx: 1, actorId: 'home_lw', type: 'pass', targetX: 0.2, targetZ: -5.2, targetActorId: 'home_cdm', powerMps: 12.6, loftMps: 0.15 },
          { id: 'pe_aw_st_close', normTime: 0.38, beatIdx: 1, actorId: 'away_st', type: 'move', targetX: -1.6, targetZ: -4.8, pace: 'jog', facingDeg: 95 },
          { id: 'pe_rw_stretch', normTime: 0.42, beatIdx: 1, actorId: 'home_rw', type: 'move', targetX: 8.0, targetZ: 5.8, pace: 'sprint', facingDeg: -10 },

          { id: 'pe_pass_rcb', normTime: 0.52, beatIdx: 2, actorId: 'home_cdm', type: 'pass', targetX: 4.4, targetZ: -8.2, targetActorId: 'home_rcb', powerMps: 12.4, loftMps: 0.15 },
          { id: 'pe_rcb_carry', normTime: 0.59, beatIdx: 2, actorId: 'home_rcb', type: 'move', targetX: 5.2, targetZ: -4.8, pace: 'jog' },
          { id: 'pe_st_depth', normTime: 0.60, beatIdx: 2, actorId: 'home_st', type: 'move', targetX: 2.0, targetZ: 12.2, pace: 'sprint' },
          { id: 'pe_aw_cm_recover', normTime: 0.62, beatIdx: 2, actorId: 'away_cm', type: 'move', targetX: 0.2, targetZ: 3.4, pace: 'sprint' },
          { id: 'pe_switch_rw', normTime: 0.69, beatIdx: 2, actorId: 'home_rcb', type: 'pass', targetX: 8.0, targetZ: 5.8, targetActorId: 'home_rw', powerMps: 15.6, loftMps: 0.42 },

          { id: 'pe_rw_drive', normTime: 0.76, beatIdx: 3, actorId: 'home_rw', type: 'move', targetX: 5.4, targetZ: 13.0, pace: 'sprint' },
          { id: 'pe_pass_st', normTime: 0.81, beatIdx: 3, actorId: 'home_rw', type: 'pass', targetX: 2.0, targetZ: 12.2, targetActorId: 'home_st', powerMps: 12.8, loftMps: 0.18 },
          { id: 'pe_st_set', normTime: 0.85, beatIdx: 3, actorId: 'home_st', type: 'move', targetX: 1.4, targetZ: 15.4, pace: 'jog' },
          { id: 'pe_st_shoot', normTime: 0.88, beatIdx: 3, actorId: 'home_st', type: 'shoot', targetX: -0.8, targetZ: 28.5, powerMps: 23.5, loftMps: 3.2, curveSpin: 1.8 },
        ],
      };

    case 'winger-cut-inside-finish':
    default:
      return {
        ballStartOwnerId: 'home_rw',
        ballStartX: 11.0,
        ballStartZ: -2.4,
        players: [
          playerFromRole('home_rw', 11.2, -3.2, -10, true),
          playerFromRole('home_st', -1.8, 1.2, 18),
          playerFromRole('away_lb', 8.4, 4.4, 165),
          playerFromRole('away_cb', 1.2, 8.8, 175),
        ],
        actions: [
          { id: 'wc_rw_cut', normTime: 0.04, beatIdx: 0, actorId: 'home_rw', type: 'move', targetX: 5.2, targetZ: 6.4, pace: 'jog' },
          { id: 'wc_lb_trk', normTime: 0.05, beatIdx: 0, actorId: 'away_lb', type: 'move', targetX: 6.2, targetZ: 8.0, pace: 'jockey', facingDeg: 170 },
          { id: 'wc_st_run', normTime: 0.14, beatIdx: 0, actorId: 'home_st', type: 'move', targetX: 0.8, targetZ: 12.2, pace: 'sprint' },
          { id: 'wc_cb_trk', normTime: 0.16, beatIdx: 0, actorId: 'away_cb', type: 'move', targetX: 2.2, targetZ: 12.8, pace: 'jog', facingDeg: 185 },
          { id: 'wc_pass', normTime: 0.36, beatIdx: 1, actorId: 'home_rw', type: 'pass', targetX: 0.8, targetZ: 12.2, targetActorId: 'home_st', powerMps: 13.8, loftMps: 0.25 },
          { id: 'wc_st_set', normTime: 0.58, beatIdx: 2, actorId: 'home_st', type: 'move', targetX: 0.5, targetZ: 15.2, pace: 'jog' },
          { id: 'wc_shot', normTime: 0.84, beatIdx: 2, actorId: 'home_st', type: 'shoot', targetX: -1.8, targetZ: 28.5, powerMps: 23.0, loftMps: 3.4, curveSpin: 2.2 },
        ],
      };
  }
}

/**
 * Phase 9 Autonomous Football Director.
 * Converts any validated `FootballProductionPlan` into an executable `TacticalSceneGraph`
 * with calibrated spatial choreography, synchronized ball/action timing, and honest clip/procedural attribution.
 */
export function buildAutonomousSceneGraph(plan: FootballProductionPlan): TacticalSceneGraph {
  const durationSec = Math.max(6, Math.min(40, Number(plan.targetDurationSec.toFixed(2))));
  const choreography = buildChoreographyForConcept(plan.conceptId, plan.roles);

  let cursor = 0;
  const beats: SceneGraphBeat[] = plan.beats.map((b, idx) => {
    const startSec = Number(cursor.toFixed(2));
    const slice = idx === plan.beats.length - 1 ? durationSec - startSec : durationSec * b.durationShare;
    cursor = Math.min(durationSec, cursor + slice);
    const endSec = idx === plan.beats.length - 1 ? durationSec : Number(cursor.toFixed(2));
    return {
      id: `${plan.id}_beat_${idx + 1}`,
      order: idx + 1,
      startSec,
      endSec,
      titleAr: b.titleAr,
      titleEn: b.titleEn,
      narrationAr: b.narrationAr,
      narrationEn: b.narrationEn,
      captionAr: b.captionAr,
      captionEn: b.captionEn,
      explanationAr: b.explanationAr,
      explanationEn: b.explanationEn,
      tone: idx === 0 ? 'gold' : idx === plan.beats.length - 1 ? 'emerald' : 'neutral',
    };
  });

  const actions: SceneGraphActionNode[] = choreography.actions.map((act) => {
    const beat = beats[act.beatIdx] ?? beats[0]!;
    const leadMarginSec =
      act.type === 'shoot' ? 0.98 : act.type === 'pass' ? 0.72 : 0.45;
    const maxTimeSec = Math.max(0.05, durationSec - leadMarginSec);
    const timeSec = Number(Math.max(0.05, Math.min(maxTimeSec, act.normTime * durationSec)).toFixed(2));
    const meta = inferActionExecutionMetadata({ type: act.type, pace: act.pace });

    let facingDeg = act.facingDeg;
    if (facingDeg === undefined && (act.type === 'pass' || act.type === 'shoot') && act.targetX !== undefined && act.targetZ !== undefined) {
      const actor = choreography.players.find((p) => p.id === act.actorId);
      if (actor) {
        facingDeg = headingBetween(actor.startX, actor.startZ, act.targetX, act.targetZ);
      }
    }

    return {
      id: act.id,
      beatId: beat.id,
      timeSec,
      actorId: act.actorId,
      type: act.type,
      targetX: act.targetX,
      targetZ: act.targetZ,
      targetActorId: act.targetActorId,
      pace: act.pace,
      facingDeg,
      powerMps: act.powerMps,
      loftMps: act.loftMps,
      curveSpin: act.curveSpin,
      noteAr: act.noteAr,
      noteEn: act.noteEn,
      executionSource: meta.executionSource,
      clipOrMethodLabel: meta.clipOrMethodLabel,
    };
  });

  // Turn explicit special-action beats from the source script into real timeline commands.
  // These commands are deliberately additive to the authored choreography so a narrated save,
  // claim, punch, tackle, block or clearance cannot remain narration-only.
  const specialActionType: Partial<Record<string, SceneGraphActionNode['type']>> = {
    pass: 'pass',
    set: 'goalkeeper_set',
    save: 'goalkeeper_save',
    claim: 'goalkeeper_claim',
    punch: 'goalkeeper_punch',
    tackle: 'defender_tackle',
    block: 'defender_block',
    clear: 'defender_clear',
    header: 'header',
  };
  for (const beat of plan.beats) {
    const sceneBeat = beats[beat.beatOrder - 1];
    if (!sceneBeat) continue;
    const scriptedEvents = beat.keyEvents;
    scriptedEvents.forEach((event, eventIndex) => {
      const commandType = specialActionType[event.action];
      if (!commandType || !choreography.players.some((player) => player.id === event.actorId)) return;
      const existingAction = actions.find((action) =>
        action.beatId === sceneBeat.id &&
        action.actorId === event.actorId &&
        action.type === commandType
      );
      if (existingAction) {
        // Keep authored choreography timing, but enrich an already-generated pass with
        // delivery intent from the script. Without this merge, the duplicate guard drops
        // "lofted cross" metadata before it reaches BallInteractionEngine.
        if (event.action === 'pass' && /lofted cross|cross into|عرضية/i.test(event.summaryEn)) {
          existingAction.passLoftType = 'loft-cross';
          existingAction.loftMps = Math.max(existingAction.loftMps ?? 0, 4.2);
          existingAction.targetActorId ??= event.targetActorId;
        }
        return;
      }

      const targetActor = event.targetActorId
        ? choreography.players.find((player) => player.id === event.targetActorId)
        : undefined;
      const eventFraction = (eventIndex + 1) / (scriptedEvents.length + 1);
      const timeSec = Number((
        sceneBeat.startSec + (sceneBeat.endSec - sceneBeat.startSec) * eventFraction
      ).toFixed(2));
      const metadata = inferActionExecutionMetadata({ type: commandType, pace: event.pace });
      const targetX = targetActor?.startX;
      const targetZ = targetActor?.startZ;
      const actor = choreography.players.find((player) => player.id === event.actorId);
      const facingDeg =
        targetX !== undefined && targetZ !== undefined && actor
          ? headingBetween(actor.startX, actor.startZ, targetX, targetZ)
          : undefined;
      actions.push({
        id: `script_${beat.beatOrder}_${event.actorId}_${event.action}_${eventIndex}`,
        beatId: sceneBeat.id,
        timeSec,
        actorId: event.actorId,
        type: commandType,
        targetX,
        targetZ,
        targetActorId: event.targetActorId,
        pace: event.pace,
        facingDeg,
        direction: event.direction,
        passLoftType: event.action === 'pass' && /lofted cross|cross into|عرضية/i.test(event.summaryEn) ? 'loft-cross' : undefined,
        loftMps: event.action === 'pass' && /lofted cross|cross into|عرضية/i.test(event.summaryEn) ? 4.2 : undefined,
        executionSource: metadata.executionSource,
        clipOrMethodLabel: metadata.clipOrMethodLabel,
        noteEn: event.summaryEn,
      });
    });
  }

  // A narrated defensive block must have an actual shot to block.
  const scriptedBlock = plan.beats.flatMap((beat) =>
    beat.keyEvents.map((event) => ({ beat, event }))
  ).find(({ event }) => event.action === 'block');
  if (scriptedBlock && !actions.some((action) => action.type === 'shoot' && action.beatId === beats[scriptedBlock.beat.beatOrder - 1]?.id)) {
    const defender = choreography.players.find((player) => player.id === scriptedBlock.event.actorId);
    const shooter = choreography.players.find((player) =>
      player.team !== defender?.team && (player.role === 'ST' || player.startsWithBall)
    );
    const goalkeeper = choreography.players.find((player) => player.role === 'GK');
    const sceneBeat = beats[scriptedBlock.beat.beatOrder - 1];
    if (defender && shooter && sceneBeat) {
      const attacksNegativeZ = Math.cos((shooter.startHeadingDeg * Math.PI) / 180) < 0;
      const targetX = goalkeeper?.startX ?? 0;
      const goalLineZ = Math.max(10, resolveArenaFieldDimensions().pitchLengthM * 0.5 - 0.7);
      const targetZ = attacksNegativeZ ? -goalLineZ : goalLineZ;
      const metadata = inferActionExecutionMetadata({ type: 'shoot', pace: 'jog' });
      actions.push({
        id: `scripted_block_shot_${scriptedBlock.beat.beatOrder}`,
        beatId: sceneBeat.id,
        timeSec: Number((sceneBeat.startSec + (sceneBeat.endSec - sceneBeat.startSec) * 0.25).toFixed(2)),
        actorId: shooter.id,
        type: 'shoot',
        targetX,
        targetZ,
        facingDeg: headingBetween(shooter.startX, shooter.startZ, targetX, targetZ),
        powerMps: 20.5,
        loftMps: 1.0,
        executionSource: metadata.executionSource,
        clipOrMethodLabel: metadata.clipOrMethodLabel,
        noteEn: 'Release the shot toward the defended goal before the defender blocks it',
      });
    }
  }

  // Re-time defensive contacts from the actual shot release and projected ball travel,
  // rather than placing them at arbitrary beat midpoints. The goalkeeper/defender animation
  // marker is then crossed when the ball is physically expected in that player's contact radius.
  const goalkeeperSet = actions.find((action) => action.type === 'goalkeeper_set');
  if (goalkeeperSet) goalkeeperSet.timeSec = Math.min(goalkeeperSet.timeSec, 0.28);

  if (plan.conceptId === 'goalkeeper-save-sequence') {
    const save = actions.find((action) =>
      action.type === 'goalkeeper_save' || action.type === 'goalkeeper_claim' || action.type === 'goalkeeper_punch'
    );
    const shot = actions
      .filter((action) => action.type === 'shoot' && (!save || action.timeSec < save.timeSec))
      .sort((a, b) => b.timeSec - a.timeSec)[0];
    const keeper = choreography.players.find((player) => player.role === 'GK');
    if (save && shot && keeper) {
      const projectedDistance = distanceAlongShotPath(
        choreography.ballStartX,
        choreography.ballStartZ,
        shot.targetX ?? keeper.startX,
        shot.targetZ ?? keeper.startZ,
        keeper.startX,
        keeper.startZ
      );
      const flightSec = Math.max(0.08, projectedDistance / Math.max(12, shot.powerMps ?? 21.8));
      const contactDelay = scriptedDefensiveContactDelay(save.type);
      save.timeSec = Number(Math.max(
        shot.timeSec + 0.04,
        shot.timeSec + CMU_SOCCER_KICK_CONTACT_DELAY_SEC + flightSec - contactDelay
      ).toFixed(3));

      // A catch/punch needs an aerial ball trajectory; a low dive-save keeps a driven shot.
      if (save.type === 'goalkeeper_claim') {
        shot.loftMps = Math.max(3.0, shot.loftMps ?? 0);
        shot.powerMps = Math.min(20.5, shot.powerMps ?? 20.5);
      } else if (save.type === 'goalkeeper_punch') {
        shot.loftMps = Math.max(2.2, shot.loftMps ?? 0);
      }
    }
  } else if (plan.conceptId === 'defender-tackle-sequence') {
    const tackle = actions.find((action) => action.type === 'defender_tackle');
    const block = actions.find((action) => action.type === 'defender_block');
    const clearance = actions.find((action) => action.type === 'defender_clear');
    const defender = choreography.players.find((player) => player.id === (tackle ?? block ?? clearance)?.actorId);
    if (block && defender) {
      const shot = actions
        .filter((action) => action.type === 'shoot' && action.timeSec < block.timeSec)
        .sort((a, b) => b.timeSec - a.timeSec)[0];
      if (shot) {
        const projectedDistance = distanceAlongShotPath(
          choreography.ballStartX,
          choreography.ballStartZ,
          shot.targetX ?? 0,
          shot.targetZ ?? 0,
          defender.startX,
          defender.startZ
        );
        const flightSec = Math.max(0.04, projectedDistance / Math.max(12, shot.powerMps ?? 20.5));
        block.timeSec = Number(Math.max(
          shot.timeSec + 0.04,
          shot.timeSec + CMU_SOCCER_KICK_CONTACT_DELAY_SEC + flightSec - scriptedDefensiveContactDelay('defender_block')
        ).toFixed(3));
      }
    }
    if (tackle) {
      const attackerDrive = actions
        .filter((action) =>
          action.actorId !== tackle.actorId &&
          action.type === 'move' &&
          action.timeSec < tackle.timeSec
        )
        .sort((a, b) => b.timeSec - a.timeSec)[0];
      // The challenge must remain in its narrated beat and occur after the attacker brings
      // the ball into the duel; never pull it back to an earlier unrelated setup movement.
      if (attackerDrive) {
        tackle.timeSec = Number(Math.max(tackle.timeSec, attackerDrive.timeSec + 0.22).toFixed(3));
      }
    }
    if (clearance) {
      // Keep the authored transition beat, but never start the clearance before the
      // challenge's complete recovery tail has elapsed.
      clearance.timeSec = Number(Math.max(
        clearance.timeSec,
        (tackle?.timeSec ?? block?.timeSec ?? clearance.timeSec) + (tackle ? 0.96 : 0.48)
      ).toFixed(3));
    }
  }

  return {
    id: `scene_${plan.id}`,
    version: 1,
    createdAtIso: new Date().toISOString(),
    sourceScript: plan.sourceScript,
    language: plan.language,
    aspect: plan.aspect,
    conceptId: plan.conceptId,
    titleAr: plan.conceptLabelAr,
    titleEn: plan.conceptLabelEn,
    teachingObjectiveAr: plan.teachingObjectiveAr,
    teachingObjectiveEn: plan.teachingObjectiveEn,
    homeFormation: plan.homeFormation,
    awayFormation: plan.awayFormation,
    durationSec,
    loop: true,
    ballStart: {
      x: choreography.ballStartX,
      y: 0.115,
      z: choreography.ballStartZ,
      ownerActorId: choreography.ballStartOwnerId,
    },
    players: choreography.players,
    beats,
    actions,
    cameras: [
      {
        id: 'cam_init',
        timeSec: 0,
        preset: 'tactical_overview',
        focusActorId: 'centroid',
        durationSec: durationSec,
        transition: 'cut',
      },
    ],
    overlays: [],
    audioCues: [],
  };
}
