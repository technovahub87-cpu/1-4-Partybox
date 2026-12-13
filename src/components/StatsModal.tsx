import React, { useState } from 'react';
import { Award, CheckCircle2, RotateCcw, Trophy, X } from 'lucide-react';
import { GAMES_CATALOG, HubStats, PLAYER_SLOTS } from '../data/games';

interface StatsModalProps {
  stats: HubStats;
  onClose: () => void;
  onResetStats: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({ stats, onClose, onResetStats }) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const totalWins = Object.values(stats.wins).reduce((sum, val) => sum + val, 0);

  const trophies = [
    {
      id: 'arcade-boot',
      title: 'Party Starter',
      description: 'Launched the Party Box 1-4 arcade hub.',
      unlocked: stats.sessionsLaunched >= 1,
    },
    {
      id: 'quad-squad',
      title: 'Full House Ready',
      description: 'Configured a 4-Player local party lineup.',
      unlocked: stats.selectedModesUsed.includes(4),
    },
    {
      id: 'scout',
      title: 'Arcade Explorer',
      description: `Checked out 3+ titles across the ${GAMES_CATALOG.length}-game Party Box lineup.`,
      unlocked: stats.inspectedGames.length >= 3 || totalWins >= 3,
    },
    {
      id: 'curator',
      title: 'Party Regular',
      description: 'Won 5 or more local or AI battles in Party Box 1-4.',
      unlocked: stats.bookmarkedGames.length >= 1 || totalWins >= 5,
    },
  ];

  const unlockedCount = trophies.filter((t) => t.unlocked).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stats-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="arcade-scroll glass-crystal-panel max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border-amber-400/40 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-300/45 bg-gradient-to-b from-amber-400/25 to-amber-600/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
              <Trophy className="h-5 w-5 text-amber-300" aria-hidden="true" />
            </div>
            <div>
              <h2 id="stats-modal-title" className="title-crystal-chrome font-display text-2xl font-extrabold">
                Trophies &amp; Stats
              </h2>
              <p className="text-xs sm:text-sm text-slate-300">
                Local party standings saved on this device
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close trophies and stats"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Summary Metrics */}
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/10 bg-[#0D0D14] p-3.5">
            <div className="text-xs text-slate-400">Total Wins</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
              {totalWins}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0D0D14] p-3.5">
            <div className="text-xs text-slate-400">Trophies</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-300">
              {unlockedCount}/{trophies.length}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#0D0D14] p-3.5">
            <div className="text-xs text-slate-400">Saved Games</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-300">
              {stats.bookmarkedGames.length}/{GAMES_CATALOG.length}
            </div>
          </div>
        </div>

        {/* Player Win Standings */}
        <div className="mt-6">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300">
            Player Scoreboard
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {PLAYER_SLOTS.map((slot) => (
              <div
                key={slot.id}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0D0D14] p-3"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`player-badge-round p${slot.id} flex h-8 w-8 items-center justify-center font-display text-xs font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {slot.label}
                  </span>
                  <span className="text-xs font-semibold text-slate-200">{slot.colorName}</span>
                </div>
                <span className="font-mono text-lg font-bold tabular-nums text-white">
                  {stats.wins[slot.id]}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Hub Milestones */}
        <div className="mt-6">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-300">
            Hub Trophies
          </h3>
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {trophies.map((trophy) => (
              <div
                key={trophy.id}
                className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                  trophy.unlocked
                    ? 'border-amber-400/35 bg-amber-500/10'
                    : 'border-white/10 bg-[#0D0821]/70 opacity-75'
                }`}
              >
                {trophy.unlocked ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
                ) : (
                  <Award className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
                )}
                <div>
                  <div className="text-sm font-bold text-white">
                    {trophy.title}
                    <span className="ml-2 text-[11px] font-semibold text-amber-300">
                      {trophy.unlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-300">{trophy.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-300 transition-colors hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Stats</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-rose-200">Clear local progress?</span>
              <button
                type="button"
                onClick={() => {
                  onResetStats();
                  setConfirmReset(false);
                }}
                className="min-h-[38px] rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[38px] rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[#2D8CFF] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-sky-400 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
