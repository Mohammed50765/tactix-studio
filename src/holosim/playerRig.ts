import * as THREE from 'three';
import { ATHLETE_DIMS } from './biomechanics';
import {
  createDynamicBadgeSprite,
  createHologramShaderMaterial,
  createJerseyNumberTexture,
} from './hologramShaders';
import { BiomechanicsPose, HOLOSIM_COLORS, PlayerFrameState, TeamSide } from './types';

export interface SharedRigGeometries {
  pelvis: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  collar: THREE.BufferGeometry;
  shoulderYoke: THREE.BufferGeometry;
  sleeve: THREE.BufferGeometry;
  shortsLeg: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  visor: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  sockCuff: THREE.BufferGeometry;
  cleat: THREE.BufferGeometry;
  upperArm: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  hand: THREE.BufferGeometry;
  numberQuad: THREE.BufferGeometry;
  shortsNumberQuad: THREE.BufferGeometry;
  kineticRibbon: THREE.BufferGeometry;
  shadowDisc: THREE.BufferGeometry;
  glowDisc: THREE.BufferGeometry;
  groundRing: THREE.BufferGeometry;
  targetHalo: THREE.BufferGeometry;
  hitbox: THREE.BufferGeometry;
}

/**
 * Build sculpted athletic football cleat geometry (tapered toe box, instep arch, heel cup, soleplate)
 * pivoted at the ankle joint (0, 0, 0) with toe extending forward along +X.
 */
function createSculptedCleatGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.075, -0.068); // heel sole
  shape.lineTo(0.145, -0.068);  // midfoot soleplate
  shape.quadraticCurveTo(0.185, -0.064, 0.192, -0.036); // tapered toe tip
  shape.quadraticCurveTo(0.165, -0.008, 0.082, 0.008);  // instep vamp
  shape.lineTo(0.015, 0.022);   // ankle collar front
  shape.lineTo(-0.058, 0.018);  // heel collar
  shape.quadraticCurveTo(-0.082, -0.018, -0.075, -0.068); // Achilles heel cup

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.086,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0.008, -0.043); // center laterally across Z and align sole bottom to -0.070m
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build a sleek curved 3D kinetic movement ribbon (220° rising arc around focal player during feints/turns).
 */
function createKineticTurnRibbonGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const angle = -Math.PI * 0.65 + u * Math.PI * 1.32;
    const radius = 0.62 + Math.sin(u * Math.PI) * 0.14;
    const y = 0.34 + u * 0.58;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 28, 0.028, 6, false);
}

/**
 * Shared Sculpted Athletic Holographic Kit Geometries (1.35:1 V-taper proportions):
 * - Fitted football jersey with collar & short sleeves over deltoids
 * - Fitted football shorts waist & flared upper-thigh cuffs
 * - Athletic high socks with folded knee cuffs & sculpted tapered cleats
 * - Strictly featureless smooth anatomical oval head + minimalist front visor line
 */
export function createSharedRigGeometries(): SharedRigGeometries {
  // 1. Sculpted fitted V-taper athletic jersey via LatheGeometry (shoulder ~0.205m, waist ~0.150m => 1.36:1 taper)
  const torsoProfile = [
    new THREE.Vector2(0.146, 0.0),   // jersey hem
    new THREE.Vector2(0.149, 0.09),  // athletic waist
    new THREE.Vector2(0.168, 0.21),  // oblique / lower ribs
    new THREE.Vector2(0.194, 0.34),  // broad chest / lats
    new THREE.Vector2(0.206, 0.43),  // athletic shoulder width
    new THREE.Vector2(0.165, 0.48),  // trapezius slope
    new THREE.Vector2(0.088, 0.50),  // collar opening
  ];
  const torso = new THREE.LatheGeometry(torsoProfile, 16);
  torso.scale(0.68, 1.0, 1.02); // sculpted chest depth (+X) vs broad shoulders (±Z)
  torso.computeVertexNormals();

  // Fitted athletic jersey collar ring
  const collar = new THREE.TorusGeometry(0.088, 0.017, 10, 20);
  collar.rotateX(Math.PI / 2);
  collar.scale(0.86, 1.0, 1.04);

  // Broad muscular shoulder yoke
  const shoulderYoke = new THREE.CapsuleGeometry(0.068, 0.31, 6, 12);
  shoulderYoke.rotateX(Math.PI / 2);

  // Sculpted jersey short sleeves capping deltoid/upper arm
  const sleeve = new THREE.CylinderGeometry(0.064, 0.056, 0.145, 12);
  sleeve.translate(0, -0.062, 0);

  // Fitted football shorts waistband / hips
  const pelvisProfile = [
    new THREE.Vector2(0.136, -0.095),
    new THREE.Vector2(0.152, -0.02),
    new THREE.Vector2(0.146, 0.075),
    new THREE.Vector2(0.140, 0.095),
  ];
  const pelvis = new THREE.LatheGeometry(pelvisProfile, 14);
  pelvis.scale(0.76, 1.0, 1.04);
  pelvis.computeVertexNormals();

  // Flared football shorts thigh cuff wrapping top half of each leg
  const shortsLeg = new THREE.CylinderGeometry(0.082, 0.080, 0.21, 12);
  shortsLeg.translate(0, -0.105, 0);

  const neck = new THREE.CylinderGeometry(0.050, 0.062, 0.11, 12);

  // Strictly smooth, featureless anatomical oval head (ZERO eyes, nose, or mouth)
  const head = new THREE.SphereGeometry(0.112, 18, 16);
  head.scale(0.94, 1.15, 0.88);

  // Toggleable minimalist front visor line flush along brow as directional gaze cue
  const visor = new THREE.BoxGeometry(0.014, 0.016, 0.112);

  // Articulated 2-bone athletic legs (muscular thigh + calf/high-sock shin + sculpted cleat)
  const thigh = new THREE.CapsuleGeometry(0.064, ATHLETE_DIMS.thighLen - 0.12, 6, 12);
  thigh.translate(0, -ATHLETE_DIMS.thighLen * 0.5, 0);

  const shin = new THREE.CapsuleGeometry(0.049, ATHLETE_DIMS.shinLen - 0.10, 6, 12);
  shin.translate(0, -ATHLETE_DIMS.shinLen * 0.5, 0);

  // Athletic high football sock top fold band just below knee
  const sockCuff = new THREE.TorusGeometry(0.053, 0.011, 8, 16);
  sockCuff.rotateX(Math.PI / 2);
  sockCuff.translate(0, -0.095, 0);

  const cleat = createSculptedCleatGeometry();

  // Articulated 2-bone arms
  const upperArm = new THREE.CapsuleGeometry(0.045, 0.21, 5, 10);
  upperArm.translate(0, -0.145, 0);

  const forearm = new THREE.CapsuleGeometry(0.037, 0.20, 5, 10);
  forearm.translate(0, -0.135, 0);

  const hand = new THREE.SphereGeometry(0.041, 8, 8);
  hand.translate(0, -0.26, 0);

  // Crisp jersey numbers (chest, back, AND front-right shorts)
  const numberQuad = new THREE.PlaneGeometry(0.22, 0.22);
  const shortsNumberQuad = new THREE.PlaneGeometry(0.105, 0.105);

  const kineticRibbon = createKineticTurnRibbonGeometry();

  const shadowDisc = new THREE.CircleGeometry(0.48, 22);
  shadowDisc.rotateX(-Math.PI / 2);

  // Lightweight additive radial-gradient glow disc flat on pitch under each player
  const glowDisc = new THREE.PlaneGeometry(2.25, 2.25);
  glowDisc.rotateX(-Math.PI / 2);

  const groundRing = new THREE.RingGeometry(0.42, 0.53, 28);
  groundRing.rotateX(-Math.PI / 2);

  // Outer luminous Emerald Green (#34C759) halo ring for open target receiver
  const targetHalo = new THREE.RingGeometry(0.62, 0.78, 32);
  targetHalo.rotateX(-Math.PI / 2);

  const hitbox = new THREE.CylinderGeometry(0.46, 0.46, 1.9, 8);
  hitbox.translate(0, 0.95, 0);

  return {
    pelvis,
    torso,
    collar,
    shoulderYoke,
    sleeve,
    shortsLeg,
    neck,
    head,
    visor,
    thigh,
    shin,
    sockCuff,
    cleat,
    upperArm,
    forearm,
    hand,
    numberQuad,
    shortsNumberQuad,
    kineticRibbon,
    shadowDisc,
    glowDisc,
    groundRing,
    targetHalo,
    hitbox,
  };
}

export function disposeSharedRigGeometries(geos: SharedRigGeometries): void {
  Object.values(geos).forEach((g) => g.dispose());
}

const TRAIL_SEGMENTS = 18;

export class HolographicAthleteRig {
  public readonly id: string;
  public readonly root: THREE.Group;
  public readonly hitboxMesh: THREE.Mesh;
  public readonly trailMesh: THREE.Mesh;

  private readonly bodyMat: THREE.ShaderMaterial;
  private readonly kitAccentMat: THREE.ShaderMaterial;
  private readonly visorMat: THREE.MeshBasicMaterial;
  private readonly glowDiscMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly targetHaloMat: THREE.MeshBasicMaterial;
  private readonly kineticMat: THREE.MeshBasicMaterial;
  private readonly jerseyTex: THREE.CanvasTexture;
  private readonly jerseyMat: THREE.MeshBasicMaterial;
  private readonly badge: ReturnType<typeof createDynamicBadgeSprite>;

  // Articulated hierarchy pivots
  private readonly pelvisGroup: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly neckGroup: THREE.Group;
  private readonly visorMesh: THREE.Mesh;
  private readonly targetHaloMesh: THREE.Mesh;
  private readonly kineticRibbonMesh: THREE.Mesh;

  private readonly leftHip: THREE.Group;
  private readonly leftKnee: THREE.Group;
  private readonly leftAnkle: THREE.Group;

  private readonly rightHip: THREE.Group;
  private readonly rightKnee: THREE.Group;
  private readonly rightAnkle: THREE.Group;

  private readonly leftShoulder: THREE.Group;
  private readonly leftElbow: THREE.Group;

  private readonly rightShoulder: THREE.Group;
  private readonly rightElbow: THREE.Group;

  // Motion trail ring buffer (0.42s fading ribbon behind sprinting players)
  private readonly trailHistory: Array<{ x: number; z: number; t: number }> = [];
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private lastTrailTime = -1;

  constructor(
    id: string,
    jerseyNumber: number,
    team: TeamSide,
    cloneKind: PlayerFrameState['cloneKind'],
    geos: SharedRigGeometries,
    contactShadowMat: THREE.MeshBasicMaterial,
    glowDiscTex: THREE.CanvasTexture,
  ) {
    this.id = id;

    const palette = this.resolvePalette(team, cloneKind);
    this.bodyMat = createHologramShaderMaterial({
      coreColor: palette.core,
      rimColor: palette.rim,
      coreOpacity: cloneKind && cloneKind !== 'none' ? 0.46 : 0.62,
      rimPower: 2.15,
      rimIntensity: palette.rimIntensity,
    });

    // Subtle crisp accent shader for jersey collar, shorts cuffs, sock fold bands, and cleats
    this.kitAccentMat = createHologramShaderMaterial({
      coreColor: palette.accentCore,
      rimColor: palette.rim,
      coreOpacity: cloneKind && cloneKind !== 'none' ? 0.50 : 0.66,
      rimPower: 2.0,
      rimIntensity: palette.rimIntensity + 0.10,
    });

    this.visorMat = new THREE.MeshBasicMaterial({
      color: palette.visor,
      transparent: true,
      opacity: 0.95,
    });

    // Lightweight additive radial-gradient disc replacing post-processing bloom
    this.glowDiscMat = new THREE.MeshBasicMaterial({
      map: glowDiscTex,
      color: palette.ring,
      transparent: true,
      opacity: cloneKind && cloneKind !== 'none' ? 0.68 : 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.ringMat = new THREE.MeshBasicMaterial({
      color: palette.ring,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });

    this.targetHaloMat = new THREE.MeshBasicMaterial({
      color: HOLOSIM_COLORS.solutionHex,
      transparent: true,
      opacity: 0.90,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.kineticMat = new THREE.MeshBasicMaterial({
      color: HOLOSIM_COLORS.goldHex,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.jerseyTex = createJerseyNumberTexture(jerseyNumber, palette.jerseyHex);
    this.jerseyMat = new THREE.MeshBasicMaterial({
      map: this.jerseyTex,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    this.root = new THREE.Group();
    this.root.name = `holo_player_${id}`;

    // Grounded contact shadow disc at y = 0.015
    const shadowMesh = new THREE.Mesh(geos.shadowDisc, contactShadowMat);
    shadowMesh.position.y = 0.015;
    shadowMesh.renderOrder = 2;
    this.root.add(shadowMesh);

    // Signature MAYDAN additive radial glow disc flat on pitch at y = 0.020 (zero bloom cost!)
    const glowDiscMesh = new THREE.Mesh(geos.glowDisc, this.glowDiscMat);
    glowDiscMesh.position.y = 0.020;
    glowDiscMesh.renderOrder = 3;
    this.root.add(glowDiscMesh);

    // Tactical ground ring at y = 0.025 (#FFD60A gold for User Team, #FF3B30 crimson for Opponent)
    const ringMesh = new THREE.Mesh(geos.groundRing, this.ringMat);
    ringMesh.position.y = 0.025;
    ringMesh.renderOrder = 4;
    this.root.add(ringMesh);

    // Outer luminous Emerald Green (#34C759) ground halo for Active Target / Open Receiver
    this.targetHaloMesh = new THREE.Mesh(geos.targetHalo, this.targetHaloMat);
    this.targetHaloMesh.position.y = 0.028;
    this.targetHaloMesh.visible = false;
    this.targetHaloMesh.renderOrder = 5;
    this.root.add(this.targetHaloMesh);

    // Curved 3D Kinetic Movement Ribbon encircling focal player during feints/turns
    this.kineticRibbonMesh = new THREE.Mesh(geos.kineticRibbon, this.kineticMat);
    this.kineticRibbonMesh.visible = false;
    this.kineticRibbonMesh.renderOrder = 7;
    this.root.add(this.kineticRibbonMesh);

    // Pelvis root (fitted football shorts waistband; +0.05 offsets local hip y=-0.05 so hipWorldY === pose.pelvisY)
    this.pelvisGroup = new THREE.Group();
    this.pelvisGroup.position.y = ATHLETE_DIMS.basePelvisY + 0.05;
    this.root.add(this.pelvisGroup);

    const pelvisMesh = new THREE.Mesh(geos.pelvis, this.kitAccentMat);
    pelvisMesh.castShadow = true;
    this.pelvisGroup.add(pelvisMesh);

    // Sculpted V-Taper Athletic Football Jersey + Collar + Chest & Back Numbers
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.y = 0.085;
    this.pelvisGroup.add(this.torsoGroup);

    const torsoMesh = new THREE.Mesh(geos.torso, this.bodyMat);
    torsoMesh.castShadow = true;
    this.torsoGroup.add(torsoMesh);

    const collarMesh = new THREE.Mesh(geos.collar, this.kitAccentMat);
    collarMesh.position.y = 0.498;
    this.torsoGroup.add(collarMesh);

    const yokeMesh = new THREE.Mesh(geos.shoulderYoke, this.bodyMat);
    yokeMesh.position.y = 0.445;
    yokeMesh.castShadow = true;
    this.torsoGroup.add(yokeMesh);

    // Chest jersey number (+X facing front)
    const chestNum = new THREE.Mesh(geos.numberQuad, this.jerseyMat);
    chestNum.position.set(0.142, 0.30, 0);
    chestNum.rotation.y = Math.PI / 2;
    chestNum.renderOrder = 6;
    this.torsoGroup.add(chestNum);

    // Back jersey number (-X facing rear)
    const backNum = new THREE.Mesh(geos.numberQuad, this.jerseyMat);
    backNum.position.set(-0.142, 0.30, 0);
    backNum.rotation.y = -Math.PI / 2;
    backNum.renderOrder = 6;
    this.torsoGroup.add(backNum);

    // Neck + Strictly Featureless Smooth Oval Head + Toggleable Minimalist Front Visor Strip
    this.neckGroup = new THREE.Group();
    this.neckGroup.position.y = 0.505;
    this.torsoGroup.add(this.neckGroup);

    const neckMesh = new THREE.Mesh(geos.neck, this.bodyMat);
    neckMesh.position.y = 0.048;
    this.neckGroup.add(neckMesh);

    const headMesh = new THREE.Mesh(geos.head, this.bodyMat);
    headMesh.position.y = 0.198;
    headMesh.castShadow = true;
    this.neckGroup.add(headMesh);

    this.visorMesh = new THREE.Mesh(geos.visor, this.visorMat);
    this.visorMesh.position.set(0.097, 0.212, 0); // minimalist gaze line hugging brow contour
    this.neckGroup.add(this.visorMesh);

    // Left Arm (-Z) with sculpted jersey short sleeve
    this.leftShoulder = new THREE.Group();
    this.leftShoulder.position.set(0, 0.44, -0.22);
    this.torsoGroup.add(this.leftShoulder);
    this.leftShoulder.add(new THREE.Mesh(geos.sleeve, this.kitAccentMat));
    const lUpperArm = new THREE.Mesh(geos.upperArm, this.bodyMat);
    lUpperArm.castShadow = true;
    this.leftShoulder.add(lUpperArm);

    this.leftElbow = new THREE.Group();
    this.leftElbow.position.set(0, -0.27, 0);
    this.leftShoulder.add(this.leftElbow);
    this.leftElbow.add(new THREE.Mesh(geos.forearm, this.bodyMat));
    this.leftElbow.add(new THREE.Mesh(geos.hand, this.bodyMat));

    // Right Arm (+Z) with sculpted jersey short sleeve
    this.rightShoulder = new THREE.Group();
    this.rightShoulder.position.set(0, 0.44, 0.22);
    this.torsoGroup.add(this.rightShoulder);
    this.rightShoulder.add(new THREE.Mesh(geos.sleeve, this.kitAccentMat));
    const rUpperArm = new THREE.Mesh(geos.upperArm, this.bodyMat);
    rUpperArm.castShadow = true;
    this.rightShoulder.add(rUpperArm);

    this.rightElbow = new THREE.Group();
    this.rightElbow.position.set(0, -0.27, 0);
    this.rightShoulder.add(this.rightElbow);
    this.rightElbow.add(new THREE.Mesh(geos.forearm, this.bodyMat));
    this.rightElbow.add(new THREE.Mesh(geos.hand, this.bodyMat));

    // Left Leg (-Z) — 2-Bone IK hierarchy + fitted shorts + high sock cuff + sculpted cleat
    this.leftHip = new THREE.Group();
    this.leftHip.position.set(0, -0.05, -ATHLETE_DIMS.hipWidth * 0.5);
    this.pelvisGroup.add(this.leftHip);
    this.leftHip.add(new THREE.Mesh(geos.shortsLeg, this.kitAccentMat));
    const lThigh = new THREE.Mesh(geos.thigh, this.bodyMat);
    lThigh.castShadow = true;
    this.leftHip.add(lThigh);

    this.leftKnee = new THREE.Group();
    this.leftKnee.position.set(0, -ATHLETE_DIMS.thighLen, 0);
    this.leftHip.add(this.leftKnee);
    this.leftKnee.add(new THREE.Mesh(geos.sockCuff, this.kitAccentMat));
    const lShin = new THREE.Mesh(geos.shin, this.bodyMat);
    lShin.castShadow = true;
    this.leftKnee.add(lShin);

    this.leftAnkle = new THREE.Group();
    this.leftAnkle.position.set(0, -ATHLETE_DIMS.shinLen, 0);
    this.leftKnee.add(this.leftAnkle);
    this.leftAnkle.add(new THREE.Mesh(geos.cleat, this.kitAccentMat));

    // Right Leg (+Z) — 2-Bone IK hierarchy + fitted shorts + front-right SHORTS NUMBER + high sock cuff + sculpted cleat
    this.rightHip = new THREE.Group();
    this.rightHip.position.set(0, -0.05, ATHLETE_DIMS.hipWidth * 0.5);
    this.pelvisGroup.add(this.rightHip);
    this.rightHip.add(new THREE.Mesh(geos.shortsLeg, this.kitAccentMat));
    const shortsNum = new THREE.Mesh(geos.shortsNumberQuad, this.jerseyMat);
    shortsNum.position.set(0.084, -0.135, 0.018);
    shortsNum.rotation.y = Math.PI / 2;
    shortsNum.renderOrder = 6;
    this.rightHip.add(shortsNum);

    const rThigh = new THREE.Mesh(geos.thigh, this.bodyMat);
    rThigh.castShadow = true;
    this.rightHip.add(rThigh);

    this.rightKnee = new THREE.Group();
    this.rightKnee.position.set(0, -ATHLETE_DIMS.thighLen, 0);
    this.rightHip.add(this.rightKnee);
    this.rightKnee.add(new THREE.Mesh(geos.sockCuff, this.kitAccentMat));
    const rShin = new THREE.Mesh(geos.shin, this.bodyMat);
    rShin.castShadow = true;
    this.rightKnee.add(rShin);

    this.rightAnkle = new THREE.Group();
    this.rightAnkle.position.set(0, -ATHLETE_DIMS.shinLen, 0);
    this.rightKnee.add(this.rightAnkle);
    this.rightAnkle.add(new THREE.Mesh(geos.cleat, this.kitAccentMat));

    // High-contrast MAYDAN matte-black + gold pill badge above head (+40% larger for instant readability)
    this.badge = createDynamicBadgeSprite('YOU', HOLOSIM_COLORS.gold);
    this.badge.sprite.scale.set(1.52, 0.43, 1);
    this.badge.sprite.position.set(0, 2.28, 0);
    this.badge.sprite.visible = false;
    this.root.add(this.badge.sprite);

    // Invisible tap hitbox for tap-any-player-to-enter-FPV raycasting
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.hitboxMesh = new THREE.Mesh(geos.hitbox, hitMat);
    this.hitboxMesh.userData.playerId = id;
    this.root.add(this.hitboxMesh);

    // Pre-allocated 0.42s fading Motion Trail ribbon in world space
    this.trailGeo = new THREE.BufferGeometry();
    const verts = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const colors = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.trailGeo.setIndex(indices);
    this.trailMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.visible = false;
    this.trailMesh.renderOrder = 4;
  }

  private resolvePalette(team: TeamSide, cloneKind: PlayerFrameState['cloneKind']) {
    if (cloneKind === 'wrong_red') {
      return {
        core: HOLOSIM_COLORS.crimsonPlayerCoreHex,
        accentCore: 0x2a0c10,
        rim: HOLOSIM_COLORS.dangerHex,
        rimIntensity: 2.05,
        visor: 0xff8a80,
        ring: HOLOSIM_COLORS.dangerHex,
        jerseyHex: '#FF8A80',
      };
    }
    if (cloneKind === 'optimal_green') {
      return {
        core: 0x0a1e14,
        accentCore: 0x0e2a1b,
        rim: HOLOSIM_COLORS.solutionHex,
        rimIntensity: 2.1,
        visor: HOLOSIM_COLORS.goldHex,
        ring: HOLOSIM_COLORS.solutionHex,
        jerseyHex: '#FFD60A',
      };
    }
    if (team === 'opponent' || team === 'gk_opponent') {
      return {
        core: team === 'gk_opponent' ? 0x260d10 : HOLOSIM_COLORS.crimsonPlayerCoreHex,
        accentCore: 0x160709,
        rim: HOLOSIM_COLORS.dangerHex,
        rimIntensity: 2.05,
        visor: 0xff7a73,
        ring: HOLOSIM_COLORS.dangerHex,
        jerseyHex: '#FFFFFF',
      };
    }
    return {
      core: HOLOSIM_COLORS.obsidianPlayerCoreHex,
      accentCore: 0x0b0d11,
      rim: HOLOSIM_COLORS.goldHex,
      rimIntensity: 2.1,
      visor: HOLOSIM_COLORS.goldHex,
      ring: HOLOSIM_COLORS.goldHex,
      jerseyHex: team === 'gk_user' ? '#FFD60A' : '#FFFFFF',
    };
  }

  public applyState(
    state: PlayerFrameState,
    pose: BiomechanicsPose,
    simTime: number,
    visorEnabled: boolean,
    badgeLabel: string | null,
    nearFade: number,
  ): void {
    this.root.visible = state.visible !== false;
    // STRICT ZERO-HOPPING ROOT LOCK: playerGroup.position.y is ALWAYS locked to 0 on the pitch plane!
    this.root.position.set(state.position.x, 0, state.position.z);
    // +X forward -> rotation.y = -yaw matches (cos(yaw), 0, sin(yaw))
    this.root.rotation.y = -state.yaw;

    // Shader uniforms (Fresnel + Gold Shot Transition + FPV Near-Clip Fade)
    const fadeVal = nearFade * (state.opacityScale ?? 1.0);
    const goldVal = state.highlightGold ? 1.0 : 0.0;
    this.bodyMat.uniforms.uTime!.value = simTime;
    this.bodyMat.uniforms.uNearFade!.value = fadeVal;
    this.bodyMat.uniforms.uGoldBoost!.value = goldVal;

    this.kitAccentMat.uniforms.uTime!.value = simTime;
    this.kitAccentMat.uniforms.uNearFade!.value = fadeVal;
    this.kitAccentMat.uniforms.uGoldBoost!.value = goldVal;

    // Ground ring & additive glow disc: Danger Ring override (#FF3B30), Optimal/Open Target (#34C759), Opponent (#FF3B30), User Team (#FFD60A)
    const discHex = state.dangerRing
      ? HOLOSIM_COLORS.dangerHex
      : state.cloneKind === 'optimal_green' || state.isOpenTarget
        ? HOLOSIM_COLORS.solutionHex
        : state.team === 'opponent' || state.team === 'gk_opponent' || state.cloneKind === 'wrong_red'
          ? HOLOSIM_COLORS.dangerHex
          : HOLOSIM_COLORS.goldHex;
    this.ringMat.color.setHex(discHex);
    this.glowDiscMat.color.setHex(discHex);
    this.glowDiscMat.opacity = (state.cloneKind && state.cloneKind !== 'none' ? 0.65 : 0.88) * Math.min(1, nearFade);

    // Active Target / Open Receiver: outer luminous Emerald Green (#34C759) ground halo ring
    const showTargetHalo = Boolean(state.isOpenTarget) && nearFade > 0.35;
    this.targetHaloMesh.visible = showTargetHalo;
    if (showTargetHalo) {
      const pulse = 1.0 + 0.07 * Math.sin(simTime * 5.2);
      this.targetHaloMesh.scale.set(pulse, 1, pulse);
      this.targetHaloMat.opacity = 0.72 + 0.22 * Math.sin(simTime * 5.2);
    }

    // Curved 3D Kinetic Movement Ribbon around focal player during feints, half-turns, or sharp cuts
    const showKinetic =
      nearFade > 0.35 &&
      (Boolean(state.isFocalYou) || state.cloneKind === 'optimal_green') &&
      (Boolean(state.kineticTurnActive) || Math.abs(state.bodyFeintRoll) > 0.08 || Math.abs(state.angularVelocity) > 1.35);
    this.kineticRibbonMesh.visible = showKinetic;
    if (showKinetic) {
      this.kineticRibbonMesh.rotation.y = simTime * 4.4;
      this.kineticMat.color.setHex(state.cloneKind === 'optimal_green' ? HOLOSIM_COLORS.solutionHex : HOLOSIM_COLORS.goldHex);
    }

    // Visor toggle
    this.visorMesh.visible = visorEnabled && nearFade > 0.25;

    // High-contrast MAYDAN Matte-Black + Gold/Crimson Badge sprite
    if (badgeLabel && nearFade > 0.35) {
      const accent =
        state.badgeKey === 'press' ||
        state.badgeKey === 'wrong' ||
        state.badgeKey === 'red_x' ||
        state.badgeKey === 'statue'
          ? HOLOSIM_COLORS.danger
          : state.badgeKey === 'optimal'
            ? HOLOSIM_COLORS.solution
            : HOLOSIM_COLORS.gold;
      this.badge.updateText(badgeLabel, accent);
      if (state.badgeKey === 'red_x') {
        this.badge.sprite.scale.set(1.18, 0.56, 1);
      } else if (state.badgeKey === 'statue') {
        this.badge.sprite.scale.set(1.78, 0.50, 1);
      } else if (badgeLabel.length > 10) {
        this.badge.sprite.scale.set(2.45, 0.7, 1);
      } else {
        this.badge.sprite.scale.set(1.52, 0.43, 1);
      }
      this.badge.sprite.visible = true;
    } else {
      this.badge.sprite.visible = false;
    }

    // Apply articulated biomechanics to skeleton joints (+0.05 offsets local hip y=-0.05 so cleats stay flush at y=0)
    this.pelvisGroup.position.y = pose.pelvisY + 0.05;
    this.pelvisGroup.rotation.set(pose.gkDiveAngle, -pose.pelvisYaw, 0);

    // Torso pitch (-forward), lateral centrifugal bank (+right), spine counter-rotation, breathing
    this.torsoGroup.rotation.set(pose.torsoBank, -pose.shoulderYaw, -pose.torsoPitch);
    const breathScale = 1 + pose.chestBreath;
    this.torsoGroup.scale.set(breathScale, 1, breathScale);

    // Neck & featureless head scanning
    this.neckGroup.rotation.set(0, -pose.headYaw, pose.headPitch);

    // 2-Bone IK Legs
    this.leftHip.rotation.set(0, 0, pose.leftLeg.hipPitch);
    this.leftKnee.rotation.set(0, 0, -pose.leftLeg.kneeFlexion);
    this.leftAnkle.rotation.set(0, 0, pose.leftLeg.anklePitch);

    this.rightHip.rotation.set(0, 0, pose.rightLeg.hipPitch);
    this.rightKnee.rotation.set(0, 0, -pose.rightLeg.kneeFlexion);
    this.rightAnkle.rotation.set(0, 0, pose.rightLeg.anklePitch);

    // Close-range K-block leg spread
    if (pose.gkKBlock > 0.05) {
      this.leftHip.rotation.x = -0.65 * pose.gkKBlock;
      this.rightHip.rotation.x = 0.85 * pose.gkKBlock;
      this.leftKnee.rotation.z = -1.65 * pose.gkKBlock;
    } else {
      this.leftHip.rotation.x = 0;
      this.rightHip.rotation.x = 0;
    }

    // Arms (opposite swing + strictly anterior elbow flexion +0..140 deg)
    this.leftShoulder.rotation.set(-pose.leftShoulderRoll, 0, pose.leftShoulderPitch);
    this.leftElbow.rotation.set(0, 0, pose.leftElbowFlexion);

    this.rightShoulder.rotation.set(-pose.rightShoulderRoll, 0, pose.rightShoulderPitch);
    this.rightElbow.rotation.set(0, 0, pose.rightElbowFlexion);

    // Update 0.42-second fading Motion Trail ribbon when sprinting
    this.updateMotionTrail(state, simTime);
  }

  private updateMotionTrail(state: PlayerFrameState, simTime: number): void {
    if (this.lastTrailTime >= 0 && (simTime < this.lastTrailTime - 0.05 || simTime - this.lastTrailTime > 0.6)) {
      this.trailHistory.length = 0;
    }
    this.lastTrailTime = simTime;

    const showTrail =
      this.root.visible &&
      (state.team === 'user' || state.cloneKind === 'optimal_green' || state.cloneKind === 'wrong_red') &&
      state.speed > 2.4;

    if (showTrail) {
      this.trailHistory.push({ x: state.position.x, z: state.position.z, t: simTime });
      while (this.trailHistory.length > TRAIL_SEGMENTS) {
        this.trailHistory.shift();
      }
    }

    while (this.trailHistory.length > 0 && simTime - this.trailHistory[0]!.t > 0.42) {
      this.trailHistory.shift();
    }

    if (this.trailHistory.length < 3) {
      this.trailMesh.visible = false;
      return;
    }

    this.trailMesh.visible = true;
    const posAttr = this.trailGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = this.trailGeo.getAttribute('color') as THREE.BufferAttribute;

    const baseCol = state.cloneKind === 'wrong_red'
      ? new THREE.Color(HOLOSIM_COLORS.dangerHex)
      : state.cloneKind === 'optimal_green'
        ? new THREE.Color(HOLOSIM_COLORS.solutionHex)
        : new THREE.Color(HOLOSIM_COLORS.goldHex);

    const count = this.trailHistory.length;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const idx = Math.min(count - 1, Math.floor((i / (TRAIL_SEGMENTS - 1)) * (count - 1)));
      const pt = this.trailHistory[idx]!;
      const nextPt = this.trailHistory[Math.min(count - 1, idx + 1)]!;
      const dx = nextPt.x - pt.x;
      const dz = nextPt.z - pt.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;

      const fade = i / (TRAIL_SEGMENTS - 1);
      const halfWidth = 0.05 + fade * 0.16;

      posAttr.setXYZ(i * 2, pt.x + nx * halfWidth, 0.05, pt.z + nz * halfWidth);
      posAttr.setXYZ(i * 2 + 1, pt.x - nx * halfWidth, 0.05, pt.z - nz * halfWidth);

      const intensity = fade * fade;
      colAttr.setXYZ(i * 2, baseCol.r * intensity, baseCol.g * intensity, baseCol.b * intensity);
      colAttr.setXYZ(i * 2 + 1, baseCol.r * intensity, baseCol.g * intensity, baseCol.b * intensity);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  public clearTrail(): void {
    this.trailHistory.length = 0;
    this.trailMesh.visible = false;
  }

  public dispose(): void {
    this.bodyMat.dispose();
    this.kitAccentMat.dispose();
    this.visorMat.dispose();
    this.glowDiscMat.dispose();
    this.ringMat.dispose();
    this.targetHaloMat.dispose();
    this.kineticMat.dispose();
    this.jerseyTex.dispose();
    this.jerseyMat.dispose();
    this.badge.texture.dispose();
    (this.badge.sprite.material as THREE.SpriteMaterial).dispose();
    (this.hitboxMesh.material as THREE.Material).dispose();
    this.trailGeo.dispose();
    this.trailMat.dispose();
  }
}
