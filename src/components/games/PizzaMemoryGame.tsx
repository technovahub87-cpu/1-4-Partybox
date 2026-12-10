import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Flame, Hand, Pizza, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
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
      <svg viewBox="0 0 80 80" className="h-full w-full">
        <defs>
          <linearGradient id="pm-crust-1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#B45309" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
        </defs>
        <path d="M12 20Q40 6 68 20L40 72Z" fill="#B91C1C" stroke="#78350F" strokeWidth="2" strokeLinejoin="round" />
        <path d="M16 22Q40 11 64 22L40 67Z" fill="#FDE047" />
        <path d="M10 21Q40 7 70 21" stroke="url(#pm-crust-1)" strokeWidth="9" strokeLinecap="round" fill="none" />
        <circle cx="40" cy="30" r="6" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.2" />
        <circle cx="31" cy="41" r="5.5" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.2" />
        <circle cx="48" cy="43" r="5.2" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.2" />
        <circle cx="40" cy="54" r="4.5" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    id: 'margherita',
    name: 'Basil Fresh',
    accent: '#22C55E',
    renderSlice: () => (
      <svg viewBox="0 0 80 80" className="h-full w-full">
        <path d="M12 20Q40 6 68 20L40 72Z" fill="#DC2626" stroke="#78350F" strokeWidth="2" strokeLinejoin="round" />
        <path d="M16 22Q40 11 64 22L40 67Z" fill="#FEF08A" />
        <path d="M10 21Q40 7 70 21" stroke="#D97706" strokeWidth="9" strokeLinecap="round" fill="none" />
        <circle cx="34" cy="31" r="6.5" fill="#FFFBEB" stroke="#FDE68A" strokeWidth="1.5" />
        <circle cx="47" cy="36" r="6" fill="#FFFBEB" stroke="#FDE68A" strokeWidth="1.5" />
        <circle cx="39" cy="50" r="5.5" fill="#FFFBEB" stroke="#FDE68A" strokeWidth="1.5" />
        <path d="M38 28Q46 24 44 33Q37 34 38 28Z" fill="#16A34A" stroke="#BBF7D0" strokeWidth="1" />
        <path d="M29 41Q35 37 35 45Q28 46 29 41Z" fill="#16A34A" stroke="#BBF7D0" strokeWidth="1" />
      </svg>
    ),
  },
  {
    id: 'mushroom',
    name: 'Truffle Shroom',
    accent: '#A78BFA',
    renderSlice: () => (
      <svg viewBox="0 0 80 80" className="h-full w-full">
        <path d="M12 20Q40 6 68 20L40 72Z" fill="#B45309" stroke="#78350F" strokeWidth="2" strokeLinejoin="round" />
        <path d="M16 22Q40 11 64 22L40 67Z" fill="#FDE68A" />
        <path d="M10 21Q40 7 70 21" stroke="#B45309" strokeWidth="9" strokeLinecap="round" fill="none" />
        {[
          [32, 31],
          [48, 33],
          [40, 48],
        ].map(([mx, my], idx) => (
          <g key={idx} transform={`translate(${mx} ${my})`}>
            <path d="M-7 0C-7 -7 7 -7 7 0Z" fill="#78716C" stroke="#E7E5E4" strokeWidth="1.2" />
            <rect x="-2.5" y="0" width="5" height="6" rx="1.5" fill="#D6D3D1" />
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
      <svg viewBox="0 0 80 80" className="h-full w-full">
        <path d="M12 20Q40 6 68 20L40 72Z" fill="#B91C1C" stroke="#78350F" strokeWidth="2" strokeLinejoin="round" />
        <path d="M16 22Q40 11 64 22L40 67Z" fill="#FACC15" />
        <path d="M10 21Q40 7 70 21" stroke="#D97706" strokeWidth="9" strokeLinecap="round" fill="none" />
        <circle cx="31" cy="30" r="5" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
        <circle cx="48" cy="36" r="5" fill="#1E293B" stroke="#94A3B8" strokeWidth="2" />
        <path d="M36 39Q42 35 45 43" stroke="#22C55E" strokeWidth="4" strokeLinecap="round" fill="none" />
        <path d="M27 39Q32 45 36 52" stroke="#EF4444" strokeWidth="4" strokeLinecap="round" fill="none" />
        <circle cx="40" cy="54" r="3.8" fill="#78350F" />
      </svg>
    ),
  },
  {
    id: 'hawaiian',
    name: 'Pineapple Gold',
    accent: '#FACC15',
    renderSlice: () => (
      <svg viewBox="0 0 80 80" className="h-full w-full">
        <path d="M12 20Q40 6 68 20L40 72Z" fill="#DC2626" stroke="#78350F" strokeWidth="2" strokeLinejoin="round" />
        <path d="M16 22Q40 11 64 22L40 67Z" fill="#FEF08A" />
        <path d="M10 21Q40 7 70 21" stroke="#F59E0B" strokeWidth="9" strokeLinecap="round" fill="none" />
        <polygon points="28,28 36,26 33,35" fill="#F59E0B" stroke="#FFF" strokeWidth="1" />
        <polygon points="44,30 53,33 46,39" fill="#F59E0B" stroke="#FFF" strokeWidth="1" />
        <polygon points="36,46 44,47 39,55" fill="#F59E0B" stroke="#FFF" strokeWidth="1" />
        <rect x="37" y="34" width="9" height="5" rx="2" fill="#FB7185" />
        <rect x="28" y="38" width="8" height="4.5" rx="2" fill="#FB7185" />
      </svg>
    ),
  },
  {
    id: 'cheese',
    name: '4-Cheese Melt',
    accent: '#FB923C',
    renderSlice: () => (
      <svg viewBox="0 0 80 80" className="h-full w-full">
        <path d="M12 20Q40 6 68 20L40 72Z" fill="#D97706" stroke="#78350F" strokeWidth="2" strokeLinejoin="round" />
        <path d="M16 22Q40 11 64 22L40 67Z" fill="#FEF9C3" />
        <path d="M10 21Q40 7 70 21" stroke="#B45309" strokeWidth="9" strokeLinecap="round" fill="none" />
        <circle cx="33" cy="30" r="6" fill="#F59E0B" stroke="#FFFBEB" strokeWidth="1.2" />
        <circle cx="48" cy="34" r="5.5" fill="#FFFFFF" stroke="#FDE68A" strokeWidth="1.5" />
        <circle cx="39" cy="49" r="5.5" fill="#FACC15" stroke="#FFFBEB" strokeWidth="1.2" />
        <circle cx="40" cy="27" r="2" fill="#15803D" />
        <circle cx="34" cy="41" r="2" fill="#15803D" />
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
  const makePlayers = useCallback((): ChefPlayer[] => {
    const total = playerCount === 1 ? 2 : playerCount;
    return Array.from({ length: total }, (_, idx) => {
      const id = (idx + 1) as 1 | 2 | 3 | 4;
      const slot = PLAYER_SLOTS.find((s) => s.id === id)!;
      const isAi = playerCount === 1 && id === 2;
      return {
        id,
        name: isAi ? 'Chef AI' : slot.label,
        isAi,
        color: slot.hex,
        cursor: idx % PIZZA_RECIPES.length,
        step: 0,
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
      const sorted = [...finalPlayers].sort((a, b) => b.score - a.score);
      const topScore = sorted[0]?.score ?? 0;

      const entries = finalPlayers.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts`,
        numericScore: p.score,
        isWinner: p.score === topScore,
      }));
      const winners = entries.filter((e) => e.isWinner);
      const finalResult: MatchResult = {
        headline:
          winners.length > 1
            ? 'Master Pizza Chefs Tied!'
            : `${winners[0]?.name ?? 'Player 1'} Runs the Pizzeria!`,
        subline: `Completed ${TOTAL_ORDERS} sizzling pizza orders`,
        winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.slotId),
        entries,
      };
      setResult(finalResult);
      onMatchComplete(finalResult);
    },
    [onMatchComplete]
  );

  const startRound = useCallback(
    (nextRound: number, carryPlayers?: ChefPlayer[]) => {
      clearAllTimers();
      const nextOrder = makeOrder(nextRound);
      setRound(nextRound);
      setOrder(nextOrder);
      setPhase('memorize');
      setBanner(`Order #${nextRound}/${TOTAL_ORDERS} — Watch closely!`);
      setPlayers((prev) =>
        (carryPlayers ?? prev).map((p) => ({
          ...p,
          step: 0,
          finishedOrder: false,
        }))
      );
      soundEngine.playPizzaOrder();

      const t1 = window.setTimeout(() => {
        if (endedRef.current || pausedRef.current) return;
        setPhase('serve');
        setBanner('Tickets flipped! Serve the exact slices in order!');
      }, 2400);
      timersRef.current.push(t1);
    },
    []
  );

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
        const ptsDelta = done ? (firstDone ? 4 : 2) : 1;

        const updated = playersRef.current.map((p) =>
          p.id === slotId
            ? {
                ...p,
                step: nextStep,
                score: p.score + ptsDelta,
                finishedOrder: done,
              }
            : p
        );
        setPlayers(updated);

        if (firstDone) {
          setPhase('round_end');
          setBanner(`${chef.name} served Order #${roundRef.current} first! (+4 pts)`);
          const tid = window.setTimeout(() => {
            if (roundRef.current >= TOTAL_ORDERS) {
              finishMatch(updated);
            } else {
              startRound(roundRef.current + 1, updated);
            }
          }, 1250);
          timersRef.current.push(tid);
        }
      } else {
        soundEngine.playBuzzWrong();
        const updated = playersRef.current.map((p) =>
          p.id === slotId ? { ...p, step: 0 } : p
        );
        setPlayers(updated);
        setBanner(`${chef.name} served the wrong topping! Back to slice 1!`);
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
    const tid = window.setInterval(() => {
      if (endedRef.current || pausedRef.current || phaseRef.current !== 'serve') return;
      const ai = playersRef.current.find((p) => p.isAi);
      if (!ai || ai.finishedOrder) return;
      const expected = orderRef.current[ai.step];
      if (!expected) return;
      const idx = PIZZA_RECIPES.findIndex((r) => r.id === expected.id);
      if (idx >= 0) handleServeSlice(2, idx);
    }, 1050);
    return () => window.clearInterval(tid);
  }, [handleServeSlice, isPaused, phase, playerCount, result]);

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
      if (e.key === 'Escape') {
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-20 w-20 sm:h-24 sm:w-24 flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-xs sm:text-sm">
          <Pizza className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[9px] sm:text-[10px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-2.5 w-2.5" aria-hidden="true" />
          Serve {chef.step}/{order.length}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Pizza Memory"
        subtitle="Memorize the customer ticket, then serve the exact slices in order!"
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
              </div>
            ))}
          </div>
        }
      />

      {/* Warm Terracotta & Brick Oven Pizzeria Countertop */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-1.5 sm:p-3">
        <div
          className="relative flex h-full w-full max-w-5xl flex-col items-center justify-between rounded-3xl border-[5px] border-[#78350F] p-3 sm:p-5 shadow-[0_20px_54px_rgba(20,24,36,0.22)]"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, #5C2810 0%, #381607 65%, #1E0B03 100%)',
          }}
        >
          {/* Customer Order Ticket Strip */}
          <div className="flex w-full flex-col items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-black/40 px-3.5 py-1 font-display text-xs sm:text-sm font-extrabold text-amber-200">
              {phase === 'memorize' ? (
                <Flame className="h-3.5 w-3.5 text-orange-400 animate-pulse" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>{banner}</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border-2 border-amber-200/50 bg-[#FAF5EC] px-4 py-2.5 shadow-lg">
              {order.map((recipe, idx) => {
                const p1Done = (players[0]?.step ?? 0) > idx;
                const revealed = phase === 'memorize' || phase === 'round_end' || p1Done;
                return (
                  <div
                    key={`${round}-${idx}`}
                    className={`relative flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center rounded-xl border-2 transition-all ${
                      revealed
                        ? 'border-amber-600/50 bg-[#1E140E]'
                        : 'border-stone-400/50 bg-stone-800'
                    }`}
                  >
                    {revealed ? (
                      recipe.renderSlice()
                    ) : (
                      <span className="font-display text-lg font-extrabold text-amber-300">
                        ?
                      </span>
                    )}
                    <span className="absolute -top-1.5 -left-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 font-mono text-[10px] font-extrabold text-slate-950 shadow">
                      {idx + 1}
                    </span>
                    {p1Done && (
                      <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 6 Specialty Pizza Slice Trays */}
          <div className="grid w-full max-w-2xl grid-cols-3 gap-2.5 sm:gap-4 my-auto">
            {PIZZA_RECIPES.map((recipe, idx) => {
              const cursoredBy = players.filter((p) => !p.isAi && p.cursor === idx);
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
                    borderColor:
                      cursoredBy.length > 0 ? cursoredBy[0].color : 'rgba(253,224,71,0.35)',
                    boxShadow:
                      cursoredBy.length > 0
                        ? `0 0 22px ${cursoredBy[0].color}`
                        : '0 8px 18px rgba(0,0,0,0.45)',
                  }}
                  className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 bg-[#1F120A]/90 p-2 sm:p-3 transition-all ${
                    phase === 'serve'
                      ? 'hover:-translate-y-1 active:scale-95 cursor-pointer'
                      : 'opacity-70 cursor-default'
                  }`}
                >
                  <div className="h-14 w-14 sm:h-20 sm:w-20">{recipe.renderSlice()}</div>
                  <div className="mt-1 flex items-center gap-1">
                    <span className="rounded bg-amber-400 px-1.5 py-0.2 font-mono text-[10px] font-extrabold text-slate-950">
                      #{idx + 1}
                    </span>
                    <span className="font-display text-[11px] sm:text-xs font-extrabold text-amber-50 truncate">
                      {recipe.name}
                    </span>
                  </div>

                  {cursoredBy.length > 0 && (
                    <div className="pointer-events-none absolute -top-2 right-1.5 flex gap-1">
                      {cursoredBy.map((c) => (
                        <span
                          key={c.id}
                          style={{ backgroundColor: c.color }}
                          className="rounded-full border border-white px-1.5 text-[9px] font-extrabold text-white shadow"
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

          <div className="text-center text-[11px] font-semibold text-amber-200/80">
            1P: Tap slices or keys 1–6 · 2–4P: Drag corner pad to aim, tap to serve!
          </div>
        </div>

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')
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
