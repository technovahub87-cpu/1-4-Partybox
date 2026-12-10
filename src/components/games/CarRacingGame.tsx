import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface Waypoint {
  x: number;
  y: number;
}

interface BoostPad {
  x: number;
  y: number;
  angle: number;
}

interface RaceCar {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  steerVisual: number;
  nitro: number; // 0..1
  boostTimer: number;
  nextWp: number;
  laps: number;
  finishedAt: number | null;
  progress: number;
}

interface DustSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
}

const ARENA_W = 860;
const ARENA_H = 540;
const TRACK_HALF_W = 64;
const TOTAL_LAPS = 3;
const MAX_RACE_TIME = 60;

// Smooth kidney/S-bend circuit centerline
const WAYPOINTS: Waypoint[] = (() => {
  const pts: Waypoint[] = [];
  const count = 32;
  const cx = ARENA_W / 2;
  const cy = ARENA_H / 2;
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2 - Math.PI / 2;
    const rx = 315 + Math.cos(t * 2) * 32;
    const ry = 175 + Math.sin(t * 3) * 18;
    pts.push({
      x: cx + Math.cos(t) * rx,
      y: cy + Math.sin(t) * ry,
    });
  }
  return pts;
})();

const BOOST_PADS: BoostPad[] = [4, 15, 25].map((idx) => {
  const p0 = WAYPOINTS[idx];
  const p1 = WAYPOINTS[(idx + 1) % WAYPOINTS.length];
  return {
    x: p0.x,
    y: p0.y,
    angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
  };
});

function minDistToTrack(x: number, y: number): number {
  let minD = 999999;
  for (let i = 0; i < WAYPOINTS.length; i++) {
    const a = WAYPOINTS[i];
    const b = WAYPOINTS[(i + 1) % WAYPOINTS.length];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / lenSq)) : 0;
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const d = Math.hypot(x - px, y - py);
    if (d < minD) minD = d;
  }
  return minD;
}

export const CarRacingGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState('3');
  const [lapHud, setLapHud] = useState<Array<{ id: 1 | 2 | 3 | 4; lap: number; isAi: boolean; color: string }>>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const touchSteerRef = useRef<Record<number, { left: boolean; right: boolean; boost: boolean }>>({});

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
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Persistent skid-marks canvas
    const skidLayer = document.createElement('canvas');
    skidLayer.width = ARENA_W;
    skidLayer.height = ARENA_H;
    const skCtx = skidLayer.getContext('2d')!;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const startWp = WAYPOINTS[0];
    const nextWp = WAYPOINTS[1];
    const startAngle = Math.atan2(nextWp.y - startWp.y, nextWp.x - startWp.x);
    const perpX = -Math.sin(startAngle);
    const perpY = Math.cos(startAngle);

    const gridOffsets = [
      { back: 12, side: -22 },
      { back: 12, side: 22 },
      { back: 46, side: -22 },
      { back: 46, side: 22 },
    ];

    const cars: RaceCar[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const g = gridOffsets[i];
      cars.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: startWp.x - Math.cos(startAngle) * g.back + perpX * g.side,
        y: startWp.y - Math.sin(startAngle) * g.back + perpY * g.side,
        angle: startAngle,
        speed: 0,
        steerVisual: 0,
        nitro: 1,
        boostTimer: 0,
        nextWp: 1,
        laps: 1,
        finishedAt: null,
        progress: 0,
      });
    }

    setLapHud(cars.map((c) => ({ id: c.id, lap: 1, isAi: c.isAi, color: c.color })));

    const particles: DustSpark[] = [];
    let elapsed = 0;
    let countdown = 2.4;
    let lastCountInt = 3;
    let hudTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const getControl = (slotId: 1 | 2 | 3 | 4) => {
      const keys = keysHeldRef.current;
      const touch = touchSteerRef.current[slotId] ?? { left: false, right: false, boost: false };
      let steer = 0;
      let throttle = 1; // Smooth auto-drive so 2-button mobile corner steering is effortless
      let boost = touch.boost;

      if (touch.left) steer -= 1;
      if (touch.right) steer += 1;

      if (slotId === 1) {
        if (keys.has('a')) steer -= 1;
        if (keys.has('d')) steer += 1;
        if (keys.has('s')) throttle = 0.35;
        if (keys.has('w')) throttle = 1.08;
        if (keys.has(' ')) boost = true;
      } else if (slotId === 2) {
        if (keys.has('arrowleft')) steer -= 1;
        if (keys.has('arrowright')) steer += 1;
        if (keys.has('arrowdown')) throttle = 0.35;
        if (keys.has('arrowup')) throttle = 1.08;
        if (keys.has('enter')) boost = true;
      } else if (slotId === 3) {
        if (keys.has('j')) steer -= 1;
        if (keys.has('l')) steer += 1;
        if (keys.has('k')) throttle = 0.35;
        if (keys.has('i')) throttle = 1.08;
        if (keys.has('u')) boost = true;
      } else if (slotId === 4) {
        if (keys.has('f')) steer -= 1;
        if (keys.has('h')) steer += 1;
        if (keys.has('g')) throttle = 0.35;
        if (keys.has('t')) throttle = 1.08;
        if (keys.has('r')) boost = true;
      }

      return {
        steer: Math.max(-1, Math.min(1, steer)),
        throttle,
        boost,
      };
    };

    const traceCircuitPath = (targetCtx: CanvasRenderingContext2D) => {
      targetCtx.beginPath();
      WAYPOINTS.forEach((pt, idx) => {
        if (idx === 0) targetCtx.moveTo(pt.x, pt.y);
        else targetCtx.lineTo(pt.x, pt.y);
      });
      targetCtx.closePath();
    };

    const drawRaceCar = (c: RaceCar) => {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.scale(1.48, 1.48);

      // Ground Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.roundRect(-18, -11, 38, 26, 6);
      ctx.fill();

      // Rear Tires
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(-14, -14, 10, 5, 2);
      ctx.roundRect(-14, 9, 10, 5, 2);
      ctx.fill();

      // Front Turning Tires
      [
        [8, -12],
        [8, 12],
      ].forEach(([tx, ty]) => {
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(c.steerVisual * 0.42);
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(-5, -2.5, 10, 5, 2);
        ctx.fill();
        ctx.restore();
      });

      // Turbo Exhaust Flame
      if (c.boostTimer > 0) {
        const flameLen = 12 + Math.random() * 10;
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(-19, -5);
        ctx.lineTo(-19 - flameLen, 0);
        ctx.lineTo(-19, 5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(-19, -2.5);
        ctx.lineTo(-19 - flameLen * 0.6, 0);
        ctx.lineTo(-19, 2.5);
        ctx.closePath();
        ctx.fill();
      }

      // Sculpted Aerodynamic Chassis
      const bodyGrad = ctx.createLinearGradient(-18, -10, 18, 10);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, c.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(20, -5);
      ctx.quadraticCurveTo(22, 0, 20, 5);
      ctx.lineTo(6, 10.5);
      ctx.lineTo(-16, 10.5);
      ctx.lineTo(-18, 0);
      ctx.lineTo(-16, -10.5);
      ctx.lineTo(6, -10.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Racing Center Stripe
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(-14, -2, 30, 4);

      // Wrap Windshield Cockpit
      ctx.fillStyle = '#090514';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-3, -6.5, 11, 13, 4);
      ctx.fill();
      ctx.stroke();

      // Rear Spoiler Wing
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-19, -11.5, 5.5, 23, 2);
      ctx.fill();
      ctx.stroke();

      // Headlights
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(17.5, -5.5, 2, 0, Math.PI * 2);
      ctx.arc(17.5, 5.5, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Player Tag
      ctx.save();
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 4;
      ctx.fillText(c.isAi ? 'AI' : `P${c.id}`, c.x, c.y - 26);
      ctx.restore();
    };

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
          setCountdownText('GO!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;

        for (const c of cars) {
          if (c.finishedAt !== null) continue;
          c.boostTimer = Math.max(0, c.boostTimer - dt);

          let steer = 0;
          let throttle = 1;
          let wantsBoost = false;

          if (c.isAi) {
            const target = WAYPOINTS[c.nextWp];
            const desiredAngle = Math.atan2(target.y - c.y, target.x - c.x);
            let diff = desiredAngle - c.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            steer = Math.max(-1, Math.min(1, diff * 2.4));
            if (Math.abs(diff) < 0.2 && c.nitro > 0.7 && Math.random() < dt * 0.7) {
              wantsBoost = true;
            }
          } else {
            const ctrl = getControl(c.id);
            steer = ctrl.steer;
            throttle = ctrl.throttle;
            wantsBoost = ctrl.boost;
          }

          if (wantsBoost && c.nitro > 0.32 && c.boostTimer <= 0) {
            c.nitro = Math.max(0, c.nitro - 0.5);
            c.boostTimer = 0.85;
            soundEngine.playEngineBoost();
          } else if (c.boostTimer <= 0) {
            c.nitro = Math.min(1, c.nitro + dt * 0.18);
          }

          c.steerVisual += (steer - c.steerVisual) * 14 * dt;

          const distTrack = minDistToTrack(c.x, c.y);
          const offTrack = distTrack > TRACK_HALF_W;
          const baseMaxSpeed = offTrack ? 145 : 242;
          const boostAdd = c.boostTimer > 0 ? 115 : 0;
          const targetSpeed = baseMaxSpeed * throttle + boostAdd;

          c.speed += (targetSpeed - c.speed) * 4.5 * dt;
          c.angle += steer * (offTrack ? 2.8 : 3.2) * dt;
          c.x += Math.cos(c.angle) * c.speed * dt;
          c.y += Math.sin(c.angle) * c.speed * dt;

          c.x = Math.max(24, Math.min(ARENA_W - 24, c.x));
          c.y = Math.max(24, Math.min(ARENA_H - 24, c.y));

          // Skid marks during sharp high-speed cornering
          if (Math.abs(steer) > 0.65 && c.speed > 185 && !offTrack) {
            skCtx.fillStyle = 'rgba(9, 5, 20, 0.25)';
            const rx = c.x - Math.cos(c.angle) * 13;
            const ry = c.y - Math.sin(c.angle) * 13;
            const px = -Math.sin(c.angle) * 9;
            const py = Math.cos(c.angle) * 9;
            skCtx.beginPath();
            skCtx.arc(rx + px, ry + py, 2.2, 0, Math.PI * 2);
            skCtx.arc(rx - px, ry - py, 2.2, 0, Math.PI * 2);
            skCtx.fill();
          }

          if (offTrack && Math.random() < 0.45) {
            particles.push({
              x: c.x - Math.cos(c.angle) * 14,
              y: c.y - Math.sin(c.angle) * 14,
              vx: (Math.random() - 0.5) * 45,
              vy: (Math.random() - 0.5) * 45,
              color: '#84CC16',
              size: 3 + Math.random() * 2.5,
              life: 0.3,
            });
          }

          // Neon Boost Pads on Track
          for (const pad of BOOST_PADS) {
            if (Math.hypot(c.x - pad.x, c.y - pad.y) < 30 && c.boostTimer < 0.4) {
              c.boostTimer = 0.9;
              soundEngine.playEngineBoost();
            }
          }

          // Waypoint & Lap Advancement
          const wp = WAYPOINTS[c.nextWp];
          if (Math.hypot(c.x - wp.x, c.y - wp.y) < 82) {
            c.nextWp = (c.nextWp + 1) % WAYPOINTS.length;
            if (c.nextWp === 1) {
              c.laps += 1;
              if (!c.isAi) soundEngine.playLapComplete();
              if (c.laps > TOTAL_LAPS) {
                c.laps = TOTAL_LAPS;
                c.finishedAt = elapsed;
              }
            }
          }
          c.progress = c.laps * WAYPOINTS.length + (c.nextWp === 0 ? WAYPOINTS.length : c.nextWp);
        }

        // Car-to-Car Soft Bump Physics
        for (let i = 0; i < cars.length; i++) {
          for (let j = i + 1; j < cars.length; j++) {
            const a = cars[i];
            const b = cars[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < 26) {
              const nx = dx / dist;
              const ny = dy / dist;
              const push = (26 - dist) * 0.5;
              a.x -= nx * push;
              a.y -= ny * push;
              b.x += nx * push;
              b.y += ny * push;
            }
          }
        }

        hudTimer += dt;
        if (hudTimer >= 0.2) {
          hudTimer = 0;
          setLapHud(cars.map((c) => ({ id: c.id, lap: c.laps, isAi: c.isAi, color: c.color })));
        }

        const firstFinisher = cars.find((c) => c.finishedAt !== null);
        if (firstFinisher || elapsed >= MAX_RACE_TIME) {
          finished = true;
          const sorted = [...cars].sort((a, b) => {
            if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
            if (a.finishedAt !== null) return -1;
            if (b.finishedAt !== null) return 1;
            return b.progress - a.progress;
          });
          const winner = sorted[0];
          const entries = sorted.map((c) => ({
            slotId: c.id,
            name: c.name,
            isAi: c.isAi,
            colorHex: c.color,
            scoreLabel: c.finishedAt !== null ? `${c.finishedAt.toFixed(2)}s` : `Lap ${c.laps}/${TOTAL_LAPS}`,
            numericScore: c.finishedAt !== null ? 10000 - c.finishedAt : c.progress,
            isWinner: c.id === winner.id,
          }));
          const matchResult: MatchResult = {
            headline: `${winner.name} Wins!`,
            subline:
              winner.finishedAt !== null
                ? `Completed 3 laps in ${winner.finishedAt.toFixed(2)} seconds!`
                : 'Race timer expired — lead driver takes the podium.',
            winningHumanIds: !winner.isAi ? [winner.id] : [],
            entries,
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      // Render Track
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#081817',
        mid: '#10232C',
        bottom: '#070410',
        glow: 'rgba(16, 185, 129, 0.14)',
      });

      const turfGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      turfGrad.addColorStop(0, '#0F2E28');
      turfGrad.addColorStop(0.65, '#13212E');
      turfGrad.addColorStop(1, '#080412');
      ctx.fillStyle = turfGrad;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Red & White Apex Kerbs Under Asphalt
      traceCircuitPath(ctx);
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = TRACK_HALF_W * 2 + 18;
      ctx.stroke();

      traceCircuitPath(ctx);
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = TRACK_HALF_W * 2 + 18;
      ctx.setLineDash([22, 22]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Asphalt Road Surface
      traceCircuitPath(ctx);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = TRACK_HALF_W * 2;
      ctx.stroke();

      // Center Dashed Racing Line
      traceCircuitPath(ctx);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 18]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Persistent Tire Skid Marks
      ctx.drawImage(skidLayer, 0, 0);

      // Checkered Start / Finish Line
      ctx.save();
      ctx.translate(startWp.x, startWp.y);
      ctx.rotate(startAngle);
      for (let r = -6; r < 6; r++) {
        for (let col = 0; col < 2; col++) {
          ctx.fillStyle = (r + col) % 2 === 0 ? '#FFFFFF' : '#090514';
          ctx.fillRect(col * 9 - 9, r * 10, 9, 10);
        }
      }
      ctx.restore();

      // Neon Boost Pads
      for (const pad of BOOST_PADS) {
        ctx.save();
        ctx.translate(pad.x, pad.y);
        ctx.rotate(pad.angle);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-22, -16, 44, 32, 6);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        [-8, 6].forEach((cx) => {
          ctx.beginPath();
          ctx.moveTo(cx - 5, -9);
          ctx.lineTo(cx + 5, 0);
          ctx.lineTo(cx - 5, 9);
          ctx.stroke();
        });
        ctx.restore();
      }

      for (const c of cars) drawRaceCar(c);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2.5);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [matchSeed, playerCount, onMatchComplete]);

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

  const setTouchBtn = (slotId: 1 | 2 | 3 | 4, key: 'left' | 'right' | 'boost', val: boolean) => {
    const cur = touchSteerRef.current[slotId] ?? { left: false, right: false, boost: false };
    touchSteerRef.current[slotId] = { ...cur, [key]: val };
  };

  const renderSteerCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    if (playerCount === 1 && slotId > 1) return null;
    if (playerCount > 1 && slotId > playerCount) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const hud = lapHud.find((h) => h.id === slotId);

    return (
      <div
        key={slotId}
        className={`${posClass} z-20 flex items-center gap-1.5 rounded-full border-2 bg-[#090514]/82 p-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md`}
        style={{ borderColor: slot.metallicRim, touchAction: 'none' }}
      >
        <button
          type="button"
          aria-label={`${slot.label} Steer Left`}
          onPointerDown={(e) => {
            e.preventDefault();
            soundEngine.unlockNow();
            setTouchBtn(slotId, 'left', true);
          }}
          onPointerUp={() => setTouchBtn(slotId, 'left', false)}
          onPointerCancel={() => setTouchBtn(slotId, 'left', false)}
          onPointerLeave={() => setTouchBtn(slotId, 'left', false)}
          style={{ touchAction: 'none' }}
          className="flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 border-white/25 bg-white/12 text-white active:scale-95 active:bg-white/25 cursor-pointer"
        >
          <ChevronLeft className="h-7 w-7" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label={`${slot.label} Turbo Boost`}
          onPointerDown={(e) => {
            e.preventDefault();
            soundEngine.unlockNow();
            setTouchBtn(slotId, 'boost', true);
          }}
          onPointerUp={() => setTouchBtn(slotId, 'boost', false)}
          onPointerCancel={() => setTouchBtn(slotId, 'boost', false)}
          onPointerLeave={() => setTouchBtn(slotId, 'boost', false)}
          style={{
            color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
            touchAction: 'none',
          }}
          className={`corner-pad-round p${slotId} flex h-16 w-16 sm:h-[70px] sm:w-[70px] flex-col items-center justify-center font-display text-[11px] font-extrabold active:scale-95 cursor-pointer`}
        >
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>L{hud?.lap ?? 1}/{TOTAL_LAPS}</span>
        </button>

        <button
          type="button"
          aria-label={`${slot.label} Steer Right`}
          onPointerDown={(e) => {
            e.preventDefault();
            soundEngine.unlockNow();
            setTouchBtn(slotId, 'right', true);
          }}
          onPointerUp={() => setTouchBtn(slotId, 'right', false)}
          onPointerCancel={() => setTouchBtn(slotId, 'right', false)}
          onPointerLeave={() => setTouchBtn(slotId, 'right', false)}
          style={{ touchAction: 'none' }}
          className="flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 border-white/25 bg-white/12 text-white active:scale-95 active:bg-white/25 cursor-pointer"
        >
          <ChevronRight className="h-7 w-7" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Car Racing"
        subtitle="Steer Left/Right · Hit Neon Boost Pads · First to 3 Laps wins"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {lapHud.map((h) => {
              const slot = PLAYER_SLOTS.find((s) => s.id === h.id)!;
              return (
                <span
                  key={h.id}
                  className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                  style={{ borderColor: h.color }}
                >
                  <span
                    className={`player-badge-round p${h.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {h.isAi ? 'AI' : `P${h.id}`}
                  </span>
                  <span>L{h.lap}/{TOTAL_LAPS}</span>
                </span>
              );
            })}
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
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderSteerCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : (
          <>
            {renderSteerCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderSteerCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderSteerCorner(3, 'absolute top-2.5 left-2.5')}
            {renderSteerCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Car Racing"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Car Racing"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
