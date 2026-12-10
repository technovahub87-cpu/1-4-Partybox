import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface CharmDef {
  id: string;
  label: string;
  accent: string;
  renderSvg: () => React.ReactNode;
}

const CHARMS: CharmDef[] = [
  {
    id: 'crown',
    label: 'Royal Crown',
    accent: '#FACC15',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <linearGradient id="fm-crown" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="55%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
        </defs>
        <path
          d="M10 46L14 22L25 32L32 14L39 32L50 22L54 46Z"
          fill="url(#fm-crown)"
          stroke="#FFFBEB"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <rect x="11" y="45" width="42" height="8" rx="4" fill="#B45309" stroke="#FEF08A" strokeWidth="2" />
        <circle cx="32" cy="14" r="4" fill="#FF3B5C" stroke="#FFF" strokeWidth="1.5" />
        <circle cx="14" cy="21" r="3.5" fill="#38BDF8" stroke="#FFF" strokeWidth="1.2" />
        <circle cx="50" cy="21" r="3.5" fill="#4ADE80" stroke="#FFF" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    id: 'rocket',
    label: 'Star Rocket',
    accent: '#FF3B5C',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <linearGradient id="fm-roc" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFF1F2" />
            <stop offset="55%" stopColor="#FB7185" />
            <stop offset="100%" stopColor="#BE123C" />
          </linearGradient>
        </defs>
        <path d="M18 46L10 54L14 38Z" fill="#F97316" stroke="#FEF08A" strokeWidth="1.5" />
        <path d="M32 8C42 18 44 34 38 46H26C20 34 22 18 32 8Z" fill="url(#fm-roc)" stroke="#FFF" strokeWidth="2.2" />
        <path d="M26 36L16 44L25 46Z" fill="#E11D48" stroke="#FFF" strokeWidth="1.5" />
        <path d="M38 36L48 44L39 46Z" fill="#E11D48" stroke="#FFF" strokeWidth="1.5" />
        <circle cx="32" cy="25" r="5.5" fill="#38BDF8" stroke="#FFF" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'gem',
    label: 'Prism Gem',
    accent: '#38BDF8',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <linearGradient id="fm-gem" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="50%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        <polygon points="18,14 46,14 56,28 32,54 8,28" fill="url(#fm-gem)" stroke="#FFFFFF" strokeWidth="2.4" strokeLinejoin="round" />
        <polygon points="18,14 46,14 39,28 25,28" fill="rgba(255,255,255,0.45)" />
        <line x1="8" y1="28" x2="56" y2="28" stroke="#E0F2FE" strokeWidth="1.8" />
        <line x1="25" y1="28" x2="32" y2="54" stroke="#BAE6FD" strokeWidth="1.8" />
        <line x1="39" y1="28" x2="32" y2="54" stroke="#BAE6FD" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    id: 'bolt',
    label: 'Storm Bolt',
    accent: '#FBBF24',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <linearGradient id="fm-bolt" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FEF9C3" />
            <stop offset="50%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#EA580C" />
          </linearGradient>
        </defs>
        <polygon
          points="36,8 14,34 30,34 24,56 50,28 33,28"
          fill="url(#fm-bolt)"
          stroke="#FFF"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'clover',
    label: 'Lucky Clover',
    accent: '#22C55E',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <radialGradient id="fm-clov" cx="40%" cy="35%">
            <stop offset="0%" stopColor="#BBF7D0" />
            <stop offset="55%" stopColor="#22C55E" />
            <stop offset="100%" stopColor="#14532D" />
          </radialGradient>
        </defs>
        <circle cx="24" cy="23" r="10" fill="url(#fm-clov)" stroke="#FFF" strokeWidth="2" />
        <circle cx="40" cy="23" r="10" fill="url(#fm-clov)" stroke="#FFF" strokeWidth="2" />
        <circle cx="24" cy="38" r="10" fill="url(#fm-clov)" stroke="#FFF" strokeWidth="2" />
        <circle cx="40" cy="38" r="10" fill="url(#fm-clov)" stroke="#FFF" strokeWidth="2" />
        <path d="M32 36Q33 52 24 56" stroke="#86EFAC" strokeWidth="4" strokeLinecap="round" fill="none" />
      </svg>
    ),
  },
  {
    id: 'burger',
    label: 'Mega Burger',
    accent: '#FB923C',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <path d="M12 28C12 16 52 16 52 28Z" fill="#F59E0B" stroke="#FFFBEB" strokeWidth="2" />
        <circle cx="24" cy="22" r="1.5" fill="#FEF3C7" />
        <circle cx="34" cy="20" r="1.5" fill="#FEF3C7" />
        <circle cx="42" cy="23" r="1.5" fill="#FEF3C7" />
        <path d="M10 31Q18 28 24 32Q32 28 40 32Q46 28 54 31" stroke="#4ADE80" strokeWidth="4" strokeLinecap="round" fill="none" />
        <rect x="12" y="34" width="40" height="8" rx="4" fill="#78350F" stroke="#FDE047" strokeWidth="1.5" />
        <path d="M14 44H50C50 51 14 51 14 44Z" fill="#D97706" stroke="#FFFBEB" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: 'octopus',
    label: 'Coral Octo',
    accent: '#EC4899',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <radialGradient id="fm-octo" cx="40%" cy="30%">
            <stop offset="0%" stopColor="#FBCFE8" />
            <stop offset="55%" stopColor="#EC4899" />
            <stop offset="100%" stopColor="#831843" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="26" r="16" fill="url(#fm-octo)" stroke="#FFF" strokeWidth="2.2" />
        <path d="M18 36C14 46 10 50 16 52M26 40C24 50 22 54 27 54M38 40C40 50 42 54 37 54M46 36C50 46 54 50 48 52" stroke="#F472B6" strokeWidth="4.5" strokeLinecap="round" fill="none" />
        <circle cx="26" cy="25" r="3" fill="#FFF" />
        <circle cx="38" cy="25" r="3" fill="#FFF" />
        <circle cx="26.5" cy="25.5" r="1.4" fill="#0F172A" />
        <circle cx="38.5" cy="25.5" r="1.4" fill="#0F172A" />
      </svg>
    ),
  },
  {
    id: 'anchor',
    label: 'Gold Anchor',
    accent: '#0EA5E9',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <circle cx="32" cy="14" r="5" fill="none" stroke="#E0F2FE" strokeWidth="3.5" />
        <line x1="32" y1="19" x2="32" y2="50" stroke="#38BDF8" strokeWidth="4.5" strokeLinecap="round" />
        <line x1="20" y1="26" x2="44" y2="26" stroke="#E0F2FE" strokeWidth="4" strokeLinecap="round" />
        <path d="M14 38C16 52 48 52 50 38" fill="none" stroke="#38BDF8" strokeWidth="4.5" strokeLinecap="round" />
        <polygon points="11,39 19,35 16,44" fill="#E0F2FE" />
        <polygon points="53,39 45,35 48,44" fill="#E0F2FE" />
      </svg>
    ),
  },
  {
    id: 'compass',
    label: 'Sun Compass',
    accent: '#F97316',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <circle cx="32" cy="32" r="20" fill="#1E293B" stroke="#FBBF24" strokeWidth="3.5" />
        <polygon points="32,14 38,32 32,29 26,32" fill="#EF4444" stroke="#FFF" strokeWidth="1.2" />
        <polygon points="32,50 38,32 32,35 26,32" fill="#E2E8F0" stroke="#FFF" strokeWidth="1.2" />
        <circle cx="32" cy="32" r="3.5" fill="#FACC15" />
      </svg>
    ),
  },
  {
    id: 'trophy',
    label: 'Grand Cup',
    accent: '#F59E0B',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <defs>
          <linearGradient id="fm-cup" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="60%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
        </defs>
        <path d="M18 14H46V27C46 35 39 40 32 40C25 40 18 35 18 27Z" fill="url(#fm-cup)" stroke="#FFF" strokeWidth="2.2" />
        <path d="M18 18H11C11 26 14 29 18 29" fill="none" stroke="#FDE047" strokeWidth="3" />
        <path d="M46 18H53C53 26 50 29 46 29" fill="none" stroke="#FDE047" strokeWidth="3" />
        <rect x="29" y="40" width="6" height="8" fill="#D97706" />
        <rect x="21" y="48" width="22" height="6" rx="2.5" fill="#78350F" stroke="#FDE047" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    id: 'magnet',
    label: 'Turbo Magnet',
    accent: '#A855F7',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <path
          d="M18 14V34C18 43 46 43 46 34V14"
          fill="none"
          stroke="#EF4444"
          strokeWidth="10"
          strokeLinecap="butt"
        />
        <path
          d="M18 14V34C18 43 46 43 46 34V14"
          fill="none"
          stroke="#FFF"
          strokeWidth="1.5"
          strokeOpacity="0.45"
        />
        <rect x="13" y="12" width="10" height="8" rx="2" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.5" />
        <rect x="41" y="12" width="10" height="8" rx="2" fill="#E2E8F0" stroke="#0F172A" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    id: 'pizza',
    label: 'Hot Slice',
    accent: '#EA580C',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <path d="M14 16Q32 8 50 16L32 54Z" fill="#FDE047" stroke="#B45309" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M13 17Q32 9 51 17" stroke="#D97706" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="32" cy="26" r="4.5" fill="#EF4444" />
        <circle cx="26" cy="34" r="4" fill="#EF4444" />
        <circle cx="37" cy="37" r="3.8" fill="#22C55E" />
      </svg>
    ),
  },
];

const DISC_SLOTS: Array<{ x: number; y: number; scale: number; rot: number }> = [
  { x: 50, y: 21, scale: 1.04, rot: -10 },
  { x: 77, y: 36, scale: 0.94, rot: 14 },
  { x: 71, y: 69, scale: 1.02, rot: -12 },
  { x: 35, y: 78, scale: 0.92, rot: 16 },
  { x: 22, y: 46, scale: 1.0, rot: -6 },
  { x: 50, y: 50, scale: 1.12, rot: 8 },
];

interface DeckPair {
  left: Array<{ charm: CharmDef; pos: (typeof DISC_SLOTS)[number] }>;
  right: Array<{ charm: CharmDef; pos: (typeof DISC_SLOTS)[number] }>;
  matchId: string;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildPair(): DeckPair {
  const pool = shuffle(CHARMS);
  const match = pool[0];
  const leftOthers = pool.slice(1, 6);
  const rightOthers = pool.slice(6, 11);

  const leftItems = shuffle([match, ...leftOthers]).map((charm, idx) => ({
    charm,
    pos: {
      ...DISC_SLOTS[idx],
      rot: DISC_SLOTS[idx].rot + (Math.random() - 0.5) * 20,
    },
  }));
  const rightItems = shuffle([match, ...rightOthers]).map((charm, idx) => ({
    charm,
    pos: {
      ...DISC_SLOTS[idx],
      rot: DISC_SLOTS[idx].rot + (Math.random() - 0.5) * 20,
    },
  }));

  return {
    left: leftItems,
    right: rightItems,
    matchId: match.id,
  };
}

interface SpotPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  score: number;
  streak: number;
}

const TOTAL_ROUNDS = 10;
const WIN_SCORE = 12;

export const FindMatchGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const makePlayers = useCallback((): SpotPlayer[] => {
    const total = playerCount === 1 ? 2 : playerCount;
    return Array.from({ length: total }, (_, idx) => {
      const id = (idx + 1) as 1 | 2 | 3 | 4;
      const slot = PLAYER_SLOTS.find((s) => s.id === id)!;
      const isAi = playerCount === 1 && id === 2;
      return {
        id,
        name: isAi ? 'AI Bot' : slot.label,
        isAi,
        color: slot.hex,
        score: 0,
        streak: 0,
      };
    });
  }, [playerCount]);

  const [players, setPlayers] = useState<SpotPlayer[]>(() => makePlayers());
  const [round, setRound] = useState<number>(1);
  const [pair, setPair] = useState<DeckPair>(() => buildPair());
  const [buzzedId, setBuzzedId] = useState<1 | 2 | 3 | 4 | null>(playerCount === 1 ? 1 : null);
  const [revealedMatch, setRevealedMatch] = useState<boolean>(false);
  const [banner, setBanner] = useState<string>(
    playerCount === 1
      ? 'Tap the single matching charm shared by both discs!'
      : 'Buzz in with your corner button, then tap the shared charm!'
  );
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [result, setResult] = useState<MatchResult | null>(null);

  const playersRef = useRef(players);
  playersRef.current = players;
  const buzzedRef = useRef(buzzedId);
  buzzedRef.current = buzzedId;
  const roundRef = useRef(round);
  roundRef.current = round;
  const revealedRef = useRef(revealedMatch);
  revealedRef.current = revealedMatch;
  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;
  const endedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const finishGame = useCallback(
    (finalPlayers: SpotPlayer[]) => {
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
      const res: MatchResult = {
        headline:
          winners.length > 1
            ? 'Eagle-Eye Tie!'
            : `${winners[0]?.name ?? 'Player 1'} Has Eagle Eyes!`,
        subline: `Finished ${roundRef.current} visual spot rounds`,
        winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.slotId),
        entries,
      };
      setResult(res);
      onMatchComplete(res);
    },
    [onMatchComplete]
  );

  const advanceRound = useCallback(
    (nextPlayers: SpotPlayer[]) => {
      const top = Math.max(...nextPlayers.map((p) => p.score));
      if (roundRef.current >= TOTAL_ROUNDS || top >= WIN_SCORE) {
        finishGame(nextPlayers);
        return;
      }
      const nextR = roundRef.current + 1;
      setRound(nextR);
      setPair(buildPair());
      setRevealedMatch(false);
      setBuzzedId(playerCount === 1 ? 1 : null);
      setBanner(
        playerCount === 1
          ? `Round ${nextR}/${TOTAL_ROUNDS}: Spot the shared charm!`
          : `Round ${nextR}/${TOTAL_ROUNDS}: Buzz in & tap the match!`
      );
    },
    [finishGame, playerCount]
  );

  const handleBuzz = useCallback(
    (slotId: 1 | 2 | 3 | 4) => {
      if (endedRef.current || pausedRef.current || revealedRef.current) return;
      const p = playersRef.current.find((pl) => pl.id === slotId);
      if (!p || p.isAi) return;
      if (buzzedRef.current !== null) return;
      soundEngine.playCornerPing(slotId);
      setBuzzedId(slotId);
      setBanner(`${p.name} buzzed in! Tap the matching charm (or press 1–6)!`);
    },
    []
  );

  const handlePickCharm = useCallback(
    (charmId: string, callerId?: 1 | 2 | 3 | 4) => {
      if (endedRef.current || pausedRef.current || revealedRef.current) return;
      const pickerId = callerId ?? buzzedRef.current;
      if (!pickerId) return;
      const picker = playersRef.current.find((pl) => pl.id === pickerId);
      if (!picker) return;

      if (charmId === pair.matchId) {
        setRevealedMatch(true);
        const nextStreak = picker.streak + 1;
        const ptsEarned = nextStreak >= 2 ? 3 : 2;
        soundEngine.playSpotMatch(nextStreak);

        const updated = playersRef.current.map((pl) =>
          pl.id === pickerId
            ? { ...pl, score: pl.score + ptsEarned, streak: nextStreak }
            : { ...pl, streak: 0 }
        );
        setPlayers(updated);
        setBanner(
          `${picker.name} spotted it! +${ptsEarned} pts${nextStreak >= 2 ? ` (${nextStreak}× Streak!)` : ''}`
        );

        const tid = window.setTimeout(() => {
          advanceRound(updated);
        }, 1150);
        timersRef.current.push(tid);
      } else {
        soundEngine.playBuzzWrong();
        const updated = playersRef.current.map((pl) =>
          pl.id === pickerId ? { ...pl, score: Math.max(0, pl.score - 1), streak: 0 } : pl
        );
        setPlayers(updated);
        setBuzzedId(playerCount === 1 ? 1 : null);
        setBanner(`${picker.name} missed (-1 pt)! Keep scanning!`);
      }
    },
    [advanceRound, pair.matchId, playerCount]
  );

  // Smart AI timer in 1P mode
  useEffect(() => {
    if (playerCount !== 1 || revealedMatch || isPaused || result) return;
    const delay = 2300 + Math.random() * 1400;
    const tid = window.setTimeout(() => {
      if (endedRef.current || pausedRef.current || revealedRef.current) return;
      handlePickCharm(pair.matchId, 2);
    }, delay);
    return () => window.clearTimeout(tid);
  }, [handlePickCharm, isPaused, pair.matchId, playerCount, result, revealedMatch, round]);

  const handleRestart = useCallback(() => {
    clearAllTimers();
    endedRef.current = false;
    soundEngine.playStartGame();
    setPlayers(makePlayers());
    setRound(1);
    setPair(buildPair());
    setRevealedMatch(false);
    setBuzzedId(playerCount === 1 ? 1 : null);
    setBanner(
      playerCount === 1
        ? 'Tap the single matching charm shared by both discs!'
        : 'Buzz in with your corner button, then tap the shared charm!'
    );
    setIsPaused(false);
    setResult(null);
  }, [makePlayers, playerCount]);

  useEffect(() => {
    return () => clearAllTimers();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPaused((prev) => !prev);
        return;
      }
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault();
        handleBuzz(1);
      } else if (k === 'enter') {
        handleBuzz(2);
      } else if (k === 'u') {
        handleBuzz(3);
      } else if (k === 'r') {
        handleBuzz(4);
      } else if (k >= '1' && k <= '6') {
        const idx = Number(k) - 1;
        const item = pair.right[idx];
        if (item) handlePickCharm(item.charm.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBuzz, handlePickCharm, pair.right]);

  const activeBuzzerName = useMemo(
    () => players.find((p) => p.id === buzzedId)?.name ?? null,
    [buzzedId, players]
  );

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const p = players.find((pl) => pl.id === slotId);
    if (!p || p.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isBuzzed = buzzedId === slotId;

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          soundEngine.unlockNow();
          handleBuzz(slotId);
        }}
        style={{
          ...(isBuzzed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-20 w-20 sm:h-24 sm:w-24 flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-xs sm:text-sm">
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[9px] sm:text-[10px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-2.5 w-2.5" aria-hidden="true" />
          {isBuzzed ? 'PICK!' : 'BUZZ!'}
        </span>
      </button>
    );
  };

  const renderDisc = (
    items: DeckPair['left'],
    label: string,
    showNumbers: boolean
  ) => (
    <div className="relative flex flex-col items-center">
      <div
        className="relative h-[225px] w-[225px] sm:h-[290px] sm:w-[290px] md:h-[320px] md:w-[320px] rounded-full border-[6px] border-amber-300/70 shadow-[0_18px_46px_rgba(4,20,24,0.6),inset_0_4px_18px_rgba(255,255,255,0.25)]"
        style={{
          background:
            'radial-gradient(circle at 35% 30%, #FDFBF7 0%, #EFE8D8 65%, #D9CEB8 100%)',
        }}
      >
        {/* Subtle brass ring groove */}
        <div className="pointer-events-none absolute inset-2.5 rounded-full border-2 border-dashed border-amber-700/20" />

        {items.map((item, idx) => {
          const isMatch = revealedMatch && item.charm.id === pair.matchId;
          const canTap = !revealedMatch && (buzzedId !== null || playerCount === 1);

          return (
            <button
              key={`${label}-${item.charm.id}`}
              type="button"
              disabled={!canTap}
              onClick={() => {
                soundEngine.unlockNow();
                handlePickCharm(item.charm.id);
              }}
              aria-label={`${item.charm.label}${showNumbers ? ` option ${idx + 1}` : ''}`}
              style={{
                left: `${item.pos.x}%`,
                top: `${item.pos.y}%`,
                transform: `translate(-50%, -50%) scale(${isMatch ? item.pos.scale * 1.18 : item.pos.scale}) rotate(${item.pos.rot}deg)`,
                boxShadow: isMatch
                  ? `0 0 0 4px #FACC15, 0 0 26px ${item.charm.accent}`
                  : '0 6px 14px rgba(15,23,42,0.22)',
              }}
              className={`group absolute flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-2xl border-2 bg-[#141824] p-2 transition-all duration-150 ${
                isMatch
                  ? 'z-10 border-amber-300'
                  : canTap
                    ? 'border-white/60 hover:scale-110 active:scale-95 cursor-pointer'
                    : 'border-white/30 cursor-default'
              }`}
            >
              {item.charm.renderSvg()}
              {showNumbers && (
                <span className="absolute -bottom-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-white/70 bg-amber-400 font-mono text-[10px] font-extrabold text-slate-950 shadow">
                  {idx + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <span className="mt-2 rounded-full bg-black/35 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-teal-100">
        {label}
      </span>
    </div>
  );

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Find Match"
        subtitle="Two showcase discs share ONE exact charm — spot and claim it first!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={() => setIsPaused((p) => !p)}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-teal-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-teal-200 shadow-xs">
              <Timer className="h-3 w-3 text-teal-400" />
              Round {round}/{TOTAL_ROUNDS}
            </span>
            {players.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  buzzedId === p.id ? 'ring-2 ring-amber-400' : ''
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
                <span>{p.score}</span>
              </div>
            ))}
          </div>
        }
      />

      {/* Emerald Bazaar Tabletop Stage framed on Pearl Backdrop */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-1.5 sm:p-3">
        <div
          className="relative flex h-full w-full max-w-5xl flex-col items-center justify-between rounded-3xl border-[5px] border-[#0F5257] p-3 sm:p-5 shadow-[0_20px_54px_rgba(20,24,36,0.22)]"
          style={{
            background:
              'radial-gradient(circle at 50% 40%, #134E4A 0%, #0B3332 62%, #061D1E 100%)',
          }}
        >
          <div className="flex flex-wrap items-center justify-center gap-2 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-300/35 bg-black/35 px-3.5 py-1 font-display text-xs sm:text-sm font-extrabold text-teal-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>{banner}</span>
            </span>
            {activeBuzzerName && !revealedMatch && playerCount > 1 && (
              <span className="rounded-full bg-amber-400 px-3 py-1 font-display text-xs font-extrabold text-slate-950 shadow">
                {activeBuzzerName} Active · Keys 1–6 or Tap!
              </span>
            )}
          </div>

          {/* Two Large Showcase Discs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-8 my-auto">
            {renderDisc(pair.left, 'Deck A', false)}
            {renderDisc(pair.right, 'Deck B (1–6)', true)}
          </div>

          <div className="text-center text-[11px] font-semibold text-teal-200/80">
            12 custom arcade charms · Every pair of discs shares exactly 1 match
          </div>
        </div>

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')
        ) : (
          <>
            {renderCornerPlaceholder(renderRoundCorner)}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Find Match"
          onResume={() => setIsPaused(false)}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Find Match"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};

function renderCornerPlaceholder(
  renderFn: (slotId: 1 | 2 | 3 | 4, posClass: string) => React.ReactNode
) {
  return (
    <>
      {renderFn(1, 'absolute bottom-2.5 left-2.5')}
      {renderFn(2, 'absolute bottom-2.5 right-2.5')}
      {renderFn(3, 'absolute top-2.5 left-2.5')}
      {renderFn(4, 'absolute top-2.5 right-2.5')}
    </>
  );
}
