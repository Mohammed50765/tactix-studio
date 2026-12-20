import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialAthleteAwarenessState, stepAthleteAwareness } from './athleteReactionMath';
import { createInitialBallState } from './ballPhysicsMath';
import { AwarenessPeerSnapshot } from './athleteReactionMath';

test('close defender enters deterministic stumble recovery when a fast carrier beats them with a feint', () => {
  const defender = {
    id: 'defender_4',
    team: 'away' as const,
    role: 'CB' as const,
    x: 0,
    z: 0,
    vx: 0.8,
    vz: 0,
    speedMps: 0.8,
    headingDeg: 0,
    locomotionState: 'jockey' as const,
    targetX: 0.5,
    targetZ: 0.5,
    isShielding: false,
    isIntercepting: false,
    hasBall: false,
    activeDribbleStyle: null,
  };
  const carrier: AwarenessPeerSnapshot = {
    id: 'carrier_11',
    team: 'home',
    role: 'RW',
    x: 0.72,
    z: 0.12,
    vx: 3.2,
    vz: 0.35,
    speedMps: 3.22,
    headingDeg: 83.8,
  };
  const ball = {
    ...createInitialBallState(carrier.x, 0.115, carrier.z, carrier.id),
    activeDribbleStyle: 'stepover' as const,
    possessionState: 'controlled' as const,
    fsmState: 'CARRIED' as const,
  };

  const result = stepAthleteAwareness({
    prev: createInitialAthleteAwarenessState(),
    actor: defender,
    peers: [carrier],
    ball,
    dtSec: 1 / 60,
  });

  assert.equal(result.reactionTag, 'stumble-recover');
  assert.ok(result.stumbleTimerSec > 1.1 && result.stumbleTimerSec <= 1.15);
  assert.equal(result.stumbleDirection, -1,
    'The defender should stumble away from the carrier exit lane');
});

test('stumble state recovers without repeatedly retriggering while the same feint remains nearby', () => {
  const defender = {
    id: 'defender_4',
    team: 'away' as const,
    role: 'CB' as const,
    x: 0,
    z: 0,
    vx: 0.8,
    vz: 0,
    speedMps: 0.8,
    headingDeg: 0,
    locomotionState: 'jockey' as const,
    targetX: 0.5,
    targetZ: 0.5,
    isShielding: false,
    isIntercepting: false,
    hasBall: false,
    activeDribbleStyle: null,
  };
  const carrier: AwarenessPeerSnapshot = {
    id: 'carrier_11',
    team: 'home',
    role: 'RW',
    x: 0.72,
    z: 0.12,
    vx: 3.2,
    vz: 0.35,
    speedMps: 3.22,
    headingDeg: 83.8,
  };
  const ball = {
    ...createInitialBallState(carrier.x, 0.115, carrier.z, carrier.id),
    activeDribbleStyle: 'stepover' as const,
    possessionState: 'controlled' as const,
    fsmState: 'CARRIED' as const,
  };

  let state = stepAthleteAwareness({
    prev: createInitialAthleteAwarenessState(),
    actor: defender,
    peers: [carrier],
    ball,
    dtSec: 1 / 60,
  });
  const firstCooldown = state.stumbleCooldownSec;
  for (let frame = 0; frame < 80; frame++) {
    state = stepAthleteAwareness({
      prev: state,
      actor: defender,
      peers: [carrier],
      ball,
      dtSec: 1 / 60,
    });
  }

  assert.equal(state.stumbleTimerSec, 0);
  assert.ok(state.stumbleCooldownSec < firstCooldown);
  assert.ok(state.stumbleCooldownSec > 0,
    'The stumble should have completed and remain protected from immediate retriggering');
});
