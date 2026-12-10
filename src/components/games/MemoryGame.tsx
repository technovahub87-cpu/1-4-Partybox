import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  Flame,
  Gem,
  Hand,
  Moon,
  Shield,
  Sparkles,
  Sun,
  Trophy,
  Zap,
} from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface GemSymbolDef {
  key: string;
  label: string;
  primaryHex: string;
  bgHex: string;
  glowRgba: string;
  Icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
}

const GEM_SYMBOLS: GemSymbolDef[] = [
  {
    key: 'ruby-flame',
    label: 'Ruby Flame',
    primaryHex: '#FB7185',
    bgHex: '#3B0E1E',
    glowRgba: 'rgba(251,113,133,0.45)',
    Icon: Flame,
  },
  {
    key: 'sapphire-gem',
    label: 'Sapphire Gem',
    primaryHex: '#38BDF8',
    bgHex: '#0A253B',
    glowRgba: 'rgba(56,189,248,0.45)',
    Icon: Gem,
  },
  {
    key: 'emerald-crown',
    label: 'Emerald Crown',
    primaryHex: '#4ADE80',
    bgHex: '#0B2D1A',
    glowRgba: 'rgba(74,222,128,0.45)',
    Icon: Crown,
  },
  {
    key: 'solar-sun',
    label: 'Solar Sun',
    primaryHex: '#FACC15',
    bgHex: '#332208',
    glowRgba: 'rgba(250,204,21,0.45)',
    Icon: Sun,
  },
  {
    key: 'amethyst-moon',
    label: 'Amethyst Moon',
    primaryHex: '#C084FC',
    bgHex: '#27123E',
    glowRgba: 'rgba(192,132,252,0.45)',
    Icon: Moon,
  },
  {
    key: 'cobalt-bolt',
    label: 'Cobalt Bolt',
    primaryHex: '#22D3EE',
    bgHex: '#082A36',
    glowRgba: 'rgba(34,211,238,0.45)',
    Icon: Zap,
  },
  {
    key: 'gold-trophy',
    label: 'Gold Trophy',
    primaryHex: '#F59E0B',
    bgHex: '#301A08',
    glowRgba: 'rgba(245,158,11,0.45)',
    Icon: Trophy,
  },
  {
    key: 'prism-shield',
    label: 'Prism Shield',
    primaryHex: '#F472B6',
    bgHex: '#35102C',
    glowRgba: 'rgba(244,114,182,0.45)',
    Icon: Shield,
  },
];

interface TileCard {
  uid: number;
  symbolKey: string;
  matchedBySlot: 1 | 2 | 3 | 4 | null;
}

interface ParticipantState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  score: number;
  streak: number;
}

function createShuffledDeck(): TileCard[] {
  const doubled = [...GEM_SYMBOLS, ...GEM_SYMBOLS].map((sym, idx) => ({
    uid: idx,
    symbolKey: sym.key,
    matchedBySlot: null,
  }));
  for (let i = doubled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [doubled[i], doubled[j]] = [doubled[j], doubled[i]];
  }
  return doubled;
}

export const MemoryGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const totalParticipants = playerCount === 1 ? 2 : playerCount;

  const initialParticipants = useMemo<ParticipantState[]>(() => {
    return Array.from({ length: totalParticipants }, (_, idx) => {
      const slot = PLAYER_SLOTS[idx];
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        score: 0,
        streak: 0,
      };
    });
  }, [playerCount, totalParticipants]);

  const [cards, setCards] = useState<TileCard[]>(() => createShuffledDeck());
  const [participants, setParticipants] = useState<ParticipantState[]>(initialParticipants);
  const [turnIndex, setTurnIndex] = useState(0);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [lockedBoard, setLockedBoard] = useState(false);
  const [cursors, setCursors] = useState<Record<number, number>>({ 1: 0, 2: 3, 3: 12, 4: 15 });
  const [matchBanner, setMatchBanner] = useState<string>('');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  // Track cards seen for smart AI opponent
  const aiMemoryRef = useRef<Map<number, string>>(new Map());
  const timersRef = useRef<number[]>([]);
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});

  const isPausedRef = useRef(false);
  isPausedRef.current = isPaused;
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const activePlayer = participants[turnIndex] ?? participants[0];

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const handleRestart = useCallback(() => {
    clearTimers();
    soundEngine.playClick();
    aiMemoryRef.current.clear();
    isPausedRef.current = false;
    setIsPaused(false);
    setResult(null);
    setCards(createShuffledDeck());
    setParticipants(initialParticipants);
    setTurnIndex(0);
    setFlippedIndices([]);
    setLockedBoard(false);
    setMatchBanner('');
  }, [clearTimers, initialParticipants]);

  const togglePause = useCallback(() => {
    if (resultRef.current) return;
    soundEngine.playClick();
    setIsPaused((prev) => !prev);
  }, []);

  const resumeMatch = useCallback(() => {
    soundEngine.playClick();
    setIsPaused(false);
  }, []);

  const finishGame = useCallback(
    (finalParticipants: ParticipantState[]) => {
      const topScore = Math.max(...finalParticipants.map((p) => p.score));
      const winners = finalParticipants.filter((p) => p.score === topScore);
      const matchResult: MatchResult = {
        headline:
          winners.length === 1 ? `${winners[0].name} Wins!` : 'Crystal Memory Draw!',
        subline: 'All 8 faceted crystal pairs uncovered.',
        winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.id),
        entries: finalParticipants.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS`,
          numericScore: p.score,
          isWinner: p.score === topScore,
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    },
    [onMatchComplete]
  );

  const flipCardAtIndex = useCallback(
    (cardIndex: number, fromAi = false) => {
      if (isPausedRef.current || resultRef.current || lockedBoard) return;
      if (!fromAi && activePlayer.isAi) return;

      const target = cards[cardIndex];
      if (!target || target.matchedBySlot !== null || flippedIndices.includes(cardIndex)) {
        return;
      }

      soundEngine.playCardFlip();
      aiMemoryRef.current.set(cardIndex, target.symbolKey);

      const nextFlipped = [...flippedIndices, cardIndex];
      setFlippedIndices(nextFlipped);

      if (nextFlipped.length < 2) return;

      setLockedBoard(true);
      const [firstIdx, secondIdx] = nextFlipped;
      const firstCard = cards[firstIdx];
      const secondCard = cards[secondIdx];

      if (firstCard.symbolKey === secondCard.symbolKey) {
        // Match!
        const nextStreak = activePlayer.streak + 1;
        const ptsAwarded = nextStreak >= 2 ? 2 : 1;
        soundEngine.playCardMatch(nextStreak);

        const nextParticipants = participants.map((p, idx) =>
          idx === turnIndex
            ? { ...p, score: p.score + ptsAwarded, streak: nextStreak }
            : p
        );
        const nextCards = cards.map((c, idx) =>
          idx === firstIdx || idx === secondIdx
            ? { ...c, matchedBySlot: activePlayer.id }
            : c
        );

        setMatchBanner(
          nextStreak >= 2
            ? `${activePlayer.isAi ? 'AI' : `P${activePlayer.id}`} COMBO +${ptsAwarded}!`
            : `${activePlayer.isAi ? 'AI' : `P${activePlayer.id}`} MATCH! +1`
        );

        const tId = window.setTimeout(() => {
          setCards(nextCards);
          setParticipants(nextParticipants);
          setFlippedIndices([]);
          setLockedBoard(false);
          setMatchBanner('');

          const allMatched = nextCards.every((c) => c.matchedBySlot !== null);
          if (allMatched) {
            finishGame(nextParticipants);
          }
        }, 480);
        timersRef.current.push(tId);
      } else {
        // Mismatch
        const tId = window.setTimeout(() => {
          soundEngine.playCardMismatch();
          setParticipants((prev) =>
            prev.map((p, idx) => (idx === turnIndex ? { ...p, streak: 0 } : p))
          );
          setFlippedIndices([]);
          setLockedBoard(false);
          setTurnIndex((prev) => (prev + 1) % participants.length);
        }, 720);
        timersRef.current.push(tId);
      }
    },
    [
      activePlayer,
      cards,
      finishGame,
      flippedIndices,
      lockedBoard,
      participants,
      turnIndex,
    ]
  );

  // Smart AI Turn Controller
  useEffect(() => {
    if (!activePlayer?.isAi || isPaused || result || lockedBoard) return;

    const unmatchedIndices = cards
      .map((c, idx) => (c.matchedBySlot === null && !flippedIndices.includes(idx) ? idx : -1))
      .filter((idx) => idx !== -1);

    if (unmatchedIndices.length === 0) return;

    const chooseAiPick = (): number => {
      // If 1 card is flipped, check if AI remembers its match
      if (flippedIndices.length === 1) {
        const openIdx = flippedIndices[0];
        const openSym = cards[openIdx].symbolKey;
        for (const idx of unmatchedIndices) {
          if (aiMemoryRef.current.get(idx) === openSym && Math.random() < 0.82) {
            return idx;
          }
        }
      } else if (flippedIndices.length === 0) {
        // Check if AI knows any pair
        const seenMap = new Map<string, number[]>();
        for (const idx of unmatchedIndices) {
          const sym = aiMemoryRef.current.get(idx);
          if (sym) {
            const list = seenMap.get(sym) ?? [];
            list.push(idx);
            seenMap.set(sym, list);
            if (list.length === 2 && Math.random() < 0.78) {
              return list[0];
            }
          }
        }
      }
      return unmatchedIndices[Math.floor(Math.random() * unmatchedIndices.length)];
    };

    const tId = window.setTimeout(() => {
      const pick = chooseAiPick();
      flipCardAtIndex(pick, true);
    }, 580);
    timersRef.current.push(tId);
  }, [activePlayer, cards, flipCardAtIndex, flippedIndices, isPaused, lockedBoard, result]);

  const moveCursor = useCallback((slotId: 1 | 2 | 3 | 4, dr: number, dc: number) => {
    setCursors((prev) => {
      const cur = prev[slotId] ?? 0;
      const r = (Math.floor(cur / 4) + dr + 4) % 4;
      const c = ((cur % 4) + dc + 4) % 4;
      return { ...prev, [slotId]: r * 4 + c };
    });
  }, []);

  // Desktop Keyboard Controls for Active Player
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (e.repeat || isPausedRef.current || resultRef.current) return;
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();

      const id = activePlayer.id;
      if (activePlayer.isAi) return;

      if (id === 1) {
        if (k === 'w') moveCursor(1, -1, 0);
        else if (k === 's') moveCursor(1, 1, 0);
        else if (k === 'a') moveCursor(1, 0, -1);
        else if (k === 'd') moveCursor(1, 0, 1);
        else if (k === ' ') flipCardAtIndex(cursors[1] ?? 0);
      } else if (id === 2) {
        if (k === 'arrowup') moveCursor(2, -1, 0);
        else if (k === 'arrowdown') moveCursor(2, 1, 0);
        else if (k === 'arrowleft') moveCursor(2, 0, -1);
        else if (k === 'arrowright') moveCursor(2, 0, 1);
        else if (k === 'enter') flipCardAtIndex(cursors[2] ?? 0);
      } else if (id === 3) {
        if (k === 'i') moveCursor(3, -1, 0);
        else if (k === 'k') moveCursor(3, 1, 0);
        else if (k === 'j') moveCursor(3, 0, -1);
        else if (k === 'l') moveCursor(3, 0, 1);
        else if (k === 'u') flipCardAtIndex(cursors[3] ?? 0);
      } else if (id === 4) {
        if (k === 't') moveCursor(4, -1, 0);
        else if (k === 'g') moveCursor(4, 1, 0);
        else if (k === 'f') moveCursor(4, 0, -1);
        else if (k === 'h') moveCursor(4, 0, 1);
        else if (k === 'r') flipCardAtIndex(cursors[4] ?? 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePlayer, cursors, flipCardAtIndex, moveCursor, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.abs(dx) > 26) {
      moveCursor(slotId, 0, dx > 0 ? 1 : -1);
      padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    } else if (Math.abs(dy) > 26) {
      moveCursor(slotId, dy > 0 ? 1 : -1, 0);
      padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
    if (activePlayer.id === slotId && !activePlayer.isAi) {
      flipCardAtIndex(cursors[slotId] ?? 0);
    }
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const p = participants.find((item) => item.id === slotId);
    if (!p || p.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isTurn = activePlayer.id === slotId;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} flip selected crystal tile`}
        style={{
          ...(pressed || isTurn
            ? {
                borderColor: '#FFFFFF',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-18 w-18 sm:h-22 sm:w-22 flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95 ${
          isTurn ? 'opacity-100 scale-105' : 'opacity-65'
        }`}
      >
        <div className="flex items-center gap-1 text-xs sm:text-sm">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[9px] sm:text-[10px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-2.5 w-2.5" aria-hidden="true" />
          {isTurn ? 'Flip' : 'Wait'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Memory"
        subtitle="Tap any crystal tile directly or use corner pad + keys to flip matching gem pairs"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {participants.map((p, idx) => {
              const slot = PLAYER_SLOTS.find((s) => s.id === p.id)!;
              return (
                <span
                  key={p.id}
                  className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs transition-transform ${
                    idx === turnIndex ? 'ring-2 ring-amber-400 scale-105' : 'opacity-85'
                  }`}
                  style={{ borderColor: p.color }}
                >
                  <span
                    className={`player-badge-round p${p.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {p.isAi ? 'AI' : `P${p.id}`}
                  </span>
                  <span>{p.score}</span>
                </span>
              );
            })}
          </div>
        }
      />

      {/* Framed Royal Velvet Tabletop Stage on Warm Pearl Backdrop */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-1.5 sm:p-3">
        <div
          className="relative flex h-full w-full max-w-5xl flex-col items-center justify-center rounded-3xl border-[5px] border-[#4C2A85] p-2 sm:p-4 shadow-[0_20px_54px_rgba(20,24,36,0.22)]"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, #2B134F 0%, #17092E 62%, #0A0416 100%)',
          }}
        >
          {/* Turn Status Banner */}
          <div className="mb-2 flex items-center gap-2 text-center">
            <span
              className="h-3 w-3 rounded-full"
              style={{
                backgroundColor: activePlayer.color,
                boxShadow: `0 0 12px ${activePlayer.color}`,
              }}
            />
            <span className="font-display text-sm sm:text-base font-extrabold text-white">
              {matchBanner || `${activePlayer.name}'s Turn`}
            </span>
            {activePlayer.streak >= 1 && !matchBanner && (
              <span className="text-xs font-bold text-amber-300">
                · Streak ×{activePlayer.streak + 1}
              </span>
            )}
          </div>

          {/* 4x4 Tactile 3D-Flipping Crystal Board */}
          <div
            className="grid w-full max-w-[440px] sm:max-w-[500px] lg:max-w-[540px] grid-cols-4 gap-2 sm:gap-3 rounded-3xl border-2 border-amber-400/35 bg-[#120725]/85 p-2.5 sm:p-3.5 shadow-[0_24px_64px_rgba(6,2,16,0.9)]"
            style={{ perspective: '1000px' }}
          >
            {cards.map((card, idx) => {
              const sym = GEM_SYMBOLS.find((s) => s.key === card.symbolKey)!;
              const isMatched = card.matchedBySlot !== null;
              const isFlipped = isMatched || flippedIndices.includes(idx);
              const matchedSlot = isMatched
                ? PLAYER_SLOTS.find((s) => s.id === card.matchedBySlot)
                : null;
              const isCursor = !activePlayer.isAi && cursors[activePlayer.id] === idx && !isMatched;
              const IconComp = sym.Icon;

              return (
                <button
                  key={card.uid}
                  type="button"
                  onClick={() => flipCardAtIndex(idx)}
                  disabled={isMatched}
                  aria-label={isFlipped ? sym.label : `Face-down crystal tile ${idx + 1}`}
                  style={{
                    transformStyle: 'preserve-3d',
                    transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
                    boxShadow: isCursor
                      ? `0 0 0 3px ${activePlayer.color}, 0 0 22px ${activePlayer.glow}`
                      : isMatched && matchedSlot
                        ? `0 0 20px ${matchedSlot.glowRgba}`
                        : '0 8px 18px rgba(4, 2, 12, 0.7)',
                  }}
                  className="relative aspect-square w-full rounded-2xl transition-transform duration-300 ease-out cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-amber-300"
                >
                  {/* Crystal Filigree Back Face */}
                  <div
                    style={{
                      backfaceVisibility: 'hidden',
                      background:
                        'linear-gradient(145deg, #2D1B69 0%, #190D3D 55%, #11082A 100%)',
                    }}
                    className="absolute inset-0 flex items-center justify-center rounded-2xl border-2 border-amber-300/40 overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-black/35"
                    />
                    <div className="flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-xl border border-amber-300/45 bg-[#20124D]/90 rotate-45">
                      <Sparkles
                        className="h-4 w-4 sm:h-5 sm:w-5 text-amber-300 -rotate-45"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {/* Luminous Jewel Front Face */}
                  <div
                    style={{
                      backfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                      background: `radial-gradient(circle at 35% 30%, ${sym.primaryHex}33 0%, ${sym.bgHex} 80%)`,
                      borderColor: matchedSlot ? matchedSlot.hex : sym.primaryHex,
                    }}
                    className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/18 via-transparent to-black/30"
                    />
                    <IconComp
                      className="relative h-8 w-8 sm:h-10 sm:w-10 drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]"
                      style={{ color: sym.primaryHex }}
                    />
                    {matchedSlot && (
                      <span
                        className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full border font-display text-[10px] font-extrabold shadow"
                        style={{
                          background: matchedSlot.metallicGradient,
                          borderColor: matchedSlot.metallicRim,
                          color:
                            matchedSlot.id === 4
                              ? '#422006'
                              : matchedSlot.id === 3
                                ? '#052E16'
                                : '#FFFFFF',
                        }}
                      >
                        P{matchedSlot.id}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-3 left-1/2 -translate-x-1/2')
        ) : (
          <>
            {renderRoundCorner(1, 'absolute bottom-3 left-3')}
            {renderRoundCorner(2, 'absolute bottom-3 right-3')}
            {renderRoundCorner(3, 'absolute top-3 left-3')}
            {renderRoundCorner(4, 'absolute top-3 right-3')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Memory"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Memory"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
