import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryFactoryStore } from './db';
import { buildFactoryTacticalSfxCues, buildPlayerBlueprintIdea } from './playerReelEngine';
import {
  filterPlayers,
  getPlayerById,
  getSamePositionPeers,
  WORLD_CLASS_PLAYERS_DB,
} from './playersDb';
import { evaluateFactoryReelFrame, TACTICAL_MOVES_LIBRARY } from './tacticalMoves';
import { DEFAULT_FACTORY_SETTINGS, FactoryBackupBundle, PlayerAssetRecord } from './types';

test('WORLD_CLASS_PLAYERS_DB contains exactly 36 unique position-locked stars with valid distribution and bilingual DNA', () => {
  assert.equal(WORLD_CLASS_PLAYERS_DB.length, 36);

  const ids = new Set<string>();
  const groupCounts: Record<string, number> = {};

  for (const p of WORLD_CLASS_PLAYERS_DB) {
    assert.ok(!ids.has(p.id), `Duplicate player id: ${p.id}`);
    ids.add(p.id);
    groupCounts[p.positionGroup] = (groupCounts[p.positionGroup] ?? 0) + 1;

    assert.ok(p.nameAr.trim().length > 1);
    assert.ok(p.nameEn.trim().length > 1);
    assert.ok(p.clubTagAr.trim().length > 1);
    assert.ok(p.clubTagEn.trim().length > 1);
    assert.ok(p.trackProfile, `Missing trackProfile for ${p.id}`);
    assert.ok(p.trackProfile.home.x >= 0.05 && p.trackProfile.home.x <= 0.95);
    assert.ok(p.trackProfile.home.y >= 0.05 && p.trackProfile.home.y <= 0.95);
    assert.ok(p.amateurMistake.ar.trim().length > 10);
    assert.ok(p.amateurMistake.en.trim().length > 10);
    assert.equal(p.microSkills.length, 3);
    for (const ms of p.microSkills) {
      assert.ok(ms.ar.trim().length > 8);
      assert.ok(ms.en.trim().length > 8);
      assert.ok(ms.shortAr.trim().length > 2);
      assert.ok(ms.shortEn.trim().length > 2);
    }
    assert.equal(p.moveSequence.length, 4);
    for (const moveId of p.moveSequence) {
      assert.ok(TACTICAL_MOVES_LIBRARY[moveId], `Invalid moveId ${moveId} for ${p.id}`);
    }
    assert.ok(p.smallSidedTip.ar.trim().length > 10);
    assert.ok(p.smallSidedTip.en.trim().length > 10);
    assert.ok(p.debateQuestion5050.ar.trim().length > 10);
    assert.ok(p.debateQuestion5050.en.trim().length > 10);
  }

  assert.equal(groupCounts.ST, 6);
  assert.equal(groupCounts.Winger, 6);
  assert.equal(groupCounts.CAM, 6);
  assert.equal(groupCounts.CM_CDM, 6);
  assert.equal(groupCounts.CB_FB, 8);
  assert.equal(groupCounts.GK, 4);
});

test('filterPlayers and getSamePositionPeers support AR/EN search and position grouping', () => {
  const wingers = filterPlayers('Winger', '');
  assert.equal(wingers.length, 6);

  const salahEn = filterPlayers('ALL', 'Salah');
  assert.ok(salahEn.some((p) => p.id === 'mohamed-salah'));

  const messiAr = filterPlayers('ALL', 'ميسي');
  assert.ok(messiAr.some((p) => p.id === 'lionel-messi'));

  const haaland = getPlayerById('erling-haaland')!;
  const peers = getSamePositionPeers(haaland);
  assert.equal(peers.length, 5);
  assert.ok(peers.every((p) => p.positionGroup === 'ST' && p.id !== haaland.id));
});

test('Position-locked Star Choreography strictly locks Messi to RW #10 (NEVER RB), Hakimi to RB #2, and Courtois to GK #1', () => {
  const messi = getPlayerById('lionel-messi')!;
  assert.equal(messi.positionCode, 'RW');
  assert.equal(messi.jerseyNumber, 10);
  assert.ok(messi.trackProfile.home.x > 0.70, 'Messi RW home must be on the right wing');

  const messiReel = buildPlayerBlueprintIdea({
    mode: 'play_like',
    player: messi,
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
  });

  // Verify every scene's actorTracks locks Messi strictly to RW, never RB
  for (const sc of messiReel.production!.scenes) {
    assert.ok(sc.actorTracks && sc.actorTracks.length >= 1);
    const starTrack = sc.actorTracks.find((tr) => tr.team === 'gold' && tr.spotlight);
    assert.ok(starTrack, `Scene ${sc.id} missing spotlighted Messi track`);
    assert.equal(starTrack.tokenId, 'RW');
    assert.notEqual(starTrack.tokenId, 'RB');
    assert.equal(starTrack.label, '10');
  }

  // Evaluate mid-weapon beat and verify Messi's spotlighted token stays on the right wing/half-space
  const midFrame = evaluateFactoryReelFrame({
    timeSec: 12.0,
    production: messiReel.production!,
    pitchFormat: '7v7',
    pitchTheme: 'tactical-turf',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const messiToken = midFrame.tokens.find((tk) => tk.team === 'gold' && tk.label === '10');
  assert.ok(messiToken, 'Messi #10 gold token must exist on pitch');
  assert.ok(messiToken.x > 0.55, `Messi RW expected on right flank/half-space (x > 0.55), got ${messiToken.x}`);
  assert.ok(messiToken.y < 0.55, `Messi RW expected in attacking half (y < 0.55), got ${messiToken.y}`);
  assert.ok(!messiToken.aboveLabel?.includes('RB'), 'Messi must NEVER be labeled RB');

  // Verify Hakimi stays RB #2 on right flank
  const hakimi = getPlayerById('achraf-hakimi')!;
  assert.equal(hakimi.positionCode, 'RB');
  assert.equal(hakimi.jerseyNumber, 2);
  const hakimiReel = buildPlayerBlueprintIdea({
    mode: 'play_like',
    player: hakimi,
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  const hakimiFrame = evaluateFactoryReelFrame({
    timeSec: 12.0,
    production: hakimiReel.production!,
    pitchFormat: '7v7',
    pitchTheme: 'tactical-turf',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const hakimiToken = hakimiFrame.tokens.find((tk) => tk.team === 'gold' && tk.label === '2');
  assert.ok(hakimiToken && hakimiToken.x > 0.65, `Hakimi RB expected on right flank, got ${hakimiToken?.x}`);

  // Verify Courtois stays GK #1 in goal zone
  const courtois = getPlayerById('thibaut-courtois')!;
  assert.equal(courtois.positionCode, 'GK');
  assert.equal(courtois.jerseyNumber, 1);
  const courtoisReel = buildPlayerBlueprintIdea({
    mode: 'play_like',
    player: courtois,
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  const courtoisFrame = evaluateFactoryReelFrame({
    timeSec: 12.0,
    production: courtoisReel.production!,
    pitchFormat: '7v7',
    pitchTheme: 'tactical-turf',
    tokenGeometry: 'cylinder',
    language: 'ar',
  });
  const courtoisToken = courtoisFrame.tokens.find((tk) => tk.team === 'gold' && tk.label === '1');
  assert.ok(courtoisToken && courtoisToken.y >= 0.72, `Courtois GK expected in goal zone (y >= 0.72), got ${courtoisToken?.y}`);
});

test('All 4 Star Reel Modes produce complete bilingual production packs and identical AR/EN 3D trajectories', () => {
  const salah = getPlayerById('mohamed-salah')!;
  const yamal = getPlayerById('lamine-yamal')!;

  const playLike = buildPlayerBlueprintIdea({
    mode: 'play_like',
    player: salah,
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  assert.ok(playLike.production?.playerOverlay);
  assert.equal(playLike.production.playerOverlay.mode, 'play_like');
  assert.equal(playLike.production.scenes.length, 5);
  assert.ok(playLike.production.en?.fullVoiceoverScript.includes('Salah'));

  const styleVs = buildPlayerBlueprintIdea({
    mode: 'style_vs_style',
    player: salah,
    comparePlayer: yamal,
    existingIdeas: [playLike],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  assert.equal(styleVs.production?.playerOverlay?.mode, 'style_vs_style');
  assert.equal(styleVs.production?.playerOverlay?.comparePlayerId, yamal.id);

  const smallSided = buildPlayerBlueprintIdea({
    mode: 'small_sided',
    player: salah,
    pitchFormat: '5v5',
    existingIdeas: [playLike, styleVs],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  assert.equal(smallSided.pitchFormat, '5v5');
  assert.equal(smallSided.production?.playerOverlay?.mode, 'small_sided');

  const microWeapon = buildPlayerBlueprintIdea({
    mode: 'micro_weapon',
    player: salah,
    existingIdeas: [playLike, styleVs, smallSided],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  assert.equal(microWeapon.production?.playerOverlay?.mode, 'micro_weapon');

  // Verify AR vs EN frames share identical 3D pitch actor/ball coordinates across all phases
  for (const t of [1.2, 5.5, 11.5, 18.0, 25.0]) {
    const fAr = evaluateFactoryReelFrame({
      timeSec: t,
      production: playLike.production!,
      pitchFormat: '7v7',
      pitchTheme: 'tactical-turf',
      tokenGeometry: 'cylinder',
      language: 'ar',
    });
    const fEn = evaluateFactoryReelFrame({
      timeSec: t,
      production: playLike.production!,
      pitchFormat: '7v7',
      pitchTheme: 'tactical-turf',
      tokenGeometry: 'cylinder',
      language: 'en',
    });

    assert.equal(fAr.textDirection, 'rtl');
    assert.equal(fEn.textDirection, 'ltr');
    assert.equal(fAr.cinematicBroadcastPolish, true);
    assert.equal(fAr.ball.x, fEn.ball.x);
    assert.equal(fAr.ball.y, fEn.ball.y);
    assert.equal(fAr.tokens.length, fEn.tokens.length);
    for (let i = 0; i < fAr.tokens.length; i++) {
      assert.equal(fAr.tokens[i]!.x, fEn.tokens[i]!.x);
      assert.equal(fAr.tokens[i]!.y, fEn.tokens[i]!.y);
    }
  }

  // Verify cinematic Player Card lifecycle: centered (0:01.2) -> corner badge (0:09.0) -> 3-bullet Save Card (0:25.0)
  const introFrame = evaluateFactoryReelFrame({
    timeSec: 1.2,
    production: playLike.production!,
    pitchFormat: '7v7',
    pitchTheme: 'tactical-turf',
    tokenGeometry: 'cylinder',
    language: 'en',
  });
  assert.equal(introFrame.playerCardOverlay?.morphT, 0);

  const badgeFrame = evaluateFactoryReelFrame({
    timeSec: 9.0,
    production: playLike.production!,
    pitchFormat: '7v7',
    pitchTheme: 'tactical-turf',
    tokenGeometry: 'cylinder',
    language: 'en',
  });
  assert.equal(badgeFrame.playerCardOverlay?.morphT, 1);

  const saveFrame = evaluateFactoryReelFrame({
    timeSec: 25.5,
    production: playLike.production!,
    pitchFormat: '7v7',
    pitchTheme: 'tactical-turf',
    tokenGeometry: 'cylinder',
    language: 'en',
  });
  assert.equal(saveFrame.saveCard?.placement, 'center-minimal');
  assert.equal(saveFrame.saveCard?.items.length, 3);
  assert.ok(saveFrame.debatePillText && saveFrame.debatePillText.length > 5);
});

test('buildFactoryTacticalSfxCues schedules lightweight procedural cues without music', () => {
  const kroos = getPlayerById('toni-kroos')!;
  const idea = buildPlayerBlueprintIdea({
    mode: 'play_like',
    player: kroos,
    existingIdeas: [],
    settings: DEFAULT_FACTORY_SETTINGS,
  });
  const cues = buildFactoryTacticalSfxCues(idea.production!);
  assert.ok(cues.length >= 6);
  assert.ok(cues.some((c) => c.type === 'cardPop'));
  assert.ok(cues.some((c) => c.type === 'warningPulse'));
  assert.ok(cues.some((c) => c.type === 'kickPass' || c.type === 'shotKick'));
});

test('MemoryFactoryStore persists playerAssets and includes them cleanly in JSON backup/restore (backward-compatible with v1)', async () => {
  const store = new MemoryFactoryStore();
  const sampleAsset: PlayerAssetRecord = {
    playerId: 'lionel-messi',
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    source: 'manual-upload',
    isCutout: true,
    width: 128,
    height: 128,
    updatedAt: Date.now(),
  };

  await store.putPlayerAsset(sampleAsset);
  const all = await store.getAllPlayerAssets();
  assert.equal(all.length, 1);
  assert.equal(all[0]!.playerId, 'lionel-messi');

  const bundle = await store.exportFullBundle();
  assert.equal(bundle.schemaVersion, 3);
  assert.equal(bundle.playerAssets?.length, 1);

  const restoredStore = new MemoryFactoryStore();
  const res = await restoredStore.importFullBundle(bundle, 'replace');
  assert.equal(res.importedPlayerAssets, 1);
  assert.equal((await restoredStore.getAllPlayerAssets()).length, 1);

  // Backward compatibility: importing a v1 backup without playerAssets succeeds cleanly
  const v1Bundle: FactoryBackupBundle = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'MAYDAN_FOOTBALL_REEL_ENGINE',
    ideas: [],
    performance: [],
    settings: DEFAULT_FACTORY_SETTINGS,
    checkpoint: null,
  };
  const v1Res = await restoredStore.importFullBundle(v1Bundle, 'merge');
  assert.equal(v1Res.importedPlayerAssets, 0);
});
