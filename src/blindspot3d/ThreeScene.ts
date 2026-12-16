import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { DEFAULT_EPISODE, type EpisodeConfig } from './episodes';
import { buildLuxuryPitch, type PitchRig } from './PitchBuilder';
import { buildTacticalFx, type TacticalFxRig } from './TacticalFxBuilder';
import {
  buildBeveledPlayerToken,
  buildLuxuryBall,
  type BallAsset,
  type PlayerTokenAsset,
} from './TokenBuilder';
import {
  type BlindSpotFrameState,
  evaluateBlindSpotFrame,
  TOTAL_DURATION_SEC,
  type TokenPose,
} from './timeline';

export interface ProjectedFloatingLabel {
  id: string;
  text: string;
  xPct: number;
  yPct: number;
  visible: boolean;
  opacity: number;
  tone: 'gold' | 'white' | 'crimson';
}

export interface ProjectedLabelCoords {
  p2: { xPct: number; yPct: number; visible: boolean };
  p8: { xPct: number; yPct: number; visible: boolean };
  floating: ProjectedFloatingLabel[];
}

export interface ThreeSceneCallbacks {
  onFrameHudSync?: (state: BlindSpotFrameState, labels: ProjectedLabelCoords) => void;
  onPlaybackEnd?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
    return /swiftshader|llvmpipe|softpipe|mesa|microsoft basic render/i.test(renderer);
  } catch {
    return false;
  }
}

const _projVec = new THREE.Vector3();
const _prevBallPos = new THREE.Vector3();

export class ThreeScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly pitchRig: PitchRig;
  private readonly fxRig: TacticalFxRig;
  private readonly tokenMap: Record<TokenPose['id'], PlayerTokenAsset>;
  private readonly ballAsset: BallAsset;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId: number | null = null;

  private episode: EpisodeConfig;
  private currentTimeSec = 0;
  private isPlaying = false;
  private rafId: number | null = null;
  private playAnchorWallMs = 0;
  private playAnchorOffsetSec = 0;
  private playbackClock: (() => number | null) | null = null;
  private lastHudEmitMs = 0;
  private isExportingMode = false;
  private disposed = false;
  private callbacks: ThreeSceneCallbacks;
  private lastState: BlindSpotFrameState;

  constructor(
    container: HTMLElement,
    initialEpisode: EpisodeConfig = DEFAULT_EPISODE,
    callbacks: ThreeSceneCallbacks = {}
  ) {
    this.container = container;
    this.episode = initialEpisode;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(240, container.clientWidth || 405);
    const height = Math.max(426, container.clientHeight || 720);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // Ensures clean capture into VideoExporter compositing canvas
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // PART 1.1: Strictly calibrated exposure (0.85) so obsidian floor & tokens NEVER wash out
    this.renderer.toneMappingExposure = 0.85;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Deep Obsidian Studio Scene & Subtle Edge Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06080b);
    this.scene.fog = new THREE.FogExp2(0x06080b, 0.0082);

    // Subtle metallic studio environment reflections (lowered so obsidian stays matte deep black)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    // 2. Perspective Camera (Strict 9:16 framing)
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 160);

    // 3. PART 1.1: Calibrated Studio Lighting (50% lower ambient/directional intensities)
    const hemiLight = new THREE.HemisphereLight(0xf6ecd3, 0x0a0d14, 0.4);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1cf, 1.25);
    keyLight.position.set(-14, 34, 20);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 8;
      keyLight.shadow.camera.far = 75;
      keyLight.shadow.camera.left = -22;
      keyLight.shadow.camera.right = 22;
      keyLight.shadow.camera.top = 26;
      keyLight.shadow.camera.bottom = -26;
      keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xd4af37, 0.72);
    rimLight.position.set(18, 16, -24);
    this.scene.add(rimLight);

    // 4. Build Calibrated Architectural Pitch, 35%-Smaller Obsidian-Center Tokens, Ball, & Tactical FX
    this.pitchRig = buildLuxuryPitch(maxAnisotropy);
    this.scene.add(this.pitchRig.group);

    const nums = this.episode.tokenNumbers;
    this.tokenMap = {
      p6: buildBeveledPlayerToken('gold', nums.p6, true, maxAnisotropy),
      p2: buildBeveledPlayerToken('gold', nums.p2, false, maxAnisotropy),
      p8: buildBeveledPlayerToken('gold', nums.p8, false, maxAnisotropy),
      p10: buildBeveledPlayerToken('gold', nums.p10, false, maxAnisotropy),
      d1: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
      d2: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
      d3: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
      d4: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
      d5: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
      d6: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
      d7: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
      d8: buildBeveledPlayerToken('charcoal', '', false, maxAnisotropy),
    };
    for (const token of Object.values(this.tokenMap)) {
      this.scene.add(token.group);
    }

    this.ballAsset = buildLuxuryBall(maxAnisotropy);
    this.scene.add(this.ballAsset.group);

    this.fxRig = buildTacticalFx(this.episode);
    this.scene.add(this.fxRig.group);

    // 5. PART 1.1: Strictly Calibrated UnrealBloomPass (threshold: 0.92, strength: 0.22, radius: 0.30)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.22, // strength
        0.3, // radius
        0.92 // threshold — only thin glowing beams/crimson trap highlights bloom softly
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed || this.resizeRafId !== null) return;
      this.resizeRafId = requestAnimationFrame(() => {
        this.resizeRafId = null;
        if (!this.disposed) this.handleResize();
      });
    });
    this.resizeObserver.observe(this.container);
    requestAnimationFrame(() => this.handleResize());

    this.lastState = evaluateBlindSpotFrame(0, this.episode);
    _prevBallPos.set(
      this.lastState.ballPos.x,
      this.lastState.ballPos.y,
      this.lastState.ballPos.z
    );
    this.applyStateAndRender(0, true);
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public getEpisode(): EpisodeConfig {
    return this.episode;
  }

  public getTime(): number {
    return this.currentTimeSec;
  }

  public getLastState(): BlindSpotFrameState {
    return this.lastState;
  }

  public getProjectedLabels(): ProjectedLabelCoords {
    return this.computeProjectedLabels(this.lastState);
  }

  public setEpisode(nextEpisode: EpisodeConfig): void {
    if (this.disposed) return;
    this.episode = nextEpisode;
    const nums = nextEpisode.tokenNumbers;
    this.tokenMap.p6.setNumberLabel(nums.p6);
    this.tokenMap.p2.setNumberLabel(nums.p2);
    this.tokenMap.p8.setNumberLabel(nums.p8);
    this.tokenMap.p10.setNumberLabel(nums.p10);
    this.fxRig.setEpisode(nextEpisode);
    this.currentTimeSec = 0;
    this.applyStateAndRender(0, true);
  }

  public syncEpisodeWithDuration(nextEpisode: EpisodeConfig, forceTimeSec?: number): void {
    if (this.disposed) return;
    this.episode = nextEpisode;
    const nums = nextEpisode.tokenNumbers;
    this.tokenMap.p6.setNumberLabel(nums.p6);
    this.tokenMap.p2.setNumberLabel(nums.p2);
    this.tokenMap.p8.setNumberLabel(nums.p8);
    this.tokenMap.p10.setNumberLabel(nums.p10);
    this.fxRig.setEpisode(nextEpisode);
    const dur = this.getDuration();
    this.currentTimeSec =
      typeof forceTimeSec === 'number'
        ? Math.max(0, Math.min(dur, forceTimeSec))
        : Math.max(0, Math.min(dur, this.currentTimeSec));
    this.playAnchorWallMs = performance.now();
    this.playAnchorOffsetSec = this.currentTimeSec;
    this.applyStateAndRender(this.currentTimeSec, true);
  }

  public getDuration(): number {
    return this.episode.durationSec || TOTAL_DURATION_SEC;
  }

  public setTime(timeSec: number): BlindSpotFrameState {
    if (this.disposed) return this.lastState;
    const dur = this.getDuration();
    this.currentTimeSec = Math.max(0, Math.min(dur, timeSec));
    this.playAnchorWallMs = performance.now();
    this.playAnchorOffsetSec = this.currentTimeSec;
    this.applyStateAndRender(this.currentTimeSec, true);
    return this.lastState;
  }

  public syncPlaybackAnchor(timeSec: number): void {
    const dur = this.getDuration();
    this.currentTimeSec = Math.max(0, Math.min(dur, timeSec));
    this.playAnchorWallMs = performance.now();
    this.playAnchorOffsetSec = this.currentTimeSec;
  }

  public beginExportResolution(targetWidth = 1080, targetHeight = 1920): void {
    if (this.disposed) return;
    this.isExportingMode = true;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(targetWidth, targetHeight, false);
    this.camera.aspect = targetWidth / targetHeight;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(1);
      this.composer.setSize(targetWidth, targetHeight);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(targetWidth, targetHeight);
    }
  }

  public endExportResolution(): void {
    if (this.disposed) return;
    this.isExportingMode = false;
    const width = Math.max(240, this.container.clientWidth || 405);
    const height = Math.max(426, this.container.clientHeight || 720);
    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
    this.applyStateAndRender(this.currentTimeSec, true);
  }

  public renderFrameAt(timeSec: number): {
    state: BlindSpotFrameState;
    labels: ProjectedLabelCoords;
  } {
    const dur = this.getDuration();
    this.currentTimeSec = Math.max(0, Math.min(dur, timeSec));
    this.applyStateAndRender(this.currentTimeSec, false);
    return {
      state: this.lastState,
      labels: this.computeProjectedLabels(this.lastState),
    };
  }

  public setPlaying(playing: boolean, playbackClock?: () => number | null): void {
    if (this.disposed) return;
    const dur = this.getDuration();
    if (playing && this.currentTimeSec >= dur - 0.02) {
      this.currentTimeSec = 0;
    }
    this.isPlaying = playing;
    this.playbackClock = playing ? playbackClock ?? null : null;
    if (playing) {
      this.playAnchorWallMs = performance.now();
      this.playAnchorOffsetSec = this.currentTimeSec;
      if (this.rafId === null) {
        this.scheduleNextTick();
      }
    } else if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private scheduleNextTick(): void {
    if (this.disposed || !this.isPlaying) return;
    this.rafId = requestAnimationFrame((nowMs) => {
      this.rafId = null;
      if (this.disposed || !this.isPlaying) return;

      const dur = this.getDuration();
      const clockedSec = this.playbackClock?.();
      if (typeof clockedSec === 'number' && Number.isFinite(clockedSec)) {
        this.currentTimeSec = Math.max(0, clockedSec);
      } else {
        const elapsedSec = Math.max(0, (nowMs - this.playAnchorWallMs) / 1000);
        this.currentTimeSec = this.playAnchorOffsetSec + elapsedSec;
      }

      if (this.currentTimeSec >= dur) {
        this.currentTimeSec = dur;
        this.isPlaying = false;
        this.playbackClock = null;
        this.applyStateAndRender(this.currentTimeSec, true);
        this.callbacks.onPlaybackEnd?.();
        return;
      }

      const shouldEmitHud = nowMs - this.lastHudEmitMs >= 50;
      if (shouldEmitHud) this.lastHudEmitMs = nowMs;
      this.applyStateAndRender(this.currentTimeSec, shouldEmitHud);

      if (this.isSoftwareGl) {
        window.setTimeout(() => this.scheduleNextTick(), 36);
      } else {
        this.scheduleNextTick();
      }
    });
  }

  private handleResize(): void {
    if (this.disposed || this.isExportingMode) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width < 40 || height < 40) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
    this.renderOnce();
  }

  private projectWorldToPct(x: number, y: number, z: number): {
    xPct: number;
    yPct: number;
    visible: boolean;
  } {
    _projVec.set(x, y, z).project(this.camera);
    const visible = _projVec.z >= -1 && _projVec.z <= 1;
    return {
      xPct: ((_projVec.x + 1) * 0.5) * 100,
      yPct: ((1 - _projVec.y) * 0.5) * 100,
      visible,
    };
  }

  private computeProjectedLabels(state: BlindSpotFrameState): ProjectedLabelCoords {
    const floating: ProjectedFloatingLabel[] = [];
    for (const item of state.floatingLabels) {
      const p = this.projectWorldToPct(item.worldPos.x, item.worldPos.y, item.worldPos.z);
      const clampedX = Math.max(16, Math.min(84, p.xPct));
      const clampedY = Math.max(28, Math.min(82, p.yPct));
      floating.push({
        id: item.id,
        text: item.text,
        xPct: clampedX,
        yPct: clampedY,
        visible: p.visible && item.opacity > 0.02,
        opacity: item.opacity,
        tone: item.tone,
      });
    }
    return {
      p2: this.projectWorldToPct(state.tokens.p2.x, 1.05, state.tokens.p2.z),
      p8: this.projectWorldToPct(state.tokens.p8.x, 1.05, state.tokens.p8.z),
      floating,
    };
  }

  private applyStateAndRender(timeSec: number, emitHud: boolean): void {
    const state = evaluateBlindSpotFrame(timeSec, this.episode);
    this.lastState = state;

    // 1. Camera Position, LookAt, FOV & Subtle Micro-Shake
    const shakeX =
      state.cameraShake > 0
        ? Math.sin(timeSec * 52.0) * state.cameraShake * 0.65
        : 0;
    const shakeY =
      state.cameraShake > 0
        ? Math.cos(timeSec * 44.0) * state.cameraShake * 0.45
        : 0;

    this.camera.fov = state.cameraFov;
    this.camera.position.set(
      state.cameraPos.x + shakeX,
      state.cameraPos.y + shakeY,
      state.cameraPos.z
    );
    this.camera.lookAt(state.cameraLookAt.x, state.cameraLookAt.y, state.cameraLookAt.z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    // Camera horizontal heading so every engraved jersey number faces upright toward the viewer
    const camHeading = Math.atan2(
      this.camera.position.x - state.cameraLookAt.x,
      this.camera.position.z - state.cameraLookAt.z
    );

    // 2. Player Token Positions, Orientation, Counter-Rotated Upright Numbers & Aura
    const tokenIds: TokenPose['id'][] = [
      'p6',
      'p2',
      'p8',
      'p10',
      'd1',
      'd2',
      'd3',
      'd4',
      'd5',
      'd6',
      'd7',
      'd8',
    ];
    for (const id of tokenIds) {
      const pose = state.tokens[id];
      const asset = this.tokenMap[id];
      asset.group.visible = pose.visible;
      if (!pose.visible) continue;

      asset.group.position.set(pose.x, 0, pose.z);
      asset.group.rotation.y = pose.yaw;
      asset.capMesh.rotation.z = camHeading - pose.yaw;

      const ringMat = asset.ringMesh.material as THREE.MeshBasicMaterial;
      if (pose.team === 'gold') {
        ringMat.opacity = 0.52 + pose.highlight * 0.4;
        const scale = 1.0 + pose.highlight * 0.05;
        asset.ringMesh.scale.set(scale, scale, 1);
      } else {
        ringMat.opacity = 0.2 + pose.highlight * 0.55;
      }
      if (asset.auraGroup) {
        asset.auraGroup.rotation.y = timeSec * 0.72;
        const auraScale = 1.0 + Math.sin(timeSec * 2.8) * 0.035;
        asset.auraGroup.scale.set(auraScale, 1, auraScale);
      }
    }

    // 3. Ball Position & Realistic Rolling Spin
    const dx = state.ballPos.x - _prevBallPos.x;
    const dz = state.ballPos.z - _prevBallPos.z;
    const distMoved = Math.hypot(dx, dz);
    if (distMoved > 0.0005 && distMoved < 5) {
      this.ballAsset.sphere.rotation.x += dz / 0.24;
      this.ballAsset.sphere.rotation.z -= dx / 0.24;
    }
    _prevBallPos.set(state.ballPos.x, state.ballPos.y, state.ballPos.z);
    this.ballAsset.group.position.set(state.ballPos.x, 0, state.ballPos.z);
    this.ballAsset.sphere.position.y = state.ballPos.y;

    // 4. Tactical FX Rig Update
    this.fxRig.update(state);

    // 5. Render Scene
    this.renderOnce();

    // 6. Throttled HUD & Projected Label Sync
    if (emitHud && this.callbacks.onFrameHudSync) {
      this.callbacks.onFrameHudSync(state, this.computeProjectedLabels(state));
    }
  }

  private renderOnce(): void {
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.isPlaying = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.pitchRig.dispose();
    this.fxRig.dispose();
    for (const token of Object.values(this.tokenMap)) {
      token.dispose();
    }
    this.ballAsset.dispose();
    this.envRT.dispose();
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
