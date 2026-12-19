import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Dices,
  Globe,
  Lock,
  Maximize2,
  Play,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GAMES_CATALOG,
  GameCategory,
  GameId,
  GameModeId,
  HubStats,
  PLAYER_SLOTS,
  PartyGame,
  PlayerCount,
} from '../data/games';
import { GameIcon } from './GameIcons';
import { PartyBoxAppIcon } from './PartyBoxLogo';
import { CornerControlsDeck } from './CornerControlsDeck';
import { PlayerAvatarDock } from './PlayerAvatarDock';
import { soundEngine } from '../utils/sound';
import { adController, useAdBannerState } from '../services/ads';
import { useOnlineRoomState } from '../services/multiplayer';

interface GameLobbyScreenProps {
  selectedMode: GameModeId;
  selectedPlayers: PlayerCount;
  soundEnabled: boolean;
  stats: HubStats;
  onBackToPlayers: () => void;
  onToggleSound: () => void;
  onOpenStats: () => void;
  onLaunchGame: (id: GameId) => void;
  onStartPartyRun: () => void;
  onInspectGame: (id: GameId) => void;
  onToggleBookmark: (id: GameId) => void;
  onResetLobbyScores: () => void;
}

const CATEGORIES: GameCategory[] = ['All', 'Arena', 'Action', 'Sports', 'Puzzle'];

function getModeLabel(mode: GameModeId, players: PlayerCount): string {
  switch (mode) {
    case '1p':
      return '1P vs AI';
    case '2v2':
      return '2 vs 2 Teams';
    case 'party':
      return 'Party Mode';
    default:
      return `${players}P Local`;
  }
}

function getCardPlayerBadge(
  game: PartyGame,
  selectedMode: GameModeId,
  selectedPlayers: PlayerCount
): string {
  if (game.supportedPlayerCounts) {
    return game.supportedPlayerCounts.map((count) => `${count}P`).join(' / ');
  }
  if (game.maxPlayers <= 2) {
    if (selectedMode === '2v2') return '2P Duel';
    if (selectedPlayers > 2) return '1–2P Duel';
    return '1–2P';
  }
  return `${game.minPlayers}–${game.maxPlayers}P`;
}

export const GameLobbyScreen: React.FC<GameLobbyScreenProps> = ({
  selectedMode,
  selectedPlayers,
  soundEnabled,
  stats,
  onBackToPlayers,
  onToggleSound,
  onOpenStats,
  onLaunchGame,
  onStartPartyRun,
  onInspectGame,
  onToggleBookmark,
  onResetLobbyScores,
}) => {
  const [category, setCategory] = useState<GameCategory>('All');
  const [comingSoonToast, setComingSoonToast] = useState<PartyGame | null>(null);
  const [cornerTestOpen, setCornerTestOpen] = useState(false);
  const [rouletteActiveId, setRouletteActiveId] = useState<GameId | null>(null);
  const [isRolling, setIsRolling] = useState(false);
  const timersRef = useRef<number[]>([]);
  const toastTimerRef = useRef<number | null>(null);
  const bannerState = useAdBannerState();
  const onlineRoom = useOnlineRoomState();
  const topBannerClearance =
    bannerState.visible && bannerState.screen === 'LOBBY' && bannerState.position === 'top'
      ? bannerState.heightPx
      : 0;

  useEffect(() => {
    adController.setBannerPlacement('LOBBY', !cornerTestOpen);
  }, [cornerTestOpen]);

  const activeSlots = PLAYER_SLOTS.slice(0, selectedPlayers);
  const totalWins = Object.values(stats.wins).reduce((sum, v) => sum + v, 0);

  const visibleGames = useMemo(() => {
    return GAMES_CATALOG.filter((game) => {
      const categoryMatches = category === 'All' || game.category === category;
      const playerCountMatches = game.supportedPlayerCounts
        ? game.supportedPlayerCounts.includes(selectedPlayers)
        : selectedPlayers >= game.minPlayers && selectedPlayers <= game.maxPlayers;
      return categoryMatches && playerCountMatches;
    });
  }, [category, selectedPlayers]);

  const totalPlayableCount = useMemo(
    () =>
      GAMES_CATALOG.filter(
        (game) =>
          game.status === 'playable' &&
          (game.supportedPlayerCounts
            ? game.supportedPlayerCounts.includes(selectedPlayers)
            : selectedPlayers >= game.minPlayers && selectedPlayers <= game.maxPlayers)
      ).length,
    [selectedPlayers]
  );
  const playableCount = useMemo(
    () => visibleGames.filter((g) => g.status === 'playable').length,
    [visibleGames]
  );
  const upcomingCount = visibleGames.length - playableCount;

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showComingSoonToast = (game: PartyGame) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setComingSoonToast(game);
    toastTimerRef.current = window.setTimeout(() => {
      setComingSoonToast(null);
      toastTimerRef.current = null;
    }, 3000);
  };

  const handleCardClick = (game: PartyGame) => {
    if (isRolling || (onlineRoom.active && !onlineRoom.isHost)) return;
    if (game.status === 'playable') {
      onLaunchGame(game.id);
      return;
    }
    onInspectGame(game.id);
    showComingSoonToast(game);
  };

  const handleSurprisePick = () => {
    if (isRolling || visibleGames.length === 0 || (onlineRoom.active && !onlineRoom.isHost)) return;

    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setIsRolling(true);
    setComingSoonToast(null);

    const playablePool = visibleGames.filter((g) => g.status === 'playable');
    const targetPool =
      playablePool.length > 0
        ? playablePool
        : GAMES_CATALOG.filter((g) => g.status === 'playable');
    const chosen = targetPool[Math.floor(Math.random() * targetPool.length)];
    const spinPool = playablePool.length > 1 ? playablePool : visibleGames;
    const totalSteps = 8;

    for (let step = 0; step < totalSteps; step++) {
      const delay = step * 90;
      const timerId = window.setTimeout(() => {
        const isLast = step === totalSteps - 1;
        const pick = isLast
          ? chosen
          : spinPool[(step * 3 + Math.floor(Math.random() * spinPool.length)) % spinPool.length];

        setRouletteActiveId(pick.id);

        if (isLast) {
          soundEngine.playSurpriseWin();
          const launchTimer = window.setTimeout(() => {
            setIsRolling(false);
            setRouletteActiveId(null);
            onLaunchGame(chosen.id);
          }, 340);
          timersRef.current.push(launchTimer);
        } else {
          soundEngine.playRouletteTick(step);
        }
      }, delay);
      timersRef.current.push(timerId);
    }
  };

  const modeBadgeLabel = getModeLabel(selectedMode, selectedPlayers);

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden text-slate-100">
      {/* Compact Pinned Metallic Header */}
      <header
        style={{ paddingTop: `calc(${topBannerClearance}px + max(12px, var(--safe-area-inset-top, env(safe-area-inset-top, 0px))))` }}
        className="relative z-20 shrink-0 border-b border-amber-200/15 bg-[#190B2A]/82 shadow-[0_10px_30px_rgba(8,2,18,0.58)] backdrop-blur-md"
      >
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 sm:gap-3 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToPlayers}
              className="btn-crystal-glass inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold text-slate-100 transition-colors hover:border-amber-400/70 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>{onlineRoom.active ? 'Leave' : 'Modes'}</span>
            </button>

            <div className="hidden md:flex items-center gap-2 pl-2">
              <PartyBoxAppIcon size={36} />
              <span className="title-gold-chrome font-display text-base font-extrabold tracking-tight whitespace-nowrap shrink-0">
                Party Box 1-4
              </span>
            </div>
          </div>

          {/* Active Mode & Player Roster */}
          <div className="flex items-center gap-2 overflow-hidden">
            {onlineRoom.active ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-cyan-200 whitespace-nowrap font-mono tabular-nums">
                <Globe className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                <span>{onlineRoom.roomCode}</span>
                <span className="hidden sm:inline text-slate-300">· P{onlineRoom.localSlotId}</span>
              </span>
            ) : (
              <span className="hidden sm:inline text-xs font-extrabold tracking-wide text-amber-200 whitespace-nowrap">
                {modeBadgeLabel}
              </span>
            )}
            {selectedMode === '2v2' ? (
              <div className="flex items-center gap-1">
                {[PLAYER_SLOTS[0], PLAYER_SLOTS[2]].map((slot) => (
                  <span
                    key={slot.id}
                    className={`player-badge-round p${slot.id} flex h-7 w-7 items-center justify-center font-display text-[11px] font-extrabold`}
                    style={{
                      color: slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {slot.label}
                  </span>
                ))}
                <span className="px-0.5 font-display text-[10px] font-extrabold text-sky-300">
                  vs
                </span>
                {[PLAYER_SLOTS[1], PLAYER_SLOTS[3]].map((slot) => (
                  <span
                    key={slot.id}
                    className={`player-badge-round p${slot.id} flex h-7 w-7 items-center justify-center font-display text-[11px] font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : '#FFFFFF',
                    }}
                  >
                    {slot.label}
                  </span>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1">
                {activeSlots.map((slot) => (
                  <span
                    key={slot.id}
                    title={`${slot.label} (${slot.colorName} · ${slot.touchZone})`}
                    className={`player-badge-round p${slot.id} flex h-7 w-7 items-center justify-center font-display text-[11px] font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {slot.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              className="btn-crystal-glass inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/70 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenStats}
              aria-label="Open trophies and stats"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-400/45 bg-gradient-to-b from-amber-500/20 to-amber-600/10 px-3 py-2 text-xs sm:text-sm font-bold text-amber-200 shadow-[inset_0_1px_0_rgba(254,240,138,0.22)] transition-colors hover:border-amber-300 hover:bg-amber-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span className="font-mono tabular-nums">{totalWins}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Game Lobby Content */}
      <main className="arcade-scroll w-full flex-1 overflow-y-auto">
        <div className="animate-screen-enter mx-auto w-full max-w-5xl px-3 pt-5 sm:px-6 sm:pt-7 pb-40 sm:pb-44">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <h1 className="title-gold-chrome font-display text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-balance">
                Game Lobby
              </h1>
              <p className="mt-1 text-xs sm:text-sm font-medium text-slate-300 leading-relaxed">
                {onlineRoom.active
                  ? `Online Room ${onlineRoom.roomCode} (${onlineRoom.isHost ? 'Host' : `Player ${onlineRoom.localSlotId}`}) · ${onlineRoom.players.filter((p) => p.connected).length}/${onlineRoom.maxPlayers} Connected · ${onlineRoom.isHost ? `Choose from ${totalPlayableCount} games` : 'Waiting for the Host to choose a game'}`
                  : selectedMode === '2v2'
                    ? `Team Clash active (P1+P3 vs P2+P4) · ${totalPlayableCount} playable games ready!`
                    : selectedMode === 'party'
                      ? `Party Mode ready · Pick any of ${totalPlayableCount} playable games or launch a 4-round cup!`
                      : `${totalPlayableCount} playable games unlocked for ${modeBadgeLabel} · Tap any card to launch!`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {selectedMode === 'party' && (
                <button
                  type="button"
                  onClick={onStartPartyRun}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-purple-300/40 bg-gradient-to-r from-[#7C3AED] to-[#DB2777] px-4 py-2 font-display text-xs sm:text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(124,58,237,0.42)] transition-transform hover:scale-[1.03] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Start 4-Round Party</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSurprisePick}
                disabled={isRolling || (onlineRoom.active && !onlineRoom.isHost)}
                className="btn-play-metallic inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 font-display text-xs sm:text-sm font-extrabold transition-all duration-150 hover:scale-[1.03] hover:brightness-105 active:scale-[0.98] disabled:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Dices
                  className={`h-4 w-4 ${isRolling ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isRolling ? 'Picking...' : 'Surprise Pick'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCornerTestOpen(true)}
                className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-100 transition-colors hover:border-amber-400/70 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Maximize2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <span className="hidden sm:inline">Corner Controls</span>
                <span className="sm:hidden">Pads</span>
              </button>
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Filter games by category"
              className="flex flex-wrap items-center gap-1 rounded-xl border border-amber-200/18 bg-[#1A0D2E]/92 p-1 shadow-[inset_0_2px_8px_rgba(0,0,0,0.45)]"
            >
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setCategory(cat)}
                    className={`min-h-[38px] rounded-lg px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400 ${
                      active
                        ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-500 text-[#140E04] font-extrabold shadow-[0_2px_10px_rgba(245,158,11,0.35)]'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="text-xs sm:text-sm font-bold text-slate-300 tabular-nums whitespace-nowrap">
              {upcomingCount > 0
                ? `${playableCount} Playable · ${upcomingCount} Coming Soon`
                : `${playableCount} Playable Games Unlocked`}
            </div>
          </div>

          {/* Strict 2-Column Side-by-Side Game Grid */}
          <section
            aria-label="Party games 2-column grid"
            className="mt-5 grid grid-cols-2 gap-3 sm:gap-5"
          >
            {visibleGames.map((game) => {
              const isHighlighted = rouletteActiveId === game.id;
              const isPlayable = game.status === 'playable';
              const playerLabel = getCardPlayerBadge(game, selectedMode, selectedPlayers);

              return (
                <button
                  key={game.id}
                  type="button"
                  onClick={() => handleCardClick(game)}
                  disabled={isRolling || (onlineRoom.active && !onlineRoom.isHost && isPlayable)}
                  style={{
                    borderColor: isHighlighted
                      ? '#FACC15'
                      : isPlayable
                        ? `${game.accentHex}CC`
                        : 'rgba(255, 255, 255, 0.16)',
                    boxShadow: isHighlighted
                      ? '0 0 0 3px #FACC15, 0 18px 42px rgba(250, 204, 21, 0.4)'
                      : isPlayable
                        ? `0 14px 32px rgba(4, 6, 14, 0.72), 0 0 20px ${game.accentHex}24, inset 0 1px 0 rgba(255,255,255,0.22)`
                        : '0 10px 24px rgba(4, 6, 14, 0.55)',
                  }}
                  className={`lobby-card-shell group relative flex flex-col overflow-hidden rounded-2xl border-2 text-left transition-transform duration-150 hover:-translate-y-1 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 ${
                    isHighlighted ? '-translate-y-1 scale-[1.02]' : ''
                  }`}
                >
                  {/* Custom 4A+ SVG Artwork Banner */}
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#140A24]">
                    <GameIcon
                      id={game.id}
                      className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05] ${
                        !isPlayable ? 'opacity-80 saturate-[0.85]' : ''
                      }`}
                    />

                    {/* Subtle Crystal Glass Specular & Metallic Edge */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/15 via-transparent to-black/32"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/45 to-transparent"
                    />

                    {/* Metallic Accent Divider Rim */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
                      style={{
                        background: `linear-gradient(90deg, ${game.accentHex}66 0%, #FFFFFFCC 30%, ${game.accentHex} 55%, #FFFFFFAA 80%, ${game.accentHex}66 100%)`,
                      }}
                    />
                  </div>

                  {/* Dark Obsidian-Metallic Title Plate */}
                  <div className="relative flex flex-1 flex-col justify-between gap-2.5 px-2.5 py-2.5 sm:px-4 sm:py-3.5">
                    {/* Top Metallic Bevel Hairline */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/20 to-transparent"
                    />

                    <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                      <h2 className="font-display text-[13px] min-[390px]:text-sm sm:text-lg md:text-xl font-extrabold leading-snug text-white transition-colors group-hover:text-amber-200 drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]">
                        {game.title}
                      </h2>
                      <span
                        className="shrink-0 whitespace-nowrap font-mono text-[10px] sm:text-xs font-extrabold tracking-tight tabular-nums text-amber-200/95 pt-0.5"
                      >
                        {playerLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                      {isPlayable ? (
                        <span className="btn-play-metallic inline-flex items-center gap-1 rounded-lg px-2.5 sm:px-3.5 py-1 font-display text-[10px] sm:text-xs whitespace-nowrap shrink-0 group-hover:brightness-105">
                          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                          <span>PLAY NOW</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-950/60 px-2.5 py-1 text-[10px] sm:text-xs font-extrabold text-amber-200 whitespace-nowrap shrink-0">
                          <Lock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                          <span>Soon</span>
                        </span>
                      )}

                      <span
                        className="whitespace-nowrap shrink-0 text-[10px] sm:text-xs font-extrabold uppercase tracking-wider"
                        style={{ color: game.accentHex }}
                      >
                        {game.category}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Bottom Banner Card Spanning 2 Columns — Cleared Cleanly Above Player Dock */}
            <div className="col-span-2 mt-3 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border-2 border-amber-400/55 bg-gradient-to-r from-[#2A1140] via-[#32123A] to-[#3B1D14] px-5 py-5 shadow-[0_18px_40px_rgba(8,2,18,0.78),inset_0_1px_0_rgba(255,255,255,0.26)]">
              <div className="flex items-center gap-3.5 text-center sm:text-left">
                <div className="hidden sm:flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-300/45 bg-gradient-to-br from-amber-400/30 to-orange-500/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
                  <Sparkles className="h-6 w-6 text-amber-300" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="title-gold-chrome font-display text-lg sm:text-xl font-extrabold text-balance">
                    {upcomingCount > 0
                      ? 'More New Games Coming Soon!'
                      : `All ${totalPlayableCount} Party Battles Unlocked — Shuffle & Play!`}
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm font-medium text-slate-300">
                    {upcomingCount > 0
                      ? `${upcomingCount} more party battles are in the forge — tap any locked card to bookmark it for launch.`
                      : `Every arcade showdown is ready for ${modeBadgeLabel} — spin the wheel to launch an instant battle!`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSurprisePick}
                disabled={isRolling}
                className="btn-play-metallic inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2 font-display text-xs sm:text-sm font-extrabold transition-transform hover:scale-[1.03] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Dices className="h-4 w-4" aria-hidden="true" />
                <span>{upcomingCount > 0 ? 'Play Random Unlocked Game' : 'Shuffle & Play Now'}</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Pinned Fixed Bottom Player Avatar Score Dock */}
      <PlayerAvatarDock
        selectedMode={selectedMode}
        lobbyScores={stats.lobbyScores}
        onResetScores={onResetLobbyScores}
        bottomOffsetPx={
          bannerState.visible && bannerState.position === 'bottom'
            ? bannerState.heightPx
            : 0
        }
      />

      {/* Non-Blocking Coming Soon Toast */}
      {comingSoonToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-28 left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2"
        >
          <div
            style={{ borderColor: comingSoonToast.accentHex }}
            className="animate-screen-enter flex items-center justify-between gap-3 rounded-2xl border-2 bg-[#12162A] px-4 py-3 text-slate-100 shadow-[0_18px_42px_rgba(0,0,0,0.68)]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15">
                <Lock className="h-4 w-4 text-amber-300" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-extrabold text-white">
                  {comingSoonToast.title}
                </div>
                <div className="text-xs font-bold text-amber-300">
                  Coming Soon in Next Update
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onToggleBookmark(comingSoonToast.id)}
                aria-label="Save game for launch"
                className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  stats.bookmarkedGames.includes(comingSoonToast.id)
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-white/18 bg-white/5 text-slate-100 hover:border-sky-400'
                }`}
              >
                {stats.bookmarkedGames.includes(comingSoonToast.id) ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setComingSoonToast(null)}
                aria-label="Dismiss notification"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {cornerTestOpen && (
        <CornerControlsDeck
          selectedPlayers={selectedPlayers}
          fullscreen
          onCloseFullscreen={() => setCornerTestOpen(false)}
        />
      )}
    </div>
  );
};
