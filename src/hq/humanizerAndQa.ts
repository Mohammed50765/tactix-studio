import {
  BlueprintBallMove,
  BlueprintPlayerMove,
  BlueprintScene,
  BlueprintVfx,
  BlueprintVfxType,
  CompanyMemoryItem,
  GrowthBrainSummary,
  HqFormatId,
  HqLanguage,
  HqVideoProject,
  MaydanBlueprint,
  PassType,
  QaEvaluationResult,
  QaRubricScore,
} from './types';
import { VIRAL_FORMAT_MAP } from './agents';
import {
  CognitiveFormat,
  FactorySettings,
  IdeaRecord,
  PitchFormat,
  ProductionPackage18,
  SceneKeyframePlan,
} from '../factory/types';
import { createCustomIdeaRecord, generateProductionPackage18 } from '../factory/ideaEngine';
import {
  ensureArabicCanvasLabel,
  naturalizeArabicTacticalText,
  resolveStandardPositionNumber,
} from '../factory/tacticalTextRules';

export const ARABIC_BLACKLIST: string[] = [
  'في عالم كرة القدم',
  'تُعد هذه الخطة',
  'تعد هذه الخطة',
  'عزيزي المشاهد',
  'مما لا شك فيه',
  'بكل تأكيد',
  'في الختام',
  'هل تعلم أن',
  'هل تعلم ان',
  'دعونا نتعرف',
  'بلا شك',
  'سر النجاح يكمن في',
  'يعتبر هذا التكتيك',
];

export const ENGLISH_BLACKLIST: string[] = [
  'In the world of football',
  "Let's dive in",
  'Lets dive in',
  'Game changer',
  'Unlock the secret',
  'Without a doubt',
  'In conclusion',
  'Here is why you need to',
];

export function normalizeArabicForScan(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function scanBlacklistViolations(text: string, lang: HqLanguage): string[] {
  if (!text.trim()) return [];
  const hits: string[] = [];
  if (lang === 'ar') {
    const norm = normalizeArabicForScan(text);
    for (const phrase of ARABIC_BLACKLIST) {
      const normPhrase = normalizeArabicForScan(phrase);
      if (norm.includes(normPhrase) && !hits.includes(phrase)) {
        hits.push(phrase);
      }
    }
  } else {
    const lower = text.replace(/\s+/g, ' ').trim().toLowerCase();
    for (const phrase of ENGLISH_BLACKLIST) {
      if (lower.includes(phrase.toLowerCase()) && !hits.includes(phrase)) {
        hits.push(phrase);
      }
    }
  }
  return hits;
}

export function analyzeSentenceRhythm(text: string): {
  totalSentences: number;
  longSentences: string[];
  avgWords: number;
} {
  const cleaned = text.replace(/\[[^\]]+\]/g, ' ').trim();
  const sentences = cleaned
    .split(/[.!؟?\n؛;—–]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (sentences.length === 0) {
    return { totalSentences: 0, longSentences: [], avgWords: 0 };
  }
  let wordSum = 0;
  const longSentences: string[] = [];
  for (const s of sentences) {
    const words = s.split(/\s+/).filter(Boolean);
    wordSum += words.length;
    if (words.length > 14) {
      longSentences.push(s);
    }
  }
  return {
    totalSentences: sentences.length,
    longSentences,
    avgWords: Number((wordSum / sentences.length).toFixed(1)),
  };
}

export function clampScore(val: number, max: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(max, Math.round(val)));
}

export function normalizeRubric(raw: Partial<QaRubricScore>): QaRubricScore {
  const skipKiller = clampScore(raw.skipKiller ?? 0, 20);
  const humanityAntiAi = clampScore(raw.humanityAntiAi ?? 0, 20);
  const visualPacing = clampScore(raw.visualPacing ?? 0, 15);
  const tacticalAccuracy = clampScore(raw.tacticalAccuracy ?? 0, 15);
  const seamlessLoop = clampScore(raw.seamlessLoop ?? 0, 15);
  const shareCommentHook = clampScore(raw.shareCommentHook ?? 0, 15);
  const total =
    skipKiller +
    humanityAntiAi +
    visualPacing +
    tacticalAccuracy +
    seamlessLoop +
    shareCommentHook;

  return {
    skipKiller,
    humanityAntiAi,
    visualPacing,
    tacticalAccuracy,
    seamlessLoop,
    shareCommentHook,
    total,
  };
}

/**
 * Programmatic enforcement of Fadi's Executive QA Gate (Stage 4):
 * - Auto-rejects if score < 88/100
 * - Auto-rejects if humanityAntiAi < 16/20
 * - Auto-rejects if ANY forbidden Arabic or English AI-slop phrase is detected
 * - Preserves structured issuesAr & issuesEn list returned by Gemini API
 */
export function enforceFadiQaGate(input: {
  rawRubric: Partial<QaRubricScore>;
  fullVoiceAr: string;
  fullVoiceEn: string;
  issuesAr?: string[];
  issuesEn?: string[];
  verdictAr: string;
  verdictEn: string;
  fixInstructionsAr: string;
  fixInstructionsEn: string;
  targetAgent?: 'zain' | 'laith' | 'samer' | 'omar';
}): QaEvaluationResult {
  const blacklistHitsAr = scanBlacklistViolations(input.fullVoiceAr, 'ar');
  const blacklistHitsEn = scanBlacklistViolations(input.fullVoiceEn, 'en');
  const rhythmAr = analyzeSentenceRhythm(input.fullVoiceAr);
  const rhythmEn = analyzeSentenceRhythm(input.fullVoiceEn);

  const rubric = normalizeRubric(input.rawRubric);

  const issuesAr = Array.isArray(input.issuesAr)
    ? input.issuesAr.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const issuesEn = Array.isArray(input.issuesEn)
    ? input.issuesEn.map((s) => String(s).trim()).filter(Boolean)
    : [];

  if (blacklistHitsAr.length > 0 || blacklistHitsEn.length > 0) {
    rubric.humanityAntiAi = Math.min(rubric.humanityAntiAi, 11);
    rubric.total =
      rubric.skipKiller +
      rubric.humanityAntiAi +
      rubric.visualPacing +
      rubric.tacticalAccuracy +
      rubric.seamlessLoop +
      rubric.shareCommentHook;
  }

  const rhythmWarnings: string[] = [];
  if (rhythmAr.longSentences.length > 0) {
    rhythmWarnings.push(`جمل عربية أطول من الإيقاع السريع (${rhythmAr.longSentences.length})`);
  }
  if (rhythmEn.longSentences.length > 0) {
    rhythmWarnings.push(`Long English sentences (${rhythmEn.longSentences.length})`);
  }

  const passed =
    rubric.total >= 88 &&
    rubric.humanityAntiAi >= 16 &&
    blacklistHitsAr.length === 0 &&
    blacklistHitsEn.length === 0;

  let verdictAr = input.verdictAr;
  let verdictEn = input.verdictEn;
  let fixInstructionsAr = input.fixInstructionsAr;
  let fixInstructionsEn = input.fixInstructionsEn;

  if (!passed && (blacklistHitsAr.length > 0 || blacklistHitsEn.length > 0)) {
    const joined = [...blacklistHitsAr, ...blacklistHitsEn].join('، ');
    issuesAr.unshift(`عبارات ذكاء اصطناعي محظورة: ${joined}`);
    issuesEn.unshift(`Banned AI clichés detected: ${joined}`);
    verdictAr = `مرفوض فوراً (${rubric.total}/100)! كاشف الكلام الآلي لقط عبارات محظورة: «${joined}».`;
    verdictEn = `Auto-rejected (${rubric.total}/100)! Anti-AI filter caught banned phrases: "${joined}".`;
    fixInstructionsAr = `احذف العبارات المحظورة (${joined}) وأعد الصياغة بلغة ملاعب طبيعية وحادة.`;
    fixInstructionsEn = `Delete banned phrases (${joined}) and rewrite in sharp, natural turf voice.`;
  }

  return {
    passed,
    rubric,
    issuesAr,
    issuesEn,
    blacklistHitsAr,
    blacklistHitsEn,
    rhythmWarnings,
    verdictAr,
    verdictEn,
    targetAgent:
      blacklistHitsAr.length > 0 || blacklistHitsEn.length > 0 || rubric.humanityAntiAi < 16
        ? 'laith'
        : input.targetAgent ?? (rubric.tacticalAccuracy < 12 ? 'samer' : 'zain'),
    fixInstructionsAr,
    fixInstructionsEn,
  };
}

function clampCoord(v: number, min = 5, max = 95): number {
  if (!Number.isFinite(v)) return 50;
  return Number(Math.max(min, Math.min(max, v)).toFixed(1));
}

function resolveOverlaps(
  players: BlueprintPlayerMove[],
  field: 'from' | 'to',
  notes: string[],
  sceneIdx: number
): void {
  const minDist = 6.0;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i]![field];
      const b = players[j]![field];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const push = (minDist - dist) / 2 + 0.7;
        const angle = dist > 0.01 ? Math.atan2(dy, dx) : (i + j) * 0.9;
        b[0] = clampCoord(b[0] + Math.cos(angle) * push);
        b[1] = clampCoord(b[1] + Math.sin(angle) * push);
        a[0] = clampCoord(a[0] - Math.cos(angle) * push);
        a[1] = clampCoord(a[1] - Math.sin(angle) * push);
        notes.push(
          `Scene ${sceneIdx + 1}: Separated overlapping tokens ${players[i]!.id} & ${players[j]!.id} (${field}).`
        );
      }
    }
  }
}

const VALID_VFX_TYPES = new Set<BlueprintVfxType>([
  'cover_shadow',
  'pressure_zone',
  'space_zone',
  'curved_arrow',
  'rewind_effect',
  'red_zone',
  'gold_arrow',
  'emerald_run',
  'highlight_ring',
  'quiz_options',
]);

function normalizePassType(raw: unknown, ball: Partial<BlueprintBallMove>): PassType {
  if (
    raw === 'ground' ||
    raw === 'through' ||
    raw === 'lofted_long' ||
    raw === 'curved_cross' ||
    raw === 'shot' ||
    raw === 'dribble'
  ) {
    return raw;
  }
  if (ball.isLofted || ball.arc === 'lob') return 'lofted_long';
  if (ball.arc === 'shot') return 'shot';
  if (ball.arc === 'curved') return 'curved_cross';
  return 'ground';
}

/**
 * Programmatic Geometry & Unified Scene Sanity Check for Stage 3 (Omar + Rami):
 * - ZERO 15-second lock: supports dynamic total durations from 15s to 50s+ based on scenes & audio!
 * - Normalizes every scene into the canonical Unified Scene structure:
 *   `sceneId`, `narrationText`, `overlayText`, `cameraView`, `animationData`
 * - Enforces realistic long-ball fields (`isLofted`, `arcHeight`) & all tactical VFX types
 * - Keeps all coordinates strictly inside [5..95] pitch bounds with zero token overlap
 */
export function sanitizeBlueprintGeometry(
  blueprint: MaydanBlueprint,
  primaryLang: HqLanguage = 'ar'
): {
  blueprint: MaydanBlueprint;
  passed: boolean;
  notes: string[];
} {
  const notes: string[] = [];
  const rawScenes = Array.isArray(blueprint.scenes) ? blueprint.scenes : [];
  const sceneCount = Math.max(1, rawScenes.length);

  // Dynamic duration (15s to 50s+; NEVER locked to 15s or 30s!)
  const summedFromScenes = rawScenes.reduce((acc, sc) => {
    const dur =
      typeof sc.actualAudioDuration === 'number' && sc.actualAudioDuration > 0.3
        ? sc.actualAudioDuration
        : typeof sc.endSec === 'number' && typeof sc.startSec === 'number' && sc.endSec > sc.startSec
          ? sc.endSec - sc.startSec
          : 4.5;
    return acc + dur;
  }, 0);

  const requestedDur = Number(blueprint.durationSec);
  const rawTotal =
    summedFromScenes >= 8
      ? summedFromScenes
      : Number.isFinite(requestedDur) && requestedDur >= 10
        ? requestedDur
        : Math.max(15, Math.min(50, sceneCount * 4.8));
  const durationSec = Number(Math.max(12, Math.min(60, rawTotal)).toFixed(2));
  const freezeAtSec = Math.max(0.6, Math.min(2.5, Number(blueprint.freezeAtSec) || 1.2));

  let cursor = 0;

  const sanitizedScenes: BlueprintScene[] = rawScenes.map((sc, idx) => {
    const rawAnim = sc.animationData ?? ({} as Partial<BlueprintScene['animationData']>);
    const rawCam = sc.cameraView ?? ({} as Partial<BlueprintScene['cameraView']>);

    const rawDuration =
      typeof sc.actualAudioDuration === 'number' && sc.actualAudioDuration > 0.3
        ? sc.actualAudioDuration
        : typeof sc.endSec === 'number' && typeof sc.startSec === 'number' && sc.endSec > sc.startSec + 0.3
          ? sc.endSec - sc.startSec
          : Number((durationSec / sceneCount).toFixed(2));

    const sceneDur = Number(Math.max(1.2, Math.min(18, rawDuration)).toFixed(2));
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((cursor + sceneDur).toFixed(2));
    cursor = endSec;

    const rawPlayers = Array.isArray(rawAnim.players) && rawAnim.players.length > 0
      ? rawAnim.players
      : Array.isArray(sc.players)
        ? sc.players
        : [];

    const players: BlueprintPlayerMove[] = rawPlayers.map((p, pIdx) => {
      const rawFromX = Number(p.from?.[0]);
      const rawFromY = Number(p.from?.[1]);
      const rawToX = Number(p.to?.[0]);
      const rawToY = Number(p.to?.[1]);
      if (
        rawFromX < 0 ||
        rawFromX > 100 ||
        rawFromY < 0 ||
        rawFromY > 100 ||
        rawToX < 0 ||
        rawToX > 100 ||
        rawToY < 0 ||
        rawToY > 100
      ) {
        notes.push(`Scene ${idx + 1}: Clamped out-of-bounds coordinates for ${p.id || `P${pIdx + 1}`}.`);
      }
      return {
        id: p.id || `P${pIdx + 1}`,
        team: p.team === 'opponent' ? 'opponent' : 'gold',
        role: p.role || 'CM',
        from: [clampCoord(rawFromX), clampCoord(rawFromY)],
        to: [clampCoord(rawToX), clampCoord(rawToY)],
      };
    });

    resolveOverlaps(players, 'from', notes, idx);
    resolveOverlaps(players, 'to', notes, idx);

    const srcBall = rawAnim.ball ?? sc.ball ?? ({} as Partial<BlueprintBallMove>);
    const ballFrom: [number, number] = [
      clampCoord(Number(srcBall.from?.[0] ?? 50)),
      clampCoord(Number(srcBall.from?.[1] ?? 55)),
    ];
    const ballTo: [number, number] = [
      clampCoord(Number(srcBall.to?.[0] ?? 50)),
      clampCoord(Number(srcBall.to?.[1] ?? 25)),
    ];

    const passType = normalizePassType(rawAnim.passType ?? srcBall.passType, srcBall);
    const isLofted = Boolean(
      srcBall.isLofted || srcBall.arc === 'lob' || passType === 'lofted_long'
    );
    const arcHeight = isLofted
      ? Number(Math.max(8, Math.min(32, Number(srcBall.arcHeight) || 18)).toFixed(1))
      : srcBall.arc === 'shot'
        ? Number(Math.max(0, Math.min(10, Number(srcBall.arcHeight) || 4)).toFixed(1))
        : 0;
    const curveOffset = Number.isFinite(Number(srcBall.curveOffset))
      ? Math.max(-24, Math.min(24, Number(srcBall.curveOffset)))
      : srcBall.arc === 'curved' || passType === 'curved_cross'
        ? 10
        : 0;

    const normalizedBall: BlueprintBallMove = {
      from: ballFrom,
      to: ballTo,
      arc: isLofted ? 'lob' : srcBall.arc ?? (passType === 'shot' ? 'shot' : passType === 'curved_cross' ? 'curved' : 'ground'),
      passType,
      isLofted,
      arcHeight,
      curveOffset,
    };

    const rawVfx = Array.isArray(rawAnim.vfx) && rawAnim.vfx.length > 0
      ? rawAnim.vfx
      : Array.isArray(sc.vfx)
        ? sc.vfx
        : [];

    const vfx: BlueprintVfx[] = rawVfx.map((v) => {
      const safeType: BlueprintVfxType = VALID_VFX_TYPES.has(v.type)
        ? v.type
        : 'highlight_ring';
      return {
        type: safeType,
        target: [
          clampCoord(Number(v.target?.[0] ?? 50)),
          clampCoord(Number(v.target?.[1] ?? 35)),
        ],
        ...(v.from
          ? {
              from: [
                clampCoord(Number(v.from[0] ?? 50)),
                clampCoord(Number(v.from[1] ?? 50)),
              ] as [number, number],
            }
          : {}),
        ...(typeof v.radius === 'number' && Number.isFinite(v.radius)
          ? { radius: Math.max(5, Math.min(30, v.radius)) }
          : {}),
        ...(typeof v.angleDeg === 'number' && Number.isFinite(v.angleDeg)
          ? { angleDeg: v.angleDeg }
          : {}),
        ...(typeof v.spreadDeg === 'number' && Number.isFinite(v.spreadDeg)
          ? { spreadDeg: Math.max(15, Math.min(90, v.spreadDeg)) }
          : {}),
        ...(typeof v.curveOffset === 'number' && Number.isFinite(v.curveOffset)
          ? { curveOffset: Math.max(-25, Math.min(25, v.curveOffset)) }
          : {}),
        label:
          primaryLang === 'ar'
            ? ensureArabicCanvasLabel((v.label ?? '').trim())
            : (v.label ?? '').trim(),
      };
    });

    const isRewindTransition = Boolean(
      rawAnim.isRewindTransition ||
        sc.isRewindTransition ||
        vfx.some((v) => v.type === 'rewind_effect')
    );

    const zoomTarget: [number, number] = [
      clampCoord(Number(rawCam.focusTarget?.[0] ?? sc.zoomTarget?.[0] ?? 50)),
      clampCoord(Number(rawCam.focusTarget?.[1] ?? sc.zoomTarget?.[1] ?? 42)),
    ];
    const cameraAngle = (rawCam.angle || sc.cameraAngle || 'wide_tactical').trim();
    const zoom = Number(
      Math.max(0.85, Math.min(1.65, Number(rawCam.zoom) || (cameraAngle.includes('zoom') ? 1.28 : 1.05))).toFixed(2)
    );
    const pitchTilt = Number(
      Math.max(0.42, Math.min(0.85, Number(rawCam.pitchTilt) || 0.62)).toFixed(2)
    );

    const voiceAR = naturalizeArabicTacticalText(
      (sc.voiceAR || (primaryLang === 'ar' ? sc.narrationText : '') || '').trim()
    );
    const voiceEN = (sc.voiceEN || (primaryLang === 'en' ? sc.narrationText : '') || voiceAR).trim();
    const captionAR = ensureArabicCanvasLabel(
      (sc.captionAR || (primaryLang === 'ar' ? sc.overlayText : '') || '').trim()
    );
    const captionEN = (sc.captionEN || (primaryLang === 'en' ? sc.overlayText : '') || captionAR).trim();

    const narrationText = (primaryLang === 'en' ? voiceEN : voiceAR) || sc.narrationText || '';
    const overlayText = (primaryLang === 'en' ? captionEN : captionAR) || sc.overlayText || '';

    const sceneId = (sc.sceneId && sc.sceneId.trim()) || `scene-${idx + 1}`;

    return {
      sceneId,
      startSec,
      endSec,
      ...(typeof sc.actualAudioDuration === 'number' && sc.actualAudioDuration > 0
        ? { actualAudioDuration: Number(sc.actualAudioDuration.toFixed(3)) }
        : {}),
      narrationText,
      overlayText,
      cameraView: {
        angle: cameraAngle,
        zoom,
        focusTarget: zoomTarget,
        pitchTilt,
      },
      animationData: {
        players,
        ball: normalizedBall,
        passType,
        vfx,
        isRewindTransition,
      },
      cameraAngle,
      zoomTarget,
      players,
      ball: normalizedBall,
      vfx,
      captionAR,
      captionEN,
      voiceAR,
      voiceEN,
      deliveryCueAR: sc.deliveryCueAR || '[واثق وسريع]',
      deliveryCueEN: sc.deliveryCueEN || '[Confident & punchy]',
      sfx: Array.isArray(sc.sfx) && sc.sfx.length > 0 ? sc.sfx : isRewindTransition ? ['rewind', 'whoosh'] : ['whoosh'],
      isRewindTransition,
    };
  });

  const finalTotalDuration =
    sanitizedScenes.length > 0
      ? Number(sanitizedScenes[sanitizedScenes.length - 1]!.endSec.toFixed(2))
      : durationSec;

  return {
    blueprint: {
      ...blueprint,
      durationSec: finalTotalDuration,
      freezeAtSec,
      scenes: sanitizedScenes,
    },
    passed: true,
    notes:
      notes.length > 0
        ? notes
        : ['All Unified Scene coordinates verified inside [5..95] pitch bounds with zero token overlap.'],
  };
}

/**
 * Locks every Unified Scene's exact `actualAudioDuration`, `startSec`, `endSec`,
 * and total `blueprint.durationSec` directly to the real measured TTS audio durations.
 * Zero 15-second cap — duration is 100% audio-driven.
 */
export function applyMeasuredSceneAudioDurations(
  blueprint: MaydanBlueprint,
  durationsBySceneId: Record<string, number>
): MaydanBlueprint {
  let cursor = 0;
  const updatedScenes: BlueprintScene[] = blueprint.scenes.map((sc) => {
    const measured = durationsBySceneId[sc.sceneId];
    const dur =
      typeof measured === 'number' && Number.isFinite(measured) && measured > 0.25
        ? Number(measured.toFixed(3))
        : Number(Math.max(1.5, sc.endSec - sc.startSec).toFixed(3));
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number((cursor + dur).toFixed(3));
    cursor = endSec;
    return {
      ...sc,
      startSec,
      endSec,
      actualAudioDuration: dur,
    };
  });

  return {
    ...blueprint,
    durationSec: Number(cursor.toFixed(2)),
    scenes: updatedScenes,
  };
}

export function detectMemoryDuplicate(
  candidateTitle: string,
  candidateHook: string,
  memory: CompanyMemoryItem[]
): { isDuplicate: boolean; matchedTitle?: string } {
  const normCandidate = normalizeArabicForScan(`${candidateTitle} ${candidateHook}`);
  const candWords = new Set(normCandidate.split(' ').filter((w) => w.length >= 3));
  if (candWords.size === 0) return { isDuplicate: false };

  for (const item of memory) {
    const normExisting = normalizeArabicForScan(
      `${item.titleAr} ${item.titleEn} ${item.hookAr} ${item.hookEn}`
    );
    const existingWords = new Set(normExisting.split(' ').filter((w) => w.length >= 3));
    let overlap = 0;
    for (const w of candWords) {
      if (existingWords.has(w)) overlap++;
    }
    const similarity = overlap / Math.max(1, Math.min(candWords.size, existingWords.size));
    if (similarity >= 0.62) {
      return { isDuplicate: true, matchedTitle: item.titleAr || item.titleEn };
    }
  }
  return { isDuplicate: false };
}

export function computeGrowthBrainSummary(projects: HqVideoProject[]): GrowthBrainSummary {
  const logged = projects.filter(
    (p) => p.status === 'approved' && p.instagramMetrics && p.instagramMetrics.views > 0
  );

  if (logged.length === 0) {
    return {
      loggedVideosCount: 0,
      avgSkipRatePct: null,
      avgRetentionPct: null,
      totalShares: 0,
      bestFormat: null,
      bestFormatAvgShares: 0,
      lowestSkipFormat: null,
      lowestSkipRatePct: null,
      tariqRecommendationAr:
        'لا توجد أرقام إنستغرام مسجلة بعد. ابدأ بإنتاج أول فيديو حقيقي وسجّل أرقامه بعد النشر لتغذية دماغ النمو.',
      tariqRecommendationEn:
        'No Instagram metrics logged yet. Produce your first real video and log its real performance after publishing.',
      promptInjectionSummary:
        'No Instagram performance logs yet. Diversify format choice across Pitch Roasts, Tactical Breakdowns, 3-Second IQ Freeze Tests, and Pro-to-Turf Hot Takes.',
    };
  }

  let skipSum = 0;
  let retentionSum = 0;
  let totalShares = 0;

  const byFormat = new Map<
    HqFormatId,
    { count: number; sharesSum: number; skipSum: number; retentionSum: number }
  >();

  for (const p of logged) {
    const m = p.instagramMetrics!;
    skipSum += m.skipRatePct;
    retentionSum += m.avgRetentionPct;
    totalShares += m.shares;
    const entry = byFormat.get(p.format) ?? {
      count: 0,
      sharesSum: 0,
      skipSum: 0,
      retentionSum: 0,
    };
    entry.count += 1;
    entry.sharesSum += m.shares;
    entry.skipSum += m.skipRatePct;
    entry.retentionSum += m.avgRetentionPct;
    byFormat.set(p.format, entry);
  }

  const avgSkipRatePct = Number((skipSum / logged.length).toFixed(1));
  const avgRetentionPct = Number((retentionSum / logged.length).toFixed(1));

  let bestFormat: HqFormatId | null = null;
  let bestFormatAvgShares = -1;
  let lowestSkipFormat: HqFormatId | null = null;
  let lowestSkipRatePct: number | null = null;

  for (const [fmt, agg] of byFormat.entries()) {
    const avgShares = agg.sharesSum / agg.count;
    const avgSkip = agg.skipSum / agg.count;
    if (avgShares > bestFormatAvgShares) {
      bestFormatAvgShares = Math.round(avgShares);
      bestFormat = fmt;
    }
    if (lowestSkipRatePct === null || avgSkip < lowestSkipRatePct) {
      lowestSkipRatePct = Number(avgSkip.toFixed(1));
      lowestSkipFormat = fmt;
    }
  }

  const bestLabelAr = bestFormat ? VIRAL_FORMAT_MAP[bestFormat].shortAr : 'كسر الخطط';
  const bestLabelEn = bestFormat ? VIRAL_FORMAT_MAP[bestFormat].shortEn : 'Tactical Breakdown';
  const lowSkipLabelAr = lowestSkipFormat ? VIRAL_FORMAT_MAP[lowestSkipFormat].shortAr : bestLabelAr;
  const lowSkipLabelEn = lowestSkipFormat ? VIRAL_FORMAT_MAP[lowestSkipFormat].shortEn : bestLabelEn;

  const fallbackRotateId: HqFormatId =
    bestFormat === 'pitch_roast' ? 'iq_freeze_test' : 'pitch_roast';
  const rotateFormatId: HqFormatId =
    lowestSkipFormat && lowestSkipFormat !== bestFormat ? lowestSkipFormat : fallbackRotateId;
  const rotateLabelAr = VIRAL_FORMAT_MAP[rotateFormatId].shortAr;
  const rotateLabelEn = VIRAL_FORMAT_MAP[rotateFormatId].shortEn;

  const skipAdviceAr =
    avgSkipRatePct > 35
      ? `نسبة التخطي (${avgSkipRatePct}%) مرتفعة؛ ركّز على تجميد فوري عند 1.0ث وهوك صادم بأقل من 6 كلمات.`
      : `نسبة التخطي ممتازة (${avgSkipRatePct}%) والاحتفاظ ${avgRetentionPct}%؛ استثمر أكثر في نمط «${bestLabelAr}» مع تدوير «${rotateLabelAr}».`;

  const skipAdviceEn =
    avgSkipRatePct > 35
      ? `Skip rate (${avgSkipRatePct}%) is high; hit an instant 1.0s freeze-frame hook under 6 words.`
      : `Strong skip rate (${avgSkipRatePct}%) & ${avgRetentionPct}% retention; double down on "${bestLabelEn}" and rotate "${rotateLabelEn}".`;

  const recentLines = logged.slice(0, 6).map((p) => {
    const m = p.instagramMetrics!;
    return `- [${p.format} | ${p.pitchType}] "${p.titleEn}" -> Skip: ${m.skipRatePct}%, Retention: ${m.avgRetentionPct}%, Shares: ${m.shares}, Comments: ${m.comments}, Views: ${m.views}`;
  });

  const promptInjectionSummary = [
    `Logged IG Reels (${logged.length}): Avg Skip Rate ${avgSkipRatePct}%, Avg Retention ${avgRetentionPct}%, Total Shares ${totalShares}.`,
    `Top Shared Format: ${bestLabelEn} (~${bestFormatAvgShares} shares/reel). Lowest Skip Format: ${lowSkipLabelEn} (${lowestSkipRatePct}% skip).`,
    `Actionable Directive: ${skipAdviceEn}`,
    'Recent Real Performance:',
    ...recentLines,
  ].join('\n');

  return {
    loggedVideosCount: logged.length,
    avgSkipRatePct,
    avgRetentionPct,
    totalShares,
    bestFormat,
    bestFormatAvgShares: Math.max(0, bestFormatAvgShares),
    lowestSkipFormat,
    lowestSkipRatePct,
    tariqRecommendationAr: skipAdviceAr,
    tariqRecommendationEn: skipAdviceEn,
    promptInjectionSummary,
  };
}

export function convertHqProjectToFactoryIdea(
  project: HqVideoProject,
  existingIdeas: IdeaRecord[],
  settings: FactorySettings
): IdeaRecord {
  const pitchFormat: PitchFormat =
    project.pitchType === '8v8' ? '7v7' : (project.pitchType as PitchFormat);
  const cognitiveFormat: CognitiveFormat =
    project.format === 'iq_freeze_test'
      ? 'مقارنة بين قرارين أو خطتين'
      : project.format === 'pitch_roast'
        ? 'صدمة خطأ وحل'
        : project.format === 'pro_hot_take'
          ? 'نقاش كروي جدلي حقيقي'
          : 'كشف سر بصري';

  const created = createCustomIdeaRecord({
    title: project.titleAr,
    pitchFormat,
    pillar: project.format === 'tactical_breakdown' ? 'formations' : 'decision_making',
    cognitiveFormat,
    problemSummary: project.psychologyAngleAr,
    tacticalSolution: project.tacticalSummaryAr,
    hookPreview: project.selectedHookAr,
    evidenceTier: 'موضوع دائم الاهتمام (Evergreen)',
    existingIdeas,
    weights: settings.scoringWeights,
    calibratedFromAccountData: false,
  });

  const basePkg = generateProductionPackage18(created, settings);
  const bpScenes = project.blueprint.scenes;

  const mappedScenes: SceneKeyframePlan[] = bpScenes.map((sc, idx) => {
    const isFreeze =
      sc.startSec <= project.blueprint.freezeAtSec && sc.endSec >= project.blueprint.freezeAtSec;
    const hasRedZone = sc.vfx.some((v) => v.type === 'red_zone' || v.type === 'pressure_zone');
    const hasEmerald = sc.vfx.some((v) => v.type === 'emerald_run' || v.type === 'space_zone');
    const hasShot = sc.ball.arc === 'shot';

    const sfxCue: SceneKeyframePlan['sfxCue'] = sc.sfx.includes('freeze_hit')
      ? 'impact'
      : sc.sfx.includes('kick') || sc.sfx.includes('net_goal')
        ? 'pass'
        : sc.sfx.includes('whoosh')
          ? 'whoosh'
          : 'none';

    return {
      id: sc.sceneId || `hq-scene-${idx + 1}`,
      index: idx,
      phaseLabel: sc.captionAR || `المشهد ${idx + 1}`,
      phaseLabelEn: sc.captionEN || `Scene ${idx + 1}`,
      retentionBeat:
        idx === 0
          ? 'Hook فوري'
          : idx === bpScenes.length - 1
            ? 'Final Payoff + جدل 50/50'
            : hasEmerald
              ? 'تصعيد بصري'
              : 'Pattern Interrupt',
      startSec: sc.startSec,
      endSec: sc.endSec,
      endSecEn: sc.endSec,
      voiceLine: naturalizeArabicTacticalText(sc.voiceAR),
      voiceLineEn: sc.voiceEN,
      onScreenText: ensureArabicCanvasLabel(sc.captionAR),
      onScreenTextEn: sc.captionEN,
      onScreenTone: hasRedZone ? 'red' : hasEmerald ? 'emerald' : 'gold',
      visualDirection: sc.vfx.map((v) => v.label).filter(Boolean).join(' · ') || sc.cameraAngle,
      ballAndSpaceNotes: `${sc.ball.isLofted ? `lofted(h=${sc.ball.arcHeight})` : sc.ball.arc} [${sc.ball.from.join(',')}] -> [${sc.ball.to.join(',')}]`,
      cameraNote: isFreeze
        ? 'تجميد وزوم زاوية (Freeze Zoom)'
        : hasShot
          ? 'تتبّع سينمائي للهدف (Slow-Mo)'
          : sc.cameraAngle,
      transitionNote: sc.isRewindTransition ? 'ترجيع زمني سريع' : 'قطع ديناميكي متزامن (0ms)',
      moveId: hasShot
        ? 'third_man_combination'
        : hasEmerald
          ? 'flank_2v1_overload'
          : hasRedZone
            ? 'touchline_pressing_trap'
            : 'half_space_cutback',
      visualShiftTrigger: `Camera shift: ${sc.cameraAngle}`,
      sfxCue,
      tokenOverrides: sc.players.map((p) => ({
        id: p.id,
        x: p.to[0] / 100,
        y: p.to[1] / 100,
        label: resolveStandardPositionNumber({
          label: p.role,
          id: p.id,
          role: p.role,
          x: p.to[0] / 100,
          y: p.to[1] / 100,
          team: p.team === 'opponent' ? 'opponent' : 'gold',
        }),
      })),
    };
  });

  const fullVoiceAr = mappedScenes.map((s) => s.voiceLine).join(' ');
  const fullVoiceEn = bpScenes.map((s) => s.voiceEN).join(' ');

  const production: ProductionPackage18 = {
    ...basePkg,
    title: naturalizeArabicTacticalText(project.titleAr),
    selectedHook: naturalizeArabicTacticalText(project.selectedHookAr),
    fullVoiceoverScript: fullVoiceAr,
    scenes: mappedScenes.length > 0 ? mappedScenes : basePkg.scenes,
    totalDurationSec: project.blueprint.durationSec,
    thumbnailConcept: {
      headline: ensureArabicCanvasLabel(project.publishPack.coverA_AR),
      visualComposition: naturalizeArabicTacticalText(project.publishPack.coverB_AR),
    },
    captionAndHashtags: {
      caption: naturalizeArabicTacticalText(project.publishPack.captionAR),
      hashtags: project.publishPack.hashtagsAR,
    },
    debateQuestion5050: project.publishPack.pinnedCommentAR,
    en: basePkg.en
      ? {
          ...basePkg.en,
          title: project.titleEn,
          selectedHook: project.selectedHookEn,
          fullVoiceoverScript: fullVoiceEn,
          thumbnailConcept: {
            headline: project.publishPack.coverA_EN,
            visualComposition: project.publishPack.coverB_EN,
          },
          captionAndHashtags: {
            caption: project.publishPack.captionEN,
            hashtags: project.publishPack.hashtagsEN,
          },
          debateQuestion5050: project.publishPack.pinnedCommentEN,
        }
      : undefined,
    updatedAt: Date.now(),
  };

  return {
    ...created,
    status: 'جاهز للإنتاج',
    production,
    en: {
      title: project.titleEn,
      problemSummary: project.psychologyAngleEn,
      tacticalSolution: project.tacticalSummaryEn,
      hookPreview: project.selectedHookEn,
    },
  };
}
