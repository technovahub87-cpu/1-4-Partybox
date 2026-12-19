import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Globe,
  Maximize2,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameModeId, HubStats, PLAYER_SLOTS, PlayerCount } from '../data/games';
import { PartyBoxAppIcon } from './PartyBoxLogo';
import { CornerControlsDeck } from './CornerControlsDeck';
import { OnlineRoomModal } from './OnlineRoomModal';
import { adController, useAdBannerState } from '../services/ads';
import { useOnlineRoomState } from '../services/multiplayer';

interface PlayerSelectScreenProps {
  selectedMode: GameModeId;
  selectedPlayers: PlayerCount;
  soundEnabled: boolean;
  stats: HubStats;
  onSelectMode: (mode: GameModeId) => void;
  onContinue: () => void;
  onStartPartyRun: () => void;
  onEnterOnlineLobby: (playerCount: PlayerCount) => void;
  onBack: () => void;
  onToggleSound: () => void;
  onOpenStats: () => void;
}

interface ModeOption {
  id: GameModeId;
  playerCount: PlayerCount;
  tag: string;
  title: string;
  subtitle: string;
  badgeText: string;
  accentHex: string;
  metallicRimHex: string;
  cardBg: string;
  cardActiveBg: string;
  glowRgba: string;
}

const MODE_OPTIONS: ModeOption[] = [
  {
    id: '1p',
    playerCount: 1,
    tag: 'Solo Mode',
    title: '1 Player',
    subtitle: 'Solo vs Smart AI Bots',
    badgeText: 'P1 Red + AI Opponents',
    accentHex: '#2dd4bf',
    metallicRimHex: 'var(--mode-1p-border)',
    cardBg: 'var(--mode-1p-bg)',
    cardActiveBg: 'var(--mode-1p-bg)',
    glowRgba: 'rgba(45, 212, 191, 0.36)',
  },
  {
    id: '2p',
    playerCount: 2,
    tag: '2P Local',
    title: '2 Players',
    subtitle: 'Head-to-Head Couch Duel',
    badgeText: 'P1 Red vs P2 Blue',
    accentHex: '#a78bfa',
    metallicRimHex: 'var(--mode-2p-border)',
    cardBg: 'var(--mode-2p-bg)',
    cardActiveBg: 'var(--mode-2p-bg)',
    glowRgba: 'rgba(167, 139, 250, 0.38)',
  },
  {
    id: '3p',
    playerCount: 3,
    tag: '3P Local',
    title: '3 Players',
    subtitle: 'Triple Threat Free-for-All',
    badgeText: 'P1 Red · P2 Blue · P3 Green',
    accentHex: '#fb923c',
    metallicRimHex: 'var(--mode-3p-border)',
    cardBg: 'var(--mode-3p-bg)',
    cardActiveBg: 'var(--mode-3p-bg)',
    glowRgba: 'rgba(251, 146, 60, 0.38)',
  },
  {
    id: '4p',
    playerCount: 4,
    tag: '4P Local',
    title: '4 Players',
    subtitle: 'Full Party Box Chaos',
    badgeText: 'P1 Red · P2 Blue · P3 Green · P4 Yellow',
    accentHex: '#f472b6',
    metallicRimHex: 'var(--mode-4p-border)',
    cardBg: 'var(--mode-4p-bg)',
    cardActiveBg: 'var(--mode-4p-bg)',
    glowRgba: 'rgba(244, 114, 182, 0.4)',
  },
  {
    id: '2v2',
    playerCount: 4,
    tag: 'Team Clash',
    title: '2 vs 2',
    subtitle: 'Co-op Duo vs Duo Showdown',
    badgeText: 'Team A (P1+P3) vs Team B (P2+P4)',
    accentHex: '#38bdf8',
    metallicRimHex: 'var(--mode-2v2-border)',
    cardBg: 'var(--mode-2v2-bg)',
    cardActiveBg: 'var(--mode-2v2-bg)',
    glowRgba: 'rgba(56, 189, 248, 0.4)',
  },
  {
    id: 'party',
    playerCount: 4,
    tag: '4-Round Cup',
    title: 'Party Mode',
    subtitle: 'Quick 4-Game Party Run',
    badgeText: '4 Random Playable Games · Live Points',
    accentHex: '#facc15',
    metallicRimHex: 'var(--mode-party-border)',
    cardBg: 'var(--mode-party-bg)',
    cardActiveBg: 'var(--mode-party-bg)',
    glowRgba: 'rgba(250, 204, 21, 0.42)',
  },
];

export const PlayerSelectScreen: React.FC<PlayerSelectScreenProps> = ({
  selectedMode,
  selectedPlayers,
  soundEnabled,
  stats,
  onSelectMode,
  onContinue,
  onStartPartyRun,
  onEnterOnlineLobby,
  onBack,
  onToggleSound,
  onOpenStats,
}) => {
  const [fullscreenTest, setFullscreenTest] = useState(false);
  const [onlineModalOpen, setOnlineModalOpen] = useState(false);
  const onlineRoom = useOnlineRoomState();
  const totalWins = Object.values(stats.wins).reduce((sum, v) => sum + v, 0);
  const bannerState = useAdBannerState();
  const bottomBannerClearance =
    bannerState.visible && bannerState.screen === 'PLAYER_SELECT' && bannerState.position === 'bottom'
      ? bannerState.heightPx
      : 0;

  useEffect(() => {
    adController.setBannerPlacement('PLAYER_SELECT', !fullscreenTest && !onlineModalOpen);
  }, [fullscreenTest, onlineModalOpen]);

  // Allow number keys 1-6 to switch modes quickly on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (fullscreenTest || onlineModalOpen) return;
      if (e.key === '1') onSelectMode('1p');
      else if (e.key === '2') onSelectMode('2p');
      else if (e.key === '3') onSelectMode('3p');
      else if (e.key === '4') onSelectMode('4p');
      else if (e.key === '5') onSelectMode('2v2');
      else if (e.key === '6') onSelectMode('party');
      else if (e.key === '7') setOnlineModalOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenTest, onlineModalOpen, onSelectMode]);

  const renderModeIcon = (id: GameModeId, accentHex: string) => {
    if (id === '1p') return <Bot className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
    if (id === '2v2') return <Swords className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
    if (id === 'party') return <Sparkles className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
    return <Users className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
  };

  return (
    <div
      style={{ paddingTop: "max(1.25rem, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))", ...(bottomBannerClearance > 0 ? { paddingBottom: `${bottomBannerClearance + 16}px` } : {}) }}
      className="animate-screen-enter relative z-10 flex min-h-[100dvh] w-full flex-col px-4 py-4 sm:px-8 sm:py-6"
    >
      {/* Top Navigation */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 text-sky-300" aria-hidden="true" />
          <span>Main Menu</span>
        </button>

        <div className="hidden sm:flex items-center gap-2">
          <PartyBoxAppIcon size={36} />
          <span className="title-crystal-chrome font-display text-base font-extrabold whitespace-nowrap shrink-0">
            Party Box 1-4
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className="btn-crystal-glass inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
            )}
            <span className="hidden md:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenStats}
            aria-label="Open trophies and stats"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-gradient-to-b from-amber-500/20 to-[#111528]/95 px-3.5 py-2 text-sm font-semibold text-amber-200 shadow-[inset_0_1px_0_rgba(254,240,138,0.28)] transition-colors hover:border-amber-300/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span className="font-mono tabular-nums text-xs">{totalWins}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto my-auto flex w-full max-w-5xl flex-col py-5 sm:py-6">
        <div className="text-center">
          <h1 className="title-crystal-chrome font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-balance">
            Choose Play Mode
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-100/90">
            Play solo vs AI, team up in 2 vs 2, or jump straight into a 4-round Party Mode run.
          </p>
        </div>

        {/* 6 Crystal-Bevel Mode Cards */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {MODE_OPTIONS.map((option) => {
            const isSelected = selectedMode === option.id;
            const slotsForOption = PLAYER_SLOTS.slice(0, option.playerCount);

            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onSelectMode(option.id)}
                aria-pressed={isSelected}
                style={{
                  background: isSelected ? option.cardActiveBg : option.cardBg,
                  borderColor: isSelected ? option.metallicRimHex : `${option.accentHex}5E`,
                  boxShadow: isSelected
                    ? `0 0 0 1.5px ${option.metallicRimHex}, 0 14px 36px ${option.glowRgba}, inset 0 1px 0 rgba(255,255,255,0.34)`
                    : `0 12px 26px rgba(2, 4, 12, 0.65), inset 0 1px 0 rgba(255,255,255,0.16)`,
                }}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border-2 p-3.5 sm:p-5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 cursor-pointer ${
                  isSelected ? '-translate-y-0.5 scale-[1.01]' : 'hover:-translate-y-0.5'
                }`}
              >
                {/* Top Metallic Specular Rim */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 top-0 h-[1px]"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${option.accentHex}CC, transparent)`,
                  }}
                />

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-mono tabular-nums text-[11px] sm:text-xs font-bold uppercase tracking-wider"
                      style={{ color: option.accentHex }}
                    >
                      {option.tag}
                    </span>
                    {renderModeIcon(option.id, option.accentHex)}
                  </div>

                  <h2 className="mt-2 font-display text-lg sm:text-2xl font-extrabold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]">
                    {option.title}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-200/85 leading-snug">
                    {option.subtitle}
                  </p>
                </div>

                {/* Color Slots / Team Clash Preview */}
                <div className="mt-4 border-t border-white/12 pt-3.5">
                  {option.id === '2v2' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex items-center gap-1.5">
                        {[PLAYER_SLOTS[0], PLAYER_SLOTS[2]].map((slot) => (
                          <span
                            key={slot.id}
                            className={`player-badge-round p${slot.id} flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center font-display text-xs font-extrabold`}
                            style={{
                              color: slot.id === 3 ? '#052E16' : '#FFFFFF',
                              textShadow:
                                slot.id === 3
                                  ? '0 1px 0 rgba(255,255,255,0.35)'
                                  : '0 1px 2px rgba(0,0,0,0.65)',
                            }}
                          >
                            {slot.label}
                          </span>
                        ))}
                      </div>
                      <span className="px-1 font-display text-[11px] font-extrabold text-sky-300">
                        VS
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[PLAYER_SLOTS[1], PLAYER_SLOTS[3]].map((slot) => (
                          <span
                            key={slot.id}
                            className={`player-badge-round p${slot.id} flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center font-display text-xs font-extrabold`}
                            style={{
                              color: slot.id === 4 ? '#422006' : '#FFFFFF',
                              textShadow:
                                slot.id === 4
                                  ? '0 1px 0 rgba(255,255,255,0.35)'
                                  : '0 1px 2px rgba(0,0,0,0.65)',
                            }}
                          >
                            {slot.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {slotsForOption.map((slot) => (
                        <div
                          key={slot.id}
                          className={`player-badge-round p${slot.id} flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center font-display text-xs font-extrabold`}
                          style={{
                            color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                            textShadow:
                              slot.id === 4 || slot.id === 3
                                ? '0 1px 0 rgba(255,255,255,0.35)'
                                : '0 1px 2px rgba(0,0,0,0.65)',
                          }}
                        >
                          {slot.label}
                        </div>
                      ))}
                      {option.id === '1p' && (
                        <span className="pl-1 font-display text-xs font-extrabold tracking-wide text-teal-300">
                          + AI Bots
                        </span>
                      )}
                      {option.id === 'party' && (
                        <span className="pl-1 font-display text-xs font-extrabold tracking-wide text-amber-300 tabular-nums">
                          4 Rounds
                        </span>
                      )}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] sm:text-xs font-medium text-slate-300/90 leading-snug">
                    {option.badgeText}
                  </p>
                </div>
              </button>
            );
          })}

          {/* Online Multiplayer Room Card — Full-Width Crystal-Bevel Row */}
          <button
            type="button"
            onClick={() => setOnlineModalOpen(true)}
            style={{
              background:
                'linear-gradient(145deg, rgba(12, 52, 92, 0.96) 0%, rgba(28, 22, 74, 0.97) 55%, rgba(10, 14, 34, 0.98) 100%)',
              borderColor: onlineRoom.active ? '#22d3ee' : 'rgba(56, 189, 248, 0.45)',
              boxShadow: onlineRoom.active
                ? '0 0 0 1.5px #22d3ee, 0 16px 36px rgba(34, 211, 238, 0.34), inset 0 1px 0 rgba(255,255,255,0.3)'
                : '0 14px 30px rgba(2, 6, 20, 0.72), inset 0 1px 0 rgba(255,255,255,0.2)',
            }}
            className="group relative col-span-2 lg:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 overflow-hidden rounded-2xl border-2 p-4 sm:p-5 text-left transition-all duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 cursor-pointer"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-[1px] bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent"
            />

            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-cyan-300/45 bg-gradient-to-br from-cyan-400/25 to-indigo-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
                <Globe className="h-6 w-6 text-cyan-300" aria-hidden="true" />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] sm:text-xs font-bold uppercase tracking-wider text-cyan-300">
                    Online Room
                  </span>
                  {onlineRoom.active && (
                    <span className="font-mono text-[11px] font-extrabold text-emerald-300 tabular-nums">
                      · {onlineRoom.roomCode} ({onlineRoom.isHost ? 'Host' : `P${onlineRoom.localSlotId}`})
                    </span>
                  )}
                </div>
                <h2 className="mt-0.5 font-display text-lg sm:text-2xl font-extrabold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]">
                  Play Online · Create / Join Room
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-200/85 leading-snug">
                  Host with a 5-character room code or join friends remotely across all 61 games.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
              <div className="flex items-center gap-1.5">
                {PLAYER_SLOTS.map((slot) => (
                  <span
                    key={slot.id}
                    className={`player-badge-round p${slot.id} flex h-8 w-8 items-center justify-center font-display text-[11px] font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {slot.label}
                  </span>
                ))}
              </div>

              <span className="btn-crystal-glass inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 font-display text-xs sm:text-sm font-extrabold text-cyan-100 transition-colors group-hover:border-cyan-300/70 whitespace-nowrap shrink-0">
                <span>{onlineRoom.active ? 'Open Room' : 'Create / Join'}</span>
                <ArrowRight className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              </span>
            </div>
          </button>
        </div>

        {/* Interactive 4-Corner Touch & Keyboard Control Stage */}
        <section
          aria-label="Interactive 4-corner touch and keyboard controls"
          className="glass-crystal-panel mt-6 rounded-2xl p-4 sm:p-5"
        >
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="lobby-title-metallic font-display text-lg sm:text-xl font-extrabold">
                4-Corner Touch &amp; Keyboard Deck
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-200/85">
                Tap any corner below or press its keyboard keys to test live response before playing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setFullscreenTest(true)}
                className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold text-slate-100 transition-colors hover:border-amber-300/60 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Maximize2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <span>Full-Screen Pad</span>
              </button>

              {selectedMode === 'party' ? (
                <>
                  <button
                    type="button"
                    onClick={onContinue}
                    className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Browse Lobby</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStartPartyRun}
                    className="btn-play-metallic inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-6 py-3 font-display text-base whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Start Party Run</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onContinue}
                  className="btn-play-metallic inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl px-6 py-3 font-display text-base whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <span>Enter Game Lobby</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <CornerControlsDeck selectedPlayers={selectedPlayers} />
        </section>
      </main>

      {fullscreenTest && (
        <CornerControlsDeck
          selectedPlayers={selectedPlayers}
          fullscreen
          onCloseFullscreen={() => setFullscreenTest(false)}
        />
      )}

      {onlineModalOpen && (
        <OnlineRoomModal
          onClose={() => setOnlineModalOpen(false)}
          onEnterOnlineLobby={(roomPlayerCount) => {
            setOnlineModalOpen(false);
            onEnterOnlineLobby(roomPlayerCount);
          }}
        />
      )}
    </div>
  );
};
