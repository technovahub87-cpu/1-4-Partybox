import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface PaintRollerPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  x: number;
  y: number;
  angle: number;
  rollSpin: number;
  speed: number;
  burstCooldown: number;
  aiTargetX: number;
  aiTargetY: number;
  aiTimer: number;
}

interface PaintDroplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
}

const MATCH_DURATION = 30;
const ROLLER_SPEED = 275;

export const PaintFightGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const [isPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth * 1.05 : false
  );
  const ARENA_W = isPortrait ? 620 : 880;
  const ARENA_H = isPortrait ? 880 : 620;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [countdownText, setCountdownText] = useState('3');
  const [coverage, setCoverage] = useState<Array<{ id: 1 | 2 | 3 | 4; pct: number; isAi: boolean; color: string }>>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const stickVecRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const burstReqRef = useRef<Record<number, boolean>>({});
  const stickStartRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const [stickVisuals, setStickVisuals] = useState<Record<number, { x: number; y: number }>>({});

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
    setTimeLeft(MATCH_DURATION);
    setCountdownText('3');
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const paintLayer = document.createElement('canvas');
    paintLayer.width = ARENA_W;
    paintLayer.height = ARENA_H;
    const pCtx = paintLayer.getContext('2d')!;
    pCtx.fillStyle = '#0F172A';
    pCtx.fillRect(0, 0, ARENA_W, ARENA_H);

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 80;
    sampleCanvas.height = 52;
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })!;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const spawns = [
      { x: 140, y: ARENA_H - 110, angle: -Math.PI / 4 },
      { x: ARENA_W - 140, y: ARENA_H - 110, angle: -Math.PI * 0.75 },
      { x: 140, y: 110, angle: Math.PI / 4 },
      { x: ARENA_W - 140, y: 110, angle: Math.PI * 0.75 },
    ];

    const players: PaintRollerPlayer[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[i];
      players.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        x: sp.x,
        y: sp.y,
        angle: sp.angle,
        rollSpin: 0,
        speed: ROLLER_SPEED,
        burstCooldown: 0,
        aiTargetX: ARENA_W * (0.25 + Math.random() * 0.5),
        aiTargetY: ARENA_H * (0.25 + Math.random() * 0.5),
        aiTimer: 0.5,
      });
    }

    const droplets: PaintDroplet[] = [];
    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let sampleAcc = 0;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const rgbTargets = players.map((p) => {
      const hex = p.color.replace('#', '');
      return {
        id: p.id,
        isAi: p.isAi,
        color: p.color,
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
      };
    });

    const measureCoverage = (): Array<{ id: 1 | 2 | 3 | 4; pct: number; isAi: boolean; color: string }> => {
      sCtx.drawImage(paintLayer, 0, 0, 80, 52);
      const data = sCtx.getImageData(0, 0, 80, 52).data;
      const counts: Record<number, number> = {};
      for (const t of rgbTargets) counts[t.id] = 0;

      const totalPixels = 80 * 52;
      for (let idx = 0; idx < data.length; idx += 4) {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        if (r < 32 && g < 38 && b < 58) continue;

        let bestId = 0;
        let bestDist = 999999;
        for (const t of rgbTargets) {
          const d = (r - t.r) * (r - t.r) + (g - t.g) * (g - t.g) + (b - t.b) * (b - t.b);
          if (d < bestDist) {
            bestDist = d;
            bestId = t.id;
          }
        }
        if (bestDist < 12000) {
          counts[bestId] = (counts[bestId] ?? 0) + 1;
        }
      }

      return rgbTargets.map((t) => ({
        id: t.id,
        pct: Math.round(((counts[t.id] ?? 0) / totalPixels) * 100),
        isAi: t.isAi,
        color: t.color,
      }));
    };

    const stampPaintStroke = (x: number, y: number, angle: number, color: string) => {
      pCtx.save();
      pCtx.translate(x, y);
      pCtx.rotate(angle);
      pCtx.fillStyle = color;
      pCtx.beginPath();
      pCtx.roundRect(-22, -36, 44, 72, 14);
      pCtx.fill();

      // Glossy wet highlight & bristle stipple edge
      pCtx.fillStyle = 'rgba(255,255,255,0.18)';
      pCtx.beginPath();
      pCtx.roundRect(-11, -24, 17, 42, 7);
      pCtx.fill();
      pCtx.restore();

      if (Math.random() < 0.45) {
        const ox = x + (Math.random() - 0.5) * 68;
        const oy = y + (Math.random() - 0.5) * 68;
        pCtx.fillStyle = color;
        pCtx.beginPath();
        pCtx.arc(ox, oy, 3.5 + Math.random() * 5.5, 0, Math.PI * 2);
        pCtx.fill();
      }
    };

    const triggerSplashBurst = (p: PaintRollerPlayer) => {
      if (p.burstCooldown > 0) return;
      p.burstCooldown = 1.8;
      shake = Math.max(shake, 8);
      soundEngine.playSplash();

      pCtx.save();
      pCtx.fillStyle = p.color;
      pCtx.beginPath();
      pCtx.arc(p.x, p.y, 82, 0, Math.PI * 2);
      pCtx.fill();
      for (let i = 0; i < 14; i++) {
        const a = (i * Math.PI * 2) / 14 + Math.random() * 0.35;
        const dist = 62 + Math.random() * 52;
        pCtx.beginPath();
        pCtx.arc(p.x + Math.cos(a) * dist, p.y + Math.sin(a) * dist, 14 + Math.random() * 18, 0, Math.PI * 2);
        pCtx.fill();
      }
      pCtx.strokeStyle = 'rgba(255,255,255,0.28)';
      pCtx.lineWidth = 5;
      pCtx.lineCap = 'round';
      pCtx.beginPath();
      pCtx.arc(p.x - 14, p.y - 14, 36, -2.4, -0.8);
      pCtx.stroke();
      pCtx.restore();

      for (let i = 0; i < 20; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 140 + Math.random() * 250;
        droplets.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          radius: 5 + Math.random() * 6,
          color: p.color,
          life: 0.42,
        });
      }
    };

    const getPlayerMove = (slotId: 1 | 2 | 3 | 4): { dx: number; dy: number; burst: boolean } => {
      const keys = keysHeldRef.current;
      let dx = stickVecRef.current[slotId]?.dx ?? 0;
      let dy = stickVecRef.current[slotId]?.dy ?? 0;
      let burst = Boolean(burstReqRef.current[slotId]);
      burstReqRef.current[slotId] = false;

      if (slotId === 1) {
        if (keys.has('w')) dy -= 1;
        if (keys.has('s')) dy += 1;
        if (keys.has('a')) dx -= 1;
        if (keys.has('d')) dx += 1;
        if (keys.has(' ')) burst = true;
      } else if (slotId === 2) {
        if (keys.has('arrowup')) dy -= 1;
        if (keys.has('arrowdown')) dy += 1;
        if (keys.has('arrowleft')) dx -= 1;
        if (keys.has('arrowright')) dx += 1;
        if (keys.has('enter')) burst = true;
      } else if (slotId === 3) {
        if (keys.has('i')) dy -= 1;
        if (keys.has('k')) dy += 1;
        if (keys.has('j')) dx -= 1;
        if (keys.has('l')) dx += 1;
        if (keys.has('u')) burst = true;
      } else if (slotId === 4) {
        if (keys.has('t')) dy -= 1;
        if (keys.has('g')) dy += 1;
        if (keys.has('f')) dx -= 1;
        if (keys.has('h')) dx += 1;
        if (keys.has('r')) burst = true;
      }

      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      return { dx, dy, burst };
    };

    const drawRoller = (p: PaintRollerPlayer) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.55, 1.55);
      ctx.rotate(p.angle);

      // Ground Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.roundRect(-14, -22, 32, 54, 10);
      ctx.fill();

      // Ergonomic Rubberized Handle with Grip Grooves
      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.roundRect(-24, -4, 16, 8, 3);
      ctx.fill();

      const handleGrad = ctx.createLinearGradient(-44, -8, -44, 8);
      handleGrad.addColorStop(0, '#475569');
      handleGrad.addColorStop(0.5, '#1E293B');
      handleGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = handleGrad;
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-44, -7, 23, 14, 7);
      ctx.fill();
      ctx.stroke();

      // Grip Ridges
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.6;
      [-38, -33, -28].forEach((gx) => {
        ctx.beginPath();
        ctx.moveTo(gx, -4.5);
        ctx.lineTo(gx, 4.5);
        ctx.stroke();
      });

      // Dual-Arm Chrome Yoke Frame
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(-15, -25);
      ctx.lineTo(0, -27);
      ctx.moveTo(-12, 0);
      ctx.lineTo(-15, 25);
      ctx.lineTo(0, 27);
      ctx.stroke();

      // Chrome End-Caps
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-9, -29, 18, 5, 2);
      ctx.roundRect(-9, 24, 18, 5, 2);
      ctx.fill();
      ctx.stroke();

      // Plush 3D Paint Roller Drum
      const drumGrad = ctx.createLinearGradient(-12, -24, 14, 24);
      drumGrad.addColorStop(0, '#FFFFFF');
      drumGrad.addColorStop(0.28, p.color);
      drumGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = drumGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-12, -25, 24, 50, 8);
      ctx.fill();
      ctx.stroke();

      // Rotating Woven Nap / Bristle Texture Bands
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-11, -24, 22, 48, 7);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2.5;
      for (let b = -1; b <= 2; b++) {
        const offset = ((p.rollSpin * 7 + b * 7) % 24) - 12;
        ctx.beginPath();
        ctx.moveTo(offset, -24);
        ctx.lineTo(offset, 24);
        ctx.stroke();
      }
      ctx.restore();

      if (p.burstCooldown <= 0) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 33, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Upright Label
      ctx.save();
      ctx.font = '800 15px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 5;
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, p.x, p.y - 54);
      ctx.restore();
    };

    players.forEach((p) => stampPaintStroke(p.x, p.y, p.angle, p.color));
    setCoverage(measureCoverage());
    soundEngine.playCountdownTick(false);

    const tick = (now: number) => {
      const dt = Math.min(0.035, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (countdown > 0) {
        countdown -= dt;
        const ceil = Math.ceil(countdown);
        if (ceil !== lastCountInt && ceil > 0) {
          lastCountInt = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdown <= 0) {
          setCountdownText('PAINT!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const ceilSec = Math.ceil(remaining);
        if (ceilSec !== lastSecondTick) {
          lastSecondTick = ceilSec;
          setTimeLeft(ceilSec);
          if (ceilSec <= 5 && ceilSec > 0) {
            soundEngine.playCountdownTick(false);
          }
        }

        for (const p of players) {
          p.burstCooldown = Math.max(0, p.burstCooldown - dt);

          if (p.isAi) {
            p.aiTimer -= dt;
            const distTarget = Math.hypot(p.aiTargetX - p.x, p.aiTargetY - p.y);
            if (p.aiTimer <= 0 || distTarget < 35) {
              p.aiTargetX = 65 + Math.random() * (ARENA_W - 130);
              p.aiTargetY = 65 + Math.random() * (ARENA_H - 130);
              p.aiTimer = 0.8 + Math.random() * 1.1;
            }
            const ta = Math.atan2(p.aiTargetY - p.y, p.aiTargetX - p.x);
            p.angle = ta;
            p.x += Math.cos(ta) * p.speed * 0.92 * dt;
            p.y += Math.sin(ta) * p.speed * 0.92 * dt;
            p.rollSpin += dt * 4.5;
            if (p.burstCooldown <= 0 && Math.random() < dt * 0.65) {
              triggerSplashBurst(p);
            }
          } else {
            const { dx, dy, burst } = getPlayerMove(p.id);
            if (Math.hypot(dx, dy) > 0.15) {
              p.angle = Math.atan2(dy, dx);
              p.x += dx * p.speed * dt;
              p.y += dy * p.speed * dt;
              p.rollSpin += dt * 5;
            }
            if (burst) {
              triggerSplashBurst(p);
            }
          }

          p.x = Math.max(36, Math.min(ARENA_W - 36, p.x));
          p.y = Math.max(36, Math.min(ARENA_H - 36, p.y));
          stampPaintStroke(p.x, p.y, p.angle, p.color);
        }

        sampleAcc += dt;
        if (sampleAcc >= 0.2) {
          sampleAcc = 0;
          setCoverage(measureCoverage());
        }

        if (remaining <= 0) {
          finished = true;
          const finalCov = measureCoverage();
          setCoverage(finalCov);
          const maxPct = Math.max(...finalCov.map((c) => c.pct));
          const winners = finalCov.filter((c) => c.pct === maxPct);
          const entries = players.map((p) => {
            const c = finalCov.find((item) => item.id === p.id)!;
            return {
              slotId: p.id,
              name: p.name,
              isAi: p.isAi,
              colorHex: p.color,
              scoreLabel: `${c.pct}% Turf`,
              numericScore: c.pct,
              isWinner: c.pct === maxPct,
            };
          });
          const matchResult: MatchResult = {
            headline:
              winners.length > 1
                ? 'Tie Paint Clash!'
                : `${players.find((p) => p.id === winners[0].id)!.name} Wins!`,
            subline: `Top arena coverage: ${maxPct}% painted.`,
            winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.id),
            entries,
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = droplets.length - 1; i >= 0; i--) {
        const d = droplets[i];
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt;
        if (d.life <= 0) droplets.splice(i, 1);
      }

      shake *= Math.pow(0.02, dt);

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0B1020',
        mid: '#0F172A',
        bottom: '#070A14',
        gridColor: 'rgba(255,255,255,0.04)',
      });
      ctx.save();
      if (shake > 0.3) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      // Subtle bordered canvas perimeter inside full-viewport stage
      ctx.drawImage(paintLayer, 0, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, ARENA_W - 3, ARENA_H - 3);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let gx = 44; gx < ARENA_W; gx += 44) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, ARENA_H);
        ctx.stroke();
      }
      for (let gy = 44; gy < ARENA_H; gy += 44) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(ARENA_W, gy);
        ctx.stroke();
      }

      for (const p of players) drawRoller(p);

      for (const d of droplets) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, d.life * 2.4);
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      void stage;
      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ARENA_H, ARENA_W, matchSeed, playerCount, onMatchComplete]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      keysHeldRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [togglePause]);

  const handleStickDown = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickStartRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleStickMove = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    const start = stickStartRef.current[slotId];
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const maxR = 40;
    const dist = Math.hypot(dx, dy);
    const clamped = dist > maxR ? maxR / dist : 1;
    const vx = (dx * clamped) / maxR;
    const vy = (dy * clamped) / maxR;
    stickVecRef.current[slotId] = { dx: vx, dy: vy };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: vx * 26, y: vy * 26 } }));
  };

  const handleStickUp = (slotId: 1 | 2 | 3 | 4) => {
    stickStartRef.current[slotId] = null;
    stickVecRef.current[slotId] = { dx: 0, dy: 0 };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: 0, y: 0 } }));
  };

  const renderTouchCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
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
              burstReqRef.current[slotId] = true;
            }}
            style={{
              color: slot.id === 4 ? '#422006' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>SPLASH</span>
          </button>
        )}

        <div
          onPointerDown={(e) => handleStickDown(slotId, e)}
          onPointerMove={(e) => handleStickMove(slotId, e)}
          onPointerUp={() => handleStickUp(slotId)}
          onPointerCancel={() => handleStickUp(slotId)}
          aria-label={`${slot.label} steering pad`}
          className="relative flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] items-center justify-center rounded-full border-3 bg-[#090D16]/75 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md cursor-grab active:cursor-grabbing"
          style={{ borderColor: slot.metallicRim, touchAction: 'none' }}
        >
          <span
            className={`corner-pad-round p${slotId} flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center font-display text-xs sm:text-sm font-extrabold transition-transform duration-75`}
            style={{
              color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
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
              burstReqRef.current[slotId] = true;
            }}
            style={{
              color: slot.id === 3 ? '#052E16' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>SPLASH</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Paint Fight"
        subtitle="Drag pad or steer keys · Tap Splash for paint burst"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex items-center gap-3">
            <span
              className={`rounded-full bg-[#141824] px-3 py-0.5 font-mono text-sm sm:text-base font-extrabold tabular-nums shadow-xs ${
                timeLeft <= 5 ? 'text-rose-400 animate-pulse' : 'text-amber-300'
              }`}
            >
              {timeLeft}s
            </span>
          </div>
        }
      />

      <div className="flex w-full items-center justify-center gap-3 border-b border-white/10 bg-[#0B101D] px-3 py-1.5">
        <div className="flex h-3 max-w-md flex-1 overflow-hidden rounded-full border border-white/15 bg-slate-900 shadow-inner">
          {coverage.map((c) => (
            <div
              key={c.id}
              style={{
                width: `${Math.max(c.pct, 1)}%`,
                backgroundColor: c.color,
              }}
              className="h-full transition-[width] duration-200"
            />
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
          {coverage.map((c) => {
            const slot = PLAYER_SLOTS.find((s) => s.id === c.id)!;
            return (
              <span key={c.id} className="inline-flex items-center gap-1 font-extrabold text-white">
                <span
                  className={`player-badge-round p${c.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {c.isAi ? 'AI' : `P${c.id}`}
                </span>
                <span>{c.pct}%</span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderTouchCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : (
          <>
            {renderTouchCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderTouchCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderTouchCorner(3, 'absolute top-2.5 left-2.5')}
            {renderTouchCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Paint Fight"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Paint Fight"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
