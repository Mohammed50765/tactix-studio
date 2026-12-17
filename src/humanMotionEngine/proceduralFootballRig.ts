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
 * 16 hierarchical Bones linked to TransformNodes, and 8 skeletal AnimationGroups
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

  // 16-bone athletic football skeleton (~1.80m stature)
  const hips = createJoint('Hips', null, new Vector3(0, 0.94, 0));
  const spine = createJoint('Spine', 'Hips', new Vector3(0, 0.14, 0));
  const chest = createJoint('Chest', 'Spine', new Vector3(0, 0.24, 0));
  const neck = createJoint('Neck', 'Chest', new Vector3(0, 0.24, 0));
  const head = createJoint('Head', 'Neck', new Vector3(0, 0.11, 0));

  const upperArmL = createJoint('UpperArm_L', 'Chest', new Vector3(-0.22, 0.18, 0));
  const forearmL = createJoint('Forearm_L', 'UpperArm_L', new Vector3(0, -0.27, 0));
  const upperArmR = createJoint('UpperArm_R', 'Chest', new Vector3(0.22, 0.18, 0));
  const forearmR = createJoint('Forearm_R', 'UpperArm_R', new Vector3(0, -0.27, 0));

  const thighL = createJoint('Thigh_L', 'Hips', new Vector3(-0.105, -0.05, 0));
  const shinL = createJoint('Shin_L', 'Thigh_L', new Vector3(0, -0.42, 0));
  const footL = createJoint('Foot_L', 'Shin_L', new Vector3(0, -0.41, 0));

  const thighR = createJoint('Thigh_R', 'Hips', new Vector3(0.105, -0.05, 0));
  const shinR = createJoint('Shin_R', 'Thigh_R', new Vector3(0, -0.42, 0));
  const footR = createJoint('Foot_R', 'Shin_R', new Vector3(0, -0.41, 0));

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
  matBoot.diffuseColor = Color3.FromHexString('#0F1218');
  matBoot.specularColor = new Color3(0.4, 0.35, 0.2);

  // Subtle cool-toned vascular detail: visible only at close camera distances.
  const matVein = new StandardMaterial('mat_maydan_vein_detail', scene);
  matVein.diffuseColor = Color3.FromHexString('#76545D');
  matVein.specularColor = new Color3(0.08, 0.07, 0.08);
  matVein.alpha = 0.62;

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

  // Pelvis / Shorts block
  const pelvis = MeshBuilder.CreateSphere('pelvis_mesh', { diameterX: 0.34, diameterY: 0.18, diameterZ: 0.22, segments: 16 }, scene);
  pelvis.position.set(0, 0.02, 0);
  registerMesh(pelvis, hips.node, matShorts);

  // Lower torso
  const abdomen = MeshBuilder.CreateSphere('abdomen_mesh', { diameterX: 0.31, diameterY: 0.29, diameterZ: 0.205, segments: 18 }, scene);
  abdomen.position.set(0, 0.11, 0);
  registerMesh(abdomen, spine.node, matJersey);

  // Chest + Gold shoulder/chest stripes
  const chestBox = MeshBuilder.CreateSphere('chest_mesh', { diameterX: 0.39, diameterY: 0.31, diameterZ: 0.235, segments: 18 }, scene);
  chestBox.position.set(0, 0.12, 0);
  registerMesh(chestBox, chest.node, matJersey);

  const chestSash = MeshBuilder.CreateBox('chest_gold_sash', { width: 0.356, height: 0.045, depth: 0.216 }, scene);
  chestSash.position.set(0, 0.17, 0);
  registerMesh(chestSash, chest.node, matGoldTrim);

  const collar = MeshBuilder.CreateCylinder('collar_mesh', { diameter: 0.14, height: 0.06, tessellation: 12 }, scene);
  collar.position.set(0, 0.25, 0);
  registerMesh(collar, chest.node, matGoldTrim);

  // Neck & Head + Athletic Hair
  const neckMesh = MeshBuilder.CreateCylinder('neck_mesh', { diameter: 0.1, height: 0.1, tessellation: 12 }, scene);
  neckMesh.position.set(0, 0.05, 0);
  registerMesh(neckMesh, neck.node, matSkin);

  const headMesh = MeshBuilder.CreateSphere('head_mesh', { diameterX: 0.19, diameterY: 0.23, diameterZ: 0.21, segments: 14 }, scene);
  headMesh.position.set(0, 0.1, 0.01);
  registerMesh(headMesh, head.node, matSkin);

  const hairCap = MeshBuilder.CreateSphere('hair_cap_mesh', { diameterX: 0.198, diameterY: 0.15, diameterZ: 0.215, segments: 12 }, scene);
  hairCap.position.set(0, 0.16, -0.01);
  registerMesh(hairCap, head.node, matHair);

  // Arms
  const buildArm = (upperNode: TransformNode, foreNode: TransformNode, side: 'L' | 'R') => {
    const sleeve = MeshBuilder.CreateCylinder(`sleeve_${side}`, { diameterTop: 0.11, diameterBottom: 0.095, height: 0.18, tessellation: 10 }, scene);
    sleeve.position.set(0, -0.09, 0);
    registerMesh(sleeve, upperNode, matJersey);

    const upperSkin = MeshBuilder.CreateCylinder(`upper_arm_${side}`, { diameterTop: 0.088, diameterBottom: 0.078, height: 0.12, tessellation: 14 }, scene);
    upperSkin.position.set(0, -0.22, 0);
    registerMesh(upperSkin, upperNode, matSkin);

    // Athletic biceps/brachialis volume, kept proportional to a lean footballer.
    const biceps = MeshBuilder.CreateSphere(`biceps_volume_${side}`, { diameterX: 0.105, diameterY: 0.205, diameterZ: 0.105, segments: 16 }, scene);
    biceps.position.set(0, -0.235, 0.006);
    registerMesh(biceps, upperNode, matSkin);

    const foreSkin = MeshBuilder.CreateCylinder(`forearm_${side}`, { diameterTop: 0.076, diameterBottom: 0.062, height: 0.23, tessellation: 14 }, scene);
    foreSkin.position.set(0, -0.11, 0);
    registerMesh(foreSkin, foreNode, matSkin);

    const forearmMuscle = MeshBuilder.CreateSphere(`forearm_muscle_${side}`, { diameterX: 0.086, diameterY: 0.255, diameterZ: 0.09, segments: 16 }, scene);
    forearmMuscle.position.set(0, -0.115, 0.004);
    registerMesh(forearmMuscle, foreNode, matSkin);

    // Fine branching raised veins on the visible forearm surface; intentionally understated.
    const veinPaths = [
      [new Vector3(-0.012, -0.025, 0.043), new Vector3(-0.006, -0.075, 0.045), new Vector3(0.008, -0.13, 0.042), new Vector3(0.014, -0.18, 0.035)],
      [new Vector3(-0.006, -0.075, 0.045), new Vector3(-0.022, -0.105, 0.039), new Vector3(-0.027, -0.145, 0.032)],
      [new Vector3(0.008, -0.13, 0.042), new Vector3(0.024, -0.155, 0.035), new Vector3(0.026, -0.19, 0.028)],
    ];
    veinPaths.forEach((path, index) => {
      const vein = MeshBuilder.CreateTube(`forearm_vein_${side}_${index}`, { path, radius: 0.0026, tessellation: 6 }, scene);
      registerMesh(vein, foreNode, matVein);
    });

    const hand = MeshBuilder.CreateBox(`hand_${side}`, { width: 0.055, height: 0.09, depth: 0.07 }, scene);
    hand.position.set(0, -0.25, 0.01);
    registerMesh(hand, foreNode, matSkin);
  };
  buildArm(upperArmL.node, forearmL.node, 'L');
  buildArm(upperArmR.node, forearmR.node, 'R');

  // Legs + Socks + Gold-accented Boots
  const buildLeg = (thighNode: TransformNode, shinNode: TransformNode, footNode: TransformNode, side: 'L' | 'R') => {
    const shortLeg = MeshBuilder.CreateCylinder(`short_leg_${side}`, { diameterTop: 0.145, diameterBottom: 0.13, height: 0.24, tessellation: 12 }, scene);
    shortLeg.position.set(0, -0.12, 0);
    registerMesh(shortLeg, thighNode, matShorts);

    const thighSkin = MeshBuilder.CreateCylinder(`thigh_skin_${side}`, { diameterTop: 0.12, diameterBottom: 0.105, height: 0.2, tessellation: 16 }, scene);
    thighSkin.position.set(0, -0.32, 0);
    registerMesh(thighSkin, thighNode, matSkin);

    const quadricepsVolume = MeshBuilder.CreateSphere(`quadriceps_volume_${side}`, { diameterX: 0.155, diameterY: 0.285, diameterZ: 0.145, segments: 16 }, scene);
    quadricepsVolume.position.set(0, -0.305, 0.003);
    registerMesh(quadricepsVolume, thighNode, matSkin);

    const sockTop = MeshBuilder.CreateCylinder(`sock_top_${side}`, { diameterTop: 0.108, diameterBottom: 0.104, height: 0.06, tessellation: 12 }, scene);
    sockTop.position.set(0, -0.05, 0);
    registerMesh(sockTop, shinNode, matGoldTrim);

    const sockShaft = MeshBuilder.CreateCylinder(`sock_shaft_${side}`, { diameterTop: 0.104, diameterBottom: 0.08, height: 0.34, tessellation: 12 }, scene);
    sockShaft.position.set(0, -0.24, 0);
    registerMesh(sockShaft, shinNode, matShorts);

    const calfVolume = MeshBuilder.CreateSphere(`calf_volume_${side}`, { diameterX: 0.118, diameterY: 0.25, diameterZ: 0.125, segments: 16 }, scene);
    calfVolume.position.set(0, -0.235, 0.012);
    registerMesh(calfVolume, shinNode, matSkin);

    const bootBody = MeshBuilder.CreateBox(`boot_body_${side}`, { width: 0.095, height: 0.075, depth: 0.24 }, scene);
    bootBody.position.set(0, -0.025, 0.055);
    registerMesh(bootBody, footNode, matBoot);

    const bootStripe = MeshBuilder.CreateBox(`boot_stripe_${side}`, { width: 0.1, height: 0.022, depth: 0.16 }, scene);
    bootStripe.position.set(0, -0.02, 0.04);
    registerMesh(bootStripe, footNode, matGoldTrim);
  };
  buildLeg(thighL.node, shinL.node, footL.node, 'L');
  buildLeg(thighR.node, shinR.node, footR.node, 'R');

  // --- 8 Authentic Football Skeletal AnimationGroups ---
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

  // 7. Receive (0.7s first-touch cushion stance)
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

  // 8. Press_Jockey (low defensive crouch & active shuffle)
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

  const materials = [matJersey, matGoldTrim, matShorts, matSkin, matHair, matBoot, matVein];

  const metadata: CharacterAssetMetadata = {
    id: 'builtin_maydan_footballer',
    name: 'MAYDAN Striker #9 (Procedural Fallback Rig)',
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
    warnings: [`Fallback procedural athlete: ${meshes.length} articulated unskinned meshes with proportional muscle volumes and subtle forearm vascular detailing.`],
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
      sourceRigName: 'MaydanProcedural15',
      sourceBoneCount: skeleton.bones.length,
      targetRigName: 'MaydanProcedural15',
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
                  : g.name === 'Kick'
                    ? ('kick' as const)
                    : g.name === 'Receive'
                      ? ('receive' as const)
                      : ('jockey' as const);
      const isOneShot = mappedState === 'kick' || mappedState === 'receive';
      return {
        clipName: g.name,
        category:
          mappedState === 'kick' || mappedState === 'receive'
            ? ('football-attack' as const)
            : mappedState === 'jockey'
              ? ('football-defense' as const)
              : ('locomotion' as const),
        originType: 'procedural' as const,
        mappedState,
        sourceLabel: 'MAYDAN Procedural Keyframes',
        licenseLabel: 'Internal Built-in',
        retargeted: false,
        sourceRig: 'MaydanProcedural15',
        targetRig: 'MaydanProcedural15',
        durationSec: Number((Math.max(1, g.to - g.from) / fps).toFixed(2)),
        keyframeCount: g.targetedAnimations[0]?.animation.getKeys().length ?? 0,
        loop: !isOneShot,
        rootMotionMode: 'in-place' as const,
        horizontalDisplacementStrippedM: 0,
        referenceSpeedMps:
          g.name === 'Jog' ? 4.6 : g.name === 'Sprint' ? 8.4 : g.name === 'Press_Jockey' ? 3.4 : 0,
        contactEvents:
          mappedState === 'kick'
            ? [{ id: 'proc_kick_contact', type: 'shot-release' as const, normalizedTime: 0.45, foot: 'right' as const }]
            : mappedState === 'receive'
              ? [{ id: 'proc_receive_contact', type: 'ball-trap' as const, normalizedTime: 0.4, foot: 'right' as const }]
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
        if (!m.isDisposed()) m.dispose(false, true);
      }
      for (const mat of materials) {
        mat.dispose();
      }
      skeleton.dispose();
      rootNode.dispose();
    },
  };
}
