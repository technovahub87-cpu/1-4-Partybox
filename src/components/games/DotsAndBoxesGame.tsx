import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Share2, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface EdgeItem {
  id: number;
  orient: 'h' | 'v';
  r: number;
  c: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx: number;
  cy: number;
  ownerSlotId: number | null;
  color: string | null;
  drawAnim: number;
}

interface BoxCell {
  r: number;
  c: number;
  edges: [number, number, number, number];
  ownerSlotId: number | null;
  markOwner: number | null;
  color: string | null;
  popScale: number;
}

interface DotsPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  markOwner: 1 | 2 | 3 | 4;
  score: number;
  boxes: number;
  maxChain: number;
  curChain: number;
  cursorEdgeIdx: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

const ARENA_W = 736;
const ARENA_H = 576;
const MATCH_DURATION = 55;
const DOT_ROWS = 5;
const DOT_COLS = 6;
const CELL_W = 128;
const CELL_H = 110;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  const padCorner = cssW >= 640 ? 128 : 116;
  let padSide = 8;
  let padTop = 6;
  let padBot = padCorner + 8;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - padCorner * 2);
    const wingH = Math.max(1, cssH - 12);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandW = Math.max(1, cssW - 16);
    const bandH = Math.max(1, cssH - padCorner * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 260 && sWing >= sBand) {
      padSide = padCorner;
      padTop = 6;
      padBot = 6;
    } else {
      padSide = 8;
      padTop = padCorner;
      padBot = padCorner;
    }
  }
  const availW = Math.max(1, cssW - padSide * 2);
  const availH = Math.max(1, cssH - padTop - padBot);
  const scaleView = Math.min(availW / ARENA_W, availH / ARENA_H);
  const offsetX = padSide + (availW - ARENA_W * scaleView) * 0.5;
  const offsetY = padTop + (availH - ARENA_H * scaleView) * 0.5;
  return { scaleView, offsetX, offsetY };
}

function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number
) {
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, bottom);
  ctx.lineTo(left, bottom);
  ctx.closePath();
}

function traceCurvedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const cr = Math.min(r, w * 0.4, h * 0.4);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

export const DotsAndBoxesGame: React.FC<ActiveGameProps> = ({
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
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<DotsPlayer[]>([]);
  const [activeSlotId, setActiveSlotId] = useState<number>(1);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const padActionQueueRef = useRef<Record<number, boolean>>({});
  const padStepQueueRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number; didSwipe: boolean } | null>>({});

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
    setIsFeverHud(false);
    setCountdownText('3');
    setTimeLeft(MATCH_DURATION);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const gridW = (DOT_COLS - 1) * CELL_W;
    const gridH = (DOT_ROWS - 1) * CELL_H;
    const gx0 = (ARENA_W - gridW) / 2;
    const gy0 = 86;

    const is2v2 = selectedMode === '2v2';
    const total = playerCount === 1 ? 2 : playerCount;

    const players: DotsPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const markOwner: 1 | 2 | 3 | 4 = is2v2
        ? slot.id === 1 || slot.id === 3
          ? 1
          : 2
        : slot.id;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        markOwner,
        score: 0,
        boxes: 0,
        maxChain: 0,
        curChain: 0,
        cursorEdgeIdx: 0,
      };
    });

    const buildBoard = () => {
      const edges: EdgeItem[] = [];
      const hMap: number[][] = Array.from({ length: DOT_ROWS }, () =>
        Array(DOT_COLS - 1).fill(-1)
      );
      const vMap: number[][] = Array.from({ length: DOT_ROWS - 1 }, () =>
        Array(DOT_COLS).fill(-1)
      );

      for (let r = 0; r < DOT_ROWS; r++) {
        for (let c = 0; c < DOT_COLS - 1; c++) {
          const x1 = gx0 + c * CELL_W;
          const y1 = gy0 + r * CELL_H;
          const x2 = x1 + CELL_W;
          hMap[r][c] = edges.length;
          edges.push({
            id: edges.length,
            orient: 'h',
            r,
            c,
            x1,
            y1,
            x2,
            y2: y1,
            cx: (x1 + x2) / 2,
            cy: y1,
            ownerSlotId: null,
            color: null,
            drawAnim: 0,
          });
        }
      }

      for (let r = 0; r < DOT_ROWS - 1; r++) {
        for (let c = 0; c < DOT_COLS; c++) {
          const x1 = gx0 + c * CELL_W;
          const y1 = gy0 + r * CELL_H;
          const y2 = y1 + CELL_H;
          vMap[r][c] = edges.length;
          edges.push({
            id: edges.length,
            orient: 'v',
            r,
            c,
            x1,
            y1,
            x2: x1,
            y2,
            cx: x1,
            cy: (y1 + y2) / 2,
            ownerSlotId: null,
            color: null,
            drawAnim: 0,
          });
        }
      }

      const boxes: BoxCell[] = [];
      for (let r = 0; r < DOT_ROWS - 1; r++) {
        for (let c = 0; c < DOT_COLS - 1; c++) {
          boxes.push({
            r,
            c,
            edges: [hMap[r][c], vMap[r][c + 1], hMap[r + 1][c], vMap[r][c]],
            ownerSlotId: null,
            markOwner: null,
            color: null,
            popScale: 0,
          });
        }
      }

      return { edges, boxes };
    };

    let board = buildBoard();
    let boardsCleared = 0;
    let turnIdx = 0;
    let boardResetTimer = 0;
    let aiThinkTimer = 0.45;
    let hoveredEdgeIdx = -1;
    let screenShake = 0;
    let frenzyStarted = false;

    const shockwaves: Shockwave[] = [];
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
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 100) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 215;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.45 + Math.random() * 0.4,
          size: 3 + Math.random() * 4.4,
        });
      }
    };

    const spawnWave = (x: number, y: number, color: string, maxRadius = 86) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({
        x,
        y,
        radius: 10,
        maxRadius,
        color,
        life: 0.42,
        maxLife: 0.42,
      });
    };

    const countDrawnSides = (box: BoxCell) =>
      box.edges.reduce((acc, eid) => acc + (board.edges[eid].ownerSlotId !== null ? 1 : 0), 0);

    const moveCursorByDir = (p: DotsPlayer, dx: number, dy: number) => {
      const cur = board.edges[p.cursorEdgeIdx] ?? board.edges[0];
      let bestIdx = p.cursorEdgeIdx;
      let bestScore = Infinity;
      for (const e of board.edges) {
        if (e.id === p.cursorEdgeIdx) continue;
        const dot = (e.cx - cur.cx) * dx + (e.cy - cur.cy) * dy;
        if (dot <= 12) continue;
        const dist = Math.hypot(e.cx - cur.cx, e.cy - cur.cy) - dot * 0.3;
        const bias = e.ownerSlotId === null ? 0 : 120;
        if (dist + bias < bestScore) {
          bestScore = dist + bias;
          bestIdx = e.id;
        }
      }
      if (bestIdx !== p.cursorEdgeIdx) {
        p.cursorEdgeIdx = bestIdx;
        soundEngine.playClick();
      }
    };

    const ensureUnclaimedCursor = (p: DotsPlayer) => {
      if (board.edges[p.cursorEdgeIdx]?.ownerSlotId === null) return;
      const free = board.edges.find((e) => e.ownerSlotId === null);
      if (free) p.cursorEdgeIdx = free.id;
    };

    const claimEdge = (p: DotsPlayer, edgeIdx: number): boolean => {
      if (finished || boardResetTimer > 0) return false;
      const edge = board.edges[edgeIdx];
      if (!edge || edge.ownerSlotId !== null) return false;

      const isFinalTen = remaining <= 10;
      const mult = isFinalTen ? 2 : 1;

      edge.ownerSlotId = p.id;
      edge.color = p.color;
      edge.drawAnim = 0.01;
      spawnWave(edge.cx, edge.cy, p.color, 44);
      soundEngine.playClick();

      let boxesWonNow = 0;
      for (const box of board.boxes) {
        if (box.ownerSlotId !== null) continue;
        if (box.edges.includes(edge.id) && countDrawnSides(box) === 4) {
          box.ownerSlotId = p.id;
          box.markOwner = p.markOwner;
          box.color = p.color;
          box.popScale = 0.2;
          boxesWonNow++;

          const bx = gx0 + (box.c + 0.5) * CELL_W;
          const by = gy0 + (box.r + 0.5) * CELL_H;
          spawnBurst(bx, by, p.color, 20);
          spawnWave(bx, by, p.color, 84);
        }
      }

      if (boxesWonNow > 0) {
        p.curChain += boxesWonNow;
        if (p.curChain > p.maxChain) p.maxChain = p.curChain;
        const chainBonus = p.curChain >= 2 ? p.curChain * 4 : 0;
        const pts = (boxesWonNow * 20 + (boxesWonNow > 1 ? 10 : 0) + chainBonus) * mult;
        p.score += pts;
        p.boxes += boxesWonNow;
        screenShake = Math.max(screenShake, boxesWonNow > 1 || p.curChain >= 2 ? 7 : 4);
        soundEngine.playBoxClaim(p.curChain);
        if (p.curChain >= 2) soundEngine.playStreakChime(Math.min(4, p.curChain));

        if (callouts.length >= 14) callouts.shift();
        callouts.push({
          x: edge.cx,
          y: edge.cy - 22,
          text:
            p.curChain >= 3
              ? `+${pts} CHAIN x${p.curChain}!`
              : boxesWonNow >= 2
                ? `+${pts} DOUBLE BOX!`
                : `+${pts} BOX!`,
          color: '#FDE047',
          life: 1.05,
        });

        if (board.boxes.every((b) => b.ownerSlotId !== null)) {
          p.score += 20 * mult;
          boardsCleared += 1;
          boardResetTimer = 0.85;
          screenShake = Math.max(screenShake, 9);
          if (callouts.length >= 14) callouts.shift();
          callouts.push({
            x: ARENA_W / 2,
            y: gy0 - 30,
            text: `BOARD CLEARED! +${20 * mult}`,
            color: '#4ADE80',
            life: 1.2,
          });
        }
        aiThinkTimer = 0.42;
        syncHud();
      } else {
        p.score += 3 * mult;
        p.curChain = 0;
        turnIdx = (turnIdx + 1) % players.length;
        ensureUnclaimedCursor(players[turnIdx]);
        aiThinkTimer = 0.45;
        syncHud();
      }

      return true;
    };

    const pickSmartAiEdge = (): number => {
      const openEdges = board.edges.filter((e) => e.ownerSlotId === null);
      if (openEdges.length === 0) return -1;

      for (const box of board.boxes) {
        if (box.ownerSlotId === null && countDrawnSides(box) === 3) {
          const lastEid = box.edges.find((eid) => board.edges[eid].ownerSlotId === null);
          if (lastEid !== undefined) return lastEid;
        }
      }

      const safeEdges = openEdges.filter((edge) => {
        const adj = board.boxes.filter((b) => b.edges.includes(edge.id));
        return adj.every((b) => countDrawnSides(b) < 2);
      });

      if (safeEdges.length > 0) {
        return safeEdges[Math.floor(Math.random() * safeEdges.length)].id;
      }

      return openEdges[Math.floor(Math.random() * openEdges.length)].id;
    };

    const findNearestEdge = (px: number, py: number): number => {
      let bestId = -1;
      let bestDist = 42;
      for (const e of board.edges) {
        if (e.ownerSlotId !== null) continue;
        const d = Math.hypot(px - e.cx, py - e.cy);
        if (d < bestDist) {
          bestDist = d;
          bestId = e.id;
        }
      }
      return bestId;
    };

    const getCanvasXY = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const { scaleView, offsetX, offsetY } = computeSafeStage(rect.width, rect.height, playerCount);
      return {
        x: (clientX - rect.left - offsetX) / scaleView,
        y: (clientY - rect.top - offsetY) / scaleView,
      };
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      const pt = getCanvasXY(e.clientX, e.clientY);
      hoveredEdgeIdx = findNearestEdge(pt.x, pt.y);
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      if (isPausedRef.current || finished || countdownTimer > 0 || boardResetTimer > 0) return;
      const p = players[turnIdx];
      if (!p || p.isAi) return;
      const pt = getCanvasXY(e.clientX, e.clientY);
      const eid = findNearestEdge(pt.x, pt.y);
      if (eid >= 0) {
        p.cursorEdgeIdx = eid;
        claimEdge(p, eid);
      }
    };

    const keyHandler = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        togglePause();
        return;
      }
      if (isPausedRef.current || finished || countdownTimer > 0 || boardResetTimer > 0) return;
      const p = players[turnIdx];
      if (!p || p.isAi) return;
      const code = e.code;

      const actClaim = () => {
        ensureUnclaimedCursor(p);
        claimEdge(p, p.cursorEdgeIdx);
      };

      if (p.id === 1) {
        if (code === 'KeyA' || (playerCount === 1 && code === 'ArrowLeft')) {
          e.preventDefault();
          moveCursorByDir(p, -1, 0);
        } else if (code === 'KeyD' || (playerCount === 1 && code === 'ArrowRight')) {
          e.preventDefault();
          moveCursorByDir(p, 1, 0);
        } else if (code === 'KeyW' || (playerCount === 1 && code === 'ArrowUp')) {
          e.preventDefault();
          moveCursorByDir(p, 0, -1);
        } else if (code === 'KeyS' || (playerCount === 1 && code === 'ArrowDown')) {
          e.preventDefault();
          moveCursorByDir(p, 0, 1);
        } else if (code === 'Space') {
          e.preventDefault();
          actClaim();
        }
      } else if (p.id === 2) {
        if (code === 'ArrowLeft') {
          e.preventDefault();
          moveCursorByDir(p, -1, 0);
        } else if (code === 'ArrowRight') {
          e.preventDefault();
          moveCursorByDir(p, 1, 0);
        } else if (code === 'ArrowUp') {
          e.preventDefault();
          moveCursorByDir(p, 0, -1);
        } else if (code === 'ArrowDown') {
          e.preventDefault();
          moveCursorByDir(p, 0, 1);
        } else if (code === 'Enter') {
          e.preventDefault();
          actClaim();
        }
      } else if (p.id === 3) {
        if (code === 'KeyJ') moveCursorByDir(p, -1, 0);
        else if (code === 'KeyL') moveCursorByDir(p, 1, 0);
        else if (code === 'KeyI') moveCursorByDir(p, 0, -1);
        else if (code === 'KeyK') moveCursorByDir(p, 0, 1);
        else if (code === 'KeyU') actClaim();
      } else if (p.id === 4) {
        if (code === 'KeyF') moveCursorByDir(p, -1, 0);
        else if (code === 'KeyH') moveCursorByDir(p, 1, 0);
        else if (code === 'KeyT') moveCursorByDir(p, 0, -1);
        else if (code === 'KeyG') moveCursorByDir(p, 0, 1);
        else if (code === 'KeyR') actClaim();
      }
    };

    window.addEventListener('keydown', keyHandler);
    canvas.addEventListener('pointermove', onCanvasPointerMove);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isFinalTen = remaining <= 10 && countdownTimer <= 0;

      // Full-bleed twilight velvet parlor backdrop
      const bg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.5,
        40,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      bg.addColorStop(0, isFinalTen ? '#3C1459' : '#291859');
      bg.addColorStop(0.58, '#160D33');
      bg.addColorStop(1, '#090517');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      // Subtle ornamental diamond lattice across viewport
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.05)';
      ctx.lineWidth = 1.2;
      for (let x = -cssH; x < cssW + cssH; x += 68) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + cssH, cssH);
        ctx.stroke();
      }

      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);
      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * screenShake,
          (Math.random() - 0.5) * screenShake
        );
      }

      // Drop shadow under tabletop slab
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      traceCurvedBox(ctx, gx0 - 44, gy0 - 36, gridW + 88, gridH + 84, 30);
      ctx.fill();

      // Elevated inlaid tabletop frame with bold #090514 outline
      const slabGrad = ctx.createLinearGradient(gx0 - 40, gy0 - 40, gx0 + gridW + 40, gy0 + gridH + 40);
      slabGrad.addColorStop(0, '#1D1142');
      slabGrad.addColorStop(1, '#0F0824');
      ctx.fillStyle = slabGrad;
      traceCurvedBox(ctx, gx0 - 40, gy0 - 40, gridW + 80, gridH + 80, 26);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.5;
      ctx.stroke();

      const rimGrad = ctx.createLinearGradient(gx0 - 36, gy0 - 36, gx0 + gridW + 36, gy0 + gridH + 36);
      rimGrad.addColorStop(0, '#FDE047');
      rimGrad.addColorStop(0.5, '#A855F7');
      rimGrad.addColorStop(1, '#38BDF8');
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 2.6;
      traceCurvedBox(ctx, gx0 - 33, gy0 - 33, gridW + 66, gridH + 66, 20);
      ctx.stroke();

      // Claimed stained-glass territories
      for (const box of board.boxes) {
        const bx = gx0 + box.c * CELL_W;
        const by = gy0 + box.r * CELL_H;
        if (box.ownerSlotId !== null && box.color) {
          const s = box.popScale;
          const cx = bx + CELL_W / 2;
          const cy = by + CELL_H / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(s, s);
          const tileGrad = ctx.createRadialGradient(0, -10, 4, 0, 0, CELL_W * 0.65);
          tileGrad.addColorStop(0, `${box.color}DD`);
          tileGrad.addColorStop(1, `${box.color}66`);
          ctx.fillStyle = tileGrad;
          traceCurvedBox(ctx, -CELL_W / 2 + 10, -CELL_H / 2 + 10, CELL_W - 20, CELL_H - 20, 16);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 1.6;
          traceCurvedBox(ctx, -CELL_W / 2 + 14, -CELL_H / 2 + 14, CELL_W - 28, CELL_H - 28, 12);
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 4;
          ctx.font = '900 22px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const badge = is2v2 ? (box.markOwner === 1 ? 'A' : 'B') : `P${box.ownerSlotId}`;
          ctx.strokeText(badge, 0, 1);
          ctx.fillText(badge, 0, 1);
          ctx.restore();
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.03)';
          traceCurvedBox(ctx, bx + 11, by + 11, CELL_W - 22, CELL_H - 22, 12);
          ctx.fill();
        }
      }

      const activeP = players[turnIdx];

      // Guide tracks & bold-outlined energy beams
      for (const e of board.edges) {
        if (e.ownerSlotId === null) {
          const isCursor = !activeP.isAi && e.id === activeP.cursorEdgeIdx;
          const isHover = !activeP.isAi && e.id === hoveredEdgeIdx;
          ctx.strokeStyle = isHover
            ? activeP.color
            : isCursor
              ? '#FDE047'
              : 'rgba(167, 139, 250, 0.25)';
          ctx.lineWidth = isHover || isCursor ? 6 : 3.4;
          ctx.setLineDash(isHover || isCursor ? [] : [7, 7]);
          ctx.beginPath();
          ctx.moveTo(e.x1, e.y1);
          ctx.lineTo(e.x2, e.y2);
          ctx.stroke();
          ctx.setLineDash([]);

          if (isCursor || isHover) {
            ctx.fillStyle = isHover ? activeP.color : '#FDE047';
            ctx.strokeStyle = '#090514';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(e.cx, e.cy, 7.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        } else if (e.color) {
          const t = e.drawAnim;
          const ex = e.x1 + (e.x2 - e.x1) * t;
          const ey = e.y1 + (e.y2 - e.y1) * t;

          ctx.save();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 16;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(e.x1, e.y1);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          ctx.strokeStyle = e.color;
          ctx.lineWidth = 10;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.72)';
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Sculpted brass & pearl node pegs with bold #090514 outlines
      for (let r = 0; r < DOT_ROWS; r++) {
        for (let c = 0; c < DOT_COLS; c++) {
          const dx = gx0 + c * CELL_W;
          const dy = gy0 + r * CELL_H;
          ctx.fillStyle = 'rgba(0,0,0,0.48)';
          ctx.beginPath();
          ctx.arc(dx + 2.5, dy + 3.5, 14.5, 0, Math.PI * 2);
          ctx.fill();

          const pegGrad = ctx.createRadialGradient(dx - 4, dy - 4, 2, dx, dy, 13.5);
          pegGrad.addColorStop(0, '#FEF9C3');
          pegGrad.addColorStop(0.55, '#F59E0B');
          pegGrad.addColorStop(1, '#78350F');
          ctx.fillStyle = pegGrad;
          ctx.beginPath();
          ctx.arc(dx, dy, 13.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.8;
          ctx.stroke();
        }
      }

      // Active Turn Plaque
      ctx.save();
      ctx.fillStyle = '#090514';
      traceCurvedBox(ctx, ARENA_W / 2 - 220, gy0 - 76, 440, 32, 16);
      ctx.fill();
      ctx.strokeStyle = isFinalTen ? '#FDE047' : activeP.color;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.fillStyle = isFinalTen ? '#FDE047' : '#FFFFFF';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        isFinalTen
          ? `SURGE 2X · ${activeP.name} TURN · CLOSE 4TH EDGE FOR BONUS!`
          : `${activeP.name} TURN · CLOSE 4TH EDGE FOR BONUS TURN!`,
        ARENA_W / 2,
        gy0 - 60
      );
      ctx.restore();

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 1.4);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      let headline = '';
      let subline = '';
      let entries = players.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts · ${p.boxes} boxes`,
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
            ? '2v2 Territory Draw!'
            : aWins
              ? 'Team A (P1 + P3) Owns the Grid!'
              : 'Team B (P2 + P4) Owns the Grid!';
        subline = `Team A ${teamA} pts vs Team B ${teamB} pts`;
        entries = entries.map((e) => {
          const isA = e.slotId === 1 || e.slotId === 3;
          return { ...e, isWinner: isA ? aWins : bWins };
        });
        winningHumanIds = entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId);
      } else {
        const topScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === topScore);
        entries = entries.map((e) => ({ ...e, isWinner: e.numericScore === topScore }));
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        headline =
          winners.length > 1 ? 'Tactical Tie!' : `${winners[0].name} Claims Victory!`;
        subline = `${topScore} pts · ${winners[0].boxes} territories captured`;
      }

      const totalBoxes = players.reduce((acc, p) => acc + p.boxes, 0);
      const topChain = Math.max(...players.map((p) => p.maxChain), 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Boxes Claimed: ${totalBoxes}`,
          `Max Chain: ${topChain}x`,
          `Boards Cleared: ${boardsCleared}`,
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

        for (const e of board.edges) {
          if (e.ownerSlotId !== null && e.drawAnim < 1) {
            e.drawAnim = Math.min(1, e.drawAnim + dt * 7.5);
          }
        }
        for (const b of board.boxes) {
          if (b.ownerSlotId !== null && b.popScale < 1) {
            b.popScale = Math.min(1, b.popScale + dt * 5.2);
          }
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.life -= dt;
          const t = 1 - Math.max(0, sw.life / sw.maxLife);
          sw.radius = 10 + (sw.maxRadius - 10) * t;
          if (sw.life <= 0) shockwaves.splice(i, 1);
        }
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = callouts.length - 1; i >= 0; i--) {
          callouts[i].y -= 26 * dt;
          callouts[i].life -= dt;
          if (callouts[i].life <= 0) callouts.splice(i, 1);
        }
        screenShake = Math.max(0, screenShake - dt * 26);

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
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          if (remaining <= 10 && !frenzyStarted) {
            frenzyStarted = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = Math.max(screenShake, 7);
          }

          if (boardResetTimer > 0) {
            boardResetTimer -= dt;
            if (boardResetTimer <= 0) {
              board = buildBoard();
              players.forEach((pl) => {
                pl.cursorEdgeIdx = 0;
              });
              syncHud();
            }
          } else {
            const activeP = players[turnIdx];
            if (activeP && !activeP.isAi) {
              if (padActionQueueRef.current[activeP.id]) {
                padActionQueueRef.current[activeP.id] = false;
                ensureUnclaimedCursor(activeP);
                claimEdge(activeP, activeP.cursorEdgeIdx);
              }
              const step = padStepQueueRef.current[activeP.id];
              if (step && (step.dx !== 0 || step.dy !== 0)) {
                padStepQueueRef.current[activeP.id] = { dx: 0, dy: 0 };
                moveCursorByDir(activeP, step.dx, step.dy);
              }
            } else if (activeP && activeP.isAi) {
              aiThinkTimer -= dt;
              if (aiThinkTimer <= 0) {
                const eid = pickSmartAiEdge();
                if (eid >= 0) {
                  activeP.cursorEdgeIdx = eid;
                  claimEdge(activeP, eid);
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
      canvas.removeEventListener('pointermove', onCanvasPointerMove);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, didSwipe: false };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) > 20) {
      if (Math.abs(dx) > Math.abs(dy)) {
        padStepQueueRef.current[slotId] = { dx: dx > 0 ? 1 : -1, dy: 0 };
      } else {
        padStepQueueRef.current[slotId] = { dx: 0, dy: dy > 0 ? 1 : -1 };
      }
      origin.x = e.clientX;
      origin.y = e.clientY;
      origin.didSwipe = true;
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4, shouldClaim: boolean) => {
    const origin = padOriginRef.current[slotId];
    padOriginRef.current[slotId] = null;
    if (shouldClaim && (!origin || !origin.didSwipe)) {
      padActionQueueRef.current[slotId] = true;
    }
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
        onPointerUp={() => endRoundPad(slotId, true)}
        onPointerCancel={() => endRoundPad(slotId, false)}
        aria-label={`${slot.label} claim edge`}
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
          <Share2 className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.score} pts · {isTurn ? 'Link!' : 'Wait'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Dots and Boxes"
        subtitle="Tap edges directly on the board or swipe/tap corner pad to seal glowing territories!"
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
                isFeverHud
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-violet-400/50 bg-[#141824] text-violet-200'
              }`}
            >
              {isFeverHud ? (
                <Zap className="h-3 w-3 text-amber-300" />
              ) : (
                <Timer className="h-3 w-3 text-violet-300" />
              )}
              {isFeverHud ? `SURGE 2X · ${timeLeft}s` : `${timeLeft}s`}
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
                {p.maxChain >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(168,85,247,0.85)]">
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
          gameTitle="Dots and Boxes"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Dots and Boxes"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
