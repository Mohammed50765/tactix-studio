import test from 'node:test';
import assert from 'node:assert/strict';
import { Animation } from '@babylonjs/core/Animations/animation';
import { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { AnimationController } from './animationController';
import { isShotTechniqueOneShotState } from './types';

test('jockey locomotion selects the shuffle matching player-local lateral movement', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const target = new TransformNode('shuffle_test_target', scene);
  const createClip = (name: string) => {
    const group = new AnimationGroup(name, scene);
    const animation = new Animation(
      `${name}_rotation`,
      'rotation.y',
      30,
      Animation.ANIMATIONTYPE_FLOAT,
      Animation.ANIMATIONLOOPMODE_CYCLE
    );
    animation.setKeys([
      { frame: 0, value: 0 },
      { frame: 30, value: 0.1 },
    ]);
    group.addTargetedAnimation(animation, target);
    return group;
  };

  const idle = createClip('MAYDAN_Idle_Loop');
  const left = createClip('CMU_Lateral_Shuffle_Left');
  const right = createClip('CMU_Lateral_Shuffle_Right');
  const controller = new AnimationController();
  controller.bindAnimationGroups([idle, left, right]);

  controller.setTargetLocomotionState('jockey', false, 'strafe_right');
  assert.equal(controller.getState().activeClipName, right.name,
    'A jockey moving right must use the right shuffle, not crouch-idle or left shuffle');

  controller.setTargetLocomotionState('jockey', false, 'strafe_left');
  assert.equal(controller.getState().activeClipName, left.name,
    'A jockey moving left must use the left shuffle');

  controller.setTargetLocomotionState('strafe_right');
  assert.equal(controller.getState().activeClipName, right.name,
    'Explicit right-strafe state must never choose the left shuffle');

  controller.dispose();
  scene.dispose();
  engine.dispose();
});

test('shot technique one-shots expose deterministic wind-up, strike and extended follow-through timings', () => {
  const controller = new AnimationController();
  const states = [
    'power_shot',
    'finesse_shot',
    'volley_shot',
    'chip_shot',
    'dipping_shot',
    'penalty_shot',
    'free_kick_shot',
    'half_volley_shot',
  ] as const;

  for (const state of states) {
    const shot = controller.triggerOneShot(state, true, 'right');
    const duration = controller.getEffectiveOneShotDurationSec(state, 'right');
    const lead = controller.getLeadTimeForState(state, 'right');
    assert.ok(duration >= 0.70 && duration <= 0.92, `${state} follow-through duration must remain readable`);
    assert.ok(shot.contactNormalizedTime >= 0.27 && shot.contactNormalizedTime <= 0.34);
    assert.ok(lead >= 0.20 && lead <= 0.30, `${state} wind-up should be approximately 0.2–0.3s`);
    assert.ok(Math.abs(shot.durationSec - duration) < 1e-6);
    controller.resetForTimeline();
  }
});

test('power-shot contact marker is reached by the deterministic pre-shot wind-up clock', () => {
  const controller = new AnimationController();
  const shot = controller.triggerOneShot('power_shot', true, 'left');
  const lead = controller.getLeadTimeForState('power_shot', 'left');
  const step = 0.01;
  const count = Math.ceil(lead / step);
  for (let i = 0; i < count; i++) {
    controller.update(step, 0, { deterministicReplay: true });
  }
  const active = controller.getActiveOneShotState();
  assert.equal(active.state, 'power_shot');
  assert.ok(active.normalizedTime >= shot.contactNormalizedTime);
  assert.ok(active.normalizedTime <= shot.contactNormalizedTime + 0.03);
  assert.equal(active.foot, 'left');
});

test('goalkeeper dive, parry and tip-over one-shots have deterministic fallback contact timing', () => {
  const controller = new AnimationController();
  const states = [
    'goalkeeper_dive_left_low',
    'goalkeeper_dive_left_high',
    'goalkeeper_dive_right_low',
    'goalkeeper_dive_right_high',
    'goalkeeper_parry_left',
    'goalkeeper_parry_right',
    'goalkeeper_tip_over_left',
    'goalkeeper_tip_over_right',
  ] as const;

  for (const state of states) {
    const action = controller.triggerOneShot(state, true, 'right');
    assert.ok(action.durationSec >= 0.72 && action.durationSec <= 0.95, state);
    assert.ok(action.contactNormalizedTime >= 0.5 && action.contactNormalizedTime <= 0.7, state);
    assert.equal(controller.getActiveOneShotName(), state);
    controller.resetForTimeline();
  }
});

test('goal celebration one-shot has a deterministic 1.35s action window', () => {
  const controller = new AnimationController();
  const result = controller.triggerOneShot('celebration_goal', true);
  assert.equal(result.clipName, null);
  assert.equal(result.durationSec, 1.35);
  assert.equal(result.contactNormalizedTime, 0.5);
  assert.equal(controller.getActiveOneShotName(), 'celebration_goal');

  controller.update(1.0, 0, { deterministicReplay: true });
  assert.equal(controller.getActiveOneShotName(), 'celebration_goal');
  controller.update(0.36, 0, { deterministicReplay: true });
  assert.equal(controller.getActiveOneShotName(), null);
});

test('shot-technique state guard safely accepts the wider locomotion union', () => {
  for (const state of ['idle', 'walk', 'backward', 'brake', 'sprint', 'shield'] as const) {
    assert.equal(isShotTechniqueOneShotState(state), false, state);
  }

  for (const state of [
    'power_shot',
    'finesse_shot',
    'volley_shot',
    'chip_shot',
    'dipping_shot',
    'penalty_shot',
    'free_kick_shot',
    'half_volley_shot',
  ] as const) {
    assert.equal(isShotTechniqueOneShotState(state), true, state);
  }
});
