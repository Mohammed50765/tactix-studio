import { SAFE_ZONES } from '../schema/defaults';

export interface Camera3D {
  rotateXDeg: number;
  rotateZDeg: number;
  fov: number;
  zoom: number;
  pivotX: number;
  pivotY: number;
  panX: number;
  panY: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
  depth: number;
}

export const DEFAULT_CAMERA_2D: Camera3D = {
  rotateXDeg: 0,
  rotateZDeg: 0,
  fov: 1350,
  zoom: 1,
  pivotX: SAFE_ZONES.pitchLeft + SAFE_ZONES.pitchWidth * 0.5,
  pivotY: SAFE_ZONES.pitchTop + SAFE_ZONES.pitchHeight * 0.5,
  panX: 0,
  panY: 0,
};

const DEG2RAD = Math.PI / 180;

/**
 * Lightweight deterministic 3D perspective projection (zero Three.js).
 * At rotateX === 0 && rotateZ === 0 && zoom === 1 && z === 0 && pan === 0,
 * returns exact 2D pixel coordinates (x, y) with scale === 1.
 */
export function project3D(
  x: number,
  y: number,
  z: number,
  camera: Camera3D
): ProjectedPoint {
  if (
    camera.rotateXDeg === 0 &&
    camera.rotateZDeg === 0 &&
    z === 0 &&
    camera.zoom === 1 &&
    camera.panX === 0 &&
    camera.panY === 0
  ) {
    return { x, y, scale: 1, depth: 0 };
  }

  const dx = x - camera.pivotX;
  const dy = y - camera.pivotY;

  // 1. Rotate around Z axis (yaw orbit on the pitch plane)
  const radZ = camera.rotateZDeg * DEG2RAD;
  const cosZ = Math.cos(radZ);
  const sinZ = Math.sin(radZ);
  const xz = dx * cosZ - dy * sinZ;
  const yz = dx * sinZ + dy * cosZ;

  // 2. Rotate around X axis (tilt-back toward stadium view)
  // Positive z rises UP off the pitch toward the camera.
  const radX = camera.rotateXDeg * DEG2RAD;
  const cosX = Math.cos(radX);
  const sinX = Math.sin(radX);

  const rx = xz;
  const ry = yz * cosX - z * sinX;
  const rz = yz * sinX + z * cosX;

  // Camera sits at z = +fov looking toward origin; points further back have negative rz
  // Note: when pitch tilts back (top y < pivotY -> yz < 0 -> rz < 0 -> further away -> smaller scale!)
  const safeFov = Math.max(300, camera.fov);
  const denom = Math.max(120, safeFov - rz);
  const persp = (safeFov / denom) * camera.zoom;

  return {
    x: camera.pivotX + camera.panX + rx * persp,
    y: camera.pivotY + camera.panY + ry * persp,
    scale: persp,
    depth: rz,
  };
}

/**
 * Compute camera state during the 3D Intro Sequence (0 -> durationMs).
 * Phase 1 (0..900ms): Tilt-Back 0 -> 58deg, scale 0.72 -> 1.08
 * Phase 2 (900..2150ms): Yaw Orbit rotateZ 0 -> -14deg
 * Phase 3 (last 750ms): Return to 2D rotateX 58 -> 0, rotateZ -14 -> 0, scale 1.08 -> 1.0
 */
export function computeIntroCamera(
  localTimeMs: number,
  sceneDurationMs: number,
  easeTilt: (t: number) => number,
  easeYaw: (t: number) => number,
  easeReturn: (t: number) => number
): { camera: Camera3D; extrusionFactor: number; floodlightAlpha: number } {
  const tiltDur = Math.min(900, sceneDurationMs * 0.28);
  const returnDur = Math.min(750, sceneDurationMs * 0.24);
  const returnStart = Math.max(tiltDur + 200, sceneDurationMs - returnDur);
  const yawDur = Math.max(300, Math.min(1250, returnStart - tiltDur));

  let rotateXDeg = 0;
  let rotateZDeg = 0;
  let zoom = 1;
  let extrusionFactor = 0;
  let floodlightAlpha = 0;

  if (localTimeMs < tiltDur) {
    const p = easeTilt(localTimeMs / Math.max(1, tiltDur));
    rotateXDeg = 58 * p;
    zoom = 0.72 + (1.08 - 0.72) * p;
    extrusionFactor = p;
    floodlightAlpha = p;
  } else if (localTimeMs < returnStart) {
    const yawT = Math.min(1, (localTimeMs - tiltDur) / yawDur);
    const p = easeYaw(yawT);
    rotateXDeg = 58;
    rotateZDeg = -14 * p;
    zoom = 1.08;
    extrusionFactor = 1;
    floodlightAlpha = 1;
  } else {
    const retT = Math.min(1, (localTimeMs - returnStart) / Math.max(1, returnDur));
    const p = easeReturn(retT);
    rotateXDeg = 58 * (1 - p);
    rotateZDeg = -14 * (1 - p);
    zoom = 1.08 + (1.0 - 1.08) * p;
    extrusionFactor = 1 - p;
    floodlightAlpha = 1 - p;
  }

  return {
    camera: {
      ...DEFAULT_CAMERA_2D,
      rotateXDeg,
      rotateZDeg,
      zoom,
    },
    extrusionFactor,
    floodlightAlpha,
  };
}
