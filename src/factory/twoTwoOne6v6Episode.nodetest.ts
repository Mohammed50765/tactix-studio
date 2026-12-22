import assert from 'node:assert/strict';
import testCase from 'node:test';
import { TWO_TWO_ONE_6V6_PRESET } from './twoTwoOne6v6Episode';

testCase('2-2-1 episode preserves exactly six players per team in every scene', () => {
  assert.equal(TWO_TWO_ONE_6V6_PRESET.pitchFormat, '6v6');
  assert.equal(TWO_TWO_ONE_6V6_PRESET.scenes.length, 5);

  const expectedGold = new Set(['GK', 'LB', 'RB', 'LM', 'RM', 'ST']);
  const expectedOpponents = new Set(['O1', 'O2', 'O3', 'O4', 'O5', 'O6']);

  for (const scene of TWO_TWO_ONE_6V6_PRESET.scenes) {
    const gold = scene.actorTracks.filter((track) => track.team === 'gold');
    const opponents = scene.actorTracks.filter((track) => track.team === 'opponent');
    assert.equal(gold.length, 6, `${scene.phaseLabelAr}: gold team count`);
    assert.equal(opponents.length, 6, `${scene.phaseLabelAr}: opponent team count`);
    assert.deepEqual(new Set(gold.map((track) => track.tokenId)), expectedGold);
    assert.deepEqual(new Set(opponents.map((track) => track.tokenId)), expectedOpponents);
    for (const track of scene.actorTracks) {
      assert.ok(track.from.x >= 0.06 && track.from.x <= 0.94);
      assert.ok(track.from.y >= 0.06 && track.from.y <= 0.94);
      assert.ok(track.to.x >= 0.06 && track.to.x <= 0.94);
      assert.ok(track.to.y >= 0.06 && track.to.y <= 0.94);
    }
  }
});

testCase('2-2-1 episode has five continuous scenes totalling exactly 30 seconds', () => {
  const scenes = TWO_TWO_ONE_6V6_PRESET.scenes;
  assert.equal(scenes[0]?.startSec, 0);
  assert.equal(scenes[scenes.length - 1]?.endSec, 30);
  for (let index = 1; index < scenes.length; index += 1) {
    assert.equal(scenes[index]?.startSec, scenes[index - 1]?.endSec);
  }
});

testCase('midfield balance and defensive transition are represented by player movement', () => {
  const scenes = TWO_TWO_ONE_6V6_PRESET.scenes;
  const attack = scenes[2]!;
  const transition = scenes[3]!;
  const track = (scene: (typeof scenes)[number], id: string) =>
    scene.actorTracks.find((item) => item.tokenId === id)!;

  assert.ok(track(attack, 'LM').to.y < track(attack, 'LM').from.y, 'one midfielder advances');
  assert.ok(track(attack, 'RM').to.y > track(attack, 'RM').from.y, 'the other midfielder drops behind the ball');
  assert.ok(track(transition, 'LM').to.y > track(transition, 'LM').from.y, 'nearest midfielder presses the ball carrier');
  assert.ok(track(transition, 'RM').to.y > track(transition, 'RM').from.y, 'second midfielder protects the central lane');
  assert.ok(track(transition, 'LB').to.x > track(transition, 'LB').from.x, 'defenders narrow toward the middle');
  assert.ok(track(transition, 'RB').to.x < track(transition, 'RB').from.x, 'defenders narrow toward the middle');
});
