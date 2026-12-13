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
  team: 'A' | 'B';
  color: string;
  baseX: number;
  baseY: number;
  aimOffset: number;
  power: number;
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
  isFire: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  bouncedRim: boolean;
  bouncedBoard: boolean;
  scored: boolean;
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

const MATCH_DURATION = 50;
const GRAVITY = 880;
const RIM_HALF_W = 46;

export const BasketballHoopsGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const [isPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth * 1.05 : false
  );
  const ARENA_W = isPortrait ? 640 : 1020;
  const ARENA_H = isPortrait ? 860 : 580;
  const HOOP_BASE_X = ARENA_W / 2;
  const HOOP_BASE_Y = isPortrait ? 245 : 176;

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
    padHoldRef.current = {};
    padSteerRef.current = {};
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const isTeamMode = selectedMode === '2v2' && total === 4;

    const players: HooperPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const team: 'A' | 'B' = slot.id === 1 || slot.id === 3 ? 'A' : 'B';
      const minX = isPortrait ? 115 : 165;
      const maxX = ARENA_W - minX;
      const spreadX = total > 1 ? minX + ((maxX - minX) / (total - 1)) * idx : ARENA_W / 2;
      const baseFloorY = isPortrait ? 662 : 478;
      const arcY = baseFloorY - Math.abs(spreadX - ARENA_W / 2) * 0.06;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        team,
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
    let hoopGlow = 0;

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
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      if (particles.length > 90) particles.splice(0, particles.length - 90);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 75 + Math.random() * 235;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 55,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.45 + Math.random() * 0.35,
          size: 3.5 + Math.random() * 4,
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
      const targetX = hoopX + p.aimOffset * 68;
      const targetY = hoopY - 10;
      const flightT = 0.72 + (1 - Math.max(0.2, Math.min(1, powerVal))) * 0.24;
      const speedScale = 0.72 + powerVal * 0.42;
      const vx = ((targetX - p.baseX) / flightT) * speedScale;
      const vy =
        ((targetY - (p.baseY - 22) - 0.5 * GRAVITY * flightT * flightT) / flightT) *
        (0.94 + powerVal * 0.14);
      return { vx, vy };
    };

    const shootBall = (p: HooperPlayer) => {
      const { vx, vy } = computeLaunchVelocity(p, Math.max(0.25, p.power));
      p.shotsTaken += 1;
      const isMoneyball = p.shotsTaken % 4 === 0;
      const isFire = p.streak >= 2;
      if (balls.length >= 16) balls.shift();
      balls.push({
        ownerId: p.id,
        color: p.color,
        isMoneyball,
        isFire,
        x: p.baseX,
        y: p.baseY - 24,
        vx,
        vy,
        spin: 0,
        bouncedRim: false,
        bouncedBoard: false,
        scored: false,
        trail: [],
      });
      p.charging = false;
      p.power = 0;
      p.cooldown = 0.38;
      soundEngine.playDiscThrow();
    };

    const drawCourtArena = (stage: StageFrame) => {
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vr = stage.visibleRight;
      const vb = stage.visibleBottom;
      const vw = stage.visibleW;
      const floorTop = HOOP_BASE_Y + 132;

      const wall = ctx.createLinearGradient(0, vt, 0, floorTop);
      wall.addColorStop(0, '#0D0814');
      wall.addColorStop(0.6, '#2A120A');
      wall.addColorStop(1, '#431407');
      ctx.fillStyle = wall;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vl + vw, vt);
      ctx.lineTo(vl + vw, floorTop);
      ctx.lineTo(vl, floorTop);
      ctx.closePath();
      ctx.fill();

      // Overhead Championship Spotlights
      for (const lx of [ARENA_W * 0.2, ARENA_W * 0.5, ARENA_W * 0.8]) {
        const beam = ctx.createRadialGradient(lx, vt + 15, 10, lx, floorTop - 60, 240);
        beam.addColorStop(0, 'rgba(253, 224, 71, 0.17)');
        beam.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.arc(lx, floorTop - 90, 240, 0, Math.PI * 2);
        ctx.fill();
      }

      // Curved Bleacher Tier & Animated Crowd
      const bleacherTop = floorTop - 108;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.moveTo(vl, bleacherTop);
      ctx.lineTo(vl + vw, bleacherTop);
      ctx.lineTo(vl + vw, bleacherTop + 110);
      ctx.lineTo(vl, bleacherTop + 110);
      ctx.closePath();
      ctx.fill();
      const crowdCols = Math.ceil(vw / 18);
      for (let i = 0; i < crowdCols; i++) {
        const cx = vl + i * 18 + 9;
        const cy = bleacherTop + 20 + (i % 3) * 26 + Math.sin(elapsed * 4.5 + i) * 2.5;
        ctx.fillStyle =
          i % 8 === 0 ? '#FB923C' : i % 6 === 0 ? '#FACC15' : i % 7 === 0 ? '#38BDF8' : '#334155';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Polished Maple Hardwood Court
      const wood = ctx.createLinearGradient(0, floorTop, 0, vb);
      wood.addColorStop(0, '#B45309');
      wood.addColorStop(0.45, '#D97706');
      wood.addColorStop(1, '#78350F');
      ctx.fillStyle = wood;
      ctx.beginPath();
      ctx.moveTo(vl, floorTop);
      ctx.lineTo(vl + vw, floorTop);
      ctx.lineTo(vl + vw, vb);
      ctx.lineTo(vl, vb);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(69, 26, 3, 0.25)';
      ctx.lineWidth = 1.6;
      for (let py = floorTop + 20; py < vb; py += 26) {
        ctx.beginPath();
        ctx.moveTo(vl, py);
        ctx.lineTo(vr, py);
        ctx.stroke();
      }

      // Painted Key & 3-Point Arc
      ctx.fillStyle = 'rgba(153, 27, 27, 0.44)';
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2 - 115, floorTop);
      ctx.lineTo(ARENA_W / 2 + 115, floorTop);
      ctx.lineTo(ARENA_W / 2 + 165, floorTop + 146);
      ctx.lineTo(ARENA_W / 2 - 165, floorTop + 146);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(ARENA_W / 2, floorTop + 26, Math.min(340, ARENA_W * 0.42), 148, 0, 0.08, Math.PI - 0.08);
      ctx.stroke();
    };

    const drawHoopAndBackboard = () => {
      const traceCurvedPanel = (x: number, y: number, w: number, h: number, r: number) => {
        const cr = Math.min(r, w * 0.45, h * 0.45);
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
      };

      ctx.save();
      ctx.translate(hoopX, hoopY);
      const hoopScale = isPortrait ? 1.44 : 1.38;
      ctx.scale(hoopScale, hoopScale);

      // Sculpted Angled Steel Truss Arms supporting Backboard (no plain rectangular block!)
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-26, -118);
      ctx.quadraticCurveTo(0, -148, 26, -118);
      ctx.moveTo(0, -142);
      ctx.lineTo(0, -96);
      ctx.stroke();

      // Hot-streak rim glow behind backboard when swish recently scored
      if (hoopGlow > 0.05) {
        const hg = ctx.createRadialGradient(0, -30, 14, 0, -30, 128);
        hg.addColorStop(0, `rgba(250, 204, 21, ${0.42 * hoopGlow})`);
        hg.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, -30, 128, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tempered Acrylic Glass Backboard
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 4.5;
      traceCurvedPanel(-86, -106, 172, 110, 14);
      ctx.fill();
      ctx.stroke();

      // Diagonal Glass Glint
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.moveTo(-66, -102);
      ctx.lineTo(-32, -102);
      ctx.lineTo(-68, 0);
      ctx.lineTo(-82, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = hoopGlow > 0.2 ? '#FACC15' : '#FB923C';
      ctx.lineWidth = 3.2;
      traceCurvedPanel(-78, -98, 156, 94, 9);
      ctx.stroke();

      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4.2;
      traceCurvedPanel(-31, -56, 62, 46, 5);
      ctx.stroke();

      // Sculpted Rim Flange
      ctx.fillStyle = '#C2410C';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      traceCurvedPanel(-12, -10, 24, 13, 5);
      ctx.fill();
      ctx.stroke();

      // Dynamic Diamond-Weave Nylon Net
      const topL = -RIM_HALF_W + 4;
      const topR = RIM_HALF_W - 4;
      const botL = -24 + netShiftX;
      const botR = 24 + netShiftX;
      const netH = 58 + netRipple * 12;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 2.4;
      const strands = 7;
      for (let i = 0; i <= strands; i++) {
        const t = i / strands;
        const xTop = topL + (topR - topL) * t;
        const xBot = botL + (botR - botL) * t;
        const wave = Math.sin(elapsed * 22 + i) * netRipple * 4.5;
        ctx.beginPath();
        ctx.moveTo(xTop, 2);
        ctx.quadraticCurveTo((xTop + xBot) * 0.5 + wave, netH * 0.52, xBot + wave, netH);
        ctx.stroke();
      }
      for (const frac of [0.32, 0.66, 0.96]) {
        const lx = topL + (botL - topL) * frac;
        const rx = topR + (botR - topR) * frac;
        const y = frac * netH;
        ctx.beginPath();
        ctx.moveTo(lx, y);
        ctx.quadraticCurveTo(netShiftX * 0.5, y + netRipple * 4.5, rx, y);
        ctx.stroke();
      }

      // Metallic Rim Ring Bar
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-RIM_HALF_W, 0);
      ctx.lineTo(RIM_HALF_W, 0);
      ctx.stroke();

      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 6;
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
      isMoneyball: boolean,
      isFire = false
    ) => {
      ctx.save();
      ctx.translate(x, y);

      if (isFire) {
        const fg = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.65);
        fg.addColorStop(0, 'rgba(250, 204, 21, 0.65)');
        fg.addColorStop(0.55, 'rgba(249, 115, 22, 0.36)');
        fg.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
        ctx.fill();
      }

      const grad = ctx.createRadialGradient(-r * 0.34, -r * 0.36, 2, 0, 0, r);
      if (isMoneyball) {
        grad.addColorStop(0, '#FEF9C3');
        grad.addColorStop(0.5, '#FACC15');
        grad.addColorStop(1, '#B45309');
      } else {
        grad.addColorStop(0, '#FED7AA');
        grad.addColorStop(0.5, '#F97316');
        grad.addColorStop(1, '#9A3412');
      }

      ctx.fillStyle = grad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.rotate(spin);
      ctx.strokeStyle = isMoneyball ? '#78350F' : '#1E1B4B';
      ctx.lineWidth = 2;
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

      if (isTeamMode) {
        const teamA = players.filter((p) => p.team === 'A').reduce((s, p) => s + p.score, 0);
        const teamB = players.filter((p) => p.team === 'B').reduce((s, p) => s + p.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (p) => p.team === 'A';
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (p) => p.team === 'B';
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
          name: isTeamMode ? `${p.name} (Team ${p.team})` : p.name,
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
      hoopGlow = Math.max(0, hoopGlow - dt * 1.5);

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
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);

        const swayAmp = remaining < 30 ? Math.min(isPortrait ? 100 : 135, (30 - remaining) * 6.2) : 0;
        hoopX = HOOP_BASE_X + Math.sin(elapsed * 1.45) * swayAmp;
        hoopY = HOOP_BASE_Y + Math.cos(elapsed * 2.1) * (swayAmp > 40 ? 15 : 0);

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          if (p.isAi) {
            p.aiTimer -= dt;
            p.aimOffset = Math.sin(elapsed * 1.6 + p.id) * 0.25;
            if (p.aiTimer <= 0 && p.cooldown <= 0) {
              p.power = 0.65 + Math.random() * 0.2;
              shootBall(p);
              p.aiTimer = 0.78 + Math.random() * 0.44;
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

        for (let i = balls.length - 1; i >= 0; i--) {
          const b = balls[i];
          const prevY = b.y;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.vy += GRAVITY * dt;
          b.spin += b.vx * 0.015 * dt;

          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 12) b.trail.shift();

          if (b.isFire && Math.random() < 0.5) {
            spawnBurst(b.x, b.y, '#F97316', 1);
          }

          const ballR = 23;

          if (
            !b.bouncedBoard &&
            b.x > hoopX - 88 &&
            b.x < hoopX + 88 &&
            b.y > hoopY - 108 &&
            b.y < hoopY - 4 &&
            b.vy < 0 &&
            Math.abs(b.x - hoopX) > RIM_HALF_W + 6
          ) {
            b.bouncedBoard = true;
            b.vx *= -0.55;
            b.vy *= 0.65;
            soundEngine.playRimBounce();
          }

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

          if (
            !b.scored &&
            b.vy > 0 &&
            prevY <= hoopY + 5 &&
            b.y >= hoopY + 5 &&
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
              hoopGlow = 1;
              spawnBurst(hoopX, hoopY + 24, b.isMoneyball ? '#FACC15' : owner.color, 28);
              if (callouts.length >= 14) callouts.shift();
              callouts.push({
                x: hoopX,
                y: hoopY - 48,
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

      for (const p of players) {
        const isFireHot = p.streak >= 2;
        if (isFireHot) {
          const fireAura = ctx.createRadialGradient(p.baseX, p.baseY - 4, 8, p.baseX, p.baseY - 4, 48);
          fireAura.addColorStop(0, 'rgba(250, 204, 21, 0.45)');
          fireAura.addColorStop(0.6, 'rgba(249, 115, 22, 0.22)');
          fireAura.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = fireAura;
          ctx.beginPath();
          ctx.arc(p.baseX, p.baseY - 4, 48, 0, Math.PI * 2);
          ctx.fill();
        }

        if (!p.isAi) {
          const previewPower = p.charging ? Math.max(0.25, p.power) : 0.74;
          const { vx, vy } = computeLaunchVelocity(p, previewPower);
          const sweetSpot = p.power >= 0.62 && p.power <= 0.86;
          ctx.save();
          ctx.strokeStyle = p.charging ? (sweetSpot ? '#4ADE80' : '#FACC15') : p.color;
          ctx.globalAlpha = p.charging ? 0.85 : 0.36;
          ctx.lineWidth = p.charging ? 3.8 : 2.2;
          ctx.setLineDash([7, 6]);
          ctx.beginPath();
          for (let step = 0; step <= 14; step++) {
            const st = step * 0.048;
            const px = p.baseX + vx * st;
            const py = p.baseY - 24 + vy * st + 0.5 * GRAVITY * st * st;
            if (step === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();

          // Radial Curved Power Meter around Ready Ball (no boxy bars!)
          if (p.charging) {
            ctx.save();
            const arcR = 42;
            ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.arc(p.baseX, p.baseY - 12, arcR, Math.PI * 0.85, Math.PI * 2.15);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(74, 222, 128, 0.4)';
            ctx.lineWidth = 8.5;
            ctx.beginPath();
            ctx.arc(p.baseX, p.baseY - 12, arcR, Math.PI * 0.85 + Math.PI * 1.3 * 0.62, Math.PI * 0.85 + Math.PI * 1.3 * 0.86);
            ctx.stroke();

            ctx.strokeStyle = sweetSpot ? '#4ADE80' : p.power > 0.86 ? '#EF4444' : '#FACC15';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.arc(p.baseX, p.baseY - 12, arcR, Math.PI * 0.85, Math.PI * 0.85 + Math.PI * 1.3 * p.power);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Player Court Marker Circle & Ready Ball
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = isTeamMode ? (p.team === 'A' ? '#38BDF8' : '#FB7185') : p.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(p.baseX, p.baseY + 10, 38, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const nextMoney = (p.shotsTaken + 1) % 4 === 0;
        drawTexturedBasketball(p.baseX, p.baseY - 14, 25, elapsed * 1.5, nextMoney, isFireHot);

        ctx.save();
        ctx.font = '900 12px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.5;
        const lbl = p.isAi ? 'AI' : isTeamMode ? `P${p.id}·${p.team}` : `P${p.id}`;
        ctx.strokeText(lbl, p.baseX, p.baseY + 29);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(lbl, p.baseX, p.baseY + 29);
        ctx.restore();
      }

      for (const b of balls) {
        for (let i = 0; i < b.trail.length; i++) {
          ctx.save();
          ctx.globalAlpha = ((i + 1) / b.trail.length) * (b.isFire ? 0.52 : 0.38);
          ctx.fillStyle = b.isFire ? '#F97316' : b.isMoneyball ? '#FACC15' : b.color;
          ctx.beginPath();
          ctx.arc(b.trail[i].x, b.trail[i].y, b.isFire ? 14 : 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        drawTexturedBasketball(b.x, b.y, 27, b.spin, b.isMoneyball, b.isFire);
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
        ctx.font = '900 24px "Outfit", sans-serif';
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
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [ARENA_H, ARENA_W, HOOP_BASE_X, HOOP_BASE_Y, isPortrait, matchSeed, onMatchComplete, playerCount, selectedMode]);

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
    padSteerRef.current[slotId] = Math.abs(dx) > 12 ? Math.max(-1, Math.min(1, dx / 36)) : 0;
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
          {pressed ? 'Release!' : `${hud.score} pts`}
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
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(251,146,60,0.85)]">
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
