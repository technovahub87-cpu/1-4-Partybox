import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, ShieldAlert } from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

const ARENA_W = 860;
const ARENA_H = 560;
const GRID_COLS = 6;
const GRID_ROWS = 5;
const TILE_W = 94;
const TILE_H = 74;
const BOARD_X = (ARENA_W - GRID_COLS * TILE_W) / 2;
const BOARD_Y = (ARENA_H - GRID_ROWS * TILE_H) / 2 + 8;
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
  z: number; // hop height
  vz: number;
  facing: number;
  stride: number;
  dashCooldown: number;
  alive: boolean;
  fallAnim: number;
  score: number;
  crowns: number;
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
    { c: 4, r: 3 },
    { c: 1, r: 1 },
    { c: 4, r: 1 },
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
      name: isAi ? 'AI Bot' : slot.label,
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runnersRef = useRef<Runner[]>(buildRunners(playerCount));
  const tilesRef = useRef<FloorTile[]>(buildGrid());
  const coinsRef = useRef<CrownCoin[]>([]);
  const sparksRef = useRef<Spark[]>([]);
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

  const [isPaused, setIsPaused] = useState(false);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION);
  const [hudRunners, setHudRunners] = useState<Array<{ id: 1 | 2 | 3 | 4; isAi: boolean; color: string; alive: boolean; score: number }>>([]);
  const [result, setResult] = useState<MatchResult | null>(null);

  const syncHud = useCallback(() => {
    setHudRunners(
      runnersRef.current.map((r) => ({
        id: r.id,
        isAi: r.isAi,
        color: r.color,
        alive: r.alive,
        score: Math.round(r.score),
      }))
    );
  }, []);

  const spawnSparks = useCallback((x: number, y: number, color: string, count = 12) => {
    for (let i = 0; i < count; i++) {
      if (sparksRef.current.length >= 90) sparksRef.current.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 190;
      sparksRef.current.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color,
        size: 3 + Math.random() * 3.5,
      });
    }
  }, []);

  const triggerHop = useCallback(
    (slotId: 1 | 2 | 3 | 4) => {
      if (phaseRef.current !== 'playing' || isPausedRef.current) return;
      const runner = runnersRef.current.find((r) => r.id === slotId);
      if (!runner || !runner.alive || runner.dashCooldown > 0) return;

      runner.vz = 260;
      runner.z = Math.max(runner.z, 2);
      runner.dashCooldown = 0.85;
      const dashSpeed = 240;
      runner.vx += Math.cos(runner.facing) * dashSpeed;
      runner.vy += Math.sin(runner.facing) * dashSpeed;
      soundEngine.playDash();
      spawnSparks(runner.x, runner.y, runner.color, 10);

      // Push nearby runners gently
      for (const other of runnersRef.current) {
        if (other.id === runner.id || !other.alive) continue;
        const dx = other.x - runner.x;
        const dy = other.y - runner.y;
        const d = Math.hypot(dx, dy);
        if (d > 1 && d < 62) {
          const nx = dx / d;
          const ny = dy / d;
          other.vx += nx * 270;
          other.vy += ny * 270;
          runner.score += 1;
          shakeRef.current = Math.max(shakeRef.current, 6);
          soundEngine.playClash(0.9);
          spawnSparks((runner.x + other.x) / 2, (runner.y + other.y) / 2, '#FDE047', 12);
        }
      }
    },
    [spawnSparks]
  );

  const finishMatch = useCallback(() => {
    if (phaseRef.current === 'ended') return;
    phaseRef.current = 'ended';
    soundEngine.playVictory();

    const sorted = [...runnersRef.current].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.score - a.score;
    });
    const top = sorted[0];
    const entries = runnersRef.current.map((r) => ({
      slotId: r.id,
      name: r.name,
      isAi: r.isAi,
      colorHex: r.color,
      scoreLabel: r.alive ? `${Math.round(r.score)} pts · Safe` : `${Math.round(r.score)} pts`,
      numericScore: Math.round(r.score) + (r.alive ? 100 : 0),
      isWinner: r.id === top.id,
    }));

    const winningHumanIds = entries
      .filter((e) => e.isWinner && !e.isAi)
      .map((e) => e.slotId);

    const finalResult: MatchResult = {
      headline: `${top.name} Survives the Traps!`,
      subline: `${top.crowns} golden crowns grabbed · ${Math.round(top.score)} total points`,
      winningHumanIds,
      entries,
    };

    setResult(finalResult);
    onMatchComplete(finalResult);
  }, [onMatchComplete]);

  const handleRestart = useCallback(() => {
    soundEngine.playStartGame();
    runnersRef.current = buildRunners(playerCount);
    tilesRef.current = buildGrid();
    coinsRef.current = [];
    sparksRef.current = [];
    phaseRef.current = 'countdown';
    countdownTimerRef.current = 2.4;
    matchTimerRef.current = MATCH_DURATION;
    waveTimerRef.current = 1.6;
    coinTimerRef.current = 1.1;
    shakeRef.current = 0;
    isPausedRef.current = false;
    setIsPaused(false);
    setCountdownText('3');
    setTimeLeft(MATCH_DURATION);
    setResult(null);
    syncHud();
  }, [playerCount, syncHud]);

  const togglePause = useCallback(() => {
    if (phaseRef.current === 'ended') return;
    isPausedRef.current = !isPausedRef.current;
    setIsPaused(isPausedRef.current);
  }, []);

  const resumeMatch = useCallback(() => {
    isPausedRef.current = false;
    setIsPaused(false);
  }, []);

  useEffect(() => {
    handleRestart();
  }, [handleRestart]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
          hudTick += dt;
          if (hudTick >= 0.15) {
            hudTick = 0;
            setTimeLeft(Math.ceil(matchTimerRef.current));
            syncHud();
          }

          // Spawn floor trap waves
          waveTimerRef.current -= dt;
          if (waveTimerRef.current <= 0) {
            const elapsed = MATCH_DURATION - matchTimerRef.current;
            waveTimerRef.current = Math.max(0.75, 1.85 - elapsed * 0.022);
            const solidTiles = tilesRef.current.filter((t) => t.state === 'solid');
            const trapCount = Math.min(solidTiles.length - 4, 2 + Math.floor(elapsed / 12));
            if (trapCount > 0) {
              soundEngine.playHazardWarn();
              for (let i = 0; i < trapCount; i++) {
                const pick = solidTiles[Math.floor(Math.random() * solidTiles.length)];
                if (pick && pick.state === 'solid') {
                  pick.state = 'warn';
                  pick.timer = 1.05;
                  pick.maxTimer = 1.05;
                }
              }
            }
          }

          // Spawn golden crowns
          coinTimerRef.current -= dt;
          if (coinTimerRef.current <= 0 && coinsRef.current.length < 3) {
            coinTimerRef.current = 2.4;
            const solidTiles = tilesRef.current.filter((t) => t.state === 'solid');
            if (solidTiles.length > 0) {
              const t = solidTiles[Math.floor(Math.random() * solidTiles.length)];
              coinsRef.current.push({
                id: nextCoinIdRef.current++,
                x: t.x + TILE_W / 2,
                y: t.y + TILE_H / 2,
                bob: Math.random() * Math.PI * 2,
                ttl: 9,
              });
            }
          }

          // Update floor tiles
          for (const tile of tilesRef.current) {
            if (tile.state === 'warn') {
              tile.timer -= dt;
              if (tile.timer <= 0) {
                tile.state = 'gone';
                tile.timer = 2.6;
                tile.maxTimer = 2.6;
                tile.dropOffset = 0;
                soundEngine.playTileCrack();
                spawnSparks(tile.x + TILE_W / 2, tile.y + TILE_H / 2, '#F59E0B', 8);
              }
            } else if (tile.state === 'cracking') {
              tile.timer -= dt;
              if (tile.timer <= 0) {
                tile.state = 'gone';
                tile.timer = 2.6;
                tile.maxTimer = 2.6;
                tile.dropOffset = 0;
                soundEngine.playTileCrack();
              }
            } else if (tile.state === 'gone') {
              tile.dropOffset = Math.min(44, tile.dropOffset + dt * 130);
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
            coin.bob += dt * 4;
            coin.ttl -= dt;
            if (coin.ttl <= 0) coinsRef.current.splice(i, 1);
          }

          // Update runners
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

            r.score += dt * 1.4;
            if (r.dashCooldown > 0) r.dashCooldown = Math.max(0, r.dashCooldown - dt);

            // Hop physics
            if (r.z > 0 || r.vz > 0) {
              r.z += r.vz * dt;
              r.vz -= 780 * dt;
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
                r.aiThinkTimer = 0.25;
                // Prefer nearby crown on solid tile, otherwise safest center solid tile
                const safeTiles = tilesRef.current.filter((t) => t.state === 'solid');
                let bestX = ARENA_W / 2;
                let bestY = ARENA_H / 2;
                let bestWeight = -999;

                for (const st of safeTiles) {
                  const tx = st.x + TILE_W / 2;
                  const ty = st.y + TILE_H / 2;
                  const centerDist = Math.hypot(tx - ARENA_W / 2, ty - ARENA_H / 2);
                  let weight = 120 - centerDist * 0.3;
                  for (const coin of coinsRef.current) {
                    if (Math.hypot(coin.x - tx, coin.y - ty) < 42) weight += 120;
                  }
                  if (weight > bestWeight) {
                    bestWeight = weight;
                    bestX = tx;
                    bestY = ty;
                  }
                }
                r.aiTargetX = bestX;
                r.aiTargetY = bestY;
                if (currentTile && currentTile.state === 'warn' && r.dashCooldown <= 0) {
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

            const accel = 980;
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

            // Crown pickup
            for (let i = coinsRef.current.length - 1; i >= 0; i--) {
              const c = coinsRef.current[i];
              if (Math.hypot(r.x - c.x, r.y - c.y) < 30) {
                coinsRef.current.splice(i, 1);
                r.score += 5;
                r.crowns += 1;
                soundEngine.playOrbEat('gold');
                spawnSparks(c.x, c.y, '#FACC15', 14);
              }
            }

            // Floor check when grounded
            const under = getTileAt(r.x, r.y);
            if (r.z <= 2) {
              if (!under || under.state === 'gone') {
                r.alive = false;
                shakeRef.current = 12;
                soundEngine.playEliminate();
                spawnSparks(r.x, r.y, r.color, 20);
              } else if (under.state === 'solid') {
                // Stepping starts subtle cracking pressure if lingered too long
                under.state = 'cracking';
                under.timer = 1.65;
                under.maxTimer = 1.65;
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
              const minDist = 34;
              if (dist > 0.1 && dist < minDist) {
                const nx = dx / dist;
                const ny = dy / dist;
                const push = (minDist - dist) * 0.5;
                a.x -= nx * push;
                a.y -= ny * push;
                b.x += nx * push;
                b.y += ny * push;
                a.vx -= nx * 130;
                a.vy -= ny * 130;
                b.vx += nx * 130;
                b.vy += ny * 130;
              }
            }
          }

          const aliveCount = runnersRef.current.filter((r) => r.alive).length;
          if (aliveCount <= 1 || matchTimerRef.current <= 0) {
            finishMatch();
          }
        }

        // Update sparks
        for (let i = sparksRef.current.length - 1; i >= 0; i--) {
          const sp = sparksRef.current[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vx *= 0.94;
          sp.vy *= 0.94;
          sp.life -= dt;
          if (sp.life <= 0) sparksRef.current.splice(i, 1);
        }
        shakeRef.current = Math.max(0, shakeRef.current - dt * 28);
      }

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
          top: '#0F2744',
          mid: '#1D4168',
          bottom: '#312142',
          glow: 'rgba(250, 204, 21, 0.12)',
        });
        ctx.save();
        if (shakeRef.current > 0.2) {
          ctx.translate(
            (Math.random() - 0.5) * shakeRef.current,
            (Math.random() - 0.5) * shakeRef.current
          );
        }

        // Sunlit canyon sky backdrop across full visible stage
        const skyGrad = ctx.createLinearGradient(0, stage.visibleTop, 0, stage.visibleBottom);
        skyGrad.addColorStop(0, '#0F2744');
        skyGrad.addColorStop(0.55, '#1D4168');
        skyGrad.addColorStop(1, '#312142');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

        // Soft volumetric cloud rings below arena
        ctx.fillStyle = 'rgba(255, 226, 178, 0.08)';
        for (let i = -1; i < 8; i++) {
          ctx.beginPath();
          ctx.ellipse(
            110 + i * 140,
            stage.visibleBottom - 36 + Math.sin(now * 0.001 + i) * 8,
            125,
            36,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }

        // Draw 3D-extruded Terrazzo Floor Tiles
        for (const tile of tilesRef.current) {
          if (tile.state === 'gone' && tile.dropOffset >= 42) {
            // Subtle dashed empty abyss outline
            ctx.save();
            ctx.strokeStyle = 'rgba(255,255,255,0.12)';
            ctx.setLineDash([5, 5]);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(tile.x + 4, tile.y + 4, TILE_W - 8, TILE_H - 8, 10);
            ctx.stroke();
            ctx.restore();
            continue;
          }

          const jitterX =
            tile.state === 'warn' ? Math.sin(now * 0.045 + tile.col) * 2.5 : 0;
          const tx = tile.x + 3 + jitterX;
          const ty = tile.y + 3 + tile.dropOffset;
          const w = TILE_W - 6;
          const h = TILE_H - 6;
          const alpha = tile.state === 'gone' ? Math.max(0, 1 - tile.dropOffset / 42) : 1;

          ctx.save();
          ctx.globalAlpha = alpha;

          // 3D Stone Extrusion Skirt
          ctx.fillStyle =
            tile.state === 'warn'
              ? '#7F1D1D'
              : tile.state === 'cracking'
                ? '#78350F'
                : '#334155';
          ctx.beginPath();
          ctx.roundRect(tx, ty + 6, w, h, 12);
          ctx.fill();

          // Top Marble / Terrazzo Face
          const tileGrad = ctx.createLinearGradient(tx, ty, tx + w, ty + h);
          if (tile.state === 'warn') {
            const flash = Math.sin(now * 0.025) > 0;
            tileGrad.addColorStop(0, flash ? '#FCA5A5' : '#EF4444');
            tileGrad.addColorStop(1, '#B91C1C');
          } else if (tile.state === 'cracking') {
            tileGrad.addColorStop(0, '#FDE68A');
            tileGrad.addColorStop(1, '#D97706');
          } else {
            const checker = (tile.row + tile.col) % 2 === 0;
            tileGrad.addColorStop(0, checker ? '#FAF5EC' : '#EFE7D6');
            tileGrad.addColorStop(1, checker ? '#DDD3C0' : '#CFC3AD');
          }
          ctx.fillStyle = tileGrad;
          ctx.beginPath();
          ctx.roundRect(tx, ty, w, h, 12);
          ctx.fill();

          // Brass bevel highlight
          ctx.strokeStyle =
            tile.state === 'warn'
              ? '#FEE2E2'
              : tile.state === 'cracking'
                ? '#FEF3C7'
                : 'rgba(255,255,255,0.65)';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Cracks or Warning Exclamation
          if (tile.state === 'cracking' || tile.state === 'warn') {
            ctx.strokeStyle = tile.state === 'warn' ? '#7F1D1D' : '#78350F';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(tx + w * 0.25, ty + h * 0.25);
            ctx.lineTo(tx + w * 0.52, ty + h * 0.5);
            ctx.lineTo(tx + w * 0.38, ty + h * 0.78);
            ctx.moveTo(tx + w * 0.52, ty + h * 0.5);
            ctx.lineTo(tx + w * 0.8, ty + h * 0.65);
            ctx.stroke();
          }

          if (tile.state === 'warn') {
            ctx.fillStyle = '#FFFFFF';
            ctx.font = '900 22px system-ui';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('!', tx + w / 2, ty + h / 2);
          }

          ctx.restore();
        }

        // Draw Golden Crown Coins
        for (const coin of coinsRef.current) {
          const cy = coin.y - 6 + Math.sin(coin.bob) * 4;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.beginPath();
          ctx.ellipse(coin.x, coin.y + 10, 12, 5, 0, 0, Math.PI * 2);
          ctx.fill();

          const g = ctx.createRadialGradient(coin.x - 4, cy - 4, 2, coin.x, cy, 15);
          g.addColorStop(0, '#FEF08A');
          g.addColorStop(0.55, '#FACC15');
          g.addColorStop(1, '#B45309');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(coin.x, cy, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Crown silhouette inside coin
          ctx.fillStyle = '#78350F';
          ctx.beginPath();
          ctx.moveTo(coin.x - 7, cy + 5);
          ctx.lineTo(coin.x - 8, cy - 3);
          ctx.lineTo(coin.x - 3, cy + 1);
          ctx.lineTo(coin.x, cy - 6);
          ctx.lineTo(coin.x + 3, cy + 1);
          ctx.lineTo(coin.x + 8, cy - 3);
          ctx.lineTo(coin.x + 7, cy + 5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Draw Detailed Shaded Explorer Runners (sorted by Y for depth)
        const sortedRunners = [...runnersRef.current].sort((a, b) => a.y - b.y);
        for (const r of sortedRunners) {
          if (!r.alive && r.fallAnim >= 1) continue;
          ctx.save();
          const scale = (r.alive ? 1 + r.z * 0.003 : Math.max(0.15, 1 - r.fallAnim * 0.85)) * 1.42;
          const drawY = r.y - r.z + (r.alive ? 0 : r.fallAnim * 90);
          ctx.globalAlpha = r.alive ? 1 : 1 - r.fallAnim;

          // Ground drop shadow
          if (r.alive) {
            ctx.fillStyle = 'rgba(0,0,0,0.34)';
            ctx.beginPath();
            ctx.ellipse(
              r.x,
              r.y + 13,
              Math.max(8, 17 - r.z * 0.14),
              Math.max(4, 7 - r.z * 0.06),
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
          ctx.beginPath();
          ctx.moveTo(0, -2);
          ctx.quadraticCurveTo(
            Math.cos(capeAngle + 0.35) * 20,
            Math.sin(capeAngle + 0.35) * 20,
            Math.cos(capeAngle) * 24,
            Math.sin(capeAngle) * 24 + 6
          );
          ctx.quadraticCurveTo(
            Math.cos(capeAngle - 0.35) * 20,
            Math.sin(capeAngle - 0.35) * 20,
            0,
            4
          );
          ctx.fill();

          // Articulated animated boots
          const stepSwing = Math.sin(r.stride) * 5;
          ctx.fillStyle = '#1E293B';
          ctx.beginPath();
          ctx.ellipse(-6, 11 + stepSwing * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
          ctx.ellipse(6, 11 - stepSwing * 0.5, 5, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();

          // Shaded torso / shoulder armor
          const bodyGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, 16);
          bodyGrad.addColorStop(0, '#FFFFFF');
          bodyGrad.addColorStop(0.35, r.color);
          bodyGrad.addColorStop(1, '#0F172A');
          ctx.fillStyle = bodyGrad;
          ctx.beginPath();
          ctx.ellipse(0, 1, 14, 11, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 1.8;
          ctx.stroke();

          // Explorer Helmet & Glossy Visor
          const headGrad = ctx.createRadialGradient(-3, -13, 2, 0, -10, 11);
          headGrad.addColorStop(0, '#FFFFFF');
          headGrad.addColorStop(0.45, r.color);
          headGrad.addColorStop(1, '#1E293B');
          ctx.fillStyle = headGrad;
          ctx.beginPath();
          ctx.arc(0, -10, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          const vx = Math.cos(r.facing) * 4;
          const vy = Math.sin(r.facing) * 2.5 - 10;
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.ellipse(vx, vy, 5.5, 3.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#7DD3FC';
          ctx.beginPath();
          ctx.ellipse(vx - 1.5, vy - 0.8, 2.2, 1, 0, 0, Math.PI * 2);
          ctx.fill();

          // Player badge tag
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          ctx.roundRect(-14, -32, 28, 13, 6);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 9px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(r.isAi ? 'AI' : `P${r.id}`, 0, -25.5);

          ctx.restore();
        }

        // Particles
        for (const sp of sparksRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.restore();
        endFullStage(ctx);
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [finishMatch, spawnSparks, syncHud, triggerHop]);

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
          className="relative flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] items-center justify-center rounded-full border-3 bg-[#090D16]/75 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md cursor-grab active:cursor-grabbing"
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
    () => 'Avoid flashing trap plates · Leap gaps & bump rivals off the terrazzo floor!',
    []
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
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-rose-200 shadow-xs">
              <Flame className="h-3 w-3 text-rose-400" />
              {timeLeft}s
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
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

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
