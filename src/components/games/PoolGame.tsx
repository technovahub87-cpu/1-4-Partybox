import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CircleDot, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage, StageFrame } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PoolBall {
  num: number; // 0 = cue, 1..9 = target balls
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  stripe: boolean;
  pocketed: boolean;
}

interface PoolPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  score: number;
  pocketedCount: number;
  streak: number;
  bestStreak: number;
  scratches: number;
}

interface PocketFlash {
  x: number;
  y: number;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 55;

const TABLE_L = 120;
const TABLE_R = 920;
const TABLE_T = 84;
const TABLE_B = 516;
const BALL_R = 16;

const POCKETS: Array<{ x: number; y: number }> = [
  { x: TABLE_L + 6, y: TABLE_T + 6 },
  { x: (TABLE_L + TABLE_R) / 2, y: TABLE_T - 2 },
  { x: TABLE_R - 6, y: TABLE_T + 6 },
  { x: TABLE_L + 6, y: TABLE_B - 6 },
  { x: (TABLE_L + TABLE_R) / 2, y: TABLE_B + 2 },
  { x: TABLE_R - 6, y: TABLE_B - 6 },
];

const BALL_STYLES: Array<{ num: number; color: string; stripe: boolean }> = [
  { num: 1, color: '#FACC15', stripe: false },
  { num: 2, color: '#2563EB', stripe: false },
  { num: 3, color: '#DC2626', stripe: false },
  { num: 4, color: '#7C3AED', stripe: false },
  { num: 5, color: '#F97316', stripe: false },
  { num: 6, color: '#16A34A', stripe: false },
  { num: 7, color: '#991B1B', stripe: false },
  { num: 8, color: '#111827', stripe: false },
  { num: 9, color: '#EAB308', stripe: true },
];

function createRack(): PoolBall[] {
  const balls: PoolBall[] = [
    {
      num: 0,
      x: TABLE_L + 195,
      y: (TABLE_T + TABLE_B) / 2,
      vx: 0,
      vy: 0,
      r: BALL_R,
      color: '#FFFDF7',
      stripe: false,
      pocketed: false,
    },
  ];

  // Diamond 9-ball style rack centered on foot spot
  const apexX = TABLE_R - 235;
  const apexY = (TABLE_T + TABLE_B) / 2;
  const stepX = BALL_R * 1.78;
  const stepY = BALL_R * 1.04;
  const offsets: Array<[number, number]> = [
    [0, 0],
    [1, -1],
    [1, 1],
    [2, -2],
    [2, 0], // 8-ball center!
    [2, 2],
    [3, -1],
    [3, 1],
    [4, 0],
  ];
  // Put 8-ball in center slot (index 4)
  const order = [0, 1, 2, 3, 7, 4, 5, 6, 8];

  offsets.forEach(([col, row], i) => {
    const st = BALL_STYLES[order[i]];
    balls.push({
      num: st.num,
      x: apexX + col * stepX,
      y: apexY + row * stepY,
      vx: 0,
      vy: 0,
      r: BALL_R,
      color: st.color,
      stripe: st.stripe,
      pocketed: false,
    });
  });

  return balls;
}

export const PoolGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<PoolPlayer[]>([]);
  const [activeSlotId, setActiveSlotId] = useState<number>(1);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});
  const canvasAimRef = useRef<{ angle: number; shoot: boolean } | null>(null);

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
    const players: PoolPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        score: 0,
        pocketedCount: 0,
        streak: 0,
        bestStreak: 0,
        scratches: 0,
      };
    });

    let balls = createRack();
    let turnIdx = 0;
    let phase: 'AIM' | 'ROLLING' = 'AIM';
    let aimAngle = 0;
    let charging = false;
    let power = 0.25;
    let powerDir = 1;
    let pocketedThisShot = 0;
    let scratchedThisShot = false;
    let aiWaitTimer = 0.65;
    let aiTargetAngle = 0;
    let aiDesiredPower = 0.72;

    const flashes: PocketFlash[] = [];
    const particles: Array<{ x: number; y: number; vx: number; vy: number; color: string; life: number; size: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.0;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
      setActiveSlotId(players[turnIdx].id);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 14) => {
      if (particles.length > 80) particles.splice(0, particles.length - 80);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 50 + Math.random() * 190;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          color: i % 3 === 0 ? '#FDE047' : color,
          life: 0.35 + Math.random() * 0.3,
          size: 2.5 + Math.random() * 3.5,
        });
      }
    };

    const pickBestAiShot = (): { angle: number; pwr: number } => {
      const cue = balls[0];
      const targets = balls.filter((b) => b.num > 0 && !b.pocketed);
      if (targets.length === 0) return { angle: 0, pwr: 0.7 };

      let bestScore = -Infinity;
      let bestAngle = 0;
      let bestPwr = 0.75;

      for (const t of targets) {
        for (const p of POCKETS) {
          const toPocketX = p.x - t.x;
          const toPocketY = p.y - t.y;
          const distP = Math.hypot(toPocketX, toPocketY);
          const nx = toPocketX / distP;
          const ny = toPocketY / distP;
          // Ghost ball impact spot behind target ball
          const ghostX = t.x - nx * (BALL_R * 2);
          const ghostY = t.y - ny * (BALL_R * 2);
          const toGhostX = ghostX - cue.x;
          const toGhostY = ghostY - cue.y;
          const distC = Math.hypot(toGhostX, toGhostY);
          const cux = toGhostX / Math.max(1, distC);
          const cuy = toGhostY / Math.max(1, distC);

          // Alignment dot product (higher = straighter cut shot!)
          const align = cux * nx + cuy * ny;
          if (align < 0.28) continue;

          const score = align * 120 - distP * 0.12 - distC * 0.08 + (t.num === 8 ? 20 : 0);
          if (score > bestScore) {
            bestScore = score;
            bestAngle = Math.atan2(toGhostY, toGhostX) + (Math.random() - 0.5) * 0.045;
            bestPwr = Math.min(0.92, Math.max(0.5, 0.45 + (distC + distP) / 1100));
          }
        }
      }

      if (bestScore === -Infinity) {
        const t = targets[0];
        bestAngle = Math.atan2(t.y - cue.y, t.x - cue.x);
      }
      return { angle: bestAngle, pwr: bestPwr };
    };

    const shootCue = (pwr: number, angle: number) => {
      const cue = balls[0];
      if (cue.pocketed) return;
      const spd = 340 + pwr * 860;
      cue.vx = Math.cos(angle) * spd;
      cue.vy = Math.sin(angle) * spd;
      phase = 'ROLLING';
      pocketedThisShot = 0;
      scratchedThisShot = false;
      charging = false;
      power = 0.25;
      soundEngine.playPoolShot();
    };

    const drawPoolTable = (goldenRack: boolean, stage: StageFrame) => {
      // Dark billiard lounge floor backdrop
      const room = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        120,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      room.addColorStop(0, '#0E291D');
      room.addColorStop(0.65, '#071710');
      room.addColorStop(1, '#020806');
      ctx.fillStyle = room;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Mahogany & Brass outer cabinet
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.roundRect(TABLE_L - 40, TABLE_T - 34, TABLE_R - TABLE_L + 80, TABLE_B - TABLE_T + 80, 32);
      ctx.fill();

      const wood = ctx.createLinearGradient(TABLE_L - 36, TABLE_T - 36, TABLE_R + 36, TABLE_B + 36);
      wood.addColorStop(0, '#92400E');
      wood.addColorStop(0.5, '#6B2F0C');
      wood.addColorStop(1, '#3B1805');
      ctx.fillStyle = wood;
      ctx.strokeStyle = goldenRack ? '#FDE047' : '#D97706';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(TABLE_L - 34, TABLE_T - 34, TABLE_R - TABLE_L + 68, TABLE_B - TABLE_T + 68, 28);
      ctx.fill();
      ctx.stroke();

      // Brass corner rail brackets & inlaid diamond sights
      ctx.fillStyle = '#FCD34D';
      for (const frac of [0.25, 0.75]) {
        for (const sub of [0.25, 0.5, 0.75]) {
          const sx = TABLE_L + (TABLE_R - TABLE_L) * (frac === 0.25 ? sub * 0.5 : 0.5 + sub * 0.5);
          for (const sy of [TABLE_T - 17, TABLE_B + 17]) {
            ctx.beginPath();
            ctx.moveTo(sx, sy - 4);
            ctx.lineTo(sx + 4, sy);
            ctx.lineTo(sx, sy + 4);
            ctx.lineTo(sx - 4, sy);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      // Tournament Emerald Baize Felt with overhead lamp spotlight
      const felt = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 40, ARENA_W / 2, ARENA_H / 2, 460);
      felt.addColorStop(0, goldenRack ? '#15803D' : '#16A34A');
      felt.addColorStop(0.6, '#0F6A35');
      felt.addColorStop(1, '#064E29');
      ctx.fillStyle = felt;
      ctx.strokeStyle = '#04391D';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(TABLE_L, TABLE_T, TABLE_R - TABLE_L, TABLE_B - TABLE_T, 14);
      ctx.fill();
      ctx.stroke();

      // Head string & foot spot
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(TABLE_L + 195, TABLE_T + 10);
      ctx.lineTo(TABLE_L + 195, TABLE_B - 10);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(TABLE_R - 235, (TABLE_T + TABLE_B) / 2, 4, 0, Math.PI * 2);
      ctx.fill();

      // 6 Deep Leather Pockets with Golden Brass Rim Plates
      for (const pk of POCKETS) {
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, 24, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#05080F';
        ctx.strokeStyle = '#FCD34D';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      for (const fl of flashes) {
        ctx.save();
        ctx.globalAlpha = fl.life * 2;
        ctx.strokeStyle = fl.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, 24 + (0.45 - fl.life) * 45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawPoolBall = (b: PoolBall) => {
      if (b.pocketed) return;
      ctx.save();
      ctx.translate(b.x, b.y);

      // Felt drop shadow
      ctx.fillStyle = 'rgba(2, 24, 14, 0.48)';
      ctx.beginPath();
      ctx.ellipse(3, 5, b.r * 1.02, b.r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3D Sphere Gradient Shading
      if (b.stripe) {
        ctx.fillStyle = '#FFFDF7';
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.roundRect(-b.r, -b.r * 0.48, b.r * 2, b.r * 0.96, 4);
        ctx.fill();
        ctx.restore();
      } else {
        const g = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.35, 2, 0, 0, b.r);
        g.addColorStop(0, b.num === 0 ? '#FFFFFF' : '#FFFFFF');
        g.addColorStop(0.28, b.color);
        g.addColorStop(1, '#090D16');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(15,23,42,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp Number Medallion
      if (b.num > 0) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = '900 9.5px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(b.num), 0, 0.5);
      } else {
        // Cue ball spin dot
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(4, -3, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glossy reflection dot
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.ellipse(-4.5, -5, 3.6, 2.2, -0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawCueAndAim = (activePlayer: PoolPlayer) => {
      const cue = balls[0];
      if (phase !== 'AIM' || cue.pocketed) return;

      // Dotted trajectory preview ray
      const dx = Math.cos(aimAngle);
      const dy = Math.sin(aimAngle);
      let rayDist = 480;
      let hitBall: PoolBall | null = null;

      for (const b of balls) {
        if (b.num === 0 || b.pocketed) continue;
        const fx = b.x - cue.x;
        const fy = b.y - cue.y;
        const proj = fx * dx + fy * dy;
        if (proj <= 0) continue;
        const perp = Math.abs(fx * dy - fy * dx);
        if (perp < BALL_R * 2) {
          const hitD = proj - Math.sqrt(Math.max(0, (BALL_R * 2) ** 2 - perp ** 2));
          if (hitD > 0 && hitD < rayDist) {
            rayDist = hitD;
            hitBall = b;
          }
        }
      }

      // Clamp to cushion rails
      if (!hitBall) {
        const tx = dx > 0.001 ? (TABLE_R - BALL_R - cue.x) / dx : dx < -0.001 ? (TABLE_L + BALL_R - cue.x) / dx : 9999;
        const ty = dy > 0.001 ? (TABLE_B - BALL_R - cue.y) / dy : dy < -0.001 ? (TABLE_T + BALL_R - cue.y) / dy : 9999;
        rayDist = Math.min(rayDist, Math.max(0, tx), Math.max(0, ty));
      }

      const endX = cue.x + dx * rayDist;
      const endY = cue.y + dy * rayDist;

      ctx.save();
      ctx.strokeStyle = activePlayer.color;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(cue.x, cue.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Ghost ball circle
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(endX, endY, BALL_R, 0, Math.PI * 2);
      ctx.stroke();

      if (hitBall) {
        const postA = Math.atan2(hitBall.y - endY, hitBall.x - endX);
        ctx.strokeStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(hitBall.x, hitBall.y);
        ctx.lineTo(hitBall.x + Math.cos(postA) * 58, hitBall.y + Math.sin(postA) * 58);
        ctx.stroke();
      }
      ctx.restore();

      // Tapered Maple & Ebony Inlaid Pool Cue Stick
      const pullback = charging ? 16 + power * 62 : 16;
      ctx.save();
      ctx.translate(cue.x, cue.y);
      ctx.rotate(aimAngle + Math.PI);

      // Cue shadow
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pullback + 4, 5);
      ctx.lineTo(pullback + 224, 5);
      ctx.stroke();

      // Tapered shaft + ebony butt inlay
      const cueGrad = ctx.createLinearGradient(pullback, 0, pullback + 220, 0);
      cueGrad.addColorStop(0, '#FFFBEB');
      cueGrad.addColorStop(0.55, '#FDE68A');
      cueGrad.addColorStop(0.6, activePlayer.color);
      cueGrad.addColorStop(0.7, '#1E1B18');
      cueGrad.addColorStop(1, '#451A03');

      ctx.fillStyle = cueGrad;
      ctx.beginPath();
      ctx.moveTo(pullback, -2.5);
      ctx.lineTo(pullback + 220, -6);
      ctx.lineTo(pullback + 220, 6);
      ctx.lineTo(pullback, 2.5);
      ctx.closePath();
      ctx.fill();

      // Blue chalked leather tip
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.roundRect(pullback - 3.5, -2.6, 4.5, 5.2, 1.5);
      ctx.fill();

      // Power meter bar floating gently beside butt when charging
      if (charging) {
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(pullback + 45, 14, 110, 10, 5);
        ctx.fill();
        ctx.fillStyle = power > 0.78 ? '#EF4444' : power > 0.45 ? '#FACC15' : '#22C55E';
        ctx.beginPath();
        ctx.roundRect(pullback + 47, 16, 106 * power, 6, 3);
        ctx.fill();
      }
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Rules the Felt!` : 'Pool Hall Draw!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: PoolPlayer) => p.score === topScore;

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
          headline = `2v2 Billiards Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const totalPocketed = players.reduce((s, p) => s + p.pocketedCount, 0);
      const peakStreak = Math.max(...players.map((p) => p.bestStreak));
      const totalScratches = players.reduce((s, p) => s + p.scratches, 0);

      const matchResult: MatchResult = {
        headline,
        subline: '55-Second Tournament Baize Billiards Clash complete.',
        highlights: [
          `Balls Pocketed: ${totalPocketed}`,
          `Peak Streak: ${peakStreak}`,
          `Scratches: ${totalScratches}`,
        ],
        winningHumanIds,
        entries: players.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS · ${p.pocketedCount}🎱`,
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
          setCountdownText('BREAK!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const goldenRack = remaining <= 10;
        const activeP = players[turnIdx];
        const keys = keysHeldRef.current;

        if (phase === 'AIM') {
          if (activeP.isAi) {
            if (aiWaitTimer === 0.65) {
              const best = pickBestAiShot();
              aiTargetAngle = best.angle;
              aiDesiredPower = best.pwr;
            }
            aiWaitTimer -= dt;
            // Smoothly rotate cue toward AI target angle
            const rawDiff = aiTargetAngle - aimAngle;
            const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            aimAngle += diff * Math.min(1, dt * 7);
            charging = aiWaitTimer < 0.3;
            power = aiDesiredPower;
            if (aiWaitTimer <= 0) {
              shootCue(aiDesiredPower, aiTargetAngle);
              aiWaitTimer = 0.65;
            }
          } else {
            // Optional canvas aim/shoot
            const cAim = canvasAimRef.current;
            if (cAim) {
              aimAngle = cAim.angle;
              if (cAim.shoot) {
                canvasAimRef.current = null;
                shootCue(0.75, aimAngle);
              }
            }

            let steer = 0;
            if (activeP.id === 1) {
              if (keys.has('a') || keys.has('w')) steer -= 1;
              if (keys.has('d') || keys.has('s')) steer += 1;
            } else if (activeP.id === 2) {
              if (keys.has('arrowleft') || keys.has('arrowup')) steer -= 1;
              if (keys.has('arrowright') || keys.has('arrowdown')) steer += 1;
            } else if (activeP.id === 3) {
              if (keys.has('j') || keys.has('i')) steer -= 1;
              if (keys.has('l') || keys.has('k')) steer += 1;
            } else if (activeP.id === 4) {
              if (keys.has('f') || keys.has('t')) steer -= 1;
              if (keys.has('h') || keys.has('g')) steer += 1;
            }
            const padS = padSteerRef.current[activeP.id] ?? 0;
            const totalSteer = Math.abs(steer) > 0 ? steer : padS;
            aimAngle += totalSteer * 2.1 * dt;

            const holdKey =
              (activeP.id === 1 && keys.has(' ')) ||
              (activeP.id === 2 && keys.has('enter')) ||
              (activeP.id === 3 && keys.has('u')) ||
              (activeP.id === 4 && keys.has('r')) ||
              Boolean(padHoldRef.current[activeP.id]);

            if (holdKey) {
              charging = true;
              power += powerDir * dt * 1.1;
              if (power >= 1) {
                power = 1;
                powerDir = -1;
              } else if (power <= 0.2) {
                power = 0.2;
                powerDir = 1;
              }
            } else if (charging) {
              shootCue(power, aimAngle);
            }
          }
        } else {
          // Ball physics sub-steps (3 sub-steps per frame for crisp collisions!)
          const subSteps = 3;
          const subDt = dt / subSteps;
          let anyMoving = false;

          for (let step = 0; step < subSteps; step++) {
            for (const b of balls) {
              if (b.pocketed) continue;
              b.x += b.vx * subDt;
              b.y += b.vy * subDt;
              const damp = Math.pow(0.45, subDt);
              b.vx *= damp;
              b.vy *= damp;
              if (Math.hypot(b.vx, b.vy) < 8) {
                b.vx = 0;
                b.vy = 0;
              } else {
                anyMoving = true;
              }

              // Check Pockets first
              for (const pk of POCKETS) {
                if (Math.hypot(b.x - pk.x, b.y - pk.y) < 24) {
                  b.pocketed = true;
                  b.vx = 0;
                  b.vy = 0;
                  if (flashes.length >= 12) flashes.shift();
                  flashes.push({ x: pk.x, y: pk.y, color: activeP.color, life: 0.45 });
                  spawnBurst(pk.x, pk.y, b.num === 0 ? '#FB7185' : b.color, 16);

                  if (b.num === 0) {
                    scratchedThisShot = true;
                    activeP.scratches += 1;
                    activeP.streak = 0;
                    activeP.score = Math.max(0, activeP.score - 10);
                    if (callouts.length >= 12) callouts.shift();
                    callouts.push({
                      x: pk.x,
                      y: pk.y - 18,
                      text: 'SCRATCH -10!',
                      color: '#FB7185',
                      life: 0.9,
                    });
                    soundEngine.playBombHit();
                  } else {
                    pocketedThisShot += 1;
                    activeP.pocketedCount += 1;
                    activeP.streak += 1;
                    activeP.bestStreak = Math.max(activeP.bestStreak, activeP.streak);
                    const base = b.num === 8 || b.num === 9 ? 25 : 15;
                    const pts = (base + (activeP.streak >= 2 ? 5 : 0)) * (goldenRack ? 2 : 1);
                    activeP.score += pts;
                    if (callouts.length >= 12) callouts.shift();
                    callouts.push({
                      x: pk.x,
                      y: pk.y - 18,
                      text: `+${pts}${goldenRack ? ' x2!' : '!'}`,
                      color: '#FDE047',
                      life: 0.95,
                    });
                    soundEngine.playPocketDrop();
                  }
                  break;
                }
              }

              if (b.pocketed) continue;

              // Cushion wall bounces
              if (b.x - b.r < TABLE_L) {
                b.x = TABLE_L + b.r;
                b.vx = Math.abs(b.vx) * 0.88;
                soundEngine.playBallClack(0.35);
              } else if (b.x + b.r > TABLE_R) {
                b.x = TABLE_R - b.r;
                b.vx = -Math.abs(b.vx) * 0.88;
                soundEngine.playBallClack(0.35);
              }
              if (b.y - b.r < TABLE_T) {
                b.y = TABLE_T + b.r;
                b.vy = Math.abs(b.vy) * 0.88;
                soundEngine.playBallClack(0.35);
              } else if (b.y + b.r > TABLE_B) {
                b.y = TABLE_B - b.r;
                b.vy = -Math.abs(b.vy) * 0.88;
                soundEngine.playBallClack(0.35);
              }
            }

            // Elastic Ball-to-Ball Collisions
            for (let i = 0; i < balls.length; i++) {
              const a = balls[i];
              if (a.pocketed) continue;
              for (let j = i + 1; j < balls.length; j++) {
                const b = balls[j];
                if (b.pocketed) continue;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const dist = Math.hypot(dx, dy);
                const minD = a.r + b.r;
                if (dist < minD && dist > 0.001) {
                  const nx = dx / dist;
                  const ny = dy / dist;
                  const overlap = minD - dist;
                  a.x -= nx * overlap * 0.5;
                  a.y -= ny * overlap * 0.5;
                  b.x += nx * overlap * 0.5;
                  b.y += ny * overlap * 0.5;

                  const dvx = a.vx - b.vx;
                  const dvy = a.vy - b.vy;
                  const relVel = dvx * nx + dvy * ny;
                  if (relVel > 0) {
                    const impulse = relVel * 0.96;
                    a.vx -= impulse * nx;
                    a.vy -= impulse * ny;
                    b.vx += impulse * nx;
                    b.vy += impulse * ny;
                    if (relVel > 45) {
                      soundEngine.playBallClack(Math.min(1, relVel / 550));
                    }
                  }
                }
              }
            }
          }

          if (!anyMoving) {
            // Re-spot cue ball if scratched
            if (balls[0].pocketed) {
              balls[0].pocketed = false;
              balls[0].x = TABLE_L + 195;
              balls[0].y = (TABLE_T + TABLE_B) / 2;
              balls[0].vx = 0;
              balls[0].vy = 0;
            }

            // If all 9 object balls cleared, award Table Clear Bonus & re-rack!
            const remainingTargets = balls.filter((b) => b.num > 0 && !b.pocketed);
            if (remainingTargets.length === 0) {
              activeP.score += 25;
              callouts.push({
                x: ARENA_W / 2,
                y: ARENA_H / 2 - 20,
                text: 'TABLE CLEARED +25!',
                color: '#FDE047',
                life: 1.1,
              });
              balls = createRack();
            }

            if (pocketedThisShot === 0 || scratchedThisShot) {
              if (pocketedThisShot === 0) activeP.streak = 0;
              turnIdx = (turnIdx + 1) % players.length;
            }
            phase = 'AIM';
            aiWaitTimer = 0.65;

            // Auto-aim toward nearest remaining object ball for convenience
            const cue = balls[0];
            const nearest = balls
              .filter((b) => b.num > 0 && !b.pocketed)
              .sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y))[0];
            if (nearest) {
              aimAngle = Math.atan2(nearest.y - cue.y, nearest.x - cue.x);
            }
            syncHud();
          }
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

      for (let i = flashes.length - 1; i >= 0; i--) {
        flashes[i].life -= dt;
        if (flashes[i].life <= 0) flashes.splice(i, 1);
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
        c.y -= 26 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#020806');
      const goldenRack = remaining <= 10 && countdownTimer <= 0;
      drawPoolTable(goldenRack, stage);

      for (const b of balls) drawPoolBall(b);
      if (countdownTimer <= 0 && !finished) drawCueAndAim(players[turnIdx]);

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
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#05080F';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (goldenRack && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText('🎱 GOLDEN RACK · 2X POCKET POINTS! 🎱', ARENA_W / 2, 40);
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

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>, shoot: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const active = hudPlayers.find((p) => p.id === activeSlotId);
    if (!active || active.isAi) return;
    soundEngine.unlockNow();
    const { x: cx, y: cy } = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
    // Allow direct angle aiming & clicking toward center
    const cueApproxX = TABLE_L + 195;
    const cueApproxY = (TABLE_T + TABLE_B) / 2;
    canvasAimRef.current = {
      angle: Math.atan2(cy - cueApproxY, cx - cueApproxX),
      shoot,
    };
  };

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padHoldRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientX - origin.x) / 30));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = 0;
    padHoldRef.current[slotId] = false;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isMyTurn = activeSlotId === slotId;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim cue and shoot`}
        style={{
          ...(pressed || isMyTurn
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 ${isMyTurn ? 34 : 22}px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: isMyTurn ? 1 : 0.52,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <CircleDot className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {isMyTurn ? `Shoot · ${hud.score} pt` : `${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Pool"
        subtitle="Drag pad / keys to aim cue · Hold & release corner / Space to shoot · Sink balls to stay on turn!"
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
                  : 'border-emerald-500/45 bg-[#141824] text-emerald-200'
              }`}
            >
              <Timer className="h-3 w-3 text-emerald-300" />
              {timeLeft}s
            </span>
            {hudPlayers.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs transition-transform ${
                  activeSlotId === p.id ? 'scale-105 ring-2 ring-amber-300' : ''
                }`}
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
          onPointerMove={(e) => {
            if (e.buttons === 1) handleCanvasPointer(e, false);
          }}
          onPointerUp={(e) => handleCanvasPointer(e, true)}
          className="block h-full w-full cursor-crosshair"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(16,185,129,0.85)]">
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
          gameTitle="Pool"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Pool"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
