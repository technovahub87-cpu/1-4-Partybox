import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, ShieldAlert, Zap } from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

const ARENA_W = 880;
const ARENA_H = 560;
const GRID_COLS = 6;
const GRID_ROWS = 5;
const TILE_W = 136;
const TILE_H = 98;
const BOARD_X = (ARENA_W - GRID_COLS * TILE_W) / 2;
const BOARD_Y = (ARENA_H - GRID_ROWS * TILE_H) / 2 + 6;
const MATCH_DURATION = 45;

type TileState = 'solid' | 'cracking' | 'warn' | 'gone';

interface FloorTile {
  row: number;
  col: number;
  x: number;
  y: number;
  state: TileState;
  timer: number;
  maxTimer: number;
  dropOffset: number;
  crackSeed: number;
}

interface Runner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  facing: number;
  stride: number;
  dashCooldown: number;
  alive: boolean;
  fallAnim: number;
  score: number;
  crowns: number;
  streak: number;
  streakTimer: number;
  bestStreak: number;
  trail: Array<{ x: number; y: number }>;
  aiThinkTimer: number;
  aiTargetX: number;
  aiTargetY: number;
}

interface CrownCoin {
  id: number;
  x: number;
  y: number;
  bob: number;
  ttl: number;
  golden2x: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Callout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 8;
  let padTop = 6;
  let padBot = cssW >= 640 ? 112 : 102;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 230);
    const wingH = Math.max(1, cssH - 12);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 108 : 98;
    const bandW = Math.max(1, cssW - 16);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 114 : 104;
      padTop = 6;
      padBot = 6;
    } else {
      padSide = 8;
      padTop = bandTop;
      padBot = bandTop;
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

function traceCurvedTilePath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 16
) {
  const cr = Math.min(r, w * 0.35, h * 0.35);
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

function buildGrid(): FloorTile[] {
  const tiles: FloorTile[] = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      tiles.push({
        row: r,
        col: c,
        x: BOARD_X + c * TILE_W,
        y: BOARD_Y + r * TILE_H,
        state: 'solid',
        timer: 0,
        maxTimer: 1,
        dropOffset: 0,
        crackSeed: (r * 7 + c * 13) % 5,
      });
    }
  }
  return tiles;
}

function buildRunners(playerCount: PlayerCount): Runner[] {
  const totalSlots = playerCount === 1 ? 2 : playerCount;
  const spawns: Array<{ c: number; r: number }> = [
    { c: 1, r: 3 },
    { c: 4, r: 1 },
    { c: 1, r: 1 },
    { c: 4, r: 3 },
  ];

  return Array.from({ length: totalSlots }, (_, idx) => {
    const id = (idx + 1) as 1 | 2 | 3 | 4;
    const slot = PLAYER_SLOTS.find((s) => s.id === id)!;
    const isAi = playerCount === 1 && id === 2;
    const sp = spawns[idx];
    const sx = BOARD_X + sp.c * TILE_W + TILE_W / 2;
    const sy = BOARD_Y + sp.r * TILE_H + TILE_H / 2;
    return {
      id,
      name: isAi ? 'AI Rival' : slot.label,
      isAi,
      color: slot.hex,
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      facing: idx % 2 === 0 ? 0 : Math.PI,
      stride: 0,
      dashCooldown: 0,
      alive: true,
      fallAnim: 0,
      score: 0,
      crowns: 0,
      streak: 0,
      streakTimer: 0,
      bestStreak: 0,
      trail: [],
      aiThinkTimer: 0,
      aiTargetX: sx,
      aiTargetY: sy,
    };
  });
}

export const OopsGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runnersRef = useRef<Runner[]>(buildRunners(playerCount));
  const tilesRef = useRef<FloorTile[]>(buildGrid());
  const coinsRef = useRef<CrownCoin[]>([]);
  const sparksRef = useRef<Spark[]>([]);
  const shockwavesRef = useRef<Shockwave[]>([]);
  const calloutsRef = useRef<Callout[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const stickVecRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const stickOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const [stickVisuals, setStickVisuals] = useState<Record<number, { x: number; y: number }>>({});

  const phaseRef = useRef<'countdown' | 'playing' | 'ended'>('countdown');
  const countdownTimerRef = useRef<number>(2.4);
  const matchTimerRef = useRef<number>(MATCH_DURATION);
  const waveTimerRef = useRef<number>(1.8);
  const coinTimerRef = useRef<number>(1.4);
  const nextCoinIdRef = useRef<number>(1);
  const shakeRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(false);
  const frenzyStartedRef = useRef<boolean>(false);

  const [isPaused, setIsPaused] = useState(false);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION);
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudRunners, setHudRunners] = useState<
    Array<{ id: 1 | 2 | 3 | 4; isAi: boolean; color: string; alive: boolean; score: number; streak: number }>
  >([]);
  const [result, setResult] = useState<MatchResult | null>(null);

  const isTeam2v2 = selectedMode === '2v2' && playerCount === 4;

  const syncHud = useCallback(() => {
    setHudRunners(
      runnersRef.current.map((r) => ({
        id: r.id,
        isAi: r.isAi,
        color: r.color,
        alive: r.alive,
        score: Math.round(r.score),
        streak: r.streak,
      }))
    );
  }, []);

  const spawnSparks = useCallback((x: number, y: number, color: string, count = 12) => {
    for (let i = 0; i < count; i++) {
      if (sparksRef.current.length >= 110) sparksRef.current.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 210;
      sparksRef.current.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color,
        size: 3.5 + Math.random() * 4,
      });
    }
  }, []);

  const spawnShockwave = useCallback((x: number, y: number, color: string, maxRadius = 64) => {
    if (shockwavesRef.current.length >= 24) shockwavesRef.current.shift();
    shockwavesRef.current.push({
      x,
      y,
      radius: 8,
      maxRadius,
      life: 0.4,
      maxLife: 0.4,
      color,
    });
  }, []);

  const spawnCallout = useCallback((x: number, y: number, text: string, color: string) => {
    if (calloutsRef.current.length >= 20) calloutsRef.current.shift();
    calloutsRef.current.push({
      x,
      y,
      vy: -56,
      text,
      color,
      life: 0.9,
      maxLife: 0.9,
    });
  }, []);

  const triggerHop = useCallback(
    (slotId: 1 | 2 | 3 | 4) => {
      if (phaseRef.current !== 'playing' || isPausedRef.current) return;
      const runner = runnersRef.current.find((r) => r.id === slotId);
      if (!runner || !runner.alive || runner.dashCooldown > 0) return;

      runner.vz = 285;
      runner.z = Math.max(runner.z, 3);
      runner.dashCooldown = 0.78;
      const dashSpeed = 265;
      runner.vx += Math.cos(runner.facing) * dashSpeed;
      runner.vy += Math.sin(runner.facing) * dashSpeed;
      soundEngine.playDash();
      spawnSparks(runner.x, runner.y, runner.color, 12);
      spawnShockwave(runner.x, runner.y, runner.color, 52);

      // Push rival runners (skip teammates in 2v2!)
      for (const other of runnersRef.current) {
        if (other.id === runner.id || !other.alive) continue;
        if (isTeam2v2 && (runner.id % 2) === (other.id % 2)) continue;
        const dx = other.x - runner.x;
        const dy = other.y - runner.y;
        const d = Math.hypot(dx, dy);
        if (d > 1 && d < 72) {
          const nx = dx / d;
          const ny = dy / d;
          other.vx += nx * 310;
          other.vy += ny * 310;
          runner.streak = Math.min(4, runner.streak + 1);
          runner.streakTimer = 4.2;
          runner.bestStreak = Math.max(runner.bestStreak, runner.streak);
          const pts = 2 * Math.max(1, runner.streak);
          runner.score += pts;
          shakeRef.current = Math.max(shakeRef.current, 7);
          soundEngine.playClash(0.95);
          if (runner.streak >= 2) soundEngine.playStreakChime(runner.streak);
          spawnSparks((runner.x + other.x) / 2, (runner.y + other.y) / 2, '#FDE047', 14);
          spawnShockwave((runner.x + other.x) / 2, (runner.y + other.y) / 2, '#FACC15', 74);
          spawnCallout(runner.x, runner.y - 30, `BUMP +${pts}`, '#FDE047');
        }
      }
    },
    [isTeam2v2, spawnCallout, spawnShockwave, spawnSparks]
  );

  const finishMatch = useCallback(() => {
    if (phaseRef.current === 'ended') return;
    phaseRef.current = 'ended';
    soundEngine.playVictory();

    const runners = runnersRef.current;

    if (isTeam2v2) {
      const teamA = runners.filter((r) => r.id === 1 || r.id === 3);
      const teamB = runners.filter((r) => r.id === 2 || r.id === 4);
      const scoreA = teamA.reduce((s, r) => s + Math.round(r.score) + (r.alive ? 80 : 0), 0);
      const scoreB = teamB.reduce((s, r) => s + Math.round(r.score) + (r.alive ? 80 : 0), 0);
      const blueWins = scoreA >= scoreB;
      const entries = runners.map((r) => {
        const isBlue = r.id === 1 || r.id === 3;
        const win = isBlue ? blueWins : !blueWins;
        return {
          slotId: r.id,
          name: r.name,
          isAi: r.isAi,
          colorHex: r.color,
          scoreLabel: `${Math.round(r.score)} pts · ${r.alive ? 'Safe' : 'Out'}`,
          numericScore: Math.round(r.score) + (r.alive ? 80 : 0),
          isWinner: win,
        };
      });
      const finalResult: MatchResult = {
        headline: blueWins ? 'Blue Team (P1 + P3) Rules the Floor!' : 'Red Team (P2 + P4) Rules the Floor!',
        subline: `Team Blue ${scoreA} pts vs Team Red ${scoreB} pts`,
        winningHumanIds: entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId),
        entries,
      };
      setResult(finalResult);
      onMatchComplete(finalResult);
      return;
    }

    const sorted = [...runners].sort((a, b) => {
      const totalA = Math.round(a.score) + (a.alive ? 100 : 0);
      const totalB = Math.round(b.score) + (b.alive ? 100 : 0);
      return totalB - totalA;
    });
    const top = sorted[0];
    const topScore = Math.round(top.score) + (top.alive ? 100 : 0);
    const entries = runners.map((r) => {
      const num = Math.round(r.score) + (r.alive ? 100 : 0);
      return {
        slotId: r.id,
        name: r.name,
        isAi: r.isAi,
        colorHex: r.color,
        scoreLabel: r.alive ? `${Math.round(r.score)} pts · Safe` : `${Math.round(r.score)} pts`,
        numericScore: num,
        isWinner: num === topScore,
      };
    });

    const winningHumanIds = entries
      .filter((e) => e.isWinner && !e.isAi)
      .map((e) => e.slotId);

    const finalResult: MatchResult = {
      headline: `${top.name} Survives the Traps!`,
      subline: `${top.crowns} golden crowns · Best streak x${Math.max(1, top.bestStreak)} · ${Math.round(top.score)} pts`,
      winningHumanIds,
      entries,
    };

    setResult(finalResult);
    onMatchComplete(finalResult);
  }, [isTeam2v2, onMatchComplete]);

  const handleRestart = useCallback(() => {
    soundEngine.playStartGame();
    runnersRef.current = buildRunners(playerCount);
    tilesRef.current = buildGrid();
    coinsRef.current = [];
    sparksRef.current = [];
    shockwavesRef.current = [];
    calloutsRef.current = [];
    phaseRef.current = 'countdown';
    countdownTimerRef.current = 2.4;
    matchTimerRef.current = MATCH_DURATION;
    waveTimerRef.current = 1.6;
    coinTimerRef.current = 1.1;
    shakeRef.current = 0;
    frenzyStartedRef.current = false;
    isPausedRef.current = false;
    setIsPaused(false);
    setIsFeverHud(false);
    setCountdownText('3');
    setTimeLeft(MATCH_DURATION);
    setResult(null);
    syncHud();
  }, [playerCount, syncHud]);

  const togglePause = useCallback(() => {
    if (phaseRef.current === 'ended') return;
    soundEngine.playClick();
    isPausedRef.current = !isPausedRef.current;
    setIsPaused(isPausedRef.current);
  }, []);

  const resumeMatch = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
  }, []);

  useEffect(() => {
    handleRestart();
  }, [handleRestart]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        togglePause();
        return;
      }
      const k = e.key.toLowerCase();
      if (!keysRef.current.has(k)) {
        keysRef.current.add(k);
        if (k === ' ') {
          e.preventDefault();
          triggerHop(1);
        } else if (k === 'enter') {
          triggerHop(2);
        } else if (k === 'u') {
          triggerHop(3);
        } else if (k === 'r') {
          triggerHop(4);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [togglePause, triggerHop]);

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let prevCd = '3';
    let hudTick = 0;

    const getTileAt = (px: number, py: number): FloorTile | null => {
      const c = Math.floor((px - BOARD_X) / TILE_W);
      const r = Math.floor((py - BOARD_Y) / TILE_H);
      if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return null;
      return tilesRef.current[r * GRID_COLS + c] ?? null;
    };

    const step = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;

      if (!isPausedRef.current) {
        if (phaseRef.current === 'countdown') {
          countdownTimerRef.current -= dt;
          const label =
            countdownTimerRef.current > 1.6
              ? '3'
              : countdownTimerRef.current > 0.8
                ? '2'
                : countdownTimerRef.current > 0.1
                  ? '1'
                  : 'DODGE!';
          if (label !== prevCd) {
            prevCd = label;
            setCountdownText(label);
            soundEngine.playCountdownTick(label === 'DODGE!');
          }
          if (countdownTimerRef.current <= 0) {
            phaseRef.current = 'playing';
            setCountdownText('');
          }
        } else if (phaseRef.current === 'playing') {
          matchTimerRef.current = Math.max(0, matchTimerRef.current - dt);
          const isFever = matchTimerRef.current <= 10;
          if (isFever && !frenzyStartedRef.current) {
            frenzyStartedRef.current = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            shakeRef.current = Math.max(shakeRef.current, 8);
            spawnCallout(ARENA_W / 2, ARENA_H / 2 - 40, 'FEVER 2X!', '#FDE047');
          }

          hudTick += dt;
          if (hudTick >= 0.12) {
            hudTick = 0;
            setTimeLeft(Math.ceil(matchTimerRef.current));
            syncHud();
          }

          // Spawn floor trap waves
          waveTimerRef.current -= dt;
          if (waveTimerRef.current <= 0) {
            const elapsed = MATCH_DURATION - matchTimerRef.current;
            waveTimerRef.current = isFever
              ? Math.max(0.55, 1.0 - elapsed * 0.008)
              : Math.max(0.8, 1.85 - elapsed * 0.02);
            const solidTiles = tilesRef.current.filter((t) => t.state === 'solid');
            const trapCount = Math.min(
              Math.max(0, solidTiles.length - 4),
              (isFever ? 3 : 2) + Math.floor(elapsed / 12)
            );
            if (trapCount > 0) {
              soundEngine.playHazardWarn();
              for (let i = 0; i < trapCount; i++) {
                const pick = solidTiles[Math.floor(Math.random() * solidTiles.length)];
                if (pick && pick.state === 'solid') {
                  pick.state = 'warn';
                  pick.timer = isFever ? 0.88 : 1.05;
                  pick.maxTimer = pick.timer;
                }
              }
            }
          }

          // Spawn golden crowns
          coinTimerRef.current -= dt;
          if (coinTimerRef.current <= 0 && coinsRef.current.length < (isFever ? 4 : 3)) {
            coinTimerRef.current = isFever ? 1.5 : 2.2;
            const solidTiles = tilesRef.current.filter((t) => t.state === 'solid');
            if (solidTiles.length > 0) {
              const t = solidTiles[Math.floor(Math.random() * solidTiles.length)];
              coinsRef.current.push({
                id: nextCoinIdRef.current++,
                x: t.x + TILE_W / 2,
                y: t.y + TILE_H / 2,
                bob: Math.random() * Math.PI * 2,
                ttl: 9,
                golden2x: isFever || Math.random() < 0.24,
              });
            }
          }

          // Update floor tiles
          for (const tile of tilesRef.current) {
            if (tile.state === 'warn') {
              tile.timer -= dt;
              if (tile.timer <= 0) {
                tile.state = 'gone';
                tile.timer = isFever ? 2.1 : 2.55;
                tile.maxTimer = tile.timer;
                tile.dropOffset = 0;
                soundEngine.playTileCrack();
                spawnSparks(tile.x + TILE_W / 2, tile.y + TILE_H / 2, '#F59E0B', 10);
                spawnShockwave(tile.x + TILE_W / 2, tile.y + TILE_H / 2, '#FB7185', 56);
              }
            } else if (tile.state === 'cracking') {
              tile.timer -= dt;
              if (tile.timer <= 0) {
                tile.state = 'gone';
                tile.timer = isFever ? 2.1 : 2.55;
                tile.maxTimer = tile.timer;
                tile.dropOffset = 0;
                soundEngine.playTileCrack();
                spawnSparks(tile.x + TILE_W / 2, tile.y + TILE_H / 2, '#F59E0B', 8);
              }
            } else if (tile.state === 'gone') {
              tile.dropOffset = Math.min(54, tile.dropOffset + dt * 155);
              tile.timer -= dt;
              if (tile.timer <= 0) {
                tile.state = 'solid';
                tile.dropOffset = 0;
              }
            }
          }

          // Update coins
          for (let i = coinsRef.current.length - 1; i >= 0; i--) {
            const coin = coinsRef.current[i];
            coin.bob += dt * 4.5;
            coin.ttl -= dt;
            if (coin.ttl <= 0) coinsRef.current.splice(i, 1);
          }

          const keyBindings: Record<1 | 2 | 3 | 4, [string, string, string, string]> = {
            1: ['w', 's', 'a', 'd'],
            2: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'],
            3: ['i', 'k', 'j', 'l'],
            4: ['t', 'g', 'f', 'h'],
          };

          for (const r of runnersRef.current) {
            if (!r.alive) {
              r.fallAnim = Math.min(1, r.fallAnim + dt * 2.4);
              continue;
            }

            r.score += dt * (isFever ? 2.4 : 1.5);
            if (r.dashCooldown > 0) r.dashCooldown = Math.max(0, r.dashCooldown - dt);
            if (r.streakTimer > 0) {
              r.streakTimer -= dt;
              if (r.streakTimer <= 0) r.streak = 0;
            }

            if (r.z > 0 || r.vz > 0) {
              r.z += r.vz * dt;
              r.vz -= 820 * dt;
              if (r.z <= 0) {
                r.z = 0;
                r.vz = 0;
              }
            }

            let ix = 0;
            let iy = 0;

            if (r.isAi) {
              r.aiThinkTimer -= dt;
              const currentTile = getTileAt(r.x, r.y);
              if (
                r.aiThinkTimer <= 0 ||
                !currentTile ||
                currentTile.state === 'warn' ||
                currentTile.state === 'gone'
              ) {
                r.aiThinkTimer = 0.2;
                const safeTiles = tilesRef.current.filter((t) => t.state === 'solid');
                let bestX = ARENA_W / 2;
                let bestY = ARENA_H / 2;
                let bestWeight = -999;

                for (const st of safeTiles) {
                  const tx = st.x + TILE_W / 2;
                  const ty = st.y + TILE_H / 2;
                  const centerDist = Math.hypot(tx - ARENA_W / 2, ty - ARENA_H / 2);
                  let weight = 140 - centerDist * 0.25;
                  for (const coin of coinsRef.current) {
                    if (Math.hypot(coin.x - tx, coin.y - ty) < 58) {
                      weight += coin.golden2x ? 220 : 150;
                    }
                  }
                  if (weight > bestWeight) {
                    bestWeight = weight;
                    bestX = tx;
                    bestY = ty;
                  }
                }
                r.aiTargetX = bestX;
                r.aiTargetY = bestY;
                if (
                  currentTile &&
                  (currentTile.state === 'warn' || (currentTile.state === 'cracking' && currentTile.timer < 0.45)) &&
                  r.dashCooldown <= 0
                ) {
                  triggerHop(r.id);
                }
              }
              const dx = r.aiTargetX - r.x;
              const dy = r.aiTargetY - r.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 8) {
                ix = dx / dist;
                iy = dy / dist;
              }
            } else {
              const [up, down, left, right] = keyBindings[r.id];
              if (keysRef.current.has(left)) ix -= 1;
              if (keysRef.current.has(right)) ix += 1;
              if (keysRef.current.has(up)) iy -= 1;
              if (keysRef.current.has(down)) iy += 1;

              const stick = stickVecRef.current[r.id];
              if (stick && (Math.abs(stick.dx) > 0.08 || Math.abs(stick.dy) > 0.08)) {
                ix += stick.dx;
                iy += stick.dy;
              }
              const mag = Math.hypot(ix, iy);
              if (mag > 1) {
                ix /= mag;
                iy /= mag;
              }
            }

            const accel = 1160;
            r.vx += ix * accel * dt;
            r.vy += iy * accel * dt;
            r.vx *= Math.pow(0.015, dt);
            r.vy *= Math.pow(0.015, dt);

            r.x += r.vx * dt;
            r.y += r.vy * dt;

            const spd = Math.hypot(r.vx, r.vy);
            if (spd > 15) {
              r.facing = Math.atan2(r.vy, r.vx);
              r.stride += spd * dt * 0.08;
            }
            if (spd > 140 || r.z > 2) {
              r.trail.push({ x: r.x, y: r.y - r.z });
              if (r.trail.length > 9) r.trail.shift();
            } else if (r.trail.length > 0) {
              r.trail.shift();
            }

            // Crown pickup
            for (let i = coinsRef.current.length - 1; i >= 0; i--) {
              const c = coinsRef.current[i];
              if (Math.hypot(r.x - c.x, r.y - c.y) < 42) {
                coinsRef.current.splice(i, 1);
                r.streak = Math.min(4, r.streak + 1);
                r.streakTimer = 4.5;
                r.bestStreak = Math.max(r.bestStreak, r.streak);
                const mult = Math.max(1, r.streak) * (c.golden2x ? 2 : 1);
                const pts = 5 * mult;
                r.score += pts;
                r.crowns += 1;
                soundEngine.playOrbEat('gold');
                if (r.streak >= 2) soundEngine.playStreakChime(r.streak);
                spawnSparks(c.x, c.y, '#FACC15', 16);
                spawnShockwave(c.x, c.y, '#FDE047', 66);
                spawnCallout(
                  c.x,
                  c.y - 16,
                  r.streak >= 2 ? `+${pts} (x${r.streak})` : `+${pts}`,
                  '#FDE047'
                );
              }
            }

            // Floor check when grounded
            const under = getTileAt(r.x, r.y);
            if (r.z <= 2) {
              if (!under || under.state === 'gone') {
                r.alive = false;
                shakeRef.current = 13;
                soundEngine.playEliminate();
                spawnSparks(r.x, r.y, r.color, 24);
                spawnShockwave(r.x, r.y, r.color, 82);
                spawnCallout(r.x, r.y - 20, 'OOPS!', '#FB7185');
              } else if (under.state === 'solid') {
                under.state = 'cracking';
                under.timer = isFever ? 1.35 : 1.65;
                under.maxTimer = under.timer;
              }
            }
          }

          // Runner-to-runner collisions
          for (let i = 0; i < runnersRef.current.length; i++) {
            for (let j = i + 1; j < runnersRef.current.length; j++) {
              const a = runnersRef.current[i];
              const b = runnersRef.current[j];
              if (!a.alive || !b.alive) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              const minDist = 42;
              if (dist > 0.1 && dist < minDist) {
                const nx = dx / dist;
                const ny = dy / dist;
                const push = (minDist - dist) * 0.5;
                a.x -= nx * push;
                a.y -= ny * push;
                b.x += nx * push;
                b.y += ny * push;
                const bounce = isTeam2v2 && (a.id % 2) === (b.id % 2) ? 90 : 165;
                a.vx -= nx * bounce;
                a.vy -= ny * bounce;
                b.vx += nx * bounce;
                b.vy += ny * bounce;
              }
            }
          }

          const aliveRunners = runnersRef.current.filter((r) => r.alive);
          const teamEliminated =
            isTeam2v2 &&
            (aliveRunners.filter((r) => r.id === 1 || r.id === 3).length === 0 ||
              aliveRunners.filter((r) => r.id === 2 || r.id === 4).length === 0);
          if ((!isTeam2v2 && aliveRunners.length <= 1) || teamEliminated || matchTimerRef.current <= 0) {
            finishMatch();
          }
        }

        for (let i = sparksRef.current.length - 1; i >= 0; i--) {
          const sp = sparksRef.current[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vx *= 0.93;
          sp.vy *= 0.93;
          sp.life -= dt;
          if (sp.life <= 0) sparksRef.current.splice(i, 1);
        }

        for (let i = shockwavesRef.current.length - 1; i >= 0; i--) {
          const sw = shockwavesRef.current[i];
          sw.life -= dt;
          const t = 1 - Math.max(0, sw.life / sw.maxLife);
          sw.radius = 8 + (sw.maxRadius - 8) * t;
          if (sw.life <= 0) shockwavesRef.current.splice(i, 1);
        }

        for (let i = calloutsRef.current.length - 1; i >= 0; i--) {
          const co = calloutsRef.current[i];
          co.y += co.vy * dt;
          co.life -= dt;
          if (co.life <= 0) calloutsRef.current.splice(i, 1);
        }

        shakeRef.current = Math.max(0, shakeRef.current - dt * 28);
      }

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Full-bleed twilight canyon sky gradient across entire viewport
        const skyGrad = ctx.createLinearGradient(0, 0, 0, cssH);
        skyGrad.addColorStop(0, '#0C1F3D');
        skyGrad.addColorStop(0.5, '#1B3F6B');
        skyGrad.addColorStop(0.84, '#592954');
        skyGrad.addColorStop(1, '#31193B');
        ctx.fillStyle = skyGrad;
        tracePolygonPath(ctx, 0, 0, cssW, cssH);
        ctx.fill();

        // Warm canyon sun glow behind the arena
        const sunGlow = ctx.createRadialGradient(
          cssW * 0.5,
          cssH * 0.42,
          20,
          cssW * 0.5,
          cssH * 0.42,
          Math.max(cssW, cssH) * 0.55
        );
        sunGlow.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
        sunGlow.addColorStop(0.6, 'rgba(249, 115, 22, 0.08)');
        sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = sunGlow;
        tracePolygonPath(ctx, 0, 0, cssW, cssH);
        ctx.fill();

        // Distant canyon spires & drifting clouds across full screen
        ctx.fillStyle = 'rgba(23, 18, 43, 0.55)';
        ctx.beginPath();
        ctx.moveTo(0, cssH);
        ctx.lineTo(0, cssH * 0.62);
        ctx.quadraticCurveTo(cssW * 0.14, cssH * 0.48, cssW * 0.28, cssH * 0.66);
        ctx.quadraticCurveTo(cssW * 0.52, cssH * 0.52, cssW * 0.72, cssH * 0.68);
        ctx.quadraticCurveTo(cssW * 0.88, cssH * 0.46, cssW, cssH * 0.6);
        ctx.lineTo(cssW, cssH);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 232, 188, 0.08)';
        for (let i = -1; i < 9; i++) {
          const cx = ((i * 185 + now * 0.015) % (cssW + 240)) - 120;
          const cy = cssH * 0.86 + Math.sin(now * 0.001 + i) * 10;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 130, 34, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Safe stage transform
        const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.scale(scaleView, scaleView);
        if (shakeRef.current > 0.2) {
          ctx.translate(
            (Math.random() - 0.5) * shakeRef.current,
            (Math.random() - 0.5) * shakeRef.current
          );
        }

        // Ambient stone rim shadow beneath the entire floor grid
        ctx.fillStyle = 'rgba(6, 8, 22, 0.5)';
        traceCurvedTilePath(
          ctx,
          BOARD_X - 10,
          BOARD_Y + 12,
          GRID_COLS * TILE_W + 20,
          GRID_ROWS * TILE_H + 14,
          26
        );
        ctx.fill();

        // Draw 3D-extruded Terrazzo Floor Tiles
        for (const tile of tilesRef.current) {
          if (tile.state === 'gone' && tile.dropOffset >= 52) {
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.setLineDash([6, 6]);
            ctx.lineWidth = 2;
            traceCurvedTilePath(ctx, tile.x + 6, tile.y + 6, TILE_W - 12, TILE_H - 12, 14);
            ctx.stroke();
            ctx.restore();
            continue;
          }

          const jitterX =
            tile.state === 'warn' ? Math.sin(now * 0.048 + tile.col) * 3.5 : 0;
          const tx = tile.x + 4 + jitterX;
          const ty = tile.y + 4 + tile.dropOffset;
          const w = TILE_W - 8;
          const h = TILE_H - 8;
          const alpha = tile.state === 'gone' ? Math.max(0, 1 - tile.dropOffset / 52) : 1;

          ctx.save();
          ctx.globalAlpha = alpha;

          // 3D Stone Extrusion Skirt with bold dark outline
          ctx.fillStyle =
            tile.state === 'warn'
              ? '#7F1D1D'
              : tile.state === 'cracking'
                ? '#78350F'
                : '#1E293B';
          traceCurvedTilePath(ctx, tx, ty + 9, w, h, 16);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3;
          ctx.stroke();

          // Top Marble / Terrazzo Face
          const tileGrad = ctx.createLinearGradient(tx, ty, tx + w, ty + h);
          if (tile.state === 'warn') {
            const flash = Math.sin(now * 0.03) > 0;
            tileGrad.addColorStop(0, flash ? '#FCA5A5' : '#F87171');
            tileGrad.addColorStop(1, '#B91C1C');
          } else if (tile.state === 'cracking') {
            tileGrad.addColorStop(0, '#FEF08A');
            tileGrad.addColorStop(1, '#D97706');
          } else {
            const checker = (tile.row + tile.col) % 2 === 0;
            tileGrad.addColorStop(0, checker ? '#FFFBF2' : '#F2E7D3');
            tileGrad.addColorStop(1, checker ? '#DFD2BA' : '#CBBC9F');
          }
          ctx.fillStyle = tileGrad;
          traceCurvedTilePath(ctx, tx, ty, w, h, 16);
          ctx.fill();

          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3;
          ctx.stroke();

          // Inner specular rim highlight
          ctx.strokeStyle =
            tile.state === 'warn'
              ? 'rgba(254, 226, 226, 0.85)'
              : tile.state === 'cracking'
                ? 'rgba(254, 243, 199, 0.85)'
                : 'rgba(255, 255, 255, 0.72)';
          ctx.lineWidth = 2;
          traceCurvedTilePath(ctx, tx + 3, ty + 3, w - 6, h - 6, 13);
          ctx.stroke();

          // Terrazzo speckles on solid tiles
          if (tile.state === 'solid') {
            ctx.fillStyle = 'rgba(120, 96, 64, 0.16)';
            const sx1 = tx + 22 + tile.crackSeed * 8;
            const sy1 = ty + 20 + (tile.col % 3) * 10;
            ctx.beginPath();
            ctx.arc(sx1, sy1, 3.2, 0, Math.PI * 2);
            ctx.arc(tx + w - 24, ty + h - 22, 2.6, 0, Math.PI * 2);
            ctx.fill();
          }

          // Jagged cracks or Warning Badge
          if (tile.state === 'cracking' || tile.state === 'warn') {
            ctx.strokeStyle = tile.state === 'warn' ? '#7F1D1D' : '#78350F';
            ctx.lineWidth = 2.8;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tx + w * 0.22, ty + h * 0.22);
            ctx.lineTo(tx + w * 0.5, ty + h * 0.5);
            ctx.lineTo(tx + w * 0.34, ty + h * 0.78);
            ctx.moveTo(tx + w * 0.5, ty + h * 0.5);
            ctx.lineTo(tx + w * 0.8, ty + h * 0.66);
            ctx.stroke();
          }

          if (tile.state === 'warn') {
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#090514';
            ctx.lineWidth = 4;
            ctx.font = '900 28px system-ui';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeText('!', tx + w / 2, ty + h / 2);
            ctx.fillText('!', tx + w / 2, ty + h / 2);
          }

          ctx.restore();
        }

        // Shockwave rings
        for (const sw of shockwavesRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
          ctx.strokeStyle = sw.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Draw Golden Crown Coins (Bold outlined)
        for (const coin of coinsRef.current) {
          const cy = coin.y - 8 + Math.sin(coin.bob) * 5;
          const coinR = coin.golden2x ? 22 : 19;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.34)';
          ctx.beginPath();
          ctx.ellipse(coin.x, coin.y + 13, 16, 6, 0, 0, Math.PI * 2);
          ctx.fill();

          const g = ctx.createRadialGradient(coin.x - 5, cy - 5, 2, coin.x, cy, coinR);
          g.addColorStop(0, '#FEF9C3');
          g.addColorStop(0.55, coin.golden2x ? '#F59E0B' : '#FACC15');
          g.addColorStop(1, '#B45309');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(coin.x, cy, coinR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(coin.x, cy, coinR - 3, 0, Math.PI * 2);
          ctx.stroke();

          // Crown silhouette inside coin
          ctx.fillStyle = '#78350F';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(coin.x - 8, cy + 6);
          ctx.lineTo(coin.x - 9, cy - 4);
          ctx.lineTo(coin.x - 4, cy + 1);
          ctx.lineTo(coin.x, cy - 7);
          ctx.lineTo(coin.x + 4, cy + 1);
          ctx.lineTo(coin.x + 9, cy - 4);
          ctx.lineTo(coin.x + 8, cy + 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          if (coin.golden2x) {
            ctx.fillStyle = '#FFFFFF';
            ctx.strokeStyle = '#090514';
            ctx.lineWidth = 2.5;
            ctx.font = '900 11px system-ui';
            ctx.textAlign = 'center';
            ctx.strokeText('2X', coin.x, cy - coinR - 6);
            ctx.fillText('2X', coin.x, cy - coinR - 6);
          }
          ctx.restore();
        }

        // Draw Detailed Shaded Explorer Runners (sorted by Y for depth)
        const sortedRunners = [...runnersRef.current].sort((a, b) => a.y - b.y);
        for (const r of sortedRunners) {
          if (!r.alive && r.fallAnim >= 1) continue;

          // Motion trail
          if (r.alive && r.trail.length > 1) {
            for (let i = 0; i < r.trail.length; i++) {
              const pt = r.trail[i];
              const frac = (i + 1) / r.trail.length;
              ctx.save();
              ctx.globalAlpha = frac * 0.25;
              ctx.fillStyle = r.color;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 12 * frac, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }

          ctx.save();
          const scale = (r.alive ? 1 + r.z * 0.003 : Math.max(0.15, 1 - r.fallAnim * 0.85)) * 2.08;
          const drawY = r.y - r.z + (r.alive ? 0 : r.fallAnim * 105);
          ctx.globalAlpha = r.alive ? 1 : 1 - r.fallAnim;

          if (r.alive) {
            ctx.fillStyle = 'rgba(0,0,0,0.38)';
            ctx.beginPath();
            ctx.ellipse(
              r.x,
              r.y + 19,
              Math.max(10, 23 - r.z * 0.14),
              Math.max(4.5, 10 - r.z * 0.06),
              0,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }

          ctx.translate(r.x, drawY);
          ctx.scale(scale, scale);

          // Flowing cape behind facing vector
          const capeAngle = r.facing + Math.PI;
          ctx.fillStyle = r.color;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -2);
          ctx.quadraticCurveTo(
            Math.cos(capeAngle + 0.38) * 21,
            Math.sin(capeAngle + 0.38) * 21,
            Math.cos(capeAngle) * 25,
            Math.sin(capeAngle) * 25 + 6
          );
          ctx.quadraticCurveTo(
            Math.cos(capeAngle - 0.38) * 21,
            Math.sin(capeAngle - 0.38) * 21,
            0,
            4
          );
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Articulated animated boots
          const stepSwing = Math.sin(r.stride) * 5;
          ctx.fillStyle = '#1E293B';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(-6, 11 + stepSwing * 0.5, 5.8, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(6, 11 - stepSwing * 0.5, 5.8, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Contoured Adventurer Shoulder Armor & Vest
          const bodyGrad = ctx.createLinearGradient(-14, -9, 14, 11);
          bodyGrad.addColorStop(0, '#FFFFFF');
          bodyGrad.addColorStop(0.35, r.color);
          bodyGrad.addColorStop(1, '#0F172A');
          ctx.fillStyle = bodyGrad;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-12, 7);
          ctx.quadraticCurveTo(-16, -2, -10, -9);
          ctx.quadraticCurveTo(0, -12, 10, -9);
          ctx.quadraticCurveTo(16, -2, 12, 7);
          ctx.quadraticCurveTo(0, 11, -12, 7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Sculpted Safari / Explorer Pith Crest Helmet + Goggles
          const headGrad = ctx.createRadialGradient(-3, -14, 2, 0, -11, 13);
          headGrad.addColorStop(0, '#FFFFFF');
          headGrad.addColorStop(0.45, r.color);
          headGrad.addColorStop(1, '#1E293B');
          ctx.fillStyle = headGrad;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-11, -9);
          ctx.quadraticCurveTo(-15, -13, -10, -17);
          ctx.quadraticCurveTo(0, -25, 10, -17);
          ctx.quadraticCurveTo(15, -13, 11, -9);
          ctx.quadraticCurveTo(6, -1, 0, -1);
          ctx.quadraticCurveTo(-6, -1, -11, -9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          const vx = Math.cos(r.facing) * 4;
          const vy = Math.sin(r.facing) * 2.5 - 10;
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(vx - 6.5, vy - 2);
          ctx.quadraticCurveTo(vx, vy - 4.5, vx + 6.5, vy - 2);
          ctx.quadraticCurveTo(vx + 5, vy + 3, vx, vy + 2.8);
          ctx.quadraticCurveTo(vx - 5, vy + 3, vx - 6.5, vy - 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#7DD3FC';
          ctx.beginPath();
          ctx.ellipse(vx - 1.5, vy - 0.8, 2.5, 1.2, 0, 0, Math.PI * 2);
          ctx.fill();

          // Curved pill badge tag
          ctx.fillStyle = '#090514';
          traceCurvedTilePath(ctx, -14, -36, 28, 13, 6.5);
          ctx.fill();
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 9px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(r.isAi ? 'AI' : `P${r.id}`, 0, -29.5);

          ctx.restore();
        }

        // Particles with dark outline
        for (const sp of sparksRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        }

        // Floating Callouts
        for (const co of calloutsRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, co.life / co.maxLife);
          ctx.font = '900 21px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 5;
          ctx.strokeText(co.text, co.x, co.y);
          ctx.fillStyle = co.color;
          ctx.fillText(co.text, co.x, co.y);
          ctx.restore();
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [finishMatch, isTeam2v2, playerCount, spawnCallout, spawnShockwave, spawnSparks, syncHud, triggerHop]);

  const handleStickDown = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleStickMove = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    const start = stickOriginRef.current[slotId];
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const maxR = 40;
    const dist = Math.hypot(dx, dy);
    const scale = dist > maxR ? maxR / dist : 1;
    const vx = (dx * scale) / maxR;
    const vy = (dy * scale) / maxR;
    stickVecRef.current[slotId] = { dx: vx, dy: vy };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: vx * 26, y: vy * 26 } }));
  };

  const handleStickUp = (slotId: 1 | 2 | 3 | 4) => {
    stickOriginRef.current[slotId] = null;
    stickVecRef.current[slotId] = { dx: 0, dy: 0 };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: 0, y: 0 } }));
  };

  const renderCornerControls = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    if (playerCount === 1 && slotId > 1) return null;
    if (playerCount > 1 && slotId > playerCount) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const status = hudRunners.find((r) => r.id === slotId);
    const alive = status?.alive ?? true;
    const offset = stickVisuals[slotId] ?? { x: 0, y: 0 };
    const isRight = slotId === 2 || slotId === 4;

    return (
      <div
        key={slotId}
        className={`${posClass} z-20 flex items-center gap-2 transition-opacity ${
          alive ? 'opacity-100' : 'opacity-30 grayscale pointer-events-none'
        }`}
        style={{ touchAction: 'none' }}
      >
        {isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              triggerHop(slotId);
            }}
            style={{
              color: slotId === 4 ? '#422006' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>HOP!</span>
          </button>
        )}

        <div
          onPointerDown={(e) => handleStickDown(slotId, e)}
          onPointerMove={(e) => handleStickMove(slotId, e)}
          onPointerUp={() => handleStickUp(slotId)}
          onPointerCancel={() => handleStickUp(slotId)}
          aria-label={`${slot.label} movement pad`}
          className="relative flex h-[106px] w-[106px] sm:h-[116px] sm:w-[116px] items-center justify-center rounded-full border-3 bg-[#090D16]/80 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md cursor-grab active:cursor-grabbing"
          style={{ borderColor: slot.metallicRim, touchAction: 'none' }}
        >
          <span
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center leading-tight font-display text-xs sm:text-sm font-extrabold transition-transform duration-75`}
            style={{
              color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            <span>{slot.label}</span>
            <span className="text-[10px] font-bold opacity-90">{status?.score ?? 0} pts</span>
          </span>
        </div>

        {!isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              triggerHop(slotId);
            }}
            style={{
              color: slotId === 3 ? '#052E16' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            <span>HOP!</span>
          </button>
        )}
      </div>
    );
  };

  const titleSubtitle = useMemo(
    () =>
      isTeam2v2
        ? '2v2 Blue (P1+P3) vs Red (P2+P4) · Leap gaps & bump rivals off the terrazzo floor!'
        : 'Avoid flashing trap plates · Leap gaps, grab crowns & bump rivals off!',
    [isTeam2v2]
  );

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Oops"
        subtitle={titleSubtitle}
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
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200 animate-pulse'
                  : 'border-rose-500/45 bg-[#141824] text-rose-200'
              }`}
            >
              {isFeverHud ? (
                <Zap className="h-3 w-3 text-amber-300" />
              ) : (
                <Flame className="h-3 w-3 text-rose-400" />
              )}
              {isFeverHud ? `FEVER 2X · ${timeLeft}s` : `${timeLeft}s`}
            </span>
            {hudRunners.map((r) => (
              <div
                key={r.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  !r.alive ? 'opacity-45 line-through' : ''
                }`}
                style={{ borderColor: r.color }}
              >
                <span
                  className={`player-badge-round p${r.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: r.id === 4 ? '#422006' : r.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {r.isAi ? 'AI' : `P${r.id}`}
                </span>
                <span>{r.score}</span>
                {r.streak >= 2 && r.alive && (
                  <span className="text-[10px] text-amber-300">x{r.streak}</span>
                )}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.85)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderCornerControls(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderCornerControls(1, 'absolute bottom-2.5 left-2.5')}
            {renderCornerControls(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderCornerControls(1, 'absolute bottom-2.5 left-2.5')}
            {renderCornerControls(2, 'absolute bottom-2.5 right-2.5')}
            {renderCornerControls(3, 'absolute top-2.5 left-2.5')}
            {renderCornerControls(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Oops"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Oops"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
