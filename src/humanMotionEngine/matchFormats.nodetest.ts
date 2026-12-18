import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCustomMatchFormatScenario, buildFormationPlayers, MATCH_FORMAT_PRESETS } from './matchFormats';

test('7v7 2-2-2 formation builds two valid seven-player teams and a complete custom match', () => {
  const preset = MATCH_FORMAT_PRESETS['7v7'];
  assert.ok(preset.formations['2-2-2']);

  const home = buildFormationPlayers({
    format: '7v7',
    team: 'home',
    formationName: '2-2-2',
    idPrefix: 'home',
    ballOwnerSlotIndex: 1,
  });
  const away = buildFormationPlayers({
    format: '7v7',
    team: 'away',
    formationName: '2-2-2',
    idPrefix: 'away',
  });

  assert.equal(home.length, 7);
  assert.equal(away.length, 7);
  assert.deepEqual(home.map((player) => player.role), [
    'GK', 'CB', 'CB', 'CM', 'CM', 'ST', 'ST',
  ]);
  assert.equal(home.filter((player) => player.startsWithBall).length, 1);
  assert.ok(home.every((player) => player.team === 'home'));
  assert.ok(away.every((player) => player.team === 'away'));

  const match = buildCustomMatchFormatScenario({
    format: '7v7',
    homeFormation: '2-2-2',
    awayFormation: '2-2-2',
  });
  assert.equal(match.matchFormat, '7v7');
  assert.equal(match.homeFormation, '2-2-2');
  assert.equal(match.awayFormation, '2-2-2');
  assert.equal(match.players.length, 14);

  const actorIds = new Set(match.players.map((player) => player.id));
  assert.ok(match.events.every((event) => actorIds.has(event.actorId)));
});
