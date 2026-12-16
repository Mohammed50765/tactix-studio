import { AnimationCategory, HumanLocomotionState } from './types';

export interface GlbHeaderValidationResult {
  valid: boolean;
  format: 'glb' | 'gltf' | 'unknown';
  version?: number;
  reason?: string;
}

/**
 * Pure validation helper for uploaded .glb / .gltf files (usable in Node tests without WebGL).
 */
export function validateGlbFileHeader(
  bytes: Uint8Array,
  filename: string
): GlbHeaderValidationResult {
  const lower = filename.trim().toLowerCase();
  if (!bytes || bytes.byteLength === 0) {
    return { valid: false, format: 'unknown', reason: 'Empty file uploaded.' };
  }

  if (lower.endsWith('.glb')) {
    if (bytes.byteLength < 12) {
      return { valid: false, format: 'glb', reason: 'GLB header is truncated (< 12 bytes).' };
    }
    const magic =
      (bytes[0] ?? 0) |
      ((bytes[1] ?? 0) << 8) |
      ((bytes[2] ?? 0) << 16) |
      ((bytes[3] ?? 0) << 24);
    if (magic !== 0x46546c67) {
      return {
        valid: false,
        format: 'glb',
        reason: 'Invalid GLB magic bytes (expected "glTF").',
      };
    }
    const version =
      ((bytes[4] ?? 0) |
        ((bytes[5] ?? 0) << 8) |
        ((bytes[6] ?? 0) << 16) |
        ((bytes[7] ?? 0) << 24)) >>>
      0;
    if (version !== 2 && version !== 1) {
      return {
        valid: false,
        format: 'glb',
        version,
        reason: `Unsupported glTF binary version (${version}).`,
      };
    }
    return { valid: true, format: 'glb', version };
  }

  if (lower.endsWith('.gltf')) {
    try {
      const text = new TextDecoder('utf-8').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
      const trimmed = text.trim();
      if (!trimmed.startsWith('{')) {
        return { valid: false, format: 'gltf', reason: 'glTF file must be valid JSON.' };
      }
      if (!trimmed.includes('"asset"') && !trimmed.includes('"scenes"') && !trimmed.includes('"nodes"')) {
        return {
          valid: false,
          format: 'gltf',
          reason: 'JSON file does not contain glTF scene/asset descriptors.',
        };
      }
      return { valid: true, format: 'gltf', version: 2 };
    } catch {
      return { valid: false, format: 'gltf', reason: 'Unable to decode UTF-8 glTF JSON.' };
    }
  }

  return {
    valid: false,
    format: 'unknown',
    reason: 'Unsupported file extension. Upload a .glb or .gltf character file.',
  };
}

/**
 * Classifies arbitrary skeletal clip names (CMU BVH, Quaternius UAL, Mixamo, ReadyPlayerMe, Blender, MAYDAN)
 * into football locomotion states so imported & retargeted characters animate automatically.
 */
export function classifyAnimationClipName(name: string): HumanLocomotionState | 'custom' {
  const n = name.trim().toLowerCase();
  if (/sprint|fast_run|run_fast|dash/.test(n)) return 'sprint';
  if (/turn_left|left_turn|pivot_l/.test(n)) return 'turn_left';
  if (/turn_right|right_turn|pivot_r/.test(n)) return 'turn_right';
  if (/strafe_l|left_strafe|shuffle_l|sideways_l/.test(n)) return 'strafe_left';
  if (/strafe_r|right_strafe|shuffle_r|sideways_r|shuffle_right/.test(n)) return 'strafe_right';
  if (/backward|backpedal|walk_back/.test(n)) return 'backward';
  if (/soccer_pass|inside_pass|pass_kick/.test(n)) return 'pass';
  if (/kick|shoot|strike|pass|volley/.test(n)) return 'kick';
  if (/receive|trap|first_touch|control|touch/.test(n)) return 'receive';
  if (/shield|protect/.test(n)) return 'shield';
  if (/jump_land|landing|recover/.test(n)) return 'jump_land';
  if (/brake|decel|stop|run_to_stop|crouch_idle/.test(n)) return 'brake';
  if (/jockey|press|defend|strafe|shuffle|sideways|crouch_fwd/.test(n)) return 'jockey';
  if (/walk/.test(n)) return 'walk';
  if (/jog|run|locomotion|dribble/.test(n)) return 'jog';
  if (/idle|stand|breath|ready/.test(n)) return 'idle';
  return 'custom';
}

export function classifyAnimationCategory(
  state: HumanLocomotionState | 'custom',
  clipName: string
): AnimationCategory {
  const n = clipName.toLowerCase();
  if (
    state === 'kick' ||
    state === 'pass' ||
    state === 'receive' ||
    state === 'shield' ||
    /dribble|shield|shoot|push/.test(n)
  ) {
    return 'football-attack';
  }
  if (
    state === 'jockey' ||
    state === 'strafe_left' ||
    state === 'strafe_right' ||
    state === 'backward' ||
    /tackle|press|shuffle|defend|block/.test(n)
  ) {
    return 'football-defense';
  }
  if (state === 'jump_land' || /land|roll|recover|balance/.test(n)) {
    return 'recovery';
  }
  return 'locomotion';
}

export function getReferenceSpeedForState(state: HumanLocomotionState | 'custom'): number {
  switch (state) {
    case 'walk':
      return 1.5;
    case 'shield':
      return 1.35;
    case 'backward':
      return 1.85;
    case 'jog':
      return 3.65;
    case 'sprint':
      return 7.1;
    case 'jockey':
    case 'strafe_left':
    case 'strafe_right':
      return 2.65;
    case 'turn_left':
    case 'turn_right':
      return 1.55;
    default:
      return 0;
  }
}
