import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dices,
  Download,
  Film,
  ImagePlus,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  convertBlobToPlayerAsset,
  PlayerAutoFetchProgress,
  runAutoFetchPlayerImagesBatch,
} from '../playerImageCache';
import { buildPlayerBlueprintIdea } from '../playerReelEngine';
import {
  filterPlayers,
  getSamePositionPeers,
  PlayerPositionGroup,
  POSITION_FILTER_META,
  WORLD_CLASS_PLAYERS_DB,
  WorldClassPlayerDNA,
} from '../playersDb';
import {
  FactorySettings,
  IdeaRecord,
  PitchFormat,
  PlayerAssetRecord,
  PlayerReelMode,
  ReelLanguage,
} from '../types';
import { BilingualToggle } from './BilingualToggle';

interface PlayerBlueprintsViewProps {
  ideas: IdeaRecord[];
  settings: FactorySettings;
  reelLanguage: ReelLanguage;
  playerAssets: Record<string, PlayerAssetRecord>;
  onChangeReelLanguage: (lang: ReelLanguage) => void;
  onSavePlayerAsset: (asset: PlayerAssetRecord) => Promise<void>;
  onDeletePlayerAsset: (playerId: string) => Promise<void>;
  onGenerateStarReel: (idea: IdeaRecord, targetTab: 'renderer' | 'studio') => Promise<void>;
  onNotify: (message: string) => void;
}

const JerseyShieldFallback: React.FC<{
  jerseyNumber: number;
  positionCode: string;
  size?: 'sm' | 'lg';
}> = ({ jerseyNumber, positionCode, size = 'sm' }) => {
  const dim = size === 'lg' ? 'w-20 h-20' : 'w-14 h-14';
  const numCls = size === 'lg' ? 'text-2xl' : 'text-lg';
  const posCls = size === 'lg' ? 'text-[10px]' : 'text-[9px]';
  return (
    <div
      className={`${dim} relative flex flex-col items-center justify-center shrink-0 rounded-xl bg-gradient-to-b from-[#171D28] to-[#0B0E14] border border-[#D4AF37]/60 shadow-inner select-none`}
      aria-hidden="true"
    >
      <span className={`${numCls} font-black leading-none text-[#D4AF37] font-mono-tabular`}>
        {jerseyNumber}
      </span>
      <span className={`${posCls} font-extrabold tracking-wider text-[#CBD5E1] mt-1 uppercase`}>
        {positionCode}
      </span>
    </div>
  );
};

const PlayerPortraitBadge: React.FC<{
  player: WorldClassPlayerDNA;
  asset?: PlayerAssetRecord;
  size?: 'sm' | 'lg';
}> = ({ player, asset, size = 'sm' }) => {
  const dim = size === 'lg' ? 'w-20 h-20' : 'w-14 h-14';
  if (!asset || !asset.dataUrl.startsWith('data:image/')) {
    return (
      <JerseyShieldFallback
        jerseyNumber={player.jerseyNumber}
        positionCode={player.positionCode}
        size={size}
      />
    );
  }
  if (asset.isCutout) {
    return (
      <div
        className={`${dim} relative shrink-0 rounded-xl overflow-hidden flex items-end justify-center border border-[#D4AF37]/50 bg-[radial-gradient(circle_at_50%_40%,rgba(212,175,55,0.28),rgba(9,12,18,0.96)_72%)]`}
      >
        <img
          src={asset.dataUrl}
          alt={player.nameEn}
          className="w-full h-full object-contain drop-shadow-[0_0_8px_rgba(212,175,55,0.45)]"
        />
      </div>
    );
  }
  return (
    <div
      className={`${dim} relative shrink-0 rounded-full overflow-hidden border-2 border-[#D4AF37]/70 bg-[#0B0E14]`}
    >
      <img
        src={asset.dataUrl}
        alt={player.nameEn}
        className="w-full h-full object-cover object-top"
      />
    </div>
  );
};

export const PlayerBlueprintsView: React.FC<PlayerBlueprintsViewProps> = ({
  ideas,
  settings,
  reelLanguage,
  playerAssets,
  onChangeReelLanguage,
  onSavePlayerAsset,
  onDeletePlayerAsset,
  onGenerateStarReel,
  onNotify,
}) => {
  const isEn = reelLanguage === 'en';
  const [positionFilter, setPositionFilter] = useState<'ALL' | PlayerPositionGroup>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>(WORLD_CLASS_PLAYERS_DB[0]!.id);
  const [comparePlayerId, setComparePlayerId] = useState<string>('');
  const [smallSidedFormat, setSmallSidedFormat] = useState<PitchFormat>('6v6');
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);

  const [fetchProgress, setFetchProgress] = useState<PlayerAutoFetchProgress>({
    total: WORLD_CLASS_PLAYERS_DB.length,
    completed: 0,
    fetched: 0,
    skipped: 0,
    failed: 0,
    currentPlayerId: null,
    currentPlayerName: null,
    status: 'idle',
  });
  const fetchAbortRef = useRef<AbortController | null>(null);
  const assetsRef = useRef(playerAssets);
  assetsRef.current = playerAssets;

  const cachedCount = useMemo(
    () =>
      WORLD_CLASS_PLAYERS_DB.filter((p) =>
        playerAssets[p.id]?.dataUrl?.startsWith('data:image/')
      ).length,
    [playerAssets]
  );

  const filteredPlayers = useMemo(
    () => filterPlayers(positionFilter, searchQuery),
    [positionFilter, searchQuery]
  );

  const selectedPlayer = useMemo(
    () =>
      WORLD_CLASS_PLAYERS_DB.find((p) => p.id === selectedPlayerId) ??
      WORLD_CLASS_PLAYERS_DB[0]!,
    [selectedPlayerId]
  );

  const samePositionPeers = useMemo(
    () => getSamePositionPeers(selectedPlayer),
    [selectedPlayer]
  );

  useEffect(() => {
    if (!samePositionPeers.some((p) => p.id === comparePlayerId)) {
      setComparePlayerId(samePositionPeers[0]?.id ?? '');
    }
  }, [samePositionPeers, comparePlayerId]);

  // Abort background auto-fetch cleanly on unmount
  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, []);

  const handleStartOrResumeAutoFetch = useCallback(async () => {
    if (fetchProgress.status === 'running') return;
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    const result = await runAutoFetchPlayerImagesBatch({
      players: WORLD_CLASS_PLAYERS_DB,
      existingAssets: assetsRef.current,
      onAssetSaved: async (asset) => {
        await onSavePlayerAsset(asset);
      },
      onProgress: (p) => setFetchProgress(p),
      signal: controller.signal,
      delayMs: 300,
    });

    if (result.status === 'done') {
      onNotify(
        isEn
          ? `Image cache complete: ${result.fetched} fetched, ${result.skipped} already cached (${result.failed} using tactical shield).`
          : `اكتمل جلب صور النجوم: تم حفظ ${result.fetched} صورة جديدة و ${result.skipped} مخزّنة مسبقاً في IndexedDB.`
      );
    } else if (result.status === 'paused') {
      onNotify(
        isEn
          ? `Auto-fetch paused at ${result.completed}/${result.total}. Click Resume anytime.`
          : `تم إيقاف الجلب مؤقتاً عند ${result.completed}/${result.total} — يمكنك الاستكمال من نفس النقطة.`
      );
    }
  }, [fetchProgress.status, onSavePlayerAsset, onNotify, isEn]);

  const handleStopAutoFetch = useCallback(() => {
    fetchAbortRef.current?.abort();
  }, []);

  const handleManualFileUpload = useCallback(
    async (player: WorldClassPlayerDNA, file: File | undefined) => {
      if (!file) return;
      try {
        const asset = await convertBlobToPlayerAsset(
          player.id,
          file,
          'manual-upload',
          file.type.includes('png')
        );
        await onSavePlayerAsset(asset);
        onNotify(
          isEn
            ? `Saved local portrait for ${player.nameEn} (${asset.isCutout ? 'Cutout PNG' : 'Framed Portrait'}).`
            : `تم حفظ صورة ${player.nameAr} محلياً في IndexedDB (${asset.isCutout ? 'PNG شفاف' : 'بورتريه مؤطّر'}).`
        );
      } catch {
        onNotify(
          isEn
            ? 'Could not process this image file. Please try PNG, JPG, or WebP.'
            : 'تعذر معالجة الصورة. يرجى اختيار ملف PNG أو JPG سليم.'
        );
      }
    },
    [onSavePlayerAsset, onNotify, isEn]
  );

  // Direct Ctrl+V clipboard paste onto hovered or focused player card
  const handleCardPaste = useCallback(
    async (player: WorldClassPlayerDNA, e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const blob = item.getAsFile();
          if (blob) {
            try {
              const asset = await convertBlobToPlayerAsset(
                player.id,
                blob,
                'clipboard',
                blob.type.includes('png')
              );
              await onSavePlayerAsset(asset);
              onNotify(
                isEn
                  ? `Pasted image saved for ${player.nameEn}!`
                  : `تم لصق وحفظ صورة ${player.nameAr} فوراً!`
              );
            } catch {
              onNotify(isEn ? 'Failed to paste image.' : 'تعذر حفظ الصورة الملصقة.');
            }
          }
          break;
        }
      }
    },
    [onSavePlayerAsset, onNotify, isEn]
  );

  // Window-level Ctrl+V shortcut when hovering a player card
  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') return;
      const targetId = hoveredCardId ?? selectedPlayerId;
      const player = WORLD_CLASS_PLAYERS_DB.find((p) => p.id === targetId);
      if (!player || !e.clipboardData?.items) return;
      for (let i = 0; i < e.clipboardData.items.length; i++) {
        const item = e.clipboardData.items[i]!;
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const blob = item.getAsFile();
          if (blob) {
            void convertBlobToPlayerAsset(
              player.id,
              blob,
              'clipboard',
              blob.type.includes('png')
            )
              .then((asset) => onSavePlayerAsset(asset))
              .then(() =>
                onNotify(
                  isEn
                    ? `Clipboard portrait saved for ${player.nameEn}!`
                    : `تم لصق وحفظ صورة ${player.nameAr} من الحافظة فوراً!`
                )
              )
              .catch(() => {});
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [hoveredCardId, selectedPlayerId, onSavePlayerAsset, onNotify, isEn]);

  const handleStarRoulette = useCallback(() => {
    const pool = filteredPlayers.length > 1 ? filteredPlayers : WORLD_CLASS_PLAYERS_DB;
    const candidates = pool.filter((p) => p.id !== selectedPlayerId);
    const picked =
      candidates[Math.floor(Math.random() * Math.max(1, candidates.length))] ?? pool[0]!;
    setSelectedPlayerId(picked.id);
    onNotify(
      isEn
        ? `Star Roulette picked: ${picked.nameEn} (${picked.positionCode} · #${picked.jerseyNumber})`
        : `قرعة النجم اختارت: ${picked.nameAr} (${picked.positionCode} · #${picked.jerseyNumber})`
    );
  }, [filteredPlayers, selectedPlayerId, onNotify, isEn]);

  const handleLaunchMode = useCallback(
    async (
      mode: PlayerReelMode,
      targetTab: 'renderer' | 'studio',
      overridePlayer?: WorldClassPlayerDNA
    ) => {
      const star = overridePlayer ?? selectedPlayer;
      const peers = getSamePositionPeers(star);
      const compare =
        mode === 'style_vs_style'
          ? peers.find((p) => p.id === comparePlayerId) ?? peers[0]
          : null;

      const idea = buildPlayerBlueprintIdea({
        mode,
        player: star,
        comparePlayer: compare,
        pitchFormat: mode === 'small_sided' ? smallSidedFormat : '7v7',
        existingIdeas: ideas,
        settings,
      });

      await onGenerateStarReel(idea, targetTab);
    },
    [selectedPlayer, comparePlayerId, smallSidedFormat, ideas, settings, onGenerateStarReel]
  );

  const isRunningFetch = fetchProgress.status === 'running';
  const progressPct =
    fetchProgress.total > 0
      ? Math.round((fetchProgress.completed / fetchProgress.total) * 100)
      : Math.round((cachedCount / WORLD_CLASS_PLAYERS_DB.length) * 100);

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="space-y-5">
      {/* 1. Header Toolbar + 1-Click Auto-Fetch Image Manager */}
      <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-black text-[#F3F3EE] tracking-tight">
              {isEn ? 'Player Blueprints (Position-Locked)' : 'نجوم التكتيك (مقفلة بالمركز الحقيقي)'}
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-1">
              {isEn
                ? `${WORLD_CLASS_PLAYERS_DB.length} Position-Locked World-Class Stars · True Role 3D Tracks · ${cachedCount} / ${WORLD_CLASS_PLAYERS_DB.length} Portraits Cached`
                : `قاعدة ${WORLD_CLASS_PLAYERS_DB.length} نجم عالمي مقفلة بمركزهم الحقيقي · تحريك 3D مخصص لكل مركز · ${cachedCount} / ${WORLD_CLASS_PLAYERS_DB.length} صورة محفوظة`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <BilingualToggle value={reelLanguage} onChange={onChangeReelLanguage} />

            <button
              type="button"
              onClick={handleStarRoulette}
              data-testid="star-roulette-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171C24] hover:bg-[#1F2733] border border-[#2A3342] text-xs font-bold text-[#F3D878] transition-colors"
            >
              <Dices className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>{isEn ? 'Star Roulette' : 'قرعة نجم'}</span>
            </button>

            {isRunningFetch ? (
              <button
                type="button"
                onClick={handleStopAutoFetch}
                data-testid="stop-autofetch-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2B1215] hover:bg-[#3B181C] border border-[#EF4444]/60 text-xs font-extrabold text-[#FCA5A5] transition-colors"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>{isEn ? 'Stop Fetch' : 'إيقاف مؤقت'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartOrResumeAutoFetch()}
                data-testid="autofetch-players-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C39D2A] text-[#090B0E] text-xs font-extrabold transition-colors"
              >
                {fetchProgress.status === 'paused' ? (
                  <Play className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {fetchProgress.status === 'paused'
                    ? isEn
                      ? `Resume Fetch (${fetchProgress.completed}/${WORLD_CLASS_PLAYERS_DB.length})`
                      : `استكمال الجلب (${fetchProgress.completed}/${WORLD_CLASS_PLAYERS_DB.length})`
                    : isEn
                      ? `Auto-Fetch All ${WORLD_CLASS_PLAYERS_DB.length} Portraits`
                      : `جلب صور الـ ${WORLD_CLASS_PLAYERS_DB.length} نجم تلقائياً`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Live Auto-Fetch Progress Bar */}
        {(isRunningFetch || fetchProgress.status === 'paused' || fetchProgress.status === 'done') && (
          <div className="space-y-1.5 pt-2 border-t border-[#1D222B]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#CBD5E1]">
              <span className="font-bold">
                {isRunningFetch
                  ? isEn
                    ? `Fetching: ${fetchProgress.currentPlayerName ?? '...'} (TheSportsDB → Wikipedia → Local DataURL)`
                    : `جاري الجلب: ${fetchProgress.currentPlayerName ?? '...'} (TheSportsDB ← Wikipedia ← حفظ محلي)`
                  : fetchProgress.status === 'paused'
                    ? isEn
                      ? 'Paused — already fetched portraits are saved permanently in IndexedDB.'
                      : 'متوقف مؤقتاً — الصور المجلوبة محفوظة نهائياً في IndexedDB.'
                    : isEn
                      ? 'Batch fetch finished — all portraits are stored offline & included in JSON backup.'
                      : 'اكتمل الجلب — الصور محفوظة أوفلاين وتدخل تلقائياً في النسخة الاحتياطية JSON.'}
              </span>
              <span className="font-mono-tabular text-[#D4AF37] font-bold">
                {fetchProgress.completed} / {fetchProgress.total} · ✓ {fetchProgress.fetched} · ↷{' '}
                {fetchProgress.skipped}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#0A0D12] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#D4AF37] to-[#10B981] transition-all duration-200"
                style={{ width: `${Math.min(100, progressPct)}%` }}
              />
            </div>
          </div>
        )}

        {/* Instant Search + Position Filters */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 pt-1">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className={`w-4 h-4 text-[#6B7280] absolute top-1/2 -translate-y-1/2 ${
                isEn ? 'left-3' : 'right-3'
              }`}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="players-search-input"
              placeholder={
                isEn
                  ? `Search ${WORLD_CLASS_PLAYERS_DB.length} stars by Arabic/English name, position, or micro-skill...`
                  : `ابحث في الـ ${WORLD_CLASS_PLAYERS_DB.length} نجم بالاسم العربي أو الإنجليزي أو المركز أو المهارة...`
              }
              className={`w-full bg-[#0A0D12] border border-[#242C38] focus:border-[#D4AF37] rounded-lg py-2 text-xs text-[#F3F3EE] outline-none ${
                isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {POSITION_FILTER_META.map((pos) => {
              const active = positionFilter === pos.id;
              return (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => setPositionFilter(pos.id)}
                  data-testid={`pos-filter-${pos.id}`}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap border transition-colors ${
                    active
                      ? 'bg-[#D4AF37]/15 text-[#F3D878] border-[#D4AF37]/45'
                      : 'bg-[#0C0F14] text-[#9CA3AF] border-[#1F2631] hover:text-[#F3F3EE]'
                  }`}
                >
                  {isEn ? pos.labelEn : pos.labelAr}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Selected Star Blueprint Command Panel (3 One-Click Star Reel Modes) */}
      <section
        data-testid="selected-star-panel"
        className="bg-[#11151B] border border-[#D4AF37]/35 rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <PlayerPortraitBadge
              player={selectedPlayer}
              asset={playerAssets[selectedPlayer.id]}
              size="lg"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-[#F3F3EE]">
                  {isEn ? selectedPlayer.nameEn : selectedPlayer.nameAr}
                </h2>
                <span className="text-xs font-mono-tabular font-bold text-[#D4AF37]">
                  {selectedPlayer.positionCode} · #{selectedPlayer.jerseyNumber}
                </span>
                <span className="text-xs text-[#34D399] font-semibold">
                  {isEn ? selectedPlayer.clubTagEn : selectedPlayer.clubTagAr}
                </span>
                <span className="text-xs text-[#6B7280]">
                  {isEn ? selectedPlayer.nameAr : selectedPlayer.nameEn}
                </span>
              </div>

              <p className="text-xs text-[#FCA5A5]">
                <span className="font-extrabold text-[#EF4444]">
                  {isEn ? 'Amateur Mistake: ' : 'خطأ الهواة: '}
                </span>
                {isEn ? selectedPlayer.amateurMistake.en : selectedPlayer.amateurMistake.ar}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                {selectedPlayer.microSkills.map((ms, idx) => (
                  <div
                    key={idx}
                    className="text-[11px] leading-relaxed bg-[#0B0E14] border border-[#1E2530] rounded-lg px-2.5 py-2"
                  >
                    <span className="font-extrabold text-[#D4AF37]">{idx + 1}. </span>
                    <span className="text-[#E5E7EB] font-semibold">
                      {isEn ? ms.shortEn : ms.shortAr}
                    </span>
                    <p className="text-[#9CA3AF] mt-0.5">{isEn ? ms.en : ms.ar}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 3 One-Click Star Reel Generators */}
          <div className="lg:w-[340px] shrink-0 space-y-2.5 border-t lg:border-t-0 lg:border-s border-[#1E242E] pt-3 lg:pt-0 lg:ps-4">
            {/* Mode 1: Play Like [Star] */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleLaunchMode('play_like', 'renderer')}
                data-testid="mode-play-like-btn"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C39D2A] text-[#090B0E] text-xs font-extrabold transition-colors"
              >
                <Film className="w-3.5 h-3.5" />
                <span className="truncate">
                  {isEn
                    ? `Play Like ${selectedPlayer.nameEn}`
                    : `العب مثل ${selectedPlayer.nameAr}`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleLaunchMode('play_like', 'studio')}
                className="px-2.5 py-2 rounded-lg bg-[#171C24] hover:bg-[#202734] border border-[#28303E] text-[11px] font-bold text-[#E5E7EB] whitespace-nowrap"
              >
                {isEn ? 'Studio' : 'استوديو'}
              </button>
            </div>

            {/* Mode 2: Style vs Style */}
            <div className="flex items-center gap-1.5">
              <select
                value={comparePlayerId}
                onChange={(e) => setComparePlayerId(e.target.value)}
                aria-label={isEn ? 'Compare against player' : 'اختر نجم المقارنة'}
                className="flex-1 min-w-0 bg-[#0A0D12] border border-[#242C38] rounded-lg px-2 py-1.5 text-[11px] text-[#F3F3EE]"
              >
                {samePositionPeers.map((peer) => (
                  <option key={peer.id} value={peer.id}>
                    {isEn
                      ? `vs ${peer.nameEn} (#${peer.jerseyNumber})`
                      : `ضد ${peer.nameAr} (#${peer.jerseyNumber})`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!comparePlayerId}
                onClick={() => void handleLaunchMode('style_vs_style', 'renderer')}
                data-testid="mode-style-vs-btn"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1A2431] hover:bg-[#233244] border border-[#31455E] text-[11px] font-bold text-[#F3D878] whitespace-nowrap disabled:opacity-50"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>{isEn ? 'Style vs Style' : 'مقارنة أسلوبين'}</span>
              </button>
            </div>

            {/* Mode 3: Small-Sided (5v5 / 6v6 / 7v7) */}
            <div className="flex items-center gap-1.5">
              <select
                value={smallSidedFormat}
                onChange={(e) => setSmallSidedFormat(e.target.value as PitchFormat)}
                aria-label={isEn ? 'Small-sided format' : 'نظام ملعب الحجز'}
                className="w-24 bg-[#0A0D12] border border-[#242C38] rounded-lg px-2 py-1.5 text-[11px] font-mono-tabular text-[#F3F3EE]"
              >
                <option value="5v5">5v5</option>
                <option value="6v6">6v6</option>
                <option value="7v7">7v7</option>
              </select>
              <button
                type="button"
                onClick={() => void handleLaunchMode('small_sided', 'renderer')}
                data-testid="mode-small-sided-btn"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0F3622] hover:bg-[#14472D] border border-[#1E6B43] text-[11px] font-bold text-[#4ADE80] whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isEn ? `Apply in ${smallSidedFormat}` : `طبّقها بالحجز (${smallSidedFormat})`}</span>
              </button>
            </div>

            {/* Mode 4: Focused Micro-Weapon (24s, hairline broadcast bar) */}
            <button
              type="button"
              onClick={() => void handleLaunchMode('micro_weapon', 'renderer')}
              data-testid="mode-micro-weapon-btn"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#12161D] hover:bg-[#19202B] border border-[#F5C518]/45 text-[11px] font-extrabold text-[#F5C518] transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                {isEn
                  ? `1-Weapon Micro-Reel (26s Clean Intro)`
                  : `سلاح تكتيكي سريع (26ث · مقدمة نظيفة)`}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Position-Locked World-Class Players Grid */}
      <section aria-label={isEn ? '36 World-Class Players' : 'قائمة الـ 36 نجم عالمي'}>
        <div className="flex items-center justify-between text-xs text-[#9CA3AF] mb-3 px-0.5">
          <span>
            {isEn
              ? `Showing ${filteredPlayers.length} of ${WORLD_CLASS_PLAYERS_DB.length} stars · Hover any card & press Ctrl+V to paste a PNG`
              : `عرض ${filteredPlayers.length} من أصل ${WORLD_CLASS_PLAYERS_DB.length} نجم · مرّر على أي بطاقة واضغط Ctrl+V للصق صورة PNG`}
          </span>
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPositionFilter('ALL');
              }}
              className="inline-flex items-center gap-1 text-[#D4AF37] hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              {isEn ? 'Reset' : 'إعادة ضبط'}
            </button>
          )}
        </div>

        <div
          data-testid="players-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5"
        >
          {filteredPlayers.map((player) => {
            const isSelected = player.id === selectedPlayer.id;
            const asset = playerAssets[player.id];
            return (
              <article
                key={player.id}
                tabIndex={0}
                onMouseEnter={() => setHoveredCardId(player.id)}
                onMouseLeave={() =>
                  setHoveredCardId((curr) => (curr === player.id ? null : curr))
                }
                onPaste={(e) => void handleCardPaste(player, e)}
                onClick={() => setSelectedPlayerId(player.id)}
                data-testid={`player-card-${player.id}`}
                className={`rounded-xl p-3.5 bg-[#11151B] border transition-colors cursor-pointer flex flex-col justify-between gap-3 outline-none focus-visible:ring-1 focus-visible:ring-[#D4AF37] ${
                  isSelected
                    ? 'border-[#D4AF37]/70 bg-[#141922]'
                    : 'border-[#1E242E] hover:border-[#2E3848]'
                }`}
              >
                <div className="space-y-2.5">
                  {/* Top Row: Framed Portrait / Jersey + Name & Unboxed Metadata */}
                  <div className="flex items-center gap-3">
                    <PlayerPortraitBadge player={player} asset={asset} size="sm" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-extrabold text-[#F3F3EE] truncate">
                        {isEn ? player.nameEn : player.nameAr}
                      </h3>
                      <p className="text-[11px] text-[#9CA3AF] truncate">
                        {isEn ? player.nameAr : player.nameEn}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[#D4AF37] mt-0.5 truncate">
                        {player.positionCode} · #{player.jerseyNumber} ·{' '}
                        <span className="text-[#94A3B8] font-sans">
                          {isEn ? player.clubTagEn : player.clubTagAr}
                        </span>
                        {asset ? (
                          <span className="text-[#34D399]">
                            {' '}
                            · {asset.isCutout ? 'PNG' : '✓'}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  {/* Concise Tactical DNA Preview */}
                  <div className="space-y-1 text-[11px] leading-snug">
                    <p className="text-[#F87171] line-clamp-1">
                      ✕{' '}
                      {(isEn
                        ? player.amateurMistake.shortCalloutEn
                        : player.amateurMistake.shortCalloutAr
                      ).replace(/\s*❌\s*$/u, '')}
                    </p>
                    <p className="text-[#CBD5E1] line-clamp-2">
                      ✓ {isEn ? player.microSkills[0].shortEn : player.microSkills[0].shortAr} ·{' '}
                      {isEn ? player.microSkills[2].shortEn : player.microSkills[2].shortAr}
                    </p>
                  </div>
                </div>

                {/* Card Action Bar: 1-Click Reel + 1-Second Manual PNG Override */}
                <div
                  className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#1C222C]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void handleLaunchMode('play_like', 'renderer', player)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[11px] font-extrabold text-[#F3D878] transition-colors"
                  >
                    <Film className="w-3 h-3" />
                    <span>{isEn ? '3D Reel' : 'توليد ريل'}</span>
                  </button>

                  <label
                    title={
                      isEn
                        ? 'Upload custom PNG/JPG (or press Ctrl+V while hovering)'
                        : 'رفع صورة PNG مخصصة (أو لصق مباشر بـ Ctrl+V)'
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0D1016] hover:bg-[#191F29] border border-[#252D3B] text-[11px] font-bold text-[#CBD5E1] cursor-pointer whitespace-nowrap"
                  >
                    <ImagePlus className="w-3 h-3 text-[#D4AF37]" />
                    <span>{isEn ? 'Upload PNG' : 'رفع PNG'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        void handleManualFileUpload(player, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>

                  {asset && (
                    <button
                      type="button"
                      aria-label={isEn ? 'Clear cached portrait' : 'حذف الصورة المخزنة'}
                      onClick={() => void onDeletePlayerAsset(player.id)}
                      className="p-1.5 rounded-lg bg-[#0D1016] hover:bg-[#2B1215] border border-[#252D3B] text-[#9CA3AF] hover:text-[#FCA5A5]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
