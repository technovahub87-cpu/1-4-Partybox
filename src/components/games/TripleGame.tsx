import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RelicDef {
  key: string;
  label: string;
  color: string;
  bgGradient: string;
  glow: string;
  renderSvg: () => React.ReactNode;
}

const RELICS: RelicDef[] = [
  {
    key: 'crown',
    label: 'Royal Crown',
    color: '#FACC15',
    bgGradient: 'radial-gradient(circle at 32% 28%, #78350F 0%, #451A03 68%, #1C0A02 100%)',
    glow: 'rgba(250,204,21,0.52)',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
        <defs>
          <linearGradient id="tr-crown" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF9C3" />
            <stop offset="45%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        <path
          d="M10 45L14 20L25 30L32 13L39 30L50 20L54 45Z"
          fill="url(#tr-crown)"
          stroke="#090514"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M12 45C12 42 52 42 52 45C52 51 44 53 32 53C20 53 12 51 12 45Z"
          fill="#D97706"
          stroke="#090514"
          strokeWidth="2.8"
        />
        <circle cx="32" cy="13" r="4.5" fill="#FB7185" stroke="#090514" strokeWidth="2.2" />
        <circle cx="14" cy="20" r="3.8" fill="#38BDF8" stroke="#090514" strokeWidth="2" />
        <circle cx="50" cy="20" r="3.8" fill="#4ADE80" stroke="#090514" strokeWidth="2" />
        <circle cx="32" cy="47" r="3" fill="#FEF08A" />
      </svg>
    ),
  },
  {
    key: 'gem',
    label: 'Sapphire Prism',
    color: '#38BDF8',
    bgGradient: 'radial-gradient(circle at 32% 28%, #075985 0%, #0C4A6E 68%, #061E31 100%)',
    glow: 'rgba(56,189,248,0.52)',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
        <defs>
          <linearGradient id="tr-gem" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E0F2FE" />
            <stop offset="48%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        <path
          d="M18 13L46 13L57 28L32 54L7 28Z"
          fill="url(#tr-gem)"
          stroke="#090514"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M18 13L46 13L39 28L25 28Z" fill="rgba(255,255,255,0.45)" />
        <path d="M7 28L57 28M25 28L32 54M39 28L32 54" stroke="#E0F2FE" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    key: 'flame',
    label: 'Ruby Ember',
    color: '#FB7185',
    bgGradient: 'radial-gradient(circle at 32% 28%, #9F1239 0%, #580923 68%, #250410 100%)',
    glow: 'rgba(251,113,133,0.52)',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
        <defs>
          <linearGradient id="tr-flame" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FECDD3" />
            <stop offset="45%" stopColor="#FB7185" />
            <stop offset="100%" stopColor="#BE123C" />
          </linearGradient>
        </defs>
        <path
          d="M34 8C44 19 51 28 50 39C49 49 41 55 32 55C21 55 14 47 14 37C14 29 19 22 23 19C23 24 25 26 27 26C26 19 29 12 34 8Z"
          fill="url(#tr-flame)"
          stroke="#090514"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M33 27C38 33 41 38 40 44C39 49 36 52 32 52C27 52 24 48 24 43C24 38 28 32 33 27Z"
          fill="#FEF08A"
          stroke="#090514"
          strokeWidth="2"
        />
      </svg>
    ),
  },
  {
    key: 'clover',
    label: 'Emerald Leaf',
    color: '#4ADE80',
    bgGradient: 'radial-gradient(circle at 32% 28%, #166534 0%, #0D4424 68%, #041D0E 100%)',
    glow: 'rgba(74,222,128,0.52)',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
        <defs>
          <radialGradient id="tr-clov" cx="35%" cy="35%">
            <stop offset="0%" stopColor="#DCFCE7" />
            <stop offset="52%" stopColor="#4ADE80" />
            <stop offset="100%" stopColor="#15803D" />
          </radialGradient>
        </defs>
        <path
          d="M32 35C33 47 30 53 22 56"
          stroke="#22C55E"
          strokeWidth="6"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="23" cy="23" r="10.5" fill="url(#tr-clov)" stroke="#090514" strokeWidth="2.8" />
        <circle cx="41" cy="23" r="10.5" fill="url(#tr-clov)" stroke="#090514" strokeWidth="2.8" />
        <circle cx="23" cy="38" r="10.5" fill="url(#tr-clov)" stroke="#090514" strokeWidth="2.8" />
        <circle cx="41" cy="38" r="10.5" fill="url(#tr-clov)" stroke="#090514" strokeWidth="2.8" />
        <circle cx="32" cy="30.5" r="4.5" fill="#BBF7D0" />
      </svg>
    ),
  },
  {
    key: 'moon',
    label: 'Amethyst Moon',
    color: '#C084FC',
    bgGradient: 'radial-gradient(circle at 32% 28%, #5B21B6 0%, #3B0764 68%, #1A0330 100%)',
    glow: 'rgba(192,132,252,0.52)',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
        <defs>
          <linearGradient id="tr-moon" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F3E8FF" />
            <stop offset="50%" stopColor="#C084FC" />
            <stop offset="100%" stopColor="#6B21A8" />
          </linearGradient>
        </defs>
        <path
          d="M39 10C26 11 16 21 16 34C16 47 27 55 40 53C46 52 50 49 53 45C42 47 33 40 33 29C33 20 37 14 43 10C41 10 40 10 39 10Z"
          fill="url(#tr-moon)"
          stroke="#090514"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M46 16L48 21L53 23L48 25L46 30L44 25L39 23L44 21Z"
          fill="#FEF08A"
          stroke="#090514"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    key: 'sun',
    label: 'Solar Burst',
    color: '#FB923C',
    bgGradient: 'radial-gradient(circle at 32% 28%, #9A3412 0%, #5A1B08 68%, #280A03 100%)',
    glow: 'rgba(251,146,60,0.52)',
    renderSvg: () => (
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]">
        <defs>
          <radialGradient id="tr-sun" cx="38%" cy="35%">
            <stop offset="0%" stopColor="#FEF9C3" />
            <stop offset="50%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#EA580C" />
          </radialGradient>
        </defs>
        <path
          d="M32 6L37 16L48 11L45 22L57 25L48 33L55 43L43 44L44 56L34 49L26 57L24 45L12 48L18 37L8 30L18 24L13 13L25 17Z"
          fill="url(#tr-sun)"
          stroke="#090514"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="32" r="10.5" fill="#FEF08A" stroke="#090514" strokeWidth="2.4" />
      </svg>
    ),
  },
];

interface RelicTile {
  index: number;
  relicKey: string;
  burstKey: number;
  justMatched: boolean;
}

interface TriplePlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  score: number;
  streak: number;
  cursor: number;
  pickedIndices: number[];
}

const GRID_COLS = 4;
const GRID_ROWS = 4;
const BOARD_SIZE = GRID_COLS * GRID_ROWS;
const MATCH_DURATION = 45;

function ensureGuaranteedTriples(tiles: RelicTile[]): RelicTile[] {
  const counts: Record<string, number> = {};
  for (const t of tiles) {
    counts[t.relicKey] = (counts[t.relicKey] ?? 0) + 1;
  }
  const tripleKinds = Object.values(counts).filter((c) => c >= 3).length;
  if (tripleKinds >= 2) return tiles;

  const next = tiles.map((t) => ({ ...t }));
  const chosenA = RELICS[Math.floor(Math.random() * RELICS.length)].key;
  let chosenB = RELICS[Math.floor(Math.random() * RELICS.length)].key;
  if (chosenB === chosenA) chosenB = RELICS[(RELICS.findIndex((r) => r.key === chosenA) + 1) % RELICS.length].key;

  const indices = Array.from({ length: BOARD_SIZE }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  for (let k = 0; k < 3; k++) {
    next[indices[k]].relicKey = chosenA;
    next[indices[k + 3]].relicKey = chosenB;
  }
  return next;
}

function createBoard(): RelicTile[] {
  const initial: RelicTile[] = Array.from({ length: BOARD_SIZE }, (_, idx) => ({
    index: idx,
    relicKey: RELICS[Math.floor(Math.random() * RELICS.length)].key,
    burstKey: 0,
    justMatched: false,
  }));
  return ensureGuaranteedTriples(initial);
}

export const TripleGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION);
  const [board, setBoard] = useState<RelicTile[]>(createBoard);
  const [players, setPlayers] = useState<TriplePlayer[]>([]);
  const [callout, setCallout] = useState<string>('Claim 3 matching luminous relics!');
  const [calloutTone, setCalloutTone] = useState<'normal' | 'burst'>('normal');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;
  const countdownDoneRef = useRef(false);
  const padOriginRef = useRef<Record<number, { x: number; y: number; moved: boolean } | null>>({});
  const boardRef = useRef<RelicTile[]>(board);
  boardRef.current = board;
  const playersRef = useRef<TriplePlayer[]>(players);
  playersRef.current = players;
  const burstTimeoutRef = useRef<number | null>(null);

  const relicByKey = useMemo(() => {
    const map: Record<string, RelicDef> = {};
    for (const r of RELICS) map[r.key] = r;
    return map;
  }, []);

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
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
    setResult(null);
    setCountdownText('3');
    setTimeLeft(MATCH_DURATION);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const startCursors = playerCount === 2 ? [12, 3] : [0, 3, 12, 15];
    const roster: TriplePlayer[] = [];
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
        score: 0,
        streak: 0,
        cursor: startCursors[i] ?? 0,
        pickedIndices: [],
      });
    }

    setBoard(createBoard());
    setPlayers(roster);
    setCallout('Claim 3 matching luminous relics!');
    setCalloutTone('normal');
    countdownDoneRef.current = false;

    let cd = 2.4;
    let lastShown = 3;
    let rem = MATCH_DURATION;
    let finished = false;
    let countdownClearTimer: number | null = null;
    soundEngine.playCountdownTick(false);

    const intervalId = window.setInterval(() => {
      if (isPausedRef.current || finished) return;
      if (cd > 0) {
        cd -= 0.1;
        const ceil = Math.ceil(cd);
        if (ceil !== lastShown && ceil > 0) {
          lastShown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (cd <= 0) {
          countdownDoneRef.current = true;
          setCountdownText('GO!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 480);
        }
      } else {
        rem = Math.max(0, rem - 0.1);
        setTimeLeft(Math.ceil(rem));
        if (rem <= 0) {
          finished = true;
          const finalPlayers = playersRef.current;
          const topScore = Math.max(...finalPlayers.map((p) => p.score));
          const winners = finalPlayers.filter((p) => p.score === topScore);
          let headline =
            winners.length === 1 ? `${winners[0].name} Wins Triple!` : 'Triple Relic Draw!';
          let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
          let isTeamWinner = (p: TriplePlayer) => p.score === topScore;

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
              headline = `2v2 Triple Draw (${teamA}-${teamB})!`;
              winningHumanIds = [1, 2, 3, 4];
              isTeamWinner = () => true;
            }
          }

          const matchResult: MatchResult = {
            headline,
            subline: '45-Second Faceted Relic Blitz complete.',
            winningHumanIds,
            entries: finalPlayers.map((p) => ({
              slotId: p.id,
              name:
                selectedMode === '2v2'
                  ? `${p.name} · Team ${p.id === 1 || p.id === 3 ? 'A' : 'B'}`
                  : p.name,
              isAi: p.isAi,
              colorHex: p.color,
              scoreLabel: `${p.score} PTS`,
              numericScore: p.score,
              isWinner: isTeamWinner(p),
            })),
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }
    }, 100);

    return () => {
      window.clearInterval(intervalId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      if (burstTimeoutRef.current !== null) window.clearTimeout(burstTimeoutRef.current);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const moveCursor = useCallback((slotId: 1 | 2 | 3 | 4, dr: number, dc: number) => {
    if (isPausedRef.current || !countdownDoneRef.current || resultRef.current) return;
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id !== slotId) return p;
        const row = Math.floor(p.cursor / GRID_COLS);
        const col = p.cursor % GRID_COLS;
        const nr = (row + dr + GRID_ROWS) % GRID_ROWS;
        const nc = (col + dc + GRID_COLS) % GRID_COLS;
        return { ...p, cursor: nr * GRID_COLS + nc };
      })
    );
  }, []);

  const pickTileForPlayer = useCallback((slotId: 1 | 2 | 3 | 4, tileIndex: number) => {
    if (isPausedRef.current || !countdownDoneRef.current || resultRef.current) return;
    const currentBoard = boardRef.current;
    const targetTile = currentBoard[tileIndex];
    if (!targetTile) return;

    setPlayers((prev) => {
      const player = prev.find((p) => p.id === slotId);
      if (!player) return prev;

      if (player.pickedIndices.includes(tileIndex)) {
        soundEngine.playDiceLock(false);
        return prev.map((p) =>
          p.id === slotId
            ? { ...p, cursor: tileIndex, pickedIndices: p.pickedIndices.filter((i) => i !== tileIndex) }
            : p
        );
      }

      const firstIdx = player.pickedIndices[0];
      if (firstIdx !== undefined && currentBoard[firstIdx]?.relicKey !== targetTile.relicKey) {
        soundEngine.playCardMismatch();
        return prev.map((p) =>
          p.id === slotId ? { ...p, cursor: tileIndex, pickedIndices: [tileIndex], streak: 0 } : p
        );
      }

      const nextPicked = [...player.pickedIndices, tileIndex];
      if (nextPicked.length < 3) {
        soundEngine.playCardFlip();
        return prev.map((p) =>
          p.id === slotId ? { ...p, cursor: tileIndex, pickedIndices: nextPicked } : p
        );
      }

      const nextStreak = player.streak + 1;
      const mult = Math.min(3, nextStreak);
      const earned = 2 + mult;
      soundEngine.playTripleMatch(nextStreak);
      setCallout(
        `${player.name} · TRIPLE BURST +${earned} pts${nextStreak >= 2 ? ` (${nextStreak}× Streak!)` : ''}`
      );
      setCalloutTone('burst');
      if (burstTimeoutRef.current !== null) window.clearTimeout(burstTimeoutRef.current);
      burstTimeoutRef.current = window.setTimeout(() => setCalloutTone('normal'), 650);

      setBoard((prevBoard) => {
        const replaced = prevBoard.map((t) =>
          nextPicked.includes(t.index)
            ? {
                ...t,
                relicKey: RELICS[Math.floor(Math.random() * RELICS.length)].key,
                burstKey: t.burstKey + 1,
                justMatched: true,
              }
            : { ...t, justMatched: false }
        );
        return ensureGuaranteedTriples(replaced);
      });

      return prev.map((p) => {
        if (p.id === slotId) {
          return {
            ...p,
            cursor: tileIndex,
            score: p.score + earned,
            streak: nextStreak,
            pickedIndices: [],
          };
        }
        return {
          ...p,
          pickedIndices: p.pickedIndices.filter((idx) => !nextPicked.includes(idx)),
        };
      });
    });
  }, []);

  // Smart AI Rival in 1P Mode
  useEffect(() => {
    if (playerCount !== 1) return;
    const aiStep = window.setInterval(() => {
      if (isPausedRef.current || !countdownDoneRef.current || resultRef.current) return;
      const ai = playersRef.current.find((p) => p.isAi);
      if (!ai) return;
      const b = boardRef.current;

      if (ai.pickedIndices.length > 0) {
        const wantKey = b[ai.pickedIndices[0]]?.relicKey;
        const candidate = b.find(
          (t) => t.relicKey === wantKey && !ai.pickedIndices.includes(t.index)
        );
        if (candidate) {
          pickTileForPlayer(ai.id, candidate.index);
          return;
        }
      }

      const groups: Record<string, number[]> = {};
      for (const t of b) {
        groups[t.relicKey] = groups[t.relicKey] ?? [];
        groups[t.relicKey].push(t.index);
      }
      const tripleGroup = Object.values(groups).find((arr) => arr.length >= 3);
      if (tripleGroup) {
        const pickIdx = tripleGroup[Math.floor(Math.random() * tripleGroup.length)];
        pickTileForPlayer(ai.id, pickIdx);
      }
    }, 820);

    return () => window.clearInterval(aiStep);
  }, [pickTileForPlayer, playerCount]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (e.repeat) return;
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();

      if (k === 'w') moveCursor(1, -1, 0);
      else if (k === 's') moveCursor(1, 1, 0);
      else if (k === 'a') moveCursor(1, 0, -1);
      else if (k === 'd') moveCursor(1, 0, 1);
      else if (k === ' ') {
        const p1 = playersRef.current.find((p) => p.id === 1);
        if (p1) pickTileForPlayer(1, p1.cursor);
      }

      if (playerCount >= 2) {
        if (k === 'arrowup') moveCursor(2, -1, 0);
        else if (k === 'arrowdown') moveCursor(2, 1, 0);
        else if (k === 'arrowleft') moveCursor(2, 0, -1);
        else if (k === 'arrowright') moveCursor(2, 0, 1);
        else if (k === 'enter') {
          const p2 = playersRef.current.find((p) => p.id === 2);
          if (p2) pickTileForPlayer(2, p2.cursor);
        }
      }

      if (playerCount >= 3) {
        if (k === 'i') moveCursor(3, -1, 0);
        else if (k === 'k') moveCursor(3, 1, 0);
        else if (k === 'j') moveCursor(3, 0, -1);
        else if (k === 'l') moveCursor(3, 0, 1);
        else if (k === 'u') {
          const p3 = playersRef.current.find((p) => p.id === 3);
          if (p3) pickTileForPlayer(3, p3.cursor);
        }
      }

      if (playerCount >= 4) {
        if (k === 't') moveCursor(4, -1, 0);
        else if (k === 'g') moveCursor(4, 1, 0);
        else if (k === 'f') moveCursor(4, 0, -1);
        else if (k === 'h') moveCursor(4, 0, 1);
        else if (k === 'r') {
          const p4 = playersRef.current.find((p) => p.id === 4);
          if (p4) pickTileForPlayer(4, p4.cursor);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moveCursor, pickTileForPlayer, playerCount, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, moved: false };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) >= 24) {
      if (Math.abs(dx) > Math.abs(dy)) {
        moveCursor(slotId, 0, dx > 0 ? 1 : -1);
      } else {
        moveCursor(slotId, dy > 0 ? 1 : -1, 0);
      }
      padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, moved: true };
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    const origin = padOriginRef.current[slotId];
    if (origin && !origin.moved) {
      const p = playersRef.current.find((pl) => pl.id === slotId);
      if (p) pickTileForPlayer(slotId, p.cursor);
    }
    padOriginRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const p = players.find((pl) => pl.id === slotId);
    if (!p || p.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim and claim relic`}
        style={{
          ...(pressed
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
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${p.score} pts · ${p.pickedIndices.length}/3`}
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

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Triple"
        subtitle="Drag corner pad or tap 3 matching relics to build Streak Multipliers!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-purple-200 shadow-xs">
              <Timer className="h-3 w-3 text-purple-300" />
              {timeLeft}s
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

      {/* Full-Viewport Obsidian & Gold Relic Vault */}
      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <div
          className="flex h-full w-full flex-col items-center justify-center px-4 sm:px-36 pt-4 pb-32 sm:py-6"
          style={{
            background:
              'radial-gradient(circle at 50% 38%, #34165E 0%, #18092E 64%, #090414 100%)',
          }}
        >
          <div
            className={`mb-3 text-center font-display text-sm sm:text-base font-extrabold transition-transform duration-150 ${
              calloutTone === 'burst' ? 'scale-105 text-amber-300' : 'text-purple-100'
            }`}
          >
            {callout}
          </div>

          <div className="grid w-full max-w-[440px] sm:max-w-[540px] lg:max-w-[590px] grid-cols-4 gap-3 sm:gap-4">
            {board.map((tile) => {
              const relic = relicByKey[tile.relicKey] ?? RELICS[0];
              const ownersCursor = players.filter((p) => p.cursor === tile.index);
              const pickedBy = players.filter((p) => p.pickedIndices.includes(tile.index));
              const cursorRingColor = ownersCursor[0]?.color;

              return (
                <button
                  key={`${tile.index}-${tile.burstKey}`}
                  type="button"
                  onClick={() => {
                    soundEngine.unlockNow();
                    pickTileForPlayer(1, tile.index);
                  }}
                  style={{
                    background: relic.bgGradient,
                    boxShadow:
                      pickedBy.length > 0
                        ? `0 0 28px ${pickedBy[0].color}, inset 0 3px 10px rgba(255,255,255,0.45)`
                        : cursorRingColor
                          ? `0 0 0 3px ${cursorRingColor}, 0 10px 22px rgba(0,0,0,0.55)`
                          : tile.justMatched
                            ? `0 0 24px ${relic.glow}, 0 10px 22px rgba(0,0,0,0.55)`
                            : '0 10px 22px rgba(0,0,0,0.55), inset 0 2px 6px rgba(255,255,255,0.22)',
                  }}
                  aria-label={`${relic.label} relic tile`}
                  className={`relative flex aspect-square items-center justify-center rounded-3xl border-[3px] transition-transform duration-150 hover:scale-[1.04] active:scale-[0.94] cursor-pointer ${
                    pickedBy.length > 0
                      ? 'scale-[1.06] border-amber-300'
                      : 'border-[#090514]'
                  }`}
                >
                  {/* Faceted Medallion Rim */}
                  <div
                    className="flex h-[82%] w-[82%] items-center justify-center rounded-2xl border border-white/20 p-2 sm:p-2.5"
                    style={{
                      boxShadow: `inset 0 0 22px ${relic.glow}`,
                    }}
                  >
                    {relic.renderSvg()}
                  </div>

                  {/* Player Cursor Indicators */}
                  {ownersCursor.length > 0 && (
                    <div className="pointer-events-none absolute -top-2 right-1.5 flex gap-1">
                      {ownersCursor.map((oc) => (
                        <span
                          key={oc.id}
                          style={{ backgroundColor: oc.color }}
                          className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#090514] text-[9px] font-black text-white shadow"
                        >
                          {oc.isAi ? 'A' : oc.id}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Selected Owner Tag */}
                  {pickedBy.length > 0 && (
                    <div className="pointer-events-none absolute -bottom-1.5 left-1.5 flex gap-1">
                      {pickedBy.map((pb) => (
                        <span
                          key={pb.id}
                          style={{ backgroundColor: pb.color }}
                          className="rounded-full border-2 border-[#090514] px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow"
                        >
                          {pb.isAi ? 'AI' : `P${pb.id}`}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-purple-300 drop-shadow-[0_6px_28px_rgba(192,132,252,0.85)]">
              {countdownText}
            </div>
          </div>
        )}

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
          gameTitle="Triple"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Triple"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
