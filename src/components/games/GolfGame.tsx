import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flag, Flame, Hand, Wind, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type SurfaceKind = 'tee' | 'fairway' | 'rough' | 'sand' | 'water' | 'green';

interface FairwayBand {
  x1: number;
  x2: number;
  kind: SurfaceKind;
}

interface SideHoleDef {
  title: string;
  par: number;
  teeX: number;
  cupX: number;
  wind: number;
  waterY: number;
  bands: FairwayBand[];
  heightFn: (x: number) => number;
}

interface GolferState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lastSafeX: number;
  lastSafeY: number;
  shotsUsedHole: number;
  totalShots: number;
  holesSunk: number;
  score: number;
  streak: number;
  bestStreak: number;
  turnDone: boolean;
  sunkHole: boolean;
  trail: Array<{ x: number; y: number }>;
}

const ARENA_W = 1020;
const ARENA_H = 580;
const MAX_SHOTS_PER_HOLE = 3;
const BALL_R = 16;
const CUP_HALF_W = 24;
const GRAVITY = 680;

const HOLES: SideHoleDef[] = [
  {
    title: 'Hole 1 · Sunrise Valley Fairway',
    par: 2,
    teeX: 90,
    cupX: 920,
    wind: 18,
    waterY: 560,
    bands: [
      { x1: 0, x2: 145, kind: 'tee' },
      { x1: 145, x2: 390, kind: 'fairway' },
      { x1: 390, x2: 505, kind: 'sand' },
      { x1: 505, x2: 785, kind: 'fairway' },
      { x1: 785, x2: 1020, kind: 'green' },
    ],
    heightFn: (x) => {
      const base = 434;
      const teeShelf = x < 165 ? -26 * Math.cos(((x - 45) / 120) * Math.PI * 0.5) : 0;
      const hill = Math.sin((x - 190) * 0.0078) * 38;
      const bunkerDip = Math.exp(-Math.pow((x - 448) / 58, 2)) * 38;
      const greenPlateau = x > 760 ? -28 * Math.min(1, (x - 760) / 100) : 0;
      return base + teeShelf - hill + bunkerDip + greenPlateau;
    },
  },
  {
    title: 'Hole 2 · Lagoon Crossing',
    par: 2,
    teeX: 88,
    cupX: 924,
    wind: -22,
    waterY: 468,
    bands: [
      { x1: 0, x2: 145, kind: 'tee' },
      { x1: 145, x2: 365, kind: 'fairway' },
      { x1: 365, x2: 575, kind: 'water' },
      { x1: 575, x2: 725, kind: 'fairway' },
      { x1: 725, x2: 800, kind: 'sand' },
      { x1: 800, x2: 1020, kind: 'green' },
    ],
    heightFn: (x) => {
      const teeHeight = x < 280 ? 388 + Math.sin(x * 0.013) * 16 : 396;
      const waterRavine = Math.exp(-Math.pow((x - 470) / 88, 2)) * 112;
      const sandPocket = Math.exp(-Math.pow((x - 762) / 42, 2)) * 25;
      const greenStep = x > 800 ? -20 * Math.min(1, (x - 800) / 88) : 0;
      return teeHeight + waterRavine + sandPocket + greenStep;
    },
  },
  {
    title: 'Hole 3 · Crown Ridge Finale (2X)',
    par: 3,
    teeX: 86,
    cupX: 926,
    wind: -34,
    waterY: 482,
    bands: [
      { x1: 0, x2: 140, kind: 'tee' },
      { x1: 140, x2: 285, kind: 'fairway' },
      { x1: 285, x2: 390, kind: 'sand' },
      { x1: 390, x2: 565, kind: 'fairway' },
      { x1: 565, x2: 715, kind: 'water' },
      { x1: 715, x2: 830, kind: 'fairway' },
      { x1: 830, x2: 1020, kind: 'green' },
    ],
    heightFn: (x) => {
      const climb = 432 - (x / ARENA_W) * 52;
      const ridge = Math.exp(-Math.pow((x - 480) / 90, 2)) * -48;
      const bunker = Math.exp(-Math.pow((x - 338) / 48, 2)) * 28;
      const canyon = Math.exp(-Math.pow((x - 640) / 68, 2)) * 116;
      return climb + ridge + bunker + canyon;
    },
  },
];

function getSurfaceAt(hole: SideHoleDef, x: number): SurfaceKind {
  for (const b of hole.bands) {
    if (x >= b.x1 && x <= b.x2) return b.kind;
  }
  return 'rough';
}

function getTerrainSlope(hole: SideHoleDef, x: number): number {
  const dx = 3;
  return (hole.heightFn(x + dx) - hole.heightFn(x - dx)) / (dx * 2);
}

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 6;
  let padTop = 6;
  let padBot = cssW >= 640 ? 108 : 98;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 216);
    const wingH = Math.max(1, cssH - 12);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 106 : 96;
    const bandW = Math.max(1, cssW - 14);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 340 && sWing >= sBand) {
      padSide = cssW >= 640 ? 106 : 98;
      padTop = 6;
      padBot = 6;
    } else {
      padSide = 6;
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
  const [activeShotNum, setActiveShotNum] = useState(1);
  const [statusPrompt, setStatusPrompt] = useState('3 shots per hole! Aim loft & tap or hold-release to drive!');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number; maxDrag: number } | null>>({});
  const padDownTimeRef = useRef<Record<number, number>>({});
  const padTapShotRef = useRef<Record<number, boolean>>({});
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
    const teeY0 = HOLES[0].heightFn(HOLES[0].teeX) - BALL_R;
    const golfers: GolferState[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: HOLES[0].teeX,
        y: teeY0,
        vx: 0,
        vy: 0,
        lastSafeX: HOLES[0].teeX,
        lastSafeY: teeY0,
        shotsUsedHole: 0,
        totalShots: 0,
        holesSunk: 0,
        score: 0,
        streak: 0,
        bestStreak: 1,
        turnDone: false,
        sunkHole: false,
        trail: [],
      };
    });

    const clouds = Array.from({ length: 7 }, (_, i) => ({
      x: 75 + i * 168,
      y: 62 + (i % 3) * 32,
      scale: 0.85 + (i % 3) * 0.25,
      spd: 7 + (i % 2) * 5,
    }));

    const breezeLeaves = Array.from({ length: 14 }, (_, i) => ({
      x: (i * 88) % ARENA_W,
      y: 88 + ((i * 57) % 250),
      phase: i * 0.9,
    }));

    let curHoleIdx = 0;
    let curTurnIdx = 0;
    let phase: 'AIMING' | 'FLIGHT' | 'CELEBRATE' = 'AIMING';
    let aimAngle = -0.68;
    let aimVel = 0;
    let power = 0.2;
    let isCharging = false;
    let powerDir = 1;
    let swingAnim = 0;
    let screenShake = 0;
    let phaseTimer = 0;
    let bannerText = '';
    let bannerTimer = 0;
    let bannerColor = '#FDE047';
    let countdownTimer = 2.0;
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
      maxLife: number;
      size: number;
    }> = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    const syncHud = () => {
      setHudGolfers(golfers.map((g) => ({ ...g, trail: [] })));
      const active = golfers[curTurnIdx];
      if (active) {
        setActiveGolferId(active.id);
        setActiveShotNum(Math.min(MAX_SHOTS_PER_HOLE, active.shotsUsedHole + 1));
        setStatusPrompt(
          active.isAi
            ? `AI Shot ${Math.min(MAX_SHOTS_PER_HOLE, active.shotsUsedHole + 1)}/${MAX_SHOTS_PER_HOLE} · Reading wind & terrain...`
            : `${active.name} · Shot ${Math.min(MAX_SHOTS_PER_HOLE, active.shotsUsedHole + 1)}/${MAX_SHOTS_PER_HOLE}: Drag ball or tap/hold pad to drive!`
        );
      }
    };

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const s = 65 + Math.random() * 235;
        const life = 0.42 + Math.random() * 0.35;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 45,
          color: i % 4 === 0 ? '#FFFFFF' : color,
          life,
          maxLife: life,
          size: 3.5 + Math.random() * 4.5,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 92) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x, y, r: 10, maxR, color, life: 0.36 });
    };

    const resetPlayerToTee = (g: GolferState, h: SideHoleDef) => {
      const groundY = h.heightFn(h.teeX) - BALL_R;
      g.x = h.teeX;
      g.y = groundY;
      g.vx = 0;
      g.vy = 0;
      g.lastSafeX = h.teeX;
      g.lastSafeY = groundY;
      g.shotsUsedHole = 0;
      g.turnDone = false;
      g.sunkHole = false;
      g.trail = [];
    };

    const loadHole = (idx: number) => {
      curHoleIdx = idx;
      setHoleIndex(idx);
      const h = HOLES[idx];
      for (const g of golfers) {
        resetPlayerToTee(g, h);
      }
      curTurnIdx = 0;
      phase = 'AIMING';
      power = 0.2;
      powerDir = 1;
      isCharging = false;
      swingAnim = 0;
      aimAngle = -0.68;
      aimVel = 0;
      bannerText = h.title;
      bannerTimer = 2.0;
      bannerColor = '#FDE047';
      if (idx === HOLES.length - 1) {
        soundEngine.playFrenzyAlert();
      }
      syncHud();
    };

    loadHole(0);
    soundEngine.playCountdownTick(false);

    const readControls = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let hold = Boolean(padHoldRef.current[id]);
      if (id === 1) {
        if (k.has('a') || k.has('w') || (playerCount === 1 && (k.has('arrowleft') || k.has('arrowup')))) steer = -1;
        if (k.has('d') || k.has('s') || (playerCount === 1 && (k.has('arrowright') || k.has('arrowdown')))) steer = 1;
        if (k.has(' ') || (playerCount === 1 && k.has('enter'))) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft') || k.has('arrowup')) steer = -1;
        if (k.has('arrowright') || k.has('arrowdown')) steer = 1;
        if (k.has('enter')) hold = true;
      } else if (id === 3) {
        if (k.has('j') || k.has('i')) steer = -1;
        if (k.has('l') || k.has('k')) steer = 1;
        if (k.has('u')) hold = true;
      } else if (id === 4) {
        if (k.has('f') || k.has('t')) steer = -1;
        if (k.has('h') || k.has('g')) steer = 1;
        if (k.has('r')) hold = true;
      }
      return { steer, hold };
    };

    const shootBall = (g: GolferState, shotPower: number, shotAngle: number) => {
      const h = HOLES[curHoleIdx];
      const clampedAngle = Math.max(-1.42, Math.min(-0.14, shotAngle));
      const speed = 285 + shotPower * 610;
      g.lastSafeX = g.x;
      g.lastSafeY = g.y;
      g.vx = Math.cos(clampedAngle) * speed;
      g.vy = Math.sin(clampedAngle) * speed;
      if (g.x > h.cupX + 8) {
        g.vx = -Math.abs(g.vx);
      }
      g.shotsUsedHole += 1;
      g.totalShots += 1;
      g.trail = [];
      phase = 'FLIGHT';
      phaseTimer = 0;
      isCharging = false;
      swingAnim = 0.42;
      power = 0.2;
      powerDir = 1;
      bannerText = '';
      soundEngine.playGolfSwing();
      spawnBurst(g.x, g.y, '#ECFDF5', 14);
      syncHud();
    };

    const finalizeMatch = () => {
      finished = true;
      const topScore = Math.max(...golfers.map((g) => g.score));
      const winners = golfers.filter((g) => g.score === topScore);
      let headline =
        winners.length === 1
          ? `${winners[0].name} Wins the Fairway Trophy (${topScore} PTS)!`
          : `Fairway Championship Tie at ${topScore} PTS!`;
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (g: GolferState) => g.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = golfers
          .filter((g) => g.id === 1 || g.id === 3)
          .reduce((s, g) => s + g.score, 0);
        const teamB = golfers
          .filter((g) => g.id === 2 || g.id === 4)
          .reduce((s, g) => s + g.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA} to ${teamB} PTS!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (g) => g.id === 1 || g.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB} to ${teamA} PTS!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (g) => g.id === 2 || g.id === 4;
        } else {
          headline = `2v2 Fairway Draw (${teamA} PTS)!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: `${HOLES.length}-Hole Side-View Championship · 3 chances per hole to sink & outscore rivals.`,
        highlights: golfers.map((g) => `${g.name}: ${g.score} pts (${g.holesSunk}/${HOLES.length} sunk)`),
        winningHumanIds,
        entries: golfers
          .slice()
          .sort((a, b) => b.score - a.score)
          .map((g) => ({
            slotId: g.id,
            name: g.name,
            isAi: g.isAi,
            colorHex: g.color,
            scoreLabel: `${g.score} PTS · ${g.holesSunk} CUP`,
            numericScore: g.score,
            isWinner: isTeamWinner(g),
          })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const advanceTurnOrHole = () => {
      const h = HOLES[curHoleIdx];
      const current = golfers[curTurnIdx];

      if (current && !current.turnDone) {
        phase = 'AIMING';
        phaseTimer = 0;
        const dist = h.cupX - current.x;
        aimAngle = Math.abs(dist) < 185 ? -0.38 : -0.68;
        syncHud();
        return;
      }

      const nextIdx = golfers.findIndex((g) => !g.turnDone);
      if (nextIdx !== -1) {
        curTurnIdx = nextIdx;
        phase = 'AIMING';
        phaseTimer = 0;
        aimAngle = -0.68;
        syncHud();
        return;
      }

      if (curHoleIdx + 1 < HOLES.length) {
        loadHole(curHoleIdx + 1);
      } else {
        finalizeMatch();
      }
    };

    const toArenaPoint = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      const safe = computeSafeStage(cssW, cssH, playerCount);
      return {
        x: (clientX - rect.left - safe.offsetX) / safe.scaleView,
        y: (clientY - rect.top - safe.offsetY) / safe.scaleView,
      };
    };

    const drawSideLandscape = (h: SideHoleDef, cssW: number, cssH: number) => {
      const isFinale = curHoleIdx === HOLES.length - 1;

      const sky = ctx.createLinearGradient(0, 0, 0, cssH);
      if (isFinale) {
        sky.addColorStop(0, '#2E1065');
        sky.addColorStop(0.45, '#9A3412');
        sky.addColorStop(1, '#F59E0B');
      } else if (curHoleIdx === 1) {
        sky.addColorStop(0, '#0284C7');
        sky.addColorStop(0.55, '#7DD3FC');
        sky.addColorStop(1, '#E0F2FE');
      } else {
        sky.addColorStop(0, '#0EA5E9');
        sky.addColorStop(0.55, '#BAE6FD');
        sky.addColorStop(1, '#FEF3C7');
      }
      ctx.fillStyle = sky;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      const safe = computeSafeStage(cssW, cssH, playerCount);

      // Far Mountain Ridges spanning entire viewport
      ctx.fillStyle = isFinale ? 'rgba(88, 28, 135, 0.38)' : 'rgba(15, 118, 110, 0.24)';
      ctx.beginPath();
      ctx.moveTo(0, cssH * 0.6);
      ctx.quadraticCurveTo(cssW * 0.18, cssH * 0.34, cssW * 0.42, cssH * 0.54);
      ctx.quadraticCurveTo(cssW * 0.7, cssH * 0.3, cssW, cssH * 0.52);
      ctx.lineTo(cssW, cssH);
      ctx.lineTo(0, cssH);
      ctx.closePath();
      ctx.fill();

      // Seamless full-bleed horizon grass & deep earth floor outside stage margins
      const leftEdgeY = safe.offsetY + h.heightFn(0) * safe.scaleView;
      const rightEdgeY = safe.offsetY + h.heightFn(ARENA_W) * safe.scaleView;

      const sideEarth = ctx.createLinearGradient(0, safe.offsetY + 340 * safe.scaleView, 0, cssH);
      sideEarth.addColorStop(0, '#16A34A');
      sideEarth.addColorStop(0.14, '#78350F');
      sideEarth.addColorStop(0.55, '#451A03');
      sideEarth.addColorStop(1, '#1E0B04');
      ctx.fillStyle = sideEarth;
      ctx.beginPath();
      ctx.moveTo(0, leftEdgeY);
      ctx.lineTo(safe.offsetX + 4, leftEdgeY);
      ctx.lineTo(safe.offsetX + ARENA_W * safe.scaleView - 4, rightEdgeY);
      ctx.lineTo(cssW, rightEdgeY);
      ctx.lineTo(cssW, cssH);
      ctx.lineTo(0, cssH);
      ctx.closePath();
      ctx.fill();

      return safe;
    };

    const drawGolferCharacter = (g: GolferState, facingRight: boolean, swingPhase: number, chargingNow: boolean, curPwr: number) => {
      const gx = g.x + (facingRight ? -26 : 26);
      const gy = g.y + BALL_R;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.scale((facingRight ? 1 : -1) * 1.52, 1.52);

      // Feet / spikes
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(-5, -3, 7, 4, 0, 0, Math.PI * 2);
      ctx.ellipse(8, -3, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sculpted trousers legs
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.moveTo(-8, -24);
      ctx.lineTo(0, -24);
      ctx.lineTo(-2, -4);
      ctx.lineTo(-9, -4);
      ctx.closePath();
      ctx.moveTo(1, -24);
      ctx.lineTo(9, -24);
      ctx.lineTo(11, -4);
      ctx.lineTo(3, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Torso Polo Jersey in Player Color
      const jersey = ctx.createLinearGradient(-10, -48, 10, -22);
      jersey.addColorStop(0, '#FFFFFF');
      jersey.addColorStop(0.28, g.color);
      jersey.addColorStop(1, '#0F172A');
      ctx.fillStyle = jersey;
      ctx.beginPath();
      ctx.moveTo(-11, -46);
      ctx.quadraticCurveTo(0, -50, 11, -46);
      ctx.lineTo(9, -22);
      ctx.quadraticCurveTo(0, -20, -9, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Golfer Head + Visor Cap
      const headGrad = ctx.createRadialGradient(-2, -59, 2, 1, -56, 10);
      headGrad.addColorStop(0, '#FFEDD5');
      headGrad.addColorStop(0.6, '#FDBA74');
      headGrad.addColorStop(1, '#C2410C');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(1, -56, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.arc(0, -59, 9.5, Math.PI, Math.PI * 2);
      ctx.lineTo(15, -59);
      ctx.quadraticCurveTo(15, -55, 7, -56);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Swinging Club + Arms
      const clubRot =
        swingPhase > 0
          ? -swingPhase * 2.8
          : chargingNow
            ? -0.35 - curPwr * 1.15
            : -0.22;
      ctx.save();
      ctx.translate(4, -40);
      ctx.rotate(clubRot);

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(10, 16, 18, 36);
      ctx.stroke();

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(21, 37, 8, 4.5, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    const drawArenaWorld = (h: SideHoleDef) => {
      const isFinale = curHoleIdx === HOLES.length - 1;

      // Glowing Sun Disc
      const sunX = isFinale ? 780 : 210;
      const sunY = 104;
      const sunGrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 102);
      sunGrad.addColorStop(0, '#FEF9C3');
      sunGrad.addColorStop(0.35, isFinale ? '#FB923C' : '#FDE047');
      sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 102, 0, Math.PI * 2);
      ctx.fill();

      // Distant Clubhouse Pavilion near Tee
      const clubY = h.heightFn(42);
      ctx.save();
      ctx.translate(42, clubY);
      ctx.fillStyle = '#FFF7ED';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-32, 4);
      ctx.lineTo(-32, -28);
      ctx.lineTo(32, -28);
      ctx.lineTo(32, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.moveTo(-40, -26);
      ctx.quadraticCurveTo(0, -50, 40, -26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Drifting Fluffy Clouds
      for (const cl of clouds) {
        const cx = ((cl.x + elapsed * cl.spd) % (ARENA_W + 180)) - 90;
        ctx.save();
        ctx.translate(cx, cl.y);
        ctx.scale(cl.scale, cl.scale);
        ctx.fillStyle = isFinale ? 'rgba(254, 215, 170, 0.52)' : 'rgba(255, 255, 255, 0.8)';
        ctx.beginPath();
        ctx.arc(-22, 6, 18, 0, Math.PI * 2);
        ctx.arc(0, -4, 25, 0, Math.PI * 2);
        ctx.arc(24, 6, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Wind Leaves / Breeze Lines
      if (Math.abs(h.wind) > 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        for (const bl of breezeLeaves) {
          const lx = ((bl.x + elapsed * h.wind * 2.5) % ARENA_W + ARENA_W) % ARENA_W;
          const ly = bl.y + Math.sin(elapsed * 3 + bl.phase) * 8;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + (h.wind > 0 ? 24 : -24), ly + Math.sin(bl.phase) * 3);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Midground Pine Trees along horizon
      const treeXs = [190, 325, 600, 740, 982];
      for (let i = 0; i < treeXs.length; i++) {
        const tx = treeXs[i];
        if (getSurfaceAt(h, tx) === 'water') continue;
        const ty = h.heightFn(tx);
        ctx.save();
        ctx.translate(tx, ty);
        ctx.fillStyle = '#78350F';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-6, 4);
        ctx.lineTo(6, 4);
        ctx.lineTo(3.5, -38);
        ctx.lineTo(-3.5, -38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const tg = ctx.createRadialGradient(-6, -52, 4, 0, -48, 32);
        tg.addColorStop(0, '#86EFAC');
        tg.addColorStop(0.55, '#16A34A');
        tg.addColorStop(1, '#14532D');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(0, -52, 24, 0, Math.PI * 2);
        ctx.arc(-16, -39, 16, 0, Math.PI * 2);
        ctx.arc(16, -39, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Water Lagoon Fill inside Dip
      for (const b of h.bands) {
        if (b.kind !== 'water') continue;
        const wg = ctx.createLinearGradient(0, h.waterY - 6, 0, ARENA_H);
        wg.addColorStop(0, '#7DD3FC');
        wg.addColorStop(0.35, '#0284C7');
        wg.addColorStop(1, '#0C4A6E');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(b.x1 - 28, h.waterY);
        for (let wx = b.x1 - 28; wx <= b.x2 + 28; wx += 14) {
          ctx.lineTo(wx, h.waterY + Math.sin(elapsed * 4.5 + wx * 0.08) * 3.8);
        }
        ctx.lineTo(b.x2 + 28, ARENA_H + 40);
        ctx.lineTo(b.x1 - 28, ARENA_H + 40);
        ctx.closePath();
        ctx.fill();
      }

      // Rich Layered Subsurface Earth Cross-Section
      const earthGrad = ctx.createLinearGradient(0, 350, 0, ARENA_H + 40);
      earthGrad.addColorStop(0, '#78350F');
      earthGrad.addColorStop(0.45, '#451A03');
      earthGrad.addColorStop(1, '#1E0B04');
      ctx.fillStyle = earthGrad;
      ctx.beginPath();
      ctx.moveTo(-10, h.heightFn(0));
      for (let x = 0; x <= ARENA_W; x += 8) {
        ctx.lineTo(x, h.heightFn(x));
      }
      ctx.lineTo(ARENA_W + 10, ARENA_H + 40);
      ctx.lineTo(-10, ARENA_H + 40);
      ctx.closePath();
      ctx.fill();

      // Textured Surface Ribbons per Band
      for (const b of h.bands) {
        if (b.kind === 'water') continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(b.x1, h.heightFn(b.x1));
        for (let x = b.x1; x <= b.x2; x += 6) {
          ctx.lineTo(x, h.heightFn(x));
        }
        for (let x = b.x2; x >= b.x1; x -= 6) {
          ctx.lineTo(x, h.heightFn(x) + (b.kind === 'sand' ? 26 : 20));
        }
        ctx.closePath();

        if (b.kind === 'sand') {
          const sg = ctx.createLinearGradient(0, 360, 0, 480);
          sg.addColorStop(0, '#FEF08A');
          sg.addColorStop(1, '#D97706');
          ctx.fillStyle = sg;
        } else if (b.kind === 'green') {
          ctx.fillStyle = '#4ADE80';
        } else if (b.kind === 'tee') {
          ctx.fillStyle = '#22C55E';
        } else {
          ctx.fillStyle = '#16A34A';
        }
        ctx.fill();
        ctx.restore();
      }

      // Bold #090514 Terrain Crest Outline
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, h.heightFn(0));
      for (let x = 0; x <= ARENA_W; x += 6) {
        ctx.lineTo(x, h.heightFn(x));
      }
      ctx.lineTo(ARENA_W + 10, h.heightFn(ARENA_W));
      ctx.stroke();

      // Tee Markers
      const ty = h.heightFn(h.teeX);
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(h.teeX - 18, ty - 2, 6, 0, Math.PI * 2);
      ctx.arc(h.teeX + 18, ty - 2, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sunken Cup Pit & Fluttering Flagstick
      const cupY = h.heightFn(h.cupX);
      ctx.fillStyle = '#090514';
      ctx.strokeStyle = isFinale ? '#FDE047' : '#F8FAFC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(h.cupX - CUP_HALF_W, cupY);
      ctx.lineTo(h.cupX - CUP_HALF_W + 3, cupY + 28);
      ctx.quadraticCurveTo(h.cupX, cupY + 34, h.cupX + CUP_HALF_W - 3, cupY + 28);
      ctx.lineTo(h.cupX + CUP_HALF_W, cupY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const poleX = h.cupX + 7;
      const wave = Math.sin(elapsed * 5.2 + h.wind * 0.25) * 6;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(poleX, cupY + 24);
      ctx.lineTo(poleX, cupY - 104);
      ctx.stroke();

      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(poleX, cupY + 24);
      ctx.lineTo(poleX, cupY - 104);
      ctx.stroke();

      ctx.fillStyle = isFinale ? '#FACC15' : '#EF4444';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(poleX, cupY - 104);
      ctx.quadraticCurveTo(poleX + 28, cupY - 92 + wave, poleX + 52, cupY - 82);
      ctx.lineTo(poleX, cupY - 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Top Center Wind & 3-Shot Progression Capsule
      const active = golfers[curTurnIdx];
      const shotsDone = active ? active.shotsUsedHole : 0;
      const windTxt = `WIND ${h.wind > 0 ? `+${h.wind}` : h.wind}`;

      ctx.save();
      ctx.translate(ARENA_W * 0.5, 42);
      ctx.fillStyle = 'rgba(9, 5, 20, 0.88)';
      ctx.strokeStyle = isFinale ? '#FDE047' : '#86EFAC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 236, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '900 15px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${active ? (active.isAi ? 'AI' : `P${active.id}`) : 'P1'} TURN · ${windTxt} MPH`,
        -56,
        0.5
      );

      // 3-Shot pips
      for (let s = 0; s < MAX_SHOTS_PER_HOLE; s++) {
        const px = 64 + s * 22;
        const used = s < shotsDone;
        const isCurrent = s === shotsDone;
        ctx.fillStyle = used ? '#475569' : isCurrent ? '#FDE047' : '#22C55E';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(px, 0, isCurrent ? 7 : 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Wind arrow
      ctx.save();
      ctx.translate(154, 0);
      if (h.wind < 0) ctx.rotate(Math.PI);
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-5, -6);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;
      swingAnim = Math.max(0, swingAnim - dt);
      screenShake = Math.max(0, screenShake - dt * 2.4);
      if (bannerTimer > 0 && phase === 'AIMING') {
        bannerTimer = Math.max(0, bannerTimer - dt);
        if (bannerTimer <= 0) bannerText = '';
      }

      const h = HOLES[curHoleIdx];
      const active = golfers[curTurnIdx];
      const isFinale = curHoleIdx === HOLES.length - 1;
      const holeMult = isFinale ? 2 : 1;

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
            const distToCup = Math.abs(h.cupX - active.x);
            const targetLoft = distToCup < 185 ? -0.44 : -0.74;
            aimAngle += (targetLoft - aimAngle) * Math.min(1, dt * 6);
            if (phaseTimer > 0.58) {
              isCharging = true;
              const windOffset = -h.wind * 0.0022;
              const desiredPower = Math.min(
                0.96,
                Math.max(0.24, distToCup / 850 + windOffset + (Math.random() - 0.5) * 0.05)
              );
              power = Math.min(desiredPower, power + dt * 1.25);
              if (power >= desiredPower - 0.01) {
                shootBall(active, power, targetLoft + (Math.random() - 0.5) * 0.04);
              }
            }
          } else if (canvasDragRef.current.active) {
            const dx = active.x - canvasDragRef.current.x;
            const dy = active.y - canvasDragRef.current.y;
            const d = Math.hypot(dx, dy);
            if (d > 10) {
              const targetAng = Math.max(-1.42, Math.min(-0.14, Math.atan2(dy, Math.abs(dx))));
              aimAngle += (targetAng - aimAngle) * Math.min(1, dt * 12);
              const targetPwr = Math.min(1, d / 170);
              power += (targetPwr - power) * Math.min(1, dt * 14);
              isCharging = true;
            }
          } else {
            const ctrl = readControls(active.id);
            const targetVel = Math.abs(ctrl.steer) > 0.08 ? ctrl.steer * 0.94 : 0;
            aimVel += (targetVel - aimVel) * Math.min(1, dt * 14);
            if (Math.abs(aimVel) > 0.005) {
              aimAngle = Math.max(-1.42, Math.min(-0.14, aimAngle + aimVel * dt));
            }
            if (padTapShotRef.current[active.id]) {
              padTapShotRef.current[active.id] = false;
              shootBall(active, Math.max(0.58, power), aimAngle);
            } else if (ctrl.hold) {
              isCharging = true;
              power += powerDir * dt * 0.92;
              if (power >= 1) {
                power = 1;
                powerDir = -1;
              } else if (power <= 0.18) {
                power = 0.18;
                powerDir = 1;
              }
            } else if (isCharging) {
              shootBall(active, Math.max(0.2, power), aimAngle);
            }
          }
        } else if (phase === 'FLIGHT') {
          active.vx += h.wind * dt * 1.15;
          active.vy += GRAVITY * dt;
          active.x += active.vx * dt;
          active.y += active.vy * dt;

          const spd = Math.hypot(active.vx, active.vy);
          if (spd > 24) {
            active.trail.push({ x: active.x, y: active.y });
            if (active.trail.length > 22) active.trail.shift();
          }

          if (active.x < BALL_R + 12) {
            active.x = BALL_R + 12;
            active.vx = Math.abs(active.vx) * 0.65;
          } else if (active.x > ARENA_W - BALL_R - 12) {
            active.x = ARENA_W - BALL_R - 12;
            active.vx = -Math.abs(active.vx) * 0.65;
          }

          const surf = getSurfaceAt(h, active.x);
          const groundY = h.heightFn(active.x);

          if (surf === 'water' && active.y + BALL_R >= h.waterY) {
            spawnBurst(active.x, h.waterY, '#38BDF8', 26);
            spawnRing(active.x, h.waterY, '#38BDF8', 96);
            screenShake = Math.max(screenShake, 0.28);
            soundEngine.playSplash();
            active.streak = 0;
            active.x = active.lastSafeX;
            active.y = active.lastSafeY;
            active.vx = 0;
            active.vy = 0;
            if (active.shotsUsedHole >= MAX_SHOTS_PER_HOLE) {
              active.turnDone = true;
              const prox = Math.max(15, Math.round((1 - Math.abs(h.cupX - active.x) / 860) * 60)) * holeMult;
              active.score += prox;
              bannerText = `WATER! 3/3 SHOTS · +${prox}`;
            } else {
              bannerText = `SPLASH! SHOT ${active.shotsUsedHole}/${MAX_SHOTS_PER_HOLE}`;
            }
            bannerColor = '#38BDF8';
            phase = 'CELEBRATE';
            phaseTimer = 0.2;
            syncHud();
          } else if (
            Math.abs(active.x - h.cupX) < CUP_HALF_W &&
            active.y + BALL_R >= groundY - 2 &&
            Math.hypot(active.vx, active.vy) < 430
          ) {
            active.sunkHole = true;
            active.turnDone = true;
            active.vx = 0;
            active.vy = 0;
            active.x = h.cupX;
            active.y = groundY + 12;
            active.holesSunk += 1;
            active.streak += 1;
            active.bestStreak = Math.max(active.bestStreak, active.streak);

            const streakMult = Math.min(4, Math.max(1, active.streak));
            const basePts = active.shotsUsedHole === 1 ? 260 : active.shotsUsedHole === 2 ? 170 : 115;
            const gained = basePts * streakMult * holeMult;
            active.score += gained;

            spawnBurst(h.cupX, groundY, active.color, 34);
            spawnRing(h.cupX, groundY, '#FDE047', 118);
            screenShake = Math.max(screenShake, 0.34);
            soundEngine.playGolfCup();
            if (streakMult >= 2) soundEngine.playStreakChime(streakMult);

            const shotTag =
              active.shotsUsedHole === 1
                ? 'HOLE IN ONE!!'
                : active.shotsUsedHole === 2
                  ? 'EAGLE SINK!'
                  : 'CLUTCH PAR!';
            bannerText = `${shotTag} +${gained}${streakMult >= 2 ? ` x${streakMult}` : ''}`;
            bannerColor = '#4ADE80';
            if (callouts.length >= 12) callouts.shift();
            callouts.push({
              x: h.cupX,
              y: groundY - 46,
              text: `+${gained} PTS`,
              color: '#FDE047',
              life: 1.2,
            });
            phase = 'CELEBRATE';
            phaseTimer = 0;
            syncHud();
          } else if (active.y + BALL_R >= groundY) {
            active.y = groundY - BALL_R;
            const slope = getTerrainSlope(h, active.x);
            const bounce = surf === 'sand' ? 0.14 : 0.42;

            if (active.vy > 85) {
              active.vy = -active.vy * bounce;
              active.vx = active.vx * (surf === 'sand' ? 0.38 : 0.78) - slope * 65;
              soundEngine.playPuckHit(Math.min(1, Math.abs(active.vy) / 280));
              spawnBurst(active.x, groundY, surf === 'sand' ? '#FDE68A' : '#86EFAC', 7);
            } else {
              active.vy = 0;
              active.vx += slope * 210 * dt;
              const groundDrag = surf === 'sand' ? 0.03 : surf === 'green' ? 0.35 : 0.25;
              active.vx *= Math.pow(groundDrag, dt);
            }

            if (Math.abs(active.vx) < 16 && Math.abs(active.vy) < 22 && phaseTimer > 0.25) {
              active.vx = 0;
              active.vy = 0;
              if (active.shotsUsedHole >= MAX_SHOTS_PER_HOLE) {
                active.turnDone = true;
                active.streak = 0;
                const distRatio = Math.max(0, 1 - Math.abs(h.cupX - active.x) / 860);
                const proxPts = Math.round(25 + distRatio * 65) * holeMult;
                active.score += proxPts;
                bannerText = `${active.isAi ? 'AI' : `P${active.id}`} 3/3 SHOTS · +${proxPts} PROXIMITY`;
                bannerColor = '#FDE047';
                phase = 'CELEBRATE';
                phaseTimer = 0.2;
                syncHud();
              } else {
                advanceTurnOrHole();
              }
            }
          }
        } else if (phase === 'CELEBRATE' && phaseTimer > 1.25) {
          bannerText = '';
          advanceTurnOrHole();
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 260 * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life -= dt;
        sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 11);
        if (sw.life <= 0) shockwaves.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const safe = drawSideLandscape(h, cssW, cssH);
      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;

      ctx.save();
      ctx.translate(safe.offsetX + shakeX, safe.offsetY + shakeY);
      ctx.scale(safe.scaleView, safe.scaleView);

      drawArenaWorld(h);

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.5);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (active) {
        for (let i = 0; i < active.trail.length; i++) {
          ctx.save();
          ctx.globalAlpha = ((i + 1) / active.trail.length) * 0.48;
          ctx.fillStyle = active.color;
          ctx.beginPath();
          ctx.arc(active.trail[i].x, active.trail[i].y, 3 + (i / active.trail.length) * 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Trajectory Guide & Crescent Power Arc
      if (countdownTimer <= 0 && phase === 'AIMING' && active && !active.isAi) {
        const previewPower = Math.max(0.32, power);
        const spd = 285 + previewPower * 610;
        const dirSign = active.x > h.cupX + 8 ? -1 : 1;
        const vx0 = Math.cos(aimAngle) * spd * dirSign;
        const vy0 = Math.sin(aimAngle) * spd;

        ctx.save();
        for (let step = 1; step <= 11; step++) {
          const t = step * 0.085;
          const px = active.x + vx0 * t + 0.5 * h.wind * 1.15 * t * t;
          const py = active.y + vy0 * t + 0.5 * GRAVITY * t * t;
          if (py > ARENA_H) break;
          ctx.fillStyle = isCharging ? '#FACC15' : active.color;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(3.2, 6.6 - step * 0.3), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        if (isCharging) {
          ctx.strokeStyle = 'rgba(9, 5, 20, 0.85)';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(active.x, active.y, BALL_R + 17, -Math.PI * 0.82, -Math.PI * 0.18);
          ctx.stroke();

          ctx.strokeStyle = power > 0.78 ? '#EF4444' : power > 0.45 ? '#FACC15' : '#4ADE80';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(
            active.x,
            active.y,
            BALL_R + 17,
            -Math.PI * 0.82,
            -Math.PI * 0.82 + Math.PI * 0.64 * Math.max(0.06, power)
          );
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw Active Golfer Character + Shaded Dimpled Golf Ball
      if (active && !active.sunkHole) {
        const groundBelow = h.heightFn(active.x);
        const altitude = Math.max(0, groundBelow - (active.y + BALL_R));
        const shadowScale = Math.max(0.35, 1 - altitude / 240);

        if (phase === 'AIMING' || swingAnim > 0) {
          drawGolferCharacter(active, active.x <= h.cupX + 8, swingAnim, isCharging, power);
        }

        ctx.fillStyle = `rgba(0,0,0,${0.42 * shadowScale})`;
        ctx.beginPath();
        ctx.ellipse(active.x, groundBelow + 2, BALL_R * 1.1 * shadowScale, 4.5 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = active.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(active.x, active.y, BALL_R + 5 + Math.sin(elapsed * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();

        const bGrad = ctx.createRadialGradient(active.x - 4, active.y - 4, 2, active.x, active.y, BALL_R);
        bGrad.addColorStop(0, '#FFFFFF');
        bGrad.addColorStop(0.65, '#E2E8F0');
        bGrad.addColorStop(1, '#94A3B8');
        ctx.fillStyle = bGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(active.x, active.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = active.color;
        ctx.beginPath();
        ctx.arc(active.x, active.y, 4.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.ellipse(active.x, active.y - 25, 19, 9.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = active.color;
        ctx.font = '900 10px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(active.isAi ? 'AI' : `P${active.id}`, active.x, active.y - 24.5);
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
        ctx.font = '900 21px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (bannerText) {
        ctx.save();
        ctx.font = '900 28px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 7;
        ctx.strokeText(bannerText, ARENA_W / 2, 96);
        ctx.fillStyle = bannerColor;
        ctx.fillText(bannerText, ARENA_W / 2, 96);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    const handleCanvasDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      const active = golfers[curTurnIdx];
      if (!active || active.isAi || phase !== 'AIMING' || countdownTimer > 0) return;
      const pt = toArenaPoint(e.clientX, e.clientY);
      if (Math.hypot(pt.x - active.x, pt.y - active.y) < 220) {
        canvasDragRef.current = { active: true, x: pt.x, y: pt.y };
      }
    };
    const handleCanvasMove = (e: PointerEvent) => {
      if (!canvasDragRef.current.active) return;
      const pt = toArenaPoint(e.clientX, e.clientY);
      canvasDragRef.current.x = pt.x;
      canvasDragRef.current.y = pt.y;
    };
    const handleCanvasUp = () => {
      if (!canvasDragRef.current.active) return;
      canvasDragRef.current.active = false;
      const active = golfers[curTurnIdx];
      if (active && phase === 'AIMING' && power >= 0.08) {
        shootBall(active, Math.max(0.18, power), aimAngle);
      }
    };

    canvas.addEventListener('pointerdown', handleCanvasDown);
    window.addEventListener('pointermove', handleCanvasMove);
    window.addEventListener('pointerup', handleCanvasUp);
    window.addEventListener('pointercancel', handleCanvasUp);

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      canvas.removeEventListener('pointerdown', handleCanvasDown);
      window.removeEventListener('pointermove', handleCanvasMove);
      window.removeEventListener('pointerup', handleCanvasUp);
      window.removeEventListener('pointercancel', handleCanvasUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  useEffect(() => {
    const keyPressTime: Record<string, number> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (!e.repeat && (k === ' ' || k === 'enter' || k === 'u' || k === 'r')) {
        keyPressTime[k] = performance.now();
      }
      keysHeldRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysHeldRef.current.delete(k);
      const t0 = keyPressTime[k];
      if (t0 && performance.now() - t0 < 155) {
        const slot = k === ' ' ? 1 : k === 'enter' ? 2 : k === 'u' ? 3 : k === 'r' ? 4 : 0;
        if (slot) padTapShotRef.current[slot] = true;
      }
      delete keyPressTime[k];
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
    padDownTimeRef.current[slotId] = performance.now();
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, maxDrag: 0 };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    origin.maxDrag = Math.max(origin.maxDrag, Math.abs(delta));
    padSteerRef.current[slotId] = Math.abs(delta) > 14 ? Math.max(-1, Math.min(1, delta / 58)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4, fireTap: boolean) => {
    const origin = padOriginRef.current[slotId];
    const wasHeld = Boolean(padHoldRef.current[slotId]);
    const heldMs = performance.now() - (padDownTimeRef.current[slotId] ?? 0);
    if (fireTap && wasHeld && heldMs < 165 && (!origin || origin.maxDrag < 22)) {
      padTapShotRef.current[slotId] = true;
    }
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudGolfers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isMyTurn = activeGolferId === slotId;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.streak));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId, true)}
        onPointerCancel={() => endRoundPad(slotId, false)}
        aria-label={`${slot.label} aim loft and drive`}
        style={{
          ...(isMyTurn || pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: isMyTurn ? 1 : 0.48,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Flag className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {pressed ? 'Release!' : isMyTurn ? `Shot ${activeShotNum}/3` : `${hud.score} pts`}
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
              <Wind className="h-3 w-3 text-sky-300" />
              Hole {holeIndex + 1}/{HOLES.length} · Shot {activeShotNum}/3
            </span>
            {holeIndex === HOLES.length - 1 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FINALE 2X
              </span>
            )}
            {hudGolfers.map((g) => {
              const mult = Math.min(4, Math.max(1, g.streak));
              return (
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
                  <span>{g.score}</span>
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
