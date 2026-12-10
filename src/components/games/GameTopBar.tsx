import React from 'react';
import { ArrowLeft, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';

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
  return (
    <header className="relative z-20 flex w-full items-center justify-between gap-2 border-b border-stone-900/12 bg-[#FAF7F0]/92 px-3 py-1.5 sm:px-5 shadow-[0_4px_16px_rgba(20,24,36,0.06)] backdrop-blur-md">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onExit}
          aria-label="Back to game lobby"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-900/15 bg-white px-3 py-1 text-xs sm:text-sm font-bold text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50/70 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Lobby</span>
        </button>

        <div className="min-w-0">
          <div className="font-display text-sm sm:text-base font-extrabold text-[#141824] truncate">
            {title}
          </div>
          {subtitle && (
            <div className="hidden md:block text-[11px] font-medium text-slate-600 truncate">
              {subtitle}
            </div>
          )}
        </div>
      </div>

      {centerHud && <div className="flex items-center justify-center">{centerHud}</div>}

      <div className="flex items-center gap-1.5 shrink-0">
        {onTogglePause && (
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={isPaused ? 'Resume match' : 'Pause match'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-amber-500/45 bg-amber-50 px-2.5 py-1.5 text-amber-800 shadow-xs transition-colors hover:border-amber-600 hover:bg-amber-100 cursor-pointer"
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
          onClick={onRestart}
          aria-label="Restart match"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-stone-900/15 bg-white px-2.5 py-1.5 text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50/70 cursor-pointer"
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
