import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { stripRetargetedSkeletonScaleTracks } from './retargetingService';

test('retargeting removes source-rig scale tracks from target skeleton bones only', () => {
  const linkedHipNode = { name: 'target-hips' };
  const hipBone = { name: 'Hips', _linkedTransformNode: linkedHipNode };
  const wrapperRoot = { name: 'character-wrapper' };
  const unrelatedNode = { name: 'unrelated-node' };
  const targetedAnimations = [
    { animation: { targetProperty: 'scaling' }, target: linkedHipNode },
    { animation: { targetProperty: 'rotationQuaternion' }, target: linkedHipNode },
    { animation: { targetProperty: 'scaling' }, target: hipBone },
    { animation: { targetProperty: 'scaling' }, target: wrapperRoot },
    { animation: { targetProperty: 'position' }, target: hipBone },
    { animation: { targetProperty: 'scaling' }, target: unrelatedNode },
  ];

  const group = { targetedAnimations } as unknown as AnimationGroup;
  const skeleton = { bones: [hipBone] } as unknown as Skeleton;

  const removed = stripRetargetedSkeletonScaleTracks(group, skeleton);

  assert.equal(removed, 2, 'both TransformNode- and Bone-targeted skeleton scale tracks must be removed');
  assert.deepEqual(
    group.targetedAnimations.map((track) => [track.animation.targetProperty, track.target]),
    [
      ['rotationQuaternion', linkedHipNode],
      ['scaling', wrapperRoot],
      ['position', hipBone],
      ['scaling', unrelatedNode],
    ],
    'rotations, translations, wrapper normalization and unrelated node tracks must remain intact'
  );
});

test('retargeting scale-track filter is idempotent and safe when no bone scales exist', () => {
  const linkedNode = { name: 'target-spine' };
  const group = {
    targetedAnimations: [
      { animation: { targetProperty: 'rotationQuaternion' }, target: linkedNode },
    ],
  } as unknown as AnimationGroup;
  const skeleton = {
    bones: [{ name: 'Spine', _linkedTransformNode: linkedNode }],
  } as unknown as Skeleton;

  assert.equal(stripRetargetedSkeletonScaleTracks(group, skeleton), 0);
  assert.equal(stripRetargetedSkeletonScaleTracks(group, skeleton), 0);
  assert.equal(group.targetedAnimations.length, 1);
});
