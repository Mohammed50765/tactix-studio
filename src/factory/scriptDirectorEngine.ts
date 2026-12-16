import { loadStoredByokKeys } from './aiProvider';
import { MOVE_ENGLISH_META, pitchHashtagEn, pitchLabelEn } from './bilingualEngine';
import { computeWordProportionalSceneBeats, matchArabicTextToMove, TACTICAL_MOVES_LIBRARY } from './tacticalMoves';
import {
  ensureArabicCanvasLabel,
  naturalizeArabicTacticalText,
  resolve6v6PositionNumber,
  resolveStandardPositionNumber,
} from './tacticalTextRules';
import {
  ActorTrackSpec,
  BallTrajectorySpec,
  EndingMode,
  PacingMode,
  PitchFormat,
  PovChoiceMarker,
  ProductionPackage18,
  ReelLanguage,
  SceneKeyframePlan,
  TacticalMoveId,
} from './types';

export interface ScriptToBoardRequest {
  rawScript: string;
  pitchFormat: PitchFormat;
  pacingMode: PacingMode;
  endingMode: EndingMode;
  targetLang?: ReelLanguage;
  preferProEngine?: boolean;
  audioBase64?: string;
  mimeType?: string;
  titleHint?: string;
}

interface RawAiBeat {
  phaseLabelAr?: string;
  phaseLabelEn?: string;
  voiceLineAr?: string;
  voiceLineEn?: string;
  onScreenTextAr?: string;
  onScreenTextEn?: string;
  onScreenTone?: string;
  durationSec?: number;
  moveId?: string;
  cameraZoom?: number;
  cameraFocus?: { x?: number; y?: number };
  showCoverShadow?: boolean;
  showHalfSpace?: boolean;
  rewindEffect?: boolean;
  sfxCue?: string;
  spotlightIds?: unknown;
  actorTracks?: unknown;
  ballTrajectory?: unknown;
  povChoices?: unknown;
}

interface RawAiStoryboard {
  titleAr?: string;
  titleEn?: string;
  hookAr?: string;
  hookEn?: string;
  fullScriptEn?: string;
  thumbnailHeadlineAr?: string;
  thumbnailHeadlineEn?: string;
  saveRule1Ar?: string;
  saveRule2Ar?: string;
  saveRule1En?: string;
  saveRule2En?: string;
  debateAr?: string;
  debateEn?: string;
  beats?: RawAiBeat[];
}

function clampCoord(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0.06, Math.min(0.94, Number(v.toFixed(3))));
}

function sanitizeActorTracks(raw: unknown, pitchFormat?: PitchFormat): ActorTrackSpec[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const is6v6 = pitchFormat === '6v6';
  const cleaned: ActorTrackSpec[] = [];
  for (const item of raw.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawTokenId = typeof obj.tokenId === 'string' && obj.tokenId.trim() ? obj.tokenId.trim().toUpperCase() : '';
    const tokenId = is6v6 && rawTokenId === 'CAM' ? 'CM' : rawTokenId;
    const fromObj = obj.from as Record<string, unknown> | undefined;
    const toObj = obj.to as Record<string, unknown> | undefined;
    if (!tokenId || !fromObj || !toObj) continue;
    const arrowColor =
      obj.arrowColor === 'gold' || obj.arrowColor === 'emerald' || obj.arrowColor === 'red' || obj.arrowColor === 'white'
        ? obj.arrowColor
        : undefined;
    const ctrlObj = obj.control as Record<string, unknown> | undefined;
    const fromPt = { x: clampCoord(fromObj.x, 0.5), y: clampCoord(fromObj.y, 0.5) };
    const toPt = { x: clampCoord(toObj.x, 0.5), y: clampCoord(toObj.y, 0.4) };
    const team: 'gold' | 'opponent' = obj.team === 'opponent' ? 'opponent' : 'gold';
    const rawLabel = typeof obj.label === 'string' ? obj.label.trim().slice(0, 6) : undefined;
    const rawAbove = typeof obj.aboveLabel === 'string' && obj.aboveLabel.trim() ? obj.aboveLabel.trim().slice(0, 24) : undefined;
    const cleanedAbove = rawAbove ? ensureArabicCanvasLabel(rawAbove) || undefined : undefined;
    const resolvedLabel = is6v6
      ? resolve6v6PositionNumber({
          label: rawLabel,
          id: tokenId,
          x: fromPt.x,
          y: fromPt.y,
          team,
        })
      : resolveStandardPositionNumber({
          label: rawLabel,
          id: tokenId,
          x: fromPt.x,
          y: fromPt.y,
          team,
        });
    cleaned.push({
      tokenId,
      team,
      label: resolvedLabel,
      aboveLabel: cleanedAbove,
      from: fromPt,
      to: toPt,
      control:
        ctrlObj && typeof ctrlObj.x === 'number' && typeof ctrlObj.y === 'number'
          ? { x: clampCoord(ctrlObj.x, 0.5), y: clampCoord(ctrlObj.y, 0.45) }
          : undefined,
      arrowColor,
      dashed: Boolean(obj.dashed),
      spotlight: Boolean(obj.spotlight),
      danger: Boolean(obj.danger),
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeSpotlightIds(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids = raw
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().toUpperCase())
    .slice(0, 3);
  return ids.length > 0 ? ids : undefined;
}

function sanitizeBallTrajectory(raw: unknown): BallTrajectorySpec | null | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const fromObj = obj.from as Record<string, unknown> | undefined;
  const toObj = obj.to as Record<string, unknown> | undefined;
  if (!fromObj || !toObj) return undefined;
  const ctrlObj = obj.control as Record<string, unknown> | undefined;
  const color = obj.color === 'gold' || obj.color === 'emerald' || obj.color === 'white' ? obj.color : 'gold';
  return {
    from: { x: clampCoord(fromObj.x, 0.5), y: clampCoord(fromObj.y, 0.5) },
    to: { x: clampCoord(toObj.x, 0.5), y: clampCoord(toObj.y, 0.2) },
    control:
      ctrlObj && typeof ctrlObj.x === 'number' && typeof ctrlObj.y === 'number'
        ? { x: clampCoord(ctrlObj.x, 0.5), y: clampCoord(ctrlObj.y, 0.35) }
        : undefined,
    loftZ: typeof obj.loftZ === 'number' && Number.isFinite(obj.loftZ) ? Math.max(0.005, Math.min(0.04, obj.loftZ)) : 0.012,
    color,
    triggerNetRipple: Boolean(obj.triggerNetRipple),
  };
}

function sanitizePovChoices(raw: unknown): PovChoiceMarker[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: PovChoiceMarker[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const key = obj.key === 'A' || obj.key === 'B' || obj.key === 'C' ? obj.key : null;
    if (!key) continue;
    out.push({
      key,
      x: clampCoord(obj.x, 0.5),
      y: clampCoord(obj.y, 0.35),
      labelAr: typeof obj.labelAr === 'string' && obj.labelAr.trim() ? obj.labelAr.trim().slice(0, 20) : `خيار ${key}`,
      labelEn: typeof obj.labelEn === 'string' && obj.labelEn.trim() ? obj.labelEn.trim().slice(0, 20) : `Option ${key}`,
      correct: Boolean(obj.correct),
    });
  }
  return out.length >= 2 ? out : undefined;
}

/**
 * Detects mentioned football roles or world-class stars in any raw Arabic/English script
 * so even the deterministic offline parser animates the exact right position (NEVER RB for Messi!).
 */
function detectMentionedActorRole(fullScript: string, pitchFormat: PitchFormat = '7v7'): {
  tokenId: string;
  jersey: string;
  aboveLabel: string;
  start: { x: number; y: number };
  mid: { x: number; y: number };
  end: { x: number; y: number };
  control?: { x: number; y: number };
  shotTarget: { x: number; y: number };
} | null {
  const s = fullScript.toLowerCase();
  const is6v6 = pitchFormat === '6v6';
  if (/(ميسي|messi|يامال|yamal|صلاح|salah|ساكا|saka|جناح أيمن|الجناح الأيمن|\brw\b)/i.test(s)) {
    const label = /ميسي|messi/i.test(s)
      ? 'ميسي'
      : /يامال|yamal/i.test(s)
        ? 'يامال'
        : /صلاح|salah/i.test(s)
          ? 'صلاح'
          : 'الجناح الأيمن';
    const jersey = is6v6 ? '11' : /ميسي|messi/i.test(s) ? '10' : /صلاح|salah/i.test(s) ? '11' : '7';
    return {
      tokenId: is6v6 ? 'LW' : 'RW',
      jersey,
      aboveLabel: label,
      start: { x: 0.85, y: 0.36 },
      mid: { x: 0.74, y: 0.26 },
      end: { x: 0.64, y: 0.19 },
      control: { x: 0.80, y: 0.23 },
      shotTarget: { x: 0.42, y: 0.04 },
    };
  }
  if (/(فينيسيوس|vinicius|لياو|leao|جناح أيسر|الجناح الأيسر|\blw\b)/i.test(s)) {
    return {
      tokenId: 'LW',
      jersey: is6v6 ? '11' : /فينيسيوس|vinicius/i.test(s) ? '7' : '11',
      aboveLabel: /فينيسيوس|vinicius/i.test(s) ? 'فينيسيوس' : 'الجناح الأيسر',
      start: { x: 0.15, y: 0.36 },
      mid: { x: 0.24, y: 0.24 },
      end: { x: 0.36, y: 0.16 },
      control: { x: 0.14, y: 0.22 },
      shotTarget: { x: 0.56, y: 0.04 },
    };
  }
  if (/(حكيمي|hakimi|أرنولد|تيرنت|trent|كارفاخال|ظهير أيمن|الظهير الأيمن|\brb\b)/i.test(s)) {
    return {
      tokenId: is6v6 ? 'RCB' : 'RB',
      jersey: is6v6 ? '4' : '2',
      aboveLabel: /حكيمي|hakimi/i.test(s) ? 'حكيمي' : 'المدافع',
      start: { x: 0.86, y: 0.56 },
      mid: { x: 0.90, y: 0.34 },
      end: { x: 0.86, y: 0.15 },
      control: { x: 0.92, y: 0.36 },
      shotTarget: { x: 0.50, y: 0.16 },
    };
  }
  if (/(فان دايك|van dijk|ساليبا|saliba|روديجر|قلب دفاع|قلب الدفاع|\bcb\b)/i.test(s)) {
    return {
      tokenId: is6v6 ? 'RCB' : 'CB',
      jersey: '4',
      aboveLabel: /فان دايك|van dijk/i.test(s) ? 'فان دايك' : 'المدافع',
      start: { x: 0.64, y: 0.72 },
      mid: { x: 0.60, y: 0.68 },
      end: { x: 0.56, y: 0.66 },
      shotTarget: { x: 0.50, y: 0.44 },
    };
  }
  if (/(كورتوا|courtois|نوير|neuer|إيدرسون|أليسون|حارس المرمى|الحارس|\bgk\b)/i.test(s)) {
    return {
      tokenId: 'GK',
      jersey: '1',
      aboveLabel: /كورتوا|courtois/i.test(s) ? 'كورتوا' : 'الحارس',
      start: { x: 0.50, y: 0.90 },
      mid: { x: 0.50, y: 0.79 },
      end: { x: 0.50, y: 0.74 },
      shotTarget: { x: 0.82, y: 0.52 },
    };
  }
  if (/(هالاند|haaland|مبابي|mbappe|كين|kane|رأس حربة|المهاجم|\bst\b)/i.test(s)) {
    return {
      tokenId: 'ST',
      jersey: '9',
      aboveLabel: /هالاند|haaland/i.test(s) ? 'هالاند' : /مبابي|mbappe/i.test(s) ? 'مبابي' : 'المهاجم',
      start: { x: 0.46, y: 0.28 },
      mid: { x: 0.54, y: 0.20 },
      end: { x: 0.58, y: 0.13 },
      control: { x: 0.58, y: 0.24 },
      shotTarget: { x: 0.52, y: 0.04 },
    };
  }
  if (/(رودري|rodri|ارتكاز|الارتكاز|\bcdm\b)/i.test(s)) {
    return {
      tokenId: is6v6 ? 'CM' : 'CDM',
      jersey: '6',
      aboveLabel: /رودري|rodri/i.test(s) ? 'رودري' : 'الوسط',
      start: { x: 0.50, y: 0.56 },
      mid: { x: 0.55, y: 0.48 },
      end: { x: 0.50, y: 0.42 },
      shotTarget: { x: 0.68, y: 0.22 },
    };
  }
  if (/(بيلينغهام|bellingham|دي بروين|de bruyne|بيدري|pedri|صانع لعب|صانع اللعب|\bcam\b)/i.test(s)) {
    return {
      tokenId: is6v6 ? 'CM' : 'CAM',
      jersey: is6v6 ? '6' : '10',
      aboveLabel: /بيلينغهام|bellingham/i.test(s) ? 'بيلينغهام' : is6v6 ? 'الوسط' : 'صانع اللعب',
      start: { x: 0.50, y: 0.42 },
      mid: { x: 0.54, y: 0.30 },
      end: { x: 0.52, y: 0.17 },
      shotTarget: { x: 0.50, y: 0.04 },
    };
  }
  return null;
}

function clampTone(tone: string | undefined, fallback: SceneKeyframePlan['onScreenTone']): SceneKeyframePlan['onScreenTone'] {
  if (tone === 'red' || tone === 'gold' || tone === 'emerald' || tone === 'white') {
    return tone;
  }
  return fallback;
}

function clampSfx(sfx: string | undefined, fallback: SceneKeyframePlan['sfxCue']): SceneKeyframePlan['sfxCue'] {
  if (sfx === 'pass' || sfx === 'whistle' || sfx === 'whoosh' || sfx === 'impact' || sfx === 'none') {
    return sfx;
  }
  return fallback;
}

function clampMoveId(id: string | undefined, textForFallback: string, idx: number): TacticalMoveId {
  if (id && id in TACTICAL_MOVES_LIBRARY) {
    return id as TacticalMoveId;
  }
  return matchArabicTextToMove(textForFallback, idx);
}

function trimWordsToMax(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return words.slice(0, maxWords).join(' ');
}

function detectBeatToneAndOverlays(
  line: string,
  idx: number,
  total: number,
  pacingMode: PacingMode
): {
  tone: SceneKeyframePlan['onScreenTone'];
  showCoverShadow: boolean;
  showHalfSpace: boolean;
  rewindEffect: boolean;
  cameraZoom: number;
  cameraFocus: { x: number; y: number };
  sfxCue: SceneKeyframePlan['sfxCue'];
} {
  const lower = line.toLowerCase();
  const isMistake =
    idx === 0 ||
    /(غلط|خطأ|مشكلة|كارثة|مكشوف|تخسر|ينقطع|مصيدة|wrong|mistake|trap|exposed|lose)/i.test(lower);
  const isRewind =
    idx > 0 &&
    /(رجع|أعد|تخيل|لكن|الحل|الصح|لو |بدل|instead|rewind|fix|watch)/i.test(lower);
  const isPayoff = idx === total - 1 || /(هدف|انفراد|مساحة|مفتوح|حفظ|قاعدة|شارك|goal|open|rule|save|debate)/i.test(lower);

  const showCoverShadow = /(ظل|تغطية|مراقب|زاوية|cover shadow|shadow|screen)/i.test(lower);
  const showHalfSpace = /(نصف مساحة|طرف|عمق|ممر|half.?space|pocket|lane|wing)/i.test(lower);

  const tone: SceneKeyframePlan['onScreenTone'] = isMistake && idx <= 1
    ? 'red'
    : isRewind
      ? 'gold'
      : isPayoff
        ? 'emerald'
        : idx === total - 1
          ? 'gold'
          : 'emerald';

  const cameraZoom =
    pacingMode === 'fast_shock'
      ? idx === 0
        ? 1.08
        : isRewind
          ? 1.04
          : idx === total - 1
            ? 0.96
            : 1.06
      : idx === 0
        ? 1.02
        : 0.98;

  const cameraFocus = showHalfSpace
    ? { x: 0.64, y: 0.34 }
    : showCoverShadow
      ? { x: 0.52, y: 0.52 }
      : { x: 0.5, y: 0.48 };

  const sfxCue: SceneKeyframePlan['sfxCue'] =
    idx === 0
      ? 'whistle'
      : isRewind
        ? 'whoosh'
        : isPayoff && idx === total - 1
          ? 'impact'
          : 'pass';

  return {
    tone,
    showCoverShadow,
    showHalfSpace,
    rewindEffect: isRewind && idx === 1,
    cameraZoom,
    cameraFocus,
    sfxCue,
  };
}

function buildSmartEnglishSentence(
  lineAr: string,
  moveId: TacticalMoveId,
  pitch: PitchFormat,
  idx: number,
  total: number,
  endingMode: EndingMode
): { voiceEn: string; captionEn: string; phaseEn: string } {
  const moveMeta = MOVE_ENGLISH_META[moveId];
  const pitchName = pitchLabelEn(pitch);

  const asciiLetters = (lineAr.match(/[A-Za-z]/g) ?? []).length;
  if (asciiLetters > lineAr.length * 0.45) {
    return {
      voiceEn: lineAr.trim(),
      captionEn: trimWordsToMax(lineAr, 4).toUpperCase(),
      phaseEn: `Beat ${idx + 1}`,
    };
  }

  if (idx === 0) {
    return {
      phaseEn: '0-2s Shock Hook',
      voiceEn: `Stop making this mistake in ${pitchName} — watch the space you gift away.`,
      captionEn: 'FATAL SPACE GAP ❌',
    };
  }
  if (idx === total - 1) {
    if (endingMode === 'debate_5050') {
      return {
        phaseEn: '50/50 Debate Close',
        voiceEn: `Your call — do you force the direct ball or master ${moveMeta.name.toLowerCase()}? Comment below.`,
        captionEn: 'YOUR CALL BELOW',
      };
    }
    return {
      phaseEn: 'Saveable Rule Card',
      voiceEn: `Save this rule before your next ${pitchName} match: ${moveMeta.shortCue}.`,
      captionEn: 'SAVE THIS RULE',
    };
  }
  if (idx === 1) {
    return {
      phaseEn: 'Tactical Fix',
      voiceEn: `Rewind and watch the fix: ${moveMeta.shortCue}.`,
      captionEn: trimWordsToMax(moveMeta.name.toUpperCase(), 3),
    };
  }
  return {
    phaseEn: `Beat ${idx + 1} · ${moveMeta.name}`,
    voiceEn: `${moveMeta.shortCue} — unlocking a clear lane in ${pitchName}.`,
    captionEn: trimWordsToMax(moveMeta.zoneLabel ?? moveMeta.name.toUpperCase(), 3),
  };
}

/**
 * Zero-quota deterministic offline script-to-board parser:
 * Always available even without internet or Gemini Pro subscription, now enhanced with
 * position-locked role detection, cinema spotlights, curved ball trajectories, and POV A/B/C turf badges.
 */
export function parseScriptToTacticalBeatsOffline(
  req: ScriptToBoardRequest
): ProductionPackage18 {
  const raw = req.rawScript.trim();
  const segments = raw
    .replace(/\r/g, '\n')
    .split(/\n+|(?<=[.؟!])\s+|(?<=،)\s+(?=[^،]{14,})/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4);

  const fallbackLines = [
    'أغلب اللاعبين يستلم الكرة وظهره مقفل للمرمى.',
    'المدافع يقرأه بسهولة ويقطع التمريرة الأولى.',
    'الحل خطوة خارج ظل التغطية واستلام بنصف التفاف.',
    'شاهد كيف انفتح ممر نصف المساحة فوراً نحو المرمى.',
    'احفظ القاعدة قبل مباراتك الجاية وأرسلها لفريقك.',
  ];

  let lines: string[];
  if (segments.length >= 4) {
    lines = segments.slice(0, 10);
  } else if (segments.length >= 2) {
    lines = [
      segments[0]!,
      segments[1]!,
      'نرجع ثانية، شوف التحرك الصحيح خارج ظل المراقب.',
      segments[segments.length - 1]!,
    ];
  } else if (segments.length === 1) {
    const s = segments[0]!;
    const words = s.split(/\s+/).filter(Boolean);
    if (words.length >= 16) {
      const chunk = Math.ceil(words.length / 4);
      lines = [0, 1, 2, 3]
        .map((i) => words.slice(i * chunk, (i + 1) * chunk).join(' ').trim())
        .filter((l) => l.length > 0);
    } else {
      lines = [
        s,
        'المشكلة هنا أن زاوية التمرير تتقفل خلال ثانية واحدة.',
        'الحل التكتيكي خطوتان تفتحان ممر نصف المساحة فوراً.',
        'احفظ الحركة وطبقها في حجزك القادم.',
      ];
    }
  } else {
    lines = fallbackLines;
  }

  const wordsPerSec = req.pacingMode === 'fast_shock' ? 2.65 : 2.35;
  const totalWords = lines.reduce((sum, l) => sum + Math.max(3, l.split(/\s+/).length), 0);
  const minDur = req.pacingMode === 'fast_shock' ? 14 : 18;
  const totalDurationSec = Number(Math.max(minDur, Math.min(48, totalWords / wordsPerSec)).toFixed(1));
  const beatEnds = computeWordProportionalSceneBeats(lines, totalDurationSec);

  const detectedRole = detectMentionedActorRole(raw, req.pitchFormat);
  const hasPovQuiz = /(pov|\ba\b.*\bb\b|\ba\/b\/c\b|تجميد|جمّد|خيارات|الخيار الأول|ماذا تفعل|أنت اللاعب|قرارك)/i.test(raw);
  const defaultPovChoices: PovChoiceMarker[] = [
    { key: 'A', x: 0.62, y: 0.14, labelAr: 'تسديد ضيق', labelEn: 'Tight Shot', correct: false },
    { key: 'B', x: 0.28, y: 0.18, labelAr: 'عرضية بعيدة', labelEn: 'Far Cross', correct: false },
    { key: 'C', x: 0.50, y: 0.24, labelAr: 'عكسية خلفية', labelEn: 'Cutback', correct: true },
  ];

  const scenes: SceneKeyframePlan[] = lines.map((rawLine, idx) => {
    const line = naturalizeArabicTacticalText(rawLine);
    const startSec = idx === 0 ? 0 : beatEnds[idx - 1]!;
    const endSec = beatEnds[idx]!;
    const moveId = matchArabicTextToMove(line, idx);
    const move = TACTICAL_MOVES_LIBRARY[moveId];
    const overlayMeta = detectBeatToneAndOverlays(line, idx, lines.length, req.pacingMode);
    const enBeat = buildSmartEnglishSentence(line, moveId, req.pitchFormat, idx, lines.length, req.endingMode);

    const onScreenAr = ensureArabicCanvasLabel(
      idx === 0
        ? trimWordsToMax(line, 4)
        : idx === lines.length - 1
          ? req.endingMode === 'debate_5050'
            ? 'أيهما تختار؟'
            : 'احفظ القاعدة'
          : trimWordsToMax(move.arabicName, 4)
    );

    let actorTracks: ActorTrackSpec[] | undefined;
    let spotlightIds: string[] | undefined;
    let ballTrajectory: BallTrajectorySpec | null | undefined;
    let povChoices: PovChoiceMarker[] | undefined;

    if (detectedRole) {
      const fromPt = idx === 0 ? detectedRole.start : idx <= 1 ? detectedRole.start : detectedRole.mid;
      const toPt = idx === 0 ? detectedRole.mid : idx === 1 ? detectedRole.mid : detectedRole.end;
      const isShotBeat = idx === lines.length - 2 || /(تسديد|هدف|مقوس|شباك|زاوية بعيدة|shoot|goal|curl)/i.test(line);
      actorTracks = [
        {
          tokenId: detectedRole.tokenId,
          team: 'gold',
          label: detectedRole.jersey,
          aboveLabel: detectedRole.aboveLabel,
          from: fromPt,
          to: toPt,
          control: detectedRole.control,
          arrowColor: idx === 1 ? 'red' : isShotBeat ? 'emerald' : 'gold',
          dashed: idx === 1,
          spotlight: true,
          danger: idx === 1,
        },
      ];
      spotlightIds = [detectedRole.tokenId];
      if (isShotBeat) {
        ballTrajectory = {
          from: toPt,
          to: detectedRole.shotTarget,
          control: {
            x: clampCoord((toPt.x + detectedRole.shotTarget.x) * 0.5 + 0.08, 0.5),
            y: clampCoord((toPt.y + detectedRole.shotTarget.y) * 0.5, 0.2),
          },
          loftZ: 0.018,
          color: 'gold',
          triggerNetRipple: detectedRole.shotTarget.y <= 0.12,
        };
      }
    }

    if (hasPovQuiz && (idx === 1 || idx === 2)) {
      povChoices = defaultPovChoices;
    }

    return {
      id: `beat-${idx + 1}`,
      index: idx,
      phaseLabel: idx === 0 ? 'هوك الصدمة' : idx === lines.length - 1 ? 'النهاية الذكية' : `حركة ${idx + 1}`,
      retentionBeat:
        idx === 0
          ? 'Hook فوري'
          : idx === 1
            ? 'Pattern Interrupt'
            : idx === lines.length - 1
              ? 'Final Payoff + جدل 50/50'
              : 'كشف تدريجي',
      startSec,
      endSec,
      voiceLine: line,
      onScreenText: onScreenAr,
      onScreenTone: overlayMeta.tone,
      visualDirection: `${move.arabicName} — ${move.shortCue}`,
      ballAndSpaceNotes: move.shortCue,
      cameraNote:
        overlayMeta.cameraZoom > 1.02
          ? `تقريب خفيف (${overlayMeta.cameraZoom.toFixed(2)}x) نحو منطقة القرار`
          : 'إطار بث 3D متزن',
      transitionNote: overlayMeta.rewindEffect ? 'رجوع ذهبي سريع 0.35ث' : 'انسياب مستمر',
      moveId,
      visualShiftTrigger: `تحوّل بصري عند ${(startSec + Math.min(1.6, (endSec - startSec) * 0.45)).toFixed(1)}ث`,
      sfxCue: hasPovQuiz && idx === 1 ? 'whistle' : overlayMeta.sfxCue,
      actorTracks,
      spotlightIds,
      ballTrajectory,
      povChoices,
      cameraZoom: overlayMeta.cameraZoom,
      cameraFocus: detectedRole ? detectedRole.mid : overlayMeta.cameraFocus,
      showCoverShadow: overlayMeta.showCoverShadow,
      showHalfSpace: overlayMeta.showHalfSpace,
      rewindEffect: overlayMeta.rewindEffect,
      phaseLabelEn: enBeat.phaseEn,
      voiceLineEn: enBeat.voiceEn,
      onScreenTextEn: enBeat.captionEn,
      endSecEn: endSec,
    };
  });

  const firstMove = TACTICAL_MOVES_LIBRARY[scenes[0]?.moveId ?? 'third_man_combination'];
  const mainMove = TACTICAL_MOVES_LIBRARY[scenes[Math.min(scenes.length - 1, 2)]?.moveId ?? firstMove.id];
  const mainMoveEn = MOVE_ENGLISH_META[mainMove.id];
  const pitchEn = pitchLabelEn(req.pitchFormat);

  const titleAr = naturalizeArabicTacticalText(
    req.titleHint?.trim() || `${mainMove.arabicName} (${req.pitchFormat})`
  );
  const titleEn = `${mainMoveEn.name} — ${pitchEn} Breakdown`;
  const hookAr = naturalizeArabicTacticalText(trimWordsToMax(scenes[0]?.voiceLine ?? titleAr, 7));
  const hookEn = scenes[0]?.voiceLineEn ?? `Master ${mainMoveEn.name} in ${pitchEn}.`;

  const fullScriptEn = scenes.map((s) => s.voiceLineEn ?? '').join('\n');
  const ruleLine1Ar = naturalizeArabicTacticalText(mainMove.shortCue);
  const ruleLine2Ar =
    req.endingMode === 'debate_5050'
      ? 'الجرأة للأمام أم الأمان بالخلف؟ القرار بقدمك'
      : 'احفظ اللوحة وطبّقها مع فريقك في المباراة القادمة';

  const debateAr = `في ملعب ${req.pitchFormat}: تفضّل المخاطرة بالاختراق أم تأمين الارتداد أولاً؟`;
  const debateEn = `In ${pitchEn}: take the risky forward line or lock rest defense first?`;

  const hashtagsAr = ['#ميدان', '#تكتيك_كرة_القدم', '#تحليل_تكتيكي', `#${req.pitchFormat}`, '#كرة_قدم'];
  const hashtagsEn = ['#footballtactics', pitchHashtagEn(req.pitchFormat), '#socceriq', '#MAYDAN'];

  const now = Date.now();
  return {
    title: titleAr,
    primaryGoal: req.endingMode === 'debate_5050' ? 'تعليقات' : 'حفظ',
    targetAudienceAndPitch: `لاعبو ${req.pitchFormat} ومحللو التكتيك · ${req.pitchFormat}`,
    selectedHook: hookAr,
    hookLab: {
      candidates: [
        {
          id: 'hook-1',
          pattern: 'كشف غير متوقع',
          text: hookAr,
          wordCount: hookAr.split(/\s+/).filter(Boolean).length,
          scores: {
            speedUnder3s: 19,
            problemClarity: 18,
            curiosityPull: 18,
            promiseClarity: 18,
            contentFit: 9,
            promiseHonesty: 10,
          },
          totalScore: 92,
          hasCliche: false,
          clicheDetected: null,
          promisePayoffPassed: true,
          promisePayoffReason: 'مرتبط مباشرة بالمشهد الأول على اللوحة.',
          selectionReason: 'مختار آلياً من افتتاحية السكربت.',
        },
      ],
      selectedHookId: 'hook-1',
      winnerReason: 'صياغة مباشرة تبدأ بالتوتر البصري بلا مقدمات.',
    },
    fullVoiceoverScript: scenes.map((s) => s.voiceLine).join('\n'),
    scenes,
    totalDurationSec,
    voiceAndSfxDirection:
      req.pacingMode === 'fast_shock'
        ? 'إيقاع سريع مشدود بدون وقفات صمت (>0.35ث) مع مؤثرات صفارة ولمس خفيف.'
        : 'نبرة تحليلية هادئة ومترزنة بنمط Obsidian الفاخر.',
    finalRevealAndSaveRule: {
      revealBeat: mainMove.shortCue,
      ruleLine1: ruleLine1Ar,
      ruleLine2: ruleLine2Ar,
    },
    thumbnailConcept: {
      headline: trimWordsToMax(lines[0] ?? titleAr, 4),
      visualComposition: `لوحة ${req.pitchFormat} سوداء فاخرة مع أسهم ذهبية نحو نصف المساحة`,
    },
    captionAndHashtags: {
      caption: `${hookAr}\n\n${mainMove.shortCue}\n\n${req.endingMode === 'debate_5050' ? debateAr : 'احفظ الريل وشاركه في قروب فريقك'}\n\n${hashtagsAr.join(' ')}`,
      hashtags: hashtagsAr,
    },
    debateQuestion5050: debateAr,
    expectedSaveShareReason:
      req.endingMode === 'debate_5050'
        ? 'نهاية جدلية 50/50 مصممة لرفع التعليقات والنقاش.'
        : 'بطاقة قاعدة عملية مصممة للحفظ والمشاركة مع الفريق.',
    primaryKpiToWatch: req.endingMode === 'debate_5050' ? 'Avg Watch Time' : 'Saves per Reach',
    antiDropCompliant: true,
    pacingMode: req.pacingMode,
    endingMode: req.endingMode,
    directorEngineUsed: 'offline-smart-parser',
    en: {
      title: titleEn,
      targetAudienceAndPitch: `${pitchEn} players & tactical fans · ${pitchEn}`,
      selectedHook: hookEn,
      hookCandidates: [
        { id: 'hook-1', patternEn: '0-3s Tactical Hook', text: hookEn },
      ],
      fullVoiceoverScript: fullScriptEn,
      voiceAndSfxDirection: 'Sharp analyst cadence with subtle turf SFX and zero background clutter.',
      finalRevealAndSaveRule: {
        revealBeat: mainMoveEn.shortCue,
        ruleLine1: mainMoveEn.shortCue,
        ruleLine2: 'Save this setup and share it with your squad.',
      },
      thumbnailConcept: {
        headline: trimWordsToMax(scenes[0]?.onScreenTextEn ?? titleEn, 4),
        visualComposition: `Obsidian & Royal Gold ${pitchEn} 3D pitch at peak pass moment.`,
      },
      captionAndHashtags: {
        caption: `${hookEn}\n\n${mainMoveEn.shortCue}\n\n${debateEn}\n\n${hashtagsEn.join(' ')}`,
        hashtags: hashtagsEn,
      },
      debateQuestion5050: debateEn,
    },
    generatedAt: now,
    updatedAt: now,
  };
}

/**
 * Dual-Engine One-Script-to-Board Director:
 * Uses Gemini Pro (/api/factory/script-to-board) when available & enabled,
 * and seamlessly drops into the deterministic Smart Local Parser if offline or out of quota.
 */
export async function generateDirectorStoryboard(
  req: ScriptToBoardRequest
): Promise<{
  production: ProductionPackage18;
  engineUsed: 'gemini-pro' | 'offline-smart-parser';
  modelUsed?: string;
  fallbackNotice?: string;
}> {
  if (req.preferProEngine === false) {
    return {
      production: parseScriptToTacticalBeatsOffline(req),
      engineUsed: 'offline-smart-parser',
    };
  }

  try {
    const stored = loadStoredByokKeys();
    const res = await fetch('/api/factory/script-to-board', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(stored.gemini ? { 'x-gemini-api-keys': stored.gemini } : {}),
      },
      body: JSON.stringify({
        rawScript: req.rawScript,
        pitchFormat: req.pitchFormat,
        pacingMode: req.pacingMode,
        endingMode: req.endingMode,
        targetLang: req.targetLang ?? 'ar',
        audioBase64: req.audioBase64,
        mimeType: req.mimeType,
      }),
    });

    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        production: parseScriptToTacticalBeatsOffline(req),
        engineUsed: 'offline-smart-parser',
        fallbackNotice: errJson.error || `تم التبديل تلقائياً للمحلل المحلي الذكي (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      modelUsed?: string;
      storyboard?: RawAiStoryboard;
    };

    const sb = data.storyboard;
    if (!sb || !Array.isArray(sb.beats) || sb.beats.length === 0) {
      return {
        production: parseScriptToTacticalBeatsOffline(req),
        engineUsed: 'offline-smart-parser',
        fallbackNotice: 'استجاب المخرج بصيغة غير مكتملة — تم تفعيل المحلل المحلي الذكي.',
      };
    }

    let cursor = 0;
    const scenes: SceneKeyframePlan[] = sb.beats.slice(0, 12).map((b, idx, arr) => {
      const dur = Math.max(
        1.2,
        Math.min(7.5, typeof b.durationSec === 'number' && Number.isFinite(b.durationSec) ? b.durationSec : 3.4)
      );
      const startSec = Number(cursor.toFixed(2));
      const endSec = Number((cursor + dur).toFixed(2));
      cursor = endSec;

      const rawVoiceAr =
        (b.voiceLineAr ?? '').trim() || req.rawScript.split(/[.؟!\n]+/)[idx]?.trim() || 'شاهد حركة اللاعب هنا.';
      const voiceAr = naturalizeArabicTacticalText(rawVoiceAr);
      const voiceEn = (b.voiceLineEn ?? '').trim() || voiceAr;
      const moveId = clampMoveId(b.moveId, voiceAr, idx);
      const move = TACTICAL_MOVES_LIBRARY[moveId];

      const actorTracks = sanitizeActorTracks(b.actorTracks, req.pitchFormat);
      const spotlightIds = sanitizeSpotlightIds(b.spotlightIds);
      const ballTrajectory = sanitizeBallTrajectory(b.ballTrajectory);
      const povChoices = sanitizePovChoices(b.povChoices);

      return {
        id: `beat-${idx + 1}`,
        index: idx,
        phaseLabel: naturalizeArabicTacticalText(
          (b.phaseLabelAr ?? '').trim() || (idx === 0 ? 'هوك الصدمة' : `حركة ${idx + 1}`)
        ),
        retentionBeat:
          idx === 0 ? 'Hook فوري' : idx === arr.length - 1 ? 'Final Payoff + جدل 50/50' : 'كشف تدريجي',
        startSec,
        endSec,
        voiceLine: voiceAr,
        onScreenText: ensureArabicCanvasLabel(trimWordsToMax((b.onScreenTextAr ?? '').trim() || move.arabicName, 4)),
        onScreenTone: clampTone(b.onScreenTone, idx === 0 ? 'red' : idx === arr.length - 1 ? 'gold' : 'emerald'),
        visualDirection: `${move.arabicName} (${req.pitchFormat})`,
        ballAndSpaceNotes: move.shortCue,
        cameraNote: `تقريب ${typeof b.cameraZoom === 'number' ? b.cameraZoom.toFixed(2) : '0.96'}x`,
        transitionNote: b.rewindEffect ? 'رجوع ذهبي' : 'قطع ديناميكي',
        moveId,
        visualShiftTrigger: `تحوّل عند ${startSec.toFixed(1)}ث`,
        sfxCue: clampSfx(b.sfxCue, idx === 0 ? 'whistle' : b.rewindEffect ? 'whoosh' : 'pass'),
        actorTracks,
        spotlightIds,
        ballTrajectory,
        povChoices,
        cameraZoom:
          typeof b.cameraZoom === 'number' && Number.isFinite(b.cameraZoom)
            ? Math.max(0.84, Math.min(1.22, b.cameraZoom))
            : 0.96,
        cameraFocus:
          b.cameraFocus && typeof b.cameraFocus.x === 'number' && typeof b.cameraFocus.y === 'number'
            ? {
                x: Math.max(0.15, Math.min(0.85, b.cameraFocus.x)),
                y: Math.max(0.15, Math.min(0.85, b.cameraFocus.y)),
              }
            : { x: 0.5, y: 0.5 },
        showCoverShadow: Boolean(b.showCoverShadow),
        showHalfSpace: Boolean(b.showHalfSpace),
        rewindEffect: Boolean(b.rewindEffect),
        phaseLabelEn: (b.phaseLabelEn ?? '').trim() || `Beat ${idx + 1}`,
        voiceLineEn: voiceEn,
        onScreenTextEn: trimWordsToMax((b.onScreenTextEn ?? '').trim() || MOVE_ENGLISH_META[moveId].name.toUpperCase(), 4),
        endSecEn: endSec,
      };
    });

    const totalDurationSec = Number(Math.max(4, cursor).toFixed(1));
    const titleAr = naturalizeArabicTacticalText(
      req.titleHint?.trim() || (sb.titleAr ?? '').trim() || scenes[0]?.onScreenText || 'لوحة ميدان'
    );
    const titleEn = (sb.titleEn ?? '').trim() || `${titleAr} (${req.pitchFormat})`;
    const hookAr = naturalizeArabicTacticalText((sb.hookAr ?? '').trim() || scenes[0]?.voiceLine || titleAr);
    const hookEn = (sb.hookEn ?? '').trim() || scenes[0]?.voiceLineEn || titleEn;
    const fullVoiceAr = scenes.map((s) => s.voiceLine).join('\n');
    const fullScriptEn = (sb.fullScriptEn ?? '').trim() || scenes.map((s) => s.voiceLineEn ?? '').join('\n');
    const rule1Ar = naturalizeArabicTacticalText((sb.saveRule1Ar ?? '').trim() || 'افتح زاوية الاستلام خارج ظل المدافع');
    const rule2Ar = naturalizeArabicTacticalText((sb.saveRule2Ar ?? '').trim() || 'احفظ الريل وشاركه قبل مباراتك القادمة');
    const rule1En = (sb.saveRule1En ?? '').trim() || 'Step out of the cover shadow before receiving';
    const rule2En = (sb.saveRule2En ?? '').trim() || 'Save and send to your squad before kickoff';
    const debateAr = naturalizeArabicTacticalText(
      (sb.debateAr ?? '').trim() || `في ${req.pitchFormat}: القرار السريع أم التثبيت بالكرة؟`
    );
    const debateEn = (sb.debateEn ?? '').trim() || `In ${pitchLabelEn(req.pitchFormat)}: play first-time or hold it?`;

    const hashtagsAr = ['#ميدان', '#تكتيك_كرة_القدم', '#تحليل_تكتيكي', `#${req.pitchFormat}`];
    const hashtagsEn = ['#footballtactics', pitchHashtagEn(req.pitchFormat), '#socceriq', '#MAYDAN'];
    const now = Date.now();

    const production: ProductionPackage18 = {
      title: titleAr,
      primaryGoal: req.endingMode === 'debate_5050' ? 'تعليقات' : 'حفظ',
      targetAudienceAndPitch: `تحليل ${req.pitchFormat} ذكي · AR + EN`,
      selectedHook: hookAr,
      hookLab: {
        candidates: [
          {
            id: 'hook-1',
            pattern: 'كشف غير متوقع',
            text: hookAr,
            wordCount: hookAr.split(/\s+/).filter(Boolean).length,
            scores: {
              speedUnder3s: 20,
              problemClarity: 19,
              curiosityPull: 19,
              promiseClarity: 18,
              contentFit: 9,
              promiseHonesty: 10,
            },
            totalScore: 95,
            hasCliche: false,
            clicheDetected: null,
            promisePayoffPassed: true,
            promisePayoffReason: 'مولّد ومزامن عبر المخرج الذكي من السكربت مباشرة.',
            selectionReason: `Gemini Director (${data.modelUsed ?? 'pro'})`,
          },
        ],
        selectedHookId: 'hook-1',
        winnerReason: 'هوك مباشر بدون أي مقدمات بطيئة.',
      },
      fullVoiceoverScript: fullVoiceAr,
      scenes,
      totalDurationSec,
      voiceAndSfxDirection:
        req.pacingMode === 'fast_shock'
          ? 'سرعة بث مشدودة بدون فجوات صمت (>0.35ث).'
          : 'وتيرة تحليلية فاخرة بنغمة واضحة ومريحة.',
      finalRevealAndSaveRule: {
        revealBeat: rule1Ar,
        ruleLine1: rule1Ar,
        ruleLine2: rule2Ar,
      },
      thumbnailConcept: {
        headline: trimWordsToMax((sb.thumbnailHeadlineAr ?? '').trim() || scenes[0]?.onScreenText || titleAr, 4),
        visualComposition: `ملعب Obsidian فائق التباين (${req.pitchFormat})`,
      },
      captionAndHashtags: {
        caption: `${hookAr}\n\n• ${rule1Ar}\n• ${rule2Ar}\n\n${req.endingMode === 'debate_5050' ? debateAr : 'احفظ الريل لفريقك'}\n\n${hashtagsAr.join(' ')}`,
        hashtags: hashtagsAr,
      },
      debateQuestion5050: debateAr,
      expectedSaveShareReason:
        req.endingMode === 'debate_5050' ? 'جدل تكتيكي يضاعف التعليقات' : 'قاعدة تطبيقية للحفظ والمشاركة',
      primaryKpiToWatch: req.endingMode === 'debate_5050' ? 'Avg Watch Time' : 'Saves per Reach',
      antiDropCompliant: true,
      pacingMode: req.pacingMode,
      endingMode: req.endingMode,
      directorEngineUsed: 'gemini-pro',
      en: {
        title: titleEn,
        targetAudienceAndPitch: `${pitchLabelEn(req.pitchFormat)} Tactical Breakdown · Bilingual`,
        selectedHook: hookEn,
        hookCandidates: [{ id: 'hook-1', patternEn: '0-3s Tactical Shock', text: hookEn }],
        fullVoiceoverScript: fullScriptEn,
        voiceAndSfxDirection: 'Clean confident football analyst delivery + minimal crisp pitch SFX.',
        finalRevealAndSaveRule: {
          revealBeat: rule1En,
          ruleLine1: rule1En,
          ruleLine2: rule2En,
        },
        thumbnailConcept: {
          headline: trimWordsToMax((sb.thumbnailHeadlineEn ?? '').trim() || scenes[0]?.onScreenTextEn || titleEn, 4),
          visualComposition: `Obsidian & Royal Gold ${pitchLabelEn(req.pitchFormat)} Tactical Board.`,
        },
        captionAndHashtags: {
          caption: `${hookEn}\n\n• ${rule1En}\n• ${rule2En}\n\n${debateEn}\n\n${hashtagsEn.join(' ')}`,
          hashtags: hashtagsEn,
        },
        debateQuestion5050: debateEn,
      },
      generatedAt: now,
      updatedAt: now,
    };

    return {
      production,
      engineUsed: 'gemini-pro',
      modelUsed: data.modelUsed,
    };
  } catch {
    return {
      production: parseScriptToTacticalBeatsOffline(req),
      engineUsed: 'offline-smart-parser',
      fallbackNotice: 'تعذر الوصول للخادم — تم استخدام المحلل المحلي الذكي بدون توقف.',
    };
  }
}

