import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Maximize2,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameModeId, HubStats, PLAYER_SLOTS, PlayerCount } from '../data/games';
import { PartyBoxLogo } from './PartyBoxLogo';
import { CornerControlsDeck } from './CornerControlsDeck';

interface PlayerSelectScreenProps {
  selectedMode: GameModeId;
  selectedPlayers: PlayerCount;
  soundEnabled: boolean;
  stats: HubStats;
  onSelectMode: (mode: GameModeId) => void;
  onContinue: () => void;
  onStartPartyRun: () => void;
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
    accentHex: '#14b8a6',
    metallicRimHex: 'var(--mode-1p-border)',
    cardBg: 'var(--mode-1p-bg)',
    cardActiveBg: 'var(--mode-1p-bg)',
    glowRgba: 'rgba(20, 184, 166, 0.36)',
  },
  {
    id: '2p',
    playerCount: 2,
    tag: '2P Local',
    title: '2 Players',
    subtitle: 'Head-to-Head Couch Duel',
    badgeText: 'P1 Red vs P2 Blue',
    accentHex: '#8b5cf6',
    metallicRimHex: 'var(--mode-2p-border)',
    cardBg: 'var(--mode-2p-bg)',
    cardActiveBg: 'var(--mode-2p-bg)',
    glowRgba: 'rgba(139, 92, 246, 0.36)',
  },
  {
    id: '3p',
    playerCount: 3,
    tag: '3P Local',
    title: '3 Players',
    subtitle: 'Triple Threat Free-for-All',
    badgeText: 'P1 Red · P2 Blue · P3 Green',
    accentHex: '#f97316',
    metallicRimHex: 'var(--mode-3p-border)',
    cardBg: 'var(--mode-3p-bg)',
    cardActiveBg: 'var(--mode-3p-bg)',
    glowRgba: 'rgba(249, 115, 22, 0.36)',
  },
  {
    id: '4p',
    playerCount: 4,
    tag: '4P Local',
    title: '4 Players',
    subtitle: 'Full Party Box Chaos',
    badgeText: 'P1 Red · P2 Blue · P3 Green · P4 Yellow',
    accentHex: '#ec4899',
    metallicRimHex: 'var(--mode-4p-border)',
    cardBg: 'var(--mode-4p-bg)',
    cardActiveBg: 'var(--mode-4p-bg)',
    glowRgba: 'rgba(236, 72, 153, 0.38)',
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
    glowRgba: 'rgba(56, 189, 248, 0.38)',
  },
  {
    id: 'party',
    playerCount: 4,
    tag: '4-Round Cup',
    title: 'Party Mode',
    subtitle: 'Quick 4-Game Party Run',
    badgeText: '4 Random Playable Games · Live Points',
    accentHex: '#eab308',
    metallicRimHex: 'var(--mode-party-border)',
    cardBg: 'var(--mode-party-bg)',
    cardActiveBg: 'var(--mode-party-bg)',
    glowRgba: 'rgba(234, 179, 8, 0.4)',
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
  onBack,
  onToggleSound,
  onOpenStats,
}) => {
  const [fullscreenTest, setFullscreenTest] = useState(false);
  const totalWins = Object.values(stats.wins).reduce((sum, v) => sum + v, 0);

  // Allow number keys 1-6 to switch modes quickly on desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (fullscreenTest) return;
      if (e.key === '1') onSelectMode('1p');
      else if (e.key === '2') onSelectMode('2p');
      else if (e.key === '3') onSelectMode('3p');
      else if (e.key === '4') onSelectMode('4p');
      else if (e.key === '5') onSelectMode('2v2');
      else if (e.key === '6') onSelectMode('party');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenTest, onSelectMode]);

  const renderModeIcon = (id: GameModeId, accentHex: string) => {
    if (id === '1p') return <Bot className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
    if (id === '2v2') return <Swords className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
    if (id === 'party') return <Sparkles className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
    return <Users className="h-5 w-5" style={{ color: accentHex }} aria-hidden="true" />;
  };

  return (
    <div className="animate-screen-enter relative z-10 flex min-h-[100dvh] w-full flex-col px-4 py-4 sm:px-8 sm:py-6">
      {/* Top Navigation */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#15151E]/95 px-4 py-2 text-sm font-semibold text-slate-200 transition-colors hover:border-amber-400/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Main Menu</span>
        </button>

        <div className="hidden sm:flex items-center gap-2">
          <PartyBoxLogo size="sm" showWordmark={false} />
          <span className="font-display text-base font-bold text-white whitespace-nowrap shrink-0">
            Party Box 1-4
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#15151E]/95 px-3.5 py-2 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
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
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/35 bg-[#15151E]/95 px-3.5 py-2 text-sm font-semibold text-amber-200 transition-colors hover:border-amber-400/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span className="font-mono tabular-nums text-xs">{totalWins}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto my-auto flex w-full max-w-5xl flex-col py-5 sm:py-6">
        <div className="text-center">
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white text-balance">
            Choose Play Mode
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-300">
            Play solo vs AI, team up in 2 vs 2, or jump straight into a 4-round Party Mode run.
          </p>
        </div>

        {/* 6 Glowing Mode Cards */}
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
                  borderColor: isSelected ? option.metallicRimHex : `${option.accentHex}55`,
                  boxShadow: isSelected
                    ? `0 0 0 1.5px ${option.metallicRimHex}, 0 12px 36px ${option.glowRgba}, inset 0 1px 0 rgba(255,255,255,0.28)`
                    : `0 10px 26px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255,255,255,0.12)`,
                }}
                className={`group relative flex flex-col justify-between rounded-2xl border-2 p-4 sm:p-5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 cursor-pointer ${
                  isSelected ? '-translate-y-0.5 scale-[1.01]' : 'hover:-translate-y-0.5'
                }`}
              >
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

                  <h2 className="mt-2 font-display text-xl sm:text-2xl font-extrabold text-white">
                    {option.title}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-snug">
                    {option.subtitle}
                  </p>
                </div>

                {/* Color Slots / Team Clash Preview */}
                <div className="mt-4 border-t border-white/10 pt-3.5">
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
                        <div className="flex h-8 items-center rounded-full border border-dashed border-sky-400/55 bg-sky-500/15 px-2.5 text-[11px] font-bold text-sky-200">
                          + AI
                        </div>
                      )}
                      {option.id === 'party' && (
                        <div className="flex h-8 items-center rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 text-[11px] font-bold text-amber-200 tabular-nums">
                          4 Rounds
                        </div>
                      )}
                    </div>
                  )}
                  <p className="mt-2 text-[11px] sm:text-xs text-slate-400 truncate">
                    {option.badgeText}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive 4-Corner Touch & Keyboard Control Stage */}
        <section
          aria-label="Interactive 4-corner touch and keyboard controls"
          className="mt-6 rounded-2xl border border-white/15 bg-[#14141D]/95 p-4 sm:p-5 shadow-[0_14px_42px_rgba(0,0,0,0.68)]"
        >
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                4-Corner Touch &amp; Keyboard Deck
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-300">
                Tap any corner below or press its keyboard keys to test live response before playing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setFullscreenTest(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/20 bg-[#1B1B26] px-4 py-2 text-xs sm:text-sm font-semibold text-slate-100 transition-colors hover:border-amber-300/60 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Maximize2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <span>Full-Screen Pad</span>
              </button>

              {selectedMode === 'party' ? (
                <>
                  <button
                    type="button"
                    onClick={onContinue}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#1B1B26] px-4 py-2 text-xs sm:text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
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
    </div>
  );
};
