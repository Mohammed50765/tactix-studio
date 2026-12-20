import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveShoulderDuelImpact, ShoulderDuelActorInput } from './defensiveMath';

function athlete(
  id: string,
  team: 'home' | 'away',
  overrides: Partial<ShoulderDuelActorInput> = {}
): ShoulderDuelActorInput {
  return {
    id,
    team,
    x: team === 'home' ? 0 : 0.8,
    z: team === 'home' ? 0 : 0.3,
    vx: 0,
    vz: team === 'home' ? 5 : 4.2,
    speedMps: team === 'home' ? 5 : 4.2,
    ...overrides,
  };
}

test('parallel shoulder duel selects the lower-momentum runner and caps its nudge', () => {
  const result = resolveShoulderDuelImpact(
    athlete('carrier', 'home'),
    athlete('defender', 'away')
  );

  assert.equal(result.contact, true);
  assert.equal(result.loserId, 'defender');
  assert.ok(result.displacementM > 0 && result.displacementM <= 0.14);
  assert.ok(result.stumbleDurationSec >= 0.4 && result.stumbleDurationSec <= 0.7);
  assert.ok(Math.abs(Math.hypot(result.nudgeX, result.nudgeZ) - 1) < 1e-6);
  assert.ok(Number.isFinite(result.intensity));
});

test('shielding brace can change a close shoulder duel momentum winner', () => {
  const result = resolveShoulderDuelImpact(
    athlete('carrier', 'home', { speedMps: 4.2, vz: 4.2, isShielding: true }),
    athlete('defender', 'away', { speedMps: 4.23, vz: 4.23 })
  );

  assert.equal(result.contact, true);
  assert.equal(result.loserId, 'defender');
  assert.ok(result.intensity >= 0.15);
});

test('shoulder duel rejects stationary, non-parallel, same-team, distant and invalid pairs', () => {
  const carrier = athlete('carrier', 'home');
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('slow', 'away', { vx: 0, vz: 0.5, speedMps: 0.5 })
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('crossing', 'away', { x: 0.8, z: 0.3, vx: 4.2, vz: 0, speedMps: 4.2 })
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('teammate', 'home')
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('distant', 'away', { x: 2, z: 0.3 })
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('invalid', 'away', { vx: Number.NaN })
  ).contact, false);
});

test('equal-momentum parallel contact does not assign an arbitrary loser', () => {
  const result = resolveShoulderDuelImpact(
    athlete('a', 'home', { vz: 4.2, speedMps: 4.2 }),
    athlete('b', 'away', { vz: 4.2, speedMps: 4.2 })
  );

  assert.equal(result.contact, true);
  assert.equal(result.loserId, null);
  assert.equal(result.displacementM, 0);
  assert.equal(result.stumbleDurationSec, 0);
});
