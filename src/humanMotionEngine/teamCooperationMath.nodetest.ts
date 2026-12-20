import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveGoalkeeperRushOutTarget,
  computeTeamCooperationDirectives,
  GoalkeeperRushOutInput,
  TeamCoopActorInput,
} from './teamCooperationMath';
import { BallStateSnapshot, MAYDAN_3D_PITCH_BOUNDS } from './types';

const keeper: TeamCoopActorInput = {
  id: 'home_gk',
  team: 'home',
  role: 'GK',
  x: 0,
  z: -31,
  vx: 0,
  vz: 0,
  speedMps: 0,
  headingDeg: 0,
  hasBall: false,
  isExplicitlyCommanded: false,
};

const attacker: TeamCoopActorInput = {
  id: 'away_9',
  team: 'away',
  role: 'ST',
  x: 0.6,
  z: -21.2,
  vx: 0,
  vz: -3.2,
  speedMps: 3.2,
  headingDeg: 180,
  hasBall: true,
  isExplicitlyCommanded: false,
};

const defender: TeamCoopActorInput = {
  id: 'home_cb',
  team: 'home',
  role: 'CB',
  x: -4,
  z: -23,
  vx: 0,
  vz: 0,
  speedMps: 0,
  headingDeg: 0,
  hasBall: false,
  isExplicitlyCommanded: false,
};

function ball(overrides: Partial<BallStateSnapshot> = {}): BallStateSnapshot {
  return {
    x: 0.6,
    y: 0.11,
    z: -21.2,
    vx: 0,
    vy: 0,
    vz: -3.2,
    spinX: 0,
    spinY: 0,
    spinZ: 0,
    possessionState: 'controlled',
    fsmState: 'CARRIED',
    ownerActorId: attacker.id,
    lastTouchActorId: attacker.id,
    lastEventLabel: 'Carry',
    lastContactNormalizedTime: null,
    ...overrides,
  };
}

function input(overrides: Partial<GoalkeeperRushOutInput> = {}): GoalkeeperRushOutInput {
  return {
    keeperId: keeper.id,
    keeperTeam: keeper.team,
    keeperX: keeper.x,
    keeperZ: keeper.z,
    ball: ball(),
    ownerActor: attacker,
    intendedReceiver: null,
    defendingOutfield: [defender],
    goalLineZ: -32,
    attackDirection: 1,
    bounds: MAYDAN_3D_PITCH_BOUNDS,
    simTimeSec: 4.0,
    ...overrides,
  };
}

test('goalkeeper rush-out is disabled by default for authored scenario cooperation and enabled only by opt-in', () => {
  const actors: TeamCoopActorInput[] = [
    keeper,
    defender,
    attacker,
  ];
  const playerSpecs = [
    { id: keeper.id, label: 'GK', jerseyNumber: 1, team: 'home' as const, role: 'GK' as const, startX: keeper.x, startZ: keeper.z, startHeadingDeg: 0 },
    { id: defender.id, label: 'CB', jerseyNumber: 4, team: 'home' as const, role: 'CB' as const, startX: defender.x, startZ: defender.z, startHeadingDeg: 0 },
    { id: attacker.id, label: 'ST', jerseyNumber: 9, team: 'away' as const, role: 'ST' as const, startX: attacker.x, startZ: attacker.z, startHeadingDeg: 180, startsWithBall: true },
  ];
  const common = {
    actors,
    playerSpecs,
    ball: ball(),
    bounds: MAYDAN_3D_PITCH_BOUNDS,
    lastPasserId: null,
    timeSinceLastPassSec: 99,
    simTimeSec: 4,
  };
  const scripted = computeTeamCooperationDirectives({
    ...common,
    enableGoalkeeperRushOut: false,
  }).find((directive) => directive.actorId === keeper.id);
  const optedIn = computeTeamCooperationDirectives({
    ...common,
    enableGoalkeeperRushOut: true,
  }).find((directive) => directive.actorId === keeper.id);

  assert.ok(scripted);
  assert.equal(scripted.behaviorTag, 'gk-angle');
  assert.ok(Math.hypot(scripted.targetX, scripted.targetZ + 32) <= 3.01);
  assert.ok(optedIn);
  assert.equal(optedIn.behaviorTag, 'gk-rush-out');
  assert.ok(Math.hypot(optedIn.targetX, optedIn.targetZ + 32) > 3);
});

test('goalkeeper may rush beyond 3m only for an unmarked 1v1 breakaway inside the penalty area', () => {
  const target = resolveGoalkeeperRushOutTarget(input());
  assert.ok(target);
  assert.equal(target.kind, 'one-v-one');
  assert.ok(target.depthFromGoalM > 3 && target.depthFromGoalM <= 7);
  assert.equal(target.targetX, attacker.x);
  assert.equal(target.targetZ, -32 + target.depthFromGoalM);
  assert.equal(target.cooldownUntilSec, 4.8);
});

test('goalkeeper does not rush through a teammate who occupies the direct goal-to-ball lane', () => {
  const laneDefender: TeamCoopActorInput = {
    ...defender,
    x: 0.3,
    z: -28,
  };
  assert.equal(
    resolveGoalkeeperRushOutTarget(input({ defendingOutfield: [laneDefender] })),
    null
  );
});

test('goalkeeper does not rush when a defender is within 2m of the breakaway attacker', () => {
  const closeDefender = { ...defender, x: attacker.x + 1.4, z: attacker.z + 0.2 };
  assert.equal(
    resolveGoalkeeperRushOutTarget(input({ defendingOutfield: [closeDefender] })),
    null
  );
});

test('goalkeeper may rush for an unmarked through-ball receiver inside the box', () => {
  const passBall = ball({
    fsmState: 'PASS_FLIGHT',
    ownerActorId: null,
    possessionState: 'in-flight',
    intendedReceiverId: attacker.id,
  });
  const target = resolveGoalkeeperRushOutTarget(input({
    ball: passBall,
    ownerActor: null,
    intendedReceiver: { ...attacker, hasBall: false },
  }));
  assert.ok(target);
  assert.equal(target.kind, 'through-ball');
  assert.ok(target.depthFromGoalM > 3);
});

test('goalkeeper does not rush for a through-ball when the receiver is covered or outside the box', () => {
  const passBall = ball({
    fsmState: 'PASS_FLIGHT',
    ownerActorId: null,
    possessionState: 'in-flight',
    intendedReceiverId: attacker.id,
  });
  const covered = { ...defender, x: attacker.x - 0.8, z: attacker.z + 0.7 };
  assert.equal(resolveGoalkeeperRushOutTarget(input({
    ball: passBall,
    ownerActor: null,
    intendedReceiver: { ...attacker, hasBall: false },
    defendingOutfield: [covered],
  })), null);

  const outsideReceiver = { ...attacker, z: -10, hasBall: false };
  assert.equal(resolveGoalkeeperRushOutTarget(input({
    ball: passBall,
    ownerActor: null,
    intendedReceiver: outsideReceiver,
  })), null);
});

test('keeper rush active window is stable and malformed samples never create a rush', () => {
  const active = resolveGoalkeeperRushOutTarget(input({ simTimeSec: 4.3, rushUntilSec: 4.8 }));
  assert.ok(active);
  assert.equal(active.cooldownUntilSec, 4.8);

  assert.equal(resolveGoalkeeperRushOutTarget(input({
    simTimeSec: Number.NaN,
  })), null);
  assert.equal(resolveGoalkeeperRushOutTarget(input({
    ball: ball({ x: Number.NaN }),
  })), null);
});
