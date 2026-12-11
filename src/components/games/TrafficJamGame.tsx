import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CarFront, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface VehicleSpec {
  id: string;
  row: number;
  col: number;
  len: 2 | 3;
  horiz: boolean;
  isHero?: boolean;
  palette: 'hero' | 'taxi' | 'azure' | 'emerald' | 'violet' | 'coral' | 'chrome';
}

interface VehicleState extends VehicleSpec {
  visRow: number;
  visCol: number;
  escaping: boolean;
  escapeProgress: number;
}

interface JamPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  score: number;
  escapes: number;
  slides: number;
  streak: number;
  maxStreak: number;
  cursorIdx: number;
  grabbed: boolean;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 52;
const GRID_N = 6;
const CELL = 68;
const EXIT_ROW = 2;

// Verified solvable 6x6 puzzle stages (Hero car always on row 2, horizontal len 2, exits right edge)
const PUZZLE_STAGES: VehicleSpec[][] = [
  [
    { id: 'hero', row: 2, col: 0, len: 2, horiz: true, isHero: true, palette: 'hero' },
    { id: 'v1', row: 0, col: 2, len: 3, horiz: false, palette: 'azure' },
    { id: 'v2', row: 0, col: 3, len: 2, horiz: true, palette: 'taxi' },
    { id: 'v3', row: 1, col: 4, len: 3, horiz: false, palette: 'emerald' },
    { id: 'v4', row: 3, col: 0, len: 2, horiz: true, palette: 'violet' },
    { id: 'v5', row: 4, col: 2, len: 2, horiz: false, palette: 'coral' },
    { id: 'v6', row: 4, col: 3, len: 3, horiz: true, palette: 'chrome' },
  ],
  [
    { id: 'hero', row: 2, col: 1, len: 2, horiz: true, isHero: true, palette: 'hero' },
    { id: 'v1', row: 0, col: 0, len: 2, horiz: true, palette: 'taxi' },
    { id: 'v2', row: 0, col: 3, len: 3, horiz: false, palette: 'violet' },
    { id: 'v3', row: 1, col: 0, len: 3, horiz: false, palette: 'azure' },
    { id: 'v4', row: 2, col: 5, len: 3, horiz: false, palette: 'emerald' },
    { id: 'v5', row: 4, col: 1, len: 2, horiz: true, palette: 'coral' },
    { id: 'v6', row: 5, col: 2, len: 3, horiz: true, palette: 'chrome' },
    { id: 'v7', row: 3, col: 4, len: 2, horiz: false, palette: 'taxi' },
  ],
  [
    { id: 'hero', row: 2, col: 0, len: 2, horiz: true, isHero: true, palette: 'hero' },
    { id: 'v1', row: 0, col: 2, len: 3, horiz: false, palette: 'emerald' },
    { id: 'v2', row: 0, col: 4, len: 2, horiz: false, palette: 'taxi' },
    { id: 'v3', row: 1, col: 5, len: 3, horiz: false, palette: 'violet' },
    { id: 'v4', row: 3, col: 1, len: 2, horiz: true, palette: 'azure' },
    { id: 'v5', row: 4, col: 0, len: 2, horiz: false, palette: 'coral' },
    { id: 'v6', row: 4, col: 3, len: 2, horiz: true, palette: 'chrome' },
    { id: 'v7', row: 3, col: 3, len: 2, horiz: true, palette: 'taxi' },
  ],
  [
    { id: 'hero', row: 2, col: 1, len: 2, horiz: true, isHero: true, palette: 'hero' },
    { id: 'v1', row: 0, col: 1, len: 2, horiz: false, palette: 'azure' },
    { id: 'v2', row: 0, col: 2, len: 2, horiz: true, palette: 'taxi' },
    { id: 'v3', row: 1, col: 3, len: 3, horiz: false, palette: 'coral' },
    { id: 'v4', row: 0, col: 5, len: 3, horiz: false, palette: 'emerald' },
    { id: 'v5', row: 3, col: 0, len: 2, horiz: true, palette: 'violet' },
    { id: 'v6', row: 4, col: 2, len: 2, horiz: false, palette: 'chrome' },
    { id: 'v7', row: 5, col: 3, len: 3, horiz: true, palette: 'azure' },
  ],
  [
    { id: 'hero', row: 2, col: 0, len: 2, horiz: true, isHero: true, palette: 'hero' },
    { id: 'v1', row: 0, col: 0, len: 2, horiz: false, palette: 'coral' },
    { id: 'v2', row: 0, col: 2, len: 3, horiz: false, palette: 'taxi' },
    { id: 'v3', row: 0, col: 4, len: 2, horiz: true, palette: 'emerald' },
    { id: 'v4', row: 1, col: 4, len: 3, horiz: false, palette: 'violet' },
    { id: 'v5', row: 3, col: 1, len: 3, horiz: true, palette: 'azure' },
    { id: 'v6', row: 4, col: 0, len: 2, horiz: false, palette: 'chrome' },
    { id: 'v7', row: 5, col: 2, len: 3, horiz: true, palette: 'taxi' },
  ],
];

const CAR_PALETTES: Record<
  VehicleSpec['palette'],
  { top: string; mid: string; dark: string; trim: string; glow: string }
> = {
  hero: { top: '#FF6B6B', mid: '#EF4444', dark: '#991B1B', trim: '#FEF08A', glow: 'rgba(239,68,68,0.55)' },
  taxi: { top: '#FDE047', mid: '#EAB308', dark: '#A16207', trim: '#1E293B', glow: 'rgba(250,204,21,0.4)' },
  azure: { top: '#60A5FA', mid: '#2563EB', dark: '#1E3A8A', trim: '#DBEAFE', glow: 'rgba(59,130,246,0.4)' },
  emerald: { top: '#4ADE80', mid: '#16A34A', dark: '#14532D', trim: '#DCFCE7', glow: 'rgba(34,197,94,0.4)' },
  violet: { top: '#C084FC', mid: '#9333EA', dark: '#581C87', trim: '#F3E8FF', glow: 'rgba(168,85,247,0.4)' },
  coral: { top: '#FB923C', mid: '#EA580C', dark: '#7C2D12', trim: '#FFEDD5', glow: 'rgba(249,115,22,0.4)' },
  chrome: { top: '#CBD5E1', mid: '#64748B', dark: '#334155', trim: '#F8FAFC', glow: 'rgba(148,163,184,0.35)' },
};

function canMoveVehicle(vehicles: VehicleState[], idx: number, delta: number): boolean {
  const v = vehicles[idx];
  if (!v || v.escaping) return false;
  const nr = v.horiz ? v.row : v.row + delta;
  const nc = v.horiz ? v.col + delta : v.col;

  if (v.isHero && v.horiz && nc + v.len > GRID_N && nc >= 0) {
    // Check nothing blocks from hero's current right edge through col 5
    for (let c = v.col + v.len; c < GRID_N; c++) {
      if (isCellOccupied(vehicles, EXIT_ROW, c, idx)) return false;
    }
    return true;
  }

  if (nr < 0 || nc < 0) return false;
  if (v.horiz && nc + v.len > GRID_N) return false;
  if (!v.horiz && nr + v.len > GRID_N) return false;

  for (let k = 0; k < v.len; k++) {
    const r = v.horiz ? nr : nr + k;
    const c = v.horiz ? nc + k : nc;
    if (isCellOccupied(vehicles, r, c, idx)) return false;
  }
  return true;
}

function isCellOccupied(
  vehicles: VehicleState[],
  r: number,
  c: number,
  ignoreIdx: number
): boolean {
  for (let i = 0; i < vehicles.length; i++) {
    if (i === ignoreIdx) continue;
    const o = vehicles[i];
    if (o.escaping) continue;
    if (o.horiz) {
      if (r === o.row && c >= o.col && c < o.col + o.len) return true;
    } else {
      if (c === o.col && r >= o.row && r < o.row + o.len) return true;
    }
  }
  return false;
}

// Fast bounded BFS solver so AI plays genuinely smart moves toward freeing the Hero car
function findBestAiSlide(vehicles: VehicleState[]): { idx: number; delta: -1 | 1 } | null {
  const heroIdx = vehicles.findIndex((v) => v.isHero);
  if (heroIdx >= 0 && canMoveVehicle(vehicles, heroIdx, 1)) {
    // Check if hero can reach exit unobstructed
    const hero = vehicles[heroIdx];
    let clearToExit = true;
    for (let c = hero.col + hero.len; c < GRID_N; c++) {
      if (isCellOccupied(vehicles, EXIT_ROW, c, heroIdx)) {
        clearToExit = false;
        break;
      }
    }
    if (clearToExit) return { idx: heroIdx, delta: 1 };
  }

  type Node = { pos: number[]; firstMove: { idx: number; delta: -1 | 1 } | null };
  const initialPos = vehicles.map((v) => (v.horiz ? v.col : v.row));
  const encode = (p: number[]) => p.join(',');
  const visited = new Set<string>([encode(initialPos)]);
  const queue: Node[] = [{ pos: initialPos, firstMove: null }];

  const isOccupiedPos = (pos: number[], r: number, c: number, ignore: number) => {
    for (let i = 0; i < vehicles.length; i++) {
      if (i === ignore) continue;
      const spec = vehicles[i];
      const p = pos[i];
      if (spec.horiz) {
        if (r === spec.row && c >= p && c < p + spec.len) return true;
      } else {
        if (c === spec.col && r >= p && r < p + spec.len) return true;
      }
    }
    return false;
  };

  let visitedCount = 0;
  for (let head = 0; head < queue.length && visitedCount < 700; head++) {
    const cur = queue[head];
    visitedCount++;

    // Check if hero is clear to exit
    if (heroIdx >= 0) {
      const heroCol = cur.pos[heroIdx];
      let clear = true;
      for (let c = heroCol + vehicles[heroIdx].len; c < GRID_N; c++) {
        if (isOccupiedPos(cur.pos, EXIT_ROW, c, heroIdx)) {
          clear = false;
          break;
        }
      }
      if (clear && cur.firstMove) return cur.firstMove;
    }

    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      for (const delta of [-1, 1] as const) {
        const np = cur.pos[i] + delta;
        if (np < 0 || np + v.len > GRID_N) continue;
        let blocked = false;
        for (let k = 0; k < v.len; k++) {
          const r = v.horiz ? v.row : np + k;
          const c = v.horiz ? np + k : v.col;
          if (isOccupiedPos(cur.pos, r, c, i)) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        const nextPos = cur.pos.slice();
        nextPos[i] = np;
        const key = encode(nextPos);
        if (!visited.has(key)) {
          visited.add(key);
          queue.push({
            pos: nextPos,
            firstMove: cur.firstMove ?? { idx: i, delta },
          });
        }
      }
    }
  }

  // Fallback any valid move
  for (let i = 0; i < vehicles.length; i++) {
    if (canMoveVehicle(vehicles, i, 1)) return { idx: i, delta: 1 };
    if (canMoveVehicle(vehicles, i, -1)) return { idx: i, delta: -1 };
  }
  return null;
}

export const TrafficJamGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION);
  const [stageNum, setStageNum] = useState<number>(1);
  const [hudPlayers, setHudPlayers] = useState<JamPlayer[]>([]);
  const [activeSlotId, setActiveSlotId] = useState<number>(1);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const padGrabQueueRef = useRef<Record<number, boolean>>({});
  const padStepQueueRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const canvasPointerRef = useRef<{
    active: boolean;
    pointerId: number;
    vehicleIdx: number;
    lastGridX: number;
    lastGridY: number;
  } | null>(null);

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
    setStageNum(1);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const boardSize = GRID_N * CELL;
    const bx0 = (ARENA_W - boardSize) / 2;
    const by0 = (ARENA_H - boardSize) / 2 + 8;

    const total = playerCount === 1 ? 2 : playerCount;
    const players: JamPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        score: 0,
        escapes: 0,
        slides: 0,
        streak: 0,
        maxStreak: 0,
        cursorIdx: 0,
        grabbed: false,
      };
    });

    let currentStage = 0;
    const loadStage = (idx: number): VehicleState[] => {
      const template = PUZZLE_STAGES[idx % PUZZLE_STAGES.length];
      return template.map((v) => ({
        ...v,
        visRow: v.row,
        visCol: v.col,
        escaping: false,
        escapeProgress: 0,
      }));
    };

    let vehicles = loadStage(currentStage);
    let turnIdx = 0;
    let stageClearTimer = 0;
    let aiThinkTimer = 0.52;
    let lastHeroCol = vehicles[0].col;

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      size: number;
    }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
      setActiveSlotId(players[turnIdx].id);
      setStageNum(currentStage + 1);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.45 + Math.random() * 0.4,
          size: 3 + Math.random() * 4.5,
        });
      }
    };

    const advanceTurn = () => {
      players[turnIdx].grabbed = false;
      turnIdx = (turnIdx + 1) % players.length;
      aiThinkTimer = 0.5;
      syncHud();
    };

    const performSlide = (p: JamPlayer, vehicleIdx: number, delta: -1 | 1): boolean => {
      if (stageClearTimer > 0 || finished) return false;
      const v = vehicles[vehicleIdx];
      if (!v || !canMoveVehicle(vehicles, vehicleIdx, delta)) return false;

      const isFinalTen = remaining <= 10;
      const mult = isFinalTen ? 2 : 1;

      if (v.isHero) {
        // Check if hero exits right side
        const nextCol = v.col + delta;
        let clearToExit = delta > 0;
        if (clearToExit) {
          for (let c = v.col + v.len; c < GRID_N; c++) {
            if (isCellOccupied(vehicles, EXIT_ROW, c, vehicleIdx)) {
              clearToExit = false;
              break;
            }
          }
        }
        if (clearToExit && nextCol + v.len >= GRID_N) {
          v.col = GRID_N - v.len;
          v.escaping = true;
          v.escapeProgress = 0;
          const pts = 45 * mult;
          p.score += pts;
          p.escapes += 1;
          p.slides += 1;
          p.streak += 1;
          if (p.streak > p.maxStreak) p.maxStreak = p.streak;
          stageClearTimer = 0.95;
          soundEngine.playCarEscape();
          const ex = bx0 + GRID_N * CELL;
          const ey = by0 + EXIT_ROW * CELL + CELL / 2;
          spawnBurst(ex, ey, p.color, 26);
          if (callouts.length >= 14) callouts.shift();
          callouts.push({
            x: ex - 40,
            y: ey - 28,
            text: isFinalTen ? `+${pts} RUSH ESCAPE!` : `+${pts} ESCAPED!`,
            color: '#4ADE80',
            life: 1.2,
          });
          syncHud();
          return true;
        }
      }

      if (v.horiz) v.col += delta;
      else v.row += delta;

      // Score reward for smart unblocking or advancing the hero car
      let pts = 4 * mult;
      const hero = vehicles.find((item) => item.isHero);
      if (v.isHero && delta > 0 && v.col > lastHeroCol) {
        pts += 4 * mult;
        lastHeroCol = v.col;
      } else if (!v.isHero) {
        // Bonus if freeing row 2 intersection
        if (!v.horiz && (v.row > EXIT_ROW || v.row + v.len <= EXIT_ROW)) {
          pts += 3 * mult;
        }
      }

      p.score += pts;
      p.slides += 1;
      p.streak += 1;
      if (p.streak > p.maxStreak) p.maxStreak = p.streak;

      soundEngine.playCarSlide();
      const cx = bx0 + (v.col + (v.horiz ? v.len / 2 : 0.5)) * CELL;
      const cy = by0 + (v.row + (v.horiz ? 0.5 : v.len / 2)) * CELL;
      spawnBurst(cx, cy, p.color, 7);
      if (callouts.length >= 14) callouts.shift();
      callouts.push({
        x: cx,
        y: cy - 24,
        text: p.streak >= 3 ? `+${pts} · ${p.streak}x` : `+${pts}`,
        color: '#FDE047',
        life: 0.75,
      });

      advanceTurn();
      return true;
    };

    const keyHandler = (e: KeyboardEvent) => {
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0 || stageClearTimer > 0)
        return;
      const code = e.code;
      const p = players[turnIdx];
      if (!p || p.isAi) return;

      const handleDir = (dx: number, dy: number) => {
        if (p.grabbed) {
          const v = vehicles[p.cursorIdx];
          if (!v) return;
          const delta = v.horiz ? dx : dy;
          if (delta === -1 || delta === 1) {
            performSlide(p, p.cursorIdx, delta);
          }
          return;
        }
        // Move selection to nearest vehicle in that direction
        const cur = vehicles[p.cursorIdx] ?? vehicles[0];
        const cx = cur.col + (cur.horiz ? cur.len / 2 : 0.5);
        const cy = cur.row + (cur.horiz ? 0.5 : cur.len / 2);
        let bestIdx = p.cursorIdx;
        let bestScore = Infinity;
        vehicles.forEach((cand, idx) => {
          if (idx === p.cursorIdx) return;
          const vx = cand.col + (cand.horiz ? cand.len / 2 : 0.5);
          const vy = cand.row + (cand.horiz ? 0.5 : cand.len / 2);
          const dot = (vx - cx) * dx + (vy - cy) * dy;
          if (dot <= 0.1) return;
          const dist = Math.hypot(vx - cx, vy - cy) - dot * 0.25;
          if (dist < bestScore) {
            bestScore = dist;
            bestIdx = idx;
          }
        });
        if (bestIdx !== p.cursorIdx) {
          p.cursorIdx = bestIdx;
          soundEngine.playClick();
        }
      };

      const toggleGrabOrAutoSlide = () => {
        if (!p.grabbed) {
          p.grabbed = true;
          soundEngine.playClick();
        } else {
          // If already grabbed, try sliding forward or backward along axis automatically, else release
          if (!performSlide(p, p.cursorIdx, 1) && !performSlide(p, p.cursorIdx, -1)) {
            p.grabbed = false;
          }
        }
      };

      if (p.id === 1) {
        if (code === 'KeyA' || (playerCount === 1 && code === 'ArrowLeft')) {
          e.preventDefault();
          handleDir(-1, 0);
        } else if (code === 'KeyD' || (playerCount === 1 && code === 'ArrowRight')) {
          e.preventDefault();
          handleDir(1, 0);
        } else if (code === 'KeyW' || (playerCount === 1 && code === 'ArrowUp')) {
          e.preventDefault();
          handleDir(0, -1);
        } else if (code === 'KeyS' || (playerCount === 1 && code === 'ArrowDown')) {
          e.preventDefault();
          handleDir(0, 1);
        } else if (code === 'Space') {
          e.preventDefault();
          toggleGrabOrAutoSlide();
        }
      } else if (p.id === 2) {
        if (code === 'ArrowLeft') {
          e.preventDefault();
          handleDir(-1, 0);
        } else if (code === 'ArrowRight') {
          e.preventDefault();
          handleDir(1, 0);
        } else if (code === 'ArrowUp') {
          e.preventDefault();
          handleDir(0, -1);
        } else if (code === 'ArrowDown') {
          e.preventDefault();
          handleDir(0, 1);
        } else if (code === 'Enter') {
          e.preventDefault();
          toggleGrabOrAutoSlide();
        }
      } else if (p.id === 3) {
        if (code === 'KeyJ') handleDir(-1, 0);
        else if (code === 'KeyL') handleDir(1, 0);
        else if (code === 'KeyI') handleDir(0, -1);
        else if (code === 'KeyK') handleDir(0, 1);
        else if (code === 'KeyU') toggleGrabOrAutoSlide();
      } else if (p.id === 4) {
        if (code === 'KeyF') handleDir(-1, 0);
        else if (code === 'KeyH') handleDir(1, 0);
        else if (code === 'KeyT') handleDir(0, -1);
        else if (code === 'KeyG') handleDir(0, 1);
        else if (code === 'KeyR') toggleGrabOrAutoSlide();
      }
    };

    const getCanvasGridPoint = (clientX: number, clientY: number) => {
      const { x, y } = clientToArena(canvas, clientX, clientY, ARENA_W, ARENA_H);
      return {
        col: (x - bx0) / CELL,
        row: (y - by0) / CELL,
      };
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (isPausedRef.current || finished || countdownTimer > 0 || stageClearTimer > 0) return;
      const p = players[turnIdx];
      if (!p || p.isAi) return;
      const pt = getCanvasGridPoint(e.clientX, e.clientY);
      const gr = Math.floor(pt.row);
      const gc = Math.floor(pt.col);
      if (gr < 0 || gr >= GRID_N || gc < 0 || gc >= GRID_N) return;

      const hitIdx = vehicles.findIndex((v) => {
        if (v.escaping) return false;
        if (v.horiz) return gr === v.row && gc >= v.col && gc < v.col + v.len;
        return gc === v.col && gr >= v.row && gr < v.row + v.len;
      });

      if (hitIdx >= 0) {
        p.cursorIdx = hitIdx;
        p.grabbed = true;
        canvasPointerRef.current = {
          active: true,
          pointerId: e.pointerId,
          vehicleIdx: hitIdx,
          lastGridX: pt.col,
          lastGridY: pt.row,
        };
      }
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      const drag = canvasPointerRef.current;
      if (!drag || !drag.active || drag.pointerId !== e.pointerId) return;
      if (isPausedRef.current || finished || stageClearTimer > 0) return;
      const p = players[turnIdx];
      if (!p || p.isAi) return;

      const v = vehicles[drag.vehicleIdx];
      if (!v) return;
      const pt = getCanvasGridPoint(e.clientX, e.clientY);
      const dAxis = v.horiz ? pt.col - drag.lastGridX : pt.row - drag.lastGridY;
      if (Math.abs(dAxis) >= 0.48) {
        const delta: -1 | 1 = dAxis > 0 ? 1 : -1;
        if (performSlide(p, drag.vehicleIdx, delta)) {
          drag.active = false;
          canvasPointerRef.current = null;
        }
      }
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      const drag = canvasPointerRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const p = players[turnIdx];
      if (drag.active && p && !p.isAi && stageClearTimer <= 0 && !finished) {
        // Quick tap on a vehicle slides it along its axis if valid
        if (!performSlide(p, drag.vehicleIdx, 1)) {
          performSlide(p, drag.vehicleIdx, -1);
        }
      }
      canvasPointerRef.current = null;
    };

    window.addEventListener('keydown', keyHandler);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);

    const drawVehicle = (v: VehicleState, idx: number, isActiveSelected: boolean, activePlayer: JamPlayer) => {
      const pal = CAR_PALETTES[v.palette];
      const pad = 6;
      const escDx = v.escaping ? v.escapeProgress * 220 : 0;
      const x = bx0 + v.visCol * CELL + pad + escDx;
      const y = by0 + v.visRow * CELL + pad;
      const w = (v.horiz ? v.len * CELL : CELL) - pad * 2;
      const h = (v.horiz ? CELL : v.len * CELL) - pad * 2;

      ctx.save();

      // Ground drop shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 6, w, h, 14);
      ctx.fill();

      // Wheels peeking at edges
      ctx.fillStyle = '#0F172A';
      if (v.horiz) {
        for (const wx of [x + 12, x + w - 24]) {
          ctx.beginPath();
          ctx.roundRect(wx, y - 3, 13, 5, 2);
          ctx.roundRect(wx, y + h - 2, 13, 5, 2);
          ctx.fill();
        }
      } else {
        for (const wy of [y + 12, y + h - 24]) {
          ctx.beginPath();
          ctx.roundRect(x - 3, wy, 5, 13, 2);
          ctx.roundRect(x + w - 2, wy, 5, 13, 2);
          ctx.fill();
        }
      }

      // Main chassis metallic body gradient
      const bodyGrad = ctx.createLinearGradient(x, y, x + w, y + h);
      bodyGrad.addColorStop(0, pal.top);
      bodyGrad.addColorStop(0.55, pal.mid);
      bodyGrad.addColorStop(1, pal.dark);
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 13);
      ctx.fill();

      // Crisp specular highlight rim
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Hero Sports Car racing stripes + arrow
      if (v.isHero) {
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.roundRect(x + 8, y + h * 0.36, w - 16, 4, 2);
        ctx.roundRect(x + 8, y + h * 0.64 - 4, w - 16, 4, 2);
        ctx.fill();
      }

      // Shaded cabin roof + glossy front/rear windshields
      const rx = v.horiz ? x + w * 0.22 : x + 8;
      const ry = v.horiz ? y + 8 : y + h * 0.22;
      const rw = v.horiz ? w * 0.52 : w - 16;
      const rh = v.horiz ? h - 16 : h * 0.52;

      const glassGrad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
      glassGrad.addColorStop(0, '#E0F2FE');
      glassGrad.addColorStop(0.35, '#0F172A');
      glassGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 8);
      ctx.fill();

      // Roof cap
      ctx.fillStyle = pal.mid;
      ctx.beginPath();
      ctx.roundRect(
        v.horiz ? rx + rw * 0.22 : rx + 4,
        v.horiz ? ry + 4 : ry + rh * 0.22,
        v.horiz ? rw * 0.52 : rw - 8,
        v.horiz ? rh - 8 : rh * 0.52,
        5
      );
      ctx.fill();

      // Taxi roof sign or Hero star crest
      if (v.palette === 'taxi') {
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(x + w / 2 - 7, y + h / 2 - 4, 14, 8, 2);
        ctx.fill();
      }

      // Glowing Headlights & Taillights
      ctx.fillStyle = '#FEF9C3';
      ctx.shadowColor = '#FEF08A';
      ctx.shadowBlur = 8;
      if (v.horiz) {
        ctx.beginPath();
        ctx.roundRect(x + w - 4, y + 9, 3, 9, 1.5);
        ctx.roundRect(x + w - 4, y + h - 18, 3, 9, 1.5);
        ctx.fill();
        ctx.fillStyle = '#F43F5E';
        ctx.shadowColor = '#F43F5E';
        ctx.beginPath();
        ctx.roundRect(x + 1, y + 9, 3, 8, 1.5);
        ctx.roundRect(x + 1, y + h - 17, 3, 8, 1.5);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.roundRect(x + 9, y + 1, 9, 3, 1.5);
        ctx.roundRect(x + w - 18, y + 1, 9, 3, 1.5);
        ctx.fill();
        ctx.fillStyle = '#F43F5E';
        ctx.shadowColor = '#F43F5E';
        ctx.beginPath();
        ctx.roundRect(x + 9, y + h - 4, 8, 3, 1.5);
        ctx.roundRect(x + w - 17, y + h - 4, 8, 3, 1.5);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      // Active cursor / grab highlight ring
      if (isActiveSelected && !activePlayer.isAi) {
        ctx.strokeStyle = activePlayer.grabbed ? '#FDE047' : activePlayer.color;
        ctx.lineWidth = activePlayer.grabbed ? 3.5 : 2.5;
        ctx.shadowColor = activePlayer.grabbed ? '#FDE047' : activePlayer.color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 16);
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Directional slide arrows when grabbed
        if (activePlayer.grabbed) {
          ctx.fillStyle = '#FEF08A';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          if (v.horiz) {
            if (canMoveVehicle(vehicles, idx, -1)) ctx.fillText('◀', x - 11, y + h / 2);
            if (canMoveVehicle(vehicles, idx, 1)) ctx.fillText('▶', x + w + 11, y + h / 2);
          } else {
            if (canMoveVehicle(vehicles, idx, -1)) ctx.fillText('▲', x + w / 2, y - 11);
            if (canMoveVehicle(vehicles, idx, 1)) ctx.fillText('▼', x + w / 2, y + h + 11);
          }
        }
      }

      ctx.restore();
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#0B1120');
      // Twilight metropolis backdrop
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, stage.visibleBottom);
      sky.addColorStop(0, '#0B1120');
      sky.addColorStop(0.6, '#172554');
      sky.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Distant city skyline silhouettes with lit windows
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      const skyline = [
        [20, 75, 130],
        [105, 55, 190],
        [170, 80, 150],
        [790, 68, 170],
        [870, 58, 210],
        [940, 80, 140],
      ];
      for (const [sx, sw, sh] of skyline) {
        const sy = stage.visibleBottom - sh;
        ctx.beginPath();
        ctx.roundRect(sx, sy, sw, sh, [6, 6, 0, 0]);
        ctx.fill();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
        for (let wy = sy + 16; wy < stage.visibleBottom - 35; wy += 22) {
          for (let wx = sx + 10; wx < sx + sw - 12; wx += 16) {
            if (((wx + wy) % 3) !== 0) {
              ctx.beginPath();
              ctx.roundRect(wx, wy, 7, 10, 2);
              ctx.fill();
            }
          }
        }
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      }

      // Outer streetlamp glows
      for (const lx of [bx0 - 52, bx0 + boardSize + 52]) {
        const lamp = ctx.createRadialGradient(lx, by0 + 40, 4, lx, by0 + 40, 110);
        lamp.addColorStop(0, 'rgba(251, 191, 36, 0.35)');
        lamp.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = lamp;
        ctx.beginPath();
        ctx.arc(lx, by0 + 40, 110, 0, Math.PI * 2);
        ctx.fill();
      }

      // Recessed parking deck housing
      ctx.save();
      ctx.fillStyle = '#0F172A';
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 28;
      ctx.beginPath();
      ctx.roundRect(bx0 - 18, by0 - 18, boardSize + 36, boardSize + 36, 22);
      ctx.fill();
      ctx.restore();

      // Concrete curb rim
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(bx0 - 12, by0 - 12, boardSize + 24, boardSize + 24, 18);
      ctx.stroke();

      // Asphalt surface
      const asphalt = ctx.createLinearGradient(bx0, by0, bx0 + boardSize, by0 + boardSize);
      asphalt.addColorStop(0, '#1E293B');
      asphalt.addColorStop(1, '#0F172A');
      ctx.fillStyle = asphalt;
      ctx.beginPath();
      ctx.roundRect(bx0, by0, boardSize, boardSize, 10);
      ctx.fill();

      // Subtle dashed lane grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 8]);
      for (let i = 1; i < GRID_N; i++) {
        ctx.beginPath();
        ctx.moveTo(bx0 + i * CELL, by0 + 6);
        ctx.lineTo(bx0 + i * CELL, by0 + boardSize - 6);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(bx0 + 6, by0 + i * CELL);
        ctx.lineTo(bx0 + boardSize - 6, by0 + i * CELL);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Highlight Escape Lane (row 2)
      const laneGrad = ctx.createLinearGradient(bx0, 0, bx0 + boardSize + 55, 0);
      laneGrad.addColorStop(0, 'rgba(34, 197, 94, 0.04)');
      laneGrad.addColorStop(1, 'rgba(34, 197, 94, 0.24)');
      ctx.fillStyle = laneGrad;
      ctx.beginPath();
      ctx.roundRect(bx0, by0 + EXIT_ROW * CELL, boardSize + 56, CELL, 8);
      ctx.fill();

      // Exit Ramp Chevrons + Sign
      const exitX = bx0 + boardSize;
      const exitY = by0 + EXIT_ROW * CELL;
      ctx.fillStyle = '#14532D';
      ctx.beginPath();
      ctx.roundRect(exitX + 2, exitY + 4, 62, CELL - 8, 10);
      ctx.fill();
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const pulse = 0.65 + 0.35 * Math.sin(elapsed * 6);
      ctx.fillStyle = `rgba(134, 239, 172, ${pulse})`;
      ctx.font = '800 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EXIT ▶', exitX + 33, exitY + CELL / 2);

      // Draw vehicles
      const activeP = players[turnIdx];
      vehicles.forEach((v, idx) => drawVehicle(v, idx, idx === activeP.cursorIdx, activeP));

      // Active turn indicator banner above grid
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      ctx.strokeStyle = activeP.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ARENA_W / 2 - 150, by0 - 52, 300, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${activeP.name}'s Turn · Stage ${currentStage + 1}`,
        ARENA_W / 2,
        by0 - 38
      );
      ctx.restore();

      // Sparks & floating callouts
      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life * 1.4);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.fillStyle = c.color;
        ctx.font = '900 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 8;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }
      endFullStage(ctx);
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      const is2v2 = selectedMode === '2v2';
      let headline = '';
      let subline = '';
      let entries = players.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts · ${p.escapes} escapes`,
        numericScore: p.score,
        isWinner: false,
      }));
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];

      if (is2v2) {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        const bWins = teamB >= teamA;
        headline =
          teamA === teamB
            ? '2v2 Rush Hour Draw!'
            : aWins
            ? 'Team A (P1 + P3) Clears the Grid!'
            : 'Team B (P2 + P4) Clears the Grid!';
        subline = `Team A ${teamA} pts vs Team B ${teamB} pts`;
        entries = entries.map((e) => {
          const isA = e.slotId === 1 || e.slotId === 3;
          const isWinner = isA ? aWins : bWins;
          return { ...e, isWinner };
        });
        winningHumanIds = entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId);
      } else {
        const topScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === topScore);
        entries = entries.map((e) => ({ ...e, isWinner: e.numericScore === topScore }));
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        headline =
          winners.length > 1 ? 'Gridlock Tie!' : `${winners[0].name} Rules the Highway!`;
        subline = `${topScore} pts · ${currentStage + 1} stages reached`;
      }

      const totalEscapes = players.reduce((acc, p) => acc + p.escapes, 0);
      const totalSlides = players.reduce((acc, p) => acc + p.slides, 0);
      const topStreak = Math.max(...players.map((p) => p.maxStreak), 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Cars Escaped: ${totalEscapes}`,
          `Smart Slides: ${totalSlides}`,
          `Top Streak: ${topStreak}x`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;

        // Smooth vehicle slide interpolation
        for (const v of vehicles) {
          v.visRow += (v.row - v.visRow) * Math.min(1, dt * 16);
          v.visCol += (v.col - v.visCol) * Math.min(1, dt * 16);
          if (v.escaping) {
            v.escapeProgress = Math.min(1.5, v.escapeProgress + dt * 1.9);
          }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }

        for (let i = callouts.length - 1; i >= 0; i--) {
          callouts[i].y -= 28 * dt;
          callouts[i].life -= dt;
          if (callouts[i].life <= 0) callouts.splice(i, 1);
        }

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const step = Math.ceil(countdownTimer * 1.45);
          if (step !== lastCountdown && step >= 1 && step <= 3) {
            lastCountdown = step;
            setCountdownText(String(step));
            soundEngine.playCountdownTick(false);
          }
          if (countdownTimer <= 0) {
            setCountdownText('GO!');
            soundEngine.playCountdownTick(true);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          if (stageClearTimer > 0) {
            stageClearTimer -= dt;
            if (stageClearTimer <= 0) {
              currentStage += 1;
              vehicles = loadStage(currentStage);
              lastHeroCol = vehicles[0].col;
              players.forEach((pl) => {
                pl.cursorIdx = 0;
                pl.grabbed = false;
              });
              turnIdx = (turnIdx + 1) % players.length;
              aiThinkTimer = 0.52;
              syncHud();
            }
          } else {
            const activeP = players[turnIdx];
            // Process corner pad queued grab/step
            if (activeP && !activeP.isAi) {
              if (padGrabQueueRef.current[activeP.id]) {
                padGrabQueueRef.current[activeP.id] = false;
                if (!activeP.grabbed) {
                  activeP.grabbed = true;
                  soundEngine.playClick();
                } else if (
                  !performSlide(activeP, activeP.cursorIdx, 1) &&
                  !performSlide(activeP, activeP.cursorIdx, -1)
                ) {
                  activeP.grabbed = false;
                }
              }
              const step = padStepQueueRef.current[activeP.id];
              if (step && (step.dx !== 0 || step.dy !== 0)) {
                padStepQueueRef.current[activeP.id] = { dx: 0, dy: 0 };
                if (activeP.grabbed) {
                  const v = vehicles[activeP.cursorIdx];
                  if (v) {
                    const delta = v.horiz ? step.dx : step.dy;
                    if (delta === -1 || delta === 1) {
                      performSlide(activeP, activeP.cursorIdx, delta);
                    }
                  }
                } else {
                  const cur = vehicles[activeP.cursorIdx] ?? vehicles[0];
                  const cx = cur.col + (cur.horiz ? cur.len / 2 : 0.5);
                  const cy = cur.row + (cur.horiz ? 0.5 : cur.len / 2);
                  let bestIdx = activeP.cursorIdx;
                  let bestScore = Infinity;
                  vehicles.forEach((cand, idx) => {
                    if (idx === activeP.cursorIdx) return;
                    const vx = cand.col + (cand.horiz ? cand.len / 2 : 0.5);
                    const vy = cand.row + (cand.horiz ? 0.5 : cand.len / 2);
                    const dot = (vx - cx) * step.dx + (vy - cy) * step.dy;
                    if (dot <= 0.1) return;
                    const dist = Math.hypot(vx - cx, vy - cy) - dot * 0.25;
                    if (dist < bestScore) {
                      bestScore = dist;
                      bestIdx = idx;
                    }
                  });
                  if (bestIdx !== activeP.cursorIdx) {
                    activeP.cursorIdx = bestIdx;
                    soundEngine.playClick();
                  }
                }
              }
            } else if (activeP && activeP.isAi) {
              aiThinkTimer -= dt;
              if (aiThinkTimer <= 0) {
                const mv = findBestAiSlide(vehicles);
                if (mv) {
                  activeP.cursorIdx = mv.idx;
                  performSlide(activeP, mv.idx, mv.delta);
                } else {
                  advanceTurn();
                }
              }
            }
          }

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.15) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(remaining));
            syncHud();
          }

          if (remaining <= 0) {
            setTimeLeft(0);
            finalizeMatch();
          }
        }
      }

      renderScene();
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', keyHandler);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padGrabQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) > 18) {
      if (Math.abs(dx) > Math.abs(dy)) {
        padStepQueueRef.current[slotId] = { dx: dx > 0 ? 1 : -1, dy: 0 };
      } else {
        padStepQueueRef.current[slotId] = { dx: 0, dy: dy > 0 ? 1 : -1 };
      }
      origin.x = e.clientX;
      origin.y = e.clientY;
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isTurn = activeSlotId === slotId;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} select or slide vehicle`}
        style={{
          ...(pressed || isTurn
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 32px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : { opacity: 0.72 }),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <CarFront className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.score} pts · {hud.grabbed ? 'Slide!' : 'Grab'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Traffic Jam"
        subtitle="Drag/tap any car on the grid or use keys/pad to slide vehicles & free the red sports car!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums shadow-xs ${
                timeLeft <= 10
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-emerald-400/50 bg-[#141824] text-emerald-200'
              }`}
            >
              <Timer className="h-3 w-3 text-emerald-300" />
              {timeLeft}s · Lv.{stageNum}
            </span>
            {hudPlayers.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs transition-transform ${
                  activeSlotId === p.id ? 'scale-105 ring-2 ring-amber-300/70' : 'opacity-85'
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
                {p.streak >= 3 && <Flame className="h-3 w-3 text-amber-300" />}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full cursor-pointer"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(245,158,11,0.8)]">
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
          gameTitle="Traffic Jam"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Traffic Jam"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
