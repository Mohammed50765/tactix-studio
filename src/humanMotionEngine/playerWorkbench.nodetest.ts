import assert from 'node:assert/strict';
import test from 'node:test';
import { FOOTBALL_DRILLS, PLAYER_WORKBENCH_DRILLS } from './locomotionMath';

test('player workbench hides the internal audit drill but preserves useful football exercises', () => {
  const visibleIds = PLAYER_WORKBENCH_DRILLS.map((drill) => drill.id);

  assert.deepEqual(visibleIds, [
    'free-roam',
    'half-turn-receive',
    'sprint-cutback',
    'box-strike',
  ]);
  assert.ok(
    FOOTBALL_DRILLS.some((drill) => drill.id === 'audit-demo'),
    'the internal audit drill must remain available to automated validation'
  );
  assert.ok(
    !PLAYER_WORKBENCH_DRILLS.some((drill) => drill.id === 'audit-demo'),
    'the internal audit drill must not be exposed as a production exercise'
  );
});
