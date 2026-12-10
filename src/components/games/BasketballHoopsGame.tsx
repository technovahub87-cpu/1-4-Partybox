import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CircleDot, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage, StageFrame } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface HooperPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  baseX: number;
  baseY: number;
  aimOffset: number; // -1..1 adjustment around natural arc to hoop
  power: number; // 0..1
  charging: boolean;
  cooldown: number;
  shotsTaken: number;
  score: number;
  streak: number;
  aiTimer: number;
}

interface Basketball {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  isMoneyball: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  bouncedRim: boolean;
  bouncedBoard: boolean;
  scored: boolean;
  passedTop: boolean;
  trail: Array<{ x: number; y: number }>;
}

interface CourtParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 50;
const GRAVITY = 880;
const HOOP_BASE_X = ARENA_W / 2;
const HOOP_BASE_Y = 186;
const RIM_HALF_W = 38;

export const BasketballHoopsGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<HooperPlayer[]>([]);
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
    const players: HooperPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const spreadX =
        total === 2
          ? idx === 0
            ? 280
            : 760
          : total === 3
            ? 210 + idx * 310
            : 165 + idx * 236;
      const arcY = 514 - Math.abs(spreadX - ARENA_W / 2) * 0.06;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        baseX: spreadX,
        baseY: arcY,
        aimOffset: 0,
        power: 0,
        charging: false,
        cooldown: 0,
        shotsTaken: 0,
        score: 0,
        streak: 0,
        aiTimer: 0.55 + idx * 0.2,
      };
    });

    let hoopX = HOOP_BASE_X;
    let hoopY = HOOP_BASE_Y;
    let netRipple = 0;
    let netShiftX = 0;

    const balls: Basketball[] = [];
    const particles: CourtParticle[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 70 + Math.random() * 230;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 50,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.45 + Math.random() * 0.35,
          size: 3 + Math.random() * 4,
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
        if (k.has(' ')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) steer = -1;
        if (k.has('arrowright')) steer = 1;
        if (k.has('enter')) hold = true;
      } else if (id === 3) {
        if (k.has('j')) steer = -1;
        if (k.has('l')) steer = 1;
        if (k.has('u')) hold = true;
      } else if (id === 4) {
        if (k.has('f')) steer = -1;
        if (k.has('h')) steer = 1;
        if (k.has('r')) hold = true;
      }
      return { steer, hold };
    };

    const computeLaunchVelocity = (p: HooperPlayer, powerVal: number) => {
      // Ideal power ~0.68..0.82 arcs smoothly into the moving rim!
      const targetX = hoopX + p.aimOffset * 68;
      const targetY = hoopY - 8;
      const flightT = 0.72 + (1 - Math.max(0.2, Math.min(1, powerVal))) * 0.24;
      const speedScale = 0.72 + powerVal * 0.42;
      const vx = ((targetX - p.baseX) / flightT) * speedScale;
      const vy = ((targetY - (p.baseY - 20) - 0.5 * GRAVITY * flightT * flightT) / flightT) * (0.94 + powerVal * 0.14);
      return { vx, vy };
    };

    const shootBall = (p: HooperPlayer) => {
      const { vx, vy } = computeLaunchVelocity(p, Math.max(0.25, p.power));
      p.shotsTaken += 1;
      const isMoneyball = p.shotsTaken % 4 === 0;
      balls.push({
        ownerId: p.id,
        color: p.color,
        isMoneyball,
        x: p.baseX,
        y: p.baseY - 22,
        vx,
        vy,
        spin: 0,
        bouncedRim: false,
        bouncedBoard: false,
        scored: false,
        passedTop: false,
        trail: [],
      });
      p.charging = false;
      p.power = 0;
      p.cooldown = 0.4;
      soundEngine.playDiscThrow();
    };

    const drawCourtArena = (stage: StageFrame) => {
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vr = stage.visibleRight;
      const vb = stage.visibleBottom;
      const vw = stage.visibleW;

      // Arena Backdrop & Bleachers
      const wall = ctx.createLinearGradient(0, vt, 0, 320);
      wall.addColorStop(0, '#0D0814');
      wall.addColorStop(0.6, '#2A120A');
      wall.addColorStop(1, '#431407');
      ctx.fillStyle = wall;
      ctx.fillRect(vl, vt, vw, 330 - vt);

      // Overhead Championship Spotlights
      for (const lx of [210, 520, 830]) {
        const beam = ctx.createRadialGradient(lx, 20, 10, lx, 160, 220);
        beam.addColorStop(0, 'rgba(253, 224, 71, 0.16)');
        beam.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = beam;
        ctx.fillRect(lx - 220, vt, 440, 380 - vt);
      }

      // Bleacher Crowd Silhouettes
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(vl, 210, vw, 118);
      for (let i = 0; i < 64; i++) {
        const cx = vl + (((i * 23 + 10) % vw + vw) % vw);
        const cy = 228 + (i % 3) * 24 + Math.sin(elapsed * 4 + i) * 2;
        ctx.fillStyle =
          i % 8 === 0 ? '#FB923C' : i % 6 === 0 ? '#FACC15' : i % 7 === 0 ? '#38BDF8' : '#334155';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Warm Maple Hardwood Floor
      const wood = ctx.createLinearGradient(0, 316, 0, vb);
      wood.addColorStop(0, '#B45309');
      wood.addColorStop(0.45, '#D97706');
      wood.addColorStop(1, '#78350F');
      ctx.fillStyle = wood;
      ctx.fillRect(vl, 316, vw, vb - 316);

      // Plank seams
      ctx.strokeStyle = 'rgba(69, 26, 3, 0.25)';
      ctx.lineWidth = 1.5;
      for (let py = 336; py < vb; py += 26) {
        ctx.beginPath();
        ctx.moveTo(vl, py);
        ctx.lineTo(vr, py);
        ctx.stroke();
      }

      // Painted Key & 3-Point Arc
      ctx.fillStyle = 'rgba(153, 27, 27, 0.42)';
      ctx.beginPath();
      ctx.moveTo(410, 316);
      ctx.lineTo(630, 316);
      ctx.lineTo(675, 455);
      ctx.lineTo(365, 455);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(ARENA_W / 2, 342, 340, 145, 0, 0.08, Math.PI - 0.08);
      ctx.stroke();
    };

    const drawHoopAndBackboard = () => {
      ctx.save();
      ctx.translate(hoopX, hoopY);
      ctx.scale(1.12, 1.12);

      // Heavy Steel Stanchion Post behind board
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(-10, -140, 20, 62);

      // Tempered Glass Backboard with Beveled Aluminum Frame
      ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-84, -104, 168, 108, 10);
      ctx.fill();
      ctx.stroke();

      // Inner Glass Sheen & Shooter's Square
      ctx.strokeStyle = '#FB923C';
      ctx.lineWidth = 3;
      ctx.strokeRect(-76, -96, 152, 92);

      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4;
      ctx.strokeRect(-30, -54, 60, 44);

      // Orange Rim Mounting Bracket
      ctx.fillStyle = '#C2410C';
      ctx.fillRect(-10, -8, 20, 10);

      // Diamond-Weave Nylon Net with Dynamic Ripple
      const topL = -RIM_HALF_W + 4;
      const topR = RIM_HALF_W - 4;
      const botL = -22 + netShiftX;
      const botR = 22 + netShiftX;
      const netH = 54 + netRipple * 10;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2.2;
      const strands = 6;
      for (let i = 0; i <= strands; i++) {
        const t = i / strands;
        const xTop = topL + (topR - topL) * t;
        const xBot = botL + (botR - botL) * t;
        const wave = Math.sin(elapsed * 22 + i) * netRipple * 4;
        ctx.beginPath();
        ctx.moveTo(xTop, 2);
        ctx.quadraticCurveTo((xTop + xBot) * 0.5 + wave, netH * 0.52, xBot + wave, netH);
        ctx.stroke();
      }
      for (const frac of [0.35, 0.68, 0.96]) {
        const lx = topL + (botL - topL) * frac;
        const rx = topR + (botR - topR) * frac;
        const y = frac * netH;
        ctx.beginPath();
        ctx.moveTo(lx, y);
        ctx.quadraticCurveTo(netShiftX * 0.5, y + netRipple * 4, rx, y);
        ctx.stroke();
      }

      // Metallic Rim Bar
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-RIM_HALF_W, 0);
      ctx.lineTo(RIM_HALF_W, 0);
      ctx.stroke();

      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-RIM_HALF_W, 0);
      ctx.lineTo(RIM_HALF_W, 0);
      ctx.stroke();

      ctx.restore();
    };

    const drawTexturedBasketball = (
      x: number,
      y: number,
      r: number,
      spin: number,
      isMoneyball: boolean
    ) => {
      ctx.save();
      ctx.translate(x, y);

      const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.35, 2, 0, 0, r);
      if (isMoneyball) {
        grad.addColorStop(0, '#FEF9C3');
        grad.addColorStop(0.55, '#FACC15');
        grad.addColorStop(1, '#B45309');
      } else {
        grad.addColorStop(0, '#FDBA74');
        grad.addColorStop(0.55, '#F97316');
        grad.addColorStop(1, '#9A3412');
      }

      ctx.fillStyle = grad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Classic rubber seam ribs
      ctx.rotate(spin);
      ctx.strokeStyle = isMoneyball ? '#78350F' : '#1E1B4B';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-r + 1, 0);
      ctx.lineTo(r - 1, 0);
      ctx.moveTo(0, -r + 1);
      ctx.lineTo(0, r - 1);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-r * 0.65, 0, r * 0.72, -0.78, 0.78);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.65, 0, r * 0.72, Math.PI - 0.78, Math.PI + 0.78);
      ctx.stroke();

      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins Hoops!` : 'Court Shootout Draw!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: HooperPlayer) => p.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = players
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((s, p) => s + p.score, 0);
        const teamB = players
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((s, p) => s + p.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (p) => p.id === 1 || p.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (p) => p.id === 2 || p.id === 4;
        } else {
          headline = `2v2 Hoops Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: '50-Second Hardwood Swish & Moneyball Shootout complete.',
        winningHumanIds,
        entries: players.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS`,
          numericScore: p.score,
          isWinner: isTeamWinner(p),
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
      netRipple *= Math.pow(0.06, dt);
      netShiftX *= Math.pow(0.05, dt);

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('SHOOT!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);

        // Hoop starts swaying gently in the second half for buzzer-beater excitement!
        const swayAmp = remaining < 30 ? Math.min(130, (30 - remaining) * 6.5) : 0;
        hoopX = HOOP_BASE_X + Math.sin(elapsed * 1.45) * swayAmp;
        hoopY = HOOP_BASE_Y + Math.cos(elapsed * 2.1) * (swayAmp > 40 ? 14 : 0);

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          if (p.isAi) {
            p.aiTimer -= dt;
            p.aimOffset = Math.sin(elapsed * 1.6 + p.id) * 0.28;
            if (p.aiTimer <= 0 && p.cooldown <= 0) {
              p.power = 0.64 + Math.random() * 0.22;
              shootBall(p);
              p.aiTimer = 0.8 + Math.random() * 0.45;
            }
          } else {
            const ctrl = readControls(p.id);
            if (Math.abs(ctrl.steer) > 0.08) {
              p.aimOffset = Math.max(-1, Math.min(1, p.aimOffset + ctrl.steer * dt * 1.8));
            } else if (!p.charging) {
              p.aimOffset *= Math.pow(0.25, dt);
            }

            if (ctrl.hold && p.cooldown <= 0) {
              p.charging = true;
              p.power = Math.min(1, p.power + dt * 1.15);
              if (p.power >= 0.99) {
                shootBall(p);
              }
            } else if (p.charging) {
              shootBall(p);
            }
          }
        }

        // Update basketball trajectories & rim/backboard physics
        for (let i = balls.length - 1; i >= 0; i--) {
          const b = balls[i];
          const prevY = b.y;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.vy += GRAVITY * dt;
          b.spin += b.vx * 0.015 * dt;

          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 10) b.trail.shift();

          const ballR = 17;

          // Backboard bounce check (centered behind rim slightly above)
          if (
            !b.bouncedBoard &&
            b.x > hoopX - 84 &&
            b.x < hoopX + 84 &&
            b.y > hoopY - 104 &&
            b.y < hoopY - 4 &&
            b.vy < 0 &&
            Math.abs(b.x - hoopX) > RIM_HALF_W + 6
          ) {
            b.bouncedBoard = true;
            b.vx *= -0.55;
            b.vy *= 0.65;
            soundEngine.playRimBounce();
          }

          // Left and right rim edge collisions
          for (const rx of [hoopX - RIM_HALF_W, hoopX + RIM_HALF_W]) {
            const dx = b.x - rx;
            const dy = b.y - hoopY;
            const dist = Math.hypot(dx, dy);
            if (dist < ballR + 5 && dist > 0.001) {
              b.bouncedRim = true;
              const nx = dx / dist;
              const ny = dy / dist;
              const dot = b.vx * nx + b.vy * ny;
              if (dot < 0) {
                b.vx = (b.vx - 2 * dot * nx) * 0.62;
                b.vy = (b.vy - 2 * dot * ny) * 0.62;
                b.x = rx + nx * (ballR + 6);
                b.y = hoopY + ny * (ballR + 6);
                soundEngine.playRimBounce();
              }
            }
          }

          // Check clean hoop scoring crossing rim plane downward
          if (
            !b.scored &&
            b.vy > 0 &&
            prevY <= hoopY + 4 &&
            b.y >= hoopY + 4 &&
            Math.abs(b.x - hoopX) < RIM_HALF_W - 6
          ) {
            b.scored = true;
            const owner = players.find((p) => p.id === b.ownerId);
            if (owner) {
              const isSwish = !b.bouncedRim;
              owner.streak = isSwish ? owner.streak + 1 : 1;
              const basePts = b.isMoneyball ? 5 : isSwish ? 3 : 2;
              const streakBonus = owner.streak >= 3 ? 1 : 0;
              const pts = basePts + streakBonus;
              owner.score += pts;

              netRipple = 1;
              netShiftX = Math.max(-14, Math.min(14, b.vx * 0.04));
              spawnBurst(hoopX, hoopY + 24, b.isMoneyball ? '#FACC15' : owner.color, 26);
              callouts.push({
                x: hoopX,
                y: hoopY - 46,
                text: b.isMoneyball
                  ? `+${pts} MONEYBALL!`
                  : isSwish
                    ? owner.streak >= 3
                      ? `+${pts} FIRE SWISH!`
                      : `+${pts} SWISH!`
                    : `+${pts} BUCKET!`,
                color: b.isMoneyball ? '#FDE047' : owner.color,
                life: 0.95,
              });
              soundEngine.playSwish(b.isMoneyball || isSwish);
              syncHud();
            }
          }

          if (b.y > ARENA_H + 40 || b.x < -60 || b.x > ARENA_W + 60) {
            if (!b.scored) {
              const owner = players.find((p) => p.id === b.ownerId);
              if (owner) owner.streak = 0;
            }
            balls.splice(i, 1);
          }
        }

        hudSyncTimer += dt;
        if (hudSyncTimer >= 0.25) {
          hudSyncTimer = 0;
          setTimeLeft(Math.ceil(remaining));
        }

        if (remaining <= 0) {
          setTimeLeft(0);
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
        c.y -= 30 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0D0814',
        mid: '#431407',
        bottom: '#78350F',
      });
      drawCourtArena(stage);

      // Draw Player Stations & Shot Arc Previews
      for (const p of players) {
        if (!p.isAi) {
          const previewPower = p.charging ? Math.max(0.25, p.power) : 0.74;
          const { vx, vy } = computeLaunchVelocity(p, previewPower);
          const sweetSpot = p.power >= 0.62 && p.power <= 0.86;
          ctx.save();
          ctx.strokeStyle = p.charging ? (sweetSpot ? '#4ADE80' : '#FACC15') : p.color;
          ctx.globalAlpha = p.charging ? 0.8 : 0.32;
          ctx.lineWidth = p.charging ? 3.2 : 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          for (let step = 0; step <= 14; step++) {
            const st = step * 0.048;
            const px = p.baseX + vx * st;
            const py = p.baseY - 22 + vy * st + 0.5 * GRAVITY * st * st;
            if (step === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();

          // Curved power gauge beside shooter pedestal
          if (p.charging) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
            ctx.fillRect(p.baseX + 28, p.baseY - 56, 12, 64);
            ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
            ctx.fillRect(p.baseX + 28, p.baseY - 46, 12, 18);
            ctx.fillStyle = sweetSpot ? '#4ADE80' : '#FACC15';
            ctx.fillRect(p.baseX + 30, p.baseY + 6 - p.power * 60, 8, p.power * 60);
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(p.baseX + 28, p.baseY - 56, 12, 64);
          }
        }

        // Player Court Marker Circle & Ready Ball
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(p.baseX, p.baseY + 8, 28, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const nextMoney = (p.shotsTaken + 1) % 4 === 0;
        drawTexturedBasketball(p.baseX, p.baseY - 12, 19, elapsed * 1.5, nextMoney);
      }

      // Draw balls behind hoop if descending or before rim, then hoop, then front balls
      for (const b of balls) {
        for (let i = 0; i < b.trail.length; i++) {
          ctx.save();
          ctx.globalAlpha = ((i + 1) / b.trail.length) * 0.38;
          ctx.fillStyle = b.isMoneyball ? '#FACC15' : b.color;
          ctx.beginPath();
          ctx.arc(b.trail[i].x, b.trail[i].y, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        drawTexturedBasketball(b.x, b.y, 21, b.spin, b.isMoneyball);
      }

      drawHoopAndBackboard();

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 1.6);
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
        ctx.strokeStyle = '#0D0814';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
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
    const hud = hudPlayers.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} aim and shoot basketball`}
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
          <CircleDot className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {pressed ? 'Release!' : 'Shoot!'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Basketball Hoops"
        subtitle="Hold corner / Space into the green power zone to drain swishes & golden Moneyballs!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-orange-200 shadow-xs">
              <Timer className="h-3 w-3 text-orange-400" />
              {timeLeft}s
            </span>
            {hudPlayers.map((p) => (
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
                {p.streak >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(251,146,60,0.85)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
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
          gameTitle="Basketball Hoops"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Basketball Hoops"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
