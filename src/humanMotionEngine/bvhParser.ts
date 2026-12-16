/**
 * Pure TypeScript BVH (Biovision Hierarchy) optical motion capture parser.
 * Zero WebGL/Babylon dependencies so it runs deterministically in Node unit tests
 * as well as the browser runtime for CMU Graphics Lab BVH clips.
 */

export type BvhChannelType =
  | 'Xposition'
  | 'Yposition'
  | 'Zposition'
  | 'Xrotation'
  | 'Yrotation'
  | 'Zrotation';

export interface BvhJointNode {
  name: string;
  parentIndex: number;
  offset: [number, number, number];
  channels: BvhChannelType[];
  channelOffset: number;
  isEndSite: boolean;
}

export interface ParsedBvhClip {
  joints: BvhJointNode[];
  frameCount: number;
  frameTimeSec: number;
  fps: number;
  durationSec: number;
  frames: number[][];
}

export interface QuatXYZW {
  x: number;
  y: number;
  z: number;
  w: number;
}

export function multiplyQuat(a: QuatXYZW, b: QuatXYZW): QuatXYZW {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

export function axisAngleQuat(axis: 'X' | 'Y' | 'Z', angleDeg: number): QuatXYZW {
  const half = ((angleDeg * Math.PI) / 180) * 0.5;
  const s = Math.sin(half);
  const c = Math.cos(half);
  if (axis === 'X') return { x: s, y: 0, z: 0, w: c };
  if (axis === 'Y') return { x: 0, y: s, z: 0, w: c };
  return { x: 0, y: 0, z: s, w: c };
}

export function normalizeQuat(q: QuatXYZW): QuatXYZW {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len < 1e-8) return { x: 0, y: 0, z: 0, w: 1 };
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

/**
 * Evaluates BVH Euler rotation channels in exact intrinsic order (e.g. Zrotation Yrotation Xrotation),
 * converting right-handed BVH Y-up rotations cleanly to Babylon.js left-handed Y-up space.
 */
export function bvhEulerChannelsToBabylonQuat(
  channels: BvhChannelType[],
  values: number[],
  channelOffset: number,
  convertRightToLeftHanded = true
): QuatXYZW {
  let q: QuatXYZW = { x: 0, y: 0, z: 0, w: 1 };
  for (let i = 0; i < channels.length; i++) {
    const ch = channels[i];
    const deg = values[channelOffset + i] ?? 0;
    if (ch === 'Xrotation') {
      q = multiplyQuat(q, axisAngleQuat('X', deg));
    } else if (ch === 'Yrotation') {
      q = multiplyQuat(q, axisAngleQuat('Y', deg));
    } else if (ch === 'Zrotation') {
      q = multiplyQuat(q, axisAngleQuat('Z', deg));
    }
  }
  const nq = normalizeQuat(q);
  if (!convertRightToLeftHanded) {
    return nq;
  }
  // Right-handed (+Z forward) -> Babylon left-handed (+Z forward with mirrored X handedness):
  // Negate X/Y/Z cleanly to match glTF/Mixamo left-handed bone basis (mirror X -> invert Y & Z)
  return normalizeQuat({
    x: nq.x,
    y: -nq.y,
    z: -nq.z,
    w: nq.w,
  });
}

/**
 * Parses an ASCII BVH file into structured skeleton joints and motion frames.
 */
export function parseBvhText(bvhText: string): ParsedBvhClip {
  const lines = bvhText.split(/\r?\n/);
  const joints: BvhJointNode[] = [];
  const stack: number[] = [];
  let channelOffset = 0;
  let motionIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? '').trim();
    if (!line) continue;
    if (line === 'MOTION') {
      motionIdx = i;
      break;
    }

    const rootMatch = line.match(/^(ROOT|JOINT)\s+(\S+)/);
    if (rootMatch) {
      const name = rootMatch[2] ?? 'Unknown';
      const parentIndex = stack.length > 0 ? stack[stack.length - 1]! : -1;
      const idx = joints.length;
      joints.push({
        name,
        parentIndex,
        offset: [0, 0, 0],
        channels: [],
        channelOffset,
        isEndSite: false,
      });
      stack.push(idx);
      continue;
    }

    if (line.startsWith('End Site')) {
      const parentIndex = stack.length > 0 ? stack[stack.length - 1]! : -1;
      const idx = joints.length;
      joints.push({
        name: `${joints[parentIndex]?.name ?? 'Bone'}_End`,
        parentIndex,
        offset: [0, 0, 0],
        channels: [],
        channelOffset,
        isEndSite: true,
      });
      stack.push(idx);
      continue;
    }

    if (line.startsWith('OFFSET')) {
      const parts = line.split(/\s+/);
      const currentIdx = stack[stack.length - 1];
      if (currentIdx !== undefined && joints[currentIdx]) {
        joints[currentIdx]!.offset = [
          Number(parts[1] ?? 0),
          Number(parts[2] ?? 0),
          Number(parts[3] ?? 0),
        ];
      }
      continue;
    }

    if (line.startsWith('CHANNELS')) {
      const parts = line.split(/\s+/);
      const count = Number(parts[1] ?? 0);
      const chans = parts.slice(2, 2 + count) as BvhChannelType[];
      const currentIdx = stack[stack.length - 1];
      if (currentIdx !== undefined && joints[currentIdx]) {
        joints[currentIdx]!.channels = chans;
        joints[currentIdx]!.channelOffset = channelOffset;
      }
      channelOffset += chans.length;
      continue;
    }

    if (line === '}') {
      stack.pop();
    }
  }

  if (motionIdx < 0) {
    throw new Error('Invalid BVH: missing MOTION section.');
  }

  let declaredFrames = 0;
  let frameTimeSec = 1 / 30;
  let dataStartIdx = motionIdx + 1;

  for (let i = motionIdx + 1; i < Math.min(lines.length, motionIdx + 6); i++) {
    const l = (lines[i] ?? '').trim();
    if (l.startsWith('Frames:')) {
      declaredFrames = Number(l.split(':')[1]?.trim() ?? 0);
      dataStartIdx = i + 1;
    } else if (l.startsWith('Frame Time:')) {
      frameTimeSec = Math.max(0.001, Number(l.split(':')[1]?.trim() ?? 1 / 30));
      dataStartIdx = i + 1;
    }
  }

  const frames: number[][] = [];
  for (let i = dataStartIdx; i < lines.length; i++) {
    const l = (lines[i] ?? '').trim();
    if (!l) continue;
    const nums = l.split(/\s+/).map(Number);
    if (nums.length >= channelOffset) {
      frames.push(nums);
    }
  }

  const frameCount = frames.length > 0 ? frames.length : declaredFrames;
  const fps = Math.round(1 / frameTimeSec);
  const durationSec = Number((Math.max(1, frameCount - 1) * frameTimeSec).toFixed(3));

  return {
    joints,
    frameCount,
    frameTimeSec,
    fps,
    durationSec,
    frames,
  };
}
