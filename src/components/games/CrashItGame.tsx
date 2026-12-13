import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Zap } from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

const MATCH_DURATION = 45;

interface BumperPod {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  shields: number;
  maxShields: number;
  boostTime: number;
  boostCooldown: number;
  invulnTime: number;
  score: number;
  kos: number;
}

interface ArenaPillar {
  x: number;
  y: number;
  r: number;
  pulse: number;
}

interface NitroBattery {
  id: number;
  x: number;
  y: number;
  bob: number;
}

interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  color: string;
}

interface CrashSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface ShockRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
}

function getArenaDims(canvas: HTMLCanvasElement | null) {
  const w = canvas?.clientWidth || window.innerWidth || 940;
  const h = canvas?.clientHeight || window.innerHeight || 600;
  const isPortrait = h > w * 1.04;
  const arenaW = isPortrait ? 640 : 940;
  const arenaH = isPortrait ? 860 : 600;
  const cx = arenaW / 2;
  const cy = arenaH / 2;
  const bowlRx = isPortrait ? 285 : 412;
  const bowlRy = isPortrait ? 316 : 254;
  return { isPortrait, arenaW, arenaH, cx, cy, bowlRx, bowlRy };
}

function buildPods(playerCount: PlayerCount, dims: ReturnType<typeof getArenaDims>): BumperPod[] {
  const total = playerCount === 1 ? 2 : playerCount;
  const dx = dims.bowlRx * 0.46;
  const dy = dims.bowlRy * 0.42;

  const spawnsBySlot: Record<1 | 2 | 3 | 4, { x: number; y: number; angle: number }> = {
    1: { x: dims.cx - dx, y: dims.cy + dy, angle: -0.5 },
    2:
      playerCount === 2
        ? { x: dims.cx + dx, y: dims.cy - dy, angle: Math.PI - 0.5 }
        : { x: dims.cx + dx, y: dims.cy + dy, angle: -Math.PI + 0.5 },
    3: { x: dims.cx - dx, y: dims.cy - dy, angle: 0.5 },
    4: { x: dims.cx + dx, y: dims.cy - dy, angle: Math.PI - 0.5 },
  };

  return Array.from({ length: total }, (_, idx) => {
    const id = (idx + 1) as 1 | 2 | 3 | 4;
    const slot = PLAYER_SLOTS.find((s) => s.id === id)!;
    const isAi = playerCount === 1 && id === 2;
    const sp = spawnsBySlot[id];
    return {
      id,
      name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
      isAi,
      color: slot.hex,
      x: sp.x,
      y: sp.y,
      vx: 0,
      vy: 0,
      angle: sp.angle,
      shields: 3,
      maxShields: 3,
      boostTime: 0,
      boostCooldown: 0,
      invulnTime: 0,
      score: 0,
      kos: 0,
    };
  });
}

export const CrashItGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const initDims = getArenaDims(null);
  const podsRef = useRef<BumperPod[]>(buildPods(playerCount, initDims));
  const pillarsRef = useRef<ArenaPillar[]>([
    { x: initDims.cx - 125, y: initDims.cy, r: 30, pulse: 0 },
    { x: initDims.cx + 125, y: initDims.cy, r: 30, pulse: 0 },
  ]);
  const batteriesRef = useRef<NitroBattery[]>([]);
  const skidsRef = useRef<SkidMark[]>([]);
  const sparksRef = useRef<CrashSpark[]>([]);
  const shockRingsRef = useRef<ShockRing[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const stickVecRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const stickOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const [stickVisuals, setStickVisuals] = useState<Record<number, { x: number; y: number }>>({});

  const phaseRef = useRef<'countdown' | 'playing' | 'ended'>('countdown');
  const countdownTimerRef = useRef<number>(2.4);
  const matchTimerRef = useRef<number>(MATCH_DURATION);
  const batterySpawnRef = useRef<number>(1.4);
  const nextBatteryIdRef = useRef<number>(1);
  const shakeRef = useRef<number>(0);
  const isPausedRef = useRef<boolean>(false);

  const [isPaused, setIsPaused] = useState(false);
  const [countdownText, setCountdownText] = useState('3');
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [hudPods, setHudPods] = useState<
    Array<{ id: 1 | 2 | 3 | 4; isAi: boolean; color: string; score: number; shields: number }>
  >([]);
  const [result, setResult] = useState<MatchResult | null>(null);

  const syncHud = useCallback(() => {
    setHudPods(
      podsRef.current.map((p) => ({
        id: p.id,
        isAi: p.isAi,
        color: p.color,
        score: p.score,
        shields: p.shields,
      }))
    );
  }, []);

  const spawnSparks = useCallback((x: number, y: number, color: string, count = 14) => {
    for (let i = 0; i < count; i++) {
      if (sparksRef.current.length >= 90) sparksRef.current.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = 95 + Math.random() * 250;
      sparksRef.current.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
        size: 3 + Math.random() * 4,
      });
    }
  }, []);

  const spawnShockRing = useCallback((x: number, y: number, maxR: number, color: string) => {
    if (shockRingsRef.current.length >= 16) shockRingsRef.current.shift();
    shockRingsRef.current.push({ x, y, r: 12, maxR, color, life: 0.28 });
  }, []);

  const triggerNitroRam = useCallback(
    (slotId: 1 | 2 | 3 | 4) => {
      if (phaseRef.current !== 'playing' || isPausedRef.current) return;
      const pod = podsRef.current.find((p) => p.id === slotId);
      if (!pod || pod.boostCooldown > 0) return;

      pod.boostTime = 0.44;
      pod.boostCooldown = 1.1;
      pod.vx += Math.cos(pod.angle) * 360;
      pod.vy += Math.sin(pod.angle) * 360;
      soundEngine.playEngineBoost();
      spawnSparks(
        pod.x - Math.cos(pod.angle) * 22,
        pod.y - Math.sin(pod.angle) * 22,
        '#FB923C',
        12
      );
      spawnShockRing(pod.x, pod.y, 64, pod.color);
    },
    [spawnShockRing, spawnSparks]
  );

  const finishMatch = useCallback(() => {
    if (phaseRef.current === 'ended') return;
    phaseRef.current = 'ended';
    soundEngine.playVictory();

    const sorted = [...podsRef.current].sort((a, b) => b.score - a.score);
    const topScore = sorted[0]?.score ?? 0;

    let headline =
      podsRef.current.filter((p) => p.score === topScore).length > 1
        ? 'Tie Demolition Derby!'
        : `${sorted[0]?.name ?? 'Player 1'} Rules the Pit!`;
    let winningHumanIds = podsRef.current
      .filter((p) => p.score === topScore && !p.isAi)
      .map((p) => p.id);
    let isTeamWinner = (p: BumperPod) => p.score === topScore;

    if (selectedMode === '2v2') {
      const teamA = podsRef.current
        .filter((p) => p.id === 1 || p.id === 3)
        .reduce((sum, p) => sum + p.score, 0);
      const teamB = podsRef.current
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
        headline = `2v2 Crash Draw (${teamA}-${teamB})!`;
        winningHumanIds = [1, 2, 3, 4];
        isTeamWinner = () => true;
      }
    }

    const entries = podsRef.current.map((p) => ({
      slotId: p.id,
      name:
        selectedMode === '2v2'
          ? `${p.name} · Team ${p.id === 1 || p.id === 3 ? 'A' : 'B'}`
          : p.name,
      isAi: p.isAi,
      colorHex: p.color,
      scoreLabel: `${p.score} pts · ${p.kos} KOs`,
      numericScore: p.score,
      isWinner: isTeamWinner(p),
    }));

    const finalResult: MatchResult = {
      headline,
      subline: `Highest bumper smash score after ${MATCH_DURATION}s`,
      winningHumanIds,
      entries,
    };

    setResult(finalResult);
    onMatchComplete(finalResult);
  }, [onMatchComplete, selectedMode]);

  const handleRestart = useCallback(() => {
    soundEngine.playStartGame();
    const dims = getArenaDims(canvasRef.current);
    podsRef.current = buildPods(playerCount, dims);
    pillarsRef.current = dims.isPortrait
      ? [
          { x: dims.cx, y: dims.cy - 115, r: 30, pulse: 0 },
          { x: dims.cx, y: dims.cy + 115, r: 30, pulse: 0 },
        ]
      : [
          { x: dims.cx - 135, y: dims.cy, r: 30, pulse: 0 },
          { x: dims.cx + 135, y: dims.cy, r: 30, pulse: 0 },
        ];
    batteriesRef.current = [];
    skidsRef.current = [];
    sparksRef.current = [];
    shockRingsRef.current = [];
    phaseRef.current = 'countdown';
    countdownTimerRef.current = 2.4;
    matchTimerRef.current = MATCH_DURATION;
    batterySpawnRef.current = 1.3;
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
          triggerNitroRam(1);
        } else if (k === 'enter') {
          triggerNitroRam(2);
        } else if (k === 'u') {
          triggerNitroRam(3);
        } else if (k === 'r') {
          triggerNitroRam(4);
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
  }, [togglePause, triggerNitroRam]);

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let prevCd = '3';
    let hudTick = 0;

    const step = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const dims = getArenaDims(canvasRef.current);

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
                  : 'CRASH!';
          if (label !== prevCd) {
            prevCd = label;
            setCountdownText(label);
            soundEngine.playCountdownTick(label === 'CRASH!');
          }
          if (countdownTimerRef.current <= 0) {
            phaseRef.current = 'playing';
            setCountdownText('');
          }
        } else if (phaseRef.current === 'playing') {
          matchTimerRef.current = Math.max(0, matchTimerRef.current - dt);
          hudTick += dt;
          if (hudTick >= 0.14) {
            hudTick = 0;
            setTimeLeft(Math.ceil(matchTimerRef.current));
            syncHud();
          }

          batterySpawnRef.current -= dt;
          if (batterySpawnRef.current <= 0 && batteriesRef.current.length < 3) {
            batterySpawnRef.current = 2.4;
            const ang = Math.random() * Math.PI * 2;
            const rad = 0.34 + Math.random() * 0.45;
            batteriesRef.current.push({
              id: nextBatteryIdRef.current++,
              x: dims.cx + Math.cos(ang) * dims.bowlRx * rad,
              y: dims.cy + Math.sin(ang) * dims.bowlRy * rad,
              bob: Math.random() * Math.PI * 2,
            });
          }

          for (const b of batteriesRef.current) b.bob += dt * 4;
          for (const pil of pillarsRef.current) pil.pulse = Math.max(0, pil.pulse - dt * 3);

          const keyBindings: Record<1 | 2 | 3 | 4, [string, string, string, string]> = {
            1: ['w', 's', 'a', 'd'],
            2: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'],
            3: ['i', 'k', 'j', 'l'],
            4: ['t', 'g', 'f', 'h'],
          };

          for (const pod of podsRef.current) {
            const prevX = pod.x;
            const prevY = pod.y;
            if (pod.boostTime > 0) pod.boostTime = Math.max(0, pod.boostTime - dt);
            if (pod.boostCooldown > 0) pod.boostCooldown = Math.max(0, pod.boostCooldown - dt);
            if (pod.invulnTime > 0) pod.invulnTime = Math.max(0, pod.invulnTime - dt);

            let ix = 0;
            let iy = 0;

            if (pod.isAi) {
              let targetX = dims.cx;
              let targetY = dims.cy;
              let bestDist = Infinity;
              for (const other of podsRef.current) {
                if (other.id === pod.id) continue;
                const d = Math.hypot(other.x - pod.x, other.y - pod.y);
                if (d < bestDist) {
                  bestDist = d;
                  targetX = other.x;
                  targetY = other.y;
                }
              }
              const dx = targetX - pod.x;
              const dy = targetY - pod.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 1) {
                ix = dx / dist;
                iy = dy / dist;
              }
              if (dist < 145 && pod.boostCooldown <= 0) {
                triggerNitroRam(pod.id);
              }
            } else {
              const [up, down, left, right] = keyBindings[pod.id];
              if (keysRef.current.has(left)) ix -= 1;
              if (keysRef.current.has(right)) ix += 1;
              if (keysRef.current.has(up)) iy -= 1;
              if (keysRef.current.has(down)) iy += 1;

              const stick = stickVecRef.current[pod.id];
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

            const driveForce = pod.boostTime > 0 ? 1160 : 860;
            pod.vx += ix * driveForce * dt;
            pod.vy += iy * driveForce * dt;
            pod.vx *= Math.pow(0.03, dt);
            pod.vy *= Math.pow(0.03, dt);

            pod.x += pod.vx * dt;
            pod.y += pod.vy * dt;

            const spd = Math.hypot(pod.vx, pod.vy);
            if (spd > 18) {
              const targetAng = Math.atan2(pod.vy, pod.vx);
              const rawDiff = targetAng - pod.angle;
              const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
              pod.angle += diff * Math.min(1, dt * 11);
            }

            if (pod.boostTime > 0 && spd > 120) {
              if (skidsRef.current.length >= 80) skidsRef.current.shift();
              skidsRef.current.push({
                x1: prevX,
                y1: prevY,
                x2: pod.x,
                y2: pod.y,
                life: 0.75,
                color: pod.color,
              });
            }

            for (let i = batteriesRef.current.length - 1; i >= 0; i--) {
              const b = batteriesRef.current[i];
              if (Math.hypot(pod.x - b.x, pod.y - b.y) < 38) {
                batteriesRef.current.splice(i, 1);
                pod.boostCooldown = 0;
                pod.shields = Math.min(pod.maxShields, pod.shields + 1);
                pod.score += 1;
                soundEngine.playPowerUp();
                spawnSparks(b.x, b.y, '#38BDF8', 14);
                spawnShockRing(b.x, b.y, 48, '#38BDF8');
              }
            }

            const ex = (pod.x - dims.cx) / (dims.bowlRx - 28);
            const ey = (pod.y - dims.cy) / (dims.bowlRy - 28);
            const eDist = Math.hypot(ex, ey);
            if (eDist > 1) {
              const nx = ex / eDist;
              const ny = ey / eDist;
              pod.x = dims.cx + nx * (dims.bowlRx - 28);
              pod.y = dims.cy + ny * (dims.bowlRy - 28);
              const dot = pod.vx * nx + pod.vy * ny;
              if (dot > 0) {
                pod.vx -= 1.65 * dot * nx;
                pod.vy -= 1.65 * dot * ny;
                soundEngine.playPuckHit(0.7);
              }
            }

            for (const pil of pillarsRef.current) {
              const dx = pod.x - pil.x;
              const dy = pod.y - pil.y;
              const dist = Math.hypot(dx, dy);
              const minD = pil.r + 25;
              if (dist > 0.1 && dist < minD) {
                const nx = dx / dist;
                const ny = dy / dist;
                pod.x = pil.x + nx * minD;
                pod.y = pil.y + ny * minD;
                pod.vx = nx * 380;
                pod.vy = ny * 380;
                pil.pulse = 1;
                shakeRef.current = Math.max(shakeRef.current, 6);
                soundEngine.playBumperSmash(false);
                spawnSparks(pil.x + nx * pil.r, pil.y + ny * pil.r, '#FACC15', 10);
                spawnShockRing(pil.x, pil.y, 72, '#FACC15');
              }
            }
          }

          for (let i = 0; i < podsRef.current.length; i++) {
            for (let j = i + 1; j < podsRef.current.length; j++) {
              const a = podsRef.current[i];
              const b = podsRef.current[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              const minD = 52;
              if (dist > 0.1 && dist < minD) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = (minD - dist) * 0.5;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;

                const aSpeed = Math.hypot(a.vx, a.vy) + (a.boostTime > 0 ? 195 : 0);
                const bSpeed = Math.hypot(b.vx, b.vy) + (b.boostTime > 0 ? 195 : 0);
                const impact = Math.max(270, (aSpeed + bSpeed) * 0.58);

                a.vx = -nx * impact;
                a.vy = -ny * impact;
                b.vx = nx * impact;
                b.vy = ny * impact;

                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                shakeRef.current = Math.max(shakeRef.current, 11);
                soundEngine.playBumperSmash(a.boostTime > 0 || b.boostTime > 0);
                spawnSparks(mx, my, '#FEF08A', 18);
                spawnShockRing(mx, my, 82, '#FACC15');

                if (aSpeed > bSpeed + 35 && b.invulnTime <= 0) {
                  b.shields -= 1;
                  b.invulnTime = 0.55;
                  a.score += 2;
                  if (b.shields <= 0) {
                    a.score += 4;
                    a.kos += 1;
                    b.shields = b.maxShields;
                    b.invulnTime = 1.4;
                    soundEngine.playEliminate();
                    spawnSparks(b.x, b.y, b.color, 26);
                    spawnShockRing(b.x, b.y, 110, b.color);
                  }
                } else if (bSpeed > aSpeed + 35 && a.invulnTime <= 0) {
                  a.shields -= 1;
                  a.invulnTime = 0.55;
                  b.score += 2;
                  if (a.shields <= 0) {
                    b.score += 4;
                    b.kos += 1;
                    a.shields = a.maxShields;
                    a.invulnTime = 1.4;
                    soundEngine.playEliminate();
                    spawnSparks(a.x, a.y, a.color, 26);
                    spawnShockRing(a.x, a.y, 110, a.color);
                  }
                }
              }
            }
          }

          if (matchTimerRef.current <= 0) {
            finishMatch();
          }
        }

        for (let i = skidsRef.current.length - 1; i >= 0; i--) {
          skidsRef.current[i].life -= dt;
          if (skidsRef.current[i].life <= 0) skidsRef.current.splice(i, 1);
        }
        for (let i = sparksRef.current.length - 1; i >= 0; i--) {
          const sp = sparksRef.current[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vx *= 0.92;
          sp.vy *= 0.92;
          sp.life -= dt;
          if (sp.life <= 0) sparksRef.current.splice(i, 1);
        }
        for (let i = shockRingsRef.current.length - 1; i >= 0; i--) {
          const sr = shockRingsRef.current[i];
          sr.r += (sr.maxR - sr.r) * 12 * dt;
          sr.life -= dt;
          if (sr.life <= 0) shockRingsRef.current.splice(i, 1);
        }
        shakeRef.current = Math.max(0, shakeRef.current - dt * 28);
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const stage = beginFullStage(ctx, canvas, dims.arenaW, dims.arenaH, {
          top: '#181412',
          mid: '#141110',
          bottom: '#0C0A09',
          glow: 'rgba(249, 115, 22, 0.14)',
        });
        ctx.save();
        if (shakeRef.current > 0.2) {
          ctx.translate(
            (Math.random() - 0.5) * shakeRef.current,
            (Math.random() - 0.5) * shakeRef.current
          );
        }

        ctx.fillStyle = '#161210';
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, stage.visibleTop);
        ctx.lineTo(stage.visibleRight, stage.visibleTop);
        ctx.lineTo(stage.visibleRight, stage.visibleBottom);
        ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
        ctx.closePath();
        ctx.fill();

        // Beveled Hazard Rail
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(dims.cx, dims.cy, dims.bowlRx + 16, dims.bowlRy + 16, 0, 0, Math.PI * 2);
        const railGrad = ctx.createLinearGradient(0, 0, dims.arenaW, dims.arenaH);
        railGrad.addColorStop(0, '#F97316');
        railGrad.addColorStop(0.5, '#FACC15');
        railGrad.addColorStop(1, '#EA580C');
        ctx.fillStyle = railGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.fill();
        ctx.stroke();

        // Steel Asphalt Bowl Floor
        ctx.beginPath();
        ctx.ellipse(dims.cx, dims.cy, dims.bowlRx, dims.bowlRy, 0, 0, Math.PI * 2);
        const floorGrad = ctx.createRadialGradient(
          dims.cx,
          dims.cy - 40,
          40,
          dims.cx,
          dims.cy,
          Math.max(dims.bowlRx, dims.bowlRy)
        );
        floorGrad.addColorStop(0, '#413B38');
        floorGrad.addColorStop(0.65, '#292423');
        floorGrad.addColorStop(1, '#141110');
        ctx.fillStyle = floorGrad;
        ctx.fill();
        ctx.clip();

        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1.5;
        for (let gx = 40; gx < dims.arenaW; gx += 46) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, dims.arenaH);
          ctx.stroke();
        }
        for (let gy = 40; gy < dims.arenaH; gy += 46) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(dims.arenaW, gy);
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(251,146,60,0.38)';
        ctx.lineWidth = 4;
        ctx.setLineDash([16, 12]);
        ctx.beginPath();
        ctx.ellipse(dims.cx, dims.cy, dims.bowlRx * 0.46, dims.bowlRy * 0.46, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        for (const sk of skidsRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, sk.life * 0.65);
          ctx.strokeStyle = sk.color;
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sk.x1, sk.y1);
          ctx.lineTo(sk.x2, sk.y2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        // Spring Arena Pillars
        for (const pil of pillarsRef.current) {
          const r = pil.r + pil.pulse * 7;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.48)';
          ctx.beginPath();
          ctx.arc(pil.x + 3, pil.y + 6, r + 4, 0, Math.PI * 2);
          ctx.fill();

          const pg = ctx.createRadialGradient(pil.x - 7, pil.y - 7, 4, pil.x, pil.y, r);
          pg.addColorStop(0, '#FEF08A');
          pg.addColorStop(0.55, '#F97316');
          pg.addColorStop(1, '#7C2D12');
          ctx.fillStyle = pg;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(pil.x, pil.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#1E293B';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pil.x, pil.y, r * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Sculpted Hexagonal Energy Cells (no roundRect!)
        for (const bat of batteriesRef.current) {
          const by = bat.y + Math.sin(bat.bob) * 4.5;
          ctx.save();
          ctx.translate(bat.x, by);
          ctx.fillStyle = 'rgba(56,189,248,0.28)';
          ctx.beginPath();
          ctx.arc(0, 0, 21, 0, Math.PI * 2);
          ctx.fill();

          const cellG = ctx.createRadialGradient(-3, -4, 2, 0, 0, 15);
          cellG.addColorStop(0, '#E0F2FE');
          cellG.addColorStop(0.55, '#0EA5E9');
          cellG.addColorStop(1, '#0369A1');
          ctx.fillStyle = cellG;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(0, -14);
          ctx.lineTo(12, -6);
          ctx.lineTo(12, 6);
          ctx.lineTo(0, 14);
          ctx.lineTo(-12, 6);
          ctx.lineTo(-12, -6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.moveTo(1.5, -8);
          ctx.lineTo(-5, 1);
          ctx.lineTo(1, 1);
          ctx.lineTo(-1.5, 8);
          ctx.lineTo(5, -1);
          ctx.lineTo(-1, -1);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Shockwave Collision Rings
        for (const sr of shockRingsRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, sr.life * 3.2);
          ctx.strokeStyle = sr.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(sr.x, sr.y, sr.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Detailed Sculpted Contoured Bumper Pods (NO plain rectangles!)
        for (const pod of podsRef.current) {
          ctx.save();
          if (pod.invulnTime > 0 && Math.floor(now / 70) % 2 === 0) {
            ctx.globalAlpha = 0.55;
          }

          ctx.translate(pod.x, pod.y);
          ctx.scale(1.78, 1.78);

          // Ground drop shadow
          ctx.fillStyle = 'rgba(0,0,0,0.48)';
          ctx.beginPath();
          ctx.ellipse(3, 7, 27, 22, 0, 0, Math.PI * 2);
          ctx.fill();

          // Shield Arc Segments
          for (let s = 0; s < pod.maxShields; s++) {
            const start = -Math.PI * 0.5 + s * ((Math.PI * 2) / 3) + 0.14;
            const end = start + (Math.PI * 2) / 3 - 0.28;
            ctx.strokeStyle = s < pod.shields ? '#38BDF8' : 'rgba(255,255,255,0.14)';
            ctx.lineWidth = 3.6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, 30, start, end);
            ctx.stroke();
          }

          ctx.rotate(pod.angle);

          // Nitro exhaust twin flames
          if (pod.boostTime > 0) {
            const fl = 16 + Math.random() * 14;
            ctx.fillStyle = '#FB923C';
            ctx.beginPath();
            ctx.moveTo(-22, -9);
            ctx.lineTo(-22 - fl, -5);
            ctx.lineTo(-22, -2);
            ctx.moveTo(-22, 2);
            ctx.lineTo(-22 - fl, 5);
            ctx.lineTo(-22, 9);
            ctx.fill();
          }

          // Heavy sculpted outer rubber bumper shell (oval curve)
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, 25, 20.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, 22.8, 18.2, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Front armored ram plow arc
          ctx.fillStyle = pod.boostTime > 0 ? '#FACC15' : '#E2E8F0';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(2, 0, 23, -0.78, 0.78);
          ctx.lineTo(15, 11);
          ctx.arc(0, 0, 17, 0.65, -0.65, true);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Metallic player-colored contoured fuselage
          const bodyG = ctx.createLinearGradient(-18, -16, 18, 16);
          bodyG.addColorStop(0, '#FFFFFF');
          bodyG.addColorStop(0.32, pod.color);
          bodyG.addColorStop(1, '#0F172A');
          ctx.fillStyle = bodyG;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(19, 0);
          ctx.bezierCurveTo(17, -15, -12, -16, -20, -9);
          ctx.quadraticCurveTo(-23, 0, -20, 9);
          ctx.bezierCurveTo(-12, 16, 17, 15, 19, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Swept racing stripes & twin headlights
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(4, -3);
          ctx.lineTo(15, -2.5);
          ctx.moveTo(4, 3);
          ctx.lineTo(15, 2.5);
          ctx.stroke();

          ctx.fillStyle = '#FEF08A';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(17, -7, 3.2, 0, Math.PI * 2);
          ctx.arc(17, 7, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Curved cockpit canopy dome
          ctx.fillStyle = '#1E293B';
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(-2, 0, 8.5, 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.restore();

          // Floating Pill-less Badge
          ctx.save();
          ctx.font = '900 13px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 4.5;
          const tag = pod.isAi ? 'AI' : `P${pod.id}`;
          ctx.strokeText(tag, pod.x, pod.y - 52);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(tag, pod.x, pod.y - 52);
          ctx.restore();
        }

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
  }, [finishMatch, spawnShockRing, spawnSparks, syncHud, triggerNitroRam]);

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
    const hud = hudPods.find((p) => p.id === slotId);
    const offset = stickVisuals[slotId] ?? { x: 0, y: 0 };
    const isRight = slotId === 2 || slotId === 4;

    return (
      <div
        key={slotId}
        className={`${posClass} z-20 flex items-center gap-2`}
        style={{ touchAction: 'none' }}
      >
        {isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              triggerNitroRam(slotId);
            }}
            style={{
              color: slotId === 4 ? '#422006' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            <span>RAM!</span>
          </button>
        )}

        <div
          onPointerDown={(e) => handleStickDown(slotId, e)}
          onPointerMove={(e) => handleStickMove(slotId, e)}
          onPointerUp={() => handleStickUp(slotId)}
          onPointerCancel={() => handleStickUp(slotId)}
          aria-label={`${slot.label} bumper car stick`}
          className="relative flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] items-center justify-center rounded-full border-3 bg-[#090D16]/75 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md cursor-grab active:cursor-grabbing"
          style={{ borderColor: slot.metallicRim, touchAction: 'none' }}
        >
          <span
            className={`corner-pad-round p${slotId} flex flex-col h-12 w-12 sm:h-14 sm:w-14 items-center justify-center font-display leading-none font-extrabold transition-transform duration-75`}
            style={{
              color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            <span className="text-xs sm:text-sm">{slot.label}</span>
            <span className="mt-0.5 text-[9px] font-mono opacity-90">{hud?.score ?? 0}pt</span>
          </span>
        </div>

        {!isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              triggerNitroRam(slotId);
            }}
            style={{
              color: slotId === 3 ? '#052E16' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            <span>RAM!</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Crash It"
        subtitle="Hit Nitro RAM to shatter rival shields (+2 hit / +4 KO) · Grab Blue Cells!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-orange-200 shadow-xs">
              <Flame className="h-3 w-3 text-orange-400" />
              {timeLeft}s
            </span>
            {hudPods.map((p) => (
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

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-orange-300 drop-shadow-[0_6px_28px_rgba(249,115,22,0.85)]">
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
          gameTitle="Crash It"
          onResume={() => {
            isPausedRef.current = false;
            setIsPaused(false);
          }}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Crash It"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
