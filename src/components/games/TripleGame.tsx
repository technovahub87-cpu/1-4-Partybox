import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clover,
  Crown,
  Flame,
  Gem,
  Hand,
  Moon,
  Sparkles,
  Sun,
  Timer,
} from 'lucide-react';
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
  Icon: React.FC<{ className?: string; style?: React.CSSProperties }>;
}

const RELICS: RelicDef[] = [
  {
    key: 'crown',
    label: 'Crown',
    color: '#FACC15',
    bgGradient: 'linear-gradient(145deg, #422006 0%, #713F12 100%)',
    glow: 'rgba(250,204,21,0.45)',
    Icon: Crown,
  },
  {
    key: 'gem',
    label: 'Sapphire',
    color: '#38BDF8',
    bgGradient: 'linear-gradient(145deg, #082F49 0%, #0C4A6E 100%)',
    glow: 'rgba(56,189,248,0.45)',
    Icon: Gem,
  },
  {
    key: 'flame',
    label: 'Ruby',
    color: '#FB7185',
    bgGradient: 'linear-gradient(145deg, #4C0519 0%, #881337 100%)',
    glow: 'rgba(251,113,133,0.45)',
    Icon: Flame,
  },
  {
    key: 'clover',
    label: 'Emerald',
    color: '#4ADE80',
    bgGradient: 'linear-gradient(145deg, #052E16 0%, #14532D 100%)',
    glow: 'rgba(74,222,128,0.45)',
    Icon: Clover,
  },
  {
    key: 'moon',
    label: 'Amethyst',
    color: '#C084FC',
    bgGradient: 'linear-gradient(145deg, #2E1065 0%, #4C1D95 100%)',
    glow: 'rgba(192,132,252,0.45)',
    Icon: Moon,
  },
  {
    key: 'sun',
    label: 'Solar',
    color: '#FB923C',
    bgGradient: 'linear-gradient(145deg, #431407 0%, #7C2D12 100%)',
    glow: 'rgba(251,146,60,0.45)',
    Icon: Sun,
  },
];

interface RelicTile {
  index: number;
  relicKey: string;
  burstKey: number;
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
const BOARD_SIZE = GRID_COLS * GRID_ROWS; // 16 tiles
const MATCH_DURATION = 45;

function ensureGuaranteedTriples(tiles: RelicTile[]): RelicTile[] {
  const counts: Record<string, number> = {};
  for (const t of tiles) {
    counts[t.relicKey] = (counts[t.relicKey] ?? 0) + 1;
  }
  const tripleKinds = Object.values(counts).filter((c) => c >= 3).length;
  if (tripleKinds >= 2) return tiles;

  // Inject at least 2 valid triples cleanly
  const next = tiles.map((t) => ({ ...t }));
  const chosenA = RELICS[Math.floor(Math.random() * RELICS.length)].key;
  let chosenB = RELICS[Math.floor(Math.random() * RELICS.length)].key;
  if (chosenB === chosenA) chosenB = RELICS[1].key;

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
  const [callout, setCallout] = useState<string>('Find 3 matching relics to score!');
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

  // Setup match & countdown + timer
  useEffect(() => {
    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const startCursors = [0, 3, 12, 15];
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
    countdownDoneRef.current = false;

    let cd = 2.4;
    let lastShown = 3;
    let rem = MATCH_DURATION;
    let finished = false;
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
          window.setTimeout(() => setCountdownText(''), 480);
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
              name: p.name,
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

    return () => window.clearInterval(intervalId);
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

      // Toggle off if already selected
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
        // Different relic clicked: smoothly start fresh from this relic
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

      // 3 MATCHING RELICS CLAIMED!
      const streakBonus = player.streak >= 2 ? 2 : player.streak === 1 ? 1 : 0;
      const earned = 3 + streakBonus;
      soundEngine.playTripleMatch(player.streak + 1);
      setCallout(`${player.name}: TRIPLE CLAIMED! +${earned} pts`);

      // Refill claimed 3 tiles on the board and clear any rival selections pointing to those 3 indices
      setBoard((prevBoard) => {
        const replaced = prevBoard.map((t) =>
          nextPicked.includes(t.index)
            ? {
                ...t,
                relicKey: RELICS[Math.floor(Math.random() * RELICS.length)].key,
                burstKey: t.burstKey + 1,
              }
            : t
        );
        return ensureGuaranteedTriples(replaced);
      });

      return prev.map((p) => {
        if (p.id === slotId) {
          return {
            ...p,
            cursor: tileIndex,
            score: p.score + earned,
            streak: p.streak + 1,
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

      // Find any triple available on board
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

  // Keyboard Controls for P1-P4
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (e.repeat) return;
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();

      // P1
      if (k === 'w') moveCursor(1, -1, 0);
      else if (k === 's') moveCursor(1, 1, 0);
      else if (k === 'a') moveCursor(1, 0, -1);
      else if (k === 'd') moveCursor(1, 0, 1);
      else if (k === ' ') {
        const p1 = playersRef.current.find((p) => p.id === 1);
        if (p1) pickTileForPlayer(1, p1.cursor);
      }

      // P2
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

      // P3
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

      // P4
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-20 w-20 sm:h-24 sm:w-24 flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-xs sm:text-sm">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[9px] sm:text-[10px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-2.5 w-2.5" aria-hidden="true" />
          Pick ({p.pickedIndices.length}/3)
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Triple"
        subtitle="Drag corner pad or tap 3 matching relics to claim Triples before time runs out!"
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

      {/* Faceted Obsidian & Gold Relic Vault */}
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden p-2 sm:p-4">
        <div
          className="flex w-full max-w-2xl flex-col items-center rounded-3xl border-2 border-purple-400/40 p-3 sm:p-5 shadow-[0_0_65px_rgba(192,132,252,0.24)]"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, #2B124C 0%, #17092B 68%, #0C0518 100%)',
          }}
        >
          <div className="mb-2.5 text-center font-display text-xs sm:text-sm font-extrabold text-purple-200">
            {callout}
          </div>

          <div className="grid w-full max-w-lg grid-cols-4 gap-2.5 sm:gap-3.5">
            {board.map((tile) => {
              const relic = relicByKey[tile.relicKey] ?? RELICS[0];
              const Icon = relic.Icon;
              const ownersCursor = players.filter((p) => p.cursor === tile.index);
              const pickedBy = players.filter((p) => p.pickedIndices.includes(tile.index));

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
                        ? `0 0 24px ${pickedBy[0].color}, inset 0 2px 6px rgba(255,255,255,0.35)`
                        : `0 6px 16px rgba(0,0,0,0.45), inset 0 1px 4px rgba(255,255,255,0.18)`,
                  }}
                  aria-label={`${relic.label} relic tile`}
                  className={`relative flex aspect-square items-center justify-center rounded-2xl border-2 transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer ${
                    pickedBy.length > 0 ? 'scale-[1.04] border-amber-300' : 'border-white/15'
                  }`}
                >
                  {/* Faceted inner gem bevel */}
                  <div
                    className="flex h-[74%] w-[74%] items-center justify-center rounded-xl border border-white/15"
                    style={{
                      boxShadow: `inset 0 0 18px ${relic.glow}`,
                    }}
                  >
                    <Icon
                      className="h-7 w-7 sm:h-9 sm:w-9 drop-shadow-[0_2px_10px_rgba(255,255,255,0.35)]"
                      style={{ color: relic.color }}
                    />
                  </div>

                  {/* Player Cursor Indicators */}
                  {ownersCursor.length > 0 && (
                    <div className="pointer-events-none absolute -top-1.5 right-1 flex gap-0.5">
                      {ownersCursor.map((oc) => (
                        <span
                          key={oc.id}
                          style={{ backgroundColor: oc.color }}
                          className="h-3 w-3 rounded-full border border-white shadow"
                        />
                      ))}
                    </div>
                  )}

                  {/* Selected Ring Badge */}
                  {pickedBy.length > 0 && (
                    <div className="pointer-events-none absolute bottom-1 left-1 flex gap-0.5">
                      {pickedBy.map((pb) => (
                        <span
                          key={pb.id}
                          style={{ backgroundColor: pb.color }}
                          className="rounded-full border border-white px-1.5 text-[9px] font-extrabold text-white shadow"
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
