import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Dices, Flame, Hand, Landmark, Sparkles } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface FarklePlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  totalScore: number;
}

interface DieState {
  id: number;
  value: 1 | 2 | 3 | 4 | 5 | 6;
  locked: boolean; // locked from earlier roll in this turn
  selected: boolean; // selected from current roll
  angle: number;
}

const TARGET_SCORE = 2500;

function scoreDiceSelection(values: number[]): { points: number; allUsed: boolean; label: string } {
  if (values.length === 0) return { points: 0, allUsed: false, label: '' };
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of values) counts[v] += 1;

  if (values.length === 6 && counts.slice(1).every((c) => c === 1)) {
    return { points: 1500, allUsed: true, label: 'Straight 1-6!' };
  }

  if (values.length === 6 && counts.filter((c) => c === 2).length === 3) {
    return { points: 1500, allUsed: true, label: 'Three Pairs!' };
  }

  if (values.length === 6 && counts.filter((c) => c === 3).length === 2) {
    return { points: 2500, allUsed: true, label: 'Double Triplets!' };
  }

  let pts = 0;
  let used = 0;
  const labels: string[] = [];

  for (let face = 1; face <= 6; face++) {
    const c = counts[face];
    if (c >= 3) {
      const baseThree = face === 1 ? 1000 : face * 100;
      const mult = c === 3 ? 1 : c === 4 ? 2 : c === 5 ? 4 : 6;
      pts += baseThree * mult;
      used += c;
      labels.push(`${c}×${face}`);
      counts[face] = 0;
    }
  }

  if (counts[1] > 0) {
    pts += counts[1] * 100;
    used += counts[1];
    labels.push(`${counts[1]}×1`);
    counts[1] = 0;
  }
  if (counts[5] > 0) {
    pts += counts[5] * 50;
    used += counts[5];
    labels.push(`${counts[5]}×5`);
    counts[5] = 0;
  }

  return {
    points: pts,
    allUsed: used === values.length && pts > 0,
    label: labels.join(' + '),
  };
}

function hasAnyScoringDice(values: number[]): boolean {
  if (values.length === 0) return false;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of values) counts[v] += 1;
  if (counts[1] > 0 || counts[5] > 0) return true;
  if (values.length === 6 && counts.slice(1).every((c) => c === 1)) return true;
  if (values.length === 6 && counts.filter((c) => c === 2).length === 3) return true;
  return counts.some((c) => c >= 3);
}

function createInitialDice(): DieState[] {
  return Array.from({ length: 6 }, (_, idx) => ({
    id: idx,
    value: ((idx % 6) + 1) as 1 | 2 | 3 | 4 | 5 | 6,
    locked: false,
    selected: false,
    angle: (idx % 2 === 0 ? 1 : -1) * (2 + idx),
  }));
}

const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export const FarkleGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const [matchSeed, setMatchSeed] = useState(0);
  const [players, setPlayers] = useState<FarklePlayer[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [dice, setDice] = useState<DieState[]>(createInitialDice);
  const [turnBank, setTurnBank] = useState(0);
  const [hasRolledThisTurn, setHasRolledThisTurn] = useState(false);
  const [isRollingAnim, setIsRollingAnim] = useState(false);
  const [statusBanner, setStatusBanner] = useState('Tap ROLL to cast 6 arcade dice!');
  const [farkleBustFlash, setFarkleBustFlash] = useState(false);
  const [hotDiceFlash, setHotDiceFlash] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPad, setPressedPad] = useState<number | null>(null);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;
  const timersRef = useRef<number[]>([]);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => clearAllTimers, [clearAllTimers]);

  useEffect(() => {
    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const roster: FarklePlayer[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      roster.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        totalScore: 0,
      });
    }
    setPlayers(roster);
    setActiveIdx(0);
    setDice(createInitialDice());
    setTurnBank(0);
    setHasRolledThisTurn(false);
    setIsRollingAnim(false);
    setFarkleBustFlash(false);
    setHotDiceFlash(false);
    setStatusBanner(`${roster[0].name}: Tap ROLL to begin!`);
    setResult(null);
  }, [matchSeed, playerCount]);

  const activePlayer = players[activeIdx];

  const selectionEval = useMemo(() => {
    const selectedVals = dice.filter((d) => !d.locked && d.selected).map((d) => d.value);
    return scoreDiceSelection(selectedVals);
  }, [dice]);

  const pendingTurnTotal = turnBank + (selectionEval.allUsed ? selectionEval.points : 0);

  const remainingAfterSelection = useMemo(() => {
    const freeTotal = dice.filter((d) => !d.locked).length;
    const selectedCount = selectionEval.allUsed
      ? dice.filter((d) => !d.locked && d.selected).length
      : 0;
    const left = freeTotal - selectedCount;
    return left === 0 ? 6 : left;
  }, [dice, selectionEval.allUsed]);

  const isWillTriggerHotDice = useMemo(() => {
    if (!hasRolledThisTurn || !selectionEval.allUsed) return false;
    const unlockedCount = dice.filter((d) => !d.locked).length;
    const selectedCount = dice.filter((d) => !d.locked && d.selected).length;
    return unlockedCount > 0 && selectedCount === unlockedCount;
  }, [dice, hasRolledThisTurn, selectionEval.allUsed]);

  const finishGameWithWinner = useCallback(
    (finalPlayers: FarklePlayer[]) => {
      const topScore = Math.max(...finalPlayers.map((p) => p.totalScore));
      const winners = finalPlayers.filter((p) => p.totalScore === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins Farkle!` : 'Farkle High-Roller Draw!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: FarklePlayer) => p.totalScore === topScore;

      if (selectedMode === '2v2') {
        const teamA = finalPlayers
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((sum, p) => sum + p.totalScore, 0);
        const teamB = finalPlayers
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((sum, p) => sum + p.totalScore, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (p) => p.id === 1 || p.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (p) => p.id === 2 || p.id === 4;
        } else {
          headline = `2v2 Farkle Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: `Target ${TARGET_SCORE.toLocaleString()} pts reached!`,
        winningHumanIds,
        entries: finalPlayers.map((p) => ({
          slotId: p.id,
          name:
            selectedMode === '2v2'
              ? `${p.name} · Team ${p.id === 1 || p.id === 3 ? 'A' : 'B'}`
              : p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.totalScore.toLocaleString()} PTS`,
          numericScore: p.totalScore,
          isWinner: isTeamWinner(p),
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    },
    [onMatchComplete, selectedMode]
  );

  const advanceTurn = useCallback(
    (nextPlayers?: FarklePlayer[]) => {
      const list = nextPlayers ?? players;
      if (list.length === 0) return;
      const nextIdx = (activeIdx + 1) % list.length;
      setActiveIdx(nextIdx);
      setDice(createInitialDice());
      setTurnBank(0);
      setHasRolledThisTurn(false);
      setFarkleBustFlash(false);
      setHotDiceFlash(false);
      setStatusBanner(`${list[nextIdx].name}'s Turn — Tap ROLL!`);
    },
    [activeIdx, players]
  );

  const handleToggleDie = useCallback(
    (dieId: number) => {
      if (isPausedRef.current || isRollingAnim || !hasRolledThisTurn || resultRef.current) return;
      if (activePlayer?.isAi) return;
      setDice((prev) =>
        prev.map((d) => {
          if (d.id !== dieId || d.locked) return d;
          soundEngine.playDiceLock(!d.selected);
          return { ...d, selected: !d.selected };
        })
      );
    },
    [activePlayer?.isAi, hasRolledThisTurn, isRollingAnim]
  );

  const handleRoll = useCallback(() => {
    if (isPausedRef.current || isRollingAnim || resultRef.current || !activePlayer) return;

    let nextBank = turnBank;
    let nextDice = dice.map((d) => ({ ...d }));

    if (hasRolledThisTurn) {
      const chosen = nextDice.filter((d) => !d.locked && d.selected);
      const evalRes = scoreDiceSelection(chosen.map((d) => d.value));
      if (!evalRes.allUsed || evalRes.points <= 0) {
        soundEngine.playLocked();
        setStatusBanner('Select valid scoring dice (1s, 5s, triples...) first!');
        return;
      }
      nextBank += evalRes.points;
      nextDice = nextDice.map((d) => (d.selected ? { ...d, locked: true, selected: false } : d));

      if (nextDice.every((d) => d.locked)) {
        nextDice = nextDice.map((d) => ({ ...d, locked: false, selected: false }));
        setHotDiceFlash(true);
        soundEngine.playPowerUp();
      } else {
        setHotDiceFlash(false);
      }
    }

    setTurnBank(nextBank);
    setIsRollingAnim(true);
    setHasRolledThisTurn(true);
    setStatusBanner(`${activePlayer.name} rolling...`);
    soundEngine.playDiceRoll();

    const rollTid = window.setTimeout(() => {
      if (resultRef.current) return;
      const rolledDice = nextDice.map((d) =>
        d.locked
          ? d
          : {
              ...d,
              value: (1 + Math.floor(Math.random() * 6)) as 1 | 2 | 3 | 4 | 5 | 6,
              selected: false,
              angle: (Math.random() - 0.5) * 14,
            }
      );

      const freeValues = rolledDice.filter((d) => !d.locked).map((d) => d.value);
      const canScore = hasAnyScoringDice(freeValues);

      setDice(rolledDice);
      setIsRollingAnim(false);

      if (!canScore) {
        setFarkleBustFlash(true);
        setTurnBank(0);
        setStatusBanner('FARKLE! No scoring dice — Turn Lost!');
        soundEngine.playFarkleBust();
        const bustTid = window.setTimeout(() => {
          if (resultRef.current) return;
          advanceTurn();
        }, 1250);
        timersRef.current.push(bustTid);
      } else {
        setStatusBanner(
          nextBank > 0
            ? `Turn Pot: ${nextBank} · Tap scoring dice, then ROLL or BANK!`
            : 'Tap scoring dice (1s, 5s, triples), then ROLL or BANK!'
        );
      }
    }, 340);
    timersRef.current.push(rollTid);
  }, [activePlayer, advanceTurn, dice, hasRolledThisTurn, isRollingAnim, turnBank]);

  const handleBank = useCallback(() => {
    if (isPausedRef.current || isRollingAnim || !hasRolledThisTurn || resultRef.current || !activePlayer)
      return;

    const chosen = dice.filter((d) => !d.locked && d.selected);
    const evalRes = scoreDiceSelection(chosen.map((d) => d.value));

    if (chosen.length > 0 && !evalRes.allUsed) {
      soundEngine.playLocked();
      setStatusBanner('Deselect non-scoring dice before banking!');
      return;
    }

    const bankAmount = turnBank + evalRes.points;
    if (bankAmount <= 0) {
      soundEngine.playLocked();
      setStatusBanner('Select at least 1 scoring die to bank points!');
      return;
    }

    soundEngine.playBankPoints();
    const updatedPlayers = players.map((p, idx) =>
      idx === activeIdx ? { ...p, totalScore: p.totalScore + bankAmount } : p
    );
    setPlayers(updatedPlayers);

    if (updatedPlayers[activeIdx].totalScore >= TARGET_SCORE) {
      finishGameWithWinner(updatedPlayers);
    } else {
      setStatusBanner(`${activePlayer.name} banked +${bankAmount} pts!`);
      const bankTid = window.setTimeout(() => {
        if (resultRef.current) return;
        advanceTurn(updatedPlayers);
      }, 650);
      timersRef.current.push(bankTid);
    }
  }, [
    activeIdx,
    activePlayer,
    advanceTurn,
    dice,
    finishGameWithWinner,
    hasRolledThisTurn,
    isRollingAnim,
    players,
    turnBank,
  ]);

  const handleAutoPickScoring = useCallback(() => {
    if (isPausedRef.current || isRollingAnim || !hasRolledThisTurn || resultRef.current) return;
    if (activePlayer?.isAi) return;

    const free = dice.filter((d) => !d.locked);
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const d of free) counts[d.value] += 1;

    const fullCheck = scoreDiceSelection(free.map((d) => d.value));
    if (fullCheck.allUsed) {
      soundEngine.playDiceLock(true);
      setDice((prev) => prev.map((d) => (d.locked ? d : { ...d, selected: true })));
      return;
    }

    soundEngine.playDiceLock(true);
    setDice((prev) =>
      prev.map((d) => {
        if (d.locked) return d;
        const shouldPick = d.value === 1 || d.value === 5 || counts[d.value] >= 3;
        return { ...d, selected: shouldPick };
      })
    );
  }, [activePlayer?.isAi, dice, hasRolledThisTurn, isRollingAnim]);

  useEffect(() => {
    if (!activePlayer || !activePlayer.isAi || result || isPaused || isRollingAnim || farkleBustFlash) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (!hasRolledThisTurn) {
        handleRoll();
        return;
      }

      const free = dice.filter((d) => !d.locked);
      const selected = free.filter((d) => d.selected);

      if (selected.length === 0) {
        const fullEval = scoreDiceSelection(free.map((d) => d.value));
        const counts = [0, 0, 0, 0, 0, 0, 0];
        for (const d of free) counts[d.value] += 1;
        setDice((prev) =>
          prev.map((d) => {
            if (d.locked) return d;
            const pick = fullEval.allUsed || d.value === 1 || d.value === 5 || counts[d.value] >= 3;
            return { ...d, selected: pick };
          })
        );
        soundEngine.playDiceLock(true);
        return;
      }

      const evalSel = scoreDiceSelection(selected.map((d) => d.value));
      const newTotal = turnBank + evalSel.points;
      const diceLeftAfter = free.length - selected.length;

      if (newTotal >= 400 || (diceLeftAfter > 0 && diceLeftAfter <= 2 && newTotal >= 250)) {
        handleBank();
      } else {
        handleRoll();
      }
    }, 620);

    return () => window.clearTimeout(timer);
  }, [
    activePlayer,
    dice,
    farkleBustFlash,
    handleBank,
    handleRoll,
    hasRolledThisTurn,
    isPaused,
    isRollingAnim,
    result,
    turnBank,
  ]);

  const togglePause = useCallback(() => {
    if (resultRef.current) return;
    soundEngine.playClick();
    setIsPaused((prev) => {
      const next = !prev;
      isPausedRef.current = next;
      return next;
    });
  }, []);

  const resumeMatch = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    clearAllTimers();
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
    setMatchSeed((s) => s + 1);
  }, [clearAllTimers]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (isPausedRef.current || resultRef.current || activePlayer?.isAi) return;
      if (k === ' ' || k === 'enter') {
        e.preventDefault();
        if (hasRolledThisTurn && !selectionEval.allUsed) {
          handleAutoPickScoring();
        } else {
          handleRoll();
        }
      } else if (k === 'b') {
        handleBank();
      } else if (k >= '1' && k <= '6') {
        handleToggleDie(Number(k) - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePlayer?.isAi,
    handleAutoPickScoring,
    handleBank,
    handleRoll,
    handleToggleDie,
    hasRolledThisTurn,
    selectionEval.allUsed,
    togglePause,
  ]);

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const p = players.find((pl) => pl.id === slotId);
    if (!p || p.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isMyTurn = activePlayer?.id === slotId;
    const pressed = pressedPad === slotId;

    return (
      <button
        key={slotId}
        type="button"
        disabled={!isMyTurn || isRollingAnim}
        onPointerDown={(e) => {
          e.preventDefault();
          soundEngine.unlockNow();
          setPressedPad(slotId);
          if (!isMyTurn) return;
          if (hasRolledThisTurn && !selectionEval.allUsed) {
            handleAutoPickScoring();
          } else {
            handleRoll();
          }
        }}
        onPointerUp={() => setPressedPad(null)}
        onPointerCancel={() => setPressedPad(null)}
        aria-label={`${slot.label} roll or select`}
        style={{
          ...(pressed || isMyTurn
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: isMyTurn ? 1 : 0.45,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Dices className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${p.totalScore} pts · ${
            !isMyTurn
              ? 'Wait'
              : hasRolledThisTurn && !selectionEval.allUsed
                ? 'Pick'
                : 'Roll!'
          }`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Farkle"
        subtitle={`First to ${TARGET_SCORE.toLocaleString()} pts wins · Pick 1s, 5s, Triples & Straights!`}
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {players.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  idx === activeIdx ? 'ring-2 ring-amber-400' : ''
                }`}
                style={{ borderColor: p.color }}
              >
                <span
                  className={`player-badge-round p${p.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {p.isAi ? 'AI' : `P${p.id}`}
                </span>
                <span>{p.totalScore.toLocaleString()}</span>
              </div>
            ))}
          </div>
        }
      />

      {/* Full-Viewport Emerald Velvet & Mahogany Tabletop with safe corner clearance */}
      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <div
          className="relative flex h-full w-full flex-col items-center justify-between px-4 sm:px-32 pt-5 pb-32 sm:py-7 shadow-[inset_0_0_96px_rgba(0,0,0,0.72)]"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, #176A45 0%, #0D3F29 58%, #062115 100%)',
          }}
        >
          {/* Active Turn, Pot & Risk Banner */}
          <div className="flex max-w-2xl flex-col items-center text-center px-2">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {activePlayer && (
                <span
                  className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-display text-xs sm:text-sm font-extrabold text-white shadow-md"
                  style={{
                    backgroundColor: `${activePlayer.color}38`,
                    borderColor: activePlayer.color,
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  <span>{activePlayer.name}</span>
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/55 bg-black/45 px-3.5 py-1 font-mono text-xs sm:text-sm font-extrabold text-amber-300 tabular-nums">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Turn Pot: {pendingTurnTotal.toLocaleString()} pts
              </span>

              {selectionEval.allUsed && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/60 bg-emerald-500/20 px-3 py-1 font-display text-xs font-extrabold text-emerald-200">
                  {isWillTriggerHotDice
                    ? `HOT DICE! +${selectionEval.points} (${selectionEval.label})`
                    : `+${selectionEval.points} (${selectionEval.label})`}
                </span>
              )}
            </div>

            <p
              className={`mt-2 font-display text-sm sm:text-base font-bold ${
                farkleBustFlash
                  ? 'text-rose-400'
                  : hotDiceFlash || isWillTriggerHotDice
                    ? 'text-amber-300'
                    : 'text-emerald-100'
              }`}
            >
              {statusBanner}
            </p>
          </div>

          {/* 6 Rich 3D-Beveled Tactile Arcade Dice */}
          <div className="grid grid-cols-3 gap-3 sm:gap-5 md:grid-cols-6">
            {dice.map((die) => {
              const pips = PIP_POSITIONS[die.value];
              const isSelected = die.selected;
              const isLocked = die.locked;

              return (
                <button
                  key={die.id}
                  type="button"
                  disabled={isLocked || !hasRolledThisTurn || isRollingAnim || activePlayer?.isAi}
                  onClick={() => handleToggleDie(die.id)}
                  style={{
                    transform:
                      isRollingAnim && !isLocked
                        ? `rotate(${die.angle * 9}deg) scale(1.06)`
                        : `rotate(${isLocked ? 0 : die.angle}deg) translateY(${isSelected ? '-10px' : '0px'})`,
                  }}
                  aria-label={`Die ${die.id + 1}: value ${die.value}`}
                  className={`group relative flex h-[84px] w-[84px] sm:h-28 sm:w-28 lg:h-[120px] lg:w-[120px] items-center justify-center rounded-2xl transition-all duration-150 select-none ${
                    isLocked
                      ? 'cursor-default opacity-45 ring-2 ring-emerald-400/60'
                      : isSelected
                        ? 'cursor-pointer ring-4 ring-amber-300 shadow-[0_16px_34px_rgba(251,191,36,0.52)]'
                        : hasRolledThisTurn && !activePlayer?.isAi
                          ? 'cursor-pointer hover:-translate-y-1.5 shadow-[0_12px_28px_rgba(0,0,0,0.58)]'
                          : 'cursor-default shadow-[0_12px_28px_rgba(0,0,0,0.48)]'
                  }`}
                >
                  <div
                    className="relative h-full w-full rounded-2xl border-2 p-2.5"
                    style={{
                      background: isSelected
                        ? 'linear-gradient(145deg, #FEF9C3 0%, #FDE047 65%, #D97706 100%)'
                        : 'linear-gradient(145deg, #FFFFFF 0%, #F1F5F9 65%, #CBD5E1 100%)',
                      borderColor: isSelected ? '#FEF08A' : '#090514',
                      boxShadow:
                        'inset 0 4px 8px rgba(255,255,255,0.95), inset 0 -6px 10px rgba(15,23,42,0.24)',
                    }}
                  >
                    {pips.map(([px, py], i) => (
                      <span
                        key={i}
                        style={{
                          left: `${px}%`,
                          top: `${py}%`,
                          transform: 'translate(-50%, -50%)',
                          background:
                            die.value === 1
                              ? 'radial-gradient(circle at 35% 35%, #FB7185, #BE123C)'
                              : die.value === 5
                                ? 'radial-gradient(circle at 35% 35%, #38BDF8, #0369A1)'
                                : 'radial-gradient(circle at 35% 35%, #334155, #090D16)',
                        }}
                        className={`absolute rounded-full shadow-[inset_0_2px_3px_rgba(0,0,0,0.65)] ${
                          die.value === 1
                            ? 'h-4 w-4 sm:h-5 sm:w-5 lg:h-6 lg:w-6'
                            : 'h-3 w-3 sm:h-4 sm:w-4'
                        }`}
                      />
                    ))}

                    {isLocked && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Center Tray Action Buttons + Risk & Scoring Reference */}
          <div className="flex w-full max-w-xl flex-col items-center gap-2.5">
            {hasRolledThisTurn && !farkleBustFlash && !activePlayer?.isAi && (
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-100/90">
                {remainingAfterSelection <= 2 && !isWillTriggerHotDice ? (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                )}
                <span>
                  {isWillTriggerHotDice
                    ? 'Hot Dice Ready! Rolling grants 6 fresh dice!'
                    : remainingAfterSelection <= 2
                      ? `${remainingAfterSelection} free ${remainingAfterSelection === 1 ? 'die' : 'dice'} left (High Risk!)`
                      : `${remainingAfterSelection} free dice available to roll`}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={Boolean(activePlayer?.isAi) || isRollingAnim || farkleBustFlash}
                onClick={handleRoll}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-amber-300/70 bg-gradient-to-r from-[#F59E0B] via-[#FACC15] to-[#FB923C] px-5 py-2.5 font-display text-sm sm:text-base font-extrabold text-slate-950 shadow-[0_8px_24px_rgba(250,204,21,0.4)] transition-transform hover:scale-[1.03] active:scale-[0.98] disabled:opacity-45 cursor-pointer"
              >
                <Dices className="h-4 w-4" />
                <span>
                  {!hasRolledThisTurn
                    ? 'Roll 6 Dice'
                    : isWillTriggerHotDice
                      ? 'Hot Dice! Roll 6'
                      : `Roll ${remainingAfterSelection}`}
                </span>
              </button>

              {hasRolledThisTurn && !selectionEval.allUsed && !activePlayer?.isAi && (
                <button
                  type="button"
                  disabled={isRollingAnim || farkleBustFlash}
                  onClick={handleAutoPickScoring}
                  className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-sky-300/60 bg-sky-500/20 px-4 py-2.5 font-display text-xs sm:text-sm font-bold text-sky-100 hover:bg-sky-500/35 cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 text-sky-300" />
                  <span>Auto Pick</span>
                </button>
              )}

              <button
                type="button"
                disabled={
                  Boolean(activePlayer?.isAi) ||
                  isRollingAnim ||
                  !hasRolledThisTurn ||
                  pendingTurnTotal <= 0 ||
                  farkleBustFlash
                }
                onClick={handleBank}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-emerald-300/70 bg-gradient-to-r from-[#10B981] to-[#22C55E] px-5 py-2.5 font-display text-sm sm:text-base font-extrabold text-slate-950 shadow-[0_8px_24px_rgba(34,197,94,0.38)] transition-transform hover:scale-[1.03] active:scale-[0.98] disabled:opacity-45 cursor-pointer"
              >
                <Landmark className="h-4 w-4" />
                <span>Bank {pendingTurnTotal}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-semibold text-emerald-100/80">
              <span>1 = 100</span>
              <span>·</span>
              <span>5 = 50</span>
              <span>·</span>
              <span>3×Face = 100×Face (3×1 = 1000)</span>
              <span>·</span>
              <span>1–6 Straight / 3 Pairs = 1500</span>
            </div>
          </div>
        </div>

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderRoundCorner(3, 'absolute top-2.5 left-2.5')}
            {renderRoundCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Farkle"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Farkle"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
