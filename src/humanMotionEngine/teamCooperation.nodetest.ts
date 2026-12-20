import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialBallState } from './ballPhysicsMath';
import { computeGoalkeeperSetPosition, computeTeamCooperationDirectives, TeamCoopActorInput } from './teamCooperationMath';
import { PlayerRole, TeamSide } from './types';

function player(
  id: string,
  team: TeamSide,
  role: PlayerRole,
  x: number,
  z: number,
  speedMps = 0,
  hasBall = false
): TeamCoopActorInput {
  return {
    id,
    team,
    role,
    x,
    z,
    vx: 0,
    vz: speedMps,
    speedMps,
    headingDeg: 0,
    hasBall,
    isExplicitlyCommanded: false,
  };
}

function solve(actors: TeamCoopActorInput[]) {
  const ball = createInitialBallState(0, 0, 'home_owner');
  const playerSpecs = actors.map((actor, index) => ({
    id: actor.id,
    label: actor.id,
    jerseyNumber: index + 1,
    team: actor.team,
    role: actor.role,
    startX: actor.x,
    startZ: actor.z,
    startHeadingDeg: 0,
  }));

  return computeTeamCooperationDirectives({
    actors,
    playerSpecs,
    ball,
    lastPasserId: null,
    timeSinceLastPassSec: 99,
  });
}

test('Team cooperation assigns press, cover, runner tracking, and two attacking outlets', () => {
  const actors = [
    player('home_owner', 'home', 'CM', 0, 0, 2, true),
    player('home_support', 'home', 'CM', -2, 4),
    player('home_third', 'home', 'CM', 4, 5),
    player('home_runner', 'home', 'ST', 0, 10, 4),
    player('away_presser', 'away', 'CB', 1, 1),
    player('away_cover', 'away', 'CDM', 4, 1),
    player('away_tracker', 'away', 'CB', -2, 7),
  ];

  const directives = solve(actors);
  const byId = new Map(directives.map((directive) => [directive.actorId, directive]));

  assert.equal(byId.get('away_presser')?.behaviorTag, 'press-carrier');
  assert.equal(byId.get('away_cover')?.behaviorTag, 'cover-shadow');
  assert.equal(byId.get('away_tracker')?.behaviorTag, 'track-runner');
  assert.equal(byId.get('home_support')?.behaviorTag, 'support-triangle');
  assert.equal(byId.get('home_third')?.behaviorTag, 'third-man-run');
  assert.ok(directives.every((directive) => Number.isFinite(directive.targetX) && Number.isFinite(directive.targetZ)));
});

test('Team cooperation preserves roster order when nearest-player distances tie', () => {
  const actors = [
    player('home_owner', 'home', 'CM', 0, 0, 2, true),
    player('home_first_support', 'home', 'CM', -2, 4),
    player('home_second_support', 'home', 'CM', 2, 4),
    player('away_first_defender', 'away', 'CB', -1, 0),
    player('away_second_defender', 'away', 'CDM', 1, 0),
  ];

  const directives = solve(actors);
  const byId = new Map(directives.map((directive) => [directive.actorId, directive]));

  assert.equal(byId.get('away_first_defender')?.behaviorTag, 'press-carrier');
  assert.equal(byId.get('away_second_defender')?.behaviorTag, 'cover-shadow');
  assert.equal(byId.get('home_first_support')?.behaviorTag, 'support-triangle');
  assert.equal(byId.get('home_second_support')?.behaviorTag, 'third-man-run');
});

test('Team cooperation shifts defending back line as one flat compact unit with the ball', () => {
  const solveAtBallX = (ballX: number) => {
    const actors: TeamCoopActorInput[] = [
      player('home_owner', 'home', 'CM', ballX, -2, 1.5, true),
      player('away_presser', 'away', 'CDM', ballX, 0),
      player('away_cover', 'away', 'CM', ballX + 3, 2),
      player('away_lb', 'away', 'LB', -10, 9),
      player('away_cb', 'away', 'CB', -2, 9),
      player('away_rb', 'away', 'RB', 10, 9),
    ];
    const ball = createInitialBallState(ballX, -2, 'home_owner');
    const playerSpecs = actors.map((actor, index) => ({
      id: actor.id,
      label: actor.id,
      jerseyNumber: index + 1,
      team: actor.team,
      role: actor.role,
      startX: actor.x,
      startZ: actor.z,
      startHeadingDeg: 0,
    }));
    return new Map(
      computeTeamCooperationDirectives({
        actors,
        playerSpecs,
        ball,
        lastPasserId: null,
        timeSinceLastPassSec: 99,
      }).map((d) => [d.actorId, d])
    );
  };

  const left = solveAtBallX(-10);
  const right = solveAtBallX(10);

  const lbLeft = left.get('away_lb');
  const cbLeft = left.get('away_cb');
  const rbLeft = left.get('away_rb');
  const lbRight = right.get('away_lb');
  const cbRight = right.get('away_cb');
  const rbRight = right.get('away_rb');

  assert.ok(lbLeft && cbLeft && rbLeft && lbRight && cbRight && rbRight);

  // Defenders in the compact block stay on the same flat Z line
  assert.ok(Math.abs(lbLeft.targetZ - cbLeft.targetZ) < 0.05);
  assert.ok(Math.abs(rbLeft.targetZ - cbLeft.targetZ) < 0.05);
  assert.ok(Math.abs(lbRight.targetZ - rbRight.targetZ) < 0.05);

  // Entire unit slides right together when ball moves right, left together when ball moves left
  assert.ok(lbRight.targetX > lbLeft.targetX + 4.0);
  assert.ok(cbRight.targetX > cbLeft.targetX + 4.0);
  assert.ok(rbRight.targetX > rbLeft.targetX + 4.0);

  assert.equal(lbLeft.behaviorTag, 'compact-shift');
  assert.equal(rbRight.behaviorTag, 'compact-shift');
});



test('goalkeeper set position stays on the ball-to-goal angle bisector within the 1–3m set depth', () => {
  const home = computeGoalkeeperSetPosition({
    ballX: 7,
    ballZ: 18,
    goalLineZ: -29.2,
    attackDirection: 1,
    goalHalfWidthM: 3.2,
  });
  const away = computeGoalkeeperSetPosition({
    ballX: -7,
    ballZ: -18,
    goalLineZ: 29.2,
    attackDirection: -1,
    goalHalfWidthM: 3.2,
  });

  for (const [label, target] of [['home', home], ['away', away]] as const) {
    const actualDepth = Math.hypot(target.x, target.z - (label === 'home' ? -29.2 : 29.2));
    assert.ok(target.setDepthM >= 1 && target.setDepthM <= 3);
    assert.ok(Math.abs(actualDepth - target.setDepthM) < 0.001);
    assert.ok(Number.isFinite(target.x) && Number.isFinite(target.z));
  }
  assert.ok(home.x > 0 && away.x < 0, 'The keeper must mirror the ball-side angle for both teams');
});

test('team cooperation keeps a non-attacked goalkeeper within 3m of its goal centre', () => {
  const actors = [
    player('home_owner', 'home', 'CM', 4, -2, 1.5, true),
    player('away_keeper', 'away', 'GK', 0, 28),
    player('away_presser', 'away', 'CB', 2, 4),
    player('away_cover', 'away', 'CDM', -3, 5),
  ];
  const byId = new Map(solve(actors).map((directive) => [directive.actorId, directive]));
  const keeper = byId.get('away_keeper');
  assert.ok(keeper);
  const distanceFromGoal = Math.hypot(keeper.targetX, keeper.targetZ - 29.2);
  assert.ok(distanceFromGoal <= 3.001, `Expected goalkeeper depth <=3m, got ${distanceFromGoal.toFixed(2)}m`);
});
