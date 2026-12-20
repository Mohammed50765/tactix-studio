import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { BallInteractionEngine } from '../ballInteractionEngine';
import { CharacterActor } from '../characterActor';
import { reconstructScenarioAtTime, stepScenarioSubstep } from '../scenarioTimeline';
import { FIXED_SCENARIO_STEP_DT_SEC, TacticalScenarioEngine } from '../tacticalScenarioEngine';
import { MAYDAN_3D_PITCH_BOUNDS } from '../types';
import { applyCinematicDirection } from './cinematicDirector';
import {
  compileSceneGraphToScenario,
  inferActionExecutionMetadata,
  TacticalSceneGraph,
} from './sceneGraph';

export type QualityCheckCategory =
  | 'tactical-completeness'
  | 'movement-and-animation'
  | 'ball-and-possession'
  | 'camera-framing'
  | 'timeline-and-audio-sync'
  | 'rtl-layout-and-export';

export type QualityIssueSeverity = 'critical' | 'warning';

export interface QualityControlIssue {
  id: string;
  category: QualityCheckCategory;
  severity: QualityIssueSeverity;
  repairable: boolean;
  message: string;
}

export interface QualityControlReport {
  passed: boolean;
  repairAttemptsRun: number;
  maxRepairAttempts: number;
  initialIssues: QualityControlIssue[];
  repairsApplied: string[];
  remainingIssues: QualityControlIssue[];
  metrics: {
    playerCount: number;
    minPlayerSeparationM: number;
    passesAttempted: number;
    passesCompletedOrIntercepted: number;
    shotsFired: number;
    cameraShotCount: number;
    overlayCount: number;
  };
}

function clampCoord(value: number, limit: number): number {
  return Number(Math.max(-limit, Math.min(limit, value)).toFixed(2));
}

function runSingleQualityAudit(graph: TacticalSceneGraph): {
  issues: QualityControlIssue[];
  metrics: QualityControlReport['metrics'];
} {
  const issues: QualityControlIssue[] = [];
  const compiled = compileSceneGraphToScenario(graph);
  const activeBounds = compiled.pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const halfW = activeBounds.halfWidthM - 0.8;
  const halfL = activeBounds.halfLengthM - 0.8;

  // 1. Tactical completeness & bounds
  if (!Number.isFinite(graph.durationSec) || graph.durationSec < 2 || graph.durationSec > 45) {
    issues.push({
      id: 'qc_invalid_duration',
      category: 'timeline-and-audio-sync',
      severity: 'critical',
      repairable: true,
      message: `Scene duration "${graph.durationSec}" is outside safe range [2..45]s.`,
    });
  }

  if (graph.players.length < 2) {
    issues.push({
      id: 'qc_min_players',
      category: 'tactical-completeness',
      severity: 'critical',
      repairable: false,
      message: `Scene requires at least 2 players, found ${graph.players.length}.`,
    });
  }

  const seenPlayerIds = new Set<string>();
  for (const p of graph.players) {
    if (seenPlayerIds.has(p.id)) {
      issues.push({
        id: `qc_duplicate_player_${p.id}`,
        category: 'tactical-completeness',
        severity: 'critical',
        repairable: true,
        message: `Duplicate player ID "${p.id}" detected.`,
      });
    }
    seenPlayerIds.add(p.id);
    if (Math.abs(p.startX) > halfW || Math.abs(p.startZ) > halfL) {
      issues.push({
        id: `qc_oob_player_${p.id}`,
        category: 'tactical-completeness',
        severity: 'warning',
        repairable: true,
        message: `Player ${p.label} starts near/outside safe pitch bounds (${p.startX}, ${p.startZ}).`,
      });
    }
  }

  if (
    graph.ballStart.ownerActorId &&
    !seenPlayerIds.has(graph.ballStart.ownerActorId)
  ) {
    issues.push({
      id: 'qc_bad_ball_owner',
      category: 'ball-and-possession',
      severity: 'critical',
      repairable: true,
      message: `Initial ball owner "${graph.ballStart.ownerActorId}" does not match any player.`,
    });
  }

  let minStartSep = Number.POSITIVE_INFINITY;
  for (let i = 0; i < graph.players.length; i++) {
    for (let j = i + 1; j < graph.players.length; j++) {
      const a = graph.players[i]!;
      const b = graph.players[j]!;
      const d = Math.hypot(b.startX - a.startX, b.startZ - a.startZ);
      if (d < minStartSep) minStartSep = d;
    }
  }
  if (minStartSep < 1.35) {
    issues.push({
      id: 'qc_start_overlap',
      category: 'tactical-completeness',
      severity: 'critical',
      repairable: true,
      message: `Starting players too close (${minStartSep.toFixed(2)}m < 1.35m).`,
    });
  }

  // 2. Movement & animation availability
  for (const act of graph.actions) {
    const actorExists = seenPlayerIds.has(act.actorId);
    if (!actorExists) {
      issues.push({
        id: `qc_missing_actor_${act.id}`,
        category: 'movement-and-animation',
        severity: 'critical',
        repairable: true,
        message: `Action "${act.id}" references missing actor "${act.actorId}".`,
      });
    }
    if (act.targetActorId && !seenPlayerIds.has(act.targetActorId)) {
      issues.push({
        id: `qc_bad_target_actor_${act.id}`,
        category: 'ball-and-possession',
        severity: 'critical',
        repairable: true,
        message: `Action "${act.id}" targets unknown actor "${act.targetActorId}".`,
      });
    }
    if (!Number.isFinite(act.timeSec) || act.timeSec < 0 || act.timeSec > graph.durationSec) {
      issues.push({
        id: `qc_oob_action_time_${act.id}`,
        category: 'timeline-and-audio-sync',
        severity: 'critical',
        repairable: true,
        message: `Action "${act.id}" time ${act.timeSec}s falls outside [0..${graph.durationSec}]s.`,
      });
    } else if (act.type === 'shoot' || act.type === 'pass') {
      const minLead = act.type === 'shoot' ? 0.9 : 0.6;
      if (graph.durationSec > minLead + 0.5 && act.timeSec > graph.durationSec - minLead) {
        issues.push({
          id: `qc_late_strike_${act.id}`,
          category: 'ball-and-possession',
          severity: 'warning',
          repairable: true,
          message: `Action "${act.id}" (${act.type}) triggers at ${act.timeSec}s without enough lead time before ${graph.durationSec}s end.`,
        });
      }
    }
    if (
      (act.targetX !== undefined && Math.abs(act.targetX) > halfW) ||
      (act.targetZ !== undefined && Math.abs(act.targetZ) > halfL + 4)
    ) {
      issues.push({
        id: `qc_oob_target_${act.id}`,
        category: 'movement-and-animation',
        severity: 'warning',
        repairable: true,
        message: `Action "${act.id}" target extends outside safe turf limits.`,
      });
    }
    const meta = inferActionExecutionMetadata({ type: act.type, pace: act.pace });
    if (!meta.clipOrMethodLabel) {
      issues.push({
        id: `qc_unmapped_clip_${act.id}`,
        category: 'movement-and-animation',
        severity: 'critical',
        repairable: false,
        message: `Action "${act.id}" has no supported animation or procedural mapping.`,
      });
    }
  }

  // 3. Deterministic 60Hz Ball Contact & Possession Continuity simulation check
  const engine = new NullEngine();
  const scene = new Scene(engine);
  let minPairDist = Number.POSITIVE_INFINITY;
  let passesAttempted = 0;
  let passesCompletedOrIntercepted = 0;
  let shotsFired = 0;

  try {
    const scenarioEngine = new TacticalScenarioEngine('single-player-lab');
    scenarioEngine.loadScenarioDefinition(compiled);
    const ballEngine = new BallInteractionEngine();
    const ballNode = new TransformNode('qc_ball', scene);
    const actors = compiled.players.map((p) => new CharacterActor(p, scene));
    const ctx = { scenarioEngine, actors, ballEngine, ballNode };
    reconstructScenarioAtTime(ctx, 0);

    let activePassId: string | null = null;
    let activePassOriginId: string | null = null;
    let activePassConnected = false;

    const totalSteps = Math.max(1, Math.floor(compiled.durationSec * 60));
    for (let s = 1; s <= totalSteps; s++) {
      const tick = stepScenarioSubstep(ctx, FIXED_SCENARIO_STEP_DT_SEC, {
        allowLoop: false,
        deterministicReplay: true,
      });

      for (const ev of tick.triggeredEvents) {
        if (ev.type === 'pass') {
          passesAttempted += 1;
          activePassId = ev.id;
          activePassOriginId = ev.actorId;
          activePassConnected = false;
        } else if (ev.type === 'shoot') {
          shotsFired += 1;
        }
      }

      const b = ballEngine.getState();
      if (activePassId && b.ownerActorId && b.ownerActorId !== activePassOriginId) {
        if (!activePassConnected) {
          passesCompletedOrIntercepted += 1;
          activePassConnected = true;
        }
      }

      for (let i = 0; i < actors.length; i++) {
        const a = actors[i]!.getAgentState();
        for (let j = i + 1; j < actors.length; j++) {
          const other = actors[j]!.getAgentState();
          const d = Math.hypot(other.x - a.x, other.z - a.z);
          if (d < minPairDist) minPairDist = d;
        }
      }
    }

    for (const a of actors) a.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }

  if (minPairDist < 0.88) {
    issues.push({
      id: 'qc_runtime_overlap',
      category: 'tactical-completeness',
      severity: 'warning',
      repairable: true,
      message: `Runtime separation dipped to ${minPairDist.toFixed(2)}m (< 0.88m).`,
    });
  }

  if (passesAttempted > 0 && passesCompletedOrIntercepted === 0) {
    issues.push({
      id: 'qc_pass_disconnect',
      category: 'ball-and-possession',
      severity: 'warning',
      repairable: true,
      message: 'Simulated pass stayed free/in-flight without reaching target receiver or interceptor.',
    });
  }

  // 4. Camera framing & visual clarity
  if (graph.beats.length > 1 && graph.cameras.length < 2) {
    issues.push({
      id: 'qc_static_camera',
      category: 'camera-framing',
      severity: 'warning',
      repairable: true,
      message: 'Multi-beat scene has fewer than 2 camera shots; requires cinematic shot progression.',
    });
  }
  const actorIds = new Set(graph.players.map((p) => p.id));
  for (const cam of graph.cameras) {
    if (cam.focusActorId && cam.focusActorId !== 'ball' && cam.focusActorId !== 'centroid' && !actorIds.has(cam.focusActorId)) {
      issues.push({
        id: `qc_bad_cam_focus_${cam.id}`,
        category: 'camera-framing',
        severity: 'critical',
        repairable: true,
        message: `Camera shot "${cam.id}" targets unknown actor "${cam.focusActorId}".`,
      });
    }
  }

  // 5. Timeline & audio sync
  if (graph.beats.length === 0) {
    issues.push({
      id: 'qc_no_beats',
      category: 'timeline-and-audio-sync',
      severity: 'critical',
      repairable: true,
      message: 'Scene timeline contains zero narrative beats.',
    });
  } else {
    for (let i = 0; i < graph.beats.length; i++) {
      const b = graph.beats[i]!;
      if (b.endSec <= b.startSec + 0.1) {
        issues.push({
          id: `qc_beat_timing_${b.id}`,
          category: 'timeline-and-audio-sync',
          severity: 'critical',
          repairable: true,
          message: `Beat "${b.id}" has invalid window [${b.startSec}..${b.endSec}].`,
        });
      }
    }
  }

  // 6. Arabic RTL layout & export integrity
  if (graph.overlays.length === 0) {
    issues.push({
      id: 'qc_missing_overlays',
      category: 'rtl-layout-and-export',
      severity: 'warning',
      repairable: true,
      message: 'No broadcast caption overlays present for video export.',
    });
  }
  for (const ov of graph.overlays) {
    const wordCountAr = ov.textAr.trim().split(/\s+/).filter(Boolean).length;
    if (ov.kind === 'caption' && wordCountAr > 10) {
      issues.push({
        id: `qc_caption_too_long_${ov.id}`,
        category: 'rtl-layout-and-export',
        severity: 'warning',
        repairable: true,
        message: `Arabic caption "${ov.id}" exceeds safe Reels word budget (${wordCountAr} words).`,
      });
    }
    if (graph.language === 'ar' && !ov.rtl) {
      issues.push({
        id: `qc_rtl_flag_${ov.id}`,
        category: 'rtl-layout-and-export',
        severity: 'warning',
        repairable: true,
        message: `Overlay "${ov.id}" missing RTL alignment flag in Arabic mode.`,
      });
    }
  }

  return {
    issues,
    metrics: {
      playerCount: graph.players.length,
      minPlayerSeparationM: Number.isFinite(minPairDist) ? Number(minPairDist.toFixed(2)) : 0,
      passesAttempted,
      passesCompletedOrIntercepted,
      shotsFired,
      cameraShotCount: graph.cameras.length,
      overlayCount: graph.overlays.length,
    },
  };
}

function repairSceneGraphOnce(
  graph: TacticalSceneGraph,
  issues: QualityControlIssue[]
): { repaired: TacticalSceneGraph; applied: string[] } {
  const activeBounds = compileSceneGraphToScenario(graph).pitchBounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const halfW = activeBounds.halfWidthM - 1.0;
  const halfL = activeBounds.halfLengthM - 1.0;
  const applied: string[] = [];

  const safeDurationSec = Number.isFinite(graph.durationSec)
    ? Number(Math.max(2, Math.min(45, graph.durationSec)).toFixed(2))
    : 10;
  if (issues.some((i) => i.id === 'qc_invalid_duration')) {
    applied.push(`Normalized invalid scene duration to ${safeDurationSec}s.`);
  }

  const seenIds = new Set<string>();
  let nextPlayers = graph.players.map((p, idx) => {
    let uniqueId = p.id;
    if (seenIds.has(uniqueId)) {
      uniqueId = `${p.id}_${idx + 1}`;
      while (seenIds.has(uniqueId)) {
        uniqueId = `${uniqueId}_x`;
      }
    }
    seenIds.add(uniqueId);
    return {
      ...p,
      id: uniqueId,
      startX: clampCoord(p.startX, halfW),
      startZ: clampCoord(p.startZ, halfL),
    };
  });

  if (issues.some((i) => i.id.startsWith('qc_duplicate_player_'))) {
    applied.push('Deduplicated overlapping player IDs.');
  }
  if (issues.some((i) => i.id.startsWith('qc_oob_player_'))) {
    applied.push('Clamped out-of-bounds player starting positions onto safe turf.');
  }

  // Spread any starting pair closer than 1.45m (boundary-aware relaxation so corners never re-pin players together)
  if (issues.some((i) => i.id === 'qc_start_overlap')) {
    for (let iter = 0; iter < 4; iter++) {
      let adjusted = false;
      for (let i = 0; i < nextPlayers.length; i++) {
        for (let j = i + 1; j < nextPlayers.length; j++) {
          const a = nextPlayers[i]!;
          const b = nextPlayers[j]!;
          const dx = b.startX - a.startX;
          const dz = b.startZ - a.startZ;
          const d = Math.hypot(dx, dz);
          if (d < 1.55) {
            adjusted = true;
            // If stacked nearly identically near a boundary, steer inward toward pitch center (0, 0)
            const inwardX = -(a.startX + b.startX) * 0.5;
            const inwardZ = -(a.startZ + b.startZ) * 0.5;
            const inwardLen = Math.hypot(inwardX, inwardZ);
            const ux =
              d > 0.05
                ? dx / d
                : inwardLen > 0.05
                  ? inwardX / inwardLen
                  : 1;
            const uz =
              d > 0.05
                ? dz / d
                : inwardLen > 0.05
                  ? inwardZ / inwardLen
                  : 0;
            const needed = 1.65 - d;
            const nextAx = clampCoord(a.startX - ux * (needed * 0.5), halfW);
            const nextAz = clampCoord(a.startZ - uz * (needed * 0.5), halfL);
            const actualADisp = Math.hypot(nextAx - a.startX, nextAz - a.startZ);
            const remainingForB = Math.max(needed * 0.5, needed - actualADisp);
            const nextBx = clampCoord(b.startX + ux * remainingForB, halfW);
            const nextBz = clampCoord(b.startZ + uz * remainingForB, halfL);
            const actualBDisp = Math.hypot(nextBx - b.startX, nextBz - b.startZ);
            const extraForA = Math.max(0, needed - actualADisp - actualBDisp);
            nextPlayers[i] = {
              ...a,
              startX: clampCoord(nextAx - ux * extraForA, halfW),
              startZ: clampCoord(nextAz - uz * extraForA, halfL),
            };
            nextPlayers[j] = {
              ...b,
              startX: nextBx,
              startZ: nextBz,
            };
          }
        }
      }
      if (!adjusted) break;
    }
    applied.push('Separated overlapping player spawns to >= 1.5m.');
  }

  const validIds = new Set(nextPlayers.map((p) => p.id));
  let nextBallStart = graph.ballStart;
  if (issues.some((i) => i.id === 'qc_bad_ball_owner')) {
    const fallbackOwner = nextPlayers.find((p) => p.startsWithBall)?.id ?? nextPlayers[0]?.id ?? null;
    nextBallStart = {
      ...graph.ballStart,
      ownerActorId: fallbackOwner,
    };
    applied.push('Reassigned orphaned initial ball owner to valid active player.');
  }

  const issueIds = new Set(issues.map((i) => i.id));
  const nextActions = graph.actions
    .filter((a) => validIds.has(a.actorId))
    .map((a) => {
      const badTime =
        issueIds.has(`qc_oob_action_time_${a.id}`) ||
        issueIds.has(`qc_late_strike_${a.id}`);
      const badTargetActor = issueIds.has(`qc_bad_target_actor_${a.id}`);
      const leadMargin =
        a.type === 'shoot' ? 0.98 : a.type === 'pass' ? 0.72 : 0.05;
      const clampedTime = badTime
        ? Number(
            Math.max(
              0.05,
              Math.min(
                Math.max(0.05, safeDurationSec - leadMargin),
                Number.isFinite(a.timeSec) ? a.timeSec : safeDurationSec * 0.5
              )
            ).toFixed(2)
          )
        : a.timeSec;
      const cleanedTargetActorId =
        badTargetActor && a.targetActorId && !validIds.has(a.targetActorId)
          ? undefined
          : a.targetActorId;
      if (a.type === 'shoot') {
        return {
          ...a,
          timeSec: clampedTime,
          targetActorId: cleanedTargetActorId,
        };
      }
      return {
        ...a,
        timeSec: clampedTime,
        targetActorId: cleanedTargetActorId,
        targetX: a.targetX !== undefined ? clampCoord(a.targetX, halfW) : undefined,
        targetZ: a.targetZ !== undefined ? clampCoord(a.targetZ, halfL) : undefined,
      };
    });

  if (
    issues.some(
      (i) =>
        i.id.startsWith('qc_missing_actor_') ||
        i.id.startsWith('qc_oob_target_') ||
        i.id.startsWith('qc_bad_target_actor_') ||
        i.id.startsWith('qc_oob_action_time_') ||
        i.id.startsWith('qc_late_strike_')
    )
  ) {
    applied.push('Repaired dangling actor references, action timing bounds, and clamped movement targets.');
  }

  // Repair disconnected pass by calibrating pass power or snapping receiver final position
  if (issues.some((i) => i.id === 'qc_pass_disconnect')) {
    for (let i = 0; i < nextActions.length; i++) {
      const act = nextActions[i]!;
      if (act.type === 'pass' && act.targetActorId && validIds.has(act.targetActorId)) {
        const receiverMoves = nextActions.filter(
          (m) => m.actorId === act.targetActorId && m.type === 'move' && m.timeSec <= act.timeSec
        );
        const lastRecMove = receiverMoves[receiverMoves.length - 1];
        const recSpec = nextPlayers.find((p) => p.id === act.targetActorId);
        const destX = lastRecMove?.targetX ?? recSpec?.startX ?? act.targetX;
        const destZ = lastRecMove?.targetZ ?? recSpec?.startZ ?? act.targetZ;
        if (destX !== undefined && destZ !== undefined) {
          nextActions[i] = {
            ...act,
            targetX: destX,
            targetZ: destZ,
            powerMps: Math.max(12.0, Math.min(16.5, act.powerMps ?? 13.5)),
          };
        }
      }
    }
    applied.push('Re-targeted pass coordinates onto receiver arrival zone with calibrated velocity.');
  }

  // Repair beat timeline gaps
  let nextBeats = [...graph.beats];
  if (nextBeats.length === 0) {
    nextBeats = [
      {
        id: `${graph.id}_beat_1`,
        order: 1,
        startSec: 0,
        endSec: safeDurationSec,
        titleAr: graph.titleAr,
        titleEn: graph.titleEn,
        narrationAr: graph.teachingObjectiveAr,
        narrationEn: graph.teachingObjectiveEn,
        captionAr: graph.titleAr,
        captionEn: graph.titleEn,
        explanationAr: graph.teachingObjectiveAr,
        explanationEn: graph.teachingObjectiveEn,
        tone: 'gold',
      },
    ];
    applied.push('Generated fallback narrative beat covering full timeline.');
  } else if (issues.some((i) => i.id.startsWith('qc_beat_timing_'))) {
    const slice = safeDurationSec / nextBeats.length;
    nextBeats = nextBeats.map((b, idx) => ({
      ...b,
      order: idx + 1,
      startSec: Number((idx * slice).toFixed(2)),
      endSec: Number(((idx + 1) * slice).toFixed(2)),
    }));
    applied.push('Normalized beat start/end windows cleanly across duration.');
  }

  let repaired: TacticalSceneGraph = {
    ...graph,
    durationSec: safeDurationSec,
    ballStart: nextBallStart,
    players: nextPlayers,
    actions: nextActions,
    beats: nextBeats,
  };

  // Surgical camera & overlay repairs: never overwrite valid user cameras, overlays, or audioCues
  const needsStaticCameraRegen = issues.some((i) => i.id === 'qc_static_camera');
  const needsCameraFocusPatch = issues.some((i) => i.id.startsWith('qc_bad_cam_focus_'));
  const needsOverlayRegen = issues.some((i) => i.id === 'qc_missing_overlays');

  if (needsStaticCameraRegen || needsOverlayRegen) {
    const directed = applyCinematicDirection(repaired);
    if (needsStaticCameraRegen) {
      repaired = { ...repaired, cameras: directed.cameras };
      applied.push('Generated multi-shot camera coverage for multi-beat scene.');
    }
    if (needsOverlayRegen) {
      repaired = { ...repaired, overlays: directed.overlays };
      applied.push('Generated broadcast caption overlays for video export.');
    }
  }

  if (needsCameraFocusPatch && !needsStaticCameraRegen) {
    repaired = {
      ...repaired,
      cameras: repaired.cameras.map((cam) =>
        cam.focusActorId &&
        cam.focusActorId !== 'ball' &&
        cam.focusActorId !== 'centroid' &&
        !validIds.has(cam.focusActorId)
          ? { ...cam, focusActorId: 'centroid' }
          : cam
      ),
    };
    applied.push('Patched invalid camera focusActorId references without altering valid shots.');
  }

  if (issues.some((i) => i.id.startsWith('qc_caption_too_long_') || i.id.startsWith('qc_rtl_flag_'))) {
    repaired = {
      ...repaired,
      overlays: repaired.overlays.map((ov) => {
        const words = ov.textAr.trim().split(/\s+/).filter(Boolean);
        return {
          ...ov,
          textAr: ov.kind === 'caption' && words.length > 9 ? words.slice(0, 7).join(' ') : ov.textAr,
          rtl: repaired.language === 'ar',
        };
      }),
    };
    applied.push('Shortened oversized Arabic captions and enforced RTL alignment flags.');
  }

  return { repaired, applied };
}

/** Returns unresolved critical issues that must stop production export. */
export function getCriticalQualityBlockers(
  report: Pick<QualityControlReport, 'remainingIssues'>
): QualityControlIssue[] {
  return report.remainingIssues.filter((issue) => issue.severity === 'critical');
}

/**
 * Phase 11 Quality Control & Bounded Auto-Repair.
 * Runs automated 60Hz tactical/physics/camera/sync/RTL inspection and applies at most
 * `maxRepairAttempts` (default 2) bounded repairs — never entering endless loops.
 */
export function runQualityControlAndAutoRepair(
  inputGraph: TacticalSceneGraph,
  maxRepairAttempts = 2
): { graph: TacticalSceneGraph; report: QualityControlReport } {
  const cappedMax = Math.max(0, Math.min(2, maxRepairAttempts));
  let current = inputGraph;

  const firstAudit = runSingleQualityAudit(current);
  const initialIssues = firstAudit.issues;
  const repairsApplied: string[] = [];
  let attempts = 0;
  let latestAudit = firstAudit;

  while (
    attempts < cappedMax &&
    latestAudit.issues.some((i) => i.repairable)
  ) {
    attempts += 1;
    const step = repairSceneGraphOnce(current, latestAudit.issues);
    if (step.applied.length === 0) break;
    current = step.repaired;
    repairsApplied.push(...step.applied.map((m) => `[Pass ${attempts}] ${m}`));
    latestAudit = runSingleQualityAudit(current);
  }

  const hasCritical = latestAudit.issues.some((i) => i.severity === 'critical');
  return {
    graph: current,
    report: {
      passed: !hasCritical,
      repairAttemptsRun: attempts,
      maxRepairAttempts: cappedMax,
      initialIssues,
      repairsApplied,
      remainingIssues: latestAudit.issues,
      metrics: latestAudit.metrics,
    },
  };
}
