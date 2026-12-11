import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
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
            <stop offset="0%" stopColor="#FEF9C3" />
            <stop offset="52%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
        </defs>
        <path
          d="M10 45L14 21L25 31L32 13L39 31L50 21L54 45Z"
          fill="url(#fm-crown)"
          stroke="#090514"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <path
          d="M11 45C11 42 53 42 53 45C53 51 44 53 32 53C20 53 11 51 11 45Z"
          fill="#B45309"
          stroke="#090514"
          strokeWidth="2.6"
        />
        <circle cx="32" cy="13" r="4.5" fill="#FF3B5C" stroke="#090514" strokeWidth="2" />
        <circle cx="14" cy="21" r="3.6" fill="#38BDF8" stroke="#090514" strokeWidth="1.8" />
        <circle cx="50" cy="21" r="3.6" fill="#4ADE80" stroke="#090514" strokeWidth="1.8" />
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
        <path d="M27 45L21 56L32 51L43 56L37 45Z" fill="#F97316" stroke="#090514" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M25 35L14 44L25 46Z" fill="#E11D48" stroke="#090514" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M39 35L50 44L39 46Z" fill="#E11D48" stroke="#090514" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M32 8C43 18 45 34 39 46H25C19 34 21 18 32 8Z" fill="url(#fm-roc)" stroke="#090514" strokeWidth="2.8" strokeLinejoin="round" />
        <circle cx="32" cy="25" r="6" fill="#38BDF8" stroke="#090514" strokeWidth="2.2" />
        <circle cx="30" cy="23" r="2" fill="#E0F2FE" />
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
        <polygon points="18,14 46,14 56,28 32,54 8,28" fill="url(#fm-gem)" stroke="#090514" strokeWidth="2.8" strokeLinejoin="round" />
        <polygon points="18,14 46,14 39,28 25,28" fill="rgba(255,255,255,0.48)" />
        <path d="M8 28L56 28M25 28L32 54M39 28L32 54" stroke="#E0F2FE" strokeWidth="1.8" strokeLinecap="round" />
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
          stroke="#090514"
          strokeWidth="2.8"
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
        <path d="M32 36Q33 52 24 56" stroke="#22C55E" strokeWidth="5.5" strokeLinecap="round" fill="none" />
        <circle cx="24" cy="23" r="10" fill="url(#fm-clov)" stroke="#090514" strokeWidth="2.6" />
        <circle cx="40" cy="23" r="10" fill="url(#fm-clov)" stroke="#090514" strokeWidth="2.6" />
        <circle cx="24" cy="38" r="10" fill="url(#fm-clov)" stroke="#090514" strokeWidth="2.6" />
        <circle cx="40" cy="38" r="10" fill="url(#fm-clov)" stroke="#090514" strokeWidth="2.6" />
      </svg>
    ),
  },
  {
    id: 'burger',
    label: 'Mega Burger',
    accent: '#FB923C',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <path d="M12 29C12 15 52 15 52 29Z" fill="#F59E0B" stroke="#090514" strokeWidth="2.6" strokeLinejoin="round" />
        <circle cx="24" cy="22" r="1.8" fill="#FEF3C7" />
        <circle cx="34" cy="20" r="1.8" fill="#FEF3C7" />
        <circle cx="42" cy="23" r="1.8" fill="#FEF3C7" />
        <path d="M10 32Q18 28 24 33Q32 28 40 33Q46 28 54 32" stroke="#4ADE80" strokeWidth="5" strokeLinecap="round" fill="none" />
        <path d="M12 36C12 34 52 34 52 36C52 41 48 43 32 43C16 43 12 41 12 36Z" fill="#78350F" stroke="#090514" strokeWidth="2.4" />
        <path d="M14 44H50C50 52 14 52 14 44Z" fill="#D97706" stroke="#090514" strokeWidth="2.6" strokeLinejoin="round" />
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
        <path d="M18 36C14 46 10 50 16 52M26 40C24 50 22 54 27 54M38 40C40 50 42 54 37 54M46 36C50 46 54 50 48 52" stroke="#F472B6" strokeWidth="5.2" strokeLinecap="round" fill="none" />
        <circle cx="32" cy="26" r="16" fill="url(#fm-octo)" stroke="#090514" strokeWidth="2.8" />
        <circle cx="26" cy="25" r="3.4" fill="#FFF" />
        <circle cx="38" cy="25" r="3.4" fill="#FFF" />
        <circle cx="26.5" cy="25.5" r="1.6" fill="#090514" />
        <circle cx="38.5" cy="25.5" r="1.6" fill="#090514" />
      </svg>
    ),
  },
  {
    id: 'anchor',
    label: 'Gold Anchor',
    accent: '#0EA5E9',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <circle cx="32" cy="14" r="5" fill="#0EA5E9" stroke="#090514" strokeWidth="2.8" />
        <path d="M32 19V50M20 26H44" stroke="#38BDF8" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M14 38C16 52 48 52 50 38" fill="none" stroke="#38BDF8" strokeWidth="5.5" strokeLinecap="round" />
        <polygon points="10,40 20,34 17,45" fill="#E0F2FE" stroke="#090514" strokeWidth="2" strokeLinejoin="round" />
        <polygon points="54,40 44,34 47,45" fill="#E0F2FE" stroke="#090514" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'compass',
    label: 'Sun Compass',
    accent: '#F97316',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <circle cx="32" cy="32" r="20" fill="#1E293B" stroke="#FBBF24" strokeWidth="3.8" />
        <polygon points="32,14 39,32 32,29 25,32" fill="#EF4444" stroke="#090514" strokeWidth="1.8" strokeLinejoin="round" />
        <polygon points="32,50 39,32 32,35 25,32" fill="#E2E8F0" stroke="#090514" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="32" cy="32" r="4" fill="#FACC15" stroke="#090514" strokeWidth="1.6" />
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
            <stop offset="55%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#92400E" />
          </linearGradient>
        </defs>
        <path d="M18 18H10C10 27 14 30 19 30" fill="none" stroke="#FDE047" strokeWidth="3.8" strokeLinecap="round" />
        <path d="M46 18H54C54 27 50 30 45 30" fill="none" stroke="#FDE047" strokeWidth="3.8" strokeLinecap="round" />
        <path d="M18 14H46V27C46 35 39 40 32 40C25 40 18 35 18 27Z" fill="url(#fm-cup)" stroke="#090514" strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M29 40H35L36 48H28Z" fill="#D97706" stroke="#090514" strokeWidth="2" />
        <path d="M20 49C20 47 44 47 44 49C45 53 42 55 32 55C22 55 19 53 20 49Z" fill="#78350F" stroke="#090514" strokeWidth="2.4" />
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
          d="M18 16V34C18 45 46 45 46 34V16"
          fill="none"
          stroke="#090514"
          strokeWidth="15"
          strokeLinecap="round"
        />
        <path
          d="M18 16V34C18 45 46 45 46 34V16"
          fill="none"
          stroke="#EF4444"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d="M12 14C12 11 24 11 24 14V21H12Z"
          fill="#E2E8F0"
          stroke="#090514"
          strokeWidth="2.2"
        />
        <path
          d="M40 14C40 11 52 11 52 14V21H40Z"
          fill="#E2E8F0"
          stroke="#090514"
          strokeWidth="2.2"
        />
      </svg>
    ),
  },
  {
    id: 'pizza',
    label: 'Hot Slice',
    accent: '#EA580C',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <path d="M14 16Q32 8 50 16L32 54Z" fill="#FDE047" stroke="#090514" strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M13 17Q32 9 51 17" stroke="#D97706" strokeWidth="6.5" strokeLinecap="round" fill="none" />
        <circle cx="32" cy="26" r="4.6" fill="#EF4444" stroke="#090514" strokeWidth="1.5" />
        <circle cx="26" cy="35" r="4.2" fill="#EF4444" stroke="#090514" strokeWidth="1.5" />
        <circle cx="37" cy="37" r="4" fill="#22C55E" stroke="#090514" strokeWidth="1.5" />
      </svg>
    ),
  },
];

const DISC_SLOTS: Array<{ x: number; y: number; scale: number; rot: number }> = [
  { x: 50, y: 21, scale: 1.05, rot: -10 },
  { x: 76, y: 37, scale: 0.96, rot: 14 },
  { x: 70, y: 70, scale: 1.04, rot: -12 },
  { x: 34, y: 76, scale: 0.95, rot: 16 },
  { x: 23, y: 45, scale: 1.02, rot: -6 },
  { x: 50, y: 50, scale: 1.14, rot: 8 },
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
      rot: DISC_SLOTS[idx].rot + (Math.random() - 0.5) * 18,
    },
  }));
  const rightItems = shuffle([match, ...rightOthers]).map((charm, idx) => ({
    charm,
    pos: {
      ...DISC_SLOTS[idx],
      rot: DISC_SLOTS[idx].rot + (Math.random() - 0.5) * 18,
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
  const { selectedMode } = useGameModeContext();
  const makePlayers = useCallback((): SpotPlayer[] => {
    const total = playerCount === 1 ? 2 : playerCount;
    return Array.from({ length: total }, (_, idx) => {
      const id = (idx + 1) as 1 | 2 | 3 | 4;
      const slot = PLAYER_SLOTS.find((s) => s.id === id)!;
      const isAi = playerCount === 1 && id === 2;
      return {
        id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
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
      ? 'Tap the single matching charm shared by both showcase discs!'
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

      let headline =
        sorted.filter((p) => p.score === topScore).length > 1
          ? 'Eagle-Eye Tie!'
          : `${sorted[0]?.name ?? 'Player 1'} Has Eagle Eyes!`;
      let winningHumanIds = finalPlayers
        .filter((p) => p.score === topScore && !p.isAi)
        .map((p) => p.id);
      let isTeamWinner = (p: SpotPlayer) => p.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = finalPlayers
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((sum, p) => sum + p.score, 0);
        const teamB = finalPlayers
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((sum, p) => sum + p.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (p) => p.id === 1 || p.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (p) => p.id === 2 || p.id === 4;
        } else {
          headline = `2v2 Find Match Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const entries = finalPlayers.map((p) => ({
        slotId: p.id,
        name:
          selectedMode === '2v2'
            ? `${p.name} · Team ${p.id === 1 || p.id === 3 ? 'A' : 'B'}`
            : p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts`,
        numericScore: p.score,
        isWinner: isTeamWinner(p),
      }));

      const res: MatchResult = {
        headline,
        subline: `Finished ${roundRef.current} visual spot rounds`,
        winningHumanIds,
        entries,
      };
      setResult(res);
      onMatchComplete(res);
    },
    [onMatchComplete, selectedMode]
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
          ? `Round ${nextR}/${TOTAL_ROUNDS} · Spot the shared charm!`
          : `Round ${nextR}/${TOTAL_ROUNDS} · Buzz in & tap the match!`
      );
    },
    [finishGame, playerCount]
  );

  const handleBuzz = useCallback((slotId: 1 | 2 | 3 | 4) => {
    if (endedRef.current || pausedRef.current || revealedRef.current) return;
    const p = playersRef.current.find((pl) => pl.id === slotId);
    if (!p || p.isAi) return;
    if (buzzedRef.current !== null) return;
    soundEngine.playCornerPing(slotId);
    setBuzzedId(slotId);
    setBanner(`${p.name} buzzed in · Tap the matching charm or press 1–6!`);
  }, []);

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
          `${picker.name} spotted it! +${ptsEarned} pts${nextStreak >= 2 ? ` · ${nextStreak}× Streak!` : ''}`
        );

        const tid = window.setTimeout(() => {
          advanceRound(updated);
        }, 1100);
        timersRef.current.push(tid);
      } else {
        soundEngine.playBuzzWrong();
        const updated = playersRef.current.map((pl) =>
          pl.id === pickerId ? { ...pl, score: Math.max(0, pl.score - 1), streak: 0 } : pl
        );
        setPlayers(updated);
        setBuzzedId(playerCount === 1 ? 1 : null);
        setBanner(`${picker.name} missed (-1 pt) · Keep scanning!`);
      }
    },
    [advanceRound, pair.matchId, playerCount]
  );

  // Smart AI timer in 1P mode
  useEffect(() => {
    if (playerCount !== 1 || revealedMatch || isPaused || result) return;
    const delay = 2200 + Math.random() * 1400;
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
        ? 'Tap the single matching charm shared by both showcase discs!'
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Eye className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${p.score} pts · ${isBuzzed ? 'PICK!' : 'BUZZ!'}`}
        </span>
        {p.streak >= 2 && (
          <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-black text-amber-200">
            <Flame className="h-3 w-3" aria-hidden="true" />
            {p.streak}× Streak
          </span>
        )}
      </button>
    );
  };

  const renderDisc = (items: DeckPair['left'], label: string, showNumbers: boolean) => (
    <div className="relative flex flex-col items-center">
      <div
        className="relative h-[235px] w-[235px] sm:h-[315px] sm:w-[315px] lg:h-[360px] lg:w-[360px] rounded-full border-[6px] border-[#090514] shadow-[0_22px_54px_rgba(2,14,18,0.7),inset_0_4px_18px_rgba(255,255,255,0.4)]"
        style={{
          background:
            'radial-gradient(circle at 35% 30%, #FFFDF8 0%, #EFE6D3 65%, #D4C3A3 100%)',
        }}
      >
        <div className="pointer-events-none absolute inset-2.5 rounded-full border-[3px] border-amber-500/45" />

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
                transform: `translate(-50%, -50%) scale(${isMatch ? item.pos.scale * 1.2 : item.pos.scale}) rotate(${item.pos.rot}deg)`,
                boxShadow: isMatch
                  ? `0 0 0 4px #FACC15, 0 0 32px ${item.charm.accent}`
                  : '0 8px 18px rgba(9,5,20,0.34)',
              }}
              className={`group absolute flex h-[66px] w-[66px] sm:h-[84px] sm:w-[84px] lg:h-[92px] lg:w-[92px] items-center justify-center rounded-2xl border-[2.5px] bg-[#141824] p-2 transition-all duration-150 ${
                isMatch
                  ? 'z-10 border-amber-300'
                  : canTap
                    ? 'border-[#090514] hover:scale-110 active:scale-95 cursor-pointer'
                    : 'border-[#090514]/60 cursor-default'
              }`}
            >
              {item.charm.renderSvg()}
              {showNumbers && (
                <span className="absolute -bottom-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#090514] bg-amber-400 font-mono text-[10px] font-extrabold text-slate-950 shadow">
                  {idx + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <span className="mt-2.5 font-display text-xs font-extrabold uppercase tracking-wider text-teal-100/90">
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

      {/* Full-Viewport Emerald Bazaar Tabletop Stage */}
      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <div
          className="relative flex h-full w-full flex-col items-center justify-between px-4 sm:px-36 pt-4 pb-32 sm:py-6"
          style={{
            background:
              'radial-gradient(circle at 50% 40%, #155E58 0%, #0B3635 62%, #051E1F 100%)',
          }}
        >
          <div className="flex max-w-2xl flex-wrap items-center justify-center gap-2 text-center px-2">
            <span className="font-display text-sm sm:text-base font-extrabold text-teal-100">
              {banner}
            </span>
            {activeBuzzerName && !revealedMatch && playerCount > 1 && (
              <span className="font-display text-xs sm:text-sm font-black text-amber-300">
                · {activeBuzzerName} Active (Keys 1–6 or Tap)
              </span>
            )}
          </div>

          <div className="my-auto flex flex-col sm:flex-row items-center justify-center gap-5 sm:gap-10">
            {renderDisc(pair.left, 'Deck A', false)}
            {renderDisc(pair.right, 'Deck B · Keys 1–6', true)}
          </div>

          <div className="text-center text-xs font-semibold text-teal-200/80">
            12 bold-outlined arcade charms · First to {WIN_SCORE} pts or 10 rounds wins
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
