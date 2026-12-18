import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { computeFootballMotionPose, FootballMotionInput } from './footballMotionMath';
import { FootballMotionLayer } from './footballMotionLayer';

const baseInput: FootballMotionInput = {
  phase: 0.32,
  speedMps: 4.6,
  turnRateDegPerSec: 0,
  locomotionState: 'jog',
  role: 'CM',
  dribbleStyle: null,
  isShielding: false,
  isIntercepting: false,
  isBallCarrier: true,
  ballSide: 1,
  activeAction: null,
  actionProgress: 0,
  strikeFoot: 'right',
};

test('football pose math remains finite and biomechanically bounded for every dribble style', () => {
  const styles = [
    'close-control', 'sprint-push', 'inside-cut', 'outside-cut', 'body-feint',
    'stepover', 'stop-and-go', 'cut-inside', 'cut-outside', 'shield-carry',
    'turn-with-ball', 'beat-defender', 'heavy-touch-recover',
  ] as const;

  for (const style of styles) {
    const result = computeFootballMotionPose({ ...baseInput, dribbleStyle: style });
    assert.ok(Object.keys(result).length >= 20, `${style} should animate torso, limbs and hands`);
    for (const [bone, angles] of Object.entries(result)) {
      for (const [axis, value] of Object.entries(angles ?? {})) {
        assert.ok(Number.isFinite(value), `${style} ${bone}.${axis} must be finite`);
        assert.ok(Math.abs(value) <= 32.001, `${style} ${bone}.${axis} exceeded the safe range`);
      }
    }
  }
});

test('football pose distinguishes defensive jockey, shielding and strike follow-through', () => {
  const running = computeFootballMotionPose(baseInput);
  const defending = computeFootballMotionPose({
    ...baseInput, locomotionState: 'jockey', isIntercepting: true, role: 'CB',
  });
  const shield = computeFootballMotionPose({
    ...baseInput, isShielding: true, dribbleStyle: 'shield-carry',
  });
  const strike = computeFootballMotionPose({
    ...baseInput, activeAction: 'kick', actionProgress: 0.72, strikeFoot: 'left',
  });

  assert.notDeepEqual(defending.LeftUpLeg, running.LeftUpLeg);
  assert.notDeepEqual(shield.LeftArm, running.LeftArm);
  assert.notDeepEqual(strike.Spine, running.Spine);
  assert.ok(Math.abs((strike.Spine?.yawDeg ?? 0)) > 0.1);
});

test('FootballMotionLayer restores its baseline and does not accumulate additive rotations', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const skeleton = new Skeleton('motion_test', 'motion_test', scene);
    const root = new TransformNode('motion_root', scene);
    const targets: TransformNode[] = [];
    let parent: TransformNode = root;
    let parentBone: Bone | null = null;
    for (const name of ['Hips', 'Spine', 'Spine1', 'Spine2', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot']) {
      const node = new TransformNode(name, scene);
      node.parent = parent;
      node.rotationQuaternion = Quaternion.Identity();
      const bone = new Bone(name, skeleton, parentBone, Matrix.Identity());
      bone.linkTransformNode(node);
      targets.push(node);
      parent = node;
      parentBone = bone;
    }

    const layer = new FootballMotionLayer();
    layer.bindSkeleton(skeleton);
    assert.ok(layer.getMappedBoneCount() >= 10);

    const baseline = targets[4]!.rotationQuaternion!.clone();
    layer.apply({ ...baseInput, speedMps: 7.4, locomotionState: 'sprint' });
    const firstPose = targets[4]!.rotationQuaternion!.clone();
    assert.ok(Math.abs(Quaternion.Dot(baseline, firstPose)) < 0.99999);

    layer.restore();
    assert.ok(Math.abs(Quaternion.Dot(baseline, targets[4]!.rotationQuaternion!)) > 0.99999);

    layer.apply({ ...baseInput, speedMps: 7.4, locomotionState: 'sprint' });
    assert.ok(Math.abs(Quaternion.Dot(firstPose, targets[4]!.rotationQuaternion!)) > 0.99999);
    layer.restore();
    skeleton.dispose();
    root.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
