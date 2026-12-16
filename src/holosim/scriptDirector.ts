import {
  BALL_RADIUS,
  evaluateCubicBezier,
  GK_REACTION_DELAY_SEC,
  solveExtremeR2CurlerShot,
  solveGoalkeeperIntercept,
  stepAerodynamicShot,
} from './ballistics';
import { clamp, normalizeAngle } from './biomechanics';
import { cubicEaseInOut } from './scenarios';
import {
  CameraBeat,
  HoloScenarioId,
  NetRippleEvent,
  PitchDimensions,
  PlayerFrameState,
  ScenarioFrame,
  Vec2,
  Vec3,
  WoodworkEvent,
} from './types';

export type ScriptCommandKind =
  | 'CAM_FPV'
  | 'CAM_XRAY'
  | 'CAM_SIDE'
  | 'CAM_CLOSEUP'
  | 'CAM_ORBIT'
  | 'CAM_CHASE'
  | 'FREEZE'
  | 'SPEED'
  | 'OVERLAY'
  | 'COUNTDOWN'
  | 'SPLIT_MULTIVERSE'
  | 'HALF_TURN'
  | 'WALK_SCAN'
  | 'DRIBBLE'
  | 'PASS'
  | 'SHOT';

export interface ScriptCommand {
  line: number;
  time: number;
  kind: ScriptCommandKind;
  player?: number;
  behindPlayer?: number;
  target?: string; // jersey number or 'ball' or shot target
  from?: number;
  to?: number;
  fov?: number;
  scan?: 'left' | 'right' | 'off';
  angle?: number;
  height?: number;
  zoom?: number;
  degrees?: number;
  duration?: number;
  speed?: number;
  offset?: Vec3;
  visionConePlayers?: number[] | 'off';
  blindSpot?: boolean;
  momentum?: boolean;
  impossibleLane?: boolean;
  textEn?: string;
  textAr?: string;
  curve?: 'S' | 'S_feint' | 'none' | 'low' | 'high' | 'extreme';
  beatPlayers?: number[];
  passType?: 'leading' | 'direct' | 'no_look_curve' | 'trivela';
  foot?: 'left' | 'right';
  style?: 'standard' | 'r2_curler';
}

export interface ScriptSyntaxError {
  line: number;
  raw: string;
  messageEn: string;
  messageAr: string;
}

export interface ParsedScriptResult {
  commands: ScriptCommand[];
  errors: ScriptSyntaxError[];
  valid: boolean;
}

export const DEFAULT_SCENARIO_SCRIPTS: Record<HoloScenarioId, string> = {
  s1_dribble_curl: [
    '# Scenario 1 — 1v2 Dribble, Give-and-Go & Top-Corner Curl',
    '0.0s | CAM SIDE angle=35 target=10 zoom=1.0 duration=0.8s',
    '1.6s | PASS from=10 to=7 type=leading',
    '4.4s | CAM CLOSEUP target=10 offset=(-2.6,1.45,4.4) duration=0.7s',
    '5.2s | DRIBBLE player=10 curve=S beat=4,5',
    '5.4s | OVERLAY momentum=on blind_spot=off',
    '8.6s | SHOT player=10 target=top_right speed=26 curve=high',
    '8.7s | CAM ORBIT target=10 degrees=28 duration=2.2s',
  ].join('\n'),

  s2_shot_duel: [
    '# Scenario 2 — Shot Quality Duel (GK Save vs. Clinical Goal)',
    '0.0s | CAM SIDE angle=35 target=10 zoom=1.05 duration=0.6s',
    '2.05s | SHOT player=10 target=center speed=16 curve=none',
    '2.2s | SPEED 0.5x',
    '5.2s | SPEED 1.0x',
    '6.0s | CAM SIDE angle=35 target=10 zoom=1.15 duration=0.6s',
    '7.2s | OVERLAY blind_spot=on momentum=off',
    '8.85s | SHOT player=10 target=top_right speed=26 curve=high',
    '9.0s | SPEED 0.5x',
  ].join('\n'),

  s3_press_escape: [
    '# Scenario 3 — 6v6 High-Press Escape (FPV → Freeze → X-Ray → Multiverse)',
    '0.0s | CAM FPV player=10 fov=68 scan=right',
    '0.6s | COUNTDOWN 1.8s text_en="WHERE DO YOU PASS?" text_ar="أين تمرر؟"',
    '2.4s | FREEZE duration=1.8s',
    '2.4s | CAM XRAY angle=85 height=27 duration=1.1s',
    '2.6s | OVERLAY vision_cone=8,10 blind_spot=on momentum=on',
    '4.2s | SPLIT_MULTIVERSE player=10',
    '8.6s | CAM FPV player=10 fov=72 scan=off',
    '8.6s | HALF_TURN player=10 angle=128',
    '10.6s | PASS from=10 to=9 type=leading',
    '11.4s | CAM SIDE angle=35 target=9 zoom=1.1 duration=0.8s',
    '12.6s | SHOT player=9 target=top_right speed=25 curve=high',
  ].join('\n'),

  s4_weak_side_7v7: [
    '# Scenario 4 — 7v7 (3-2-1) Weak-Side Blind-Spot & Cutback',
    '0.0s | CAM FPV player=8 fov=68 scan=left',
    '1.5s | CAM XRAY angle=85 height=28 duration=1.0s',
    '2.0s | OVERLAY blind_spot=on momentum=on',
    '4.9s | PASS from=8 to=11 type=leading',
    '6.8s | CAM SIDE angle=35 target=11 zoom=1.1 duration=0.9s',
    '11.15s | SHOT player=10 target=top_right speed=25 curve=low',
  ].join('\n'),

  s5_messi_10_dna: [
    '0.0s | SPEED 0.7x | CAM FPV player=10 fov=72 | WALK_SCAN player=10',
    '1.5s | COUNTDOWN 1.4s text_en="WHY IS #10 WALKING?" text_ar="ليش الوسط عم يمشي؟"',
    '2.4s | FREEZE duration=1.9s | CAM XRAY angle=85 height=24 duration=1.0s',
    '3.2s | OVERLAY vision_cone=4,5 blind_spot=on impossible_lane=on',
    '4.6s | SPEED 0.55x | CAM ORBIT target=10 degrees=45 duration=1.3s | PASS from=10 to=9 type=no_look_curve',
    '6.4s | SPEED 1.0x | CAM SIDE angle=35 target=10 zoom=1.18 | PASS from=9 to=10 type=leading',
    '7.8s | SPEED 0.45x | OVERLAY momentum=on | DRIBBLE player=10 curve=S_feint beat=4,5',
    '9.6s | SPEED 0.25x | SHOT player=10 target=top_left foot=left style=r2_curler speed=25.5 curve=extreme',
    '9.8s | CAM CHASE target=ball behind=player:10 offset=(1.6,1.55,-3.2) duration=2.2s',
    '12.2s | FREEZE duration=1.2s | COUNTDOWN 1.2s text_en="TOP-90 R2 CURLER" text_ar="آرتو بالزاوية 90"',
  ].join('\n'),

  s6_magic_half_turn: [
    '# Scenario 6: The Magic Half-Turn (30.0s Deterministic 5-Beat Reels Timeline)',
    '# Beat 1 (0.0s–3.0s): Hook — Tight 0.9m press + Crimson flash + Alert hit',
    '0.0s | SPEED 1.0x',
    '# Beat 2 (3.0s–8.0s): Mistake — Flat reception steal at 5.2s + Red X + Error Buzzer',
    '3.0s | SPEED 1.0x',
    '# Beat 3 (8.0s–18.0s): Solution — 0.4s Golden Rewind → 130° Half-Turn → Frozen Statue + 2 Lanes',
    '8.0s | SPEED 1.0x',
    '# Beat 4 (18.0s–24.0s): Result — Drive & Top-Corner Curl Goal at 22.0s + Net Ripple',
    '18.0s | SPEED 1.0x',
    '# Beat 5 (24.0s–30.0s): CTA — Celebratory Orbit + 0.55 Vignette + Save Bookmark Card',
    '24.0s | SPEED 1.0x',
  ].join('\n'),

  custom_import: [
    '# Custom Imported Formation Camera Script',
    '0.0s | CAM SIDE angle=35 target=10 zoom=1.0 duration=0.8s',
    '3.0s | CAM ORBIT target=10 degrees=60 duration=3.5s',
    '6.8s | CAM XRAY angle=85 height=26 duration=1.2s',
  ].join('\n'),
};

export const EXTRA_SCRIPT_TEMPLATES: Record<string, string> = {
  orbit_showcase: [
    '# Cinematic 360° Orbit + 0.25× Slow-Mo Biomechanics Audit',
    '0.0s | CAM CLOSEUP target=10 offset=(-2.4,1.35,3.8) duration=0.6s',
    '1.5s | SPEED 0.25x',
    '1.5s | CAM ORBIT target=10 degrees=90 duration=4.5s',
    '6.5s | SPEED 1.0x',
    '6.5s | CAM XRAY angle=85 height=26 duration=1.1s',
  ].join('\n'),
  reels_hook: [
    '# Viral 9:16 Reels Hook — FPV Pressure + Bullet-Time + Center Save',
    '0.0s | CAM FPV player=10 fov=70 scan=right',
    '0.5s | COUNTDOWN 2.0s text_en="WHERE DO YOU PASS?" text_ar="أين تمرر؟"',
    '2.4s | FREEZE duration=1.5s',
    '2.4s | CAM XRAY angle=85 height=25 duration=1.1s',
    '2.5s | OVERLAY vision_cone=8 blind_spot=on momentum=on',
    '4.2s | SPLIT_MULTIVERSE player=10',
    '8.6s | CAM SIDE angle=35 target=10 zoom=1.2 duration=0.8s',
    '9.2s | SHOT player=10 target=center speed=16 curve=none',
  ].join('\n'),
};

function parseSeconds(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/s$/, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseSpeedValue(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/x$/, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0.1 && n <= 2.0 ? n : null;
}

function parseVec3Tuple(raw: string | undefined): Vec3 | null {
  if (!raw) return null;
  const m = raw.trim().match(/^\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?$/);
  if (!m) return null;
  return { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) };
}

/**
 * Tokenize arguments while respecting double-quoted values like text_en="WHERE DO YOU PASS?".
 */
function tokenizeArgs(input: string): string[] {
  const tokens: string[] = [];
  const regex = /(\w+="[^"]*"|"[^"]*"|\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    tokens.push(match[1]!);
  }
  return tokens;
}

/**
 * Split a timestamped line by `|` while ignoring pipes inside double-quoted strings.
 */
function splitPipeSegments(input: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === '"') {
      inQuotes = !inQuotes;
      cur += ch;
    } else if (ch === '|' && !inQuotes) {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim().length > 0) parts.push(cur.trim());
  return parts;
}

function parseBehindPlayerNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase().replace(/^player:/, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

function extractKV(tokens: string[]): Record<string, string> {
  const kv: Record<string, string> = {};
  for (const tok of tokens) {
    const eq = tok.indexOf('=');
    if (eq > 0) {
      const k = tok.slice(0, eq).toLowerCase();
      let v = tok.slice(eq + 1);
      if (v.startsWith('"') && v.endsWith('"')) {
        v = v.slice(1, -1);
      }
      kv[k] = v;
    }
  }
  return kv;
}

/**
 * Parse and validate either human-readable timestamped Script Director syntax OR JSON array format.
 */
export function parseDirectorScript(rawText: string): ParsedScriptResult {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  if (!trimmed) {
    return { commands: [], errors: [], valid: true };
  }

  // Optional JSON array format support
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsed)
        ? parsed
        : (parsed as { commands?: unknown[] })?.commands;
      if (!Array.isArray(arr)) {
        return {
          commands: [],
          errors: [
            {
              line: 1,
              raw: trimmed.slice(0, 60),
              messageEn: 'JSON script must be an array of commands or { "commands": [...] }.',
              messageAr: 'يجب أن يكون سكربت JSON مصفوفة أوامر أو {"commands":[...]}.',
            },
          ],
          valid: false,
        };
      }
      const commands: ScriptCommand[] = [];
      const errors: ScriptSyntaxError[] = [];
      arr.forEach((item, idx) => {
        const obj = item as Record<string, unknown>;
        const t = typeof obj.time === 'number' ? obj.time : parseSeconds(String(obj.time ?? '0'));
        const kind = String(obj.kind ?? obj.cmd ?? '').toUpperCase() as ScriptCommandKind;
        if (t === null || !kind) {
          errors.push({
            line: idx + 1,
            raw: JSON.stringify(item).slice(0, 50),
            messageEn: 'JSON command requires valid "time" and "kind".',
            messageAr: 'أمر JSON يتطلب وقتاً (time) ونوعاً (kind) صالحين.',
          });
          return;
        }
        commands.push({
          line: idx + 1,
          time: t,
          kind,
          player: typeof obj.player === 'number' ? obj.player : undefined,
          target: obj.target !== undefined ? String(obj.target) : undefined,
          from: typeof obj.from === 'number' ? obj.from : undefined,
          to: typeof obj.to === 'number' ? obj.to : undefined,
          fov: typeof obj.fov === 'number' ? obj.fov : undefined,
          scan: obj.scan as ScriptCommand['scan'],
          angle: typeof obj.angle === 'number' ? obj.angle : undefined,
          height: typeof obj.height === 'number' ? obj.height : undefined,
          zoom: typeof obj.zoom === 'number' ? obj.zoom : undefined,
          degrees: typeof obj.degrees === 'number' ? obj.degrees : undefined,
          duration: typeof obj.duration === 'number' ? obj.duration : undefined,
          speed: typeof obj.speed === 'number' ? obj.speed : undefined,
          offset: obj.offset as Vec3 | undefined,
          blindSpot: typeof obj.blindSpot === 'boolean' ? obj.blindSpot : undefined,
          momentum: typeof obj.momentum === 'boolean' ? obj.momentum : undefined,
          textEn: typeof obj.textEn === 'string' ? obj.textEn : undefined,
          textAr: typeof obj.textAr === 'string' ? obj.textAr : undefined,
          curve: obj.curve as ScriptCommand['curve'],
        });
      });
      commands.sort((a, b) => a.time - b.time);
      return { commands, errors, valid: errors.length === 0 };
    } catch {
      return {
        commands: [],
        errors: [
          {
            line: 1,
            raw: trimmed.slice(0, 60),
            messageEn: 'Invalid JSON syntax in script.',
            messageAr: 'خطأ في صيغة JSON داخل السكربت.',
          },
        ],
        valid: false,
      };
    }
  }

  // Human-readable timestamped line syntax
  const lines = rawText.split(/\r?\n/);
  const commands: ScriptCommand[] = [];
  const errors: ScriptSyntaxError[] = [];
  let lastTimestamp = 0;

  lines.forEach((rawLine, index) => {
    const lineNo = index + 1;
    const clean = rawLine.trim();
    if (!clean || clean.startsWith('#') || clean.startsWith('//')) return;

    let time = lastTimestamp;
    let segments: string[] = [clean];

    if (clean.includes('|')) {
      const rawParts = splitPipeSegments(clean);
      const firstPart = rawParts[0] ?? '';
      const parsedTime = parseSeconds(firstPart);
      if (parsedTime === null) {
        errors.push({
          line: lineNo,
          raw: clean,
          messageEn: `Invalid timestamp "${firstPart}" (use format like 2.0s | CAM XRAY ...)`,
          messageAr: `توقيت غير صالح "${firstPart}" (استخدم صيغة مثل 2.0s | CAM XRAY ...)`,
        });
        return;
      }
      time = parsedTime;
      lastTimestamp = time;
      segments = rawParts.slice(1).filter((s) => s.length > 0);
    }

    for (const segBody of segments) {
      const tokens = tokenizeArgs(segBody);
      if (tokens.length === 0) continue;

      const head = tokens[0]!.toUpperCase();
      const second = (tokens[1] ?? '').toUpperCase();
      const kv = extractKV(tokens.slice(1));

      if (head === 'CAM') {
        const sub = second;
        const camKv = extractKV(tokens.slice(2));
        if (sub === 'FPV') {
          const scanRaw = (camKv.scan ?? 'off').toLowerCase();
          commands.push({
            line: lineNo,
            time,
            kind: 'CAM_FPV',
            player: camKv.player ? Number(camKv.player) : 10,
            fov: camKv.fov ? clamp(Number(camKv.fov), 50, 90) : 70,
            scan: scanRaw === 'left' || scanRaw === 'right' ? scanRaw : 'off',
            duration: parseSeconds(camKv.duration) ?? 0.6,
          });
        } else if (sub === 'XRAY') {
          commands.push({
            line: lineNo,
            time,
            kind: 'CAM_XRAY',
            angle: camKv.angle ? Number(camKv.angle) : 85,
            height: camKv.height ? clamp(Number(camKv.height), 14, 65) : 26,
            duration: parseSeconds(camKv.duration) ?? 1.1,
          });
        } else if (sub === 'SIDE') {
          commands.push({
            line: lineNo,
            time,
            kind: 'CAM_SIDE',
            angle: camKv.angle ? Number(camKv.angle) : 35,
            target: camKv.target ?? '10',
            zoom: camKv.zoom ? clamp(Number(camKv.zoom), 0.5, 2.2) : 1.0,
            duration: parseSeconds(camKv.duration) ?? 0.8,
          });
        } else if (sub === 'CLOSEUP') {
          const offset = parseVec3Tuple(camKv.offset) ?? { x: -2.6, y: 1.5, z: 4.2 };
          commands.push({
            line: lineNo,
            time,
            kind: 'CAM_CLOSEUP',
            target: camKv.target ?? 'ball',
            offset,
            duration: parseSeconds(camKv.duration) ?? 0.6,
          });
        } else if (sub === 'ORBIT') {
          commands.push({
            line: lineNo,
            time,
            kind: 'CAM_ORBIT',
            target: camKv.target ?? '10',
            degrees: camKv.degrees ? Number(camKv.degrees) : 45,
            duration: parseSeconds(camKv.duration) ?? 1.5,
          });
        } else if (sub === 'CHASE') {
          const offset = parseVec3Tuple(camKv.offset) ?? { x: 1.6, y: 1.55, z: -3.2 };
          commands.push({
            line: lineNo,
            time,
            kind: 'CAM_CHASE',
            target: camKv.target ?? 'ball',
            behindPlayer: parseBehindPlayerNumber(camKv.behind) ?? 10,
            offset,
            duration: parseSeconds(camKv.duration) ?? 1.6,
          });
        } else {
          errors.push({
            line: lineNo,
            raw: segBody,
            messageEn: `Unknown CAM mode "${sub}". Use FPV, XRAY, SIDE, CLOSEUP, ORBIT, or CHASE.`,
            messageAr: `وضع كاميرا غير معروف "${sub}". استخدم FPV أو XRAY أو SIDE أو CLOSEUP أو ORBIT أو CHASE.`,
          });
        }
        continue;
      }

      if (head === 'FREEZE') {
        const dur = parseSeconds(kv.duration ?? tokens[1]);
        if (dur === null || dur <= 0) {
          errors.push({
            line: lineNo,
            raw: segBody,
            messageEn: 'FREEZE requires a positive duration (e.g. FREEZE duration=1.5s).',
            messageAr: 'أمر FREEZE يتطلب مدة صالحة (مثال: FREEZE duration=1.5s).',
          });
          continue;
        }
        commands.push({ line: lineNo, time, kind: 'FREEZE', duration: dur });
        continue;
      }

      if (head === 'SPEED') {
        const sp = parseSpeedValue(tokens[1] ?? kv.value);
        if (sp === null) {
          errors.push({
            line: lineNo,
            raw: segBody,
            messageEn: 'SPEED requires a multiplier like 0.25x, 0.5x, or 1.0x.',
            messageAr: 'أمر SPEED يتطلب قيمة مثل 0.25x أو 0.5x أو 1.0x.',
          });
          continue;
        }
        commands.push({ line: lineNo, time, kind: 'SPEED', speed: sp });
        continue;
      }

      if (head === 'OVERLAY') {
        let visionConePlayers: number[] | 'off' | undefined;
        if (kv.vision_cone) {
          if (kv.vision_cone.toLowerCase() === 'off') {
            visionConePlayers = 'off';
          } else {
            visionConePlayers = kv.vision_cone
              .split(',')
              .map((n) => Number(n.trim()))
              .filter((n) => Number.isFinite(n));
          }
        }
        commands.push({
          line: lineNo,
          time,
          kind: 'OVERLAY',
          visionConePlayers,
          blindSpot: kv.blind_spot ? kv.blind_spot.toLowerCase() === 'on' : undefined,
          momentum: kv.momentum ? kv.momentum.toLowerCase() === 'on' : undefined,
          impossibleLane: kv.impossible_lane ? kv.impossible_lane.toLowerCase() === 'on' : undefined,
        });
        continue;
      }

      if (head === 'COUNTDOWN') {
        const dur = parseSeconds(tokens[1] ?? kv.duration) ?? 1.8;
        commands.push({
          line: lineNo,
          time,
          kind: 'COUNTDOWN',
          duration: clamp(dur, 0.5, 4.0),
          textEn: kv.text_en ?? 'WHERE DO YOU PASS?',
          textAr: kv.text_ar ?? 'أين تمرر؟',
        });
        continue;
      }

      if (head === 'SPLIT_MULTIVERSE') {
        commands.push({
          line: lineNo,
          time,
          kind: 'SPLIT_MULTIVERSE',
          player: kv.player ? Number(kv.player) : 10,
          duration: parseSeconds(kv.duration) ?? 4.2,
        });
        continue;
      }

      if (head === 'HALF_TURN') {
        commands.push({
          line: lineNo,
          time,
          kind: 'HALF_TURN',
          player: kv.player ? Number(kv.player) : 10,
          angle: kv.angle ? Number(kv.angle) : 130,
          duration: parseSeconds(kv.duration) ?? 1.0,
        });
        continue;
      }

      if (head === 'WALK_SCAN') {
        commands.push({
          line: lineNo,
          time,
          kind: 'WALK_SCAN',
          player: kv.player ? Number(kv.player) : 10,
          duration: parseSeconds(kv.duration) ?? 2.4,
        });
        continue;
      }

      if (head === 'DRIBBLE') {
        const beatPlayers = kv.beat
          ? kv.beat.split(',').map((n) => Number(n.trim())).filter(Number.isFinite)
          : [4, 5];
        const curveRaw = (kv.curve ?? 'S').toLowerCase();
        commands.push({
          line: lineNo,
          time,
          kind: 'DRIBBLE',
          player: kv.player ? Number(kv.player) : 10,
          curve: curveRaw === 's_feint' ? 'S_feint' : 'S',
          beatPlayers,
          duration: parseSeconds(kv.duration) ?? 2.0,
        });
        continue;
      }

      if (head === 'PASS') {
        const pTypeRaw = (kv.type ?? 'leading').toLowerCase();
        const passType: ScriptCommand['passType'] =
          pTypeRaw === 'direct'
            ? 'direct'
            : pTypeRaw === 'no_look_curve'
              ? 'no_look_curve'
              : pTypeRaw === 'trivela'
                ? 'trivela'
                : 'leading';
        commands.push({
          line: lineNo,
          time,
          kind: 'PASS',
          from: kv.from ? Number(kv.from) : 10,
          to: kv.to ? Number(kv.to) : 7,
          passType,
          duration: parseSeconds(kv.duration) ?? 1.15,
        });
        continue;
      }

      if (head === 'SHOT') {
        const sp = kv.speed ? clamp(Number(kv.speed), 10, 35) : 25;
        const curveRaw = (kv.curve ?? 'high').toLowerCase();
        const footRaw = (kv.foot ?? '').toLowerCase();
        const styleRaw = (kv.style ?? '').toLowerCase();
        commands.push({
          line: lineNo,
          time,
          kind: 'SHOT',
          player: kv.player ? Number(kv.player) : 10,
          target: (kv.target ?? 'top_right').toLowerCase(),
          speed: sp,
          curve:
            curveRaw === 'none' || curveRaw === 'low' || curveRaw === 'extreme'
              ? curveRaw
              : 'high',
          foot: footRaw === 'left' ? 'left' : footRaw === 'right' ? 'right' : undefined,
          style: styleRaw === 'r2_curler' ? 'r2_curler' : 'standard',
        });
        continue;
      }

      errors.push({
        line: lineNo,
        raw: segBody,
        messageEn: `Unrecognized command "${head}". Try CAM, FREEZE, SPEED, OVERLAY, COUNTDOWN, WALK_SCAN, SPLIT_MULTIVERSE, HALF_TURN, DRIBBLE, PASS, or SHOT.`,
        messageAr: `أمر غير معروف "${head}". استخدم CAM أو FREEZE أو SPEED أو OVERLAY أو COUNTDOWN أو WALK_SCAN أو SPLIT_MULTIVERSE أو HALF_TURN أو DRIBBLE أو PASS أو SHOT.`,
      });
    }
  });

  commands.sort((a, b) => a.time - b.time);
  return { commands, errors, valid: errors.length === 0 };
}

function findPlayerByNumber(players: PlayerFrameState[], num: number | undefined, preferTeam?: 'user' | 'opponent'): PlayerFrameState | undefined {
  if (num === undefined) return players.find((p) => p.isFocalYou) ?? players[0];
  if (preferTeam) {
    const exact = players.find((p) => p.number === num && (preferTeam === 'user' ? p.team === 'user' || p.team === 'gk_user' : p.team === 'opponent' || p.team === 'gk_opponent'));
    if (exact) return exact;
  }
  return players.find((p) => p.number === num && p.team === 'user') ?? players.find((p) => p.number === num);
}

/**
 * Apply parsed Script Director commands cleanly over the base ScenarioFrame:
 * - Camera timeline keyframes (FPV, XRAY, SIDE, CLOSEUP, ORBIT) with Cubic Ease-In-Out
 * - FREEZE Bullet-Time & SPEED ramps
 * - OVERLAY (vision_cone, blind_spot, momentum) respecting max 1-2 active focal layers
 * - COUNTDOWN bilingual HUD prompts
 * - SPLIT_MULTIVERSE custom clones & HALF_TURN pivots
 * - SHOT choreography overrides wired to real solveGoalkeeperIntercept & Net Ripple!
 */
export function applyScriptDirectivesToFrame(
  base: ScenarioFrame,
  parsed: ParsedScriptResult,
  dims: PitchDimensions,
  options: { multiverseEnabled: boolean; decisionTimerEnabled: boolean },
): ScenarioFrame {
  if (!parsed.valid || parsed.commands.length === 0) return base;

  const t = base.simTime;
  const frame: ScenarioFrame = {
    ...base,
    players: base.players.map((p) => ({
      ...p,
      position: { ...p.position },
      velocity: { ...p.velocity },
      acceleration: { ...p.acceleration },
      lookAtTarget: { ...p.lookAtTarget },
      strike: { ...p.strike },
    })),
    ball: {
      ...base.ball,
      position: { ...base.ball.position },
      velocity: { ...base.ball.velocity },
      spin: { ...base.ball.spin },
      trailPoints: [...base.ball.trailPoints],
    },
    telemetry: {
      visionCones: [...base.telemetry.visionCones],
      blindSpots: [...base.telemetry.blindSpots],
      momentumVectors: [...base.telemetry.momentumVectors],
      tacticalArcs: [...base.telemetry.tacticalArcs],
      passingTriangles: base.telemetry.passingTriangles
        ? base.telemetry.passingTriangles.map(
            (tri) => [{ ...tri[0] }, { ...tri[1] }, { ...tri[2] }] as [Vec2, Vec2, Vec2],
          )
        : [],
      impossibleLanes: base.telemetry.impossibleLanes
        ? base.telemetry.impossibleLanes.map((l) => ({
            ...l,
            points: l.points.map((pt) => ({ ...pt })),
          }))
        : [],
    },
    autoCamera: { ...base.autoCamera },
  };

  // 1. FREEZE & SPEED directives
  let activeFreeze: ScriptCommand | null = null;
  let activeSpeed: number | null = null;
  for (const cmd of parsed.commands) {
    if (cmd.kind === 'FREEZE' && t >= cmd.time && t < cmd.time + (cmd.duration ?? 1.5)) {
      activeFreeze = cmd;
    }
    if (cmd.kind === 'SPEED' && t >= cmd.time && cmd.speed !== undefined) {
      activeSpeed = cmd.speed;
    }
  }
  if (activeFreeze) {
    frame.timeScaleOverride = 0.0;
    if (frame.calloutBadge !== 'goal') {
      frame.calloutBadge = 'bulletTime';
    }
  }
  frame.scriptSpeedOverride = activeSpeed;

  // 2. COUNTDOWN directives
  if (options.decisionTimerEnabled) {
    for (const cmd of parsed.commands) {
      if (cmd.kind === 'COUNTDOWN') {
        const dur = cmd.duration ?? 1.8;
        if (t >= cmd.time && t <= cmd.time + dur) {
          frame.countdown = {
            active: true,
            remainingSec: Math.max(0, cmd.time + dur - t),
            totalSec: dur,
            promptKey: 'whereDoYouPass',
            customTextEn: cmd.textEn,
            customTextAr: cmd.textAr,
          };
        }
      }
    }
  }

  // 3. HALF_TURN directives (syncs FPV + body pivot on reception)
  for (const cmd of parsed.commands) {
    if (cmd.kind === 'HALF_TURN') {
      const dur = cmd.duration ?? 1.0;
      if (t >= cmd.time && t <= cmd.time + dur + 1.5) {
        const target = findPlayerByNumber(frame.players, cmd.player, 'user');
        if (target) {
          const u = cubicEaseInOut((t - cmd.time) / dur);
          const rad = ((cmd.angle ?? 130) * Math.PI) / 180;
          target.kineticTurnActive = u > 0.05 && u < 0.95;
          // Apply gentle rotational turn cue when not already mid-scenario turn
          if (t <= cmd.time + dur) {
            target.scanYawOffset = normalizeAngle(Math.sin(u * Math.PI) * 0.35);
            frame.autoCamera.fpvHalfTurnOffset = rad * u;
          }
        }
      }
    }
  }

  // 3b. WALK_SCAN directives (Messi #10 calm walk 1.3 m/s + ±40° scan, priming Low-CG burst_accel)
  for (const cmd of parsed.commands) {
    if (cmd.kind === 'WALK_SCAN') {
      const dur = cmd.duration ?? 2.4;
      const walker = findPlayerByNumber(frame.players, cmd.player, 'user');
      if (walker) {
        if (t >= cmd.time && t <= cmd.time + dur) {
          walker.walkCalmMode = true;
          walker.burstAccel = false;
          // Smooth ±40° left-right calm head scanning
          walker.scanYawOffset = Math.sin((t - cmd.time) * 2.55) * ((40 * Math.PI) / 180);
        } else if (t > cmd.time + dur && t <= cmd.time + dur + 7.2) {
          // Primed Low-Center-of-Gravity Burst on subsequent action
          walker.walkCalmMode = false;
          if (walker.speed > 2.2) {
            walker.burstAccel = true;
          }
        }
      }
    }
  }

  // 3c. PASS directives (no_look_curve / trivela deception: 35° head+torso bait toward winger #7)
  for (const cmd of parsed.commands) {
    if (cmd.kind === 'PASS' && (cmd.passType === 'no_look_curve' || cmd.passType === 'trivela')) {
      const dur = cmd.duration ?? 1.15;
      if (t >= cmd.time - 0.25 && t <= cmd.time + dur) {
        const passer = findPlayerByNumber(frame.players, cmd.from, 'user');
        if (passer) {
          const deg35 = (35 * Math.PI) / 180;
          const baitSign = cmd.passType === 'trivela' ? 1 : -1; // angle toward weak-side winger #7 (-Z)
          const baitBlend =
            t < cmd.time
              ? clamp((t - (cmd.time - 0.25)) / 0.25, 0, 1)
              : clamp(1 - (t - cmd.time) / 0.65, 0, 1);
          passer.scanYawOffset = baitSign * deg35 * baitBlend;
          passer.deceptionTorsoYawRad = baitSign * deg35 * baitBlend;
          if (t >= cmd.time - 0.22 && t <= cmd.time + 0.30) {
            const strikePhase =
              t < cmd.time ? (t - cmd.time) / 0.22 : (t - cmd.time) / 0.30;
            passer.strike = { active: true, phase: strikePhase, foot: 'left', power: 0.78 };
          }
        }
      }
    }
  }

  // 4. DRIBBLE directives (adds crisp green kinetic turn ribbon + S_feint shoulder drop & low-CG burst)
  for (const cmd of parsed.commands) {
    if (cmd.kind === 'DRIBBLE') {
      const dur = cmd.duration ?? 2.8;
      if (t >= cmd.time && t <= cmd.time + dur) {
        const dribbler = findPlayerByNumber(frame.players, cmd.player, 'user');
        if (dribbler) {
          dribbler.kineticTurnActive = true;
          if (cmd.curve === 'S_feint') {
            dribbler.burstAccel = true;
            const elapsedD = t - cmd.time;
            // Sharp 0.22s right-shoulder body feint before tight left-foot cut inside
            if (elapsedD <= 0.42) {
              const feintWave =
                elapsedD <= 0.22
                  ? Math.sin((elapsedD / 0.22) * Math.PI)
                  : -Math.sin(((elapsedD - 0.22) / 0.20) * Math.PI) * 0.72;
              dribbler.bodyFeintRoll = feintWave * ((24 * Math.PI) / 180);
            }
          }
        }
      }
    }
  }

  // 5. SPLIT_MULTIVERSE directives (ensures Red wrong clone + Green/Gold optimal clone spawn if not present)
  if (options.multiverseEnabled) {
    for (const cmd of parsed.commands) {
      if (cmd.kind === 'SPLIT_MULTIVERSE') {
        const dur = cmd.duration ?? 4.2;
        if (t >= cmd.time && t < cmd.time + dur) {
          frame.timeScaleOverride = 0.65;
          frame.calloutBadge = 'multiverse';
          const hasClones = frame.players.some((p) => p.cloneKind === 'wrong_red' || p.cloneKind === 'optimal_green');
          if (!hasClones) {
            const src = findPlayerByNumber(frame.players, cmd.player, 'user');
            if (src) {
              const u = clamp((t - cmd.time) / dur, 0, 1);
              const sx = dims.length / 44;
              const sz = dims.width / 24;
              const pWrong = evaluateCubicBezier(
                { x: src.position.x, z: src.position.z },
                { x: src.position.x + 1.8 * sx, z: src.position.z + 2.2 * sz },
                { x: src.position.x + 2.8 * sx, z: src.position.z + 3.6 * sz },
                { x: src.position.x + 3.4 * sx, z: src.position.z + 4.0 * sz },
                u,
              );
              const pOpt = evaluateCubicBezier(
                { x: src.position.x, z: src.position.z },
                { x: src.position.x + 2.2 * sx, z: src.position.z - 2.6 * sz },
                { x: src.position.x + 6.5 * sx, z: src.position.z - 4.0 * sz },
                { x: src.position.x + 11.5 * sx, z: src.position.z - 2.0 * sz },
                u,
              );
              frame.players.push(
                {
                  ...src,
                  id: 'script_clone_wrong',
                  team: 'opponent',
                  cloneKind: 'wrong_red',
                  position: { x: pWrong.x, y: 0, z: pWrong.z },
                  speed: 4.5,
                  stridePhase: u * 16,
                  badgeKey: 'wrong',
                  opacityScale: 0.78,
                },
                {
                  ...src,
                  id: 'script_clone_opt',
                  team: 'user',
                  cloneKind: 'optimal_green',
                  position: { x: pOpt.x, y: 0, z: pOpt.z },
                  speed: 6.4,
                  stridePhase: u * 22,
                  highlightGold: u > 0.65,
                  badgeKey: 'optimal',
                  opacityScale: 0.92,
                },
              );
            }
          }
        }
      }
    }
  }

  // 6. OVERLAY directives (explicit vision cones, blind-spot pocket, momentum arrows)
  let latestOverlay: ScriptCommand | null = null;
  for (const cmd of parsed.commands) {
    if (cmd.kind === 'OVERLAY' && t >= cmd.time && t <= cmd.time + 4.5) {
      latestOverlay = cmd;
    }
  }
  if (latestOverlay) {
    const sx = dims.length / 44;
    const sz = dims.width / 24;
    if (latestOverlay.visionConePlayers === 'off') {
      frame.telemetry.visionCones = [];
    } else if (Array.isArray(latestOverlay.visionConePlayers) && latestOverlay.visionConePlayers.length > 0) {
      frame.telemetry.visionCones = [];
      for (const jersey of latestOverlay.visionConePlayers.slice(0, 2)) {
        const opp = findPlayerByNumber(frame.players, jersey, 'opponent');
        if (opp) {
          frame.telemetry.visionCones.push({
            origin: { x: opp.position.x, z: opp.position.z },
            yaw: opp.yaw,
            fovRad: 1.0,
            range: 6.6 * sx,
            color: 'red',
            opacity: 0.28,
          });
        }
      }
    }

    if (latestOverlay.blindSpot === false) {
      frame.telemetry.blindSpots = [];
    } else if (latestOverlay.blindSpot === true && frame.telemetry.blindSpots.length === 0) {
      const focal = frame.players.find((p) => p.isFocalYou) ?? frame.players[0];
      const cx = focal ? Math.min(dims.length * 0.36, focal.position.x + 5.2 * sx) : 3.5 * sx;
      const cz = focal ? (focal.position.z >= 0 ? -3.8 * sz : 3.8 * sz) : -3.5 * sz;
      frame.telemetry.blindSpots.push({
        center: { x: cx, z: cz },
        radiusX: 3.4 * sx,
        radiusZ: 2.2 * sz,
        yaw: -0.18,
        opacity: 0.72,
        labelKey: 'blindSpot',
      });
    }

    if (latestOverlay.momentum === false) {
      frame.telemetry.momentumVectors = [];
    } else if (latestOverlay.momentum === true && frame.telemetry.momentumVectors.length === 0) {
      const opps = frame.players.filter((p) => p.team === 'opponent').slice(0, 2);
      for (const opp of opps) {
        frame.telemetry.momentumVectors.push({
          origin: { x: opp.position.x, z: opp.position.z },
          velocity: {
            x: Math.abs(opp.velocity.x) > 0.3 ? opp.velocity.x : Math.cos(opp.yaw) * 3.8,
            z: Math.abs(opp.velocity.z) > 0.3 ? opp.velocity.z : Math.sin(opp.yaw) * 3.8,
          },
          color: 'red',
          opacity: 0.9,
        });
      }
    }

    if (latestOverlay.impossibleLane === false) {
      frame.telemetry.impossibleLanes = [];
    } else if (
      latestOverlay.impossibleLane === true &&
      (!frame.telemetry.impossibleLanes || frame.telemetry.impossibleLanes.length === 0)
    ) {
      const p10 = findPlayerByNumber(frame.players, 10, 'user');
      const p9 = findPlayerByNumber(frame.players, 9, 'user');
      const d4 = findPlayerByNumber(frame.players, 4, 'opponent');
      const d5 = findPlayerByNumber(frame.players, 5, 'opponent');
      if (p10 && p9) {
        const gapMid =
          d4 && d5
            ? { x: (d4.position.x + d5.position.x) * 0.5, z: (d4.position.z + d5.position.z) * 0.5 }
            : { x: (p10.position.x + p9.position.x) * 0.5, z: (p10.position.z + p9.position.z) * 0.5 + 1.5 };
        const pts: Vec3[] = [];
        for (let i = 0; i <= 24; i++) {
          const u = i / 24;
          const pt = evaluateCubicBezier(
            { x: p10.position.x, z: p10.position.z },
            { x: gapMid.x - 1.2 * sx, z: gapMid.z + 1.45 * sz },
            { x: gapMid.x + 1.6 * sx, z: gapMid.z - 0.45 * sz },
            { x: p9.position.x, z: p9.position.z },
            u,
          );
          pts.push({ x: pt.x, y: 0.065, z: pt.z });
        }
        frame.telemetry.impossibleLanes = [
          {
            points: pts,
            widthM: 0.36,
            opacity: 0.92,
            pulsePhase: t * 3.8,
          },
        ];
      }
    }
  }

  // 7. SHOT choreography override (when user writes a custom SHOT command, simulate real ballistics + GK!)
  let activeShot: ScriptCommand | null = null;
  for (const cmd of parsed.commands) {
    if (cmd.kind === 'SHOT' && t >= cmd.time - 0.28 && t <= cmd.time + 3.6) {
      activeShot = cmd;
    }
  }
  if (activeShot) {
    const shooter = findPlayerByNumber(frame.players, activeShot.player, 'user');
    const gk = frame.players.find((p) => p.team === 'gk_opponent');
    const isExtremeR2 = activeShot.style === 'r2_curler' || activeShot.curve === 'extreme';
    const strikeFoot: 'left' | 'right' = activeShot.foot ?? (isExtremeR2 ? 'left' : 'right');

    // Apply 3-phase finesse strike pose cleanly across wind-up, exact impact, and follow-through
    if (shooter && t >= activeShot.time - 0.28 && t <= activeShot.time + 0.36) {
      const sp =
        t < activeShot.time
          ? (t - activeShot.time) / 0.28
          : (t - activeShot.time) / 0.36;
      shooter.strike = {
        active: true,
        phase: sp,
        foot: strikeFoot,
        power: isExtremeR2 ? 0.98 : 0.9,
        style: isExtremeR2 ? 'r2_curler' : 'standard',
      };
      shooter.highlightGold = true;
    }

    if (shooter && gk && t >= activeShot.time) {
      const goalX = dims.length / 2;
      const origin: Vec3 = { x: shooter.position.x + 0.35, y: BALL_RADIUS, z: shooter.position.z };
      const dist = Math.max(4.5, goalX - origin.x);
      const speed = activeShot.speed ?? 25;
      const target = activeShot.target ?? 'top_right';

      let vel: Vec3;
      let spinVec: Vec3;
      if (isExtremeR2) {
        const r2Corner: 'top_left' | 'top_right' = target.includes('right') ? 'top_right' : 'top_left';
        const r2 = solveExtremeR2CurlerShot(origin, dims, {
          targetCorner: r2Corner,
          speedMps: speed,
          outsidePostMarginM: 1.2,
        });
        vel = r2.initialVelocity;
        spinVec = r2.spin;
      } else {
        const targetZ = target.includes('left')
          ? -dims.goalWidth * 0.41
          : target.includes('right')
            ? dims.goalWidth * 0.41
            : 0.55;
        const targetY = target.includes('bottom')
          ? 0.42
          : target === 'center'
            ? 1.15
            : dims.goalHeight * 0.78;
        const spinY = activeShot.curve === 'none'
          ? 0
          : (targetZ >= 0 ? -1 : 1) * (activeShot.curve === 'low' ? 22 : 44);
        const flightEst = dist / speed;
        vel = {
          x: speed,
          y: (targetY + 0.5 * 9.81 * flightEst * flightEst) / flightEst,
          z: (targetZ - origin.z) / flightEst + (spinY !== 0 ? (targetZ >= 0 ? -0.95 : 0.95) : 0),
        };
        spinVec = { x: 0, y: spinY, z: 0 };
      }

      const gkOrigin: Vec3 = {
        x: goalX - 0.85,
        y: 0,
        z: isExtremeR2
          ? (target.includes('right') ? -0.35 : 0.35)
          : target === 'center'
            ? 0.1
            : -0.35,
      };
      const intercept = solveGoalkeeperIntercept(
        origin,
        vel,
        spinVec,
        gkOrigin,
        dims,
        isExtremeR2 ? 4.4 : target === 'center' ? 6.0 : 4.9,
      );

      const elapsed = t - activeShot.time;
      let sim = { pos: { ...origin }, vel: { ...vel }, spin: { ...spinVec } };
      const trail: Vec3[] = [{ ...origin }];
      let hitDone = false;
      const steps = Math.min(340, Math.floor(elapsed / 0.01));
      const netBackX = goalX + dims.goalDepth - 0.14;
      const halfNetW = dims.goalWidth / 2 - BALL_RADIUS - 0.04;
      const maxNetH = dims.goalHeight - BALL_RADIUS - 0.04;

      let trailFrozen = false;
      for (let i = 0; i < steps; i++) {
        const ct = (i + 1) * 0.01;
        if (!hitDone && ct >= intercept.ballArrivalTime) {
          hitDone = true;
          if (intercept.outcome === 'save') {
            sim.pos = { x: goalX - 0.55, y: intercept.goalPlaneHit.y, z: intercept.goalPlaneHit.z };
            sim.vel = { ...intercept.deflectionVel };
            sim.spin = { x: 0, y: 0, z: 0 };
          } else if (intercept.outcome === 'woodwork') {
            sim.pos = { ...intercept.goalPlaneHit };
            sim.vel = { ...intercept.deflectionVel };
            sim.spin = { x: 0, y: 0, z: 0 };
          }
        }
        sim = stepAerodynamicShot(sim, 0.01);
        if (hitDone && intercept.outcome === 'goal') {
          if (sim.pos.x > netBackX) {
            sim.pos.x = netBackX;
            sim.vel.x = -Math.abs(sim.vel.x) * 0.12;
            sim.vel.y *= 0.25;
            sim.vel.z *= 0.22;
          }
          sim.pos.z = clamp(sim.pos.z, -halfNetW, halfNetW);
          sim.pos.y = clamp(sim.pos.y, BALL_RADIUS, maxNetH);
          if (isExtremeR2 && !trailFrozen && sim.pos.x >= goalX + 0.52) {
            trail.push({ ...sim.pos });
            trailFrozen = true;
          }
        }
        if (!trailFrozen && i % 2 === 0) trail.push({ ...sim.pos });
      }
      if (!trailFrozen) trail.push({ ...sim.pos });

      frame.ball.position = sim.pos;
      frame.ball.velocity = sim.vel;
      frame.ball.spin = sim.spin;
      frame.ball.inFlight = true;
      frame.ball.auraMode = intercept.outcome === 'save' ? 'red' : 'gold';
      frame.ball.trailPoints = trail;
      shooter.highlightGold = true;

      // Update GK dive & outcome badges (full horizontal stretch missing by ~15 cm on extreme R2 curler)
      const diveStart = activeShot.time + GK_REACTION_DELAY_SEC;
      const diveDur = Math.max(0.32, intercept.gkReachTime - GK_REACTION_DELAY_SEC + 0.18);
      const diveProg = t > diveStart ? clamp((t - diveStart) / diveDur, 0, 1) : 0;
      gk.gkDiveDir = intercept.diveDir;
      gk.gkDiveProgress = diveProg;
      gk.gkIsKBlock = intercept.animation === 'k-block';
      const slideDist = intercept.outcome === 'save'
        ? Math.min(intercept.diveDistance, dims.goalWidth * 0.44)
        : Math.min(Math.max(0.4, intercept.diveDistance - 0.15), dims.goalWidth * 0.40);
      gk.position.z = gkOrigin.z + intercept.diveDir * slideDist * Math.sin(diveProg * Math.PI * 0.5);

      if (trail.length > 2) {
        frame.telemetry.tacticalArcs = [
          { points: trail, color: intercept.outcome === 'save' ? 'red' : 'gold', opacity: 0.94, tapered: true },
        ];
      }

      if (elapsed >= intercept.ballArrivalTime) {
        if (intercept.outcome === 'save') {
          frame.calloutBadge = 'save';
          frame.netRipple = null;
        } else if (intercept.outcome === 'woodwork') {
          const wood: WoodworkEvent = {
            active: true,
            goalSide: 'right',
            impactPoint: intercept.goalPlaneHit,
            vibrationTime: elapsed - intercept.ballArrivalTime,
            strength: 1.0,
          };
          frame.woodwork = wood;
          frame.calloutBadge = 'post';
        } else {
          const sinceNet = elapsed - (intercept.ballArrivalTime + 0.04);
          if (sinceNet >= 0 && sinceNet <= 2.6) {
            const ripple: NetRippleEvent = {
              active: true,
              goalSide: 'right',
              impactLocal: {
                x: 0,
                y: clamp(intercept.goalPlaneHit.y, 0.2, dims.goalHeight - 0.15),
                z: clamp(intercept.goalPlaneHit.z, -dims.goalWidth * 0.46, dims.goalWidth * 0.46),
              },
              strength: isExtremeR2 ? 1.0 : 0.95,
              timeSinceImpact: sinceNet,
            };
            frame.netRipple = ripple;
            frame.calloutBadge = 'goal';
          }
        }
      }
    }
  }

  // 8. Scripted CAMERA Keyframes (CAM FPV, XRAY, SIDE, CLOSEUP, ORBIT)
  const camCmds = parsed.commands.filter((c) => c.kind.startsWith('CAM_'));
  let activeCam: ScriptCommand | null = null;
  for (const c of camCmds) {
    if (t >= c.time) activeCam = c;
  }

  if (activeCam) {
    const scale = dims.length / 44;
    const elapsed = Math.max(0, t - activeCam.time);
    const dur = Math.max(0.2, activeCam.duration ?? 0.9);
    const easeU = cubicEaseInOut(elapsed / dur);
    const beat: CameraBeat = {
      ...frame.autoCamera,
      transitionDurationSec: dur,
    };

    if (activeCam.kind === 'CAM_FPV') {
      const p = findPlayerByNumber(frame.players, activeCam.player, 'user');
      beat.mode = 'fpv';
      beat.focalPlayerId = p?.id ?? frame.autoCamera.focalPlayerId;
      beat.customFovDeg = activeCam.fov ?? 70;
      beat.customPos = undefined;
      beat.customLookAt = undefined;
      beat.orbit = undefined;
      if (activeCam.scan === 'right' || activeCam.scan === 'left') {
        const sign = activeCam.scan === 'right' ? 1 : -1;
        const scanU = elapsed >= 0.9 && elapsed <= 1.65 ? Math.sin(((elapsed - 0.9) / 0.75) * Math.PI) : 0;
        beat.fpvShoulderScanOffset = sign * scanU * ((55 * Math.PI) / 180);
      } else {
        beat.fpvShoulderScanOffset = 0;
      }
    } else if (activeCam.kind === 'CAM_XRAY') {
      const focal = frame.players.find((p) => p.id === frame.autoCamera.focalPlayerId) ?? frame.players[0];
      const fx = focal?.position.x ?? 0;
      const fz = focal?.position.z ?? 0;
      const h = (activeCam.height ?? 26) * scale;
      beat.mode = 'xray';
      beat.craneProgress = easeU;
      beat.customPos = { x: fx - 4.2 * scale, y: h, z: fz };
      beat.customLookAt = { x: fx + 2.8 * scale, y: 0, z: fz };
      beat.customFovDeg = 52;
      beat.orbit = undefined;
    } else if (activeCam.kind === 'CAM_SIDE') {
      const targetNum = Number(activeCam.target);
      const targetP = activeCam.target === 'ball'
        ? null
        : findPlayerByNumber(frame.players, Number.isFinite(targetNum) ? targetNum : undefined, 'user');
      const anchor = targetP ? targetP.position : frame.ball.position;
      const zoom = activeCam.zoom ?? 1.0;
      const distScale = scale / clamp(zoom, 0.5, 2.2);
      const elevRad = (clamp(activeCam.angle ?? 35, 12, 70) * Math.PI) / 180;
      const radius = 16.5 * distScale;
      beat.mode = 'broadcast';
      beat.focalPlayerId = targetP?.id ?? frame.autoCamera.focalPlayerId;
      beat.customPos = {
        x: anchor.x - Math.cos(elevRad) * radius * 0.45,
        y: Math.sin(elevRad) * radius,
        z: anchor.z + Math.cos(elevRad) * radius * 0.95,
      };
      beat.customLookAt = { x: anchor.x + 2.6 * scale, y: 0.95, z: anchor.z * 0.55 };
      beat.customFovDeg = 50;
      beat.orbit = undefined;
    } else if (activeCam.kind === 'CAM_CLOSEUP') {
      const isBall = activeCam.target === 'ball';
      const targetNum = Number(activeCam.target);
      const targetP = isBall
        ? null
        : findPlayerByNumber(frame.players, Number.isFinite(targetNum) ? targetNum : undefined, 'user');
      const anchor = isBall || !targetP ? frame.ball.position : targetP.position;
      const off = activeCam.offset ?? { x: -2.6, y: 1.5, z: 4.2 };
      beat.mode = 'closeup';
      beat.focalPlayerId = targetP?.id ?? frame.autoCamera.focalPlayerId;
      beat.customPos = { x: anchor.x + off.x, y: Math.max(0.5, anchor.y + off.y), z: anchor.z + off.z };
      beat.customLookAt = { x: anchor.x + 0.5, y: isBall ? Math.max(0.25, anchor.y) : 1.0, z: anchor.z };
      beat.customFovDeg = 46;
      beat.orbit = undefined;
    } else if (activeCam.kind === 'CAM_ORBIT') {
      const isBall = activeCam.target === 'ball';
      const targetNum = Number(activeCam.target);
      const targetP = isBall
        ? null
        : findPlayerByNumber(frame.players, Number.isFinite(targetNum) ? targetNum : undefined, 'user');
      beat.mode = 'broadcast';
      beat.focalPlayerId = targetP?.id ?? frame.autoCamera.focalPlayerId;
      beat.customPos = undefined;
      beat.customLookAt = undefined;
      beat.chase = undefined;
      beat.orbit = {
        targetPlayerId: isBall ? 'ball' : (targetP?.id ?? frame.autoCamera.focalPlayerId),
        degrees: activeCam.degrees ?? 45,
        progress: easeU,
        radius: 9.2 * scale,
        height: 4.2 * scale,
      };
    } else if (activeCam.kind === 'CAM_CHASE') {
      const behindP = findPlayerByNumber(frame.players, activeCam.behindPlayer ?? 10, 'user');
      const off = activeCam.offset ?? { x: 1.6, y: 1.55, z: -3.2 };
      const goalX = dims.length / 2;
      const pPos = behindP?.position ?? { x: goalX - 11.5, y: 0, z: 1.8 };
      const bPos = frame.ball.position;
      // Forward unit vector from shooter toward far top-left goal corner
      const targetGoalZ = -dims.goalWidth * 0.36;
      const dirX = goalX - pPos.x;
      const dirZ = targetGoalZ - pPos.z;
      const dirLen = Math.max(0.01, Math.hypot(dirX, dirZ));
      const fwdX = dirX / dirLen;
      const fwdZ = dirZ / dirLen;
      // Left-shoulder perpendicular vector (-fwdZ, fwdX)
      const sideX = -fwdZ;
      const sideZ = fwdX;

      // Start position cleanly behind #10's left shoulder at strike impact (offset.z < 0 = behind)
      const startPos: Vec3 = {
        x: pPos.x + fwdX * off.z + sideX * off.x,
        y: Math.max(0.65, off.y),
        z: pPos.z + fwdZ * off.z + sideZ * off.x,
      };
      // Smoothly glide forward tracking the bending star-panel ball toward top-left 90!
      const glideU = cubicEaseInOut(clamp(elapsed / dur, 0, 1));
      const followPos: Vec3 = {
        x: Math.min(goalX - 4.4, bPos.x - fwdX * 4.6 + sideX * (off.x * 0.55)),
        y: Math.max(1.25, bPos.y + 0.65),
        z: bPos.z - fwdZ * 4.6 + sideZ * (off.x * 0.55),
      };
      const camX = startPos.x + (followPos.x - startPos.x) * glideU;
      const camY = startPos.y + (followPos.y - startPos.y) * glideU;
      const camZ = startPos.z + (followPos.z - startPos.z) * glideU;

      beat.mode = 'closeup';
      beat.focalPlayerId = behindP?.id ?? frame.autoCamera.focalPlayerId;
      beat.orbit = undefined;
      beat.chase = {
        target: activeCam.target ?? 'ball',
        behindPlayerId: behindP?.id ?? frame.autoCamera.focalPlayerId,
        offset: off,
        progress: glideU,
      };
      beat.customPos = { x: camX, y: camY, z: camZ };
      beat.customLookAt = {
        x: bPos.x * 0.65 + goalX * 0.35,
        y: Math.max(0.55, bPos.y * 0.72 + (dims.goalHeight * 0.74) * 0.28),
        z: bPos.z * 0.65 + (-dims.goalWidth * 0.38) * 0.35,
      };
      beat.customFovDeg = 48;
    }

    frame.autoCamera = beat;
  }

  return frame;
}

export const QUICK_INSERT_SNIPPETS: Record<string, (tSec: number) => string> = {
  fpv: (t) => `${t.toFixed(1)}s | CAM FPV player=10 fov=70 scan=right`,
  freeze: (t) => `${t.toFixed(1)}s | FREEZE duration=1.5s`,
  xray: (t) => `${t.toFixed(1)}s | CAM XRAY angle=85 height=26 duration=1.1s`,
  orbit: (t) => `${t.toFixed(1)}s | CAM ORBIT target=10 degrees=45 duration=1.5s`,
  slowmo: (t) => `${t.toFixed(1)}s | SPEED 0.25x`,
  split: (t) => `${t.toFixed(1)}s | SPLIT_MULTIVERSE player=10`,
  shot: (t) => `${t.toFixed(1)}s | SHOT player=10 target=top_right speed=26 curve=high`,
};
