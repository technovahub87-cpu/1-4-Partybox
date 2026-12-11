import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flag, Flame, Hand } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface GolferState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lastSafeX: number;
  lastSafeY: number;
  strokesHole: number;
  totalStrokes: number;
  holed: boolean;
}

interface SandHazard {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
}

interface WaterHazard {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

interface StoneWall {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface HoleDef {
  title: string;
  par: number;
  teeX: number;
  teeY: number;
  cupX: number;
  cupY: number;
  greenR: number;
  windX: number;
  sand: SandHazard[];
  water: WaterHazard[];
  walls: StoneWall[];
}

const ARENA_W = 1040;
const ARENA_H = 600;
const CUP_RADIUS = 21;
const BALL_RADIUS = 13;

const HOLES: HoleDef[] = [
  {
    title: 'Hole 1 · Emerald Fairway',
    par: 3,
    teeX: 150,
    teeY: 460,
    cupX: 870,
    cupY: 165,
    greenR: 92,
    windX: 0,
    sand: [
      { x: 470, y: 270, rx: 72, ry: 44, rot: -0.3 },
      { x: 800, y: 295, rx: 64, ry: 38, rot: 0.25 },
    ],
    water: [{ x: 640, y: 455, rx: 95, ry: 60 }],
    walls: [{ x: 520, y: 120, w: 32, h: 110 }],
  },
  {
    title: 'Hole 2 · Lagoon Crossing',
    par: 3,
    teeX: 135,
    teeY: 300,
    cupX: 890,
    cupY: 300,
    greenR: 86,
    windX: 12,
    sand: [{ x: 750, y: 160, rx: 66, ry: 38, rot: 0.2 }],
    water: [
      { x: 485, y: 155, rx: 92, ry: 72 },
      { x: 485, y: 445, rx: 92, ry: 72 },
    ],
    walls: [
      { x: 340, y: 215, w: 26, h: 60 },
      { x: 340, y: 325, w: 26, h: 60 },
    ],
  },
  {
    title: 'Hole 3 · Royal Island Green',
    par: 4,
    teeX: 145,
    teeY: 160,
    cupX: 865,
    cupY: 430,
    greenR: 84,
    windX: -14,
    sand: [
      { x: 410, y: 310, rx: 75, ry: 46, rot: 0.45 },
      { x: 720, y: 465, rx: 58, ry: 38, rot: -0.2 },
    ],
    water: [{ x: 650, y: 175, rx: 115, ry: 68 }],
    walls: [
      { x: 520, y: 255, w: 120, h: 26 },
      { x: 280, y: 390, w: 26, h: 115 },
    ],
  },
];

export const GolfGame: React.FC<ActiveGameProps> = ({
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
  const [holeIndex, setHoleIndex] = useState(0);
  const [hudGolfers, setHudGolfers] = useState<GolferState[]>([]);
  const [activeGolferId, setActiveGolferId] = useState<1 | 2 | 3 | 4>(1);
  const [statusPrompt, setStatusPrompt] = useState('Aim & hold to putt toward the flag!');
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
  const canvasDragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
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
    setCountdownText('3');
    setHoleIndex(0);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const golfers: GolferState[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        x: HOLES[0].teeX,
        y: HOLES[0].teeY,
        vx: 0,
        vy: 0,
        lastSafeX: HOLES[0].teeX,
        lastSafeY: HOLES[0].teeY,
        strokesHole: 0,
        totalStrokes: 0,
        holed: false,
      };
    });

    let curHoleIdx = 0;
    let curTurnIdx = 0;
    let phase: 'AIMING' | 'ROLLING' | 'CELEBRATE' = 'AIMING';
    let aimAngle = Math.atan2(HOLES[0].cupY - HOLES[0].teeY, HOLES[0].cupX - HOLES[0].teeX);
    let power = 0;
    let isCharging = false;
    let phaseTimer = 0;
    let bannerText = '';
    let bannerColor = '#FACC15';
    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let elapsed = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      size: number;
    }> = [];
    const trail: Array<{ x: number; y: number; color: string }> = [];

    const syncHud = () => {
      setHudGolfers(golfers.map((g) => ({ ...g })));
      const active = golfers[curTurnIdx];
      if (active) {
        setActiveGolferId(active.id);
        setStatusPrompt(
          active.isAi
            ? 'AI sizing up the putt...'
            : `${active.name}: Drag pad/canvas or hold to putt!`
        );
      }
    };

    const loadHole = (idx: number) => {
      curHoleIdx = idx;
      setHoleIndex(idx);
      const h = HOLES[idx];
      for (let i = 0; i < golfers.length; i++) {
        golfers[i].x = h.teeX;
        golfers[i].y = h.teeY + (i - (golfers.length - 1) / 2) * 14;
        golfers[i].vx = 0;
        golfers[i].vy = 0;
        golfers[i].lastSafeX = golfers[i].x;
        golfers[i].lastSafeY = golfers[i].y;
        golfers[i].strokesHole = 0;
        golfers[i].holed = false;
      }
      curTurnIdx = 0;
      phase = 'AIMING';
      power = 0;
      isCharging = false;
      bannerText = h.title;
      bannerColor = '#FDE047';
      aimAngle = Math.atan2(h.cupY - golfers[0].y, h.cupX - golfers[0].x);
      trail.length = 0;
      syncHud();
    };

    loadHole(0);
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      if (particles.length > 80) particles.splice(0, particles.length - 80);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 60 + Math.random() * 220;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          color,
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

    const shootBall = (g: GolferState, shotPower: number, shotAngle: number) => {
      const speed = 190 + shotPower * 760;
      g.lastSafeX = g.x;
      g.lastSafeY = g.y;
      g.vx = Math.cos(shotAngle) * speed;
      g.vy = Math.sin(shotAngle) * speed;
      g.strokesHole += 1;
      g.totalStrokes += 1;
      phase = 'ROLLING';
      phaseTimer = 0;
      isCharging = false;
      power = 0;
      bannerText = '';
      soundEngine.playGolfSwing();
      syncHud();
    };

    const advanceTurn = () => {
      const h = HOLES[curHoleIdx];
      if (golfers.every((g) => g.holed)) {
        if (curHoleIdx + 1 < HOLES.length) {
          loadHole(curHoleIdx + 1);
        } else {
          finished = true;
          const minStrokes = Math.min(...golfers.map((g) => g.totalStrokes));
          const winners = golfers.filter((g) => g.totalStrokes === minStrokes);
          let headline =
            winners.length === 1
              ? `${winners[0].name} Wins Golf (${minStrokes} Strokes)!`
              : `Golf Tie at ${minStrokes} Strokes!`;
          let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
          let isTeamWinner = (g: GolferState) => g.totalStrokes === minStrokes;

          if (selectedMode === '2v2') {
            const teamA = golfers
              .filter((g) => g.id === 1 || g.id === 3)
              .reduce((s, g) => s + g.totalStrokes, 0);
            const teamB = golfers
              .filter((g) => g.id === 2 || g.id === 4)
              .reduce((s, g) => s + g.totalStrokes, 0);
            if (teamA < teamB) {
              headline = `Team A (P1+P3) Wins ${teamA} to ${teamB} Strokes!`;
              winningHumanIds = [1, 3];
              isTeamWinner = (g) => g.id === 1 || g.id === 3;
            } else if (teamB < teamA) {
              headline = `Team B (P2+P4) Wins ${teamB} to ${teamA} Strokes!`;
              winningHumanIds = [2, 4];
              isTeamWinner = (g) => g.id === 2 || g.id === 4;
            } else {
              headline = `2v2 Golf Draw (${teamA} Strokes)!`;
              winningHumanIds = [1, 2, 3, 4];
              isTeamWinner = () => true;
            }
          }

          const matchResult: MatchResult = {
            headline,
            subline: `${HOLES.length}-Hole Championship Course complete (fewer strokes wins).`,
            winningHumanIds,
            entries: golfers.map((g) => ({
              slotId: g.id,
              name: g.name,
              isAi: g.isAi,
              colorHex: g.color,
              scoreLabel: `${g.totalStrokes} STROKES`,
              numericScore: Math.max(1, 50 - g.totalStrokes),
              isWinner: isTeamWinner(g),
            })),
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
        return;
      }

      // Next golfer who has not holed out
      let nextIdx = (curTurnIdx + 1) % golfers.length;
      for (let step = 0; step < golfers.length; step++) {
        if (!golfers[nextIdx].holed) break;
        nextIdx = (nextIdx + 1) % golfers.length;
      }
      curTurnIdx = nextIdx;
      phase = 'AIMING';
      phaseTimer = 0;
      const active = golfers[curTurnIdx];
      aimAngle = Math.atan2(h.cupY - active.y, h.cupX - active.x);
      syncHud();
    };

    const drawCourse = (h: HoleDef, stage: ReturnType<typeof beginFullStage>) => {
      // Deep Pine Forest Border
      const bg = ctx.createLinearGradient(stage.visibleLeft, stage.visibleTop, stage.visibleRight, stage.visibleBottom);
      bg.addColorStop(0, '#0B2415');
      bg.addColorStop(1, '#07190E');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Mowed Fairway Deck
      const fw = ctx.createLinearGradient(0, 50, 0, ARENA_H - 50);
      fw.addColorStop(0, '#166534');
      fw.addColorStop(0.5, '#15803D');
      fw.addColorStop(1, '#14532D');
      ctx.fillStyle = fw;
      ctx.strokeStyle = '#86EFAC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(42, 42, ARENA_W - 84, ARENA_H - 84, 34);
      ctx.fill();
      ctx.stroke();

      // Fairway Alternating Mowed Stripes
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(42, 42, ARENA_W - 84, ARENA_H - 84, 34);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      for (let x = 42; x < ARENA_W; x += 68) {
        ctx.fillRect(x, 42, 34, ARENA_H - 84);
      }
      ctx.restore();

      // Putting Green Collar
      const greenGrad = ctx.createRadialGradient(h.cupX, h.cupY, 10, h.cupX, h.cupY, h.greenR);
      greenGrad.addColorStop(0, '#4ADE80');
      greenGrad.addColorStop(0.75, '#22C55E');
      greenGrad.addColorStop(1, '#16A34A');
      ctx.fillStyle = greenGrad;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.cupX, h.cupY, h.greenR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sand Bunkers with Soft Inner Lip
      for (const s of h.sand) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.ellipse(0, 0, s.rx + 4, s.ry + 4, 0, 0, Math.PI * 2);
        ctx.fill();
        const sg = ctx.createRadialGradient(-8, -8, 4, 0, 0, s.rx);
        sg.addColorStop(0, '#FEF3C7');
        sg.addColorStop(0.65, '#FDE68A');
        sg.addColorStop(1, '#D97706');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(0, 0, s.rx, s.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Shimmering Water Hazards
      for (const w of h.water) {
        const wg = ctx.createRadialGradient(w.x - 16, w.y - 14, 8, w.x, w.y, w.rx);
        wg.addColorStop(0, '#38BDF8');
        wg.addColorStop(0.6, '#0284C7');
        wg.addColorStop(1, '#0C4A6E');
        ctx.fillStyle = wg;
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(w.x, w.y, w.rx, w.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Ripple arc
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(
          w.x + Math.sin(elapsed * 2) * 8,
          w.y,
          w.rx * 0.45,
          0.2,
          Math.PI - 0.2
        );
        ctx.stroke();
      }

      // Beveled Timber / Stone Walls
      for (const wall of h.walls) {
        const wGrad = ctx.createLinearGradient(wall.x, wall.y, wall.x + wall.w, wall.y + wall.h);
        wGrad.addColorStop(0, '#CBD5E1');
        wGrad.addColorStop(0.5, '#64748B');
        wGrad.addColorStop(1, '#334155');
        ctx.fillStyle = wGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 8);
        ctx.fill();
        ctx.stroke();
      }

      // Tee Mat
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.roundRect(h.teeX - 18, h.teeY - 34, 36, 68, 8);
      ctx.fill();

      // Cup & Animated Pennant Flagstick
      ctx.fillStyle = '#090D16';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(h.cupX, h.cupY, CUP_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const flagWave = Math.sin(elapsed * 5 + h.windX) * 4;
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(h.cupX, h.cupY);
      ctx.lineTo(h.cupX, h.cupY - 64);
      ctx.stroke();

      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.moveTo(h.cupX, h.cupY - 64);
      ctx.quadraticCurveTo(h.cupX + 20, h.cupY - 56 + flagWave, h.cupX + 34, h.cupY - 50);
      ctx.lineTo(h.cupX, h.cupY - 38);
      ctx.closePath();
      ctx.fill();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;
      const h = HOLES[curHoleIdx];
      const active = golfers[curTurnIdx];

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('TEE OFF!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished && active) {
        phaseTimer += dt;

        if (phase === 'AIMING') {
          if (active.isAi) {
            const ideal = Math.atan2(h.cupY - active.y, h.cupX - active.x);
            aimAngle = ideal + Math.sin(elapsed * 3) * 0.08;
            if (phaseTimer > 0.65) {
              isCharging = true;
              const dist = Math.hypot(h.cupX - active.x, h.cupY - active.y);
              const desiredPower = Math.min(0.92, Math.max(0.24, dist / 760));
              power = Math.min(desiredPower, power + dt * 1.15);
              if (power >= desiredPower - 0.01) {
                shootBall(active, power, ideal + (Math.random() - 0.5) * 0.09);
              }
            }
          } else if (canvasDragRef.current.active) {
            const dx = active.x - canvasDragRef.current.x;
            const dy = active.y - canvasDragRef.current.y;
            const d = Math.hypot(dx, dy);
            if (d > 10) {
              aimAngle = Math.atan2(dy, dx);
              power = Math.min(1, d / 160);
              isCharging = true;
            }
          } else {
            const ctrl = readControls(active.id);
            if (Math.abs(ctrl.steer) > 0.1) {
              aimAngle += ctrl.steer * dt * 2.15;
            }
            if (ctrl.hold) {
              isCharging = true;
              power = Math.min(1, power + dt * 1.2);
            } else if (isCharging) {
              shootBall(active, Math.max(0.18, power), aimAngle);
            }
          }
        } else if (phase === 'ROLLING') {
          const speed = Math.hypot(active.vx, active.vy);
          const inSand = h.sand.some((s) => {
            const dx = active.x - s.x;
            const dy = active.y - s.y;
            const cos = Math.cos(-s.rot);
            const sin = Math.sin(-s.rot);
            const rx = dx * cos - dy * sin;
            const ry = dx * sin + dy * cos;
            return (rx * rx) / (s.rx * s.rx) + (ry * ry) / (s.ry * s.ry) <= 1;
          });

          const drag = inSand ? 0.08 : 0.42;
          active.vx += h.windX * dt * (speed > 120 ? 1 : 0);
          active.vx *= Math.pow(drag, dt);
          active.vy *= Math.pow(drag, dt);
          active.x += active.vx * dt;
          active.y += active.vy * dt;

          if (speed > 28) {
            trail.push({ x: active.x, y: active.y, color: active.color });
            if (trail.length > 20) trail.shift();
          }

          // Course border bounce
          if (active.x < 54) {
            active.x = 54;
            active.vx = Math.abs(active.vx) * 0.78;
            soundEngine.playPuckHit(0.7);
          } else if (active.x > ARENA_W - 54) {
            active.x = ARENA_W - 54;
            active.vx = -Math.abs(active.vx) * 0.78;
            soundEngine.playPuckHit(0.7);
          }
          if (active.y < 54) {
            active.y = 54;
            active.vy = Math.abs(active.vy) * 0.78;
            soundEngine.playPuckHit(0.7);
          } else if (active.y > ARENA_H - 54) {
            active.y = ARENA_H - 54;
            active.vy = -Math.abs(active.vy) * 0.78;
            soundEngine.playPuckHit(0.7);
          }

          // Stone wall collisions
          for (const w of h.walls) {
            const cx = Math.max(w.x, Math.min(active.x, w.x + w.w));
            const cy = Math.max(w.y, Math.min(active.y, w.y + w.h));
            const dx = active.x - cx;
            const dy = active.y - cy;
            const d = Math.hypot(dx, dy);
            if (d < BALL_RADIUS && d > 0.001) {
              const nx = dx / d;
              const ny = dy / d;
              active.x = cx + nx * (BALL_RADIUS + 1);
              active.y = cy + ny * (BALL_RADIUS + 1);
              const dot = active.vx * nx + active.vy * ny;
              if (dot < 0) {
                active.vx -= 1.8 * dot * nx;
                active.vy -= 1.8 * dot * ny;
                soundEngine.playPuckHit(0.85);
              }
            }
          }

          // Water splash reset
          const inWater = h.water.some((w) => {
            const dx = active.x - w.x;
            const dy = active.y - w.y;
            return (dx * dx) / (w.rx * w.rx) + (dy * dy) / (w.ry * w.ry) <= 1;
          });
          if (inWater) {
            spawnBurst(active.x, active.y, '#38BDF8', 24);
            soundEngine.playSplash();
            active.x = active.lastSafeX;
            active.y = active.lastSafeY;
            active.vx = 0;
            active.vy = 0;
            bannerText = 'WATER HAZARD!';
            bannerColor = '#38BDF8';
            phase = 'CELEBRATE';
            phaseTimer = 0.7;
            syncHud();
          }

          // Cup capture check
          const cupDist = Math.hypot(active.x - h.cupX, active.y - h.cupY);
          const curSpeed = Math.hypot(active.vx, active.vy);
          if (cupDist < CUP_RADIUS + 2 && curSpeed < 340) {
            active.holed = true;
            active.vx = 0;
            active.vy = 0;
            active.x = h.cupX;
            active.y = h.cupY;
            spawnBurst(h.cupX, h.cupY, active.color, 32);
            soundEngine.playGolfCup();
            bannerText =
              active.strokesHole === 1
                ? 'HOLE IN ONE!!'
                : active.strokesHole <= h.par - 1
                  ? 'BIRDIE!'
                  : active.strokesHole === h.par
                    ? 'PAR!'
                    : 'HOLED OUT!';
            bannerColor = '#4ADE80';
            phase = 'CELEBRATE';
            phaseTimer = 0;
            syncHud();
          } else if (curSpeed < 16 && phase === 'ROLLING') {
            active.vx = 0;
            active.vy = 0;
            advanceTurn();
          }
        } else if (phase === 'CELEBRATE' && phaseTimer > 1.25) {
          bannerText = '';
          advanceTurn();
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#07190E');
      drawCourse(h, stage);

      // Ball roll trail
      for (let i = 0; i < trail.length; i++) {
        ctx.save();
        ctx.globalAlpha = ((i + 1) / trail.length) * 0.35;
        ctx.fillStyle = trail[i].color;
        ctx.beginPath();
        ctx.arc(trail[i].x, trail[i].y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Aim guide & power meter
      if (countdownTimer <= 0 && phase === 'AIMING' && active && !active.isAi) {
        const guideLen = 70 + power * 140;
        ctx.save();
        ctx.strokeStyle = isCharging ? '#FACC15' : active.color;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(active.x, active.y);
        ctx.lineTo(
          active.x + Math.cos(aimAngle) * guideLen,
          active.y + Math.sin(aimAngle) * guideLen
        );
        ctx.stroke();
        ctx.setLineDash([]);

        if (isCharging) {
          ctx.fillStyle = 'rgba(9,13,22,0.88)';
          ctx.strokeStyle = 'rgba(255,255,255,0.5)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(active.x - 36, active.y - 34, 72, 11, 5.5);
          ctx.fill();
          ctx.stroke();

          const pGrad = ctx.createLinearGradient(active.x - 35, 0, active.x + 35, 0);
          pGrad.addColorStop(0, '#4ADE80');
          pGrad.addColorStop(0.65, '#FACC15');
          pGrad.addColorStop(1, '#EF4444');
          ctx.fillStyle = pGrad;
          if (power > 0.02) {
            ctx.beginPath();
            ctx.roundRect(active.x - 34, active.y - 32, Math.max(4, power * 68), 7, 3.5);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Draw all unholed golf balls
      for (const g of golfers) {
        if (g.holed) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(g.x + 3, g.y + 4, BALL_RADIUS, BALL_RADIUS * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();

        const bGrad = ctx.createRadialGradient(
          g.x - 3,
          g.y - 3,
          1,
          g.x,
          g.y,
          BALL_RADIUS
        );
        bGrad.addColorStop(0, '#FFFFFF');
        bGrad.addColorStop(0.7, '#E2E8F0');
        bGrad.addColorStop(1, '#94A3B8');
        ctx.fillStyle = bGrad;
        ctx.strokeStyle = g.id === active?.id ? g.color : '#0F172A';
        ctx.lineWidth = g.id === active?.id ? 3 : 1.8;
        ctx.beginPath();
        ctx.arc(g.x, g.y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 1.5);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (bannerText) {
        ctx.save();
        ctx.font = '900 34px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#07100A';
        ctx.lineWidth = 7;
        ctx.strokeText(bannerText, ARENA_W / 2, 86);
        ctx.fillStyle = bannerColor;
        ctx.fillText(bannerText, ARENA_W / 2, 86);
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    const handleCanvasDown = (e: PointerEvent) => {
      const active = golfers[curTurnIdx];
      if (!active || active.isAi || phase !== 'AIMING') return;
      const { x, y } = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
      if (Math.hypot(x - active.x, y - active.y) < 120) {
        soundEngine.unlockNow();
        canvasDragRef.current = { active: true, x, y };
      }
    };
    const handleCanvasMove = (e: PointerEvent) => {
      if (!canvasDragRef.current.active) return;
      const pt = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
      canvasDragRef.current.x = pt.x;
      canvasDragRef.current.y = pt.y;
    };
    const handleCanvasUp = () => {
      if (!canvasDragRef.current.active) return;
      canvasDragRef.current.active = false;
      const active = golfers[curTurnIdx];
      if (active && phase === 'AIMING' && power >= 0.1) {
        shootBall(active, Math.max(0.18, power), aimAngle);
      }
    };

    canvas.addEventListener('pointerdown', handleCanvasDown);
    window.addEventListener('pointermove', handleCanvasMove);
    window.addEventListener('pointerup', handleCanvasUp);

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      canvas.removeEventListener('pointerdown', handleCanvasDown);
      window.removeEventListener('pointermove', handleCanvasMove);
      window.removeEventListener('pointerup', handleCanvasUp);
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
    padSteerRef.current[slotId] = Math.abs(dx) > 8 ? Math.max(-1, Math.min(1, dx / 40)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginXRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudGolfers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isMyTurn = activeGolferId === slotId;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim and putt`}
        style={{
          ...(isMyTurn || pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: isMyTurn ? 1 : 0.45,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Flag className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {isMyTurn ? `Putt · ${hud.totalStrokes} str` : `${hud.totalStrokes} str`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Golf"
        subtitle={statusPrompt}
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-emerald-200 shadow-xs">
              <Flame className="h-3 w-3 text-amber-300" />
              Hole {holeIndex + 1}/{HOLES.length}
            </span>
            {hudGolfers.map((g) => (
              <div
                key={g.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  activeGolferId === g.id ? 'ring-2 ring-amber-400' : ''
                }`}
                style={{ borderColor: g.color }}
              >
                <span
                  className={`player-badge-round p${g.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: g.id === 4 ? '#422006' : g.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {g.isAi ? 'AI' : `P${g.id}`}
                </span>
                <span>{g.totalStrokes}</span>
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-emerald-300 drop-shadow-[0_6px_28px_rgba(34,197,94,0.85)]">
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
          gameTitle="Golf"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Golf"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
