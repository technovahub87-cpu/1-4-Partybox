import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Flame, Hand, Pizza, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PizzaRecipe {
  id: string;
  name: string;
  accent: string;
  renderSlice: () => React.ReactNode;
}

const PIZZA_RECIPES: PizzaRecipe[] = [
  {
    id: 'pepperoni',
    name: 'Pepperoni',
    accent: '#EF4444',
    renderSlice: () => (
      <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id="pm-crust-pep" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#92400E" />
            <stop offset="48%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <radialGradient id="pm-cheese-pep" cx="46%" cy="42%" r="60%">
            <stop offset="0%" stopColor="#FEF9C3" />
            <stop offset="65%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#D97706" />
          </radialGradient>
        </defs>
        <path
          d="M16 32 Q60 12 104 32 L60 110 Z"
          fill="#991B1B"
          stroke="#090514"
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <path
          d="M22 35 Q60 18 98 35 Q84 62 60 103 Q36 62 22 35 Z"
          fill="url(#pm-cheese-pep)"
          stroke="#B45309"
          strokeWidth="1.8"
        />
        <path
          d="M12 31 Q60 10 108 31 Q112 22 101 18 Q60 3 19 18 Q8 22 12 31 Z"
          fill="url(#pm-crust-pep)"
          stroke="#090514"
          strokeWidth="3.8"
          strokeLinejoin="round"
        />
        <path d="M26 21 Q44 14 66 15" stroke="#FEF08A" strokeWidth="2.5" strokeLinecap="round" opacity="0.55" fill="none" />
        {[
          [59, 44, 10],
          [44, 59, 9],
          [72, 60, 8.8],
          [58, 79, 7.6],
        ].map(([cx, cy, r], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy} r={r} fill="#DC2626" stroke="#090514" strokeWidth="2.4" />
            <circle cx={cx - r * 0.25} cy={cy - r * 0.25} r={r * 0.34} fill="#FCA5A5" opacity="0.7" />
            <circle cx={cx + r * 0.28} cy={cy + r * 0.22} r={r * 0.18} fill="#7F1D1D" />
          </g>
        ))}
      </svg>
    ),
  },
  {
    id: 'margherita',
    name: 'Basil Fresh',
    accent: '#22C55E',
    renderSlice: () => (
      <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id="pm-crust-bas" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#B45309" />
            <stop offset="50%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <radialGradient id="pm-cheese-bas" cx="45%" cy="40%" r="62%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="68%" stopColor="#FEF08A" />
            <stop offset="100%" stopColor="#EAB308" />
          </radialGradient>
        </defs>
        <path
          d="M16 32 Q60 12 104 32 L60 110 Z"
          fill="#DC2626"
          stroke="#090514"
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <path d="M23 36 Q60 19 97 36 Q82 65 60 102 Q38 65 23 36 Z" fill="url(#pm-cheese-bas)" />
        <path
          d="M12 31 Q60 10 108 31 Q112 22 101 18 Q60 3 19 18 Q8 22 12 31 Z"
          fill="url(#pm-crust-bas)"
          stroke="#090514"
          strokeWidth="3.8"
          strokeLinejoin="round"
        />
        {[
          [47, 45, 9.5],
          [71, 51, 9],
          [59, 73, 8.5],
        ].map(([cx, cy, r], i) => (
          <g key={i}>
            <ellipse cx={cx} cy={cy} rx={r} ry={r * 0.85} fill="#FFFDF7" stroke="#090514" strokeWidth="2.2" />
            <ellipse cx={cx - 2.5} cy={cy - 2} rx={r * 0.38} ry={r * 0.28} fill="#FFFFFF" />
          </g>
        ))}
        <path d="M55 37 Q70 30 67 47 Q52 49 55 37 Z" fill="#16A34A" stroke="#090514" strokeWidth="2.2" />
        <path d="M58 43 Q63 39 65 36" stroke="#BBF7D0" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        <path d="M40 60 Q52 54 51 67 Q38 69 40 60 Z" fill="#22C55E" stroke="#090514" strokeWidth="2.2" />
      </svg>
    ),
  },
  {
    id: 'mushroom',
    name: 'Truffle Shroom',
    accent: '#A78BFA',
    renderSlice: () => (
      <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id="pm-crust-shr" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#92400E" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>
        <path
          d="M16 32 Q60 12 104 32 L60 110 Z"
          fill="#B45309"
          stroke="#090514"
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <path d="M22 35 Q60 18 98 35 Q84 62 60 103 Q36 62 22 35 Z" fill="#FDE68A" />
        <path
          d="M12 31 Q60 10 108 31 Q112 22 101 18 Q60 3 19 18 Q8 22 12 31 Z"
          fill="url(#pm-crust-shr)"
          stroke="#090514"
          strokeWidth="3.8"
          strokeLinejoin="round"
        />
        {[
          [46, 46, -0.2],
          [73, 50, 0.25],
          [59, 75, -0.08],
        ].map(([mx, my, rot], idx) => (
          <g key={idx} transform={`translate(${mx} ${my}) rotate(${(rot * 180) / Math.PI})`}>
            <path
              d="M-4 -1 Q0 1 4 -1 L5 9 Q0 11 -5 9 Z"
              fill="#D6D3D1"
              stroke="#090514"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M-12 0 C-12 -11 12 -11 12 0 Q0 3 -12 0 Z"
              fill="#78716C"
              stroke="#090514"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path d="M-7 -4 Q0 -8 6 -5" stroke="#E7E5E4" strokeWidth="1.8" strokeLinecap="round" fill="none" />
          </g>
        ))}
      </svg>
    ),
  },
  {
    id: 'supreme',
    name: 'Supreme',
    accent: '#38BDF8',
    renderSlice: () => (
      <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id="pm-crust-sup" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#92400E" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>
        <path
          d="M16 32 Q60 12 104 32 L60 110 Z"
          fill="#B91C1C"
          stroke="#090514"
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <path d="M22 35 Q60 18 98 35 Q84 62 60 103 Q36 62 22 35 Z" fill="#FACC15" />
        <path
          d="M12 31 Q60 10 108 31 Q112 22 101 18 Q60 3 19 18 Q8 22 12 31 Z"
          fill="url(#pm-crust-sup)"
          stroke="#090514"
          strokeWidth="3.8"
          strokeLinejoin="round"
        />
        <circle cx="45" cy="45" r="7" fill="#1E293B" stroke="#090514" strokeWidth="2.2" />
        <circle cx="45" cy="45" r="2.7" fill="#FACC15" />
        <circle cx="74" cy="51" r="7" fill="#1E293B" stroke="#090514" strokeWidth="2.2" />
        <circle cx="74" cy="51" r="2.7" fill="#FACC15" />
        <path d="M51 56 Q61 48 67 61" stroke="#090514" strokeWidth="8.5" strokeLinecap="round" fill="none" />
        <path d="M51 56 Q61 48 67 61" stroke="#22C55E" strokeWidth="4.8" strokeLinecap="round" fill="none" />
        <path d="M40 60 Q48 68 54 78" stroke="#090514" strokeWidth="8.5" strokeLinecap="round" fill="none" />
        <path d="M40 60 Q48 68 54 78" stroke="#EF4444" strokeWidth="4.8" strokeLinecap="round" fill="none" />
        <circle cx="63" cy="80" r="6" fill="#78350F" stroke="#090514" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'hawaiian',
    name: 'Pineapple Gold',
    accent: '#FACC15',
    renderSlice: () => (
      <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id="pm-crust-haw" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#92400E" />
            <stop offset="50%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>
        <path
          d="M16 32 Q60 12 104 32 L60 110 Z"
          fill="#DC2626"
          stroke="#090514"
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <path d="M22 35 Q60 18 98 35 Q84 62 60 103 Q36 62 22 35 Z" fill="#FEF08A" />
        <path
          d="M12 31 Q60 10 108 31 Q112 22 101 18 Q60 3 19 18 Q8 22 12 31 Z"
          fill="url(#pm-crust-haw)"
          stroke="#090514"
          strokeWidth="3.8"
          strokeLinejoin="round"
        />
        <path d="M39 43 Q48 37 52 49 Q42 52 39 43 Z" fill="#F59E0B" stroke="#090514" strokeWidth="2" />
        <path d="M67 45 Q77 41 78 53 Q68 55 67 45 Z" fill="#F59E0B" stroke="#090514" strokeWidth="2" />
        <path d="M54 70 Q63 66 64 78 Q54 81 54 70 Z" fill="#F59E0B" stroke="#090514" strokeWidth="2" />
        <path d="M52 54 Q62 50 67 57 Q60 63 52 54 Z" fill="#FB7185" stroke="#090514" strokeWidth="2" />
        <path d="M38 60 Q47 57 50 64 Q42 68 38 60 Z" fill="#FB7185" stroke="#090514" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'cheese',
    name: '4-Cheese Melt',
    accent: '#FB923C',
    renderSlice: () => (
      <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-[0_6px_10px_rgba(0,0,0,0.55)]">
        <defs>
          <linearGradient id="pm-crust-chs" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#92400E" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
        </defs>
        <path
          d="M16 32 Q60 12 104 32 L60 110 Z"
          fill="#D97706"
          stroke="#090514"
          strokeWidth="4.2"
          strokeLinejoin="round"
        />
        <path d="M22 35 Q60 18 98 35 Q84 62 60 103 Q36 62 22 35 Z" fill="#FEF9C3" />
        <path
          d="M12 31 Q60 10 108 31 Q112 22 101 18 Q60 3 19 18 Q8 22 12 31 Z"
          fill="url(#pm-crust-chs)"
          stroke="#090514"
          strokeWidth="3.8"
          strokeLinejoin="round"
        />
        <ellipse cx="47" cy="46" rx="9" ry="7.5" fill="#F59E0B" stroke="#090514" strokeWidth="2" />
        <ellipse cx="71" cy="50" rx="8.5" ry="7.5" fill="#FFFFFF" stroke="#090514" strokeWidth="2" />
        <ellipse cx="59" cy="72" rx="8.5" ry="7" fill="#FACC15" stroke="#090514" strokeWidth="2" />
        <path d="M57 38 Q62 35 65 40" stroke="#15803D" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M47 62 Q52 59 54 64" stroke="#15803D" strokeWidth="3" strokeLinecap="round" fill="none" />
      </svg>
    ),
  },
];

interface ChefPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  cursor: number;
  step: number;
  streak: number;
  score: number;
  finishedOrder: boolean;
}

const TOTAL_ORDERS = 8;

function makeOrder(round: number): PizzaRecipe[] {
  const count = round >= 5 ? 4 : 3;
  const order: PizzaRecipe[] = [];
  for (let i = 0; i < count; i++) {
    order.push(PIZZA_RECIPES[Math.floor(Math.random() * PIZZA_RECIPES.length)]);
  }
  return order;
}

export const PizzaMemoryGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();

  const makePlayers = useCallback((): ChefPlayer[] => {
    const total = playerCount === 1 ? 2 : playerCount;
    return Array.from({ length: total }, (_, idx) => {
      const id = (idx + 1) as 1 | 2 | 3 | 4;
      const slot = PLAYER_SLOTS.find((s) => s.id === id)!;
      const isAi = playerCount === 1 && id === 2;
      return {
        id,
        name: isAi ? 'Chef AI' : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        cursor: idx % PIZZA_RECIPES.length,
        step: 0,
        streak: 0,
        score: 0,
        finishedOrder: false,
      };
    });
  }, [playerCount]);

  const [players, setPlayers] = useState<ChefPlayer[]>(() => makePlayers());
  const [round, setRound] = useState<number>(1);
  const [order, setOrder] = useState<PizzaRecipe[]>(() => makeOrder(1));
  const [phase, setPhase] = useState<'memorize' | 'serve' | 'round_end'>('memorize');
  const [banner, setBanner] = useState<string>('Memorize the customer pizza order!');
  const [flashCard, setFlashCard] = useState<{ idx: number; ok: boolean } | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [result, setResult] = useState<MatchResult | null>(null);

  const playersRef = useRef(players);
  playersRef.current = players;
  const orderRef = useRef(order);
  orderRef.current = order;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const roundRef = useRef(round);
  roundRef.current = round;
  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;
  const endedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const padOriginRef = useRef<Record<number, { x: number; y: number; moved: boolean } | null>>({});

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const finishMatch = useCallback(
    (finalPlayers: ChefPlayer[]) => {
      if (endedRef.current) return;
      endedRef.current = true;
      clearAllTimers();
      soundEngine.playVictory();

      let headline = '';
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];
      let isWinnerFn = (_p: ChefPlayer) => false;

      if (selectedMode === '2v2') {
        const teamA = finalPlayers
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((s, p) => s + p.score, 0);
        const teamB = finalPlayers
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((s, p) => s + p.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isWinnerFn = (p) => p.id === 1 || p.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isWinnerFn = (p) => p.id === 2 || p.id === 4;
        } else {
          headline = `2v2 Pizzeria Tie (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isWinnerFn = () => true;
        }
      } else {
        const topScore = Math.max(...finalPlayers.map((p) => p.score));
        const winners = finalPlayers.filter((p) => p.score === topScore);
        headline =
          winners.length > 1
            ? 'Master Pizza Chefs Tied!'
            : `${winners[0]?.name ?? 'Player 1'} Runs the Pizzeria!`;
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        isWinnerFn = (p) => p.score === topScore;
      }

      const finalResult: MatchResult = {
        headline,
        subline: `Completed ${TOTAL_ORDERS} sizzling wood-fired orders.`,
        winningHumanIds,
        entries: finalPlayers.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS`,
          numericScore: p.score,
          isWinner: isWinnerFn(p),
        })),
      };
      setResult(finalResult);
      onMatchComplete(finalResult);
    },
    [onMatchComplete, selectedMode]
  );

  const startRound = useCallback((nextRound: number, carryPlayers?: ChefPlayer[]) => {
    clearAllTimers();
    const nextOrder = makeOrder(nextRound);
    setRound(nextRound);
    setOrder(nextOrder);
    setPhase('memorize');
    setFlashCard(null);
    setBanner(`Order #${nextRound}/${TOTAL_ORDERS} — Memorize the slices!`);
    setPlayers((prev) =>
      (carryPlayers ?? prev).map((p) => ({
        ...p,
        step: 0,
        finishedOrder: false,
      }))
    );
    soundEngine.playPizzaOrder();
  }, []);

  // Pause-safe Memorize -> Serve transition
  useEffect(() => {
    if (phase !== 'memorize' || isPaused || result || endedRef.current) return;
    const tid = window.setTimeout(() => {
      if (endedRef.current || pausedRef.current) return;
      setPhase('serve');
      setBanner('Tickets flipped! Serve the exact slices in order!');
    }, 2250);
    return () => window.clearTimeout(tid);
  }, [isPaused, phase, result, round]);

  const handleServeSlice = useCallback(
    (slotId: 1 | 2 | 3 | 4, recipeIndex: number) => {
      if (endedRef.current || pausedRef.current || phaseRef.current !== 'serve') return;
      const chef = playersRef.current.find((p) => p.id === slotId);
      if (!chef || chef.finishedOrder) return;

      const expected = orderRef.current[chef.step];
      const chosen = PIZZA_RECIPES[recipeIndex];
      if (!expected || !chosen) return;

      if (chosen.id === expected.id) {
        const nextStep = chef.step + 1;
        const done = nextStep >= orderRef.current.length;
        const firstDone = done && !playersRef.current.some((p) => p.finishedOrder);

        soundEngine.playPizzaSlice(done);
        const nextStreak = chef.streak + 1;
        const streakBonus = nextStreak >= 4 ? 2 : nextStreak >= 2 ? 1 : 0;
        const ptsDelta = (done ? (firstDone ? 4 : 2) : 1) + (done ? streakBonus : 0);

        setFlashCard({ idx: recipeIndex, ok: true });
        window.setTimeout(() => setFlashCard(null), 240);

        const updated = playersRef.current.map((p) =>
          p.id === slotId
            ? {
                ...p,
                step: nextStep,
                streak: nextStreak,
                score: p.score + ptsDelta,
                finishedOrder: done,
              }
            : p
        );
        setPlayers(updated);

        if (firstDone) {
          setPhase('round_end');
          setBanner(
            `${chef.name} served Order #${roundRef.current} (+${ptsDelta}${streakBonus > 0 ? ' · Streak!' : ''})`
          );
          const tid = window.setTimeout(() => {
            if (roundRef.current >= TOTAL_ORDERS) {
              finishMatch(updated);
            } else {
              startRound(roundRef.current + 1, updated);
            }
          }, 1150);
          timersRef.current.push(tid);
        }
      } else {
        soundEngine.playBuzzWrong();
        setFlashCard({ idx: recipeIndex, ok: false });
        window.setTimeout(() => setFlashCard(null), 280);
        const updated = playersRef.current.map((p) =>
          p.id === slotId ? { ...p, step: 0, streak: 0 } : p
        );
        setPlayers(updated);
        setBanner(`${chef.name} picked ${chosen.name} — back to slice #1!`);
      }
    },
    [finishMatch, startRound]
  );

  const moveCursor = useCallback((slotId: 1 | 2 | 3 | 4, dx: number, dy: number) => {
    if (pausedRef.current || endedRef.current) return;
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id !== slotId || p.isAi) return p;
        const col = p.cursor % 3;
        const row = Math.floor(p.cursor / 3);
        const nextCol = (col + dx + 3) % 3;
        const nextRow = (row + dy + 2) % 2;
        return { ...p, cursor: nextRow * 3 + nextCol };
      })
    );
  }, []);

  // Smart AI Sous-Chef in 1P mode
  useEffect(() => {
    if (playerCount !== 1 || phase !== 'serve' || isPaused || result) return;
    const intervalMs = round >= 5 ? 950 : 1120;
    const tid = window.setInterval(() => {
      if (endedRef.current || pausedRef.current || phaseRef.current !== 'serve') return;
      const ai = playersRef.current.find((p) => p.isAi);
      if (!ai || ai.finishedOrder) return;
      const expected = orderRef.current[ai.step];
      if (!expected) return;
      const idx = PIZZA_RECIPES.findIndex((r) => r.id === expected.id);
      if (idx >= 0) handleServeSlice(2, idx);
    }, intervalMs);
    return () => window.clearInterval(tid);
  }, [handleServeSlice, isPaused, phase, playerCount, result, round]);

  const handleRestart = useCallback(() => {
    clearAllTimers();
    endedRef.current = false;
    soundEngine.playStartGame();
    const fresh = makePlayers();
    setPlayers(fresh);
    setIsPaused(false);
    setResult(null);
    startRound(1, fresh);
  }, [makePlayers, startRound]);

  useEffect(() => {
    startRound(1);
    return () => clearAllTimers();
  }, [startRound]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        setIsPaused((prev) => !prev);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'a') moveCursor(1, -1, 0);
      else if (k === 'd') moveCursor(1, 1, 0);
      else if (k === 'w') moveCursor(1, 0, -1);
      else if (k === 's') moveCursor(1, 0, 1);
      else if (k === ' ') {
        e.preventDefault();
        const p1 = playersRef.current.find((p) => p.id === 1);
        if (p1) handleServeSlice(1, p1.cursor);
      } else if (k === 'arrowleft') {
        e.preventDefault();
        moveCursor(2, -1, 0);
      } else if (k === 'arrowright') {
        e.preventDefault();
        moveCursor(2, 1, 0);
      } else if (k === 'arrowup') {
        e.preventDefault();
        moveCursor(2, 0, -1);
      } else if (k === 'arrowdown') {
        e.preventDefault();
        moveCursor(2, 0, 1);
      } else if (k === 'enter') {
        const p2 = playersRef.current.find((p) => p.id === 2);
        if (p2 && !p2.isAi) handleServeSlice(2, p2.cursor);
      } else if (k === 'j') moveCursor(3, -1, 0);
      else if (k === 'l') moveCursor(3, 1, 0);
      else if (k === 'i') moveCursor(3, 0, -1);
      else if (k === 'k') moveCursor(3, 0, 1);
      else if (k === 'u') {
        const p3 = playersRef.current.find((p) => p.id === 3);
        if (p3) handleServeSlice(3, p3.cursor);
      } else if (k === 'f') moveCursor(4, -1, 0);
      else if (k === 'h') moveCursor(4, 1, 0);
      else if (k === 't') moveCursor(4, 0, -1);
      else if (k === 'g') moveCursor(4, 0, 1);
      else if (k === 'r') {
        const p4 = playersRef.current.find((p) => p.id === 4);
        if (p4) handleServeSlice(4, p4.cursor);
      } else if (k >= '1' && k <= '6') {
        handleServeSlice(1, Number(k) - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleServeSlice, moveCursor]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, moved: false };
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) > 20) {
      if (Math.abs(dx) > Math.abs(dy)) {
        moveCursor(slotId, dx > 0 ? 1 : -1, 0);
      } else {
        moveCursor(slotId, 0, dy > 0 ? 1 : -1);
      }
      padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, moved: true };
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    const origin = padOriginRef.current[slotId];
    if (origin && !origin.moved) {
      const chef = playersRef.current.find((p) => p.id === slotId);
      if (chef) handleServeSlice(slotId, chef.cursor);
    }
    padOriginRef.current[slotId] = null;
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const chef = players.find((p) => p.id === slotId);
    if (!chef || chef.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim and serve pizza slice`}
        style={{
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Pizza className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 font-mono text-xs font-extrabold tabular-nums">
          {chef.score} PTS
        </span>
        <span className="mt-0.5 text-[10px] sm:text-[11px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${chef.step}/${order.length}`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Pizza Memory"
        subtitle={
          selectedMode === '2v2' && playerCount === 4
            ? '2v2 Chefs (P1+P3 vs P2+P4) · Memorize & serve slices in order!'
            : 'Memorize the sizzling order ticket & serve exact slices fast!'
        }
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={() => setIsPaused((p) => !p)}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-amber-200 shadow-xs">
              <Timer className="h-3 w-3 text-amber-400" />
              Order {round}/{TOTAL_ORDERS}
            </span>
            {players.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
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
                <span>{p.score}</span>
                {p.streak >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
              </div>
            ))}
          </div>
        }
      />

      {/* Full-Viewport Wood-Fired Pizzeria Countertop */}
      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <div
          className={`relative flex h-full w-full flex-col items-center justify-evenly gap-2 overflow-hidden ${
            playerCount === 1
              ? 'px-3 pt-2.5 pb-[132px] sm:px-8 sm:pt-3 sm:pb-[136px]'
              : 'px-3 pt-[122px] pb-[124px] sm:px-[140px] sm:pt-4 sm:pb-4'
          }`}
          style={{
            background:
              'radial-gradient(circle at 50% 35%, #6B2E12 0%, #3F1908 62%, #1D0A03 100%)',
          }}
        >
          {/* Customer Order Ticket Strip */}
          <div className="flex w-full max-w-4xl flex-col items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/45 bg-black/45 px-3.5 py-1 font-display text-xs sm:text-sm font-extrabold text-amber-200 shadow">
              {phase === 'memorize' ? (
                <Flame className="h-3.5 w-3.5 text-orange-400 animate-pulse" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>{banner}</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 rounded-[26px] border-3 border-[#451A03] bg-gradient-to-b from-[#FFFDF7] to-[#F3E5CE] px-4 py-2 sm:px-6 sm:py-2.5 shadow-[0_12px_28px_rgba(0,0,0,0.65)]">
              {order.map((recipe, idx) => {
                const p1Done = (players[0]?.step ?? 0) > idx;
                const revealed = phase === 'memorize' || phase === 'round_end' || p1Done;
                return (
                  <div
                    key={`${round}-${idx}`}
                    className={`relative flex h-14 w-14 sm:h-20 sm:w-20 flex-col items-center justify-center rounded-2xl border-2 transition-all duration-200 ${
                      revealed
                        ? 'border-amber-700/70 bg-gradient-to-b from-[#2A190E] to-[#160B05] scale-100'
                        : 'border-stone-500/70 bg-gradient-to-b from-stone-700 to-stone-900 scale-95'
                    }`}
                  >
                    {revealed ? (
                      <div className="h-12 w-12 sm:h-16 sm:w-16 p-0.5">{recipe.renderSlice()}</div>
                    ) : (
                      <span className="font-display text-xl sm:text-2xl font-extrabold text-amber-300">
                        ?
                      </span>
                    )}
                    <span className="absolute -top-2 -left-2 flex h-5 w-5 items-center justify-center rounded-full border border-[#090514] bg-amber-400 font-mono text-[10px] font-extrabold text-slate-950 shadow">
                      {idx + 1}
                    </span>
                    {p1Done && (
                      <span className="absolute -bottom-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#090514] bg-emerald-500 text-white shadow">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 6 Specialty Artisan Pizza Slice Trays */}
          <div className="grid w-full max-w-4xl flex-1 min-h-0 max-h-[380px] sm:max-h-[410px] grid-cols-3 grid-rows-2 gap-2.5 sm:gap-4">
            {PIZZA_RECIPES.map((recipe, idx) => {
              const cursoredBy = players.filter((p) => !p.isAi && p.cursor === idx);
              const isFlashed = flashCard?.idx === idx;
              return (
                <button
                  key={recipe.id}
                  type="button"
                  disabled={phase !== 'serve'}
                  onClick={() => {
                    soundEngine.unlockNow();
                    handleServeSlice(1, idx);
                  }}
                  style={{
                    borderColor: isFlashed
                      ? flashCard.ok
                        ? '#4ADE80'
                        : '#FB7185'
                      : cursoredBy.length > 0
                        ? cursoredBy[0].color
                        : 'rgba(253,224,71,0.45)',
                    boxShadow: isFlashed
                      ? flashCard.ok
                        ? '0 0 28px rgba(74, 222, 128, 0.8)'
                        : '0 0 28px rgba(251, 113, 133, 0.8)'
                      : cursoredBy.length > 0
                        ? `0 0 24px ${cursoredBy[0].color}`
                        : '0 10px 22px rgba(0,0,0,0.5)',
                  }}
                  className={`group relative flex h-full w-full flex-col items-center justify-center rounded-[26px] border-3 bg-gradient-to-b from-[#2A170D]/95 to-[#160B05]/95 p-2 sm:p-3 transition-all ${
                    phase === 'serve'
                      ? 'hover:-translate-y-1 active:scale-95 cursor-pointer'
                      : 'opacity-80 cursor-default'
                  }`}
                >
                  <div className="h-20 w-20 sm:h-28 sm:w-28 lg:h-32 lg:w-32 shrink-0">
                    {recipe.renderSlice()}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 max-w-full">
                    <span className="rounded-md border border-[#090514] bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-950">
                      #{idx + 1}
                    </span>
                    <span className="font-display text-xs sm:text-sm font-extrabold text-amber-50 truncate">
                      {recipe.name}
                    </span>
                  </div>

                  {cursoredBy.length > 0 && (
                    <div className="pointer-events-none absolute -top-2 right-2 flex gap-1">
                      {cursoredBy.map((c) => (
                        <span
                          key={c.id}
                          style={{ backgroundColor: c.color }}
                          className="rounded-full border border-[#090514] px-2 py-0.5 text-[10px] font-extrabold text-white shadow"
                        >
                          P{c.id}
                        </span>
                      ))}
                    </div>
                  )}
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
          gameTitle="Pizza Memory"
          onResume={() => setIsPaused(false)}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Pizza Memory"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
