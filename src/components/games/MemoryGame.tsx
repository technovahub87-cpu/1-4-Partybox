import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Hand, Sparkles } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface GemSymbolDef {
  key: string;
  label: string;
  primaryHex: string;
  accentHex: string;
  bgHex: string;
  glowRgba: string;
}

const GEM_SYMBOLS: GemSymbolDef[] = [
  {
    key: 'ruby-flame',
    label: 'Flame',
    primaryHex: '#FB7185',
    accentHex: '#FEF08A',
    bgHex: '#3B0E1E',
    glowRgba: 'rgba(251,113,133,0.45)',
  },
  {
    key: 'sapphire-gem',
    label: 'Sapphire',
    primaryHex: '#38BDF8',
    accentHex: '#E0F2FE',
    bgHex: '#0A253B',
    glowRgba: 'rgba(56,189,248,0.45)',
  },
  {
    key: 'emerald-crown',
    label: 'Crown',
    primaryHex: '#4ADE80',
    accentHex: '#FEF08A',
    bgHex: '#0B2D1A',
    glowRgba: 'rgba(74,222,128,0.45)',
  },
  {
    key: 'solar-sun',
    label: 'Solar',
    primaryHex: '#FACC15',
    accentHex: '#FFFBEB',
    bgHex: '#332208',
    glowRgba: 'rgba(250,204,21,0.45)',
  },
  {
    key: 'amethyst-moon',
    label: 'Crescent',
    primaryHex: '#C084FC',
    accentHex: '#F3E8FF',
    bgHex: '#27123E',
    glowRgba: 'rgba(192,132,252,0.45)',
  },
  {
    key: 'cobalt-bolt',
    label: 'Thunder',
    primaryHex: '#22D3EE',
    accentHex: '#FEF08A',
    bgHex: '#082A36',
    glowRgba: 'rgba(34,211,238,0.45)',
  },
  {
    key: 'gold-trophy',
    label: 'Chalice',
    primaryHex: '#F59E0B',
    accentHex: '#FEF9C3',
    bgHex: '#301A08',
    glowRgba: 'rgba(245,158,11,0.45)',
  },
  {
    key: 'prism-shield',
    label: 'Aegis',
    primaryHex: '#F472B6',
    accentHex: '#FCE7F3',
    bgHex: '#35102C',
    glowRgba: 'rgba(244,114,182,0.45)',
  },
];

const GemEmblemSvg: React.FC<{ sym: GemSymbolDef }> = ({ sym }) => {
  const gradId = `mem-grad-${sym.key}`;
  return (
    <svg viewBox="0 0 80 80" className="h-[64%] w-[64%] drop-shadow-[0_6px_12px_rgba(0,0,0,0.6)]" aria-hidden="true">
      <defs>
        <radialGradient id={gradId} cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor={sym.accentHex} />
          <stop offset="48%" stopColor={sym.primaryHex} />
          <stop offset="100%" stopColor="#090514" />
        </radialGradient>
      </defs>

      {/* Outer Metallic Medallion Ring */}
      <circle cx="40" cy="40" r="35" fill="rgba(9,5,20,0.55)" stroke={sym.primaryHex} strokeWidth="3.5" />
      <circle cx="40" cy="40" r="30" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" strokeDasharray="4 4" />

      {sym.key === 'ruby-flame' && (
        <path
          d="M40 14 C48 25, 58 34, 55 48 C53 58, 46 64, 40 64 C32 64, 24 57, 25 46 C26 36, 33 31, 34 23 C37 26, 39 20, 40 14 Z"
          fill={`url(#${gradId})`}
          stroke="#090514"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      )}

      {sym.key === 'sapphire-gem' && (
        <g stroke="#090514" strokeWidth="2.5" strokeLinejoin="round">
          <polygon points="24,22 56,22 64,36 40,63 16,36" fill={`url(#${gradId})`} />
          <polyline points="16,36 64,36" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
          <polyline points="24,22 33,36 40,63 47,36 56,22" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.8" />
        </g>
      )}

      {sym.key === 'emerald-crown' && (
        <g stroke="#090514" strokeWidth="2.5" strokeLinejoin="round">
          <polygon points="18,54 22,27 33,38 40,21 47,38 58,27 62,54" fill={`url(#${gradId})`} />
          <rect x="20" y="53" width="40" height="7" rx="3.5" fill={sym.accentHex} />
          <circle cx="40" cy="19" r="3.5" fill="#FEF08A" />
        </g>
      )}

      {sym.key === 'solar-sun' && (
        <g stroke="#090514" strokeWidth="2.2">
          {Array.from({ length: 8 }, (_, i) => {
            const ang = (i * 45 * Math.PI) / 180;
            const x1 = 40 + Math.cos(ang) * 20;
            const y1 = 40 + Math.sin(ang) * 20;
            const x2 = 40 + Math.cos(ang) * 29;
            const y2 = 40 + Math.sin(ang) * 29;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={sym.accentHex} strokeWidth="4" strokeLinecap="round" />;
          })}
          <circle cx="40" cy="40" r="15" fill={`url(#${gradId})`} />
        </g>
      )}

      {sym.key === 'amethyst-moon' && (
        <g stroke="#090514" strokeWidth="2.5" strokeLinejoin="round">
          <path
            d="M48 18 C32 18, 21 30, 23 45 C25 57, 36 63, 49 60 C38 57, 34 46, 36 35 C38 26, 42 21, 48 18 Z"
            fill={`url(#${gradId})`}
          />
          <polygon points="53,27 55,32 60,33 56,37 57,42 53,39 49,42 50,37 46,33 51,32" fill="#FEF08A" />
        </g>
      )}

      {sym.key === 'cobalt-bolt' && (
        <polygon
          points="44,14 23,43 37,43 33,66 57,36 42,36"
          fill={`url(#${gradId})`}
          stroke="#090514"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      )}

      {sym.key === 'gold-trophy' && (
        <g stroke="#090514" strokeWidth="2.4" strokeLinejoin="round">
          <path d="M25 21 H55 V34 C55 44, 48 50, 40 50 C32 50, 25 44, 25 34 Z" fill={`url(#${gradId})`} />
          <path d="M25 25 C17 25, 17 37, 25 38 M55 25 C63 25, 63 37, 55 38" fill="none" stroke={sym.accentHex} strokeWidth="3.2" />
          <path d="M36 50 L35 58 H45 L44 50 Z" fill={sym.primaryHex} />
          <rect x="29" y="57" width="22" height="6" rx="3" fill={sym.accentHex} />
        </g>
      )}

      {sym.key === 'prism-shield' && (
        <g stroke="#090514" strokeWidth="2.5" strokeLinejoin="round">
          <path d="M40 16 L59 23 V39 C59 51, 50 59, 40 64 C30 59, 21 51, 21 39 V23 Z" fill={`url(#${gradId})`} />
          <path d="M40 24 L49 38 L40 53 L31 38 Z" fill="rgba(255,255,255,0.45)" stroke="none" />
        </g>
      )}
    </svg>
  );
};

interface TileCard {
  uid: number;
  symbolKey: string;
  matchedBySlot: 1 | 2 | 3 | 4 | null;
}

interface ParticipantState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  team: 'A' | 'B';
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
  const { selectedMode } = useGameModeContext();
  const totalParticipants = playerCount === 1 ? 2 : playerCount;
  const isTeamMode = selectedMode === '2v2' && totalParticipants === 4;

  const initialParticipants = useMemo<ParticipantState[]>(() => {
    return Array.from({ length: totalParticipants }, (_, idx) => {
      const slot = PLAYER_SLOTS[idx];
      const isAi = playerCount === 1 && slot.id > 1;
      const team: 'A' | 'B' = slot.id === 1 || slot.id === 3 ? 'A' : 'B';
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        team,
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
      let matchResult: MatchResult;
      if (isTeamMode) {
        const teamA = finalParticipants.filter((p) => p.team === 'A').reduce((s, p) => s + p.score, 0);
        const teamB = finalParticipants.filter((p) => p.team === 'B').reduce((s, p) => s + p.score, 0);
        const winTeam: 'A' | 'B' | null = teamA > teamB ? 'A' : teamB > teamA ? 'B' : null;
        matchResult = {
          headline:
            winTeam === 'A'
              ? `Team A (P1+P3) Wins ${teamA}-${teamB}!`
              : winTeam === 'B'
                ? `Team B (P2+P4) Wins ${teamB}-${teamA}!`
                : `2v2 Crystal Draw (${teamA}-${teamB})!`,
          subline: 'All 8 faceted crystal pairs uncovered.',
          winningHumanIds: winTeam ? finalParticipants.filter((p) => p.team === winTeam).map((p) => p.id) : [1, 2, 3, 4],
          entries: finalParticipants.map((p) => ({
            slotId: p.id,
            name: `${p.name} (Team ${p.team})`,
            isAi: p.isAi,
            colorHex: p.color,
            scoreLabel: `${p.score} PTS`,
            numericScore: p.score,
            isWinner: winTeam ? p.team === winTeam : true,
          })),
        };
      } else {
        const topScore = Math.max(...finalParticipants.map((p) => p.score));
        const winners = finalParticipants.filter((p) => p.score === topScore);
        matchResult = {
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
      }
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    },
    [isTeamMode, onMatchComplete]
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
            ? `${activePlayer.isAi ? 'AI' : `P${activePlayer.id}`} COMBO ×${nextStreak}! +${ptsAwarded}`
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
        const tId = window.setTimeout(() => {
          soundEngine.playCardMismatch();
          setParticipants((prev) =>
            prev.map((p, idx) => (idx === turnIndex ? { ...p, streak: 0 } : p))
          );
          setFlippedIndices([]);
          setLockedBoard(false);
          setTurnIndex((prev) => (prev + 1) % participants.length);
        }, 700);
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
      if (flippedIndices.length === 1) {
        const openIdx = flippedIndices[0];
        const openSym = cards[openIdx].symbolKey;
        for (const idx of unmatchedIndices) {
          if (aiMemoryRef.current.get(idx) === openSym && Math.random() < 0.82) {
            return idx;
          }
        }
      } else if (flippedIndices.length === 0) {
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
    }, 560);
    return () => window.clearTimeout(tId);
  }, [activePlayer, cards, flipCardAtIndex, flippedIndices, isPaused, lockedBoard, result]);

  const moveCursor = useCallback((slotId: 1 | 2 | 3 | 4, dr: number, dc: number) => {
    setCursors((prev) => {
      const cur = prev[slotId] ?? 0;
      const r = (Math.floor(cur / 4) + dr + 4) % 4;
      const c = ((cur % 4) + dc + 4) % 4;
      return { ...prev, [slotId]: r * 4 + c };
    });
  }, []);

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
    if (Math.abs(dx) > 24) {
      moveCursor(slotId, 0, dx > 0 ? 1 : -1);
      padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    } else if (Math.abs(dy) > 24) {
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95 ${
          isTurn ? 'opacity-100 scale-105' : 'opacity-65'
        }`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${p.score} pts · ${isTurn ? 'Flip' : 'Wait'}`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Memory"
        subtitle={
          isTeamMode
            ? '2v2 Royal Memory · P1+P3 vs P2+P4 · Match shaded gem pairs for streak combos'
            : 'Tap any crystal tile directly or use corner pad + keys to flip matching gem pairs'
        }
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

      {/* Full-Viewport Royal Velvet Tabletop Stage */}
      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <div
          className="relative flex h-full w-full flex-col items-center justify-center px-3 sm:px-32 pt-2 pb-[128px] sm:py-4"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, #2E1357 0%, #190A33 62%, #0B0419 100%)',
          }}
        >
          {/* Turn Status Header */}
          <div className="mb-2 flex items-center gap-2 text-center shrink-0">
            <span
              className="font-display text-sm sm:text-lg font-extrabold text-white drop-shadow"
              style={{ color: matchBanner ? '#FACC15' : activePlayer.color }}
            >
              {matchBanner || `${activePlayer.name}${isTeamMode ? ` (Team ${activePlayer.team})` : ''}'s Turn`}
            </span>
            {activePlayer.streak >= 1 && !matchBanner && (
              <span className="text-xs sm:text-sm font-bold text-amber-300">
                · Streak ×{activePlayer.streak + 1}
              </span>
            )}
          </div>

          {/* Spacious 4x4 Beveled Gem Crest Board */}
          <div
            className="grid w-[min(92vw,60dvh,590px)] sm:w-[min(74vw,68dvh,600px)] aspect-square grid-cols-4 gap-2.5 sm:gap-3.5 rounded-[28px] border-3 border-amber-300/45 bg-gradient-to-b from-[#1F0F42]/95 to-[#110726]/95 p-3 sm:p-4 shadow-[0_28px_72px_rgba(6,2,16,0.92),inset_0_2px_12px_rgba(255,255,255,0.12)]"
            style={{ perspective: '1100px' }}
          >
            {cards.map((card, idx) => {
              const sym = GEM_SYMBOLS.find((s) => s.key === card.symbolKey)!;
              const isMatched = card.matchedBySlot !== null;
              const isFlipped = isMatched || flippedIndices.includes(idx);
              const matchedSlot = isMatched
                ? PLAYER_SLOTS.find((s) => s.id === card.matchedBySlot)
                : null;
              const isCursor = !activePlayer.isAi && cursors[activePlayer.id] === idx && !isMatched;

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
                      ? `0 0 0 3.5px ${activePlayer.color}, 0 0 26px ${activePlayer.glow}`
                      : isMatched && matchedSlot
                        ? `0 0 22px ${matchedSlot.glowRgba}`
                        : '0 10px 20px rgba(4, 2, 12, 0.78)',
                  }}
                  className="relative aspect-square w-full rounded-2xl transition-transform duration-300 ease-out cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-amber-300"
                >
                  {/* Ornate Gold-Filigree Back Face */}
                  <div
                    style={{
                      backfaceVisibility: 'hidden',
                      background:
                        'linear-gradient(145deg, #372080 0%, #1E0F4A 52%, #11072A 100%)',
                    }}
                    className="absolute inset-0 flex items-center justify-center rounded-2xl border-2 border-amber-300/55 overflow-hidden"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-black/40"
                    />
                    <div className="flex h-[54%] w-[54%] items-center justify-center rounded-xl border-2 border-amber-300/60 bg-gradient-to-br from-[#352078] to-[#170A38] rotate-45 shadow-inner">
                      <Sparkles
                        className="h-[55%] w-[55%] text-amber-300 -rotate-45 drop-shadow"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {/* Shaded Layered Jewel Medallion Front Face */}
                  <div
                    style={{
                      backfaceVisibility: 'hidden',
                      transform: 'rotateY(180deg)',
                      background: `radial-gradient(circle at 32% 28%, ${sym.primaryHex}44 0%, ${sym.bgHex} 78%, #090514 100%)`,
                      borderColor: matchedSlot ? matchedSlot.hex : sym.primaryHex,
                    }}
                    className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 overflow-hidden p-1"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/22 via-transparent to-black/35"
                    />
                    <GemEmblemSvg sym={sym} />
                    <span
                      className="relative mt-0.5 font-display text-[10px] sm:text-xs font-extrabold tracking-tight leading-none"
                      style={{ color: sym.accentHex }}
                    >
                      {sym.label}
                    </span>
                    {matchedSlot && (
                      <span
                        className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full border font-display text-[10px] font-extrabold shadow"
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
