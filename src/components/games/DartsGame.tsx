import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage, StageFrame } from '../../utils/canvasStage';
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
  size: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const BOARD_X = ARENA_W / 2;
const BOARD_Y = ARENA_H / 2 + 8;
const OUTER_R = 238;
const SCORING_R = 192;

// Regulation dartboard clock sequence starting at 12 o'clock
const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

function evaluateDartHit(x: number, y: number): {
  points: number;
  label: string;
  tier: 'single' | 'double' | 'triple' | 'bull';
} {
  const dx = x - BOARD_X;
  const dy = y - BOARD_Y;
  const dist = Math.hypot(dx, dy);

  if (dist <= SCORING_R * 0.068) {
    return { points: 50, label: 'BULLSEYE +50', tier: 'bull' };
  }
  if (dist <= SCORING_R * 0.15) {
    return { points: 25, label: 'OUTER BULL +25', tier: 'bull' };
  }
  if (dist > SCORING_R) {
    return { points: 0, label: 'MISS', tier: 'single' };
  }

  // Angle from 12 o'clock clockwise
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (deg < 0) deg += 360;
  const sectorIdx = Math.floor(((deg + 9) % 360) / 18);
  const baseVal = SECTORS[sectorIdx];

  if (dist >= SCORING_R * 0.54 && dist <= SCORING_R * 0.635) {
    return { points: baseVal * 3, label: `T${baseVal} +${baseVal * 3}`, tier: 'triple' };
  }
  if (dist >= SCORING_R * 0.895 && dist <= SCORING_R) {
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
    const ocheCorners: Record<number, { x: number; y: number }> = {
      1: { x: 140, y: ARENA_H - 60 },
      2: { x: ARENA_W - 140, y: ARENA_H - 60 },
      3: { x: 140, y: 80 },
      4: { x: ARENA_W - 140, y: 80 },
    };

    const players: DartPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        aimX: BOARD_X + (idx % 2 === 0 ? -45 : 45),
        aimY: BOARD_Y - 70,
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
        aiTargetY: BOARD_Y - SCORING_R * 0.59, // T20 sweet spot
      };
    });

    let nextPinId = 1;
    const flying: FlyingDart[] = [];
    const pinned: PinnedDart[] = [];
    const particles: DartParticle[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];
    const dustMotes = Array.from({ length: 24 }, (_, i) => ({
      x: 180 + ((i * 113) % 680),
      y: 60 + ((i * 89) % 480),
      r: 1.5 + (i % 3) * 0.8,
      phase: i * 0.7,
    }));

    let countdownTimer = 2.1;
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

    const spawnBurst = (x: number, y: number, color: string, count = 14) => {
      if (particles.length > 90) particles.splice(0, particles.length - 90);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 175;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FDE047' : color,
          life: 0.35 + Math.random() * 0.28,
          size: 2.2 + Math.random() * 3.5,
        });
      }
    };

    const throwDart = (p: DartPlayer) => {
      if (p.cooldown > 0) return;
      p.cooldown = 0.55;
      p.throws += 1;

      const jitter = p.isAi ? 26 : 11;
      const spreadX = (Math.random() - 0.5) * jitter;
      const spreadY = (Math.random() - 0.5) * jitter;
      const oche = ocheCorners[p.id] ?? { x: ARENA_W / 2, y: ARENA_H - 50 };

      flying.push({
        ownerId: p.id,
        color: p.color,
        startX: oche.x,
        startY: oche.y,
        targetX: Math.max(BOARD_X - OUTER_R + 12, Math.min(BOARD_X + OUTER_R - 12, p.aimX + spreadX)),
        targetY: Math.max(BOARD_Y - OUTER_R + 12, Math.min(BOARD_Y + OUTER_R - 12, p.aimY + spreadY)),
        progress: 0,
      });
      soundEngine.playDartThrow();
    };

    const drawDartHallBackground = (stage: StageFrame, clutch: boolean) => {
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vb = stage.visibleBottom;
      const vw = stage.visibleW;
      const vh = stage.visibleH;
      const vr = stage.visibleRight;

      // Rich mahogany wainscoting dart hall
      const wallGrad = ctx.createRadialGradient(
        BOARD_X,
        BOARD_Y - 40,
        40,
        BOARD_X,
        BOARD_Y,
        Math.max(vw, vh) * 0.72,
      );
      wallGrad.addColorStop(0, clutch ? '#5B2818' : '#4A2515');
      wallGrad.addColorStop(0.55, '#29130C');
      wallGrad.addColorStop(1, '#120806');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(vl, vt, vw, vh);

      // Vertical wood planks with bevel joints
      const plankStart = Math.floor(vl / 92) * 92 + 40;
      for (let x = plankStart; x < vr; x += 92) {
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, vt);
        ctx.lineTo(x, vb);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(245,158,11,0.06)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 2, vt);
        ctx.lineTo(x + 2, vb);
        ctx.stroke();
      }

      // Warm brass spotlight cone from overhead fixture
      const cone = ctx.createLinearGradient(BOARD_X, vt, BOARD_X, vb);
      cone.addColorStop(0, clutch ? 'rgba(250, 204, 21, 0.34)' : 'rgba(253, 224, 71, 0.22)');
      cone.addColorStop(0.65, 'rgba(251, 191, 36, 0.08)');
      cone.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(BOARD_X - 75, vt);
      ctx.lineTo(BOARD_X + 75, vt);
      ctx.lineTo(BOARD_X + 420, vb);
      ctx.lineTo(BOARD_X - 420, vb);
      ctx.closePath();
      ctx.fill();

      // Brass sconce lamp head at top center
      ctx.fillStyle = '#B45309';
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(BOARD_X, vt + 16, 62, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Floating warm dust motes
      for (const m of dustMotes) {
        const mx = m.x + Math.sin(elapsed * 0.9 + m.phase) * 14;
        const my = m.y + Math.cos(elapsed * 0.7 + m.phase) * 10;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.24)';
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawDartboard = (clutch: boolean) => {
      ctx.save();
      ctx.translate(BOARD_X, BOARD_Y);

      // Deep drop shadow behind cabinet rim
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.arc(8, 12, OUTER_R + 18, 0, Math.PI * 2);
      ctx.fill();

      // Carved walnut & brass outer cabinet surround
      const bezelGrad = ctx.createLinearGradient(-OUTER_R, -OUTER_R, OUTER_R, OUTER_R);
      bezelGrad.addColorStop(0, '#78350F');
      bezelGrad.addColorStop(0.5, '#451A03');
      bezelGrad.addColorStop(1, '#1C0A00');
      ctx.fillStyle = bezelGrad;
      ctx.strokeStyle = clutch ? '#FDE047' : '#D97706';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_R + 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Black matte sisal outer number ring
      ctx.fillStyle = '#0F1117';
      ctx.beginPath();
      ctx.arc(0, 0, OUTER_R, 0, Math.PI * 2);
      ctx.fill();

      // 20 Regulation Sectors
      const sliceRad = (Math.PI * 2) / 20;
      for (let i = 0; i < 20; i++) {
        const startA = -Math.PI / 2 - sliceRad / 2 + i * sliceRad;
        const endA = startA + sliceRad;
        const even = i % 2 === 0;

        // Outer single
        ctx.fillStyle = even ? '#14171F' : '#F4E8CC';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, SCORING_R, startA, endA);
        ctx.closePath();
        ctx.fill();

        // Double ring
        ctx.fillStyle = even ? '#DC2626' : '#15803D';
        ctx.beginPath();
        ctx.arc(0, 0, SCORING_R, startA, endA);
        ctx.arc(0, 0, SCORING_R * 0.895, endA, startA, true);
        ctx.closePath();
        ctx.fill();

        // Triple ring
        ctx.fillStyle = even ? '#DC2626' : '#15803D';
        ctx.beginPath();
        ctx.arc(0, 0, SCORING_R * 0.635, startA, endA);
        ctx.arc(0, 0, SCORING_R * 0.54, endA, startA, true);
        ctx.closePath();
        ctx.fill();

        // Metallic spider radial wire
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(startA) * (SCORING_R * 0.15), Math.sin(startA) * (SCORING_R * 0.15));
        ctx.lineTo(Math.cos(startA) * SCORING_R, Math.sin(startA) * SCORING_R);
        ctx.stroke();

        // Crisp sector number on outer ring
        const midA = startA + sliceRad / 2;
        const numR = (OUTER_R + SCORING_R) / 2;
        ctx.save();
        ctx.fillStyle = clutch ? '#FDE047' : '#F8FAFC';
        ctx.font = '800 17px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(SECTORS[i]), Math.cos(midA) * numR, Math.sin(midA) * numR);
        ctx.restore();
      }

      // Metallic spider concentric wire rings
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.6;
      for (const frac of [1.0, 0.895, 0.635, 0.54]) {
        ctx.beginPath();
        ctx.arc(0, 0, SCORING_R * frac, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Outer Bull (25) & Inner Bullseye (50)
      ctx.fillStyle = '#15803D';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, SCORING_R * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const bullGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, SCORING_R * 0.068);
      bullGrad.addColorStop(0, '#FCA5A5');
      bullGrad.addColorStop(0.5, '#EF4444');
      bullGrad.addColorStop(1, '#991B1B');
      ctx.fillStyle = bullGrad;
      ctx.beginPath();
      ctx.arc(0, 0, SCORING_R * 0.068, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle glossy spotlight sheen across board top
      const sheen = ctx.createRadialGradient(-55, -80, 12, 0, 0, OUTER_R);
      sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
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
        // Pinned dart drop shadow onto bristle surface
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(9, 10, 13 * scale, 4 * scale, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const sway = wobble > 0 ? Math.sin(wobble * 48) * wobble * 0.4 : 0;
      ctx.rotate(angle + sway);
      ctx.scale(scale, scale);

      // Steel tip needle
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -10);
      ctx.stroke();

      // Knurled tungsten/brass barrel
      const barrel = ctx.createLinearGradient(-4, -10, 4, -26);
      barrel.addColorStop(0, '#FDE68A');
      barrel.addColorStop(0.5, '#D97706');
      barrel.addColorStop(1, '#78350F');
      ctx.fillStyle = barrel;
      ctx.beginPath();
      ctx.roundRect(-3.6, -26, 7.2, 16, 2.8);
      ctx.fill();

      // Player-colored sculpted shaft
      const shaftGrad = ctx.createLinearGradient(-2.2, -40, 2.2, -25);
      shaftGrad.addColorStop(0, '#FFFFFF');
      shaftGrad.addColorStop(0.5, color);
      shaftGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = shaftGrad;
      ctx.beginPath();
      ctx.roundRect(-2.1, -40, 4.2, 15, 1.8);
      ctx.fill();

      // Sculpted quad flights with white highlight edge
      ctx.fillStyle = color;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -35);
      ctx.lineTo(-12, -49);
      ctx.lineTo(-8, -60);
      ctx.lineTo(0, -54);
      ctx.lineTo(8, -60);
      ctx.lineTo(12, -49);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center spine fin
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.roundRect(-1.2, -57, 2.4, 21, 1.2);
      ctx.fill();

      ctx.restore();
    };

    const drawReticle = (p: DartPlayer) => {
      ctx.save();
      ctx.translate(p.aimX, p.aimY);
      ctx.scale(1.22, 1.22);
      const ready = p.cooldown <= 0;
      ctx.strokeStyle = ready ? p.color : 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, ready ? 16 : 11, 0, Math.PI * 2);
      ctx.stroke();

      // Crosshair ticks
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(dx * 7, dy * 7);
        ctx.lineTo(dx * 21, dy * 21);
        ctx.stroke();
      }

      // Inner dot & player badge tag
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '800 11px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.roundRect(-15, -34, 30, 15, 5);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, -23);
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
        const clutch = remaining <= 10;
        const keys = keysHeldRef.current;

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          p.swayPhase += dt * (clutch ? 2.15 : 1.75);

          if (p.isAi) {
            // AI glides between T20 and Bullseye with organic sway
            const wobbleX = Math.sin(p.swayPhase * 1.4) * 32;
            const wobbleY = Math.cos(p.swayPhase * 1.1) * 24;
            p.aimX += (p.aiTargetX + wobbleX - p.aimX) * Math.min(1, dt * 4.5);
            p.aimY += (p.aiTargetY + wobbleY - p.aimY) * Math.min(1, dt * 4.5);
            p.aiNextThrow -= dt;
            if (p.aiNextThrow <= 0) {
              throwDart(p);
              p.aiNextThrow = clutch ? 0.68 + Math.random() * 0.25 : 0.85 + Math.random() * 0.35;
              if (Math.random() < 0.35) {
                // Switch between Bullseye and T20
                p.aiTargetX = BOARD_X;
                p.aiTargetY = Math.random() < 0.5 ? BOARD_Y : BOARD_Y - SCORING_R * 0.59;
              } else {
                p.aiTargetX = BOARD_X + (Math.random() - 0.5) * 40;
                p.aiTargetY = BOARD_Y - SCORING_R * 0.59 + (Math.random() - 0.5) * 20;
              }
            }
          } else {
            let kx = 0;
            let ky = 0;
            if (p.id === 1) {
              if (keys.has('a')) kx -= 1;
              if (keys.has('d')) kx += 1;
              if (keys.has('w')) ky -= 1;
              if (keys.has('s')) ky += 1;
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
              p.aimX += sx * 290 * dt;
              p.aimY += sy * 290 * dt;
            } else {
              // Gentle organic figure-8 arcade sweep passing T20 & Bullseye
              const targetX = BOARD_X + Math.sin(p.swayPhase) * 115;
              const targetY = BOARD_Y - 36 + Math.sin(p.swayPhase * 2) * 85;
              p.aimX += (targetX - p.aimX) * Math.min(1, dt * 2.4);
              p.aimY += (targetY - p.aimY) * Math.min(1, dt * 2.4);
            }

            // Clamp inside board area
            const dx = p.aimX - BOARD_X;
            const dy = p.aimY - BOARD_Y;
            const d = Math.hypot(dx, dy);
            if (d > SCORING_R + 12) {
              p.aimX = BOARD_X + (dx / d) * (SCORING_R + 12);
              p.aimY = BOARD_Y + (dy / d) * (SCORING_R + 12);
            }

            if (padThrowQueueRef.current[p.id]) {
              padThrowQueueRef.current[p.id] = false;
              throwDart(p);
            }
          }
        }

        // Update flying darts
        for (let i = flying.length - 1; i >= 0; i--) {
          const f = flying[i];
          f.progress += dt * 4.4;
          if (f.progress >= 1) {
            const owner = players.find((p) => p.id === f.ownerId);
            const hit = evaluateDartHit(f.targetX, f.targetY);
            if (owner) {
              // Keep up to 3 pinned darts per player cleanly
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

              const mult = clutch ? 2 : 1;
              let gained = hit.points * mult;

              if (hit.points >= 20 || hit.tier === 'bull') {
                owner.streak += 1;
                owner.bestStreak = Math.max(owner.bestStreak, owner.streak);
                if (owner.streak >= 2) {
                  gained += owner.streak * 6 * mult;
                }
              } else {
                owner.streak = 0;
              }

              if (hit.tier === 'bull') owner.bullseyes += 1;
              owner.rackScores.push(hit.points);

              // 3-Dart Hot Rack bonus!
              let rackBonusText = '';
              if (owner.rackScores.length === 3 && owner.rackScores.every((s) => s >= 15)) {
                const rackBonus = 30 * mult;
                gained += rackBonus;
                rackBonusText = ` · HOT RACK +${rackBonus}!`;
              }

              owner.bestThrow = Math.max(owner.bestThrow, gained);
              owner.score += gained;

              spawnBurst(
                f.targetX,
                f.targetY,
                hit.tier === 'bull' ? '#FDE047' : owner.color,
                hit.tier === 'bull' ? 24 : hit.tier === 'triple' ? 18 : 10
              );

              if (callouts.length >= 16) callouts.shift();
              callouts.push({
                x: f.targetX,
                y: f.targetY - 22,
                text: `${hit.label}${clutch && hit.points > 0 ? ' x2' : ''}${
                  owner.streak >= 2 ? ` 🔥x${owner.streak}` : ''
                }${rackBonusText}`,
                color: hit.tier === 'bull' ? '#FDE047' : hit.tier === 'triple' ? '#FB923C' : owner.color,
                life: 0.95,
              });
              soundEngine.playDartHit(hit.tier);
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
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const clutch = remaining <= 10 && countdownTimer <= 0;
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#29130C',
        bottom: '#120806',
      });
      drawDartHallBackground(stage, clutch);
      drawDartboard(clutch);

      // Pinned darts
      for (const pin of pinned) {
        drawFeatheredDart(pin.x, pin.y, 0.88, pin.angle, pin.color, pin.wobble, false);
      }

      // Active aiming reticles
      if (countdownTimer <= 0 && !finished) {
        for (const p of players) drawReticle(p);
      }

      // Flying darts in parabolic 3D foreshortened flight
      for (const f of flying) {
        const t = Math.min(1, f.progress);
        const arcLift = Math.sin(t * Math.PI) * 58;
        const curX = f.startX + (f.targetX - f.startX) * t;
        const curY = f.startY + (f.targetY - f.startY) * t - arcLift;
        const scale = 1.65 - t * 0.93;
        const angle = Math.atan2(f.targetY - f.startY, f.targetX - f.startX) + Math.PI / 2;
        drawFeatheredDart(curX, curY, scale, angle * 0.35, f.color, 0, true);
      }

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
        ctx.font = '900 17px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (clutch && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText('🎯 CLUTCH DOUBLE-UP · 2X DART POINTS! 🎯', ARENA_W / 2, 46);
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
        if (k === ' ') padThrowQueueRef.current[1] = true;
        if (k === 'enter') padThrowQueueRef.current[2] = true;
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
  }, [togglePause]);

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
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 30)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 30)),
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
        subtitle="Drag or auto-sweep reticle & tap corner / Space to throw · Hit Triple 20 & Bullseyes!"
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
                timeLeft <= 10
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-amber-500/45 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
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
