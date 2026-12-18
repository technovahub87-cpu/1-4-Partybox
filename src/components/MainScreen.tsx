import React from 'react';
import { Play, Trophy, Volume2, VolumeX, MonitorSmartphone } from 'lucide-react';
import { PartyBoxAppIcon, PartyBoxLogo } from './PartyBoxLogo';
import { GAMES_CATALOG, PLAYER_SLOTS, HubStats } from '../data/games';
import { useAdBannerState } from '../services/ads';
import { PWAInstallButton } from './PWAInstallButton';

interface MainScreenProps {
  soundEnabled: boolean;
  stats: HubStats;
  onPlay: () => void;
  onToggleSound: () => void;
  onOpenStats: () => void;
}

export const MainScreen: React.FC<MainScreenProps> = ({
  soundEnabled,
  stats,
  onPlay,
  onToggleSound,
  onOpenStats,
}) => {
  const totalWins = Object.values(stats.wins).reduce((sum, v) => sum + v, 0);
  const playableCount = GAMES_CATALOG.filter((g) => g.status === 'playable').length;
  const bannerState = useAdBannerState();
  const bottomBannerClearance =
    bannerState.visible && bannerState.screen === 'MAIN' && bannerState.position === 'bottom'
      ? bannerState.heightPx
      : 0;

  return (
    <main
      style={{ paddingTop: "max(1.25rem, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))", ...(bottomBannerClearance > 0 ? { paddingBottom: `${bottomBannerClearance + 20}px` } : {}) }}
      className="animate-screen-enter relative z-10 flex min-h-[100dvh] w-full flex-col justify-between px-4 py-5 sm:px-8 sm:py-7"
    >
      {/* Compact Metallic Top Bar */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <PartyBoxAppIcon size={38} />
          <span className="title-gold-chrome font-display text-base sm:text-lg font-extrabold tracking-tight whitespace-nowrap shrink-0">
            Party Box 1-4
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-pressed={soundEnabled}
            className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-slate-100 transition-all duration-150 hover:border-amber-400/65 hover:text-white active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenStats}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-400/45 bg-gradient-to-b from-amber-500/20 to-[#111528]/95 px-4 py-2 text-sm font-semibold text-amber-200 shadow-[inset_0_1px_0_rgba(254,240,138,0.28),0_8px_20px_rgba(0,0,0,0.45)] transition-all duration-150 hover:border-amber-300/80 hover:text-white active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span>Trophies</span>
            <span className="font-mono tabular-nums text-xs text-amber-200">
              {totalWins}
            </span>
          </button>
        </div>
      </header>

      {/* Center Stadium Hero Stage */}
      <section className="mx-auto my-auto flex w-full max-w-3xl flex-col items-center py-6 text-center">
        <div className="animate-float-slow">
          <PartyBoxLogo size="xl" showWordmark />
        </div>

        <p className="mt-4 max-w-lg text-balance text-sm sm:text-base text-slate-200/90 leading-relaxed">
          One screen, up to four players. Pick your squad colors, grab a keyboard or tap your
          glowing corner pads, and jump into {playableCount} playable party mini-games.
        </p>

        {/* Player Color Identity Strip (Faceted Jewel Badges) */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 text-xs sm:text-sm font-bold text-slate-100">
          {PLAYER_SLOTS.map((slot) => (
            <div key={slot.id} className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`player-badge-round p${slot.id} inline-flex h-6 w-6 items-center justify-center text-[10px] font-extrabold`}
                style={{
                  color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                }}
              >
                {slot.id}
              </span>
              <span>
                {slot.label} {slot.colorName}
              </span>
            </div>
          ))}
        </div>

        {/* High-Impact Metallic & Crystal PLAY Trigger */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={onPlay}
            className="btn-play-metallic group relative inline-flex min-h-[62px] w-full sm:w-80 items-center justify-center gap-3 rounded-2xl px-8 py-3.5 font-display text-2xl sm:text-3xl font-extrabold tracking-wider hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="animate-sheen-sweep pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/55 to-transparent"
            />
            <Play className="relative z-10 h-6 w-6 fill-current transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
            <span className="relative z-10">PLAY</span>
          </button>
        </div>

        {/* Secondary Action Row */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenStats}
            className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:border-amber-400/65 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span>Trophies &amp; Stats</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            className="btn-crystal-glass inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:border-sky-400/65 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-sky-300" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
            )}
            <span>Audio: {soundEnabled ? 'Web Synth Active' : 'Muted'}</span>
          </button>

          <PWAInstallButton />
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-center sm:justify-between gap-3 border-t border-white/12 pt-4 text-xs text-slate-300/80">
        <div className="inline-flex items-center gap-2">
          <MonitorSmartphone className="h-4 w-4 text-sky-300" aria-hidden="true" />
          <span>Desktop Keyboard · Mouse · Mobile &amp; Tablet Touch Ready</span>
        </div>
        <div className="flex items-center gap-2 font-medium">
          <span className="tabular-nums">{playableCount} Playable Games</span>
          <span aria-hidden="true">·</span>
          <span>1–4 Local Players</span>
        </div>
      </footer>
    </main>
  );
};
