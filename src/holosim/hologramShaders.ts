import * as THREE from 'three';
import { HOLOSIM_COLORS, HoloPitchTheme, PitchDimensions } from './types';

export interface HologramMaterialOptions {
  coreColor: number;
  rimColor: number;
  coreOpacity?: number;
  rimPower?: number;
  rimIntensity?: number;
}

/**
 * Custom GLSL Holographic Fresnel ShaderMaterial (MAYDAN Luxury Obsidian Standard):
 * - Translucent dark obsidian/crimson core (opacity 0.55)
 * - Sharp luminous Fresnel edge contours (rimPower = 2.3, rimIntensity = 1.9)
 * - Built-in uNearFade uniform for FPV Close-Proximity Near-Clip Fade (< 30cm)
 * - Subtle holographic vertical scanline sheen + Golden Shot boost transition
 */
export function createHologramShaderMaterial(opts: HologramMaterialOptions): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(opts.coreColor) },
      uRimColor: { value: new THREE.Color(opts.rimColor) },
      uCoreOpacity: { value: opts.coreOpacity ?? 0.55 },
      uRimPower: { value: opts.rimPower ?? 2.3 },
      uRimIntensity: { value: opts.rimIntensity ?? 1.9 },
      uNearFade: { value: 1.0 },
      uTime: { value: 0.0 },
      uGoldBoost: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      void main() {
        vNormalView = normalize(normalMatrix * normal);
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform float uCoreOpacity;
      uniform float uRimPower;
      uniform float uRimIntensity;
      uniform float uNearFade;
      uniform float uTime;
      uniform float uGoldBoost;

      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = max(dot(N, V), 0.0);
        float fresnel = pow(1.0 - ndotv, uRimPower);

        // Subtle studio holographic scanline sheen
        float scan = 0.94 + 0.06 * sin(vWorldPos.y * 44.0 - uTime * 3.4);
        vec3 goldTint = vec3(1.0, 0.84, 0.04);
        vec3 rimCol = mix(uRimColor, goldTint, uGoldBoost * 0.72);
        vec3 coreCol = mix(uCoreColor, goldTint, uGoldBoost * 0.22);

        // Rich dark translucent core + razor-sharp luminous Fresnel rim
        vec3 finalRgb = coreCol * (0.68 * scan) + rimCol * (fresnel * uRimIntensity);
        float alpha = clamp(uCoreOpacity + fresnel * 0.44, 0.0, 0.96) * uNearFade;

        if (alpha < 0.02) discard;
        gl_FragColor = vec4(finalRgb, alpha);
      }
    `,
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
  });
}

/**
 * Procedural high-contrast jersey & shorts number texture (`#10`, `#4`, etc.).
 */
export function createJerseyNumberTexture(
  jerseyNumber: number,
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 84px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(8, 9, 11, 0.96)';
    ctx.strokeText(String(jerseyNumber), 64, 68);
    ctx.fillStyle = accentHex;
    ctx.fillText(String(jerseyNumber), 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-Contrast MAYDAN Signature 3D HUD Sprite (`YOU` / `أنت`, `BLIND SPOT` / `نقطة عمياء`, `PRESS` / `ضغط`).
 * Exact MAYDAN dark matte pill (#0A0B0D, crisp border rgba(255,214,10,0.55) / team accent),
 * +40% larger bold typography & generous padding for instant readability from overview and Reels views.
 */
export function drawBadgeCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  accentHex: string,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const fontSize = text.length > 15 ? 42 : text.length > 9 ? 50 : 64;
  ctx.font = `900 ${fontSize}px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif`;
  const textW = ctx.measureText(text).width;

  const padY = 14;
  const pillW = Math.min(w - 16, Math.max(210, textW + 112));
  const pillX = (w - pillW) / 2;
  const pillH = h - padY * 2;
  const r = 30;

  // Exact MAYDAN dark matte pill surface (#0A0B0D)
  ctx.fillStyle = 'rgba(10, 11, 13, 0.94)';
  ctx.beginPath();
  ctx.roundRect(pillX, padY, pillW, pillH, r);
  ctx.fill();

  // Crisp subtle 1px-equivalent MAYDAN border (rgba(255,214,10,0.55) for gold, matching team accent for danger/solution)
  const borderStroke =
    accentHex === HOLOSIM_COLORS.danger
      ? 'rgba(255, 59, 48, 0.72)'
      : accentHex === HOLOSIM_COLORS.solution
        ? 'rgba(52, 199, 89, 0.72)'
        : 'rgba(255, 214, 10, 0.62)';
  ctx.strokeStyle = borderStroke;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Subtle top gold/accent hairline
  ctx.fillStyle = accentHex || HOLOSIM_COLORS.gold;
  ctx.fillRect(pillX + pillW * 0.24, padY + 3, pillW * 0.52, 3.5);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(5, 6, 8, 0.95)';
  ctx.strokeText(text, w / 2, h / 2 + 2);
  ctx.fillStyle = accentHex === HOLOSIM_COLORS.gold ? '#FFD60A' : '#F8FAFC';
  ctx.fillText(text, w / 2, h / 2 + 2);
}

export function createDynamicBadgeSprite(
  initialText: string,
  accentHex: string,
): {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  updateText: (nextText: string, nextAccent?: string) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 160;
  drawBadgeCanvas(canvas, initialText, accentHex);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.90, 0.82, 1);
  sprite.renderOrder = 25;

  let lastText = initialText;
  let lastAccent = accentHex;

  return {
    sprite,
    canvas,
    texture,
    updateText: (nextText: string, nextAccent?: string) => {
      const acc = nextAccent ?? lastAccent;
      if (nextText === lastText && acc === lastAccent) return;
      lastText = nextText;
      lastAccent = acc;
      drawBadgeCanvas(canvas, nextText, acc);
      texture.needsUpdate = true;
    },
  };
}

/**
 * Lightweight Additive Radial-Gradient Glow Disc CanvasTexture for flat on-pitch player glow
 * (replaces expensive post-processing UnrealBloomPass while locking 60 FPS on tablets!).
 * Tinted via material.color to #FFD60A (gold), #FF3B30 (crimson), or #34C759 (emerald).
 */
export function createPlayerGlowDiscTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft outer luminous halo radiating smoothly from player ring onto matte obsidian pitch
  const glow = ctx.createRadialGradient(c, c, 28, c, c, c - 4);
  glow.addColorStop(0.0, 'rgba(255, 255, 255, 0.14)');
  glow.addColorStop(0.36, 'rgba(255, 255, 255, 0.42)');
  glow.addColorStop(0.56, 'rgba(255, 255, 255, 0.24)');
  glow.addColorStop(0.80, 'rgba(255, 255, 255, 0.06)');
  glow.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c, c, c - 4, 0, Math.PI * 2);
  ctx.fill();

  // Crisp bright core ring embedded inside the additive disc for signature MAYDAN sharpness
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(c, c, 54, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural soft radial contact-shadow texture placed beneath every player and the ball
 * at y = 0.015 so translucent holograms stay visually grounded on Obsidian Charcoal and Dark Slate.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.80)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.38)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sleek Emerald Blind-Spot Pocket Procedural Texture (#34C759):
 * Soft emerald radial gradient (~0.22 opacity) + thin animated dashed #34C759 outline
 * that pops crisply against the Obsidian Charcoal (#141619/#1B1E23) and Dark Slate pitches.
 */
export function createBlindSpotTexture(_theme: HoloPitchTheme): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Soft Emerald radial gradient (effective ~0.22 opacity)
  const fill = ctx.createRadialGradient(c, c, 8, c, c, 108);
  fill.addColorStop(0, 'rgba(52, 199, 89, 0.30)');
  fill.addColorStop(0.58, 'rgba(52, 199, 89, 0.16)');
  fill.addColorStop(1, 'rgba(52, 199, 89, 0.0)');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(c, c, 108, 0, Math.PI * 2);
  ctx.fill();

  // Thin crisp animated dashed #34C759 outer ring
  ctx.strokeStyle = HOLOSIM_COLORS.solution;
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.arc(c, c, 104, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle inner emerald dashed target guide
  ctx.strokeStyle = 'rgba(52, 199, 89, 0.45)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([8, 10]);
  ctx.beginPath();
  ctx.arc(c, c, 62, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft Translucent Crimson Radial Gradient Texture for Defender Vision Cones (#FF3B30, opacity ~0.25).
 */
export function createVisionConeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  const grad = ctx.createRadialGradient(c, c, 6, c, c, c - 4);
  grad.addColorStop(0, 'rgba(255, 59, 48, 0.80)');
  grad.addColorStop(0.45, 'rgba(255, 59, 48, 0.42)');
  grad.addColorStop(0.86, 'rgba(255, 59, 48, 0.18)');
  grad.addColorStop(1, 'rgba(255, 59, 48, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 75, 65, 0.55)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(c, c, c - 6, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draw a crisp 5-pointed star path centered at (cx, cy) with given outer/inner radii.
 */
function traceFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRx: number,
  outerRy: number,
  innerRatio: number,
  rotationRad: number,
): void {
  const innerRx = outerRx * innerRatio;
  const innerRy = outerRy * innerRatio;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = rotationRad + (i * Math.PI) / 5 - Math.PI / 2;
    const rx = i % 2 === 0 ? outerRx : innerRx;
    const ry = i % 2 === 0 ? outerRy : innerRy;
    const x = cx + Math.cos(angle) * rx;
    const y = cy + Math.sin(angle) * ry;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Procedural Champions-Style Star-Panel Match Ball Textures (1024x512):
 * - Clean matte white base panels (#F8FAFC)
 * - Interlocking 5-pointed star panels in dark obsidian/navy (#0B132B) — ZERO trademarked logos
 * - Crisp metallic gold (#FFD60A) panel seams & star outlines
 * - Matching linear bumpMap (recessed panel seams + micro-pebble grain) & roughnessMap
 *   so rolling spin & Magnus curve read vividly in 0.25x Slow-Mo!
 */
export function createStarPanelBallTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;

  const colCanvas = document.createElement('canvas');
  colCanvas.width = w;
  colCanvas.height = h;
  const cctx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;

  // 1. Matte silver-white base panels (#D8DCE2 — never overexposed #FFFFFF)
  cctx.fillStyle = '#D8DCE2';
  cctx.fillRect(0, 0, w, h);

  // Subtle stitched-panel shading so panels never look flat
  bctx.fillStyle = '#DCDCDC';
  bctx.fillRect(0, 0, w, h);
  let grainSeed = 419283;
  bctx.fillStyle = '#C6C6C6';
  for (let i = 0; i < 4200; i++) {
    grainSeed = (grainSeed * 1664525 + 1013904223) >>> 0;
    const gx = grainSeed % w;
    grainSeed = (grainSeed * 1664525 + 1013904223) >>> 0;
    const gy = grainSeed % h;
    bctx.fillRect(gx, gy, 2, 2);
  }

  // Uniform matte roughness base (paired with material roughness: 0.65)
  rctx.fillStyle = 'rgb(255, 255, 255)';
  rctx.fillRect(0, 0, w, h);

  // Equirectangular interlocking 5-pointed star layout (bold & clearly readable even from tactical overview)
  const stars: Array<{ x: number; y: number; r: number; rot: number }> = [];
  const beltCols = 5;
  const colStep = w / beltCols;

  // Upper belt (~31° N)
  for (let i = 0; i < beltCols; i++) {
    stars.push({
      x: (i + 0.5) * colStep,
      y: h * 0.30,
      r: 68,
      rot: 0,
    });
  }
  // Lower staggered belt (~31° S)
  for (let i = 0; i <= beltCols; i++) {
    stars.push({
      x: i * colStep,
      y: h * 0.70,
      r: 68,
      rot: Math.PI,
    });
  }

  // Interlocking geometric panel seams connecting adjacent star tips
  const drawInterlockingSeams = (
    ctx: CanvasRenderingContext2D,
    strokeStyle: string,
    lineWidth: number,
  ) => {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i <= beltCols; i++) {
      const ux = (i + 0.5) * colStep;
      const lxLeft = i * colStep;
      const lxRight = (i + 1) * colStep;

      ctx.beginPath();
      ctx.moveTo(ux, h * 0.30);
      ctx.lineTo(lxLeft, h * 0.70);
      ctx.lineTo(ux + colStep, h * 0.30);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ux, h * 0.30);
      ctx.lineTo(lxRight, h * 0.70);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ux, h * 0.30);
      ctx.lineTo(ux, 0);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(lxLeft, h * 0.70);
      ctx.lineTo(lxLeft, h);
      ctx.stroke();
    }

    ctx.beginPath();
    for (let i = 0; i <= beltCols * 2; i++) {
      const ex = (i * colStep) / 2;
      const ey = h * 0.5 + (i % 2 === 0 ? -18 : 18);
      if (i === 0) ctx.moveTo(ex, ey);
      else ctx.lineTo(ex, ey);
    }
    ctx.stroke();
  };

  // Subtle dark seams + gold highlight connectors
  drawInterlockingSeams(cctx, 'rgba(11, 14, 20, 0.38)', 4.0);
  drawInterlockingSeams(bctx, '#202020', 6.5);
  drawInterlockingSeams(rctx, 'rgb(215, 215, 215)', 5.5);

  // Polar deep obsidian black star caps (#0B0E14) with thick #FFD60A gold outlines (lineWidth: 6)
  const drawPolarCaps = (
    ctx: CanvasRenderingContext2D,
    fillStyle: string,
    strokeStyle: string,
    lineWidth: number,
  ) => {
    ctx.fillStyle = fillStyle;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    for (const isTop of [true, false]) {
      ctx.beginPath();
      const baseY = isTop ? 0 : h;
      const dir = isTop ? 1 : -1;
      ctx.moveTo(0, baseY);
      for (let i = 0; i <= beltCols * 2; i++) {
        const px = (i * colStep) / 2;
        const depth = i % 2 === 0 ? 58 : 26;
        ctx.lineTo(px, baseY + dir * depth);
      }
      ctx.lineTo(w, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };

  drawPolarCaps(cctx, '#0B0E14', '#FFD60A', 6);
  drawPolarCaps(bctx, '#CECECE', '#1C1C1C', 7);
  drawPolarCaps(rctx, 'rgb(230, 230, 230)', 'rgb(205, 205, 205)', 6);

  // Draw bold interlocking 5-pointed stars: deep solid obsidian black (#0B0E14) + thick #FFD60A gold outline (lineWidth: 6)
  for (const s of stars) {
    const lat = ((s.y / h) - 0.5) * Math.PI;
    const aspectComp = 1 / Math.max(0.55, Math.cos(lat));
    const rx = s.r * aspectComp;
    const ry = s.r;

    const offsets = s.x < 105 ? [0, w] : s.x > w - 105 ? [0, -w] : [0];
    for (const ox of offsets) {
      traceFivePointStar(cctx, s.x + ox, s.y, rx, ry, 0.44, s.rot);
      cctx.fillStyle = '#0B0E14';
      cctx.fill();
      cctx.strokeStyle = '#FFD60A';
      cctx.lineWidth = 6;
      cctx.lineJoin = 'round';
      cctx.stroke();

      // Bump map: recessed dark groove around star border
      traceFivePointStar(bctx, s.x + ox, s.y, rx, ry, 0.44, s.rot);
      bctx.fillStyle = '#D4D4D4';
      bctx.fill();
      bctx.strokeStyle = '#181818';
      bctx.lineWidth = 8;
      bctx.stroke();

      // Roughness map: clean matte obsidian star
      traceFivePointStar(rctx, s.x + ox, s.y, rx, ry, 0.44, s.rot);
      rctx.fillStyle = 'rgb(232, 232, 232)';
      rctx.fill();
      rctx.strokeStyle = 'rgb(205, 205, 205)';
      rctx.lineWidth = 6;
      rctx.stroke();
    }
  }

  const colorMap = new THREE.CanvasTexture(colCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);
  colorMap.needsUpdate = true;

  // Data maps strictly stay in default NoColorSpace (linear)
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = Math.min(8, maxAnisotropy);
  roughnessMap.needsUpdate = true;

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * Adaptive Pitch Texture Generator:
 * - 'maydan_obsidian' (DEFAULT — Exact MAYDAN Luxury Identity):
 *   Matte Obsidian Charcoal with subtle horizontal mowed grass stripes alternating strictly
 *   between #141619 and #1B1E23 (ZERO glare, ZERO green/blue tint), crisp matte silver-white
 *   markings (#D1D5DB at opacity 0.42, non-blooming), and centered @maydan.6v6 watermark (opacity 0.25).
 * - 'dark_slate' (Secondary Toggle):
 *   Matte Dark Slate (#0B132B) with subtle tactical calibration grid and non-blooming markings.
 */
export function createPitchTextures(
  dims: PitchDimensions,
  maxAnisotropy: number,
  theme: HoloPitchTheme = 'maydan_obsidian',
): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 2048;
  const h = Math.max(1024, Math.round((w * dims.width) / dims.length));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (theme === 'maydan_obsidian') {
    // True Matte Obsidian Pitch matching MAYDAN HQ: alternating #101215 / #15181C mowed stripes
    const stripeCount = dims.format === '11v11' ? 16 : 10;
    const stripeH = h / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? HOLOSIM_COLORS.obsidianStripeEven : HOLOSIM_COLORS.obsidianStripeOdd;
      ctx.fillRect(0, i * stripeH, w, stripeH + 1);
    }

    // Subtle built-in radial studio vignette darkening smoothly toward outer touchlines (#0A0C0E)
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, h / w);
    const vig = ctx.createRadialGradient(0, 0, w * 0.14, 0, 0, w * 0.64);
    vig.addColorStop(0.0, 'rgba(10, 12, 14, 0.0)');
    vig.addColorStop(0.58, 'rgba(10, 12, 14, 0.22)');
    vig.addColorStop(1.0, 'rgba(10, 12, 14, 0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(-w, -w, w * 2, w * 2);
    ctx.restore();
  } else {
    // Secondary Theme: Matte Dark Slate Tactical Studio (#0B132B)
    const stripeCount = dims.format === '11v11' ? 18 : 10;
    const stripeW = w / stripeCount;
    ctx.fillStyle = HOLOSIM_COLORS.pitch;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.014)' : 'rgba(0, 0, 0, 0.022)';
      ctx.fillRect(i * stripeW, 0, stripeW, h);
    }

    // Subtle holographic calibration micro-grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.04)';
    ctx.lineWidth = 1.25;
    const gridStep = w / (dims.format === '11v11' ? 20 : 12);
    for (let x = gridStep; x < w; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = gridStep; y < h; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }

  // Helper to map meters to canvas pixels with small apron padding
  const padPx = Math.round(w * 0.022);
  const innerW = w - padPx * 2;
  const innerH = h - padPx * 2;
  const pxPerMeterX = innerW / dims.length;
  const pxPerMeterZ = innerH / dims.width;

  const mx = (metersFromLeft: number) => padPx + metersFromLeft * pxPerMeterX;

  // Razor-thin crisp silver-grey pitch lines (#9CA3AF, opacity: 0.45) — ZERO glow
  const lineAlpha = theme === 'maydan_obsidian' ? 0.45 : 0.42;
  ctx.strokeStyle = `rgba(156, 163, 175, ${lineAlpha})`;
  ctx.fillStyle = `rgba(156, 163, 175, ${lineAlpha + 0.06})`;
  ctx.lineWidth = Math.max(2.5, Math.round(w * 0.0018));

  // Outer touchlines & goal lines
  ctx.strokeRect(padPx, padPx, innerW, innerH);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(w / 2, padPx);
  ctx.lineTo(w / 2, h - padPx);
  ctx.stroke();

  // Center circle & spot (CLEAN — zero diagonal watermark inside center circle!)
  ctx.beginPath();
  ctx.ellipse(
    w / 2,
    h / 2,
    dims.centerCircleRadius * pxPerMeterX,
    dims.centerCircleRadius * pxPerMeterZ,
    0,
    0,
    Math.PI * 2,
  );
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Left & Right Penalty Boxes + Goal Areas + Penalty Spots + Penalty D-Arcs
  const penW = dims.penaltyLength * pxPerMeterX;
  const penH = dims.penaltyWidth * pxPerMeterZ;
  const goalAreaW = dims.goalAreaLength * pxPerMeterX;
  const goalAreaH = dims.goalAreaWidth * pxPerMeterZ;

  ctx.strokeRect(padPx, (h - penH) / 2, penW, penH);
  ctx.strokeRect(padPx, (h - goalAreaH) / 2, goalAreaW, goalAreaH);
  ctx.beginPath();
  ctx.arc(mx(dims.penaltySpotDist), h / 2, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeRect(w - padPx - penW, (h - penH) / 2, penW, penH);
  ctx.strokeRect(w - padPx - goalAreaW, (h - goalAreaH) / 2, goalAreaW, goalAreaH);
  ctx.beginPath();
  ctx.arc(mx(dims.length - dims.penaltySpotDist), h / 2, 5, 0, Math.PI * 2);
  ctx.fill();

  const arcR = dims.centerCircleRadius * 0.85 * pxPerMeterX;
  ctx.beginPath();
  ctx.arc(mx(dims.penaltySpotDist), h / 2, arcR, -0.68, 0.68);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(mx(dims.length - dims.penaltySpotDist), h / 2, arcR, Math.PI - 0.68, Math.PI + 0.68);
  ctx.stroke();

  // Corner arcs
  const cr = dims.cornerArcRadius * pxPerMeterX;
  const corners: Array<[number, number, number, number]> = [
    [padPx, padPx, 0, Math.PI / 2],
    [w - padPx, padPx, Math.PI / 2, Math.PI],
    [w - padPx, h - padPx, Math.PI, Math.PI * 1.5],
    [padPx, h - padPx, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, cr, a0, a1);
    ctx.stroke();
  }

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = Math.min(8, maxAnisotropy);
  colorMap.needsUpdate = true;

  // Tileable subtle matte turf micro-relief bump map (linear NoColorSpace)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  const imgData = bctx.createImageData(256, 256);
  let seed = 734219;
  for (let i = 0; i < imgData.data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = 114 + (seed & 27);
    imgData.data[i] = v;
    imgData.data[i + 1] = v;
    imgData.data[i + 2] = v;
    imgData.data[i + 3] = 255;
  }
  bctx.putImageData(imgData, 0, 0);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 10);
  bumpMap.needsUpdate = true;

  return { colorMap, bumpMap };
}
