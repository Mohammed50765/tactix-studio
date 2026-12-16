import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HoloSimAudioSynth, UploadedVoiceoverInfo } from './audioSynth';
import { BALL_RADIUS, computeNetVertexDisplacement } from './ballistics';
import {
  ATHLETE_DIMS,
  clamp,
  computeFpvHeadBob,
  computeFpvSprintFov,
  evaluateAthleteBiomechanics,
} from './biomechanics';
import {
  createBlindSpotTexture,
  createContactShadowTexture,
  createDynamicBadgeSprite,
  createPitchTextures,
  createPlayerGlowDiscTexture,
  createStarPanelBallTextures,
  createVisionConeTexture,
} from './hologramShaders';
import { getHoloDict } from './i18n';
import {
  computeCalibratedVerticalFov,
  computeVisualBallRadius,
  computeXRayCameraFrame,
  getPitchDimensions,
} from './pitchConfig';
import {
  createSharedRigGeometries,
  disposeSharedRigGeometries,
  HolographicAthleteRig,
  SharedRigGeometries,
} from './playerRig';
import { evaluateScenarioFrame, SCENARIO_DURATIONS } from './scenarios';
import {
  applyScriptDirectivesToFrame,
  ParsedScriptResult,
  parseDirectorScript,
} from './scriptDirector';
import {
  HoloCameraMode,
  HoloPitchFormat,
  HoloPitchTheme,
  HoloSimConfig,
  HoloSimHudSnapshot,
  HOLOSIM_COLORS,
  PitchDimensions,
  PlayerFrameState,
  ScenarioFrame,
  Vec2,
  Vec3,
} from './types';

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '') : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return /SwiftShader|llvmpipe|Software|Mesa/i.test(rendererStr);
  } catch {
    return true;
  }
}

interface GoalAssembly {
  group: THREE.Group;
  frameGroup: THREE.Group;
  backNetMesh: THREE.Mesh;
  backNetRestPos: Float32Array;
  side: 'right' | 'left';
  dims: PitchDimensions;
}

const BALL_TRAIL_MAX = 24;

/**
 * Build a sleek tapered 3D trajectory ribbon geometry along an array of 3D points.
 */
function createTaperedRibbonGeometry(points: Vec3[], maxHalfWidth = 0.085): THREE.BufferGeometry {
  const vecs = points.map((p) => new THREE.Vector3(p.x, Math.max(0.05, p.y), p.z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const segs = Math.min(44, Math.max(14, points.length * 2));
  const sampled = curve.getPoints(segs);
  const count = sampled.length;

  const positions = new Float32Array(count * 2 * 3);
  const colors = new Float32Array(count * 2 * 3);
  const indices: number[] = [];

  for (let i = 0; i < count; i++) {
    const p = sampled[i]!;
    const pNext = sampled[Math.min(count - 1, i + 1)]!;
    const pPrev = sampled[Math.max(0, i - 1)]!;
    const tx = pNext.x - pPrev.x;
    const tz = pNext.z - pPrev.z;
    const len = Math.hypot(tx, tz) || 1;
    // Lateral perpendicular on XZ plane
    const nx = -tz / len;
    const nz = tx / len;

    const u = i / Math.max(1, count - 1);
    // Taper from needle-thin tail (0.01m) to bold luminous head near ball
    const hw = 0.012 + Math.pow(u, 1.35) * maxHalfWidth;

    positions[i * 6] = p.x + nx * hw;
    positions[i * 6 + 1] = p.y;
    positions[i * 6 + 2] = p.z + nz * hw;

    positions[i * 6 + 3] = p.x - nx * hw;
    positions[i * 6 + 4] = p.y;
    positions[i * 6 + 5] = p.z - nz * hw;

    const intensity = 0.14 + 0.86 * (u * u);
    colors[i * 6] = intensity;
    colors[i * 6 + 1] = intensity;
    colors[i * 6 + 2] = intensity;
    colors[i * 6 + 3] = intensity;
    colors[i * 6 + 4] = intensity;
    colors[i * 6 + 5] = intensity;

    if (i < count - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Build a sleek pulsing emerald-to-gold (#34C759 -> #FFD60A) laser passing corridor ribbon
 * highlighting the narrow "impossible" passing lane during Freeze/X-Ray inspection.
 */
function createImpossibleLaserLaneGeometry(
  points: Vec3[],
  widthM = 0.36,
  pulsePhase = 0,
): THREE.BufferGeometry {
  const vecs = points.map((p) => new THREE.Vector3(p.x, Math.max(0.06, p.y), p.z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const segs = 36;
  const sampled = curve.getPoints(segs);
  const count = sampled.length;

  const positions = new Float32Array(count * 2 * 3);
  const colors = new Float32Array(count * 2 * 3);
  const indices: number[] = [];

  // #34C759 (0.204, 0.780, 0.349) -> #FFD60A (1.0, 0.839, 0.039)
  const emR = 0.204, emG = 0.78, emB = 0.349;
  const goR = 1.0, goG = 0.839, goB = 0.039;
  const hwBase = Math.max(0.08, widthM * 0.5);

  for (let i = 0; i < count; i++) {
    const p = sampled[i]!;
    const pNext = sampled[Math.min(count - 1, i + 1)]!;
    const pPrev = sampled[Math.max(0, i - 1)]!;
    const tx = pNext.x - pPrev.x;
    const tz = pNext.z - pPrev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;

    const u = i / Math.max(1, count - 1);
    const pulse = 0.72 + 0.28 * Math.sin(u * Math.PI * 5.0 - pulsePhase);
    const edgePinch = 0.7 + 0.3 * Math.sin(u * Math.PI);
    const hw = hwBase * edgePinch * (0.88 + 0.18 * pulse);

    positions[i * 6] = p.x + nx * hw;
    positions[i * 6 + 1] = p.y;
    positions[i * 6 + 2] = p.z + nz * hw;

    positions[i * 6 + 3] = p.x - nx * hw;
    positions[i * 6 + 4] = p.y;
    positions[i * 6 + 5] = p.z - nz * hw;

    const r = (emR + (goR - emR) * u) * pulse;
    const g = (emG + (goG - emG) * u) * pulse;
    const b = (emB + (goB - emB) * u) * pulse;

    colors[i * 6] = r;
    colors[i * 6 + 1] = g;
    colors[i * 6 + 2] = b;
    colors[i * 6 + 3] = r;
    colors[i * 6 + 4] = g;
    colors[i * 6 + 5] = b;

    if (i < count - 1) {
      const a = i * 2;
      const bIdx = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, bIdx, c, bIdx, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Build a crisp thin flat ribbon triangle connecting 3 tactical players (A -> B -> C -> A)
 * at y = 0.045 so passing triangles stay sharp across all WebGL GPUs and DPRs.
 */
function createPassingTriangleGeometry(tri: [Vec2, Vec2, Vec2], halfWidth = 0.048): THREE.BufferGeometry {
  const edges: Array<[Vec2, Vec2]> = [
    [tri[0], tri[1]],
    [tri[1], tri[2]],
    [tri[2], tri[0]],
  ];
  const positions = new Float32Array(edges.length * 4 * 3);
  const indices: number[] = [];
  const y = 0.046;

  for (let e = 0; e < edges.length; e++) {
    const [a, b] = edges[e]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * halfWidth;
    const nz = (dx / len) * halfWidth;

    const baseV = e * 4;
    const baseF = baseV * 3;
    positions[baseF] = a.x + nx;
    positions[baseF + 1] = y;
    positions[baseF + 2] = a.z + nz;

    positions[baseF + 3] = a.x - nx;
    positions[baseF + 4] = y;
    positions[baseF + 5] = a.z - nz;

    positions[baseF + 6] = b.x + nx;
    positions[baseF + 7] = y;
    positions[baseF + 8] = b.z + nz;

    positions[baseF + 9] = b.x - nx;
    positions[baseF + 10] = y;
    positions[baseF + 11] = b.z - nz;

    indices.push(baseV, baseV + 1, baseV + 2, baseV + 1, baseV + 3, baseV + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

export class HoloSimEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snap: HoloSimHudSnapshot) => void;
  private readonly onSelectPlayerForFpv: (playerId: string) => void;

  private readonly isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;

  private readonly audio = new HoloSimAudioSynth();
  private readonly rigGeos: SharedRigGeometries;
  private readonly contactShadowTex: THREE.CanvasTexture;
  private readonly contactShadowMat: THREE.MeshBasicMaterial;
  private readonly glowDiscTex: THREE.CanvasTexture;
  private readonly visionConeTex: THREE.CanvasTexture;
  private blindSpotTex: THREE.CanvasTexture;
  private readonly rigs = new Map<string, HolographicAthleteRig>();
  private interactables: THREE.Object3D[] = [];

  // Dynamic Pitch & Goals
  private pitchGroup = new THREE.Group();
  private goals: GoalAssembly[] = [];
  private builtPitchFormat: HoloPitchFormat | null = null;
  private builtPitchTheme: HoloPitchTheme | null = null;

  // Star-Panel Match Ball & Tapered Curved Trajectory Ribbon
  private ballGroup = new THREE.Group();
  private ballMesh!: THREE.Mesh;
  private ballShadow!: THREE.Mesh;
  private ballAuraMat!: THREE.MeshBasicMaterial;
  private ballCurrentScale = 1.0;
  private ballTrailHistory: Array<{ x: number; y: number; z: number; t: number }> = [];
  private ballRibbonMesh!: THREE.Mesh;
  private ballRibbonMat!: THREE.MeshBasicMaterial;
  private lastBallTrailTime = -1;

  // Telemetry Pools
  private telemetryGroup = new THREE.Group();
  private visionConeMeshes: THREE.Mesh[] = [];
  private blindSpotMeshes: Array<{ mesh: THREE.Mesh; badge: ReturnType<typeof createDynamicBadgeSprite> }> = [];
  private momentumArrows: THREE.ArrowHelper[] = [];
  private arcMeshes: THREE.Mesh[] = [];
  private passingTriangleMeshes: THREE.Mesh[] = [];
  private impossibleLaneMeshes: THREE.Mesh[] = [];

  // Simulation, Script Director & Playback State
  private config: HoloSimConfig;
  private parsedScript: ParsedScriptResult;
  private simTime = 0;
  private playing = true;
  private manualFreeze = false;
  private lastWallMs = 0;
  private hudEmitAccum = 0;
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private suggestLiteCapture = false;
  private litePromptDismissed = false;

  // Camera Director smooth state
  private camPos = new THREE.Vector3(-12, 10, 16);
  private camLook = new THREE.Vector3(2, 0.8, 0);
  private targetCamPos = new THREE.Vector3(-12, 10, 16);
  private targetCamLook = new THREE.Vector3(2, 0.8, 0);
  private userOrbiting = false;
  private lastResolvedCamMode: Exclude<HoloCameraMode, 'auto'> = 'broadcast';
  private pointerDownPos = { x: 0, y: 0 };

  // Pre-allocated scratch math (zero per-frame GC churn)
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly tmpVecA = new THREE.Vector3();

  // Loop, recording pass & lifecycle guards
  private rafId: number | null = null;
  private timerId: number | null = null;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId: number | null = null;
  private webglError: string | null = null;
  private recordingActive = false;
  private onPostRenderFrame: ((snap: HoloSimHudSnapshot) => void) | null = null;
  private onRecordingComplete: (() => void) | null = null;

  constructor(
    container: HTMLElement,
    initialConfig: HoloSimConfig,
    onHudUpdate: (snap: HoloSimHudSnapshot) => void,
    onSelectPlayerForFpv: (playerId: string) => void,
  ) {
    this.container = container;
    this.config = { ...initialConfig };
    this.parsedScript = parseDirectorScript(initialConfig.activeScriptText);
    this.onHudUpdate = onHudUpdate;
    this.onSelectPlayerForFpv = onSelectPlayerForFpv;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.rigGeos = createSharedRigGeometries();
    this.contactShadowTex = createContactShadowTexture();
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    this.glowDiscTex = createPlayerGlowDiscTexture();
    this.visionConeTex = createVisionConeTexture();
    this.blindSpotTex = createBlindSpotTexture(this.config.pitchTheme);

    this.initScene();
    this.buildPitch(this.config.pitchFormat, this.config.pitchTheme);
    this.buildBall();
    this.buildTelemetryPools();
    this.bindEvents();
    this.audio.setEnabled(this.config.audioEnabled);

    // Pre-warm shaders once on real GPUs (skip on software WebGL)
    if (!this.isSoftwareGl && this.renderer) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastWallMs = performance.now();
    const initialFrame = this.evaluateCurrentFrame();
    this.applyScenarioFrame(initialFrame, 0);
    this.renderNow();
    this.emitHud(initialFrame, true);
    this.scheduleNextFrame();
  }

  private initScene(): void {
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);

    this.scene = new THREE.Scene();
    this.applySceneAtmosphere(this.config.pitchTheme);

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.12, 260);
    this.camera.position.copy(this.camPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.resolvePixelRatio());
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.90;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'holosim-webgl-canvas');
    this.container.appendChild(canvas);

    // Clean, balanced studio lighting strictly for the Star-Panel ball & matte goalposts (pitch floor is MeshBasicMaterial -> never turns grey!)
    const ambient = new THREE.AmbientLight(0xffffff, 0.15);
    this.scene.add(ambient);

    const keyDir = new THREE.DirectionalLight(0xffffff, 1.45);
    keyDir.position.set(14, 28, 12);
    this.scene.add(keyDir);

    const rimDir = new THREE.DirectionalLight(0xcbd5e1, 0.55);
    rimDir.position.set(-18, 14, -14);
    this.scene.add(rimDir);

    // 360° touch/mouse OrbitControls for free coaching inspection
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 145;
    this.controls.addEventListener('start', () => {
      this.userOrbiting = true;
    });

    this.scene.add(this.pitchGroup);
    this.scene.add(this.ballGroup);
    this.scene.add(this.telemetryGroup);
  }

  private applySceneAtmosphere(theme: HoloPitchTheme): void {
    // Pure black studio void (#050608) with ZERO FogExp2 so screen never washes out grey!
    this.scene.fog = null;
    if (theme === 'maydan_obsidian') {
      this.scene.background = new THREE.Color(HOLOSIM_COLORS.obsidianBgHex);
    } else {
      this.scene.background = new THREE.Color(HOLOSIM_COLORS.pitchHex);
    }
  }

  private resolvePixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const cap = this.config.liteCaptureMode ? 1.5 : 2.0;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  private buildPitch(format: HoloPitchFormat, theme: HoloPitchTheme): void {
    if (this.builtPitchFormat === format && this.builtPitchTheme === theme) return;
    this.builtPitchFormat = format;
    this.builtPitchTheme = theme;

    this.applySceneAtmosphere(theme);

    // Clean previous pitch & goal GPU buffers
    this.disposeGroupChildren(this.pitchGroup);
    this.goals = [];

    const dims = getPitchDimensions(format);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { colorMap, bumpMap } = createPitchTextures(dims, maxAniso, theme);
    // Bump map unused on unlit matte MeshBasicMaterial — dispose immediately so zero GPU memory leaks
    bumpMap.dispose();

    // Extended pure black void surround (#050608) — MeshBasicMaterial can NEVER turn grey!
    const surroundGeo = new THREE.PlaneGeometry(dims.length * 6.0, dims.width * 6.0, 1, 1);
    surroundGeo.rotateX(-Math.PI / 2);
    const surroundMat = new THREE.MeshBasicMaterial({
      color: theme === 'maydan_obsidian' ? HOLOSIM_COLORS.obsidianBgHex : HOLOSIM_COLORS.pitchHex,
      toneMapped: false,
    });
    const surround = new THREE.Mesh(surroundGeo, surroundMat);
    surround.position.y = -0.04;
    this.pitchGroup.add(surround);

    // Primary Pitch Surface: True Matte Obsidian MeshBasicMaterial (#101215/#15181C + built-in radial #0A0C0E vignette)
    // Guarantees exact MAYDAN dark obsidian appearance at EVERY camera angle with ZERO grey wash-out!
    const pitchPad = 1.045;
    const pitchGeo = new THREE.PlaneGeometry(dims.length * pitchPad, dims.width * pitchPad, 1, 1);
    pitchGeo.rotateX(-Math.PI / 2);
    const pitchMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: colorMap,
      toneMapped: false,
    });
    const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
    pitchMesh.position.y = 0;
    this.pitchGroup.add(pitchMesh);

    // Build Left and Right Parametric Goals with Matte White Goalposts (#CBD5E1) & Subtle Dark Nets
    this.goals.push(this.createGoalAssembly('right', dims));
    this.goals.push(this.createGoalAssembly('left', dims));
  }

  private refreshBlindSpotThemeTexture(theme: HoloPitchTheme): void {
    const nextTex = createBlindSpotTexture(theme);
    for (const slot of this.blindSpotMeshes) {
      const mat = slot.mesh.material as THREE.MeshBasicMaterial;
      mat.map = nextTex;
      mat.needsUpdate = true;
    }
    this.blindSpotTex.dispose();
    this.blindSpotTex = nextTex;
  }

  private createGoalAssembly(side: 'right' | 'left', dims: PitchDimensions): GoalAssembly {
    const dir = side === 'right' ? 1 : -1;
    const goalX = (dims.length / 2) * dir;
    const halfW = dims.goalWidth / 2;
    const h = dims.goalHeight;
    const d = dims.goalDepth;
    const postR = 0.055;

    const group = new THREE.Group();
    group.position.set(goalX, 0, 0);

    const frameGroup = new THREE.Group();
    group.add(frameGroup);

    // Clean matte white goalposts & crossbars (#CBD5E1) — ZERO glow
    const postMat = new THREE.MeshStandardMaterial({
      color: HOLOSIM_COLORS.goalpostWhiteHex,
      roughness: 0.78,
      metalness: 0.04,
      emissive: 0x000000,
      emissiveIntensity: 0,
      toneMapped: true,
    });

    const postGeo = new THREE.CylinderGeometry(postR, postR, h, 12);
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(0, h / 2, -halfW);
    frameGroup.add(leftPost);

    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(0, h / 2, halfW);
    frameGroup.add(rightPost);

    const barGeo = new THREE.CylinderGeometry(postR, postR, dims.goalWidth + postR * 2, 12);
    barGeo.rotateX(Math.PI / 2);
    const crossbar = new THREE.Mesh(barGeo, postMat);
    crossbar.position.set(0, h, 0);
    frameGroup.add(crossbar);

    const stanchionGeo = new THREE.CylinderGeometry(0.032, 0.032, d, 8);
    stanchionGeo.rotateZ(Math.PI / 2);
    for (const zPos of [-halfW, halfW]) {
      const topBar = new THREE.Mesh(stanchionGeo, postMat);
      topBar.position.set(dir * d * 0.5, h, zPos);
      frameGroup.add(topBar);
      const botBar = new THREE.Mesh(stanchionGeo, postMat);
      botBar.position.set(dir * d * 0.5, 0.03, zPos);
      frameGroup.add(botBar);
    }

    // Dark subtle non-glowing net mesh (#4B5563)
    const netMat = new THREE.MeshBasicMaterial({
      color: 0x4b5563,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
      toneMapped: true,
    });

    const backNetGeo = new THREE.PlaneGeometry(dims.goalWidth, h, 18, 12);
    backNetGeo.rotateY(side === 'right' ? -Math.PI / 2 : Math.PI / 2);
    const backNetMesh = new THREE.Mesh(backNetGeo, netMat);
    backNetMesh.position.set(dir * d, h / 2, 0);
    group.add(backNetMesh);

    const restCopy = new Float32Array((backNetGeo.getAttribute('position') as THREE.BufferAttribute).array);

    const sideNetGeo = new THREE.PlaneGeometry(d, h, 8, 8);
    const leftNet = new THREE.Mesh(sideNetGeo, netMat);
    leftNet.position.set(dir * d * 0.5, h / 2, -halfW);
    group.add(leftNet);

    const rightNet = new THREE.Mesh(sideNetGeo, netMat);
    rightNet.position.set(dir * d * 0.5, h / 2, halfW);
    group.add(rightNet);

    const topNetGeo = new THREE.PlaneGeometry(d, dims.goalWidth, 8, 12);
    topNetGeo.rotateX(Math.PI / 2);
    const topNet = new THREE.Mesh(topNetGeo, netMat);
    topNet.position.set(dir * d * 0.5, h, 0);
    group.add(topNet);

    this.pitchGroup.add(group);

    return {
      group,
      frameGroup,
      backNetMesh,
      backNetRestPos: restCopy,
      side,
      dims,
    };
  }

  private buildBall(): void {
    // Crisp, Unmistakable Star-Panel Football: matte #D8DCE2 base, solid #0B0E14 stars, thick #FFD60A outlines (lineWidth: 6)
    // ZERO glow spheres, ZERO point lights, ZERO emissive!
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { colorMap, bumpMap, roughnessMap } = createStarPanelBallTextures(maxAniso);
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 32, 24);
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: colorMap,
      bumpMap,
      bumpScale: 0.014,
      roughnessMap,
      roughness: 0.65,
      metalness: 0.05,
      emissive: 0x000000,
      emissiveIntensity: 0,
      toneMapped: true,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballGroup.add(this.ballMesh);

    const ballShadowGeo = new THREE.CircleGeometry(0.24, 16);
    ballShadowGeo.rotateX(-Math.PI / 2);
    this.ballShadow = new THREE.Mesh(ballShadowGeo, this.contactShadowMat);
    this.ballShadow.position.y = 0.016;
    this.ballGroup.add(this.ballShadow);

    // Thin flat #FFD60A ring strictly on the pitch underneath the ball
    const auraGeo = new THREE.RingGeometry(0.24, 0.30, 32);
    auraGeo.rotateX(-Math.PI / 2);
    this.ballAuraMat = new THREE.MeshBasicMaterial({
      color: HOLOSIM_COLORS.goldHex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const aura = new THREE.Mesh(auraGeo, this.ballAuraMat);
    aura.position.y = 0.026;
    aura.name = 'ball_aura';
    this.ballGroup.add(aura);

    // Live Tapered Curved Ball Trajectory Ribbon trailing dribbles, passes & shots
    this.ballRibbonMat = new THREE.MeshBasicMaterial({
      color: HOLOSIM_COLORS.goldHex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ballRibbonMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.ballRibbonMat);
    this.ballRibbonMesh.visible = false;
    this.ballRibbonMesh.frustumCulled = false;
    this.ballRibbonMesh.renderOrder = 7;
    this.ballGroup.add(this.ballRibbonMesh);
  }

  private buildTelemetryPools(): void {
    // 4 pooled Soft Crimson Gradient Vision Cones (#FF3B30, opacity ~0.28)
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.CircleGeometry(1, 28, -0.52, 1.04);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: this.visionConeTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = 0.032;
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.telemetryGroup.add(mesh);
      this.visionConeMeshes.push(mesh);
    }

    // 2 pooled Adaptive Blind-Spot Pockets (radial glow + animated dashed border) with bilingual sprite
    for (let i = 0; i < 2; i++) {
      const geo = new THREE.PlaneGeometry(2.2, 2.2);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: this.blindSpotTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = 0.036;
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.telemetryGroup.add(mesh);

      const badge = createDynamicBadgeSprite('BLIND SPOT', HOLOSIM_COLORS.solution);
      badge.sprite.scale.set(2.95, 0.84, 1);
      badge.sprite.visible = false;
      this.telemetryGroup.add(badge.sprite);
      this.blindSpotMeshes.push({ mesh, badge });
    }

    // 4 pooled Sharp Red Defender Momentum / Pressure Arrows (#FF3B30)
    for (let i = 0; i < 4; i++) {
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 0.12, 0),
        2,
        HOLOSIM_COLORS.dangerHex,
        0.44,
        0.24,
      );
      arrow.visible = false;
      this.telemetryGroup.add(arrow);
      this.momentumArrows.push(arrow);
    }

    // 3 pooled Tapered Curved Trajectory / Shot Arc Ribbons
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.BufferGeometry();
      const mat = new THREE.MeshBasicMaterial({
        color: HOLOSIM_COLORS.goldHex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 8;
      this.telemetryGroup.add(mesh);
      this.arcMeshes.push(mesh);
    }

    // 2 pooled Crisp Thin Emerald Green Passing-Triangle Overlays (#34C759, opacity 0.75)
    for (let i = 0; i < 2; i++) {
      const geo = new THREE.BufferGeometry();
      const mat = new THREE.MeshBasicMaterial({
        color: HOLOSIM_COLORS.solutionHex,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.telemetryGroup.add(mesh);
      this.passingTriangleMeshes.push(mesh);
    }

    // 3 pooled Sleek Pulsing Emerald-Gold Impossible Passing Lane Lasers (#34C759 -> #FFD60A)
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.BufferGeometry();
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 9;
      this.telemetryGroup.add(mesh);
      this.impossibleLaneMeshes.push(mesh);
    }
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed || this.resizeRafId !== null) return;
      this.resizeRafId = requestAnimationFrame(() => {
        this.resizeRafId = null;
        if (!this.disposed) this.handleResize();
      });
    });
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moveDist > 8) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    const hit = hits[0];
    if (hit && typeof hit.object.userData.playerId === 'string') {
      this.userOrbiting = false;
      this.onSelectPlayerForFpv(hit.object.userData.playerId);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglError = 'WebGL context lost';
    this.emitHud(this.evaluateCurrentFrame(), true);
  };

  private handleContextRestored = (): void => {
    this.webglError = null;
    this.emitHud(this.evaluateCurrentFrame(), true);
  };

  public handleResize = (): void => {
    if (this.disposed || !this.renderer) return;
    const w = Math.max(200, this.container.clientWidth || window.innerWidth);
    const h = Math.max(200, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(this.resolvePixelRatio());
    if (this.scene && this.controls) {
      const frame = this.evaluateCurrentFrame();
      this.updateCameraDirector(frame, 0);
      this.renderNow();
    }
  };

  public updateConfig(next: HoloSimConfig): void {
    const scenarioChanged = next.scenarioId !== this.config.scenarioId;
    const formatChanged = next.pitchFormat !== this.config.pitchFormat;
    const themeChanged = next.pitchTheme !== this.config.pitchTheme;
    const scriptChanged = next.activeScriptText !== this.config.activeScriptText;
    const liteChanged = next.liteCaptureMode !== this.config.liteCaptureMode;
    const camChanged =
      next.cameraMode !== this.config.cameraMode ||
      next.fpvTargetPlayerId !== this.config.fpvTargetPlayerId;
    const aspectChanged = next.aspectMode !== this.config.aspectMode;
    const audioChanged = next.audioEnabled !== this.config.audioEnabled;

    this.config = { ...next };

    if (scriptChanged) {
      this.parsedScript = parseDirectorScript(next.activeScriptText);
    }

    if (formatChanged || themeChanged) {
      this.buildPitch(next.pitchFormat, next.pitchTheme);
      if (themeChanged) {
        this.refreshBlindSpotThemeTexture(next.pitchTheme);
      }
      if (formatChanged) {
        // Re-frame camera cleanly when pitch dimensions change (e.g. 11v11 -> 6v6/7v7)
        this.userOrbiting = false;
      }
    }

    if (scenarioChanged) {
      this.simTime = 0;
      this.manualFreeze = false;
      this.playing = true;
      this.userOrbiting = false;
      this.clearAllRigs();
      this.clearBallTrail();
      this.audio.stopVoiceover();
      this.audio.resetTimeline();
      if (this.audio.hasVoiceover()) {
        this.audio.startVoiceoverAt(0);
      }
    }

    if (camChanged) {
      this.userOrbiting = false;
    }

    if (liteChanged) {
      this.renderer.setPixelRatio(this.resolvePixelRatio());
      if (next.liteCaptureMode) {
        this.suggestLiteCapture = false;
      }
    }

    if (aspectChanged) {
      requestAnimationFrame(() => this.handleResize());
    }

    if (audioChanged) {
      this.audio.setEnabled(next.audioEnabled);
      if (next.audioEnabled) {
        this.audio.playActivationConfirm();
      }
    }

    // Immediate zero-reload re-evaluation + synchronous frame render (preserves exact simTime on [EN | عربي] and Theme toggle!)
    const frame = this.evaluateCurrentFrame();
    this.applyScenarioFrame(frame, 0);
    this.renderNow();
    this.emitHud(frame, true);
  }

  public setPlaying(playing: boolean): void {
    this.playing = playing;
    if (playing) {
      this.manualFreeze = false;
      this.audio.startVoiceoverAt(this.simTime);
    } else {
      this.audio.stopVoiceover();
    }
    this.emitHud(this.evaluateCurrentFrame(), true);
  }

  public toggleFreeze(): void {
    this.manualFreeze = !this.manualFreeze;
    if (this.manualFreeze) {
      this.audio.stopVoiceover();
    } else if (this.playing) {
      this.audio.startVoiceoverAt(this.simTime);
    }
    this.emitHud(this.evaluateCurrentFrame(), true);
  }

  public seekTo(timeSec: number): void {
    const dur = SCENARIO_DURATIONS[this.config.scenarioId];
    this.simTime = clamp(timeSec, 0, dur);
    this.rigs.forEach((r) => r.clearTrail());
    this.clearBallTrail();
    this.audio.stopVoiceover();
    this.audio.resetTimeline();
    if (this.playing && !this.manualFreeze && this.audio.hasVoiceover()) {
      this.audio.startVoiceoverAt(this.simTime);
    }
    const frame = this.evaluateCurrentFrame();
    this.applyScenarioFrame(frame, 0);
    this.renderNow();
    this.emitHud(frame, true);
  }

  public restart(): void {
    this.manualFreeze = false;
    this.playing = true;
    this.userOrbiting = false;
    this.seekTo(0);
  }

  public async loadVoiceoverFile(file: File): Promise<UploadedVoiceoverInfo> {
    const info = await this.audio.loadVoiceoverFile(file);
    return info;
  }

  public clearVoiceover(): void {
    this.audio.clearVoiceover();
  }

  public getVoiceoverInfo(): UploadedVoiceoverInfo | null {
    return this.audio.getVoiceoverInfo();
  }

  public getVoiceoverBuffer(): AudioBuffer | null {
    return this.audio.getVoiceoverBuffer();
  }

  public dismissLitePrompt(): void {
    this.litePromptDismissed = true;
    this.suggestLiteCapture = false;
    this.emitHud(this.evaluateCurrentFrame(), true);
  }

  public getCurrentSimTime(): number {
    return this.simTime;
  }

  public getWebGLCanvas(): HTMLCanvasElement | null {
    return this.renderer ? this.renderer.domElement : null;
  }

  public getAudioMediaStream(): MediaStream | null {
    return this.audio.getMediaStream();
  }

  /**
   * Begin a single automated pass from t = 0.0s to duration for direct video recording.
   * Calls `onPostRender` synchronously after every WebGL render so the 2D composite canvas
   * captures a fresh frame with zero black-frame flickers.
   */
  public startRecordingPass(
    onPostRender: (snap: HoloSimHudSnapshot) => void,
    onComplete: () => void,
  ): void {
    this.recordingActive = true;
    this.onPostRenderFrame = onPostRender;
    this.onRecordingComplete = onComplete;
    this.manualFreeze = false;
    this.playing = true;
    this.userOrbiting = false;
    this.lastWallMs = performance.now();
    this.seekTo(0);
    const snap = this.buildHudSnapshot(this.evaluateCurrentFrame());
    onPostRender(snap);
  }

  public stopRecordingPass(): void {
    this.recordingActive = false;
    this.onPostRenderFrame = null;
    this.onRecordingComplete = null;
    this.audio.stopVoiceover();
  }

  private buildEvalOpts() {
    return {
      scenarioId: this.config.scenarioId,
      pitchFormat: this.config.pitchFormat,
      simTime: this.simTime,
      multiverseEnabled: this.config.multiverseEnabled,
      decisionTimerEnabled: this.config.decisionTimerEnabled,
      customFormation: this.config.customFormation,
    };
  }

  private evaluateCurrentFrame(): ScenarioFrame {
    const base = evaluateScenarioFrame(this.buildEvalOpts());
    if (this.config.scriptActive && this.parsedScript.valid && this.parsedScript.commands.length > 0) {
      const dims = getPitchDimensions(this.config.pitchFormat);
      return applyScriptDirectivesToFrame(base, this.parsedScript, dims, {
        multiverseEnabled: this.config.multiverseEnabled,
        decisionTimerEnabled: this.config.decisionTimerEnabled,
      });
    }
    return base;
  }

  private clearAllRigs(): void {
    this.rigs.forEach((rig) => {
      this.scene.remove(rig.root);
      this.scene.remove(rig.trailMesh);
      rig.dispose();
    });
    this.rigs.clear();
    this.interactables = [];
  }

  private clearBallTrail(): void {
    this.ballTrailHistory.length = 0;
    this.lastBallTrailTime = -1;
    if (this.ballRibbonMesh) {
      this.ballRibbonMesh.visible = false;
    }
  }

  private syncRigs(players: PlayerFrameState[]): void {
    const activeIds = new Set(players.map((p) => p.id));

    for (const [id, rig] of this.rigs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(rig.root);
        this.scene.remove(rig.trailMesh);
        rig.dispose();
        this.rigs.delete(id);
      }
    }

    let rebuiltInteractables = false;
    for (const p of players) {
      if (!this.rigs.has(p.id)) {
        const rig = new HolographicAthleteRig(
          p.id,
          p.number,
          p.team,
          p.cloneKind,
          this.rigGeos,
          this.contactShadowMat,
          this.glowDiscTex,
        );
        this.rigs.set(p.id, rig);
        this.scene.add(rig.root);
        this.scene.add(rig.trailMesh);
        rebuiltInteractables = true;
      }
    }

    if (rebuiltInteractables || this.interactables.length !== this.rigs.size) {
      this.interactables = Array.from(this.rigs.values()).map((r) => r.hitboxMesh);
    }
  }

  private applyScenarioFrame(frame: ScenarioFrame, wallDt: number): void {
    const dict = getHoloDict(this.config.lang);
    this.syncRigs(frame.players);

    this.updateCameraDirector(frame, wallDt);

    const camAlt = this.camera.position.y;
    const isFpvNow = this.lastResolvedCamMode === 'fpv';

    for (const p of frame.players) {
      const rig = this.rigs.get(p.id);
      if (!rig) continue;

      const pose = evaluateAthleteBiomechanics(p, frame.simTime, camAlt);

      let badgeLabel: string | null = null;
      if (p.badgeKey === 'you') badgeLabel = dict.hud3d.you;
      else if (p.badgeKey === 'press') badgeLabel = dict.hud3d.press;
      else if (p.badgeKey === 'wrong') badgeLabel = dict.hud3d.wrongClone;
      else if (p.badgeKey === 'optimal') badgeLabel = dict.hud3d.optimalClone;
      else if (p.badgeKey === 'red_x') badgeLabel = dict.hud3d.redX;
      else if (p.badgeKey === 'statue') badgeLabel = dict.hud3d.statue;

      // FPV Close-Proximity Occlusion: Near-Clip Fade < 30 cm from lens, plus hide own focal body in FPV
      let nearFade = 1.0;
      if (isFpvNow) {
        const fpvId = this.config.fpvTargetPlayerId || frame.autoCamera.focalPlayerId;
        if (p.id === fpvId) {
          nearFade = 0.0;
        } else {
          this.tmpVecA.set(p.position.x, ATHLETE_DIMS.eyeHeight * 0.85, p.position.z);
          const distToLens = this.camera.position.distanceTo(this.tmpVecA);
          if (distToLens < 0.75) {
            nearFade = clamp((distToLens - 0.18) / 0.57, 0.08, 1.0);
          }
        }
      }

      rig.applyState(p, pose, frame.simTime, this.config.visorEnabled, badgeLabel, nearFade);
    }

    // Smooth camera-aware ball radius (0.34m tactical / 0.22m FPV), OR exact realistic radius override (0.14m on Magic Half-Turn)
    const targetBallScale =
      frame.ballRadiusOverrideM !== undefined
        ? frame.ballRadiusOverrideM / BALL_RADIUS
        : computeVisualBallRadius(this.lastResolvedCamMode) / BALL_RADIUS;
    const scaleAlpha = wallDt > 0 && frame.ballRadiusOverrideM === undefined ? 1 - Math.exp(-8 * wallDt) : 1;
    this.ballCurrentScale = THREE.MathUtils.lerp(this.ballCurrentScale, targetBallScale, scaleAlpha);
    this.ballMesh.scale.setScalar(this.ballCurrentScale);

    // STRICT GROUNDED BALL PHYSICS: clamp ground dribbles/passes strictly to y = BALL_RADIUS * visualScale
    // (zero micro-bouncing unless ball is in flight or has explicit vertical velocity vy > 0)
    const groundedBallY = BALL_RADIUS * this.ballCurrentScale;
    const isAirborne = frame.ball.inFlight || frame.ball.velocity.y > 0.05 || frame.ball.position.y > BALL_RADIUS + 0.03;
    const renderBallY = isAirborne ? Math.max(groundedBallY, frame.ball.position.y) : groundedBallY;

    this.ballMesh.position.set(frame.ball.position.x, renderBallY, frame.ball.position.z);
    if (frame.ball.inFlight && wallDt > 0) {
      const sp = frame.ball.spin;
      const spinMag = Math.hypot(sp.x, sp.y, sp.z);
      if (spinMag > 0.5) {
        const effScale = frame.timeScaleOverride ?? frame.scriptSpeedOverride ?? this.config.speed;
        this.tmpVecA.set(sp.x / spinMag, sp.y / spinMag, sp.z / spinMag);
        this.ballMesh.rotateOnWorldAxis(this.tmpVecA, spinMag * wallDt * Math.max(0.18, effScale));
      }
    } else if (frame.ball.rollAngleDelta > 1e-4) {
      const vx = frame.ball.velocity.x;
      const vz = frame.ball.velocity.z;
      const hSpeed = Math.hypot(vx, vz);
      if (hSpeed > 0.1) {
        this.tmpVecA.set(-vz / hSpeed, 0, vx / hSpeed).normalize();
        this.ballMesh.rotateOnWorldAxis(this.tmpVecA, frame.ball.rollAngleDelta);
      }
    }
    this.ballShadow.position.set(frame.ball.position.x, 0.016, frame.ball.position.z);
    const ballShadowScale = clamp(1 - Math.max(0, renderBallY - groundedBallY) * 0.14, 0.45, 1.0) * this.ballCurrentScale;
    this.ballShadow.scale.setScalar(ballShadowScale);

    const aura = this.ballGroup.getObjectByName('ball_aura');
    if (aura) {
      aura.position.set(frame.ball.position.x, 0.026, frame.ball.position.z);
      aura.scale.setScalar(this.ballCurrentScale);
    }
    this.ballAuraMat.color.setHex(HOLOSIM_COLORS.goldHex);

    this.updateBallTrajectoryRibbon(frame);
    this.updateGoalsDeformation(frame);
    this.updateTelemetry(frame, dict.hud3d.blindSpot);
    if (this.playing && !this.manualFreeze) {
      this.audio.syncFrame(frame);
    }
  }

  private updateBallTrajectoryRibbon(frame: ScenarioFrame): void {
    const t = frame.simTime;
    if (this.lastBallTrailTime >= 0 && (t < this.lastBallTrailTime - 0.05 || t - this.lastBallTrailTime > 0.6)) {
      this.ballTrailHistory.length = 0;
    }
    this.lastBallTrailTime = t;

    const bSpeed = Math.hypot(frame.ball.velocity.x, frame.ball.velocity.y, frame.ball.velocity.z);
    if (bSpeed > 1.2 || frame.ball.inFlight) {
      const prev = this.ballTrailHistory[this.ballTrailHistory.length - 1];
      const moved =
        !prev ||
        Math.hypot(
          frame.ball.position.x - prev.x,
          frame.ball.position.y - prev.y,
          frame.ball.position.z - prev.z,
        ) > 0.12;
      if (moved) {
        this.ballTrailHistory.push({
          x: frame.ball.position.x,
          y: Math.max(0.06, frame.ball.position.y),
          z: frame.ball.position.z,
          t,
        });
        while (this.ballTrailHistory.length > BALL_TRAIL_MAX) {
          this.ballTrailHistory.shift();
        }
      }
    }

    while (this.ballTrailHistory.length > 0 && t - this.ballTrailHistory[0]!.t > 0.72) {
      this.ballTrailHistory.shift();
    }

    // Prefer explicit aerodynamic shot trail when ball is in flight; otherwise use rolling dribble/pass trail
    const pts: Vec3[] =
      frame.ball.inFlight && frame.ball.trailPoints.length >= 3
        ? frame.ball.trailPoints
        : this.ballTrailHistory;

    if (pts.length < 3) {
      this.ballRibbonMesh.visible = false;
      return;
    }

    this.ballRibbonMesh.visible = true;
    this.ballRibbonMesh.geometry.dispose();
    this.ballRibbonMesh.geometry = createTaperedRibbonGeometry(pts, frame.ball.inFlight ? 0.095 : 0.068);
    this.ballRibbonMat.color.setHex(
      frame.ball.auraMode === 'red'
        ? HOLOSIM_COLORS.dangerHex
        : frame.ball.auraMode === 'green'
          ? HOLOSIM_COLORS.solutionHex
          : HOLOSIM_COLORS.goldHex,
    );
  }

  private updateGoalsDeformation(frame: ScenarioFrame): void {
    for (const goal of this.goals) {
      if (frame.woodwork && frame.woodwork.active && frame.woodwork.goalSide === goal.side) {
        const vib = Math.sin(frame.woodwork.vibrationTime * 68) * Math.exp(-6.5 * frame.woodwork.vibrationTime) * 0.035;
        goal.frameGroup.position.set(vib, vib * 0.4, vib * 0.6);
      } else {
        goal.frameGroup.position.set(0, 0, 0);
      }

      const posAttr = goal.backNetMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const rest = goal.backNetRestPos;

      if (frame.netRipple && frame.netRipple.active && frame.netRipple.goalSide === goal.side) {
        const ripple = frame.netRipple;
        const dir = goal.side === 'right' ? 1 : -1;
        const halfH = goal.dims.goalHeight / 2;
        const halfW = goal.dims.goalWidth / 2;

        for (let i = 0; i < posAttr.count; i++) {
          const ix = i * 3;
          const rx = rest[ix]!;
          const ry = rest[ix + 1]!;
          const rz = rest[ix + 2]!;
          const localY = ry + halfH;
          const edgeMask = Math.min(
            1,
            Math.min(1 - Math.abs(rz) / Math.max(0.1, halfW), 1 - Math.abs(ry) / Math.max(0.1, halfH)) * 2.8,
          );
          const bulge = computeNetVertexDisplacement(
            localY,
            rz,
            Math.max(0.15, edgeMask),
            ripple.impactLocal.y,
            ripple.impactLocal.z,
            ripple.strength,
            ripple.timeSinceImpact,
          );
          arr[ix] = rx + dir * bulge;
          arr[ix + 1] = ry;
          arr[ix + 2] = rz;
        }
        posAttr.needsUpdate = true;
      } else if (arr[0] !== rest[0] || arr[12] !== rest[12]) {
        arr.set(rest);
        posAttr.needsUpdate = true;
      }
    }
  }

  private updateTelemetry(frame: ScenarioFrame, blindSpotLabel: string): void {
    const tel = frame.telemetry;

    // Vision Cones (Soft Translucent Crimson #FF3B30, opacity 0.25)
    for (let i = 0; i < this.visionConeMeshes.length; i++) {
      const mesh = this.visionConeMeshes[i]!;
      const cone = tel.visionCones[i];
      if (!cone) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(cone.origin.x, 0.032, cone.origin.z);
      mesh.rotation.y = -cone.yaw;
      mesh.scale.set(cone.range, 1, cone.range);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(cone.color === 'red' ? 0xffffff : HOLOSIM_COLORS.solutionHex);
      mat.opacity = Math.min(0.25, cone.opacity);
    }

    // Sleek Emerald Blind-Spot Pockets (Soft emerald radial gradient ~0.22 + animated dashed #34C759 ring)
    for (let i = 0; i < this.blindSpotMeshes.length; i++) {
      const slot = this.blindSpotMeshes[i]!;
      const pocket = tel.blindSpots[i];
      if (!pocket) {
        slot.mesh.visible = false;
        slot.badge.sprite.visible = false;
        continue;
      }
      slot.mesh.visible = true;
      slot.mesh.position.set(pocket.center.x, 0.036, pocket.center.z);
      slot.mesh.rotation.y = -pocket.yaw + frame.simTime * 0.38;
      slot.mesh.scale.set(pocket.radiusX, 1, pocket.radiusZ);
      (slot.mesh.material as THREE.MeshBasicMaterial).opacity = clamp(pocket.opacity * 1.05, 0.45, 0.90);

      if (pocket.labelKey === 'blindSpot') {
        slot.badge.updateText(blindSpotLabel, HOLOSIM_COLORS.solution);
        slot.badge.sprite.position.set(pocket.center.x, 0.92, pocket.center.z);
        slot.badge.sprite.visible = true;
      } else {
        slot.badge.sprite.visible = false;
      }
    }

    // Crisp Thin Emerald Green Passing-Triangle Lines (#34C759, opacity 0.75)
    const tris = tel.passingTriangles ?? [];
    for (let i = 0; i < this.passingTriangleMeshes.length; i++) {
      const mesh = this.passingTriangleMeshes[i]!;
      const tri = tris[i];
      if (!tri) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.geometry.dispose();
      mesh.geometry = createPassingTriangleGeometry(tri, 0.052);
    }

    // Sharp Red Momentum / Pressure Vectors (#FF3B30)
    for (let i = 0; i < this.momentumArrows.length; i++) {
      const arrow = this.momentumArrows[i]!;
      const mv = tel.momentumVectors[i];
      if (!mv) {
        arrow.visible = false;
        continue;
      }
      const mag = Math.hypot(mv.velocity.x, mv.velocity.z);
      if (mag < 0.2) {
        arrow.visible = false;
        continue;
      }
      arrow.visible = true;
      arrow.position.set(mv.origin.x, 0.12, mv.origin.z);
      this.tmpVecA.set(mv.velocity.x / mag, 0, mv.velocity.z / mag);
      arrow.setDirection(this.tmpVecA);
      arrow.setLength(clamp(mag * 0.58, 1.1, 4.2), 0.44, 0.24);
      const col = mv.color === 'gold'
        ? HOLOSIM_COLORS.goldHex
        : mv.color === 'green'
          ? HOLOSIM_COLORS.solutionHex
          : HOLOSIM_COLORS.dangerHex;
      arrow.setColor(col);
    }

    // Sleek Tapered Curved Trajectory & Shot Arc Ribbons
    for (let i = 0; i < this.arcMeshes.length; i++) {
      const mesh = this.arcMeshes[i]!;
      const arc = tel.tacticalArcs[i];
      if (!arc || arc.points.length < 2) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.geometry.dispose();
      mesh.geometry = createTaperedRibbonGeometry(arc.points, 0.088);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(
        arc.color === 'gold'
          ? HOLOSIM_COLORS.goldHex
          : arc.color === 'green'
            ? HOLOSIM_COLORS.solutionHex
            : HOLOSIM_COLORS.dangerHex,
      );
      mat.opacity = arc.opacity;
    }

    // Sleek Pulsing Emerald-Gold Impossible Passing Corridors (#34C759 -> #FFD60A)
    const lanes = tel.impossibleLanes ?? [];
    for (let i = 0; i < this.impossibleLaneMeshes.length; i++) {
      const mesh = this.impossibleLaneMeshes[i]!;
      const lane = lanes[i];
      if (!lane || lane.points.length < 2) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.geometry.dispose();
      mesh.geometry = createImpossibleLaserLaneGeometry(lane.points, lane.widthM, lane.pulsePhase);
      (mesh.material as THREE.MeshBasicMaterial).opacity = lane.opacity;
    }
  }

  private updateCameraDirector(frame: ScenarioFrame, wallDt: number): void {
    const dims = getPitchDimensions(this.config.pitchFormat);
    const scaleFactor = dims.length / 44;

    const requested = this.config.cameraMode;
    const resolved: Exclude<HoloCameraMode, 'auto'> =
      requested === 'auto' ? frame.autoCamera.mode : requested;
    this.lastResolvedCamMode = resolved;

    const focalId = this.config.fpvTargetPlayerId || frame.autoCamera.focalPlayerId;
    const focal =
      frame.players.find((p) => p.id === focalId) ||
      frame.players.find((p) => p.isFocalYou) ||
      frame.players[0];

    let baseFovDeg = frame.autoCamera.customFovDeg ?? 54;

    if (requested === 'auto' && frame.autoCamera.orbit) {
      // Smooth Script Director Orbital Arc around target player or ball
      const orb = frame.autoCamera.orbit;
      const orbTarget =
        orb.targetPlayerId === 'ball'
          ? frame.ball.position
          : (frame.players.find((p) => p.id === orb.targetPlayerId)?.position ?? focal?.position ?? { x: 0, y: 0, z: 0 });
      const baseAngle = Math.PI * 0.35;
      const sweepRad = (orb.degrees * Math.PI) / 180;
      const theta = baseAngle + sweepRad * orb.progress;
      const radius = orb.radius ?? 9.2 * scaleFactor;
      const height = orb.height ?? 4.2 * scaleFactor;
      this.targetCamPos.set(
        orbTarget.x + Math.cos(theta) * radius,
        height,
        orbTarget.z + Math.sin(theta) * radius,
      );
      this.targetCamLook.set(orbTarget.x, orb.targetPlayerId === 'ball' ? Math.max(0.4, orbTarget.y) : 1.05, orbTarget.z);
      baseFovDeg = 48;
    } else if (focal) {
      const fx = focal.position.x;
      const fz = focal.position.z;

      const headBobY = computeFpvHeadBob(focal.stridePhase, focal.speed);
      const scanAngle =
        requested === 'auto' && frame.autoCamera.fpvShoulderScanOffset
          ? frame.autoCamera.fpvShoulderScanOffset
          : focal.scanYawOffset;
      const lookYaw = focal.yaw + scanAngle;
      const fpvEyeX = fx + Math.cos(focal.yaw) * 0.14;
      const fpvEyeY = ATHLETE_DIMS.eyeHeight + headBobY;
      const fpvEyeZ = fz + Math.sin(focal.yaw) * 0.14;
      const fpvLookX = fpvEyeX + Math.cos(lookYaw) * 14;
      const fpvLookY = 0.96;
      const fpvLookZ = fpvEyeZ + Math.sin(lookYaw) * 14;

      const xrayBoard = computeXRayCameraFrame(
        dims,
        this.camera.aspect,
        this.config.aspectMode,
        fx,
        requested === 'auto' && frame.autoCamera.customPos ? frame.autoCamera.customPos.y : undefined,
      );

      if (resolved === 'fpv') {
        this.targetCamPos.set(fpvEyeX, fpvEyeY, fpvEyeZ);
        this.targetCamLook.set(fpvLookX, fpvLookY, fpvLookZ);
        baseFovDeg = frame.autoCamera.customFovDeg ?? computeFpvSprintFov(focal.speed);
      } else if (resolved === 'xray') {
        const craneU =
          requested === 'auto' && frame.autoCamera.craneProgress !== undefined
            ? frame.autoCamera.craneProgress
            : 1.0;
        this.targetCamPos.set(
          THREE.MathUtils.lerp(fpvEyeX, xrayBoard.pos.x, craneU),
          THREE.MathUtils.lerp(fpvEyeY, xrayBoard.pos.y, craneU),
          THREE.MathUtils.lerp(fpvEyeZ, xrayBoard.pos.z, craneU),
        );
        this.targetCamLook.set(
          THREE.MathUtils.lerp(fpvLookX, xrayBoard.lookAt.x, craneU),
          THREE.MathUtils.lerp(fpvLookY, xrayBoard.lookAt.y, craneU),
          THREE.MathUtils.lerp(fpvLookZ, xrayBoard.lookAt.z, craneU),
        );
        baseFovDeg = THREE.MathUtils.lerp(66, xrayBoard.fovDeg, craneU);
      } else if (resolved === 'closeup') {
        if (requested === 'auto' && frame.autoCamera.customPos && frame.autoCamera.customLookAt) {
          this.targetCamPos.set(
            frame.autoCamera.customPos.x,
            frame.autoCamera.customPos.y,
            frame.autoCamera.customPos.z,
          );
          this.targetCamLook.set(
            frame.autoCamera.customLookAt.x,
            frame.autoCamera.customLookAt.y,
            frame.autoCamera.customLookAt.z,
          );
        } else {
          this.targetCamPos.set(fx - 2.6, 1.45, fz + 4.4);
          this.targetCamLook.set(fx + 0.8, 0.92, fz);
        }
        baseFovDeg = frame.autoCamera.customFovDeg ?? 46;
      } else {
        if (requested === 'auto' && frame.autoCamera.customPos && frame.autoCamera.customLookAt) {
          this.targetCamPos.set(
            frame.autoCamera.customPos.x,
            frame.autoCamera.customPos.y,
            frame.autoCamera.customPos.z,
          );
          this.targetCamLook.set(
            frame.autoCamera.customLookAt.x,
            frame.autoCamera.customLookAt.y,
            frame.autoCamera.customLookAt.z,
          );
        } else {
          this.targetCamPos.set(
            fx - 7.5 * scaleFactor,
            10.2 * scaleFactor,
            fz + 15.8 * scaleFactor,
          );
          this.targetCamLook.set(fx + 3.2 * scaleFactor, 0.85, fz * 0.5);
        }
        baseFovDeg = 50;
      }
    }

    // X-Ray board framing already solves exact aspect-aware height at 46° FOV;
    // keep computeCalibratedVerticalFov for FPV / Side / Close-Up so wingers stay framed in 9:16
    const calibratedFov =
      resolved === 'xray'
        ? baseFovDeg
        : computeCalibratedVerticalFov(baseFovDeg, this.camera.aspect, this.config.aspectMode);
    if (Math.abs(this.camera.fov - calibratedFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(
        this.camera.fov,
        calibratedFov,
        wallDt > 0 ? 1 - Math.exp(-7 * wallDt) : 1,
      );
      this.camera.updateProjectionMatrix();
    }

    if (!this.userOrbiting || resolved === 'fpv') {
      const smoothK = resolved === 'fpv' ? 11.0 : 5.4;
      const alpha = wallDt > 0 ? 1 - Math.exp(-smoothK * wallDt) : 1;
      this.camPos.lerp(this.targetCamPos, alpha);
      this.camLook.lerp(this.targetCamLook, alpha);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.controls.target.copy(this.camLook);
    } else {
      this.controls.update();
      this.camPos.copy(this.camera.position);
      this.camLook.copy(this.controls.target);
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        this.timerId = window.setTimeout(this.tick, 34);
        return;
      }
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          try { gl.deleteSync(sync); } catch {}
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.TIMEOUT_EXPIRED) {
          this.timerId = window.setTimeout(poll, 10);
        } else {
          gl.deleteSync(sync);
          this.timerId = window.setTimeout(this.tick, 24);
        }
      };
      this.timerId = window.setTimeout(poll, 16);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private renderNow(): void {
    if (this.disposed || !this.renderer) return;
    // Direct render (ZERO EffectComposer / UnrealBloomPass overhead -> crisp ball & locked 60 FPS on tablets)
    this.renderer.render(this.scene, this.camera);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastWallMs) / 1000;
    this.lastWallMs = now;
    const wallDt = clamp(rawDt, 0.001, 0.08);

    if (rawDt > 0.001 && rawDt < 0.5) {
      const instFps = 1 / rawDt;
      this.fpsSamples.push(instFps);
      if (this.fpsSamples.length > 36) this.fpsSamples.shift();
      const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
      this.currentFps = Math.round(avg);
      if (
        !this.isSoftwareGl &&
        !this.config.liteCaptureMode &&
        !this.litePromptDismissed &&
        this.fpsSamples.length >= 30 &&
        avg < 35
      ) {
        this.suggestLiteCapture = true;
      }
    }

    const preFrame = this.evaluateCurrentFrame();
    let reachedRecordingEnd = false;
    const isDeterministicMagicExport =
      this.recordingActive && this.config.scenarioId === 's6_magic_half_turn';
    if (isDeterministicMagicExport || (this.playing && !this.manualFreeze)) {
      const baseSpeed = isDeterministicMagicExport
        ? 1.0
        : (preFrame.scriptSpeedOverride ?? this.config.speed);
      const effectiveSpeed =
        !isDeterministicMagicExport && preFrame.timeScaleOverride === 0.65
          ? baseSpeed * 0.65
          : baseSpeed;
      this.simTime += wallDt * effectiveSpeed;
      const dur = SCENARIO_DURATIONS[this.config.scenarioId];
      if (this.simTime >= dur) {
        if (this.recordingActive) {
          this.simTime = dur;
          reachedRecordingEnd = true;
        } else {
          this.simTime = 0;
          this.rigs.forEach((r) => r.clearTrail());
          this.clearBallTrail();
          this.audio.resetTimeline();
          if (this.audio.hasVoiceover()) {
            this.audio.startVoiceoverAt(0);
          }
        }
      }
    }

    const frame = this.evaluateCurrentFrame();
    this.applyScenarioFrame(frame, wallDt);
    this.renderNow();

    if (this.recordingActive && this.onPostRenderFrame) {
      const snap = this.buildHudSnapshot(frame);
      this.onPostRenderFrame(snap);
      if (reachedRecordingEnd) {
        const done = this.onRecordingComplete;
        this.stopRecordingPass();
        if (done) done();
      }
    }

    this.hudEmitAccum += wallDt;
    if (this.hudEmitAccum >= 0.1 || reachedRecordingEnd) {
      this.hudEmitAccum = 0;
      this.emitHud(frame, false);
    }

    this.scheduleNextFrame();
  };

  private buildHudSnapshot(frame: ScenarioFrame): HoloSimHudSnapshot {
    const fpvTarget = this.config.fpvTargetPlayerId || frame.autoCamera.focalPlayerId;
    const fpvPlayer = frame.players.find((p) => p.id === fpvTarget);
    const activeScriptCommandCount =
      this.config.scriptActive && this.parsedScript.valid
        ? this.parsedScript.commands.length
        : 0;
    return {
      simTime: frame.simTime,
      duration: frame.duration,
      playing: this.playing,
      frozen: this.manualFreeze || frame.timeScaleOverride === 0.0,
      fps: this.currentFps,
      suggestLiteCapture: this.suggestLiteCapture,
      tunnelVisionIntensity: this.lastResolvedCamMode === 'fpv' ? frame.tunnelVisionIntensity : 0,
      countdown: this.lastResolvedCamMode === 'fpv' || frame.countdown?.customTextEn ? frame.countdown : null,
      calloutBadge: frame.calloutBadge,
      phaseLabelKey: frame.phaseLabelKey,
      activeFpvPlayerNumber: fpvPlayer ? fpvPlayer.number : null,
      activeCameraResolved: this.lastResolvedCamMode,
      isSoftwareGl: this.isSoftwareGl,
      webglError: this.webglError,
      activeScriptCommandCount,
      magicOverlay: frame.magicOverlay ?? null,
    };
  }

  private emitHud(frame: ScenarioFrame, force: boolean): void {
    if (this.disposed && !force) return;
    this.onHudUpdate(this.buildHudSnapshot(frame));
  }

  private disposeGroupChildren(group: THREE.Object3D): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      child.traverse((node) => {
        if ((node as THREE.Mesh).isMesh || (node as THREE.Line).isLine) {
          const m = node as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (!mat) continue;
            const std = mat as THREE.MeshStandardMaterial;
            if (std.map) std.map.dispose();
            if (std.bumpMap) std.bumpMap.dispose();
            if (std.normalMap) std.normalMap.dispose();
            mat.dispose();
          }
        }
      });
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }

    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this.handleResize);

    const canvas = this.renderer?.domElement;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('pointerup', this.handlePointerUp);
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }

    this.audio.dispose();
    this.controls?.dispose();

    this.clearAllRigs();
    disposeSharedRigGeometries(this.rigGeos);

    for (const slot of this.blindSpotMeshes) {
      slot.badge.texture.dispose();
      (slot.badge.sprite.material as THREE.SpriteMaterial).dispose();
    }

    this.scene?.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine || (obj as THREE.Sprite).isSprite) {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat) continue;
          const std = mat as THREE.MeshStandardMaterial;
          if (
            std.map &&
            std.map !== this.visionConeTex &&
            std.map !== this.blindSpotTex &&
            std.map !== this.contactShadowTex &&
            std.map !== this.glowDiscTex
          ) {
            std.map.dispose();
          }
          if (std.bumpMap) std.bumpMap.dispose();
          if (std.roughnessMap) std.roughnessMap.dispose();
          mat.dispose();
        }
      }
    });

    this.visionConeTex.dispose();
    this.blindSpotTex.dispose();
    this.contactShadowTex.dispose();
    this.contactShadowMat.dispose();
    this.glowDiscTex.dispose();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      if (canvas && canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
    }
  }
}
