import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface DartPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  aimX: number;
  aimY: number;
  swayPhase: number;
  cooldown: number;
  score: number;
  streak: number;
  bestStreak: number;
  bullseyes: number;
  bestThrow: number;
  throws: number;
  rackScores: number[];
  aiNextThrow: number;
  aiTargetX: number;
  aiTargetY: number;
}

interface FlyingDart {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
}

interface PinnedDart {
  id: number;
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  x: number;
  y: number;
  wobble: number;
  angle: number;
}

interface DartParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

const ARENA_W = 820;
const ARENA_H = 560;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;
const BOARD_X = ARENA_W / 2;
const BOARD_Y = ARENA_H / 2 + 4;
const OUTER_R = 264;
const SCORING_R = 216;

const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 10;
  let padTop = 8;
  let padBot = cssW >= 640 ? 124 : 114;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 244);
    const wingH = Math.max(1, cssH - 16);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 122 : 114;
    const bandW = Math.max(1, cssW - 20);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 124 : 114;
      padTop = 8;
      padBot = 8;
    } else {
      padSide = 10;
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

function evaluateDartHit(x: number, y: number): {
  points: number;
  label: string;
  tier: 'single' | 'double' | 'triple' | 'bull';
} {
  const dx = x - BOARD_X;
  const dy = y - BOARD_Y;
  const dist = Math.hypot(dx, dy);

  if (dist <= SCORING_R * 0.072) {
    return { points: 50, label: 'BULLSEYE +50', tier: 'bull' };
  }
  if (dist <= SCORING_R * 0.155) {
    return { points: 25, label: 'OUTER BULL +25', tier: 'bull' };
  }
  if (dist > SCORING_R) {
    return { points: 0, label: 'MISS', tier: 'single' };
  }

  let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;
  const sectorIdx = Math.floor(((deg + 9) % 360) / 18);
  const baseVal = SECTORS[sectorIdx];

  if (dist >= SCORING_R * 0.54 && dist <= SCORING_R * 0.64) {
    return { points: baseVal * 3, label: `T${baseVal} +${baseVal * 3}`, tier: 'triple' };
  }
  if (dist >= SCORING_R * 0.89 && dist <= SCORING_R) {
    return { points: baseVal * 2, label: `D${baseVal} +${baseVal * 2}`, tier: 'double' };
  }
  return { points: baseVal, label: `${baseVal}`, tier: 'single' };
}

export const DartsGame: React.FC<ActiveGameProps> = ({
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
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<DartPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padThrowQueueRef = useRef<Record<number, boolean>>({});
  const canvasPointerRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: BOARD_X,
    y: BOARD_Y - SCORING_R * 0.59,
  });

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
    setIsFeverHud(false);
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
    const ocheCorners: Record<number, { x: number; y: number }> =
      playerCount === 1
        ? {
            1: { x: ARENA_W * 0.5, y: ARENA_H - 36 },
            2: { x: ARENA_W - 85, y: 56 },
          }
        : playerCount === 2
          ? {
              1: { x: 96, y: ARENA_H - 46 },
              2: { x: ARENA_W - 96, y: 56 },
            }
          : {
              1: { x: 96, y: ARENA_H - 46 },
              2: { x: ARENA_W - 96, y: ARENA_H - 46 },
              3: { x: 96, y: 56 },
              4: { x: ARENA_W - 96, y: 56 },
            };

    const players: DartPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        aimX: BOARD_X + (idx % 2 === 0 ? -48 : 48),
        aimY: BOARD_Y - 76,
        swayPhase: idx * 1.7,
        cooldown: 0.2,
        score: 0,
        streak: 0,
        bestStreak: 0,
        bullseyes: 0,
        bestThrow: 0,
        throws: 0,
        rackScores: [],
        aiNextThrow: 0.65 + Math.random() * 0.45,
        aiTargetX: BOARD_X,
        aiTargetY: BOARD_Y - SCORING_R * 0.59,
      };
    });

    let nextPinId = 1;
    let feverTriggered = false;
    let screenShake = 0;
    const flying: FlyingDart[] = [];
    const pinned: PinnedDart[] = [];
    const particles: DartParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];
    const dustMotes = Array.from({ length: 28 }, (_, i) => ({
      x: 90 + ((i * 113) % (ARENA_W - 180)),
      y: 44 + ((i * 89) % (ARENA_H - 88)),
      r: 1.8 + (i % 3) * 1.0,
      phase: i * 0.7,
    }));

    let countdownTimer = 2.0;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, rackScores: [...p.rackScores] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 215;
        const life = 0.36 + Math.random() * 0.32;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FDE047' : color,
          life,
          maxLife: life,
          size: 3.2 + Math.random() * 4.2,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 104) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x, y, r: 12, maxR, color, life: 0.38 });
    };

    const throwDart = (p: DartPlayer) => {
      if (p.cooldown > 0) return;
      p.cooldown = 0.5;
      p.throws += 1;

      const jitter = p.isAi ? 25 : 10;
      const spreadX = (Math.random() - 0.5) * jitter;
      const spreadY = (Math.random() - 0.5) * jitter;
      const oche = ocheCorners[p.id] ?? { x: ARENA_W / 2, y: ARENA_H - 40 };

      flying.push({
        ownerId: p.id,
        color: p.color,
        startX: oche.x,
        startY: oche.y,
        targetX: Math.max(BOARD_X - OUTER_R + 14, Math.min(BOARD_X + OUTER_R - 14, p.aimX + spreadX)),
        targetY: Math.max(BOARD_Y - OUTER_R + 14, Math.min(BOARD_Y + OUTER_R - 14, p.aimY + spreadY)),
        progress: 0,
      });
      soundEngine.playDartThrow();
    };

    const drawDartHallBackground = (cssW: number, cssH: number, clutch: boolean) => {
      const wallGrad = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.42,
        40,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      wallGrad.addColorStop(0, clutch ? '#5B2218' : '#4A2515');
      wallGrad.addColorStop(0.55, '#29130C');
      wallGrad.addColorStop(1, '#100705');
      ctx.fillStyle = wallGrad;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      for (let x = 40; x < cssW; x += 88) {
        ctx.strokeStyle = 'rgba(0,0,0,0.36)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cssH);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(245,158,11,0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 2, 0);
        ctx.lineTo(x + 2, cssH);
        ctx.stroke();
      }

      const cone = ctx.createLinearGradient(cssW * 0.5, 0, cssW * 0.5, cssH);
      cone.addColorStop(0, clutch ? 'rgba(250, 204, 21, 0.34)' : 'rgba(253, 224, 71, 0.22)');
      cone.addColorStop(0.65, 'rgba(251, 191, 36, 0.08)');
      cone.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(cssW * 0.5 - 70, 0);
      ctx.lineTo(cssW * 0.5 + 70, 0);
      ctx.lineTo(cssW * 0.5 + cssW * 0.44, cssH);
      ctx.lineTo(cssW * 0.5 - cssW * 0.44, cssH);
      ctx.closePath();
      ctx.fill();
    };

    const drawDartboard = (clutch: boolean) => {
      ctx.save();
      ctx.translate(BOARD_X, BOARD_Y);

      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.arc(8, 12, OUTER_R + 20, 0, Math.PI * 2);
      ctx.fill();

      if (clutch) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.46 + Math.sin(elapsed * 8) * 0.2})`;
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.arc(0, 0, OUTER_R + 22, 0, Math.PI * 2);
        ctx.stroke();
      }

      const bezelGrad = ctx.createLinearGradient(-OUTER_R, -OUTER_R, OUTER_R, OUTER_R);
      bezelGrad.addColorStop(0, '#92400E');
      bezelGrad.addColorStop(0.5, '#451A03');
      bezelGrad.addColorStop(1, '#1C0A00');
      ctx.fillStyle = bezelGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_R + 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = clutch ? '#FDE047' : '#F59E0B';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_R + 7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#0F1117';
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_R, 0, Math.PI * 2);
      ctx.fill();

      const sliceRad = (Math.PI * 2) / 20;
      for (let i = 0; i < 20; i++) {
        const startA = -Math.PI / 2 - sliceRad / 2 + i * sliceRad;
        const endA = startA + sliceRad;
        const even = i % 2 === 0;

        ctx.fillStyle = even ? '#14171F' : '#F4E8CC';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, SCORING_R, startA, endA);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = even ? '#DC2626' : '#15803D';
        ctx.beginPath();
        ctx.arc(0, 0, SCORING_R, startA, endA);
        ctx.arc(0, 0, SCORING_R * 0.89, endA, startA, true);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = even ? '#DC2626' : '#15803D';
        ctx.beginPath();
        ctx.arc(0, 0, SCORING_R * 0.64, startA, endA);
        ctx.arc(0, 0, SCORING_R * 0.54, endA, startA, true);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(startA) * (SCORING_R * 0.155), Math.sin(startA) * (SCORING_R * 0.155));
        ctx.lineTo(Math.cos(startA) * SCORING_R, Math.sin(startA) * SCORING_R);
        ctx.stroke();

        const midA = startA + sliceRad / 2;
        const numR = (OUTER_R + SCORING_R) / 2;
        ctx.save();
        ctx.fillStyle = clutch ? '#FDE047' : '#F8FAFC';
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(SECTORS[i]), Math.cos(midA) * numR, Math.sin(midA) * numR);
        ctx.restore();
      }

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      for (const frac of [1.0, 0.89, 0.64, 0.54]) {
        ctx.beginPath();
        ctx.arc(0, 0, SCORING_R * frac, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#15803D';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, SCORING_R * 0.155, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const bullGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, SCORING_R * 0.072);
      bullGrad.addColorStop(0, '#FCA5A5');
      bullGrad.addColorStop(0.5, '#EF4444');
      bullGrad.addColorStop(1, '#991B1B');
      ctx.fillStyle = bullGrad;
      ctx.beginPath();
      ctx.arc(0, 0, SCORING_R * 0.072, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const sheen = ctx.createRadialGradient(-60, -90, 14, 0, 0, OUTER_R);
      sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
      sheen.addColorStop(0.55, 'rgba(255,255,255,0.02)');
      sheen.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = sheen;
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_R, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawFeatheredDart = (
      x: number,
      y: number,
      scale: number,
      angle: number,
      color: string,
      wobble: number,
      isFlying: boolean
    ) => {
      ctx.save();
      ctx.translate(x, y);
      if (!isFlying) {
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.beginPath();
        ctx.ellipse(9, 10, 14 * scale, 4.5 * scale, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const sway = wobble > 0 ? Math.sin(wobble * 48) * wobble * 0.42 : 0;
      ctx.rotate(angle + sway);
      ctx.scale(scale, scale);

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -10);
      ctx.stroke();

      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -10);
      ctx.stroke();

      const barrel = ctx.createLinearGradient(-4.5, -10, 4.5, -26);
      barrel.addColorStop(0, '#FEF08A');
      barrel.addColorStop(0.5, '#D97706');
      barrel.addColorStop(1, '#78350F');
      ctx.fillStyle = barrel;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-2.5, -10);
      ctx.quadraticCurveTo(-5, -18, -3.4, -27);
      ctx.lineTo(3.4, -27);
      ctx.quadraticCurveTo(5, -18, 2.5, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const shaftGrad = ctx.createLinearGradient(-2.5, -42, 2.5, -27);
      shaftGrad.addColorStop(0, '#FFFFFF');
      shaftGrad.addColorStop(0.45, color);
      shaftGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = shaftGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-2.4, -27);
      ctx.lineTo(-1.8, -42);
      ctx.lineTo(1.8, -42);
      ctx.lineTo(2.4, -27);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -35);
      ctx.quadraticCurveTo(-11, -44, -13, -51);
      ctx.lineTo(-8, -62);
      ctx.lineTo(0, -55);
      ctx.lineTo(8, -62);
      ctx.lineTo(13, -51);
      ctx.quadraticCurveTo(11, -44, 0, -35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -37);
      ctx.lineTo(0, -56);
      ctx.stroke();

      ctx.restore();
    };

    const drawReticle = (p: DartPlayer) => {
      ctx.save();
      ctx.translate(p.aimX, p.aimY);
      ctx.scale(1.42, 1.42);
      const ready = p.cooldown <= 0;

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(0, 0, ready ? 16 : 11, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = ready ? p.color : 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, ready ? 16 : 11, 0, Math.PI * 2);
      ctx.stroke();

      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(dx * 7, dy * 7);
        ctx.lineTo(dx * 22, dy * 22);
        ctx.stroke();

        ctx.strokeStyle = ready ? p.color : 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(dx * 7, dy * 7);
        ctx.lineTo(dx * 22, dy * 22);
        ctx.stroke();
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#090514';
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -28, 17, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '900 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p.color;
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, -27.5);
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins at the Oche!` : 'Darts Showdown Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: DartPlayer) => p.score === topScore;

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
          headline = `2v2 Oche Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const topDart = Math.max(...players.map((p) => p.bestThrow));
      const totalBulls = players.reduce((s, p) => s + p.bullseyes, 0);
      const peakStreak = Math.max(...players.map((p) => p.bestStreak));

      const matchResult: MatchResult = {
        headline,
        subline: '45-Second Championship Bristle Board Showdown complete.',
        highlights: [
          `Best Dart: ${topDart} PTS`,
          `Bullseyes: ${totalBulls}`,
          `Peak Streak: ${peakStreak}`,
        ],
        winningHumanIds,
        entries: players
          .slice()
          .sort((a, b) => b.score - a.score)
          .map((p) => ({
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

    const toArenaPoint = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const safe = computeSafeStage(Math.max(1, rect.width), Math.max(1, rect.height), playerCount);
      return {
        x: (clientX - rect.left - safe.offsetX) / safe.scaleView,
        y: (clientY - rect.top - safe.offsetY) / safe.scaleView,
      };
    };

    const onCanvasDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      if (playerCount !== 1 || countdownTimer > 0 || isPausedRef.current || finished) return;
      const pt = toArenaPoint(e.clientX, e.clientY);
      canvasPointerRef.current = { active: true, x: pt.x, y: pt.y };
      const p1 = players[0];
      if (p1) {
        const dx = pt.x - BOARD_X;
        const dy = pt.y - BOARD_Y;
        const d = Math.hypot(dx, dy);
        if (d <= SCORING_R + 28) {
          p1.aimX = pt.x;
          p1.aimY = pt.y;
          throwDart(p1);
        }
      }
    };
    const onCanvasMove = (e: PointerEvent) => {
      if (playerCount !== 1 || countdownTimer > 0 || isPausedRef.current || finished) return;
      const pt = toArenaPoint(e.clientX, e.clientY);
      const dx = pt.x - BOARD_X;
      const dy = pt.y - BOARD_Y;
      const d = Math.hypot(dx, dy);
      if (d <= SCORING_R + 30) {
        canvasPointerRef.current.x = pt.x;
        canvasPointerRef.current.y = pt.y;
        const p1 = players[0];
        if (p1) {
          p1.aimX = pt.x;
          p1.aimY = pt.y;
        }
      }
    };
    const onCanvasUp = () => {
      canvasPointerRef.current.active = false;
    };

    canvas.addEventListener('pointerdown', onCanvasDown);
    canvas.addEventListener('pointermove', onCanvasMove);
    window.addEventListener('pointerup', onCanvasUp);

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;
      screenShake = Math.max(0, screenShake - dt * 2.5);

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('THROW!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const clutch = remaining <= FEVER_THRESHOLD;
        if (clutch && !feverTriggered) {
          feverTriggered = true;
          setIsFeverHud(true);
          soundEngine.playFrenzyAlert();
        }
        const keys = keysHeldRef.current;

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          p.swayPhase += dt * (clutch ? 2.15 : 1.75);

          if (p.isAi) {
            const wobbleX = Math.sin(p.swayPhase * 1.4) * 32;
            const wobbleY = Math.cos(p.swayPhase * 1.1) * 24;
            p.aimX += (p.aiTargetX + wobbleX - p.aimX) * Math.min(1, dt * 4.5);
            p.aimY += (p.aiTargetY + wobbleY - p.aimY) * Math.min(1, dt * 4.5);
            p.aiNextThrow -= dt;
            if (p.aiNextThrow <= 0) {
              throwDart(p);
              p.aiNextThrow = clutch ? 0.65 + Math.random() * 0.25 : 0.85 + Math.random() * 0.32;
              if (Math.random() < 0.35) {
                p.aiTargetX = BOARD_X;
                p.aiTargetY = Math.random() < 0.5 ? BOARD_Y : BOARD_Y - SCORING_R * 0.59;
              } else {
                p.aiTargetX = BOARD_X + (Math.random() - 0.5) * 40;
                p.aiTargetY = BOARD_Y - SCORING_R * 0.59 + (Math.random() - 0.5) * 22;
              }
            }
          } else {
            let kx = 0;
            let ky = 0;
            if (p.id === 1) {
              if (keys.has('a') || (playerCount === 1 && keys.has('arrowleft'))) kx -= 1;
              if (keys.has('d') || (playerCount === 1 && keys.has('arrowright'))) kx += 1;
              if (keys.has('w') || (playerCount === 1 && keys.has('arrowup'))) ky -= 1;
              if (keys.has('s') || (playerCount === 1 && keys.has('arrowdown'))) ky += 1;
            } else if (p.id === 2) {
              if (keys.has('arrowleft')) kx -= 1;
              if (keys.has('arrowright')) kx += 1;
              if (keys.has('arrowup')) ky -= 1;
              if (keys.has('arrowdown')) ky += 1;
            } else if (p.id === 3) {
              if (keys.has('j')) kx -= 1;
              if (keys.has('l')) kx += 1;
              if (keys.has('i')) ky -= 1;
              if (keys.has('k')) ky += 1;
            } else if (p.id === 4) {
              if (keys.has('f')) kx -= 1;
              if (keys.has('h')) kx += 1;
              if (keys.has('t')) ky -= 1;
              if (keys.has('g')) ky += 1;
            }
            const padSteer = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
            const sx = Math.abs(kx) > 0 ? kx : padSteer.x;
            const sy = Math.abs(ky) > 0 ? ky : padSteer.y;

            if (Math.abs(sx) > 0.08 || Math.abs(sy) > 0.08) {
              p.aimX += sx * 320 * dt;
              p.aimY += sy * 320 * dt;
            } else if (!(playerCount === 1 && canvasPointerRef.current.active)) {
              const targetX = BOARD_X + Math.sin(p.swayPhase) * 120;
              const targetY = BOARD_Y - 36 + Math.sin(p.swayPhase * 2) * 90;
              p.aimX += (targetX - p.aimX) * Math.min(1, dt * 2.2);
              p.aimY += (targetY - p.aimY) * Math.min(1, dt * 2.2);
            }

            const dx = p.aimX - BOARD_X;
            const dy = p.aimY - BOARD_Y;
            const d = Math.hypot(dx, dy);
            if (d > SCORING_R + 14) {
              p.aimX = BOARD_X + (dx / d) * (SCORING_R + 14);
              p.aimY = BOARD_Y + (dy / d) * (SCORING_R + 14);
            }

            if (padThrowQueueRef.current[p.id]) {
              padThrowQueueRef.current[p.id] = false;
              throwDart(p);
            }
          }
        }

        for (let i = flying.length - 1; i >= 0; i--) {
          const f = flying[i];
          f.progress += dt * 4.6;
          if (f.progress >= 1) {
            const owner = players.find((p) => p.id === f.ownerId);
            const hit = evaluateDartHit(f.targetX, f.targetY);
            if (owner) {
              const myPins = pinned.filter((pin) => pin.ownerId === owner.id);
              if (myPins.length >= 3) {
                const firstIdx = pinned.findIndex((pin) => pin.ownerId === owner.id);
                if (firstIdx !== -1) pinned.splice(firstIdx, 1);
                owner.rackScores = [];
              }

              pinned.push({
                id: nextPinId++,
                ownerId: owner.id,
                color: owner.color,
                x: f.targetX,
                y: f.targetY,
                wobble: 0.9,
                angle: 0.32 + (Math.random() - 0.5) * 0.2,
              });

              const feverMult = clutch ? 2 : 1;
              if (hit.points >= 20 || hit.tier === 'bull') {
                owner.streak += 1;
                owner.bestStreak = Math.max(owner.bestStreak, owner.streak);
              } else {
                owner.streak = 0;
              }
              const streakMult = Math.min(4, Math.max(1, owner.streak));
              let gained = hit.points * feverMult;
              if (streakMult >= 2 && hit.points > 0) {
                gained += streakMult * 8 * feverMult;
              }

              if (hit.tier === 'bull') owner.bullseyes += 1;
              owner.rackScores.push(hit.points);

              let rackBonusText = '';
              if (owner.rackScores.length === 3 && owner.rackScores.every((s) => s >= 15)) {
                const rackBonus = 35 * feverMult;
                gained += rackBonus;
                rackBonusText = ` · HOT RACK +${rackBonus}!`;
              }

              owner.bestThrow = Math.max(owner.bestThrow, gained);
              owner.score += gained;

              spawnBurst(
                f.targetX,
                f.targetY,
                hit.tier === 'bull' ? '#FDE047' : owner.color,
                hit.tier === 'bull' ? 28 : hit.tier === 'triple' ? 22 : 14
              );
              if (hit.tier === 'bull' || hit.tier === 'triple') {
                spawnRing(f.targetX, f.targetY, hit.tier === 'bull' ? '#FDE047' : '#FB923C', 110);
                screenShake = Math.max(screenShake, hit.tier === 'bull' ? 0.28 : 0.18);
              }

              if (callouts.length >= 16) callouts.shift();
              callouts.push({
                x: f.targetX,
                y: f.targetY - 24,
                text: `${hit.label}${clutch && hit.points > 0 ? ' x2' : ''}${
                  streakMult >= 2 ? ` · x${streakMult}` : ''
                }${rackBonusText}`,
                color: hit.tier === 'bull' ? '#FDE047' : hit.tier === 'triple' ? '#FB923C' : owner.color,
                life: 0.95,
              });
              soundEngine.playDartHit(hit.tier);
              if (streakMult >= 2 && hit.points > 0) soundEngine.playStreakChime(streakMult);
            }
            flying.splice(i, 1);
          }
        }

        for (const pin of pinned) {
          pin.wobble = Math.max(0, pin.wobble - dt * 2.5);
        }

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
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life -= dt;
        sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 12);
        if (sw.life <= 0) shockwaves.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const clutch = remaining <= FEVER_THRESHOLD && countdownTimer <= 0;
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      drawDartHallBackground(cssW, cssH, clutch);

      const safe = computeSafeStage(cssW, cssH, playerCount);
      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;

      ctx.save();
      ctx.translate(safe.offsetX + shakeX, safe.offsetY + shakeY);
      ctx.scale(safe.scaleView, safe.scaleView);

      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(BOARD_X, 10, 62, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      for (const m of dustMotes) {
        const mx = m.x + Math.sin(elapsed * 0.9 + m.phase) * 12;
        const my = m.y + Math.cos(elapsed * 0.7 + m.phase) * 9;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.25)';
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      drawDartboard(clutch);

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.5);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const pin of pinned) {
        drawFeatheredDart(pin.x, pin.y, 1.22, pin.angle, pin.color, pin.wobble, false);
      }

      if (countdownTimer <= 0 && !finished) {
        for (const p of players) drawReticle(p);
      }

      for (const f of flying) {
        const t = Math.min(1, f.progress);
        const arcLift = Math.sin(t * Math.PI) * 60;
        const curX = f.startX + (f.targetX - f.startX) * t;
        const curY = f.startY + (f.targetY - f.startY) * t - arcLift;
        const scale = 2.1 - t * 0.96;
        const angle = Math.atan2(f.targetY - f.startY, f.targetX - f.startX) + Math.PI / 2;
        drawFeatheredDart(curX, curY, scale, angle * 0.35, f.color, 0, true);
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 21px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5.5;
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
      canvas.removeEventListener('pointerdown', onCanvasDown);
      canvas.removeEventListener('pointermove', onCanvasMove);
      window.removeEventListener('pointerup', onCanvasUp);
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
      if (!e.repeat) {
        if (k === ' ' || (playerCount === 1 && k === 'enter')) padThrowQueueRef.current[1] = true;
        if (playerCount > 1 && k === 'enter') padThrowQueueRef.current[2] = true;
        if (k === 'u') padThrowQueueRef.current[3] = true;
        if (k === 'r') padThrowQueueRef.current[4] = true;
      }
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
  }, [playerCount, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padThrowQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 28)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 28)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.streak));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim and throw dart`}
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
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Darts"
        subtitle="Drag pad or aim reticle & tap corner / Space to throw (1P: tap board directly!)"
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
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-amber-500/45 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FEVER 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.streak));
              return (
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
                  {mult >= 2 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                      <Flame className="h-3 w-3" />x{mult}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(245,158,11,0.85)]">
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
          gameTitle="Darts"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Darts"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
