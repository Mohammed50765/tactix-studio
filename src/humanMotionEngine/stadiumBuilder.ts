import '@babylonjs/core/Culling/ray';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import {
  ArenaFieldDimensions,
  getStadiumDetailBudgets,
  MAYDAN_ARENA_DIMENSIONS,
  resolveArenaFieldDimensions,
  STADIUM_PRESENTATION_CONFIGS,
} from './stadiumSpec';
import { PerformanceQualityPreset, StadiumPresentationMode } from './types';

export interface OvalRingProfile {
  rx: number;
  rz: number;
  y: number;
  waveAmpY?: number;
  waveFreq?: number;
  waveAmpR?: number;
  vCoord: number;
}

export interface MaydanArenaRig {
  rootNode: TransformNode;
  pitchMesh: Mesh;
  setPresentationMode: (mode: StadiumPresentationMode) => void;
  setPerformancePreset: (preset: PerformanceQualityPreset) => void;
  setFieldDimensions: (dims: ArenaFieldDimensions) => void;
  triggerGoalNetRipple: (hitX: number, hitY: number, hitZ: number, intensity?: number) => void;
  stepGoalNetRipple: (dtSec: number) => void;
  getArenaStats: () => { stadiumMeshes: number; mode: StadiumPresentationMode };
  dispose: () => void;
}

const TURF_CARPET_WIDTH_M = 46.0;
const TURF_CARPET_LENGTH_M = 66.0;

/**
 * Generates a clean parametric closed oval ribbon mesh from an ordered sequence of rings.
 */
function buildOvalLoftMesh(
  name: string,
  rings: OvalRingProfile[],
  segments: number,
  uRepeat: number,
  inwardFacing: boolean,
  scene: Scene
): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = segments + 1;

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r]!;
    const waveAmpY = ring.waveAmpY ?? 0;
    const waveAmpR = ring.waveAmpR ?? 0;
    const waveFreq = ring.waveFreq ?? 2;

    for (let s = 0; s <= segments; s++) {
      const frac = s / segments;
      const theta = frac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const wave = Math.cos(theta * waveFreq);
      const rx = ring.rx + wave * waveAmpR;
      const rz = ring.rz + wave * waveAmpR;
      const y = ring.y + wave * waveAmpY;

      positions.push(rx * cosT, y, rz * sinT);
      uvs.push(frac * uRepeat, ring.vCoord);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * cols + s;
      const b = r * cols + (s + 1);
      const c = (r + 1) * cols + (s + 1);
      const d = (r + 1) * cols + s;

      if (inwardFacing) {
        indices.push(a, b, c, a, c, d);
      } else {
        indices.push(a, d, c, a, c, b);
      }
    }
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);

  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.indices = indices;
  vertexData.normals = normals;
  vertexData.uvs = uvs;

  const mesh = new Mesh(name, scene);
  vertexData.applyToMesh(mesh);
  return mesh;
}

/**
 * Tileable micro-blade grass detail map packed per Babylon DetailMap convention:
 *   R = diffuse blade micro-contrast (128 neutral)
 *   G = tangent-space normal Y
 *   B = roughness micro-variation
 *   A = tangent-space normal X
 * Ensures zero blocky pixels at 1.5m close-up zoom while staying crisp at aerial views.
 */
function createGrassBladeDetailTexture(scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(
    'maydan_grass_detail_tex',
    { width: size, height: size },
    scene,
    true
  );
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = 34;
  tex.vScale = 48;
  tex.anisotropicFilteringLevel = 8;

  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  // Deterministic pseudo-noise heightfield of interlaced fine turf blades + soil thatch
  const heightGrid = new Float32Array(size * size);
  const hash2 = (ix: number, iy: number) => {
    const x = ((ix % size) + size) % size;
    const y = ((iy % size) + size) % size;
    let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  };

  // Base thatch + anisotropic vertical/angled micro-blades
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hFine = hash2(x, y);
      const hStreak =
        0.55 * hash2(x, Math.floor(y * 0.35)) +
        0.45 * hash2(Math.floor(x * 0.45), y);
      const hClump =
        0.5 * hash2(x >> 2, y >> 2) +
        0.5 * hash2((x + 2) >> 2, (y + 2) >> 2);
      heightGrid[y * size + x] = hFine * 0.42 + hStreak * 0.36 + hClump * 0.22;
    }
  }

  for (let y = 0; y < size; y++) {
    const ym1 = (y - 1 + size) % size;
    const yp1 = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm1 = (x - 1 + size) % size;
      const xp1 = (x + 1) % size;
      const hC = heightGrid[y * size + x]!;
      const dx = heightGrid[y * size + xp1]! - heightGrid[y * size + xm1]!;
      const dy = heightGrid[yp1 * size + x]! - heightGrid[ym1 * size + x]!;

      const idx = (y * size + x) * 4;
      // R: subtle natural blade light/shadow grain (no harsh checkerboard)
      data[idx] = Math.max(76, Math.min(182, Math.round(104 + hC * 54)));
      // G: normal Y
      data[idx + 1] = Math.max(48, Math.min(208, Math.round(128 - dy * 88)));
      // B: roughness modulation (thatch slightly rougher, tip specular slightly tighter)
      data[idx + 2] = Math.max(85, Math.min(185, Math.round(156 - hC * 42)));
      // A: normal X
      data[idx + 3] = Math.max(48, Math.min(208, Math.round(128 - dx * 88)));
    }
  }

  ctx.putImageData(imgData, 0, 0);
  tex.update();
  return tex;
}

/**
 * Procedural radial dark vignette for the seamless matte obsidian surround floor (#090B0E).
 */
function createObsidianVignetteTexture(scene: Scene): DynamicTexture {
  const size = 512;
  const tex = new DynamicTexture(
    'maydan_obsidian_vignette_tex',
    { width: size, height: size },
    scene,
    true
  );
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const grad = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.5);
  grad.addColorStop(0.0, 'rgba(43, 38, 24, 0.34)');
  grad.addColorStop(0.4, 'rgba(20, 23, 28, 0.22)');
  grad.addColorStop(0.75, 'rgba(9, 11, 14, 0.0)');
  grad.addColorStop(1.0, 'rgba(4, 5, 7, 0.52)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  tex.update();
  return tex;
}

/**
 * Draws the dark obsidian-and-gold tactical broadcast pitch floor (#14171C–#1D2229),
 * subtle alternating mowing bands (#181C22 / #12151A), olive-gold ambient edge falloff (#2B2618),
 * fine matte monochrome turf grain, and crisp chalk-white regulation markings scaled to `fieldDims`.
 */
function drawTurfTexture(
  tex: DynamicTexture,
  gridAlpha: number,
  fieldDims: ArenaFieldDimensions
): void {
  const size = tex.getSize();
  const w = size.width;
  const h = size.height;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;

  // 1) Seamless matte obsidian surround outside the playable carpet (#090B0E)
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, w, h);

  const mPerPxX = TURF_CARPET_WIDTH_M / w;
  const mPerPxY = TURF_CARPET_LENGTH_M / h;
  const vergeMarginM = 1.9;
  const halfFieldW = Math.min(TURF_CARPET_WIDTH_M * 0.48, fieldDims.pitchWidthM * 0.5);
  const halfFieldL = Math.min(TURF_CARPET_LENGTH_M * 0.48, fieldDims.pitchLengthM * 0.5);

  const padX = (TURF_CARPET_WIDTH_M * 0.5 - halfFieldW) / mPerPxX;
  const padY = (TURF_CARPET_LENGTH_M * 0.5 - halfFieldL) / mPerPxY;
  const fieldW = w - padX * 2;
  const fieldH = h - padY * 2;

  const carpetOuterX = Math.max(8, padX - vergeMarginM / mPerPxX);
  const carpetOuterY = Math.max(8, padY - vergeMarginM / mPerPxY);
  const carpetOuterW = w - carpetOuterX * 2;
  const carpetOuterH = h - carpetOuterY * 2;

  // Soft outer radial falloff framing the obsidian pitch into #090B0E surround
  const outerGlow = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(fieldW, fieldH) * 0.28,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.56
  );
  outerGlow.addColorStop(0.0, 'rgba(43, 38, 24, 0.22)');
  outerGlow.addColorStop(0.68, 'rgba(20, 23, 28, 0.20)');
  outerGlow.addColorStop(1.0, 'rgba(9, 11, 14, 0.0)');
  ctx.fillStyle = outerGlow;
  ctx.fillRect(0, 0, w, h);

  // Subtle metallic gold frame border around the matte obsidian pitch apron
  ctx.strokeStyle = 'rgba(229, 184, 42, 0.22)';
  ctx.lineWidth = Math.max(2, w * 0.0018);
  ctx.strokeRect(
    Math.max(4, carpetOuterX - 8),
    Math.max(4, carpetOuterY - 8),
    Math.min(w - 8, carpetOuterW + 16),
    Math.min(h - 8, carpetOuterH + 16)
  );

  // Clip matte obsidian surface inside the pitch carpet
  ctx.save();
  ctx.beginPath();
  ctx.rect(carpetOuterX, carpetOuterY, carpetOuterW, carpetOuterH);
  ctx.clip();

  // Natural football turf: a rich stadium-green base with a restrained cool shadow gradient.
  // Keep the surrounding MAYDAN arena obsidian/gold; the playable surface itself must read as grass.
  const baseGrad = ctx.createLinearGradient(0, carpetOuterY, 0, carpetOuterY + carpetOuterH);
  baseGrad.addColorStop(0, '#1D6334');
  baseGrad.addColorStop(0.48, '#2B7B40');
  baseGrad.addColorStop(1, '#1B5B30');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(carpetOuterX, carpetOuterY, carpetOuterW, carpetOuterH);

  // Fine alternating broadcast mowing bands with a visible but natural green-value difference.
  const stripes = fieldDims.pitchLengthM < 46 ? 10 : 14;
  const stripeH = fieldH / stripes;
  for (let i = 0; i < stripes; i++) {
    const sy = padY + i * stripeH;
    const lightLane = i % 2 === 0;
    const stripeGrad = ctx.createLinearGradient(0, sy, 0, sy + stripeH);
    if (lightLane) {
      stripeGrad.addColorStop(0.0, 'rgba(112, 184, 103, 0.12)');
      stripeGrad.addColorStop(0.08, 'rgba(106, 177, 96, 0.20)');
      stripeGrad.addColorStop(0.92, 'rgba(106, 177, 96, 0.20)');
      stripeGrad.addColorStop(1.0, 'rgba(112, 184, 103, 0.12)');
    } else {
      stripeGrad.addColorStop(0.0, 'rgba(5, 48, 20, 0.12)');
      stripeGrad.addColorStop(0.08, 'rgba(5, 48, 20, 0.22)');
      stripeGrad.addColorStop(0.92, 'rgba(5, 48, 20, 0.22)');
      stripeGrad.addColorStop(1.0, 'rgba(5, 48, 20, 0.12)');
    }
    ctx.fillStyle = stripeGrad;
    ctx.fillRect(carpetOuterX, sy, carpetOuterW, stripeH);
  }

  // Ultra-subtle longitudinal cross-cut sheen for crisp broadcast depth without glare
  const vBands = 10;
  const vBandW = fieldW / vBands;
  for (let i = 0; i < vBands; i++) {
    if (i % 2 === 0) continue;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.014)';
    ctx.fillRect(padX + i * vBandW, padY, vBandW, fieldH);
  }

  // Subtle deterministic natural-grass micro-grain (kept low contrast at portrait close-up).
  for (let i = 0; i < 6800; i++) {
    const px = carpetOuterX + (((i * 1543 + 31337) % 100003) / 100003) * carpetOuterW;
    const py = carpetOuterY + (((i * 3253 + 65537) % 100019) / 100019) * carpetOuterH;
    ctx.fillStyle =
      i % 3 === 0 ? 'rgba(196, 236, 178, 0.028)' : 'rgba(3, 32, 13, 0.09)';
    ctx.fillRect(px, py, 1.3 + (i % 3) * 0.4, 1.3 + (i % 2) * 0.45);
  }

  // Restrained deep-green edge falloff keeps the playable turf dimensional without turning it charcoal.
  const edgeFalloff = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(fieldW, fieldH) * 0.3,
    w * 0.5,
    h * 0.5,
    Math.hypot(carpetOuterW, carpetOuterH) * 0.54
  );
  edgeFalloff.addColorStop(0.0, 'rgba(12, 54, 25, 0.0)');
  edgeFalloff.addColorStop(0.68, 'rgba(12, 54, 25, 0.08)');
  edgeFalloff.addColorStop(0.92, 'rgba(7, 38, 17, 0.13)');
  edgeFalloff.addColorStop(1.0, 'rgba(5, 27, 13, 0.24)');
  ctx.fillStyle = edgeFalloff;
  ctx.fillRect(carpetOuterX, carpetOuterY, carpetOuterW, carpetOuterH);

  // Subtle dark perimeter edge vignette inside the pitch border
  ctx.strokeStyle = 'rgba(4, 28, 12, 0.38)';
  ctx.lineWidth = Math.max(12, 1.6 / mPerPxX);
  ctx.strokeRect(carpetOuterX, carpetOuterY, carpetOuterW, carpetOuterH);

  ctx.restore();

  // 2) Crisp Chalk-White Regulation Pitch Markings (aligned exactly to playable bounds)
  const chalkPx = Math.max(4.0, 0.12 / mPerPxX);
  ctx.strokeStyle = 'rgba(244, 246, 248, 0.94)';
  ctx.lineWidth = chalkPx;
  ctx.lineJoin = 'miter';
  ctx.strokeRect(padX, padY, fieldW, fieldH);

  // Halfway line & center circle
  const centerCircleR =
    Math.min(fieldW * 0.24, Math.max(3.6, fieldDims.pitchWidthM * 0.145)) / mPerPxX;
  ctx.beginPath();
  ctx.moveTo(padX, h / 2);
  ctx.lineTo(padX + fieldW, h / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, centerCircleR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#E5B82A';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, Math.max(5.5, chalkPx * 1.4), 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas & goal boxes
  const boxW = Math.min(fieldW * 0.72, Math.max(fieldDims.goalWidthM * 2.55, fieldW * 0.56));
  const boxH = fieldH * 0.165;
  const sixW = Math.min(boxW * 0.62, Math.max(fieldDims.goalWidthM * 1.45, fieldW * 0.28));
  const sixH = fieldH * 0.062;

  ctx.strokeStyle = 'rgba(244, 246, 248, 0.94)';
  ctx.strokeRect((w - boxW) / 2, padY, boxW, boxH);
  ctx.strokeRect((w - sixW) / 2, padY, sixW, sixH);
  ctx.strokeRect((w - boxW) / 2, padY + fieldH - boxH, boxW, boxH);
  ctx.strokeRect((w - sixW) / 2, padY + fieldH - sixH, sixW, sixH);

  // Penalty spots & D-arcs
  const penSpotOffset = boxH * 0.68;
  const penDotR = Math.max(4.5, chalkPx * 1.12);
  ctx.fillStyle = 'rgba(244, 246, 248, 0.94)';
  ctx.beginPath();
  ctx.arc(w / 2, padY + penSpotOffset, penDotR, 0, Math.PI * 2);
  ctx.arc(w / 2, padY + fieldH - penSpotOffset, penDotR, 0, Math.PI * 2);
  ctx.fill();

  const arcR = centerCircleR * 0.82;
  ctx.beginPath();
  ctx.arc(w / 2, padY + penSpotOffset, arcR, 0.21 * Math.PI, 0.79 * Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, padY + fieldH - penSpotOffset, arcR, 1.21 * Math.PI, 1.79 * Math.PI);
  ctx.stroke();

  // Corner arcs
  const cornerR = Math.max(18, 0.95 / mPerPxX);
  ctx.beginPath();
  ctx.arc(padX, padY, cornerR, 0, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + fieldW, padY, cornerR, Math.PI * 0.5, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + fieldW, padY + fieldH, cornerR, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX, padY + fieldH, cornerR, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  // Subtle metallic gold half-space & thirds tactical guides (#E5B82A)
  ctx.strokeStyle = `rgba(229, 184, 42, ${gridAlpha.toFixed(2)})`;
  ctx.lineWidth = gridAlpha > 0.25 ? Math.max(2.6, chalkPx * 0.55) : Math.max(1.8, chalkPx * 0.4);
  ctx.setLineDash([16, 16]);
  for (const frac of [0.22, 0.78]) {
    const gx = padX + fieldW * frac;
    ctx.beginPath();
    ctx.moveTo(gx, padY);
    ctx.lineTo(gx, padY + fieldH);
    ctx.stroke();
  }
  for (const zFrac of [0.33, 0.67]) {
    const gy = padY + fieldH * zFrac;
    ctx.beginPath();
    ctx.moveTo(padX, gy);
    ctx.lineTo(padX + fieldW, gy);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  tex.update();
}

function createSeatingBowlTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('maydan_bowl_seats_tex', { width: 1024, height: 512 }, scene, true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const w = 1024;
  const h = 512;

  ctx.fillStyle = '#0D121B';
  ctx.fillRect(0, 0, w, h);

  const rows = 30;
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.fillStyle = r % 2 === 0 ? '#131B28' : '#0B1018';
    ctx.fillRect(0, y, w, rowH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
    ctx.fillRect(0, y, w, 1.5);

    for (let x = 6; x < w; x += 12) {
      const hash = ((r * 73 + x * 31) % 29) / 29;
      ctx.fillStyle =
        hash > 0.85
          ? 'rgba(245, 197, 24, 0.52)'
          : hash > 0.48
            ? 'rgba(148, 163, 184, 0.28)'
            : 'rgba(30, 41, 59, 0.78)';
      ctx.fillRect(x, y + 3, 7, Math.max(4, rowH - 6));
    }
  }

  const aisles = 16;
  const aisleSpacing = w / aisles;
  for (let i = 0; i < aisles; i++) {
    const ax = i * aisleSpacing;
    ctx.fillStyle = '#1E2533';
    ctx.fillRect(ax, 0, 12, h);
    ctx.fillStyle = 'rgba(245, 197, 24, 0.24)';
    ctx.fillRect(ax + 5, 0, 2, h);

    if (i % 2 === 0) {
      ctx.fillStyle = '#04060A';
      ctx.fillRect(ax - 14, h * 0.22, 40, h * 0.14);
      ctx.fillStyle = 'rgba(245, 197, 24, 0.42)';
      ctx.fillRect(ax - 14, h * 0.22, 40, 3);
    }
  }

  tex.update();
  return tex;
}

function createGoldFacadeTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('maydan_gold_facade_tex', { width: 1024, height: 256 }, scene, true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const w = 1024;
  const h = 256;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#5A3A0D');
  grad.addColorStop(0.5, '#D49A28');
  grad.addColorStop(1, '#3A2609');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(8, 11, 18, 0.76)';
  for (let x = 0; x < w; x += 24) {
    ctx.fillRect(x, 0, 6, h);
  }
  ctx.fillStyle = 'rgba(10, 13, 20, 0.52)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(0, y, w, 6);
  }

  ctx.fillStyle = 'rgba(255, 224, 140, 0.44)';
  for (let x = 8; x < w; x += 48) {
    ctx.fillRect(x, 28, 12, h - 56);
  }

  tex.update();
  return tex;
}

function createRoofDiagridTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('maydan_roof_diagrid_tex', { width: 1024, height: 256 }, scene, true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const w = 1024;
  const h = 256;

  ctx.fillStyle = '#0D1017';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#38465E';
  ctx.lineWidth = 7;
  const stepX = 64;
  for (let x = -h; x < w + h; x += stepX) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + h, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(245, 197, 24, 0.56)';
  ctx.fillRect(0, h - 12, w, 6);
  ctx.fillStyle = 'rgba(245, 197, 24, 0.28)';
  ctx.fillRect(0, 6, w, 5);

  tex.update();
  return tex;
}

function createGoalNetTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('maydan_goal_net_tex', { width: 256, height: 256 }, scene, true);
  tex.hasAlpha = true;
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = 5;
  tex.vScale = 2.5;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 256, 256);

  // Fine hexagonal-diamond nylon mesh twine
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.lineWidth = 2.2;
  const step = 28;
  for (let x = -256; x < 512; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 256, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  tex.update();
  return tex;
}


function createFacetedMetalTexture(scene: Scene, roof = false): DynamicTexture {
  const tex = new DynamicTexture(roof ? 'maydan_silver_faceted_roof_tex' : 'maydan_obsidian_facade_facets_tex', { width: 1024, height: 512 }, scene, true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const w = 1024;
  const h = 512;
  const base = ctx.createLinearGradient(0, 0, 0, h);
  if (roof) {
    base.addColorStop(0, '#AEB8C7');
    base.addColorStop(0.42, '#687486');
    base.addColorStop(1, '#263142');
  } else {
    base.addColorStop(0, '#303B4B');
    base.addColorStop(0.48, '#151D2A');
    base.addColorStop(1, '#080D16');
  }
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const cols = 32;
  const rows = 12;
  const cw = w / cols;
  const ch = h / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const x0 = x * cw;
      const y0 = y * ch;
      const seed = (x * 73 + y * 151 + x * y * 11) % 17;
      const light = roof ? 68 + seed * 2.2 : 18 + seed * 1.25;
      const tint = roof
        ? 'rgb(' + (light + 28) + ',' + (light + 34) + ',' + (light + 42) + ')'
        : 'rgb(' + (light + 8) + ',' + (light + 12) + ',' + (light + 19) + ')';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + cw, y0 + ch * 0.12);
      ctx.lineTo(x0 + cw * (0.52 + (seed % 4) * 0.06), y0 + ch);
      ctx.closePath();
      ctx.fillStyle = tint;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x0 + cw, y0 + ch * 0.12);
      ctx.lineTo(x0 + cw, y0 + ch);
      ctx.lineTo(x0 + cw * (0.52 + (seed % 4) * 0.06), y0 + ch);
      ctx.closePath();
      ctx.fillStyle = roof ? 'rgba(235,242,252,0.15)' : 'rgba(95,112,137,0.12)';
      ctx.fill();
      ctx.strokeStyle = roof ? 'rgba(235,242,252,0.20)' : 'rgba(117,137,165,0.22)';
      ctx.lineWidth = roof ? 1.8 : 1.25;
      ctx.stroke();
    }
  }
  if (roof) {
    const sheen = ctx.createLinearGradient(0, 0, w, h);
    sheen.addColorStop(0, 'rgba(255,255,255,0.30)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0.02)');
    sheen.addColorStop(1, 'rgba(7,13,24,0.34)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  }
  tex.update();
  return tex;
}

function createSkyDomeTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('maydan_sky_dome_tex', { width: 512, height: 512 }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#28364E');
  grad.addColorStop(0.42, '#64718A');
  grad.addColorStop(0.68, '#E8B77D');
  grad.addColorStop(0.78, '#F6C887');
  grad.addColorStop(1.0, '#283044');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);
  const ridge = (y: number, amplitude: number, color: string, phase: number) => {
    ctx.beginPath();
    ctx.moveTo(0, 512);
    for (let x = 0; x <= 512; x += 4) {
      const yy = y + Math.sin(x * 0.018 + phase) * amplitude + Math.sin(x * 0.047 + phase * 2) * amplitude * 0.32;
      ctx.lineTo(x, yy);
    }
    ctx.lineTo(512, 512);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  ridge(318, 17, '#293349', 0.8);
  ridge(345, 12, '#1A2435', 2.1);
  ctx.fillStyle = 'rgba(19,24,34,0.92)';
  for (let x = 0; x < 512; x += 5) {
    const horizon = 368 + Math.sin(x * 0.021) * 5;
    const height = 5 + ((x * 17) % 23);
    ctx.fillRect(x, horizon - height, 3 + (x % 3), height);
  }
  for (let i = 0; i < 780; i++) {
    const x = (i * 97) % 512;
    const y = 370 + ((i * 43) % 92);
    ctx.fillStyle = i % 7 === 0 ? 'rgba(255,220,145,0.95)' : 'rgba(255,177,91,0.48)';
    ctx.fillRect(x, y, i % 5 === 0 ? 2 : 1, 1);
  }
  const sunsetGlow = ctx.createRadialGradient(350, 300, 3, 350, 300, 170);
  sunsetGlow.addColorStop(0, 'rgba(255,220,159,0.40)');
  sunsetGlow.addColorStop(1, 'rgba(255,190,120,0)');
  ctx.fillStyle = sunsetGlow;
  ctx.fillRect(170, 150, 340, 280);
  tex.update();
  return tex;
}

/**
 * Builds the complete MAYDAN ARENA 3D Stadium with realistic PBR grass detail,
 * organic mowed lanes, dynamic field/goal scaling (5v5 / 6v6 / 7v7), and sculpted architectural tiers.
 */
export function buildMaydanArena(params: {
  scene: Scene;
  keyLight: DirectionalLight;
  hemiLight: HemisphericLight;
  fillLight: DirectionalLight;
  rimLight: DirectionalLight;
  shadowGenerator: ShadowGenerator;
  initialMode?: StadiumPresentationMode;
  initialPreset?: PerformanceQualityPreset;
  initialFieldDims?: ArenaFieldDimensions;
}): MaydanArenaRig {
  const { scene, keyLight, hemiLight, fillLight, rimLight } = params;
  const dims = MAYDAN_ARENA_DIMENSIONS;
  const rootNode = new TransformNode('maydan_arena_root', scene);
  const ownedMeshes: Mesh[] = [];
  const ownedMaterials: Material[] = [];
  const ownedTextures: DynamicTexture[] = [];

  let currentMode: StadiumPresentationMode = params.initialMode ?? 'cinematic';
  let currentPreset: PerformanceQualityPreset = params.initialPreset ?? 'high';
  let currentFieldDims: ArenaFieldDimensions =
    params.initialFieldDims ?? resolveArenaFieldDimensions();
  const budgets = getStadiumDetailBudgets(currentPreset);

  // 1) Atmospheric Dusk/Night Sky Dome
  const skyTex = createSkyDomeTexture(scene);
  ownedTextures.push(skyTex);
  const skyMat = new StandardMaterial('mat_maydan_sky', scene);
  skyMat.emissiveTexture = skyTex;
  skyMat.disableLighting = true;
  skyMat.backFaceCulling = false;
  ownedMaterials.push(skyMat);

  const skyDome = MeshBuilder.CreateSphere(
    'maydan_sky_dome',
    { diameter: 480, segments: 18, sideOrientation: Mesh.BACKSIDE },
    scene
  );
  skyDome.parent = rootNode;
  skyDome.material = skyMat;
  skyDome.isPickable = false;
  ownedMeshes.push(skyDome);

  // 2) Seamless Matte Obsidian Surround Floor with Radial Dark Vignette (#090B0E)
  const obsidianVignetteTex = createObsidianVignetteTexture(scene);
  ownedTextures.push(obsidianVignetteTex);

  const plaza = MeshBuilder.CreateGround(
    'maydan_arena_plaza',
    { width: 280, height: 320, subdivisions: 1 },
    scene
  );
  plaza.parent = rootNode;
  plaza.position.y = -0.05;
  plaza.isPickable = false;
  const plazaMat = new StandardMaterial('mat_maydan_plaza', scene);
  plazaMat.diffuseTexture = obsidianVignetteTex;
  plazaMat.diffuseColor = Color3.FromHexString('#FFFFFF');
  plazaMat.emissiveTexture = obsidianVignetteTex;
  plazaMat.emissiveColor = new Color3(0.45, 0.45, 0.45);
  plazaMat.specularColor = new Color3(0.01, 0.01, 0.012);
  plaza.material = plazaMat;
  plaza.receiveShadows = true;
  ownedMaterials.push(plazaMat);
  ownedMeshes.push(plaza);

  // 2b) Distant illuminated city + orbital access road: gives the exterior camera a real setting.
  const accessRoad = buildOvalLoftMesh(
    'maydan_outer_access_road',
    [
      { rx: 112, rz: 132, y: -0.012, vCoord: 0 },
      { rx: 94, rz: 114, y: -0.012, vCoord: 1 },
    ],
    budgets.ovalSegments,
    3,
    false,
    scene
  );
  const roadMat = new StandardMaterial('mat_maydan_outer_access_road', scene);
  roadMat.diffuseColor = Color3.FromHexString('#252A32');
  roadMat.specularColor = new Color3(0.22, 0.22, 0.24);
  accessRoad.parent = rootNode;
  accessRoad.material = roadMat;
  accessRoad.isPickable = false;
  ownedMeshes.push(accessRoad);
  ownedMaterials.push(roadMat);

  const cityWindowTex = new DynamicTexture('maydan_city_window_texture', { width: 256, height: 512 }, scene, true);
  const cityCtx = cityWindowTex.getContext() as unknown as CanvasRenderingContext2D;
  cityCtx.fillStyle = '#17202D';
  cityCtx.fillRect(0, 0, 256, 512);
  for (let y = 12; y < 500; y += 24) {
    for (let x = 8; x < 250; x += 22) {
      const lit = ((x * 13 + y * 7) % 11) > 3;
      cityCtx.fillStyle = lit ? 'rgba(255,190,105,0.88)' : 'rgba(70,91,116,0.28)';
      cityCtx.fillRect(x, y, 8, 12);
    }
  }
  cityWindowTex.update();
  cityWindowTex.wrapU = Texture.WRAP_ADDRESSMODE;
  cityWindowTex.wrapV = Texture.WRAP_ADDRESSMODE;
  cityWindowTex.uScale = 1;
  cityWindowTex.vScale = 2;
  ownedTextures.push(cityWindowTex);

  const cityMat = new StandardMaterial('mat_maydan_distant_city', scene);
  cityMat.diffuseTexture = cityWindowTex;
  cityMat.emissiveTexture = cityWindowTex;
  cityMat.emissiveColor = new Color3(0.48, 0.34, 0.19);
  cityMat.specularColor = new Color3(0.08, 0.09, 0.12);
  cityMat.backFaceCulling = false;
  ownedMaterials.push(cityMat);

  const cityBlocks: Mesh[] = [];
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2;
    const radial = 119 + ((i * 37) % 23);
    const width = 3.2 + ((i * 17) % 7);
    const depth = 3.5 + ((i * 29) % 8);
    const height = 5.5 + ((i * 31) % 22);
    const building = MeshBuilder.CreateBox(
      'maydan_city_block_' + i,
      { width, height, depth },
      scene
    );
    building.position.set(Math.cos(angle) * radial, height * 0.5 - 0.02, Math.sin(angle) * radial);
    building.rotation.y = -angle + 0.18;
    cityBlocks.push(building);
  }
  const mergedCity = Mesh.MergeMeshes(cityBlocks, true, true, undefined, false, false);
  if (mergedCity) {
    mergedCity.name = 'maydan_distant_illuminated_city';
    mergedCity.parent = rootNode;
    mergedCity.material = cityMat;
    mergedCity.isPickable = false;
    ownedMeshes.push(mergedCity);
  }


  const apronFloor = MeshBuilder.CreateDisc(
    'maydan_arena_apron',
    { radius: 1, tessellation: budgets.ovalSegments },
    scene
  );
  apronFloor.parent = rootNode;
  apronFloor.rotation.x = Math.PI / 2;
  apronFloor.scaling.set(dims.lowerTierInnerRxM + 2, dims.lowerTierInnerRzM + 2, 1);
  apronFloor.position.y = -0.018;
  apronFloor.isPickable = false;
  const apronMat = new StandardMaterial('mat_maydan_apron', scene);
  apronMat.diffuseColor = Color3.FromHexString('#090B0E');
  apronMat.specularColor = new Color3(0.01, 0.01, 0.012);
  apronFloor.material = apronMat;
  apronFloor.receiveShadows = true;
  ownedMaterials.push(apronMat);
  ownedMeshes.push(apronFloor);

  // 3) Obsidian Broadcast PBR Pitch Floor (2048x2048 + Subtle Matte Grain DetailMap)
  const turfTex = new DynamicTexture(
    'maydan_arena_turf_tex',
    { width: 2048, height: 2048 },
    scene,
    true
  );
  turfTex.anisotropicFilteringLevel = 8;
  ownedTextures.push(turfTex);

  const grassDetailTex = createGrassBladeDetailTexture(scene);
  ownedTextures.push(grassDetailTex);

  const pitchMesh = MeshBuilder.CreateGround(
    'maydan_3d_turf_pitch',
    { width: TURF_CARPET_WIDTH_M, height: TURF_CARPET_LENGTH_M, subdivisions: 2 },
    scene
  );
  pitchMesh.parent = rootNode;

  const turfMat = new PBRMaterial('mat_maydan_pitch_turf', scene);
  turfMat.albedoTexture = turfTex;
  turfMat.albedoColor = Color3.FromHexString('#FFFFFF');
  turfMat.metallic = 0.0;
  turfMat.roughness = 0.89;
  turfMat.specularIntensity = 0.14;
  turfMat.environmentIntensity = 0.12;
  // A tiny green-only lift preserves grass hue under the dark cinematic MAYDAN floodlights.
  turfMat.emissiveColor = new Color3(0.004, 0.014, 0.006);
  turfMat.detailMap.isEnabled = true;
  turfMat.detailMap.texture = grassDetailTex;
  // Subtle matte micro-grain keeping pitch lines razor-sharp without glare.
  turfMat.detailMap.diffuseBlendLevel = 0.14;
  turfMat.detailMap.bumpLevel = 0.28;
  turfMat.detailMap.roughnessBlendLevel = 0.22;
  pitchMesh.material = turfMat;
  pitchMesh.receiveShadows = true;
  ownedMaterials.push(turfMat);
  ownedMeshes.push(pitchMesh);

  // 4) Sculpted Overlapping Obsidian Exterior Shell Layers & Swept Structural Ribs
  const obsidianMat = new StandardMaterial('mat_maydan_obsidian_shell', scene);
  const shellFacetTex = createFacetedMetalTexture(scene, false);
  ownedTextures.push(shellFacetTex);
  obsidianMat.diffuseTexture = shellFacetTex;
  obsidianMat.diffuseColor = Color3.FromHexString('#D4D9E2');
  obsidianMat.emissiveColor = new Color3(0.018, 0.022, 0.032);
  obsidianMat.specularColor = new Color3(0.48, 0.5, 0.56);
  obsidianMat.specularPower = 64;
  obsidianMat.backFaceCulling = false;
  ownedMaterials.push(obsidianMat);

  const shellParts: Mesh[] = [];
  shellParts.push(
    buildOvalLoftMesh(
      'arena_plinth_skirt',
      [
        { rx: 68.5, rz: 79.5, y: -0.05, vCoord: 0 },
        { rx: 66.2, rz: 77.2, y: 1.8, vCoord: 0.35 },
        { rx: 66.8, rz: 77.8, y: 4.0, waveAmpR: 1.4, waveFreq: 2, waveAmpY: 0.45, vCoord: 0.7 },
        { rx: 63.4, rz: 74.4, y: 5.4, waveAmpR: 0.8, waveFreq: 2, waveAmpY: 0.65, vCoord: 1 },
      ],
      budgets.ovalSegments,
      1,
      false,
      scene
    )
  );
  shellParts.push(
    buildOvalLoftMesh(
      'arena_shell_tier2',
      [
        { rx: 63.2, rz: 74.2, y: 10.0, waveAmpR: 0.9, waveFreq: 2, waveAmpY: 0.6, vCoord: 0 },
        { rx: 66.4, rz: 77.4, y: 12.6, waveAmpR: 1.5, waveFreq: 2, waveAmpY: 0.8, vCoord: 0.5 },
        { rx: 62.6, rz: 73.6, y: 15.2, waveAmpR: 0.9, waveFreq: 2, waveAmpY: 0.85, vCoord: 1 },
      ],
      budgets.ovalSegments,
      1,
      false,
      scene
    )
  );
  shellParts.push(
    buildOvalLoftMesh(
      'arena_shell_tier3',
      [
        { rx: 62.2, rz: 73.2, y: 20.0, waveAmpR: 0.7, waveFreq: 2, waveAmpY: 0.9, vCoord: 0 },
        { rx: 64.6, rz: 75.6, y: 22.3, waveAmpR: 1.1, waveFreq: 2, waveAmpY: 1.0, vCoord: 0.5 },
        { rx: dims.exteriorShellRxM, rz: dims.exteriorShellRzM, y: dims.exteriorMaxHeightM, waveAmpY: 1.1, waveFreq: 2, vCoord: 1 },
      ],
      budgets.ovalSegments,
      1,
      false,
      scene
    )
  );

  for (let i = 0; i < budgets.exteriorRibCount; i++) {
    const theta = (i / budgets.exteriorRibCount) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const rX = (dims.exteriorShellRxM + 2.4) * cosT;
    const rZ = (dims.exteriorShellRzM + 2.4) * sinT;
    const rib = MeshBuilder.CreateBox(
      `arena_rib_${i}`,
      { width: 0.82, height: 23.2, depth: 3.1 },
      scene
    );
    rib.position.set(rX, 11.6, rZ);
    rib.rotation.y = Math.atan2(cosT / dims.exteriorShellRxM, sinT / dims.exteriorShellRzM);
    rib.rotation.x = 0.08;
    shellParts.push(rib);
  }

  const mergedExteriorShell = Mesh.MergeMeshes(shellParts, true, true, undefined, false, false);
  if (mergedExteriorShell) {
    mergedExteriorShell.name = 'maydan_arena_exterior_shell';
    mergedExteriorShell.parent = rootNode;
    mergedExteriorShell.material = obsidianMat;
    mergedExteriorShell.isPickable = false;
    ownedMeshes.push(mergedExteriorShell);
  }

  // 5) Warm Golden Illuminated Curved Glass Facades
  const facadeTex = createGoldFacadeTexture(scene);
  ownedTextures.push(facadeTex);
  const facadeMat = new StandardMaterial('mat_maydan_gold_facade', scene);
  facadeMat.diffuseTexture = facadeTex;
  facadeMat.emissiveTexture = facadeTex;
  facadeMat.emissiveColor = new Color3(1.0, 0.76, 0.28);
  facadeMat.specularColor = new Color3(0.45, 0.34, 0.12);
  facadeMat.backFaceCulling = false;
  ownedMaterials.push(facadeMat);

  const facadeLower = buildOvalLoftMesh(
    'arena_facade_lower',
    [
      { rx: 62.6, rz: 73.6, y: 4.9, vCoord: 0 },
      { rx: 62.6, rz: 73.6, y: 10.6, vCoord: 1 },
    ],
    budgets.ovalSegments,
    8,
    false,
    scene
  );
  const facadeCrown = buildOvalLoftMesh(
    'arena_facade_crown',
    [
      { rx: 61.8, rz: 72.8, y: 14.8, vCoord: 0 },
      { rx: 61.8, rz: 72.8, y: 20.6, vCoord: 1 },
    ],
    budgets.ovalSegments,
    8,
    false,
    scene
  );
  const mergedFacade = Mesh.MergeMeshes([facadeLower, facadeCrown], true, true, undefined, false, false);
  if (mergedFacade) {
    mergedFacade.name = 'maydan_arena_gold_facade';
    mergedFacade.parent = rootNode;
    mergedFacade.material = facadeMat;
    mergedFacade.isPickable = false;
    ownedMeshes.push(mergedFacade);
  }

  // 6) Faceted Geometric Diagrid Roof Canopy + Oval Oculus + Floodlight Crown
  const roofMat = new StandardMaterial('mat_maydan_roof_diagrid', scene);
  const roofFacetTex = createFacetedMetalTexture(scene, true);
  ownedTextures.push(roofFacetTex);
  roofMat.diffuseTexture = roofFacetTex;
  roofMat.emissiveColor = new Color3(0.22, 0.24, 0.29);
  roofMat.specularColor = new Color3(0.62, 0.66, 0.74);
  roofMat.specularPower = 72;
  roofMat.backFaceCulling = false;
  ownedMaterials.push(roofMat);

  const roofParts: Mesh[] = [];
  roofParts.push(
    buildOvalLoftMesh(
      'arena_roof_canopy',
      [
        { rx: dims.exteriorShellRxM, rz: dims.exteriorShellRzM, y: dims.exteriorMaxHeightM, waveAmpY: 1.1, waveFreq: 2, vCoord: 0 },
        { rx: (dims.exteriorShellRxM + dims.roofOculusRxM) * 0.5, rz: (dims.exteriorShellRzM + dims.roofOculusRzM) * 0.5, y: 23.4, waveAmpY: 0.4, waveFreq: 2, vCoord: 0.5 },
        { rx: dims.roofOculusRxM, rz: dims.roofOculusRzM, y: dims.roofOculusHeightM, vCoord: 1 },
      ],
      budgets.ovalSegments,
      4,
      false,
      scene
    )
  );
  roofParts.push(
    buildOvalLoftMesh(
      'arena_roof_oculus_lip',
      [
        { rx: dims.roofOculusRxM, rz: dims.roofOculusRzM, y: dims.roofOculusHeightM, vCoord: 0 },
        { rx: dims.roofOculusRxM + 0.5, rz: dims.roofOculusRzM + 0.5, y: dims.roofOculusHeightM - 1.1, vCoord: 1 },
      ],
      budgets.ovalSegments,
      4,
      true,
      scene
    )
  );

  if (budgets.showRoofTrusses) {
    const trussCount = 24;
    for (let i = 0; i < trussCount; i++) {
      const theta = (i / trussCount) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const outerX = dims.exteriorShellRxM * 0.96 * cosT;
      const outerZ = dims.exteriorShellRzM * 0.96 * sinT;
      const innerX = dims.roofOculusRxM * 1.02 * cosT;
      const innerZ = dims.roofOculusRzM * 1.02 * sinT;
      const span = Math.hypot(outerX - innerX, outerZ - innerZ);
      const truss = MeshBuilder.CreateBox(
        `roof_truss_${i}`,
        { width: 0.42, height: 0.72, depth: span },
        scene
      );
      truss.position.set(
        (outerX + innerX) * 0.5,
        (dims.exteriorMaxHeightM + dims.roofOculusHeightM) * 0.5 - 0.55,
        (outerZ + innerZ) * 0.5
      );
      truss.rotation.y = Math.atan2(outerX - innerX, outerZ - innerZ);
      roofParts.push(truss);
    }
  }

  const mergedRoof = Mesh.MergeMeshes(roofParts, true, true, undefined, false, false);
  if (mergedRoof) {
    mergedRoof.name = 'maydan_arena_roof_canopy';
    mergedRoof.parent = rootNode;
    mergedRoof.material = roofMat;
    mergedRoof.isPickable = false;
    ownedMeshes.push(mergedRoof);
  }

  const floodMat = new StandardMaterial('mat_maydan_floodlight', scene);
  floodMat.diffuseColor = new Color3(1, 0.98, 0.9);
  floodMat.emissiveColor = new Color3(1.0, 0.95, 0.8);
  floodMat.disableLighting = true;
  floodMat.backFaceCulling = false;
  ownedMaterials.push(floodMat);

  const floodParts: Mesh[] = [];
  floodParts.push(
    buildOvalLoftMesh(
      'arena_flood_halo',
      [
        { rx: dims.roofOculusRxM + 0.4, rz: dims.roofOculusRzM + 0.4, y: dims.roofOculusHeightM - 1.1, vCoord: 0 },
        { rx: dims.roofOculusRxM + 0.8, rz: dims.roofOculusRzM + 0.8, y: dims.roofOculusHeightM - 1.55, vCoord: 1 },
      ],
      budgets.ovalSegments,
      1,
      true,
      scene
    )
  );
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const fx = (dims.roofOculusRxM + 1.2) * Math.cos(theta);
    const fz = (dims.roofOculusRzM + 1.2) * Math.sin(theta);
    const panel = MeshBuilder.CreateBox(`flood_panel_${i}`, { width: 4.8, height: 0.95, depth: 0.4 }, scene);
    panel.position.set(fx, dims.roofOculusHeightM - 1.5, fz);
    panel.lookAt(new Vector3(0, 0, 0));
    floodParts.push(panel);
  }
  const mergedFlood = Mesh.MergeMeshes(floodParts, true, true, undefined, false, false);
  if (mergedFlood) {
    mergedFlood.name = 'maydan_arena_floodlights';
    mergedFlood.parent = rootNode;
    mergedFlood.material = floodMat;
    mergedFlood.isPickable = false;
    ownedMeshes.push(mergedFlood);
  }

  // 7) Multi-Tier Interior Spectator Stands
  const seatTex = createSeatingBowlTexture(scene);
  ownedTextures.push(seatTex);
  const crowdMat = new StandardMaterial('mat_maydan_spectator_bowl', scene);
  crowdMat.diffuseTexture = seatTex;
  crowdMat.emissiveTexture = seatTex;
  crowdMat.emissiveColor = new Color3(0.24, 0.24, 0.28);
  crowdMat.specularColor = new Color3(0.06, 0.06, 0.08);
  crowdMat.backFaceCulling = false;
  ownedMaterials.push(crowdMat);

  const lowerBowl = buildOvalLoftMesh(
    'arena_bowl_lower',
    [
      { rx: dims.lowerTierInnerRxM, rz: dims.lowerTierInnerRzM, y: 0.0, vCoord: 0 },
      { rx: dims.lowerTierInnerRxM, rz: dims.lowerTierInnerRzM, y: dims.lowerTierMinYM, vCoord: 0.08 },
      { rx: (dims.lowerTierInnerRxM + dims.lowerTierOuterRxM) * 0.5, rz: (dims.lowerTierInnerRzM + dims.lowerTierOuterRzM) * 0.5, y: (dims.lowerTierMinYM + dims.lowerTierMaxYM) * 0.5, vCoord: 0.54 },
      { rx: dims.lowerTierOuterRxM, rz: dims.lowerTierOuterRzM, y: dims.lowerTierMaxYM, vCoord: 1 },
    ],
    budgets.ovalSegments,
    4,
    true,
    scene
  );
  const upperBowl = buildOvalLoftMesh(
    'arena_bowl_upper',
    [
      { rx: dims.upperTierInnerRxM, rz: dims.upperTierInnerRzM, y: dims.upperTierMinYM, vCoord: 0 },
      { rx: (dims.upperTierInnerRxM + dims.upperTierOuterRxM) * 0.5, rz: (dims.upperTierInnerRzM + dims.upperTierOuterRzM) * 0.5, y: (dims.upperTierMinYM + dims.upperTierMaxYM) * 0.5, vCoord: 0.5 },
      { rx: dims.upperTierOuterRxM, rz: dims.upperTierOuterRzM, y: dims.upperTierMaxYM, vCoord: 1 },
    ],
    budgets.ovalSegments,
    4,
    true,
    scene
  );
  const mergedBowl = Mesh.MergeMeshes([lowerBowl, upperBowl], true, true, undefined, false, false);
  if (mergedBowl) {
    mergedBowl.name = 'maydan_arena_stands';
    mergedBowl.parent = rootNode;
    mergedBowl.material = crowdMat;
    mergedBowl.isPickable = false;
    ownedMeshes.push(mergedBowl);
  }

  const ribbonMat = new StandardMaterial('mat_maydan_concourse_ribbon', scene);
  ribbonMat.diffuseColor = Color3.FromHexString('#181B22');
  ribbonMat.emissiveColor = new Color3(0.45, 0.34, 0.08);
  ribbonMat.backFaceCulling = false;
  ownedMaterials.push(ribbonMat);

  const concourseFascia = buildOvalLoftMesh(
    'maydan_arena_concourse_fascia',
    [
      { rx: dims.lowerTierOuterRxM + 0.15, rz: dims.lowerTierOuterRzM + 0.15, y: dims.lowerTierMaxYM, vCoord: 0 },
      { rx: dims.upperTierInnerRxM, rz: dims.upperTierInnerRzM, y: dims.upperTierMinYM, vCoord: 1 },
    ],
    budgets.ovalSegments,
    2,
    true,
    scene
  );
  concourseFascia.parent = rootNode;
  concourseFascia.material = ribbonMat;
  concourseFascia.isPickable = false;
  ownedMeshes.push(concourseFascia);

  // 8) Player Entrance Tunnel + Sleek Technical Dugouts
  const tunnelArch = MeshBuilder.CreateBox('maydan_player_tunnel', { width: 4.2, height: 3.1, depth: 5.5 }, scene);
  tunnelArch.parent = rootNode;
  tunnelArch.position.set(-28.4, 1.55, 0);
  tunnelArch.material = obsidianMat;
  tunnelArch.isPickable = false;
  ownedMeshes.push(tunnelArch);

  const tunnelGlow = MeshBuilder.CreateBox('maydan_tunnel_glow', { width: 0.15, height: 2.4, depth: 3.4 }, scene);
  tunnelGlow.parent = rootNode;
  tunnelGlow.position.set(-25.6, 1.2, 0);
  tunnelGlow.material = facadeMat;
  tunnelGlow.isPickable = false;
  ownedMeshes.push(tunnelGlow);

  const dugoutParts: Mesh[] = [];
  for (const zCenter of [-7.5, 7.5]) {
    const canopy = MeshBuilder.CreateBox(`dugout_canopy_${zCenter}`, { width: 1.65, height: 0.12, depth: 5.6 }, scene);
    canopy.position.set(-24.4, 2.05, zCenter);
    canopy.rotation.z = 0.08;
    dugoutParts.push(canopy);

    const backWall = MeshBuilder.CreateBox(`dugout_back_${zCenter}`, { width: 0.12, height: 2.0, depth: 5.6 }, scene);
    backWall.position.set(-25.15, 1.0, zCenter);
    dugoutParts.push(backWall);

    const bench = MeshBuilder.CreateBox(`dugout_bench_${zCenter}`, { width: 0.65, height: 0.55, depth: 4.9 }, scene);
    bench.position.set(-24.4, 0.35, zCenter);
    dugoutParts.push(bench);
  }
  const mergedDugouts = Mesh.MergeMeshes(dugoutParts, true, true, undefined, false, false);
  if (mergedDugouts) {
    mergedDugouts.name = 'maydan_technical_dugouts';
    mergedDugouts.parent = rootNode;
    mergedDugouts.material = obsidianMat;
    mergedDugouts.isPickable = false;
    ownedMeshes.push(mergedDugouts);
  }

  // 9) 360° Pitch-Side LED Perimeter Boards (upright vertical pitch-facing planes — zero mirrored/inverted box faces)
  const boardTex = new DynamicTexture('maydan_led_board_tex', { width: 1024, height: 128 }, scene, true);
  const bctx = boardTex.getContext() as unknown as CanvasRenderingContext2D;
  bctx.fillStyle = '#090C12';
  bctx.fillRect(0, 0, 1024, 128);
  bctx.fillStyle = '#F5C518';
  bctx.fillRect(0, 0, 1024, 8);
  bctx.fillRect(0, 120, 1024, 8);
  bctx.font = 'bold 46px sans-serif';
  bctx.textAlign = 'center';
  bctx.textBaseline = 'middle';
  bctx.fillStyle = '#F5C518';
  bctx.fillText('MAYDAN ARENA  •  TACTICAL FOOTBALL', 512, 65);
  boardTex.update();
  ownedTextures.push(boardTex);

  const boardMat = new StandardMaterial('mat_maydan_led_board', scene);
  boardMat.diffuseTexture = boardTex;
  boardMat.emissiveTexture = boardTex;
  boardMat.emissiveColor = new Color3(0.95, 0.80, 0.28);
  boardMat.disableLighting = true;
  boardMat.backFaceCulling = true;
  ownedMaterials.push(boardMat);

  // Build upright pitch-facing vertical panels facing inward toward (0, 0.5, 0)
  const ledPanels: Array<{ name: string; width: number; x: number; z: number; rotY: number }> = [
    { name: 'led_west_s', width: 20.5, x: -23.6, z: -22.2, rotY: -Math.PI / 2 },
    { name: 'led_west_n', width: 20.5, x: -23.6, z: 22.2, rotY: -Math.PI / 2 },
    { name: 'led_east_s', width: 22.0, x: 23.6, z: -22.0, rotY: Math.PI / 2 },
    { name: 'led_east_c', width: 22.0, x: 23.6, z: 0.0, rotY: Math.PI / 2 },
    { name: 'led_east_n', width: 22.0, x: 23.6, z: 22.0, rotY: Math.PI / 2 },
    { name: 'led_north_w', width: 23.4, x: -11.7, z: 34.2, rotY: 0 },
    { name: 'led_north_e', width: 23.4, x: 11.7, z: 34.2, rotY: 0 },
    { name: 'led_south_w', width: 23.4, x: -11.7, z: -34.2, rotY: Math.PI },
    { name: 'led_south_e', width: 23.4, x: 11.7, z: -34.2, rotY: Math.PI },
  ];
  const ledParts: Mesh[] = [];
  for (const spec of ledPanels) {
    const panel = MeshBuilder.CreatePlane(spec.name, { width: spec.width, height: 1.05 }, scene);
    panel.position.set(spec.x, 0.525, spec.z);
    panel.rotation.y = spec.rotY;
    ledParts.push(panel);
  }

  const mergedLed = Mesh.MergeMeshes(ledParts, true, true, undefined, false, false);
  if (mergedLed) {
    mergedLed.name = 'maydan_arena_led_boards';
    mergedLed.parent = rootNode;
    mergedLed.material = boardMat;
    mergedLed.isPickable = false;
    ownedMeshes.push(mergedLed);
  }

  // 10) Dynamic Goals, Nets & Corner Flags (rebuilt seamlessly when 5v5 / 6v6 / 7v7 changes)
  const postWhite = Color3.FromHexString('#F4F6F8');
  const postMat = new PBRMaterial('mat_goal_posts', scene);
  postMat.albedoColor = postWhite;
  postMat.metallic = 0.18;
  postMat.roughness = 0.26;
  postMat.emissiveColor = postWhite.scale(0.18);
  ownedMaterials.push(postMat);

  const netTex = createGoalNetTexture(scene);
  ownedTextures.push(netTex);
  const netMat = new StandardMaterial('mat_goal_nets', scene);
  netMat.diffuseTexture = netTex;
  netMat.opacityTexture = netTex;
  netMat.emissiveColor = new Color3(0.32, 0.34, 0.38);
  netMat.backFaceCulling = false;
  netMat.alpha = 0.62;
  ownedMaterials.push(netMat);

  let dynamicGoalsMesh: Mesh | null = null;
  let dynamicNetsMesh: Mesh | null = null;
  let dynamicFlagsMesh: Mesh | null = null;
  let netRestPositions: Float32Array | null = null;
  let netAnimPositions: Float32Array | null = null;
  let rippleActive = false;
  let rippleTimeSec = 0;
  let rippleIntensity = 0;
  let rippleHitX = 0;
  let rippleHitY = 1.1;
  let rippleHitZ = 0;
  let ripplePushZSign = 1;

  const rebuildDynamicGoalsAndFlags = (fieldDims: ArenaFieldDimensions) => {
    if (dynamicGoalsMesh && !dynamicGoalsMesh.isDisposed()) dynamicGoalsMesh.dispose();
    if (dynamicNetsMesh && !dynamicNetsMesh.isDisposed()) dynamicNetsMesh.dispose();
    if (dynamicFlagsMesh && !dynamicFlagsMesh.isDisposed()) dynamicFlagsMesh.dispose();
    netRestPositions = null;
    netAnimPositions = null;
    rippleActive = false;

    const goalFrameParts: Mesh[] = [];
    const goalNetParts: Mesh[] = [];

    const halfW = fieldDims.goalWidthM * 0.5;
    const h = fieldDims.goalHeightM;
    const depth = fieldDims.goalDepthM;

    for (const zSign of [-1, 1] as const) {
      const goalZ = zSign * fieldDims.goalLineZM;
      const backZ = goalZ + zSign * depth;

      const postL = MeshBuilder.CreateCylinder(`goal_post_L_${zSign}`, { diameter: 0.12, height: h }, scene);
      postL.position.set(-halfW, h * 0.5, goalZ);
      goalFrameParts.push(postL);

      const postR = MeshBuilder.CreateCylinder(`goal_post_R_${zSign}`, { diameter: 0.12, height: h }, scene);
      postR.position.set(halfW, h * 0.5, goalZ);
      goalFrameParts.push(postR);

      const bar = MeshBuilder.CreateCylinder(`goal_bar_${zSign}`, { diameter: 0.12, height: fieldDims.goalWidthM + 0.12 }, scene);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, h, goalZ);
      goalFrameParts.push(bar);

      const groundBack = MeshBuilder.CreateCylinder(`goal_gback_${zSign}`, { diameter: 0.065, height: fieldDims.goalWidthM }, scene);
      groundBack.rotation.z = Math.PI / 2;
      groundBack.position.set(0, 0.035, backZ);
      goalFrameParts.push(groundBack);

      for (const xSide of [-halfW, halfW]) {
        const groundSide = MeshBuilder.CreateCylinder(`goal_gside_${zSign}_${xSide}`, { diameter: 0.065, height: depth }, scene);
        groundSide.rotation.x = Math.PI / 2;
        groundSide.position.set(xSide, 0.035, (goalZ + backZ) * 0.5);
        goalFrameParts.push(groundSide);

        const topSide = MeshBuilder.CreateCylinder(`goal_tside_${zSign}_${xSide}`, { diameter: 0.06, height: depth * 0.88 }, scene);
        topSide.rotation.x = Math.PI / 2;
        topSide.position.set(xSide, h, goalZ + zSign * depth * 0.44);
        goalFrameParts.push(topSide);

        const rearPost = MeshBuilder.CreateCylinder(`goal_rpost_${zSign}_${xSide}`, { diameter: 0.06, height: h }, scene);
        rearPost.position.set(xSide, h * 0.5, backZ);
        goalFrameParts.push(rearPost);
      }

      // Subdivided 12x6 goal net grid for smooth elastic billowing on GOAL impact
      const netBack = MeshBuilder.CreateGround(
        `net_back_${zSign}`,
        { width: fieldDims.goalWidthM, height: h, subdivisionsX: 12, subdivisionsY: 6 },
        scene
      );
      netBack.rotation.x = -Math.PI / 2;
      netBack.position.set(0, h * 0.5, backZ);
      goalNetParts.push(netBack);

      const netTop = MeshBuilder.CreateGround(
        `net_top_${zSign}`,
        { width: fieldDims.goalWidthM, height: depth, subdivisionsX: 12, subdivisionsY: 4 },
        scene
      );
      netTop.position.set(0, h, (goalZ + backZ) * 0.5);
      goalNetParts.push(netTop);

      for (const xSide of [-halfW, halfW]) {
        const netSide = MeshBuilder.CreateGround(
          `net_side_${zSign}_${xSide}`,
          { width: depth, height: h, subdivisionsX: 6, subdivisionsY: 6 },
          scene
        );
        netSide.rotation.x = -Math.PI / 2;
        netSide.rotation.y = Math.PI / 2;
        netSide.position.set(xSide, h * 0.5, (goalZ + backZ) * 0.5);
        goalNetParts.push(netSide);
      }
    }

    dynamicGoalsMesh = Mesh.MergeMeshes(goalFrameParts, true, true, undefined, false, false);
    if (dynamicGoalsMesh) {
      dynamicGoalsMesh.name = 'maydan_goal_frames';
      dynamicGoalsMesh.parent = rootNode;
      dynamicGoalsMesh.material = postMat;
      dynamicGoalsMesh.isPickable = false;
    }

    dynamicNetsMesh = Mesh.MergeMeshes(goalNetParts, true, true, undefined, false, false);
    if (dynamicNetsMesh) {
      dynamicNetsMesh.name = 'maydan_goal_nets';
      dynamicNetsMesh.parent = rootNode;
      dynamicNetsMesh.material = netMat;
      dynamicNetsMesh.isPickable = false;
      const verts = dynamicNetsMesh.getVerticesData('position');
      if (verts && verts.length > 0) {
        netRestPositions = new Float32Array(verts);
        netAnimPositions = new Float32Array(verts);
        dynamicNetsMesh.setVerticesData('position', netAnimPositions, true);
      }
    }

    // 4 Corner Flags exactly at field corners
    const flagParts: Mesh[] = [];
    const cornerX = Math.min(TURF_CARPET_WIDTH_M * 0.48, fieldDims.pitchWidthM * 0.5);
    const cornerZ = Math.min(TURF_CARPET_LENGTH_M * 0.48, fieldDims.pitchLengthM * 0.5);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pole = MeshBuilder.CreateCylinder(`corner_pole_${sx}_${sz}`, { diameter: 0.05, height: 1.35 }, scene);
        pole.position.set(sx * cornerX, 0.675, sz * cornerZ);
        flagParts.push(pole);
      }
    }
    dynamicFlagsMesh = Mesh.MergeMeshes(flagParts, true, true, undefined, false, false);
    if (dynamicFlagsMesh) {
      dynamicFlagsMesh.name = 'maydan_corner_flags';
      dynamicFlagsMesh.parent = rootNode;
      dynamicFlagsMesh.material = ribbonMat;
      dynamicFlagsMesh.isPickable = false;
    }
  };

  // Presentation Mode Updater (clutter-free obsidian broadcast stage)
  const clutterMeshes: Array<Mesh | null | undefined> = [
    skyDome,
    accessRoad,
    mergedCity,
    mergedExteriorShell,
    mergedFacade,
    mergedRoof,
    mergedFlood,
    mergedBowl,
    concourseFascia,
    tunnelArch,
    tunnelGlow,
    mergedDugouts,
    mergedLed,
  ];

  const applyPresentationMode = (mode: StadiumPresentationMode) => {
    currentMode = mode;
    const cfg = STADIUM_PRESENTATION_CONFIGS[mode];

    scene.clearColor = Color4.FromHexString(`${cfg.clearColorHex}FF`);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogColor = Color3.FromHexString(cfg.clearColorHex);
    scene.fogDensity = cfg.fogDensity;

    hemiLight.intensity = cfg.ambientIntensity;
    keyLight.intensity = cfg.keyLightIntensity;
    fillLight.intensity = cfg.fillLightIntensity;
    rimLight.intensity = cfg.rimLightIntensity;

    // Suppress exterior stadium, crowd, billboard, city, and tunnel clutter for clean sightlines
    for (const clutter of clutterMeshes) {
      if (clutter && !clutter.isDisposed()) {
        clutter.isVisible = false;
      }
    }

    facadeMat.emissiveColor = new Color3(
      0.95 * cfg.facadeEmissiveIntensity,
      0.72 * cfg.facadeEmissiveIntensity,
      0.25 * cfg.facadeEmissiveIntensity
    );
    const floodBoost = cfg.floodlightEmissiveIntensity;
    floodMat.emissiveColor = new Color3(
      floodBoost,
      0.95 * floodBoost,
      0.82 * floodBoost
    );
    boardMat.emissiveColor = new Color3(
      0.95 * cfg.ledBoardEmissiveIntensity,
      0.80 * cfg.ledBoardEmissiveIntensity,
      0.28 * cfg.ledBoardEmissiveIntensity
    );
    crowdMat.emissiveColor = new Color3(
      0.24 * cfg.crowdVisibilityAlpha,
      0.24 * cfg.crowdVisibilityAlpha,
      0.28 * cfg.crowdVisibilityAlpha
    );
    ribbonMat.emissiveColor = new Color3(
      0.45 * cfg.crowdVisibilityAlpha,
      0.34 * cfg.crowdVisibilityAlpha,
      0.08 * cfg.crowdVisibilityAlpha
    );
    drawTurfTexture(turfTex, cfg.tacticalGridAlpha, currentFieldDims);
  };

  const applyPerformancePreset = (preset: PerformanceQualityPreset) => {
    currentPreset = preset;
    // Keep exterior roof and skyDome suppressed so clutter never pops back in on preset switches
    if (mergedRoof) {
      mergedRoof.isVisible = false;
    }
    if (skyDome) {
      skyDome.isVisible = false;
    }
    const aniso = preset === 'high' ? 8 : preset === 'balanced' ? 4 : 2;
    turfTex.anisotropicFilteringLevel = aniso;
    grassDetailTex.anisotropicFilteringLevel = aniso;
  };

  const applyFieldDimensions = (dimsNext: ArenaFieldDimensions) => {
    currentFieldDims = { ...dimsNext };
    const cfg = STADIUM_PRESENTATION_CONFIGS[currentMode];
    drawTurfTexture(turfTex, cfg.tacticalGridAlpha, currentFieldDims);
    rebuildDynamicGoalsAndFlags(currentFieldDims);
  };

  const triggerGoalNetRipple = (hitX: number, hitY: number, hitZ: number, intensity = 1.0) => {
    rippleActive = true;
    rippleTimeSec = 0;
    rippleIntensity = Math.max(0.25, Math.min(1.6, intensity));
    rippleHitX = Number.isFinite(hitX) ? hitX : 0;
    rippleHitY = Math.max(0.15, Number.isFinite(hitY) ? hitY : 1.0);
    rippleHitZ = Number.isFinite(hitZ) ? hitZ : currentFieldDims.goalLineZM;
    ripplePushZSign = rippleHitZ >= 0 ? 1 : -1;
  };

  const stepGoalNetRipple = (dtSec: number) => {
    if (!rippleActive || !dynamicNetsMesh || dynamicNetsMesh.isDisposed() || !netRestPositions || !netAnimPositions) {
      return;
    }
    rippleTimeSec += Math.max(0, Math.min(0.1, dtSec));
    const decay = Math.exp(-3.2 * rippleTimeSec);
    if (decay < 0.015 || rippleTimeSec > 1.8) {
      rippleActive = false;
      netAnimPositions.set(netRestPositions);
      dynamicNetsMesh.updateVerticesData('position', netAnimPositions);
      return;
    }
    const wavePhase = rippleTimeSec * 18.0;
    const goalLineZ = currentFieldDims.goalLineZM;
    const goalHeight = currentFieldDims.goalHeightM;
    for (let i = 0; i < netRestPositions.length; i += 3) {
      const rx = netRestPositions[i]!;
      const ry = netRestPositions[i + 1]!;
      const rz = netRestPositions[i + 2]!;
      // Only displace the struck goal end, anchored to frame posts/crossbar/turf
      if (Math.sign(rz) !== ripplePushZSign || ry <= 0.05 || ry >= goalHeight - 0.04) {
        netAnimPositions[i] = rx;
        netAnimPositions[i + 1] = ry;
        netAnimPositions[i + 2] = rz;
        continue;
      }
      const dist = Math.hypot(rx - rippleHitX, ry - rippleHitY, rz - rippleHitZ);
      const spatial = Math.exp(-dist * dist * 0.42);
      const depthFactor = Math.min(1, Math.max(0, (Math.abs(rz) - goalLineZ) / Math.max(0.2, currentFieldDims.goalDepthM)));
      const osc = Math.sin(wavePhase - dist * 3.4) * 0.35 + 0.65;
      const disp = 0.46 * rippleIntensity * decay * spatial * depthFactor * osc;
      netAnimPositions[i] = rx;
      netAnimPositions[i + 1] = ry + disp * 0.14;
      netAnimPositions[i + 2] = rz + ripplePushZSign * disp;
    }
    dynamicNetsMesh.updateVerticesData('position', netAnimPositions);
  };

  rebuildDynamicGoalsAndFlags(currentFieldDims);
  applyPresentationMode(currentMode);
  applyPerformancePreset(currentPreset);

  return {
    rootNode,
    pitchMesh,
    setPresentationMode: applyPresentationMode,
    setPerformancePreset: applyPerformancePreset,
    setFieldDimensions: applyFieldDimensions,
    triggerGoalNetRipple,
    stepGoalNetRipple,
    getArenaStats: () => ({
      stadiumMeshes:
        ownedMeshes.filter((m) => !m.isDisposed()).length +
        (dynamicGoalsMesh && !dynamicGoalsMesh.isDisposed() ? 1 : 0) +
        (dynamicNetsMesh && !dynamicNetsMesh.isDisposed() ? 1 : 0) +
        (dynamicFlagsMesh && !dynamicFlagsMesh.isDisposed() ? 1 : 0),
      mode: currentMode,
    }),
    dispose: () => {
      for (const m of ownedMeshes) {
        if (!m.isDisposed()) m.dispose();
      }
      if (dynamicGoalsMesh && !dynamicGoalsMesh.isDisposed()) dynamicGoalsMesh.dispose();
      if (dynamicNetsMesh && !dynamicNetsMesh.isDisposed()) dynamicNetsMesh.dispose();
      if (dynamicFlagsMesh && !dynamicFlagsMesh.isDisposed()) dynamicFlagsMesh.dispose();
      for (const mat of ownedMaterials) {
        mat.dispose();
      }
      for (const tex of ownedTextures) {
        tex.dispose();
      }
      if (!rootNode.isDisposed()) {
        rootNode.dispose();
      }
    },
  };
}
