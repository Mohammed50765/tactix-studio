import { HumanLocomotionState } from './types';

export interface Vec3Sample {
  frame: number;
  x: number;
  y: number;
  z: number;
}

export interface BoneMappingResult {
  map: Map<string, string>;
  mappedPairs: Array<{ source: string; target: string; canonical: string }>;
  unmappedSource: string[];
}

export interface RootMotionAnalysisResult {
  hasHorizontalRootMotion: boolean;
  horizontalDisplacementM: number;
  verticalRangeM: number;
  adjustedKeys: Vec3Sample[];
}

const CANONICAL_BONE_ALIASES: Record<string, string> = {
  // Core torso & head
  hips: 'Hips',
  pelvis: 'Hips',
  defhips: 'Hips',
  lowerback: 'Spine',
  spine: 'Spine',
  defspine: 'Spine',
  defspine001: 'Spine',
  spine1: 'Spine1',
  chest: 'Spine1',
  defspine002: 'Spine1',
  spine2: 'Spine2',
  upperchest: 'Spine2',
  defspine003: 'Spine2',
  neck: 'Neck',
  neck1: 'Neck',
  defneck: 'Neck',
  head: 'Head',
  defhead: 'Head',

  // Left arm
  leftshoulder: 'LeftShoulder',
  shoulderl: 'LeftShoulder',
  defshoulderl: 'LeftShoulder',
  claviclel: 'LeftShoulder',
  leftarm: 'LeftArm',
  leftupperarm: 'LeftArm',
  upperarml: 'LeftArm',
  defupperarml: 'LeftArm',
  leftforearm: 'LeftForeArm',
  leftlowerarm: 'LeftForeArm',
  forearml: 'LeftForeArm',
  defforearml: 'LeftForeArm',
  lefthand: 'LeftHand',
  handl: 'LeftHand',
  defhandl: 'LeftHand',

  // Right arm
  rightshoulder: 'RightShoulder',
  shoulderr: 'RightShoulder',
  defshoulderr: 'RightShoulder',
  clavicler: 'RightShoulder',
  rightarm: 'RightArm',
  rightupperarm: 'RightArm',
  upperarmr: 'RightArm',
  defupperarmr: 'RightArm',
  rightforearm: 'RightForeArm',
  rightlowerarm: 'RightForeArm',
  forearmr: 'RightForeArm',
  defforearmr: 'RightForeArm',
  righthand: 'RightHand',
  handr: 'RightHand',
  defhandr: 'RightHand',

  // Left leg
  leftupleg: 'LeftUpLeg',
  leftthigh: 'LeftUpLeg',
  thighl: 'LeftUpLeg',
  defthighl: 'LeftUpLeg',
  leftleg: 'LeftLeg',
  leftshin: 'LeftLeg',
  leftlowerleg: 'LeftLeg',
  shinl: 'LeftLeg',
  defshinl: 'LeftLeg',
  leftfoot: 'LeftFoot',
  footl: 'LeftFoot',
  deffootl: 'LeftFoot',
  lefttoebase: 'LeftToeBase',
  lefttoe: 'LeftToeBase',
  toel: 'LeftToeBase',
  deftoel: 'LeftToeBase',

  // Right leg
  rightupleg: 'RightUpLeg',
  rightthigh: 'RightUpLeg',
  thighr: 'RightUpLeg',
  defthighr: 'RightUpLeg',
  rightleg: 'RightLeg',
  rightshin: 'RightLeg',
  rightlowerleg: 'RightLeg',
  shinr: 'RightLeg',
  defshinr: 'RightLeg',
  rightfoot: 'RightFoot',
  footr: 'RightFoot',
  deffootr: 'RightFoot',
  righttoebase: 'RightToeBase',
  righttoe: 'RightToeBase',
  toer: 'RightToeBase',
  deftoer: 'RightToeBase',
};

function mapFingerToken(normalized: string): string | null {
  const isLeft =
    normalized.startsWith('left') ||
    normalized.includes('handl') ||
    normalized.endsWith('l');
  const isRight =
    normalized.startsWith('right') ||
    normalized.includes('handr') ||
    normalized.endsWith('r');
  if (!isLeft && !isRight) return null;
  const sidePrefix = isLeft ? 'Left' : 'Right';

  const digits = normalized.match(/0?([1234])/);
  const seg = digits ? Number(digits[1]) : 1;
  if (normalized.includes('thumb')) return `${sidePrefix}HandThumb${seg}`;
  if (normalized.includes('index')) return `${sidePrefix}HandIndex${seg}`;
  if (normalized.includes('middle')) return `${sidePrefix}HandMiddle${seg}`;
  if (normalized.includes('ring')) return `${sidePrefix}HandRing${seg}`;
  if (normalized.includes('pinky') || normalized.includes('little')) {
    return `${sidePrefix}HandPinky${seg}`;
  }
  return null;
}

/**
 * Normalizes Mixamo, Quaternius/Godot Rigify (`DEF-*`), Unity, VRM, or procedural bone names
 * into a canonical humanoid bone key so cross-rig retargeting works reliably.
 */
export function canonicalizeHumanoidBoneName(rawName: string): string | null {
  const cleaned = rawName
    .trim()
    .replace(/^mixamorig\d*:/i, '')
    .replace(/^armature_?/i, '')
    .replace(/^joint_?/i, '')
    .toLowerCase();

  if (cleaned === 'root' || cleaned === '__root__' || cleaned === 'armature') {
    return null;
  }

  const compact = cleaned.replace(/[^a-z0-9]/g, '');
  if (CANONICAL_BONE_ALIASES[compact]) {
    return CANONICAL_BONE_ALIASES[compact];
  }

  const finger = mapFingerToken(compact);
  if (finger) return finger;

  return null;
}

/**
 * Builds a Babylon `AnimatorAvatar` `mapNodeNames` Map from source transform nodes
 * onto target skeleton bone/node names.
 */
export function buildHumanoidBoneMapping(
  sourceNodeNames: string[],
  targetBoneNames: string[]
): BoneMappingResult {
  const targetByCanonical = new Map<string, string>();
  const targetByExactLower = new Map<string, string>();

  for (const tName of targetBoneNames) {
    targetByExactLower.set(tName.toLowerCase(), tName);
    const canonical = canonicalizeHumanoidBoneName(tName);
    if (canonical && !targetByCanonical.has(canonical)) {
      targetByCanonical.set(canonical, tName);
    }
  }

  const map = new Map<string, string>();
  const mappedPairs: Array<{ source: string; target: string; canonical: string }> = [];
  const unmappedSource: string[] = [];
  const usedTargets = new Set<string>();

  for (const sName of sourceNodeNames) {
    const canonical = canonicalizeHumanoidBoneName(sName);
    let targetMatch: string | undefined;

    if (canonical) {
      targetMatch = targetByCanonical.get(canonical);
    }
    if (!targetMatch) {
      targetMatch = targetByExactLower.get(sName.toLowerCase());
    }

    if (targetMatch && !usedTargets.has(targetMatch)) {
      map.set(sName, targetMatch);
      usedTargets.add(targetMatch);
      mappedPairs.push({
        source: sName,
        target: targetMatch,
        canonical: canonical ?? targetMatch,
      });
    } else {
      unmappedSource.push(sName);
    }
  }

  return { map, mappedPairs, unmappedSource };
}

/**
 * Analyzes root/hips translation keys and strips progressive horizontal root-motion travel
 * when excursion exceeds `thresholdMeters`, preserving vertical `Y` pelvis bob so MovementController
 * remains the sole world-space translation authority without double displacement.
 */
export function analyzeAndStripHorizontalRootMotion(
  keys: Vec3Sample[],
  worldScaleFactor = 1,
  thresholdMeters = 0.16
): RootMotionAnalysisResult {
  if (keys.length === 0) {
    return {
      hasHorizontalRootMotion: false,
      horizontalDisplacementM: 0,
      verticalRangeM: 0,
      adjustedKeys: [],
    };
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const k of keys) {
    if (k.x < minX) minX = k.x;
    if (k.x > maxX) maxX = k.x;
    if (k.y < minY) minY = k.y;
    if (k.y > maxY) maxY = k.y;
    if (k.z < minZ) minZ = k.z;
    if (k.z > maxZ) maxZ = k.z;
  }

  const dx = (maxX - minX) * worldScaleFactor;
  const dz = (maxZ - minZ) * worldScaleFactor;
  const dy = (maxY - minY) * worldScaleFactor;
  const horizontalDisplacementM = Number(Math.hypot(dx, dz).toFixed(3));
  const verticalRangeM = Number(dy.toFixed(3));
  const hasHorizontalRootMotion = horizontalDisplacementM > thresholdMeters;

  if (!hasHorizontalRootMotion) {
    return {
      hasHorizontalRootMotion: false,
      horizontalDisplacementM,
      verticalRangeM,
      adjustedKeys: keys.map((k) => ({ ...k })),
    };
  }

  const firstKey = keys[0];
  if (!firstKey) {
    return {
      hasHorizontalRootMotion: false,
      horizontalDisplacementM,
      verticalRangeM,
      adjustedKeys: [],
    };
  }
  const anchorX = firstKey.x;
  const anchorZ = firstKey.z;
  const adjustedKeys = keys.map((k) => ({
    frame: k.frame,
    x: anchorX,
    y: k.y,
    z: anchorZ,
  }));

  return {
    hasHorizontalRootMotion: true,
    horizontalDisplacementM,
    verticalRangeM,
    adjustedKeys,
  };
}

/**
 * Computes playback cadence speed multiplier matching ground velocity to clip reference gait speed.
 */
export function computeCadenceSpeedRatio(
  currentSpeedMps: number,
  referenceSpeedMps: number,
  state: HumanLocomotionState | 'custom'
): number {
  if (
    referenceSpeedMps <= 0.25 ||
    state === 'idle' ||
    state === 'brake' ||
    state === 'kick' ||
    state === 'receive' ||
    state === 'custom'
  ) {
    return 1.0;
  }
  const raw = currentSpeedMps / referenceSpeedMps;
  return Number(Math.max(0.72, Math.min(1.48, raw)).toFixed(3));
}
