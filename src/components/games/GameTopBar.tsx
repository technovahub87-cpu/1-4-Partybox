import React from 'react';
import { multiplayerService } from '../../services/multiplayer';
import { GAMES_CATALOG } from '../../data/games';
import { Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';

interface GameTopBarProps {
  title: string;
  subtitle?: string;
  soundEnabled: boolean;
  isPaused?: boolean;
  onToggleSound: () => void;
  onTogglePause?: () => void;
  onRestart: () => void;
  onExit: () => void;
  centerHud?: React.ReactNode;
}

export const GameTopBar: React.FC<GameTopBarProps> = ({
  title,
  subtitle,
  soundEnabled,
  isPaused = false,
  onToggleSound,
  onTogglePause,
  onRestart,
  onExit,
  centerHud,
}) => {
  const roomState = multiplayerService.getState();
  const isOnlineGuest = roomState.active && !roomState.isHost;
  const isOrphanedGuest = isOnlineGuest && roomState.status === 'error';
  const currentGameId = GAMES_CATALOG.find((game) => game.title === title)?.id;

  return (
    <header
      style={{ paddingTop: 'max(12px, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))' }}
      className="relative z-20 flex w-full flex-wrap items-center justify-between gap-2 border-b border-stone-900/12 bg-[#FAF7F0]/92 px-2.5 pb-1 sm:px-4 shadow-[0_4px_16px_rgba(20,24,36,0.06)] backdrop-blur-md"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onExit}
          disabled={isOnlineGuest && !isOrphanedGuest}
          aria-label="Exit to game lobby"
          title="Exit to Lobby"
          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1 rounded-xl border border-stone-900/15 bg-white px-2.5 py-1 text-xs sm:text-sm font-bold text-[#141824] shadow-xs transition-colors hover:border-rose-500 hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
        >
          <X className="h-4 w-4 stroke-[2.6]" aria-hidden="true" />
          <span className="hidden sm:inline">Lobby</span>
        </button>

        <div className="min-w-0">
          <div className="font-display text-sm sm:text-base font-extrabold text-[#141824] truncate">
            {title}
          </div>
          {subtitle && (
            <div className="hidden lg:block text-[11px] font-medium text-slate-600 truncate">
              {subtitle}
            </div>
          )}
        </div>
      </div>

      {centerHud && <div className="order-3 flex w-full min-w-0 items-center justify-center sm:order-none sm:w-auto">{centerHud}</div>}

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {onTogglePause && (
          <button
            type="button"
            onClick={onTogglePause}
            disabled={roomState.active}
            aria-label={isPaused ? 'Resume match' : 'Pause match'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-amber-500/45 bg-amber-50 px-2.5 py-1.5 text-amber-800 shadow-xs transition-colors hover:border-amber-600 hover:bg-amber-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isPaused ? (
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Pause className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (roomState.active && roomState.isHost && currentGameId) {
              multiplayerService.syncRematch(currentGameId);
            }
            onRestart();
          }}
          disabled={isOnlineGuest}
          aria-label="Restart match"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-stone-900/15 bg-white px-2.5 py-1.5 text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50/70 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleSound}
          aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-stone-900/15 bg-white px-2.5 py-1.5 text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50/70 cursor-pointer"
        >
          {soundEnabled ? (
            <Volume2 className="h-4 w-4 text-amber-600" aria-hidden="true" />
          ) : (
            <VolumeX className="h-4 w-4 text-slate-400" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
};
