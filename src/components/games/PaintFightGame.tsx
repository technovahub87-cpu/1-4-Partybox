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
  darkColor: string;
  glow: string;
  x: number;
  y: number;
  angle: number;
  rollSpin: number;
  speed: number;
  turboTimer: number;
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

interface SplashWave {
  x: number;
  y: number;
  color: string;
  life: number;
  maxR: number;
}

interface PaintBombPickup {
  x: number;
  y: number;
  pulse: number;
}

const MATCH_DURATION = 30;
const ROLLER_SPEED = 315;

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
  const ARENA_W = isPortrait ? 640 : 960;
  const ARENA_H = isPortrait ? 880 : 620;
  const PAINT_W = isPortrait ? 680 : 980;
  const PAINT_H = isPortrait ? 640 : 540;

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

    const darkColors: Record<number, string> = {
      1: '#991B1B',
      2: '#1E40AF',
      3: '#166534',
      4: '#A16207',
    };

    const paintLayer = document.createElement('canvas');
    paintLayer.width = PAINT_W;
    paintLayer.height = PAINT_H;
    const pCtx = paintLayer.getContext('2d')!;
    const studioBg = pCtx.createRadialGradient(
      PAINT_W / 2,
      PAINT_H / 2,
      40,
      PAINT_W / 2,
      PAINT_H / 2,
      PAINT_W * 0.72
    );
    studioBg.addColorStop(0, '#1E293B');
    studioBg.addColorStop(1, '#0F172A');
    pCtx.fillStyle = studioBg;
    pCtx.beginPath();
    pCtx.moveTo(0, 0);
    pCtx.lineTo(PAINT_W, 0);
    pCtx.lineTo(PAINT_W, PAINT_H);
    pCtx.lineTo(0, PAINT_H);
    pCtx.closePath();
    pCtx.fill();

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 80;
    sampleCanvas.height = 52;
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })!;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const spawns = [
      { x: 118, y: PAINT_H - 92, angle: -Math.PI / 4 },
      playerCount === 2
        ? { x: PAINT_W - 118, y: 92, angle: Math.PI * 0.75 }
        : { x: PAINT_W - 118, y: PAINT_H - 92, angle: -Math.PI * 0.75 },
      { x: 118, y: 92, angle: Math.PI / 4 },
      { x: PAINT_W - 118, y: 92, angle: Math.PI * 0.75 },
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
        darkColor: darkColors[slot.id],
        glow: slot.glowRgba,
        x: sp.x,
        y: sp.y,
        angle: sp.angle,
        rollSpin: 0,
        speed: ROLLER_SPEED,
        turboTimer: 0,
        burstCooldown: 0,
        aiTargetX: 70 + Math.random() * (PAINT_W - 140),
        aiTargetY: 70 + Math.random() * (PAINT_H - 140),
        aiTimer: 0.45,
      });
    }

    const droplets: PaintDroplet[] = [];
    const waves: SplashWave[] = [];
    const paintBombs: PaintBombPickup[] = [{ x: PAINT_W / 2, y: PAINT_H / 2, pulse: 0 }];
    let bombSpawnTimer = 4.2;
    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let frenzyStarted = false;
    let sampleAcc = 0;
    let shake = 0;
    let elapsed = 0;
    let finished = false;
    let rafId = 0;
    let countdownTimeoutId: number | null = null;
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
      sCtx.drawImage(paintLayer, 0, 0, PAINT_W, PAINT_H, 0, 0, 80, 52);
      const data = sCtx.getImageData(0, 0, 80, 52).data;
      const counts: Record<number, number> = {};
      for (const t of rgbTargets) counts[t.id] = 0;

      const totalPixels = 80 * 52;
      for (let idx = 0; idx < data.length; idx += 4) {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        if (r < 42 && g < 52 && b < 72) continue;

        let bestId = 0;
        let bestDist = 999999;
        for (const t of rgbTargets) {
          const d = (r - t.r) * (r - t.r) + (g - t.g) * (g - t.g) + (b - t.b) * (b - t.b);
          if (d < bestDist) {
            bestDist = d;
            bestId = t.id;
          }
        }
        if (bestDist < 14000) {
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

    const traceCurvedCapsule = (
      targetCtx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) => {
      const rr = Math.min(r, w * 0.5, h * 0.5);
      targetCtx.beginPath();
      targetCtx.moveTo(x + rr, y);
      targetCtx.lineTo(x + w - rr, y);
      targetCtx.quadraticCurveTo(x + w, y, x + w, y + rr);
      targetCtx.lineTo(x + w, y + h - rr);
      targetCtx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      targetCtx.lineTo(x + rr, y + h);
      targetCtx.quadraticCurveTo(x, y + h, x, y + h - rr);
      targetCtx.lineTo(x, y + rr);
      targetCtx.quadraticCurveTo(x, y, x + rr, y);
      targetCtx.closePath();
    };

    const stampPaintStroke = (x: number, y: number, angle: number, color: string, turbo = false) => {
      const halfW = turbo ? 32 : 27;
      const halfH = turbo ? 52 : 45;
      pCtx.save();
      pCtx.translate(x, y);
      pCtx.rotate(angle);
      pCtx.fillStyle = color;
      traceCurvedCapsule(pCtx, -halfW, -halfH, halfW * 2, halfH * 2, 16);
      pCtx.fill();

      // Glossy wet-paint ridge
      pCtx.fillStyle = 'rgba(255,255,255,0.24)';
      traceCurvedCapsule(pCtx, -halfW * 0.45, -halfH * 0.72, halfW * 0.72, halfH * 1.44, 8);
      pCtx.fill();
      pCtx.restore();

      if (Math.random() < (turbo ? 0.85 : 0.56)) {
        const ox = x + (Math.random() - 0.5) * 86;
        const oy = y + (Math.random() - 0.5) * 86;
        pCtx.fillStyle = color;
        pCtx.beginPath();
        pCtx.arc(ox, oy, 4.5 + Math.random() * 6.5, 0, Math.PI * 2);
        pCtx.fill();
      }
    };

    const triggerSplashBurst = (p: PaintRollerPlayer, isMega = false, radius = 95) => {
      if (!isMega && p.burstCooldown > 0) return;
      if (!isMega) p.burstCooldown = 1.65;
      shake = Math.max(shake, isMega ? 11 : 7.5);
      soundEngine.playSplash();

      if (waves.length >= 10) waves.shift();
      waves.push({ x: p.x, y: p.y, color: p.color, life: 0.48, maxR: radius * 1.45 });

      pCtx.save();
      pCtx.fillStyle = p.color;
      pCtx.beginPath();
      pCtx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      pCtx.fill();
      const lobes = isMega ? 18 : 14;
      for (let i = 0; i < lobes; i++) {
        const a = (i * Math.PI * 2) / lobes + Math.random() * 0.35;
        const dist = radius * 0.72 + Math.random() * (radius * 0.62);
        pCtx.beginPath();
        pCtx.arc(
          p.x + Math.cos(a) * dist,
          p.y + Math.sin(a) * dist,
          15 + Math.random() * 20,
          0,
          Math.PI * 2
        );
        pCtx.fill();
      }
      pCtx.strokeStyle = 'rgba(255,255,255,0.36)';
      pCtx.lineWidth = 6;
      pCtx.lineCap = 'round';
      pCtx.beginPath();
      pCtx.arc(p.x - 16, p.y - 16, radius * 0.42, -2.4, -0.8);
      pCtx.stroke();
      pCtx.restore();

      const dropCount = isMega ? 24 : 16;
      for (let i = 0; i < dropCount && droplets.length < 75; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 150 + Math.random() * 260;
        droplets.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          radius: 5.5 + Math.random() * 6,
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

    const drawRoller = (
      p: PaintRollerPlayer,
      turfLeft: number,
      turfTop: number,
      turfW: number,
      turfH: number
    ) => {
      const sx = turfLeft + (p.x / PAINT_W) * turfW;
      const sy = turfTop + (p.y / PAINT_H) * turfH;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1.94, 1.94);
      ctx.rotate(p.angle);

      if (p.turboTimer > 0) {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 38 + Math.sin(elapsed * 14) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Ground Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(2, 4, 18, 28, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tapered Chrome Collar + Ergonomic Contoured Grip
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-24, -4);
      ctx.quadraticCurveTo(-16, -5, -8, -4.5);
      ctx.lineTo(-8, 4.5);
      ctx.quadraticCurveTo(-16, 5, -24, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const handleGrad = ctx.createLinearGradient(-46, -8, -46, 8);
      handleGrad.addColorStop(0, '#64748B');
      handleGrad.addColorStop(0.45, '#1E293B');
      handleGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = handleGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-42, -5.5);
      ctx.quadraticCurveTo(-33, -9, -22, -6.5);
      ctx.quadraticCurveTo(-19, 0, -22, 6.5);
      ctx.quadraticCurveTo(-33, 9, -42, 5.5);
      ctx.quadraticCurveTo(-47, 0, -42, -5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.8;
      [-39, -34, -29].forEach((gx) => {
        ctx.beginPath();
        ctx.moveTo(gx, -4.5);
        ctx.lineTo(gx, 4.5);
        ctx.stroke();
      });

      // Dual-Arm Chrome Yoke Frame
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.quadraticCurveTo(-16, -15, -14, -26);
      ctx.lineTo(0, -27);
      ctx.moveTo(-12, 0);
      ctx.quadraticCurveTo(-16, 15, -14, 26);
      ctx.lineTo(0, 27);
      ctx.stroke();

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.quadraticCurveTo(-16, -15, -14, -26);
      ctx.lineTo(0, -27);
      ctx.moveTo(-12, 0);
      ctx.quadraticCurveTo(-16, 15, -14, 26);
      ctx.lineTo(0, 27);
      ctx.stroke();

      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -26.8, 9.5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 26.8, 9.5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Plush 3D Contoured Paint Roller Drum (curved barrel profile)
      const drumGrad = ctx.createLinearGradient(-13, -25, 14, 25);
      drumGrad.addColorStop(0, '#FFFFFF');
      drumGrad.addColorStop(0.24, p.color);
      drumGrad.addColorStop(0.8, p.darkColor);
      drumGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = drumGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-9, -25.5);
      ctx.quadraticCurveTo(0, -27.5, 9, -25.5);
      ctx.quadraticCurveTo(15, -12, 14.5, 0);
      ctx.quadraticCurveTo(15, 12, 9, 25.5);
      ctx.quadraticCurveTo(0, 27.5, -9, 25.5);
      ctx.quadraticCurveTo(-15, 12, -14.5, 0);
      ctx.quadraticCurveTo(-15, -12, -9, -25.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 2.6;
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
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 33, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.font = '900 15px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, sx, sy - 65);
      ctx.fillText(tag, sx, sy - 65);
      ctx.restore();
    };

    players.forEach((p) => stampPaintStroke(p.x, p.y, p.angle, p.color));
    setCoverage(measureCoverage());
    soundEngine.playCountdownTick(false);

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;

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
          countdownTimeoutId = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const isFinalTen = remaining <= 10;
        const ceilSec = Math.ceil(remaining);
        if (ceilSec !== lastSecondTick) {
          lastSecondTick = ceilSec;
          setTimeLeft(ceilSec);
          if (ceilSec <= 5 && ceilSec > 0) soundEngine.playCountdownTick(false);
        }

        if (isFinalTen && !frenzyStarted) {
          frenzyStarted = true;
          soundEngine.playFrenzyAlert();
        }

        // Periodic Mega Paint Bombs in open floor
        bombSpawnTimer -= dt;
        if (bombSpawnTimer <= 0 && paintBombs.length < 2) {
          bombSpawnTimer = 5.2;
          paintBombs.push({
            x: 110 + Math.random() * (PAINT_W - 220),
            y: 95 + Math.random() * (PAINT_H - 190),
            pulse: 0,
          });
        }
        for (const pb of paintBombs) pb.pulse += dt * 5;

        for (const p of players) {
          p.burstCooldown = Math.max(0, p.burstCooldown - dt);
          p.turboTimer = Math.max(0, p.turboTimer - dt);
          const turboMult = p.turboTimer > 0 ? 1.32 : 1;

          if (p.isAi) {
            p.aiTimer -= dt;
            const distTarget = Math.hypot(p.aiTargetX - p.x, p.aiTargetY - p.y);
            if (p.aiTimer <= 0 || distTarget < 40) {
              if (paintBombs.length > 0 && Math.random() < 0.6) {
                p.aiTargetX = paintBombs[0].x;
                p.aiTargetY = paintBombs[0].y;
              } else {
                p.aiTargetX = 48 + Math.random() * (PAINT_W - 96);
                p.aiTargetY = 48 + Math.random() * (PAINT_H - 96);
              }
              p.aiTimer = 0.75 + Math.random() * 1.05;
            }
            const ta = Math.atan2(p.aiTargetY - p.y, p.aiTargetX - p.x);
            p.angle = ta;
            const spd = p.speed * turboMult * (isFinalTen ? 1.08 : 0.94);
            p.x += Math.cos(ta) * spd * dt;
            p.y += Math.sin(ta) * spd * dt;
            p.rollSpin += dt * 4.5 * turboMult;
            if (p.burstCooldown <= 0 && Math.random() < dt * 0.65) {
              triggerSplashBurst(p, false, isFinalTen ? 105 : 92);
            }
          } else {
            const { dx, dy, burst } = getPlayerMove(p.id);
            if (Math.hypot(dx, dy) > 0.15) {
              p.angle = Math.atan2(dy, dx);
              const spd = p.speed * turboMult * (isFinalTen ? 1.14 : 1);
              p.x += dx * spd * dt;
              p.y += dy * spd * dt;
              p.rollSpin += dt * 5 * turboMult;
            }
            if (burst) {
              triggerSplashBurst(p, false, isFinalTen ? 108 : 95);
            }
          }

          p.x = Math.max(46, Math.min(PAINT_W - 46, p.x));
          p.y = Math.max(46, Math.min(PAINT_H - 46, p.y));
          stampPaintStroke(p.x, p.y, p.angle, p.color, p.turboTimer > 0);

          for (let bi = paintBombs.length - 1; bi >= 0; bi--) {
            if (Math.hypot(p.x - paintBombs[bi].x, p.y - paintBombs[bi].y) < 52) {
              paintBombs.splice(bi, 1);
              p.turboTimer = 3.0;
              triggerSplashBurst(p, true, 134);
              soundEngine.playPowerUp();
            }
          }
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
      for (let i = waves.length - 1; i >= 0; i--) {
        waves[i].life -= dt;
        if (waves[i].life <= 0) waves.splice(i, 1);
      }

      shake *= Math.pow(0.02, dt);

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0B1020',
        mid: '#0F172A',
        bottom: '#070A14',
        gridColor: 'rgba(255,255,255,0.04)',
      });

      const isWide = stage.cssW >= 640;
      let cssPadSide = 14;
      let cssPadTop = 14;
      let cssPadBottom = isWide ? 142 : 132;

      if (playerCount >= 2) {
        const wingW = Math.max(0, stage.cssW - 404);
        const wingH = Math.max(0, stage.cssH - 28);
        const bandW = Math.max(0, stage.cssW - 28);
        const bandTop = isWide ? 140 : 130;
        const bandBot = isWide ? 140 : 130;
        const bandH = Math.max(0, stage.cssH - bandTop - bandBot);
        if (wingW >= 320 && wingW * wingH >= bandW * bandH) {
          cssPadSide = 202;
          cssPadTop = 14;
          cssPadBottom = 14;
        } else {
          cssPadSide = 14;
          cssPadTop = bandTop;
          cssPadBottom = bandBot;
        }
      }

      const turfLeft = stage.visibleLeft + cssPadSide / stage.scale;
      const turfRight = stage.visibleRight - cssPadSide / stage.scale;
      const turfTop = stage.visibleTop + cssPadTop / stage.scale;
      const turfBottom = stage.visibleBottom - cssPadBottom / stage.scale;
      const turfW = Math.max(240, turfRight - turfLeft);
      const turfH = Math.max(200, turfBottom - turfTop);

      ctx.save();
      if (shake > 0.3) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      traceCurvedCapsule(ctx, turfLeft - 8, turfTop - 4, turfW + 16, turfH + 16, 22);
      ctx.fill();

      const rimGrad = ctx.createLinearGradient(turfLeft, turfTop, turfLeft + turfW, turfTop + turfH);
      rimGrad.addColorStop(0, '#475569');
      rimGrad.addColorStop(0.5, '#1E293B');
      rimGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = rimGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 4;
      traceCurvedCapsule(ctx, turfLeft - 7, turfTop - 7, turfW + 14, turfH + 14, 20);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      traceCurvedCapsule(ctx, turfLeft, turfTop, turfW, turfH, 16);
      ctx.clip();
      ctx.drawImage(paintLayer, 0, 0, PAINT_W, PAINT_H, turfLeft, turfTop, turfW, turfH);

      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1.2;
      for (let gx = turfLeft + 48; gx < turfRight; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, turfTop);
        ctx.lineTo(gx, turfBottom);
        ctx.stroke();
      }
      for (let gy = turfTop + 48; gy < turfBottom; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(turfLeft, gy);
        ctx.lineTo(turfRight, gy);
        ctx.stroke();
      }

      // Expanding Paint Splash Shockwaves
      for (const w of waves) {
        const wx = turfLeft + (w.x / PAINT_W) * turfW;
        const wy = turfTop + (w.y / PAINT_H) * turfH;
        const prog = 1 - w.life / 0.48;
        ctx.save();
        ctx.globalAlpha = Math.max(0, w.life * 1.9);
        ctx.strokeStyle = w.color;
        ctx.lineWidth = 6 * (1 - prog * 0.6);
        ctx.beginPath();
        ctx.arc(wx, wy, 20 + prog * w.maxR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      ctx.strokeStyle = remaining <= 10 ? '#FACC15' : 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 3.5;
      traceCurvedCapsule(ctx, turfLeft, turfTop, turfW, turfH, 16);
      ctx.stroke();

      // Mega Paint Bomb Pickups
      for (const pb of paintBombs) {
        const bx = turfLeft + (pb.x / PAINT_W) * turfW;
        const by = turfTop + (pb.y / PAINT_H) * turfH;
        const scale = 1 + Math.sin(pb.pulse) * 0.1;
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(scale, scale);

        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
        glow.addColorStop(0, 'rgba(250, 204, 21, 0.7)');
        glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();

        const orbG = ctx.createRadialGradient(-5, -5, 2, 0, 0, 20);
        orbG.addColorStop(0, '#FEF08A');
        orbG.addColorStop(0.5, '#F59E0B');
        orbG.addColorStop(1, '#B45309');
        ctx.fillStyle = orbG;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#090D16';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('2X', 0, 1);
        ctx.restore();
      }

      for (const p of players) drawRoller(p, turfLeft, turfTop, turfW, turfH);

      for (const d of droplets) {
        const dx = turfLeft + (d.x / PAINT_W) * turfW;
        const dy = turfTop + (d.y / PAINT_H) * turfH;
        ctx.save();
        ctx.globalAlpha = Math.max(0, d.life * 2.4);
        ctx.fillStyle = d.color;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(dx, dy, d.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownTimeoutId !== null) window.clearTimeout(countdownTimeoutId);
    };
  }, [ARENA_H, ARENA_W, PAINT_H, PAINT_W, matchSeed, playerCount, onMatchComplete]);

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
    const covPct = coverage.find((c) => c.id === slotId)?.pct ?? 0;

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
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-xs sm:text-sm font-extrabold transition-transform duration-75`}
            style={{
              color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            <span>{slot.label}</span>
            <span className="font-mono text-[10px] font-bold tabular-nums opacity-95">{covPct}%</span>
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
        subtitle="Roll & hit 2X paint bombs · Keep spraying to claim the arena!"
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
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderTouchCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderTouchCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderTouchCorner(2, 'absolute top-2.5 right-2.5')}
          </>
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
