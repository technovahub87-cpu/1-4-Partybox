import React from 'react';
import { ArrowLeft, Pause, Play, RotateCcw } from 'lucide-react';

interface GamePauseOverlayProps {
  gameTitle: string;
  onResume: () => void;
  onRestart: () => void;
  onBackToLobby: () => void;
}

export const GamePauseOverlay: React.FC<GamePauseOverlayProps> = ({
  gameTitle,
  onResume,
  onRestart,
  onBackToLobby,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#141824]/45 p-4 backdrop-blur-md"
    >
      <div className="animate-screen-enter w-full max-w-sm rounded-2xl border-2 border-amber-500/45 bg-[#FAF7F0] p-6 text-center shadow-[0_24px_60px_rgba(20,24,36,0.28)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-100">
          <Pause className="h-6 w-6 text-amber-700" aria-hidden="true" />
        </div>
        <div className="mt-3 text-xs font-extrabold uppercase tracking-wider text-amber-700">
          {gameTitle}
        </div>
        <h2
          id="pause-modal-title"
          className="mt-1 font-display text-2xl font-extrabold text-[#141824]"
        >
          Game Paused
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-slate-600">
          Take a breather or jump straight back into the action.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="btn-play-metallic inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-display text-sm cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            <span>Resume Match</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-stone-900/15 bg-white px-4 py-2 text-sm font-bold text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>Restart Match</span>
          </button>

          <button
            type="button"
            onClick={onBackToLobby}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-stone-900/12 bg-[#EAE4D7] px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-[#E1D9C8] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Lobby</span>
          </button>
        </div>
      </div>
    </div>
  );
};
