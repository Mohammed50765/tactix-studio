import { Animation } from '@babylonjs/core/Animations/animation';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { Scene } from '@babylonjs/core/scene';
import { CharacterAssetMetadata } from './types';

export interface LoadedCharacterRig {
  rootNode: TransformNode;
  meshes: AbstractMesh[];
  skeletons: Skeleton[];
  animationGroups: AnimationGroup[];
  metadata: CharacterAssetMetadata;
  dispose: () => void;
}

interface JointBundle {
  node: TransformNode;
  bone: Bone;
}

function qFromEuler(rxDeg: number, ryDeg: number, rzDeg: number): Quaternion {
  const degToRad = Math.PI / 180;
  return Quaternion.RotationYawPitchRoll(ryDeg * degToRad, rxDeg * degToRad, rzDeg * degToRad);
}

function addQuatTrack(
  group: AnimationGroup,
  name: string,
  target: TransformNode,
  fps: number,
  frames: Array<{ frame: number; rx: number; ry: number; rz: number }>
): void {
  const anim = new Animation(
    name,
    'rotationQuaternion',
    fps,
    Animation.ANIMATIONTYPE_QUATERNION,
    Animation.ANIMATIONLOOPMODE_CYCLE
  );
  anim.setKeys(
    frames.map((k) => ({
      frame: k.frame,
      value: qFromEuler(k.rx, k.ry, k.rz),
    }))
  );
  group.addTargetedAnimation(anim, target);
}

function addPosTrack(
  group: AnimationGroup,
  name: string,
  target: TransformNode,
  fps: number,
  frames: Array<{ frame: number; x: number; y: number; z: number }>
): void {
  const anim = new Animation(
    name,
    'position',
    fps,
    Animation.ANIMATIONTYPE_VECTOR3,
    Animation.ANIMATIONLOOPMODE_CYCLE
  );
  anim.setKeys(
    frames.map((k) => ({
      frame: k.frame,
      value: new Vector3(k.x, k.y, k.z),
    }))
  );
  group.addTargetedAnimation(anim, target);
}

/**
 * Builds an articulated 1.80m MAYDAN humanoid footballer with a real BABYLON.Skeleton,
 * 54 hierarchical Bones linked to TransformNodes, and 19 skeletal AnimationGroups
 * so Human Motion Engine works immediately offline with zero external dependencies.
 */
export function createProceduralFootballerRig(
  scene: Scene,
  shadowGenerator?: ShadowGenerator | null
): LoadedCharacterRig {
  const rootNode = new TransformNode('maydan_procedural_footballer_root', scene);
  const skeleton = new Skeleton('MaydanFootballerSkeleton', 'maydan_footballer_skel', scene);

  const joints: Record<string, JointBundle> = {};
  const createJoint = (
    name: string,
    parentName: string | null,
    localOffset: Vector3
  ): JointBundle => {
    const parentBundle = parentName ? joints[parentName] : undefined;
    const node = new TransformNode(`joint_${name}`, scene);
    node.parent = parentBundle ? parentBundle.node : rootNode;
    node.position = localOffset.clone();
    node.rotationQuaternion = Quaternion.Identity();

    const bone = new Bone(
      name,
      skeleton,
      parentBundle ? parentBundle.bone : null,
      Matrix.Translation(localOffset.x, localOffset.y, localOffset.z)
    );
    bone.linkTransformNode(node);

    const bundle = { node, bone };
    joints[name] = bundle;
    return bundle;
  };

  // 54-bone articulated football fallback. The primary skinned athlete remains a 67-bone Mixamo rig.
  // Joint offsets preserve the original 1.80m silhouette while adding real hand, finger and toe chains.
  createJoint('Root', null, Vector3.Zero());
  const hips = createJoint('Hips', 'Root', new Vector3(0, 0.94, 0));
  const spine = createJoint('Spine', 'Hips', new Vector3(0, 0.14, 0));
  // Split the lumbar-to-thoracic transition into two independent pivots without changing torso height.
  const spine1 = createJoint('Spine1', 'Spine', new Vector3(0, 0.06, 0));
  createJoint('Spine2', 'Spine1', new Vector3(0, 0.06, 0));
  const chest = createJoint('Chest', 'Spine2', new Vector3(0, 0.12, 0));
  const neck = createJoint('Neck', 'Chest', new Vector3(0, 0.24, 0));
  const head = createJoint('Head', 'Neck', new Vector3(0, 0.11, 0));

  createJoint('Clavicle_L', 'Chest', new Vector3(-0.16, 0.18, 0));
  const upperArmL = createJoint('UpperArm_L', 'Clavicle_L', new Vector3(-0.06, 0, 0));
  const forearmL = createJoint('Forearm_L', 'UpperArm_L', new Vector3(0, -0.27, 0));
  const handL = createJoint('Hand_L', 'Forearm_L', new Vector3(0, -0.255, 0.012));
  createJoint('Clavicle_R', 'Chest', new Vector3(0.16, 0.18, 0));
  const upperArmR = createJoint('UpperArm_R', 'Clavicle_R', new Vector3(0.06, 0, 0));
  const forearmR = createJoint('Forearm_R', 'UpperArm_R', new Vector3(0, -0.27, 0));
  const handR = createJoint('Hand_R', 'Forearm_R', new Vector3(0, -0.255, 0.012));

  // Four three-segment fingers and a two-segment thumb per hand: 28 articulated digit bones.
  for (const side of ['L', 'R'] as const) {
    const handName = side === 'L' ? 'Hand_L' : 'Hand_R';
    const outward = side === 'L' ? -1 : 1;
    createJoint(`Thumb1_${side}`, handName, new Vector3(outward * 0.044, -0.004, 0.012));
    createJoint(`Thumb2_${side}`, `Thumb1_${side}`, new Vector3(outward * 0.026, -0.026, 0));
    for (const [index, finger] of (['Index', 'Middle', 'Ring', 'Pinky'] as const).entries()) {
      const x = outward * (0.031 - index * 0.019);
      createJoint(`${finger}1_${side}`, handName, new Vector3(x, -0.078, 0.006));
      createJoint(`${finger}2_${side}`, `${finger}1_${side}`, new Vector3(0, -0.031, 0));
      createJoint(`${finger}3_${side}`, `${finger}2_${side}`, new Vector3(0, -0.027, 0));
    }
  }

  const thighL = createJoint('Thigh_L', 'Hips', new Vector3(-0.105, -0.05, 0));
  const shinL = createJoint('Shin_L', 'Thigh_L', new Vector3(0, -0.42, 0));
  const footL = createJoint('Foot_L', 'Shin_L', new Vector3(0, -0.41, 0));
  const toeL = createJoint('Toe_L', 'Foot_L', new Vector3(0, -0.006, 0.11));
  createJoint('ToeTip_L', 'Toe_L', new Vector3(0, 0, 0.055));

  const thighR = createJoint('Thigh_R', 'Hips', new Vector3(0.105, -0.05, 0));
  const shinR = createJoint('Shin_R', 'Thigh_R', new Vector3(0, -0.42, 0));
  const footR = createJoint('Foot_R', 'Shin_R', new Vector3(0, -0.41, 0));
  const toeR = createJoint('Toe_R', 'Foot_R', new Vector3(0, -0.006, 0.11));
  createJoint('ToeTip_R', 'Toe_R', new Vector3(0, 0, 0.055));

  // MAYDAN Obsidian & Gold kit materials
  const matJersey = new StandardMaterial('mat_maydan_jersey', scene);
  matJersey.diffuseColor = Color3.FromHexString('#181C24');
  matJersey.specularColor = new Color3(0.18, 0.18, 0.2);

  const matGoldTrim = new StandardMaterial('mat_maydan_gold_trim', scene);
  matGoldTrim.diffuseColor = Color3.FromHexString('#E5B935');
  matGoldTrim.emissiveColor = Color3.FromHexString('#3A2B06');
  matGoldTrim.specularColor = new Color3(0.65, 0.55, 0.2);

  const matShorts = new StandardMaterial('mat_maydan_shorts', scene);
  matShorts.diffuseColor = Color3.FromHexString('#0D1016');
  matShorts.specularColor = new Color3(0.12, 0.12, 0.14);

  const matSkin = new StandardMaterial('mat_maydan_skin', scene);
  matSkin.diffuseColor = Color3.FromHexString('#C88D68');
  matSkin.specularColor = new Color3(0.15, 0.12, 0.1);

  const matHair = new StandardMaterial('mat_maydan_hair', scene);
  matHair.diffuseColor = Color3.FromHexString('#141418');
  matHair.specularColor = new Color3(0.08, 0.08, 0.08);

  const matBoot = new StandardMaterial('mat_maydan_boot', scene);
  matBoot.diffuseColor = Color3.FromHexString('#10151D');
  matBoot.specularColor = new Color3(0.34, 0.32, 0.28);
  matBoot.specularPower = 52;

  const matSock = new StandardMaterial('mat_maydan_sock', scene);
  matSock.diffuseColor = Color3.FromHexString('#E8EAF0');
  matSock.specularColor = new Color3(0.12, 0.12, 0.14);

  const meshes: AbstractMesh[] = [];
  const registerMesh = (mesh: AbstractMesh, parent: TransformNode, mat: StandardMaterial) => {
    mesh.parent = parent;
    mesh.material = mat;
    mesh.receiveShadows = true;
    if (shadowGenerator) {
      shadowGenerator.addShadowCaster(mesh);
    }
    meshes.push(mesh);
    return mesh;
  };

  // Shared low-poly anatomy helper: rounded volumes create a continuous human silhouette.
  const addEllipsoid = (
    name: string,
    parent: TransformNode,
    mat: StandardMaterial,
    width: number,
    height: number,
    depth: number,
    position: Vector3,
    segments = 20
  ) => {
    const mesh = MeshBuilder.CreateSphere(
      name,
      { diameterX: width, diameterY: height, diameterZ: depth, segments },
      scene
    );
    mesh.position.copyFrom(position);
    return registerMesh(mesh, parent, mat);
  };

  // Pelvis and shorts: rounded hip volume with two tailored leg openings.
  addEllipsoid('pelvis_mesh', hips.node, matShorts, 0.34, 0.22, 0.245, new Vector3(0, 0.015, 0), 24);

  // Athletic torso: a tapered waist blending into a broader chest and shoulders.
  addEllipsoid('abdomen_mesh', spine.node, matJersey, 0.305, 0.31, 0.215, new Vector3(0, 0.105, 0), 24);
  addEllipsoid('chest_mesh', chest.node, matJersey, 0.405, 0.355, 0.245, new Vector3(0, 0.115, 0), 24);

  // Subtle kit construction details instead of a hard block across the chest.
  const collar = MeshBuilder.CreateCylinder(
    'collar_mesh',
    { diameterTop: 0.137, diameterBottom: 0.158, height: 0.045, tessellation: 24 },
    scene
  );
  collar.position.set(0, 0.265, 0);
  registerMesh(collar, chest.node, matGoldTrim);

  const chestCrest = MeshBuilder.CreateCylinder(
    'chest_crest_gold',
    { diameter: 0.072, height: 0.012, tessellation: 24 },
    scene
  );
  chestCrest.position.set(-0.115, 0.19, 0.119);
  chestCrest.rotation.x = Math.PI / 2;
  registerMesh(chestCrest, chest.node, matGoldTrim);

  const crestCore = MeshBuilder.CreateSphere(
    'chest_crest_core',
    { diameterX: 0.034, diameterY: 0.034, diameterZ: 0.012, segments: 16 },
    scene
  );
  crestCore.position.set(-0.115, 0.19, 0.128);
  registerMesh(crestCore, chest.node, matShorts);

  // Smooth neck and deliberately featureless human head: no eyes, nose, mouth or facial marks.
  const neckMesh = MeshBuilder.CreateCylinder(
    'neck_mesh',
    { diameterTop: 0.105, diameterBottom: 0.13, height: 0.15, tessellation: 24 },
    scene
  );
  neckMesh.position.set(0, 0.055, 0);
  registerMesh(neckMesh, neck.node, matSkin);

  addEllipsoid('head_mesh', head.node, matSkin, 0.188, 0.245, 0.205, new Vector3(0, 0.105, 0.012), 28);
  // Small ears provide a human head silhouette without adding facial features.
  addEllipsoid('ear_L', head.node, matSkin, 0.038, 0.066, 0.035, new Vector3(-0.092, 0.105, 0.005), 16);
  addEllipsoid('ear_R', head.node, matSkin, 0.038, 0.066, 0.035, new Vector3(0.092, 0.105, 0.005), 16);

  // Close-cropped athletic hair: crown + rear volume, leaving the blank face fully clear.
  addEllipsoid('hair_cap_mesh', head.node, matHair, 0.202, 0.112, 0.218, new Vector3(0, 0.188, -0.012), 24);
  addEllipsoid('hair_back_mesh', head.node, matHair, 0.185, 0.145, 0.105, new Vector3(0, 0.075, -0.073), 20);

  // Arms: articulated clavicle, upper arm, forearm, wrist, palm and individual fingers.
  const buildArm = (
    upperNode: TransformNode,
    foreNode: TransformNode,
    handNode: TransformNode,
    side: 'L' | 'R'
  ) => {
    addEllipsoid('shoulder_' + side, upperNode, matJersey, 0.152, 0.17, 0.16, new Vector3(0, 0.015, 0), 20);
    addEllipsoid('sleeve_' + side, upperNode, matJersey, 0.128, 0.235, 0.135, new Vector3(0, -0.09, 0), 20);
    const cuff = MeshBuilder.CreateCylinder(
      'sleeve_cuff_' + side,
      { diameterTop: 0.101, diameterBottom: 0.108, height: 0.022, tessellation: 20 },
      scene
    );
    cuff.position.set(0, -0.192, 0);
    registerMesh(cuff, upperNode, matGoldTrim);

    addEllipsoid('upper_arm_' + side, upperNode, matSkin, 0.092, 0.255, 0.092, new Vector3(0, -0.205, 0), 20);
    addEllipsoid('forearm_' + side, foreNode, matSkin, 0.082, 0.265, 0.082, new Vector3(0, -0.115, 0), 20);
    addEllipsoid('hand_' + side, handNode, matSkin, 0.084, 0.105, 0.052, new Vector3(0, -0.034, 0.008), 20);

    addEllipsoid('thumb_proximal_' + side, joints[`Thumb1_${side}`]!.node, matSkin, 0.026, 0.05, 0.026, new Vector3(0, -0.018, 0), 14);
    addEllipsoid('thumb_distal_' + side, joints[`Thumb2_${side}`]!.node, matSkin, 0.022, 0.042, 0.022, new Vector3(0, -0.015, 0), 14);
    for (const [index, finger] of (['Index', 'Middle', 'Ring', 'Pinky'] as const).entries()) {
      const width = index === 3 ? 0.017 : 0.019;
      for (const segment of [1, 2, 3] as const) {
        const node = joints[`${finger}${segment}_${side}`]!.node;
        addEllipsoid(
          `finger_${finger.toLowerCase()}_${segment}_${side}`,
          node,
          matSkin,
          width,
          segment === 3 ? 0.029 : 0.034,
          0.018,
          new Vector3(0, -0.014, 0),
          12
        );
      }
    }
    // A subtle wrist tendon strip makes the wrist/palm transition read as human rather than a mitten.
    addEllipsoid('wrist_tendon_' + side, handNode, matSkin, 0.058, 0.052, 0.042, new Vector3(0, 0.015, 0.002), 16);
  };
  buildArm(upperArmL.node, forearmL.node, handL.node, 'L');
  buildArm(upperArmR.node, forearmR.node, handR.node, 'R');

  // Football shorts, athletic thighs, fitted socks, articulated toe joints and shaped boots.
  const buildLeg = (
    thighNode: TransformNode,
    shinNode: TransformNode,
    footNode: TransformNode,
    toeNode: TransformNode,
    toeTipNode: TransformNode,
    side: 'L' | 'R'
  ) => {
    addEllipsoid('short_leg_' + side, thighNode, matShorts, 0.16, 0.30, 0.17, new Vector3(0, -0.115, 0), 20);
    addEllipsoid('thigh_skin_' + side, thighNode, matSkin, 0.135, 0.34, 0.135, new Vector3(0, -0.305, 0), 20);

    const sockShaft = MeshBuilder.CreateCylinder(
      'sock_shaft_' + side,
      { diameterTop: 0.112, diameterBottom: 0.088, height: 0.365, tessellation: 24 },
      scene
    );
    sockShaft.position.set(0, -0.215, 0);
    registerMesh(sockShaft, shinNode, matSock);

    const sockCuff = MeshBuilder.CreateCylinder(
      'sock_cuff_' + side,
      { diameterTop: 0.115, diameterBottom: 0.112, height: 0.034, tessellation: 24 },
      scene
    );
    sockCuff.position.set(0, -0.045, 0);
    registerMesh(sockCuff, shinNode, matGoldTrim);

    // The boot's forefoot is attached to the toe joint so it can articulate during plant and push-off.
    addEllipsoid('boot_body_' + side, footNode, matBoot, 0.128, 0.092, 0.255, new Vector3(0, -0.018, 0.063), 22);
    addEllipsoid('boot_toe_' + side, toeNode, matBoot, 0.126, 0.075, 0.112, new Vector3(0, -0.016, 0.032), 18);
    addEllipsoid('boot_toe_tip_' + side, toeTipNode, matBoot, 0.084, 0.052, 0.058, new Vector3(0, -0.01, 0.018), 14);

    const bootSole = MeshBuilder.CreateBox(
      'boot_sole_' + side,
      { width: 0.116, height: 0.018, depth: 0.228 },
      scene
    );
    bootSole.position.set(0, -0.066, 0.058);
    registerMesh(bootSole, footNode, matShorts);

    const bootStripe = MeshBuilder.CreateBox(
      'boot_stripe_' + side,
      { width: 0.014, height: 0.012, depth: 0.13 },
      scene
    );
    bootStripe.position.set(0, 0.025, 0.065);
    registerMesh(bootStripe, footNode, matGoldTrim);

    for (let stud = 0; stud < 3; stud++) {
      const studMesh = MeshBuilder.CreateCylinder(
        'boot_stud_' + side + '_' + stud,
        { diameter: 0.018, height: 0.018, tessellation: 10 },
        scene
      );
      studMesh.position.set((stud - 1) * 0.034, -0.078, 0.105 + (stud % 2) * 0.035);
      registerMesh(studMesh, footNode, matGoldTrim);
    }
  };
  buildLeg(thighL.node, shinL.node, footL.node, toeL.node, joints['ToeTip_L']!.node, 'L');
  buildLeg(thighR.node, shinR.node, footR.node, toeR.node, joints['ToeTip_R']!.node, 'R');

  // --- 19 Authentic Football Skeletal AnimationGroups ---
  const fps = 30;
  const animationGroups: AnimationGroup[] = [];

  // 1. Idle (2.0s breathing & poised ready stance)
  const idleGroup = new AnimationGroup('Idle', scene);
  addPosTrack(idleGroup, 'idle_hips_pos', hips.node, fps, [
    { frame: 0, x: 0, y: 0.93, z: 0 },
    { frame: 30, x: 0, y: 0.945, z: 0 },
    { frame: 60, x: 0, y: 0.93, z: 0 },
  ]);
  addQuatTrack(idleGroup, 'idle_chest', chest.node, fps, [
    { frame: 0, rx: 4, ry: 0, rz: 0 },
    { frame: 30, rx: 2, ry: 2, rz: 0 },
    { frame: 60, rx: 4, ry: 0, rz: 0 },
  ]);
  addQuatTrack(idleGroup, 'idle_armL', upperArmL.node, fps, [
    { frame: 0, rx: 6, ry: 0, rz: -10 },
    { frame: 30, rx: 3, ry: 0, rz: -12 },
    { frame: 60, rx: 6, ry: 0, rz: -10 },
  ]);
  addQuatTrack(idleGroup, 'idle_armR', upperArmR.node, fps, [
    { frame: 0, rx: 6, ry: 0, rz: 10 },
    { frame: 30, rx: 3, ry: 0, rz: 12 },
    { frame: 60, rx: 6, ry: 0, rz: 10 },
  ]);
  addQuatTrack(idleGroup, 'idle_foreL', forearmL.node, fps, [
    { frame: 0, rx: -24, ry: 0, rz: 0 },
    { frame: 60, rx: -24, ry: 0, rz: 0 },
  ]);
  addQuatTrack(idleGroup, 'idle_foreR', forearmR.node, fps, [
    { frame: 0, rx: -24, ry: 0, rz: 0 },
    { frame: 60, rx: -24, ry: 0, rz: 0 },
  ]);
  addQuatTrack(idleGroup, 'idle_thighL', thighL.node, fps, [
    { frame: 0, rx: -8, ry: 0, rz: -3 },
    { frame: 60, rx: -8, ry: 0, rz: -3 },
  ]);
  addQuatTrack(idleGroup, 'idle_shinL', shinL.node, fps, [
    { frame: 0, rx: 14, ry: 0, rz: 0 },
    { frame: 60, rx: 14, ry: 0, rz: 0 },
  ]);
  addQuatTrack(idleGroup, 'idle_thighR', thighR.node, fps, [
    { frame: 0, rx: -8, ry: 0, rz: 3 },
    { frame: 60, rx: -8, ry: 0, rz: 3 },
  ]);
  addQuatTrack(idleGroup, 'idle_shinR', shinR.node, fps, [
    { frame: 0, rx: 14, ry: 0, rz: 0 },
    { frame: 60, rx: 14, ry: 0, rz: 0 },
  ]);
  animationGroups.push(idleGroup);

  // 2. Jog (0.8s smooth athletic stride)
  const jogGroup = new AnimationGroup('Jog', scene);
  addPosTrack(jogGroup, 'jog_hips', hips.node, fps, [
    { frame: 0, x: 0, y: 0.91, z: 0 },
    { frame: 6, x: 0, y: 0.96, z: 0 },
    { frame: 12, x: 0, y: 0.91, z: 0 },
    { frame: 18, x: 0, y: 0.96, z: 0 },
    { frame: 24, x: 0, y: 0.91, z: 0 },
  ]);
  addQuatTrack(jogGroup, 'jog_chest', chest.node, fps, [
    { frame: 0, rx: 10, ry: -6, rz: 0 },
    { frame: 12, rx: 10, ry: 6, rz: 0 },
    { frame: 24, rx: 10, ry: -6, rz: 0 },
  ]);
  addQuatTrack(jogGroup, 'jog_thighL', thighL.node, fps, [
    { frame: 0, rx: -34, ry: 0, rz: 0 },
    { frame: 12, rx: 24, ry: 0, rz: 0 },
    { frame: 24, rx: -34, ry: 0, rz: 0 },
  ]);
  addQuatTrack(jogGroup, 'jog_shinL', shinL.node, fps, [
    { frame: 0, rx: 20, ry: 0, rz: 0 },
    { frame: 6, rx: 52, ry: 0, rz: 0 },
    { frame: 12, rx: 12, ry: 0, rz: 0 },
    { frame: 18, rx: 62, ry: 0, rz: 0 },
    { frame: 24, rx: 20, ry: 0, rz: 0 },
  ]);
  addQuatTrack(jogGroup, 'jog_thighR', thighR.node, fps, [
    { frame: 0, rx: 24, ry: 0, rz: 0 },
    { frame: 12, rx: -34, ry: 0, rz: 0 },
    { frame: 24, rx: 24, ry: 0, rz: 0 },
  ]);
  addQuatTrack(jogGroup, 'jog_shinR', shinR.node, fps, [
    { frame: 0, rx: 12, ry: 0, rz: 0 },
    { frame: 6, rx: 62, ry: 0, rz: 0 },
    { frame: 12, rx: 20, ry: 0, rz: 0 },
    { frame: 18, rx: 52, ry: 0, rz: 0 },
    { frame: 24, rx: 12, ry: 0, rz: 0 },
  ]);
  addQuatTrack(jogGroup, 'jog_armL', upperArmL.node, fps, [
    { frame: 0, rx: 28, ry: 0, rz: -10 },
    { frame: 12, rx: -32, ry: 0, rz: -10 },
    { frame: 24, rx: 28, ry: 0, rz: -10 },
  ]);
  addQuatTrack(jogGroup, 'jog_armR', upperArmR.node, fps, [
    { frame: 0, rx: -32, ry: 0, rz: 10 },
    { frame: 12, rx: 28, ry: 0, rz: 10 },
    { frame: 24, rx: -32, ry: 0, rz: 10 },
  ]);
  addQuatTrack(jogGroup, 'jog_foreL', forearmL.node, fps, [
    { frame: 0, rx: -68, ry: 0, rz: 0 },
    { frame: 24, rx: -68, ry: 0, rz: 0 },
  ]);
  addQuatTrack(jogGroup, 'jog_foreR', forearmR.node, fps, [
    { frame: 0, rx: -68, ry: 0, rz: 0 },
    { frame: 24, rx: -68, ry: 0, rz: 0 },
  ]);
  animationGroups.push(jogGroup);

  // 3. Sprint (0.53s explosive high-knee football sprint)
  const sprintGroup = new AnimationGroup('Sprint', scene);
  addPosTrack(sprintGroup, 'spr_hips', hips.node, fps, [
    { frame: 0, x: 0, y: 0.89, z: 0 },
    { frame: 4, x: 0, y: 0.97, z: 0 },
    { frame: 8, x: 0, y: 0.89, z: 0 },
    { frame: 12, x: 0, y: 0.97, z: 0 },
    { frame: 16, x: 0, y: 0.89, z: 0 },
  ]);
  addQuatTrack(sprintGroup, 'spr_chest', chest.node, fps, [
    { frame: 0, rx: 22, ry: -10, rz: 0 },
    { frame: 8, rx: 22, ry: 10, rz: 0 },
    { frame: 16, rx: 22, ry: -10, rz: 0 },
  ]);
  addQuatTrack(sprintGroup, 'spr_thighL', thighL.node, fps, [
    { frame: 0, rx: -60, ry: 0, rz: 0 },
    { frame: 8, rx: 42, ry: 0, rz: 0 },
    { frame: 16, rx: -60, ry: 0, rz: 0 },
  ]);
  addQuatTrack(sprintGroup, 'spr_shinL', shinL.node, fps, [
    { frame: 0, rx: 32, ry: 0, rz: 0 },
    { frame: 4, rx: 86, ry: 0, rz: 0 },
    { frame: 8, rx: 14, ry: 0, rz: 0 },
    { frame: 12, rx: 92, ry: 0, rz: 0 },
    { frame: 16, rx: 32, ry: 0, rz: 0 },
  ]);
  addQuatTrack(sprintGroup, 'spr_thighR', thighR.node, fps, [
    { frame: 0, rx: 42, ry: 0, rz: 0 },
    { frame: 8, rx: -60, ry: 0, rz: 0 },
    { frame: 16, rx: 42, ry: 0, rz: 0 },
  ]);
  addQuatTrack(sprintGroup, 'spr_shinR', shinR.node, fps, [
    { frame: 0, rx: 14, ry: 0, rz: 0 },
    { frame: 4, rx: 92, ry: 0, rz: 0 },
    { frame: 8, rx: 32, ry: 0, rz: 0 },
    { frame: 12, rx: 86, ry: 0, rz: 0 },
    { frame: 16, rx: 14, ry: 0, rz: 0 },
  ]);
  addQuatTrack(sprintGroup, 'spr_armL', upperArmL.node, fps, [
    { frame: 0, rx: 48, ry: 0, rz: -12 },
    { frame: 8, rx: -54, ry: 0, rz: -12 },
    { frame: 16, rx: 48, ry: 0, rz: -12 },
  ]);
  addQuatTrack(sprintGroup, 'spr_armR', upperArmR.node, fps, [
    { frame: 0, rx: -54, ry: 0, rz: 12 },
    { frame: 8, rx: 48, ry: 0, rz: 12 },
    { frame: 16, rx: -54, ry: 0, rz: 12 },
  ]);
  addQuatTrack(sprintGroup, 'spr_foreL', forearmL.node, fps, [
    { frame: 0, rx: -88, ry: 0, rz: 0 },
    { frame: 16, rx: -88, ry: 0, rz: 0 },
  ]);
  addQuatTrack(sprintGroup, 'spr_foreR', forearmR.node, fps, [
    { frame: 0, rx: -88, ry: 0, rz: 0 },
    { frame: 16, rx: -88, ry: 0, rz: 0 },
  ]);
  animationGroups.push(sprintGroup);

  // 4 & 5. Turn_Left & Turn_Right (pivot cut & shoulder check)
  const buildTurnGroup = (name: string, dir: -1 | 1) => {
    const g = new AnimationGroup(name, scene);
    addPosTrack(g, `${name}_hips`, hips.node, fps, [
      { frame: 0, x: 0, y: 0.88, z: 0 },
      { frame: 12, x: 0, y: 0.91, z: 0 },
      { frame: 24, x: 0, y: 0.88, z: 0 },
    ]);
    addQuatTrack(g, `${name}_chest`, chest.node, fps, [
      { frame: 0, rx: 12, ry: dir * 24, rz: dir * -10 },
      { frame: 12, rx: 14, ry: dir * 32, rz: dir * -12 },
      { frame: 24, rx: 12, ry: dir * 24, rz: dir * -10 },
    ]);
    addQuatTrack(g, `${name}_spine`, spine.node, fps, [
      { frame: 0, rx: 5, ry: dir * 7, rz: dir * -3 },
      { frame: 12, rx: 8, ry: dir * 12, rz: dir * -5 },
      { frame: 24, rx: 5, ry: dir * 7, rz: dir * -3 },
    ]);
    addQuatTrack(g, `${name}_spine1`, spine1.node, fps, [
      { frame: 0, rx: 3, ry: dir * 8, rz: dir * -3 },
      { frame: 12, rx: 5, ry: dir * 13, rz: dir * -4 },
      { frame: 24, rx: 3, ry: dir * 8, rz: dir * -3 },
    ]);
    addQuatTrack(g, `${name}_neck`, neck.node, fps, [
      { frame: 0, rx: -2, ry: -dir * 4, rz: 0 },
      { frame: 12, rx: -3, ry: -dir * 7, rz: 0 },
      { frame: 24, rx: -2, ry: -dir * 4, rz: 0 },
    ]);
    addQuatTrack(g, `${name}_head`, head.node, fps, [
      { frame: 0, rx: 0, ry: -dir * 8, rz: 0 },
      { frame: 12, rx: -2, ry: -dir * 12, rz: 0 },
      { frame: 24, rx: 0, ry: -dir * 8, rz: 0 },
    ]);
    addQuatTrack(g, `${name}_thighL`, thighL.node, fps, [
      { frame: 0, rx: -22, ry: dir * 12, rz: -6 },
      { frame: 12, rx: -8, ry: dir * 16, rz: -10 },
      { frame: 24, rx: -22, ry: dir * 12, rz: -6 },
    ]);
    addQuatTrack(g, `${name}_thighR`, thighR.node, fps, [
      { frame: 0, rx: -10, ry: dir * 12, rz: 8 },
      { frame: 12, rx: -26, ry: dir * 16, rz: 6 },
      { frame: 24, rx: -10, ry: dir * 12, rz: 8 },
    ]);
    addQuatTrack(g, `${name}_shinL`, shinL.node, fps, [
      { frame: 0, rx: 32, ry: 0, rz: 0 },
      { frame: 24, rx: 32, ry: 0, rz: 0 },
    ]);
    addQuatTrack(g, `${name}_shinR`, shinR.node, fps, [
      { frame: 0, rx: 32, ry: 0, rz: 0 },
      { frame: 24, rx: 32, ry: 0, rz: 0 },
    ]);
    addQuatTrack(g, `${name}_armL`, upperArmL.node, fps, [
      { frame: 0, rx: -15, ry: 0, rz: -34 },
      { frame: 24, rx: -15, ry: 0, rz: -34 },
    ]);
    addQuatTrack(g, `${name}_armR`, upperArmR.node, fps, [
      { frame: 0, rx: -15, ry: 0, rz: 34 },
      { frame: 24, rx: -15, ry: 0, rz: 34 },
    ]);
    return g;
  };
  animationGroups.push(buildTurnGroup('Turn_Left', -1));
  animationGroups.push(buildTurnGroup('Turn_Right', 1));

  // 6. Kick (0.7s explosive strike with right-leg windup & follow-through)
  const kickGroup = new AnimationGroup('Kick', scene);
  addPosTrack(kickGroup, 'kick_hips', hips.node, fps, [
    { frame: 0, x: 0, y: 0.92, z: 0 },
    { frame: 7, x: -0.05, y: 0.89, z: -0.04 },
    { frame: 12, x: 0, y: 0.91, z: 0.05 },
    { frame: 21, x: 0, y: 0.93, z: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_chest', chest.node, fps, [
    { frame: 0, rx: 8, ry: -10, rz: 0 },
    { frame: 7, rx: -10, ry: 22, rz: -8 },
    { frame: 12, rx: 16, ry: -26, rz: 10 },
    { frame: 21, rx: 6, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_spine', spine.node, fps, [
    { frame: 0, rx: 4, ry: -3, rz: 0 },
    { frame: 7, rx: -4, ry: 8, rz: -3 },
    { frame: 12, rx: 7, ry: -10, rz: 4 },
    { frame: 21, rx: 2, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_spine1', spine1.node, fps, [
    { frame: 0, rx: 3, ry: -3, rz: 0 },
    { frame: 7, rx: -5, ry: 10, rz: -4 },
    { frame: 12, rx: 8, ry: -12, rz: 5 },
    { frame: 21, rx: 2, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_neck', neck.node, fps, [
    { frame: 0, rx: -2, ry: 2, rz: 0 },
    { frame: 7, rx: 4, ry: -5, rz: 0 },
    { frame: 12, rx: -3, ry: 6, rz: 0 },
    { frame: 21, rx: 0, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_head', head.node, fps, [
    { frame: 0, rx: -1, ry: 0, rz: 0 },
    { frame: 7, rx: 3, ry: -4, rz: 0 },
    { frame: 12, rx: -2, ry: 5, rz: 0 },
    { frame: 21, rx: 0, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_thighR', thighR.node, fps, [
    { frame: 0, rx: -10, ry: 0, rz: 0 },
    { frame: 7, rx: 46, ry: 0, rz: 8 },
    { frame: 12, rx: -68, ry: -10, rz: 4 },
    { frame: 21, rx: -8, ry: 0, rz: 3 },
  ]);
  addQuatTrack(kickGroup, 'kick_shinR', shinR.node, fps, [
    { frame: 0, rx: 18, ry: 0, rz: 0 },
    { frame: 7, rx: 78, ry: 0, rz: 0 },
    { frame: 12, rx: 6, ry: 0, rz: 0 },
    { frame: 21, rx: 14, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_thighL', thighL.node, fps, [
    { frame: 0, rx: -12, ry: 0, rz: -6 },
    { frame: 12, rx: -22, ry: 0, rz: -12 },
    { frame: 21, rx: -8, ry: 0, rz: -3 },
  ]);
  addQuatTrack(kickGroup, 'kick_shinL', shinL.node, fps, [
    { frame: 0, rx: 22, ry: 0, rz: 0 },
    { frame: 12, rx: 32, ry: 0, rz: 0 },
    { frame: 21, rx: 14, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickGroup, 'kick_armL', upperArmL.node, fps, [
    { frame: 0, rx: 10, ry: 0, rz: -18 },
    { frame: 7, rx: -40, ry: 0, rz: -42 },
    { frame: 12, rx: 28, ry: 0, rz: -30 },
    { frame: 21, rx: 6, ry: 0, rz: -10 },
  ]);
  addQuatTrack(kickGroup, 'kick_armR', upperArmR.node, fps, [
    { frame: 0, rx: 10, ry: 0, rz: 18 },
    { frame: 7, rx: 28, ry: 0, rz: 28 },
    { frame: 12, rx: -34, ry: 0, rz: 38 },
    { frame: 21, rx: 6, ry: 0, rz: 10 },
  ]);
  animationGroups.push(kickGroup);

  // Mirrored left-foot strike keeps preferred-foot contact selection biomechanically correct.
  const kickLeftGroup = new AnimationGroup('Kick_Left', scene);
  addPosTrack(kickLeftGroup, 'kick_left_hips', hips.node, fps, [
    { frame: 0, x: 0, y: 0.92, z: 0 },
    { frame: 7, x: 0.05, y: 0.89, z: -0.04 },
    { frame: 12, x: 0, y: 0.91, z: 0.05 },
    { frame: 21, x: 0, y: 0.93, z: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_chest', chest.node, fps, [
    { frame: 0, rx: 8, ry: 10, rz: 0 },
    { frame: 7, rx: -10, ry: -22, rz: 8 },
    { frame: 12, rx: 16, ry: 26, rz: -10 },
    { frame: 21, rx: 6, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_spine', spine.node, fps, [
    { frame: 0, rx: 4, ry: 3, rz: 0 },
    { frame: 7, rx: -4, ry: -8, rz: 3 },
    { frame: 12, rx: 7, ry: 10, rz: -4 },
    { frame: 21, rx: 2, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_spine1', spine1.node, fps, [
    { frame: 0, rx: 3, ry: 3, rz: 0 },
    { frame: 7, rx: -5, ry: -10, rz: 4 },
    { frame: 12, rx: 8, ry: 12, rz: -5 },
    { frame: 21, rx: 2, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_neck', neck.node, fps, [
    { frame: 0, rx: -2, ry: -2, rz: 0 },
    { frame: 7, rx: 4, ry: 5, rz: 0 },
    { frame: 12, rx: -3, ry: -6, rz: 0 },
    { frame: 21, rx: 0, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_head', head.node, fps, [
    { frame: 0, rx: -1, ry: 0, rz: 0 },
    { frame: 7, rx: 3, ry: 4, rz: 0 },
    { frame: 12, rx: -2, ry: -5, rz: 0 },
    { frame: 21, rx: 0, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_thigh', thighL.node, fps, [
    { frame: 0, rx: -10, ry: 0, rz: -8 },
    { frame: 7, rx: 46, ry: 0, rz: -8 },
    { frame: 12, rx: -68, ry: 10, rz: -4 },
    { frame: 21, rx: -8, ry: 0, rz: -3 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_shin', shinL.node, fps, [
    { frame: 0, rx: 18, ry: 0, rz: 0 },
    { frame: 7, rx: 78, ry: 0, rz: 0 },
    { frame: 12, rx: 6, ry: 0, rz: 0 },
    { frame: 21, rx: 14, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_right_support_thigh', thighR.node, fps, [
    { frame: 0, rx: -12, ry: 0, rz: 6 },
    { frame: 12, rx: -22, ry: 0, rz: 12 },
    { frame: 21, rx: -8, ry: 0, rz: 3 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_right_support_shin', shinR.node, fps, [
    { frame: 0, rx: 22, ry: 0, rz: 0 },
    { frame: 12, rx: 32, ry: 0, rz: 0 },
    { frame: 21, rx: 14, ry: 0, rz: 0 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_armL', upperArmL.node, fps, [
    { frame: 0, rx: 10, ry: 0, rz: -18 },
    { frame: 7, rx: 28, ry: 0, rz: -28 },
    { frame: 12, rx: -34, ry: 0, rz: -38 },
    { frame: 21, rx: 6, ry: 0, rz: -10 },
  ]);
  addQuatTrack(kickLeftGroup, 'kick_left_armR', upperArmR.node, fps, [
    { frame: 0, rx: 10, ry: 0, rz: 18 },
    { frame: 7, rx: -40, ry: 0, rz: 42 },
    { frame: 12, rx: 28, ry: 0, rz: 30 },
    { frame: 21, rx: 6, ry: 0, rz: 10 },
  ]);
  animationGroups.push(kickLeftGroup);

  // 7. Pass (0.7s controlled inside-foot push, with mirrored left/right contact variants).
  const buildPassGroup = (foot: 'left' | 'right'): AnimationGroup => {
    const isRight = foot === 'right';
    const name = isRight ? 'Pass' : 'Pass_Left';
    const swingThigh = isRight ? thighR.node : thighL.node;
    const swingShin = isRight ? shinR.node : shinL.node;
    const supportThigh = isRight ? thighL.node : thighR.node;
    const supportShin = isRight ? shinL.node : shinR.node;
    const side = isRight ? 1 : -1;
    const group = new AnimationGroup(name, scene);

    addPosTrack(group, name + '_hips', hips.node, fps, [
      { frame: 0, x: 0, y: 0.92, z: 0 },
      { frame: 6, x: -side * 0.035, y: 0.87, z: -0.035 },
      { frame: 11, x: 0, y: 0.90, z: 0.045 },
      { frame: 21, x: 0, y: 0.92, z: 0 },
    ]);
    addQuatTrack(group, name + '_chest', chest.node, fps, [
      { frame: 0, rx: 6, ry: -side * 5, rz: 0 },
      { frame: 6, rx: -3, ry: side * 12, rz: -side * 4 },
      { frame: 11, rx: 8, ry: -side * 9, rz: side * 5 },
      { frame: 21, rx: 4, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_spine', spine.node, fps, [
      { frame: 0, rx: 3, ry: -side * 3, rz: 0 },
      { frame: 6, rx: -2, ry: side * 6, rz: -side * 2 },
      { frame: 11, rx: 5, ry: -side * 7, rz: side * 3 },
      { frame: 21, rx: 2, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_spine1', spine1.node, fps, [
      { frame: 0, rx: 2, ry: -side * 2, rz: 0 },
      { frame: 6, rx: -2, ry: side * 7, rz: -side * 3 },
      { frame: 11, rx: 6, ry: -side * 8, rz: side * 4 },
      { frame: 21, rx: 2, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_neck', neck.node, fps, [
      { frame: 0, rx: -1, ry: side * 2, rz: 0 },
      { frame: 6, rx: 2, ry: -side * 4, rz: 0 },
      { frame: 11, rx: -2, ry: side * 4, rz: 0 },
      { frame: 21, rx: 0, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_head', head.node, fps, [
      { frame: 0, rx: 0, ry: side * 2, rz: 0 },
      { frame: 6, rx: 2, ry: -side * 5, rz: 0 },
      { frame: 11, rx: -1, ry: side * 4, rz: 0 },
      { frame: 21, rx: 0, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_swing_thigh', swingThigh, fps, [
      { frame: 0, rx: -8, ry: 0, rz: side * 3 },
      { frame: 6, rx: 24, ry: 0, rz: side * 5 },
      { frame: 11, rx: -42, ry: side * 5, rz: side * 2 },
      { frame: 21, rx: -7, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_swing_shin', swingShin, fps, [
      { frame: 0, rx: 16, ry: 0, rz: 0 },
      { frame: 6, rx: 58, ry: 0, rz: 0 },
      { frame: 11, rx: 10, ry: 0, rz: 0 },
      { frame: 21, rx: 15, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_support_thigh', supportThigh, fps, [
      { frame: 0, rx: -11, ry: 0, rz: -side * 4 },
      { frame: 11, rx: -18, ry: 0, rz: -side * 6 },
      { frame: 21, rx: -8, ry: 0, rz: -side * 2 },
    ]);
    addQuatTrack(group, name + '_support_shin', supportShin, fps, [
      { frame: 0, rx: 18, ry: 0, rz: 0 },
      { frame: 11, rx: 25, ry: 0, rz: 0 },
      { frame: 21, rx: 14, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_armL', upperArmL.node, fps, [
      { frame: 0, rx: 2, ry: 0, rz: -17 },
      { frame: 6, rx: -18, ry: 0, rz: -31 * side },
      { frame: 11, rx: 13, ry: 0, rz: -24 },
      { frame: 21, rx: 5, ry: 0, rz: -11 },
    ]);
    addQuatTrack(group, name + '_armR', upperArmR.node, fps, [
      { frame: 0, rx: 2, ry: 0, rz: 17 },
      { frame: 6, rx: -18, ry: 0, rz: 31 * side },
      { frame: 11, rx: 13, ry: 0, rz: 24 },
      { frame: 21, rx: 5, ry: 0, rz: 11 },
    ]);
    return group;
  };
  animationGroups.push(buildPassGroup('right'), buildPassGroup('left'));

  // Distinct defender/goalkeeper one-shot clips for the low-cost articulated fallback rig.
  const buildDefensiveActionGroup = (
    name: string,
    kind: 'dive' | 'claim' | 'punch' | 'block' | 'tackle' | 'intercept',
    side: -1 | 1 = 1
  ): AnimationGroup => {
    const durationFrames = kind === 'dive' || kind === 'tackle' ? 27 : kind === 'claim' ? 23 : 21;
    const group = new AnimationGroup(name, scene);
    const peak = kind === 'dive' || kind === 'tackle' ? 14 : kind === 'claim' ? 11 : 10;
    const rootReach = kind === 'dive' ? 0.68 : kind === 'tackle' ? 0.54 : kind === 'claim' ? 0.12 : kind === 'punch' ? 0.07 : kind === 'block' ? 0.08 : 0.16;
    const rootDrop = kind === 'dive' ? -0.30 : kind === 'tackle' ? -0.24 : kind === 'block' ? -0.07 : kind === 'claim' ? 0.06 : kind === 'punch' ? 0.12 : -0.025;

    const recoveryFrame = Math.round(durationFrames * 0.72);
    const recoveryStandFrame = Math.round(durationFrames * 0.9);
    addPosTrack(group, name + '_root', rootNode, fps, [
      { frame: 0, x: 0, y: 0, z: 0 },
      { frame: Math.round(peak * 0.35), x: side * rootReach * 0.35, y: rootDrop * 0.35, z: kind === 'intercept' ? 0.08 : 0.025 },
      { frame: peak, x: side * rootReach, y: rootDrop, z: kind === 'intercept' ? 0.22 : 0.08 },
      { frame: recoveryFrame, x: side * rootReach * 0.68, y: rootDrop * 0.58, z: 0.025 },
      { frame: recoveryStandFrame, x: side * rootReach * 0.18, y: rootDrop * 0.1, z: 0.01 },
      { frame: durationFrames, x: 0, y: 0, z: 0 },
    ]);

    const torsoRoll = kind === 'dive' ? -side * 34 : kind === 'tackle' ? side * 25 : kind === 'block' ? -side * 12 : 0;
    const torsoPitch = kind === 'dive' ? 18 : kind === 'tackle' ? 16 : kind === 'claim' ? -9 : kind === 'punch' ? -15 : kind === 'block' ? 8 : 10;
    addQuatTrack(group, name + '_hips', hips.node, fps, [
      { frame: 0, rx: 1, ry: 0, rz: 0 },
      { frame: peak, rx: torsoPitch * 0.55, ry: side * 4, rz: torsoRoll * 0.48 },
      { frame: recoveryFrame, rx: torsoPitch * 0.22, ry: side * 2, rz: torsoRoll * 0.25 },
      { frame: recoveryStandFrame, rx: 4, ry: 0, rz: 0 },
      { frame: durationFrames, rx: 2, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_chest', chest.node, fps, [
      { frame: 0, rx: 4, ry: 0, rz: 0 },
      { frame: Math.round(peak * 0.55), rx: torsoPitch, ry: -side * 7, rz: torsoRoll },
      { frame: recoveryFrame, rx: kind === 'tackle' || kind === 'dive' ? -8 : 2, ry: side * 2, rz: torsoRoll * 0.22 },
      { frame: recoveryStandFrame, rx: 2, ry: 0, rz: 0 },
      { frame: durationFrames, rx: 4, ry: 0, rz: 0 },
    ]);
    const lumbarPitch = kind === 'dive' ? 7 : kind === 'tackle' ? 9 :
      kind === 'claim' ? -5 : kind === 'punch' ? -8 : kind === 'block' ? 4 : 6;
    addQuatTrack(group, name + '_spine', spine.node, fps, [
      { frame: 0, rx: 2, ry: side * 2, rz: 0 },
      { frame: peak, rx: lumbarPitch * 0.55, ry: side * 3, rz: torsoRoll * 0.35 },
      { frame: durationFrames, rx: 1, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_spine1', spine1.node, fps, [
      { frame: 0, rx: 1, ry: 0, rz: 0 },
      { frame: peak, rx: lumbarPitch, ry: -side * 4, rz: torsoRoll * 0.55 },
      { frame: durationFrames, rx: 1, ry: 0, rz: 0 },
    ]);
    const neckCounter = kind === 'dive' ? -side * 5 : kind === 'tackle' ? -side * 3 :
      kind === 'claim' ? -4 : kind === 'punch' ? -8 : kind === 'block' ? 2 : -side * 2;
    addQuatTrack(group, name + '_neck', neck.node, fps, [
      { frame: 0, rx: 0, ry: 0, rz: 0 },
      { frame: Math.round(peak * 0.72), rx: kind === 'claim' ? -8 : 3, ry: neckCounter, rz: 0 },
      { frame: durationFrames, rx: 0, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_head', head.node, fps, [
      { frame: 0, rx: -1, ry: 0, rz: 0 },
      { frame: Math.round(peak * 0.72), rx: kind === 'claim' ? -4 : 0, ry: -neckCounter * 0.7, rz: 0 },
      { frame: durationFrames, rx: 0, ry: 0, rz: 0 },
    ]);
    const armSpread = kind === 'dive' ? 48 : kind === 'claim' ? 25 : kind === 'punch' ? 36 : kind === 'block' ? 54 : kind === 'tackle' ? 27 : 20;
    const armLift = kind === 'claim' ? -48 : kind === 'punch' ? -76 : kind === 'dive' ? -34 : kind === 'block' ? -28 : -16;
    addQuatTrack(group, name + '_armL', upperArmL.node, fps, [
      { frame: 0, rx: 5, ry: 0, rz: -12 },
      { frame: Math.round(peak * 0.55), rx: armLift, ry: -side * 4, rz: -12 - armSpread * (kind === 'dive' && side < 0 ? 1 : kind === 'block' ? 1 : 0.35) },
      { frame: recoveryFrame, rx: kind === 'tackle' || kind === 'dive' ? 18 : 8, ry: -side * 2, rz: -18 },
      { frame: recoveryStandFrame, rx: 8, ry: 0, rz: -16 },
      { frame: durationFrames, rx: 5, ry: 0, rz: -12 },
    ]);
    addQuatTrack(group, name + '_armR', upperArmR.node, fps, [
      { frame: 0, rx: 5, ry: 0, rz: 12 },
      { frame: Math.round(peak * 0.55), rx: armLift, ry: side * 4, rz: 12 + armSpread * (kind === 'dive' && side > 0 ? 1 : kind === 'block' ? 1 : 0.35) },
      { frame: recoveryFrame, rx: kind === 'tackle' || kind === 'dive' ? 18 : 8, ry: side * 2, rz: 18 },
      { frame: recoveryStandFrame, rx: 8, ry: 0, rz: 16 },
      { frame: durationFrames, rx: 5, ry: 0, rz: 12 },
    ]);
    addQuatTrack(group, name + '_foreL', forearmL.node, fps, [
      { frame: 0, rx: -22, ry: 0, rz: 0 },
      { frame: Math.round(peak * 0.55), rx: kind === 'punch' ? -8 : -34, ry: 0, rz: -side * 8 },
      { frame: recoveryFrame, rx: -62, ry: 0, rz: -side * 5 },
      { frame: recoveryStandFrame, rx: -38, ry: 0, rz: 0 },
      { frame: durationFrames, rx: -22, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_foreR', forearmR.node, fps, [
      { frame: 0, rx: -22, ry: 0, rz: 0 },
      { frame: Math.round(peak * 0.55), rx: kind === 'punch' ? -8 : -34, ry: 0, rz: side * 8 },
      { frame: recoveryFrame, rx: -62, ry: 0, rz: side * 5 },
      { frame: recoveryStandFrame, rx: -38, ry: 0, rz: 0 },
      { frame: durationFrames, rx: -22, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_handL', handL.node, fps, [
      { frame: 0, rx: 0, ry: 0, rz: 0 },
      { frame: recoveryFrame, rx: 20, ry: 0, rz: -side * 4 },
      { frame: recoveryStandFrame, rx: 8, ry: 0, rz: 0 },
      { frame: durationFrames, rx: 0, ry: 0, rz: 0 },
    ]);
    addQuatTrack(group, name + '_handR', handR.node, fps, [
      { frame: 0, rx: 0, ry: 0, rz: 0 },
      { frame: recoveryFrame, rx: 20, ry: 0, rz: side * 4 },
      { frame: recoveryStandFrame, rx: 8, ry: 0, rz: 0 },
      { frame: durationFrames, rx: 0, ry: 0, rz: 0 },
    ]);

    if (kind === 'dive' || kind === 'tackle' || kind === 'block' || kind === 'intercept') {
      addQuatTrack(group, name + '_thighL', thighL.node, fps, [
        { frame: 0, rx: -8, ry: 0, rz: -3 },
        { frame: Math.round(peak * 0.55), rx: kind === 'tackle' ? (side < 0 ? -42 : 18) : kind === 'dive' ? 26 : 12, ry: 0, rz: -side * 10 },
        { frame: durationFrames, rx: -8, ry: 0, rz: -3 },
      ]);
      addQuatTrack(group, name + '_thighR', thighR.node, fps, [
        { frame: 0, rx: -8, ry: 0, rz: 3 },
        { frame: Math.round(peak * 0.55), rx: kind === 'tackle' ? (side > 0 ? -42 : 18) : kind === 'dive' ? 26 : 12, ry: 0, rz: side * 10 },
        { frame: durationFrames, rx: -8, ry: 0, rz: 3 },
      ]);
      addQuatTrack(group, name + '_shinL', shinL.node, fps, [
        { frame: 0, rx: 14, ry: 0, rz: 0 },
        { frame: Math.round(peak * 0.55), rx: kind === 'tackle' && side < 0 ? 58 : 34, ry: 0, rz: 0 },
        { frame: recoveryFrame, rx: kind === 'tackle' || kind === 'dive' ? 62 : 36, ry: 0, rz: 0 },
        { frame: recoveryStandFrame, rx: 24, ry: 0, rz: 0 },
        { frame: durationFrames, rx: 14, ry: 0, rz: 0 },
      ]);
      addQuatTrack(group, name + '_shinR', shinR.node, fps, [
        { frame: 0, rx: 14, ry: 0, rz: 0 },
        { frame: Math.round(peak * 0.55), rx: kind === 'tackle' && side > 0 ? 58 : 34, ry: 0, rz: 0 },
        { frame: recoveryFrame, rx: 48, ry: 0, rz: 0 },
        { frame: recoveryStandFrame, rx: 20, ry: 0, rz: 0 },
        { frame: durationFrames, rx: 14, ry: 0, rz: 0 },
      ]);
      addQuatTrack(group, name + '_footL', footL.node, fps, [
        { frame: 0, rx: 0, ry: 0, rz: 0 },
        { frame: recoveryFrame, rx: -12, ry: 0, rz: 0 },
        { frame: recoveryStandFrame, rx: 4, ry: 0, rz: 0 },
        { frame: durationFrames, rx: 0, ry: 0, rz: 0 },
      ]);
      addQuatTrack(group, name + '_footR', footR.node, fps, [
        { frame: 0, rx: 0, ry: 0, rz: 0 },
        { frame: recoveryFrame, rx: -9, ry: 0, rz: 0 },
        { frame: recoveryStandFrame, rx: 3, ry: 0, rz: 0 },
        { frame: durationFrames, rx: 0, ry: 0, rz: 0 },
      ]);
    }
    return group;
  };

  animationGroups.push(
    buildDefensiveActionGroup('Goalkeeper_Dive_Left', 'dive', -1),
    buildDefensiveActionGroup('Goalkeeper_Dive_Right', 'dive', 1),
    buildDefensiveActionGroup('Goalkeeper_Claim', 'claim'),
    buildDefensiveActionGroup('Goalkeeper_Punch', 'punch'),
    buildDefensiveActionGroup('Defender_Block', 'block'),
    buildDefensiveActionGroup('Defender_Tackle_Left', 'tackle', -1),
    buildDefensiveActionGroup('Defender_Tackle_Right', 'tackle', 1),
    buildDefensiveActionGroup('Defender_Intercept', 'intercept')
  );

  // 8. Receive (0.7s first-touch cushion stance)
  const receiveGroup = new AnimationGroup('Receive', scene);
  addPosTrack(receiveGroup, 'rec_hips', hips.node, fps, [
    { frame: 0, x: 0, y: 0.92, z: 0 },
    { frame: 9, x: 0, y: 0.84, z: 0 },
    { frame: 21, x: 0, y: 0.92, z: 0 },
  ]);
  addQuatTrack(receiveGroup, 'rec_chest', chest.node, fps, [
    { frame: 0, rx: 10, ry: 0, rz: 0 },
    { frame: 9, rx: 18, ry: -12, rz: 0 },
    { frame: 21, rx: 6, ry: 0, rz: 0 },
  ]);
  addQuatTrack(receiveGroup, 'rec_thighR', thighR.node, fps, [
    { frame: 0, rx: -10, ry: 0, rz: 0 },
    { frame: 9, rx: -42, ry: 18, rz: 12 },
    { frame: 21, rx: -8, ry: 0, rz: 3 },
  ]);
  addQuatTrack(receiveGroup, 'rec_shinR', shinR.node, fps, [
    { frame: 0, rx: 16, ry: 0, rz: 0 },
    { frame: 9, rx: 46, ry: 0, rz: 0 },
    { frame: 21, rx: 14, ry: 0, rz: 0 },
  ]);
  addQuatTrack(receiveGroup, 'rec_armL', upperArmL.node, fps, [
    { frame: 0, rx: -8, ry: 0, rz: -22 },
    { frame: 9, rx: -20, ry: 0, rz: -48 },
    { frame: 21, rx: 6, ry: 0, rz: -10 },
  ]);
  addQuatTrack(receiveGroup, 'rec_armR', upperArmR.node, fps, [
    { frame: 0, rx: -8, ry: 0, rz: 22 },
    { frame: 9, rx: -20, ry: 0, rz: 48 },
    { frame: 21, rx: 6, ry: 0, rz: 10 },
  ]);
  animationGroups.push(receiveGroup);

  // 9. Press_Jockey (low defensive crouch & active shuffle)
  const jockeyGroup = new AnimationGroup('Press_Jockey', scene);
  addPosTrack(jockeyGroup, 'jock_hips', hips.node, fps, [
    { frame: 0, x: 0, y: 0.81, z: 0 },
    { frame: 10, x: -0.04, y: 0.79, z: 0 },
    { frame: 20, x: 0.04, y: 0.79, z: 0 },
    { frame: 30, x: 0, y: 0.81, z: 0 },
  ]);
  addQuatTrack(jockeyGroup, 'jock_chest', chest.node, fps, [
    { frame: 0, rx: 24, ry: -12, rz: 0 },
    { frame: 15, rx: 26, ry: 12, rz: 0 },
    { frame: 30, rx: 24, ry: -12, rz: 0 },
  ]);
  addQuatTrack(jockeyGroup, 'jock_thighL', thighL.node, fps, [
    { frame: 0, rx: -32, ry: 0, rz: -14 },
    { frame: 15, rx: -24, ry: 0, rz: -18 },
    { frame: 30, rx: -32, ry: 0, rz: -14 },
  ]);
  addQuatTrack(jockeyGroup, 'jock_shinL', shinL.node, fps, [
    { frame: 0, rx: 48, ry: 0, rz: 0 },
    { frame: 30, rx: 48, ry: 0, rz: 0 },
  ]);
  addQuatTrack(jockeyGroup, 'jock_thighR', thighR.node, fps, [
    { frame: 0, rx: -24, ry: 0, rz: 18 },
    { frame: 15, rx: -32, ry: 0, rz: 14 },
    { frame: 30, rx: -24, ry: 0, rz: 18 },
  ]);
  addQuatTrack(jockeyGroup, 'jock_shinR', shinR.node, fps, [
    { frame: 0, rx: 48, ry: 0, rz: 0 },
    { frame: 30, rx: 48, ry: 0, rz: 0 },
  ]);
  addQuatTrack(jockeyGroup, 'jock_armL', upperArmL.node, fps, [
    { frame: 0, rx: -22, ry: 0, rz: -38 },
    { frame: 15, rx: -28, ry: 0, rz: -46 },
    { frame: 30, rx: -22, ry: 0, rz: -38 },
  ]);
  addQuatTrack(jockeyGroup, 'jock_armR', upperArmR.node, fps, [
    { frame: 0, rx: -22, ry: 0, rz: 38 },
    { frame: 15, rx: -28, ry: 0, rz: 46 },
    { frame: 30, rx: -22, ry: 0, rz: 38 },
  ]);
  animationGroups.push(jockeyGroup);

  // Stop all before AnimationController activates Idle cleanly
  for (const ag of animationGroups) {
    ag.stop();
  }

  const materials = [matJersey, matGoldTrim, matShorts, matSkin, matHair, matBoot, matSock];

  const metadata: CharacterAssetMetadata = {
    id: 'builtin_maydan_footballer',
    name: 'MAYDAN Faceless Athlete (54-Bone Procedural Fallback Rig)',
    sourceType: 'procedural-rig',
    fileName: null,
    licenseSummary: 'Built-in MAYDAN Procedural Fallback',
    meshCount: meshes.length,
    skeletonCount: 1,
    boneCount: skeleton.bones.length,
    boneNames: skeleton.bones.map((b) => b.name),
    animationClipNames: animationGroups.map((g) => g.name),
    characterHeightM: 1.8,
    loadedAt: Date.now(),
    warnings: ['Fallback faceless footballer uses rounded articulated human anatomy; face intentionally has no eyes, nose or mouth.'],
    skinning: {
      isSkinned: false,
      skinnedMeshCount: 0,
      rigidMeshCount: meshes.length,
      hasMatricesIndices: false,
      hasMatricesWeights: false,
      skeletonBoneCount: skeleton.bones.length,
    },
    retargeting: {
      status: 'not-needed',
      method: 'Procedural Keyframe Fallback',
      sourceRigName: 'MaydanProcedural54',
      sourceBoneCount: skeleton.bones.length,
      targetRigName: 'MaydanProcedural54',
      targetBoneCount: skeleton.bones.length,
      mappedBoneCount: skeleton.bones.length,
      retargetedClipCount: 0,
      totalTrackCount: 0,
      unmappedTracksCount: 0,
      rootMotionHandledCount: 0,
      groundCalibrationOffsetM: 0,
      warnings: [],
    },
    clipProvenance: animationGroups.map((g) => {
      const mappedState =
        g.name === 'Idle'
          ? ('idle' as const)
          : g.name === 'Jog'
            ? ('jog' as const)
            : g.name === 'Sprint'
              ? ('sprint' as const)
              : g.name === 'Turn_Left'
                ? ('turn_left' as const)
                : g.name === 'Turn_Right'
                  ? ('turn_right' as const)
                  : (g.name === 'Kick' || g.name === 'Kick_Left')
                    ? ('kick' as const)
                    : g.name === 'Pass' || g.name === 'Pass_Left'
                      ? ('pass' as const)
                      : g.name === 'Receive'
                      ? ('receive' as const)
                      : g.name === 'Goalkeeper_Dive_Left'
                        ? ('goalkeeper_dive_left' as const)
                        : g.name === 'Goalkeeper_Dive_Right'
                          ? ('goalkeeper_dive_right' as const)
                          : g.name === 'Goalkeeper_Claim'
                            ? ('goalkeeper_claim' as const)
                            : g.name === 'Goalkeeper_Punch'
                              ? ('goalkeeper_punch' as const)
                              : g.name === 'Defender_Block'
                                ? ('defender_block' as const)
                                : g.name === 'Defender_Tackle_Left'
                                  ? ('defender_tackle_left' as const)
                                  : g.name === 'Defender_Tackle_Right'
                                    ? ('defender_tackle_right' as const)
                                    : g.name === 'Defender_Intercept'
                                      ? ('defender_intercept' as const)
                                      : ('jockey' as const);
      const isOneShot = mappedState === 'kick' || mappedState === 'pass' || mappedState === 'receive' ||
        mappedState === 'goalkeeper_dive_left' || mappedState === 'goalkeeper_dive_right' ||
        mappedState === 'goalkeeper_claim' || mappedState === 'goalkeeper_punch' ||
        mappedState === 'defender_block' || mappedState === 'defender_tackle_left' ||
        mappedState === 'defender_tackle_right' || mappedState === 'defender_intercept';
      return {
        clipName: g.name,
        category:
          mappedState === 'kick' || mappedState === 'pass' || mappedState === 'receive'
            ? ('football-attack' as const)
            : mappedState === 'jockey' || mappedState === 'goalkeeper_dive_left' ||
              mappedState === 'goalkeeper_dive_right' || mappedState === 'goalkeeper_claim' ||
              mappedState === 'goalkeeper_punch' || mappedState === 'defender_block' ||
              mappedState === 'defender_tackle_left' || mappedState === 'defender_tackle_right' ||
              mappedState === 'defender_intercept'
              ? ('football-defense' as const)
              : ('locomotion' as const),
        originType: 'procedural' as const,
        mappedState,
        sourceLabel: 'MAYDAN Procedural Keyframes',
        licenseLabel: 'Internal Built-in',
        retargeted: false,
        sourceRig: 'MaydanProcedural54',
        targetRig: 'MaydanProcedural54',
        durationSec: Number((Math.max(1, g.to - g.from) / fps).toFixed(2)),
        keyframeCount: g.targetedAnimations[0]?.animation.getKeys().length ?? 0,
        loop: !isOneShot,
        rootMotionMode: 'in-place' as const,
        horizontalDisplacementStrippedM: 0,
        referenceSpeedMps:
          g.name === 'Jog' ? 4.6 : g.name === 'Sprint' ? 8.4 : g.name === 'Press_Jockey' ? 3.4 : 0,
        contactEvents:
          mappedState === 'kick'
            ? [{ id: g.name === 'Kick_Left' ? 'proc_kick_left_contact' : 'proc_kick_right_contact', type: 'shot-release' as const, normalizedTime: 0.45, foot: g.name === 'Kick_Left' ? 'left' as const : 'right' as const }]
            : mappedState === 'pass'
              ? [{ id: g.name === 'Pass_Left' ? 'proc_pass_left_contact' : 'proc_pass_right_contact', type: 'pass-release' as const, normalizedTime: 0.47, foot: g.name === 'Pass_Left' ? 'left' as const : 'right' as const }]
              : mappedState === 'receive'
                ? [{ id: 'proc_receive_contact', type: 'ball-trap' as const, normalizedTime: 0.4, foot: 'right' as const }]
                : mappedState === 'goalkeeper_dive_left' || mappedState === 'goalkeeper_dive_right'
                  ? [{ id: g.name.toLowerCase() + '_contact', type: 'goalkeeper-save-contact' as const, normalizedTime: 0.58, foot: 'both' as const }]
                  : mappedState === 'goalkeeper_claim'
                    ? [{ id: 'proc_goalkeeper_claim_contact', type: 'goalkeeper-claim-contact' as const, normalizedTime: 0.52, foot: 'both' as const }]
                    : mappedState === 'goalkeeper_punch'
                      ? [{ id: 'proc_goalkeeper_punch_contact', type: 'goalkeeper-punch-contact' as const, normalizedTime: 0.61, foot: 'both' as const }]
                      : mappedState === 'defender_block'
                        ? [{ id: 'proc_defender_block_contact', type: 'defender-block-contact' as const, normalizedTime: 0.56, foot: 'both' as const }]
                        : mappedState === 'defender_tackle_left' || mappedState === 'defender_tackle_right'
                          ? [{ id: g.name.toLowerCase() + '_contact', type: 'defender-tackle-contact' as const, normalizedTime: 0.58, foot: mappedState === 'defender_tackle_left' ? 'left' as const : 'right' as const }]
                          : mappedState === 'defender_intercept'
                            ? [{ id: 'proc_defender_intercept_contact', type: 'defender-intercept-contact' as const, normalizedTime: 0.52, foot: 'both' as const }]
                            : [],
      };
    }),
  };

  return {
    rootNode,
    meshes,
    skeletons: [skeleton],
    animationGroups,
    metadata,
    dispose: () => {
      for (const ag of animationGroups) {
        ag.stop();
        ag.dispose();
      }
      for (const m of meshes) {
        shadowGenerator?.removeShadowCaster(m);
        if (!m.isDisposed()) m.dispose(false, true);
      }
      for (const mat of materials) {
        mat.dispose();
      }
      skeleton.dispose();
      if (!rootNode.isDisposed()) {
        rootNode.dispose();
      }
    },
  };
}
