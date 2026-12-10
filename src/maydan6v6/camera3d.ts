export interface Camera3D {
  /** Camera elevation angle above turf plane in degrees (90 = pure top-down, 38 = low broadcast tilt) */
  pitchDeg: number;
  /** Horizontal orbit angle around pitch center in degrees */
  yawDeg: number;
  /** Perspective zoom factor (1.0 = full pitch framed cleanly) */
  zoom: number;
  /** Normalized turf focus X (0..1, 0.5 = pitch center) */
  panX: number;
  /** Normalized turf focus Y (0..1, 0.5 = pitch center) */
  panY: number;
  /** Optional transient micro screen-shake offsets in canvas pixels */
  shakeX?: number;
  shakeY?: number;
}

export interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  /** Perspective scale factor relative to pitch center at zoom 1.0 (~1.0 at center) */
  scale: number;
}

export const WORLD_W = 1.0;
export const WORLD_H = 1.56;
export const CAMERA_DIST = 2.65;
export const BASE_WORLD_TO_PX = 792;

// Pitch center inside 1080x1920 Instagram-safe zone (top 15%, bottom 19%)
export const STAGE_CX = 540;
export const STAGE_CY = 934;

export const DEFAULT_CAMERA_3D: Camera3D = {
  pitchDeg: 62,
  yawDeg: 0,
  zoom: 1.0,
  panX: 0.5,
  panY: 0.5,
  shakeX: 0,
  shakeY: 0,
};

export interface ViewportDimensions {
  width: number;
  height: number;
}

/**
 * Pure deterministic 3D perspective projection mapping normalized pitch coordinates
 * (x in 0..1 left->right, y in 0..1 opponent goal->our goal, z >= 0 height in pitch-width units)
 * onto the broadcast canvas (default 1080x1920, or scaled cleanly for 4:5 / 16:9).
 */
export function project3D(
  x: number,
  y: number,
  z: number,
  camera: Camera3D,
  viewport?: ViewportDimensions
): ProjectedPoint {
  const vw = viewport?.width ?? 1080;
  const vh = viewport?.height ?? 1920;
  const fitScale = Math.min(vw / 1080, vh / 1920);
  const stageCx = vw * 0.5;
  const stageCy = vh * (STAGE_CY / 1920);

  const wx = (x - camera.panX) * WORLD_W;
  const wy = (y - camera.panY) * WORLD_H;
  const wz = z;

  const yawRad = (camera.yawDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  // Horizontal orbit around vertical Z axis
  const rx = wx * cosY - wy * sinY;
  const ry = wx * sinY + wy * cosY;
  const rz = wz;

  const clampedPitch = Math.max(22, Math.min(90, camera.pitchDeg));
  const pitchRad = (clampedPitch * Math.PI) / 180;
  const sinP = Math.sin(pitchRad);
  const cosP = Math.cos(pitchRad);

  // Camera sits behind +wy (our goal) looking up-pitch (-wy) and downward (-wz) at pitchDeg
  // At pitch=90deg (sinP=1, cosP=0): cy = ry, depth = CAMERA_DIST - rz (pure top-down)
  // At pitch=38deg: foreground (+wy) is closer (smaller depth -> wider), +rz rises upward (-cy)
  const cy = ry * sinP - rz * cosP;
  const rawDepth = CAMERA_DIST - ry * cosP - rz * sinP;
  const depth = Math.max(0.45, rawDepth);

  const perspectiveFactor = (CAMERA_DIST / depth) * camera.zoom * fitScale;
  const pxPerWorld = BASE_WORLD_TO_PX * perspectiveFactor;

  return {
    sx: stageCx + rx * pxPerWorld + (camera.shakeX ?? 0) * fitScale,
    sy: stageCy + cy * pxPerWorld + (camera.shakeY ?? 0) * fitScale,
    depth,
    scale: perspectiveFactor,
  };
}
