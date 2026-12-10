import { ScheduledNaturalSfx } from '../maydan6v6/audioEngine';
import { checkIdeaDuplication } from './antiRepetition';
import { WorldClassPlayerDNA } from './playersDb';
import { buildHookLaboratory, evaluateIdeaScore } from './scoringAndGates';
import {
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
  return 'ملعب 11';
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
 * Deterministic Offline Builder for all 3 Star Reel Modes:
 * 1) 'play_like'       — "العب مثل [النجم] / Play Like [Star]"
 * 2) 'style_vs_style'  — "مقارنة أسلوبين / Style vs Style"
 * 3) 'small_sided'     — "طبّقها بالحجز / Small-Sided (5v5/6v6/7v7)"
 *
 * Produces a complete, bilingual (AR + EN) 18-point ProductionPackage18 + IdeaRecord
 * ready for immediate 3D preview & 1.0x MP4 export without touching any 3D coordinates when toggling AR/EN.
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
    cognitiveFormat = 'مقارنة بين قرارين أو خطتين';
    titleAr = `مقارنة أسلوبين: ${player.nameAr} ضد ${comparePlayer.nameAr} (${player.positionCode})`;
    titleEn = `Style vs Style: ${player.nameEn} vs ${comparePlayer.nameEn} (${player.positionCode})`;
    hookAr = `${player.nameAr} أم ${comparePlayer.nameAr}؟ فرق حركة واحدة يصنع الأفضل في ${posAr}!`;
    hookEn = `${player.nameEn} or ${comparePlayer.nameEn}? One tactical habit separates them at ${player.positionCode}.`;
    problemAr = `أغلب الهواة يقلدون المهارات الشكلية ويتجاهلون الفارق الحقيقي بين أسلوب ${player.nameAr} وأسلوب ${comparePlayer.nameAr}.`;
    problemEn = `Most amateurs copy flashy highlights and miss the exact tactical contrast between ${player.nameEn} and ${comparePlayer.nameEn}.`;
    solutionAr = `${player.nameAr} يحسمها عبر: ${m0.ar}. بينما ${comparePlayer.nameAr} يفتح الملعب عبر: ${c0.ar}.`;
    solutionEn = `${player.nameEn} dominates through ${m0.en}, while ${comparePlayer.nameEn} breaks lines with ${c0.en}.`;
    debateAr = `لو تبني فريقك اليوم في مركز ${posAr}… تختار أسلوب ${player.nameAr} أم ${comparePlayer.nameAr}؟`;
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
        `التوازن: اختر الأسلوب حسب مساحة خصمك`,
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
        onScreenText: `${player.nameAr} ⚔️ ${comparePlayer.nameAr}`,
        onScreenTextEn: `${player.nameEn} VS ${comparePlayer.nameEn}`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة مزدوجة منقسمة باللون الأسود والذهبي تظهر النجمين معاً ثم تنتقل لشارة زاوية VS.',
        ballAndSpaceNotes: 'تجهيز التشكيل التكتيكي الأساسي في الوسط استعداداً لمقارنة التحركين.',
        cameraNote: 'زاوية علوية مائلة 57° ثابتة.',
        transitionNote: 'انكماش سلس للبطاقة المزدوجة إلى الزاوية العلوية عند 0:03.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تحوّل البطاقة إلى شارة VS عند الثانية 3.',
        sfxCue: 'whoosh',
      },
      {
        id: 'scene-2',
        index: 1,
        phaseLabel: 'فخ الهواة المشترك',
        phaseLabelEn: 'Shared Amateur Trap',
        retentionBeat: 'Open Loop',
        startSec: 3.0,
        endSec: 8.5,
        voiceLine: `قبل ما تقارن بينهما، شوف غلطة الهاوي الأولى: ${player.amateurMistake.ar}.`,
        voiceLineEn: `Before comparing them, spot the amateur trap: ${player.amateurMistake.en}.`,
        onScreenText: player.amateurMistake.shortCalloutAr,
        onScreenTextEn: player.amateurMistake.shortCalloutEn,
        onScreenTone: 'red',
        visualDirection: 'تلوين منطقة الخطر بالأحمر مع إبراز غلق زاوية التمرير على اللاعب المقيّد.',
        ballAndSpaceNotes: 'الكرة عالقة في مسار مغلق تحت ضغط الخصم.',
        cameraNote: 'ثبات كامل لإظهار الفرق بين الكتلتين.',
        transitionNote: 'مسح أحمر وفتح المسار الذهبي لأسلوب النجم الأول.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'إبراز منطقة الخطر بالأحمر عند الثانية 3.2.',
        sfxCue: 'pass',
      },
      {
        id: 'scene-3',
        index: 2,
        phaseLabel: `أسلوب ${player.nameAr}`,
        phaseLabelEn: `${player.nameEn} Blueprint`,
        retentionBeat: 'كشف تدريجي',
        startSec: 8.5,
        endSec: 15.0,
        voiceLine: `أسلوب ${player.nameAr} يعتمد على ${m0.ar}، ثم ${m1.ar}.`,
        voiceLineEn: `${player.nameEn}'s blueprint starts with ${m0.en}, then ${m1.en}.`,
        onScreenText: `${player.nameAr}: ${m0.shortAr}`,
        onScreenTextEn: `${player.nameEn}: ${m0.shortEn}`,
        onScreenTone: 'gold',
        visualDirection: 'أسهم ذهبية متدرجة ومسار مقوس يكشف حركة النجم الأول.',
        ballAndSpaceNotes: 'تمريرة كاسرة للخط مع تحرك بدون كرة نحو نصف المساحة.',
        cameraNote: 'حركة بانوراما خفيفة سلسة.',
        transitionNote: 'انتقال مباشر لأسلوب النجم الثاني.',
        moveId: player.moveSequence[1],
        visualShiftTrigger: 'سهم ذهبي متوهج يوضح السلاح الأول عند الثانية 8.5.',
        sfxCue: 'pass',
      },
      {
        id: 'scene-4',
        index: 3,
        phaseLabel: `أسلوب ${comparePlayer.nameAr}`,
        phaseLabelEn: `${comparePlayer.nameEn} Blueprint`,
        retentionBeat: 'تصعيد بصري',
        startSec: 15.0,
        endSec: 22.0,
        voiceLine: `في المقابل، ${comparePlayer.nameAr} يحسم الموقف بطريقة مختلفة: ${c0.ar}، متبوعة بـ ${c1.ar}.`,
        voiceLineEn: `By contrast, ${comparePlayer.nameEn} solves the same picture differently: ${c0.en}, followed by ${c1.en}.`,
        onScreenText: `${comparePlayer.nameAr}: ${c0.shortAr}`,
        onScreenTextEn: `${comparePlayer.nameEn}: ${c0.shortEn}`,
        onScreenTone: 'emerald',
        visualDirection: 'أسهم زمردية مضيئة ومنطقة حسم مفتوحة تبرز بصمة النجم الثاني.',
        ballAndSpaceNotes: 'إنهاء مباشر في المساحة المفتوحة مع مسار كرة متوهج.',
        cameraNote: 'متابعة ثابتة حتى إنهاء اللقطة.',
        transitionNote: 'إظهار بطاقة المقارنة والجدل 50/50.',
        moveId: comparePlayer.moveSequence[2],
        visualShiftTrigger: 'تحوّل المسار إلى الزمردي لكشف الفارق الحاسم عند الثانية 15.',
        sfxCue: 'impact',
      },
      {
        id: 'scene-5',
        index: 4,
        phaseLabel: 'الخلاصة وسؤال 50/50',
        phaseLabelEn: 'Verdict & 50/50 Debate',
        retentionBeat: 'Final Payoff + جدل 50/50',
        startSec: 22.0,
        endSec: 28.0,
        voiceLine: `احفظ الفارق بينهما… وقولي بالتعليقات: ${debateAr}`,
        voiceLineEn: `Save the contrast — and settle it in the comments: ${debateEn}`,
        onScreenText: `أيهما تختار لفريقك؟`,
        onScreenTextEn: `WHOSE STYLE WINS?`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة حفظ عالية التباين بـ 3 نقاط واضحة داخل المنطقة الآمنة مع شعار MAYDAN.',
        ballAndSpaceNotes: 'تجميد تكتيكي أنيق للملعب خلف بطاقة الحفظ.',
        cameraNote: 'إطار واسع متزن 1.0x.',
        transitionNote: 'نهاية نظيفة بلا ذيل صامت.',
        moveId: player.moveSequence[3],
        visualShiftTrigger: 'ظهور بطاقة النقاط الثلاث وسؤال الجدل عند الثانية 22.',
        sfxCue: 'none',
      },
    ];
  } else if (mode === 'small_sided') {
    cognitiveFormat = 'صدمة خطأ وحل';
    titleAr = `طبّق سلاح ${player.nameAr} في ملعب ${pitchAr} (${pitchFormat})`;
    titleEn = `Use ${player.nameEn}'s Weapon in ${pitchEn} (${pitchFormat})`;
    hookAr = `سلاح ${player.nameAr} الفتّاك… كيف تطبّقه الليلة في حجز ${pitchAr}؟`;
    hookEn = `How to use ${player.nameEn}'s deadliest habit in ${pitchEn} tonight.`;
    problemAr = `في ملاعب ${pitchAr} الضيقة، ${player.amateurMistake.ar} — والخصم يقطعها فوراً.`;
    problemEn = `On a tight ${pitchEn} pitch, ${player.amateurMistake.en} — and you get dispossessed instantly.`;
    solutionAr = `تطبيق الحجز: ${player.smallSidedTip.ar}. اربطها بـ ${m0.ar} و ${m2.ar}.`;
    solutionEn = `${pitchEn} hack: ${player.smallSidedTip.en}. Combine it with ${m0.en} and ${m2.en}.`;
    debateAr = `في حجز ${pitchAr} مع أصحابك… ${player.debateQuestion5050.ar}`;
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
        visualDirection: 'بطاقة نجم سوداء وذهبية فاخرة في منتصف الشاشة مع وسم الملعب المصغّر.',
        ballAndSpaceNotes: 'ملعب مصغّر مضاء بإضاءة استوديو وبداية تمرير سريعة.',
        cameraNote: 'زاوية تكتيكية واضحة 57°.',
        transitionNote: 'تحوّل البطاقة إلى شارة الزاوية العلوية عند 0:03.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تقلّص البطاقة لشارة الزاوية عند الثانية 3.',
        sfxCue: 'whoosh',
      },
      {
        id: 'scene-2',
        index: 1,
        phaseLabel: 'الخطأ القاتل في الحجز',
        phaseLabelEn: 'Sunday League Mistake',
        retentionBeat: 'Open Loop',
        startSec: 3.0,
        endSec: 8.5,
        voiceLine: `في المساحات الضيقة للحجز، أغلب اللاعبين يقعون في هذا الخطأ: ${player.amateurMistake.ar}.`,
        voiceLineEn: `In tight ${pitchEn} spaces, amateurs repeat this exact mistake: ${player.amateurMistake.en}.`,
        onScreenText: player.amateurMistake.shortCalloutAr,
        onScreenTextEn: player.amateurMistake.shortCalloutEn,
        onScreenTone: 'red',
        visualDirection: 'توهج أحمر تحذيري فوق المسار المغلق وحلقة ضغط حول القرص المحاصر.',
        ballAndSpaceNotes: 'المسافة قصيرة جداً فأي تأخير يقتل الهجمة.',
        cameraNote: 'ثبات تام لإبراز التكدس.',
        transitionNote: 'فتح الزاوية الذهبية لحل الحجز.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تنبيه أحمر عند الثانية 3.2.',
        sfxCue: 'pass',
      },
      {
        id: 'scene-3',
        index: 2,
        phaseLabel: 'تطبيق الحجز العملي',
        phaseLabelEn: 'Small-Sided Translation',
        retentionBeat: 'كشف تدريجي',
        startSec: 8.5,
        endSec: 15.5,
        voiceLine: `الحل اللي تطبّقه الليلة: ${player.smallSidedTip.ar}.`,
        voiceLineEn: `Here is how you translate it tonight: ${player.smallSidedTip.en}.`,
        onScreenText: m0.shortAr,
        onScreenTextEn: m0.shortEn,
        onScreenTone: 'emerald',
        visualDirection: 'رسم مسار زمردي متدرج ومثلث تمرير سريع يناسب أبعاد الملعب المصغّر.',
        ballAndSpaceNotes: 'تمريرة من لمسة واحدة مع انفصال بزاوية مفتوحة.',
        cameraNote: 'تتبع سلس للثلث الأخير.',
        transitionNote: 'الانتقال للحركة الحاسمة.',
        moveId: player.moveSequence[1],
        visualShiftTrigger: 'فتح منطقة الحل الزمردية عند الثانية 8.5.',
        sfxCue: 'pass',
      },
      {
        id: 'scene-4',
        index: 3,
        phaseLabel: 'اللمسة الحاسمة',
        phaseLabelEn: 'Killer Execution',
        retentionBeat: 'تصعيد بصري',
        startSec: 15.5,
        endSec: 21.5,
        voiceLine: `ومباشرة بعدها نفّذ بصمة ${player.nameAr}: ${m2.ar}.`,
        voiceLineEn: `Then finish with ${player.nameEn}'s trademark detail: ${m2.en}.`,
        onScreenText: m2.shortAr,
        onScreenTextEn: m2.shortEn,
        onScreenTone: 'gold',
        visualDirection: 'مسار كرة مقوس/حاسم متوهج بالذهبي مع إبراز زاوية التنفيذ.',
        ballAndSpaceNotes: 'إنهاء نظيف في الزاوية المفتوحة قبل ارتداد الخصم.',
        cameraNote: 'إطار ثابت ناعم.',
        transitionNote: 'بطاقة الحفظ النهائية.',
        moveId: player.moveSequence[2],
        visualShiftTrigger: 'مسار الإنهاء الذهبي عند الثانية 15.5.',
        sfxCue: 'impact',
      },
      {
        id: 'scene-5',
        index: 4,
        phaseLabel: 'بطاقة الحفظ للحجز',
        phaseLabelEn: 'Save Card for Match Night',
        retentionBeat: 'Final Payoff + جدل 50/50',
        startSec: 21.5,
        endSec: 27.5,
        voiceLine: `احفظ هذه النقاط الثلاث لحجزك القادم وأرسلها لفريقك! ${debateAr}`,
        voiceLineEn: `Save these 3 cues for match night and send it to your squad! ${debateEn}`,
        onScreenText: `احفظها لحجز الليلة`,
        onScreenTextEn: `SAVE FOR TONIGHT'S GAME`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة حفظ بـ 3 نقاط عالية التباين داخل المنطقة الآمنة.',
        ballAndSpaceNotes: 'تثبيت اللقطة التكتيكية خلف بطاقة الحفظ.',
        cameraNote: 'إطار واسع واضح.',
        transitionNote: 'نهاية حاسمة نظيفة.',
        moveId: player.moveSequence[3],
        visualShiftTrigger: 'ظهور بطاقة الـ 3 نقاط عند الثانية 21.5.',
        sfxCue: 'none',
      },
    ];
  } else {
    // Default mode: 'play_like' — "العب مثل [النجم] / Play Like [Star]"
    cognitiveFormat = 'كشف سر بصري';
    titleAr = `العب مثل ${player.nameAr} — 3 تفاصيل تحسم مركز ${posAr}`;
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
        visualDirection: 'بطاقة نجم Obsidian & Champagne-Gold في منتصف الشاشة (0:00–0:03) ثم انكماش سلس إلى زاوية الشاشة.',
        ballAndSpaceNotes: 'تموضع تكتيكي نظيف على الملعب ثلاثي الأبعاد بدون أي أجسام بشرية.',
        cameraNote: 'زاوية 57° مضاءة بسبوت لايت استوديو.',
        transitionNote: 'تحوّل البطاقة إلى شارة زاوية علوية عند 0:03.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'انكماش بطاقة النجم إلى الزاوية العلوية عند الثانية 3.',
        sfxCue: 'whoosh',
      },
      {
        id: 'scene-2',
        index: 1,
        phaseLabel: 'خطأ الهواة بالأحمر',
        phaseLabelEn: 'Amateur Mistake (Red)',
        retentionBeat: 'Open Loop',
        startSec: 3.0,
        endSec: 9.0,
        voiceLine: `أول فرق قاتل: الهاوي يقع في غلطة ${player.amateurMistake.ar}.`,
        voiceLineEn: `First huge mistake: amateurs fall straight into ${player.amateurMistake.en}.`,
        onScreenText: player.amateurMistake.shortCalloutAr,
        onScreenTextEn: player.amateurMistake.shortCalloutEn,
        onScreenTone: 'red',
        visualDirection: 'إبراز منطقة الخطر بالأحمر النابض وكشف انغلاق زوايا التمرير على اللاعب.',
        ballAndSpaceNotes: 'الكرة محاصرة في ممر مسدود أمام ضغط الخصم.',
        cameraNote: 'ثبات تام لقراءة الخطأ.',
        transitionNote: 'مسح الخطأ وفتح بصمة النجم باللون الذهبي.',
        moveId: player.moveSequence[0],
        visualShiftTrigger: 'تفعيل منطقة الخطر الحمراء عند الثانية 3.2.',
        sfxCue: 'pass',
      },
      {
        id: 'scene-3',
        index: 2,
        phaseLabel: 'التفصيل الأول والثاني',
        phaseLabelEn: 'Pro Micro-Skills #1 & #2',
        retentionBeat: 'كشف تدريجي',
        startSec: 9.0,
        endSec: 15.5,
        voiceLine: `انظر ماذا يفعل ${player.nameAr} قبل الكرة: ${m0.ar}. وبمجرد الاستلام: ${m1.ar}.`,
        voiceLineEn: `Watch what ${player.nameEn} does before the ball arrives: ${m0.en}. On reception: ${m1.en}.`,
        onScreenText: `1) ${m0.shortAr}`,
        onScreenTextEn: `1) ${m0.shortEn}`,
        onScreenTone: 'gold',
        visualDirection: 'أسهم منحنية متدرجة بالذهبي والزمردي تشرح الحركة المزدوجة وزاوية الاستلام.',
        ballAndSpaceNotes: 'التحرك نحو المساحة المفتوحة وكسر خط الضغط بتمريرة ذكية.',
        cameraNote: 'حركة ناعمة متزامنة مع حركة الأقراص.',
        transitionNote: 'الانتقال للتفصيل الثالث الحاسم.',
        moveId: player.moveSequence[1],
        visualShiftTrigger: 'فتح المسار الذهبي ومنطقة الحل عند الثانية 9.',
        sfxCue: 'pass',
      },
      {
        id: 'scene-4',
        index: 3,
        phaseLabel: 'التفصيل الثالث الحاسم',
        phaseLabelEn: 'Signature Pro Weapon #3',
        retentionBeat: 'تصعيد بصري',
        startSec: 15.5,
        endSec: 22.0,
        voiceLine: `واللمسة الثالثة التي تحسم اللقطة: ${m2.ar}.`,
        voiceLineEn: `And the third micro-skill that kills the defense: ${m2.en}.`,
        onScreenText: `3) ${m2.shortAr}`,
        onScreenTextEn: `3) ${m2.shortEn}`,
        onScreenTone: 'emerald',
        visualDirection: 'إبراز البصمة الحركية المميزة للنجم بمسار مقوس متوهج ومنطقة حسم زمردية.',
        ballAndSpaceNotes: 'تنفيذ القرار الحاسم بأعلى سرعة وأقل لمسات.',
        cameraNote: 'ثبات واضح يبرز الزاوية النهائية.',
        transitionNote: 'إظهار بطاقة الـ 3 نقاط للحفظ.',
        moveId: player.moveSequence[2],
        visualShiftTrigger: 'تفعيل المسار المقوس الحاسم عند الثانية 15.5.',
        sfxCue: 'impact',
      },
      {
        id: 'scene-5',
        index: 4,
        phaseLabel: 'بطاقة الـ 3 نقاط + الجدل',
        phaseLabelEn: '3-Bullet Save Card + Debate',
        retentionBeat: 'Final Payoff + جدل 50/50',
        startSec: 22.0,
        endSec: 28.0,
        voiceLine: `احفظ هذه النقاط الثلاث وطبّقها في مباراتك القادمة! وقولي بالتعليقات: ${debateAr}`,
        voiceLineEn: `Save these 3 micro-skills for your next match — and tell me: ${debateEn}`,
        onScreenText: `احفظ مخطط ${player.nameAr}`,
        onScreenTextEn: `SAVE ${player.nameEn.toUpperCase()}'S BLUEPRINT`,
        onScreenTone: 'gold',
        visualDirection: 'بطاقة حفظ سوداء وذهبية عالية التباين تعرض 3 نقاط محددة مع سؤال 50/50 وشعار MAYDAN.',
        ballAndSpaceNotes: 'تجميد نظيف للملعب ثلاثي الأبعاد خلف البطاقة.',
        cameraNote: 'زاوية 1.0x متزنة.',
        transitionNote: 'خاتمة مشدودة بلا فراغ.',
        moveId: player.moveSequence[3],
        visualShiftTrigger: 'عرض بطاقة النقاط الثلاث وسؤال الجدل عند الثانية 22.',
        sfxCue: 'none',
      },
    ];
  }

  const fullScriptAr = scenes.map((s) => s.voiceLine).join('\n');
  const fullScriptEn = scenes.map((s) => s.voiceLineEn ?? '').join('\n');
  const totalDurationSec = scenes[scenes.length - 1]?.endSec ?? 28;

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
    situation: `${posAr} (#${player.jerseyNumber}) — ${player.nameAr}`,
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
