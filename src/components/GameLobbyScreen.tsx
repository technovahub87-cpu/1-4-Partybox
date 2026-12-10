import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Dices,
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
import { PartyBoxLogo } from './PartyBoxLogo';
import { CornerControlsDeck } from './CornerControlsDeck';
import { PlayerAvatarDock } from './PlayerAvatarDock';
import { soundEngine } from '../utils/sound';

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

  const activeSlots = PLAYER_SLOTS.slice(0, selectedPlayers);
  const totalWins = Object.values(stats.wins).reduce((sum, v) => sum + v, 0);

  const visibleGames = useMemo(() => {
    if (category === 'All') return GAMES_CATALOG;
    return GAMES_CATALOG.filter((g) => g.category === category);
  }, [category]);

  const totalPlayableCount = useMemo(
    () => GAMES_CATALOG.filter((g) => g.status === 'playable').length,
    []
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
    if (isRolling) return;
    if (game.status === 'playable') {
      onLaunchGame(game.id);
      return;
    }
    onInspectGame(game.id);
    showComingSoonToast(game);
  };

  const handleSurprisePick = () => {
    if (isRolling || visibleGames.length === 0) return;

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
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden text-[#141824]">
      {/* Compact Pinned Header */}
      <header className="relative z-20 shrink-0 border-b border-stone-900/12 bg-[#FAF7F0]/92 shadow-[0_4px_18px_rgba(20,24,36,0.06)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 sm:gap-3 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToPlayers}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-900/15 bg-white px-3 py-2 text-xs sm:text-sm font-bold text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Modes</span>
            </button>

            <div className="hidden md:flex items-center gap-2 pl-2">
              <PartyBoxLogo size="sm" showWordmark={false} />
              <span className="font-display text-base font-extrabold text-[#141824] whitespace-nowrap shrink-0">
                Party Box 1-4
              </span>
            </div>
          </div>

          {/* Active Mode & Player Roster */}
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-hidden">
            <span className="hidden sm:inline rounded-full border border-stone-900/12 bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#141824] shadow-xs whitespace-nowrap">
              {modeBadgeLabel}
            </span>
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
                <span className="px-0.5 font-display text-[10px] font-extrabold text-slate-700">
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
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-stone-900/15 bg-white px-3 py-2 text-sm font-semibold text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-amber-600" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenStats}
              aria-label="Open trophies and stats"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-50 px-3 py-2 text-xs sm:text-sm font-bold text-amber-900 shadow-xs transition-colors hover:border-amber-600 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trophy className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <span className="font-mono tabular-nums">{totalWins}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Game Lobby Content */}
      <main className="arcade-scroll w-full flex-1 overflow-y-auto">
        <div className="animate-screen-enter mx-auto w-full max-w-5xl px-3 py-5 sm:px-6 sm:py-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-[#141824]">
              Game Lobby
            </h1>
            <p className="mt-1 text-xs sm:text-sm font-medium text-slate-700">
              {selectedMode === '2v2'
                ? `Team Clash active (P1+P3 vs P2+P4) · ${totalPlayableCount} playable games ready!`
                : selectedMode === 'party'
                  ? `Party Mode ready · Pick any of ${totalPlayableCount} playable games or launch a 4-round cup!`
                  : `${totalPlayableCount} playable games unlocked for ${modeBadgeLabel} · Tap any card to launch!`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedMode === 'party' && (
              <button
                type="button"
                onClick={onStartPartyRun}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-purple-700/30 bg-gradient-to-r from-[#7C3AED] to-[#DB2777] px-4 py-2 font-display text-xs sm:text-sm font-extrabold text-white shadow-[0_8px_22px_rgba(124,58,237,0.32)] transition-transform hover:scale-[1.03] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Start 4-Round Party</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSurprisePick}
              disabled={isRolling}
              className="btn-play-metallic inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 font-display text-xs sm:text-sm font-extrabold transition-all duration-150 hover:scale-[1.03] hover:brightness-105 active:scale-[0.98] disabled:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 whitespace-nowrap shrink-0 cursor-pointer"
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
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-900/15 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50/70 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Maximize2 className="h-4 w-4 text-amber-600" aria-hidden="true" />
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
            className="flex flex-wrap items-center gap-1 rounded-xl border border-stone-900/12 bg-[#EAE4D7] p-1 shadow-inner"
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
                  className={`min-h-[38px] rounded-lg px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-500 ${
                    active
                      ? 'bg-[#141824] text-amber-300 font-extrabold shadow-sm'
                      : 'text-slate-700 hover:bg-white/70 hover:text-[#141824]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="rounded-lg border border-stone-900/10 bg-white/80 px-3 py-1.5 text-xs font-bold text-slate-700 tabular-nums shadow-xs">
            {upcomingCount > 0
              ? `${playableCount} Playable · ${upcomingCount} Coming Soon`
              : `${playableCount} Playable Games Unlocked`}
          </div>
        </div>

        {/* Strict 2-Column Side-by-Side Game Grid */}
        <section
          aria-label="Party games 2-column grid"
          className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 pb-28 sm:pb-32"
        >
          {visibleGames.map((game) => {
            const isHighlighted = rouletteActiveId === game.id;
            const isPlayable = game.status === 'playable';

            return (
              <button
                key={game.id}
                type="button"
                onClick={() => handleCardClick(game)}
                style={{
                  backgroundColor: '#FCFBF8',
                  borderColor: isHighlighted
                    ? '#D97706'
                    : isPlayable
                      ? `${game.accentHex}`
                      : 'rgba(20, 24, 36, 0.14)',
                  boxShadow: isHighlighted
                    ? '0 0 0 3px #F59E0B, 0 18px 40px rgba(217, 119, 6, 0.35)'
                    : isPlayable
                      ? `0 12px 28px rgba(20, 24, 36, 0.12), 0 4px 12px ${game.accentHex}22`
                      : '0 8px 20px rgba(20, 24, 36, 0.08)',
                }}
                className={`group relative flex flex-col overflow-hidden rounded-2xl border-2 text-left transition-all duration-150 hover:-translate-y-1 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 cursor-pointer ${
                  isHighlighted ? '-translate-y-1 scale-[1.02]' : ''
                }`}
              >
                {/* Custom SVG Artwork Banner */}
                <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-stone-900/10 bg-slate-900">
                  <GameIcon
                    id={game.id}
                    className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05] ${
                      !isPlayable ? 'opacity-85 saturate-[0.88]' : ''
                    }`}
                  />

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/12 via-transparent to-black/20"
                  />

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[4px]"
                    style={{
                      background: `linear-gradient(90deg, ${game.accentHex}80 0%, ${game.accentHex} 50%, ${game.accentHex}80 100%)`,
                    }}
                  />
                </div>

                {/* Crisp Warm-Pearl Game Title Plate */}
                <div
                  className="flex flex-1 flex-col justify-between gap-2.5 px-3 py-3 sm:px-4 sm:py-3.5"
                  style={{
                    background: 'linear-gradient(180deg, #FFFFFF 0%, #F5F0E6 100%)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-display text-sm sm:text-lg md:text-xl font-extrabold leading-tight text-[#141824] transition-colors group-hover:text-amber-800">
                      {game.title}
                    </h2>
                    <span className="shrink-0 rounded-md border border-stone-900/12 bg-[#EAE4D7] px-1.5 py-0.5 font-mono text-[10px] sm:text-xs font-extrabold text-[#141824] tabular-nums">
                      {game.minPlayers}–{game.maxPlayers}P
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {isPlayable ? (
                      <span className="btn-play-metallic inline-flex items-center gap-1 rounded-lg px-3 py-1 font-display text-[10px] sm:text-xs whitespace-nowrap shrink-0 group-hover:brightness-105">
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        <span>PLAY NOW</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-700/25 bg-[#EDE6D6] px-2.5 py-1 text-[10px] sm:text-xs font-extrabold text-amber-950 whitespace-nowrap shrink-0">
                        <Lock className="h-3 w-3 text-amber-700" aria-hidden="true" />
                        <span>Coming Soon</span>
                      </span>
                    )}

                    <span
                      className="rounded-md bg-[#141824] px-2 py-0.5 text-[10px] sm:text-xs font-extrabold uppercase tracking-wider truncate shadow-xs"
                      style={{ color: game.accentHex }}
                    >
                      {game.category}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}

          {/* Bottom Banner Card Spanning 2 Columns */}
          <div className="col-span-2 mt-2 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border-2 border-amber-500/50 bg-gradient-to-r from-[#FFFDF7] via-[#F7EFE0] to-[#F3E9D4] px-5 py-5 shadow-[0_14px_34px_rgba(20,24,36,0.12)]">
            <div className="flex items-center gap-3.5 text-center sm:text-left">
              <div className="hidden sm:flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-500/50 bg-gradient-to-br from-amber-300/55 to-orange-400/35">
                <Sparkles className="h-6 w-6 text-amber-700" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#141824]">
                  {upcomingCount > 0
                    ? 'More New Games Coming Soon!'
                    : `All ${totalPlayableCount} Party Battles Unlocked — Shuffle & Play!`}
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm font-medium text-slate-700">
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
            className="animate-screen-enter flex items-center justify-between gap-3 rounded-2xl border-2 bg-[#FAF7F0] px-4 py-3 shadow-[0_18px_42px_rgba(20,24,36,0.24)]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-100">
                <Lock className="h-4 w-4 text-amber-800" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-extrabold text-[#141824]">
                  {comingSoonToast.title}
                </div>
                <div className="text-xs font-bold text-amber-800">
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
                    ? 'border-sky-600 bg-sky-100 text-sky-900'
                    : 'border-stone-900/15 bg-white text-[#141824] hover:border-sky-500'
                }`}
              >
                {stats.bookmarkedGames.includes(comingSoonToast.id) ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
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
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-stone-900/10 hover:text-[#141824] cursor-pointer"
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
