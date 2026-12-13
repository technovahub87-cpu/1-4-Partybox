import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Gauge, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RiderState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  angle: number;
  angVel: number;
  speed: number;
  distance: number;
  wheelieTime: number;
  score: number;
  combo: number;
  crashedTimer: number;
  airHeight: number;
  airVy: number;
  wheelSpin: number;
  throttleCooldown: number;
  sparkTimer: number;
}

interface SparkDust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface TrackRamp {
  worldX: number;
  width: number;
}

const ARENA_W = 900;
const ARENA_H = 700;
const MATCH_DURATION = 40;

export const WheelieGame: React.FC<ActiveGameProps> = ({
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
  const [hudRiders, setHudRiders] = useState<RiderState[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginXRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});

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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const riders: RiderState[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        angle: 12,
        angVel: 0,
        speed: 195,
        distance: 0,
        wheelieTime: 0,
        score: 0,
        combo: 1,
        crashedTimer: 0,
        airHeight: 0,
        airVy: 0,
        wheelSpin: 0,
        throttleCooldown: 0,
        sparkTimer: 0,
      };
    });

    const ramps: TrackRamp[] = [];
    for (let i = 1; i <= 20; i++) {
      ramps.push({ worldX: i * 900 + (i % 2) * 140, width: 120 });
    }

    const particles: SparkDust[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudRiders(riders.map((r) => ({ ...r })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 80) particles.shift();
        const a = Math.PI + (Math.random() - 0.5) * 1.4;
        const s = 90 + Math.random() * 220;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 60,
          color,
          life: 0.32 + Math.random() * 0.28,
          size: 2.5 + Math.random() * 3.5,
        });
      }
    };

    const readControls = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let hold = Boolean(padHoldRef.current[id]);
      if (id === 1) {
        if (k.has('a')) steer = -1;
        if (k.has('d')) steer = 1;
        if (k.has(' ') || k.has('w')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) steer = -1;
        if (k.has('arrowright')) steer = 1;
        if (k.has('enter') || k.has('arrowup')) hold = true;
      } else if (id === 3) {
        if (k.has('j')) steer = -1;
        if (k.has('l')) steer = 1;
        if (k.has('u') || k.has('i')) hold = true;
      } else if (id === 4) {
        if (k.has('f')) steer = -1;
        if (k.has('h')) steer = 1;
        if (k.has('r') || k.has('t')) hold = true;
      }
      return { steer, hold };
    };

    const getLaneLayout = (index: number) => {
      const skyH = 152;
      const roadArea = ARENA_H - skyH - 28;
      const laneH = roadArea / total;
      const roadY = skyH + index * laneH + laneH * 0.78;
      return { laneTop: skyH + index * laneH, laneH, roadY };
    };

    const drawSkyAndHorizon = (vLeft: number, vTop: number, vRight: number) => {
      const sky = ctx.createLinearGradient(0, vTop, 0, 158);
      sky.addColorStop(0, '#071026');
      sky.addColorStop(0.55, '#1D3366');
      sky.addColorStop(1, '#F97316');
      ctx.fillStyle = sky;
      ctx.beginPath();
      ctx.moveTo(vLeft, vTop);
      ctx.lineTo(vRight, vTop);
      ctx.lineTo(vRight, 158);
      ctx.lineTo(vLeft, 158);
      ctx.closePath();
      ctx.fill();

      const sunGrad = ctx.createRadialGradient(640, 108, 14, 640, 108, 118);
      sunGrad.addColorStop(0, '#FEF08A');
      sunGrad.addColorStop(0.42, '#FB923C');
      sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(640, 108, 118, 0, Math.PI * 2);
      ctx.fill();

      const offsetSlow = (elapsed * 36) % 340;
      ctx.fillStyle = '#0B1730';
      ctx.beginPath();
      ctx.moveTo(vLeft - 170, 156);
      for (let x = Math.floor(vLeft / 170) * 170 - 340; x <= vRight + 340; x += 170) {
        const px = x - offsetSlow;
        ctx.lineTo(px + 65, 96 + ((Math.round(x / 170)) % 2 === 0 ? -16 : 12));
        ctx.lineTo(px + 138, 128);
      }
      ctx.lineTo(vRight + 170, 156);
      ctx.closePath();
      ctx.fill();

      // Scrolling coastal palms along horizon
      const palmStep = 220;
      const palmOff = (elapsed * 64) % palmStep;
      for (let x = Math.floor(vLeft / palmStep) * palmStep - palmStep; x <= vRight + palmStep; x += palmStep) {
        const px = x - palmOff;
        ctx.save();
        ctx.translate(px, 152);
        ctx.fillStyle = '#070E20';
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.quadraticCurveTo(2, -26, 7, -50);
        ctx.lineTo(11, -50);
        ctx.quadraticCurveTo(7, -24, 3, 0);
        ctx.closePath();
        ctx.fill();
        for (let f = -2; f <= 2; f++) {
          ctx.beginPath();
          ctx.ellipse(9 + f * 9, -51 + Math.abs(f) * 3, 13, 3.6, f * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    const drawStuntBike = (
      rider: RiderState,
      bikeX: number,
      roadY: number,
      scale: number
    ) => {
      const rad = (-rider.angle * Math.PI) / 180;
      const bodyY = roadY - rider.airHeight;

      ctx.save();

      const shadowScale = Math.max(0.45, 1 - rider.airHeight / 120);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.46 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(
        bikeX + 10 * scale,
        roadY + 3,
        48 * scale * shadowScale,
        9 * scale * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      const rearPivotX = bikeX - 28 * scale;
      const rearPivotY = bodyY - 21 * scale;
      ctx.translate(rearPivotX, rearPivotY);
      if (rider.crashedTimer > 0) {
        ctx.translate(0, Math.sin(elapsed * 22) * 5);
        ctx.rotate(-1.35 + Math.sin(elapsed * 18) * 0.25);
        ctx.globalAlpha = 0.72;
      } else {
        ctx.rotate(rad);
      }
      ctx.scale(scale, scale);

      const drawWheel = (wx: number, wy: number, r: number) => {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(rider.wheelSpin);

        ctx.fillStyle = '#090D16';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = rider.color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI * 2) / 6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
          ctx.stroke();
        }
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };

      drawWheel(0, 0, 21);
      drawWheel(80, 0, 20);

      // Hydroformed Megaphone Exhaust + Multi-layered Nitro Plume
      if (rider.crashedTimer <= 0 && rider.angle >= 22 && rider.angle <= 72) {
        const flameLen = 18 + Math.sin(elapsed * 42) * 6;
        ctx.fillStyle = '#FB923C';
        ctx.beginPath();
        ctx.moveTo(-24, -4);
        ctx.quadraticCurveTo(-24 - flameLen * 0.7, -11, -24 - flameLen * 1.25, -2);
        ctx.quadraticCurveTo(-24 - flameLen * 0.65, 6, -24, 1);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(-24, -2);
        ctx.quadraticCurveTo(-24 - flameLen * 0.5, -6, -24 - flameLen * 0.8, -1.5);
        ctx.quadraticCurveTo(-24 - flameLen * 0.4, 3, -24, 0.5);
        ctx.closePath();
        ctx.fill();
      }

      const exhaustGrad = ctx.createLinearGradient(-26, -12, 16, 2);
      exhaustGrad.addColorStop(0, '#38BDF8');
      exhaustGrad.addColorStop(0.28, '#CBD5E1');
      exhaustGrad.addColorStop(1, '#334155');
      ctx.fillStyle = exhaustGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-25, -4);
      ctx.lineTo(14, -12);
      ctx.lineTo(15, -5);
      ctx.lineTo(-23, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rear Swingarm & Beefy Inverted Front Fork
      ctx.fillStyle = '#CBD5E1';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-2, -3);
      ctx.lineTo(28, -18);
      ctx.lineTo(31, -11);
      ctx.lineTo(1, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(76, -2);
      ctx.lineTo(54, -39);
      ctx.lineTo(61, -41);
      ctx.lineTo(83, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Curved Finned Engine Crankcase (zero plain rect)
      const engGrad = ctx.createLinearGradient(18, -24, 46, -4);
      engGrad.addColorStop(0, '#64748B');
      engGrad.addColorStop(0.5, '#334155');
      engGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = engGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(18, -14);
      ctx.quadraticCurveTo(20, -25, 34, -24);
      ctx.quadraticCurveTo(47, -23, 46, -11);
      ctx.quadraticCurveTo(44, -3, 31, -4);
      ctx.quadraticCurveTo(18, -5, 18, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Sport Fairing, Fuel Tank & Tail Cowl
      const bodyGrad = ctx.createLinearGradient(0, -45, 72, -14);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, rider.color);
      bodyGrad.addColorStop(0.85, rider.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-14, -24);
      ctx.quadraticCurveTo(14, -29, 32, -39);
      ctx.quadraticCurveTo(54, -49, 73, -27);
      ctx.quadraticCurveTo(64, -15, 44, -15);
      ctx.lineTo(12, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Specular tank highlight
      ctx.fillStyle = 'rgba(255,255,255,0.46)';
      ctx.beginPath();
      ctx.ellipse(41, -34, 11, 3.5, -0.18, 0, Math.PI * 2);
      ctx.fill();

      // Headlight lens
      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(69, -28, 4.5, 6.2, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Articulated Sculpted Stunt Rider (contoured pants, armored torso, bent arms, aerodynamic helmet)
      const leanBack = Math.min(8, rider.angle * 0.1);

      // Trailing wind scarf
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(26 - leanBack, -51);
      ctx.quadraticCurveTo(
        8 - leanBack,
        -56 + Math.sin(elapsed * 18) * 5,
        -8 - leanBack,
        -49 + Math.cos(elapsed * 20) * 4
      );
      ctx.quadraticCurveTo(10 - leanBack, -46, 26 - leanBack, -47);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Contoured leg + riding boot
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(15, -26);
      ctx.quadraticCurveTo(32, -23, 35, -13);
      ctx.quadraticCurveTo(33, -4, 24, 1);
      ctx.lineTo(17, -2);
      ctx.quadraticCurveTo(22, -9, 17, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted armored racing jacket torso
      const jacketGrad = ctx.createLinearGradient(16 - leanBack, -54, 34, -24);
      jacketGrad.addColorStop(0, '#FFFFFF');
      jacketGrad.addColorStop(0.28, rider.color);
      jacketGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = jacketGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(14, -25);
      ctx.quadraticCurveTo(16 - leanBack * 0.5, -43, 25 - leanBack, -55);
      ctx.quadraticCurveTo(36 - leanBack * 0.4, -55, 38 - leanBack * 0.2, -45);
      ctx.quadraticCurveTo(33, -30, 27, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Muscular bent arm + gloved hand gripping handlebar
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(29 - leanBack, -50);
      ctx.quadraticCurveTo(41, -46, 56, -39);
      ctx.lineTo(54, -34);
      ctx.quadraticCurveTo(38, -38, 27 - leanBack, -43);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Aerodynamic Full-Face MotoGP Helmet with Rear Spoiler Fin
      const hx = 32 - leanBack;
      const hy = -64;
      const helmGrad = ctx.createRadialGradient(hx - 4, hy - 4, 2, hx, hy, 14);
      helmGrad.addColorStop(0, '#FFFFFF');
      helmGrad.addColorStop(0.45, rider.color);
      helmGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = helmGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(hx - 15, hy - 5);
      ctx.quadraticCurveTo(hx - 6, hy - 14, hx + 5, hy - 12);
      ctx.quadraticCurveTo(hx + 14, hy - 8, hx + 12.5, hy + 4);
      ctx.quadraticCurveTo(hx + 7, hy + 11, hx - 4, hy + 11);
      ctx.quadraticCurveTo(hx - 12, hy + 9, hx - 11, hy + 1);
      ctx.lineTo(hx - 16, hy - 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(hx + 2, hy - 6);
      ctx.quadraticCurveTo(hx + 12, hy - 5, hx + 11.5, hy + 2);
      ctx.quadraticCurveTo(hx + 5, hy + 4, hx + 2, hy + 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const drawTiltArcMeter = (rider: RiderState, x: number, y: number) => {
      ctx.save();
      ctx.translate(x, y);

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 29, -Math.PI * 0.56, 0.06);
      ctx.stroke();

      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 29, (-68 * Math.PI) / 180, (-22 * Math.PI) / 180);
      ctx.stroke();

      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 29, (-74 * Math.PI) / 180, (-58 * Math.PI) / 180);
      ctx.stroke();

      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 29, (-92 * Math.PI) / 180, (-74 * Math.PI) / 180);
      ctx.stroke();

      const needleRad = (-Math.max(0, Math.min(90, rider.angle)) * Math.PI) / 180;
      ctx.strokeStyle = rider.angle >= 22 && rider.angle <= 68 ? '#FDE047' : '#FFFFFF';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(needleRad) * 31, Math.sin(needleRad) * 31);
      ctx.stroke();

      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '900 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(rider.angle)}°`, 0, 17);
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...riders.map((r) => r.score));
      const winners = riders.filter((r) => r.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins Wheelie!` : 'Stunt Highway Draw!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (r: RiderState) => r.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = riders
          .filter((r) => r.id === 1 || r.id === 3)
          .reduce((s, r) => s + r.score, 0);
        const teamB = riders
          .filter((r) => r.id === 2 || r.id === 4)
          .reduce((s, r) => s + r.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (r) => r.id === 1 || r.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (r) => r.id === 2 || r.id === 4;
        } else {
          headline = `2v2 Stunt Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: '40-Second Coastal Highway Wheelie Balance Showdown complete.',
        winningHumanIds,
        entries: riders.map((r) => ({
          slotId: r.id,
          name: r.name,
          isAi: r.isAi,
          colorHex: r.color,
          scoreLabel: `${r.score} PTS`,
          numericScore: r.score,
          isWinner: isTeamWinner(r),
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('RIDE!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);

        riders.forEach((r, idx) => {
          const layout = getLaneLayout(idx);
          const bikeScreenX = 320;
          r.throttleCooldown = Math.max(0, r.throttleCooldown - dt);
          r.sparkTimer = Math.max(0, r.sparkTimer - dt);

          if (r.crashedTimer > 0) {
            r.crashedTimer = Math.max(0, r.crashedTimer - dt);
            r.speed = Math.max(95, r.speed - dt * 120);
            if (r.crashedTimer <= 0) {
              r.angle = 14;
              r.angVel = 0;
              r.speed = 215;
            }
          } else {
            let throttle = false;
            let lean = 0;

            if (r.isAi) {
              const target = 46 + Math.sin(elapsed * 2.1 + r.id) * 12;
              throttle = r.angle < target - r.angVel * 0.22;
              lean = r.angle > 58 ? 0.6 : r.angle < 28 ? -0.5 : 0;
            } else {
              const ctrl = readControls(r.id);
              throttle = ctrl.hold;
              lean = ctrl.steer;
            }

            const gravityPull = -58 - r.angle * 0.22;
            const torque = throttle ? 128 : 0;
            const leanTorque = -lean * 42;
            r.angVel += (torque + gravityPull + leanTorque) * dt;
            r.angVel *= Math.pow(0.16, dt);
            r.angle += r.angVel * dt;

            if (throttle && r.throttleCooldown <= 0 && !r.isAi) {
              r.throttleCooldown = 0.28;
              soundEngine.playWheelieRev();
            }

            if (r.angle < 0) {
              r.angle = 0;
              r.angVel = Math.max(0, r.angVel);
            }

            if (r.angle > 82) {
              r.crashedTimer = 1.15;
              r.combo = 1;
              r.angle = 82;
              soundEngine.playBikeCrash();
              spawnBurst(bikeScreenX - 20, layout.roadY - 10, '#EF4444', 24);
              if (callouts.length >= 14) callouts.shift();
              callouts.push({
                x: bikeScreenX + 20,
                y: layout.roadY - 52,
                text: 'FLIPPED!',
                color: '#FB7185',
                life: 0.9,
              });
            }

            for (const ramp of ramps) {
              const screenRampX = bikeScreenX + (ramp.worldX - r.distance);
              if (Math.abs(screenRampX - bikeScreenX) < 30 && r.airHeight <= 1 && r.airVy <= 0) {
                r.airVy = 225 + (r.angle >= 20 ? 55 : 0);
                r.score += 15;
                if (callouts.length >= 14) callouts.shift();
                callouts.push({
                  x: bikeScreenX + 35,
                  y: layout.roadY - 62,
                  text: '+15 RAMP AIR!',
                  color: '#FDE047',
                  life: 0.85,
                });
                soundEngine.playPowerUp();
              }
            }

            if (r.airHeight > 0 || r.airVy > 0) {
              r.airHeight += r.airVy * dt;
              r.airVy -= 560 * dt;
              if (r.airHeight <= 0) {
                r.airHeight = 0;
                r.airVy = 0;
                spawnBurst(bikeScreenX, layout.roadY, '#CBD5E1', 8);
              }
            }

            const inSweetSpot = r.angle >= 22 && r.angle <= 68;
            if (inSweetSpot) {
              r.wheelieTime += dt;
              r.combo = Math.min(4, 1 + Math.floor(r.wheelieTime / 2.4));
              const targetSpd = 325 + r.combo * 34;
              r.speed += (targetSpd - r.speed) * Math.min(1, dt * 3.5);
              r.score += Math.round(dt * 28 * r.combo);
              if (r.angle >= 58 && r.sparkTimer <= 0) {
                r.sparkTimer = 0.08;
                spawnBurst(bikeScreenX - 44, layout.roadY - 4, '#FDE047', 2);
              }
            } else {
              r.wheelieTime = Math.max(0, r.wheelieTime - dt * 1.4);
              r.combo = 1;
              r.speed += (215 - r.speed) * Math.min(1, dt * 2.5);
            }
          }

          r.distance += r.speed * dt;
          r.wheelSpin += (r.speed * dt) / 18;
        });

        hudSyncTimer += dt;
        if (hudSyncTimer >= 0.14) {
          hudSyncTimer = 0;
          setTimeLeft(Math.ceil(remaining));
          syncHud();
        }

        if (remaining <= 0) {
          setTimeLeft(0);
          syncHud();
          finishMatch();
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 320 * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let padSide = 12;
      let padTop = 10;
      let padBot = cssW >= 640 ? 132 : 122;
      if (playerCount >= 2) {
        const wingW = Math.max(1, cssW - 268);
        const wingH = Math.max(1, cssH - 20);
        const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
        const bandTop = cssW >= 640 ? 128 : 120;
        const bandW = Math.max(1, cssW - 24);
        const bandH = Math.max(1, cssH - bandTop * 2);
        const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
        if (wingW >= 340 && sWing >= sBand) {
          padSide = 134;
          padTop = 10;
          padBot = 10;
        } else {
          padSide = 12;
          padTop = bandTop;
          padBot = bandTop;
        }
      }
      const availW = Math.max(1, cssW - padSide * 2);
      const availH = Math.max(1, cssH - padTop - padBot);
      const scaleView = Math.min(availW / ARENA_W, availH / ARENA_H);
      const offsetX = padSide + (availW - ARENA_W * scaleView) * 0.5;
      const offsetY = padTop + (availH - ARENA_H * scaleView) * 0.5;

      const vLeft = -offsetX / scaleView - 20;
      const vTop = -offsetY / scaleView - 20;
      const vRight = (cssW - offsetX) / scaleView + 20;
      const vBottom = (cssH - offsetY) / scaleView + 20;

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);

      const fillBand = (x1: number, y1: number, x2: number, y2: number) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x1, y2);
        ctx.closePath();
        ctx.fill();
      };

      // Base dark roadbed fill across whole viewport
      ctx.fillStyle = '#090D16';
      fillBand(vLeft, vTop, vRight, vBottom);

      drawSkyAndHorizon(vLeft, vTop, vRight);

      const scale = total <= 2 ? 1.92 : total === 3 ? 1.48 : 1.24;

      riders.forEach((r, idx) => {
        const { laneTop, laneH, roadY } = getLaneLayout(idx);
        const bikeScreenX = 320;

        ctx.fillStyle = idx % 2 === 0 ? '#111827' : '#0F172A';
        fillBand(vLeft, laneTop, vRight, laneTop + laneH + 4);

        ctx.fillStyle = '#334155';
        fillBand(vLeft, laneTop + 3, vRight, laneTop + 10);
        ctx.fillStyle = r.color;
        fillBand(vLeft, laneTop + 3, vRight, laneTop + 5.5);

        ctx.fillStyle = '#1E293B';
        fillBand(vLeft, roadY - 2, vRight, laneTop + laneH + 2);

        const dashSpacing = 115;
        const offset = r.distance % dashSpacing;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.58)';
        for (
          let x = Math.floor(vLeft / dashSpacing) * dashSpacing - dashSpacing;
          x < vRight + dashSpacing;
          x += dashSpacing
        ) {
          ctx.beginPath();
          ctx.moveTo(x - offset, roadY + 12);
          ctx.lineTo(x - offset + 48, roadY + 12);
          ctx.lineTo(x - offset + 42, roadY + 17);
          ctx.lineTo(x - offset - 6, roadY + 17);
          ctx.closePath();
          ctx.fill();
        }

        // Sculpted Curved Stunt Launch Kicker Ramps
        for (const ramp of ramps) {
          const sx = bikeScreenX + (ramp.worldX - r.distance);
          if (sx < vLeft - 140 || sx > vRight + 140) continue;
          const rampH = 34 * scale;
          const rg = ctx.createLinearGradient(sx - 60, roadY, sx + 58, roadY - rampH);
          rg.addColorStop(0, '#EA580C');
          rg.addColorStop(0.55, '#F59E0B');
          rg.addColorStop(1, '#FDE047');
          ctx.fillStyle = rg;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(sx - 62, roadY);
          ctx.quadraticCurveTo(sx + 6, roadY - rampH * 0.28, sx + 58, roadY - rampH);
          ctx.lineTo(sx + 58, roadY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx - 44, roadY - 3);
          ctx.quadraticCurveTo(sx + 8, roadY - rampH * 0.34, sx + 54, roadY - rampH + 4);
          ctx.stroke();
        }

        drawStuntBike(r, bikeScreenX, roadY, scale);
        drawTiltArcMeter(r, 118, roadY - 26 * scale);

        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        const label = `${r.isAi ? 'AI' : `P${r.id}`} · ${r.score} PTS${r.combo > 1 ? ` · x${r.combo} WHEELIE!` : ''}`;
        ctx.strokeText(label, 170, laneTop + 32);
        ctx.fillStyle = r.color;
        ctx.fillText(label, 170, laneTop + 32);
        ctx.restore();
      });

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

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

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padHoldRef.current[slotId] = true;
    padOriginXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginXRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    padSteerRef.current[slotId] = Math.abs(dx) > 8 ? Math.max(-1, Math.min(1, dx / 24)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginXRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudRiders.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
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
        aria-label={`${slot.label} throttle and balance wheelie`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Gauge className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 font-mono text-xs font-extrabold tabular-nums">
          {hud.score} pts
        </span>
        <span className="mt-0.5 text-[10px] sm:text-[11px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {pressed ? 'Revving!' : 'Hold Throttle'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Wheelie"
        subtitle="Hold corner / Space to hold the green 22°–68° wheelie arc · Hit ramps for +15 Air!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-sky-200 shadow-xs">
              <Timer className="h-3 w-3 text-sky-400" />
              {timeLeft}s
            </span>
            {hudRiders.map((r) => (
              <div
                key={pKey(r.id)}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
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
                {r.combo > 1 && <Flame className="h-3 w-3 text-amber-300" />}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(56,189,248,0.85)]">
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
          gameTitle="Wheelie"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Wheelie"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};

function pKey(id: number) {
  return `wheelie-hud-${id}`;
}
