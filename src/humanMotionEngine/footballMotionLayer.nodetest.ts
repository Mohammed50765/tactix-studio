import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { computeFootballMotionPose, computeFootballRootOffset, FootballMotionInput, resolveReceivingFoot } from './footballMotionMath';
import { FootballMotionLayer } from './footballMotionLayer';
import { resolveKitPalette } from './characterRegistry';
import { MATCH_FORMAT_PRESETS } from './matchFormats';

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
  goalkeeperReady: false,
  ballSide: 1,
  activeAction: null,
  actionProgress: 0,
  strikeFoot: 'right',
};

test('first-touch receiving foot follows the incoming ball in player-local space', () => {
  // Heading 0: local right maps to +X and local left maps to -X.
  assert.equal(resolveReceivingFoot(0, 0, 0, 0.6, 0), 'right');
  assert.equal(resolveReceivingFoot(0, 0, 0, -0.6, 0), 'left');

  // Heading 90: local right maps to -Z, proving the resolver is not world-axis based.
  assert.equal(resolveReceivingFoot(90, 0, 0, 0, -0.6), 'right');
  assert.equal(resolveReceivingFoot(90, 0, 0, 0, 0.6), 'left');

  // A nearly central contact does not cause noisy left/right foot switching.
  assert.equal(resolveReceivingFoot(0, 0, 0, 0.05, 0, 'left'), 'left');
  assert.equal(resolveReceivingFoot(0, 0, 0, -0.05, 0, 'right'), 'right');

  // Invalid pose/ball samples preserve a safe deterministic fallback.
  assert.equal(resolveReceivingFoot(Number.NaN, 0, 0, 1, 0, 'left'), 'left');
  assert.equal(resolveReceivingFoot(0, 0, 0, Number.POSITIVE_INFINITY, 0, 'right'), 'right');
});

test('goalkeeper low dive, high dive, lateral parry and tip-over use distinct procedural poses', () => {
  const lowDive = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_dive_left_low', actionProgress: 0.58,
  });
  const highDive = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_dive_right_high', actionProgress: 0.58,
  });
  const parry = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_parry_right', actionProgress: 0.58,
  });
  const tipOver = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_tip_over', actionProgress: 0.58,
  });

  assert.notDeepEqual(lowDive.Spine, highDive.Spine);
  assert.notDeepEqual(parry.LeftArm, tipOver.LeftArm);
  assert.notDeepEqual(parry.RightArm, tipOver.RightArm);
  for (const [label, result] of [
    ['low-dive', lowDive], ['high-dive', highDive], ['parry', parry], ['tip-over', tipOver],
  ] as const) {
    for (const [bone, angles] of Object.entries(result)) {
      for (const [axis, value] of Object.entries(angles ?? {})) {
        assert.ok(Number.isFinite(value), `${label} ${bone}.${axis} must be finite`);
        assert.ok(Math.abs(value) <= 95.001, `${label} ${bone}.${axis} exceeded action limits`);
      }
    }
  }
});

test('football pose math remains finite and biomechanically bounded for every dribble style', () => {
  const styles = [
    'close-control', 'sprint-push', 'inside-cut', 'outside-cut', 'body-feint',
    'stepover', 'stop-and-go', 'cut-inside', 'cut-outside', 'shield-carry',
    'turn-with-ball', 'beat-defender', 'double-touch', 'ball-roll', 'heavy-touch-recover',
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

test('double-touch and ball-roll have distinct side-to-side body and foot mechanics', () => {
  const doubleLeft = computeFootballMotionPose({
    ...baseInput, phase: 0.125, dribbleStyle: 'double-touch',
  });
  const doubleRight = computeFootballMotionPose({
    ...baseInput, phase: 0.375, dribbleStyle: 'double-touch',
  });
  const rollLeft = computeFootballMotionPose({
    ...baseInput, phase: 0.25, dribbleStyle: 'ball-roll',
  });
  const rollRight = computeFootballMotionPose({
    ...baseInput, phase: 0.75, dribbleStyle: 'ball-roll',
  });

  assert.notDeepEqual(doubleLeft.LeftFoot, doubleRight.LeftFoot,
    'Double-touch must alternate the two contact feet');
  assert.notDeepEqual(doubleLeft.Spine, doubleRight.Spine,
    'Double-touch must reverse its shoulder sell between taps');
  assert.notDeepEqual(rollLeft.RightFoot, rollRight.RightFoot,
    'Ball-roll must reverse the sole-drag foot across the body');
  assert.notDeepEqual(rollLeft.Hips, rollRight.Hips,
    'Ball-roll must move the centre of mass with the ball across the body');
});

test('dribble skill mechanics articulate the plant foot, feint load, stepover and pivot turn', () => {
  const insideCut = computeFootballMotionPose({
    ...baseInput, phase: 0.08, dribbleStyle: 'inside-cut',
  });
  const outsideCut = computeFootballMotionPose({
    ...baseInput, phase: 0.08, dribbleStyle: 'outside-cut',
  });
  assert.notDeepEqual(insideCut.LeftFoot, outsideCut.LeftFoot,
    'Inside and outside cuts must rotate the plant foot in opposite directions');
  assert.notDeepEqual(insideCut.RightToeBase, outsideCut.RightToeBase,
    'Inside and outside cuts must alter the recovery touch on the opposite toe');

  const feintLeftLoad = computeFootballMotionPose({
    ...baseInput, phase: 0.08, dribbleStyle: 'body-feint',
  });
  const feintRightLoad = computeFootballMotionPose({
    ...baseInput, phase: 0.58, dribbleStyle: 'body-feint',
  });
  assert.notDeepEqual(feintLeftLoad.LeftUpLeg, feintRightLoad.LeftUpLeg,
    'Body feint must transfer weight between lead and support legs');
  assert.notDeepEqual(feintLeftLoad.Head, feintRightLoad.Head,
    'Head counter-feint must oppose the shoulder/hip fake');

  const stepOverRight = computeFootballMotionPose({
    ...baseInput, phase: 0.125, dribbleStyle: 'stepover',
  });
  const stepOverLeft = computeFootballMotionPose({
    ...baseInput, phase: 0.375, dribbleStyle: 'stepover',
  });
  assert.notDeepEqual(stepOverRight.LeftToeBase, stepOverLeft.LeftToeBase,
    'Step-over must alternate the lifted/crossing foot');
  assert.notDeepEqual(stepOverRight.RightUpLeg, stepOverLeft.RightUpLeg,
    'Step-over must alternate the lead hip');

  const turnPivotLeft = computeFootballMotionPose({
    ...baseInput, phase: 0.08, dribbleStyle: 'turn-with-ball',
  });
  const turnPivotRight = computeFootballMotionPose({
    ...baseInput, phase: 0.58, dribbleStyle: 'turn-with-ball',
  });
  assert.notDeepEqual(turnPivotLeft.LeftFoot, turnPivotRight.LeftFoot,
    'Turn-with-ball must switch the planted/pivot foot');
  assert.notDeepEqual(turnPivotLeft.Head, turnPivotRight.Head,
    'Head and trunk must counter-rotate when the player pivots');
});

test('velocity-aware football poses distinguish acceleration, braking, backpedal and lateral shuffles', () => {
  const acceleration = computeFootballMotionPose({
    ...baseInput, accelMps2: 7.5, forwardSpeedMps: 4.6, lateralSpeedMps: 0,
  });
  const steadyRun = computeFootballMotionPose({
    ...baseInput, accelMps2: 0, forwardSpeedMps: 4.6, lateralSpeedMps: 0,
  });
  const braking = computeFootballMotionPose({
    ...baseInput, locomotionState: 'brake', accelMps2: -7.5,
    forwardSpeedMps: 2.2, lateralSpeedMps: 0,
  });
  const backpedal = computeFootballMotionPose({
    ...baseInput, locomotionState: 'backward', accelMps2: 0,
    forwardSpeedMps: -2.0, lateralSpeedMps: 0,
  });
  const shuffleLeft = computeFootballMotionPose({
    ...baseInput, locomotionState: 'strafe_left', accelMps2: 0,
    forwardSpeedMps: 0, lateralSpeedMps: -2.8,
  });
  const shuffleRight = computeFootballMotionPose({
    ...baseInput, locomotionState: 'strafe_right', accelMps2: 0,
    forwardSpeedMps: 0, lateralSpeedMps: 2.8,
  });

  assert.notDeepEqual(acceleration.Spine, steadyRun.Spine,
    'Positive acceleration must increase the forward athletic drive');
  assert.notDeepEqual(braking.Spine, steadyRun.Spine,
    'Braking must counter the forward lean and lower the athletic stance');
  assert.notDeepEqual(backpedal.LeftUpLeg, steadyRun.LeftUpLeg,
    'Backpedalling must use a distinct compact recovery step');
  assert.notDeepEqual(shuffleLeft.Hips, shuffleRight.Hips,
    'Left and right lateral movement must bank and counter-rotate in opposite directions');
  assert.notDeepEqual(shuffleLeft.LeftFoot, shuffleRight.LeftFoot,
    'Lateral shuffles must articulate the feet toward the travel side');

  const kickWithAcceleration = computeFootballMotionPose({
    ...baseInput, handAction: 'kick', accelMps2: 8, forwardSpeedMps: 7.2,
  });
  const kickWithoutAcceleration = computeFootballMotionPose({
    ...baseInput, handAction: 'kick', accelMps2: 0, forwardSpeedMps: 0,
  });
  assert.deepEqual(kickWithAcceleration, kickWithoutAcceleration,
    'A one-shot football action must not inherit the locomotion acceleration overlay');

  for (const [label, result] of [
    ['acceleration', acceleration], ['steady', steadyRun], ['braking', braking],
    ['backpedal', backpedal], ['shuffle-left', shuffleLeft], ['shuffle-right', shuffleRight],
  ] as const) {
    for (const [bone, angles] of Object.entries(result)) {
      for (const [axis, value] of Object.entries(angles ?? {})) {
        assert.ok(Number.isFinite(value), `${label} ${bone}.${axis} must be finite`);
        assert.ok(Math.abs(value) <= 32.001, `${label} ${bone}.${axis} exceeded safe joint limits`);
      }
    }
  }
});

test('stumble recovery adds a bounded balance-loss pose without contaminating one-shot actions', () => {
  const steady = computeFootballMotionPose({
    ...baseInput, role: 'CB', speedMps: 2.8, locomotionState: 'jog',
  });
  const stumbling = computeFootballMotionPose({
    ...baseInput, role: 'CB', speedMps: 2.8, locomotionState: 'jog',
    stumbleWeight: 0.9, stumbleDirection: -1,
  });
  const kickWithStumble = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'kick', handAction: 'kick',
    stumbleWeight: 0.9, stumbleDirection: -1,
  });
  const kickWithoutStumble = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'kick', handAction: 'kick',
    stumbleWeight: 0, stumbleDirection: -1,
  });

  assert.notDeepEqual(stumbling.Spine, steady.Spine,
    'The stumble must visibly counter-balance the trunk');
  assert.notDeepEqual(stumbling.LeftArm, steady.LeftArm,
    'The stumble must use a distinct arm balance response');
  assert.deepEqual(kickWithStumble, kickWithoutStumble,
    'A stumble overlay must never alter a committed kick one-shot');

  for (const [bone, angles] of Object.entries(stumbling)) {
    for (const [axis, value] of Object.entries(angles ?? {})) {
      assert.ok(Number.isFinite(value), `stumble ${bone}.${axis} must be finite`);
      assert.ok(Math.abs(value) <= 32.001, `stumble ${bone}.${axis} exceeded safe joint limits`);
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

test('role-specific football mechanics distinguish goalkeeper, defender, midfielder, winger and striker', () => {
  const goalkeeper = computeFootballMotionPose({ ...baseInput, role: 'GK' });
  const centreBack = computeFootballMotionPose({ ...baseInput, role: 'CB', locomotionState: 'jockey' });
  const midfielder = computeFootballMotionPose({ ...baseInput, role: 'CM' });
  const winger = computeFootballMotionPose({ ...baseInput, role: 'RW' });
  const striker = computeFootballMotionPose({ ...baseInput, role: 'ST' });

  assert.notDeepEqual(goalkeeper.LeftArm, midfielder.LeftArm);
  assert.notDeepEqual(centreBack.LeftUpLeg, midfielder.LeftUpLeg);
  assert.notDeepEqual(winger.Spine, midfielder.Spine);
  assert.notDeepEqual(striker.Spine, midfielder.Spine);
});

test('interception poses lunge to the ball side and shooting/pass counterbalance remains distinct', () => {
  const leftIntercept = computeFootballMotionPose({
    ...baseInput, isIntercepting: true, ballSide: -1, role: 'CDM',
  });
  const rightIntercept = computeFootballMotionPose({
    ...baseInput, isIntercepting: true, ballSide: 1, role: 'CDM',
  });
  const shot = computeFootballMotionPose({
    ...baseInput, activeAction: 'kick', actionProgress: 0.7, strikeFoot: 'right',
  });
  const pass = computeFootballMotionPose({
    ...baseInput, activeAction: 'pass', actionProgress: 0.7, strikeFoot: 'right',
  });

  assert.notDeepEqual(leftIntercept.LeftUpLeg, rightIntercept.LeftUpLeg);
  assert.notDeepEqual(leftIntercept.RightUpLeg, rightIntercept.RightUpLeg);
  assert.notDeepEqual(shot.Spine, pass.Spine);
  assert.ok(Math.abs((shot.RightToeBase?.pitchDeg ?? 0)) > Math.abs((pass.RightToeBase?.pitchDeg ?? 0)));
});

test('goalkeeper and defender actions produce distinct side-aware poses and deterministic root displacement', () => {
  const diveLeft = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_dive_left', actionProgress: 0.55,
  });
  const diveRight = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_dive_right', actionProgress: 0.55,
  });
  const claim = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_claim', actionProgress: 0.5,
  });
  const punch = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_punch', actionProgress: 0.5,
  });
  const tackleLeft = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'defender_tackle_left', actionProgress: 0.6,
  });
  const tackleRight = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'defender_tackle_right', actionProgress: 0.6,
  });
  const block = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'defender_block', actionProgress: 0.5,
  });

  assert.notDeepEqual(diveLeft.Spine, diveRight.Spine);
  assert.notDeepEqual(diveLeft.LeftArm, diveRight.LeftArm);
  assert.notDeepEqual(claim.LeftArm, punch.LeftArm);
  assert.notDeepEqual(tackleLeft.LeftUpLeg, tackleRight.LeftUpLeg);
  assert.notDeepEqual(block.LeftArm, tackleLeft.LeftArm);

  const rootDiveLeft = computeFootballRootOffset({
    ...baseInput, activeAction: 'goalkeeper_dive_left', actionProgress: 0.55,
  });
  const rootDiveRight = computeFootballRootOffset({
    ...baseInput, activeAction: 'goalkeeper_dive_right', actionProgress: 0.55,
  });
  const rootTackleLeft = computeFootballRootOffset({
    ...baseInput, activeAction: 'defender_tackle_left', actionProgress: 0.55,
  });
  assert.ok(rootDiveLeft.x < 0 && rootDiveRight.x > 0, 'Goalkeeper dive must travel toward the commanded side');
  assert.ok(rootTackleLeft.x < 0 && rootTackleLeft.y < 0, 'Sliding tackle must lower and travel laterally');
  for (const root of [rootDiveLeft, rootDiveRight, rootTackleLeft]) {
    assert.ok(Number.isFinite(root.x) && Number.isFinite(root.y) && Number.isFinite(root.z));
  }

  const diveContact = computeFootballRootOffset({
    ...baseInput, activeAction: 'goalkeeper_dive_left', actionProgress: 0.58,
  });
  const divePushUp = computeFootballRootOffset({
    ...baseInput, activeAction: 'goalkeeper_dive_left', actionProgress: 0.84,
  });
  const diveReset = computeFootballRootOffset({
    ...baseInput, activeAction: 'goalkeeper_dive_left', actionProgress: 0.99,
  });
  const tackleContact = computeFootballRootOffset({
    ...baseInput, activeAction: 'defender_tackle_right', actionProgress: 0.55,
  });
  const tacklePushUp = computeFootballRootOffset({
    ...baseInput, activeAction: 'defender_tackle_right', actionProgress: 0.84,
  });
  const tackleReset = computeFootballRootOffset({
    ...baseInput, activeAction: 'defender_tackle_right', actionProgress: 0.99,
  });
  assert.ok(Math.abs(divePushUp.x) < Math.abs(diveContact.x), 'Goalkeeper dive lateral reach must reduce during the push-up recovery');
  assert.ok(Math.abs(diveReset.x) < 0.02 && Math.abs(diveReset.y) < 0.02, 'Goalkeeper must return to the original root position at action completion');
  assert.ok(Math.abs(tacklePushUp.x) < Math.abs(tackleContact.x), 'Sliding tackle must retract toward the standing base during recovery');
  assert.ok(Math.abs(tackleReset.x) < 0.02 && Math.abs(tackleReset.y) < 0.02, 'Defender must complete the get-up without residual root drift');

  const tackleSlidePose = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'defender_tackle_left', actionProgress: 0.5,
  });
  const tackleBracePose = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'defender_tackle_left', actionProgress: 0.78,
  });
  assert.notDeepEqual(tackleSlidePose.LeftForeArm, tackleBracePose.LeftForeArm,
    'The forearms must change from sliding reach to planted-hand recovery support');
  assert.notDeepEqual(tackleSlidePose.RightUpLeg, tackleBracePose.RightUpLeg,
    'The trailing leg must tuck under the body to support the get-up phase');
});

test('goalkeeper catch opens and spreads fingers while punch closes both hands into fists', () => {
  const catchPose = computeFootballMotionPose({
    ...baseInput,
    role: 'GK',
    activeAction: null,
    handAction: 'goalkeeper_claim',
    actionProgress: 0.55,
  });
  const punchPose = computeFootballMotionPose({
    ...baseInput,
    role: 'GK',
    activeAction: null,
    handAction: 'goalkeeper_punch',
    actionProgress: 0.55,
  });
  const divePose = computeFootballMotionPose({
    ...baseInput,
    role: 'GK',
    activeAction: null,
    handAction: 'goalkeeper_dive_left',
    actionProgress: 0.55,
  });
  const blockPose = computeFootballMotionPose({
    ...baseInput,
    role: 'CB',
    activeAction: null,
    handAction: 'defender_block',
    actionProgress: 0.55,
  });

  assert.ok((catchPose.LeftHandIndex1?.pitchDeg ?? 0) < (punchPose.LeftHandIndex1?.pitchDeg ?? 0),
    'Keeper claim must extend fingers more than a closed punch fist');
  assert.ok(Math.abs(catchPose.LeftHandIndex1?.yawDeg ?? 0) > Math.abs(punchPose.LeftHandIndex1?.yawDeg ?? 0),
    'Keeper claim must visibly fan the fingers');
  assert.ok((catchPose.LeftHandThumb1?.pitchDeg ?? 0) < 0 && (catchPose.RightHandThumb1?.pitchDeg ?? 0) < 0,
    'Both thumbs must open around the incoming ball');
  assert.ok(Math.abs(divePose.LeftHandIndex1?.yawDeg ?? 0) > 0,
    'Diving goalkeeper hands must remain open and spread for reach');
  assert.notDeepEqual(blockPose.LeftHandIndex1, punchPose.LeftHandIndex1,
    'Defender block hand posture must not be a punch fist');

  const earlyCatch = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: null, handAction: 'goalkeeper_claim', actionProgress: 0.2,
  });
  const lateCatch = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: null, handAction: 'goalkeeper_claim', actionProgress: 0.9,
  });
  const earlyPunch = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: null, handAction: 'goalkeeper_punch', actionProgress: 0.2,
  });
  const contactPunch = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: null, handAction: 'goalkeeper_punch', actionProgress: 0.61,
  });
  assert.ok((earlyCatch.LeftHandIndex1?.pitchDeg ?? 0) < (lateCatch.LeftHandIndex1?.pitchDeg ?? 0),
    'Keeper fingers must close progressively after securing the ball');
  assert.ok((earlyPunch.LeftHandIndex1?.pitchDeg ?? 0) < (contactPunch.LeftHandIndex1?.pitchDeg ?? 0),
    'Punch fists must form before the ball-contact marker');
});

test('FootballMotionLayer maps real articulated hand bones and restores dive root displacement', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    const skeleton = new Skeleton('finger_test', 'finger_test', scene);
    const root = new TransformNode('finger_root', scene);
    const names = ['Hips', 'Neck', 'Head', 'Hand_L', 'Index1_L', 'Thumb1_L', 'Toe_L', 'Hand_R', 'Index1_R', 'Thumb1_R', 'Toe_R'];
    let parent: TransformNode = root;
    let parentBone: Bone | null = null;
    const nodes = new Map<string, TransformNode>();
    for (const name of names) {
      const node = new TransformNode(name, scene);
      node.parent = parent;
      node.rotationQuaternion = Quaternion.Identity();
      const bone = new Bone(name, skeleton, parentBone, Matrix.Identity());
      bone.linkTransformNode(node);
      nodes.set(name, node);
      parent = node;
      parentBone = bone;
    }

    const layer = new FootballMotionLayer();
    layer.bindSkeleton(skeleton, root);
    assert.ok(layer.getMappedBoneCount() >= 10, 'Finger, toe, neck and head aliases must bind to canonical humanoid bones');

    const leftIndex = nodes.get('Index1_L')!;
    const baseline = leftIndex.rotationQuaternion!.clone();
    const rootBaseline = root.position.clone();
    layer.apply({
      ...baseInput,
      activeAction: 'goalkeeper_claim',
      handAction: 'goalkeeper_claim',
      actionProgress: 0.55,
      role: 'GK',
    });
    const catchFinger = leftIndex.rotationQuaternion!.clone();
    assert.ok(Math.abs(Quaternion.Dot(baseline, catchFinger)) < 0.99999,
      'Keeper claim must rotate the real index finger transform');
    assert.ok(root.position.y > rootBaseline.y, 'Keeper claim must include a subtle upward body reach');

    layer.restore();
    assert.ok(Math.abs(Quaternion.Dot(baseline, leftIndex.rotationQuaternion!)) > 0.99999,
      'Finger pose must restore exactly between animation evaluations');
    assert.ok(root.position.equals(rootBaseline), 'Root translation must restore after a keeper action');

    layer.apply({
      ...baseInput,
      activeAction: 'goalkeeper_punch',
      handAction: 'goalkeeper_punch',
      actionProgress: 0.55,
      role: 'GK',
    });
    assert.ok(Math.abs(Quaternion.Dot(catchFinger, leftIndex.rotationQuaternion!)) < 0.999,
      'Keeper punch must close into a different finger posture than a catch');
    layer.restore();

    const leftToe = nodes.get('Toe_L')!;
    const head = nodes.get('Head')!;
    const neck = nodes.get('Neck')!;
    const toeBaseline = leftToe.rotationQuaternion!.clone();
    const headBaseline = head.rotationQuaternion!.clone();
    const neckBaseline = neck.rotationQuaternion!.clone();
    layer.apply({
      ...baseInput,
      activeAction: null,
      handAction: null,
      dribbleStyle: 'inside-cut',
      phase: 0.08,
      role: 'RW',
    });
    assert.ok(Math.abs(Quaternion.Dot(toeBaseline, leftToe.rotationQuaternion!)) < 0.99999,
      'Procedural Toe_L alias must receive the inside-cut toe articulation');
    assert.ok(Math.abs(Quaternion.Dot(headBaseline, head.rotationQuaternion!)) < 0.99999,
      'Head alias must receive the cut anticipation counter-rotation');
    assert.ok(Math.abs(Quaternion.Dot(neckBaseline, neck.rotationQuaternion!)) < 0.99999,
      'Neck alias must receive the independent cervical counter-rotation');
    layer.restore();
    assert.ok(Math.abs(Quaternion.Dot(toeBaseline, leftToe.rotationQuaternion!)) > 0.99999,
      'Toe aliases must restore exactly between animation evaluations');
    skeleton.dispose();
    root.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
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

test('actionPose allows realistic full-body range for GK dive, claim, punch, tackle, and header', () => {
  const dive = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_dive_left', actionProgress: 0.45,
  });
  const claim = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_claim', actionProgress: 0.45,
  });
  const punch = computeFootballMotionPose({
    ...baseInput, role: 'GK', activeAction: 'goalkeeper_punch', actionProgress: 0.45,
  });
  const tackle = computeFootballMotionPose({
    ...baseInput, role: 'CB', activeAction: 'defender_tackle_left', actionProgress: 0.45,
  });
  const headerImpact = computeFootballMotionPose({
    ...baseInput, role: 'ST', activeAction: 'header', actionProgress: 0.56,
  });

  assert.ok(Math.abs(dive.Hips?.rollDeg ?? 0) > 40, 'GK dive hips must roll well past legacy 28° clamp');
  assert.ok(Math.abs(dive.LeftArm?.pitchDeg ?? 0) > 55, 'GK dive reach arm must extend past legacy 32° clamp');
  assert.ok(Math.abs(claim.LeftArm?.pitchDeg ?? 0) > 60, 'GK claim arms must reach overhead past legacy 32° clamp');
  assert.ok(Math.abs(punch.RightArm?.pitchDeg ?? 0) > 70, 'GK punch arms must extend overhead');
  assert.ok(Math.abs(tackle.LeftUpLeg?.pitchDeg ?? 0) > 45, 'Sliding tackle lead leg must sweep past legacy 32° clamp');
  assert.ok(Math.abs(headerImpact.Head?.pitchDeg ?? 0) > 15, 'Header impact must produce clear head strike snap');

  const headerRootPeak = computeFootballRootOffset({
    ...baseInput, role: 'ST', activeAction: 'header', actionProgress: 0.5,
  });
  assert.ok(headerRootPeak.y >= 0.35, 'Header must produce a visible airborne jump');

  for (const act of ['goalkeeper_dive_left', 'goalkeeper_claim', 'goalkeeper_punch', 'defender_tackle_right', 'header'] as const) {
    const p = computeFootballMotionPose({ ...baseInput, activeAction: act, actionProgress: 0.48 });
    for (const [bone, angles] of Object.entries(p)) {
      for (const [axis, value] of Object.entries(angles ?? {})) {
        assert.ok(Number.isFinite(value), `${act} ${bone}.${axis} must be finite`);
        assert.ok(Math.abs(value) <= 95.001, `${act} ${bone}.${axis} exceeded anatomical safety bound`);
      }
    }
  }
});

test('GK kit palette differentiates from outfield kits and 7v7 2-2-2 formation is complete', () => {
  const homeOut = resolveKitPalette('home', 'CM');
  const homeGk = resolveKitPalette('home', 'GK');
  const awayOut = resolveKitPalette('away', 'ST');
  const awayGk = resolveKitPalette('away', 'GK');

  assert.notEqual(homeGk.bodyHex, homeOut.bodyHex, 'Home GK must use distinct kit color from home outfield');
  assert.notEqual(awayGk.bodyHex, awayOut.bodyHex, 'Away GK must use distinct kit color from away outfield');

  const slots222 = MATCH_FORMAT_PRESETS['7v7'].formations['2-2-2'];
  assert.ok(slots222, '7v7 must expose 2-2-2 formation');
  assert.equal(slots222.length, 7, '7v7 2-2-2 formation must define 7 slots');
  assert.equal(slots222.filter((s) => s.role === 'GK').length, 1, '7v7 2-2-2 must have exactly 1 GK');
});


test('shot techniques have distinct strike and cross-body follow-through silhouettes', () => {
  const variants = [
    'power_shot',
    'finesse_shot',
    'volley_shot',
    'chip_shot',
    'dipping_shot',
    'penalty_shot',
    'free_kick_shot',
    'half_volley_shot',
  ] as const;
  const poses = variants.map((activeAction) => computeFootballMotionPose({
    ...baseInput,
    activeAction,
    actionProgress: 0.88,
    strikeFoot: 'right',
    speedMps: 0,
    locomotionState: 'idle',
  }));

  for (let i = 0; i < poses.length; i++) {
    for (const [bone, angles] of Object.entries(poses[i]!)) {
      for (const [axis, value] of Object.entries(angles ?? {})) {
        assert.ok(Number.isFinite(value), `${variants[i]} ${bone}.${axis} must be finite`);
        assert.ok(Math.abs(value) <= 32.001, `${variants[i]} ${bone}.${axis} exceeded safe joint limits`);
      }
    }
  }

  assert.notDeepEqual(poses[0]!.Spine, poses[1]!.Spine, 'Power and finesse must rotate the trunk differently');
  assert.notDeepEqual(poses[0]!.RightFoot, poses[3]!.RightFoot, 'Power and chip must use different foot release angles');
  assert.notDeepEqual(poses[2]!.RightFoot, poses[4]!.RightFoot, 'Volley and dipping must finish with different striking-foot angles');
  assert.notDeepEqual(poses[2]!.RightFoot, poses[7]!.RightFoot, 'Half-volley uses a distinct low-bounce contact and follow-through');
  assert.notDeepEqual(poses[5]!.LeftArm, poses[6]!.LeftArm, 'Penalty and free-kick balance shapes must differ');
});

test('shot strike anticipation preserves a planted support leg and readable late follow-through', () => {
  const beforeContact = computeFootballMotionPose({
    ...baseInput, activeAction: 'power_shot', actionProgress: 0.18, strikeFoot: 'right',
  });
  const lateFollowThrough = computeFootballMotionPose({
    ...baseInput, activeAction: 'power_shot', actionProgress: 0.90, strikeFoot: 'right',
  });
  assert.notDeepEqual(beforeContact.LeftLeg, lateFollowThrough.LeftLeg,
    'The support leg must transition from loaded plant into the follow-through recovery');
  assert.notDeepEqual(beforeContact.Spine, lateFollowThrough.Spine,
    'The trunk must continue to rotate after ball contact');
  assert.notDeepEqual(beforeContact.RightFoot, lateFollowThrough.RightFoot,
    'The striking foot must not be cut off at the contact frame');
});

test('goal celebration opens the chest, raises both arms and returns to a balanced pose', () => {
  const early = computeFootballMotionPose({
    ...baseInput,
    activeAction: 'celebration_goal',
    actionProgress: 0.08,
    speedMps: 0,
    locomotionState: 'idle',
  });
  const peak = computeFootballMotionPose({
    ...baseInput,
    activeAction: 'celebration_goal',
    actionProgress: 0.58,
    speedMps: 0,
    locomotionState: 'idle',
  });
  const settled = computeFootballMotionPose({
    ...baseInput,
    activeAction: 'celebration_goal',
    actionProgress: 0.98,
    speedMps: 0,
    locomotionState: 'idle',
  });

  assert.ok((peak.LeftArm?.pitchDeg ?? 0) < -65);
  assert.ok((peak.RightArm?.pitchDeg ?? 0) < -65);
  assert.ok(Math.abs(peak.Spine?.pitchDeg ?? 0) > Math.abs(early.Spine?.pitchDeg ?? 0));
  assert.notDeepEqual(settled.LeftArm, peak.LeftArm);
  for (const [label, pose] of [['early', early], ['peak', peak], ['settled', settled]] as const) {
    for (const [bone, angles] of Object.entries(pose)) {
      for (const [axis, value] of Object.entries(angles ?? {})) {
        assert.ok(Number.isFinite(value), `${label} ${bone}.${axis} must be finite`);
        assert.ok(Math.abs(value) <= 100.001, `${label} ${bone}.${axis} exceeded safe celebration joint limits`);
      }
    }
  }
});
