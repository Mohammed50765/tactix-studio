import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialBallState } from './ballPhysicsMath';
import { computeTeamCooperationDirectives, TeamCoopActorInput } from './teamCooperationMath';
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
