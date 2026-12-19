import React, { useState } from 'react';
import { ArrowLeft, Crown, Dices, Gift, RotateCcw, Sparkles, Swords, Trophy } from 'lucide-react';
import { GAMES_CATALOG, PLAYER_SLOTS } from '../../data/games';
import { useGameModeContext } from './modeContext';
import { adController } from '../../services/ads';
import { multiplayerService } from '../../services/multiplayer';
import { MatchResult } from './types';

interface GameResultOverlayProps {
  gameTitle: string;
  result: MatchResult;
  onPlayAgain: () => void;
  onSurpriseNext: () => void;
  onBackToLobby: () => void;
  showRemoteResult?: boolean;
}

export const GameResultOverlay: React.FC<GameResultOverlayProps> = ({
  gameTitle,
  result,
  onPlayAgain,
  onSurpriseNext,
  onBackToLobby,
  showRemoteResult = false,
}) => {
  const {
    selectedMode,
    partyRun,
    onRestartPartyRun,
    winStreaks,
    lastWinCallout,
    canClaimRewardedBonus,
    onClaimRewardedBonus,
  } = useGameModeContext();
  const [rewardState, setRewardState] = useState<'idle' | 'loading' | 'claimed' | 'unavailable'>('idle');
  const rewardedAvailable = canClaimRewardedBonus || adController.canShowRewarded();
  const sorted = [...result.entries].sort((a, b) => b.numericScore - a.numericScore);
  const currentGameId = GAMES_CATALOG.find((game) => game.title === gameTitle)?.id;
  const roomState = multiplayerService.getState();
  const isOnlineGuest = roomState.active && !roomState.isHost;
  const isOrphanedGuest = isOnlineGuest && roomState.status === 'error';

  // A guest must never display a locally calculated winner/score. Wait for the
  // host's authoritative match:complete packet, which is rendered by App.
  if (isOnlineGuest && !isOrphanedGuest && !showRemoteResult) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-40 flex items-center justify-center bg-[#141824]/75 px-5 text-center backdrop-blur-md"
        style={{
          paddingTop: 'max(1rem, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))',
          paddingBottom: 'max(1rem, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))',
        }}
      >
        <div className="w-full max-w-sm rounded-2xl border border-amber-500/45 bg-[#FAF7F0] p-6 text-[#141824] shadow-2xl">
          <div className="text-3xl" aria-hidden="true">⌛</div>
          <h2 className="mt-3 font-display text-xl font-extrabold">Match Finished</h2>
          <p className="mt-2 text-sm font-medium text-slate-600">
            Waiting for the host to confirm the final winner and score…
          </p>
        </div>
      </div>
    );
  }

  const is2v2 = selectedMode === '2v2';
  const isPartyActive = partyRun.active;
  const isPartyFinal = isPartyActive && partyRun.round >= partyRun.totalRounds;

  // Compute 2v2 Team Clash totals (Team A: P1+P3 vs Team B: P2+P4)
  const teamAEntries = result.entries.filter((e) => e.slotId === 1 || e.slotId === 3);
  const teamBEntries = result.entries.filter((e) => e.slotId === 2 || e.slotId === 4);
  const teamAScore = teamAEntries.reduce((sum, e) => sum + e.numericScore, 0);
  const teamBScore = teamBEntries.reduce((sum, e) => sum + e.numericScore, 0);
  const teamAWins = teamAEntries.some((e) => e.isWinner) && !teamBEntries.some((e) => e.isWinner)
    ? true
    : teamBEntries.some((e) => e.isWinner) && !teamAEntries.some((e) => e.isWinner)
      ? false
      : teamAScore >= teamBScore;
  const is2v2Tie =
    teamAScore === teamBScore &&
    teamAEntries.some((e) => e.isWinner) === teamBEntries.some((e) => e.isWinner);

  // Party Mode cumulative standings
  const partyStandings = PLAYER_SLOTS.map((slot) => ({
    slot,
    points: partyRun.points[slot.id] ?? 0,
  })).sort((a, b) => b.points - a.points);
  const topPartyScore = partyStandings[0]?.points ?? 0;
  const partyLeaders = partyStandings.filter((s) => s.points === topPartyScore);

  const nextPartyGameId =
    isPartyActive && !isPartyFinal ? partyRun.queue[partyRun.round] : undefined;
  const nextPartyGameTitle = nextPartyGameId
    ? GAMES_CATALOG.find((g) => g.id === nextPartyGameId)?.title ?? 'Next Game'
    : 'Next Game';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-result-title"
      style={{
        paddingTop: 'max(1rem, var(--safe-area-inset-top, env(safe-area-inset-top, 0px)))',
        paddingBottom: 'max(1rem, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))',
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#141824]/50 px-4 backdrop-blur-md"
    >
      <div
        style={{ maxHeight: 'calc(100dvh - max(2rem, var(--safe-area-inset-top, env(safe-area-inset-top, 0px))) - max(2rem, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))))' }}
        className="animate-screen-enter arcade-scroll w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-amber-500/45 bg-[#FAF7F0] p-5 sm:p-6 shadow-[0_24px_70px_rgba(20,24,36,0.32)]"
      >
        {/* Winner Header */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-13 w-13 items-center justify-center rounded-2xl border border-amber-500/45 bg-gradient-to-br from-amber-200 to-orange-100 shadow-sm">
            {isPartyActive ? (
              <Sparkles className="h-6 w-6 text-amber-700" aria-hidden="true" />
            ) : is2v2 ? (
              <Swords className="h-6 w-6 text-indigo-700" aria-hidden="true" />
            ) : (
              <Crown className="h-6 w-6 text-amber-700" aria-hidden="true" />
            )}
          </div>

          <div className="mt-3 text-xs font-extrabold uppercase tracking-wider text-amber-700 tabular-nums">
            {isPartyActive
              ? `Party Mode · Round ${partyRun.round} of ${partyRun.totalRounds} · ${gameTitle}`
              : is2v2
                ? `${gameTitle} · 2 vs 2 Team Clash`
                : `${gameTitle} · Match Complete`}
          </div>

          <h2
            id="match-result-title"
            className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-[#141824]"
          >
            {isPartyFinal
              ? partyLeaders.length > 1
                ? 'Party Cup Draw!'
                : `${partyLeaders[0].slot.label} (${partyLeaders[0].slot.colorName}) Wins the Party!`
              : result.headline}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isPartyFinal
              ? `Final standings across ${partyRun.totalRounds} party games`
              : result.subline}
          </p>
          {!isPartyFinal && lastWinCallout && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-amber-500/55 bg-gradient-to-r from-amber-100 via-orange-50 to-amber-100 px-3 py-1 font-display text-xs font-extrabold text-amber-950 shadow-xs">
              <span>{lastWinCallout}</span>
            </div>
          )}
          {!isPartyFinal && result.highlights && result.highlights.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
              {result.highlights.map((item) => (
                <span
                  key={item}
                  className="rounded-lg border border-amber-500/35 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950"
                >
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 2 vs 2 Team Clash Banner */}
        {is2v2 && (
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div
              className={`rounded-xl border p-3 ${
                is2v2Tie || teamAWins
                  ? 'border-purple-500/60 bg-purple-50 shadow-sm'
                  : 'border-stone-900/12 bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-extrabold text-purple-900">
                <span>TEAM A (P1+P3)</span>
                {!is2v2Tie && teamAWins && <Trophy className="h-3.5 w-3.5 text-amber-600" />}
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#141824] tabular-nums">
                {teamAScore} pts
              </div>
            </div>

            <div
              className={`rounded-xl border p-3 ${
                is2v2Tie || !teamAWins
                  ? 'border-sky-500/60 bg-sky-50 shadow-sm'
                  : 'border-stone-900/12 bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-extrabold text-sky-900">
                <span>TEAM B (P2+P4)</span>
                {!is2v2Tie && !teamAWins && <Trophy className="h-3.5 w-3.5 text-amber-600" />}
              </div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#141824] tabular-nums">
                {teamBScore} pts
              </div>
            </div>
          </div>
        )}

        {/* Party Mode Cumulative Cup Standings */}
        {isPartyActive && (
          <div className="mt-4 rounded-xl border border-amber-500/35 bg-[#F2ECE0] p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-800">
              <span>Party Cup Standings</span>
              <span className="tabular-nums">
                Round {partyRun.round}/{partyRun.totalRounds}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {partyStandings.map(({ slot, points }, idx) => (
                <div
                  key={slot.id}
                  className={`flex flex-col items-center rounded-lg border px-2 py-2 ${
                    idx === 0
                      ? 'border-amber-500/60 bg-amber-100/75'
                      : 'border-stone-900/10 bg-white'
                  }`}
                >
                  <span
                    className={`player-badge-round p${slot.id} flex h-7 w-7 items-center justify-center font-display text-[11px] font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {slot.label}
                  </span>
                  <span className="mt-1 font-mono text-sm font-extrabold text-[#141824] tabular-nums">
                    {points}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">pts</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Round Scoreboard */}
        <div className="mt-4 space-y-2">
          {sorted.map((entry, idx) => (
            <div
              key={`${entry.slotId}-${entry.name}`}
              className={`flex items-center justify-between rounded-xl border px-4 py-2.5 transition-colors ${
                entry.isWinner
                  ? 'border-amber-500/65 bg-amber-100/70'
                  : 'border-stone-900/12 bg-white'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-bold text-slate-500 w-4">
                  #{idx + 1}
                </span>
                <span
                  className={`player-badge-round p${entry.slotId} flex h-8 w-8 items-center justify-center font-display text-xs font-extrabold`}
                  style={{
                    color: entry.slotId === 4 ? '#422006' : entry.slotId === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {entry.isAi ? 'AI' : `P${entry.slotId}`}
                </span>
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[#141824]">
                    <span>{entry.name}</span>
                    {entry.isWinner && (
                      <Trophy className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    )}
                    {(winStreaks[entry.slotId] ?? 0) >= 2 && (
                      <span className="rounded-md bg-amber-200/85 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                        🔥 {winStreaks[entry.slotId]}x
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <span className="font-mono text-sm sm:text-base font-bold tabular-nums text-[#141824]">
                {entry.scoreLabel}
              </span>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {!isPartyFinal ? (
            <button
              type="button"
              disabled={isOnlineGuest}
              onClick={() => {
                adController.markMatchStarted();
                if (currentGameId) multiplayerService.syncRematch(currentGameId);
                onPlayAgain();
              }}
              className="btn-play-metallic inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-display text-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Rematch</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRestartPartyRun}
              disabled={isOnlineGuest}
              className="btn-play-metallic inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-display text-sm cursor-pointer"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>New Party Run</span>
            </button>
          )}

          {isPartyFinal ? (
            <button
              type="button"
              disabled={isOnlineGuest}
              onClick={onSurpriseNext}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-stone-900/15 bg-white px-4 py-2.5 font-display text-sm font-extrabold text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Dices className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <span>Freeplay Random</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSurpriseNext}
              disabled={isOnlineGuest}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-stone-900/15 bg-white px-4 py-2.5 font-display text-sm font-extrabold text-[#141824] shadow-xs transition-colors hover:border-amber-500 hover:bg-amber-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isPartyActive ? (
                <>
                  <Sparkles className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span className="truncate">Next: {nextPartyGameTitle}</span>
                </>
              ) : (
                <>
                  <Dices className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span>Surprise Next Game</span>
                </>
              )}
            </button>
          )}
        </div>

        {isOnlineGuest && (
          <p className="mt-3 text-center text-xs font-semibold text-slate-500">
            {isOrphanedGuest
              ? 'The room creator disconnected. Leave this room to continue.'
              : 'Waiting for the host to choose the next action…'}
          </p>
        )}

        {rewardedAvailable && (
          <button
            type="button"
            disabled={rewardState === 'loading' || rewardState === 'claimed'}
            onClick={() => {
              if (rewardState === 'loading' || rewardState === 'claimed') return;
              setRewardState('loading');
              void onClaimRewardedBonus('bonus_trophy', () => {
                setRewardState('claimed');
              })
                .then((outcome) => {
                  if (outcome.status !== 'rewarded') {
                    setRewardState('unavailable');
                  }
                })
                .catch(() => {
                  setRewardState('unavailable');
                });
            }}
            className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-500/45 bg-amber-100/75 px-4 py-2 text-xs sm:text-sm font-extrabold text-amber-950 transition-colors hover:bg-amber-200/80 disabled:opacity-70 cursor-pointer"
          >
            <Gift className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <span>
              {rewardState === 'claimed'
                ? 'Bonus Trophy Granted!'
                : rewardState === 'loading'
                  ? 'Loading Bonus...'
                  : rewardState === 'unavailable'
                    ? 'No Bonus Available Right Now'
                    : 'Claim +1 Bonus Trophy'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onBackToLobby}
          disabled={isOnlineGuest && !isOrphanedGuest && !showRemoteResult}
          className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-stone-900/12 bg-[#EAE4D7] px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-[#E1D9C8] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Lobby</span>
        </button>
      </div>
    </div>
  );
};
