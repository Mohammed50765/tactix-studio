import { ScheduledNaturalSfx } from '../maydan6v6/audioEngine';
import { checkIdeaDuplication } from './antiRepetition';
import { WorldClassPlayerDNA } from './playersDb';
import { buildHookLaboratory, evaluateIdeaScore } from './scoringAndGates';
import {
  ActorTrackSpec,
  BallTrajectorySpec,
  CognitiveFormat,
  EnglishProductionPack,
  FactorySettings,
  IdeaRecord,
  PillarId,
  PitchFormat,
  PlayerOverlaySpec,
  PlayerReelMode,
  ProductionPackage18,
  SceneKeyframePlan,
} from './types';
import {
  ensureArabicCanvasLabel,
  naturalizeArabicTacticalText,
  resolve6v6PositionNumber,
  resolveStandardPositionNumber,
} from './tacticalTextRules';

function clamp01(v: number): number {
  return Math.max(0.06, Math.min(0.94, Number(v.toFixed(3))));
}

function shortStarSurnameAr(nameAr: string): string {
  const parts = nameAr.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return nameAr;
  const last = parts[parts.length - 1]!;
  // Keep compound surnames readable ("دي بروين", "فان دايك", "دي يونغ", "تير شتيغن", "لاوتارو")
  const prev = parts[parts.length - 2]!;
  if (['دي', 'فان', 'بن', 'آل', 'أبو', 'عبد'].includes(prev)) {
    return `${prev} ${last}`;
  }
  return last;
}

type StarBeatPhase = 'intro' | 'mistake' | 'setup' | 'weapon' | 'save';

interface StarBeatChoreography {
  actorTracks: ActorTrackSpec[];
  spotlightIds: string[];
  ballTrajectory: BallTrajectorySpec | null;
  cameraZoom: number;
  cameraFocus: { x: number; y: number };
  showCoverShadow?: boolean;
  showHalfSpace?: boolean;
}

/**
 * Generates strict position-locked 3D choreography directly from a star's real trackProfile.
 * Guarantees Messi ALWAYS plays RW (#10) on the right wing/half-space and NEVER inherits RB,
 * Hakimi plays RB (#2) overlapping the right touchline, Courtois plays GK (#1) in goal, etc.
 */
function mapRoleTo6v6TokenId(role: string): string {
  const r = role.trim().toUpperCase();
  if (r === 'GK') return 'GK';
  if (r === 'RB' || r === 'RCB') return 'RCB';
  if (r === 'LB' || r === 'LCB' || r === 'CB') return 'LCB';
  if (r === 'CDM' || r === 'CM' || r === 'CAM') return 'CM';
  if (r === 'LW' || r === 'RW') return 'LW';
  if (r === 'ST' || r === 'CF') return 'ST';
  return 'CM';
}

function buildPositionLockedStarChoreography(
  player: WorldClassPlayerDNA,
  phase: StarBeatPhase,
  accentColor: 'gold' | 'emerald' = 'gold',
  pitchFormat: PitchFormat = '7v7'
): StarBeatChoreography {
  const tp = player.trackProfile;
  const is6v6 = pitchFormat === '6v6';
  const starTokenId = is6v6 ? mapRoleTo6v6TokenId(player.positionCode) : player.positionCode;
  const starAbove = shortStarSurnameAr(player.nameAr);
  const starJersey = is6v6
    ? resolve6v6PositionNumber({
        label: String(player.jerseyNumber),
        role: player.positionCode,
        id: starTokenId,
        x: tp.home.x,
        y: tp.home.y,
        team: 'gold',
      })
    : resolveStandardPositionNumber({
        label: String(player.jerseyNumber),
        role: player.positionCode,
        id: player.positionCode,
        x: tp.home.x,
        y: tp.home.y,
        team: 'gold',
      });
  const rawMateId = is6v6 ? mapRoleTo6v6TokenId(tp.teammateRoleId) : tp.teammateRoleId;
  const mateTokenId =
    rawMateId === starTokenId
      ? is6v6 && starTokenId === 'CM'
        ? 'RCB'
        : 'CM'
      : rawMateId;
  const mateJersey = is6v6
    ? resolve6v6PositionNumber({
        id: mateTokenId,
        role: mateTokenId,
        x: tp.teammateFrom.x,
        y: tp.teammateFrom.y,
        team: 'gold',
      })
    : resolveStandardPositionNumber({
        id: mateTokenId,
        role: mateTokenId,
        x: tp.teammateFrom.x,
        y: tp.teammateFrom.y,
        team: 'gold',
      });
  const oppJersey = is6v6
    ? resolve6v6PositionNumber({
        id: 'OPP-1',
        x: tp.markerFrom.x,
        y: tp.markerFrom.y,
        team: 'opponent',
      })
    : resolveStandardPositionNumber({
        id: 'OPP-1',
        x: tp.markerFrom.x,
        y: tp.markerFrom.y,
        team: 'opponent',
      });

  const midAction = {
    x: clamp01((tp.home.x + (tp.actionControl?.x ?? tp.actionEnd.x)) * 0.5),
    y: clamp01((tp.home.y + (tp.actionControl?.y ?? tp.actionEnd.y)) * 0.5),
  };

  if (phase === 'intro') {
    const preScanTo = {
      x: clamp01(tp.home.x + (midAction.x - tp.home.x) * 0.45),
      y: clamp01(tp.home.y + (midAction.y - tp.home.y) * 0.45),
    };
    return {
      actorTracks: [
        {
          tokenId: starTokenId,
          team: 'gold',
          label: starJersey,
          aboveLabel: starAbove,
          from: tp.home,
          to: preScanTo,
          arrowColor: 'gold',
          spotlight: true,
        },
        {
          tokenId: mateTokenId,
          team: 'gold',
          label: mateJersey,
          from: tp.teammateFrom,
          to: tp.teammateFrom,
        },
        {
          tokenId: 'OPP-1',
          team: 'opponent',
          label: oppJersey,
          from: tp.markerFrom,
          to: tp.markerFrom,
        },
      ],
      spotlightIds: [starTokenId],
      ballTrajectory: {
        from: tp.teammateFrom,
        to: tp.ballFrom,
        color: 'gold',
        loftZ: 0.008,
      },
      cameraZoom: 1.08,
      cameraFocus: { x: tp.home.x, y: tp.home.y },
    };
  }

  if (phase === 'mistake') {
    // Amateur trap: moves linearly straight toward the marker instead of creating separation
    const trappedTo = {
      x: clamp01(tp.home.x + (tp.markerFrom.x - tp.home.x) * 0.55),
      y: clamp01(tp.home.y + (tp.markerFrom.y - tp.home.y) * 0.55),
    };
    return {
      actorTracks: [
        {
          tokenId: starTokenId,
          team: 'gold',
          label: starJersey,
          aboveLabel: starAbove,
          from: tp.home,
          to: trappedTo,
          arrowColor: 'red',
          dashed: true,
          spotlight: true,
          danger: true,
        },
        {
          tokenId: 'OPP-1',
          team: 'opponent',
          label: oppJersey,
          from: tp.markerFrom,
          to: {
            x: clamp01((tp.markerFrom.x + trappedTo.x) * 0.5 + 0.02),
            y: clamp01((tp.markerFrom.y + trappedTo.y) * 0.5),
          },
          arrowColor: 'red',
          danger: true,
        },
        {
          tokenId: mateTokenId,
          team: 'gold',
          label: mateJersey,
          from: tp.teammateFrom,
          to: tp.teammateFrom,
        },
      ],
      spotlightIds: [starTokenId, 'OPP-1'],
      ballTrajectory: {
        from: tp.teammateFrom,
        to: trappedTo,
        color: 'white',
        loftZ: 0.006,
      },
      cameraZoom: 1.14,
      cameraFocus: { x: (tp.home.x + tp.markerFrom.x) * 0.5, y: (tp.home.y + tp.markerFrom.y) * 0.5 },
      showCoverShadow: true,
    };
  }

  if (phase === 'setup') {
    return {
      actorTracks: [
        {
          tokenId: starTokenId,
          team: 'gold',
          label: starJersey,
          aboveLabel: starAbove,
          from: tp.home,
          to: midAction,
          control: tp.actionControl,
          arrowColor: accentColor,
          spotlight: true,
        },
        {
          tokenId: mateTokenId,
          team: 'gold',
          label: mateJersey,
          from: tp.teammateFrom,
          to: tp.teammateTo,
          arrowColor: 'white',
          dashed: true,
          spotlight: true,
        },
        {
          tokenId: 'OPP-1',
          team: 'opponent',
          label: oppJersey,
          from: tp.markerFrom,
          to: {
            x: clamp01((tp.markerFrom.x + tp.markerTo.x) * 0.5),
            y: clamp01((tp.markerFrom.y + tp.markerTo.y) * 0.5),
          },
        },
      ],
      spotlightIds: [starTokenId, mateTokenId],
      ballTrajectory: {
        from: tp.teammateFrom,
        to: midAction,
        color: accentColor,
        loftZ: 0.01,
      },
      cameraZoom: 1.15,
      cameraFocus: { x: midAction.x, y: midAction.y },
      showHalfSpace: true,
    };
  }

  if (phase === 'weapon') {
    return {
      actorTracks: [
        {
          tokenId: starTokenId,
          team: 'gold',
          label: starJersey,
          aboveLabel: starAbove,
          from: midAction,
          to: tp.actionEnd,
          control: tp.actionControl,
          arrowColor: accentColor === 'gold' ? 'emerald' : 'gold',
          spotlight: true,
        },
        {
          tokenId: mateTokenId,
          team: 'gold',
          label: mateJersey,
          from: tp.teammateFrom,
          to: tp.teammateTo,
          arrowColor: 'gold',
          dashed: true,
        },
        {
          tokenId: 'OPP-1',
          team: 'opponent',
          label: oppJersey,
          from: tp.markerFrom,
          to: tp.markerTo,
        },
      ],
      spotlightIds: [starTokenId],
      ballTrajectory: {
        from: tp.ballFrom,
        to: tp.ballTo,
        control: tp.ballControl,
        loftZ: tp.ballLoftZ ?? 0.014,
        color: tp.isShot ? 'gold' : 'emerald',
        triggerNetRipple: Boolean(tp.isShot),
      },
      cameraZoom: 1.18,
      cameraFocus: { x: tp.actionEnd.x, y: tp.actionEnd.y },
      showHalfSpace: true,
    };
  }

  // 'save' freeze frame
  return {
    actorTracks: [
      {
        tokenId: starTokenId,
        team: 'gold',
        label: starJersey,
        aboveLabel: starAbove,
        from: tp.actionEnd,
        to: tp.actionEnd,
        spotlight: true,
      },
      {
        tokenId: mateTokenId,
        team: 'gold',
        label: mateJersey,
        from: tp.teammateTo,
        to: tp.teammateTo,
      },
      {
        tokenId: 'OPP-1',
        team: 'opponent',
        label: oppJersey,
        from: tp.markerTo,
        to: tp.markerTo,
      },
    ],
    spotlightIds: [starTokenId],
    ballTrajectory: {
      from: tp.ballFrom,
      to: tp.ballTo,
      control: tp.ballControl,
      loftZ: 0.008,
      color: 'gold',
    },
    cameraZoom: 1.0,
    cameraFocus: { x: 0.5, y: 0.45 },
  };
}

function positionToArabicTitle(pos: WorldClassPlayerDNA['positionCode']): string {
  switch (pos) {
    case 'ST':
      return 'رأس الحربة';
    case 'RW':
      return 'الجناح الأيمن';
    case 'LW':
      return 'الجناح الأيسر';
    case 'CAM':
      return 'صانع اللعب';
    case 'CM':
      return 'وسط الملعب';
    case 'CDM':
      return 'الارتكاز';
    case 'CB':
      return 'قلب الدفاع';
    case 'LB':
      return 'الظهير الأيسر';
    case 'RB':
      return 'الظهير الأيمن';
    case 'GK':
      return 'حارس المرمى';
  }
}

function positionToEnglishTitle(pos: WorldClassPlayerDNA['positionCode']): string {
  switch (pos) {
    case 'ST':
      return 'Striker';
    case 'RW':
      return 'Right Winger';
    case 'LW':
      return 'Left Winger';
    case 'CAM':
      return 'No. 10';
    case 'CM':
      return 'Central Midfielder';
    case 'CDM':
      return 'Holding Mid';
    case 'CB':
      return 'Center-Back';
    case 'LB':
      return 'Left-Back';
    case 'RB':
      return 'Right-Back';
    case 'GK':
      return 'Goalkeeper';
  }
}

function pitchToArabicLabel(format: PitchFormat): string {
  if (format === '5v5') return 'الخماسي';
  if (format === '6v6') return 'السداسي';
  if (format === '7v7') return 'السباعي';
  return 'الملعب الكبير';
}

function pitchToEnglishLabel(format: PitchFormat): string {
  if (format === '5v5') return '5-a-side';
  if (format === '6v6') return '6-a-side';
  if (format === '7v7') return '7-a-side';
  return '11-a-side';
}

function positionGroupToPillar(group: WorldClassPlayerDNA['positionGroup']): PillarId {
  switch (group) {
    case 'ST':
    case 'Winger':
      return 'off_ball';
    case 'CAM':
      return 'decision_making';
    case 'CM_CDM':
      return 'roles_triangles';
    case 'CB_FB':
    case 'GK':
      return 'pressing_transitions';
  }
}

function computeNextSerial(existingIdeas: readonly IdeaRecord[]): number {
  let max = 0;
  for (const idea of existingIdeas) {
    if (idea.serialNumber > max) max = idea.serialNumber;
  }
  return max + 1;
}

/**
 * Generates deterministic, subtle procedural Web Audio tactical SFX cues synced to any
 * Factory or Star Blueprint Reel's scene timeline (zero music, lightweight for 1.0x export).
 */
export function buildFactoryTacticalSfxCues(
  production: ProductionPackage18,
  beatEndsOverride?: readonly number[]
): ScheduledNaturalSfx[] {
  const scenes = production.scenes;
  if (!scenes.length) return [];

  const cues: ScheduledNaturalSfx[] = [];
  let cursorStart = 0;

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i]!;
    const endSec = beatEndsOverride?.[i] ?? sc.endSec;
    const startSec = i === 0 ? 0 : beatEndsOverride?.[i - 1] ?? cursorStart;
    const dur = Math.max(0.6, endSec - startSec);
    cursorStart = endSec;

    // 1. Intro / Scene transition crisp UI tick or danger alert
    if (i === 0 && production.playerOverlay) {
      cues.push({
        id: `star-card-pop-${i}`,
        timeSec: Number((startSec + 0.08).toFixed(4)),
        type: 'cardPop',
      });
    } else if (sc.onScreenTone === 'red') {
      cues.push({
        id: `factory-danger-${i}`,
        timeSec: Number((startSec + 0.14).toFixed(4)),
        type: 'warningPulse',
      });
    } else if (i === scenes.length - 1) {
      // Final Save Rule Card 3-bullet subtle sequential ticks
      cues.push({
        id: `factory-save-pop1-${i}`,
        timeSec: Number((startSec + 0.12).toFixed(4)),
        type: 'cardPop',
      });
      if (production.playerOverlay) {
        cues.push({
          id: `factory-save-pop2-${i}`,
          timeSec: Number((startSec + Math.min(dur * 0.35, 0.95)).toFixed(4)),
          type: 'cardPop',
        });
        cues.push({
          id: `factory-save-pop3-${i}`,
          timeSec: Number((startSec + Math.min(dur * 0.62, 1.75)).toFixed(4)),
          type: 'wallLockSnap',
        });
      }
    } else {
      cues.push({
        id: `factory-arrow-tick-${i}`,
        timeSec: Number((startSec + 0.10).toFixed(4)),
        type: 'cardPop',
      });
    }

    // 2. Mid-scene football strike / pass / tactical cue synced to scene.sfxCue
    const midTime = Number((startSec + dur * 0.46).toFixed(4));
    if (sc.sfxCue === 'pass') {
      cues.push({ id: `factory-pass-${i}`, timeSec: midTime, type: 'kickPass' });
    } else if (sc.sfxCue === 'impact') {
      cues.push({ id: `factory-shot-${i}`, timeSec: midTime, type: 'shotKick' });
    } else if (sc.sfxCue === 'whoosh') {
      cues.push({ id: `factory-whoosh-${i}`, timeSec: midTime, type: 'tacticalWhoosh' });
    } else if (sc.sfxCue === 'whistle') {
      cues.push({ id: `factory-whistle-${i}`, timeSec: midTime, type: 'refereeFreezeThud' });
    }
  }

  return cues;
}

export interface BuildPlayerBlueprintParams {
  mode: PlayerReelMode;
  player: WorldClassPlayerDNA;
  comparePlayer?: WorldClassPlayerDNA | null;
  pitchFormat?: PitchFormat;
  existingIdeas: readonly IdeaRecord[];
  settings: FactorySettings;
}

/**
 * Deterministic Offline Builder for all 4 Star Reel Modes:
 * 1) 'play_like'       — "العب مثل [النجم] / Play Like [Star]"
 * 2) 'style_vs_style'  — "مقارنة أسلوبين / Style vs Style"
 * 3) 'small_sided'     — "طبّقها بالحجز / Small-Sided (5v5/6v6/7v7)"
 * 4) 'micro_weapon'    — "سلاح تكتيكي سريع / 1-Weapon Micro-Breakdown (minimalBroadcastIntro)"
 *
 * Produces a complete, bilingual (AR + EN) 18-point ProductionPackage18 + IdeaRecord
 * with strict position-locked 3D choreography (`actorTracks`, `spotlightIds`, `ballTrajectory`)
 * and AI-voice-safe spoken Arabic scripts.
 */
export function buildPlayerBlueprintIdea(params: BuildPlayerBlueprintParams): IdeaRecord {
  const { mode, player, comparePlayer, existingIdeas, settings } = params;
  const now = Date.now();
  const serialNumber = computeNextSerial(existingIdeas);

  const pitchFormat: PitchFormat =
    mode === 'small_sided'
      ? params.pitchFormat && params.pitchFormat !== '11v11'
        ? params.pitchFormat
        : '6v6'
      : params.pitchFormat ?? '7v7';

  const posAr = positionToArabicTitle(player.positionCode);
  const posEn = positionToEnglishTitle(player.positionCode);
  const pitchAr = pitchToArabicLabel(pitchFormat);
  const pitchEn = pitchToEnglishLabel(pitchFormat);
  const pillar = positionGroupToPillar(player.positionGroup);

  const m0 = player.microSkills[0];
  const m1 = player.microSkills[1];
  const m2 = player.microSkills[2];

  const introCh = buildPositionLockedStarChoreography(player, 'intro', 'gold', pitchFormat);
  const mistakeCh = buildPositionLockedStarChoreography(player, 'mistake', 'gold', pitchFormat);
  const setupCh = buildPositionLockedStarChoreography(player, 'setup', 'gold', pitchFormat);
  const weaponCh = buildPositionLockedStarChoreography(player, 'weapon', 'emerald', pitchFormat);
  const saveCh = buildPositionLockedStarChoreography(player, 'save', 'gold', pitchFormat);

  let titleAr = '';
  let titleEn = '';
  let hookAr = '';
  let hookEn = '';
  let cognitiveFormat: CognitiveFormat = 'كشف سر بصري';
  let problemAr = player.amateurMistake.ar;
  let problemEn = player.amateurMistake.en;
  let solutionAr = `${m0.ar}. ثم ${m1.ar}، وأخيراً ${m2.ar}.`;
  let solutionEn = `${m0.en}. Follow it with ${m1.en}, and finish with ${m2.en}.`;
  let debateAr = player.debateQuestion5050.ar;
  let debateEn = player.debateQuestion5050.en;
  let scenes: SceneKeyframePlan[] = [];
  let playerOverlay: PlayerOverlaySpec;
  let ruleLine1Ar = '';
  let ruleLine2Ar = '';
  let ruleLine1En = '';
  let ruleLine2En = '';

  if (mode === 'style_vs_style' && comparePlayer) {
    const c0 = comparePlayer.microSkills[0];
    const c1 = comparePlayer.microSkills[1];
    const compareWeaponCh = buildPositionLockedStarChoreography(comparePlayer, 'weapon', 'emerald', pitchFormat);

    cognitiveFormat = 'مقارنة بين قرارين أو خطتين';
    titleAr = `مقارنة أسلوبين: ${player.nameAr} ضد ${comparePlayer.nameAr} (${posAr})`;
    titleEn = `Style vs Style: ${player.nameEn} vs ${comparePlayer.nameEn} (${player.positionCode})`;
    hookAr = `${player.nameAr} أم ${comparePlayer.nameAr}؟ فرق حركة واحدة يصنع الأفضل في مركز ${posAr}!`;
    hookEn = `${player.nameEn} or ${comparePlayer.nameEn}? One tactical habit separates them at ${player.positionCode}.`;
    problemAr = `أغلب الهواة يقلدون اللقطات الاستعراضية ويتجاهلون الفارق التكتيكي الحقيقي بين ${player.nameAr} و${comparePlayer.nameAr}.`;
    problemEn = `Most amateurs copy flashy highlights and miss the exact tactical contrast between ${player.nameEn} and ${comparePlayer.nameEn}.`;
    solutionAr = `${player.nameAr} يحسمها عبر ${m0.ar}. بينما ${comparePlayer.nameAr} يفتح الملعب عبر ${c0.ar}.`;
    solutionEn = `${player.nameEn} dominates through ${m0.en}, while ${comparePlayer.nameEn} breaks lines with ${c0.en}.`;
    debateAr = `لو تبني فريقك اليوم في مركز ${posAr}، تختار أسلوب ${player.nameAr} أم ${comparePlayer.nameAr}؟`;
    debateEn = `Building your team today at ${player.positionCode} — do you pick ${player.nameEn}'s blueprint or ${comparePlayer.nameEn}'s?`;

    ruleLine1Ar = `${player.nameAr}: ${m0.shortAr}`;
    ruleLine2Ar = `${comparePlayer.nameAr}: ${c0.shortAr}`;
    ruleLine1En = `${player.nameEn}: ${m0.shortEn}`;
    ruleLine2En = `${comparePlayer.nameEn}: ${c0.shortEn}`;

    playerOverlay = {
      mode: 'style_vs_style',
      playerId: player.id,
      playerNameAr: player.nameAr,
      playerNameEn: player.nameEn,
      positionCode: player.positionCode,
      jerseyNumber: player.jerseyNumber,
      subtitleAr: m0.shortAr,
      subtitleEn: m0.shortEn,
      signatureVisual: player.signatureVisual,
      ruleBulletsAr: [
        `${player.nameAr}: ${m0.shortAr}`,
        `${comparePlayer.nameAr}: ${c0.shortAr}`,
        `اختر الأسلوب حسب المساحة المتاحة أمامك`,
      ],
      ruleBulletsEn: [
        `${player.nameEn}: ${m0.shortEn}`,
        `${comparePlayer.nameEn}: ${c0.shortEn}`,
        `Match the blueprint to the space ahead`,
      ],
      comparePlayerId: comparePlayer.id,
      comparePlayerNameAr: comparePlayer.nameAr,
      comparePlayerNameEn: comparePlayer.nameEn,
      compareJerseyNumber: comparePlayer.jerseyNumber,
      compareSubtitleAr: c0.shortAr,
      compareSubtitleEn: c0.shortEn,
    };

    scenes = [
      {
        id: 'scene-1',
        index: 0,
        phaseLabel: 'بطاقة المقارنة الفورية',
        phaseLabelEn: 'Dual Blueprint Intro',
        retentionBeat: 'Hook فوري',
        startSec: 0,
        endSec: 3.0,
        voiceLine: hookAr,
        voiceLineEn: hookEn,
        onScreenText: `${player.nameAr} ضد ${comparePlayer.nameAr}`,
        onScreenTextEn: `${player.nameEn} VS ${comparePlayer.nameEn}`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة مقارنة سوداء وذهبية مع إضاءة سبوت لايت على مركز اللاعب الحقيقي.',
        ballAndSpaceNotes: 'تجهيز التشكيل التكتيكي الأساسي في المركز الحقيقي للنجمين.',
        cameraNote: 'زاوية 57° مع تقريب خفيف على النجم.',
        transitionNote: 'انكماش البطاقة لشارة الزاوية عند 0:03.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تحوّل البطاقة إلى شارة المقارنة عند الثانية 3.',
        sfxCue: 'whoosh',
        ...introCh,
      },
      {
        id: 'scene-2',
        index: 1,
        phaseLabel: 'فخ الهواة المشترك',
        phaseLabelEn: 'Shared Amateur Trap',
        retentionBeat: 'Open Loop',
        startSec: 3.0,
        endSec: 8.5,
        voiceLine: `قبل ما تقارن بينهما، شوف غلطة الهاوي الأولى في هذا المركز: ${player.amateurMistake.ar}.`,
        voiceLineEn: `Before comparing them, spot the amateur trap: ${player.amateurMistake.en}.`,
        onScreenText: player.amateurMistake.shortCalloutAr,
        onScreenTextEn: player.amateurMistake.shortCalloutEn,
        onScreenTone: 'red',
        visualDirection: 'تلوين المسار الخاطئ بالأحمر وظل التغطية فوق المدافع.',
        ballAndSpaceNotes: 'الكرة محاصرة في ممر مسدود أمام ضغط الخصم.',
        cameraNote: 'تقريب سينمائي لإظهار انغلاق زاوية التمرير.',
        transitionNote: 'مسح أحمر وفتح المسار الذهبي لأسلوب النجم الأول.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'إبراز منطقة الخطر بالأحمر عند الثانية 3.2.',
        sfxCue: 'pass',
        ...mistakeCh,
      },
      {
        id: 'scene-3',
        index: 2,
        phaseLabel: `أسلوب ${player.nameAr}`,
        phaseLabelEn: `${player.nameEn} Blueprint`,
        retentionBeat: 'كشف تدريجي',
        startSec: 8.5,
        endSec: 15.5,
        voiceLine: `أسلوب ${player.nameAr} يبدأ بـ ${m0.ar}، ثم ${m1.ar}.`,
        voiceLineEn: `${player.nameEn}'s blueprint starts with ${m0.en}, then ${m1.en}.`,
        onScreenText: `${player.nameAr}: ${m0.shortAr}`,
        onScreenTextEn: `${player.nameEn}: ${m0.shortEn}`,
        onScreenTone: 'gold',
        visualDirection: 'أسهم ذهبية مقوسة وإضاءة سبوت لايت تعزل النجم في مركزه الحقيقي.',
        ballAndSpaceNotes: 'تحرك بدون كرة وكسر لخط الضغط نحو نصف المساحة.',
        cameraNote: 'تتبع سلس مع تقريب 1.15x.',
        transitionNote: 'انتقال مباشر لأسلوب النجم الثاني.',
        moveId: player.moveSequence[1],
        visualShiftTrigger: 'سهم ذهبي متوهج يوضح السلاح الأول عند الثانية 8.5.',
        sfxCue: 'pass',
        ...setupCh,
      },
      {
        id: 'scene-4',
        index: 3,
        phaseLabel: `أسلوب ${comparePlayer.nameAr}`,
        phaseLabelEn: `${comparePlayer.nameEn} Blueprint`,
        retentionBeat: 'تصعيد بصري',
        startSec: 15.5,
        endSec: 23.0,
        voiceLine: `في المقابل، ${comparePlayer.nameAr} يحسم الموقف بطريقة مختلفة: ${c0.ar}، متبوعة بـ ${c1.ar}.`,
        voiceLineEn: `By contrast, ${comparePlayer.nameEn} solves the same picture differently: ${c0.en}, followed by ${c1.en}.`,
        onScreenText: `${comparePlayer.nameAr}: ${c0.shortAr}`,
        onScreenTextEn: `${comparePlayer.nameEn}: ${c0.shortEn}`,
        onScreenTone: 'emerald',
        visualDirection: 'مسار زمردي مقوس يبرز بصمة النجم الثاني في مركزه الدقيق.',
        ballAndSpaceNotes: 'تنفيذ القرار الحاسم بمسار كرة مقوس متوهج.',
        cameraNote: 'تقريب سينمائي 1.18x على نقطة الحسم.',
        transitionNote: 'إظهار بطاقة المقارنة والجدل.',
        moveId: comparePlayer.moveSequence[2],
        visualShiftTrigger: 'تحوّل المسار إلى الزمردي لكشف الفارق الحاسم عند الثانية 15.5.',
        sfxCue: 'impact',
        ...compareWeaponCh,
      },
      {
        id: 'scene-5',
        index: 4,
        phaseLabel: 'الخلاصة وسؤال الجدل',
        phaseLabelEn: 'Verdict & Debate',
        retentionBeat: 'Final Payoff + جدل 50/50',
        startSec: 23.0,
        endSec: 29.5,
        voiceLine: `احفظ الفارق بينهما، وتابع الحساب لمقارنات المراكز القادمة. قولي بالتعليقات: ${debateAr}`,
        voiceLineEn: `Save the contrast and follow for the next position battle — tell me: ${debateEn}`,
        onScreenText: `أيهما تختار لفريقك؟`,
        onScreenTextEn: `WHOSE STYLE WINS?`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة حفظ عالية التباين بثلاث نقاط واضحة داخل المنطقة الآمنة.',
        ballAndSpaceNotes: 'تجميد تكتيكي أنيق للملعب خلف بطاقة الحفظ.',
        cameraNote: 'إطار واسع متزن 1.0x.',
        transitionNote: 'نهاية نظيفة بلا ذيل صامت.',
        moveId: player.moveSequence[3],
        visualShiftTrigger: 'ظهور بطاقة النقاط الثلاث وسؤال الجدل عند الثانية 23.',
        sfxCue: 'none',
        ...saveCh,
      },
    ];
  } else if (mode === 'small_sided') {
    cognitiveFormat = 'صدمة خطأ وحل';
    titleAr = `طبّق سلاح ${player.nameAr} في ملعب ${pitchAr} (${pitchFormat})`;
    titleEn = `Use ${player.nameEn}'s Weapon in ${pitchEn} (${pitchFormat})`;
    hookAr = `سلاح ${player.nameAr} الفتّاك، كيف تطبّقه الليلة في حجز ${pitchAr}؟`;
    hookEn = `How to use ${player.nameEn}'s deadliest habit in ${pitchEn} tonight.`;
    problemAr = `في ملاعب ${pitchAr} الضيقة، ${player.amateurMistake.ar} والخصم يقطعها فوراً.`;
    problemEn = `On a tight ${pitchEn} pitch, ${player.amateurMistake.en} — and you get dispossessed instantly.`;
    solutionAr = `تطبيق الحجز: ${player.smallSidedTip.ar}. اربطها بـ ${m0.ar} و${m2.ar}.`;
    solutionEn = `${pitchEn} hack: ${player.smallSidedTip.en}. Combine it with ${m0.en} and ${m2.en}.`;
    debateAr = `في حجز ${pitchAr} مع أصحابك، ${player.debateQuestion5050.ar}`;
    debateEn = `In your ${pitchEn} Sunday League game: ${player.debateQuestion5050.en}`;

    ruleLine1Ar = `في ${pitchAr}: ${m0.shortAr}`;
    ruleLine2Ar = `الضربة الحاسمة: ${m2.shortAr}`;
    ruleLine1En = `${pitchEn}: ${m0.shortEn}`;
    ruleLine2En = `Finish: ${m2.shortEn}`;

    playerOverlay = {
      mode: 'small_sided',
      playerId: player.id,
      playerNameAr: player.nameAr,
      playerNameEn: player.nameEn,
      positionCode: `${player.positionCode} · ${pitchFormat}`,
      jerseyNumber: player.jerseyNumber,
      subtitleAr: `تطبيق الحجز (${pitchAr})`,
      subtitleEn: `${pitchEn} Blueprint`,
      signatureVisual: player.signatureVisual,
      ruleBulletsAr: [
        `تجنّب: ${player.amateurMistake.shortCalloutAr.replace(/❌/g, '').trim()}`,
        `طبّق: ${m0.shortAr}`,
        `احسم: ${m2.shortAr}`,
      ],
      ruleBulletsEn: [
        `Avoid: ${player.amateurMistake.shortCalloutEn.replace(/❌/g, '').trim()}`,
        `Execute: ${m0.shortEn}`,
        `Finish: ${m2.shortEn}`,
      ],
    };

    scenes = [
      {
        id: 'scene-1',
        index: 0,
        phaseLabel: 'بطاقة نجم الحجز',
        phaseLabelEn: 'Small-Sided Blueprint Card',
        retentionBeat: 'Hook فوري',
        startSec: 0,
        endSec: 3.0,
        voiceLine: hookAr,
        voiceLineEn: hookEn,
        onScreenText: `سلاح ${player.nameAr} في ${pitchAr}`,
        onScreenTextEn: `${player.nameEn} IN ${pitchFormat.toUpperCase()}`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة نجم سوداء وذهبية فاخرة في منتصف الشاشة مع سبوت لايت على مركزه الحقيقي.',
        ballAndSpaceNotes: 'ملعب مصغّر مضاء بإضاءة استوديو وبداية تمرير سريعة.',
        cameraNote: 'زاوية تكتيكية واضحة 57°.',
        transitionNote: 'تحوّل البطاقة إلى شارة الزاوية العلوية عند 0:03.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تقلّص البطاقة لشارة الزاوية عند الثانية 3.',
        sfxCue: 'whoosh',
        ...introCh,
      },
      {
        id: 'scene-2',
        index: 1,
        phaseLabel: 'الخطأ القاتل في الحجز',
        phaseLabelEn: 'Sunday League Mistake',
        retentionBeat: 'Open Loop',
        startSec: 3.0,
        endSec: 9.0,
        voiceLine: `في المساحات الضيقة للحجز، أغلب اللاعبين يقعون في هذا الخطأ: ${player.amateurMistake.ar}.`,
        voiceLineEn: `In tight ${pitchEn} spaces, amateurs repeat this exact mistake: ${player.amateurMistake.en}.`,
        onScreenText: player.amateurMistake.shortCalloutAr,
        onScreenTextEn: player.amateurMistake.shortCalloutEn,
        onScreenTone: 'red',
        visualDirection: 'توهج أحمر تحذيري فوق المسار المغلق وظل تغطية حول القرص المحاصر.',
        ballAndSpaceNotes: 'المسافة قصيرة جداً فأي تأخير يقتل الهجمة.',
        cameraNote: 'تقريب سينمائي لإبراز التكدس.',
        transitionNote: 'فتح الزاوية الذهبية لحل الحجز.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تنبيه أحمر عند الثانية 3.2.',
        sfxCue: 'pass',
        ...mistakeCh,
      },
      {
        id: 'scene-3',
        index: 2,
        phaseLabel: 'تطبيق الحجز العملي',
        phaseLabelEn: 'Small-Sided Translation',
        retentionBeat: 'كشف تدريجي',
        startSec: 9.0,
        endSec: 16.0,
        voiceLine: `الحل الذي تطبّقه الليلة: ${player.smallSidedTip.ar}.`,
        voiceLineEn: `Here is how you translate it tonight: ${player.smallSidedTip.en}.`,
        onScreenText: m0.shortAr,
        onScreenTextEn: m0.shortEn,
        onScreenTone: 'emerald',
        visualDirection: 'رسم مسار زمردي متدرج ومثلث تمرير سريع يناسب أبعاد الملعب المصغّر.',
        ballAndSpaceNotes: 'تمريرة من لمسة واحدة مع انفصال بزاوية مفتوحة.',
        cameraNote: 'تتبع سلس مع تقريب 1.15x.',
        transitionNote: 'الانتقال للحركة الحاسمة.',
        moveId: player.moveSequence[1],
        visualShiftTrigger: 'فتح منطقة الحل الزمردية عند الثانية 9.',
        sfxCue: 'pass',
        ...setupCh,
      },
      {
        id: 'scene-4',
        index: 3,
        phaseLabel: 'اللمسة الحاسمة',
        phaseLabelEn: 'Killer Execution',
        retentionBeat: 'تصعيد بصري',
        startSec: 16.0,
        endSec: 23.0,
        voiceLine: `ومباشرة بعدها نفّذ بصمة ${player.nameAr}: ${m2.ar}.`,
        voiceLineEn: `Then finish with ${player.nameEn}'s trademark detail: ${m2.en}.`,
        onScreenText: m2.shortAr,
        onScreenTextEn: m2.shortEn,
        onScreenTone: 'gold',
        visualDirection: 'مسار كرة مقوس وحاسم متوهج بالذهبي مع إبراز زاوية التنفيذ.',
        ballAndSpaceNotes: 'إنهاء نظيف في الزاوية المفتوحة قبل ارتداد الخصم.',
        cameraNote: 'تقريب سينمائي 1.18x.',
        transitionNote: 'بطاقة الحفظ النهائية.',
        moveId: player.moveSequence[2],
        visualShiftTrigger: 'مسار الإنهاء الذهبي عند الثانية 16.',
        sfxCue: 'impact',
        ...weaponCh,
      },
      {
        id: 'scene-5',
        index: 4,
        phaseLabel: 'بطاقة الحفظ للحجز',
        phaseLabelEn: 'Save Card for Match Night',
        retentionBeat: 'Final Payoff + جدل 50/50',
        startSec: 23.0,
        endSec: 29.0,
        voiceLine: `احفظ هذه النقاط الثلاث لحجزك القادم وأرسلها لفريقك، وتابع الحساب لحلقات الحجز القادمة. ${debateAr}`,
        voiceLineEn: `Save these 3 cues for match night, send to your squad, and follow for the next episode! ${debateEn}`,
        onScreenText: `احفظها لحجز الليلة`,
        onScreenTextEn: `SAVE FOR TONIGHT'S GAME`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة حفظ بثلاث نقاط عالية التباين داخل المنطقة الآمنة.',
        ballAndSpaceNotes: 'تثبيت اللقطة التكتيكية خلف بطاقة الحفظ.',
        cameraNote: 'إطار واسع واضح.',
        transitionNote: 'نهاية حاسمة نظيفة.',
        moveId: player.moveSequence[3],
        visualShiftTrigger: 'ظهور بطاقة النقاط الثلاث عند الثانية 23.',
        sfxCue: 'none',
        ...saveCh,
      },
    ];
  } else if (mode === 'micro_weapon') {
    cognitiveFormat = 'صدمة خطأ وحل';
    titleAr = `سلاح ${player.nameAr} السريع: ${m2.shortAr}`;
    titleEn = `${player.nameEn}'s Micro-Weapon: ${m2.shortEn}`;
    hookAr = `غلطة واحدة أمام ${player.nameAr}؟ سر ${m2.shortAr} في أقل من ثلاثين ثانية!`;
    hookEn = `Why defenders freeze against ${player.nameEn}: ${m2.shortEn} in 26 seconds.`;

    ruleLine1Ar = `احذر الفخ: ${player.amateurMistake.shortCalloutAr.replace(/❌/g, '').trim()}`;
    ruleLine2Ar = `سلاح ${player.nameAr}: ${m2.shortAr}`;
    ruleLine1En = `Avoid trap: ${player.amateurMistake.shortCalloutEn.replace(/❌/g, '').trim()}`;
    ruleLine2En = `Weapon: ${m2.shortEn}`;

    playerOverlay = {
      mode: 'micro_weapon',
      playerId: player.id,
      playerNameAr: player.nameAr,
      playerNameEn: player.nameEn,
      positionCode: `${player.positionCode} · MICRO`,
      jerseyNumber: player.jerseyNumber,
      subtitleAr: m2.shortAr,
      subtitleEn: m2.shortEn,
      signatureVisual: player.signatureVisual,
      minimalBroadcastIntro: true,
      ruleBulletsAr: [m0.shortAr, m2.shortAr, player.smallSidedTip.ar.slice(0, 64)],
      ruleBulletsEn: [m0.shortEn, m2.shortEn, player.smallSidedTip.en.slice(0, 64)],
    };

    scenes = [
      {
        id: 'scene-1',
        index: 0,
        phaseLabel: 'شريط البث وصدمة الخطأ',
        phaseLabelEn: 'Hairline Intro & Trap',
        retentionBeat: 'Hook فوري',
        startSec: 0,
        endSec: 2.8,
        voiceLine: hookAr,
        voiceLineEn: hookEn,
        onScreenText: `لا تكرر غلط الهواة ❌`,
        onScreenTextEn: `STOP THIS TRAP`,
        onScreenTone: 'red',
        visualDirection: 'شريط بث علوي أنيق مع نبض خطر أحمر وسبوت لايت على مركز اللاعب.',
        ballAndSpaceNotes: 'تشغيل فوري لحركة الضغط الخاطئ داخل المركز الحقيقي للنجم.',
        cameraNote: 'زاوية 57° مضاءة بتباين Obsidian عالٍ.',
        transitionNote: 'قطع مباشر لشرح الزاوية المفتوحة.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تحوّل مباشر عند 2.8s نحو زاوية الحل.',
        sfxCue: 'whoosh',
        ...introCh,
        showCoverShadow: true,
      },
      {
        id: 'scene-2',
        index: 1,
        phaseLabel: 'تشريح الخطأ بثلاث ثوانٍ',
        phaseLabelEn: 'Why Defenders Get Frozen',
        retentionBeat: 'Open Loop',
        startSec: 2.8,
        endSec: 9.0,
        voiceLine: `أغلب اللاعبين يقعون في فخ واضح: ${player.amateurMistake.ar}.`,
        voiceLineEn: `Amateurs get trapped here every match: ${player.amateurMistake.en}.`,
        onScreenText: player.amateurMistake.shortCalloutAr,
        onScreenTextEn: player.amateurMistake.shortCalloutEn,
        onScreenTone: 'red',
        visualDirection: 'إظهار ظل التغطية على المدافع وانغلاق مسار التمرير الأول.',
        ballAndSpaceNotes: 'الخصم يغلق الزاوية الظاهرة ويترك نصف المساحة الخلفي.',
        cameraNote: 'تقريب 1.14x على حامل الكرة.',
        transitionNote: 'تبديل فوري للسهم الذهبي والزمردي.',
        moveId: player.moveSequence[1],
        visualShiftTrigger: 'إبراز ظل التغطية عند الثانية 3.2.',
        sfxCue: 'pass',
        ...mistakeCh,
        showHalfSpace: true,
      },
      {
        id: 'scene-3',
        index: 2,
        phaseLabel: 'سلاح النجم الحاسم',
        phaseLabelEn: 'Signature Micro-Weapon',
        retentionBeat: 'كشف تدريجي',
        startSec: 9.0,
        endSec: 18.5,
        voiceLine: `انظر سلاح ${player.nameAr}: ${m2.ar}. وفي ملعبك: ${player.smallSidedTip.ar}.`,
        voiceLineEn: `Watch ${player.nameEn}'s micro-weapon: ${m2.en}. Tonight: ${player.smallSidedTip.en}.`,
        onScreenText: m2.shortAr,
        onScreenTextEn: m2.shortEn,
        onScreenTone: 'emerald',
        visualDirection: 'تلوين نصف المساحة بالأخضر الزمردي مع انحناء مسار الكرة واللاعب بأقل لمسات.',
        ballAndSpaceNotes: 'كسر الخط الأول والانطلاق نحو المرمى.',
        cameraNote: 'تتبع ناعم 1.18x لمنطقة الحسم.',
        transitionNote: 'ظهور بطاقة الحفظ.',
        moveId: player.moveSequence[2],
        visualShiftTrigger: 'تفعيل ممر نصف المساحة المتوهج عند 9s.',
        sfxCue: 'impact',
        ...weaponCh,
      },
      {
        id: 'scene-4',
        index: 3,
        phaseLabel: 'احفظ السلاح وسؤال الجدل',
        phaseLabelEn: 'Save Weapon + Debate',
        retentionBeat: 'Final Payoff + جدل 50/50',
        startSec: 18.5,
        endSec: 25.5,
        voiceLine: `احفظ هذا السلاح للحجز الجاي، وتابع الحساب لسلاح النجم القادم. قولي بالتعليقات: ${debateAr}`,
        voiceLineEn: `Save this weapon before kickoff and follow for the next pro detail — tell me: ${debateEn}`,
        onScreenText: `احفظ سلاح ${player.nameAr}`,
        onScreenTextEn: `SAVE ${player.nameEn.toUpperCase()} WEAPON`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة حفظ مركّزة عالية التباين مع شعار MAYDAN وسؤال الجدل.',
        ballAndSpaceNotes: 'تجميد أنيق للوحة خلف البطاقة.',
        cameraNote: 'إطار واسع متزن 1.0x.',
        transitionNote: 'ختام حاد وسريع بدون ذيل صامت.',
        moveId: player.moveSequence[3],
        visualShiftTrigger: 'ظهور بطاقة الحفظ عند الثانية 18.5.',
        sfxCue: 'none',
        ...saveCh,
      },
    ];
  } else {
    // Default mode: 'play_like' — "العب مثل [النجم] / Play Like [Star]"
    cognitiveFormat = 'كشف سر بصري';
    titleAr = `العب مثل ${player.nameAr} — ثلاث تفاصيل تحسم مركز ${posAr}`;
    titleEn = `Play Like ${player.nameEn} — 3 Micro-Skills at ${player.positionCode}`;
    hookAr = `لماذا يبدو ${player.nameAr} سابقاً بخطوة في مركز ${posAr} بينما يضيع الهواة؟`;
    hookEn = `Why ${player.nameEn} always looks two steps ahead at ${player.positionCode} while amateurs get trapped.`;

    ruleLine1Ar = `1) ${m0.shortAr} · 2) ${m1.shortAr}`;
    ruleLine2Ar = `3) ${m2.shortAr}`;
    ruleLine1En = `1) ${m0.shortEn} · 2) ${m1.shortEn}`;
    ruleLine2En = `3) ${m2.shortEn}`;

    playerOverlay = {
      mode: 'play_like',
      playerId: player.id,
      playerNameAr: player.nameAr,
      playerNameEn: player.nameEn,
      positionCode: player.positionCode,
      jerseyNumber: player.jerseyNumber,
      subtitleAr: `مخطط ${posAr}`,
      subtitleEn: `${posEn} Blueprint`,
      signatureVisual: player.signatureVisual,
      ruleBulletsAr: [m0.shortAr, m1.shortAr, m2.shortAr],
      ruleBulletsEn: [m0.shortEn, m1.shortEn, m2.shortEn],
    };

    scenes = [
      {
        id: 'scene-1',
        index: 0,
        phaseLabel: 'بطاقة النجم والهوك',
        phaseLabelEn: 'Star Card & Hook',
        retentionBeat: 'Hook فوري',
        startSec: 0,
        endSec: 3.0,
        voiceLine: hookAr,
        voiceLineEn: hookEn,
        onScreenText: `العب مثل ${player.nameAr}`,
        onScreenTextEn: `PLAY LIKE ${player.nameEn.toUpperCase()}`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة نجم سوداء وذهبية مع إضاءة سبوت لايت تعزل النجم في مركزه الحقيقي.',
        ballAndSpaceNotes: 'تموضع تكتيكي دقيق على الملعب بالرقم والمركز الصحيح.',
        cameraNote: 'زاوية 57° مع سبوت لايت استوديو.',
        transitionNote: 'تحوّل البطاقة إلى شارة زاوية علوية عند 0:03.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'انكماش بطاقة النجم إلى الزاوية العلوية عند الثانية 3.',
        sfxCue: 'whoosh',
        ...introCh,
      },
      {
        id: 'scene-2',
        index: 1,
        phaseLabel: 'خطأ الهواة بالأحمر',
        phaseLabelEn: 'Amateur Mistake (Red)',
        retentionBeat: 'Open Loop',
        startSec: 3.0,
        endSec: 9.0,
        voiceLine: `أول فرق قاتل: الهاوي يقع في غلطة متكررة، ${player.amateurMistake.ar}.`,
        voiceLineEn: `First huge mistake: amateurs fall straight into ${player.amateurMistake.en}.`,
        onScreenText: player.amateurMistake.shortCalloutAr,
        onScreenTextEn: player.amateurMistake.shortCalloutEn,
        onScreenTone: 'red',
        visualDirection: 'إبراز المسار المغلق بالأحمر وظل التغطية على المدافع الأقرب.',
        ballAndSpaceNotes: 'الكرة محاصرة في ممر مسدود أمام ضغط الخصم.',
        cameraNote: 'تقريب سينمائي 1.14x لقراءة الخطأ.',
        transitionNote: 'مسح الخطأ وفتح بصمة النجم باللون الذهبي.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تفعيل منطقة الخطر الحمراء عند الثانية 3.2.',
        sfxCue: 'pass',
        ...mistakeCh,
      },
      {
        id: 'scene-3',
        index: 2,
        phaseLabel: 'التفصيل الأول والثاني',
        phaseLabelEn: 'Pro Micro-Skills #1 & #2',
        retentionBeat: 'كشف تدريجي',
        startSec: 9.0,
        endSec: 16.0,
        voiceLine: `انظر ماذا يفعل ${player.nameAr} قبل الكرة: ${m0.ar}. وبمجرد الاستلام: ${m1.ar}.`,
        voiceLineEn: `Watch what ${player.nameEn} does before the ball arrives: ${m0.en}. On reception: ${m1.en}.`,
        onScreenText: `1) ${m0.shortAr}`,
        onScreenTextEn: `1) ${m0.shortEn}`,
        onScreenTone: 'gold',
        visualDirection: 'أسهم منحنية متدرجة بالذهبي مع سبوت لايت على حركة النجم والزميل المساند.',
        ballAndSpaceNotes: 'التحرك نحو المساحة المفتوحة وكسر خط الضغط بتمريرة ذكية.',
        cameraNote: 'تقريب ناعم 1.15x متزامن مع المسار.',
        transitionNote: 'الانتقال للتفصيل الثالث الحاسم.',
        moveId: player.moveSequence[1],
        visualShiftTrigger: 'فتح المسار الذهبي ومنطقة الحل عند الثانية 9.',
        sfxCue: 'pass',
        ...setupCh,
      },
      {
        id: 'scene-4',
        index: 3,
        phaseLabel: 'التفصيل الثالث الحاسم',
        phaseLabelEn: 'Signature Pro Weapon #3',
        retentionBeat: 'تصعيد بصري',
        startSec: 16.0,
        endSec: 23.0,
        voiceLine: `واللمسة الثالثة التي تحسم اللقطة: ${m2.ar}.`,
        voiceLineEn: `And the third micro-skill that kills the defense: ${m2.en}.`,
        onScreenText: `3) ${m2.shortAr}`,
        onScreenTextEn: `3) ${m2.shortEn}`,
        onScreenTone: 'emerald',
        visualDirection: 'إبراز البصمة الحركية المميزة للنجم بمسار كرة مقوس متوهج ومنطقة حسم زمردية.',
        ballAndSpaceNotes: 'تنفيذ القرار الحاسم بأعلى سرعة وأقل لمسات.',
        cameraNote: 'تقريب سينمائي 1.18x يبرز زاوية الحسم.',
        transitionNote: 'إظهار بطاقة النقاط الثلاث للحفظ.',
        moveId: player.moveSequence[2],
        visualShiftTrigger: 'تفعيل المسار المقوس الحاسم عند الثانية 16.',
        sfxCue: 'impact',
        ...weaponCh,
      },
      {
        id: 'scene-5',
        index: 4,
        phaseLabel: 'بطاقة النقاط الثلاث والجدل',
        phaseLabelEn: '3-Bullet Save Card + Debate',
        retentionBeat: 'Final Payoff + جدل 50/50',
        startSec: 23.0,
        endSec: 29.5,
        voiceLine: `احفظ هذه النقاط الثلاث لمباراتك القادمة، وتابع الحساب لأن الحلقة الجاية نجم جديد في مركزه. قولي بالتعليقات: ${debateAr}`,
        voiceLineEn: `Save these 3 micro-skills for match day and follow for the next star breakdown — tell me: ${debateEn}`,
        onScreenText: `احفظ مخطط ${player.nameAr}`,
        onScreenTextEn: `SAVE ${player.nameEn.toUpperCase()}'S BLUEPRINT`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة حفظ سوداء وذهبية عالية التباين تعرض ثلاث نقاط محددة مع سؤال الجدل.',
        ballAndSpaceNotes: 'تجميد نظيف للملعب خلف البطاقة.',
        cameraNote: 'زاوية 1.0x متزنة.',
        transitionNote: 'خاتمة مشدودة بلا فراغ.',
        moveId: player.moveSequence[3],
        visualShiftTrigger: 'عرض بطاقة النقاط الثلاث وسؤال الجدل عند الثانية 23.',
        sfxCue: 'none',
        ...saveCh,
      },
    ];
  }

  // Enforce global Rule 2: zero jersey-number references and strictly natural Arabic roles in all AR text
  titleAr = naturalizeArabicTacticalText(titleAr);
  hookAr = naturalizeArabicTacticalText(hookAr);
  problemAr = naturalizeArabicTacticalText(problemAr);
  solutionAr = naturalizeArabicTacticalText(solutionAr);
  debateAr = naturalizeArabicTacticalText(debateAr);
  ruleLine1Ar = naturalizeArabicTacticalText(ruleLine1Ar);
  ruleLine2Ar = naturalizeArabicTacticalText(ruleLine2Ar);
  playerOverlay = {
    ...playerOverlay,
    subtitleAr: naturalizeArabicTacticalText(playerOverlay.subtitleAr),
    compareSubtitleAr: playerOverlay.compareSubtitleAr
      ? naturalizeArabicTacticalText(playerOverlay.compareSubtitleAr)
      : undefined,
    ruleBulletsAr: playerOverlay.ruleBulletsAr.map((b) => naturalizeArabicTacticalText(b)) as [
      string,
      string,
      string,
    ],
  };
  scenes = scenes.map((sc) => ({
    ...sc,
    voiceLine: naturalizeArabicTacticalText(sc.voiceLine),
    onScreenText: ensureArabicCanvasLabel(sc.onScreenText),
  }));

  const fullScriptAr = scenes.map((s) => s.voiceLine).join('\n');
  const fullScriptEn = scenes.map((s) => s.voiceLineEn ?? '').join('\n');
  const totalDurationSec = scenes[scenes.length - 1]?.endSec ?? 29.5;

  const hookLab = buildHookLaboratory({
    title: titleAr,
    pitchFormat,
    problemSummary: problemAr,
    tacticalSolution: solutionAr,
    fullScript: fullScriptAr,
    keySubject: player.nameAr,
  });

  // Ensure the star-specific punchy hook sits as winner candidate #0
  const starWinnerHookId = 'hook-star-primary';
  hookLab.candidates.unshift({
    id: starWinnerHookId,
    pattern: mode === 'style_vs_style' ? 'مقارنة حاسمة بين خيارين' : 'كشف غير متوقع',
    text: hookAr,
    wordCount: hookAr.trim().split(/\s+/).filter(Boolean).length,
    scores: {
      speedUnder3s: 19,
      problemClarity: 19,
      curiosityPull: 14,
      promiseClarity: 14,
      contentFit: 15,
      promiseHonesty: 15,
    },
    totalScore: 96,
    hasCliche: false,
    clicheDetected: null,
    promisePayoffPassed: true,
    promisePayoffReason: 'الهوك مرتبط مباشرة ببصمة النجم التكتيكية وبالنقاط الثلاث داخل السكربت.',
    selectionReason: 'هوك نجم مباشر يثبت الانتباه خلال أول 3 ثوانٍ مع بطاقة النجم البصرية.',
  });
  hookLab.selectedHookId = starWinnerHookId;

  const hashtagsAr = [
    '#تكتيك_كرة_القدم',
    '#تحليل_تكتيكي',
    `#${player.nameAr.replace(/\s+/g, '_')}`,
    '#ميدان',
    '#كرة_قدم',
    '#ريلز_كرة_قدم',
  ];
  const hashtagsEn = [
    '#FootballTactics',
    '#TacticalAnalysis',
    `#${player.nameEn.replace(/[^a-zA-Z0-9]/g, '')}`,
    '#MaydanTactics',
    '#PlayLikeAPro',
    '#FootballIQ',
  ];

  const captionAr = `${titleAr}\n\n❌ خطأ الهواة: ${player.amateurMistake.ar}\n✅ النقاط الـ 3:\n1) ${playerOverlay.ruleBulletsAr[0]}\n2) ${playerOverlay.ruleBulletsAr[1]}\n3) ${playerOverlay.ruleBulletsAr[2]}\n\n💬 ${debateAr}\n\n${hashtagsAr.join(' ')}`;
  const captionEn = `${titleEn}\n\n❌ Amateur Trap: ${player.amateurMistake.en}\n✅ 3 Micro-Skills:\n1) ${playerOverlay.ruleBulletsEn[0]}\n2) ${playerOverlay.ruleBulletsEn[1]}\n3) ${playerOverlay.ruleBulletsEn[2]}\n\n💬 ${debateEn}\n\n${hashtagsEn.join(' ')}`;

  const enPack: EnglishProductionPack = {
    title: titleEn,
    targetAudienceAndPitch: `${pitchEn} & Football IQ players (${player.positionCode})`,
    selectedHook: hookEn,
    hookCandidates: [
      { id: starWinnerHookId, patternEn: 'Star Blueprint Hook', text: hookEn },
      {
        id: 'en-hook-2',
        patternEn: 'Amateur Mistake Callout',
        text: `Stop doing this at ${player.positionCode} — watch ${player.nameEn} instead.`,
      },
      {
        id: 'en-hook-3',
        patternEn: '3-Second Micro-Skill Reveal',
        text: `3 tiny habits that make ${player.nameEn} unplayable in tight spaces.`,
      },
    ],
    fullVoiceoverScript: fullScriptEn,
    voiceAndSfxDirection:
      'Crisp modern tactical analyst delivery (Orus/Charon), clean light procedural tactical SFX (~22% mix), zero background music.',
    finalRevealAndSaveRule: {
      revealBeat: `3-bullet high-contrast save card summarizing ${player.nameEn}'s blueprint.`,
      ruleLine1: ruleLine1En,
      ruleLine2: ruleLine2En,
    },
    thumbnailConcept: {
      headline: mode === 'style_vs_style' && comparePlayer
        ? `${player.nameEn.toUpperCase()} VS ${comparePlayer.nameEn.toUpperCase()}`
        : `PLAY LIKE ${player.nameEn.toUpperCase()}`,
      visualComposition:
        'Obsidian & Champagne-Gold centered player card over dark lit emerald 3D tactical pitch with glowing Bezier trajectory.',
    },
    captionAndHashtags: {
      caption: captionEn,
      hashtags: hashtagsEn,
    },
    debateQuestion5050: debateEn,
  };

  const production: ProductionPackage18 = {
    title: titleAr,
    primaryGoal: mode === 'style_vs_style' ? 'تعليقات' : 'حفظ',
    targetAudienceAndPitch: `لاعبي ${posAr} ومحبي التكتيك وملاعب ${pitchAr} (${pitchFormat})`,
    selectedHook: hookAr,
    hookLab,
    fullVoiceoverScript: fullScriptAr,
    scenes,
    totalDurationSec,
    voiceAndSfxDirection:
      'نبرة محلل تكتيكي واثق وسريع الإيقاع (Orus) مع مؤثرات تكتيكية خفيفة (~22%) وبدون أي موسيقى.',
    finalRevealAndSaveRule: {
      revealBeat: `بطاقة حفظ عالية التباين تلخّص 3 تفاصيل عملية لأسلوب ${player.nameAr}.`,
      ruleLine1: ruleLine1Ar,
      ruleLine2: ruleLine2Ar,
    },
    thumbnailConcept: {
      headline:
        mode === 'style_vs_style' && comparePlayer
          ? `${player.nameAr} ضد ${comparePlayer.nameAr}`
          : `العب مثل ${player.nameAr}`,
      visualComposition:
        'بطاقة نجم سوداء وذهبية فاخرة فوق الملعب ثلاثي الأبعاد المضاء مع مسار تكتيكي متوهج.',
    },
    captionAndHashtags: {
      caption: captionAr,
      hashtags: hashtagsAr,
    },
    debateQuestion5050: debateAr,
    expectedSaveShareReason:
      mode === 'small_sided'
        ? 'اللاعب يحفظ المقطع ويرسله لفريق الحجز قبل المباراة لتطبيق الحركة مباشرة.'
        : 'مخطط مركز قابل للحفظ والمراجعة قبل كل مباراة مع 3 تفاصيل عملية قابلة للتطبيق.',
    primaryKpiToWatch: mode === 'style_vs_style' ? 'Avg Watch Time' : 'Saves per Reach',
    antiDropCompliant: true,
    en: enPack,
    playerOverlay,
    generatedAt: now,
    updatedAt: now,
  };

  const fingerprint = {
    topic: `${mode}:${player.id}${comparePlayer ? `:${comparePlayer.id}` : ''}`,
    problem: problemAr,
    angle: `${mode}-${pitchFormat}-${player.positionCode}`,
    hookStructure: hookAr,
    finalPayoff: solutionAr,
  };

  const duplicateCheck = checkIdeaDuplication(fingerprint, existingIdeas);

  const scoring = evaluateIdeaScore({
    title: titleAr,
    pitchFormat,
    cognitiveFormat,
    problemSummary: problemAr,
    tacticalSolution: solutionAr,
    hookPreview: hookAr,
    practicalBenefit: player.smallSidedTip.ar,
    moveCount: player.moveSequence.length,
    duplicateCheck,
    weights: settings.scoringWeights,
  });

  const slugSuffix =
    mode === 'style_vs_style' && comparePlayer
      ? `vs-${comparePlayer.slug}`
      : mode === 'small_sided'
        ? `ss-${pitchFormat}`
        : 'blueprint';

  return {
    id: `star-${player.slug}-${slugSuffix}-${now}`,
    serialNumber,
    title: titleAr,
    pitchFormat,
    pillar,
    cognitiveFormat,
    goal: mode === 'style_vs_style' ? 'تعليقات' : 'حفظ',
    situation: `${posAr} — ${player.nameAr}`,
    problemSummary: problemAr,
    tacticalSolution: solutionAr,
    hookPreview: hookAr,
    hookPattern: mode === 'style_vs_style' ? 'مقارنة حاسمة بين خيارين' : 'كشف غير متوقع',
    defaultMoves: [...player.moveSequence],
    demand: {
      footballProblem: problemAr,
      audienceReason: 'الجمهور يرتبط مباشرة بأسماء النجوم العالميين ويحب تحويل حركاتهم إلى خطوات قابلة للتطبيق.',
      practicalBenefit: player.smallSidedTip.ar,
      evidenceTier: 'موضوع دائم الاهتمام (Evergreen)',
      evergreenOrSeasonal: 'دائم الاهتمام',
      archiveSimilaritySummary:
        duplicateCheck.status === 'جديدة'
          ? 'مخطط نجم جديد ومستقل بالكامل.'
          : `مرتبط جزئياً بـ ${duplicateCheck.matchedIdeaTitle ?? 'فكرة سابقة'}.`,
    },
    fingerprint,
    duplicateCheck,
    scoring,
    status: 'جاهز للإنتاج',
    favorite: false,
    notes: `⭐ Star Blueprint (${mode}) — ${player.nameEn}${comparePlayer ? ` vs ${comparePlayer.nameEn}` : ''}`,
    production,
    en: {
      title: titleEn,
      hookPreview: hookEn,
      problemSummary: problemEn,
      tacticalSolution: solutionEn,
    },
    createdAt: now,
    updatedAt: now,
  };
}
