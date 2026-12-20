import assert from 'node:assert/strict';
import test from 'node:test';
import { POSITION_BACK_NUMBER_OPTIONS, assignPositionBackNumbers } from './backNumberManager';
import { buildFormationPlayers, MATCH_FORMAT_PRESETS } from './matchFormats';

test('every formation in 5v5, 6v6 and 7v7 assigns role-valid unique back numbers per team', () => {
  for (const format of ['5v5', '6v6', '7v7'] as const) {
    const preset = MATCH_FORMAT_PRESETS[format];
    for (const formationName of Object.keys(preset.formations)) {
      const roster = [
        ...buildFormationPlayers({ format, team: 'home', formationName, idPrefix: 'home' }),
        ...buildFormationPlayers({ format, team: 'away', formationName, idPrefix: 'away' }),
      ];
      const numbered = assignPositionBackNumbers(roster);

      for (const team of ['home', 'away'] as const) {
        const teamPlayers = numbered.filter((player) => player.team === team);
        const numbers = teamPlayers.map((player) => player.jerseyNumber);
        assert.equal(new Set(numbers).size, numbers.length, `${format} ${formationName} ${team} has duplicate shirt numbers`);
        for (const player of teamPlayers) {
          assert.ok(
            POSITION_BACK_NUMBER_OPTIONS[player.role].includes(player.jerseyNumber),
            `${format} ${formationName}: ${player.role} received #${player.jerseyNumber}`
          );
        }
      }
    }
  }
});

test('right and left backs keep their required fixed numbers #2 and #3', () => {
  const roster = buildFormationPlayers({
    format: '7v7',
    team: 'home',
    formationName: '2-3-1',
    idPrefix: 'home',
  });
  const numbered = assignPositionBackNumbers(roster);
  const rightBack = numbered.find((player) => player.role === 'RB');
  const leftBack = numbered.find((player) => player.role === 'LB');
  if (rightBack) assert.equal(rightBack.jerseyNumber, 2);
  if (leftBack) assert.equal(leftBack.jerseyNumber, 3);
  assert.deepEqual(POSITION_BACK_NUMBER_OPTIONS.RB, [2]);
  assert.deepEqual(POSITION_BACK_NUMBER_OPTIONS.LB, [3]);
});

test('same back number can be used by opponents but not twice by teammates', () => {
  const home = buildFormationPlayers({ format: '5v5', team: 'home', formationName: '2-2', idPrefix: 'home' });
  const away = buildFormationPlayers({ format: '5v5', team: 'away', formationName: '2-2', idPrefix: 'away' });
  const numbered = assignPositionBackNumbers([...home, ...away]);
  assert.equal(numbered.find((player) => player.team === 'home' && player.role === 'GK')?.jerseyNumber, 1);
  assert.equal(numbered.find((player) => player.team === 'away' && player.role === 'GK')?.jerseyNumber, 1);
});
