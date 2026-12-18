import assert from 'node:assert/strict';
import test from 'node:test';
import { BallInteractionEngine } from './ballInteractionEngine';

test('pending ball actions are indexed by actor, replaced atomically, and cleared on reset', () => {
  const engine = new BallInteractionEngine();

  const first = engine.queueContactAction({
    actorId: 'attacker_1',
    actionType: 'shoot',
    targetX: 0,
    targetZ: 20,
    contactNormalizedTime: 0.62,
    fallbackDurationSec: 1.1,
  });
  assert.strictEqual(engine.getPendingActionForActor('attacker_1'), first);
  assert.equal(engine.getPendingActionCount(), 1);

  const replacement = engine.queueContactAction({
    actorId: 'attacker_1',
    actionType: 'pass',
    targetX: 4,
    targetZ: 8,
    contactNormalizedTime: 0.48,
    fallbackDurationSec: 0.8,
  });
  assert.strictEqual(engine.getPendingActionForActor('attacker_1'), replacement);
  assert.notStrictEqual(engine.getPendingActionForActor('attacker_1'), first);
  assert.equal(engine.getPendingActionCount(), 1, 'replacement must not leave a stale action in the queue');

  const teammate = engine.queueContactAction({
    actorId: 'attacker_2',
    actionType: 'receive',
    contactNormalizedTime: 0.4,
    fallbackDurationSec: 0.5,
  });
  assert.strictEqual(engine.getPendingActionForActor('attacker_2'), teammate);
  assert.equal(engine.getPendingActionCount(), 2);

  engine.reset();
  assert.equal(engine.getPendingActionForActor('attacker_1'), null);
  assert.equal(engine.getPendingActionForActor('attacker_2'), null);
  assert.equal(engine.getPendingActionCount(), 0);
});
