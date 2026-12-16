/**
 * Global Tactical Rules:
 * 1. Automatic Position-Based Numbering (1–11) on ALL player discs — zero blank discs,
 *    zero English acronyms, zero random or >11 numbers.
 * 2. Natural Arabic Role Names in all scripts, voiceovers, and captions — zero jersey-number
 *    references in Arabic text, and strictly Arabic on-canvas labels in AR mode.
 */

export const STANDARD_POSITION_NUMBER: Record<string, string> = {
  // Goalkeeper
  GK: '1',
  'GK#1': '1',
  GOALKEEPER: '1',
  // Defenders
  RB: '2',
  RWB: '2',
  LB: '3',
  LWB: '3',
  CB: '4',
  LCB: '4',
  DEF: '4',
  FIX: '4',
  SW: '4',
  RCB: '5',
  // Midfielders
  CDM: '6',
  DM: '6',
  PIVOT: '6',
  ANCHOR: '6',
  CM: '8',
  LCM: '8',
  RCM: '8',
  MID: '8',
  CAM: '10',
  AM: '10',
  SS: '10',
  PLAYMAKER: '10',
  // Wingers & Forwards
  RW: '7',
  RM: '7',
  ALA: '7',
  ST: '9',
  CF: '9',
  FWD: '9',
  PIV: '9',
  STRIKER: '9',
  LW: '11',
  LM: '11',
};

const ROLE_NUMBER_TO_ARABIC_NAME: Record<string, string> = {
  '1': 'الحارس',
  '2': 'المدافع',
  '3': 'المدافع',
  '4': 'المدافع',
  '5': 'المدافع',
  '6': 'الوسط',
  '7': 'الجناح',
  '8': 'الوسط',
  '9': 'المهاجم',
  '10': 'الوسط',
  '11': 'الجناح',
};

const ARABIC_NUMBER_WORD_TO_ROLE: Record<string, string> = {
  واحد: 'الحارس',
  اثنين: 'المدافع',
  اثنان: 'المدافع',
  ثلاثة: 'المدافع',
  ثلاثه: 'المدافع',
  أربعة: 'المدافع',
  اربعة: 'المدافع',
  أربعه: 'المدافع',
  اربعه: 'المدافع',
  خمسة: 'المدافع',
  خمسه: 'المدافع',
  ستة: 'الوسط',
  سته: 'الوسط',
  سبعة: 'الجناح',
  سبعه: 'الجناح',
  ثمانية: 'الوسط',
  ثمانيه: 'الوسط',
  تسعة: 'المهاجم',
  تسعه: 'المهاجم',
  عشرة: 'الوسط',
  عشره: 'الوسط',
};

/**
 * Infers a standard football shirt number (1–11) purely from a player's spatial pitch role.
 * - Gold team attacks upward (own goal bottom y ~ 0.90, opponent goal top y ~ 0.10).
 * - Opponent team attacks downward (own goal top y ~ 0.10, opponent goal bottom y ~ 0.90).
 */
export function inferPositionNumberFromCoords(
  x: number,
  y: number,
  team: 'gold' | 'opponent' = 'gold'
): string {
  const safeX = Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0.5;
  const safeY = Number.isFinite(y) ? Math.max(0, Math.min(1, y)) : 0.5;

  // Depth from own goal (0 = own goal line, 1 = attacking goal line)
  const depth = team === 'opponent' ? safeY : 1 - safeY;
  // Lateral coordinate from the player's own perspective (0 = team's left, 1 = team's right)
  const lateral = team === 'opponent' ? 1 - safeX : safeX;

  if (depth <= 0.17) return '1'; // Goalkeeper

  if (depth <= 0.36) {
    // Defensive line: RB=2, LB=3, LCB=4, RCB=5
    if (lateral >= 0.72) return '2';
    if (lateral <= 0.28) return '3';
    return lateral < 0.5 ? '4' : '5';
  }

  if (depth <= 0.56) {
    // Deep / central midfield line: DM=6, CM=8, wide RM/RW=7, LM/LW=11
    if (lateral >= 0.76) return '7';
    if (lateral <= 0.24) return '11';
    if (depth <= 0.45) return '6';
    return '8';
  }

  if (depth <= 0.72) {
    // Attacking midfield / wide channels: CAM=10, RW=7, LW=11
    if (lateral >= 0.68) return '7';
    if (lateral <= 0.32) return '11';
    return '10';
  }

  // Front line: RW=7, LW=11, ST=9
  if (lateral >= 0.70) return '7';
  if (lateral <= 0.30) return '11';
  return '9';
}

/**
 * Deterministically resolves a standard football number ('1'..'11') for ANY player disc.
 * Never returns blank (''), never returns acronyms (CB/ST/GK), and never returns >11.
 */
export function resolveStandardPositionNumber(input: {
  label?: string;
  id?: string;
  role?: string;
  x?: number;
  y?: number;
  team?: 'gold' | 'opponent';
}): string {
  const tryExplicitStandardNum = (raw?: string): string | null => {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const exact = trimmed.match(/^#?(\d{1,2})$/);
    if (exact?.[1]) {
      const n = Number(exact[1]);
      if (n >= 1 && n <= 11) return String(n);
    }
    const mapped = STANDARD_POSITION_NUMBER[trimmed.toUpperCase()];
    if (mapped) return mapped;
    return null;
  };

  // 1. Honor valid standard 1-11 number or known position acronym in label
  const fromLabel = tryExplicitStandardNum(input.label);
  if (fromLabel) return fromLabel;

  // 2. Map from explicit role (e.g., HQ blueprint player role like 'LCB', 'CDM', 'ST')
  const fromRole = tryExplicitStandardNum(input.role);
  if (fromRole) return fromRole;

  // 3. Map from tokenId if it encodes a tactical role (e.g., 'GK', 'LCB', 'ST', 'RW', 'CM')
  if (input.id) {
    const cleanId = input.id.trim().toUpperCase().replace(/[^A-Z0-9#]/g, '');
    const mappedId = STANDARD_POSITION_NUMBER[cleanId];
    if (mappedId) return mappedId;
    // Check base role prefix like 'GOLD_ST' or 'CB1'
    const roleMatch = cleanId.match(/(GK|LCB|RCB|LWB|RWB|CDM|LCM|RCM|CAM|CB|LB|RB|DM|CM|AM|LM|RM|LW|RW|ST|CF|SS|DEF|MID|FWD)/);
    if (roleMatch?.[1] && STANDARD_POSITION_NUMBER[roleMatch[1]]) {
      return STANDARD_POSITION_NUMBER[roleMatch[1]]!;
    }
  }

  // 4. Derive deterministically from pitch coordinates (x, y, team)
  if (typeof input.x === 'number' && typeof input.y === 'number') {
    return inferPositionNumberFromCoords(input.x, input.y, input.team ?? 'gold');
  }

  // 5. Last resort: map opponent slot O1..O11 to standard tactical positions
  if (input.id) {
    const oppSlot = input.id.trim().toUpperCase().match(/^O(\d{1,2})$/);
    if (oppSlot?.[1]) {
      const slotMap: Record<string, string> = {
        '1': '1',
        '2': '4',
        '3': '5',
        '4': '6',
        '5': '8',
        '6': '9',
        '7': '7',
        '8': '11',
        '9': '2',
        '10': '10',
        '11': '3',
      };
      return slotMap[oppSlot[1]] ?? '4';
    }
  }

  return '8';
}

export function getArabicRoleTitleFromCode(code?: string): string {
  if (!code) return 'اللاعب';
  const primary = code.trim().toUpperCase().split(/[\s·\-|]/)[0] ?? '';
  switch (primary) {
    case 'GK':
      return 'الحارس';
    case 'RB':
    case 'RWB':
    case 'LB':
    case 'LWB':
    case 'CB':
    case 'LCB':
    case 'RCB':
    case 'DEF':
    case 'FIX':
    case 'SW':
      return 'المدافع';
    case 'CDM':
    case 'DM':
    case 'CM':
    case 'LCM':
    case 'RCM':
    case 'CAM':
    case 'AM':
    case 'SS':
    case 'MID':
    case 'PIVOT':
      return 'الوسط';
    case 'RW':
    case 'RM':
    case 'LW':
    case 'LM':
    case 'ALA':
      return 'الجناح';
    case 'ST':
    case 'CF':
    case 'FWD':
    case 'PIV':
      return 'المهاجم';
    default:
      return 'اللاعب';
  }
}

/**
 * Picks an unused role-appropriate standard jersey number (1–11) for a background player
 * whenever a foreground actorTrack claims the slot's default number.
 */
export function pickRoleFallbackNumber(
  used: ReadonlySet<string>,
  roleHint?: string,
  x = 0.5,
  y = 0.5,
  team: 'gold' | 'opponent' = 'gold'
): string {
  const preferred = resolveStandardPositionNumber({ id: roleHint, role: roleHint, x, y, team });
  if (!used.has(preferred)) return preferred;

  const depth = team === 'opponent' ? y : 1 - y;
  const pools: string[] =
    depth <= 0.17
      ? ['1', '4', '5', '2', '3', '6', '8', '10', '7', '11', '9']
      : depth <= 0.36
        ? ['4', '5', '2', '3', '6', '8', '10', '7', '11', '9', '1']
        : depth <= 0.62
          ? ['6', '8', '10', '7', '11', '4', '5', '2', '3', '9', '1']
          : ['9', '7', '11', '10', '8', '6', '4', '5', '2', '3', '1'];

  for (const cand of pools) {
    if (!used.has(cand)) return cand;
  }
  return preferred;
}

/**
 * Canonical 6v6 team roster numbers (strictly NO #10, always 2 defenders 4 & 5):
 *   1  = Goalkeeper (bottom center)
 *   4  = Right Defender (back line right)
 *   5  = Left Defender (back line left)
 *   6  = Midfielder (center)
 *   11 = Winger (wide flank)
 *   9  = Striker (front/top)
 */
export const SIX_V_SIX_ROLE_NUMBERS = ['1', '4', '5', '6', '11', '9'] as const;

const SIX_V_SIX_ALLOWED_SET: ReadonlySet<string> = new Set(SIX_V_SIX_ROLE_NUMBERS);

/**
 * Resolves any role/label/coordinate strictly into the 6v6 canonical number set
 * ('1', '4', '5', '6', '11', '9'). Never returns '10' (or 2, 3, 7, 8).
 */
export function resolve6v6PositionNumber(input: {
  label?: string;
  id?: string;
  role?: string;
  x?: number;
  y?: number;
  team?: 'gold' | 'opponent';
}): string {
  const std = resolveStandardPositionNumber(input);
  if (SIX_V_SIX_ALLOWED_SET.has(std)) return std;
  switch (std) {
    case '2':
      return '4'; // Right Defender
    case '3':
      return '5'; // Left Defender
    case '7':
      return '11'; // Winger
    case '8':
    case '10':
      return '6'; // Midfielder (completely removes #10 in 6v6)
    default:
      return '6';
  }
}

/**
 * Enforces that a 6-player 6v6 team ALWAYS carries the exact 6 unique numbers
 * ['1', '4', '5', '6', '11', '9'] with zero #10 and zero duplicates.
 */
export function enforce6v6TeamNumbers(
  items: ReadonlyArray<{ id?: string; label?: string; x?: number; y?: number }>,
  team: 'gold' | 'opponent' = 'gold',
  priorityIndices?: ReadonlySet<number>
): string[] {
  const result = new Array<string>(items.length).fill('');
  const used = new Set<string>();

  // 1. Lock Goalkeeper slot to '1' first
  let gkIdx = items.findIndex((it) => {
    const id = (it.id ?? '').toUpperCase();
    return id === 'GK' || id === 'O1' || id === 'H1' || id === 'OGK' || id === 'BLUE-GK' || id === 'RED-RGK';
  });
  if (gkIdx < 0 && items.length > 0) {
    // Pick player closest to own goal line
    let bestDepth = Infinity;
    items.forEach((it, idx) => {
      const y = typeof it.y === 'number' ? it.y : 0.5;
      const depth = team === 'opponent' ? y : 1 - y;
      if (depth < bestDepth) {
        bestDepth = depth;
        gkIdx = idx;
      }
    });
  }
  if (gkIdx >= 0) {
    result[gkIdx] = '1';
    used.add('1');
  }

  // 2. Process priority indices first (active actor tracks / manual overrides), then remaining slots
  const order: number[] = [];
  if (priorityIndices) {
    for (let i = 0; i < items.length; i++) {
      if (i !== gkIdx && priorityIndices.has(i)) order.push(i);
    }
  }
  for (let i = 0; i < items.length; i++) {
    if (i !== gkIdx && (!priorityIndices || !priorityIndices.has(i))) order.push(i);
  }

  // Preferred slot order matching exact 6v6 roster: 4 (Right Def), 5 (Left Def), 6 (Mid), 11 (Winger), 9 (Striker)
  const slotDefaultMap = (it: { id?: string; x?: number; y?: number }): string => {
    const id = (it.id ?? '').toUpperCase();
    if (id === 'RCB' || id === 'O2' || id === 'H4' || id === 'RB') return '4';
    if (id === 'LCB' || id === 'O3' || id === 'H5' || id === 'LB') return '5';
    if (id === 'CM' || id === 'O4' || id === 'H6' || id === 'CDM' || id === 'CAM') return '6';
    if (id === 'LW' || id === 'RW' || id === 'O5' || id === 'H7' || id === 'H11') return '11';
    if (id === 'ST' || id === 'O6' || id === 'H9') return '9';
    return resolve6v6PositionNumber({ id: it.id, x: it.x, y: it.y, team });
  };

  for (const idx of order) {
    const it = items[idx]!;
    // Prefer exact valid 6v6 label (excluding '1' already locked to GK and excluding '10')
    const rawTrimmed = (it.label ?? '').trim();
    const mapped =
      rawTrimmed && rawTrimmed !== '10' && rawTrimmed !== '#10'
        ? resolve6v6PositionNumber({ label: rawTrimmed, id: it.id, x: it.x, y: it.y, team })
        : slotDefaultMap(it);

    if (mapped !== '1' && SIX_V_SIX_ALLOWED_SET.has(mapped) && !used.has(mapped)) {
      result[idx] = mapped;
      used.add(mapped);
    } else {
      const fallback = slotDefaultMap(it);
      if (fallback !== '1' && !used.has(fallback)) {
        result[idx] = fallback;
        used.add(fallback);
      } else {
        const y = typeof it.y === 'number' ? it.y : 0.5;
        const x = typeof it.x === 'number' ? it.x : 0.5;
        const depth = team === 'opponent' ? y : 1 - y;
        const lateral = team === 'opponent' ? 1 - x : x;
        const pool =
          depth <= 0.36
            ? lateral >= 0.5
              ? ['4', '5', '6', '11', '9', '1']
              : ['5', '4', '6', '11', '9', '1']
            : depth <= 0.58
              ? ['6', '11', '9', '4', '5', '1']
              : ['9', '11', '6', '4', '5', '1'];
        const picked = pool.find((n) => !used.has(n)) ?? '6';
        result[idx] = picked;
        used.add(picked);
      }
    }
  }

  return result;
}

/**
 * Naturalizes Arabic football script, voiceover, caption, and rule copy so players are ALWAYS
 * referred to by natural Arabic role names ("الحارس", "المدافع", "الوسط", "الجناح", "المهاجم")
 * instead of jersey numbers (never "لاعب 6", "رقم 9", "اللاعب 10", "(6)", "6 ← 9 ← 10").
 */
export function naturalizeArabicTacticalText(raw: string): string {
  if (!raw || !raw.trim()) return raw;
  let out = raw;

  // 1. Remove parenthesized jersey sequences like (6 ← 9 ← 10) or (6-9-10)
  out = out.replace(/\s*\(\s*\d{1,2}\s*(?:[←→↔\-–—>]+)\s*\d{1,2}(?:\s*(?:[←→↔\-–—>]+)\s*\d{1,2})?\s*\)/g, '');

  // 2. Replace explicit Arabic role + jersey number ("الارتكاز رقم 6", "المهاجم رقم تسعة", "صانع الألعاب 10", "الارتكاز (6)")
  out = out.replace(
    /(الحارس|المدافع|قلب الدفاع|الظهير(?:\s+الأيمن|\s+الأيسر)?|لاعب الوسط|الوسط|الارتكاز|لاعب الارتكاز|المحور|صانع الألعاب|صانع اللعب|الجناح(?:\s+الأيمن|\s+الأيسر)?|المهاجم(?:\s+المراية)?|رأس الحربة)\s*(?:رقم\s*)?(?:\(\s*#?(?:[1-9]\d?)\s*\)|#?(?:1[01]|[1-9])\b|(?:واحد|اثنين|اثنان|ثلاثة|ثلاثه|أربعة|اربعة|أربعه|اربعه|خمسة|خمسه|ستة|سته|سبعة|سبعه|ثمانية|ثمانيه|تسعة|تسعه|عشرة|عشره)(?=\s|$|[.!؟،,:]))/g,
    '$1'
  );

  // 3. Replace prepositional "للاعب X" / "للّاعب X" / "باللاعب X" and "لاعب رقم X" / "اللاعب X"
  out = out.replace(
    /(ل|ب)(?:اللاعب|للاعب|لاعب)\s*(?:رقم\s*)?(1[01]|[1-9])(?=\s|$|[.!؟،,:)])/g,
    (_m, prep: string, num: string) => {
      const role = ROLE_NUMBER_TO_ARABIC_NAME[num] ?? 'اللاعب';
      return prep === 'ل' ? `ل${role.replace(/^ال/, 'ل')}` : `ب${role}`;
    }
  );
  out = out.replace(
    /(?:اللاعب|لاعب)\s*(?:رقم\s*)?(1[01]|[1-9])(?=\s|$|[.!؟،,:)])/g,
    (_m, num: string) => ROLE_NUMBER_TO_ARABIC_NAME[num] ?? 'اللاعب'
  );
  out = out.replace(/(?:اللاعب|لاعب)\s*رقم\s*(?:[1-9]\d)(?=\s|$|[.!؟،,:)])/g, 'اللاعب');

  // 4. Replace prepositional "لرقم 6" / "برقم 6" / "للرقم 10" and standalone "رقم X" / "الرقم X"
  out = out.replace(
    /(ل|ب)(?:الرقم|لرقم|رقم)\s*(1[01]|[1-9])(?=\s|$|[.!؟،,:)])/g,
    (_m, prep: string, num: string) => {
      const role = ROLE_NUMBER_TO_ARABIC_NAME[num] ?? 'اللاعب';
      return prep === 'ل' ? `ل${role.replace(/^ال/, 'ل')}` : `ب${role}`;
    }
  );
  out = out.replace(
    /(?:الرقم|رقم)\s*(1[01]|[1-9])(?=\s|$|[.!؟،,:)])/g,
    (_m, num: string) => ROLE_NUMBER_TO_ARABIC_NAME[num] ?? 'اللاعب'
  );
  out = out.replace(/(?:الرقم|رقم)\s*(?:[1-9]\d)(?=\s|$|[.!؟،,:)])/g, 'اللاعب');

  // 5. Replace "رقم تسعة" / "الرقم عشرة" / "رقم ستة" etc.
  out = out.replace(
    /(?:الرقم|رقم)\s*(واحد|اثنين|اثنان|ثلاثة|ثلاثه|أربعة|اربعة|أربعه|اربعه|خمسة|خمسه|ستة|سته|سبعة|سبعه|ثمانية|ثمانيه|تسعة|تسعه|عشرة|عشره)(?=\s|$|[.!؟،,:)])/g,
    (_m, word: string) => ARABIC_NUMBER_WORD_TO_ROLE[word] ?? 'اللاعب'
  );

  // 6. Replace parenthesized single player numbers like "(6)", "(9)", "(10)", "(#10)"
  out = out.replace(
    /\s*\(\s*#?(1[01]|[1-9])\s*\)/g,
    (_m, num: string) => ` ${ROLE_NUMBER_TO_ARABIC_NAME[num] ?? ''}`
  );
  out = out.replace(/\s*\(\s*#[1-9]\d\s*\)/g, '');

  // 7. Replace arrowed passing-number shorthand like "6 ← 9" or "9 ← 10" or "10 ← المرمى"
  out = out.replace(/\b(1[01]|[1-9])\s*←\s*(1[01]|[1-9])\b/g, (_m, a: string, b: string) => {
    const rA = ROLE_NUMBER_TO_ARABIC_NAME[a] ?? 'الوسط';
    const rB = ROLE_NUMBER_TO_ARABIC_NAME[b] ?? 'المهاجم';
    return `${rA} ← ${rB}`;
  });
  out = out.replace(/\b(1[01]|[1-9])\s*←\s*المرمى/g, 'المهاجم ← المرمى');

  // 8. Strip trailing/leading dot-number badges on player aboveLabels ("الارتكاز · 6", "9 · المراية", "إعادة لـ 6", "لـ6")
  out = out.replace(/\s*[·•]\s*#?(?:[1-9]\d?)\b/g, '');
  out = out.replace(/\b#?(?:1[01]|[1-9])\s*[·•]\s*/g, '');
  out = out.replace(/لـ\s*#?(1[01]|[1-9])\b/g, (_m, num: string) => `ل${(ROLE_NUMBER_TO_ARABIC_NAME[num] ?? 'اللاعب').replace(/^ال/, 'ل')}`);

  // 9. Replace standalone "#6", "#9", "#10" in Arabic copy (avoid zero-padded episode tags like #01)
  out = out.replace(
    /#(1[01]|[1-9])(?=\s|$|[.!؟،,:)])/g,
    (_m, num: string) => ROLE_NUMBER_TO_ARABIC_NAME[num] ?? 'اللاعب'
  );

  // 10. Clean duplicate adjacent role words (e.g., "الوسط الوسط" -> "الوسط", "المهاجم المهاجم" -> "المهاجم")
  out = out.replace(/(الحارس|المدافع|الوسط|الجناح|المهاجم)\s+\1\b/g, '$1');

  // 11. Strip stray English "REWIND" tokens from Arabic text
  out = out.replace(/◀◀\s*REWIND\b/gi, '').replace(/\bREWIND\b/gi, '');

  // 12. Normalize spacing
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\s+([،.!؟:])/g, '$1').trim();
}

const ENGLISH_CANVAS_PHRASE_MAP: Array<[RegExp, string]> = [
  [/◀◀\s*QUICK\s+REWIND/gi, '◀◀ إعادة سريعة'],
  [/⏪\s*REWIND\s+TO\s+SOLUTION/gi, '⏪ إعادة سريعة للحل'],
  [/◀◀\s*REWIND/gi, ''],
  [/\bQUICK\s+REWIND\b/gi, 'إعادة سريعة'],
  [/\bREWIND\b/gi, ''],
  [/\b(\d+)\s+vs\.?\s+(\d+)\b/gi, '$1 ضد $2'],
  [/\bVS\b/g, 'ضد'],
  [/\bMICRO\b/gi, 'سريع'],
  [/\bHALF[\s-]SPACE\b/gi, 'نصف المساحة'],
  [/\bCOVER\s+SHADOW\b/gi, 'ظل التغطية'],
  [/\bDIRECT\s+LANE\s+BLOCKED\b/gi, 'الخط المباشر مقطوع'],
  [/\bBLOCKED\s+PASSING\s+LANE\b/gi, 'ممر التمرير مغلق'],
  [/\bBLOCKED\b/gi, 'مقطوع'],
  [/\bINTERCEPTED\b/gi, 'مقطوعة'],
  [/\bONE[\s-]TOUCH\b/gi, 'لمسة وحدة'],
  [/\bOPEN\s+SPACE\b/gi, 'مساحة مفتوحة'],
  [/\bKEY\s+SPACE\b/gi, 'المساحة المفتوحة'],
  [/\bMIRROR\s+TRIANGLE\b/gi, 'مثلث المراية'],
  [/\bCLEAN\s+1v1\b/gi, 'انفراد كامل'],
  [/\bTHIRD\s+MAN\b/gi, 'اللاعب الثالث'],
];

const POSITION_ACRONYM_SUFFIX_RE =
  /\s*[·\-|]\s*(GK|LCB|RCB|CB|LB|RB|LWB|RWB|CDM|DM|LCM|RCM|CM|CAM|AM|LM|RM|LW|RW|ST|CF|SS|DEF|MID|FWD)\b/gi;

const STANDALONE_POSITION_ACRONYM_RE =
  /\b(GK|LCB|RCB|CB|LB|RB|LWB|RWB|CDM|DM|LCM|RCM|CM|CAM|AM|LM|RM|LW|RW|ST|CF|SS|DEF|MID|FWD)\b/g;

/**
 * Ensures on-canvas labels in Arabic (AR) mode contain ZERO stray English words (like "REWIND",
 * "BLOCKED", "HALF-SPACE", "3 vs 2", or position acronyms like "CB"/"RW") and ZERO jersey-number player refs,
 * while preserving the brand handle (@Maydan.tactics), "MAYDAN", and POV quiz markers (A / B / C).
 */
export function ensureArabicCanvasLabel(raw: string): string {
  if (!raw || !raw.trim()) return '';
  const trimmed = raw.trim();

  // Preserve brand watermarks and handles verbatim
  if (
    trimmed === 'MAYDAN' ||
    trimmed === 'M A Y D A N' ||
    /^@[A-Za-z0-9._-]+$/.test(trimmed)
  ) {
    return trimmed;
  }

  // Preserve pure numbers/scores/clocks like "88:00", "0 - 1"
  if (/^[\d\s:\-–—/+%.]+$/.test(trimmed)) {
    return trimmed;
  }

  let out = trimmed;

  // Strip English position acronyms attached with separator ("المدافع · CB" -> "المدافع")
  out = out.replace(POSITION_ACRONYM_SUFFIX_RE, '');

  // Translate or remove known English tactical words on Arabic canvas
  for (const [pattern, replacement] of ENGLISH_CANVAS_PHRASE_MAP) {
    out = out.replace(pattern, replacement);
  }

  // Strip any remaining standalone uppercase position acronyms
  out = out.replace(STANDALONE_POSITION_ACRONYM_RE, '');

  // Strip bare jersey-only aboveLabels like "6", "9", "10" (the disc itself already shows the number)
  if (/^#?(?:1[01]|[1-9])$/.test(out.trim())) {
    return '';
  }

  // Naturalize any player-number text references into natural Arabic role names
  out = naturalizeArabicTacticalText(out);

  // Strip any leftover multi-letter Latin words EXCEPT @handles, 3D, 6v6/7v7/5v5/11v11, and single quiz keys A/B/C
  out = out.replace(/\b(?![ABC]\b)(?!\d+[vV]\d+\b)(?!3D\b)(?!@)[A-Za-z]{2,}\b/g, (word, offset, full) => {
    // Keep if part of @Maydan.tactics handle
    const before = full.slice(Math.max(0, offset - 10), offset);
    if (/@[A-Za-z0-9._-]*$/.test(before)) return word;
    return '';
  });

  // Clean dangling separators left behind after stripping
  out = out
    .replace(/\s*[·|]\s*$/g, '')
    .replace(/^\s*[·|]\s*/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return out;
}
