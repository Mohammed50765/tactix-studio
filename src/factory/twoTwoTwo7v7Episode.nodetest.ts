import assert from 'node:assert/strict';
import testCase from 'node:test';
import { TWO_TWO_TWO_7V7_PRESET } from './twoTwoTwo7v7Episode';

testCase('2-2-2 episode preserves exactly seven players per team in every scene', () => {
  assert.equal(TWO_TWO_TWO_7V7_PRESET.pitchFormat, '7v7');
  assert.equal(TWO_TWO_TWO_7V7_PRESET.scenes.length, 5);

  const expectedGold = new Set(['GK', 'LB', 'RB', 'LM', 'RM', 'CB', 'ST']);
  const expectedOpponents = new Set(['O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7']);

  for (const scene of TWO_TWO_TWO_7V7_PRESET.scenes) {
    const gold = scene.actorTracks.filter((track) => track.team === 'gold');
    const opponents = scene.actorTracks.filter((track) => track.team === 'opponent');
    assert.equal(gold.length, 7, `${scene.phaseLabelAr}: gold team count`);
    assert.equal(opponents.length, 7, `${scene.phaseLabelAr}: opponent team count`);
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

testCase('2-2-2 scene timing is continuous and totals 43 seconds', () => {
  const scenes = TWO_TWO_TWO_7V7_PRESET.scenes;
  assert.equal(scenes[0]?.startSec, 0);
  assert.equal(scenes[scenes.length - 1]?.endSec, 43);
  for (let index = 1; index < scenes.length; index += 1) {
    assert.equal(scenes[index]?.startSec, scenes[index - 1]?.endSec);
  }
});

testCase('midfield, forward-pair, and flank-cover movements express the intended coaching points', () => {
  const scenes = TWO_TWO_TWO_7V7_PRESET.scenes;
  const midfield = scenes[1]!;
  const attack = scenes[2]!;
  const flank = scenes[3]!;

  const track = (scene: (typeof scenes)[number], id: string) =>
    scene.actorTracks.find((item) => item.tokenId === id)!;

  assert.ok(track(midfield, 'LM').to.y > track(midfield, 'LM').from.y, 'near midfielder drops');
  assert.ok(track(midfield, 'RM').to.y < track(midfield, 'RM').from.y, 'far midfielder moves higher');
  assert.ok(track(attack, 'CB').to.y > track(attack, 'CB').from.y, 'one forward checks toward the ball');
  assert.ok(track(attack, 'ST').to.y < track(attack, 'ST').from.y, 'second forward runs beyond');
  assert.ok(track(flank, 'RB').to.x > track(flank, 'RB').from.x, 'defender steps out wide');
  assert.ok(track(flank, 'RM').to.y > track(flank, 'RM').from.y, 'nearest midfielder drops to cover');
});
