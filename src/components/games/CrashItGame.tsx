import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Zap } from 'lucide-react';
import { PLAYER_SLOTS, PlayerCount } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

const ARENA_W = 860;
const ARENA_H = 560;
const CENTER_X = ARENA_W / 2;
const CENTER_Y = ARENA_H / 2;
const BOWL_RX = 375;
const BOWL_RY = 235;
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
  aiTurnBias: number;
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

function buildPods(playerCount: PlayerCount): BumperPod[] {
  const total = playerCount === 1 ? 2 : playerCount;
  const spawns = [
    { x: CENTER_X - 180, y: CENTER_Y + 95, angle: -0.45 },
    { x: CENTER_X + 180, y: CENTER_Y + 95, angle: -Math.PI + 0.45 },
    { x: CENTER_X - 180, y: CENTER_Y - 95, angle: 0.45 },
    { x: CENTER_X + 180, y: CENTER_Y - 95, angle: Math.PI - 0.45 },
  ];

  return Array.from({ length: total }, (_, idx) => {
    const id = (idx + 1) as 1 | 2 | 3 | 4;
    const slot = PLAYER_SLOTS.find((s) => s.id === id)!;
    const isAi = playerCount === 1 && id === 2;
    const sp = spawns[idx];
    return {
      id,
      name: isAi ? 'AI Bot' : slot.label,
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
      aiTurnBias: 0,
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const podsRef = useRef<BumperPod[]>(buildPods(playerCount));
  const pillarsRef = useRef<ArenaPillar[]>([
    { x: CENTER_X - 115, y: CENTER_Y, r: 28, pulse: 0 },
    { x: CENTER_X + 115, y: CENTER_Y, r: 28, pulse: 0 },
  ]);
  const batteriesRef = useRef<NitroBattery[]>([]);
  const skidsRef = useRef<SkidMark[]>([]);
  const sparksRef = useRef<CrashSpark[]>([]);
  const keysRef = useRef<Set<string>>(new Set());
  const stickVecRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const stickOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const [stickVisuals, setStickVisuals] = useState<Record<number, { x: number; y: number }>>({});

  const phaseRef = useRef<'countdown' | 'playing' | 'ended'>('countdown');
  const countdownTimerRef = useRef<number>(2.4);
  const matchTimerRef = useRef<number>(MATCH_DURATION);
  const batterySpawnRef = useRef<number>(1.5);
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
      const a = Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 240;
      sparksRef.current.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
        size: 2.5 + Math.random() * 3.5,
      });
    }
  }, []);

  const triggerNitroRam = useCallback(
    (slotId: 1 | 2 | 3 | 4) => {
      if (phaseRef.current !== 'playing' || isPausedRef.current) return;
      const pod = podsRef.current.find((p) => p.id === slotId);
      if (!pod || pod.boostCooldown > 0) return;

      pod.boostTime = 0.42;
      pod.boostCooldown = 1.15;
      pod.vx += Math.cos(pod.angle) * 340;
      pod.vy += Math.sin(pod.angle) * 340;
      soundEngine.playEngineBoost();
      spawnSparks(
        pod.x - Math.cos(pod.angle) * 20,
        pod.y - Math.sin(pod.angle) * 20,
        '#FB923C',
        10
      );
    },
    [spawnSparks]
  );

  const finishMatch = useCallback(() => {
    if (phaseRef.current === 'ended') return;
    phaseRef.current = 'ended';
    soundEngine.playVictory();

    const sorted = [...podsRef.current].sort((a, b) => b.score - a.score);
    const topScore = sorted[0]?.score ?? 0;

    const entries = podsRef.current.map((p) => ({
      slotId: p.id,
      name: p.name,
      isAi: p.isAi,
      colorHex: p.color,
      scoreLabel: `${p.score} pts · ${p.kos} KOs`,
      numericScore: p.score,
      isWinner: p.score === topScore,
    }));

    const winners = entries.filter((e) => e.isWinner);
    const finalResult: MatchResult = {
      headline:
        winners.length > 1
          ? 'Tie Demolition Derby!'
          : `${winners[0]?.name ?? 'Player 1'} Rules the Pit!`,
      subline: `Highest bumper smash score after ${MATCH_DURATION}s`,
      winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.slotId),
      entries,
    };

    setResult(finalResult);
    onMatchComplete(finalResult);
  }, [onMatchComplete]);

  const handleRestart = useCallback(() => {
    soundEngine.playStartGame();
    podsRef.current = buildPods(playerCount);
    batteriesRef.current = [];
    skidsRef.current = [];
    sparksRef.current = [];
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
      const dt = Math.min(0.05, (now - last) / 1000);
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

          // Spawn nitro batteries
          batterySpawnRef.current -= dt;
          if (batterySpawnRef.current <= 0 && batteriesRef.current.length < 3) {
            batterySpawnRef.current = 2.6;
            const ang = Math.random() * Math.PI * 2;
            const rad = 0.35 + Math.random() * 0.45;
            batteriesRef.current.push({
              id: nextBatteryIdRef.current++,
              x: CENTER_X + Math.cos(ang) * BOWL_RX * rad,
              y: CENTER_Y + Math.sin(ang) * BOWL_RY * rad,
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
              // Chase nearest rival pod or battery
              let targetX = CENTER_X;
              let targetY = CENTER_Y;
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
              if (dist < 135 && pod.boostCooldown <= 0) {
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

            const driveForce = pod.boostTime > 0 ? 1120 : 840;
            pod.vx += ix * driveForce * dt;
            pod.vy += iy * driveForce * dt;
            pod.vx *= Math.pow(0.03, dt);
            pod.vy *= Math.pow(0.03, dt);

            pod.x += pod.vx * dt;
            pod.y += pod.vy * dt;

            const spd = Math.hypot(pod.vx, pod.vy);
            if (spd > 18) {
              const targetAng = Math.atan2(pod.vy, pod.vx);
              let diff = targetAng - pod.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              pod.angle += diff * Math.min(1, dt * 11);
            }

            if (pod.boostTime > 0 && spd > 120) {
              skidsRef.current.push({
                x1: prevX,
                y1: prevY,
                x2: pod.x,
                y2: pod.y,
                life: 0.75,
                color: pod.color,
              });
            }

            // Battery pickup
            for (let i = batteriesRef.current.length - 1; i >= 0; i--) {
              const b = batteriesRef.current[i];
              if (Math.hypot(pod.x - b.x, pod.y - b.y) < 34) {
                batteriesRef.current.splice(i, 1);
                pod.boostCooldown = 0;
                pod.shields = Math.min(pod.maxShields, pod.shields + 1);
                pod.score += 1;
                soundEngine.playPowerUp();
                spawnSparks(b.x, b.y, '#38BDF8', 12);
              }
            }

            // Elliptical Arena Wall Bounce
            const ex = (pod.x - CENTER_X) / (BOWL_RX - 24);
            const ey = (pod.y - CENTER_Y) / (BOWL_RY - 24);
            const eDist = Math.hypot(ex, ey);
            if (eDist > 1) {
              const nx = ex / eDist;
              const ny = ey / eDist;
              pod.x = CENTER_X + nx * (BOWL_RX - 24);
              pod.y = CENTER_Y + ny * (BOWL_RY - 24);
              const dot = pod.vx * nx + pod.vy * ny;
              if (dot > 0) {
                pod.vx -= 1.65 * dot * nx;
                pod.vy -= 1.65 * dot * ny;
                soundEngine.playPuckHit(0.7);
              }
            }

            // Spring Pillar Bounce
            for (const pil of pillarsRef.current) {
              const dx = pod.x - pil.x;
              const dy = pod.y - pil.y;
              const dist = Math.hypot(dx, dy);
              const minD = pil.r + 22;
              if (dist > 0.1 && dist < minD) {
                const nx = dx / dist;
                const ny = dy / dist;
                pod.x = pil.x + nx * minD;
                pod.y = pil.y + ny * minD;
                pod.vx = nx * 360;
                pod.vy = ny * 360;
                pil.pulse = 1;
                shakeRef.current = Math.max(shakeRef.current, 6);
                soundEngine.playBumperSmash(false);
                spawnSparks(pil.x + nx * pil.r, pil.y + ny * pil.r, '#FACC15', 10);
              }
            }
          }

          // Pod-to-Pod Demolition Clashes
          for (let i = 0; i < podsRef.current.length; i++) {
            for (let j = i + 1; j < podsRef.current.length; j++) {
              const a = podsRef.current[i];
              const b = podsRef.current[j];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              const minD = 46;
              if (dist > 0.1 && dist < minD) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = (minD - dist) * 0.5;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;

                const aSpeed = Math.hypot(a.vx, a.vy) + (a.boostTime > 0 ? 180 : 0);
                const bSpeed = Math.hypot(b.vx, b.vy) + (b.boostTime > 0 ? 180 : 0);
                const impact = Math.max(250, (aSpeed + bSpeed) * 0.55);

                a.vx = -nx * impact;
                a.vy = -ny * impact;
                b.vx = nx * impact;
                b.vy = ny * impact;

                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                shakeRef.current = Math.max(shakeRef.current, 10);
                soundEngine.playBumperSmash(a.boostTime > 0 || b.boostTime > 0);
                spawnSparks(mx, my, '#FEF08A', 16);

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
                    spawnSparks(b.x, b.y, b.color, 24);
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
                    spawnSparks(a.x, a.y, a.color, 24);
                  }
                }
              }
            }
          }

          if (matchTimerRef.current <= 0) {
            finishMatch();
          }
        }

        // Update skids & sparks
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
        shakeRef.current = Math.max(0, shakeRef.current - dt * 28);
      }

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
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

        // Industrial Charcoal Outer Pit across full visible stage
        ctx.fillStyle = '#181412';
        ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

        // Beveled Hazard Rail
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(CENTER_X, CENTER_Y, BOWL_RX + 14, BOWL_RY + 14, 0, 0, Math.PI * 2);
        const railGrad = ctx.createLinearGradient(0, 0, ARENA_W, ARENA_H);
        railGrad.addColorStop(0, '#F97316');
        railGrad.addColorStop(0.5, '#FACC15');
        railGrad.addColorStop(1, '#EA580C');
        ctx.fillStyle = railGrad;
        ctx.fill();

        // Steel Asphalt Bowl Floor
        ctx.beginPath();
        ctx.ellipse(CENTER_X, CENTER_Y, BOWL_RX, BOWL_RY, 0, 0, Math.PI * 2);
        const floorGrad = ctx.createRadialGradient(
          CENTER_X,
          CENTER_Y - 40,
          40,
          CENTER_X,
          CENTER_Y,
          BOWL_RX
        );
        floorGrad.addColorStop(0, '#3B3634');
        floorGrad.addColorStop(0.65, '#272322');
        floorGrad.addColorStop(1, '#161312');
        ctx.fillStyle = floorGrad;
        ctx.fill();
        ctx.clip();

        // Asphalt surface diamond grid & center smash ring
        ctx.strokeStyle = 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1.5;
        for (let gx = 40; gx < ARENA_W; gx += 44) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, ARENA_H);
          ctx.stroke();
        }
        for (let gy = 40; gy < ARENA_H; gy += 44) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(ARENA_W, gy);
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(251,146,60,0.35)';
        ctx.lineWidth = 4;
        ctx.setLineDash([16, 12]);
        ctx.beginPath();
        ctx.ellipse(CENTER_X, CENTER_Y, 175, 110, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Skid trails
        for (const sk of skidsRef.current) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, sk.life * 0.65);
          ctx.strokeStyle = sk.color;
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sk.x1, sk.y1);
          ctx.lineTo(sk.x2, sk.y2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        // Draw Spring Arena Pillars
        for (const pil of pillarsRef.current) {
          const r = pil.r + pil.pulse * 6;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.arc(pil.x + 3, pil.y + 5, r + 4, 0, Math.PI * 2);
          ctx.fill();

          const pg = ctx.createRadialGradient(pil.x - 7, pil.y - 7, 4, pil.x, pil.y, r);
          pg.addColorStop(0, '#FEF08A');
          pg.addColorStop(0.55, '#F97316');
          pg.addColorStop(1, '#7C2D12');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(pil.x, pil.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.fillStyle = '#1E293B';
          ctx.beginPath();
          ctx.arc(pil.x, pil.y, r * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Draw Nitro Batteries
        for (const bat of batteriesRef.current) {
          const by = bat.y + Math.sin(bat.bob) * 4;
          ctx.save();
          ctx.fillStyle = 'rgba(56,189,248,0.28)';
          ctx.beginPath();
          ctx.arc(bat.x, by, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0EA5E9';
          ctx.strokeStyle = '#E0F2FE';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(bat.x - 9, by - 11, 18, 22, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.moveTo(bat.x + 1, by - 7);
          ctx.lineTo(bat.x - 4, by + 1);
          ctx.lineTo(bat.x + 1, by + 1);
          ctx.lineTo(bat.x - 1, by + 7);
          ctx.lineTo(bat.x + 4, by - 1);
          ctx.lineTo(bat.x - 1, by - 1);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Draw Detailed Shaded Bumper Pods
        for (const pod of podsRef.current) {
          ctx.save();
          if (pod.invulnTime > 0 && Math.floor(now / 70) % 2 === 0) {
            ctx.globalAlpha = 0.55;
          }

          ctx.translate(pod.x, pod.y);
          ctx.scale(1.32, 1.32);

          // Ground drop shadow
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.ellipse(3, 7, 26, 22, 0, 0, Math.PI * 2);
          ctx.fill();

          // Shield Arc Segments
          for (let s = 0; s < pod.maxShields; s++) {
            const start = -Math.PI * 0.5 + s * ((Math.PI * 2) / 3) + 0.14;
            const end = start + (Math.PI * 2) / 3 - 0.28;
            ctx.strokeStyle = s < pod.shields ? '#38BDF8' : 'rgba(255,255,255,0.12)';
            ctx.lineWidth = 3.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(0, 0, 29, start, end);
            ctx.stroke();
          }

          ctx.rotate(pod.angle);

          // Nitro exhaust flames
          if (pod.boostTime > 0) {
            const fl = 14 + Math.random() * 12;
            ctx.fillStyle = '#FB923C';
            ctx.beginPath();
            ctx.moveTo(-20, -8);
            ctx.lineTo(-20 - fl, -5);
            ctx.lineTo(-20, -2);
            ctx.moveTo(-20, 2);
            ctx.lineTo(-20 - fl, 5);
            ctx.lineTo(-20, 8);
            ctx.fill();
          }

          // Heavy rubber bumper ring
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.roundRect(-24, -20, 48, 40, 18);
          ctx.fill();
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 2;
          ctx.stroke();

          // Metallic player-colored chassis shell
          const bodyG = ctx.createLinearGradient(-18, -16, 18, 16);
          bodyG.addColorStop(0, '#FFFFFF');
          bodyG.addColorStop(0.28, pod.color);
          bodyG.addColorStop(1, '#0F172A');
          ctx.fillStyle = bodyG;
          ctx.beginPath();
          ctx.roundRect(-19, -15, 38, 30, 13);
          ctx.fill();

          // Racing hood stripes & twin headlights
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.fillRect(4, -4, 13, 3);
          ctx.fillRect(4, 1, 13, 3);
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.arc(19, -8, 3.2, 0, Math.PI * 2);
          ctx.arc(19, 8, 3.2, 0, Math.PI * 2);
          ctx.fill();

          // Cockpit & Roll-cage
          ctx.fillStyle = '#1E293B';
          ctx.beginPath();
          ctx.roundRect(-8, -9, 14, 18, 6);
          ctx.fill();
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.restore();

          // Crisp Floating Label
          ctx.save();
          ctx.fillStyle = 'rgba(15,23,42,0.88)';
          ctx.beginPath();
          ctx.roundRect(pod.x - 16, pod.y - 52, 32, 16, 7);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 10px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pod.isAi ? 'AI' : `P${pod.id}`, pod.x, pod.y - 44);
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
  }, [finishMatch, spawnSparks, syncHud, triggerNitroRam]);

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
            className={`corner-pad-round p${slotId} flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center font-display text-xs sm:text-sm font-extrabold transition-transform duration-75`}
            style={{
              color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            {slot.label}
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
        subtitle="Hit Nitro RAM to shatter rival shields (+2 hit / +4 KO) · Grab Blue Batteries!"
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
